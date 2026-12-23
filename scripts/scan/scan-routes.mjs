/**
 * 线路资产生成器：一次扫描两用（站点明细 + 离线算好的走向几何）
 *
 * 产物 src/static/lines/jt/JTNN.json（64 个哈希分片），每条线路：
 *   { no, dirs: { "0": { base, stops, route, snapped, source, algo, attempts, clean }, "1": {...} } }
 *   - base    : /line 的 lineDetailBaseDto 原样（LineStops 展示用）
 *   - stops   : 清洗后的精简站点明细（字段名与 stopDetailList 一致，LineMap / LineStops 零改动接入）
 *   - route   : 展平 [lng,lat,...] 的 GCJ-02 走向几何
 *   - snapped : true = 已有可用走向（amap 或 osrm）；false = 清洗后的站点连线（运行时后台补算）
 *   - source  : 'osrm' = 本脚本（B，免 Key 驾车路网近似）| 'amap' = scan-routes-amap.mjs（A，官方公交轨迹）
 *   - algo    : 本行所用算法版本（B=VERSION；A 写入更高值）。版本不匹配则重算，保证旧资产随算法升级刷新
 *
 * 为什么离线算：运行时那条链路是「逐站对独立规划 + 四级兜底」，受 OSRM 公共 demo
 * 限速与修复预算影响，会出现「一段贴路、一段长弦」的锯齿。离线可以慢慢跑、重试、
 * 断点续跑，把结果固化成静态资产：运行时 0 次 OSRM 请求，几何稳定可复现。
 *
 * A+B 混合：优先用高德官方公交轨迹（scan-routes-amap.mjs，需 Key，仅本地一次性采集，
 * 不进前端/仓库）；高德未收录的线路回退本脚本的 OSRM 贴路。本脚本永不覆盖 source:'amap'
 * 的行（A 是更优源），A 也只在 --force 时才重写自己的行。
 *
 * 只用免 Key 的 OSRM 公共服务（router.project-osrm.org），不依赖任何高德 Key / 付费服务。
 * 坐标口径：上游 /line 与高德瓦片都是 GCJ-02，OSRM 只认 WGS-84，故 GCJ→WGS 查询、
 * 结果 WGS→GCJ 后再落盘（与 src/utils/osrm.js 一致）。
 *
 * 用法：
 *   node scripts/scan/scan-routes.mjs --only 337,221,261,287 --no-route   # 小样本：只拉站点+清洗，不算路
 *   node scripts/scan/scan-routes.mjs --only 337                            # 含 OSRM 贴路（免 Key）
 *   node scripts/scan/scan-routes.mjs --no-route                           # 全量：先出站点资产（快）
 *   node scripts/scan/scan-routes.mjs                                      # 全量：补算贴路（慢，可续跑）
 *   node scripts/scan/scan-routes.mjs --limit 200 --force                  # 分批重算
 *   node scripts/scan/scan-routes.mjs --dry --only 337                     # 只统计不落盘
 *
 * 断点续跑：已存在且有效的方向会跳过；--no-route 产出的站点会被复用（不重复请求 /line），
 * 再跑一次不带 --no-route 即可把 snapped:false 升级为贴路几何。--force 强制全部重来。
 */
// 导入 Node 文件系统模块
import fs from 'node:fs'
// 导入 Node 路径处理模块
import path from 'node:path'
// 导入 Node 加密模块
import crypto from 'node:crypto'
// 导入线路清洗工具模块
import RC from '../lib/_loadRouteClean.mjs'
// 导入坐标转换与几何计算函数
import { gcj02ToWgs84, wgs84ToGcj02, haversine, maxExcursion } from '../lib/_geo.mjs'

// 从工具模块解构清洗与分片函数
const { cleanStops, pointsOf, simplify, toFlat, shardOf } = RC

// ── 上游 /line（与 scripts/scan/scan-lines.mjs 同协议，见 AGENTS.md 三条铁律）──
const BASE = process.env.SCAN_BASE || 'https://customized.wuhanbus.com/gps-resapi/wechat/bus'
// 定义城市代码常量
const CITY = '420100'
// 定义上游请求公共请求头
const HEADERS = { 'Content-Type': 'application/json', openId: 'wx_openid_dev_001' }
// 定义上游接口公共请求参数对象
const COMMON = {
  // 公共参数：城市代码
  cityCode: CITY,
  // 公共参数：小马应用标识
  xiaomaAppId: 'wxaa1d01cdc96a2c0c',
  // 公共参数：应用密钥
  appKey: 'A0CADFE6F3B914A2',
  // 公共参数：应用类型
  appType: 4,
  // 公共参数：编码类型
  codeType: 1,
  // 公共参数：渠道编号
  channelId: 23000003,
  // 公共参数：应用来源
  appSource: 2,
// 结束公共参数对象
}

// ── OSRM 公共 demo（免 Key）──
const OSRM = 'https://router.project-osrm.org/route/v1/driving'
// 定义单批途经点最大数量
const MAX_WAYPOINTS = 18
// 定义抽稀容差，约六米
const SIMPLIFY_TOL = 0.00006 // ≈ 6.6m，与 src/utils/osrm.js 一致
// 定义 OSRM 请求超时时间
const OSRM_TIMEOUT = 12000

// ── 参数 ──
const argv = process.argv.slice(2)
// 定义读取命名参数的箭头函数
const argOf = (name, dflt) => {
  // 查找指定参数在 argv 中的位置
  const i = argv.indexOf('--' + name)
  // 参数存在且值不以双横线开头则返回该值
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1]
  // 否则返回默认值
  return dflt
// 结束参数读取函数
}
// 定义判断是否包含某开关的函数
const has = (name) => argv.includes('--' + name)
// 计算线路库文件路径
const LIB = path.resolve(argOf('lib', 'src/static/lines/lines.json'))
// 计算输出目录路径
const OUT = path.resolve(argOf('out', 'src/static/lines'))
// 解析需要单独处理的线路编号列表
const ONLY = String(argOf('only', '')).split(',').map((s) => s.trim()).filter(Boolean)
// 解析本轮最大方向数量，零表示不限
const LIMIT = Math.max(0, Number(argOf('limit', 0)))
// 解析并发数参数，至少为一
const CONCURRENCY = Math.max(1, Number(argOf('concurrency', 6)))
// 解析上游请求间隔参数并取非负
const DELAY = Math.max(0, Number(argOf('delay', 60)))
// 解析 OSRM 请求间隔参数并取非负
const OSRM_DELAY = Math.max(0, Number(argOf('osrm-delay', 300)))
// 解析不算路开关
const NO_ROUTE = has('no-route')
// 解析强制重算开关
const FORCE = has('force')
// 解析试运行开关
const DRY = has('dry')
// 增量变化检测：强制重新探测上游 /line，按站点序列签名与基线比对，
// 仅对「站点变化的线路」刷新 stops 并登记到 .cache/state/changed-lines.txt，
// 供 scan-routes-amap.mjs --only-changed 增量重拉高德走向（省配额，实现「线路更新后获取最新走向」）。
const DETECT = has('detect-changes')
// 计算站点签名基线文件路径
const SIG_PATH = path.resolve(argOf('sig', 'scripts/.stops-sig.json'))
// 计算变化线路清单输出路径
const CHANGED_PATH = path.resolve(argOf('changed', '.cache/state/changed-lines.txt'))
// 创建站点签名存储对象
const sigStore = {}
// 记录签名基线快照用于幂等写入
let sigSnapshot = ''
// 定义加载签名基线函数
function loadSig() {
  // 尝试读取并解析签名文件
  try {
    // 解析签名文件 JSON 内容
    const j = JSON.parse(fs.readFileSync(SIG_PATH, 'utf8'))
    // 将已存签名合并进内存存储
    if (j && typeof j === 'object') Object.assign(sigStore, j)
  // 捕获首次运行或解析异常
  } catch (e) { /* 首次运行：空基线 */ }
  // 记录当前签名快照
  sigSnapshot = JSON.stringify(sigStore)
// 结束加载函数
}
// 定义保存签名基线函数
function saveSig() {
  // 试运行模式不写签名文件
  if (DRY) return
  // 生成当前签名快照
  const snap = JSON.stringify(sigStore)
  // 内容未变化则跳过写入
  if (snap === sigSnapshot) return
  // 更新签名快照
  sigSnapshot = snap
  // 确保目录存在后写入签名文件
  try { fs.mkdirSync(path.dirname(SIG_PATH), { recursive: true }); fs.writeFileSync(SIG_PATH, snap + '\n', 'utf8') } catch (e) {}
// 结束保存函数
}
// 站点序列签名：站 id 优先，回退站名，避免纯改名（同 id）误判为变化
function sigOf(stops) {
  // 按站编号或站名拼接签名源串
  const s = (stops || []).map((x) => `${x.stopId || ''}:${x.stopName || ''}`).join('|')
  // 计算签名源串的 MD5 并截取前十六位
  return crypto.createHash('md5').update(s).digest('hex').slice(0, 16)
// 结束签名函数
}
// 创建变化线路集合
const changedSet = new Set()
// 算法版本：v3 = stripLoops 多回环切除 + 保护环线；v4 = 坏 leg「加 1/3、2/3 途经点重试」
// 修复（消灭 211 型直线弦）；v5 = 后处理插值补密稀疏段（DENSIFY_MAX_DIST=50m）
// v6 = 短距段（≤800m）跳过 OSRM 直接站点连线（消除算路偏差），长距 OSRM 更严格质检
// v7 = 修正 v6：长距段必须用 OSRM 贴路（2km 站点直连会斜穿街区），去掉整体回退
// v8 = map-matching 质检：长距段被拉成直线（偏离<50m）时判定 match 不可信，退回 /route
// v9 = 长距段改用独立 /route(overview=full) 顶层 geometry（steps geometry 偶发为空导致回退直连）
// v10 = 长距段绕路质检：绕行比 >2.5 且站距<1.5km 时回退站点直连（消除 OSRM 单行道大绕行）
// v11 = 分段 map-matching：整线 /match 因 URL 过长 TooBig，改为 6 点重叠块逐段匹配，
//        还原站点间道路弯折（通用「补点」方案，根治自绘底图模式的斜穿）
// v12 = stripLoops 改用绕行比判据（segLen>gap*6），删除 map-match 吸附错误产生的 1~2km 回环
const VERSION = 12
// 定义短距站点直连阈值
const SHORT_SEG_THRESHOLD = 800   // 米：站距低于此值直接用站点连线，不请求 OSRM
// 定义插值补密的最大点间距
const DENSIFY_MAX_DIST = 50 // 米：后处理插值阈值——相邻点间距超过此值则插入中间点

// 定义基于定时器的休眠函数
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * 后处理插值：将相邻点间距超过 maxDist 的路段用线性插值补密
 * 用于提高视觉渲染质量，不改变路径几何形状。
 */
// 定义后处理插值函数
function densifyRoute(pts, maxDist) {
  // 点位不足则原样返回
  if (!pts || pts.length < 2) return pts
  // 初始化输出点列并放入首点
  const out = [pts[0]]
  // 从第二点开始遍历
  for (let i = 1; i < pts.length; i++) {
    // 取出输出点列最后一个点
    const prev = out[out.length - 1]
    // 取出当前输入点
    const curr = pts[i]
    // 计算两点球面距离
    const dist = haversine(prev, curr)
    // 间距不超过阈值则进入直取分支
    if (dist <= maxDist) {
      // 直接加入当前点
      out.push(curr)
    // 否则进入插值分支
    } else {
      // 计算需要切分的段数
      const nSegs = Math.max(2, Math.ceil(dist / maxDist))
      // 计算纬度增量
      const dLat = (curr.lat - prev.lat) / nSegs
      // 计算经度增量
      const dLon = (curr.lng - prev.lng) / nSegs
      // 遍历插入中间点
      for (let j = 1; j < nSegs; j++) {
        // 按线性插值构造中间点并加入
        out.push({ lat: prev.lat + dLat * j, lng: prev.lng + dLon * j })
      // 结束中间点遍历
      }
      // 加入当前点
      out.push(curr)
    // 结束插值分支
    }
  // 结束遍历
  }
  // 返回补密后的点列
  return out
// 结束插值函数
}

/** 探测一个方向，返回完整 stopDetailList（不是只有坐标串） */
// 定义探测上游线路详情的函数
async function probe(code, dir) {
  // 最多重试三次
  for (let attempt = 0; attempt < 3; attempt++) {
    // 进入单次请求尝试
    try {
      // 向下游 line 接口发起 POST 请求
      const res = await fetch(BASE + '/line', {
        // 指定请求方法
        method: 'POST',
        // 指定请求头
        headers: HEADERS,
        // 拼接线路编号作为请求体
        body: JSON.stringify({ ...COMMON, lineCode: `${CITY}-${code}-${dir}` }),
        // 设置请求超时信号
        signal: AbortSignal.timeout(15000),
      // 结束请求参数
      })
      // 解析响应 JSON
      const payload = await res.json()
      // 判断响应是否成功且业务码正确
      if (payload && payload.success === true && payload.msg && payload.msg.code === '20000') {
        // 取出业务数据对象
        const data = payload.data || {}
        // 返回基础信息与站点明细
        return { ok: true, base: data.lineDetailBaseDto || {}, stops: data.stopDetailList || [] }
      // 结束成功分支
      }
      // 取出业务错误信息
      const msg = (payload && payload.msg && payload.msg.message) || ''
      // 判断是否为线路不存在或特定业务码
      if (/线路找不到|不存在/.test(msg) || (payload && payload.msg && payload.msg.code === '3014')) {
        // 返回未找到结果
        return { ok: false, reason: 'notfound' }
      // 结束未找到分支
      }
      // 末次尝试返回带业务原因的失败
      if (attempt === 2) return { ok: false, reason: 'biz:' + msg }
    // 捕获请求异常
    } catch (e) {
      // 末次尝试返回带网络原因的失败
      if (attempt === 2) return { ok: false, reason: 'net:' + (e && e.message ? e.message : e) }
    // 结束异常捕获
    }
    // 按尝试次数递增退避等待
    await sleep(600 * (attempt + 1))
  // 结束重试循环
  }
  // 重试耗尽后返回失败
  return { ok: false, reason: 'retry-exhausted' }
// 结束探测函数
}

/** 简易并发池：保持顺序收集结果，单条失败不中断整体 */
// 定义简易并发池函数
async function pool(items, worker, concurrency) {
  // 创建按输入长度排列的结果数组
  const out = new Array(items.length)
  // 初始化下一个待处理下标
  let next = 0
  // 按并发数创建若干执行协程
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    // 协程进入死循环取任务
    while (true) {
      // 取出并递增任务下标
      const i = next++
      // 下标越界则结束该协程
      if (i >= items.length) return
      // 执行任务并保存结果到对应位置
      out[i] = await worker(items[i], i)
      // 存在间隔则等待
      if (DELAY) await sleep(DELAY)
    // 结束死循环
    }
  // 结束协程创建
  })
  // 等待所有协程完成
  await Promise.all(runners)
  // 返回结果数组
  return out
// 结束并发池函数
}

// OSRM demo 会限速断连：所有算路请求串行排队，每次之间留间隔
let osrmTail = Promise.resolve()
// 定义串行排队执行算路的函数
function queueOsrm(fn) {
  // 把任务追加到队列尾部
  const run = osrmTail.then(async () => {
    // 执行传入的算路函数
    const r = await fn()
    // 存在间隔则等待
    if (OSRM_DELAY) await sleep(OSRM_DELAY)
    // 返回算路结果
    return r
  // 结束队列任务定义
  })
  // 更新队尾为忽略异常后的链
  osrmTail = run.catch(() => {})
  // 返回本次任务结果
  return run
// 结束排队函数
}

/** 一批途经点（≤18）→ 逐 leg 的几何与距离 */
// 定义单批途经点算路函数
async function requestSegment(waypoints) {
  // 拼接途经点坐标串
  const coordPath = waypoints.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';')
  // 拼装 OSRM 算路地址
  const url = `${OSRM}/${coordPath}?overview=full&geometries=geojson&steps=true`
  // 最多重试三次
  for (let attempt = 0; attempt < 3; attempt++) {
    // 进入单次请求尝试
    try {
      // 发起带超时的算路请求
      const res = await fetch(url, { signal: AbortSignal.timeout(OSRM_TIMEOUT) })
      // 解析响应 JSON
      const j = await res.json()
      // 响应无效或无线路则返回空
      if (!j || j.code !== 'Ok' || !Array.isArray(j.routes) || !j.routes.length) return null
      // 取出首条线路的每段行程
      const legs = j.routes[0].legs || []
      // 遍历每段行程构造结果
      const out = legs.map((leg) => {
        // 初始化该段点列
        const pts = []
        // 遍历该段的每个步骤
        ;(leg.steps || []).forEach((st) => {
          // 展开步骤几何坐标并加入点列
          ;((st.geometry && st.geometry.coordinates) || []).forEach(([lng, lat]) => pts.push({ lat, lng }))
        // 结束步骤遍历
        })
        // 返回该段点列与距离
        return { pts, distance: leg.distance || 0 }
      // 结束行程映射
      })
      // 有结果则返回否则返回空
      return out.length ? out : null
    // 捕获请求异常
    } catch (e) {
      // 按尝试次数递增退避等待
      await sleep(1200 * (attempt + 1))
    // 结束异常捕获
    }
  // 结束重试循环
  }
  // 重试耗尽后返回空
  return null
// 结束单批算路函数
}

/**
 * map-matching 质检：稀疏站点下 /match 会把「长距站点对」错误拉成纯直线
 * （实测 646 的「龙阳大道郭茨口→解放大道宗关」2km 跨江段偏离直线 0m，而真实道路
 * 需绕行 3km、偏离 459m）。若任一长距段被拉直，整条 match 不可信，退回分段 /route。
 */
// 定义匹配结果含长距直线段的检测函数
function matchHasStraightLongSeg(matched, wgsStops) {
  // 遍历相邻站点对
  for (let i = 0; i < wgsStops.length - 1; i++) {
    // 取出站点对的起点与终点
    const A = wgsStops[i], B = wgsStops[i + 1]
    // 计算两点直线距离
    const straight = haversine(A, B)
    // 距离过短则跳过，只查长距段
    if (straight <= 1200) continue // 只查长距段
    // 找 match 路径上离 A、B 最近的点
    let iA = 0, iB = matched.length - 1, dA = Infinity, dB = Infinity
    // 遍历匹配路径各点
    for (let j = 0; j < matched.length; j++) {
      // 计算到起点与终点的距离
      const d1 = haversine(A, matched[j]), d2 = haversine(B, matched[j])
      // 更新离起点最近的点
      if (d1 < dA) { dA = d1; iA = j }
      // 更新离终点最近的点
      if (d2 < dB) { dB = d2; iB = j }
    // 结束路径遍历
    }
    // 起点最近点不在终点最近点之前则跳过
    if (iA >= iB) continue
    // 截取两最近点之间的路径段
    const seg = matched.slice(iA, iB + 1)
    // 该长距段若几乎是直线（偏离 <50m），说明 match 没还原真实绕行
    if (maxExcursion(seg, A, B) < 50) return true
  // 结束站点对遍历
  }
  // 未发现拉直长距段则返回否
  return false
// 结束检测函数
}

/** 结果不能跑到站点包围盒之外（外扩 25% 容纳真实绕行） */
// 定义结果是否落在站点包围盒内的函数
function isSane(gcj, stopsGcj) {
  // 提取所有站点纬度
  const lats = stopsGcj.map((p) => p.lat)
  // 提取所有站点经度
  const lngs = stopsGcj.map((p) => p.lng)
  // 计算纬度最小最大值
  const minLat = Math.min(...lats), maxLat = Math.max(...lats)
  // 计算经度最小最大值
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs)
  // 计算纬度方向外扩量
  const padLat = Math.max((maxLat - minLat) * 0.25, 0.003)
  // 计算经度方向外扩量
  const padLng = Math.max((maxLng - minLng) * 0.25, 0.003)
  // 判断每个点是否都在外扩包围盒内
  return gcj.every((p) =>
    // 检查纬度上下界
    p.lat >= minLat - padLat && p.lat <= maxLat + padLat &&
    // 检查经度上下界
    p.lng >= minLng - padLng && p.lng <= maxLng + padLng)
// 结束判断函数
}

/**
 * 剔除「绕一大圈回到前方某点」的几何回环。
 * OSRM / map-matching 用驾车 profile 规划公交走向：为避单行道 / 禁转，或把稀疏站点吸附到
 * 错误小路，会绕一大圈再回到近乎同一点（646 实测绕 2.3km 却只前进 118m，画出来是个大环）。
 *
 * 判据用「绕行比」而非绝对距离：从点 i 累积走 segLen，若遇到点 k 距 i 很近（<closeDist）
 * 且 segLen 远大于这段净位移（segLen > gap*LOOP_RATIO），则为坏环。
 * 真实道路的小弯绕行 segLen≈gap，比值≈1，不会被误删。
 *
 * 关键保护：只删「中段回环」（cut 之后仍有剩余路线），绝不把真正的环线（终点≈起点）整条删掉。
 */
// 定义坏回环绕行比判据阈值
const LOOP_RATIO = 6 // 绕行长度 / 净位移 超过此值判为坏环
// 定义剔除几何回环的函数
function stripLoops(pts, minSeg = 400, closeDist = 150, maxCuts = 12) {
  // 点位过少则无需剔除
  if (!pts || pts.length < 10) return { pts: pts || [], removed: 0 }
  // 闭合环线（首尾同站）整条就是「绕一圈回到起点」，不做回环剔除
  const span = pts.reduce((s, p, i) => i ? s + haversine(pts[i - 1], p) : 0, 0)
  // 首尾接近且总长足够则视为闭合环线
  if (haversine(pts[0], pts[pts.length - 1]) < 200 && span > minSeg) {
    // 闭合环线不做回环剔除
    return { pts, removed: 0 }
  // 结束环线判断
  }
  // 初始化输出点列并放入首点
  const out = [pts[0]]
  // 初始化剔除点数计数
  let removed = 0
  // 初始化剔除次数计数
  let cuts = 0
  // 初始化遍历下标
  let i = 0
  // 从首点向后寻找可能的回环
  while (i < pts.length - 1) {
    // 初始化回环终点下标
    let cut = -1
    // 初始化累计段长
    let segLen = 0
    // 向后遍历候选终点
    for (let k = i + 1; k < pts.length; k++) {
      // 累加相邻点段长
      segLen += haversine(pts[k - 1], pts[k])
      // 计算当前点到候选终点的净位移
      const gap = haversine(pts[i], pts[k])
      // 段长远大于净位移且终点接近起点则判为坏环
      if (segLen > minSeg && gap < closeDist && segLen > gap * LOOP_RATIO) { cut = k; break }
      // 段长过大则停止向后查找
      if (segLen > 60000) break
    // 结束候选遍历
    }
    // 中段回环才删（cut 之后还有路线）；真正的环线终点≈起点 → cut 落在末尾，不动
    if (cut > i + 1 && cut < pts.length - 1 && cuts < maxCuts) {
      // 累加被剔除的点数
      removed += cut - i - 1
      // 累加剔除次数
      cuts++
      // 跳到回环结束点继续
      i = cut // 跳过整个回环，从「回到起点」的那个点继续
      // 进入下一轮
      continue
    // 结束回环剔除分支
    }
    // 未剔除则加入下一个点
    out.push(pts[i + 1])
    // 下标前进
    i++
  // 结束向后遍历
  }
  // 返回剔除后的点列与剔除点数
  return { pts: out, removed }
// 结束剔除函数
}

/**
 * 两点间独立 /route（overview=full），直接返回 geometry 点列。
 * 用于长距站点对：requestSegment 的 steps geometry 在 demo server 上偶发为空，
 * 而 overview=full 的顶层 geometry 稳定返回完整路径。
 */
// 定义两点独立算路函数
async function requestPairRoute(a, b) {
  // 拼接两点坐标串
  const coordPath = `${a.lng.toFixed(6)},${a.lat.toFixed(6)};${b.lng.toFixed(6)},${b.lat.toFixed(6)}`
  // 拼装独立算路地址
  const url = `${OSRM}/${coordPath}?overview=full&geometries=geojson`
  // 最多重试三次
  for (let attempt = 0; attempt < 3; attempt++) {
    // 进入单次请求尝试
    try {
      // 发起带超时的算路请求
      const res = await fetch(url, { signal: AbortSignal.timeout(OSRM_TIMEOUT) })
      // 解析响应 JSON
      const j = await res.json()
      // 响应无效或无线路则返回空
      if (!j || j.code !== 'Ok' || !j.routes?.length) return null
      // 取出顶层几何坐标
      const coords = j.routes[0].geometry?.coordinates
      // 坐标不足两点则返回空
      if (!Array.isArray(coords) || coords.length < 2) return null
      // 转换为内部点位对象并返回
      return coords.map(([lng, lat]) => ({ lat, lng }))
    // 捕获请求异常
    } catch (e) {
      // 末次尝试返回空
      if (attempt === 2) return null
      // 按尝试次数递增退避等待
      await sleep(1000 * (attempt + 1))
    // 结束异常捕获
    }
  // 结束重试循环
  }
  // 重试耗尽后返回空
  return null
// 结束两点算路函数
}

/**
 * OSRM map-matching（/match/v1/driving）——分段版。
 *
 * 整条线一次 /match 会因 URL 过长返回 TooBig（646 实测 35 站必失败）。
 * 改为切成 MATCH_CHUNK 个 waypoint 的重叠块逐段匹配：每块首点 = 上块末点，
 * 保证拼接连续；不带 radiuses（缩短 URL），坐标精度降到 5 位。
 * 每块质检绕路比（>4 判失败），失败块用 requestPairRoute 兜底；
 * 全部处理完返回拼接点列（WGS-84）。这是「自己补点」的通用实现：
 * 不去动站点坐标，只把站点序列吸附到真实路网，还原站点间的道路弯折。
 */
// 定义每段匹配的途经点数量
const MATCH_CHUNK = 6 // 每块 waypoint 数（实测 6 点在 demo server 上稳定成功、不 TooBig）
// 定义分段地图匹配函数
async function requestMatchAll(wgs) {
  // 点位不足则直接返回空
  if (wgs.length < 2) return null
  // 定义去重追加点的箭头函数
  const pushDedup = (acc, p) => {
    // 取出当前结果数组最后一点
    const last = acc[acc.length - 1]
    // 与最后一点坐标不同才追加
    if (!last || Math.abs(last.lat - p.lat) > 1e-8 || Math.abs(last.lng - p.lng) > 1e-8) acc.push(p)
  // 结束去重函数
  }
  // 初始化拼接后的点列
  const all = []
  // 按重叠块步长遍历站点序列
  for (let i = 0; i < wgs.length - 1; i += MATCH_CHUNK - 1) {
    // 切出当前匹配块
    const seg = wgs.slice(i, Math.min(i + MATCH_CHUNK, wgs.length))
    // 块内点位不足则结束
    if (seg.length < 2) break
    // 拼接该块坐标串
    const coordPath = seg.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';')
    // 拼装地图匹配地址
    const url = `${OSRM.replace('/route/v1/', '/match/v1/')}/${coordPath}?overview=full&geometries=geojson`
    // 初始化该块匹配点列
    let segPts = null
    // 最多重试三次
    for (let attempt = 0; attempt < 3; attempt++) {
      // 进入单次请求尝试
      try {
        // 发起带超时的匹配请求
        const res = await fetch(url, { signal: AbortSignal.timeout(OSRM_TIMEOUT) })
        // 解析响应 JSON
        const j = await res.json()
        // 响应有效且含匹配结果时进入
        if (j && j.code === 'Ok' && j.matchings?.length) {
          // 取出匹配几何坐标
          const coords = j.matchings[0].geometry?.coordinates
          // 坐标充足时进入
          if (Array.isArray(coords) && coords.length >= 2) {
            // 转换坐标为该块匹配点列
            segPts = coords.map(([lng, lat]) => ({ lat, lng }))
            // 跳出重试循环
            break
          // 结束坐标判断
          }
        // 结束匹配结果判断
        }
      // 捕获异常并保持重试
      } catch (e) { /* 重试 */ }
      // 按尝试次数递增退避等待
      await sleep(400 * (attempt + 1))
    // 结束重试循环
    }
    // 质检：匹配路径绕路比 >4 视为异常，整块作废
    if (segPts && segPts.length > 1) {
      // 初始化路径累计长度
      let plen = 0
      // 累加匹配点之间的段长
      for (let k = 1; k < segPts.length; k++) plen += haversine(segPts[k - 1], segPts[k])
      // 计算该块首尾直线距离
      const straight = haversine(seg[0], seg[seg.length - 1])
      // 绕路比过大则作废该块结果
      if (straight > 100 && plen > straight * 4 + 500) segPts = null
    // 结束质检
    }
    // 块失败：用两点 /route 兜底该块首尾（宁可直段也不留空洞）
    if (!segPts || segPts.length < 2) {
      // 用两点算路兜底该块首尾
      segPts = await requestPairRoute(seg[0], seg[seg.length - 1])
    // 结束兜底
    }
    // 将块点列去重追加到总点列
    if (segPts) segPts.forEach((p) => pushDedup(all, p))
    // 等待算路间隔
    await sleep(OSRM_DELAY)
  // 结束分块遍历
  }
  // 总点列充足则返回否则返回空
  return all.length >= 2 ? all : null
// 结束地图匹配函数
}

/**
 * 整线算路：清洗后的站点序列 → GCJ-02 走向点列。
 * v6：短距段（≤800m）跳过 OSRM，直接站点连线（站点坐标是最可靠来源）；
 *     长距段才请求 OSRM，且质检更严格（ratio≤1.5、偏航≤max(dist*0.3,150)），
 *     坏段过半时整体回退站点连线。
 */
// 定义整线贴路算路函数
async function routeAlongRoads(stops) {
  // 提取清洗后站点的坐标点列
  const gcjStops = pointsOf(stops)
  // 点位不足则返回空
  if (gcjStops.length < 2) return null
  // 将坐标由 GCJ 转为 WGS
  const wgs = gcjStops.map((p) => gcj02ToWgs84(p.lat, p.lng))
  // 优先 map-matching：把站点序列贴合真实路网
  if (wgs.length >= 2 && wgs.length <= 100) {
    // 排队执行分段地图匹配
    const matched = await queueOsrm(() => requestMatchAll(wgs))
    // 匹配有效且无拉直长距段则进入
    if (matched && matched.length >= 2 && !matchHasStraightLongSeg(matched, wgs)) {
      // 将匹配结果转回 GCJ 坐标
      const gcj = matched.map((p) => wgs84ToGcj02(p.lat, p.lng))
      // 结果落在合理包围盒内则进入
      if (isSane(gcj, gcjStops)) {
        // 剔除几何回环
        const cleaned = stripLoops(gcj)
        // 抽稀插值后返回结果
        return densifyRoute(simplify(cleaned.pts, SIMPLIFY_TOL), DENSIFY_MAX_DIST)
      // 结束包围盒判断
      }
    // 结束匹配结果判断
    }
  // 结束可匹配范围判断
  }
  // 初始化逐段累积结果
  const acc = []
  // 定义去重追加点的箭头函数
  const push = (p) => {
    // 取出当前结果数组最后一点
    const last = acc[acc.length - 1]
    // 与最后一点坐标不同才追加
    if (!last || Math.abs(last.lat - p.lat) > 1e-8 || Math.abs(last.lng - p.lng) > 1e-8) acc.push(p)
  // 结束去重函数
  }
  // 逐段遍历站点
  for (let i = 0; i < wgs.length - 1; i++) {
    // 取出当前段起点与终点
    const A = wgs[i], B = wgs[i + 1]
    // 计算站距
    const dist = haversine(A, B)
    // 追加 A（去重）
    const prevPt = acc[acc.length - 1]
    // 与起点坐标不同则加入起点
    if (!prevPt || Math.abs(prevPt.lat - A.lat) > 1e-8 || Math.abs(prevPt.lng - A.lng) > 1e-8) {
      // 加入起点
      acc.push(A)
    // 结束起点判断
    }
    // 站距不超过短距阈值则进入
    if (dist <= SHORT_SEG_THRESHOLD) {
      // 短距：站点直连（站点坐标是实测，直连比 OSRM 绕小街更准）
      acc.push(B)
    // 否则进入长距算路
    } else {
      // 长距：必须用 OSRM 贴路，否则 2km 站点直连会斜穿街区。
      // 只要 OSRM 返回了路径就用（哪怕不完美也比长距直线好）；仅网络失败才回退直连。
      // 单独 /route 两点 + overview=full，直接取 routes[0].geometry.coordinates。
      // （requestSegment 的 steps geometry 在 demo server 上偶发为空，导致长段被当成直连）
      const legPts = await queueOsrm(() => requestPairRoute(A, B))
      // 算路返回足够点列则进入
      if (legPts && legPts.length > 1) {
        // 质检：OSRM 驾车 profile 为避单行道/禁转会绕大圈（实测 830m 站距绕 3.8km）。
        // 绕路比 >2.5 判定为无效绕行：短于 1.5km 用站点直连，更长则保留（长段直连会斜穿）。
        let pathLen = 0
        // 累加算路点之间的段长
        for (let k = 1; k < legPts.length; k++) pathLen += haversine(legPts[k - 1], legPts[k])
        // 绕行比合理则保留算路点列
        if (pathLen <= dist * 2.5) {
          // 加入全部算路点
          legPts.forEach(push)
        // 站距小于一点五公里则直连
        } else if (dist < 1500) {
          // 中短距绕行改用站点直连
          acc.push(B) // 中短距绕行：站点直连更忠实
        // 否则保留更长距离的绕行
        } else {
          // 长距绕行也比斜穿直线好
          legPts.forEach(push) // 长距：绕行也比斜穿直线好
        // 结束绕行判断
        }
      // 算路失败则进入兜底
      } else {
        // 网络失败时站点直连加入终点
        acc.push(B)
      // 结束兜底
      }
    // 结束长距分支
    }
  // 结束逐段遍历
  }
  // 补上最后一个站
  const lastStop = wgs[wgs.length - 1]
  // 取出结果数组最后一点
  const lastPt = acc[acc.length - 1]
  // 与末站坐标不同则加入末站
  if (!lastPt || Math.abs(lastPt.lat - lastStop.lat) > 1e-8 || Math.abs(lastPt.lng - lastStop.lng) > 1e-8) {
    // 加入末站
    acc.push(lastStop)
  // 结束末站判断
  }
  // 结果点位不足则返回空
  if (acc.length < 2) return null
  // 全部坐标转回 GCJ
  const gcj = acc.map((p) => wgs84ToGcj02(p.lat, p.lng))
  // 不在合理包围盒内则返回空
  if (!isSane(gcj, gcjStops)) return null
  // 剔除几何回环
  const cleaned = stripLoops(gcj)
  // 抽稀插值后返回结果
  return densifyRoute(simplify(cleaned.pts, SIMPLIFY_TOL), DENSIFY_MAX_DIST)
// 结束整线算路函数
}

/** 站点明细精简：保留运行时真正用到的字段，换乘只留 subwayLineNo */
// 定义站点明细精简函数
function slimStops(stops) {
  // 遍历站点并映射
  return stops.map((s) => {
    // 构造精简站点对象
    const o = {
      // 保留站点编号
      stopId: s.stopId,
      // 保留站点名称
      stopName: s.stopName,
      // 保留站序
      stopNo: s.stopNo,
      // 保留纬度
      latitude: s.latitude,
      // 保留经度
      longitude: s.longitude,
    // 结束对象构造
    }
    // 存在换乘信息时进入处理
    if (s.transferInfos && s.transferInfos.length) {
      // 仅保留换乘线路号字段
      const t = s.transferInfos.map((x) => ({ subwayLineNo: x.subwayLineNo })).filter((x) => x.subwayLineNo)
      // 有有效换乘信息时写回对象
      if (t.length) o.transferInfos = t
    // 结束换乘处理
    }
    // 返回精简站点对象
    return o
  // 结束映射
  })
// 结束精简函数
}

// ── 分片读写（断点续跑的真正状态）──
const SHARDS = new Map()
// 创建待写分片键集合
const dirty = new Set()

// 集团分片统一落在 jt/ 子目录（与运行时 lineAsset.js 的 shardRel 对齐）
function shardPath(key) { return path.join(OUT, 'jt', key + '.json') }

// 定义加载分片函数
function loadShard(key) {
  // 若缓存已有该分片则直接返回
  if (SHARDS.has(key)) return SHARDS.get(key)
  // 初始化空分片数据结构
  let data = { updated: '', version: VERSION, lines: {} }
  // 尝试读取并解析分片文件
  try {
    // 读取分片文件文本
    const raw = fs.readFileSync(shardPath(key), 'utf8')
    // 解析分片 JSON 内容
    const j = JSON.parse(raw)
    // 若结构合法则采用磁盘数据
    if (j && j.lines && typeof j.lines === 'object') data = j
  // 捕获读取或解析异常，保持空分片
  } catch (e) { /* 文件不存在 / 损坏：从空分片开始 */ }
  // 将分片写入缓存
  SHARDS.set(key, data)
  // 返回分片数据
  return data
// 结束加载分片函数
}

// 定义读取指定线路方向行数据的函数
function rowOf(no, dir) {
  // 按线路编号定位分片
  const shard = loadShard(shardOf(no))
  // 从分片中取该线路记录
  const line = shard.lines[String(no)]
  // 返回该方向的行数据
  return line && line.dirs && line.dirs[String(dir)]
// 结束读取行函数
}

// 定义写入线路方向行数据的函数
function putRow(no, dir, row) {
  // 计算目标分片键
  const key = shardOf(no)
  // 加载对应分片
  const shard = loadShard(key)
  // 将线路编号转为字符串键
  const k = String(no)
  // 若线路不存在则初始化线路与方向容器
  if (!shard.lines[k]) shard.lines[k] = { no: k, dirs: {} }
  // 写入该方向的行数据
  shard.lines[k].dirs[String(dir)] = row
  // 标记该分片为待写
  dirty.add(key)
// 结束写入行函数
}

// 初始化累计写入字节数
let writeBytes = 0
// 定义刷写待写分片到本地的函数
function flushDirty() {
  // 无待写分片则直接返回
  if (!dirty.size) return
  // 取出待写分片键列表
  const keys = [...dirty]
  // 清空待写集合
  dirty.clear()
  // 遍历每个待写分片键
  for (const key of keys) {
    // 从缓存取分片数据
    const shard = SHARDS.get(key)
    // 无数据则跳过
    if (!shard) continue
    // 更新分片时间戳
    shard.updated = new Date().toISOString()
    // 更新分片算法版本
    shard.version = VERSION
    // 序列化分片并追加换行
    const text = JSON.stringify(shard) + '\n'
    // 累加写入字节数
    writeBytes += Buffer.byteLength(text)
    // 非试运行时写入分片文件
    if (!DRY) fs.writeFileSync(shardPath(key), text, 'utf8')
  // 结束遍历
  }
// 结束刷写函数
}
// 初始化串行刷写队列
let flushTail = Promise.resolve()
// 定义请求串行刷写的函数
function requestFlush() {
  // 将刷写任务追加到队列并记录错误
  flushTail = flushTail.then(() => flushDirty()).catch((e) => console.error('[flush]', e && e.message))
  // 返回当前刷写队列
  return flushTail
// 结束请求刷写函数
}

// ── 主流程 ──
if (!fs.existsSync(LIB)) { console.error('找不到线路库：' + LIB); process.exit(1) }
// 读取并解析线路库文件
const lib = JSON.parse(fs.readFileSync(LIB, 'utf8'))
// 初始化待处理方向数组
const todo = []
// 遍历线路库全部线路
for (const l of lib.lines || []) {
  // 跳过停运或没有站点的线路
  if (l.status === '停运' || !l.stops) continue
  // 未命中指定线路编号则跳过
  if (ONLY.length && !ONLY.includes(String(l.no))) continue
  // 遍历该线路所有方向
  for (const d of (l.dirs && l.dirs.length ? l.dirs : [0])) {
    // 构造方向任务并加入数组
    todo.push({ no: String(l.no), code: l.code || l.no, dir: Number(d) || 0 })
  // 结束方向遍历
  }
// 结束线路遍历
}
// 按数量上限截取待处理方向
const all = LIMIT ? todo.slice(0, LIMIT) : todo
// 非试运行则确保输出目录存在
if (!DRY) fs.mkdirSync(OUT, { recursive: true })
// 加载站点签名基线
loadSig()

// 初始化处理统计对象
const stats = { total: all.length, done: 0, skipped: 0, reused: 0, probed: 0, failed: 0,
  // 统计字段：空数据、剔除、贴路与探测失败等
  empty: 0, removed: 0, snapped: 0, fallback: 0, probeErr: 0, changed: 0 }
// 打印处理摘要
console.log(`线路资产：${all.length} 个方向，${NO_ROUTE ? '不' : ''}算路，并发 ${CONCURRENCY}，OSRM 间隔 ${OSRM_DELAY}ms${DRY ? '（dry，不落盘）' : ''}${DETECT ? '，增量检测开启' : ''}`)

// 初始化完成计数
let doneCount = 0
// 用并发池处理所有方向任务
await pool(all, async (t) => {
  // 非强制时读取该方向现有行数据
  let prev = FORCE ? null : rowOf(t.no, t.dir)
  // ── 增量模式：强制重新探测上游 /line，按站点签名变化刷新 stops 并登记变化线路 ──
  if (DETECT) {
    // 重新探测该方向的站点
    const r = await probe(t.code, t.dir)
    // 探测失败则累加失败并跳过
    if (!r.ok) { stats.failed++; stats.probeErr++; return }   // 临时故障：下轮重试
    // 清洗探测到的站点
    const { stops } = cleanStops(r.stops)
    // 计算清洗后站点的签名
    const sig = sigOf(stops)
    // 首轮无基线：用现有资产 stops 的签名作基线，避免一上来全量重拉
    const baseline = (sigStore[t.no] && sigStore[t.no][String(t.dir)]) || (prev ? sigOf(prev.stops) : null)
    // 确保该线路签名对象存在
    sigStore[t.no] = sigStore[t.no] || {}
    // 记录本方向的当前签名
    sigStore[t.no][String(t.dir)] = sig
    // 仅当上游站点充足且与基线不一致时才视为变化：刷新 stops 并登记；
    // 上游临时返回空站（stops<2）不误判为变化，避免把正常线清成 empty。
    if (stops.length >= 2 && baseline !== sig) {
      // 将线路编号加入变化集合
      changedSet.add(t.no)
      // 累加变化线路计数
      stats.changed++
      // 仅刷新 stops/base，保留原 route（高德几何交给 scan-routes-amap；OSRM 几何下方按需重算）
      putRow(t.no, t.dir, {
        // 展开原有行数据
        ...(prev || {}),
        // 写入新的基础信息
        base: r.base,
        // 写入精简后的站点
        stops: slimStops(stops),
        // amap 线保留高德 route（稍后由 scan-routes-amap 刷新）；osrm 线清空以触发下方 OSRM 重算
        snapped: (prev && prev.source === 'amap') ? prev.snapped : false,
        // 保留原来源，缺省为 OSRM
        source: prev ? prev.source : 'osrm',
        // 高德来源保留轨迹，否则清空触发重算
        route: (prev && prev.source === 'amap') ? prev.route : [],
        // 高德来源保留尝试次数，否则清零
        attempts: (prev && prev.source === 'amap') ? prev.attempts : 0,
        // 沿用原有清洗报告
        clean: prev ? prev.clean : null,
      // 结束行数据写入
      })
      // 用刷新后的行继续后续处理
      prev = rowOf(t.no, t.dir)   // 用刷新后的行继续下方逻辑
    // 结束站点更新分支
    }
    // 落到下方既有 OSRM 逻辑：changed 的 osrm 线会用新 stops 重算几何；
    // 不变 / 已 amap 的线走既有跳过条件，不重复算路（省配额）。
  }
  // A+B 混合：高德官方轨迹（source:'amap'）是更优源，本脚本（B）永不覆盖它，
  // 哪怕 --force 也不动——要刷新 amap 行请单独跑 scan-routes-amap.mjs。
  if (prev && prev.source === 'amap') { stats.skipped++; return }
  // 已完成判定：
  //  - 上游无有效站点已记 empty，不必每轮重拉（运行时仍会回退实时 /line，兜底能力不丢）
  //  - 算法版本匹配 + 结果有效 → 跳过；否则重算（命中新算法 / 修旧 bug）
  //  - 贴路失败累计 3 次就放弃重试，避免每次全量都卡在同一批坏线路上
  if (prev && prev.empty) { stats.skipped++; return }
  // 读取上一行的算法版本
  const prevAlgo = Number(prev && prev.algo) || 0
  // 读取上一行的贴路尝试次数
  const attempts = (prev && Number(prev.attempts)) || 0
  // 版本匹配且站点与轨迹有效时进入
  if (prevAlgo === VERSION && Array.isArray(prev.stops) && prev.stops.length >= 2 &&
      // 检查轨迹点位是否充足
      Array.isArray(prev.route) && prev.route.length >= 4 &&
      // 满足跳过条件则包含无算路或已贴路或重试耗尽
      (NO_ROUTE || prev.snapped === true || (!NO_ROUTE && attempts >= 3))) {
    // 累加跳过计数
    stats.skipped++
    // 跳出当前方向处理
    return
  // 结束跳过判断
  }

  // 声明基础信息与原始站点变量
  let base, rawStops
  // 现有资产站点充足则进入复用
  if (prev && Array.isArray(prev.stops) && prev.stops.length >= 2) {
    // 复用上一轮（--no-route）已拉到的站点，不重复打 /line
    base = prev.base || {}
    // 复用现有站点明细
    rawStops = prev.stops
    // 累加复用计数
    stats.reused++
  // 否则进入上游探测
  } else {
    // 探测该方向的线路详情
    const r = await probe(t.code, t.dir)
    // 探测失败则累加失败并跳过
    if (!r.ok) { stats.failed++; stats.probeErr++; return }
    // 使用探测得到的基础信息
    base = r.base
    // 使用探测得到的站点明细
    rawStops = r.stops
    // 累加新探测计数
    stats.probed++
  // 结束探测分支
  }
  // 定义写入空数据行的函数
  const putEmpty = () => {
    // 写入基础信息并清空站点与轨迹
    putRow(t.no, t.dir, { base, stops: [], route: [], snapped: false, empty: true, clean: null })
    // 累加空数据计数
    stats.empty++
  // 结束空数据写入函数
  }
  // 原始站点不足则写入空数据并跳过
  if (!Array.isArray(rawStops) || rawStops.length < 2) { putEmpty(); return }

  // 清洗原始站点并取得清洗报告
  const { stops, report } = cleanStops(rawStops)
  // 累加被清洗剔除的站点数
  stats.removed += report.outliers + report.clusters + report.edge + report.dups + report.invalid
  // 清洗后站点不足则写入空数据并跳过
  if (stops.length < 2) { putEmpty(); return }

  // 初始化轨迹变量
  let route = null
  // 初始化贴路标记
  let snapped = false
  // 未禁用算路时进入
  if (!NO_ROUTE) {
    // 按站点序列计算贴路轨迹
    const r = await routeAlongRoads(stops)
    // 退化保险：贴路结果至少要覆盖站点序列的多数（允许抽稀掉一半），且不少于 3 点。
    // 否则宁可标 snapped:false 回退站点连线，让运行时继续补算——
    // 绝不把「2 个重合点」当成有效贴路写盘，那会让前端跳过补算画出「一个点」。
    const minPts = Math.max(3, Math.ceil(stops.length / 2))
    // 结果覆盖足够则采用并标记贴路成功
    if (r && r.length >= minPts) { route = r; snapped = true; stats.snapped++ }
    // 否则累加回退计数
    else stats.fallback++
  // 结束算路分支
  }
  // 没贴路也要给一条「干净的站点连线」：运行时画实线，且不会像旧链路那样混进长弦
  if (!route) route = pointsOf(stops)

  // 写入该方向行数据
  putRow(t.no, t.dir, {
    // 写入基础信息
    base,
    // 写入精简后的站点
    stops: slimStops(stops),
    // 写入展平后的轨迹
    route: toFlat(route),
    // 写入贴路标记
    snapped,
    // 写入来源为 OSRM
    source: 'osrm',
    // 写入算法版本号
    algo: VERSION,
    // 贴路失败次数：累计 3 次后不再重试（--no-route 不算一次尝试）
    attempts: NO_ROUTE ? attempts : (snapped ? 0 : attempts + 1),
    // 写入清洗报告
    clean: report,
  // 结束行数据写入
  })
  // 累加完成计数
  stats.done++
  // 累加本轮处理计数
  doneCount++
  // 每处理若干方向或末条时进入进度输出
  if (doneCount % 25 === 0 || doneCount === all.length) {
    // 回车刷新处理进度
    process.stdout.write(`\r  已处理 ${doneCount}/${all.length}（贴路 ${stats.snapped} / 复用 ${stats.reused} / 跳过 ${stats.skipped}）`)
    // 请求串行刷写分片
    await requestFlush()
  // 结束进度输出
  }
// 结束并发池调用
}, CONCURRENCY)
// 等待刷写队列完成
await flushTail
// 刷写剩余待写分片
flushDirty()
// 输出换行
process.stdout.write('\n')

// 增量检测模式下进入签名保存
if (DETECT) {
  // 保存站点签名基线
  saveSig()
  // 非试运行则进入清单写入
  if (!DRY) {
    // 确保清单目录存在
    fs.mkdirSync(path.dirname(CHANGED_PATH), { recursive: true })
    // 按线路编号排序变化线路
    const lines = [...changedSet].sort((a, b) => Number(a) - Number(b))
    // 写入变化线路清单文件
    fs.writeFileSync(CHANGED_PATH, lines.join('\n') + (lines.length ? '\n' : ''), 'utf8')
  // 结束清单写入
  }
// 结束增量处理
}

// 统计已落盘分片文件
const files = [...SHARDS.keys()].filter((k) => !DRY && fs.existsSync(shardPath(k)))
// 打印处理完成摘要
console.log(`\n完成：新增/更新 ${stats.done} 个方向，跳过 ${stats.skipped}，复用站点 ${stats.reused}，新拉 /line ${stats.probed}`)
// 增量检测时打印变化线路结果
if (DETECT) console.log(`增量检测：站点变化的线路 ${stats.changed} 条${DRY ? '（dry 不落盘）' : `，已写入 ${path.relative(process.cwd(), CHANGED_PATH)}`}`)
// 打印清洗剔除与贴路回退统计
console.log(`清洗剔除 ${stats.removed} 个错误站点；贴路成功 ${stats.snapped}，回退干净连线 ${stats.fallback + (NO_ROUTE ? stats.done : 0)}`)
// 打印分片数量与写出字节数
console.log(`分片 ${files.length} 个，本次写出 ${(writeBytes / 1024).toFixed(1)} KB${DRY ? '（dry 未落盘）' : ''}`)
// 存在空数据时打印提示
if (stats.empty) console.log(`上游无有效站点 ${stats.empty} 个方向：已记 empty，运行时仍回退实时 /line，后续不再重复拉取`)
// 存在探测失败时打印自动重试提示
if (stats.failed) console.log(`⚠ /line 失败 ${stats.probeErr} 个方向，下次运行会自动重试（断点续跑）`)
// 正常退出进程
process.exit(0)
