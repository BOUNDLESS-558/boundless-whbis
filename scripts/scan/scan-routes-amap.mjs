/**
 * 线路资产采集器（A）：高德官方公交轨迹，离线批量落盘。
 *
 * 这是 A+B 混合里的「A（更优源）」：高德公交信息查询接口 /v3/bus/linename 一次返回
 *   - polyline   : 公交公司上报的真实走向（沿固定线路、走专用道，不存在「驾车路网绕街区」问题）
 *   - busstops   : 官方站点序列（可顺带修正上游 /line 的「整段重复」病灶）
 * 用官方轨迹替换 B（OSRM 驾车近似）的几何，根治截图里那种规整矩形方框。
 *
 * 关键约束：
 *   - Key 通过环境变量 AMAP_KEY（含签名 AMAP_SECRET）提供，不进前端代码、不提交仓库；
 *     CI 下由仓库 Secrets 注入（见 .github/workflows/daily-collect.yml），每 2h 自动跑本步。
 *   - 坐标口径：高德返回的是 GCJ-02，与上游 /line、资产落盘口径一致 → 直接存，无需转换。
 *   - 只写 source:'amap' 的行；已为 amap 的行默认跳过（--force 才重写）。绝不删除 B 的结果：
 *     高德没收录的线路（D/K 定制线等）A 不写，原 OSRM 行保持不动。
 *
 * 用法：
 *   $env:AMAP_KEY="你的高德Web服务Key"
 *   node scripts/scan/scan-routes-amap.mjs --only 337,909,273      # 小样本先验证字段/覆盖率
 *   node scripts/scan/scan-routes-amap.mjs                          # 全量（按免费额度限速）
 *   node scripts/scan/scan-routes-amap.mjs --city 武汉 --delay 1100 # 控制 QPS（免费 1000~5000/日）
 *   node scripts/scan/scan-routes-amap.mjs --retry-unmatched         # 只重试未命中的线，done 的不动
 *   node scripts/scan/scan-routes-amap.mjs --force                   # 全量强制重拉（跳过进度台账，每线每方向重新获取）
 *   node scripts/scan/scan-routes-amap.mjs --batch-size 3            # 每 3 条线后暂停 3×DELAY，防高德限流
 *   node scripts/scan/scan-routes-amap.mjs --only-changed .cache/state/changed-lines.txt
 *        # 增量重拉：仅对 scan-routes.mjs --detect-changes 登记的「站点变化的线路」刷新高德走向
 *        # （本地调试用；CI 下 auto-collect 已改为 --force 全量重拉，不再走此增量模式）
 *
 * 全量重拉说明：auto-collect 每 12h 跑一次，高德步骤使用 --force 跳过进度台账，
 * 对整个武汉公交系统的每条线路、每个方向重新拉取高德官方轨迹与站点数据，
 * 确保站点信息始终与上游保持一致。高德日配额（1000~5000/日）是主要约束：
 * 全量约 1000+ 条线 × 2 方向 ≈ 2000 次请求，配额耗尽时自动切备用链路
 * inputtips → lineid（配额池独立），两条链路都耗尽才提前停机。
 *
 * 断点续跑：.cache/state/amap-progress.json 记录每条线的采集结果（done / partial /
 * no-match / not-found），已记录的线直接跳过，高德未收录 / 方向匹配不上的也不会每轮重打。
 * 接口失败、/line 探测失败都不记账，下一轮自动重试；初始台账会自动从现有资产回填
 * 「所有方向已是 amap」的线路。
 *
 * 主链路 linename 日配额耗尽(10044) 时自动切备用链路 inputtips → lineid（配额池独立）。
 * ⚠ 备用链路对集团纯数字线路号覆盖率低（inputtips 是模糊搜索，常只给 408路 / 轨道交通4号线
 * 这类干扰项），所以它查不到精确 POI 时返回 null 而不记账，次日主链路额度恢复后仍会重试。
 * 两条链路配额都耗尽才提前停机。
 *
 * 不写 Key 直接退出并提示。
 */
// 导入 Node 文件系统模块
import fs from 'node:fs'
// 导入 Node 路径处理模块
import path from 'node:path'
// 导入线路清洗工具模块
import RC from '../lib/_loadRouteClean.mjs'
// 导入站点几何校验与轨迹转换函数
import { validateStopsAgainstPolyline, routeToPoly } from '../lib/_validate.mjs'

// 从工具模块解构清洗与分片函数
const { cleanStops, pointsOf, simplify, toFlat, shardOf } = RC

// 读取高德 Web 服务 Key 环境变量
const KEY = process.env.AMAP_KEY
// 读取高德签名密钥环境变量，缺省为空串
const SECRET = process.env.AMAP_SECRET || ''
// 若未提供 Key 则进入错误提示分支
if (!KEY) {
  // 打印缺少 Key 的错误说明
  console.error('缺少高德 Web 服务 Key：请先设置环境变量 AMAP_KEY（本地一次性采集用，不会入库）。')
  // 打印 PowerShell 下设置 Key 的示例
  console.error('  PowerShell:  $env:AMAP_KEY="你的Key"')
  // 打印 bash 下设置 Key 的示例
  console.error('  bash:        export AMAP_KEY="你的Key"')
  // 提示开启签名校验时还需设置密钥
  console.error('若 Key 开启了「签名校验」，还需设置 AMAP_SECRET（Key 详情里的安全密钥），否则会报 10001。')
  // 以错误码 2 退出进程
  process.exit(2)
// 结束 Key 缺失判断分支
}
// 高德签名：所有参数（不含 key/sig）按名升序拼成 k=v&... 再追加安全密钥，MD5 小写。
// 仅当平台=「Web服务」且开启签名校验时才需要；不提供 SECRET 则按无签名方式请求。
import crypto from 'node:crypto'
// 定义高德请求签名函数
function amapSig(params) {
  // 无签名密钥时直接返回空签名
  if (!SECRET) return ''
  // 取出除 key 与 sig 外的参数名并排序
  const keys = Object.keys(params).filter((k) => k !== 'key' && k !== 'sig').sort()
  // 拼接参数键值并用密钥连接
  const str = keys.map((k) => `${k}=${params[k]}`).join('&') + SECRET
  // 计算 MD5 十六进制摘要作为签名
  return crypto.createHash('md5').update(str).digest('hex')
// 结束签名函数
}

// ── 上游 /line（复用 scan-routes.mjs 的协议，拿清洗后的站点明细 + base）──
const BASE = process.env.SCAN_BASE || 'https://customized.wuhanbus.com/gps-resapi/wechat/bus'
// 定义城市代码常量
const CITY = '420100'
// 定义上游请求公共请求头
const HEADERS = { 'Content-Type': 'application/json', openId: 'wx_openid_dev_001' }
// 定义上游接口公共请求参数对象
const COMMON = {
  // 公共参数：城市码、应用标识与密钥
  cityCode: CITY, xiaomaAppId: 'wxaa1d01cdc96a2c0c', appKey: 'A0CADFE6F3B914A2',
  // 公共参数：应用类型、编码、渠道与来源
  appType: 4, codeType: 1, channelId: 23000003, appSource: 2,
// 结束公共参数对象
}
// 定义高德线路查询接口地址
const AMAP = 'https://restapi.amap.com/v3/bus/linename'
// 定义高德轨迹算法版本号，高于 OSRM 版本
const AMAP_ALGO = 100 // 高于 B 的任何 VERSION，标识官方轨迹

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
// 读取城市名称参数，默认武汉
const CITYNAME = argOf('city', '武汉')
// 解析请求间隔参数并取非负
const DELAY = Math.max(0, Number(argOf('delay', 1100)))
// 0 = 不限；CI 里可分批跑，避免单次 job 过长。只统计「实际处理」的线路，跳过的不算。
const MAX_LINES = Math.max(0, Number(argOf('max-lines', 0)))
// 批量大小：每处理 BATCH_SIZE 条线路后插入一次长延迟（3×DELAY），降低高德侧限流概率。
// 高德免 Key 接口对同一 IP 有 QPS 限制，连续请求过密会导致 /line 接口返回「未找到」（实际存在）。
// 默认 3 条一批，每批后暂停 3×DELAY，既保证吞吐又避免触发限流。
const BATCH_SIZE = Math.max(1, Number(argOf('batch-size', 3)))
// GitHub Actions 日志是行缓冲，\r 刷新进度会糊成一长行；CI 下改用逐行输出
const CI_LOG = has('ci-log') || !!process.env.GITHUB_ACTIONS
// 解析强制重拉开关
const FORCE = has('force')
// 解析试运行开关
const DRY = has('dry')
// 补齐模式：只重采「source=amap 但站点仍是集团站」的方向（高德日配额耗尽时留下的半成品），
// 跳过已换成高德站的线路，把每日有限配额集中在待补数据上；供 CI 每轮增量补齐。
const BACKFILL_STOPS = has('backfill-stops')
// 采集前先复校验：把台账里标 done 但几何校验不过的线撤销，让本轮重拉
const VALIDATE_DONE = has('validate-done')
// 纯校验模式：不发任何请求，只扫现有资产并报告（可配合 --unmark-stale 清台账）
const VALIDATE_ONLY = has('validate-only')
// 增量重拉：只读 scan-routes.mjs --detect-changes 产出的「变化线路清单」，对这些线强制重拉高德走向
const ONLY_CHANGED = argOf('only-changed', '')
// 只重试「未命中」的线路（partial / no-match / not-found），已 done 的不动，比 --force 省额度
const RETRY_UNMATCHED = has('retry-unmatched')
// 跳过 linename 主链路，直接走备用链路 inputtips → lineid（两个接口日配额独立池，
// linename 耗尽时用此模式继续；也可用于全量重跑时绕过 100 次/日的 linename 瓶颈）。
const USE_LINEID = has('use-lineid')
// 采集进度台账：记录每条线已尝试的结果，避免「高德未收录 / 方向未匹配」的线路每轮重复消耗日配额。
// 放 .cache/state/ 下：不进仓库，也不进 src/static（不会进 H5 产物）。
const PROGRESS = path.resolve(argOf('progress', '.cache/state/amap-progress.json'))
// 定义基于定时器的休眠函数
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── 分片读写（与 scan-routes.mjs 同结构，独立维护，避免互相耦合）──
const SHARDS = new Map()
// 创建待写分片键集合
const dirty = new Set()
// 集团分片统一落在 jt/ 子目录（与运行时 lineAsset.js 的 shardRel 对齐）
const shardPath = (key) => path.join(OUT, 'jt', key + '.json')
// 定义加载分片函数
function loadShard(key) {
  // 若缓存已有该分片则直接返回
  if (SHARDS.has(key)) return SHARDS.get(key)
  // 初始化空分片数据结构
  let data = { updated: '', version: 0, lines: {} }
  // 尝试读取并解析分片文件
  try {
    // 读取分片文件文本
    const raw = fs.readFileSync(shardPath(key), 'utf8')
    // 解析分片 JSON 内容
    const j = JSON.parse(raw)
    // 若结构合法则采用磁盘数据
    if (j && j.lines && typeof j.lines === 'object') data = j
  // 捕获读取或解析异常，保持空分片
  } catch (e) { /* 不存在/损坏：空分片 */ }
  // 将分片写入缓存
  SHARDS.set(key, data)
  // 返回分片数据
  return data
// 结束加载分片函数
}
// 定义读取指定线路方向行数据的函数
function rowOf(no, dir) {
  // 必须与 putRow 用同一个分片键：以前这里写成 String(no)，读的是不存在的 "4.json"，
  // 导致「已是 amap 就跳过」恒不成立 → 每轮把全部线路重打一遍高德并重新 probe /line。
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
// 站点是否已是高德来源：backfill 用它区分「已转换 / 待补」方向。
// 两种来源都算已转换：
//   ① linename 主链路：stopId 为 BV... 前缀；
//   ② SSR 主方案（scan-poi-newbus --overwrite）：row.amap.primary === 'newbus'，
//      stopId 是高德 POI id（poiid2）而非 BV，不能再当成「集团站」重采覆盖。
function isAmapStops(row) {
  // 无有效站点数组则判定为否
  if (!row || !Array.isArray(row.stops) || row.stops.length < 2) return false
  // 标记为新公交主来源的视为已转换
  if (row.amap && row.amap.primary === 'newbus') return true
  // 根据站点编号是否以 BV 开头判断来源
  return /^BV/.test(String(row.stops[0].stopId || ''))
// 结束判断函数
}
// 线路是否有方向「采过高德几何但站点仍是集团站」——这些就是补齐模式要重采的对象
function needsStopBackfill(no, dirs) {
  // 高德已明确「未收录」的线不再每轮重试，把有限日配额留给真能补的线路
  if (progress.lines[String(no)] === 'not-found') return false
  // 遍历各方向判断是否存在待补情况
  return dirs.some((d) => {
    // 读取该方向现有行数据
    const r = rowOf(no, d)
    // 返回是否为高德几何但站点仍属集团
    return !!(r && r.source === 'amap' && !isAmapStops(r))
  // 结束方向遍历
  })
// 结束判断函数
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

// ── 采集进度台账（去重）──
// done      = 该线所有方向都已是 amap
// partial   = 部分方向命中 amap，其余方向尽力后仍无法匹配
// no-match  = 高德有该线数据，但起讫站名匹配不上任何方向
// not-found = 高德确认未收录（status=0 / infocode=10000）
// 接口失败(null)、/line 探测失败、日配额耗尽 → 不记账，下一轮自动重试。
const progress = { updated: '', version: 1, lines: {} }
// 记录台账快照用于幂等写入
let progressSnapshot = ''   // 幂等：内容没变就不重写文件，避免 CI 每轮产生「只改时间戳」的空提交
// 定义加载进度台账函数
function loadProgress() {
  // 尝试读取并解析台账文件
  try {
    // 解析台账 JSON 内容
    const j = JSON.parse(fs.readFileSync(PROGRESS, 'utf8'))
    // 将已记录线路合并进内存台账
    if (j && j.lines && typeof j.lines === 'object') Object.assign(progress.lines, j.lines)
  // 捕获首次运行或解析异常
  } catch (e) { /* 首次运行：空台账 */ }
  // 记录当前台账快照
  progressSnapshot = JSON.stringify(progress.lines)
// 结束加载函数
}
// 定义保存进度台账函数
function saveProgress() {
  // 试运行模式不写台账
  if (DRY) return
  // 生成当前台账快照
  const snapshot = JSON.stringify(progress.lines)
  // 内容未变化则跳过写入
  if (snapshot === progressSnapshot) return
  // 更新台账快照
  progressSnapshot = snapshot
  // 更新台账时间戳
  progress.updated = new Date().toISOString()
  // 确保台账所在目录存在
  fs.mkdirSync(path.dirname(PROGRESS), { recursive: true })
  // 写入台账文件并追加换行
  fs.writeFileSync(PROGRESS, JSON.stringify(progress) + '\n', 'utf8')
// 结束保存函数
}
// 定义标记线路采集状态的函数
function mark(no, state) { progress.lines[String(no)] = state }
// 定义判断线路是否已记录的函数
function isLogged(no) {
  // use-lineid 走独立配额池，无视 linename 台账，全部重跑
  if (FORCE || BACKFILL_STOPS || USE_LINEID) return false
  // 读取线路当前的台账状态
  const s = progress.lines[String(no)]
  // 无记录则视为未记录
  if (!s) return false
  // --retry-unmatched：只放行未完成的，done 的绝不重打
  return !(RETRY_UNMATCHED && s !== 'done')
// 结束判断函数
}

// ── /line 探测（仅当现有资产缺该方向站点时用来补 stops/base）──
async function probe(code, dir) {
  // 最多重试三次
  for (let attempt = 0; attempt < 3; attempt++) {
    // 进入单次请求尝试
    try {
      // 向下游 line 接口发起 POST 请求
      const res = await fetch(BASE + '/line', {
        // 指定请求方法与请求头
        method: 'POST', headers: HEADERS,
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
      // 最后一次尝试仍失败则返回失败
      if (attempt === 2) return { ok: false }
    // 捕获异常且末次尝试返回失败
    } catch (e) { if (attempt === 2) return { ok: false } }
    // 按尝试次数递增退避等待
    await sleep(600 * (attempt + 1))
  // 结束重试循环
  }
  // 所有尝试失败后返回失败
  return { ok: false }
// 结束探测函数
}

// 精简站点：保留展示与渲染必需字段，砍掉无用大字段（与 scan-routes.mjs 的 slimStops 一致）
function slimStops(stops) {
  // 遍历站点并映射
  return (stops || []).map((s) => {
    // 构造精简站点对象
    const o = {
      // 保留站序、站编号与站名
      stopNo: s.stopNo, stopId: s.stopId, stopName: s.stopName,
      // 保留并转换经纬度为数字
      longitude: +s.longitude, latitude: +s.latitude,
    // 结束对象构造
    }
    // 存在站类型时保留该字段
    if (s.stopType !== undefined) o.stopType = s.stopType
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

/**
 * 高德 busstop → 前端站点对象。
 * 架构：站点与走向全用高德数据，集团只提供车辆信号/GPS；因此站点 id/名称/坐标一律取高德，
 * 不带集团的 transferInfos。高德 id 形如 BV10060938，sequence 即站序。
 * @param {Array} busstops 高德 busline.busstops
 * @param {boolean} reversed 该方向需反转：站点同 polyline 一起倒序，保持与站序/几何一致
 */
// 定义高德站点转前端站点对象的函数
function busstopsToStops(busstops, reversed) {
  // 初始化输出站点数组
  const out = []
  // 遍历高德站点列表
  for (const b of busstops || []) {
    // 跳过无坐标的站点
    if (!b || !b.location) continue
    // 拆分经纬度字符串并转为数字
    const [lng, lat] = String(b.location).split(',').map(Number)
    // 跳过无效或零坐标
    if (!isFinite(lng) || !isFinite(lat) || lng === 0 || lat === 0) continue
    // 构造站点对象并加入数组
    out.push({
      // 站序存在时转为数字否则为空
      stopNo: b.sequence != null ? Number(b.sequence) : undefined,
      // 站点编号取高德 id
      stopId: b.id || '',
      // 站点名称取高德 name
      stopName: b.name || '',
      // 写入经度
      longitude: lng,
      // 写入纬度
      latitude: lat,
    // 结束对象构造
    })
  // 结束遍历
  }
  // 无需反转则直接返回站点数组
  if (!reversed) return out
  // 反转后重排序号：站名顺序才是行进方向，stopNo 应随之 1..N 递增，
  // 否则前端 cleanStops 的 sortByNo 会按旧 sequence 把方向倒回去。
  const rev = out.reverse()
  // 按新顺序重排序号
  rev.forEach((s, i) => { s.stopNo = i + 1 })
  // 返回反转后的站点数组
  return rev
// 结束转换函数
}

// ── 高德公交信息查询 ──
// linename 日配额耗尽后置位 → 自动切备用链路；备用链路也耗尽才停机。
let QUOTA_EXHAUSTED = false
// 标记备用链路配额是否耗尽
let FALLBACK_EXHAUSTED = false

/** 通用 GET（含可选签名）；失败返回 null */
// 定义带签名的通用高德 GET 请求函数
async function amapGet(pathname, params) {
  // 合并密钥与输出格式参数
  const p = { ...params, key: KEY, output: 'json' }
  // 计算请求签名
  const sig = amapSig(p)
  // 将参数对象转为键值对数组
  const qs = Object.entries(p)
    // 编码各参数并拼接查询串与签名
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&') + (sig ? `&sig=${sig}` : '')
  // 进入请求尝试
  try {
    // 发起带超时的 GET 请求
    const res = await fetch(`https://restapi.amap.com${pathname}?${qs}`, { signal: AbortSignal.timeout(15000) })
    // 解析响应 JSON 并返回
    return await res.json()
  // 捕获异常并返回空
  } catch (e) { return null }
// 结束通用请求函数
}
// 定义判断是否为配额耗尽响应的函数
function isQuotaOut(j) {
  // 根据错误码或提示文本判断限额
  return !!(j && (j.infocode === '10044' || /DAILY_QUERY_OVER_LIMIT/i.test(j.info || '')))
// 结束判断函数
}
/** 「337路(...)」这类 POI 名是否就是该线路号；避免把 4路 匹配到 40路 / 地铁4号线 */
// 定义线路编号与 POI 名是否匹配的函数
function tipMatchesNo(name, no) {
  // 去除名称首尾空白
  const s = String(name || '').trim()
  // 将线路编号转为字符串
  const n = String(no)
  // 名称不以编号开头则不匹配
  if (!s.startsWith(n)) return false
  // 检查编号后是否为边界字符
  return /^(路|线|\(|（|\s|$)/.test(s.slice(n.length))
// 结束匹配函数
}

/**
 * 备用链路：/v3/assistant/inputtips?datatype=busline 拿线路 POI id，
 * 再 /v3/bus/lineid?id=... 取完整走向。两个接口与 linename 的日配额分开计算
 * （实测 linename 返回 10044 时这条链路仍可用，见 scripts/scan/scan-foreign.mjs 汉奇采集）。
 * lineid 返回的 busline 同样含 polyline / start_stop / end_stop / busstops，
 * 结构与 linename 一致 → 直接喂给 matchBusline，主循环无需改动。
 */
// 定义备用链路查询函数
async function queryAmapFallback(lineNo) {
  // 通过 inputtips 按线路号取线路 POI
  const t = await amapGet('/v3/assistant/inputtips', {
    // 指定关键词、城市与数据类型参数
    keywords: String(lineNo), city: CITYNAME, citylimit: 'true', datatype: 'busline',
  // 结束请求参数
  })
  // 打印 inputtips 调试信息
  console.error(`  [dbg] inputtips ${lineNo}: ${JSON.stringify(t).slice(0, 200)}`)
  // 配额耗尽则标记备用链路并退出
  if (isQuotaOut(t)) { FALLBACK_EXHAUSTED = true; return null }
  // 响应失败则返回空
  if (!t || t.status !== '1') return null
  // 筛选名称精确匹配且截取前四条 POI
  const ids = (t.tips || []).filter((x) => x && x.id && tipMatchesNo(x.name, lineNo)).slice(0, 4)
  // 打印匹配到的 POI 数量
  console.error(`  [dbg] matched tips: ${ids.length}`)
  // inputtips 是模糊搜索，对集团纯数字号经常只返回「408路 / 轨道交通4号线」这类干扰项，
  // 甚至 0 条。查不到精确 POI 一律返回 null（= 本轮无法判定，不记账），
  // 等 linename 次日额度恢复后用主链路重试；绝不能记成 not-found 把线路永久跳过。
  if (!ids.length) return null
  // 初始化线路数据数组
  const out = []
  // 遍历候选 POI
  for (const x of ids) {
    // 按 POI id 调用 lineid 接口
    const j = await amapGet('/v3/bus/lineid', { id: String(x.id), city: CITYNAME, extensions: 'all' })
    // 打印 lineid 调试信息
    console.error(`  [dbg] lineid ${x.id}: ${JSON.stringify(j).slice(0, 200)}`)
    // 配额耗尽则标记备用链路并退出
    if (isQuotaOut(j)) { FALLBACK_EXHAUSTED = true; return null }
    // 取出首条公交线数据
    const b = j && Array.isArray(j.buslines) && j.buslines[0]
    // 存在轨迹则加入数组
    if (b && b.polyline) out.push(b)
  // 结束遍历
  }
  // 有结果则返回数组否则返回空
  return out.length ? out : null
// 结束备用链路函数
}

// 定义查询高德线路数据的主函数
async function queryAmap(lineNo) {
  // 指定备用链路或主链路配额耗尽时走备用
  if (USE_LINEID || QUOTA_EXHAUSTED) return queryAmapFallback(lineNo)
  // 构造主链路查询参数对象
  const params = {
    // 参数：密钥、城市与线路关键词
    key: KEY, city: CITYNAME, keywords: String(lineNo),
    // 参数：扩展字段、输出格式与城市限制
    extensions: 'all', output: 'json', citylimit: 'true',
  // 结束参数对象
  }
  // 计算请求签名
  const sig = amapSig(params)
  // 参数对象转键值对数组
  const qs = Object.entries(params)
    // 编码参数并拼接查询串与签名
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&') + (sig ? `&sig=${sig}` : '')
  // 拼装完整请求地址
  const url = `${AMAP}?${qs}`
  // 最多重试三次
  for (let attempt = 0; attempt < 3; attempt++) {
    // 进入单次请求尝试
    try {
      // 发起带超时的请求
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
      // 解析响应 JSON
      const j = await res.json()
      // 成功且含线路数组则返回线路
      if (j && j.status === '1' && Array.isArray(j.buslines)) return j.buslines
      // 确认查无此线则返回空数组
      if (j && j.infocode === '10000' && j.status === '0') return [] // 查无此线
      // 若为配额耗尽错误则进入切换逻辑
      if (isQuotaOut(j)) {
        // 首次耗尽时进入提示分支
        if (!QUOTA_EXHAUSTED) {
          // 置位主链路配额耗尽标记
          QUOTA_EXHAUSTED = true
          // 打印自动切换备用链路提示
          console.error(`\n  [amap] linename 日配额耗尽（${j.infocode}），自动切换备用链路 inputtips → lineid，本轮继续采集。`)
        // 结束提示分支
        }
        // 切换备用链路继续查询
        return queryAmapFallback(lineNo)
      // 结束配额分支
      }
      // 额度/频率类报错先提示但不死循环
      if (j && (j.infocode === '10003' || j.infocode === '10004' || j.infocode === '10010' || j.infocode === '10002')) {
        // 打印受限错误码并提示重试或跳过
        console.error(`  [amap] ${lineNo} 受限 ${j.infocode}，${attempt < 2 ? '退避重试' : '跳过'}`)
      // 结束报错处理
      }
      // 末次尝试失败则返回空
      if (attempt === 2) return null
    // 捕获异常且末次尝试返回空
    } catch (e) { if (attempt === 2) return null }
    // 按尝试次数递增退避等待
    await sleep(800 * (attempt + 1))
  // 结束重试循环
  }
  // 所有尝试失败后返回空
  return null
// 结束查询函数
}

// 把高德 polyline 字符串（"lng,lat;lng,lat;..."，GCJ-02）解析为点列
function parsePolyline(s) {
  // 非字符串输入则返回空数组
  if (!s || typeof s !== 'string') return []
  // 初始化点列数组
  const out = []
  // 按分号拆分轨迹段并遍历
  for (const seg of s.split(';')) {
    // 拆分单段的经纬度字符串
    const [lng, lat] = seg.split(',')
    // 解析经纬度为浮点数
    const lo = parseFloat(lng), la = parseFloat(lat)
    // 跳过无效坐标
    if (!isFinite(lo) || !isFinite(la)) continue
    // 加入标准化点位对象
    out.push({ lat: la, lng: lo })
  // 结束遍历
  }
  // 返回点列数组
  return out
// 结束解析函数
}

// 按起讫站名给方向匹配高德 busline：返回 { polyline, busstops, reversed }
function matchBusline(buslines, firstStop, lastStop) {
  // 无线路数据则返回空
  if (!buslines || !buslines.length) return null
  // 定义站名归一化函数
  const norm = (s) => (s || '').replace(/\s|站$/g, '')
  // 归一化起讫站名
  const f = norm(firstStop), l = norm(lastStop)
  // 初始化最优线路与最高分
  let best = null, bestScore = -1
  // 遍历每条候选线路
  for (const bl of buslines) {
    // 归一化线路起讫站名
    const s = norm(bl.start_stop), e = norm(bl.end_stop)
    // 初始化得分与反转标记
    let score = -1, reversed = false
    // 线路两端站名齐全时进入匹配
    if (s && e) {
      // 正向包含起讫站得二分
      if (f && f.includes(s) && l && l.includes(e)) score = 2
      // 反向包含起讫站得二分并标记反转
      else if (f && f.includes(e) && l && l.includes(s)) { score = 2; reversed = true }
      // 正向部分包含得一分
      else if ((f && s.includes(f) && l && e.includes(l))) score = 1
      // 反向部分包含得一分并标记反转
      else if ((f && e.includes(f) && l && s.includes(l))) { score = 1; reversed = true }
    // 结束站名匹配
    }
    // 同分时优先「方向一致」的 busline（reversed=false）：高德常同时给正反两条线，
    // 精确方向那条才该被选中；否则会选到反方向再反转，站点数/顺序都对不上集团方向。
    if (score > bestScore || (score === bestScore && score >= 1 && !reversed && best && best.reversed)) {
      // 更新最高分
      bestScore = score
      // 记录当前最优线路与反转标记
      best = { bl, reversed }
    // 结束择优分支
    }
  // 结束遍历
  }
  // 无有效匹配或无轨迹则返回空
  if (!best || bestScore < 1 || !best.bl.polyline) return null
  // 返回轨迹、站点、反转标记与线路编号
  return { polyline: best.bl.polyline, busstops: best.bl.busstops || [], reversed: best.reversed, id: best.bl.id }
// 结束匹配函数
}

/** 两点球面近似距离（米），用于几何方向判定 */
// 定义两点近似球面距离函数
function distM(a, b) {
  // 按经纬度差估算米制距离
  return Math.hypot((a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180), (a.lat - b.lat) * 110540)
// 结束距离函数
}
/**
 * 几何方向判定：用「清洗后站点」的首末坐标判断 polyline 是否需要反转。
 * 站名匹配（matchBusline）在「线路改线 / 起讫站改名」时会失效（如 646 阳新路公交停车场
 * 改官堤路公交场站），此时回退到该方法：head 靠近首站且 tail 靠近末站 → 不反转；反之反转。
 * 用精确坐标比站名更可靠（站名可能改、坐标不会凭空对不上）。
 */
// 定义基于起讫站坐标判定是否反转的函数
function decideReverseByStops(pts, stops) {
  // 点位或站点不足时返回不可判定
  if (!pts.length || !stops || stops.length < 2) return { need: false, ok: false }
  // 取轨迹首尾两点
  const head = pts[0], tail = pts[pts.length - 1]
  // 取首站坐标
  const s0 = { lng: +stops[0].longitude, lat: +stops[0].latitude }
  // 取末站坐标
  const s1 = { lng: +stops[stops.length - 1].longitude, lat: +stops[stops.length - 1].latitude }
  // 计算正向距离和
  const normal = distM(head, s0) + distM(tail, s1)
  // 计算反向距离和
  const reversed = distM(head, s1) + distM(tail, s0)
  // 两端都离得很远（>3km）说明这条 polyline 与本方向站点根本不是同一条线，判失败
  if (normal > 6000 && reversed > 6000) return { need: false, ok: false }
  // 返回是否需要反转及可判定标记
  return { need: reversed < normal, ok: true }
// 结束判定函数
}

// ── 主流程 ──
if (!fs.existsSync(LIB)) { console.error('找不到线路库：' + LIB); process.exit(1) }
// 读取并解析线路库文件
const lib = JSON.parse(fs.readFileSync(LIB, 'utf8'))
// 过滤出未停运且有站点的线路
const lines = (lib.lines || []).filter((l) => l.status !== '停运' && l.stops)
// 按指定线路编号筛选待处理线路
const todo = ONLY.length ? lines.filter((l) => ONLY.includes(String(l.no))) : lines

// 增量重拉：只处理 scan-routes.mjs --detect-changes 登记的「站点变化的线路」
let changedLines = null
// 若指定变化清单则进入读取
if (ONLY_CHANGED) {
  // 尝试读取变化线路文件
  try {
    // 读取清单文本
    const txt = fs.readFileSync(ONLY_CHANGED, 'utf8')
    // 按分隔符拆分并转为集合
    changedLines = new Set(txt.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean))
  // 读取失败则使用空集合
  } catch (e) { changedLines = new Set() }
  // 清单为空时进入提示分支
  if (changedLines.size === 0) {
    // 打印无变化线路提示
    console.log(`（--only-changed ${ONLY_CHANGED} 无变化线路，跳过高德重拉）`)
    // 正常退出进程
    process.exit(0)
  // 结束空清单分支
  }
// 结束清单读取
}
// 按变化清单过滤最终待处理线路
const todoFinal = changedLines ? todo.filter((l) => changedLines.has(String(l.no))) : todo
// 非试运行则确保输出目录存在
if (!DRY) fs.mkdirSync(OUT, { recursive: true })

// 初始化采集统计对象
const stats = { total: todoFinal.length, done: 0, skipped: 0, matched: 0, probe: 0,
  // 统计字段：未收录、方向未匹配、兜底与校验失败
  amapMiss: 0, dirMiss: 0, fallback: 0, valMiss: 0 }

// 台账初始化：首次运行时按现有资产回填「所有方向已是 amap」的线路，
// 这样历史采集成果也进入台账，不会被重复请求。
loadProgress()
// 初始化历史回填计数
let seeded = 0
// 用全量线路回填已完成台账
for (const l of lines) {   // 用全量库回填，而非本轮 todo：--only 小样本也能记全历史成果
  // 取线路编号字符串
  const no = String(l.no)
  // 已记录则跳过
  if (progress.lines[no]) continue
  // 取线路所有方向
  const ds = (l.dirs && l.dirs.length ? l.dirs : [0]).map(Number)
  // 若所有方向均已是高德来源
  if (ds.every((d) => { const r = rowOf(no, d); return r && r.source === 'amap' })) {
    // 标记为已完成
    mark(no, 'done')
    // 累加回填计数
    seeded++
  // 结束方向判断
  }
// 结束回填循环
}
// 保存回填后的台账
saveProgress()
// 记录已有台账线路数
const loggedBefore = Object.keys(progress.lines).length
// 打印采集候选与参数摘要
console.log(`高德采集：候选 ${todoFinal.length} 条线${changedLines ? '（增量重拉）' : ''}，城市 ${CITYNAME}，间隔 ${DELAY}ms${DRY ? '（dry，不落盘）' : ''}`)
// 打印台账路径与回填数量
console.log(`进度台账 ${path.relative(process.cwd(), PROGRESS)}：已记录 ${loggedBefore} 条线（本次回填 ${seeded} 条）`)

// ── --validate-done：复校验已 done 的线，不过就撤销台账让它重拉 ──
// 这是 646 / 361 事故的防御机制：线路改道后资产仍是旧的，但台账标了 done 永久跳过。
// 纯本地校验（不发网络请求、不消耗高德配额），每轮 CI 都能跑。
if (VALIDATE_DONE || VALIDATE_ONLY) {
  // 初始化复校验与撤销计数
  let revalidated = 0, unmarked = 0
  // 创建异常线路明细列表
  const staleList = []
  // 遍历台账中每条线路
  for (const [no, state] of Object.entries(progress.lines)) {
    // --validate-done 只复校验 done（那些会被跳过的）；--validate-only 扫全部
    if (VALIDATE_DONE && state !== 'done') continue
    // 累加复校验计数
    revalidated++
    // 在线路库中查找对应线路
    const line = (lib.lines || []).find((x) => String(x.no) === no)
    // 找不到则跳过
    if (!line) continue
    // 取线路所有方向
    const dirs = (line.dirs && line.dirs.length ? line.dirs : [0]).map(Number)
    // 标记是否存在异常方向
    let anyBad = false
    // 遍历各方向进行几何校验
    for (const d of dirs) {
      // 读取该方向行数据
      const r = rowOf(no, d)
      // 非高德来源或数据不足则跳过
      if (!r || r.source !== 'amap' || !r.stops || r.stops.length < 2 || !r.route || r.route.length < 2) continue
      // 将展平轨迹还原为点列
      const poly = routeToPoly(r.route)
      // 按最大偏差校验站点贴合度
      const v = validateStopsAgainstPolyline(r.stops, poly, { maxDeviation: 200 })
      // 校验不过则记录异常明细
      if (!v.ok) { anyBad = true; staleList.push(`${no} dir${d} 偏离${v.maxDeviation.toFixed(0)}m@${v.worstStop}`) }
    // 结束方向遍历
    }
    // 只有 --validate-done（采集前自愈）才撤销台账；--validate-only 仅报告不改台账
    if (anyBad && VALIDATE_DONE) { delete progress.lines[no]; unmarked++ }
  // 结束线路遍历
  }
  // 有撤销且非试运行则保存台账
  if (unmarked && !DRY) saveProgress()
  // 打印复校验结果摘要
  console.log(`\n复校验 ${revalidated} 条线：${staleList.length} 条几何校验不过${VALIDATE_DONE ? `，已撤销 ${unmarked} 条台账，本轮自动重拉` : '（--validate-only 仅报告，未修改台账）'}`)
  // 存在异常明细时进入输出
  if (staleList.length) {
    // 打印前若干条异常明细
    console.log(`  异常明细：${staleList.slice(0, 12).join(' | ')}${staleList.length > 12 ? ` ... 等 ${staleList.length} 项` : ''}`)
  // 结束明细输出
  }
  // 纯校验模式进入退出分支
  if (VALIDATE_ONLY) {
    // 打印仅校验不采集提示
    console.log(`\n--validate-only 模式：仅校验，不采集、不改台账。`)
    // 正常退出进程
    process.exit(0)
  // 结束纯校验分支
  }
// 结束复校验分支
}

// 初始化完成计数
let doneCount = 0
// 初始化批次计数
let batchCount = 0
// 遍历最终待处理线路
for (const l of todoFinal) {
  // 备用链路也已耗尽则提前停机
  if (FALLBACK_EXHAUSTED) break
  // 达到本轮最大线路数则进入结束
  if (MAX_LINES && doneCount >= MAX_LINES) {
    // 打印达到上限提示
    console.log(`\n已达本轮上限 --max-lines ${MAX_LINES}，提前结束；台账已落盘，下轮自动续采。`)
    // 跳出主循环
    break
  // 结束上限判断
  }
  // 取线路编号字符串
  const no = String(l.no)
  // 取线路所有方向
  const dirs = (l.dirs && l.dirs.length ? l.dirs : [0]).map(Number)

  // 补齐模式：只重采「站点仍是集团站」的线路，两方向都已换成高德站的不浪费配额
  if (BACKFILL_STOPS) {
    // 无需补齐则跳过并计数
    if (!needsStopBackfill(no, dirs)) { stats.skipped++; continue }
  // 增量重拉：清单内线路强制重拉（无视台账 / 已 amap），实现「线路更新后获取最新走向」
  } else if (changedLines) {
    // 不跳过，直接走下方高德查询
  } else {
    // 台账命中即跳过：包括「高德未收录」「方向未匹配」这些过去每轮都会重打的线路
    if (isLogged(no)) { stats.skipped++; continue }

    // 双保险：台账被手删时，资产本身已全是 amap 的线也不重打（use-lineid 走独立配额，全部重跑）
    if (!FORCE && !USE_LINEID && dirs.every((d) => { const r = rowOf(no, d); return r && r.source === 'amap' })) {
      // 标记为已完成
      mark(no, 'done')
      // 保存进度台账
      saveProgress()
      // 累加跳过计数
      stats.skipped++
      // 跳出当前线路处理
      continue
    // 结束双保险判断
    }
  // 结束常规模式
  }

  // 调用高德查询获取当前线路数据
  const buslines = await queryAmap(no)
  // 备用链路耗尽则停机不记账
  if (FALLBACK_EXHAUSTED) break           // 两条链路都耗尽：不记账，下一轮重试
  // 接口失败则累加未收录并留待重试
  if (buslines === null) { stats.amapMiss++; continue } // 接口失败：保留现有 B 行，下一轮重试
  // 高德确认未收录则进入记账
  if (!buslines.length) {                              // 高德确认未收录：记账，以后不再问
    // 累加未收录计数
    stats.amapMiss++
    // 标记为未收录
    mark(no, 'not-found')
    // 保存进度台账
    saveProgress()
    // 跳出当前线路处理
    continue
  // 结束未收录分支
  }

  // 标记本线路是否有方向命中
  let lineMatched = false
  // 记录仍未落高德几何的方向数
  let unresolved = 0      // 该线仍未落 amap 的方向数
  // 标记是否存在临时探测故障
  let transient = false   // /line 探测失败属临时故障 → 不记账，下轮重试
  // 遍历各方向
  for (const d of dirs) {
    // 读取该方向现有行数据
    const prev = rowOf(no, d)
    // 补齐模式：站点已是高德的方向跳过，只补仍是集团站的方向
    if (BACKFILL_STOPS && isAmapStops(prev)) { stats.skipped++; continue }
    // 增量重拉时强制重写（含原已 amap 的方向）；否则遵守「amap 不覆盖」
    // use-lineid 走独立配额池，无视已有 amap 结果，全部重跑
    if (!BACKFILL_STOPS && !changedLines && !FORCE && !USE_LINEID && prev && prev.source === 'amap') { stats.skipped++; continue }

    // 取该方向的清洗后站点（优先复用现有资产，缺则补 /line）
    let base, rawStops
    // 现有资产站点充足则进入复用
    if (prev && Array.isArray(prev.stops) && prev.stops.length >= 2) {
      // 复用现有基础信息
      base = prev.base || {}
      // 复用现有站点明细
      rawStops = prev.stops
    // 否则进入上游探测
    } else {
      // 探测该方向的线路详情
      const r = await probe(l.code || no, d)
      // 探测失败则标记临时故障并跳过
      if (!r.ok) { stats.probe++; transient = true; unresolved++; continue }
      // 使用探测得到的基础信息
      base = r.base
      // 使用探测得到的站点明细
      rawStops = r.stops
      // 累加探测计数
      stats.probe++
    // 结束探测分支
    }
    // 站点不足则累加方向未匹配并跳过
    if (!Array.isArray(rawStops) || rawStops.length < 2) { stats.dirMiss++; unresolved++; continue }
    // 清洗站点明细
    const { stops } = cleanStops(rawStops)
    // 清洗后站点不足则跳过
    if (stops.length < 2) { stats.dirMiss++; unresolved++; continue }

    // 用 base 的稳定起讫站匹配高德方向：base.startStop/endStop 来自集团线路基础信息，
    // 不随站点数组被高德覆盖而改变，是该方向真实行进方向的可靠基准。
    // （站点数组经反复重采/反转后首末可能被打乱，不能用它判断方向。）
    const firstStop = (base && base.startStop) || (rawStops[0] && rawStops[0].stopName) || stops[0].stopName
    // 优先用基础信息末站再回退原始与清洗站点
    const lastStop = (base && base.endStop) || (rawStops[rawStops.length - 1] && rawStops[rawStops.length - 1].stopName) || stops[stops.length - 1].stopName
    // 按稳定起讫站匹配高德线路
    let m = matchBusline(buslines, firstStop, lastStop)
    // 匹配失败则用清洗站点首末再试一次
    if (!m) m = matchBusline(buslines, stops[0].stopName, stops[stops.length - 1].stopName)

    // 声明点位、反转、编号、名称与高德站点变量
    let pts, reversed, amapId, amapName, amapStops = null
    // 匹配成功时进入处理
    if (m) {
      // 站名匹配成功：沿用高德 busline 的 reversed 标记
      pts = parsePolyline(m.polyline)
      // 沿用匹配结果的反转标记
      reversed = m.reversed
      // 记录高德线路编号
      amapId = m.id || null
      // 记录高德线路名称
      amapName = (buslines[0] && buslines[0].name) || null
      // 站点以高德为准：busline 自带 busstops，替换掉集团 /line 的站点
      // （集团站含旧站残留/另一套 id，用户架构要求站点只用高德）
      const cand = busstopsToStops(m.busstops, reversed)
      // 候选站点充足则采用高德站点
      if (cand.length >= 2) amapStops = cand
    // 匹配失败则进入历史编号兜底
    } else {
      // 站名匹配失败（常见于线路改线 / 起讫站改名）：用资产已存的稳定 lineid 直查该方向
      // polyline，再按最新站点坐标做几何方向判定。没有 id 才真正放弃。
      const oldId = prev && prev.amap && (prev.amap.id || (prev.amap.newbus && prev.amap.newbus.id))
      // 无历史编号则累加未匹配并跳过
      if (!oldId) { stats.dirMiss++; stats.fallback++; unresolved++; continue }
      // 按历史编号调用 lineid 接口
      const j = await amapGet('/v3/bus/lineid', { id: String(oldId), city: CITYNAME, extensions: 'all' })
      // 配额耗尽则标记备用链路并停机
      if (isQuotaOut(j)) { FALLBACK_EXHAUSTED = true; break }
      // 取出首条公交线数据
      const bl = j && Array.isArray(j.buslines) && j.buslines[0]
      // 无轨迹则累加未匹配并跳过
      if (!bl || !bl.polyline) { stats.dirMiss++; stats.fallback++; unresolved++; continue }
      // 解析兜底轨迹为点列
      pts = parsePolyline(bl.polyline)
      // 按最新站点坐标判定方向
      const dec = decideReverseByStops(pts, stops)
      // 不可判定则累加未匹配并跳过
      if (!dec.ok) { stats.dirMiss++; stats.fallback++; unresolved++; continue }
      // 采用几何判定的反转结果
      reversed = dec.need
      // 记录历史线路编号
      amapId = String(oldId)
      // 记录兜底线路名称
      amapName = bl.name || null
      // 转换兜底线路的高德站点
      const cand = busstopsToStops(bl.busstops, reversed)
      // 候选站点充足则采用
      if (cand.length >= 2) amapStops = cand
      // 累加兜底计数
      stats.fallback++
    // 结束兜底分支
    }
    // 点位不足则累加未匹配并跳过
    if (!pts || pts.length < 2) { stats.dirMiss++; stats.fallback++; unresolved++; continue }
    // 高德 polyline 本就优化过，只做极轻抽稀去掉浮点抖动，不丢走向细节
    // reversed=true 表示该方向的起讫站与高德 busline 相反。必须反转点序，否则上下行几何
    // 同向重合，「全部」视角里后画的玫红会整条盖掉青蓝，方向箭头也反了。
    const route = simplify(pts, 0.00001)
    // 按反转标记决定是否反转点序
    const dirRoute = reversed ? route.slice().reverse() : route
    // 反转后点位不足则跳过
    if (dirRoute.length < 2) { stats.dirMiss++; stats.fallback++; unresolved++; continue }

    // 提取纬度与经度数组
    const lats = route.map((p) => p.lat), lngs = route.map((p) => p.lng)
    // 拼接经纬度边界字符串
    const bounds = `${Math.min(...lngs).toFixed(6)};${Math.min(...lats).toFixed(6)};${Math.max(...lngs).toFixed(6)};${Math.max(...lats).toFixed(6)}`
    // 写入该方向行数据
    putRow(no, d, {
      // 写入基础信息
      base,
      // 站点优先高德；高德没给 busstops 时才保留集团站（避免数据缺失）
      stops: slimStops(amapStops || stops),
      // 写入展平后的走向几何
      route: toFlat(dirRoute),
      // 标记已有可用走向
      snapped: true,
      // 标记来源为高德
      source: 'amap',
      // 写入高德算法版本号
      algo: AMAP_ALGO,
      // 保留上一行 amap 的既有元数据（如 newbus），只刷新会变的字段，避免丢失来源信息。
      // 但 primary 标记要清掉：本行已由 linename 重采，不再是 SSR 主数据源，
      // 否则 isAmapStops 会一直认它是 newbus 站点、backfill 永远跳过。
      amap: { ...((prev && prev.amap) || {}), name: amapName, reversed, id: amapId, primary: undefined,
        // 保留新公交元数据时更新边界与长度
        ...(prev && prev.amap && prev.amap.newbus ? { newbus: { ...prev.amap.newbus, bounds, length: prev.amap.newbus.length } } : {}) },
      // 沿用上一行的清洗报告
      clean: prev && prev.clean,
    // 结束行数据写入
    })
    // 累加方向命中计数
    stats.matched++
    // 标记本线路已命中
    lineMatched = true
  // 结束方向遍历
  }

  // 记账：临时故障不记，下一轮重试；否则按结果记入台账，本轮及后续都不再重打。
  // 每条线立即落盘，中途 Ctrl+C / 取消也只丢当前这一条，不会成片重复采集。
  //
  // 采集后几何校验（646/361 防御）：刚拉到的走向也可能与站点不贴合（如上游 polyline
  // 本身异常 / 站点清洗排序错乱），此时不能标 done，否则下轮跳过就再也发现不了。
  // 校验不过 → 标 partial，下一轮 --validate-done 复校验或 --retry-unmatched 会重拉。
  if (!transient) {
    // 初始认为全部方向有效
    let allValid = unresolved === 0
    // 全部有效时进入几何复校验
    if (allValid) {
      // 遍历各方向做落盘校验
      for (const d of dirs) {
        // 读取该方向行数据
        const r = rowOf(no, d)
        // 数据不全则标记无效并跳出
        if (!r || r.source !== 'amap' || !r.stops || r.stops.length < 2 || !r.route || r.route.length < 2) { allValid = false; break }
        // 还原轨迹为点列
        const poly = routeToPoly(r.route)
        // 按最大偏差校验站点贴合度
        const v = validateStopsAgainstPolyline(r.stops, poly, { maxDeviation: 200 })
        // 校验不过则标记无效并累加失败
        if (!v.ok) { allValid = false; stats.valMiss++; break }
      // 结束方向校验
      }
    // 结束全部有效分支
    }
    // 按校验结果标记线路状态
    mark(no, allValid ? 'done' : (lineMatched ? 'partial' : 'no-match'))
    // 保存进度台账
    saveProgress()
  // 结束记账分支
  }

  // 线路命中则累加完成计数
  if (lineMatched) stats.done++
  // 累加实际处理计数
  doneCount++
  // 每处理若干线路或末条时进入进度输出
  if (doneCount % 25 === 0 || doneCount === todo.length) {
    // 拼装进度提示文本
    const msg = `  已处理 ${doneCount}/${todo.length}（amap 命中 ${stats.matched} 方向，未收录 ${stats.amapMiss}）`
    // 持续集成环境按行打印进度
    if (CI_LOG) console.log(msg)
    // 本地环境回车刷新进度
    else process.stdout.write(`\r${msg}`)
    // 请求串行刷写分片
    await requestFlush()
    // 保存进度台账
    saveProgress()
  // 结束进度输出
  }
  // 每 BATCH_SIZE 条线后插入一次长延迟（3×DELAY），降低高德侧限流概率；
// 高德免 Key 接口对同一 IP 有 QPS 限制，连续请求过密会导致 /line 接口返回「未找到」（实际存在）。
batchCount++
// 存在请求间隔时进入等待
if (DELAY) {
  // 整批结束用三倍间隔否则用普通间隔
  const batchDelay = (batchCount % BATCH_SIZE === 0) ? DELAY * 3 : DELAY
  // 等待相应时长
  await sleep(batchDelay)
// 结束等待分支
}
// 结束主循环
}
// 等待刷写队列完成
await flushTail
// 刷写剩余待写分片
flushDirty()
// 保存最终进度台账
saveProgress()
// 本地环境输出换行
if (!CI_LOG) process.stdout.write('\n')

// 创建台账状态计数对象
const tally = {}
// 统计各状态线路数量
for (const s of Object.values(progress.lines)) tally[s] = (tally[s] || 0) + 1
// 统计已落盘分片文件
const files = [...SHARDS.keys()].filter((k) => !DRY && fs.existsSync(shardPath(k)))
// 补齐模式打印说明
if (BACKFILL_STOPS) console.log('（--backfill-stops：仅补齐站点仍为集团站的方向，已转好的不动）')
// 打印写入方向与覆盖线路统计
console.log(`\n完成：写入 amap 方向 ${stats.matched} 个（覆盖线路 ${stats.done} 条），跳过 ${stats.skipped}`)
// 打印未收录与未匹配等统计
console.log(`高德未收录 ${stats.amapMiss} 条线（保留 OSRM 兜底），方向未匹配 ${stats.dirMiss}，补 /line ${stats.probe}，几何校验未通过 ${stats.valMiss}`)
// 打印分片数量与写出字节数
console.log(`分片 ${files.length} 个，本次写出 ${(writeBytes / 1024).toFixed(1)} KB${DRY ? '（dry 未落盘）' : ''}`)
// 打印台账路径与线路总数开头
console.log(`进度台账 ${path.relative(process.cwd(), PROGRESS)}：共 ${Object.keys(progress.lines).length} 条线 ` +
  // 拼接各状态线路数量
  `(done ${tally.done || 0} / partial ${tally.partial || 0} / no-match ${tally['no-match'] || 0} / not-found ${tally['not-found'] || 0})`)
// 两条链路配额均耗尽时打印停机的提示
if (FALLBACK_EXHAUSTED) console.log('主链路与备用链路配额均耗尽，提前停机；未处理的线路未记账，次日 0 点后重跑自动续采。')
// 仅主链路耗尽时打印切换备用链路的提示
else if (QUOTA_EXHAUSTED) console.log('本轮 linename 配额耗尽，已自动切换备用链路 inputtips → lineid 继续采集。')
// 打印未命中方向由 OSRM 兜底的提示
console.log('提示：未命中 amap 的方向仍由 scan-routes.mjs 的 OSRM 几何兜底，无需手动处理；如需重试未命中线路用 --retry-unmatched。')
// 正常退出进程
process.exit(0)
