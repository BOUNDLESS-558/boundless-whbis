/**
 * Cloudflare Worker：采集编排器（免费额度）
 *
 * 作用：每 5 分钟准时触发 vehicle-ops.yml 的 workflow_dispatch，并在触发前
 *       ①对账上一轮采集是否真写库（GET Vercel /health）②防堆积（查 GitHub runs）
 *       ③上报本轮触发时间（POST Vercel /trigger）。上一轮失败时本轮自动重试。
 *
 * 为什么不用 GitHub schedule：高峰期延迟 3~12 小时且丢任务；API 触发即时生效。
 * 额度：CF Workers 免费版 10 万请求/天、每请求 50 个子请求；本编排器每轮仅
 *       4 个子请求（health / runs / trigger / dispatch），CPU 远低于 10ms 上限。
 *
 * 新增环境变量（可选）：VEHICLE_OPS_API = https://boundless-whbis.vercel.app/api/vehicle-ops
 *   配置后启用健康对账 + 触发上报；未配则退化为纯触发器，向后兼容。
 *   部署：wrangler secret put GITHUB_TOKEN（必需）、wrangler secret put VEHICLE_OPS_API（可选）
 *   文档：deploy/CLOUDFLARE-CRON.md
 */
const REPO = 'BOUNDLESS-558/boundless-whbis'
const WORKFLOW = 'vehicle-ops.yml'
const DISPATCH_API = `https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`
const RUNS_API = `https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/runs?per_page=5`

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(orchestrate(env).then((r) => {
      if (!r.ok) console.error(`[${new Date().toISOString()}] 编排失败：${r.error}`)
    }))
  },
  // 手动测试：curl https://<worker域名>/trigger （强制触发一轮，仍走防堆积）
  //           curl https://<worker域名>/health  （透传 Vercel 健康状态）
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname
    if (path === '/trigger') {
      const r = await orchestrate(env, true)
      return Response.json(r, { status: r.ok ? 200 : 500 })
    }
    if (path === '/health') return await proxyHealth(env)
    return new Response('ok', { status: 200 })
  },
}

/**
 * 一轮编排：健康对账 → 防堆积 → 触发上报 → 触发 Actions。
 * @param {object} env Worker 环境（GITHUB_TOKEN / VEHICLE_OPS_API）
 * @param {boolean} manual 手动触发（日志标注，便于排查）
 */
async function orchestrate(env, manual = false) {
  const token = env.GITHUB_TOKEN
  if (!token) return { ok: false, error: '缺少 GITHUB_TOKEN（需 repo 权限 PAT）' }
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'whbis-cron-worker',
  }
  const opsApi = String(env.VEHICLE_OPS_API || '').replace(/\/+$/, '')
  const ts = new Date().toISOString()

  // ① 健康对账：上一轮采集是否真写库（失败则本轮重试，note 标记 retry）
  let health = null
  if (opsApi) {
    try {
      const res = await fetch(`${opsApi}?view=health`, { cf: { cacheTtl: 0 } })
      if (res.ok) health = await res.json()
    } catch (e) {
      console.warn(`[${ts}] 健康对账请求失败（不影响触发）：${e.message}`)
    }
  }
  const retry = health && health.ok === false

  // ② 防堆积：单轮采集 70~80s < 5 分钟间隔，正常不会撞车；
  //    但若上一轮卡住或 GitHub 排队，仍跳过本轮避免越排越多被取消。
  try {
    const listRes = await fetch(RUNS_API, { headers, cf: { cacheTtl: 0 } })
    if (!listRes.ok) {
      const text = await listRes.text()
      return { ok: false, error: `查询运行列表失败 ${listRes.status}: ${text.slice(0, 160)}` }
    }
    const list = await listRes.json()
    const busy = (list.workflow_runs || []).some(
      (r) => r.status === 'queued' || r.status === 'in_progress' || r.status === 'pending'
    )
    if (busy) {
      // 不写触发台账：本轮没有真正触发采集，记进去会让下一轮 health 误判"触发了没写库"
      console.log(`[${ts}] 上一轮仍在运行/排队，跳过本轮（防堆积）`)
      return { ok: true, skipped: true, health }
    }

    // ③ 上报本轮触发（Vercel 台账，供下一轮 health 对账）
    await reportTrigger(opsApi, 'cf', `${manual ? 'manual' : 'scheduled'}${retry ? ',retry' : ''}`)

    // ④ 触发 Actions
    const res = await fetch(DISPATCH_API, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: 'main' }),
    })
    if (!res.ok) {
      const text = await res.text()
      console.error(`GitHub API 返回 ${res.status}: ${text}`)
      return { ok: false, error: `GitHub ${res.status}: ${text.slice(0, 200)}` }
    }
    if (retry) {
      console.warn(`[${ts}] 上一轮采集未写库（writeBehind=${health.writeBehindMin}min，连续失败 ${health.consecutiveFailures} 轮），本轮重试`)
    }
    console.log(`[${ts}] 已触发 vehicle-ops workflow${manual ? '（手动）' : ''}`)
    return { ok: true, retried: !!retry, health }
  } catch (e) {
    const msg = String((e && e.message) || e)
    console.error(`触发异常：${msg}`)
    return { ok: false, error: msg }
  }
}

/** 把触发事件上报给 Vercel 台账（未配 VEHICLE_OPS_API 时静默跳过） */
async function reportTrigger(opsApi, source, note) {
  if (!opsApi) return
  try {
    await fetch(`${opsApi}?view=trigger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source, note }),
    })
  } catch (e) {
    console.warn(`触发上报失败（不影响触发）：${e.message}`)
  }
}

/** /health 透传，便于人工排查（不含任何敏感信息） */
async function proxyHealth(env) {
  const opsApi = String(env.VEHICLE_OPS_API || '').replace(/\/+$/, '')
  if (!opsApi) return Response.json({ ok: false, error: '未配置 VEHICLE_OPS_API' }, { status: 400 })
  try {
    const res = await fetch(`${opsApi}?view=health`, { cf: { cacheTtl: 0 } })
    return new Response(await res.text(), { status: res.status, headers: { 'Content-Type': 'application/json' } })
  } catch (e) {
    return Response.json({ ok: false, error: e.message }, { status: 502 })
  }
}
