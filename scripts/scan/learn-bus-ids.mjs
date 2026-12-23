// @ts-nocheck — 纯 JS 语义（无类型标注）：Node 20 可直接运行
// ─────────────────────────────────────────────────────────────
// learn-bus-ids.mjs — 车辆编号映射学习（本地优先，缺失才在线解码）
//   1) 已有 bus-id-dict.json 映射：直接使用，不再校验
//   2) 缺失的，用两种在线解码：
//      a. /detailPlanTime 带明文 orgBusId → busId → orgBusId
//      b. 官方 32 位车辆与掌上公交 8 位车辆「同一时刻同一位置」配对 →
//         8 位掌上编号 → 官方 busId → 自编号（掌上 8 位是车牌等其它哈希，不能靠前缀撞）
//   产物：src/static/data/bus-id-dict.json（由 daily-collect.yml 随数据资产提交）
// ─────────────────────────────────────────────────────────────
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径处理模块
import path from 'node:path'
// 导入 URL → 文件路径转换
import { fileURLToPath } from 'node:url'

// 项目根目录（脚本位于 scripts/scan）
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// 编号字典路径
const DICT = path.join(ROOT, 'src/static/data/bus-id-dict.json')
// 线路库路径
const LINES = path.join(ROOT, 'src/static/lines/lines.json')
// 上游地址：CI 用 SCAN_BASE 反代，本地直连
const BASE = process.env.SCAN_BASE || 'https://customized.wuhanbus.com/gps-resapi/wechat/bus'
// 掌上公交地址
const PALM_HOST = 'https://wx.mygolbs.com/WxBusServer/ApiData.do'
// 掌上公交要求的浏览器 UA
const PALM_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) NetType/WIFI MiniProgramEnv/Windows WindowsWechat/WMPF WindowsWechat(0x63090a13) UnifiedPCWindowsWechat(0xf2541d41) XWEB/25819'
// 掌上公交签名密钥
const PALM_SIGN_KEY = 'zsgjwxapi01'
// 城市编码
const CITY = '420100'
// 请求头（openId 必填且放 header）
const HEADERS = { 'Content-Type': 'application/json', openId: 'wx_openid_dev_001' }
// 公共业务参数
const COMMON = { cityCode: CITY, xiaomaAppId: 'wxaa1d01cdc96a2c0c', appKey: 'A0CADFE6F3B914A2', appType: 4, codeType: 1, channelId: 23000003, appSource: 2 }
// 并发数（可用环境变量压低，避免上游限流）
const CONCURRENCY = Math.max(1, Number(process.env.LEARN_BUSID_CONCURRENCY || 8))
// 单轮最多任务数（CI 默认 300，避免一次扫全库耗时过长；0 = 全部）
const LIMIT = Math.max(0, Number(process.env.LEARN_BUSID_LIMIT || (process.env.CI ? 300 : 0)))
// 只学指定线路（调试 / 定点修复，如 LEARN_BUSID_ONLY=337,J9）
const ONLY = String(process.env.LEARN_BUSID_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean)
// 位置配对阈值（米）：同一辆车两次请求的坐标差一般小于该值
const PAIR_METERS = Math.max(20, Number(process.env.LEARN_BUSID_PAIR_METERS || 120))
// 延时等待
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 加载纯 JS MD5（data URL 兼容无 type:module 环境）
const MD5_SRC = fs.readFileSync(path.join(ROOT, 'src/utils/md5.ts'), 'utf8')
// 动态导入 md5 模块
const { md5 } = await import('data:text/javascript;base64,' + Buffer.from(MD5_SRC).toString('base64'))

// 读取字典
const dict = JSON.parse(fs.readFileSync(DICT, 'utf8'))
// MD5 → 编号（现有映射，直接使用不校验）
const byHash = dict.byHash || {}
// 线路库
const lines = JSON.parse(fs.readFileSync(LINES, 'utf8')).lines || []

// Haversine 距离（米）
function distance(lat1, lng1, lat2, lng2) {
  // 地球半径
  const R = 6371000
  // 角度转弧度
  const rad = (x) => (x * Math.PI) / 180
  // 纬度差 / 经度差
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1)
  // 半正矢公式中间量
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  // 返回米数
  return 2 * R * Math.asin(Math.sqrt(a))
}

// 拉某线路某方向的官方实时车辆（32 位 busId + 坐标）
async function fetchLive(lineCode, dir) {
  // 单次请求失败重试一次
  for (let i = 0; i < 2; i++) {
    try {
      // 请求 detailData
      const r = await fetch(BASE + '/detailData', {
        // POST
        method: 'POST',
        // 请求头
        headers: HEADERS,
        // 公共参数 + lineId
        body: JSON.stringify({ ...COMMON, lineId: `${CITY}-${lineCode}-${dir}` }),
        // 超时
        signal: AbortSignal.timeout(15000)
      })
      // 解析响应
      const j = await r.json()
      // 成功判据与前端一致
      if (j && j.success === true && j.msg && j.msg.code === '20000') {
        // 车辆列表
        return (j.data && j.data.lineBusDtoList) || []
      }
      // 业务失败不重试
      return []
    } catch (e) {
      // 网络错误退避
      if (i === 0) await sleep(500)
    }
  }
  // 两次失败返回空
  return []
}

// 拉某线路某方向的计划发车（带 busId 与明文 orgBusId）
async function fetchPlan(lineCode, dir) {
  // 两次尝试
  for (let i = 0; i < 2; i++) {
    // 单次请求
    try {
      // 请求 /detailPlanTime（lineId 与 lineCode 同格式）
      const r = await fetch(BASE + '/detailPlanTime', {
        // POST
        method: 'POST',
        // 请求头
        headers: HEADERS,
        // 公共参数 + lineId
        body: JSON.stringify({ ...COMMON, lineId: `${CITY}-${lineCode}-${dir}` }),
        // 超时
        signal: AbortSignal.timeout(15000)
      })
      // 解析响应
      const j = await r.json()
      // 成功判据与前端一致
      if (j && j.success === true && j.msg && j.msg.code === '20000') return Array.isArray(j.data) ? j.data : []
      // 业务失败不重试
      return []
    } catch (e) {
      // 网络错误退避后重试
      if (i === 0) await sleep(500)
    }
  }
  // 两次失败返回空
  return []
}

// 掌上公交请求（签名 + 小程序伪装头）
async function palmCall(params) {
  // 毫秒时间戳
  const ts = String(Date.now())
  // 计算签名
  const sign = md5(params.CMD + '#' + ts + '#' + PALM_SIGN_KEY)
  // 表单体
  const body = new URLSearchParams({ ...params, CITYNAME: '武汉市', TIMESTAMP: ts, system: 'wechat', SIGN: sign }).toString()
  // 发起请求
  const r = await fetch(PALM_HOST, {
    // POST
    method: 'POST',
    // 请求头（上游要求 UA / Referer）
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': PALM_UA, xweb_xhr: '1', Referer: 'https://servicewechat.com/wxb9e506ed4f66afc4/623/page-frame.html' },
    // 请求体
    body,
    // 超时
    signal: AbortSignal.timeout(15000)
  })
  // 解析 JSON
  return JSON.parse(await r.text())
}

// 线路号 → 掌上公交线路名（环线 / 区间把「路」插在后缀前）
function palmNameOf(no) {
  // 归一为字符串
  const s = String(no == null ? '' : no).trim()
  // 识别常见后缀
  const m = /^(.*?)(内环|外环|内线|外线|区间|快线|快|支线|支)$/.exec(s)
  // 有后缀：已带「路」原样，否则插入
  if (m) return m[1].includes('路') ? s : m[1] + '路' + m[2]
  // 已带路 / 线 / 专等：原样
  if (/[路线专]/.test(s)) return s
  // 普通线路号补「路」
  return s + '路'
}

// 任务列表：线路 × 方向
const tasks = []
// 遍历线路
for (const l of lines) {
  // 查询用编码
  const code = l.code || l.no
  // 无编码跳过
  if (!code) continue
  // 指定线路过滤（LEARN_BUSID_ONLY）
  if (ONLY.length && !ONLY.includes(String(l.no)) && !ONLY.includes(String(code))) continue
  // 方向列表（缺省上行）
  for (const d of (l.dirs && l.dirs.length ? l.dirs : [0])) tasks.push({ code, no: l.no, dir: d })
}
// 调试 / CI 截断任务：按天轮转起点，固定上限也能逐日覆盖全部线路
const dayOffset = tasks.length ? Math.floor(Date.now() / 86400000) % tasks.length : 0
// 轮转后的任务序列
const rotated = LIMIT && tasks.length > LIMIT ? [...tasks.slice(dayOffset), ...tasks.slice(0, dayOffset)] : tasks
// 本轮实际任务
const runTasks = LIMIT ? rotated.slice(0, LIMIT) : rotated
// 游标
let idx = 0
// 新学到的 32 位映射
const learned = {}
// 新学到的 8 位掌上编号映射
const learnedShort = {}
// 统计：检查过的车辆
let checked = 0
// 统计：本地已有直接命中的车辆
let localHit = 0
// 统计：位置配对成功数
let paired = 0
// 启动并发 worker
async function worker() {
  // 循环取任务
  while (idx < runTasks.length) {
    // 取任务并前移游标
    const t = runTasks[idx++]
    // 1) 计划发车里的明文编号
    const arr = await fetchPlan(t.code, t.dir)
    // 逐条检查
    for (const x of arr) {
      // 车辆 MD5
      const busId = String(x.busId || '').toLowerCase()
      // 明文编号（orgBusId 优先，其次 orgBusNo）
      const orgId = String(x.orgBusId || x.orgBusNo || '').trim()
      // 非 32 位 MD5 或无明文则跳过
      if (!/^[0-9a-f]{32}$/.test(busId) || !orgId) continue
      // 明文本身是 MD5（busNo 兜底场景）则无意义
      if (/^[0-9a-f]{32}$/i.test(orgId)) continue
      // 计数
      checked++
      // 本地已有映射：直接使用，不再校验
      if (byHash[busId]) { localHit++; continue }
      // 记录新映射（同轮去重）
      learned[busId] = orgId
    }
    // 2) 位置配对：官方车辆存在时才查掌上公交
    const live = await fetchLive(t.code, t.dir)
    // 官方无车则无法配对
    if (live.length) {
      // 掌上公交实时车辆（方向 0/1 → 1/2）
      let palmList = []
      try {
        // 请求 CMD=104
        const p = await palmCall({ CMD: '104', LINENAME: palmNameOf(t.no), DIRECTION: String(t.dir + 1), STATIONORDER: '1' })
        // 车辆数组
        palmList = Array.isArray(p.list) ? p.list : []
      } catch (e) { /* 掌上公交失败不影响主流程 */ }
      // 官方车辆坐标与已解出的自编号
      const off = live.map((b) => ({
        lat: parseFloat(b.latitude), lng: parseFloat(b.longitude),
        self: byHash[String(b.busId || '').toLowerCase()] || learned[String(b.busId || '').toLowerCase()] || ''
      })).filter((x) => isFinite(x.lat) && isFinite(x.lng) && x.self)
      // 逐个掌上车辆找最近的官方车辆
      for (const b of palmList) {
        // 掌上 8 位编号
        const h = String(b.busNumber || '').trim().toUpperCase()
        // 只处理 8 位十六进制，且本地没有
        if (!/^[0-9A-F]{8}$/.test(h) || byHash[h]) continue
        // 掌上车辆坐标
        const lat = parseFloat(b.bus_lat), lng = parseFloat(b.bus_lng)
        // 坐标非法跳过
        if (!isFinite(lat) || !isFinite(lng)) continue
        // 找阈值内最近的官方车辆
        let best = null, bestD = Infinity
        for (const o of off) {
          // 距离
          const d = distance(lat, lng, o.lat, o.lng)
          // 更近则记录
          if (d < bestD) { bestD = d; best = o }
        }
        // 阈值内视为同一辆车
        if (best && bestD <= PAIR_METERS) { learnedShort[h] = best.self; paired++ }
      }
    }
    // 轻微限速
    await sleep(30)
  }
}
// 并发执行
await Promise.all(Array.from({ length: CONCURRENCY }, worker))

// 合并 32 位新映射
let added = 0
// 遍历学到的映射
for (const [busId, orgId] of Object.entries(learned)) {
  // 已有则跳过（本地优先）
  if (byHash[busId]) continue
  // 写入
  byHash[busId] = orgId
  // 计数
  added++
}
// 合并 8 位掌上编号映射
let addedShort = 0
// 遍历学到的短映射
for (const [h, self] of Object.entries(learnedShort)) {
  // 已有则跳过（本地优先）
  if (byHash[h]) continue
  // 写入
  byHash[h] = self
  // 计数
  addedShort++
}
// 有新映射才写盘
if (added > 0 || addedShort > 0) {
  // 更新时间
  dict.updated = new Date().toISOString()
  // 条目数
  dict.size = Object.keys(byHash).length
  // 写回字典
  fs.writeFileSync(DICT, JSON.stringify(dict, null, 2), 'utf8')
}
// 输出统计
console.log(`车辆编号学习：检查 ${checked} 辆 · 本地命中 ${localHit} 辆 · 计划新增 ${added} 条 · 位置配对 ${paired} 辆 · 8位新增 ${addedShort} 条 · 任务 ${runTasks.length}/${tasks.length}`)
