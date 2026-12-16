// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// busNumber.ts — 车牌号/自编号 ↔ 线路号 映射（异步加载 bus-number-map.json）
//   核心：orgId（公司+自编号）→ 线路号列表 / 车型 / 批次；全量车辆清单
// ─────────────────────────────────────────────────────────────
import { assetUrl } from "./asset";
let MAP = null;
let pending = null;
const listeners = [];
// 惰性加载 bus-number-map.json：缓存 MAP，重复调用返回同一 Promise，加载完成回调 listeners
function ensureLoaded() {
  if (MAP)
    return Promise.resolve(MAP);
  if (pending)
    return pending;
  pending = new Promise((resolve) => {
    uni.request({
      url: assetUrl("/static/data/bus-number-map.json"),
      method: "GET",
      timeout: 3e4,
      success: (res) => {
        try {
          const body = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
          MAP = body && body.byNum || {};
          if (body && body.byFull && MAP) {
            const bf = /* @__PURE__ */ Object.create(null);
            Object.keys(body.byFull).forEach((k) => {
              bf[k.toUpperCase()] = body.byFull[k];
            });
            MAP.__byFull = bf;
          }
        } catch (e) {
          MAP = {};
        }
      },
      fail: () => {
        MAP = {};
      },
      complete: () => {
        const cbs = listeners.splice(0, listeners.length);
        cbs.forEach((cb) => {
          try {
            cb();
          } catch (e) {
          }
        });
        resolve(MAP);
      }
    });
  });
  return pending;
}
// 预热：触发加载但不等待，供首页提前拉取
function warmUpBusNumber() {
  ensureLoaded();
}
// 返回全量车辆清单（按公司+自编号排序），每项含 orgId/full/company/model/batch
function getAllVehicles() {
  if (!MAP || !MAP.__byFull)
    return [];
  const out = [];
  for (const full in MAP.__byFull) {
    const m = MAP.__byFull[full];
    if (!m || !m.num)
      continue;
    const orgId = String(m.company || "") + String(Number(m.num));
    out.push({
      orgId,
      full,
      company: Number(m.company) || 0,
      model: m.model || "",
      batch: Number(m.batch) || 0
    });
  }
  out.sort((a, b) => a.company - b.company || Number(a.orgId) - Number(b.orgId));
  return out;
}
// orgId → 线路号（取映射列表首个，无映射返回原值或 String(orgId)）
function formatBusNo(orgId) {
  if (!orgId)
    return orgId;
  if (!MAP)
    return String(orgId);
  const list = MAP[String(orgId)];
  return list && list.length ? list[0] : String(orgId);
}
// orgId → 车型字符串（经 formatBusNo 桥接到 byFull 映射），无数据返回空
function getBusModel(orgId) {
  if (!orgId || !MAP)
    return "";
  const full = formatBusNo(orgId);
  if (!full || full === String(orgId))
    return "";
  const m = MAP.__byFull && (MAP.__byFull[String(full).toUpperCase()] || MAP.__byFull[full]);
  return m && m.model ? String(m.model) : "";
}
// 线路号 → orgId（公司+自编号）：数字直接返回，否则按 byNum / byFull 反查
function parseBusNo(full) {
  if (!full || !MAP)
    return full;
  const q = String(full).trim();
  if (/^\d+$/.test(q))
    return q;
  const upper = q.toUpperCase();
  for (const num in MAP) {
    const list = MAP[num];
    if (Array.isArray(list) && list.some((s) => typeof s === "string" && s.toUpperCase() === upper))
      return num;
  }
  const fullMap = MAP.__byFull;
  if (fullMap && fullMap[upper]) {
    const meta = fullMap[upper];
    const num = String(meta.company || "") + String(meta.batch || "") + String(meta.num || "");
    if (/^\d+$/.test(num))
      return num;
  }
  return q;
}
// 注册加载完成回调：已加载则立即执行，否则排队并在加载完成后触发
function onBusNumberReady(cb) {
  if (MAP) {
    cb();
    return;
  }
  listeners.push(cb);
  ensureLoaded();
}
// 映射表是否已加载完成
function isBusNumberReady() {
  return !!MAP;
}
export {
  formatBusNo,
  getAllVehicles,
  getBusModel,
  isBusNumberReady,
  onBusNumberReady,
  parseBusNo,
  warmUpBusNumber
};
