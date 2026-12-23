/**
 * 非武汉公交集团线路采集器（数据源：高德公交信息接口）
 *
 * 背景：武汉公交系统除集团外还有蔡城 / 木兰 / 汉奇等独立营运主体，
 * 官方 customized.wuhanbus.com 只覆盖集团线路。历史版本曾接「汉奇智慧出行」
 * 小程序接口，但该接口现已要求签名（401），且用户明确要求统一改走高德。
 *
 * 两条采集链路（配额池互相独立，可分别跑）：
 *   1) 蔡城 C / 木兰 P：/v3/bus/linename?keywords=线路号（按号段逐号枚举）
 *   2) 汉奇：线路名是中文前缀（「汉奇K6路」「汉奇定制公交1号线」…），linename 按号
 *      查不到，改用 /v3/assistant/inputtips?datatype=busline 拿线路 POI id，
 *      再 /v3/bus/lineid?id=... 取完整站点 + 走向。lineid 与 linename 的日配额分开计算，
 *      linename 返回 10044 时汉奇链路仍可正常采集。
 *
 * 产出：
 *   1) src/static/lines/foreign-lines.json   线路库（摘要，供 lineIndex 合并进检索池）
 *   2) src/static/lines/cc/CC01.json ... 站点 + 走向资产分片（结构与 JTNN.json 一致）
 *      - 集团资产为 jt/JTNN.json；非集团按「公司缩写大写 + 两位数字」命名，互不影响
 *      - 站点 stopId 改写为 `${abbr}B${序号}`（高德原 BV... 存进 originId 备查）
 *
 * 只补强不降级：每次运行都先读回已有摘要与分片再合并，本次没命中的线路不会被删，
 * 配额耗尽 / 只跑单个公司 / 断点续跑都不会把已采数据冲掉。
 *
 * 用法：
 *   $env:AMAP_KEY="你的高德Web服务Key"
 *   node scripts/scan/scan-foreign.mjs --dry             # 预览命中，不落盘
 *   node scripts/scan/scan-foreign.mjs                  # 全量（C/P + 汉奇）
 *   node scripts/scan/scan-foreign.mjs --hanqi-only     # 只跑汉奇（linename 配额耗尽时用）
 *   node scripts/scan/scan-foreign.mjs --hanqi-deep     # 汉奇追加数字/K/定制号段枚举（发现更多漏线，请求更多）
 *   node scripts/scan/scan-foreign.mjs --only C1,P2     # 只采指定号（C/P 链路）
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径处理模块
import path from 'node:path'

// companies.ts 为前端 ESM，仓库 package.json 无 type:module：用 data: URL 载入（与 _loadRouteClean.mjs 同法）
const COMP_SRC = fs.readFileSync(new URL('../../src/utils/companies.ts', import.meta.url), 'utf8')
// 以 data URL 方式动态载入公司配置
const COMP = await import('data:text/javascript;base64,' + Buffer.from(COMP_SRC).toString('base64'))

// 读取高德 Web 服务密钥环境变量
const KEY = process.env.AMAP_KEY
// 若缺少密钥则进入报错分支
if (!KEY) {
  // 输出缺少密钥提示
  console.error('缺少高德 Web 服务 Key：请设置环境变量 AMAP_KEY（本地一次性采集用，不会入库）。')
  // 输出 PowerShell 设置示例
  console.error('  PowerShell:  $env:AMAP_KEY="你的Key"')
  // 退出进程返回错误码
  process.exit(2)
// 报错分支结束
}
// 定义高德接口主机地址
const HOST = 'https://restapi.amap.com'
// 定义城市名称常量
const CITY = '武汉'
// 定义线路库输出路径
const LINES_OUT = path.resolve('src/static/lines/foreign-lines.json')
// 定义站点资产目录路径
const ASSET_DIR = path.resolve('src/static/lines')

// 获取命令行参数数组
const argv = process.argv.slice(2)
// 定义参数解析函数
const argOf = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
// 判断是否预览模式不落盘
const DRY = argv.includes('--dry')
// 判断是否只采汉奇线路
const HANQI_ONLY = argv.includes('--hanqi-only')
// 判断是否深度枚举汉奇号段
const HANQI_DEEP = argv.includes('--hanqi-deep')
// 解析指定采集的线路号数组
const ONLY = String(argOf('only', '')).split(',').map((s) => s.trim()).filter(Boolean)
// 解析请求间隔并保证非负
const DELAY = Math.max(0, Number(argOf('delay', 1200)))
// 定义延时等待函数
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 高德请求统一封装：10021/10003 限流退避，10044 日配额耗尽返回 null 交主流程停这条链路 */
// 定义高德请求统一封装函数开始
async function amapGet(api, params) {
  // 用主机地址与接口路径构造 URL
  const u = new URL(HOST + api)
  // 拼接密钥与查询参数到 URL
  Object.entries({ key: KEY, output: 'json', ...params }).forEach(([k, v]) => u.searchParams.set(k, String(v)))
  // 最多重试六次
  for (let t = 0; t < 6; t++) {
    // 进入本次请求尝试
    try {
      // 发起请求并解析返回 JSON
      const j = await (await fetch(u, { signal: AbortSignal.timeout(15000) })).json()
      // 状态码为一表示成功直接返回
      if (j.status === '1') return j
      // 特定空结果码返回空列表
      if (j.infocode === '10000' && j.status === '0') return { buslines: [], tips: [] }
      // 日配额耗尽返回空标记
      if (j.infocode === '10044') return null
      // 限流或未知错误则退避等待
      await sleep(1000 + t * 700) // QPS / 频率 / 未知错误
    // 捕获请求异常
    } catch (e) {
      // 异常后退避等待
      await sleep(900 + t * 500)
    // 异常捕获结束
    }
  // 重试循环结束
  }
  // 单号失败返回空列表不阻断整体
  return { buslines: [], tips: [] } // 单号失败不阻断整体，下轮重跑可补
// 请求封装函数结束
}

/** C/P 号段：按线路号查 linename */
// 定义按线路名查询函数开始
async function queryByName(kw) {
  // 调用高德按名称查询接口
  const j = await amapGet('/v3/bus/linename', { keywords: kw, city: CITY, extensions: 'all', citylimit: 'true' })
  // 配额耗尽返回空标记否则返回线路列表
  return j === null ? null : (j.buslines || [])
// 查询函数结束
}

/** 汉奇：先用线路 POI 搜索拿 id（inputtips 配额池独立） */
// 定义按关键词取线路 POI 编号函数开始
async function queryLineIds(kw) {
  // 调用高德输入提示接口
  const j = await amapGet('/v3/assistant/inputtips', { keywords: kw, city: CITY, citylimit: 'true', datatype: 'busline' })
  // 配额耗尽返回空标记否则提取编号与名称
  return j === null ? null : (j.tips || []).filter((t) => t && t.id).map((t) => ({ id: String(t.id), name: String(t.name || '') }))
// 查询函数结束
}

/** 汉奇：按线路 POI id 取完整站点与走向（lineid 配额池独立于 linename） */
// 定义按线路编号取详情函数开始
async function queryLineById(id) {
  // 调用高德按编号查询接口
  const j = await amapGet('/v3/bus/lineid', { id, city: CITY, extensions: 'all' })
  // 配额耗尽返回空标记否则返回首条线路
  return j === null ? null : (j.buslines || [])[0] || null
// 查询函数结束
}

// ── 解析 ──
/**
 * 高德线路名 → 规范线路号。
 * C/P 等：「C1路(成功大道人民医院--成功大道公交停车场)」→ C1
 * 汉奇为中文前缀：「汉奇K6路(武昌火车站综合体--武汉火车站)」→ 汉奇K6；
 *   「汉奇定制公交1号线(...)」→ 汉奇定制公交1；「汉奇景景有约巴士」→ 汉奇景景有约。
 * 括号里的起讫站一律剥掉，线路类型后缀（路 / 号线 / 巴士 / 专线）去掉。
 */
// 定义线路名解析函数开始
function parseNo(name) {
  // 取括号前的线路名主体
  const head = String(name || '').split('(')[0].trim()
  // 主体为空则返回空值
  if (!head) return null
  // 若为汉奇中文前缀线路
  if (/^汉奇/.test(head)) {
    // 去掉线路类型后缀得到编号
    const no = head.replace(/(?:路|号线|巴士|专线)$/, '')
    // 有编号则返回汉奇编号对象否则返回空
    return no ? { no, base: no } : null
  // 汉奇分支结束
  }
  // 匹配字母加数字形式的线路号
  const m = /^([A-Za-z]+\d+)(快|区间|夜行)?路?/.exec(head)
  // 匹配失败则返回空值
  if (!m) return null
  // 返回规范编号与基础编号
  return { no: m[1].toUpperCase() + (m[2] || ''), base: m[1].toUpperCase() }
// 解析函数结束
}

// 高德原始线路名（去掉起讫站括号），作为检索别名写进摘要
function displayName(name) {
  // 返回去掉起讫站括号的名称
  return String(name || '').split('(')[0].trim()
// 展示名称函数结束
}

// 采集器专用：从高德 company 字段推断公司 key（与前端 companyKeyOfAmap 逻辑一致）
function companyKeyFromAmapName(v) {
  // 公司字段为数组时按空串处理
  const s = Array.isArray(v) ? '' : String(v || '').trim()
  // 空串则返回集团默认键
  if (!s) return 'JT'
  // 遍历蔡城木兰汉奇新洲公司键
  for (const k of ['CC', 'ML', 'HQ', 'XZ']) {
    // 公司别名正则匹配成功则返回该键
    if (COMP[k].amapNames.some((re) => re.test(s))) return k
  // 遍历结束
  }
  // 未匹配则返回集团默认键
  return 'JT'
// 推断函数结束
}

// 定义综合判断线路所属公司函数开始
function companyOf(busline, no) {
  // 先从高德公司字段推断
  const byName = companyKeyFromAmapName(busline.company)
  // 推断出非集团公司则直接返回
  if (byName !== 'JT') return byName
  // 否则按线路号前缀判断公司
  return COMP.companyKeyOfNo(no)
// 判断函数结束
}
// 定义走向字符串转扁平坐标函数开始
function polyToFlat(s) {
  // 初始化坐标数组
  const out = []
  // 按分号拆分走向段
  for (const seg of String(s || '').split(';')) {
    // 拆分出经纬度文本
    const [lng, lat] = seg.split(',')
    // 解析经纬度数值
    const a = parseFloat(lng), b = parseFloat(lat)
    // 数值有效则压入坐标数组
    if (isFinite(a) && isFinite(b)) out.push(a, b)
  // 走向段遍历结束
  }
  // 返回扁平坐标数组
  return out
// 转换函数结束
}
// 定义精简站点函数开始
function slimStops(busstops, abbr) {
  // 遍历高德站点并映射
  return (busstops || []).map((s, i) => {
    // 拆分站点经纬度文本
    const [lng, lat] = String(s.location || '').split(',')
    // 组装站点对象开始
    return {
      // 站点序号属性
      stopNo: Number(s.sequence) || i + 1,
      // 站点编号属性，用公司缩写加序号
      stopId: `${abbr}B${String(i + 1).padStart(4, '0')}`,
      // 站点名称属性
      stopName: s.name || '',
      // 经度属性
      longitude: parseFloat(lng) || 0,
      // 纬度属性
      latitude: parseFloat(lat) || 0,
      // 高德原始站点编号属性
      originId: s.id || '',
    // 站点对象结束
    }
  // 映射结束
  })
// 精简函数结束
}
// 定义时间格式化函数开始
const fmtTime = (t) => {
  // 去掉时间中的非数字字符
  const s = String(t || '').replace(/\D/g, '')
  // 四位数字则转为冒号分隔格式否则返回空
  return s.length === 4 ? `${s.slice(0, 2)}:${s.slice(2)}` : ''
// 格式化函数结束
}

// 汉奇「已知线路名」：inputtips 实测能命中的完整线路名，作为保底种子。
// ⚠ 只靠这张手工清单是收不全的：高德里还有 汉奇6路 等未列名线路（用户 2026-11-09 指出）。
// 因此另加「宽泛发现词」（hanqiKeywords）：用「汉奇」这种前缀让 inputtips 把同类线路一次带出来，
// 再对回来的 POI 名过滤 /汉奇/ → lineid 取详情，新线路无需预先知道名字就能入库。
const HANQI_SEEDS = [
  // 普通汉奇线路名
  '汉奇K6路', '汉奇6路', '汉奇12路', '汉奇22号线',
  // 汉奇定制公交线路名
  '汉奇定制公交1号线', '汉奇定制公交2号线', '汉奇定制公交3号线', '汉奇定制公交4号线',
  // 汉奇景景有约线路名
  '汉奇景景有约巴士',
// 种子数组结束
]

/** 汉奇关键词：保底种子 + 宽泛前缀；--hanqi-deep 再按数字 / K / 定制号段枚举 */
// 定义汉奇关键词生成函数开始
function hanqiKeywords() {
  // 初始化关键词数组开始
  const ks = [
    // 宽泛词一次能带出一批同类 POI，是「发现未知线路」的关键
    '汉奇', '汉奇公交', '汉奇路', '汉奇号线', '汉奇定制公交', '汉奇景景有约',
    // 展开已知线路名种子
    ...HANQI_SEEDS,
  // 关键词数组结束
  ]
  // 若启用深度枚举
  if (HANQI_DEEP) {
    // 从一到三十遍历数字
    for (let i = 1; i <= 30; i++) {
      // 加入汉奇数字路与号线关键词
      ks.push(`汉奇${i}路`, `汉奇${i}号线`)
      // 十二以内追加 K 路与定制公交关键词
      if (i <= 12) ks.push(`汉奇K${i}路`, `汉奇定制公交${i}号线`)
    // 数字遍历结束
    }
  // 深度枚举分支结束
  }
  // 去重后返回关键词数组
  return [...new Set(ks)]
// 关键词函数结束
}

/** C/P 号段关键词（--only 可覆盖） */
// 定义 C/P 关键词生成函数开始
function keywords() {
  // 指定采集号时直接返回指定列表
  if (ONLY.length) return ONLY
  // 初始化关键词数组
  const ks = []
  // 生成 C 开头一号到二十号
  for (let i = 1; i <= 20; i++) ks.push('C' + i)
  // 生成 P 开头一号到一百三十号
  for (let i = 1; i <= 130; i++) ks.push('P' + i)
  // 生成 Z 开头新洲线路号段（已知存在的号段）
  for (const z of [211, 212, 213, 214, 215, 216, 217, 221, 222, 223, 224, 225, 226, 227, 228, 229, 235, 236, 237, 501, 502, 503, 504, 505, 506, 507, 508, 509]) ks.push('Z' + z)
  // 返回关键词数组
  return ks
// 关键词函数结束
}

// ── 主流程 ──
const buslines = new Map() // 高德 lineId → busline（去重）

// 1) C/P 链路（linename）
if (!HANQI_ONLY) {
  // 取得 C/P 关键词列表
  const ks = keywords()
  // 输出 C/P 链路概况
  console.log(`[C/P] 高德 linename：${ks.length} 个关键词，限速 ${DELAY}ms`)
  // 初始化配额耗尽标记
  let over = false
  // 遍历每个 C/P 关键词
  for (let i = 0; i < ks.length; i++) {
    // 按名称查询线路
    const arr = await queryByName(ks[i])
    // 配额耗尽则标记并跳出
    if (arr === null) { over = true; console.log('  [C/P] 日配额耗尽，跳过本链路（已采数据保留）'); break }
    // 有编号的线路按编号去重保存
    for (const b of arr) if (b && b.id) buslines.set(String(b.id), b)
    // 每二十个输出一次查询进度
    if (i % 20 === 0 || i === ks.length - 1) process.stdout.write(`\r  已查 ${i + 1}/${ks.length}，去重方向 ${buslines.size}`)
    // 未耗尽则按间隔等待
    if (DELAY && !over) await sleep(DELAY)
  // 关键词遍历结束
  }
  // 换行结束进度输出
  process.stdout.write('\n')
// 否则进入跳过分支
} else {
  // 输出跳过 C/P 链路说明
  console.log('[C/P] --hanqi-only：跳过')
// 条件分支结束
}

// 2) 汉奇链路（inputtips → lineid）
const HANQI_KW = hanqiKeywords()
// 输出汉奇链路概况
console.log(`[汉奇] 线路 POI + lineid：${HANQI_KW.length} 个关键词${HANQI_DEEP ? '（深度枚举）' : ''}，限速 ${DELAY}ms`)
// 创建线路 POI 编号映射
const ids = new Map()
// 遍历每个汉奇关键词
for (let i = 0; i < HANQI_KW.length; i++) {
  // 按关键词查询线路 POI
  const arr = await queryLineIds(HANQI_KW[i])
  // 配额耗尽则停止
  if (arr === null) { console.log('  [汉奇] inputtips 配额耗尽，停止'); break }
  // 名称含汉奇的 POI 按编号保存
  for (const t of arr) if (/汉奇/.test(t.name)) ids.set(t.id, t)
  // 输出该关键词命中数量
  console.log(`  ${HANQI_KW[i]} → ${arr.length} 个方向，累计 ${ids.size}`)
  // 按间隔等待
  if (DELAY) await sleep(DELAY)
// 关键词遍历结束
}
// 输出待取详情的线路 POI 数量
console.log(`[汉奇] 待取详情的线路 POI：${ids.size} 个`)
// 初始化详情抓取计数
let hi = 0
// 遍历每个线路 POI 编号
for (const [id] of ids) {
  // 按编号查询线路详情
  const b = await queryLineById(id)
  // 详情计数递增
  hi++
  // 有编号的线路按编号去重保存
  if (b && b.id) buslines.set(String(b.id), b)
  // 每五个输出一次详情进度
  if (hi % 5 === 0 || hi === ids.size) console.log(`  详情 ${hi}/${ids.size}，累计方向 ${buslines.size}`)
  // 按间隔等待
  if (DELAY) await sleep(DELAY)
// 详情遍历结束
}

// 按线路号聚合；每个高德 busline 是一个方向
const grouped = new Map()
// 遍历去重后的高德线路
for (const b of buslines.values()) {
  // 解析线路名得到规范编号
  const p = parseNo(b.name)
  // 解析失败则跳过
  if (!p) continue
  // 只收非集团号段（C / P / 汉奇），集团线路继续由 lines.json + JTNN 资产负责
  if (COMP.companyKeyOfNo(p.no) === 'JT') continue
  // 推断线路所属公司缩写
  const abbr = companyOf(b, p.no)
  // 首次出现该号则创建聚合项
  const g = grouped.get(p.no) || { no: p.no, abbr, display: displayName(b.name), dirs: [] }
  // 把当前方向加入聚合项
  g.dirs.push(b)
  // 更新聚合映射
  grouped.set(p.no, g)
// 线路遍历结束
}

// 方向判定：同一线路号两条走向，起点字典序小者作上行(0)，另一条作下行(1)
const lines = []
// 初始化资产分片映射
const shards = new Map()
// 遍历聚合后的每条线路
for (const g of grouped.values()) {
  // 取公司缩写
  const abbr = g.abbr
  // 按起点站名称排序方向
  const sorted = g.dirs.slice().sort((a, b) => String(a.start_stop || '').localeCompare(String(b.start_stop || '')))
  // 创建线路行对象
  const row = { no: g.no, dirs: {} }
  // 取前两个方向
  const picked = sorted.slice(0, 2)
  // 遍历选中的方向
  picked.forEach((b, idx) => {
    // 精简该方向的站点
    const stops = slimStops(b.busstops, abbr)
    // 站点不足两个则跳过
    if (stops.length < 2) return
    // 转换该方向的走向坐标
    const route = polyToFlat(b.polyline)
    // 为当前方向创建数据对象开始
    row.dirs[String(idx)] = {
      // 基础信息对象开始
      base: {
        // 起终点属性
        startStop: b.start_stop || '', endStop: b.end_stop || '',
        // 首末班时间属性
        earlyHour: fmtTime(b.start_time), lastHour: fmtTime(b.end_time),
        // 票价与线路名属性
        price: b.basic_price || '', lineName: b.name || g.no,
      // 基础信息结束
      },
      // 站点属性
      stops,
      // 走向属性
      route,
      // 是否已吸附属性
      snapped: !!route.length,
      // 数据来源属性
      source: 'amap',
      // 算法版本属性
      algo: 100,
      // 公司属性
      company: abbr,
      // 线路 POI id：供兼容模式 scan-poi-newbus.mjs 回查 getPoiNewbus 补字段（免 Web 服务 Key / 需会话 Cookie）
      amap: { id: b.id || null },
    // 方向数据对象结束
    }
  // 方向遍历结束
  })
  // 无任何方向数据则跳过该线路
  if (!Object.keys(row.dirs).length) continue
  // 取第一个方向作为代表
  const first = picked[0] || {}
  // 把规范线路加入数组开始
  lines.push({
    // 线路号属性
    no: g.no,
    // 名称属性
    name: g.display !== g.no ? g.display : g.no,
    // 公司键属性
    companyKey: abbr,
    // 公司全称属性
    org: (COMP.COMPANIES[abbr] || {}).name || '',
    // 起点属性
    start: row.dirs['0'] ? row.dirs['0'].base.startStop : '',
    // 终点属性
    end: row.dirs['0'] ? row.dirs['0'].base.endStop : '',
    // 首班属性
    early: row.dirs['0'] ? row.dirs['0'].base.earlyHour : '',
    // 末班属性
    last: row.dirs['0'] ? row.dirs['0'].base.lastHour : '',
    // 票价属性
    price: row.dirs['0'] ? row.dirs['0'].base.price : '',
    // 站点数属性
    stops: row.dirs['0'] ? row.dirs['0'].stops.length : 0,
    // 方向列表属性
    dirs: Object.keys(row.dirs).map(Number),
    // 内部编码属性
    code: g.no,
    // 营运状态属性
    status: '营运',
    // 数据来源类型属性
    sourceType: 'amap',
    // 是否实时属性，高德无实时车辆
    realtime: false, // 高德无实时车辆，前端须标注「静态数据」
    // 里程属性
    distance: first.distance || '',
  // 线路对象结束
  })
  // 计算该线路的资产分片名
  const shard = COMP.foreignShardOf(g.no, abbr)
  // 分片首次出现则初始化
  if (!shards.has(shard)) shards.set(shard, { lines: {} })
  // 把线路数据写入对应分片
  shards.get(shard).lines[g.no] = row
// 聚合遍历结束
}

// ── 只补强不降级：与已有摘要 / 分片合并 ──
let prev = { lines: [] }
// 读取已有线路库摘要，失败则忽略
try { prev = JSON.parse(fs.readFileSync(LINES_OUT, 'utf8')) } catch (e) { /* 首次运行 */ }
// 按线路号建立已有线路映射
const merged = new Map((prev.lines || []).map((l) => [l.no, l]))
// 遍历本次采集线路
for (const l of lines) {
  // 本次没拿到站点的不覆盖旧记录
  const old = merged.get(l.no)
  // 旧线路有站点而本次无站点则不覆盖
  if (old && old.stops > 0 && !l.stops) continue
  // 以本次线路覆盖同号项
  merged.set(l.no, l)
// 遍历结束
}
// 排序得到最终线路库
const finalLines = [...merged.values()].sort((a, b) => a.no.localeCompare(b.no, 'zh', { numeric: true }))
// 初始化公司计数对象
const byCompany = {}
// 按公司键统计线路数量
for (const l of finalLines) byCompany[l.companyKey || 'JT'] = (byCompany[l.companyKey || 'JT'] || 0) + 1

// 输出本次命中数量按公司分布
console.log(`\n本次命中 ${lines.length} 条：${JSON.stringify(Object.fromEntries(lines.reduce((m, l) => m.set(l.companyKey, (m.get(l.companyKey) || 0) + 1), new Map())))}`)
// 输出前五条线路样本
console.log('样本：', lines.slice(0, 5).map((l) => `${l.no}(${l.start}→${l.end}, ${l.stops}站)`).join(' | '))
// 输出合并后线路库数量按公司分布
console.log(`合并后线路库 ${finalLines.length} 条：${JSON.stringify(byCompany)}`)
// 输出资产分片列表
console.log('资产分片：', [...shards.keys()].sort().join(', '))

// 预览模式则提示未写入并退出
if (DRY) { console.log('\n[dry] 未写入任何文件'); process.exit(0) }
// 零命中则不写盘保护已有数据
if (!lines.length) { console.log('\n本次零命中，不写盘（保护已有数据）'); process.exit(0) }

// 写入线路库摘要 JSON 开始
fs.writeFileSync(LINES_OUT, JSON.stringify({
  // 城市代码与名称及更新时间属性
  city: '420100', cityName: '武汉', updated: new Date().toISOString(),
  // 数据来源说明属性
  source: '高德地图 /v3/bus/linename + /v3/bus/lineid（离线采集，运行时零调用）',
  // 备注说明属性
  note: '非武汉公交集团线路；高德不提供实时车辆与发车计划，realtime=false 的线路前端须标注静态数据',
  // 公司统计与线路总数与线路数组属性
  companies: byCompany, count: finalLines.length, lines: finalLines,
// 写入选项结束
}, null, 2) + '\n', 'utf8')
// 为非集团各公司创建资产子目录（蔡城 / 木兰 / 汉奇 / 新洲 / 协力 / 尧康 / 江夏 / 盛世通）
for (const d of ['cc', 'ml', 'hq', 'xz', 'xl', 'yk', 'jc', 'ss']) fs.mkdirSync(path.join(ASSET_DIR, d), { recursive: true })
// 遍历资产分片
for (const [name, shard] of shards) {
  // 分片名 CCnn/MLnn/HQnn/XZnn/XLnn/YKnn/JCnn/SSnn → 公司子目录 cc/ml/hq/xz/xl/yk/jc/ss（与运行时 lineAsset.ts 的 shardRel 对齐）
  const fp = path.join(ASSET_DIR, name.slice(0, 2).toLowerCase(), name + '.json')
  // 初始化旧分片对象
  let prevShard = { lines: {}, version: 1 }
  // 读取旧分片，失败则按新分片处理
  try { prevShard = JSON.parse(fs.readFileSync(fp, 'utf8')) } catch (e) { /* 新分片 */ }
  // 写入分片 JSON 开始
  fs.writeFileSync(fp, JSON.stringify({
    // 更新时间属性
    updated: new Date().toISOString(),
    // 版本号属性，取旧值与一较大者
    version: Math.max(Number(prevShard.version) || 1, 1),
    // 线路数据属性，合并旧分片
    lines: { ...(prevShard.lines || {}), ...shard.lines },
  // 写入选项结束
  }) + '\n', 'utf8')
// 分片遍历结束
}
// 输出写入结果与分片数量
console.log(`\n已写入 ${LINES_OUT}（${finalLines.length} 条）与 ${shards.size} 个资产分片`)
// 退出进程
process.exit(0)
