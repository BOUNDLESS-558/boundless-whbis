/**
 * 全量几何校验：逐方向检查「站点是否贴合走向 polyline」。
 *
 * 用途：
 *   node scripts/validate/validate-routes.mjs                    # 仅报告，不改任何文件
 *   node scripts/validate/validate-routes.mjs --unmark-stale     # 同时清理过期台账
 *   node scripts/validate/validate-routes.mjs --shard b23        # 只查一个分片
 *   node scripts/validate/validate-routes.mjs --max-dev 500      # 放宽阈值（路口微调场景）
 *
 * 这是 646 / 361 事故的防御性审计：线路改道后旧走向与新站点会差 1~3km，
 * 本脚本不发任何网络请求，纯本地扫一遍就能揪出所有「资产陈旧但台账标 done」的线。
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径模块
import path from 'node:path'
// 导入几何校验与 polyline 转换工具
import { validateStopsAgainstPolyline, routeToPoly } from '../lib/_validate.mjs'

// 取命令行参数（去掉 node 与脚本名）
const argv = process.argv.slice(2)
// 判断是否带某开关
const has = (n) => argv.includes('--' + n)
// 读取某开关后面的值，缺省用 d
const argOf = (n, d) => {
  // 定位开关下标
  const i = argv.indexOf('--' + n)
  // 下一个参数存在且不是开关才算值，否则回退默认
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d
// argOf 定义结束
}
// 走向资产根目录
const OUT = path.resolve(argOf('out', 'src/static/lines'))
// 采集进度台账路径
const PROGRESS = path.resolve(argOf('progress', '.cache/state/amap-progress.json'))
// 只查单个分片（空串表示全量）
const ONLY_SHARD = argOf('shard', '')
// 站点偏离阈值（米），默认 200
const MAX_DEV = Number(argOf('max-dev', 200))
// 是否顺手清理过期台账
const UNMARK_STALE = has('unmark-stale')

// ── 加载所有分片（按公司分子目录 jt/cc/ml/hq，递归收集）──
const shards = {}
// 遍历走向根目录下每个子项
for (const sub of fs.readdirSync(OUT)) {
  // 拼出子项绝对路径
  const dir = path.join(OUT, sub)
  // 不是目录（文件）则跳过
  if (!fs.statSync(dir).isDirectory()) continue
  // 遍历子目录下的文件
  for (const f of fs.readdirSync(dir)) {
    // 非 json 文件跳过
    if (!f.endsWith('.json')) continue
    // 尝试解析该分片
    try {
      // 读取并解析 json
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
      // 结构合法（含 lines）才收进分片表
      if (j && j.lines) shards[sub + '/' + f] = j
    // 解析失败视为损坏，跳过
    } catch (e) { /* 跳过损坏 */ }
  // 文件遍历结束
  }
// 子目录遍历结束
}

// ── 加载进度台账 ──
let progress = { lines: {} }
// 台账文件存在才读
if (fs.existsSync(PROGRESS)) {
  // 解析失败则保持空台账
  try { const j = JSON.parse(fs.readFileSync(PROGRESS, 'utf8')); if (j.lines) progress.lines = j.lines } catch (e) {}
// 台账加载结束
}

// 统计：方向总数、通过数、异常线路号集合
let totalDirs = 0, okDirs = 0, staleLines = new Set()
// 异常明细列表
const issues = []

// 遍历每个分片
for (const [shardName, shard] of Object.entries(shards)) {
  // 遍历分片内的每条线路
  for (const [no, line] of Object.entries(shard.lines || {})) {
    // 无方向数据则跳过
    if (!line.dirs) continue
    // 遍历该线路的每个方向
    for (const [d, dir] of Object.entries(line.dirs)) {
      // 方向总数 +1
      totalDirs++
      // 只校验 amap 走向：OSRM 兜底是驾车近似，站点偏离大是正常的，不在本校验范围
      if (dir.source !== 'amap') continue
      // 站点或走向点不足 2 个无法校验，跳过
      if (!dir.stops || dir.stops.length < 2 || !dir.route || dir.route.length < 2) continue
      // 把走向点转成 polyline 结构
      const poly = routeToPoly(dir.route)
      // 校验站点与 polyline 的贴合度
      const r = validateStopsAgainstPolyline(dir.stops, poly, { maxDeviation: MAX_DEV })
      // 通过则计数并进入下一方向
      if (r.ok) { okDirs++; continue }
      // 记录该线路号存在异常
      staleLines.add(no)
      // 收集一条异常明细
      issues.push({
        // 分片名、线路号、方向
        shard: shardName, no, dir: d,
        // 数据来源
        source: dir.source,
        // 最大偏离（保留整数）
        maxDev: r.maxDeviation.toFixed(0),
        // 偏离最大的站点名
        worst: r.worstStop,
        // 站序是否单调
        monotonic: r.monotonic,
        // 整体方向是否一致
        direction: r.direction,
        // 起点站名
        startStop: dir.base && dir.base.startStop,
        // 终点站名
        endStop: dir.base && dir.base.endStop,
        // 台账是否已标 done
        wasDone: progress.lines[String(no)] === 'done',
      // 明细对象结束
      })
    // 方向遍历结束
    }
  // 线路遍历结束
  }
// 分片遍历结束
}

// ── 报告 ──
console.log(`\n═══════════════════════════════════════`)
// 报告标题：含当前阈值
console.log(`线路资产几何校验（阈值 ${MAX_DEV}m）`)
// 分隔线
console.log(`═══════════════════════════════════════`)
// 汇总：分片数、方向总数、通过数、异常数
console.log(`分片 ${Object.keys(shards).length} 个，方向总数 ${totalDirs}，通过 ${okDirs}，异常 ${issues.length}`)
// 列出涉及异常的线路号（升序）
console.log(`涉及线路 ${staleLines.size} 条：${[...staleLines].sort((a, b) => a - b).join(', ')}`)

// 有异常才打明细
if (issues.length) {
  // 明细分区标题
  console.log(`\n── 异常明细 ──`)
  // 按偏离从大到小排
  issues.sort((a, b) => b.maxDev - a.maxDev)
  // 逐条打印异常
  for (const r of issues) {
    // 台账已标 done 的加标记
    const flag = r.wasDone ? ' [台账done]' : ''
    // 打印分片、线路、方向、偏离、站点、站序、方向一致性
    console.log(`  ${r.shard} ${r.no} dir${r.dir} 偏离${r.maxDev}m @${r.worst} 站序:${r.monotonic?'OK':'乱'} 方向:${r.direction}${flag}`)
    // 打印起讫站
    console.log(`      ${r.startStop} → ${r.endStop}`)
  // 明细循环结束
  }
// 异常分支结束
}

// ── 撤销过期台账 ──
if (UNMARK_STALE && staleLines.size) {
  // 已移除条数
  let removed = 0
  // 逐条过期线路号
  for (const no of staleLines) {
    // 台账里有记录才删
    if (progress.lines[String(no)]) {
      // 从台账删除该线路
      delete progress.lines[String(no)]
      // 计数 +1
      removed++
    // 存在性判断结束
    }
  // 循环结束
  }
  // 刷新台账更新时间
  progress.updated = new Date().toISOString()
  // 确保台账目录存在
  fs.mkdirSync(path.dirname(PROGRESS), { recursive: true })
  // 写回台账文件
  fs.writeFileSync(PROGRESS, JSON.stringify(progress, null, 2) + '\n', 'utf8')
  // 打印移除结果
  console.log(`\n已从台账移除 ${removed} 条过期线路，下一轮采集自动重拉。`)
// 清理分支结束
}

// 只报告未清理时给使用提示
if (issues.length && !UNMARK_STALE) {
  // 提示可加 --unmark-stale 一键清除
  console.log(`\n提示：加 --unmark-stale 一键清除这些线路的台账记录，下一轮采集会重新拉高德走向。`)
// 提示分支结束
}
// 结尾空行
console.log('')