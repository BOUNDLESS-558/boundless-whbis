/**
 * 由非集团线路资产分片生成全市线网补充底图 src/static/net/network-foreign.json
 *
 * 与 network.json 同构（lines[].dirs[].p 为展平 GCJ-02 坐标），但只含蔡城 / 木兰 / 汉奇线路。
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

// 公司前缀分片：CCBnn / MLBnn / HQBnn
const files = fs.readdirSync(DIR).filter((f) => /^(CC|ML|HQ)B\d+\.json$/.test(f))
// 汇总后的线路数组
const lines = []
// 方向计数
let dirCount = 0
// 坐标点计数
let pointCount = 0
// 各公司线路条数统计
const companies = {}

// 逐个分片处理
for (const f of files) {
  // 读取并解析分片
  const j = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))
  // 逐条线路处理
  for (const [no, row] of Object.entries(j.lines || {})) {
    // 线路条目（编号 / 编码 / 方向列表）
    const entry = { no, code: no, dirs: [] }
    // 两个方向分别处理
    for (const d of ['0', '1']) {
      // 取该方向资产
      const r = row.dirs && row.dirs[d]
      // 无走向或点太少则跳过
      if (!r || !Array.isArray(r.route) || r.route.length < 4) continue
      // 只保留合法经纬度，避免 0/0 把线网拉到海里
      const p = []
      // 两两读取经纬度
      for (let i = 0; i + 1 < r.route.length; i += 2) {
        // 当前点经纬度
        const ln = Number(r.route[i]), la = Number(r.route[i + 1])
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
      // 按公司统计方向数
      companies[row.dirs[d].company] = (companies[row.dirs[d].company] || 0) + 1
    // 方向循环结束
    }
    // 有有效方向才收录线路
    if (entry.dirs.length) lines.push(entry)
  // 线路循环结束
  }
// 分片循环结束
}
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
