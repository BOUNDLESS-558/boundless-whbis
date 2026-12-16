// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// busDir.ts — 车辆行驶方向估算（用于上下行判定与置信度）
//   - heading()：两点间真方位角（0=正北，顺时针）
//   - projectOnPolyline()：查询点在折线上的最近投影（返回段索引与插值参数）
//   - estimateDirection()：对比车辆航向与走向段方向，返回 direction(0/1) 与置信度
function heading(from, to) {
  const dLng = (to.lng - from.lng) * Math.cos((from.lat + to.lat) / 2 * Math.PI / 180);
  const dLat = to.lat - from.lat;
  let ang = Math.atan2(dLng, dLat) * 180 / Math.PI;
  return (ang + 360) % 360;
}
function normalizeAng(deg) {
  let r = (deg % 360 + 360) % 360;
  if (r > 180)
    r -= 360;
  return r * Math.PI / 180;
}
function angularDiffDeg(a1, a2) {
  return Math.abs(normalizeAng(a1) - normalizeAng(a2)) * (180 / Math.PI);
}
function projectOnPolyline(segs, query) {
  const arr = Array.isArray(segs[0]) && typeof segs[0][0] === "number" ? segs.map(([lng, lat]) => ({ lat, lng })) : segs;
  let bestDist = Infinity;
  let bestI = 0;
  let bestT = 0;
  for (let i = 0; i < arr.length - 1; i++) {
    const a = arr[i], b = arr[i + 1];
    const dx = b.lng - a.lng;
    const dy = b.lat - a.lat;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((query.lng - a.lng) * dx + (query.lat - a.lat) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = a.lng + t * dx;
    const cy = a.lat + t * dy;
    const d = (cx - query.lng) ** 2 + (cy - query.lat) ** 2;
    if (d < bestDist) {
      bestDist = d;
      bestI = i;
      bestT = t;
    }
  }
  const proj = {
    lat: arr[bestI].lat + bestT * (arr[bestI + 1].lat - arr[bestI].lat),
    lng: arr[bestI].lng + bestT * (arr[bestI + 1].lng - arr[bestI].lng)
  };
  return { i: bestI, t: bestT, px: proj.lng, py: proj.lat };
}
function estimateDirection(vehicle, prevVehicle, polyline) {
  if (!vehicle || !polyline || polyline.length < 3)
    return { direction: null, confidence: 0 };
  const segs = Array.isArray(polyline[0]) && typeof polyline[0][0] === "number" ? polyline.map(([lng, lat]) => ({ lat, lng })) : polyline;
  let vHeading = null;
  if (typeof vehicle.heading === "number") {
    vHeading = vehicle.heading;
  } else if (prevVehicle) {
    vHeading = heading(prevVehicle, vehicle);
  }
  if (vHeading === null)
    return { direction: null, confidence: 0 };
  const proj = projectOnPolyline(segs, vehicle);
  if (proj.i < 0 || proj.i >= segs.length - 1)
    return { direction: null, confidence: 0 };
  const a = segs[proj.i];
  const b = segs[proj.i + 1];
  const sHeading = heading(a, b);
  const diff = angularDiffDeg(vHeading, sHeading);
  const THRESH_SAME = 60;
  const THRESH_OPP = 120;
  let direction = null;
  let confidence = 0;
  if (diff <= THRESH_SAME) {
    direction = 0;
    confidence = 1 - diff / THRESH_SAME;
  } else if (diff >= THRESH_OPP) {
    direction = 1;
    confidence = (diff - THRESH_OPP) / (180 - THRESH_OPP);
  } else {
    direction = null;
    confidence = 1 - (diff - THRESH_SAME) / (THRESH_OPP - THRESH_SAME);
  }
  return { direction, confidence };
}
var stdin_default = { estimateDirection, heading, projectOnPolyline };
export {
  stdin_default as default,
  estimateDirection,
  heading,
  projectOnPolyline
};
