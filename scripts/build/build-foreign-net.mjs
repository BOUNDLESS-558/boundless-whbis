/**
 * 由非集团线路资产分片生成全市线网补充底图 src/static/net/network-foreign.json
 *
 * 与 network.json 同构（lines[].dirs[].p 为展平 GCJ-02 坐标），但只含蔡城 / 木兰 / 汉奇 / 新洲 / 协力线路。
 * 单独成文件而不是直接并进 network.json：集团线网由 scan:net 生成，重跑不会覆盖这部分；
 * 运行时由 cityBus.loadCityNet() 在「其它公交公司」开关开启时按需合并，关闭时零请求。
 *
 * 用法：node scripts/build/build-foreign-net.mjs   （跑完 scan-foreign.mjs 后执行）
 */
// 导入 Node 文件系统模块
import fs from 'node:fs'
// 导入 Node 路径模块
import path from 'node:path'

// 线路资产目录
const DIR = path.resolve('src/static/lines')
// 输出文件路径
const OUT = path.resolve('src/static/net/network-foreign.json')
// 非集团线路台账（提供线路条数校验）
const LIB = JSON.parse(fs.readFileSync(path.resolve('src/static/lines/foreign-lines.json'), 'utf8'))

// 公司分片目录（分片已按公司分子目录存放：蔡城 / 木兰 / 汉奇 / 新洲 / 协力 / 尧康 / 江夏 / 盛世通）
const GROUPS = ['cc', 'ml', 'hq', 'xz', 'xl', 'yk', 'jc', 'ss']
// 收集到的分片绝对路径
const files = []
// 遍历公司目录
for (const g of GROUPS) {
  // 目录绝对路径
  const d = path.join(DIR, g)
  // 目录不存在则跳过
  if (!fs.existsSync(d)) continue
  // 只收该公司的分片命名
  const re = new RegExp('^' + g.toUpperCase() + '\\d+\\.json$')
  // 遍历目录内文件
  for (const f of fs.readdirSync(d)) if (re.test(f)) files.push(path.join(d, f))
// 公司目录循环结束
}
// 汇总后的线路数组
const lines = []
// 方向计数
let dirCount = 0
// 坐标点计数
let pointCount = 0
// 各公司线路条数统计
const companies = {}

// 逐个分片处理
for (const fp of files) {
  // 读取并解析分片
  const j = JSON.parse(fs.readFileSync(fp, 'utf8'))
  // 逐条线路处理
  for (const [no, row] of Object.entries(j.lines || {})) {
    // 线路条目（编号 / 编码 / 方向列表）
    const entry = { no, code: no, dirs: [] }
    // 两个方向分别处理
    for (const d of ['0', '1']) {
      // 取该方向资产
      const r = row.dirs && row.dirs[d]
      // 无该方向数据则跳过
      if (!r) continue
      // 连点源：优先走向坐标；缺失时退化为站点顺序连线（掌上公交只给站点不给走向）
      const src = Array.isArray(r.route) && r.route.length >= 4
        ? r.route
        : (r.stops || []).flatMap((s) => [Number(s.longitude), Number(s.latitude)])
      // 连点源不足两点则跳过
      if (src.length < 4) continue
      // 只保留合法经纬度，避免 0/0 把线网拉到海里
      const p = []
      // 两两读取经纬度
      for (let i = 0; i + 1 < src.length; i += 2) {
        // 当前点经纬度
        const ln = Number(src[i]), la = Number(src[i + 1])
        // 仅保留中国境内合法坐标
        if (ln > 73 && ln < 135 && la > 24 && la < 54) p.push(ln, la)
      // 坐标对循环结束
      }
      // 不足两点则跳过该方向
      if (p.length < 4) continue
      // 记录该方向走向
      entry.dirs.push({ d: Number(d), p })
      // 累加点数
      pointCount += p.length / 2
      // 方向计数 +1
      dirCount++
      // 公司缩写（缺失记为 ?）
      const ck = row.dirs[d].company || '?'
      // 按公司统计方向数
      companies[ck] = (companies[ck] || 0) + 1
    // 方向循环结束
    }
    // 有有效方向才收录线路
    if (entry.dirs.length) lines.push(entry)
  // 线路循环结束
  }
// 分片循环结束
}
// 按线路号去重：公司调整后同一线路可能同时留在旧分片与新分片（如 P35 曾在 ml、现属 xl），
// 保留走向点更多的版本，避免线网重复绘制
const dedup = new Map()
// 逐条比较同号线路
for (const entry of lines) {
  // 该号已有的版本
  const prev = dedup.get(entry.no)
  // 已有点数（每方向 p 数组长度之和）
  const pts = (e) => e.dirs.reduce((n, d) => n + d.p.length, 0)
  // 首次出现或新版本更完整时替换
  if (!prev || pts(entry) > pts(prev)) dedup.set(entry.no, entry)
// 去重循环结束
}
// 用去重结果替换原数组
lines.splice(0, lines.length, ...dedup.values())
// 按线路号自然序排序（中文语境、数字感知）
lines.sort((a, b) => a.no.localeCompare(b.no, 'zh', { numeric: true }))

// 输出对象
const out = {
  // 城市编码 / 名称 / 生成时间
  city: '420100', cityName: '武汉', updated: new Date().toISOString(),
  // 数据来源说明
  source: '高德地图 /v3/bus/linename（经 scan-foreign.mjs 采集，本文件由 build-foreign-net.mjs 生成）',
  // 用途说明
  note: '非武汉公交集团线路的线网补充；仅在「其它公交公司」开关开启时由 cityBus.js 合并加载',
  // 线路数 / 方向数 / 点数
  count: lines.length, dirCount, stopCount: pointCount,
  // 台账条数 / 公司统计 / 线路明细
  libCount: LIB.count, companies, lines,
// 输出对象结束
}
// 写盘（末尾补换行）
fs.writeFileSync(OUT, JSON.stringify(out) + '\n', 'utf8')
// 输出生成路径
console.log(`已生成 ${OUT}`)
// 输出统计摘要
console.log(JSON.stringify({ count: lines.length, dirCount, stopCount: pointCount, companies }, null, 2))
