// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// routeClean.ts — 线路站点/轨迹清洗（异常点剔除、去重、回环检测、Douglas-Peucker 简化）
//   核心：cleanStops（主入口）、routeStats（质量统计）、simplify（轨迹简化）、shardOf（分片）
// ─────────────────────────────────────────────────────────────
// 地球平均半径（米）
const R = 6371e3;
// 角度转弧度的系数
const RAD = Math.PI / 180;
// 两点间球面距离（米），Haversine 公式
function haversine(a, b) {
  // 纬度差（弧度）
  const dLat = (b.lat - a.lat) * RAD;
  // 经度差（弧度）
  const dLng = (b.lng - a.lng) * RAD;
  // Haversine 中间量 h
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  // 由 h 反解中心角并乘半径得到米数
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
// 解析站点坐标：经纬度合法性 + 中国境内范围校验，返回 { s, lat, lng } 或 null
function parseStop(s) {
  // 空站点对象直接判无效
  if (!s)
    // 返回 null 表示不可用
    return null;
  // 纬度转数字（接口可能给字符串）
  const lat = parseFloat(s.latitude);
  // 经度转数字
  const lng = parseFloat(s.longitude);
  // 非有限数值（NaN / Infinity）判无效
  if (!isFinite(lat) || !isFinite(lng))
    // 返回 null
    return null;
  // 零坐标或超出中国范围（粗筛）判无效
  if (lat === 0 || lng === 0 || lat < 24 || lat > 54 || lng < 73 || lng > 135)
    // 返回 null
    return null;
  // 返回归一后的站点对象与数值坐标
  return {
    // 站点对象：坐标统一保留 6 位小数
    s: { ...s, latitude: +lat.toFixed(6), longitude: +lng.toFixed(6) },
    // 纬度数值
    lat,
    // 经度数值
    lng
  };
}
// 站点数组 → 经纬度点数组（过滤非法坐标）
function pointsOf(stops) {
  // 映射为 { lat, lng } 并剔除非法坐标
  return (stops || []).map((s) => ({ lat: parseFloat(s.latitude), lng: parseFloat(s.longitude) })).filter((p) => isFinite(p.lat) && isFinite(p.lng));
}
// 剔除离群点：相邻三点中 B 距 A/C 均远且 A/C 间距 < min(ab,bc)*ratio 时丢弃 B
function dropOutliers(list, far, ratio, report) {
  // 点数不足三点无法判断离群
  if (list.length < 3)
    // 原样返回
    return list;
  // 保留序列，以首点起始
  const keep = [list[0]];
  // 逐个检查中间点（首尾不参与）
  for (let i = 1; i + 1 < list.length; i++) {
    // 前一点
    const a = list[i - 1];
    // 当前待判定点
    const b = list[i];
    // 后一点
    const c = list[i + 1];
    // A→B 距离
    const ab = haversine(a, b);
    // B→C 距离
    const bc = haversine(b, c);
    // A→C 距离
    const ac = haversine(a, c);
    // 两端都远且首尾很近 → 判定 B 为离群尖刺
    if (ab > far && bc > far && ac < Math.min(ab, bc) * ratio) {
      // 统计剔除数量
      report.outliers++;
      // 跳过该点
      continue;
    }
    // 正常点保留
    keep.push(b);
  }
  // 末点始终保留
  keep.push(list[list.length - 1]);
  // 返回清洗后的序列
  return keep;
}
// 剔除 excursion 回环簇：A 距下一点 > far 且在 maxSpan 内能回到距 A < back 的点则整段跳过
function dropExcursionClusters(list, far, back, maxSpan, report) {
  // 点数不足三点无法形成回环
  if (list.length < 3)
    // 原样返回
    return list;
  // 输出序列
  const out = [];
  // 遍历游标
  let i = 0;
  // 逐点扫描
  while (i < list.length) {
    // 当前点先保留
    out.push(list[i]);
    // 已是最后一点，直接结束
    if (i + 1 >= list.length) {
      // 游标前进
      i++;
      // 继续下一轮（实际会退出）
      continue;
    }
    // 当前点作为回环起点
    const a = list[i];
    // 下一点就在附近 → 不是回环，继续
    if (haversine(a, list[i + 1]) <= far) {
      // 游标前进
      i++;
      // 继续扫描
      continue;
    }
    // 找到的回归点下标（-1 表示未找到）
    let j = -1;
    // 在 maxSpan 窗口内寻找回到起点附近的点
    for (let k = i + 2; k <= Math.min(i + maxSpan, list.length - 1); k++) {
      // 距离小于 back 视为已回到起点附近
      if (haversine(a, list[k]) < back) {
        // 记录回归点
        j = k;
        // 取最近的回归点
        break;
      }
    }
    // 找到有效回归点（至少跨过一个点）
    if (j > i + 1) {
      // 假设整段都是远离起点的（即纯回环）
      let allFar = true;
      // 检查回环区间内是否有点回到起点附近
      for (let k = i + 1; k < j; k++) {
        // 有点靠近起点说明不是纯回环
        if (haversine(a, list[k]) < back) {
          // 标记不是纯回环
          allFar = false;
          // 无需继续检查
          break;
        }
      }
      // 纯回环：整段丢弃
      if (allFar) {
        // 统计丢弃点数
        report.clusters += j - i - 1;
        // 直接跳到回归点
        i = j;
        // 继续扫描
        continue;
      }
    }
    // 非回环，游标前进
    i++;
  }
  // 返回清洗后的序列
  return out;
}
// 剔除重复走势：连续 minRun 个点与 minGap 后的段在 tol 内重合则删除重复段（最多 8 轮）
function dropDuplicateRuns(list, minRun, minGap, tol, report) {
  // 当前工作序列
  let cur = list;
  // 最多迭代 8 轮，防止无限循环
  for (let guard = 0; guard < 8; guard++) {
    // 当前长度
    const n = cur.length;
    // 找到的重复段（{ j: 起点下标, L: 长度 }）
    let found = null;
    // 扫描所有可能的重复起点
    for (let i = 0; i < n - minRun && !found; i++) {
      // 扫描与 i 相隔至少 minGap 的对照起点
      for (let j = i + minGap; j < n - minRun; j++) {
        // 当前连续重合长度
        let L = 0;
        // 逐点比较两段是否重合（容差 tol）
        while (j + L < n && i + L < j && haversine(cur[i + L], cur[j + L]) < tol)
          // 重合长度加一
          L++;
        // 达到最小重复长度即认定重复段
        if (L >= minRun) {
          // 记录重复段位置与长度
          found = { j, L };
          // 只需处理第一处
          break;
        }
      }
    }
    // 没找到重复段，或删完会不足两点则结束
    if (!found || cur.length - found.L < 2)
      // 退出多轮清理
      break;
    // 统计删除点数
    report.dupRuns += found.L;
    // 删除重复段：保留前半段 + 后半段剩余部分
    cur = cur.slice(0, found.j).concat(cur.slice(found.j + found.L));
  }
  // 返回清理后的序列
  return cur;
}
// 剔除首尾边缘异常点：首/末点距相邻两点均 > far 时移除
function dropEdgeOutliers(list, far, report) {
  // 点数不足三点无法判断边缘异常
  if (list.length < 3)
    // 原样返回
    return list;
  // 当前长度
  const n = list.length;
  // 末点距倒数第二、第三点都远 → 末点为异常
  if (haversine(list[n - 2], list[n - 1]) > far && haversine(list[n - 3], list[n - 1]) > far) {
    // 移除末点
    list.pop();
    // 统计边缘异常
    report.edge++;
  }
  // 首点距第二、第三点都远 → 首点为异常
  if (list.length >= 3 && haversine(list[0], list[1]) > far && haversine(list[0], list[2]) > far) {
    // 移除首点
    list.shift();
    // 统计边缘异常
    report.edge++;
  }
  // 返回清理后的序列
  return list;
}
// 旧版站点名去重：同名（含包含关系）且距离 < 限值时合并，优先保留 stopId 非 MD5 的记录
function dedupLegacyStops(list, report) {
  // 输出去重结果
  const out = [];
  // 统计对象（允许外部不传）
  const rep = report || {};
  // 站名归一：去掉方向括号与常见后缀，便于同名判断
  const norm = (s) => {
    // 转字符串并容错空值
    let v = String(s == null ? "" : s);
    // 括号内若是方向描述则整段去掉，否则保留
    v = v.replace(/[（(]([^)）]*)[)）]/g, (m, inner) => /(东行|西行|南行|北行|去|回|上行|下行|内环|外环|反向)/.test(inner) ? m : "");
    // 去掉空白与「公交场站台」等噪声字符
    return v.replace(/[\s公交场站台]/g, "").trim();
  };
  // 判断 stopId 是否为 MD5 形态（旧版脏数据特征）
  const isMd5 = (id) => /^[A-F0-9]{32}$/.test(String(id == null ? "" : id));
  // 站点坐标提取
  const xy = (s) => ({ lat: parseFloat(s.latitude), lng: parseFloat(s.longitude) });
  // 两条同名站点里挑更可信的一条
  const better = (a, b) => {
    // 分别判断 stopId 是否为 MD5
    const am = isMd5(a.stopId), bm = isMd5(b.stopId);
    // 只有一条是 MD5 时保留非 MD5 的那条
    if (am !== bm)
      // 非 MD5 优先
      return am ? a : b;
    // 都是同类时保留站名更长的（信息更完整）
    return String(a.stopName || "").length >= String(b.stopName || "").length ? a : b;
  };
  // 逐站处理
  for (const p of list) {
    // 输出序列末项
    const last = out[out.length - 1];
    // 两侧都有站名才比较
    if (last && p && p.stopName && last.stopName) {
      // 归一后的站名
      const na = norm(last.stopName), nb = norm(p.stopName);
      // 去掉「站 / 站台 / 公交站 / 站点」这类通用后缀后再比，避免把「黄金口」误判成「黄金口汽配城」
      const stripGeneric = (s) => String(s || '').replace(/(公交站|站点|站台|站)$/u, '');
      // 全等，或只差一个通用「站」后缀时才视为同名站（不再用互相包含，避免误删相邻的不同站）
      const sameName = !!na && !!nb && (na === nb || stripGeneric(na) === stripGeneric(nb));
      // 同名站进一步看距离
      if (sameName) {
        // 两站坐标
        const la = xy(last), lb = xy(p);
        // 站序号相同说明是同一站的两条记录
        const sameNo = p.stopNo != null && p.stopNo === last.stopNo;
        // 同序号放宽到 2km，否则只容忍 200m
        const limit = sameNo ? 2e3 : 200;
        // 距离在阈值内则合并
        if (isFinite(la.lat) && isFinite(lb.lat) && haversine(la, lb) < limit) {
          // 用更可信的一条替换末项
          out[out.length - 1] = better(last, p);
          // 统计合并次数
          rep.legacyDups = (rep.legacyDups || 0) + 1;
          // 当前站点已被合并，跳过追加
          continue;
        }
      }
    }
    // 非同站则正常追加
    out.push(p);
  }
  // 返回去重后的站点列表
  return out;
}
// 站点清洗主入口：解析→排序→去重→剔除异常/回环/边缘→旧版名合并，返回 { stops, report }
function cleanStops(raw, opts) {
  // 选项对象（容错空值）
  const o = opts || {};
  // 相邻点最小间距：小于该距离视为重复
  const minGap = o.minGap == null ? 5 : o.minGap;
  // 离群判定距离阈值
  const far = o.outlierFar == null ? 3e3 : o.outlierFar;
  // 离群判定的回缩比例
  const ratio = o.outlierRatio == null ? 0.5 : o.outlierRatio;
  // 清洗统计报告
  const report = { total: 0, invalid: 0, dups: 0, dupRuns: 0, outliers: 0, clusters: 0, edge: 0, reordered: false, maxJump: 0 };
  // 输入数组（容错非数组）
  const src = Array.isArray(raw) ? raw : [];
  // 记录原始站点总数
  report.total = src.length;
  // 有效站点中间列表
  let list = [];
  // 逐个解析站点
  for (const s of src) {
    // 解析并校验坐标
    const p = parseStop(s);
    // 有效则加入列表
    if (p)
      // 收集有效站点
      list.push(p);
    else
      // 统计无效站点
      report.invalid++;
  }
  // 按站序号重排（默认开启，且点数足够）
  if (o.sortByNo !== false && list.length > 2) {
    // 提取全部站序号
    const nos = list.map((x) => Number(x.s.stopNo));
    // 全部为有限数值且存在乱序时才重排
    if (nos.every((n) => isFinite(n)) && nos.some((n, i) => i > 0 && n < nos[i - 1])) {
      // 按站序号排序的下标序列
      const order = list.map((_, i) => i).sort((a, b) => nos[a] - nos[b]);
      // 按新顺序重排站点
      list = order.map((i) => list[i]);
      // 标记已重排
      report.reordered = true;
    }
  }
  // 相邻重复点去除结果
  const dedup = [];
  // 逐点去除与上一点过近的重复
  for (const p of list) {
    // 上一个保留的点
    const last = dedup[dedup.length - 1];
    // 距离小于最小间距视为重复
    if (last && haversine(last, p) < minGap) {
      // 统计重复
      report.dups++;
      // 跳过该点
      continue;
    }
    // 保留该点
    dedup.push(p);
  }
  // 用去重结果替换工作列表
  list = dedup;
  // 先删重复走势（连续重合段）
  list = dropDuplicateRuns(list, 3, 5, 30, report);
  // 第一轮离群点剔除
  list = dropOutliers(list, far, ratio, report);
  // 第二轮离群点剔除（前一轮删除后可能产生新的尖刺）
  list = dropOutliers(list, far, ratio, report);
  // 剔除远距离回环簇
  list = dropExcursionClusters(list, 5e3, 2e3, 6, report);
  // 第三轮离群点剔除
  list = dropOutliers(list, far, ratio, report);
  // 剔除首尾边缘异常点
  list = dropEdgeOutliers(list, 15e3, report);
  // 统计最大相邻跳距
  for (let i = 0; i + 1 < list.length; i++) {
    // 相邻两点距离
    const d = haversine(list[i], list[i + 1]);
    // 刷新最大跳距
    if (d > report.maxJump)
      // 记录更大的跳距
      report.maxJump = d;
  }
  // 最大跳距取整
  report.maxJump = Math.round(report.maxJump);
  // 最后做旧版同名站合并，输出站点对象数组
  const finalStops = dedupLegacyStops(list.map((p) => p.s), report);
  // 返回清洗后的站点与统计
  return { stops: finalStops, report };
}
// 轨迹质量统计：跳点/超大跳/回环/重复对/折返/离群/重复，供清洗前后对比
function routeStats(pts) {
  // 统计结果容器
  const out = { points: (pts || []).length, jumps: 0, huge: 0, foldbacks: 0, dupPairs: 0, backs: 0, outliers: 0, dups: 0, maxJump: 0 };
  // 过滤非法坐标后的点序列
  const P = (pts || []).filter((p) => isFinite(p.lat) && isFinite(p.lng));
  // 统计相隔 5 点以上但距离很近的重复点对
  for (let i = 0; i < P.length; i++) {
    // 与后续点比较
    for (let j = i + 5; j < P.length; j++)
      // 距离小于 30m 视为重复对
      if (haversine(P[i], P[j]) < 30)
        // 计数加一
        out.dupPairs++;
  }
  // 逐段统计跳距
  for (let i = 0; i + 1 < P.length; i++) {
    // 相邻点距离
    const d = haversine(P[i], P[i + 1]);
    // 刷新最大跳距
    if (d > out.maxJump)
      // 记录更大的跳距
      out.maxJump = d;
    // 超过 1.5km 记为跳点
    if (d > 1500)
      // 跳点计数
      out.jumps++;
    // 超过 10km 记为超大跳
    if (d > 1e4)
      // 超大跳计数
      out.huge++;
    // 小于 5m 记为重复点
    if (d < 5)
      // 重复计数
      out.dups++;
  }
  // 检测回环 / 折返：先跳很远再在几步内回来
  for (let i = 0; i + 1 < P.length; i++) {
    // 正常段（不超过 5km）跳过
    if (haversine(P[i], P[i + 1]) <= 5e3)
      // 继续下一段
      continue;
    // 在后续 6 个点内寻找回归点
    for (let k = i + 2; k <= Math.min(i + 6, P.length - 1); k++) {
      // 回到 2km 内即判为回环
      if (haversine(P[i], P[k]) < 2e3) {
        // 回环计数
        out.foldbacks++;
        // 每段只计一次
        break;
      }
    }
  }
  // 逐三点检测离群与折返角
  for (let i = 0; i + 2 < P.length; i++) {
    // 三点坐标
    const a = P[i], b = P[i + 1], c = P[i + 2];
    // 三段距离
    const ab = haversine(a, b), bc = haversine(b, c), ac = haversine(a, c);
    // 两端都远且首尾很近 → 离群尖刺
    if (ab > 3e3 && bc > 3e3 && ac < Math.min(ab, bc) * 0.5)
      // 离群计数
      out.outliers++;
    // 两段都够长时才判断折返角
    if (ab >= 150 && bc >= 150) {
      // 经度方向按纬度余弦压缩，得到平面向量
      const k = Math.cos(b.lat * RAD);
      // 前一向量（B - A）
      const v1 = [(b.lng - a.lng) * k, b.lat - a.lat];
      // 后一向量（C - B）
      const v2 = [(c.lng - b.lng) * k, c.lat - b.lat];
      // 两向量夹角余弦（长度为零时给 1 避免除零）
      const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1]) || 1);
      // 夹角超过 120 度视为折返
      if (Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI > 120)
        // 折返计数
        out.backs++;
    }
  }
  // 最大跳距取整
  out.maxJump = Math.round(out.maxJump);
  // 返回统计结果
  return out;
}
// Douglas-Peucker 轨迹简化：保留垂距 > tol 的关键点，压缩存储
function simplify(pts, tol) {
  // 点数不足三点无需简化
  if (!pts || pts.length < 3)
    // 返回副本（避免调用方修改原数组）
    return pts ? pts.slice() : [];
  // 点到线段的垂距（以经纬度平面近似）
  const perp = (p, a, b) => {
    // 线段经度增量
    const dx = b.lng - a.lng, dy = b.lat - a.lat;
    // 线段长度平方
    const len2 = dx * dx + dy * dy;
    // 退化线段按点到点距离处理
    if (!len2)
      // 返回点距
      return Math.hypot(p.lng - a.lng, p.lat - a.lat);
    // 投影参数
    let t = ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / len2;
    // 夹到段内
    t = Math.max(0, Math.min(1, t));
    // 返回点到投影点的距离
    return Math.hypot(p.lng - (a.lng + t * dx), p.lat - (a.lat + t * dy));
  };
  // 关键点标记（1 表示保留）
  const keep = new Uint8Array(pts.length);
  // 首点必留
  keep[0] = 1;
  // 末点必留
  keep[pts.length - 1] = 1;
  // 待处理区间栈（用显式栈避免递归爆栈）
  const stack = [[0, pts.length - 1]];
  // 逐区间细分
  while (stack.length) {
    // 取出一个区间
    const [s, e] = stack.pop();
    // 区间内最大垂距
    let maxD = 0, idx = -1;
    // 找区间内离弦最远的点
    for (let i = s + 1; i < e; i++) {
      // 该点到弦的垂距
      const d = perp(pts[i], pts[s], pts[e]);
      // 刷新最大值
      if (d > maxD) {
        // 记录最大垂距
        maxD = d;
        // 记录最远点下标
        idx = i;
      }
    }
    // 超过容差则保留该点并继续细分两侧
    if (idx !== -1 && maxD > tol) {
      // 标记为关键点
      keep[idx] = 1;
      // 左右两段继续处理
      stack.push([s, idx], [idx, e]);
    }
  }
  // 只保留标记为关键的点
  return pts.filter((_, i) => keep[i]);
}
// 线路号 → 分片编号（FNV-1a 哈希 % 64，补零到 2 位），用于静态资产分片加载
function shardOf(no) {
  // 线路号归一为去空格字符串
  const s = String(no == null ? "" : no).trim();
  // FNV-1a 32 位初始偏移量
  let h = 2166136261;
  // 逐字符累乘哈希
  for (let i = 0; i < s.length; i++) {
    // 异或当前字符码
    h ^= s.charCodeAt(i);
    // 乘以 FNV 质数（32 位截断）
    h = Math.imul(h, 16777619);
  }
  // 取无符号值对 64 取模，补零成 JTNN 形式（全站分片统一「大写缩写+两位数字」）
  return "JT" + String((h >>> 0) % 64).padStart(2, "0");
}
// 经纬度点数组 → 扁平数值数组 [lng,lat,lng,lat,...]（6 位小数），用于 JSON 紧凑存储
function toFlat(pts) {
  // 扁平结果
  const out = [];
  // 逐点写入
  for (const p of pts || []) {
    // 纬度（兼容 latitude 字段）
    const lat = p.lat != null ? p.lat : p.latitude;
    // 经度（兼容 longitude 字段）
    const lng = p.lng != null ? p.lng : p.longitude;
    // 非法坐标跳过
    if (!isFinite(lat) || !isFinite(lng))
      // 不写入
      continue;
    // 按「经度在前」写入，保留 6 位小数并转数字
    out.push(+Number(lng).toFixed(6), +Number(lat).toFixed(6));
  }
  // 返回扁平数组
  return out;
}
// 扁平数值数组 → 经纬度站点数组（与 toFlat 互逆）
function fromFlat(flat) {
  // 还原结果
  const out = [];
  // 每两个数一组（经度 + 纬度）
  for (let i = 0; i + 1 < (flat || []).length; i += 2) {
    // 取经度与纬度
    const lng = Number(flat[i]), lat = Number(flat[i + 1]);
    // 非法坐标跳过
    if (!isFinite(lat) || !isFinite(lng))
      // 不写入
      continue;
    // 还原为站点结构
    out.push({ latitude: lat, longitude: lng });
  }
  // 返回站点数组
  return out;
}
// 对外导出清洗、统计与简化 API
export {
  // 站点清洗主入口
  cleanStops,
  // 旧版同名站合并
  dedupLegacyStops,
  // 扁平数组 → 站点
  fromFlat,
  // 球面距离
  haversine,
  // 站点 → 点数组
  pointsOf,
  // 轨迹质量统计
  routeStats,
  // 线路号 → 分片名
  shardOf,
  // Douglas-Peucker 简化
  simplify,
  // 站点 → 扁平数组
  toFlat
};
