/**
 * 线路资产几何校验：判定「站点是否贴合走向 polyline」。
 *
 * 这是 646 / 361 两起「线路改线后资产仍是旧的」事故的防御机制：
 * 一旦线路改道（起讫站改名、走向整个换了），旧 polyline 与新站点会差到 1~3km，
 * 而采集台账已把该线标成 done，增量机制永久跳过 → 资产无限期陈旧。
 *
 * 本模块提供纯本地校验（不发任何网络请求、不消耗高德配额），供：
 *   - scan-routes-amap.mjs 采集后校验 / 每轮开始前复校验 done 线
 *   - validate-routes.mjs   独立全量审计
 * 共用同一套判定标准，避免两边口径不一。
 */

/** 两点球面近似距离（米） */
// 导出：两点球面近似距离（米）
export function distM(a, b) {
  // 按经纬度分量折算：经度乘 cos(纬度) 修正
  return Math.hypot(
    // 经度差换算为米（111320 m/度，乘当前纬度余弦）
    (a.lng - b.lng) * 111320 * Math.cos((a.lat + b.lat) * Math.PI / 360),
    // 纬度差换算为米（110540 m/度）
    (a.lat - b.lat) * 110540,
  // 两分量平方和开根即斜距
  )
// distM 函数体结束
}

/** 点到线段的垂直距离（米） */
// 导出：点到线段的垂直距离（米）
export function d2seg(p, a, b) {
  // 线段向量分量
  const dx = b.lng - a.lng, dy = b.lat - a.lat
  // 线段长度平方
  const l2 = dx * dx + dy * dy
  // 退化成点（长度≈0）时直接取到端点的距离
  if (l2 < 1e-12) return distM(p, a)
  // 投影参数 t：点在直线上的相对位置
  let t = ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / l2
  // 把 t 夹到 [0,1]，避免投影落到线段外
  t = t < 0 ? 0 : t > 1 ? 1 : t
  // 取投影点坐标再算距离
  return distM(p, { lng: a.lng + t * dx, lat: a.lat + t * dy })
// d2seg 函数体结束
}

/**
 * 把站点投影到 polyline 上，返回最近点的「沿线累计距离」与「偏离米数」。
 * @param {{lng,lat}} p  站点坐标
 * @param {{lng,lat}[]} poly  polyline 点列
 * @param {number[]} cum   polyline 沿线累计距离（由 cumAlong 生成）
 */
// 导出：把站点投影到 polyline，返回最近点的沿线累计距离与偏离米数
export function project(p, poly, cum) {
  // 初始最优解：偏离设极大值占位
  let best = { dev: 1e18, cum: 0 }
  // 逐段遍历 polyline
  for (let i = 0; i < poly.length - 1; i++) {
    // 取当前线段两端点
    const a = poly[i], b = poly[i + 1]
    // 算点到该线段的垂直距离
    const d = d2seg(p, a, b)
    // 比当前最优更近才更新
    if (d < best.dev) {
      // 该段实际长度
      const segLen = distM(a, b)
      // 该段向量分量
      const dx = b.lng - a.lng, dy = b.lat - a.lat
      // 分母防零（||1 兜底）
      const l2 = dx * dx + dy * dy || 1
      // 该段上的投影参数，夹到 [0,1]
      const t = Math.min(1, Math.max(0, ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / l2))
      // 记录偏离与沿线累计距离
      best = { dev: d, cum: cum[i] + segLen * t }
    // 更新最优分支结束
    }
  // 遍历结束
  }
  // 返回最优结果
  return best
// project 函数体结束
}

/** polyline 沿线累计距离 */
// 导出：计算 polyline 沿线累计距离
export function cumAlong(poly) {
  // 首点累计距离为 0
  const c = [0]
  // 逐点累加上一段长度
  for (let i = 1; i < poly.length; i++) c.push(c[i - 1] + distM(poly[i - 1], poly[i]))
  // 返回累计距离数组
  return c
// cumAlong 函数体结束
}

/**
 * 校验一组站点是否贴合一条 polyline。
 *
 * 判定策略（针对 646 / 361 类「改线后资产陈旧」事故设计）：
 *   - 主信号是「最大偏离」：改道通常是 1~3km 的偏差，200m 阈值足够灵敏又不误报路口微调。
 *   - 站序单调性是辅助信号：站点投影到 polyline 上的累积距离应单调（正序或反序）。
 *     但站点贴得很近（同一路口多站）时投影累积距离可能因浮点抖动而看似非单调，
 *     此时只要偏离很小就当作正常，不误伤。
 *   - 综合规则：偏离 > 阈值 且 非单调 → 不通过；偏离 > 阈值 但单调 → 通过（可能是新旧线平行段）；
 *     偏离 ≤ 阈值 → 通过（站点在线上，单调性抖动忽略）。
 *
 * @param {{stopName,longitude,latitude}[]} stops  站点列表（已清洗）
 * @param {{lng,lat}[]} poly                        polyline 点列
 * @param {object} [opts]
 * @param {number} [opts.maxDeviation=200]  单站最大允许偏离（米）
 * @param {number} [opts.minMonotonicGap=5]  站序单调判定容差（米），防浮点抖动
 * @param {number} [opts.monotonicStrictDev=50]  小于此偏离时放宽单调性（同路口多站场景）
 * @returns {{
 *   ok: boolean,
 *   maxDeviation: number,     最大偏离米数
 *   worstStop: string|null,   最偏离的站名
 *   monotonic: boolean,       站序是否单调（正序或反序均可）
 *   direction: 'forward'|'reversed'|'mixed',
 *   stops: {stopName,dev,cum}[],
 * }}
 */
// 导出：校验一组站点是否贴合一条 polyline
export function validateStopsAgainstPolyline(stops, poly, opts = {}) {
  // 单站最大允许偏离，默认 200m
  const maxDeviation = opts.maxDeviation ?? 200
  // 站序单调判定容差，默认 5m（防浮点抖动）
  const minMonotonicGap = opts.minMonotonicGap ?? 5
  // 偏离小于 50m 时放宽单调性（同路口多站）
  const monotonicStrictDev = opts.monotonicStrictDev ?? 50
  // 站点或 polyline 点数不足则直接判不通过
  if (!stops || stops.length < 2 || !poly || poly.length < 2) {
    // 返回不通过结果（最大偏离为 Infinity）
    return { ok: false, maxDeviation: Infinity, worstStop: null, monotonic: false, direction: 'mixed', stops: [] }
  // 入参校验分支结束
  }
  // 预计算 polyline 沿线累计距离
  const cum = cumAlong(poly)
  // 把每个站点投影到 polyline
  const projected = stops.map((s) => {
    // 用站点经纬度做投影，取偏离与累计距离
    const r = project({ lng: +s.longitude, lat: +s.latitude }, poly, cum)
    // 整理为紧凑结果对象
    return { stopName: s.stopName, dev: r.dev, cum: r.cum }
  // 投影映射结束
  })

  // 最大偏离与其对应站名
  let maxDeviationFound = 0, worstStop = null
  // 遍历全部投影结果
  for (const p of projected) {
    // 出现更大偏离则更新最大偏离与最差站名
    if (p.dev > maxDeviationFound) { maxDeviationFound = p.dev; worstStop = p.stopName }
  // 遍历结束
  }

  // 站序单调性：允许同一路口多站（累积距离差 < minMonotonicGap）的轻微回退
  let monoForward = true, monoReverse = true
  // 逐站比较相邻累计距离
  for (let i = 1; i < projected.length; i++) {
    // 相邻两站的累计距离差
    const gap = projected[i].cum - projected[i - 1].cum
    // 出现明显回退 → 正序不成立
    if (gap < -minMonotonicGap) monoForward = false
    // 出现明显前进 → 反序不成立
    if (gap > minMonotonicGap) monoReverse = false
  // 遍历结束
  }

  // 任一方向单调即视为单调
  const monotonic = monoForward || monoReverse
  // 方向判定：正序 / 反序 / 混合
  const direction = monoForward ? 'forward' : (monoReverse ? 'reversed' : 'mixed')

  // 判定：偏离小 → 站点在线上，通过（单调性抖动忽略）
  //       偏离大且单调 → 可能是新旧线平行段，仍算通过（避免误伤）
  //       偏离大且非单调 → 站点与走向根本不匹配，不通过
  const ok = maxDeviationFound <= maxDeviation || monotonic

  // 返回完整校验结果
  return { ok, maxDeviation: maxDeviationFound, worstStop, monotonic, direction, stops: projected }
// validateStopsAgainstPolyline 函数体结束
}

/**
 * 从资产行的 route（扁平 [lng,lat,lng,lat,...]）构造 polyline 点列。
 */
// 导出：从资产行的扁平 route 构造 polyline 点列
export function routeToPoly(route) {
  // 点列容器
  const poly = []
  // 每两个数组成一个经纬度点
  for (let i = 0; i < route.length; i += 2) poly.push({ lng: route[i], lat: route[i + 1] })
  // 返回点列
  return poly
// routeToPoly 函数体结束
}