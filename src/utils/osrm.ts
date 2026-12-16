// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// osrm.ts — 坐标系转换 + OSRM 道路路线规划 + 路径质量评估
//   核心：GCJ02↔WGS84、Haversine、OSRM 调用（含中点分段/合理性校验）、路径加密
// ─────────────────────────────────────────────────────────────
const PI = Math.PI;
const R = 6371e3;
const OSRM_BASE = "https://router.project-osrm.org/route/v1/driving";
const TIMEOUT_MS = 1e4;
const LONG_SEG_THRESHOLD = 1200;
const MAX_SINGLE_SEGMENT = 2e3;
const SANE_RATIO = 4;
const DENSIFY_MAX_DIST = 50;
// GCJ02（火星坐标）→ WGS84：迭代 3 次反向纠偏
function gcj02ToWgs84(gcjLat, gcjLng) {
  let wLat = gcjLat;
  let wLng = gcjLng;
  for (let i = 0; i < 3; i++) {
    const g = wgs84ToGcj02(wLat, wLng);
    wLat += gcjLat - g.lat;
    wLng += gcjLng - g.lng;
  }
  return { lat: wLat, lng: wLng };
}
// WGS84 → GCJ02（火星坐标）：中国境内才加偏，境外直接返回
function wgs84ToGcj02(lat, lng) {
  const a = 6378245;
  const ee = 0.006693421622965943;
  if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) {
    return { lat, lng };
  }
  let dLat = transformLat(lng - 105, lat - 35);
  let dLon = transformLng(lng - 105, lat - 35);
  const radLat = lat / 180 * PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = dLat * 180 / (a * (1 - ee) / (sqrtMagic * magic) * PI);
  dLon = dLon * 180 / (a / sqrtMagic / Math.cos(radLat) * PI);
  return { lat: lat + dLat, lng: lng + dLon };
}
// GCJ02 纬度偏移量计算（国测局算法辅助函数）
function transformLat(x, y) {
  let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
  ret += (20 * Math.sin(y * PI) + 40 * Math.sin(y / 3 * PI)) * 2 / 3;
  ret += (160 * Math.sin(y / 12 * PI) + 320 * Math.sin(y * PI / 30)) * 2 / 3;
  return ret;
}
// GCJ02 经度偏移量计算（国测局算法辅助函数）
function transformLng(x, y) {
  let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
  ret += (20 * Math.sin(x * PI) + 40 * Math.sin(x / 3 * PI)) * 2 / 3;
  ret += (150 * Math.sin(x / 12 * PI) + 300 * Math.sin(x / 30 * PI)) * 2 / 3;
  return ret;
}
// 两点间球面距离（米），Haversine 公式
function haversine(a, b) {
  const dLat = (b.lat - a.lat) * PI / 180;
  const dLon = (b.lng - a.lng) * PI / 180;
  const sinDlat = Math.sin(dLat / 2);
  const sinDlon = Math.sin(dLon / 2);
  const c = 2 * Math.asin(Math.sqrt(sinDlat ** 2 + Math.cos(a.lat * PI / 180) * Math.cos(b.lat * PI / 180) * sinDlon ** 2));
  return R * c;
}
// 点到线段的垂直距离（米），用于路线简化/异常检测
function perpDistToSegment(pts, A, B) {
  const dx = B.lng - A.lng;
  const dy = B.lat - A.lat;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) {
    return Math.hypot(pts.lat - A.lat, pts.lng - A.lng) * 111e3;
  }
  let t = ((pts.lng - A.lng) * dx + (pts.lat - A.lat) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const proj = { lat: A.lat + t * dy, lng: A.lng + t * dx };
  return Math.hypot(pts.lat - proj.lat, pts.lng - proj.lng) * 111e3;
}
// 调用 OSRM 路由接口（driving profile），返回 GeoJSON 坐标数组，失败返回 null
async function callOsrm(waypoints) {
  const coordPath = waypoints.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
  const url = `${OSRM_BASE}/${coordPath}?overview=full&geometries=geojson`;
  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!resp.ok)
      throw new Error(`HTTP ${resp.status}`);
    const json = await resp.json();
    if (!json.routes?.length)
      return null;
    return json.routes[0].geometry.coordinates;
  } catch {
    return null;
  }
}
// 长距离 OSRM 调用：先试经中点的三段路线，不合理则拆为两段独立调用
async function callOsrmWithMidpoint(a, b) {
  const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
  const viaResult = await callOsrm([a, mid, b]);
  if (viaResult && viaResult.length >= 2) {
    const viaLen = computePathLength(viaResult);
    const straightLen = haversine(a, b);
    if (viaLen <= straightLen * SANE_RATIO)
      return viaResult;
  }
  const segA = await callOsrm([a, mid]);
  const segB = await callOsrm([mid, b]);
  if (!segA || !segB)
    return null;
  const merged = [...segA];
  if (segB.length > 0) {
    const lastA = segA[segA.length - 1];
    const firstB = segB[0];
    if (!(Math.abs(lastA[0] - firstB[0]) < 1e-6 && Math.abs(lastA[1] - firstB[1]) < 1e-6)) {
      merged.push(...segB);
    } else {
      merged.push(...segB.slice(1));
    }
  }
  return merged.length >= 2 ? merged : null;
}
// 计算坐标序列的总路径长度（米），逐段 Haversine 累加
function computePathLength(coords) {
  let len = 0;
  for (let i = 1; i < coords.length; i++) {
    len += haversine({ lat: coords[i - 1][1], lng: coords[i - 1][0] }, { lat: coords[i][1], lng: coords[i][0] });
  }
  return len;
}
// 主入口：站点列表 → 道路路线坐标 + 统计（GCJ02→WGS84，分段 OSRM，加密，质量评分）
async function fetchRoadRoute(stops, cacheKey = "") {
  if (!stops || stops.length < 2)
    return { points: [], stats: {} };
  const wgsStops = stops.map((s) => {
    const lat = typeof s.latitude === "number" ? s.latitude : parseFloat(s.latitude);
    const lng = typeof s.longitude === "number" ? s.longitude : parseFloat(s.longitude);
    if (isNaN(lat) || isNaN(lng))
      return null;
    return gcj02ToWgs84(lat, lng);
  }).filter((p) => p !== null);
  if (wgsStops.length < 2)
    return { points: [], stats: {} };
  const allPts = [];
  const stats = {
    totalStops: wgsStops.length,
    segmentCount: wgsStops.length - 1,
    osrmCalled: 0,
    osrmSuccess: 0,
    osrmFailed: 0,
    fallbackUsed: 0,
    directConnected: 0,
    midInsertions: 0,
    totalPathLen: 0,
    totalStraightLen: 0
  };
  for (let i = 0; i < wgsStops.length - 1; i++) {
    const A = wgsStops[i];
    const B = wgsStops[i + 1];
    const dist = haversine(A, B);
    stats.totalStraightLen += dist;
    const prevPt = allPts[allPts.length - 1];
    if (!prevPt || !(Math.abs(prevPt.lat - A.lat) < 1e-8 && Math.abs(prevPt.lng - A.lng) < 1e-8)) {
      allPts.push(A);
    }
    if (dist <= LONG_SEG_THRESHOLD) {
      stats.directConnected++;
      allPts.push(B);
    } else {
      stats.osrmCalled++;
      let pts = null;
      if (dist <= MAX_SINGLE_SEGMENT) {
        pts = await callOsrm([A, B]);
      } else {
        stats.midInsertions++;
        pts = await callOsrmWithMidpoint(A, B);
      }
      if (pts && pts.length >= 2) {
        const lastAllPt2 = allPts[allPts.length - 1];
        let startIdx = 0;
        if (lastAllPt2 && Math.abs(lastAllPt2.lat - pts[0][1]) < 1e-8 && Math.abs(lastAllPt2.lng - pts[0][0]) < 1e-8) {
          startIdx = 1;
        }
        for (let k = startIdx; k < pts.length; k++) {
          allPts.push({ lat: pts[k][1], lng: pts[k][0] });
        }
        stats.osrmSuccess++;
      } else {
        stats.osrmFailed++;
        stats.fallbackUsed++;
        allPts.push(B);
      }
    }
  }
  const lastStop = wgsStops[wgsStops.length - 1];
  const lastAllPt = allPts[allPts.length - 1];
  if (!lastAllPt || !(Math.abs(lastAllPt.lat - lastStop.lat) < 1e-8 && Math.abs(lastAllPt.lng - lastStop.lng) < 1e-8)) {
    allPts.push(lastStop);
  }
  const densePts = densifyRoute(allPts, DENSIFY_MAX_DIST);
  stats.densified = allPts.length;
  stats.densifiedOut = densePts.length;
  for (let i = 1; i < allPts.length; i++) {
    stats.totalPathLen += haversine(allPts[i - 1], allPts[i]);
  }
  return { points: densePts, stats };
}
// 路径加密：相邻点间距 > maxDist 时线性插值，保证绘制平滑
function densifyRoute(pts, maxDist) {
  if (pts.length < 2)
    return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    const curr = pts[i];
    const dist = haversine(prev, curr);
    if (dist <= maxDist) {
      out.push(curr);
    } else {
      const nSegs = Math.max(2, Math.ceil(dist / maxDist));
      const dLat = (curr.lat - prev.lat) / nSegs;
      const dLon = (curr.lng - prev.lng) / nSegs;
      for (let j = 1; j < nSegs; j++) {
        out.push({ lat: prev.lat + dLat * j, lng: prev.lng + dLon * j });
      }
      out.push(curr);
    }
  }
  return out;
}
// 路径质量评分（0-10）：基于节点密度，用于判断路线是否足够精细
function routeQualityScore(points) {
  if (points.length < 2)
    return 0;
  let pathLen = 0;
  for (let i = 1; i < points.length; i++) {
    pathLen += haversine(points[i - 1], points[i]);
  }
  const nodeCount = points.length;
  const densityScore = Math.min(10, nodeCount / 50);
  return Math.round(densityScore);
}
export {
  fetchRoadRoute,
  gcj02ToWgs84,
  haversine,
  perpDistToSegment,
  routeQualityScore,
  wgs84ToGcj02
};
