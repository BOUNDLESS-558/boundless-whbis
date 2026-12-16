// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// kdtree.ts — 二维经纬度 KD-Tree（球面距离），支持最近邻与半径搜索
// ─────────────────────────────────────────────────────────────
// 地球平均半径（米）
const R = 6371e3;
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
// 默认导出聚合对象
var stdin_default = { build, nearest, nearby };
// 对外导出建树与查询 API
export {
  // 建树
  build,
  // 默认导出聚合对象
  stdin_default as default,
  // 半径搜索
  nearby,
  // 最近邻查询
  nearest
};
