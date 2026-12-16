// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// busDir.ts — 车辆行驶方向估算（用于上下行判定与置信度）
//   - heading()：两点间真方位角（0=正北，顺时针）
//   - projectOnPolyline()：查询点在折线上的最近投影（返回段索引与插值参数）
//   - estimateDirection()：对比车辆航向与走向段方向，返回 direction(0/1) 与置信度
// 计算 from → to 的真方位角（0=正北，顺时针，单位度）
function heading(from, to) {
  // 经度差需乘中纬度余弦，换算为等距投影下的东西向位移
  const dLng = (to.lng - from.lng) * Math.cos((from.lat + to.lat) / 2 * Math.PI / 180);
  // 南北向位移
  const dLat = to.lat - from.lat;
  // atan2(东, 北) 得到方位角（弧度转角度）
  let ang = Math.atan2(dLng, dLat) * 180 / Math.PI;
  // 归一化到 [0, 360)
  return (ang + 360) % 360;
}
// 角度归一化到 (-180, 180] 的弧度值，便于求差值
function normalizeAng(deg) {
  // 先归一化到 [0, 360)
  let r = (deg % 360 + 360) % 360;
  // 大于 180 时换算为负角
  if (r > 180)
    // 转为 -180~0 区间
    r -= 360;
  // 转为弧度返回
  return r * Math.PI / 180;
}
// 两个角度之间的最小夹角（度），忽略 360 周期
function angularDiffDeg(a1, a2) {
  // 分别归一为弧度后求差，再取绝对值并转回角度
  return Math.abs(normalizeAng(a1) - normalizeAng(a2)) * (180 / Math.PI);
}
// 查询点在折线上的最近投影：返回段下标 i、段内插值 t、投影点坐标
function projectOnPolyline(segs, query) {
  // 统一折线格式：[[lng,lat],...] 或 [{lat,lng},...] 都转为对象数组
  const arr = Array.isArray(segs[0]) && typeof segs[0][0] === "number" ? segs.map(([lng, lat]) => ({ lat, lng })) : segs;
  // 当前最小距离平方（用平方避免反复开方）
  let bestDist = Infinity;
  // 最近段的下标
  let bestI = 0;
  // 最近点在段内的插值参数 0~1
  let bestT = 0;
  // 逐段计算投影
  for (let i = 0; i < arr.length - 1; i++) {
    // 段的起点
    const a = arr[i], b = arr[i + 1];
    // 段的经度增量
    const dx = b.lng - a.lng;
    // 段的纬度增量
    const dy = b.lat - a.lat;
    // 段长平方（用于求投影参数）
    const len2 = dx * dx + dy * dy;
    // 点积求投影参数：退化段（长度为 0）取 0
    let t = len2 > 0 ? ((query.lng - a.lng) * dx + (query.lat - a.lat) * dy) / len2 : 0;
    // 参数夹在段内，避免投影落到延长线上
    t = Math.max(0, Math.min(1, t));
    // 投影点经度
    const cx = a.lng + t * dx;
    // 投影点纬度
    const cy = a.lat + t * dy;
    // 查询点到投影点的距离平方
    const d = (cx - query.lng) ** 2 + (cy - query.lat) ** 2;
    // 刷新最优投影
    if (d < bestDist) {
      // 记录更小的距离平方
      bestDist = d;
      // 记录所属段下标
      bestI = i;
      // 记录段内参数
      bestT = t;
    }
  }
  // 按插值参数计算投影点坐标
  const proj = {
    // 纬度线性插值
    lat: arr[bestI].lat + bestT * (arr[bestI + 1].lat - arr[bestI].lat),
    // 经度线性插值
    lng: arr[bestI].lng + bestT * (arr[bestI + 1].lng - arr[bestI].lng)
  };
  // 返回段下标、参数与投影点（px/py 与 lat/lng 同义，兼容旧调用）
  return { i: bestI, t: bestT, px: proj.lng, py: proj.lat };
}
// 估算车辆行驶方向：对比车辆航向与所在走向段的方位角
function estimateDirection(vehicle, prevVehicle, polyline) {
  // 车辆或走向缺失、走向点太少时无法判定
  if (!vehicle || !polyline || polyline.length < 3)
    // 返回未知方向 + 零置信度
    return { direction: null, confidence: 0 };
  // 统一折线格式为对象数组
  const segs = Array.isArray(polyline[0]) && typeof polyline[0][0] === "number" ? polyline.map(([lng, lat]) => ({ lat, lng })) : polyline;
  // 车辆航向（度），未知时为 null
  let vHeading = null;
  // 优先使用接口直接给出的航向
  if (typeof vehicle.heading === "number") {
    // 采用接口航向
    vHeading = vehicle.heading;
  } else if (prevVehicle) {
    // 无航向时用上一轮位置推算运动方位角
    vHeading = heading(prevVehicle, vehicle);
  }
  // 两种方式都拿不到航向，无法判定
  if (vHeading === null)
    // 返回未知方向
    return { direction: null, confidence: 0 };
  // 求车辆在走向上的最近投影
  const proj = projectOnPolyline(segs, vehicle);
  // 投影段越界说明车辆偏离走向
  if (proj.i < 0 || proj.i >= segs.length - 1)
    // 偏离走向不判定方向
    return { direction: null, confidence: 0 };
  // 所在段的起点
  const a = segs[proj.i];
  // 所在段的终点
  const b = segs[proj.i + 1];
  // 该段的行进方位角
  const sHeading = heading(a, b);
  // 车辆航向与段方向的夹角
  const diff = angularDiffDeg(vHeading, sHeading);
  // 判定为同向的最大夹角
  const THRESH_SAME = 60;
  // 判定为反向的最小夹角
  const THRESH_OPP = 120;
  // 判定结果：0 上行 / 1 下行 / null 无法判定
  let direction = null;
  // 置信度 0~1
  let confidence = 0;
  // 夹角足够小：认定与走向同向
  if (diff <= THRESH_SAME) {
    // 方向 0
    direction = 0;
    // 夹角越小置信度越高
    confidence = 1 - diff / THRESH_SAME;
  } else if (diff >= THRESH_OPP) {
    // 夹角足够大：认定与走向反向
    direction = 1;
    // 越接近 180 度置信度越高
    confidence = (diff - THRESH_OPP) / (180 - THRESH_OPP);
  } else {
    // 中间模糊区间：不判定方向
    direction = null;
    // 越接近阈值置信度越低
    confidence = 1 - (diff - THRESH_SAME) / (THRESH_OPP - THRESH_SAME);
  }
  // 返回方向与置信度
  return { direction, confidence };
}
// 默认导出聚合对象
var stdin_default = { estimateDirection, heading, projectOnPolyline };
// 对外导出方向估算 API
export {
  // 默认导出聚合对象
  stdin_default as default,
  // 车辆方向估算
  estimateDirection,
  // 两点方位角
  heading,
  // 折线最近投影
  projectOnPolyline
};
