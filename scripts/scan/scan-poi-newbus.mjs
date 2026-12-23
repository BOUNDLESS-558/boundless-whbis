/**
 * 线路资产采集器（兼容模式）：高德网页 SSR 接口 getPoiNewbus，免 Web 服务 Key 补充采集。
 *
 * 与 scan-routes-amap.mjs（/v3/bus/linename，需 Key）并列的第三种获取模式：
 *   - 域名 ditu.amap.com/ssr/api（高德网页前端 SSR 内部接口），不是 restapi.amap.com（官方 Web 服务）
 *   - 不需要高德 Web 服务 Key，与 linename 日配额池完全独立；但**必须带网页会话 Cookie**
 *     （未带 Cookie 实测返回 302 跳回 ditu.amap.com 首页，不是 401，很容易被误判成「接口挂了」）
 *   - 返回更丰富：地铁换乘 subways / 线路长度 length / 包围盒 bounds / 公司全称 company
 *     + 站点坐标 xy_coords、站点高德 POI id poiid2
 *
 * 前置 1：需先跑过 scan-routes-amap.mjs，资产里已写入 amap.id（线路 POI id，如 900000128833）。
 * 本采集器读回这些 id 逐线补充字段，不消耗任何 Key 额度。
 * （amap.id 来自 linename 响应 buslines[].id，命名空间与 getPoiNewbus 的 id 完全一致。）
 * 前置 2：设置环境变量 AMAP_WEB_COOKIE（从浏览器 DevTools 复制该域的完整 Cookie 串，不入库）。
 *   PowerShell:  $env:AMAP_WEB_COOKIE="amap_new_version_flag=1; ...; isg=..."
 *   bash:        export AMAP_WEB_COOKIE='...'
 * Cookie 里的 x-csrf-token / diu 会自动派生为 x-csrf-token / x-adiu 请求头。
 * 若网络需走代理，另设 NODE_USE_ENV_PROXY=1（Node 24+ 让内置 fetch 读 HTTPS_PROXY）。
 *
 * 用法：
 *   node scripts/scan/scan-poi-newbus.mjs --only 337,909,273   # 小样本先验证 Cookie 是否有效
 *   node scripts/scan/scan-poi-newbus.mjs                       # 全量（无需 AMAP_KEY）
 *   node scripts/scan/scan-poi-newbus.mjs --overwrite           # 用 newbus 的 xs/ys 覆盖 route/stops
 *   node scripts/scan/scan-poi-newbus.mjs --dry                 # 只统计、不落盘
 *   # 历史资产无 amap.id 时可直接指定 POI id 试跑（会回填 amap.id）：
 *   node scripts/scan/scan-poi-newbus.mjs --ids 337:0:900000128833,681:0:900000162531 --dry
 *
 * 实测两例（337路 / 681路）结构完全一致：仅 id、keywords 随线路变化，city 恒为 420100。
 * 两例的浏览器请求都带同一套会话头；337路 只贴了 URL 而没贴请求头，不代表无需 Cookie。
 *
 * ⚠ www.amap.com/ssr/api 是高德网页 SSR 内部接口，字段名与返回格式可能随前端改版而变更，
 * 无公开文档保障；Cookie（尤其 isg）会过期，失效表现为 302，重新抓一份即可。
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径处理模块
import path from 'node:path'
// 导入从模块地址转文件路径的函数
import { fileURLToPath } from 'node:url'

// 计算当前脚本所在目录路径
const __dirname = path.dirname(fileURLToPath(import.meta.url))
// 计算项目根目录路径（脚本在 scripts/scan/，需上溯两级）
const ROOT = path.resolve(__dirname, '..', '..')

// ── 参数（必须在用到之前定义）──
const argv = process.argv.slice(2)
// 定义读取命名参数的箭头函数
function arg(name, dflt) {
  // 在参数数组中查找指定选项
  const i = argv.indexOf('--' + name)
  // 若找到选项且下一项非选项则返回其值
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1]
  // 否则返回缺省值
  return dflt
// 函数结束
}
// 定义判断选项是否出现的函数
const has = (n) => argv.includes('--' + n)
// 解析仅处理的线路号列表
const ONLY = String(arg('only', '')).split(',').map((s) => s.trim()).filter(Boolean)
// 解析请求间隔毫秒数
const DELAY = Math.max(0, Number(arg('delay', 350)))
// 是否为预演模式标志
const DRY = has('dry')
// 是否覆盖写入资产标志
const OVERWRITE = has('overwrite')
// 解析资产输出目录路径
const OUT = path.resolve(ROOT, arg('out', 'src/static/lines'))
// 手工 id 映射：历史资产还没跑过新版主链路（无 amap.id）时可直接指定，
// 格式 "线路号:方向:POIid"，方向可省略（默认 0）。如 --ids 337:0:900000128833,681:0:900000162531
const IDS = new Map()
// 遍历手工指定的编号串
for (const item of String(arg('ids', '')).split(',').map((s) => s.trim()).filter(Boolean)) {
  // 按冒号拆分编号项并去空白
  const p = item.split(':').map((s) => s.trim())
  // 三段式则写入线路方向到编号
  if (p.length === 3) IDS.set(`${p[0]}:${p[1]}`, p[2])
  // 两段式则默认方向零并写入编号
  else if (p.length === 2) IDS.set(`${p[0]}:0`, p[1])
// 遍历结束
}

// 定义城市代码常量
const CITY = '420100'
// 定义高德接口地址常量
const ENDPOINT = 'https://ditu.amap.com/ssr/api/getPoiNewbus'
// 定义浏览器标识字符串常量
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36'
// 必需：网页会话 Cookie（实测未带会被 302 跳首页）。从浏览器 DevTools 复制，仅本地环境变量，不入库。
const COOKIE = process.env.AMAP_WEB_COOKIE || ''
// 若缺少会话凭证
if (!COOKIE) {
  // 提示缺少凭证并说明获取方式
  console.error('缺少高德网页会话 Cookie：请先设置环境变量 AMAP_WEB_COOKIE（从浏览器 DevTools 复制 ditu.amap.com 的完整 Cookie 串）。')
  // 提示在脚本环境中设置的方式
  console.error('  PowerShell:  $env:AMAP_WEB_COOKIE="amap_new_version_flag=1; ...; isg=..."')
  // 提示在类环境中设置的方式
  console.error('  bash:        export AMAP_WEB_COOKIE=\'...\'')
  // 提示未带凭证会跳转首页
  console.error('未带 Cookie 时该接口返回 302 跳回首页，不会返回数据。Cookie 不进仓库。')
  // 提示代理设置方式
  console.error('若网络需代理，另设 NODE_USE_ENV_PROXY=1（Node 24+ 让 fetch 读 HTTPS_PROXY）。')
  // 以错误码退出进程
  process.exit(2)
// 条件结束
}
// Node 24+ 让内置 fetch 读取 HTTPS_PROXY / HTTP_PROXY（本机直连 www.amap.com 会超时）
if (!process.env.NODE_USE_ENV_PROXY && (process.env.HTTPS_PROXY || process.env.HTTP_PROXY)) {
  // 启用节点环境代理支持
  process.env.NODE_USE_ENV_PROXY = '1'
// 条件结束
}
// 定义解析凭证字段值的函数
function cookieVal(name) {
  // 按分号遍历凭证片段
  for (const part of COOKIE.split(';')) {
    // 查找等号位置
    const i = part.indexOf('=')
    // 若字段名匹配目标
    if (i > 0 && part.slice(0, i).trim() === name) {
      // 尝试解码字段值，失败则原样返回
      try { return decodeURIComponent(part.slice(i + 1).trim()) } catch (e) { return part.slice(i + 1).trim() }
    // 条件结束
    }
  // 遍历结束
  }
  // 未找到返回空串
  return ''
// 函数结束
}
// 提取跨站请求伪造令牌
const CSRF = cookieVal('x-csrf-token')
// 提取设备标识
const ADIU = cookieVal('diu')
// 定义异步睡眠函数
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── 分片读写（与 scan-routes-amap.mjs 同结构）──
const SHARDS = new Map()
// 创建待写分片集合
const dirty = new Set()
// 分片按公司分子目录（jt/cc/ml/hq），递归收集所有分片文件
function shardPath(key, dir) { return path.join(OUT, dir, key + '.json') }
// 定义列出所有分片键的函数
function listShardKeys() {
  // 初始化结果数组
  const out = []
  // 遍历输出目录下的子目录
  for (const dir of fs.existsSync(OUT) ? fs.readdirSync(OUT) : []) {
    // 拼装子目录完整路径
    const sub = path.join(OUT, dir)
    // 非目录则跳过
    if (!fs.statSync(sub).isDirectory()) continue
    // 遍历子目录中的文件
    for (const f of fs.readdirSync(sub)) {
      // 匹配分片文件名并收集键值与目录
      if (/^(?:JT\d+|CC\d+|ML\d+|HQ\d+|XZ\d+)\.json$/.test(f)) out.push({ key: f.replace(/\.json$/, ''), dir })
    // 遍历结束
    }
  // 目录遍历结束
  }
  // 返回结果数组
  return out
// 函数结束
}
// 定义加载分片的函数
function loadShard(key, dir) {
  // 拼装分片缓存键
  const ck = dir + '/' + key
  // 已缓存则直接返回
  if (SHARDS.has(ck)) return SHARDS.get(ck)
  // 初始化空分片对象
  let data = { updated: '', version: 0, lines: {} }
  // 尝试读取分片文件
  try {
    // 读取分片原始文本
    const raw = fs.readFileSync(shardPath(key, dir), 'utf8')
    // 解析分片内容
    const j = JSON.parse(raw)
    // 含线路表则采用该文件
    if (j && j.lines && typeof j.lines === 'object') data = j
  // 读取或解析失败则留空
  } catch (e) { /* 不存在/损坏：空分片 */ }
  // 写入分片缓存
  SHARDS.set(ck, data)
  // 返回分片对象
  return data
// 函数结束
}
// 定义保存分片的函数
function saveShard(key, dir) {
  // 从缓存取出分片对象
  const shard = SHARDS.get(dir + '/' + key)
  // 无分片则直接返回
  if (!shard) return
  // 更新分片时间戳
  shard.updated = new Date().toISOString()
  // 序列化分片为文本
  const text = JSON.stringify(shard) + '\n'
  // 非预演模式则写出文件
  if (!DRY) fs.writeFileSync(shardPath(key, dir), text, 'utf8')
// 函数结束
}

// 标记会话是否已过期
let sessionExpired = false
// ── 请求 getPoiNewbus（免 Web 服务 Key，需会话 Cookie）──
async function fetchNewbus(id, keywords) {
  // 会话过期则直接返回空
  if (sessionExpired) return null
  // 拼装请求地址
  const url = `${ENDPOINT}?id=${encodeURIComponent(id)}&keywords=${encodeURIComponent(keywords)}&city=${CITY}`
  // 拼装来源页地址首行
  const referer = `https://ditu.amap.com/ssr/search/busline_detail?query_type=TQUERY&query=${encodeURIComponent(keywords)}` +
    // 来源页地址续行
    `&city=${CITY}&busId=${encodeURIComponent(id)}&keywords=${encodeURIComponent(keywords)}&key_name=${encodeURIComponent(keywords)}`
  // 构造请求头对象
  const headers = {
    // 浏览器标识字段
    'User-Agent': UA,
    // 接受类型字段
    'Accept': 'application/json, text/plain, */*',
    // 来源页字段
    'Referer': referer,
    // 同源站点字段
    'sec-fetch-site': 'same-origin',
    // 跨域模式字段
    'sec-fetch-mode': 'cors',
    // 目标类型字段
    'sec-fetch-dest': 'empty',
    // 会话凭证字段
    'Cookie': COOKIE,
  // 请求头构造结束
  }
  // 若存在令牌则设置对应请求头
  if (CSRF) headers['x-csrf-token'] = CSRF
  // 若存在设备标识则设置对应请求头
  if (ADIU) headers['x-adiu'] = ADIU
  // 尝试请求接口
  try {
    // 不跟随重定向：未带/失效 Cookie 会 302 到 www.amap.com，必须显式识别，
    // 否则拿到一段 HTML 会被当成「接口无数据」，白跑全量。
    const res = await fetch(url, { signal: AbortSignal.timeout(20000), headers, redirect: 'manual' })
    // 若响应状态非成功
    if (res.status !== 200) {
      // 若为重定向状态
      if (res.status >= 300 && res.status < 400) {
        // 标记会话已过期
        sessionExpired = true
        // 打印凭证失效提示
        console.error(`\n  [newbus] ${res.status} 重定向到 ${res.headers.get('location') || '?'}：Cookie 缺失或已失效，请重新抓取 AMAP_WEB_COOKIE。`)
      // 条件结束
      }
      // 返回空
      return null
    // 条件结束
    }
    // 解析响应内容
    const j = await res.json()
    // 校验响应码与线路列表有效性
    if (!j || j.code !== 1 || !j.data || !Array.isArray(j.data.busline_list) || !j.data.busline_list.length)
      // 无有效数据则返回空
      return null
    // 返回首条线路数据
    return j.data.busline_list[0]
  // 捕获异常返回空
  } catch (e) { return null }
// 函数结束
}

// xs / ys 逗号串交叉配对成 [lng,lat,...] 展平点列
function routeFromXY(xs, ys) {
  // 缺坐标则返回空数组
  if (!xs || !ys) return []
  // 拆分横坐标串为数字数组
  const ax = xs.split(',').map(Number)
  // 拆分纵坐标串为数字数组
  const ay = ys.split(',').map(Number)
  // 取两串较短长度
  const n = Math.min(ax.length, ay.length)
  // 初始化输出点列
  const out = []
  // 遍历坐标下标
  for (let i = 0; i < n; i++) {
    // 出现非有限数则跳过
    if (!isFinite(ax[i]) || !isFinite(ay[i])) continue
    // 压入经纬度点对
    out.push(ax[i], ay[i])
  // 遍历结束
  }
  // 返回展平点列
  return out
// 函数结束
}

// 地铁换乘 subways → transferInfos。
// ⚠ 必须与上游 /line 的既有格式一致：前端 LineStops.vue 读 t.subwayLineNo 并拼「号线」，
// 写成 {line,status,color} 会导致标签空白。line_key 形如「12号线」「(在建)11号线四期」，取数字部分。
function transferInfosOf(station) {
  // 取站点地铁线路数组
  const subs = station.subways
  // 无地铁线路则返回空数组
  if (!Array.isArray(subs) || !subs.length) return []
  // 初始化结果数组
  const out = []
  // 遍历地铁线路项
  for (const s of subs) {
    // 正则提取线路号
    const m = String(s.line_key || '').match(/(\d+)号线/)
    // 未匹配到则跳过
    if (!m) continue
    // 构造换乘信息对象
    const item = { subwayLineNo: m[1] }
    // 在建状态则标记在建
    if (s.status === '3') item.building = true   // 在建
    // 有颜色则写入颜色
    if (s.color) item.color = s.color
    // 压入换乘信息
    out.push(item)
  // 遍历结束
  }
  // 返回结果数组
  return out
// 函数结束
}
// 站名归一：两个数据源的站序未必一致，按站名匹配优先，避免把换乘信息挂到错误站点
const normStop = (s) => String(s || '').replace(/\s|[（(].*?[)）]|站$/g, '')

// ── 主流程 ──
// 分片按公司分子目录（jt/cc/ml/hq/xz）：集团 JTNN（64 桶哈希）+ 非集团 CC/ML/HQ/XZ + 两位桶号
const keys = listShardKeys()
// 初始化待处理任务数组
let todo = []
// 遍历分片键与所属目录
for (const { key, dir: subdir } of keys) {
  // 加载对应分片
  const shard = loadShard(key, subdir)
  // 遍历分片中的线路
  for (const [no, line] of Object.entries(shard.lines || {})) {
    // 无方向配置则跳过
    if (!line.dirs) continue
    // 遍历各方向
    for (const [dirName, row] of Object.entries(line.dirs)) {
      // 取手工指定编号
      const manual = IDS.get(`${no}:${dirName}`)
      // 取资产编号或手工编号
      const id = (row && row.amap && row.amap.id) || manual
      // 无编号则跳过
      if (!id) continue
      // 限定线路时不匹配则跳过
      if (ONLY.length && !ONLY.includes(String(no))) continue
      // 手工指定的 id 顺手回填，下轮起无需再带 --ids
      if (manual && row) {
        // 确保编号对象存在
        row.amap = row.amap || {}
        // 回填手工编号
        row.amap.id = manual
        // 标记分片待写
        dirty.add(subdir + '/' + key)
      // 条件结束
      }
      // 压入待处理任务
      todo.push({ key, subdir, no, dir: dirName, id, row })
    // 方向遍历结束
    }
  // 线路遍历结束
  }
// 分片遍历结束
}
// 非预演模式则创建各公司目录
if (!DRY) for (const d of ['jt', 'cc', 'ml', 'hq']) fs.mkdirSync(path.join(OUT, d), { recursive: true })
// 若无待处理任务
if (!todo.length) {
  // 提示缺少线路编号及获取方式
  console.error('没有可用的线路 POI id：请先跑一次 npm run scan:routes:amap / npm run scan:foreign（需 AMAP_KEY）')
  // 提示可用参数直接指定编号
  console.error('让资产写入 amap.id；或用 --ids 337:0:900000128833,681:0:900000162531 直接指定后试跑。')
  // 以错误码退出进程
  process.exit(1)
// 条件结束
}
// 打印兼容模式候选数量首行
console.log(`getPoiNewbus 兼容模式：候选 ${todo.length} 个方向，免 Web 服务 Key 补充采集` +
  // 预演模式提示续行
  `${DRY ? '（dry，不落盘）' : ''}`)

// 初始化处理计数变量
let done = 0, ok = 0, miss = 0, stopEnriched = 0
// 遍历待处理任务
for (const t of todo) {
  // 会话过期则中止遍历
  if (sessionExpired) break
  // 解构任务字段
  const { key, subdir, no, dir, id, row } = t
  // 生成查询关键词
  const keywords = /(路|线)$/.test(no) ? no : (/\d/.test(no) ? no + '路' : no)
  // 请求站点详情数据
  const bl = await fetchNewbus(id, keywords)
  // 无数据则累计未响应并继续
  if (!bl) { miss++; done++; continue }
  // 命中计数加一
  ok++
  // 由坐标串构造线路点列
  const route = routeFromXY(bl.xs, bl.ys)
  // 创建按站名与站序索引
  const byName = new Map(), byNum = new Map()
  // 初始化地铁换乘总数
  let subwayTotal = 0
  // 遍历站点列表
  for (const st of (bl.stations || [])) {
    // 解析该站换乘信息
    const ti = transferInfosOf(st)
    // 无换乘信息则跳过
    if (!ti.length) continue
    // 按归一化站名建立索引
    byName.set(normStop(st.name), ti)
    // 按站序号建立索引
    byNum.set(Number(st.station_num) || 0, ti)
    // 累加换乘条目数
    subwayTotal += ti.length
  // 遍历结束
  }
  // 合并进 stops：补充 transferInfos（linename 不返回该字段）。
  // 按站名匹配优先（两源站序可能不同），匹配不到才退回站序，绝不硬按序号塞。
  if (Array.isArray(row.stops)) {
    // 遍历各站点
    for (const s of row.stops) {
      // 已有换乘信息则跳过
      if (Array.isArray(s.transferInfos)) continue
      // 按站名或站序查找换乘信息
      const ti = byName.get(normStop(s.stopName)) || byNum.get(Number(s.stopNo))
      // 找到则写入并累加补充计数
      if (ti) { s.transferInfos = ti; stopEnriched++ }
    // 遍历结束
    }
  // 条件结束
  }
  // 确保编号对象存在
  row.amap = row.amap || {}
  // 构造站点数据对象
  row.amap.newbus = {
    // 编号字段
    id,
    // 名称别名字段
    keyName: bl.key_name || null,
    // 公司字段
    company: bl.company || null,
    // 长度字段
    length: bl.length || null,
    // 包围盒字段
    bounds: bl.bounds || null,
    // 地铁换乘总数
    subwayTotal,
    // 采集时间字段
    fetchedAt: new Date().toISOString(),
  // 对象构造结束
  }
  // 若覆盖写入且点列足够
  if (OVERWRITE && route.length >= 4) {
    // 写入线路点列
    row.route = route
    // 标记为已吸附
    row.snapped = true
    // 设置算法编号为一百
    row.algo = 100
    // 标记为主数据源：让辅助链路 scan-routes-amap 识别为「已由高德采集」，
    // 跳过补漏与 --backfill-stops，避免 linename 反过来覆盖 SSR 写好的站点/走向。
    row.source = 'amap'
    // 标记主数据源为站点详情
    row.amap.primary = 'newbus'
    // 若存在站点列表
    if (Array.isArray(bl.stations)) {
      // 站点对象映射构造开始
      row.stops = bl.stations.map((st) => {
        // 拆分经纬度坐标串
        const [lng, lat] = String(st.xy_coords || '').split(';').map(Number)
        // 构造站点对象开始
        return {
          // 站序号字段
          stopNo: Number(st.station_num) || 0,
          // 站名字段
          stopName: st.name,
          // 经度字段
          longitude: lng,
          // 纬度字段
          latitude: lat,
          // 站点编号字段
          stopId: st.poiid2 || st.station_id || '',
          // 换乘信息字段
          transferInfos: transferInfosOf(st),
        // 站点对象构造结束
        }
      // 站点映射构造结束
      })
    // 条件结束
    }
  // 覆盖写入条件结束
  }
  // 标记分片待写
  dirty.add(subdir + '/' + key)
  // 已处理计数加一
  done++
  // 每处理若干条或全部完成时
  if (done % 25 === 0 || done === todo.length) {
    // 拼装进度提示信息
    const msg = `  已处理 ${done}/${todo.length}（命中 ${ok}，未响应 ${miss}，补 transferInfos ${stopEnriched} 站）`
    // 在动作环境中打印进度
    if (process.env.GITHUB_ACTIONS) console.log(msg)
    // 否则以回车覆盖方式输出进度
    else process.stdout.write(`\r${msg}`)
    // 让出事件循环
    await sleep(0)
  // 条件结束
  }
  // 按间隔睡眠限速
  if (DELAY) await sleep(DELAY)
// 任务遍历结束
}
// 遍历待写分片集合
for (const ck of [...dirty]) {
  // 查找分隔符位置
  const i = ck.lastIndexOf('/')
  // 拆分并保存分片
  saveShard(ck.slice(i + 1), ck.slice(0, i))
// 遍历结束
}
// 非预演且非环境则输出换行
if (!DRY && !process.env.GITHUB_ACTIONS) process.stdout.write('\n')
// 打印采集完成统计
console.log(`完成：命中 ${ok} / ${todo.length}，未响应 ${miss}；补充地铁换乘 ${stopEnriched} 站；写出分片 ${dirty.size} 个${DRY ? '（dry）' : ''}。`)
// 若会话已过期
if (sessionExpired)
  // 提示凭证失效并说明重跑方式
  console.log('已中止：会话 Cookie 失效（302）。请重新从浏览器抓取 www.amap.com 的 Cookie 设到 AMAP_WEB_COOKIE 后重跑。')
// 否则若有未响应
else if (miss > 0)
  // 提示未响应保留及重试方式
  console.log('提示：未响应的方向保留原资产不动，下轮自动重试；若成片未响应，多为 Cookie 限流，可调大 --delay。')
// 以会话状态决定退出码并退出进程
process.exit(sessionExpired ? 1 : 0)
