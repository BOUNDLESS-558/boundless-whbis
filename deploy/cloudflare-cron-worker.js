/**
 * Cloudflare Worker：采集编排器（免费额度）
 *
 * 作用：
 *   - 每 5 分钟触发 vehicle-ops.yml 的 workflow_dispatch（营运档案，按自编号聚合）
 *   - 每 30 分钟触发 city-snapshot.yml 的 workflow_dispatch（全市车辆快照，含经纬度）
 *   在触发前 ①对账上一轮采集是否真写库（GET Vercel /health）②防堆积（查 GitHub runs）
 *   ③上报本轮触发时间（POST Vercel /trigger）。上一轮失败时本轮自动重试。
 *
 * 为什么不用 GitHub schedule：高峰期延迟 3~12 小时且丢任务；API 触发即时生效。
 * 额度：CF Workers 免费版 10 万请求/天、每请求 50 个子请求；本编排器每轮仅
 *       4~8 个子请求，CPU 远低于 10ms 上限。
 *
 * 新增环境变量（可选）：VEHICLE_OPS_API = https://boundless-whbis.vercel.app/api/vehicle-ops
 *   配置后启用健康对账 + 触发上报；未配则退化为纯触发器，向后兼容。
 *   部署：wrangler secret put GITHUB_TOKEN（必需）、wrangler secret put VEHICLE_OPS_API（可选）
 *   文档：deploy/CLOUDFLARE-CRON.md
 *
 * GITHUB_TOKEN 修复：本 token 自 2026-12-14 03:20 UTC 起失效（vehicle-ops 连续 4+ 小时无新 run），
 *   需重新生成 PAT（Actions: Read and write）并 `wrangler secret put GITHUB_TOKEN`。
 */
// 目标仓库（owner/repo）
const REPO = 'BOUNDLESS-558/boundless-whbis'
// 营运档案采集工作流文件名
const OPS_WORKFLOW = 'vehicle-ops.yml'
// 全市快照采集工作流文件名
const CITY_WORKFLOW = 'city-snapshot.yml'
// 营运档案 workflow_dispatch 触发地址
const OPS_DISPATCH_API = `https://api.github.com/repos/${REPO}/actions/workflows/${OPS_WORKFLOW}/dispatches`
// 全市快照 workflow_dispatch 触发地址
const CITY_DISPATCH_API = `https://api.github.com/repos/${REPO}/actions/workflows/${CITY_WORKFLOW}/dispatches`
// 营运档案最近运行列表地址（用于防堆积）
const OPS_RUNS_API = `https://api.github.com/repos/${REPO}/actions/workflows/${OPS_WORKFLOW}/runs?per_page=5`
// 全市快照最近运行列表地址（用于防堆积）
const CITY_RUNS_API = `https://api.github.com/repos/${REPO}/actions/workflows/${CITY_WORKFLOW}/runs?per_page=3`

// Worker 默认导出：定时器 + HTTP 入口
export default {
  // Cron 定时触发：每 5 分钟跑营运档案，每逢 30 分钟整点追加全市快照
  async scheduled(event, env, ctx) {
    // 当前时间
    const now = new Date()
    // 当前 UTC 分钟数
    const minute = now.getUTCMinutes()
    // 本轮任务列表（营运档案每轮必跑）
    const tasks = [orchestrateOps(env, false)]
    // CF cron */5 命中 0/5/10/15/20/25/30/35/40/45/50/55；其中 minute%30===0 即每 30 分钟一次
    if (minute % 30 === 0) {
      // 追加全市快照任务
      tasks.push(orchestrateCity(env, false))
    }
    // 等待全部任务完成（waitUntil 保证 Worker 不提前回收）
    ctx.waitUntil(Promise.all(tasks).then((results) => {
      // 逐个检查结果
      for (const r of results) {
        // 失败任务打日志
        if (r && !r.ok) console.error(`[${new Date().toISOString()}] 编排失败：${r.error}`)
      }
    }))
  },
  // 手动测试：
  //   curl https://<worker域名>/trigger       （强制触发 vehicle-ops，仍走防堆积）
  //   curl https://<worker域名>/trigger-city  （强制触发 city-snapshot）
  //   curl https://<worker域名>/health        （透传 Vercel 健康状态）
  async fetch(request, env, ctx) {
    // 请求路径
    const path = new URL(request.url).pathname
    // 手动触发营运档案
    if (path === '/trigger') {
      // 走强制触发模式
      const r = await orchestrateOps(env, true)
      // 成功 200、失败 500
      return Response.json(r, { status: r.ok ? 200 : 500 })
    }
    // 手动触发全市快照
    if (path === '/trigger-city') {
      // 走强制触发模式
      const r = await orchestrateCity(env, true)
      // 成功 200、失败 500
      return Response.json(r, { status: r.ok ? 200 : 500 })
    }
    // 透传 Vercel 健康状态
    if (path === '/health') return await proxyHealth(env)
    // 其他路径返回 ok 占位
    return new Response('ok', { status: 200 })
  },
}

/**
 * vehicle-ops 一轮编排：健康对账 → 防堆积 → 触发上报 → 触发 Actions。
 * @param {object} env Worker 环境（GITHUB_TOKEN / VEHICLE_OPS_API）
 * @param {boolean} manual 手动触发（日志标注，便于排查）
 */
async function orchestrateOps(env, manual = false) {
  // GitHub 令牌
  const token = env.GITHUB_TOKEN
  // 未配置令牌直接失败
  if (!token) return { ok: false, error: '缺少 GITHUB_TOKEN（需 repo 权限 PAT）', workflow: OPS_WORKFLOW }
  // GitHub API 通用请求头
  const headers = {
    // Bearer 令牌
    Authorization: `Bearer ${token}`,
    // GitHub JSON 媒体类型
    Accept: 'application/vnd.github+json',
    // API 版本
    'X-GitHub-Api-Version': '2022-11-28',
    // 自定义 UA（GitHub 要求）
    'User-Agent': 'whbis-cron-worker',
  }
  // Vercel 数据接口基址（去尾斜杠）
  const opsApi = String(env.VEHICLE_OPS_API || '').replace(/\/+$/, '')
  // 本轮时间戳（日志用）
  const ts = new Date().toISOString()

  // ① 健康对账：上一轮采集是否真写库（失败则本轮重试，note 标记 retry）
  let health = null
  // 配置了接口地址才做对账
  if (opsApi) {
    // 请求可能失败，不影响触发
    try {
      // 查健康状态（禁用缓存）
      const res = await fetch(`${opsApi}?view=health`, { cf: { cacheTtl: 0 } })
      // 成功则解析
      if (res.ok) health = await res.json()
    } catch (e) {
      // 仅告警，不中断
      console.warn(`[${ts}] 健康对账请求失败（不影响触发）：${e.message}`)
    }
  }
  // 健康检查明确失败则标记为需要重试
  const retry = health && health.ok === false

  // ② 防堆积：单轮采集 70~80s < 5 分钟间隔，正常不会撞车；
  //    但若上一轮卡住或 GitHub 排队，仍跳过本轮避免越排越多被取消。
  try {
    // 查最近运行列表（禁用缓存）
    const listRes = await fetch(OPS_RUNS_API, { headers, cf: { cacheTtl: 0 } })
    // 查询失败直接返回错误
    if (!listRes.ok) {
      // 读错误正文
      const text = await listRes.text()
      // 返回带状态码的错误
      return { ok: false, error: `查询运行列表失败 ${listRes.status}: ${text.slice(0, 160)}`, workflow: OPS_WORKFLOW }
    }
    // 解析运行列表
    const list = await listRes.json()
    // 是否有排队 / 运行中的任务
    const busy = (list.workflow_runs || []).some(
      // 三种非空闲状态都算忙
      (r) => r.status === 'queued' || r.status === 'in_progress' || r.status === 'pending'
    )
    // 忙则跳过本轮
    if (busy) {
      // 不写触发台账：本轮没有真正触发采集，记进去会让下一轮 health 误判"触发了没写库"
      console.log(`[${ts}] 上一轮仍在运行/排队，跳过本轮（防堆积）`)
      // 返回跳过（不算失败）
      return { ok: true, skipped: true, health, workflow: OPS_WORKFLOW }
    }

    // ③ 上报本轮触发（Vercel 台账，供下一轮 health 对账）
    await reportTrigger(opsApi, 'cf', `${manual ? 'manual' : 'scheduled'}${retry ? ',retry' : ''}`)

    // ④ 触发 Actions
    const res = await fetch(OPS_DISPATCH_API, {
      // 固定 POST
      method: 'POST',
      // 通用头 + JSON 内容类型
      headers: { ...headers, 'Content-Type': 'application/json' },
      // 指定 main 分支
      body: JSON.stringify({ ref: 'main' }),
    })
    // 触发失败
    if (!res.ok) {
      // 读错误正文
      const text = await res.text()
      // 打日志
      console.error(`GitHub API 返回 ${res.status}: ${text}`)
      // 返回带状态码的错误
      return { ok: false, error: `GitHub ${res.status}: ${text.slice(0, 200)}`, workflow: OPS_WORKFLOW }
    }
    // 本轮属于补偿重试时打告警
    if (retry) {
      // 说明上一轮的写库延迟与连续失败次数
      console.warn(`[${ts}] 上一轮采集未写库（writeBehind=${health.writeBehindMin}min，连续失败 ${health.consecutiveFailures} 轮），本轮重试`)
    }
    // 触发成功日志
    console.log(`[${ts}] 已触发 vehicle-ops workflow${manual ? '（手动）' : ''}`)
    // 返回结果（含是否重试）
    return { ok: true, retried: !!retry, health, workflow: OPS_WORKFLOW }
  } catch (e) {
    // 错误信息归一为字符串
    const msg = String((e && e.message) || e)
    // 打日志
    console.error(`触发异常：${msg}`)
    // 返回失败
    return { ok: false, error: msg, workflow: OPS_WORKFLOW }
  }
}

/**
 * 全市车辆快照编排：防堆积 → 触发 city-snapshot.yml。
 * 比 vehicle-ops 编排简单：快照是单轮采集+覆盖写，不需要健康对账/触发上报。
 * @param {object} env Worker 环境（GITHUB_TOKEN）
 * @param {boolean} manual 手动触发（日志标注，便于排查）
 */
async function orchestrateCity(env, manual = false) {
  // GitHub 令牌
  const token = env.GITHUB_TOKEN
  // 未配置令牌直接失败
  if (!token) return { ok: false, error: '缺少 GITHUB_TOKEN（需 repo 权限 PAT）', workflow: CITY_WORKFLOW }
  // GitHub API 通用请求头
  const headers = {
    // Bearer 令牌
    Authorization: `Bearer ${token}`,
    // GitHub JSON 媒体类型
    Accept: 'application/vnd.github+json',
    // API 版本
    'X-GitHub-Api-Version': '2022-11-28',
    // 自定义 UA（GitHub 要求）
    'User-Agent': 'whbis-cron-worker',
  }
  // 本轮时间戳（日志用）
  const ts = new Date().toISOString()

  // 防堆积：单轮快照约 60~90s，远小于 30 分钟间隔，正常不会撞车；
  // 但若上一轮卡住或 GitHub 排队，仍跳过本轮避免越排越多被取消。
  try {
    // 查最近运行列表（禁用缓存）
    const listRes = await fetch(CITY_RUNS_API, { headers, cf: { cacheTtl: 0 } })
    // 查询失败直接返回错误
    if (!listRes.ok) {
      // 读错误正文
      const text = await listRes.text()
      // 返回带状态码的错误
      return { ok: false, error: `查询运行列表失败 ${listRes.status}: ${text.slice(0, 160)}`, workflow: CITY_WORKFLOW }
    }
    // 解析运行列表
    const list = await listRes.json()
    // 是否有排队 / 运行中的任务
    const busy = (list.workflow_runs || []).some(
      // 三种非空闲状态都算忙
      (r) => r.status === 'queued' || r.status === 'in_progress' || r.status === 'pending'
    )
    // 忙则跳过本轮
    if (busy) {
      // 记录跳过原因
      console.log(`[${ts}] city-snapshot 上一轮仍在运行/排队，跳过本轮（防堆积）`)
      // 返回跳过（不算失败）
      return { ok: true, skipped: true, workflow: CITY_WORKFLOW }
    }

    // 触发 Actions
    const res = await fetch(CITY_DISPATCH_API, {
      // 固定 POST
      method: 'POST',
      // 通用头 + JSON 内容类型
      headers: { ...headers, 'Content-Type': 'application/json' },
      // 指定 main 分支
      body: JSON.stringify({ ref: 'main' }),
    })
    // 触发失败
    if (!res.ok) {
      // 读错误正文
      const text = await res.text()
      // 打日志
      console.error(`city-snapshot GitHub API 返回 ${res.status}: ${text}`)
      // 返回带状态码的错误
      return { ok: false, error: `GitHub ${res.status}: ${text.slice(0, 200)}`, workflow: CITY_WORKFLOW }
    }
    // 触发成功日志
    console.log(`[${ts}] 已触发 city-snapshot workflow${manual ? '（手动）' : ''}`)
    // 返回成功
    return { ok: true, workflow: CITY_WORKFLOW }
  } catch (e) {
    // 错误信息归一为字符串
    const msg = String((e && e.message) || e)
    // 打日志
    console.error(`city-snapshot 触发异常：${msg}`)
    // 返回失败
    return { ok: false, error: msg, workflow: CITY_WORKFLOW }
  }
}

/** 把触发事件上报给 Vercel 台账（未配 VEHICLE_OPS_API 时静默跳过） */
async function reportTrigger(opsApi, source, note) {
  // 未配置接口地址则跳过
  if (!opsApi) return
  // 上报可能失败，不影响触发
  try {
    // 写入触发台账
    await fetch(`${opsApi}?view=trigger`, {
      // 固定 POST
      method: 'POST',
      // JSON 内容类型
      headers: { 'Content-Type': 'application/json' },
      // 来源与备注
      body: JSON.stringify({ source, note }),
    })
  } catch (e) {
    // 仅告警
    console.warn(`触发上报失败（不影响触发）：${e.message}`)
  }
}

/** /health 透传，便于人工排查（不含任何敏感信息） */
async function proxyHealth(env) {
  // Vercel 数据接口基址（去尾斜杠）
  const opsApi = String(env.VEHICLE_OPS_API || '').replace(/\/+$/, '')
  // 未配置则返回 400
  if (!opsApi) return Response.json({ ok: false, error: '未配置 VEHICLE_OPS_API' }, { status: 400 })
  // 透传可能失败
  try {
    // 查健康状态（禁用缓存）
    const res = await fetch(`${opsApi}?view=health`, { cf: { cacheTtl: 0 } })
    // 原样回传正文与状态码
    return new Response(await res.text(), { status: res.status, headers: { 'Content-Type': 'application/json' } })
  } catch (e) {
    // 网关错误
    return Response.json({ ok: false, error: e.message }, { status: 502 })
  }
}
