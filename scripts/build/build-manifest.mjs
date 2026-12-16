/**
 * 生成线路资产清单 src/static/lines/manifest.json（开发期索引，不进 bundle）。
 * 目的：64 个分片是运行时按需加载用的（刻意不分进 lines.json，否则首屏 bundle 膨胀），
 * 但人读/管理时不方便。这个清单把每条线的 source/snapped/几何质量汇总到一个文件，
 * 让你一眼看清全量覆盖情况，无需翻 64 个分片。
 *
 *   用法：node scripts/build/build-manifest.mjs
 * 每次跑完 scan-routes / scan-routes-amap 后重跑本脚本即可刷新。
 */
// 导入 Node 文件系统模块
import fs from 'node:fs'
// 导入 Node 路径模块
import path from 'node:path'
// 加载清洗规则的线网分片载入器（复用 routeClean 的 haversine 与展平坐标解析）
const RC = (await import('../lib/_loadRouteClean.mjs')).default
// haversine 简写
const H = RC.haversine

// 线路资产目录
const LINES_DIR = 'src/static/lines'
// 线路库索引文件
const LIB = 'src/static/lines/lines.json'
// 输出清单路径
const OUT = path.join(LINES_DIR, 'manifest.json')

// 解析线路库索引
const lib = JSON.parse(fs.readFileSync(LIB, 'utf8'))
// 线路号 → 展示名 映射
const nameOf = new Map((lib.lines || []).map((l) => [String(l.no), l.name]))
// 非集团线路的展示名也并进来，清单里不再显示 name:null
try {
  // 解析非集团线路台账
  const fl = JSON.parse(fs.readFileSync('src/static/lines/foreign-lines.json', 'utf8'))
  // 逐条登记展示名（缺失时退回线路号）
  for (const l of fl.lines || []) nameOf.set(String(l.no), l.name || l.no)
// 台账解析 try 结束
} catch (e) { /* 资产未生成时忽略 */ }

// 分片按公司分子目录（jt/cc/ml/hq）存放，递归收集所有分片文件
const files = []
// 收集到的分片相对路径
for (const sub of fs.readdirSync(LINES_DIR)) {
  // 遍历一级目录
  const dir = path.join(LINES_DIR, sub)
  // 当前子目录绝对路径
  if (!fs.statSync(dir).isDirectory()) continue
  // 非目录则跳过
  for (const f of fs.readdirSync(dir)) {
    // 遍历目录内文件
    if (/^(b|(CC|ML|HQ)B)\d+\.json$/.test(f)) files.push(path.join(sub, f))
  // 只收分片命名格式的文件
  }
// 收集文件循环结束
}
// 目录遍历结束
const summary = { total: 0, amap: 0, osrm: 0, empty: 0, shards: files.length, totalPoints: 0 }
// 汇总统计（含计数与总点数）
const foreign = { total: 0, amap: 0, shards: 0 }
// 非集团线路汇总
const lines = {}

// 逐分片统计（主循环）
for (const f of files) {
  // 逐分片统计
  const j = JSON.parse(fs.readFileSync(path.join(LINES_DIR, f), 'utf8'))
  // 解析分片
  for (const [no, row] of Object.entries(j.lines || {})) {
    // 逐条线路处理
    const dirs = {}
    // 该线路的方向明细
    let srcSet = new Set()
    // 该线路涉及的来源集合
    for (const d of ['0', '1']) {
      // 两个方向分别统计
      const r = row.dirs && row.dirs[d]
      // 取该方向资产
      if (!r) continue
      // 无资产则跳过
      summary.total++
      // 方向计数 +1
      const P = RC.fromFlat(r.route || []).map((p) => ({ lat: p.latitude, lng: p.longitude }))
      // 展平坐标转 {lat,lng} 点列
      let chord = 0
      // 断裂点数（相邻点距离 > 800m 视为断裂）
      for (let i = 0; i + 1 < P.length; i++) if (H(P[i], P[i + 1]) > 800) chord++
      // 逐段判断
      const source = r.source || (r.empty ? 'empty' : 'osrm')
      // 超过 800m 计一次断裂
      srcSet.add(source)
      // 来源判定（缺省按 empty / osrm 区分）
      summary.totalPoints += P.length
      // 登记来源
      if (source === 'amap') summary.amap++
      // 累加点数
      else if (source === 'osrm') summary.osrm++
      // 按来源分类计数
      else summary.empty++
      // 按来源分类计数（osrm）
      dirs[d] = { source, snapped: !!r.snapped, points: P.length, chord }
    // 按来源分类计数（empty）
    }
    // 写入该方向明细
    const srcs = [...srcSet]
    // 方向循环结束
    const lineSource = srcs.length === 1 ? srcs[0] : 'mixed'
    // 该线路涉及的来源集合转数组
    lines[no] = { name: nameOf.get(no) || null, source: lineSource, dirs }
  // 单来源直接用该来源，多来源标记为 mixed
  }
// 登记该线路明细
}

// 分片循环结束
const isForeignShard = (f) => /(?:^|\/)(CC|ML|HQ)B\d+\.json$/.test(f)
// 单独统计非集团线路分片
for (const f of files.filter(isForeignShard)) {
  // 是否为非集团线路分片
  foreign.shards++
  // 单独统计非集团线路
  const j = JSON.parse(fs.readFileSync(path.join(LINES_DIR, f), 'utf8'))
  // 分片计数 +1
  for (const row of Object.values(j.lines || {})) {
    // 解析分片
    for (const d of ['0', '1']) {
      // 逐条线路
      const r = row.dirs && row.dirs[d]
      // 两个方向
      if (!r) continue
      // 取方向资产
      foreign.total++
      // 无资产则跳过
      if (r.source === 'amap') foreign.amap++
    // 非集团方向计数 +1
    }
  // 来源为高德则计数 +1
  }
// 方向循环结束
}
// 幂等：内容没变就不重写（generatedAt 每次都新，若无条件写入会让 CI 每轮产生
// 「只改时间戳」的空提交）。比较时剔除 generatedAt，只看真正的资产内容。
const body = { summary, foreign, lines }
// 幂等：内容没变就不重写（generatedAt 每次都新，若无条件写入会让 CI 每轮产生
let unchanged = false
// 「只改时间戳」的空提交）。比较时剔除 generatedAt，只看真正的资产内容。
try {
  // 清单主体（不含生成时间）
  const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'))
  // 内容是否未变化
  const { generatedAt, ...rest } = prev
  // 尝试读取旧清单
  unchanged = JSON.stringify(rest) === JSON.stringify(body)
// 剔除 generatedAt 后比较
} catch (e) { /* 首次生成 */ }
// 相等即视为未变化
if (unchanged) {
  // 首次生成（无旧文件）按已变化处理
  console.log('清单内容未变化，跳过写入：', OUT)
// 未变化的处理
} else {
  // 内容未变则跳过写入
  fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), ...body }))
  // 已变化的处理
  console.log('清单已生成：', OUT)
// 写入新清单（带生成时间）
}
// 输出写入完成
console.log(JSON.stringify(summary, null, 2))
// 条件分支结束
console.log('示例 211：', JSON.stringify(lines['211']))
// 输出统计摘要
console.log('示例 232：', JSON.stringify(lines['232']))
