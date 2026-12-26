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
// ═══════════════════════════════════════════════════════════════
// kdtree.ts 内联 — 二维经纬度 KD-Tree（球面距离），支持最近邻与半径搜索
// ═══════════════════════════════════════════════════════════════
// KD-Tree 节点：存储点坐标、分割维度、左右子树
class Node {
  // 构造节点：记录点、分割轴并初始化子节点
  constructor(point, axis) {
    // 节点承载的坐标点（含原始下标 _i）
    this.point = point;
    // 该节点的分割维度：0=纬度，1=经度
    this.axis = axis;
    // 左子树（该维度上更小的点）
    this.left = null;
    // 右子树（该维度上更大的点）
    this.right = null;
  }
  // 左子树默认空
  left = null;
  // 右子树默认空
  right = null;
}
// 分割维度对应的坐标字段名
const AXIS_KEY = ["lat", "lng"];
// 快速选择：找数组中第 k 小元素（按 axis 维度），用于 buildTree 取中位数
function selectK(arr, k, axis) {
  // 搜索区间左端
  let lo = 0;
  // 搜索区间右端
  let hi = arr.length - 1;
  // 迭代式快速选择，避免递归过深
  while (lo <= hi) {
    // 一次分区后基准元素落位
    const pivotIdx = partition(arr, lo, hi, k, axis);
    // 基准正好落在第 k 位：直接返回
    if (pivotIdx === k)
      // 找到目标元素
      return arr[k];
    // 目标在右半区
    if (pivotIdx < k)
      // 收缩左边界
      lo = pivotIdx + 1;
    else
      // 目标在左半区，收缩右边界
      hi = pivotIdx - 1;
  }
  // 兜底返回（理论上不会走到）
  return arr[k];
}
// 快排分区（Lomuto），以 pivotVal 位置的值为基准，返回最终位置
function partition(arr, lo, hi, pivotVal, axis) {
  // 当前轴对应的字段名
  const key = AXIS_KEY[axis];
  // 基准元素（取 pivotVal 位置，可直接作为基准值）
  const pivot = arr[pivotVal];
  // 分界下标：小于等于基准的元素停在这里
  let store = lo;
  // 遍历待分区区间（末位留作交换位）
  for (let i = lo; i < hi; i++) {
    // 小于等于基准的元素换到前半区
    if (arr[i][key] <= pivot[key]) {
      // 空语句占位，保持原代码结构
      ;
      // 交换 store 与 i 位置的元素
      [arr[store], arr[i]] = [arr[i], arr[store]];
      // 分界右移一位
      store++;
    }
  }
  // 空语句占位，保持原代码结构
  ;
  // 基准元素换到最终分界位置
  [arr[store], arr[hi]] = [arr[hi], arr[store]];
  // 返回基准最终下标
  return store;
}
// 递归构建 KD-Tree：按 depth%2 切换 lat/lng 轴，中位数为根
function buildTree(points, depth) {
  // 空集返回空树
  if (!points || points.length === 0)
    // 递归终止：无点
    return null;
  // 复制入参，避免排序时污染调用方数组
  const pts = Array.from(points);
  // 当前层按深度奇偶交替选择分割轴
  const axis = depth % 2;
  // 取中位数点作为本层根（快速选择，O(n) 期望）
  const mid = selectK(pts, Math.floor(pts.length / 2), axis);
  // 根节点，保留原始下标 _i 便于回查
  const root = new Node({ lat: mid.lat, lng: mid.lng, _i: mid._i }, axis);
  // 左半区递归建左子树
  root.left = buildTree(pts.slice(0, Math.floor(pts.length / 2)), depth + 1);
  // 右半区递归建右子树
  root.right = buildTree(pts.slice(Math.floor(pts.length / 2) + 1), depth + 1);
  // 返回本层根节点
  return root;
}
// 经纬度差值 → 米（lat 轴直接换算，lng 轴按 baseLat 余弦修正）
function diffMeters(diff, axis, baseLat) {
  // 角度转弧度的工具函数
  const toRad = (d) => d * Math.PI / 180;
  // 纬度轴：1 度约 111km；经度轴需乘纬度余弦收敛
  return axis === 0 ? toRad(diff) * R : toRad(diff) * R * Math.cos(toRad(baseLat));
}
// 两点间球面距离（米），Haversine 公式
function distM(p1, p2) {
  // 角度转弧度的工具函数
  const toRad = (d) => d * Math.PI / 180;
  // 纬度差（弧度）
  const dLat = toRad(p2.lat - p1.lat);
  // 经度差（弧度）
  const dLng = toRad(p2.lng - p1.lng);
  // Haversine 中间量 a
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(p1.lat)) * Math.cos(toRad(p2.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  // 由 a 反解中心角并乘地球半径得到距离
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
// KD-Tree 最近邻搜索：递归遍历，剪枝条件为分割面距离 < 当前最优
function searchNearest(node, target, bestSoFar) {
  // 空子树：返回当前最优
  if (!node)
    // 递归终点
    return bestSoFar;
  // 当前节点到查询点的球面距离
  const dist = distM(target, node.point);
  // 优于已知最优则更新
  if (dist < bestSoFar.dist) {
    // 记录新最优（点、距离、原始下标）
    bestSoFar = { point: node.point, dist, index: node.point._i ?? -1 };
  }
  // 当前分割轴字段名
  const axKey = AXIS_KEY[node.axis];
  // 查询点相对分割面的偏移量
  const diff = target[axKey] - node.point[axKey];
  // 偏移为负走左子树（同侧优先，保证剪枝正确）
  const next = diff <= 0 ? node.left : node.right;
  // 另一侧留待剪枝判定后再访问
  const other = diff <= 0 ? node.right : node.left;
  // 先深入同侧子树
  bestSoFar = searchNearest(next, target, bestSoFar);
  // 分割面到查询点的米数
  const d = diffMeters(diff, node.axis, target.lat);
  // 剪枝：分割面距离小于当前最优才需要看另一侧
  if (d * d < bestSoFar.dist * bestSoFar.dist) {
    // 访问另一侧子树
    bestSoFar = searchNearest(other, target, bestSoFar);
  }
  // 返回本层更新后的最优
  return bestSoFar;
}
// 从点数组构建 KD-Tree，返回 { tree, points }（<2 点时 tree 为 null）
function build(points) {
  // 入参校验：至少两个点才值得建树
  if (!Array.isArray(points) || points.length < 2)
    // 点数不足直接返回空树
    return { tree: null, points };
  // 为每个点补上原始下标，供查询结果回溯
  const pts = points.map((p, i) => ({ lat: p.lat, lng: p.lng, _i: i }));
  // 从第 0 层开始递归建树
  return { tree: buildTree(pts, 0), points: pts };
}
// 查询最近邻点（tree 为 null 时返回 null）
function nearest(tree, query) {
  // 空树直接返回 null
  if (!tree)
    // 无索引可用
    return null;
  // 以「无限远」为初始最优开始搜索
  return searchNearest(tree, query, { point: query, dist: Infinity, index: -1 });
}
// 半径搜索：返回所有距中心 ≤ radius 的点（按距离升序），受 maxCount 上限
function nearby(tree, center, radius, maxCount = 999) {
  // 空树返回空数组
  if (!tree)
    // 无索引可用
    return [];
  // 结果收集数组
  const out = [];
  // 递归遍历闭包（需要访问 out 与 center）
  function walk(node) {
    // 空节点或已达数量上限则停止
    if (!node || out.length >= maxCount)
      // 递归终点
      return;
    // 当前节点到中心的球面距离
    const d = distM(center, node.point);
    // 落在半径内则收集
    if (d <= radius)
      // 记录点与距离
      out.push({ point: node.point, dist: d });
    // 当前分割轴字段名
    const axKey = AXIS_KEY[node.axis];
    // 中心相对分割面的偏移
    const diff = center[axKey] - node.point[axKey];
    // 同侧子树（优先访问）
    const closer = diff <= 0 ? node.left : node.right;
    // 另一侧子树（需剪枝判定）
    const farther = diff <= 0 ? node.right : node.left;
    // 分割面到中心的米数
    const md = diffMeters(diff, node.axis, center.lat);
    // 分割面与搜索圆相交时才需探查另一侧
    if (md * md < radius * radius) {
      // 访问另一侧子树
      walk(farther);
    }
    // 再访问同侧子树
    walk(closer);
    // 达到上限时先排序，保证返回的是最近的一批
    if (out.length >= maxCount)
      // 按距离升序排列
      out.sort((a, b) => a.dist - b.dist);
  }
  // 从根节点开始遍历
  walk(tree);
  // 返回半径内的点集合
  return out;
}
// ═══════════════════════════════════════════════════════════════
// busDir.ts 内联 — 车辆行驶方向估算（用于上下行判定与置信度）
//   - heading()：两点间真方位角（0=正北，顺时针）
//   - projectOnPolyline()：查询点在折线上的最近投影（返回段索引与插值参数）
//   - estimateDirection()：对比车辆航向与走向段方向，返回 direction(0/1) 与置信度
// ═══════════════════════════════════════════════════════════════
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
// ═══════════════════════════════════════════════════════════════
// 对外导出坐标与匹配工具
export {
  // 建树
  build,
  // 球面距离
  distance,
  // 距离格式化
  formatDistance,
  // GCJ-02 → WGS-84
  gcj02ToWgs84,
  // 车辆站点匹配
  matchBusesToStops,
  // 最近邻查询
  nearest,
  // 半径搜索
  nearby,
  // WGS-84 → GCJ-02
  wgs84ToGcj02,
  // 方向估算
  estimateDirection,
  // 两点方位角
  heading,
  // 折线最近投影
  projectOnPolyline
};
