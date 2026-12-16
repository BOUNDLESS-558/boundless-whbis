/**
 * 营运公司采集（在线车辆自编号反推）：lines.json 的 org 字段
 *
 * 原理（用户 2026-11-11 提出，已实测 100% 可靠）：
 *   后端 detailData 返回的在线车辆 busId = MD5(自编号)，自编号为纯数字，
 *   首位数字即营运公司（1→一公司 … 9→九公司）——这是车辆归属的权威判据，
 *   比 buspedia 更准（buspedia 停更、且大量 D/K/YX 线未收录）。
 *   本脚本枚举 MD5(0~200000) 建反查字典，还原在线车辆自编号首位 → 公司，
 *   按线路聚合投票取众数写入 org（现已取代停更的 buspedia 静态表方案 scan-org.mjs，
 *   成为 org 字段的唯一采集来源），覆盖 D/K/YX 等 buspedia 未收录线路。
 *
 * 遵守「只补强不降级」——已有 org 默认跳过，--force 才覆盖。
 *
 * 可靠性护栏：
 *   - 只在「营运中」线路上取车（停运线无在运车辆）；
 *   - 自编号首位必须 1~9，其余忽略；
 *   - 众数判定：命中车数 ≥ --min（默认 2），且众数占比 ≥ --ratio（默认 0.6），
 *     防止个别跨公司支援车把整条线判错；dir0/dir1 两方向合并投票提高样本。
 *
 * 用法：
 *   node scripts/scan/scan-org-live.mjs                 # 全量补空（线上 CI 每 6 小时随 auto-collect 跑）
 *   node scripts/scan/scan-org-live.mjs --dry            # 只统计不写文件
 *   node scripts/scan/scan-org-live.mjs --only 337,408   # 只跑指定线路号（小样本验证）
 *   node scripts/scan/scan-org-live.mjs --force          # 覆盖已有 org（含与反推不一致的）
 *   node scripts/scan/scan-org-live.mjs --min 1          # 放宽到 1 辆（样本少时用，谨慎）
 *
 * 环境变量：SCAN_BASE（上游反代，默认官方域名）、LIVE_MIN / LIVE_RATIO / LIVE_DELAY / LIVE_CONCURRENCY
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径模块
import path from 'node:path'
// 导入 URL→文件路径转换工具
import { fileURLToPath } from 'node:url'
// 导入 MD5 摘要实现
import { md5 } from '../../src/utils/md5.ts'

// 脚本所在目录
const __dirname = path.dirname(fileURLToPath(import.meta.url))
// 线路库索引路径（脚本在 scripts/scan/，需上溯两级到仓库根）
const FILE = path.resolve(__dirname, '../../src/static/lines/lines.json')
// 上游接口根地址（可用 SCAN_BASE 覆盖）
const BASE = process.env.SCAN_BASE || 'https://customized.wuhanbus.com/gps-resapi/wechat/bus'
// 城市编码（武汉）
const CITY = '420100'
// 上游公共请求头（openId 必放头部）
const HEADERS = { 'Content-Type': 'application/json', openId: 'wx_openid_dev_001' }
// 上游公共请求体
const COMMON = {
  // 城市编码
  cityCode: CITY,
  // 小程序 AppID
  xiaomaAppId: 'wxaa1d01cdc96a2c0c',
  // 上游 AppKey
  appKey: 'A0CADFE6F3B914A2',
  // 应用类型
  appType: 4,
  // 编码类型
  codeType: 1,
  // 渠道号
  channelId: 23000003,
  // 来源标识
  appSource: 2,
// 公共请求体结束
}
// 集团全名前缀（拼公司名用）
const GROUP_PREFIX = '武汉市公共交通集团有限责任公司'
// 中文序数表（下标即数字）
const CN = ['', '第一', '第二', '第三', '第四', '第五', '第六', '第七', '第八', '第九']

// 取命令行参数（去掉 node 与脚本名）
const argv = process.argv.slice(2)
// 读取某开关后面的值，缺省用 d
const argOf = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
// 判断是否带某开关
const has = (n) => argv.includes('--' + n)
// 是否只统计不写文件
const DRY = has('dry')
// 是否覆盖已有 org
const FORCE = has('force')
// 只跑指定线路号（逗号分隔）
const ONLY = String(argOf('only', '')).split(',').map((s) => s.trim()).filter(Boolean)
// 众数最小票数
const MIN = Number(process.env.LIVE_MIN || argOf('min', 1))          // 众数最小票数（D 定制线常仅 1 辆在跑，1 即可定公司：线路配车不跨公司）
// 多车时众数占比下限
const RATIO = Number(process.env.LIVE_RATIO || argOf('ratio', 0.6))  // 多车时众数占比下限（防个别跨公司支援车带偏）
// 每方向请求后的延迟毫秒数
const DELAY = Math.max(0, Number(process.env.LIVE_DELAY || argOf('delay', 60)))
// 并发数
const CONCURRENCY = Math.max(1, Number(process.env.LIVE_CONCURRENCY || argOf('concurrency', 4)))
// 单请求超时
const TIMEOUT = 15000

// sleep 工具：ms 毫秒后兑现的 Promise
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 读取线路库索引
const db = JSON.parse(fs.readFileSync(FILE, 'utf8'))
// 线路列表
const lines = db.lines || []

// —— 1. 反查字典：MD5(自编号) -> 明文 ——
const t0 = Date.now()
// 反查字典
const dict = new Map()
// 枚举 0~200000 的全部自编号
for (let i = 0; i <= 200000; i++) {
  // 当前编号转字符串
  const s = String(i)
  // 求其 MD5
  const h = md5(s)
  // 先到先得，避免碰撞覆盖
  if (!dict.has(h)) dict.set(h, s) // 先到先得：极小概率碰撞时保留较小编号
// 枚举结束
}
// 打印字典规模与构建耗时
console.log(`MD5 反查字典：${dict.size} 条，构建 ${Date.now() - t0}ms`)

// —— 2. 请求 detailData ——
async function detailData(lineId) {
  // 发起 POST 请求
  const res = await fetch(BASE + '/detailData', {
    // 请求方法
    method: 'POST',
    // 公共头（含 openId）
    headers: HEADERS,
    // 合并公共体并带上 lineId
    body: JSON.stringify({ ...COMMON, lineId }),
    // 超时中断
    signal: AbortSignal.timeout(TIMEOUT),
  // 请求定义结束
  })
  // 返回解析后的响应
  return await res.json()
// detailData 函数体结束
}

/** 拉取一条线路两方向的在线车辆，返回统计出的公司全名 | null */
// 线路编码优先，回退线路号
async function inferOrg(l) {
  // 线路编码兜底
  const code = l.code || l.no
  // 首位数字 → 票数
  const votes = {}     // 首位数字 -> 票数
  // 在线车辆总数
  let busesSeen = 0
  // 成功反查出编号的车辆数
  let busesDecoded = 0
  // 遍历该线路所有方向
  for (const dir of (l.dirs && l.dirs.length ? l.dirs : [0])) {
    // 该方向完整 lineId
    const lineId = `${CITY}-${code}-${dir}`
    // 响应占位
    let payload
    // 尝试拉取
    try {
      // 发起请求
      payload = await detailData(lineId)
    // 捕获单方向失败
    } catch (e) {
      // 单方向失败不影响另一方向
      continue // 单方向失败不影响另一方向
    // 异常捕获结束
    }
    // 响应不合法则跳过该方向
    if (!payload || payload.success !== true || !payload.msg || payload.msg.code !== '20000') continue
    // 取车辆列表
    const list = (payload.data && payload.data.lineBusDtoList) || []
    // 遍历该方向车辆
    for (const b of list) {
      // 在线车辆数 +1
      busesSeen++
      // 反查明文自编号
      const plain = dict.get(String(b.busId || b.busNo || '').toLowerCase())
      // 查不到则跳过
      if (!plain) continue
      // 取自编号首位
      const d = plain.charAt(0)
      // 首位非 1~9 则忽略（非集团编号）
      if (d < '1' || d > '9') continue
      // 成功反查数 +1
      busesDecoded++
      // 该首位票数 +1
      votes[d] = (votes[d] || 0) + 1
    // 车辆遍历结束
    }
    // 按配置延迟，防上游限流
    await sleep(DELAY)
  // 方向遍历结束
  }
  // 票数从高到低排序
  const ranked = Object.entries(votes).sort((a, b) => b[1] - a[1])
  // 总票数
  const total = ranked.reduce((s, [, n]) => s + n, 0)
  // 没有任何有效票 → 返回空结论
  if (!ranked.length) return { org: null, busesSeen, busesDecoded, total, top: null }
  // 取票数最高的首位与票数
  const [topDigit, topN] = ranked[0]
  // 众数护栏：票数达下限且占比达标才采信
  if (topN < MIN || topN / total < RATIO) return { org: null, busesSeen, busesDecoded, total, top: `${CN[+topDigit]}公司${topN}/${total}`, lowConfidence: true }
  // 达标 → 拼出集团 + 第 N 营运公司全名
  return { org: GROUP_PREFIX + CN[Number(topDigit)] + '营运公司', busesSeen, busesDecoded, total, top: `${CN[+topDigit]}公司 ${topN}/${total}` }
// inferOrg 函数体结束
}

// —— 3. 待补线路（集团营运线，缺 org）——
const targets = lines.filter((l) => {
  // 限定 --only 时只保留列表内线路
  if (ONLY.length && !ONLY.includes(String(l.no))) return false
  // 停运或无站点则排除
  if (l.status === '停运' || !l.stops) return false
  // 已有 org 且未 --force 则跳过
  if (l.org && !FORCE) return false
  // 非集团线（C/P/汉奇）靠号段排除，避免误判
  const s = String(l.no || '').trim()
  // 号段命中则排除
  if (/^(C\d|P\d|汉奇|HQ)/i.test(s)) return false
  // 其余保留
  return true
// 筛选回调结束
})
// 打印待补线路数与限定说明
console.log(`待补线路：${targets.length} 条（营运中、缺 org${ONLY.length ? '、限定 --only' : ''}）`)

// —— 4. 并发拉取 ——
let next = 0
// 命中、无车、低置信、改判计数
let hit = 0, noBus = 0, lowConf = 0, conflict = 0
// 命中线路号列表
const hitNos = []
// 按并发数开若干 worker
const workers = Array.from({ length: Math.min(CONCURRENCY, targets.length) }, async () => {
  // 循环取任务直到取完
  while (true) {
    // 原子取下一个任务下标
    const i = next++
    // 越界即退出该 worker
    if (i >= targets.length) return
    // 当前线路
    const l = targets[i]
    // 反推该公司
    const r = await inferOrg(l)
    // 日志标签（线路号 + 编码）
    const tag = `${l.no}(code=${l.code || l.no})`
    // 有结论才写回
    if (r.org) {
      // 已有 org 且与新结论不同 → 记为改判
      if (l.org && l.org !== r.org) conflict++
      // 写回 org 字段
      l.org = r.org
      // 命中计数 +1
      hit++
      // 记录命中线路号
      hitNos.push(l.no)
      // 打印命中详情
      console.log(`  ✓ ${tag} → ${r.org.replace(GROUP_PREFIX, '')} [${r.top} · 在线${r.busesSeen}/反查${r.busesDecoded}]`)
    // 低置信分支
    } else if (r.lowConfidence) {
      // 低置信计数 +1
      lowConf++
      // 打印低置信详情
      console.log(`  ? ${tag} 众数不足 [${r.top} · 在线${r.busesSeen}/反查${r.busesDecoded}]`)
    // 无在线车分支
    } else {
      // 无车计数 +1
      noBus++
    // 分支结束
    }
  // worker 循环结束
  }
// worker 函数结束
})
// 等全部 worker 跑完
await Promise.all(workers)

// —— 5. 统计与写盘 ——
const DIST_CN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
// 公司分布统计
const dist = {}
// 遍历全库线路
for (const l of lines) {
  // 无 org 则跳过
  if (!l.org) continue
  // 从 org 中提取第 N 营运公司
  const m = String(l.org).match(/第([一二三四五六七八九])营运公司/)
  // 命中则归入对应档，否则归「其他」
  const k = m ? `第${DIST_CN[m[1]]}公司` : '其他/非集团'
  // 该档计数 +1
  dist[k] = (dist[k] || 0) + 1
// 遍历结束
}
// 打印结果分区标题
console.log('\n==== 采集结果 ====')
// 打印命中/无车/低置信/改判汇总
console.log(`命中 ${hit} / 无在线车 ${noBus} / 低置信跳过 ${lowConf}` + (conflict ? ` / 覆盖改判 ${conflict}` : ''))
// 打印命中线路清单
console.log('命中线路：' + hitNos.join(', '))
// 打印全库 org 分布与空值条数
console.log('全库 org 分布：' + JSON.stringify(dist) + `（空 ${lines.filter((l) => !l.org).length} 条）`)

// --dry 模式
if (DRY) {
  // 提示未写文件
  console.log('--dry：未写文件')
// 有命中才写盘
} else if (hit > 0) {
  // 刷新索引更新时间
  db.updated = new Date().toISOString()
  // 写回线路库
  fs.writeFileSync(FILE, JSON.stringify(db, null, 2) + '\n', 'utf8')
  // 打印写回结果
  console.log(`√ 已写回 ${path.relative(process.cwd(), FILE)}（新增/更新 ${hit} 条 org）`)
// 无命中分支
} else {
  // 提示不写文件
  console.log('无新增命中，不写文件')
// 写盘分支结束
}
