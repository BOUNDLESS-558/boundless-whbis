// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// cityBus.ts — 全市公交实时数据核心（全市扫描/快照/服务端快照/车辆查找/聚类）
//   数据流：sweepCity 逐方向拉取 → saveSnapshot 存储 → loadSnapshot 读取
//   服务端快照由 city-snapshot.yml 定时写入 Neon，loadServerSnapshot 读取
// ─────────────────────────────────────────────────────────────
import { boundlessFetch } from "./api";
import { decryptBusId } from "./busId";
import { annotateArrival } from "./busArrival";
import { md5 } from "./md5";
import { parseBusNo, formatBusNo } from "./busNumber";
import { allLines } from "./lineIndex";
import { assetUrl } from "./asset";
import { APP_CONFIG } from "../config";
// 包围盒宽高比（max/min），无效盒返回 1
function bboxAspectRatio(bb) {
  if (!bb || bb.length !== 4 || bb[0] === Infinity)
    return 1;
  const w = bb[2] - bb[0];
  const h = bb[3] - bb[1];
  if (w <= 0 || h <= 0)
    return 1;
  return Math.max(w, h) / Math.min(w, h);
}
const CACHE_KEY = "whbis:city-snapshot:v1";
const WARN_KEY = "whbis:city-warned";
let BASE_NET = null;
let NET = null;
let NET_PROMISE = null;
let FOREIGN_BODY = null;
let FOREIGN_PROMISE = null;
// 获取当前已加载的全市网络数据（含外部线路合并结果），未加载返回 null
function cityNet() {
  return NET;
}
// 加载外部线路网络 JSON（network-foreign.json），缓存 Promise 避免重复请求
function loadForeignNet() {
  if (FOREIGN_PROMISE)
    return FOREIGN_PROMISE;
  FOREIGN_PROMISE = new Promise((resolve) => {
    uni.request({
      url: assetUrl("/static/net/network-foreign.json"),
      method: "GET",
      timeout: 2e4,
      success: (res) => {
        const body = res && res.statusCode === 200 ? res.data : null;
        FOREIGN_BODY = body && typeof body === "string" ? safeJson(body) : body;
        resolve(FOREIGN_BODY);
      },
      fail: () => resolve(null)
    });
  });
  return FOREIGN_PROMISE;
}
// 将外部线路网络合并到全市基础网络（dirs 数组 + byNo Map + 计数更新）
function mergeForeignNet(base, foreign) {
  if (!foreign || !Array.isArray(foreign.lines) || !foreign.lines.length)
    return base;
  const dirs = base.dirs.slice();
  const byNo = new Map(base.byNo);
  for (const l of foreign.lines) {
    const entry = { no: l.no, code: l.code, dirs: [] };
    for (const d of l.dirs || []) {
      const raw = d.p;
      if (!Array.isArray(raw) || raw.length < 4)
        continue;
      let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
      const p = [];
      for (let i = 0; i + 1 < raw.length; i += 2) {
        const ln = Number(raw[i]), la = Number(raw[i + 1]);
        if (!(ln > 73 && ln < 135) || !(la > 24 && la < 54))
          continue;
        p.push(ln, la);
        if (ln < minLng)
          minLng = ln;
        if (ln > maxLng)
          maxLng = ln;
        if (la < minLat)
          minLat = la;
        if (la > maxLat)
          maxLat = la;
      }
      if (p.length < 4)
        continue;
      const dd = { no: l.no, code: l.code, dir: Number(d.d) || 0, p, n: p.length / 2, bb: [minLng, minLat, maxLng, maxLat] };
      entry.dirs.push(dd);
      dirs.push(dd);
    }
    if (entry.dirs.length) {
      entry.stops = entry.dirs.reduce((m, x) => Math.max(m, x.n), 0);
      byNo.set(String(l.no), entry);
    }
  }
  return { ...base, dirs, byNo, count: byNo.size, dirCount: dirs.length };
}
// 用已加载的外部网络重建 NET（合并结果），未加载外部网络时先异步加载
async function rebuildNet() {
  if (!BASE_NET)
    return;
  if (!FOREIGN_BODY)
    await loadForeignNet();
  NET = mergeForeignNet(BASE_NET, FOREIGN_BODY);
}
// 加载全市基础网络（network.json）：缓存 NET/PROMISE，成功后自动合并外部网络
function loadCityNet() {
  if (NET)
    return Promise.resolve(NET);
  if (NET_PROMISE)
    return NET_PROMISE;
  NET_PROMISE = new Promise((resolve) => {
    uni.request({
      url: assetUrl("/static/net/network.json"),
      method: "GET",
      timeout: 3e4,
      success: async (res) => {
        const body = res && res.statusCode === 200 ? res.data : null;
        const net = normalizeNet(body && typeof body === "string" ? safeJson(body) : body);
        if (!net) {
          NET_PROMISE = null;
          resolve(null);
          return;
        }
        BASE_NET = net;
        NET = net;
        await rebuildNet();
        resolve(NET);
      },
      fail: () => {
        NET_PROMISE = null;
        resolve(null);
      }
    });
  });
  return NET_PROMISE;
}
// 安全 JSON.parse，异常返回 null
function safeJson(s) {
  try {
    return JSON.parse(s);
  } catch (e) {
    return null;
  }
}
// 网络数据归一化：解析线路/方向坐标，按 8km 跳点切分走向片段，计算包围盒与站点数
const NET_JUMP_MAX_M = 8e3;
function normalizeNet(body) {
  if (!body || !Array.isArray(body.lines) || !body.lines.length)
    return null;
  const R = 6371e3, rad = (d) => d * Math.PI / 180;
  const gapMeters = (lng1, lat1, lng2, lat2) => {
    const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.asin(Math.sqrt(a));
  };
  const dirs = [];
  const byNo = /* @__PURE__ */ new Map();
  for (const l of body.lines) {
    const entry = { no: l.no, code: l.code, dirs: [] };
    for (const d of l.dirs || []) {
      const raw = d.p;
      if (!Array.isArray(raw) || raw.length < 4)
        continue;
      const p = [];
      let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
      for (let i = 0; i + 1 < raw.length; i += 2) {
        const ln = Number(raw[i]), la = Number(raw[i + 1]);
        if (!(ln > 73 && ln < 135) || !(la > 24 && la < 54))
          continue;
        p.push(ln, la);
        if (ln < minLng)
          minLng = ln;
        if (ln > maxLng)
          maxLng = ln;
        if (la < minLat)
          minLat = la;
        if (la > maxLat)
          maxLat = la;
      }
      if (p.length < 4)
        continue;
      const dd = { no: l.no, code: l.code, dir: Number(d.d) || 0, p, n: p.length / 2, bb: [minLng, minLat, maxLng, maxLat] };
      const ranges = [];
      let start = 0;
      const nPts = p.length / 2;
      let hadJump = false;
      const suspect2pt = nPts === 2 && gapMeters(p[0], p[1], p[2], p[3]) > NET_JUMP_MAX_M;
      for (let i = 2; i < p.length; i += 2) {
        if (gapMeters(p[i - 2], p[i - 1], p[i], p[i + 1]) > NET_JUMP_MAX_M) {
          hadJump = true;
          const end = i / 2 - 1;
          if (end - start >= 1)
            ranges.push([start, end]);
          start = i / 2;
        }
      }
      if (nPts - 1 - start >= 1)
        ranges.push([start, nPts - 1]);
      if (hadJump && !ranges.length) {
        dd.suspect = true;
        dd.parts = [[0, nPts - 1]];
      } else if (suspect2pt) {
        dd.suspect = true;
        dd.parts = [[0, nPts - 1]];
      } else
        dd.parts = ranges.length ? ranges : [[0, nPts - 1]];
      if (ranges.length > 1) {
        let nLng = Infinity, sLng = -Infinity, nLat = Infinity, sLat = -Infinity;
        for (const [from, to] of ranges) {
          for (let i = from; i <= to; i++) {
            const ln = p[i * 2], la = p[i * 2 + 1];
            if (ln < nLng)
              nLng = ln;
            if (ln > sLng)
              sLng = ln;
            if (la < nLat)
              nLat = la;
            if (la > sLat)
              sLat = la;
          }
        }
        if (isFinite(nLng))
          dd.bb = [nLng, nLat, sLng, sLat];
      }
      entry.dirs.push(dd);
      dirs.push(dd);
    }
    if (entry.dirs.length) {
      entry.stops = entry.dirs.reduce((m, x) => Math.max(m, x.n), 0);
      byNo.set(String(l.no), entry);
    }
  }
  if (!dirs.length)
    return null;
  return {
    updated: body.updated || "",
    bbox: body.bbox || null,
    count: byNo.size,
    dirCount: dirs.length,
    stopCount: dirs.reduce((s, d) => s + d.n, 0),
    dirs,
    byNo
  };
}
// 全市网络按线路号/编码模糊搜索（精确匹配优先，按数字序排序），限 limit 条
function netSearchLines(keyword, limit = 30) {
  if (!NET)
    return [];
  const q = String(keyword == null ? "" : keyword).trim().toLowerCase();
  if (!q)
    return [];
  const out = [];
  NET.byNo.forEach((l) => {
    if (String(l.no).toLowerCase().includes(q) || String(l.code).toLowerCase() === q)
      out.push(l);
  });
  out.sort((a, b) => (a.no.toLowerCase() === q ? -1 : 0) - (b.no.toLowerCase() === q ? -1 : 0) || Number(a.no) - Number(b.no) || String(a.no).localeCompare(String(b.no)));
  return out.slice(0, limit);
}
// 包围盒与矩形区域是否相交（用于地图视野过滤）
function bboxIntersects(bb, rect) {
  return bb && bb[2] >= rect.minLng && bb[0] <= rect.maxLng && bb[3] >= rect.minLat && bb[1] <= rect.maxLat;
}
const CITY_FRESH_MS = 90 * 1e3;
const CITY_STALE_MS = 15 * 60 * 1e3;
const CITY_CONCURRENCY = 8;
const SPEED_BANDS = [
  { key: "idle", label: "\u9759\u6B62", color: "#94A3B8", max: 0.5 },
  { key: "slow", label: "<20", color: "#4ADE80", max: 20 },
  { key: "mid", label: "20-40", color: "#F59E0B", max: 40 },
  { key: "fast", label: ">40", color: "#EF4444", max: Infinity }
];
// 车速分档索引（idle/slow/mid/fast），用于地图颜色与状态判定
function speedBandOf(v) {
  const s = Math.max(0, Number(v) || 0);
  for (let i = 0; i < SPEED_BANDS.length; i++)
    if (s < SPEED_BANDS[i].max)
      return i;
  return SPEED_BANDS.length - 1;
}
// GPS 时间戳（14 位 yyyyMMddHHmmss）→ HH:MM:SS，非法返回 "--"
const fmtGps = (t) => {
  const s = String(t || "");
  return s.length === 14 ? `${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}` : "--";
};
// 全市方向列表（city-code + 线路号 + code + 方向），缓存复用，停运线跳过
let DIRS = null;
function cityDirections() {
  if (DIRS)
    return DIRS;
  const city = APP_CONFIG.cityCode;
  const out = [];
  for (const l of allLines()) {
    if (l.status === "\u505C\u8FD0" || !l.stops)
      continue;
    const code = l.code || l.no;
    const dirs = l.dirs && l.dirs.length ? l.dirs : [0];
    for (const d of dirs)
      out.push({ id: `${city}-${code}-${d}`, no: l.no, code, dir: d, name: l.name });
  }
  DIRS = out;
  return out;
}
// 全市扫描成本（方向总数），用于刷新预算提示
function citySweepCost() {
  return cityDirections().length;
}
// 全市扫描主入口：并发拉取所有方向实时数据 → 聚合车辆 → 存快照 → 返回 snap（含 partial 标记）
async function sweepCity(opts = {}) {
  const concurrency = Math.max(1, opts.concurrency || CITY_CONCURRENCY);
  const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
  const token = opts.token || null;
  const dirs = cityDirections();
  const t0 = Date.now();
  const buses = [];
  const seen = /* @__PURE__ */ new Set();
  const lines = /* @__PURE__ */ new Set();
  let next = 0;
  let done = 0;
  let failed = 0;
  const workers = Array.from({ length: Math.min(concurrency, dirs.length) }, async () => {
    while (true) {
      if (token && token.cancelled)
        return;
      const i = next++;
      if (i >= dirs.length)
        return;
      const d = dirs[i];
      try {
        const res = await boundlessFetch('detail-data', { lineId: d.id });
        if (!res.ok) throw new Error(res.error);
        const list = annotateArrival(res.data && res.data.lineBusDtoList || [], d.no, d.dir);
        list.forEach((b) => {
          const busId = b.busId || b.busNo;
          if (!busId || seen.has(busId))
            return;
          const lat = parseFloat(b.latitude);
          const lng = parseFloat(b.longitude);
          if (isNaN(lat) || isNaN(lng))
            return;
          seen.add(busId);
          lines.add(d.no);
          buses.push({
            busId,
            // 自编号（MD5 字典还原；字典未就绪时为空，稍后由 refreshOrgIds 补）
            orgId: decryptBusId(busId) || "",
            no: d.no,
            code: d.code,
            dir: d.dir,
            lineName: d.name,
            lat,
            lng,
            // speed 用于分档；gpsSpeed 保留接口原值，让详情窗/状态判定与线路态共用同一套字段
            speed: parseFloat(b.gpsSpeed) || 0,
            gpsSpeed: b.gpsSpeed,
            arrived: b.arrived,
            arrivalEvent: b.arrivalEvent,
            gpsTime: b.gpsTime,
            time: fmtGps(b.gpsTime),
            band: speedBandOf(b.gpsSpeed)
          });
        });
      } catch (e) {
        failed++;
      }
      done++;
      if (onProgress && (done % 25 === 0 || done === dirs.length)) {
        onProgress({ done, total: dirs.length, buses: buses.length, failed });
      }
    }
  });
  await Promise.all(workers);
  const cancelled = !!(token && token.cancelled);
  const snap = {
    at: t0,
    ms: Date.now() - t0,
    total: dirs.length,
    done,
    failed,
    lines: lines.size,
    count: buses.length,
    buses,
    // 部分结果（被取消或有失败方向）：仍写缓存（有总比没有强，旧快照会覆盖），
    // 但保留 partial 标记让 UI 提示「本轮不完整」
    partial: cancelled || done < dirs.length || failed > 0
  };
  saveSnapshot(snap);
  return snap;
}
// 单线路车辆拉取（按线路号匹配所有方向，逐方向 fetchRealTime），无匹配返回 noMark
async function fetchLineVehicles(lineNo) {
  const raw = String(lineNo == null ? "" : lineNo).trim();
  const norm = (v) => String(v == null ? "" : v).trim().replace(/路$/, "").toUpperCase();
  const want = norm(raw);
  if (!want)
    return null;
  const dirs = cityDirections().filter((d) => {
    const codeSeg = String(d.code || "").split("-")[1];
    return [d.no, d.name, codeSeg].some((v) => norm(v) === want);
  });
  if (!dirs.length)
    return { at: Date.now(), buses: [], total: 0, failed: 0, lineNo: raw, noMatch: true };
  const buses = [];
  const seen = /* @__PURE__ */ new Set();
  let failed = 0;
  await Promise.all(dirs.map(async (d) => {
    try {
      const res = await boundlessFetch('detail-data', { lineId: d.id });
      if (!res.ok) throw new Error(res.error);
      const list = annotateArrival(res.data && res.data.lineBusDtoList || [], d.no, d.dir);
      list.forEach((b) => {
        const busId = b.busId || b.busNo;
        if (!busId || seen.has(busId))
          return;
        const lat = parseFloat(b.latitude);
        const lng = parseFloat(b.longitude);
        if (isNaN(lat) || isNaN(lng))
          return;
        seen.add(busId);
        buses.push({
          busId,
          orgId: decryptBusId(busId) || "",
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
          band: speedBandOf(b.gpsSpeed)
        });
      });
    } catch (e) {
      failed++;
    }
  }));
  return { at: Date.now(), buses, total: dirs.length, failed, lineNo: raw };
}
// 读取全市快照（超 maxAge 视为过期返回 null），离线兜底
function loadSnapshot(maxAge = CITY_STALE_MS) {
  try {
    const s = uni.getStorageSync(CACHE_KEY);
    if (!s || !s.at || !Array.isArray(s.buses) || !s.buses.length)
      return null;
    return Date.now() - s.at > maxAge ? null : s;
  } catch (e) {
    return null;
  }
}
// 读取最新快照（不校验新鲜度），用于无网络时展示
function loadLastSnapshot() {
  try {
    const s = uni.getStorageSync(CACHE_KEY);
    return s && s.at && Array.isArray(s.buses) ? s : null;
  } catch (e) {
    return null;
  }
}
// 存储全市快照到 uni storage
function saveSnapshot(snap) {
  try {
    uni.setStorageSync(CACHE_KEY, snap);
  } catch (e) {
  }
}
// 从服务端读取全市快照（Vercel Serverless + Neon，由 city-snapshot.yml 每 30 分钟写入）。
// 进入全市视图时默认只读这份快照；本地 localStorage 仅作离线兜底。返回 null 表示服务端暂无快照。
// 用户手动点「刷新快照」时不走这里，而是由 LineMap 调用 sweepCity() 在本机逐方向拉取。
// 从 Vercel Serverless 读取全市快照（Neon 定时写入），失败抛异常由调方处理
async function loadServerSnapshot() {
  const base = String(APP_CONFIG.vehicleOpsApi || "").replace(/\/+$/, "");
  if (!base) return null;
  const url = base + "?view=city-snapshot&t=" + Date.now();
  let res;
  try {
    res = await fetch(url, { cache: "no-store" });
  } catch (e) {
    console.warn("[cityBus] 快照请求失败（网络/CORS）：", e.message);
    throw e;
  }
  if (!res.ok) {
    console.warn("[cityBus] 快照 HTTP " + res.status);
    throw new Error("HTTP " + res.status);
  }
  const snap = await res.json();
  console.log("[cityBus] 快照响应:", { empty: snap.empty, count: snap.count, buses: (snap.buses || []).length, at: snap.at, serverUpdatedAt: snap.serverUpdatedAt });
  if (!snap || snap.empty || !Array.isArray(snap.buses) || !snap.buses.length) return null;
  return snap;
}
// 快照年龄（ms），无 at 返回 Infinity
function snapshotAge(snap) {
  return snap && snap.at ? Date.now() - snap.at : Infinity;
}
// 按自编号查找车辆：优先 MD5(busId) 匹配 → orgId 精确 → 线路号解析 → 格式化号匹配
function findBusByOrgId(orgId, buses) {
  let q = String(orgId == null ? "" : orgId).trim();
  if (!q || !Array.isArray(buses) || !buses.length)
    return null;
  const hash = md5(q);
  let hit = buses.find((b) => b.busId === hash) || buses.find((b) => b.orgId === q);
  if (hit)
    return hit;
  const plain = parseBusNo(q);
  if (plain && plain !== q) {
    const plainHash = md5(plain);
    hit = buses.find((b) => b.busId === plainHash) || buses.find((b) => b.orgId === plain);
  }
  if (hit)
    return hit;
  const upper = q.toUpperCase();
  hit = buses.find((b) => b.orgId && formatBusNo(b.orgId).toUpperCase() === upper);
  return hit || null;
}
// 按自编号后缀数字搜索车辆（如输入 "585" 匹配 orgId 末尾为 585 的车），按线路号/方向/自编号排序
function searchBusesByOrgSuffix(input, buses, minLen = 2) {
  const raw = String(input == null ? "" : input).trim();
  const m = raw.match(/(\d+)\s*$/);
  const digits = m ? m[1] : "";
  if (digits.length < minLen || !Array.isArray(buses) || !buses.length) {
    return { digits, buses: [] };
  }
  const matched = buses.filter((b) => b && b.orgId && String(b.orgId).endsWith(digits));
  matched.sort((a, b) => {
    const c = String(a.no || "").localeCompare(String(b.no || ""), "zh", { numeric: true });
    if (c)
      return c;
    if (a.dir !== b.dir)
      return (a.dir || 0) - (b.dir || 0);
    return String(a.orgId).localeCompare(String(b.orgId));
  });
  return { digits, buses: matched };
}
// 为缺失 orgId 的车辆从 busId MD5 字典反查补全，返回是否发生变更
function refreshOrgIds(buses) {
  let changed = false;
  (buses || []).forEach((b) => {
    if (b.orgId)
      return;
    const o = decryptBusId(b.busId);
    if (o) {
      b.orgId = o;
      changed = true;
    }
  });
  return changed;
}
// 是否已提示过「全市数据需手动刷新」（storage 标记，异常时返回 true 避免反复提示）
function cityWarned() {
  try {
    return !!uni.getStorageSync(WARN_KEY);
  } catch (e) {
    return true;
  }
}
// 标记已提示过「全市数据需手动刷新」
function markCityWarned() {
  try {
    uni.setStorageSync(WARN_KEY, 1);
  } catch (e) {
  }
}
// 地图点聚类：按像素网格聚合，同格点取重心，单点保留 bus 引用，多点 bus=null
function clusterPoints(items, cellPx) {
  if (!(cellPx > 0) || items.length < 2) {
    return items.map((it) => ({ x: it.x, y: it.y, n: 1, bus: it.b }));
  }
  const cells = /* @__PURE__ */ new Map();
  for (const it of items) {
    const key = Math.floor(it.x / cellPx) + ":" + Math.floor(it.y / cellPx);
    const c = cells.get(key);
    if (c) {
      c.n++;
      c.sx += it.x;
      c.sy += it.y;
    } else {
      cells.set(key, { n: 1, sx: it.x, sy: it.y, bus: it.b });
    }
  }
  const out = [];
  cells.forEach((c) => {
    out.push({ x: c.sx / c.n, y: c.sy / c.n, n: c.n, bus: c.n === 1 ? c.bus : null });
  });
  return out;
}
var stdin_default = {
  cityDirections,
  citySweepCost,
  sweepCity,
  loadSnapshot,
  loadLastSnapshot,
  saveSnapshot,
  loadServerSnapshot,
  snapshotAge,
  findBusByOrgId,
  searchBusesByOrgSuffix,
  refreshOrgIds,
  clusterPoints,
  speedBandOf,
  SPEED_BANDS,
  bboxAspectRatio,
  cityNet,
  loadCityNet,
  netSearchLines,
  bboxIntersects
};
export {
  CITY_CONCURRENCY,
  CITY_FRESH_MS,
  CITY_STALE_MS,
  SPEED_BANDS,
  bboxAspectRatio,
  bboxIntersects,
  cityDirections,
  cityNet,
  citySweepCost,
  cityWarned,
  clusterPoints,
  stdin_default as default,
  fetchLineVehicles,
  findBusByOrgId,
  loadCityNet,
  loadLastSnapshot,
  loadServerSnapshot,
  loadSnapshot,
  markCityWarned,
  netSearchLines,
  refreshOrgIds,
  saveSnapshot,
  searchBusesByOrgSuffix,
  snapshotAge,
  speedBandOf,
  sweepCity
};
