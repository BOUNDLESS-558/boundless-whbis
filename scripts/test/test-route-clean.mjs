/**
 * 站点序列清洗回归测试（纯离线、不发请求、不写文件）
 *
 * 用线路静态资产的真实 stops（jt/cc/ml/hq 分片）当样本，
 * 验证 cleanStops 能消掉上游错误坐标造成的折返，且不误伤正常线路。
 * 用法：npm run test:routeclean
 */
// 导入 Node 文件系统模块
import fs from 'node:fs'
// 导入 Node 路径模块
import path from 'node:path'
// 导入 ESM 下的 __dirname 等价实现
import { fileURLToPath } from 'node:url'
// 加载清洗规则模块（含 cleanStops / pointsOf / routeStats / shardOf）
import RC from '../lib/_loadRouteClean.mjs'

// 取出待测函数
const { cleanStops, pointsOf, routeStats, shardOf } = RC
// 项目根目录（脚本在 scripts/test/，需上溯两级到仓库根）
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// 线路资产目录
const LINES_DIR = path.join(ROOT, 'src/static/lines')
// 四个分片目录与对应文件命名规则
const GROUPS = [
  // 集团线路分片
  { dir: 'jt', re: /^JT\d+\.json$/ },
  // 蔡城分片
  { dir: 'cc', re: /^CC\d+\.json$/ },
  // 木兰分片
  { dir: 'ml', re: /^ML\d+\.json$/ },
  // 汉奇分片
  { dir: 'hq', re: /^HQ\d+\.json$/ },
  // 新洲分片
  { dir: 'xz', re: /^XZ\d+\.json$/ },
// 分片目录配置结束
]
// 汇总样本线网
const NET = { lines: [] }
// 逐个分片目录加载
for (const g of GROUPS) {
  // 目录绝对路径
  const d = path.join(LINES_DIR, g.dir)
  // 目录不存在则跳过
  if (!fs.existsSync(d)) continue
  // 遍历目录内文件
  for (const name of fs.readdirSync(d)) {
    // 文件名不匹配则跳过
    if (!g.re.test(name)) continue
    // 解析分片
    const j = JSON.parse(fs.readFileSync(path.join(d, name), 'utf8'))
    // 逐条线路
    for (const [no, row] of Object.entries(j.lines || {})) {
      // 该线路的有效方向
      const dirs = []
      // 逐方向筛选
      for (const [dk, dr] of Object.entries(row.dirs || {})) {
        // 站点数 ≥2 才作为样本
        if ((dr.stops || []).length >= 2) dirs.push({ d: Number(dk), stops: dr.stops })
      // 方向循环结束
      }
      // 有有效方向才收录
      if (dirs.length) NET.lines.push({ no, dirs })
    // 线路循环结束
    }
  // 文件循环结束
  }
// 目录循环结束
}

// 清洗前指标累计
const before = { points: 0, jumps: 0, huge: 0, foldbacks: 0, dupPairs: 0, backs: 0, outliers: 0, dups: 0, maxJump: 0 }
// 清洗后指标累计
const after = { points: 0, jumps: 0, huge: 0, foldbacks: 0, dupPairs: 0, backs: 0, outliers: 0, dups: 0, maxJump: 0 }
// 方向计数
let dirs = 0
// 站点数发生变化的方向数
let changed = 0
// 发生重排的方向数
let reordered = 0
// 剔除的折返簇站点数
let clusterPts = 0
// 最极端样本
let worst = null

// 遍历样本线路
for (const l of NET.lines || []) {
  // 遍历方向
  for (const d of l.dirs || []) {
    // 构造标准化站点数组（缺失字段补默认值）
    const raw = (d.stops || []).map((s, i) => ({
      // 站点 ID
      stopId: s.stopId || `t${l.no}-${d.d}-${i}`,
      // 站名
      stopName: s.stopName || `站${i + 1}`,
      // 站序
      stopNo: Number.isFinite(Number(s.stopNo)) ? Number(s.stopNo) : i + 1,
      // 纬度
      latitude: s.latitude,
      // 经度
      longitude: s.longitude,
    // 映射结束
    }))
    // 站点不足 2 个则跳过
    if (raw.length < 2) continue
    // 方向计数 +1
    dirs++
    // 清洗前统计
    const b = routeStats(pointsOf(raw))
    // 执行清洗并取报告
    const { stops, report } = cleanStops(raw)
    // 清洗后统计
    const a = routeStats(pointsOf(stops))
    // 逐指标累计
    for (const k of ['points', 'jumps', 'huge', 'foldbacks', 'dupPairs', 'backs', 'outliers', 'dups']) {
      // 清洗前累加
      before[k] += (b[k] || 0)
      // 清洗后累加
      after[k] += (a[k] || 0)
    // 指标循环结束
    }
    // 更新清洗前最大单段距离
    before.maxJump = Math.max(before.maxJump, b.maxJump)
    // 更新清洗后最大单段距离
    after.maxJump = Math.max(after.maxJump, a.maxJump)
    // 站点数变化则计数
    if (stops.length !== raw.length) changed++
    // 发生重排则计数
    if (report.reordered) reordered++
    // 累加折返簇数
    clusterPts += report.clusters
    // 记录最极端样本（清洗前单段超 10km）
    if (b.maxJump > 10000 && (!worst || b.maxJump > worst.before)) {
      // 记录样本明细
      worst = { no: l.no, dir: d.d, before: b.maxJump, after: a.maxJump, removed: raw.length - stops.length }
    // 样本记录结束
    }
  // 方向循环结束
  }
// 线路循环结束
}

// 降幅百分比格式化
const pct = (n, d) => d ? `${((1 - n / d) * 100).toFixed(1)}%` : '0%'
// 输出样本规模
console.log(`样本：${dirs} 个方向 / ${before.points} 个站点坐标`)
// 输出变化摘要
console.log(`清洗后变化的方向 ${changed} 个，按 stopNo 重排 ${reordered} 个，共剔除 ${before.points - after.points} 个站点（其中折返簇 ${clusterPts} 个）`)
// 输出表头
console.log('指标'.padEnd(14), '清洗前'.padEnd(10), '清洗后'.padEnd(10), '降幅')
// 逐指标输出对比行
for (const [k, label] of [['foldbacks', '折返段(折叠)'], ['dupPairs', '整段重复坐标对'], ['huge', '瞬跳>10km'], ['jumps', '跳变>1.5km'], ['backs', '大回头>120°'], ['outliers', '孤立离群点'], ['dups', '重合<5m']]) {
  // 输出单行对比
  console.log(label.padEnd(14), String(before[k]).padEnd(10), String(after[k]).padEnd(10), pct(after[k], before[k]))
// 指标循环结束
}
// 输出最大单段距离对比
console.log('最大单段距离(m)'.padEnd(14), String(before.maxJump).padEnd(10), String(after.maxJump).padEnd(10))
// 有极端样本则输出明细
if (worst) console.log(`最极端样本：${worst.no} 路 dir${worst.dir} 单段 ${worst.before}m → ${worst.after}m（剔除 ${worst.removed} 个错误点）`)

// 分片函数：确定性 + 分布均匀
const sh = new Set()
// 收集所有线路的分片名
for (const l of NET.lines || []) sh.add(shardOf(l.no))
// 同一线路两次分片结果必须一致
if (shardOf('337') !== shardOf('337')) throw new Error('shardOf 不确定')
// 分片数量过少说明分布不均
if (sh.size < 20) throw new Error('分片分布过集中')

// 断言：只要求「错误点清零、单向长跳与真实掉头不增加、站点不被大规模误删」。
// 大回头 / 跳变里有很多是真实掉头与跨区线路，不能要求大幅下降，否则会诱导过度剔除。
if (after.outliers !== 0) throw new Error(`仍有 ${after.outliers} 个孤立离群点未剔除`)
// 重合站点需清除 90% 以上
if (after.dups > before.dups * 0.1) throw new Error('重合站点清除不足 90%')
// 大回头段不得明显增加（相邻重复同站合并后，原本被重复点挡住的掉头会显露出来，允许 ≤5 段的极小波动）
if (after.backs > before.backs + 5) throw new Error(`大回头段反而增加：${before.backs} → ${after.backs}`)
// 长跳变段不得增加
if (after.jumps > before.jumps) throw new Error('长跳变段反而增加')
// 站点剔除不得超过 5%
if (after.points < before.points * 0.95) throw new Error('剔除了超过 5% 的站点，可能误伤')
// 只剩 2 个有效站点的 D 线（上游本就残缺）仍会留下 30km+ 单向长跳，那是「一条长直线」而非折叠，
// 清洗不该删到线路消失；因此用「>10km 瞬跳段数」而不是全局 maxJump 做收敛判据。
if (after.foldbacks !== 0) throw new Error(`仍有 ${after.foldbacks} 段「甩出去再折回来」的折叠走向`)
// 真实 stops 里的 >10km 段多为跨区/残缺线路的单向长直线，不是折叠；只要求清洗后不增加
if (after.huge > before.huge) throw new Error('超 10km 单向长跳段增加')
// 最极端样本必须收敛
if (worst && worst.after > worst.before) throw new Error('最极端样本未收敛')
// 全部断言通过
console.log('\nPASS：清洗规则有效且未误伤')
