// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// routeClean.ts — 线路站点/轨迹清洗（异常点剔除、去重、回环检测、Douglas-Peucker 简化）
//   核心：cleanStops（主入口）、routeStats（质量统计）、simplify（轨迹简化）、shardOf（分片）
// ─────────────────────────────────────────────────────────────
const R = 6371e3;
const RAD = Math.PI / 180;
// 两点间球面距离（米），Haversine 公式
function haversine(a, b) {
  const dLat = (b.lat - a.lat) * RAD;
  const dLng = (b.lng - a.lng) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
// 解析站点坐标：经纬度合法性 + 中国境内范围校验，返回 { s, lat, lng } 或 null
function parseStop(s) {
  if (!s)
    return null;
  const lat = parseFloat(s.latitude);
  const lng = parseFloat(s.longitude);
  if (!isFinite(lat) || !isFinite(lng))
    return null;
  if (lat === 0 || lng === 0 || lat < 24 || lat > 54 || lng < 73 || lng > 135)
    return null;
  return {
    s: { ...s, latitude: +lat.toFixed(6), longitude: +lng.toFixed(6) },
    lat,
    lng
  };
}
// 站点数组 → 经纬度点数组（过滤非法坐标）
function pointsOf(stops) {
  return (stops || []).map((s) => ({ lat: parseFloat(s.latitude), lng: parseFloat(s.longitude) })).filter((p) => isFinite(p.lat) && isFinite(p.lng));
}
// 剔除离群点：相邻三点中 B 距 A/C 均远且 A/C 间距 < min(ab,bc)*ratio 时丢弃 B
function dropOutliers(list, far, ratio, report) {
  if (list.length < 3)
    return list;
  const keep = [list[0]];
  for (let i = 1; i + 1 < list.length; i++) {
    const a = list[i - 1];
    const b = list[i];
    const c = list[i + 1];
    const ab = haversine(a, b);
    const bc = haversine(b, c);
    const ac = haversine(a, c);
    if (ab > far && bc > far && ac < Math.min(ab, bc) * ratio) {
      report.outliers++;
      continue;
    }
    keep.push(b);
  }
  keep.push(list[list.length - 1]);
  return keep;
}
// 剔除 excursion 回环簇：A 距下一点 > far 且在 maxSpan 内能回到距 A < back 的点则整段跳过
function dropExcursionClusters(list, far, back, maxSpan, report) {
  if (list.length < 3)
    return list;
  const out = [];
  let i = 0;
  while (i < list.length) {
    out.push(list[i]);
    if (i + 1 >= list.length) {
      i++;
      continue;
    }
    const a = list[i];
    if (haversine(a, list[i + 1]) <= far) {
      i++;
      continue;
    }
    let j = -1;
    for (let k = i + 2; k <= Math.min(i + maxSpan, list.length - 1); k++) {
      if (haversine(a, list[k]) < back) {
        j = k;
        break;
      }
    }
    if (j > i + 1) {
      let allFar = true;
      for (let k = i + 1; k < j; k++) {
        if (haversine(a, list[k]) < back) {
          allFar = false;
          break;
        }
      }
      if (allFar) {
        report.clusters += j - i - 1;
        i = j;
        continue;
      }
    }
    i++;
  }
  return out;
}
// 剔除重复走势：连续 minRun 个点与 minGap 后的段在 tol 内重合则删除重复段（最多 8 轮）
function dropDuplicateRuns(list, minRun, minGap, tol, report) {
  let cur = list;
  for (let guard = 0; guard < 8; guard++) {
    const n = cur.length;
    let found = null;
    for (let i = 0; i < n - minRun && !found; i++) {
      for (let j = i + minGap; j < n - minRun; j++) {
        let L = 0;
        while (j + L < n && i + L < j && haversine(cur[i + L], cur[j + L]) < tol)
          L++;
        if (L >= minRun) {
          found = { j, L };
          break;
        }
      }
    }
    if (!found || cur.length - found.L < 2)
      break;
    report.dupRuns += found.L;
    cur = cur.slice(0, found.j).concat(cur.slice(found.j + found.L));
  }
  return cur;
}
// 剔除首尾边缘异常点：首/末点距相邻两点均 > far 时移除
function dropEdgeOutliers(list, far, report) {
  if (list.length < 3)
    return list;
  const n = list.length;
  if (haversine(list[n - 2], list[n - 1]) > far && haversine(list[n - 3], list[n - 1]) > far) {
    list.pop();
    report.edge++;
  }
  if (list.length >= 3 && haversine(list[0], list[1]) > far && haversine(list[0], list[2]) > far) {
    list.shift();
    report.edge++;
  }
  return list;
}
// 旧版站点名去重：同名（含包含关系）且距离 < 限值时合并，优先保留 stopId 非 MD5 的记录
function dedupLegacyStops(list, report) {
  const out = [];
  const rep = report || {};
  const norm = (s) => {
    let v = String(s == null ? "" : s);
    v = v.replace(/[（(]([^)）]*)[)）]/g, (m, inner) => /(东行|西行|南行|北行|去|回|上行|下行|内环|外环|反向)/.test(inner) ? m : "");
    return v.replace(/[\s公交场站台]/g, "").trim();
  };
  const isMd5 = (id) => /^[A-F0-9]{32}$/.test(String(id == null ? "" : id));
  const xy = (s) => ({ lat: parseFloat(s.latitude), lng: parseFloat(s.longitude) });
  const better = (a, b) => {
    const am = isMd5(a.stopId), bm = isMd5(b.stopId);
    if (am !== bm)
      return am ? a : b;
    return String(a.stopName || "").length >= String(b.stopName || "").length ? a : b;
  };
  for (const p of list) {
    const last = out[out.length - 1];
    if (last && p && p.stopName && last.stopName) {
      const na = norm(last.stopName), nb = norm(p.stopName);
      const sameName = na && nb && (na === nb || na.includes(nb) || nb.includes(na));
      if (sameName) {
        const la = xy(last), lb = xy(p);
        const sameNo = p.stopNo != null && p.stopNo === last.stopNo;
        const limit = sameNo ? 2e3 : 200;
        if (isFinite(la.lat) && isFinite(lb.lat) && haversine(la, lb) < limit) {
          out[out.length - 1] = better(last, p);
          rep.legacyDups = (rep.legacyDups || 0) + 1;
          continue;
        }
      }
    }
    out.push(p);
  }
  return out;
}
// 站点清洗主入口：解析→排序→去重→剔除异常/回环/边缘→旧版名合并，返回 { stops, report }
function cleanStops(raw, opts) {
  const o = opts || {};
  const minGap = o.minGap == null ? 5 : o.minGap;
  const far = o.outlierFar == null ? 3e3 : o.outlierFar;
  const ratio = o.outlierRatio == null ? 0.5 : o.outlierRatio;
  const report = { total: 0, invalid: 0, dups: 0, dupRuns: 0, outliers: 0, clusters: 0, edge: 0, reordered: false, maxJump: 0 };
  const src = Array.isArray(raw) ? raw : [];
  report.total = src.length;
  let list = [];
  for (const s of src) {
    const p = parseStop(s);
    if (p)
      list.push(p);
    else
      report.invalid++;
  }
  if (o.sortByNo !== false && list.length > 2) {
    const nos = list.map((x) => Number(x.s.stopNo));
    if (nos.every((n) => isFinite(n)) && nos.some((n, i) => i > 0 && n < nos[i - 1])) {
      const order = list.map((_, i) => i).sort((a, b) => nos[a] - nos[b]);
      list = order.map((i) => list[i]);
      report.reordered = true;
    }
  }
  const dedup = [];
  for (const p of list) {
    const last = dedup[dedup.length - 1];
    if (last && haversine(last, p) < minGap) {
      report.dups++;
      continue;
    }
    dedup.push(p);
  }
  list = dedup;
  list = dropDuplicateRuns(list, 3, 5, 30, report);
  list = dropOutliers(list, far, ratio, report);
  list = dropOutliers(list, far, ratio, report);
  list = dropExcursionClusters(list, 5e3, 2e3, 6, report);
  list = dropOutliers(list, far, ratio, report);
  list = dropEdgeOutliers(list, 15e3, report);
  for (let i = 0; i + 1 < list.length; i++) {
    const d = haversine(list[i], list[i + 1]);
    if (d > report.maxJump)
      report.maxJump = d;
  }
  report.maxJump = Math.round(report.maxJump);
  const finalStops = dedupLegacyStops(list.map((p) => p.s), report);
  return { stops: finalStops, report };
}
// 轨迹质量统计：跳点/超大跳/回环/重复对/折返/离群/重复，供清洗前后对比
function routeStats(pts) {
  const out = { points: (pts || []).length, jumps: 0, huge: 0, foldbacks: 0, dupPairs: 0, backs: 0, outliers: 0, dups: 0, maxJump: 0 };
  const P = (pts || []).filter((p) => isFinite(p.lat) && isFinite(p.lng));
  for (let i = 0; i < P.length; i++) {
    for (let j = i + 5; j < P.length; j++)
      if (haversine(P[i], P[j]) < 30)
        out.dupPairs++;
  }
  for (let i = 0; i + 1 < P.length; i++) {
    const d = haversine(P[i], P[i + 1]);
    if (d > out.maxJump)
      out.maxJump = d;
    if (d > 1500)
      out.jumps++;
    if (d > 1e4)
      out.huge++;
    if (d < 5)
      out.dups++;
  }
  for (let i = 0; i + 1 < P.length; i++) {
    if (haversine(P[i], P[i + 1]) <= 5e3)
      continue;
    for (let k = i + 2; k <= Math.min(i + 6, P.length - 1); k++) {
      if (haversine(P[i], P[k]) < 2e3) {
        out.foldbacks++;
        break;
      }
    }
  }
  for (let i = 0; i + 2 < P.length; i++) {
    const a = P[i], b = P[i + 1], c = P[i + 2];
    const ab = haversine(a, b), bc = haversine(b, c), ac = haversine(a, c);
    if (ab > 3e3 && bc > 3e3 && ac < Math.min(ab, bc) * 0.5)
      out.outliers++;
    if (ab >= 150 && bc >= 150) {
      const k = Math.cos(b.lat * RAD);
      const v1 = [(b.lng - a.lng) * k, b.lat - a.lat];
      const v2 = [(c.lng - b.lng) * k, c.lat - b.lat];
      const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1]) || 1);
      if (Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI > 120)
        out.backs++;
    }
  }
  out.maxJump = Math.round(out.maxJump);
  return out;
}
// Douglas-Peucker 轨迹简化：保留垂距 > tol 的关键点，压缩存储
function simplify(pts, tol) {
  if (!pts || pts.length < 3)
    return pts ? pts.slice() : [];
  const perp = (p, a, b) => {
    const dx = b.lng - a.lng, dy = b.lat - a.lat;
    const len2 = dx * dx + dy * dy;
    if (!len2)
      return Math.hypot(p.lng - a.lng, p.lat - a.lat);
    let t = ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.lng - (a.lng + t * dx), p.lat - (a.lat + t * dy));
  };
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let maxD = 0, idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = perp(pts[i], pts[s], pts[e]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx !== -1 && maxD > tol) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
// 线路号 → 分片编号（FNV-1a 哈希 % 64，补零到 2 位），用于静态资产分片加载
function shardOf(no) {
  const s = String(no == null ? "" : no).trim();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return "b" + String((h >>> 0) % 64).padStart(2, "0");
}
// 经纬度点数组 → 扁平数值数组 [lng,lat,lng,lat,...]（6 位小数），用于 JSON 紧凑存储
function toFlat(pts) {
  const out = [];
  for (const p of pts || []) {
    const lat = p.lat != null ? p.lat : p.latitude;
    const lng = p.lng != null ? p.lng : p.longitude;
    if (!isFinite(lat) || !isFinite(lng))
      continue;
    out.push(+Number(lng).toFixed(6), +Number(lat).toFixed(6));
  }
  return out;
}
// 扁平数值数组 → 经纬度站点数组（与 toFlat 互逆）
function fromFlat(flat) {
  const out = [];
  for (let i = 0; i + 1 < (flat || []).length; i += 2) {
    const lng = Number(flat[i]), lat = Number(flat[i + 1]);
    if (!isFinite(lat) || !isFinite(lng))
      continue;
    out.push({ latitude: lat, longitude: lng });
  }
  return out;
}
export {
  cleanStops,
  dedupLegacyStops,
  fromFlat,
  haversine,
  pointsOf,
  routeStats,
  shardOf,
  simplify,
  toFlat
};
