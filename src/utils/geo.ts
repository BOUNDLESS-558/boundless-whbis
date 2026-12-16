// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// geo.ts — 坐标工具：Haversine、GCJ-02/WGS-84 互转、车辆↔站点匹配
//   - 接口坐标已是 GCJ-02，wgs84ToGcj02() 只用于确实持有 WGS-84 的场景（如 OSRM 贴路结果）
//   - gcj02ToWgs84() 用迭代法反解，3 轮收敛
//   - matchBusesToStops() 把每辆车匹配到最近站点，并把车辆挂回站点便于站点视图展示
const R = 6371e3;
function wgs84ToGcj02(lat, lng) {
  const a = 6378245;
  const ee = 0.006693421622965943;
  const pi = Math.PI;
  const outOfChina = (lon, la) => lon < 72.004 || lon > 137.8347 || la < 0.8293 || la > 55.8271;
  const transformLat = (x, y) => {
    let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += (20 * Math.sin(6 * x * pi) + 20 * Math.sin(2 * x * pi)) * 2 / 3;
    ret += (20 * Math.sin(y * pi) + 40 * Math.sin(y / 3 * pi)) * 2 / 3;
    ret += (160 * Math.sin(y / 12 * pi) + 320 * Math.sin(y * pi / 30)) * 2 / 3;
    return ret;
  };
  const transformLng = (x, y) => {
    let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += (20 * Math.sin(6 * x * pi) + 20 * Math.sin(2 * x * pi)) * 2 / 3;
    ret += (20 * Math.sin(x * pi) + 40 * Math.sin(x / 3 * pi)) * 2 / 3;
    ret += (150 * Math.sin(x / 12 * pi) + 300 * Math.sin(x / 30 * pi)) * 2 / 3;
    return ret;
  };
  if (outOfChina(lng, lat))
    return { lat, lng };
  let dLat = transformLat(lng - 105, lat - 35);
  let dLng = transformLng(lng - 105, lat - 35);
  const radLat = lat / 180 * pi;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = dLat * 180 / (a * (1 - ee) / (magic * sqrtMagic) * pi);
  dLng = dLng * 180 / (a / sqrtMagic * Math.cos(radLat) * pi);
  return { lat: lat + dLat, lng: lng + dLng };
}
function gcj02ToWgs84(lat, lng) {
  let wLat = lat;
  let wLng = lng;
  for (let i = 0; i < 3; i++) {
    const g = wgs84ToGcj02(wLat, wLng);
    wLat += lat - g.lat;
    wLng += lng - g.lng;
  }
  return { lat: wLat, lng: wLng };
}
function distance(lat1, lng1, lat2, lng2) {
  const toRad = (d) => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function formatDistance(meters) {
  if (meters === null || meters === void 0 || isNaN(meters))
    return "--";
  if (meters < 1e3)
    return `${Math.round(meters)}m`;
  return `${(meters / 1e3).toFixed(1)}km`;
}
function matchBusesToStops(buses, stops) {
  const stopsWithBuses = stops.map((s) => ({ ...s, buses: [] }));
  const enriched = [];
  buses.forEach((bus) => {
    if (isNaN(bus.lat) || isNaN(bus.lng)) {
      enriched.push({ ...bus, nearestStopIndex: -1, distance: null, distanceText: "--" });
      return;
    }
    let best = -1;
    let bestDist = Infinity;
    stops.forEach((s, i) => {
      const lat = parseFloat(String(s.latitude));
      const lng = parseFloat(String(s.longitude));
      if (isNaN(lat) || isNaN(lng))
        return;
      const d = distance(bus.lat, bus.lng, lat, lng);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    const item = {
      ...bus,
      nearestStopIndex: best,
      distance: best === -1 ? null : bestDist,
      distanceText: formatDistance(best === -1 ? null : bestDist)
    };
    enriched.push(item);
    if (best !== -1)
      stopsWithBuses[best].buses.push(item);
  });
  stopsWithBuses.forEach((s) => {
    s.buses.sort((a, b) => (a.distance || Infinity) - (b.distance || Infinity));
  });
  return { stopsWithBuses, buses: enriched };
}
export {
  distance,
  formatDistance,
  gcj02ToWgs84,
  matchBusesToStops,
  wgs84ToGcj02
};
