// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// osrm.ts — 坐标系转换 + OSRM 道路路线规划 + 路径质量评估
//   核心：GCJ02↔WGS84、Haversine、OSRM 调用（含中点分段/合理性校验）、路径加密
// ─────────────────────────────────────────────────────────────
// 圆周率别名，便于公式书写
const PI = Math.PI;
// 地球平均半径（米）
const R = 6371e3;
// 免 Key 的公共 OSRM 路由服务（driving profile）
const OSRM_BASE = "https://router.project-osrm.org/route/v1/driving";
// 单次 OSRM 请求超时
const TIMEOUT_MS = 1e4;
// 长段阈值：超过该距离的站间段才调用 OSRM 贴路
const LONG_SEG_THRESHOLD = 1200;
// 单段 OSRM 可接受的最大距离，超过则插入中点分两段
const MAX_SINGLE_SEGMENT = 2e3;
// 路线长度合理性上限：路径长 / 直线长 超过该比值视为绕路异常
const SANE_RATIO = 4;
// 路径加密的最大点间距（米）
const DENSIFY_MAX_DIST = 50;
// GCJ02（火星坐标）→ WGS84：迭代 3 次反向纠偏
function gcj02ToWgs84(gcjLat, gcjLng) {
  // 以 GCJ 坐标作为迭代初值
  let wLat = gcjLat;
  // 经度迭代初值
  let wLng = gcjLng;
  // 3 轮迭代足以收敛到米级
  for (let i = 0; i < 3; i++) {
    // 把当前估计值正向加密
    const g = wgs84ToGcj02(wLat, wLng);
    // 按误差修正纬度估计
    wLat += gcjLat - g.lat;
    // 按误差修正经度估计
    wLng += gcjLng - g.lng;
  }
  // 返回反解出的 WGS-84 坐标
  return { lat: wLat, lng: wLng };
}
// WGS84 → GCJ02（火星坐标）：中国境内才加偏，境外直接返回
function wgs84ToGcj02(lat, lng) {
  // 克拉索夫斯基椭球长半轴
  const a = 6378245;
  // 椭球第一偏心率平方
  const ee = 0.006693421622965943;
  // 境外坐标（粗略中国范围外）不做偏移
  if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) {
    // 原样返回原始坐标
    return { lat, lng };
  }
  // 以 (105, 35) 为参考点算纬度偏移
  let dLat = transformLat(lng - 105, lat - 35);
  // 算经度偏移
  let dLon = transformLng(lng - 105, lat - 35);
  // 纬度转弧度
  const radLat = lat / 180 * PI;
  // 中间量：sin(纬度)
  let magic = Math.sin(radLat);
  // 中间量：椭球修正系数
  magic = 1 - ee * magic * magic;
  // 中间量：修正系数开方
  const sqrtMagic = Math.sqrt(magic);
  // 纬度偏移换算为角度单位
  dLat = dLat * 180 / (a * (1 - ee) / (sqrtMagic * magic) * PI);
  // 经度偏移换算为角度单位
  dLon = dLon * 180 / (a / sqrtMagic / Math.cos(radLat) * PI);
  // 返回加密后的 GCJ-02 坐标
  return { lat: lat + dLat, lng: lng + dLon };
}
// GCJ02 纬度偏移量计算（国测局算法辅助函数）
function transformLat(x, y) {
  // 多项式基底项
  let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  // 叠加多频正弦修正项
  ret += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
  // 叠加高频正弦修正项
  ret += (20 * Math.sin(y * PI) + 40 * Math.sin(y / 3 * PI)) * 2 / 3;
  // 叠加长周期正弦修正项
  ret += (160 * Math.sin(y / 12 * PI) + 320 * Math.sin(y * PI / 30)) * 2 / 3;
  // 返回纬度偏移量
  return ret;
}
// GCJ02 经度偏移量计算（国测局算法辅助函数）
function transformLng(x, y) {
  // 多项式基底项
  let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  // 叠加多频正弦修正项
  ret += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
  // 叠加低频正弦修正项
  ret += (20 * Math.sin(x * PI) + 40 * Math.sin(x / 3 * PI)) * 2 / 3;
  // 叠加长周期正弦修正项
  ret += (150 * Math.sin(x / 12 * PI) + 300 * Math.sin(x / 30 * PI)) * 2 / 3;
  // 返回经度偏移量
  return ret;
}
// 两点间球面距离（米），Haversine 公式
function haversine(a, b) {
  // 纬度差（弧度）
  const dLat = (b.lat - a.lat) * PI / 180;
  // 经度差（弧度）
  const dLon = (b.lng - a.lng) * PI / 180;
  // 纬度差的半角正弦
  const sinDlat = Math.sin(dLat / 2);
  // 经度差的半角正弦
  const sinDlon = Math.sin(dLon / 2);
  // 中心角（弧度）
  const c = 2 * Math.asin(Math.sqrt(sinDlat ** 2 + Math.cos(a.lat * PI / 180) * Math.cos(b.lat * PI / 180) * sinDlon ** 2));
  // 中心角 × 半径得到米数
  return R * c;
}
// 点到线段的垂直距离（米），用于路线简化/异常检测
function perpDistToSegment(pts, A, B) {
  // 线段的经度增量
  const dx = B.lng - A.lng;
  // 线段的纬度增量
  const dy = B.lat - A.lat;
  // 线段长度平方
  const len2 = dx * dx + dy * dy;
  // 退化线段（起终点重合）按点到点距离处理
  if (len2 === 0) {
    // 纬度 1 度约 111km，用勾股近似换算米
    return Math.hypot(pts.lat - A.lat, pts.lng - A.lng) * 111e3;
  }
  // 点积求投影参数
  let t = ((pts.lng - A.lng) * dx + (pts.lat - A.lat) * dy) / len2;
  // 参数夹在段内，避免投影落到延长线
  t = Math.max(0, Math.min(1, t));
  // 投影点坐标
  const proj = { lat: A.lat + t * dy, lng: A.lng + t * dx };
  // 点与投影点的距离（近似换算为米）
  return Math.hypot(pts.lat - proj.lat, pts.lng - proj.lng) * 111e3;
}
// 调用 OSRM 路由接口（driving profile），返回 GeoJSON 坐标数组，失败返回 null
async function callOsrm(waypoints) {
  // 途经点拼成「lng,lat;lng,lat」格式，保留 6 位小数
  const coordPath = waypoints.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
  // 请求完整几何 + GeoJSON 格式
  const url = `${OSRM_BASE}/${coordPath}?overview=full&geometries=geojson`;
  // 网络异常 / 超时 / 结构异常都统一按失败处理
  try {
    // 带超时的请求
    const resp = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    // 非 2xx 视为失败
    if (!resp.ok)
      // 抛错进入 catch
      throw new Error(`HTTP ${resp.status}`);
    // 解析响应体
    const json = await resp.json();
    // 没有路线结果
    if (!json.routes?.length)
      // 返回 null 让调用方走回退
      return null;
    // 返回第一条路线的坐标序列
    return json.routes[0].geometry.coordinates;
  } catch {
    // 任何异常都返回 null，不向上抛
    return null;
  }
}
// 长距离 OSRM 调用：先试经中点的三段路线，不合理则拆为两段独立调用
async function callOsrmWithMidpoint(a, b) {
  // 起终点中点
  const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
  // 先试「起点 → 中点 → 终点」一条完整路线
  const viaResult = await callOsrm([a, mid, b]);
  // 有结果时做绕路合理性校验
  if (viaResult && viaResult.length >= 2) {
    // 该路线总长度
    const viaLen = computePathLength(viaResult);
    // 起终点直线距离
    const straightLen = haversine(a, b);
    // 未超出合理绕行倍数则直接采用
    if (viaLen <= straightLen * SANE_RATIO)
      // 返回这条完整路线
      return viaResult;
  }
  // 不合理则拆成两段分别请求
  const segA = await callOsrm([a, mid]);
  // 后半段：中点 → 终点
  const segB = await callOsrm([mid, b]);
  // 任一段失败则整体失败
  if (!segA || !segB)
    // 返回 null 让上层回退直连
    return null;
  // 合并结果，从前半段开始
  const merged = [...segA];
  // 后半段有内容才需要拼接
  if (segB.length > 0) {
    // 前半段末点
    const lastA = segA[segA.length - 1];
    // 后半段首点
    const firstB = segB[0];
    // 首尾不重合：直接全部追加
    if (!(Math.abs(lastA[0] - firstB[0]) < 1e-6 && Math.abs(lastA[1] - firstB[1]) < 1e-6)) {
      // 追加整段
      merged.push(...segB);
    } else {
      // 首尾重合：跳过重复的首点
      merged.push(...segB.slice(1));
    }
  }
  // 至少两个点才算有效路径
  return merged.length >= 2 ? merged : null;
}
// 计算坐标序列的总路径长度（米），逐段 Haversine 累加
function computePathLength(coords) {
  // 长度累加器
  let len = 0;
  // 逐段累加（GeoJSON 坐标是 [lng, lat] 顺序）
  for (let i = 1; i < coords.length; i++) {
    // 前一点与当前点的球面距离
    len += haversine({ lat: coords[i - 1][1], lng: coords[i - 1][0] }, { lat: coords[i][1], lng: coords[i][0] });
  }
  // 返回总长度
  return len;
}
// 主入口：站点列表 → 道路路线坐标 + 统计（GCJ02→WGS84，分段 OSRM，加密，质量评分）
async function fetchRoadRoute(stops, cacheKey = "") {
  // 站点不足两个无法规划路线
  if (!stops || stops.length < 2)
    // 返回空结果
    return { points: [], stats: {} };
  // 站点坐标 GCJ-02 → WGS-84（OSRM 只吃 WGS-84）
  const wgsStops = stops.map((s) => {
    // 纬度归一为数字（接口可能给字符串）
    const lat = typeof s.latitude === "number" ? s.latitude : parseFloat(s.latitude);
    // 经度归一为数字
    const lng = typeof s.longitude === "number" ? s.longitude : parseFloat(s.longitude);
    // 坐标非法则该站不参与
    if (isNaN(lat) || isNaN(lng))
      // 标记为无效，后续过滤掉
      return null;
    // 转为 WGS-84 坐标
    return gcj02ToWgs84(lat, lng);
  }).filter((p) => p !== null);
  // 有效站点不足两个同样无法规划
  if (wgsStops.length < 2)
    // 返回空结果
    return { points: [], stats: {} };
  // 最终路径点集合
  const allPts = [];
  // 采集统计（供报告 / 调试使用）
  const stats = {
    // 有效站点数
    totalStops: wgsStops.length,
    // 站间段数
    segmentCount: wgsStops.length - 1,
    // 触发 OSRM 的段数
    osrmCalled: 0,
    // OSRM 成功的段数
    osrmSuccess: 0,
    // OSRM 失败的段数
    osrmFailed: 0,
    // 回退直连的段数
    fallbackUsed: 0,
    // 短段直接连线的段数
    directConnected: 0,
    // 插入中点的段数
    midInsertions: 0,
    // 路径总长度
    totalPathLen: 0,
    // 站间直线总长度
    totalStraightLen: 0
  };
  // 逐段处理站间路径
  for (let i = 0; i < wgsStops.length - 1; i++) {
    // 段起点
    const A = wgsStops[i];
    // 段终点
    const B = wgsStops[i + 1];
    // 两点直线距离
    const dist = haversine(A, B);
    // 累加直线长度
    stats.totalStraightLen += dist;
    // 路径上最后一个点（用于去重）
    const prevPt = allPts[allPts.length - 1];
    // 起点与上一点不重合才追加，避免重复点
    if (!prevPt || !(Math.abs(prevPt.lat - A.lat) < 1e-8 && Math.abs(prevPt.lng - A.lng) < 1e-8)) {
      // 追加段起点
      allPts.push(A);
    }
    // 短段不值得调 OSRM，直接直连
    if (dist <= LONG_SEG_THRESHOLD) {
      // 统计直连段
      stats.directConnected++;
      // 直接追加终点
      allPts.push(B);
    } else {
      // 统计 OSRM 调用
      stats.osrmCalled++;
      // OSRM 返回的坐标序列（失败为 null）
      let pts = null;
      // 单段可处理范围内直接请求
      if (dist <= MAX_SINGLE_SEGMENT) {
        // 起终点两点请求
        pts = await callOsrm([A, B]);
      } else {
        // 超长段插入中点分两次请求
        stats.midInsertions++;
        // 经中点的分段请求
        pts = await callOsrmWithMidpoint(A, B);
      }
      // 拿到有效路径
      if (pts && pts.length >= 2) {
        // 路径上最后一个点（去重用）
        const lastAllPt2 = allPts[allPts.length - 1];
        // 默认从第 0 个点开始追加
        let startIdx = 0;
        // 与已有末点重合时跳过首点
        if (lastAllPt2 && Math.abs(lastAllPt2.lat - pts[0][1]) < 1e-8 && Math.abs(lastAllPt2.lng - pts[0][0]) < 1e-8) {
          // 跳过重复首点
          startIdx = 1;
        }
        // 逐个追加 OSRM 点（GeoJSON 是 [lng, lat]）
        for (let k = startIdx; k < pts.length; k++) {
          // 转成 { lat, lng } 结构
          allPts.push({ lat: pts[k][1], lng: pts[k][0] });
        }
        // 统计成功段
        stats.osrmSuccess++;
      } else {
        // 统计失败段
        stats.osrmFailed++;
        // 记录回退
        stats.fallbackUsed++;
        // 回退为站点直连
        allPts.push(B);
      }
    }
  }
  // 最后一个站点（确保终点落在站点上）
  const lastStop = wgsStops[wgsStops.length - 1];
  // 路径当前末点
  const lastAllPt = allPts[allPts.length - 1];
  // 末点与终点站不重合时补上终点
  if (!lastAllPt || !(Math.abs(lastAllPt.lat - lastStop.lat) < 1e-8 && Math.abs(lastAllPt.lng - lastStop.lng) < 1e-8)) {
    // 追加终点站
    allPts.push(lastStop);
  }
  // 加密路径，保证绘制平滑
  const densePts = densifyRoute(allPts, DENSIFY_MAX_DIST);
  // 记录加密前点数
  stats.densified = allPts.length;
  // 记录加密后点数
  stats.densifiedOut = densePts.length;
  // 累加实际路径长度（加密前逐段统计，避免插值误差）
  for (let i = 1; i < allPts.length; i++) {
    // 逐段累加
    stats.totalPathLen += haversine(allPts[i - 1], allPts[i]);
  }
  // 返回加密后的路径与统计
  return { points: densePts, stats };
}
// 路径加密：相邻点间距 > maxDist 时线性插值，保证绘制平滑
function densifyRoute(pts, maxDist) {
  // 点数不足无需加密
  if (pts.length < 2)
    // 原样返回
    return pts;
  // 输出序列，以首点起始
  const out = [pts[0]];
  // 逐点处理
  for (let i = 1; i < pts.length; i++) {
    // 输出序列的末点
    const prev = out[out.length - 1];
    // 待追加的点
    const curr = pts[i];
    // 两点距离
    const dist = haversine(prev, curr);
    // 距离在阈值内直接追加
    if (dist <= maxDist) {
      // 追加原点
      out.push(curr);
    } else {
      // 按距离切分，至少两段
      const nSegs = Math.max(2, Math.ceil(dist / maxDist));
      // 每段的纬度增量
      const dLat = (curr.lat - prev.lat) / nSegs;
      // 每段的经度增量
      const dLon = (curr.lng - prev.lng) / nSegs;
      // 插入中间插值点（不含首尾）
      for (let j = 1; j < nSegs; j++) {
        // 线性插值点
        out.push({ lat: prev.lat + dLat * j, lng: prev.lng + dLon * j });
      }
      // 追加原始终点
      out.push(curr);
    }
  }
  // 返回加密后的序列
  return out;
}
// 路径质量评分（0-10）：基于节点密度，用于判断路线是否足够精细
function routeQualityScore(points) {
  // 点数不足无评分意义
  if (points.length < 2)
    // 返回 0 分
    return 0;
  // 路径长度累加器
  let pathLen = 0;
  // 逐段累加长度（当前实现仅用于兼容，评分只依赖点数）
  for (let i = 1; i < points.length; i++) {
    // 累加相邻点距离
    pathLen += haversine(points[i - 1], points[i]);
  }
  // 路径节点数
  const nodeCount = points.length;
  // 密度得分：每 50 个点记 1 分，上限 10 分
  const densityScore = Math.min(10, nodeCount / 50);
  // 四舍五入取整
  return Math.round(densityScore);
}
// 对外导出坐标系、OSRM 与路径工具
export {
  // 站点 → 道路路线
  fetchRoadRoute,
  // GCJ-02 → WGS-84
  gcj02ToWgs84,
  // 球面距离
  haversine,
  // 点到线段距离
  perpDistToSegment,
  // 路径质量评分
  routeQualityScore,
  // WGS-84 → GCJ-02
  wgs84ToGcj02
};
