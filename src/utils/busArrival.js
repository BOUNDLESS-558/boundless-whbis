/**
 * 官方 arrived 字段的跨轮跃变识别（到站 / 离站事件）
 *
 * /detailData 返回的 arrived 是「当前快照状态」（'1' 到站 / '0' 行驶），不是事件。
 * 本模块按「线路 + 方向 + 车辆ID」记住上一轮状态，检测跨轮变化：
 *   0→1 → arrive（到站 / 班次抵达）
 *   1→0 → depart（离站 / 下一班次发出）
 *
 * 项目内对该字段有两种解释：接口文档写「任意站停靠」，代码注释写「本班次已到终点」。
 * 但两种解释下 1→0 都意味着「该状态结束、车辆重新投入运行」，因此把跃变当作离站的
 * 权威信号；位移阈值（500m）退为兜底，不再单独承担离站判定。
 *
 * ⚠ 只在 GPS 时间不倒退时才认跃变，避免乱序帧误判；同一辆车不同方向独立跟踪。
 */
const STALE_MS = 3 * 60 * 1000
const SWEEP_INTERVAL = 30 * 1000

const states = new Map()
let lastSweep = 0

function keyOf(lineNo, dir, busId) {
  return `${lineNo}|${dir}|${busId}`
}

function sweep(now) {
  if (now - lastSweep < SWEEP_INTERVAL) return
  lastSweep = now
  for (const [k, v] of states) if (now - v.at > STALE_MS) states.delete(k)
}

/**
 * 给一批 /detailData 原始车辆附加 arrivalEvent 与 gpsTime
 * @param {Array} buses 原始 lineBusDtoList
 * @param {string} lineNo 展示用线路号（非 lineCode）
 * @param {number|string} dir 方向 0|1
 * @param {number} now 注入当前时间戳（单测用）
 * @returns {Array} 新数组，元素为 { ...b, arrivalEvent, gpsTime }（不改原对象）
 */
export function annotateArrival(buses, lineNo, dir, now = Date.now()) {
  const list = Array.isArray(buses) ? buses : []
  const out = list.map((b) => {
    const busId = b.busId || b.busNo
    const arrived = String(b.arrived) === '1' ? '1' : '0'
    const gpsTime = String(b.gpsTime == null ? '' : b.gpsTime)
    let arrivalEvent = ''
    if (busId) {
      const key = keyOf(lineNo, dir, busId)
      const prev = states.get(key)
      // gpsTime 倒退说明是乱序/缓存旧帧，忽略这次跃变
      if (prev && prev.arrived !== arrived && !(gpsTime && prev.gpsTime && gpsTime < prev.gpsTime)) {
        arrivalEvent = arrived === '1' ? 'arrive' : 'depart'
      }
      states.set(key, { arrived, gpsTime, at: now })
    }
    return { ...b, arrivalEvent, gpsTime }
  })
  sweep(now)
  return out
}

/** 清空某线路（不传则清空全部）的跨轮状态，避免换线后残留误判 */
export function resetArrival(lineNo) {
  if (!lineNo) {
    states.clear()
    return
  }
  const prefix = `${lineNo}|`
  for (const k of states.keys()) if (k.startsWith(prefix)) states.delete(k)
}
