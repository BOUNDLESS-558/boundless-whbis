/**
 * 全市车辆实时快照采集（每 30 分钟由 GitHub Actions 触发）
 *
 * 遍历 lines.json 全部在运线路 × 方向，逐方向拉 /detailData，保留【全量】车辆
 * （含静止/低速，与地图打点口径一致）的经纬度/速度/方向/自编号，生成与前端
 * cityBus.ts sweepCity 完全兼容的快照 JSON，POST 到 /api/vehicle-ops?view=city-snapshot
 * 写入 Neon（x-api-key 鉴权）。写库失败非零退出，Actions 不再静默 success。
 *
 * 与 scan-vehicle-ops.mjs 的区别（两者不可互相替代）：
 *   - scan-vehicle-ops.mjs：按自编号聚合营运档案，过滤 <40km/h，不保留经纬度 → 数据面板用
 *   - 本脚本：保留每辆车瞬时位置（不过滤低速）→ 全市线网地图打点 / 车速榜 / 自编号反查用
 *
 * 前端不再逐方向拉取（原 1535 请求/轮由每台设备各自承担），改为进入全市视图直接读本快照，
 * 请求量固定为服务端一轮，不随在线用户数放大，页面关掉也照样更新。
 *
 * 环境变量：SCAN_BASE（上游，默认直连）、VEHICLE_OPS_API / VEHICLE_OPS_TOKEN（写库）、
 *   OPS_CONCURRENCY（默认 6）、OPS_DELAY（默认 25ms）、MD5_DICT_CACHE（字典缓存路径）。
 *   实测并发 16 + 0ms 延迟会被上游限流（后半程全失败），沿用 scan-vehicle-ops 的保守值。
 * 用法：node scripts/scan-city-snapshot.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { md5 } from '../src/utils/md5.js'
import { annotateArrival } from '../src/utils/busArrival.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LINES_FILE = path.resolve(ROOT, 'src/static/lines/lines.json')
const DICT_CACHE = process.env.MD5_DICT_CACHE || path.resolve(ROOT, '.cache/vehicle-ops-md5-dict.json')
const SCAN_BASE = (process.env.SCAN_BASE || 'https://customized.wuhanbus.com/gps-resapi/wechat/bus').replace(/\/+$/, '')
const OPS_API = String(process.env.VEHICLE_OPS_API || '').replace(/\/+$/, '')
const TOKEN = String(process.env.VEHICLE_OPS_TOKEN || '')
const CITY = '420100'
const CONCURRENCY = Math.max(1, parseInt(process.env.OPS_CONCURRENCY, 10) || 6)
const DELAY = Math.max(0, parseInt(process.env.OPS_DELAY, 10) || 25)
const TIMEOUT = 15000

const HEADERS = { 'Content-Type': 'application/json', openId: 'wx_openid_dev_001' }
const COMMON = {
  cityCode: CITY,
  xiaomaAppId: 'wxaa1d01cdc96a2c0c',
  appKey: 'A0CADFE6F3B914A2',
  appType: 4,
  codeType: 1,
  channelId: 23000003,
  appSource: 2,
}

// 与 cityBus.ts SPEED_BANDS 一致：静止 / <20 / 20-40 / >40
const SPEED_MAX = [0.5, 20, 40, Infinity]
function speedBandOf(v) {
  const s = Math.max(0, Number(v) || 0)
  for (let i = 0; i < SPEED_MAX.length; i++) if (s < SPEED_MAX[i]) return i
  return SPEED_MAX.length - 1
}
const fmtGps = (t) => {
  const s = String(t || '')
  return s.length === 14 ? `${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}` : '--'
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// MD5(busId) -> 明文自编号：与 scan-vehicle-ops 共用缓存文件，命中后每轮省去现场构建
const dict = new Map()
try {
  const cached = JSON.parse(fs.readFileSync(DICT_CACHE, 'utf8'))
  for (const [k, v] of Object.entries(cached)) dict.set(k, v)
} catch (e) { /* 首次运行或缓存失效：现场构建 */ }
if (!dict.size) {
  for (let i = 0; i <= 200000; i++) {
    const s = String(i)
    const h = md5(s)
    if (!dict.has(h)) dict.set(h, s)
  }
  try {
    fs.mkdirSync(path.dirname(DICT_CACHE), { recursive: true })
    fs.writeFileSync(DICT_CACHE, JSON.stringify(Object.fromEntries(dict)))
  } catch (e) { console.log(`MD5 字典缓存写入失败（不影响采集）：${e.message}`) }
}
console.log(`MD5 反查字典：${dict.size} 条`)

const db = JSON.parse(fs.readFileSync(LINES_FILE, 'utf8'))
const lines = (db.lines || []).filter((l) => l.status !== '停运' && l.stops)
const dirs = []
for (const l of lines) {
  const code = l.code || l.no
  for (const d of (l.dirs && l.dirs.length ? l.dirs : [0])) {
    dirs.push({ id: `${CITY}-${code}-${d}`, no: String(l.no), code, dir: d, name: l.name })
  }
}
console.log(`待采方向：${dirs.length} 个`)

async function detailData(lineId) {
  const res = await fetch(SCAN_BASE + '/detailData', {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ ...COMMON, lineId }),
    signal: AbortSignal.timeout(TIMEOUT),
  })
  return await res.json()
}

const t0 = Date.now()
const buses = []
const seen = new Set()
const lineSet = new Set()
let next = 0, done = 0, failed = 0
const workers = Array.from({ length: Math.min(CONCURRENCY, dirs.length) }, async () => {
  while (true) {
    const i = next++
    if (i >= dirs.length) return
    const d = dirs[i]
    try {
      const payload = await detailData(d.id)
      if (!payload || payload.success !== true || !payload.msg || payload.msg.code !== '20000') {
        failed++
      } else {
        const list = annotateArrival((payload.data && payload.data.lineBusDtoList) || [], d.no, d.dir)
        for (const b of list) {
          const busId = b.busId || b.busNo
          if (!busId || seen.has(busId)) continue
          const lat = parseFloat(b.latitude)
          const lng = parseFloat(b.longitude)
          if (isNaN(lat) || isNaN(lng)) continue
          seen.add(busId)
          lineSet.add(d.no)
          buses.push({
            busId,
            orgId: dict.get(String(busId).toLowerCase()) || '',
            no: d.no,
            code: d.code,
            dir: d.dir,
            lineName: d.name,
            lat,
            lng,
            speed: parseFloat(b.gpsSpeed) || 0,
            gpsSpeed: b.gpsSpeed,
            arrived: b.arrived,
            arrivalEvent: b.arrivalEvent,
            gpsTime: b.gpsTime,
            time: fmtGps(b.gpsTime),
            band: speedBandOf(b.gpsSpeed),
          })
        }
      }
    } catch (e) {
      failed++
    }
    done++
    if (done % 100 === 0 || done === dirs.length) {
      console.log(`进度 ${done}/${dirs.length}，累计 ${buses.length} 辆`)
    }
    if (DELAY) await sleep(DELAY)
  }
})
await Promise.all(workers)

const snap = {
  at: t0,
  ms: Date.now() - t0,
  total: dirs.length,
  done,
  failed,
  lines: lineSet.size,
  count: buses.length,
  buses,
  partial: done < dirs.length || failed > 0,
}
console.log(`采集完成：${buses.length} 辆在运 / ${lineSet.size} 条线 / 成功 ${done - failed} 失败 ${failed} / 耗时 ${Math.round(snap.ms / 1000)}s`)

if (!OPS_API || !TOKEN) {
  console.error('未配 VEHICLE_OPS_API / VEHICLE_OPS_TOKEN，跳过写库')
  process.exitCode = 1
} else {
  try {
    const res = await fetch(`${OPS_API}?view=city-snapshot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': TOKEN },
      body: JSON.stringify(snap),
      signal: AbortSignal.timeout(30000),
    })
    const j = await res.json()
    if (!res.ok || !j.ok) {
      console.error(`写库失败 HTTP ${res.status}：${JSON.stringify(j)}`)
      process.exitCode = 1
    } else {
      console.log(`√ 已写全市快照：${j.count} 辆，${j.at}`)
    }
  } catch (e) {
    console.error(`写库异常：${e.message}`)
    process.exitCode = 1
  }
}
