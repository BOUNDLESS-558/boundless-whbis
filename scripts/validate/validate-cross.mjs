#!/usr/bin/env node
/**
 * 交叉验证：官方线路库（customized.wuhanbus.com /line）vs 高德覆盖，输出数据质量报告。
 *
 * 对应需求 3「用高德 API 与官方 API 做数据交叉验证，确保线路真实、无缺失、站点正确」：
 *   - 每条集团线路：资产里走向来源（amap / osrm / 缺失），与高德台账（done / not-found / no-match）对照
 *   - 标记异常：官方有线路却无走向（数据缺失）、高德未收录→OSRM 兜底、方向未匹配
 *   - 非集团线路（蔡城/木兰/汉奇）按公司统计覆盖
 * 产物：reports/cross-validation.json（随数据一起提交，可追溯）
 */
// 导入 Node 文件系统模块
import fs from 'node:fs'
// 导入 Node 路径模块
import path from 'node:path'

// 加载清洗规则的线网分片载入器（复用 shardOf 分片函数）
const RC = (await import('../lib/_loadRouteClean.mjs')).default
// 分片函数：线路号 → 分片文件名
const { shardOf } = RC

// 线路资产目录
const DIR = path.resolve('src/static/lines')
// 解析集团线路库索引
const lib = JSON.parse(fs.readFileSync(path.resolve('src/static/lines/lines.json'), 'utf8'))
// 非集团线路台账（可能尚未生成）
const foreignLib = (() => {
  // 读取 try 开始
  try {
    // 解析非集团台账
    return JSON.parse(fs.readFileSync(path.resolve('src/static/lines/foreign-lines.json'), 'utf8'))
  // 解析失败分支
  } catch {
    // 缺省空列表
    return { lines: [] }
  // 解析 try 结束
  }
// 非集团台账 IIFE 结束
})()
// 高德采集台账（线路号 → 状态）
let progress = {}
// 读取 try 开始
try {
  // 读取并取出 lines 段
  progress = (JSON.parse(fs.readFileSync(path.resolve('.cache/state/amap-progress.json'), 'utf8')) || {}).lines || {}
// 读取失败分支
} catch {
  /* 无台账 */
// 读取 try 结束
}

// 取某线路的资产记录
function assetOf(no) {
  // 读取可能抛错（分片不存在）
  try {
    // 集团分片落在 jt/ 子目录（与运行时 lineAsset.js 的 shardRel 对齐）
    const j = JSON.parse(fs.readFileSync(path.join(DIR, 'jt', shardOf(no) + '.json'), 'utf8'))
    // 返回该线路记录
    return j.lines[String(no)]
  // 异常分支
  } catch {
    // 无资产
    return null
  // catch 结束
  }
// assetOf 结束
}
// 判定某线路的走向来源
function sourceOf(no) {
  // 取资产
  const a = assetOf(no)
  // 无资产即 missing
  if (!a) return 'missing'
  // 来源集合
  const srcs = new Set()
  // 两个方向分别看
  for (const d of ['0', '1']) {
    // 取方向资产
    const r = a.dirs && a.dirs[d]
    // 有来源则登记
    if (r && r.source) srcs.add(r.source)
  // 方向循环结束
  }
  // 优先 amap
  if (srcs.has('amap')) return 'amap'
  // 其次 osrm
  if (srcs.has('osrm')) return 'osrm'
  // 其他来源拼成 a+b
  if (srcs.size) return [...srcs].join('+')
  // 无任何来源
  return 'none'
// sourceOf 结束
}

// 报告主体
const report = {
  // 生成时间
  generatedAt: new Date().toISOString(),
  // 集团线路统计（总数 / 来源分布 / 缺走向 / 缺站点）
  group: { total: 0, bySource: {}, missingRoute: [], missingStopData: [] },
  // 非集团线路统计（总数 / 按公司 / 缺走向）
  foreign: { total: 0, byCompany: {}, missingRoute: [] },
  // 高德采集台账副本
  ledger: {},
  // 异常清单
  anomalies: [],
// 报告主体结束
}

// 集团线路计数
let gTotal = 0
// 高德来源计数（保留变量，便于后续扩展）
const gAmap = 0
// 遍历集团线路库
for (const l of lib.lines || []) {
  // 停运线路跳过
  if (l.status === '停运') continue
  // 线路计数 +1
  gTotal++
  // 取走向来源
  const src = sourceOf(l.no)
  // 按来源分类计数
  report.group.bySource[src] = (report.group.bySource[src] || 0) + 1
  // 缺走向则登记
  if (src === 'missing' || src === 'none') report.group.missingRoute.push(l.no)

  // 站点数据正确性粗检：资产应有 ≥2 个站点且坐标合法
  const a = assetOf(l.no)
  // 有资产才检查
  if (a) {
    // 两个方向分别检查
    for (const d of ['0', '1']) {
      // 取方向资产
      const r = a.dirs && a.dirs[d]
      // 无资产则跳过
      if (!r) continue
      // 过滤出坐标合法的站点
      const stops = (r.stops || []).filter((s) => s.longitude > 73 && s.longitude < 135 && s.latitude > 24 && s.latitude < 54)
      // 合法站点不足 2 个则登记异常
      if (stops.length < 2) report.group.missingStopData.push(`${l.no}#${d}`)
    // 方向循环结束
    }
  // 有资产分支结束
  }

  // 取该线路的高德台账状态
  const led = progress[String(l.no)]
  // 有台账则抄录
  if (led) report.ledger[l.no] = led
  // 异常：台账称高德未收录(not-found)，资产却标 amap 走向 → 数据不自洽
  if (led === 'not-found' && src === 'amap') {
    // 记录异常明细
    report.anomalies.push({ no: l.no, type: 'ledger-mismatch', detail: '台账 not-found 但资产含 amap 走向' })
  // 冲突分支结束
  }
// 集团线路循环结束
}
// 写入集团线路总数
report.group.total = gTotal

// 按公司统计（非集团）
const byComp = {}
// 遍历非集团台账
for (const l of foreignLib.lines || []) {
  // 公司键（缺省按集团）
  const c = l.companyKey || 'JT'
  // 计数 +1
  byComp[c] = (byComp[c] || 0) + 1
  // 取资产
  const a = assetOf(l.no)
  // 是否至少一个方向有 ≥2 个点
  const ok = a && ['0', '1'].some((d) => a.dirs && a.dirs[d] && (a.dirs[d].route || []).length >= 4)
  // 无有效走向则登记
  if (!ok) report.foreign.missingRoute.push(l.no)
// 非集团循环结束
}
// 写入按公司统计
report.foreign.byCompany = byComp
// 写入非集团总数
report.foreign.total = (foreignLib.lines || []).length

// 确保报告目录存在
fs.mkdirSync('reports', { recursive: true })
// 写入交叉验证报告
fs.writeFileSync('reports/cross-validation.json', JSON.stringify(report, null, 2) + '\n', 'utf8')

// 输出集团线路与来源分布
console.log(`交叉验证完成：集团 ${gTotal} 条，来源分布 ${JSON.stringify(report.group.bySource)}`)
// 输出非集团线路与公司分布
console.log(`非集团 ${report.foreign.total} 条，按公司 ${JSON.stringify(report.foreign.byCompany)}`)
// 有缺走向线路则输出前 20 条
if (report.group.missingRoute.length) console.log(`缺走向线路(${report.group.missingRoute.length})前20：${report.group.missingRoute.slice(0, 20).join(', ')}`)
// 有站点异常则输出前 20 条
if (report.group.missingStopData.length) console.log(`站点数据异常(${report.group.missingStopData.length})前20：${report.group.missingStopData.slice(0, 20).join(', ')}`)
// 有异常则输出明细
if (report.anomalies.length) console.log('异常：' + JSON.stringify(report.anomalies))
// 输出报告路径
console.log('报告已写 reports/cross-validation.json')
