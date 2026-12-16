// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// geo.ts — 坐标工具：Haversine、GCJ-02/WGS-84 互转、车辆↔站点匹配
//   - 接口坐标已是 GCJ-02，wgs84ToGcj02() 只用于确实持有 WGS-84 的场景（如 OSRM 贴路结果）
//   - gcj02ToWgs84() 用迭代法反解，3 轮收敛
//   - matchBusesToStops() 把每辆车匹配到最近站点，并把车辆挂回站点便于站点视图展示
// 地球平均半径（米）
const R = 6371e3;
// WGS-84 → GCJ-02（国测局加密坐标）：标准偏移算法
function wgs84ToGcj02(lat, lng) {
  // 克拉索夫斯基椭球长半轴
  const a = 6378245;
  // 椭球第一偏心率平方
  const ee = 0.006693421622965943;
  // 圆周率别名，便于公式书写
  const pi = Math.PI;
  // 境外坐标判定：中国范围外不做偏移
  const outOfChina = (lon, la) => lon < 72.004 || lon > 137.8347 || la < 0.8293 || la > 55.8271;
  // 纬度偏移量计算
  const transformLat = (x, y) => {
    // 多项式基底项
    let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    // 叠加多频正弦修正项
    ret += (20 * Math.sin(6 * x * pi) + 20 * Math.sin(2 * x * pi)) * 2 / 3;
    // 叠加高频正弦修正项
    ret += (20 * Math.sin(y * pi) + 40 * Math.sin(y / 3 * pi)) * 2 / 3;
    // 叠加长周期正弦修正项
    ret += (160 * Math.sin(y / 12 * pi) + 320 * Math.sin(y * pi / 30)) * 2 / 3;
    // 返回纬度偏移量
    return ret;
  };
  // 经度偏移量计算
  const transformLng = (x, y) => {
    // 多项式基底项
    let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    // 叠加多频正弦修正项
    ret += (20 * Math.sin(6 * x * pi) + 20 * Math.sin(2 * x * pi)) * 2 / 3;
    // 叠加低频正弦修正项
    ret += (20 * Math.sin(x * pi) + 40 * Math.sin(x / 3 * pi)) * 2 / 3;
    // 叠加长周期正弦修正项
    ret += (150 * Math.sin(x / 12 * pi) + 300 * Math.sin(x / 30 * pi)) * 2 / 3;
    // 返回经度偏移量
    return ret;
  };
  // 境外坐标原样返回，不做加密
  if (outOfChina(lng, lat))
    // 直接返回原始坐标
    return { lat, lng };
  // 以 (105, 35) 为参考点计算原始偏移量
  let dLat = transformLat(lng - 105, lat - 35);
  // 计算经度方向的原始偏移量
  let dLng = transformLng(lng - 105, lat - 35);
  // 纬度转弧度
  const radLat = lat / 180 * pi;
  // 中间量：sin(纬度)
  let magic = Math.sin(radLat);
  // 中间量：椭球修正系数
  magic = 1 - ee * magic * magic;
  // 中间量：修正系数开方
  const sqrtMagic = Math.sqrt(magic);
  // 纬度偏移量换算为角度单位
  dLat = dLat * 180 / (a * (1 - ee) / (magic * sqrtMagic) * pi);
  // 经度偏移量换算为角度单位
  dLng = dLng * 180 / (a / sqrtMagic * Math.cos(radLat) * pi);
  // 返回加密后的 GCJ-02 坐标
  return { lat: lat + dLat, lng: lng + dLng };
}
// GCJ-02 → WGS-84：正向公式无法解析反解，用迭代逼近
function gcj02ToWgs84(lat, lng) {
  // 以 GCJ 坐标作为迭代初值
  let wLat = lat;
  // 经度迭代初值
  let wLng = lng;
  // 3 轮迭代足以收敛到米级
  for (let i = 0; i < 3; i++) {
    // 把当前估计值正向加密
    const g = wgs84ToGcj02(wLat, wLng);
    // 按误差修正纬度估计
    wLat += lat - g.lat;
    // 按误差修正经度估计
    wLng += lng - g.lng;
  }
  // 返回反解出的 WGS-84 坐标
  return { lat: wLat, lng: wLng };
}
// 两点间球面距离（米），Haversine 公式
function distance(lat1, lng1, lat2, lng2) {
  // 角度转弧度的工具函数
  const toRad = (d) => d * Math.PI / 180;
  // 纬度差（弧度）
  const dLat = toRad(lat2 - lat1);
  // 经度差（弧度）
  const dLng = toRad(lng2 - lng1);
  // Haversine 中间量 a
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  // 中心角 × 半径得到米数
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
// 距离格式化：<1km 显示米，否则显示保留一位小数的公里
function formatDistance(meters) {
  // 空值 / 非数字统一显示占位符
  if (meters === null || meters === void 0 || isNaN(meters))
    // 无有效距离
    return "--";
  // 不足 1 公里按米显示并取整
  if (meters < 1e3)
    // 米制显示
    return `${Math.round(meters)}m`;
  // 公里显示，保留一位小数
  return `${(meters / 1e3).toFixed(1)}km`;
}
// 车辆 ↔ 站点匹配：计算每车最近站点，并反向把车辆挂到站点上
function matchBusesToStops(buses, stops) {
  // 复制站点列表并为每站预置车辆数组
  const stopsWithBuses = stops.map((s) => ({ ...s, buses: [] }));
  // 增强后的车辆列表（带最近站点信息）
  const enriched = [];
  // 逐车匹配
  buses.forEach((bus) => {
    // 坐标缺失或非法时无法匹配
    if (isNaN(bus.lat) || isNaN(bus.lng)) {
      // 标记为未匹配，距离留空
      enriched.push({ ...bus, nearestStopIndex: -1, distance: null, distanceText: "--" });
      // 该车不参与站点挂载
      return;
    }
    // 最优站点下标（-1 表示未找到）
    let best = -1;
    // 最优距离初始为无限远
    let bestDist = Infinity;
    // 遍历全部站点找最近
    stops.forEach((s, i) => {
      // 站点纬度（接口可能给字符串）
      const lat = parseFloat(String(s.latitude));
      // 站点经度（接口可能给字符串）
      const lng = parseFloat(String(s.longitude));
      // 站点坐标非法则跳过
      if (isNaN(lat) || isNaN(lng))
        // 该站不参与比较
        return;
      // 车辆到该站的距离
      const d = distance(bus.lat, bus.lng, lat, lng);
      // 刷新最优记录
      if (d < bestDist) {
        // 记录更近的距离
        bestDist = d;
        // 记录更近站点的下标
        best = i;
      }
    });
    // 组装带匹配结果的车辆对象
    const item = {
      // 保留原车辆全部字段
      ...bus,
      // 最近站点下标
      nearestStopIndex: best,
      // 最近距离（未匹配为 null）
      distance: best === -1 ? null : bestDist,
      // 距离展示文本
      distanceText: formatDistance(best === -1 ? null : bestDist)
    };
    // 收集到增强列表
    enriched.push(item);
    // 命中站点时把车辆挂到该站的 buses 数组
    if (best !== -1)
      // 追加车辆引用
      stopsWithBuses[best].buses.push(item);
  });
  // 每个站点内按距离升序排列车辆
  stopsWithBuses.forEach((s) => {
    // 距离缺失视为无限远排到末尾
    s.buses.sort((a, b) => (a.distance || Infinity) - (b.distance || Infinity));
  });
  // 同时返回「站点带车」与「车辆带距」两份视图
  return { stopsWithBuses, buses: enriched };
}
// 对外导出坐标与匹配工具
export {
  // 球面距离
  distance,
  // 距离格式化
  formatDistance,
  // GCJ-02 → WGS-84
  gcj02ToWgs84,
  // 车辆站点匹配
  matchBusesToStops,
  // WGS-84 → GCJ-02
  wgs84ToGcj02
};
