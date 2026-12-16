// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// busArrival.ts — 到站 / 离站事件判定（全站唯一权威口径）
//   - arrived 是快照状态（'1' 在站 / '0' 行驶）而非事件，需跨轮比较才能推出事件
//   - 按「线路 + 方向 + 车辆ID」维护状态表，0→1 标 arrive、1→0 标 depart
//   - 带 GPS 时间乱序保护（新时间早于旧时间则不判事件），每 30s 清理 3 分钟未更新的 stale 记录
const STALE_MS = 3 * 60 * 1e3;
const SWEEP_INTERVAL = 30 * 1e3;
const states = /* @__PURE__ */ new Map();
let lastSweep = 0;
function keyOf(lineNo, dir, busId) {
  return `${lineNo}|${dir}|${busId}`;
}
function sweep(now) {
  if (now - lastSweep < SWEEP_INTERVAL)
    return;
  lastSweep = now;
  for (const [k, v] of states)
    if (now - v.at > STALE_MS)
      states.delete(k);
}
function annotateArrival(buses, lineNo, dir, now = Date.now()) {
  const list = Array.isArray(buses) ? buses : [];
  const out = list.map((b) => {
    const busId = b.busId || b.busNo;
    const arrived = String(b.arrived) === "1" ? "1" : "0";
    const gpsTime = String(b.gpsTime == null ? "" : b.gpsTime);
    let arrivalEvent = "";
    if (busId) {
      const key = keyOf(lineNo, dir, busId);
      const prev = states.get(key);
      if (prev && prev.arrived !== arrived && !(gpsTime && prev.gpsTime && gpsTime < prev.gpsTime)) {
        arrivalEvent = arrived === "1" ? "arrive" : "depart";
      }
      states.set(key, { arrived, gpsTime, at: now });
    }
    return { ...b, arrivalEvent, gpsTime };
  });
  sweep(now);
  return out;
}
function resetArrival(lineNo) {
  if (!lineNo) {
    states.clear();
    return;
  }
  const prefix = `${lineNo}|`;
  for (const k of states.keys())
    if (k.startsWith(prefix))
      states.delete(k);
}
export {
  annotateArrival,
  resetArrival
};
