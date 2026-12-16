// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// kdtree.ts — 二维经纬度 KD-Tree（球面距离），支持最近邻与半径搜索
// ─────────────────────────────────────────────────────────────
const R = 6371e3;
// 两点间球面距离（米），Haversine 公式
function distM(p1, p2) {
  const toRad = (d) => d * Math.PI / 180;
  const dLat = toRad(p2.lat - p1.lat);
  const dLng = toRad(p2.lng - p1.lng);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(p1.lat)) * Math.cos(toRad(p2.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
// KD-Tree 节点：存储点坐标、分割维度、左右子树
class Node {
  constructor(point, axis) {
    this.point = point;
    this.axis = axis;
    this.left = null;
    this.right = null;
  }
  left = null;
  right = null;
}
const AXIS_KEY = ["lat", "lng"];
// 快速选择：找数组中第 k 小元素（按 axis 维度），用于 buildTree 取中位数
function selectK(arr, k, axis) {
  let lo = 0;
  let hi = arr.length - 1;
  while (lo <= hi) {
    const pivotIdx = partition(arr, lo, hi, k, axis);
    if (pivotIdx === k)
      return arr[k];
    if (pivotIdx < k)
      lo = pivotIdx + 1;
    else
      hi = pivotIdx - 1;
  }
  return arr[k];
}
// 快排分区（Lomuto），以 pivotVal 位置的值为基准，返回最终位置
function partition(arr, lo, hi, pivotVal, axis) {
  const key = AXIS_KEY[axis];
  const pivot = arr[pivotVal];
  let store = lo;
  for (let i = lo; i < hi; i++) {
    if (arr[i][key] <= pivot[key]) {
      ;
      [arr[store], arr[i]] = [arr[i], arr[store]];
      store++;
    }
  }
  ;
  [arr[store], arr[hi]] = [arr[hi], arr[store]];
  return store;
}
// 递归构建 KD-Tree：按 depth%2 切换 lat/lng 轴，中位数为根
function buildTree(points, depth) {
  if (!points || points.length === 0)
    return null;
  const pts = Array.from(points);
  const axis = depth % 2;
  const mid = selectK(pts, Math.floor(pts.length / 2), axis);
  const root = new Node({ lat: mid.lat, lng: mid.lng, _i: mid._i }, axis);
  root.left = buildTree(pts.slice(0, Math.floor(pts.length / 2)), depth + 1);
  root.right = buildTree(pts.slice(Math.floor(pts.length / 2) + 1), depth + 1);
  return root;
}
// 经纬度差值 → 米（lat 轴直接换算，lng 轴按 baseLat 余弦修正）
function diffMeters(diff, axis, baseLat) {
  const toRad = (d) => d * Math.PI / 180;
  return axis === 0 ? toRad(diff) * R : toRad(diff) * R * Math.cos(toRad(baseLat));
}
// KD-Tree 最近邻搜索：递归遍历，剪枝条件为分割面距离 < 当前最优
function searchNearest(node, target, bestSoFar) {
  if (!node)
    return bestSoFar;
  const dist = distM(target, node.point);
  if (dist < bestSoFar.dist) {
    bestSoFar = { point: node.point, dist, index: node.point._i ?? -1 };
  }
  const axKey = AXIS_KEY[node.axis];
  const diff = target[axKey] - node.point[axKey];
  const next = diff <= 0 ? node.left : node.right;
  const other = diff <= 0 ? node.right : node.left;
  bestSoFar = searchNearest(next, target, bestSoFar);
  const d = diffMeters(diff, node.axis, target.lat);
  if (d * d < bestSoFar.dist * bestSoFar.dist) {
    bestSoFar = searchNearest(other, target, bestSoFar);
  }
  return bestSoFar;
}
// 从点数组构建 KD-Tree，返回 { tree, points }（<2 点时 tree 为 null）
function build(points) {
  if (!Array.isArray(points) || points.length < 2)
    return { tree: null, points };
  const pts = points.map((p, i) => ({ lat: p.lat, lng: p.lng, _i: i }));
  return { tree: buildTree(pts, 0), points: pts };
}
// 查询最近邻点（tree 为 null 时返回 null）
function nearest(tree, query) {
  if (!tree)
    return null;
  return searchNearest(tree, query, { point: query, dist: Infinity, index: -1 });
}
// 半径搜索：返回所有距中心 ≤ radius 的点（按距离升序），受 maxCount 上限
function nearby(tree, center, radius, maxCount = 999) {
  if (!tree)
    return [];
  const out = [];
  function walk(node) {
    if (!node || out.length >= maxCount)
      return;
    const d = distM(center, node.point);
    if (d <= radius)
      out.push({ point: node.point, dist: d });
    const axKey = AXIS_KEY[node.axis];
    const diff = center[axKey] - node.point[axKey];
    const closer = diff <= 0 ? node.left : node.right;
    const farther = diff <= 0 ? node.right : node.left;
    const md = diffMeters(diff, node.axis, center.lat);
    if (md * md < radius * radius) {
      walk(farther);
    }
    walk(closer);
    if (out.length >= maxCount)
      out.sort((a, b) => a.dist - b.dist);
  }
  walk(tree);
  return out;
}
var stdin_default = { build, nearest, nearby };
export {
  build,
  stdin_default as default,
  nearby,
  nearest
};
