// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// busArrival.ts — 到站 / 离站事件判定（全站唯一权威口径）
//   - arrived 是快照状态（'1' 在站 / '0' 行驶）而非事件，需跨轮比较才能推出事件
//   - 按「线路 + 方向 + 车辆ID」维护状态表，0→1 标 arrive、1→0 标 depart
//   - 带 GPS 时间乱序保护（新时间早于旧时间则不判事件），每 30s 清理 3 分钟未更新的 stale 记录
// 状态记录过期阈值：3 分钟未再出现的车辆状态视为失效
const STALE_MS = 3 * 60 * 1e3;
// 清理动作的最小间隔：30 秒内最多扫一次，避免每帧遍历整张表
const SWEEP_INTERVAL = 30 * 1e3;
// 跨轮状态表：key = 线路号|方向|车辆ID，value = { arrived, gpsTime, at }
const states = /* @__PURE__ */ new Map();
// 上次清理时间戳，用于节流 sweep
let lastSweep = 0;
// 拼装状态表主键，保证「线路 + 方向 + 车辆」三元组唯一
function keyOf(lineNo, dir, busId) {
  // 用竖线分隔，避免各字段拼接产生歧义
  return `${lineNo}|${dir}|${busId}`;
}
// 清理长时间未更新的状态记录（节流执行）
function sweep(now) {
  // 距上次清理不足阈值则直接跳过
  if (now - lastSweep < SWEEP_INTERVAL)
    // 本次不清理
    return;
  // 记录本次清理时刻
  lastSweep = now;
  // 遍历全部状态记录
  for (const [k, v] of states)
    // 超过 STALE_MS 未更新的记录视为车辆已离线
    if (now - v.at > STALE_MS)
      // 删除该记录，防止状态表无限膨胀
      states.delete(k);
}
// 核心入口：给一轮车辆快照标注到站 / 离站事件
function annotateArrival(buses, lineNo, dir, now = Date.now()) {
  // 容错：非数组入参按空数组处理
  const list = Array.isArray(buses) ? buses : [];
  // 逐车比较上一轮状态，推导本轮事件
  const out = list.map((b) => {
    // 优先用 busId，缺失时回退 busNo 作为车辆标识
    const busId = b.busId || b.busNo;
    // 归一 arrived：只有字符串 '1' 视为在站，其余一律按行驶中处理
    const arrived = String(b.arrived) === "1" ? "1" : "0";
    // 归一 GPS 时间：null/undefined 转空串，便于后续字符串比较
    const gpsTime = String(b.gpsTime == null ? "" : b.gpsTime);
    // 本轮推导出的事件：'' 无事件 / 'arrive' 到站 / 'depart' 离站
    let arrivalEvent = "";
    // 只有拿到车辆标识才能维护跨轮状态
    if (busId) {
      // 生成该车在当前线路方向下的状态键
      const key = keyOf(lineNo, dir, busId);
      // 取出上一轮记录（首次出现时为 undefined）
      const prev = states.get(key);
      // 状态发生跃变且 GPS 时间未倒流时，才认定为一个真实事件
      if (prev && prev.arrived !== arrived && !(gpsTime && prev.gpsTime && gpsTime < prev.gpsTime)) {
        // 0→1 记为到站，1→0 记为离站
        arrivalEvent = arrived === "1" ? "arrive" : "depart";
      }
      // 写入本轮最新状态，供下一轮比较
      states.set(key, { arrived, gpsTime, at: now });
    }
    // 返回原车辆字段 + 事件 + 归一后的 GPS 时间（不修改入参对象）
    return { ...b, arrivalEvent, gpsTime };
  });
  // 顺带做一次节流清理
  sweep(now);
  // 返回标注后的车辆列表
  return out;
}
// 重置状态表：不传线路号清空全部，传线路号只清该线路
function resetArrival(lineNo) {
  // 未指定线路：整体清空（如退出登录、切换城市时）
  if (!lineNo) {
    // 清空所有跨轮状态
    states.clear();
    // 提前返回，避免继续做前缀匹配
    return;
  }
  // 前缀匹配模板，命中「该线路所有方向所有车辆」
  const prefix = `${lineNo}|`;
  // 遍历所有状态键
  for (const k of states.keys())
    // 命中该线路前缀则删除
    if (k.startsWith(prefix))
      // 移除该线路的状态记录
      states.delete(k);
}
// 对外导出：标注入口与状态重置
export {
  // 给车辆列表标注到站 / 离站事件
  annotateArrival,
  // 清空（或按线路清空）跨轮状态
  resetArrival
};
