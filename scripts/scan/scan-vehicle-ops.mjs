/**
 * 全车营运信息采集（每 15 分钟由 GitHub Actions 触发）
 *
 * 遍历 lines.json 全部在运线路 × 所有方向，逐车采集 detailData 实时数据，
 * 按「自编号 orgId」聚合出每辆车的营运档案，按日期时间分片落盘到
 *   .cache/vehicle-ops/YYYY-MM-DD/HHMM.json
 * 维护一份跨分片累计档案
 *   .cache/vehicle-ops/profile.json  （本地备份，不入库；数据面板静态兜底读取 /static/vehicle-ops/profile.json）
 *
 * 单车档案字段（数据面板展示）：
 *   orgId        自编号
 *   maxSpeed     历史最高车速（跨分片取最大）
 *   speedCount   超速次数（车速 > SPEED_LIMIT 的采样次数）
 *   onlineAt     首次上线时间（首次出现的采集时刻）
 *   offlineAt    最后在线时间（最近一次出现的采集时刻）
 *   departures   历史发车次数（跨分片出现次数）
 *   transfers    车辆调配记录（线路变更历史，[{from,to,at}]）
 *   company      所属营运公司（按 orgId 首位数字推断）
 *   lines        出现过的线路号集合
 *
 * 请求协议三条铁律：POST + application/json；openId 放请求头；值任意非空。
 * 环境变量：SCAN_BASE（上游反代）、OPS_CONCURRENCY / OPS_DELAY（限速）。
 * 用法：node scripts/scan/scan-vehicle-ops.mjs [--dry]
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径处理模块
import path from 'node:path'
// 导入从模块地址转文件路径的函数
import { fileURLToPath } from 'node:url'
// md5.ts 为前端 ESM，仓库 package.json 无 type:module：用 data: URL 载入（与 scan-foreign.mjs 同法）
const MD5_SRC = fs.readFileSync(new URL('../../src/utils/md5.ts', import.meta.url), 'utf8')
// 以 data URL 方式动态载入 MD5 摘要实现
const { md5 } = await import('data:text/javascript;base64,' + Buffer.from(MD5_SRC).toString('base64'))

// 计算当前脚本所在目录路径
const __dirname = path.dirname(fileURLToPath(import.meta.url))
// 计算项目根目录路径（脚本在 scripts/scan/，需上溯两级）
const ROOT = path.resolve(__dirname, '..', '..')
// 拼装线路库文件路径
const LINES_FILE = path.resolve(ROOT, 'src/static/lines/lines.json')
// 拼装非集团线路库文件路径（蔡城/木兰/汉奇/新洲）
const FOREIGN_LINES_FILE = path.resolve(ROOT, 'src/static/lines/foreign-lines.json')
// 拼装营运数据输出目录路径（本地缓存，放在 .cache 下避免被 uni-app 打进 dist）
const OUT_DIR = path.resolve(ROOT, '.cache/vehicle-ops')
// 拼装累计档案文件路径
const PROFILE_FILE = path.resolve(OUT_DIR, 'profile.json')
// 读取上游反代地址，缺省为官方接口
const BASE = process.env.SCAN_BASE || 'https://customized.wuhanbus.com/gps-resapi/wechat/bus'
// 定义城市代码常量
const CITY = '420100'
// 定义请求头：内容类型与_openId
const HEADERS = { 'Content-Type': 'application/json', openId: 'wx_openid_dev_001' }
// 定义公共请求参数对象
const COMMON = {
  // 城市代码字段
  cityCode: CITY,
  // 小马应用标识字段
  xiaomaAppId: 'wxaa1d01cdc96a2c0c',
  // 应用密钥字段
  appKey: 'A0CADFE6F3B914A2',
  // 应用类型字段
  appType: 4,
  // 编码类型字段
  codeType: 1,
  // 渠道编号字段
  channelId: 23000003,
  // 应用来源字段
  appSource: 2,
// 公共参数对象结束
}
// 超速阈值，可由环境变量覆盖
const SPEED_LIMIT = Number(process.env.OPS_SPEED_LIMIT || 60) // 超速阈值 km/h
// 最低记录车速：低于此值的车辆视为无效数据（停运/怠速/GPS 漂移），不入库。
// 默认 40 km/h，可用 OPS_MIN_SPEED 覆盖；设 0 关闭过滤。
const MIN_SPEED = Math.max(0, Number(process.env.OPS_MIN_SPEED || 40))
// 并发数量，可由环境变量覆盖
const CONCURRENCY = Math.max(1, Number(process.env.OPS_CONCURRENCY || 6))
// 每批采集间隔毫秒数
const DELAY = Math.max(0, Number(process.env.OPS_DELAY || 25))
// 请求超时时间常量
const TIMEOUT = 15000
// 是否为预演模式的标志
const DRY = process.argv.includes('--dry')

// 提取命令行参数数组
const argv = process.argv.slice(2)
// 定义读取命名参数的箭头函数
const argOf = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
// 解析仅采集的线路号列表
const ONLY = String(argOf('only', '')).split(',').map((s) => s.trim()).filter(Boolean)

// 定义异步睡眠函数
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 定义中文数字数组
const CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九']
// 定义公交集团名称前缀
const GROUP_PREFIX = '武汉市公共交通集团有限责任公司'

// 采集时刻（北京时间）：分片文件名 HHMM 用 UTC+8
const now = new Date()
// 换算为北京时间
const bj = new Date(now.getTime() + 8 * 3600 * 1000)
// 定义两位补零函数
const p = (n) => String(n).padStart(2, '0')
// 拼装北京日期字符串
const DATE = `${bj.getUTCFullYear()}-${p(bj.getUTCMonth() + 1)}-${p(bj.getUTCDate())}`
// 拼装北京时分字符串
const HHMM = `${p(bj.getUTCHours())}${p(bj.getUTCMinutes())}`
// 拼装完整采集时刻字符串
const AT = `${DATE} ${p(bj.getUTCHours())}:${p(bj.getUTCMinutes())}`

// 当前分片：orgId -> 车实时记录
const slice = {}
// 全局看板快照（本轮所有线路的车辆，按线路号分组，供数据面板展示）
const busesByLine = {}

// MD5(自编号) -> 明文（首位数字 = 营运公司）
// 20 万条 MD5 每轮重建很慢，Actions 用 actions/cache 持久化本文件；本地首次运行自动构建。
const DICT_CACHE = process.env.MD5_DICT_CACHE || path.resolve(ROOT, '.cache/vehicle-ops-md5-dict.json')
// 创建哈希到明文的映射表
const dict = new Map()
// 标记字典是否来自缓存
let dictFromCache = false
// 尝试读取缓存文件
try {
  // 解析缓存的_JSON_内容
  const cached = JSON.parse(fs.readFileSync(DICT_CACHE, 'utf8'))
  // 遍历缓存条目写入字典
  for (const [k, v] of Object.entries(cached)) dict.set(k, v)
  // 标记字典来自缓存
  dictFromCache = dict.size > 0
// 读取缓存失败则现场构建
} catch (e) { /* 首次运行或缓存失效：现场构建 */ }
// 缓存未命中时构建字典
if (!dictFromCache) {
  // 遍历零到二十万的自编号
  for (let i = 0; i <= 200000; i++) {
    // 将数字转为字符串
    const s = String(i)
    // 计算该自编号的哈希值
    const h = md5(s)
    // 未存在则写入字典
    if (!dict.has(h)) dict.set(h, s)
  // 循环结束
  }
  // 尝试写回缓存文件
  try {
    // 递归创建缓存目录
    fs.mkdirSync(path.dirname(DICT_CACHE), { recursive: true })
    // 写出字典_JSON_文件
    fs.writeFileSync(DICT_CACHE, JSON.stringify(Object.fromEntries(dict)))
  // 写缓存失败仅打印告警
  } catch (e) { console.log(`MD5 字典缓存写入失败（不影响采集）：${e.message}`) }
// 条件结束
}
// 打印字典条数与来源
console.log(`MD5 反查字典：${dict.size} 条（${dictFromCache ? '缓存命中' : '现场构建'}）`)

// 读取线路库_JSON
const db = JSON.parse(fs.readFileSync(LINES_FILE, 'utf8'))
// 读取非集团线路库_JSON（可能不存在）
let foreignDb = { lines: [] }
try { foreignDb = JSON.parse(fs.readFileSync(FOREIGN_LINES_FILE, 'utf8')) } catch (e) { /* 首次运行 */ }
// 合并集团与非集团线路
const allDbLines = [...(db.lines || []), ...(foreignDb.lines || [])]
// 过滤在运且有站点的线路
const lines = allDbLines.filter((l) => {
  // 停运或无站点则排除
  if (l.status === '停运' || !l.stops) return false
  // 非集团线路且非实时数据则排除（掌上公交采集的线路才有实时数据）
  if (l.companyKey && l.companyKey !== 'JT' && l.realtime === false) return false
  // 指定线路时只保留指定项
  if (ONLY.length && !ONLY.includes(String(l.no))) return false
  // 保留该线路
  return true
// 过滤结束
})
// 打印待采线路数量
console.log(`待采线路：${lines.length} 条`)

// 定义获取车辆详情的异步函数
async function detailData(lineId) {
  // 请求详情数据接口
  const res = await fetch(BASE + '/detailData', {
    // 指定请求方法为_POST
    method: 'POST',
    // 携带公共请求头
    headers: HEADERS,
    // 请求体含公共参数与线路编号
    body: JSON.stringify({ ...COMMON, lineId }),
    // 设置请求超时信号
    signal: AbortSignal.timeout(TIMEOUT),
  // 请求选项结束
  })
  // 解析并返回响应_JSON
  return await res.json()
// 函数结束
}

// 掌上公交 API（新洲/木兰/汉奇等非集团线路实时数据）
const PALM_BASE = 'https://wx.mygolbs.com/WxBusServer/ApiData.do'
// 掌上公交签名（从环境变量 PALM_BUS_SIGN 读取，需从微信小程序抓包获取）
const PALM_SIGN = process.env.PALM_BUS_SIGN || ''
// 是否支持掌上公交采集
const PALM_ENABLED = !!PALM_SIGN

// 掌上公交获取车辆详情
async function detailDataPalm(lineName, direction) {
  // 拼装请求体
  const body = `CMD=104&LINENAME=${encodeURIComponent(lineName)}&DIRECTION=${direction}&CITYNAME=${encodeURIComponent('武汉市')}&STATIONORDER=0&TIMESTAMP=${Date.now()}&system=wechat&SIGN=${PALM_SIGN}`
  // 请求掌上公交接口
  const res = await fetch(PALM_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Mozilla/5.0 MicroMessenger/7.0.20' },
    body,
    signal: AbortSignal.timeout(TIMEOUT),
  })
  // 解析并返回
  return await res.json()
// 函数结束
}

// 待发计划：/detailPlanTime 返回 data 数组，附明文 orgBusId，可确定「车辆 → 线路」配属
async function detailPlanTime(lineId) {
  // 请求待发计划接口
  const res = await fetch(BASE + '/detailPlanTime', {
    // 指定请求方法为_POST
    method: 'POST',
    // 携带公共请求头
    headers: HEADERS,
    // 请求体含公共参数与线路编号
    body: JSON.stringify({ ...COMMON, lineId }),
    // 设置请求超时信号
    signal: AbortSignal.timeout(TIMEOUT),
  // 请求选项结束
  })
  // 解析并返回响应_JSON
  return await res.json()
// 函数结束
}

// 车辆配属：orgId -> { orgId, lineNo, company, source:'online'|'plan', planTime }
// 在超速判定（及低速过滤）之前先确定每车正确的营运公司与配属线路；在线营运状态优先于待发计划。
const affil = {}
// 定义登记车辆配属的函数
function setAffil(orgId, lineNo, source, extra = {}) {
  // 无自编号则直接返回
  if (!orgId) return
  // 取该车辆当前配属记录
  const cur = affil[orgId]
  // 在线营运状态优先决定配属线路；但 /detailPlanTime 给的计划发车时间即使被在线覆盖也要保留
  if (cur && cur.source === 'online' && source !== 'online') {
    // 保留计划发车时间
    if (extra.planTime && !cur.planTime) cur.planTime = extra.planTime
    // 返回
    return
  // 条件结束
  }
  // 写入或合并配属记录
  affil[orgId] = { ...(cur || {}), orgId, lineNo, company: companyOf(orgId), source, at: AT, ...extra }
// 函数结束
}

// 定义解析明文自编号的函数
function plainOf(b) {
  // 用字典反查明文自编号
  return dict.get(String(b.busId || b.busNo || '').toLowerCase()) || ''
// 函数结束
}

// 定义推断营运公司的函数
function companyOf(plain) {
  // 取自编号首位数字
  const d = plain.charAt(0)
  // 按首位数字映射到营运公司
  return d >= '1' && d <= '9' ? `${GROUP_PREFIX}${CN[Number(d)]}营运公司` : '其他/非集团'
// 函数结束
}

// 定义取车速数值的函数
function numSpeed(b) {
  // 将车速转为数字
  const n = Number(b.gpsSpeed)
  // 有限数则保留否则归零
  return Number.isFinite(n) ? n : 0
// 函数结束
}

// 并发遍历线路 × 方向
const jobs = []
// 遍历在运线路
for (const l of lines) {
  // 取线路编码，缺省用线路号
  const code = l.code || l.no
  // 遍历线路各方向
  for (const dir of (l.dirs && l.dirs.length ? l.dirs : [0])) {
    // 压入线路乘方向任务
    jobs.push({ no: String(l.no), code, dir, companyKey: l.companyKey || 'JT', lineName: l.name || String(l.no) })
  // 方向循环结束
  }
// 线路循环结束
}
// 打印采集任务总数
console.log(`采集任务：${jobs.length} 个（线路×方向）`)

// 初始化任务游标
let next = 0
// 初始化成功失败与样本计数
let ok = 0, fail = 0, busCount = 0
// 创建并发工作协程数组
const workers = Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, async () => {
  // 循环领取任务
  while (true) {
    // 取当前游标并自增
    const i = next++
    // 任务耗尽则退出
    if (i >= jobs.length) return
    // 取出当前任务
    const j = jobs[i]
    // 判断是否非集团线路
    const isForeign = j.companyKey && j.companyKey !== 'JT'
    // 声明响应数据变量
    let payload
    // 非集团线路走掌上公交 API
    if (isForeign) {
      // 掌上公交未启用则跳过
      if (!PALM_ENABLED) { continue }
      try {
        // 调用掌上公交接口
        payload = await detailDataPalm(j.lineName, j.dir)
      } catch (e) { fail++; continue }
      // 掌上公交返回格式不同，需转换
      if (!payload || !payload.data) { fail++; continue }
      // 转换为统一格式
      payload = { success: true, data: { lineBusDtoList: (payload.data.list || []).map(b => ({
        busId: b.busNumber || '',
        busNo: b.busNumber || '',
        gpsSpeed: b.speed || 0,
        gpsTime: String(b._recTime || ''),
        arrived: String(b.arrive || '0'),
        busOrder: b.index || 0,
      })) } }
    } else {
      // 集团线路走武汉公交 API
      // 拼装线路编号
      const lineId = `${CITY}-${j.code}-${j.dir}`
      // 尝试请求详情接口
      try {
        // 获取车辆详情数据
        payload = await detailData(lineId)
      // 捕获请求异常
      } catch (e) {
        // 失败计数加一
        fail++
        // 继续下一轮循环
        continue
      // 异常处理结束
      }
    }
    // 校验响应码，失败则计数并跳过
    if (!payload || payload.success !== true || !payload.msg || payload.msg.code !== '20000') { fail++; continue }
    // 取出在线车辆列表
    const list = (payload.data && payload.data.lineBusDtoList) || []
    // 成功计数加一
    ok++
    // 初始化该线路车辆数组
    if (!busesByLine[j.no]) busesByLine[j.no] = []
    // ① 待发计划：拿明文 orgBusId → 配属线路（失败不影响在线采集）
    try {
      // 获取待发计划数据
      const pl = await detailPlanTime(lineId)
      // 校验计划响应成功且为数组
      if (pl && pl.success === true && Array.isArray(pl.data)) {
        // 遍历计划条目
        for (const it of pl.data) {
          // 解析明文自编号，回退字典反查
          const oid = String(it.orgBusId || it.orgBusNo || '') || dict.get(String(it.busId || '').toLowerCase()) || ''
          // 登记计划配属与发车时间
          if (oid) setAffil(oid, j.no, 'plan', { planTime: String(it.planTime || it.planStartTime || '') })
        // 计划条目遍历结束
        }
      // 条件结束
      }
    // 计划接口偶发失败忽略
    } catch (e) { /* 计划接口偶发失败忽略 */ }
    // 遍历在线车辆列表
    for (const b of list) {
      // 反查车辆明文自编号
      const plain = plainOf(b)
      // 确定自编号，回退车牌或车辆编号
      const orgId = plain || String(b.busNo || b.busId || '')
      // 无自编号则跳过
      if (!orgId) continue
      // ② 在线营运状态：先确定营运公司与配属线路（在超速判定与低速过滤之前，所有在线车都登记）
      if (plain) setAffil(plain, j.no, 'online')
      // 取车辆车速数值
      const speed = numSpeed(b)
      // 低速过滤：低于 MIN_SPEED 的车辆不记录（停运/怠速/GPS 漂移等无效数据）
      if (speed < MIN_SPEED) continue
      // 车辆样本计数加一
      busCount++
      // 取定位时间字符串
      const gpsTime = String(b.gpsTime || '')
      // 判断定位时间长度是否足够
      const time = gpsTime.length >= 14
        // 格式化为月日时分秒
        ? `${gpsTime.slice(4, 6)}-${gpsTime.slice(6, 8)} ${gpsTime.slice(8, 10)}:${gpsTime.slice(10, 12)}:${gpsTime.slice(12, 14)}`
        // 否则使用采集时刻
        : AT
      // 取或新建该车辆分片记录
      const rec = slice[orgId] || (slice[orgId] = {
        // 自编号字段
        orgId,
        // 线路号字段
        lineNo: j.no,          // 营运线路号（本轮采到的线路，如 337）；跨分片取最后一次
        // 最高车速初始为零
        maxSpeed: 0,
        // 超速次数初始为零
        speedCount: 0,
        // 上线时间初始为采集时刻
        onlineAt: AT,
        // 离线时间初始为采集时刻
        offlineAt: AT,
        // 发车次数初始为零
        departures: 0,
        // 调配记录初始为空数组
        transfers: [],
        // 所属营运公司
        company: companyOf(plain),
        // 经过线路集合初始为空
        lines: [],
        // 样本数初始为零
        samples: 0,
        // 超速明细初始为空数组
        speedEvents: [],       // 本轮超速明细 [{at, speed, lineNo}]，POST 时随本轮数据一起上报
      // 记录对象构造结束
      })
      // 若车速更高则更新最高车速
      if (speed > rec.maxSpeed) rec.maxSpeed = speed
      // 若车速超过限速
      if (speed > SPEED_LIMIT) {
        // 超速次数加一
        rec.speedCount++
        // 追加一条超速明细
        rec.speedEvents.push({ at: AT, speed, lineNo: j.no })
      // 条件结束
      }
      // 更新最早上线时间
      if (AT < rec.onlineAt) rec.onlineAt = AT
      // 更新最晚离线时间
      if (AT > rec.offlineAt) rec.offlineAt = AT
      // 发车次数加一
      rec.departures++
      // 样本数加一
      rec.samples++
      // 更新线路号
      rec.lineNo = j.no
      // 更新营运方向
      rec.dir = Number(j.dir) // 营运方向：0 上行 / 1 下行（取最后一次采到的方向）
      // 若出现新的线路
      if (!rec.lines.includes(j.no)) {
        // 记录一次线路调配
        if (rec.lines.length) rec.transfers.push({ from: rec.lines[rec.lines.length - 1], to: j.no, at: AT })
        // 追加线路号
        rec.lines.push(j.no)
      // 条件结束
      }
      // 追加车辆到线路快照
      busesByLine[j.no].push({ orgId, no: j.no, dir: j.dir, speed, time, arrived: b.arrived, busOrder: b.busOrder })
    // 车辆遍历结束
    }
    // 按间隔睡眠限速
    await sleep(DELAY)
  // 工作循环结束
  }
// 工作协程定义结束
})
// 等待所有协程完成
await Promise.all(workers)

// 打印采集完成统计
console.log(`采集完成：成功 ${ok} / 失败 ${fail} / 车辆样本 ${busCount} / 配属登记 ${Object.keys(affil).length} 辆（在线 ${Object.values(affil).filter((a) => a.source === 'online').length}）`)

// 预演模式分支
if (DRY) {
  // 提示未写任何文件
  console.log('--dry：未写文件')
  // 退出进程
  process.exit(0)
// 条件结束
}

// 落盘分片
fs.mkdirSync(path.resolve(OUT_DIR, `./${DATE}`), { recursive: true })
// 拼装分片文件路径
const sliceFile = path.resolve(OUT_DIR, DATE, `${HHMM}.json`)
// 构造分片输出对象
const sliceOut = {
  // 采集时刻字段
  at: AT,
  // 日期字段
  date: DATE,
  // 超速阈值字段
  speedLimit: SPEED_LIMIT,
  // 成功线路数字段
  lineCount: ok,
  // 车辆样本数字段
  busCount,
  // 按线路车辆字段
  lines: busesByLine,
  // 车辆记录字段
  buses: slice,
// 对象构造结束
}
// 写入分片_JSON_文件
fs.writeFileSync(sliceFile, JSON.stringify(sliceOut, null, 2) + '\n', 'utf8')
// 打印分片写入成功
console.log(`√ 已写分片 ${path.relative(ROOT, sliceFile)}`)

// 累计档案：读旧 profile，按 orgId 合并
let profile = { updated: AT, speedLimit: SPEED_LIMIT, days: [], buses: {} }
// 尝试读取旧档案
try {
  // 解析旧档案_JSON
  const old = JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8'))
  // 含车辆表则沿用旧档案
  if (old && old.buses && typeof old.buses === 'object') profile = old
// 首次运行保持空档案
} catch (e) { /* 首次运行 */ }

// 遍历分片中各车辆记录
for (const [orgId, rec] of Object.entries(slice)) {
  // 取旧记录或新建车辆档案
  const prev = profile.buses[orgId] || (profile.buses[orgId] = {
    // 新档案首行字段
    orgId, lineNo: rec.lineNo, maxSpeed: 0, speedCount: 0, onlineAt: rec.onlineAt, offlineAt: rec.offlineAt,
    // 新档案次行字段
    departures: 0, transfers: [], company: rec.company, lines: [], samples: 0,
  // 新档案构造结束
  })
  // 更新车辆线路号
  prev.lineNo = rec.lineNo || prev.lineNo
  // 更新营运方向
  if (rec.dir === 0 || rec.dir === 1) prev.dir = rec.dir
  // 取更高的最高车速
  if (rec.maxSpeed > prev.maxSpeed) prev.maxSpeed = rec.maxSpeed
  // 累加超速次数
  prev.speedCount += rec.speedCount
  // 取更早上线时间
  if (rec.onlineAt < prev.onlineAt) prev.onlineAt = rec.onlineAt
  // 取更晚离线时间
  if (rec.offlineAt > prev.offlineAt) prev.offlineAt = rec.offlineAt
  // 累加发车次数
  prev.departures += rec.departures
  // 累加样本数
  prev.samples += rec.samples
  // 更新营运公司
  prev.company = rec.company || prev.company
  // 遍历出现过的线路
  for (const ln of rec.lines) {
    // 若是新线路
    if (!prev.lines.includes(ln)) {
      // 记录一次线路调配
      if (prev.lines.length) prev.transfers.push({ from: prev.lines[prev.lines.length - 1], to: ln, at: rec.offlineAt })
      // 追加线路号
      prev.lines.push(ln)
    // 条件结束
    }
  // 线路遍历结束
  }
  // 合并调配记录（按 from+to+at 去重）
  const seen = new Set(prev.transfers.map((t) => `${t.from}|${t.to}|${t.at}`))
  // 遍历本轮调配记录
  for (const t of rec.transfers) {
    // 拼装调配唯一键
    const k = `${t.from}|${t.to}|${t.at}`
    // 未出现则追加并登记
    if (!seen.has(k)) { prev.transfers.push(t); seen.add(k) }
  // 遍历结束
  }
  // 写库用的是 slice（本轮 rec），跨轮次调配只写进 prev 会落不了数据库。
  // 把累积的调配历史回填给 rec，API 侧再按 from|to|at 合并去重。
  rec.transfers = prev.transfers
// 车辆遍历结束
}

// 日期未登记则追加
if (!profile.days.includes(DATE)) profile.days.push(DATE)
// 日期排序
profile.days.sort()
// 更新档案时间
profile.updated = AT
// 更新超速阈值
profile.speedLimit = SPEED_LIMIT
// 写入累计档案_JSON
fs.writeFileSync(PROFILE_FILE, JSON.stringify(profile, null, 2) + '\n', 'utf8')
// 打印累计档案写入成功
console.log(`√ 已写累计档案 ${path.relative(ROOT, PROFILE_FILE)}（${Object.keys(profile.buses).length} 辆车）`)

// ── 同步到 Vercel 数据库（通过 Serverless Function）──
// 环境变量 VEHICLE_OPS_API = https://<你的vercel域>/api/vehicle-ops
//           VEHICLE_OPS_TOKEN = 与 Vercel 环境变量同名同值（POST 鉴权）
// 缺任一则跳过（静态 JSON 仍落盘，向后兼容）。
const OPS_API = process.env.VEHICLE_OPS_API || ''
// 数据库鉴权令牌环境变量
const OPS_TOKEN = process.env.VEHICLE_OPS_TOKEN || ''
// 写库结果：true=成功，false=未配凭据或失败。失败必须让 Actions 真正失败（非零退出），
// 否则 Actions 恒 success、数据却没进库，采集轮次看起来一切正常实则空转。
let dbOk = false
// 若配置了接口与令牌
if (OPS_API && OPS_TOKEN) {
  // 尝试同步数据库
  try {
    // 请求数据库同步接口
    const res = await fetch(OPS_API, {
      // 指定请求方法为_POST
      method: 'POST',
      // 请求头含鉴权令牌
      headers: { 'Content-Type': 'application/json', 'x-api-key': OPS_TOKEN },
      // 请求体含车辆与配属数据
      body: JSON.stringify({ at: AT, buses: Object.values(slice), affiliations: Object.values(affil),
        // 超速事件明细：本轮所有超速车辆的 speedEvents 展开成一个扁平数组，
        // 每条 {orgId, at, speed, lineNo}，API 侧批量 INSERT INTO vehicle_ops_speed_events
        speedEvents: Object.values(slice)
          // 过滤出有超速事件的车辆
          .filter((r) => r.speedEvents && r.speedEvents.length)
          // 展开为扁平事件数组
          .flatMap((r) => r.speedEvents.map((e) => ({ orgId: r.orgId, ...e }))),
      // 请求体结尾
      }),
      // 设置请求超时信号
      signal: AbortSignal.timeout(30000),
    // 请求选项结束
    })
    // 解析响应_JSON
    const j = await res.json()
    // 若响应成功
    if (res.ok) {
      // 打印同步成功信息
      console.log(`√ 已同步到 Vercel 数据库：${j.upserted} 辆车`)
      // 标记写库成功
      dbOk = true
    // 否则分支
    } else {
      // 打印接口返回错误
      console.log(`× Vercel API 返回 ${res.status}：${JSON.stringify(j)}`)
    // 条件结束
    }
  // 捕获异常分支
  } catch (e) {
    // 打印同步失败告警
    console.log(`× 同步 Vercel 数据库失败（不影响本地落盘）：${e.message}`)
  // 异常处理结束
  }
// 否则分支
} else {
  // 提示未配置凭据跳过同步
  console.log('（未配 VEHICLE_OPS_API / VEHICLE_OPS_TOKEN，跳过数据库同步）')
// 条件结束
}
// 本地静态 JSON 仍保留（离线兜底），但数据库同步失败必须如实反映到退出码，
// 让 GitHub Actions 显示失败、CF Worker 的健康检查能感知并触发重试。
if (!dbOk) process.exitCode = 1
