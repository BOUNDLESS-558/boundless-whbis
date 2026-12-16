/**
 * 由线路静态资产（站点 + 走向）生成全市线网底图 src/static/net/network.json
 *
 * 旧 network.json 来自 /line 站点坐标串的站间直连，缺贴路几何、无站名。
 * 本生成器改用各线路分片里的 stops + route（高德官方轨迹 / OSRM 吸附），
 * 并经 src/utils/routeClean.ts（唯一清洗真源）清洗站点与抽稀几何，
 * 产出与 cityBus.normalizeNet() 兼容的同构数据：lines[].dirs[].p 为展平经纬度。
 *
 * 用法：node scripts/build/build-net-from-assets.mjs
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径模块
import path from 'node:path'
// 导入 URL→文件路径转换工具
import { fileURLToPath } from 'node:url'
// 导入站点清洗模块（唯一真源）
import rc from '../lib/_loadRouteClean.mjs'

// 项目根目录（脚本在 scripts/build/，需上溯两级到仓库根）
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// 线路资产根目录
const LINES_DIR = path.resolve(ROOT, 'src/static/lines')
// 线网底图输出路径
const OUT = path.resolve(ROOT, 'src/static/net/network.json')

// 四个公司分片目录及其文件命名规则
const GROUPS = [
  // 集团线 bNN.json
  { dir: 'jt', re: /^b\d+\.json$/ },
  // 蔡城 CCBNN.json
  { dir: 'cc', re: /^CCB\d+\.json$/ },
  // 木兰 MLBNN.json
  { dir: 'ml', re: /^MLB\d+\.json$/ },
  // 汉奇 HQBNN.json
  { dir: 'hq', re: /^HQB\d+\.json$/ },
// 分组定义结束
]
// 待处理文件列表
const files = []
// 遍历每个公司分组
for (const g of GROUPS) {
  // 拼出分片目录绝对路径
  const d = path.join(LINES_DIR, g.dir)
  // 目录不存在则跳过
  if (!fs.existsSync(d)) continue
  // 遍历目录下所有文件
  for (const name of fs.readdirSync(d)) {
    // 命中该分组命名规则才收集
    if (g.re.test(name)) files.push(path.join(d, name))
  // 文件遍历结束
  }
// 分组遍历结束
}

// 线网线路列表
const lines = []
// 方向总数统计
let dirCount = 0
// 点总数统计
let pointCount = 0
// 已收录线路号集合（去重）
const seen = new Set()
// 整体经纬度包围盒（初值取反极值）
const bbox = { minLng: Infinity, minLat: Infinity, maxLng: -Infinity, maxLat: -Infinity }

// 把扁平经纬度数组过滤为合法点列
function validFlat(arr) {
  // 合法点容器
  const out = []
  // 每两个数组成一个坐标
  for (let i = 0; i + 1 < arr.length; i += 2) {
    // 读成数值型经纬度
    const lng = Number(arr[i]), lat = Number(arr[i + 1])
    // 非有限数（NaN/Infinity）丢弃
    if (!isFinite(lng) || !isFinite(lat)) continue
    // 超出中国经纬度范围丢弃（防脏数据）
    if (lng < 73 || lng > 135 || lat < 24 || lat > 54) continue
    // 收进合法点列
    out.push([lng, lat])
  // 遍历结束
  }
  // 返回合法点列
  return out
// validFlat 函数体结束
}

// 遍历全部待处理分片文件
for (const file of files) {
  // 读取并解析分片
  const j = JSON.parse(fs.readFileSync(file, 'utf8'))
  // 遍历分片内的线路
  for (const [no, row] of Object.entries(j.lines || {})) {
    // 已收录过的线路号跳过（先到先得）
    if (seen.has(no)) continue
    // 构造该线路的线网条目
    const entry = { no: String(no), code: String(no), dirs: [] }
    // 遍历上下行两个方向
    for (const d of ['0', '1']) {
      // 取该方向资产
      const dir = row.dirs && row.dirs[d]
      // 该方向缺失则跳过
      if (!dir) continue
      // 站点清洗是唯一真源；route 优先（贴路几何），缺失时退化为清洗后的站点连线
      const stops = rc.cleanStops(dir.stops || []).stops
      // 清洗后的站点坐标点列
      const stopPts = rc.pointsOf(stops)
      // 优先用 route 贴路几何
      let pts = validFlat(dir.route || []).map(([lng, lat]) => ({ lng, lat }))
      // 无 route 时退化为站点连线
      if (!pts.length) pts = stopPts
      // 点不足两个无法成线，跳过
      if (pts.length < 2) continue
      // 线网底图只需城市级骨架，~20m 容差抽稀，避免 10 万+ 点拖慢首屏
      pts = rc.simplify(pts, 0.0004)
      // 转成扁平经纬度数组
      const p = rc.toFlat(pts)
      // 抽稀后不足两点，跳过
      if (p.length < 4) continue
      // 收进该方向（方向号 + 展平点列）
      entry.dirs.push({ d: Number(d), p })
      // 方向计数 +1
      dirCount++
      // 累加点总数
      pointCount += p.length / 2
      // 遍历本方向所有点更新包围盒
      for (let i = 0; i + 1 < p.length; i += 2) {
        // 更新经度最小/最大
        bbox.minLng = Math.min(bbox.minLng, p[i]); bbox.maxLng = Math.max(bbox.maxLng, p[i])
        // 更新纬度最小/最大
        bbox.minLat = Math.min(bbox.minLat, p[i + 1]); bbox.maxLat = Math.max(bbox.maxLat, p[i + 1])
      // 点遍历结束
      }
    // 方向遍历结束
    }
    // 有方向数据才收录该线路并登记去重
    if (entry.dirs.length) { lines.push(entry); seen.add(no) }
  // 线路遍历结束
  }
// 分片遍历结束
}

// 线路号按中文数字序排序，便于展示
lines.sort((a, b) => String(a.no).localeCompare(String(b.no), 'zh', { numeric: true }))

// 输出线网对象
const out = {
  // 城市编码
  city: '420100',
  // 城市名
  cityName: '武汉',
  // 生成时间戳
  updated: new Date().toISOString(),
  // 数据来源说明
  source: '线路静态资产 stops + route（高德官方轨迹 / OSRM 贴路吸附），经 routeClean.js 清洗生成',
  // 经纬度包围盒
  bbox,
  // 线路条数
  count: lines.length,
  // 方向总数
  dirCount,
  // 点总数（以点计）
  stopCount: pointCount,
  // 线路明细
  lines,
// 输出对象结束
}
// 确保输出目录存在
fs.mkdirSync(path.dirname(OUT), { recursive: true })
// 写盘（单行 JSON + 换行）
fs.writeFileSync(OUT, JSON.stringify(out) + '\n', 'utf8')
// 打印输出路径
console.log(`已生成 ${OUT}`)
// 打印统计摘要
console.log(JSON.stringify({ count: lines.length, dirCount, pointCount }, null, 2))
