/**
 * 共享 geo 工具：供 OSRM 诊断探针（probe-osrm-legs / probe-nearest / probe-roadfit）复用，
 * 避免三份完全相同的 GCJ-02/WGS-84 互转与最大垂距算法。
 * 与 src/utils/geo.js 的 wgs84ToGcj02 / gcj02ToWgs84 / 球面距离 同算法。
 */
// 椭球长半轴（克拉索夫斯基椭球，GCJ-02 偏移算法所需）
const A = 6378245.0
// 椭球第一偏心率平方
const EE = 0.00669342162296594323
// 圆周率常量
const PI = Math.PI
// 地球平均半径（米，用于球面距离）
const R = 6371000

// WGS-84 → GCJ-02（国测局坐标偏移，火星坐标）
export function wgs84ToGcj02(lat, lng) {
  // 是否在中国境外（境外不偏移）
  const outOfChina = (lon, la) => lon < 72.004 || lon > 137.8347 || la < 0.8293 || la > 55.8271
  // 纬度偏移量计算
  const tLat = (x, y) => {
    // 基础多项式
    let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
    // 正弦修正项 1
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0
    // 正弦修正项 2
    ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0
    // 正弦修正项 3
    ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0
    // 返回纬度偏移
    return ret
  // tLat 结束
  }
  // 经度偏移量计算
  const tLng = (x, y) => {
    // 基础多项式
    let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
    // 正弦修正项 1
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0
    // 正弦修正项 2
    ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0
    // 正弦修正项 3
    ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300 * Math.sin((x * PI) / 30.0)) * 2.0) / 3.0
    // 返回经度偏移
    return ret
  // tLng 结束
  }
  // 境外坐标原样返回
  if (outOfChina(lng, lat)) return { lat, lng }
  // 纬度偏移
  let dLat = tLat(lng - 105.0, lat - 35.0)
  // 经度偏移
  let dLng = tLng(lng - 105.0, lat - 35.0)
  // 纬度弧度
  const radLat = (lat / 180.0) * PI
  // 中间量
  let magic = Math.sin(radLat)
  // 椭球修正
  magic = 1 - EE * magic * magic
  // 平方根中间量
  const sqrtMagic = Math.sqrt(magic)
  // 纬度偏移换算为度
  dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI)
  // 经度偏移换算为度
  dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * PI)
  // 返回偏移后坐标
  return { lat: lat + dLat, lng: lng + dLng }
// wgs84ToGcj02 结束
}

// GCJ-02 → WGS-84（迭代逼近反解）
export function gcj02ToWgs84(lat, lng) {
  // 初值取 GCJ 坐标
  let wLat = lat
  // 经度初值
  let wLng = lng
  // 固定 3 次迭代足以收敛到厘米级
  for (let i = 0; i < 3; i++) {
    // 正向偏移一次
    const g = wgs84ToGcj02(wLat, wLng)
    // 用差值修正纬度
    wLat += lat - g.lat
    // 用差值修正经度
    wLng += lng - g.lng
  // 迭代结束
  }
  // 返回近似 WGS-84 坐标
  return { lat: wLat, lng: wLng }
// gcj02ToWgs84 结束
}

// 接受 {lat,lng} 对象（与 roadfit 一致）；legs/nearest 原 (lat1,lng1,lat2,lng2) 改为传对象
export function haversine(a, b) {
  // 角度转弧度
  const toRad = (d) => (d * PI) / 180
  // 纬度差弧度
  const dLat = toRad(b.lat - a.lat)
  // 经度差弧度
  const dLng = toRad(b.lng - a.lng)
  // Haversine 中间量
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  // 返回弧长
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
// haversine 结束
}

// 经纬度 → 局部平面米制坐标（等距近似，用于小范围几何计算）
export function toMeters(p, lat0, lng0) {
  // 返回以 (lat0, lng0) 为原点的米制坐标
  return {
    // 经度按纬度余弦压缩
    x: (p.lng - lng0) * 111320 * Math.cos((lat0 * PI) / 180),
    // 纬度按固定米/度换算
    y: (p.lat - lat0) * 110540,
  // toMeters 结束
  }
}

// 点数不足视为无限偏离
export function maxExcursion(pts, a, b) {
  // 线段中点纬度（作为局部投影原点）
  if (!Array.isArray(pts) || pts.length < 2) return Infinity
  // 线段中点经度
  const lat0 = (a.lat + b.lat) / 2
  // 起点平面坐标
  const lng0 = (a.lng + b.lng) / 2
  // 终点平面坐标
  const A0 = toMeters(a, lat0, lng0)
  // 线段向量 x 分量
  const B0 = toMeters(b, lat0, lng0)
  // 线段向量 y 分量
  const dx = B0.x - A0.x
  // 线段长度平方
  const dy = B0.y - A0.y
  // 最大偏离初值
  const len2 = dx * dx + dy * dy
  // 逐点计算
  let max = 0
  // 当前点平面坐标
  for (const p of pts) {
    // 投影参数 t（退化线段取 0）
    const P = toMeters(p, lat0, lng0)
    // 夹取到 [0, 1] 区间
    let t = len2 ? ((P.x - A0.x) * dx + (P.y - A0.y) * dy) / len2 : 0
    // 点到投影点的距离
    t = Math.max(0, Math.min(1, t))
    // 取最大值
    const d = Math.hypot(P.x - (A0.x + t * dx), P.y - (A0.y + t * dy))
    // 点循环结束
    if (d > max) max = d
  // 返回最大偏离
  }
  // maxExcursion 结束
  return max
}
