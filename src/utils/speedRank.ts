// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// speedRank.ts — 车速排行（全市/按线路），含营运公司名与走向文本
// ─────────────────────────────────────────────────────────────
import { findLine } from "./lineIndex";
const CN_ORG = ["", "\u7B2C\u4E00", "\u7B2C\u4E8C", "\u7B2C\u4E09", "\u7B2C\u56DB", "\u7B2C\u4E94", "\u7B2C\u516D", "\u7B2C\u4E03", "\u7B2C\u516B", "\u7B2C\u4E5D"];
// 根据车辆 orgId 首位数字映射到「武汉公交集团第N公司」中文名
function orgCompanyOf(b) {
  const d = String(b && b.orgId || "").charAt(0);
  return d >= "1" && d <= "9" ? `\u6B66\u6C49\u516C\u4EA4\u96C6\u56E2${CN_ORG[Number(d)]}\u516C\u53F8` : "\u672A\u77E5\u516C\u53F8";
}
// 线路走向缓存：按 no|dir 缓存 { from, to, text, known }，dir=1 时起终点互换
const ROUTE_CACHE = /* @__PURE__ */ new Map();
function routeOf(no, dir) {
  const key = `${no}|${dir}`;
  if (ROUTE_CACHE.has(key))
    return ROUTE_CACHE.get(key);
  const l = findLine(no);
  let from = l && l.start || "";
  let to = l && l.end || "";
  if (Number(dir) === 1) {
    const t = from;
    from = to;
    to = t;
  }
  const r = {
    from,
    to,
    text: from && to ? `${from} \u2192 ${to}` : from || to || "",
    known: !!(from && to)
  };
  ROUTE_CACHE.set(key, r);
  return r;
}
const RANK_LIMITS = [10, 20, 50];
const DEFAULT_RANK_LIMIT = 20;
const DRIFT_SPEED = 80;
// 全市车速排行：按 gpsSpeed 降序，同速按时间/车号稳定排序，返回前 limit 条
function rankBySpeed(buses, limit = DEFAULT_RANK_LIMIT) {
  const list = Array.isArray(buses) ? buses : [];
  const n = RANK_LIMITS.includes(Number(limit)) ? Number(limit) : DEFAULT_RANK_LIMIT;
  const seen = /* @__PURE__ */ new Set();
  const scored = [];
  list.forEach((b) => {
    if (!b || !b.busId || seen.has(b.busId))
      return;
    const speed = Number(b.gpsSpeed != null ? b.gpsSpeed : b.speed);
    if (!isFinite(speed) || speed < 0)
      return;
    seen.add(b.busId);
    scored.push({ bus: b, speed });
  });
  scored.sort((a, b) => {
    if (b.speed !== a.speed)
      return b.speed - a.speed;
    const ta = String(a.bus.time || "");
    const tb = String(b.bus.time || "");
    if (ta !== tb)
      return tb > ta ? 1 : -1;
    return String(a.bus.busId) < String(b.bus.busId) ? -1 : 1;
  });
  const rows = scored.slice(0, n).map((x, i) => {
    const b = x.bus;
    const rt = routeOf(b.no, b.dir);
    return {
      rank: i + 1,
      speed: x.speed,
      bus: b,
      no: b.no,
      lineName: b.lineName || "",
      dir: b.dir,
      orgId: b.orgId || "",
      busId: b.busId,
      time: b.time || "",
      arrived: b.arrived,
      lat: b.lat,
      lng: b.lng,
      band: typeof b.band === "number" ? b.band : 0,
      drift: x.speed > DRIFT_SPEED,
      // 所属营运公司（与车辆详情窗同一口径）
      company: orgCompanyOf(b),
      // 走向：起点站开往终点站（下行已反转）
      from: rt.from,
      to: rt.to,
      routeText: rt.known ? rt.text : b.lineName || "\u8D70\u5411\u672A\u77E5",
      routeKnown: rt.known
    };
  });
  return {
    rows,
    total: scored.length,
    driftCount: scored.filter((x) => x.speed > DRIFT_SPEED).length,
    hasData: scored.length > 0
  };
}
// 指定线路车速排行：按 no/lineName/code 段匹配线路号，其余同 rankBySpeed
function rankByLine(buses, lineNo, limit = DEFAULT_RANK_LIMIT) {
  const n = RANK_LIMITS.includes(Number(limit)) ? Number(limit) : DEFAULT_RANK_LIMIT;
  const raw = String(lineNo == null ? "" : lineNo).trim();
  const norm = (v) => String(v == null ? "" : v).trim().replace(/路$/, "").toUpperCase();
  const want = norm(raw);
  if (!want)
    return { rows: [], total: 0, driftCount: 0, hasData: false, lineNo: raw, lineTotal: 0 };
  const seen = /* @__PURE__ */ new Set();
  const scored = [];
  (Array.isArray(buses) ? buses : []).forEach((b) => {
    if (!b || !b.busId || seen.has(b.busId))
      return;
    const codeSeg = String(b.code || "").split("-")[1];
    const hit = [b.no, b.lineName, codeSeg].some((v) => norm(v) === want);
    if (!hit)
      return;
    const speed = Number(b.gpsSpeed != null ? b.gpsSpeed : b.speed);
    if (!isFinite(speed) || speed < 0)
      return;
    seen.add(b.busId);
    scored.push({ bus: b, speed });
  });
  scored.sort((a, b) => {
    if (b.speed !== a.speed)
      return b.speed - a.speed;
    const ta = String(a.bus.time || "");
    const tb = String(b.bus.time || "");
    if (ta !== tb)
      return tb > ta ? 1 : -1;
    return String(a.bus.busId) < String(b.bus.busId) ? -1 : 1;
  });
  const rows = scored.slice(0, n).map((x, i) => {
    const b = x.bus;
    const rt = routeOf(b.no, b.dir);
    return {
      rank: i + 1,
      speed: x.speed,
      bus: b,
      no: b.no,
      lineName: b.lineName || "",
      dir: b.dir,
      orgId: b.orgId || "",
      busId: b.busId,
      time: b.time || "",
      arrived: b.arrived,
      lat: b.lat,
      lng: b.lng,
      band: typeof b.band === "number" ? b.band : 0,
      drift: x.speed > DRIFT_SPEED,
      company: orgCompanyOf(b),
      from: rt.from,
      to: rt.to,
      routeText: rt.known ? rt.text : b.lineName || "\u8D70\u5411\u672A\u77E5",
      routeKnown: rt.known
    };
  });
  return {
    rows,
    total: scored.length,
    driftCount: scored.filter((x) => x.speed > DRIFT_SPEED).length,
    hasData: scored.length > 0,
    lineNo: raw,
    lineTotal: scored.length
  };
}
export {
  CN_ORG,
  DEFAULT_RANK_LIMIT,
  DRIFT_SPEED,
  RANK_LIMITS,
  orgCompanyOf,
  rankByLine,
  rankBySpeed,
  routeOf
};
