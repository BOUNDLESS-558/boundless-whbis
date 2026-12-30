// @ts-nocheck — 纯 JS 语义（无类型标注）：与现有 utils 保持一致
// ─────────────────────────────────────────────────────────────
// mobile/index.ts — 移动端专用工具合集（合并自 lineData / cityNet / stopLines / scrollMemo）
//   统一导出：线路站点装配、全市线网、换乘线路匹配、滚动位置记忆。
// ─────────────────────────────────────────────────────────────
import { loadLineAsset, assetDir } from "../lineIndex";
import { dedupLegacyStops, fromFlat, cleanStops } from "../routeClean";
import { boundlessFetch, decryptBusId, palmFetchRealtime, palmLineNameOf, palmFetchRealtimeFallback } from "../api";
import { ensureOrgIds } from "../busId.ts";
import { annotateArrival } from "../busArrival";
import { findLine, foreignLineOf, allLines } from "../lineIndex";
import { companyKeyOfNo, companyOf } from "../companies";
import { loadCityNet } from "../cityBus.ts";
import { distance } from "../geo";
import { assetUrl } from "../asset";
import { buildLineCode } from "../../config";

// ─────────────────────────────────────────────────────────────
// mobile/lineData.ts — 移动端线路数据装配（站点 / 走向 / 实时车辆）
//   复用既有 utils（lineAsset / routeClean / api / busArrival / lineIndex），
//   不复制业务逻辑，仅为移动端组件提供一次性的数据加载封装。
// ─────────────────────────────────────────────────────────────
// 导入线路静态资产加载器（分片 JSON，走浏览器缓存）// 导入站点清洗工具（去旧站、扁平坐标转对象、官方站点清洗）// 导入上游 api 入口（统一协议 / 官方接口 / 掌上公交兜底）// 导入到站/离站事件标注（全站唯一口径）// 导入线路库索引（查找线路台账 / 空查询）// 导入公司号段判定（非集团线路走掌上公交）// 导入线路编码拼装（{cityCode}-{线路号}-{方向}）
// GPS 时间 14 位字符串 → HH:MM:SS
function formatGpsTime(t) {
  // 非法或长度不符时返回占位
  if (!t || String(t).length !== 14) return "--";
  // 截取时分秒并插入冒号
  return `${String(t).slice(8, 10)}:${String(t).slice(10, 12)}:${String(t).slice(12, 14)}`;
}

// 判定线路是否非集团线（蔡城 / 木兰 / 汉奇 / 新洲 / 协力等）
function isForeignLine(lineNo, lineName) {
  // 展示名优先（部分线路不带前缀，需查台账）
  const no = lineName || lineNo;
  // 台账命中或号段不是 JT 即视为非集团
  return !!foreignLineOf(no) || companyKeyOfNo(no) !== "JT";
}

// 空的双向数据结构
function emptyDirs() {
  // 每个方向一个空数组
  return { 0: [], 1: [] };
}

// 加载指定线路的双方向站点、走向几何与线路基础信息
async function loadLineStops(lineNo) {
  // 结果骨架：站点 / 走向 / 基础信息（开班、末班、票价、起讫站）
  const out = {
    stopsByDir: emptyDirs(),
    routeByDir: emptyDirs(),
    baseByDir: { 0: null, 1: null },
  };
  // 线路号归一为去空格字符串
  const key = String(lineNo == null ? "" : lineNo).trim();
  // 空线路号直接返回空骨架
  if (!key) return out;
  // 尝试从静态分片资产加载（一次 HTTP 同时拿站点与走向）
  let asset = null;
  // 加载失败时静默回退到 /line 链路
  try {
    asset = await loadLineAsset(key);
  } catch (e) {
    asset = null;
  }
  // 资产命中：按方向写入站点、走向与 base
  if (asset) {
    // 遍历上下行两个方向
    for (const d of [0, 1]) {
      // 取当前方向的资产行
      const row = assetDir(asset, d);
      // 基础信息（起讫站 / 首末班 / 票价）存在即写入
      if (row && row.base) out.baseByDir[d] = row.base;
      // 站点不足两站则跳过该方向
      if (!row || !Array.isArray(row.stops) || row.stops.length < 2) continue;
      // 剔除改线前的旧站残留
      out.stopsByDir[d] = dedupLegacyStops(row.stops);
      // 走向几何为扁平 [lng,lat,...] 数组，转成对象数组
      const flat = Array.isArray(row.route) && row.route.length >= 4 ? row.route : null;
      // 有有效走向时写入
      if (flat) {
        // 扁平坐标 → {lat,lng}
        const geo = fromFlat(flat);
        // 写入走向几何
        if (geo.length > 1) out.routeByDir[d] = geo;
      }
    }
  }
  // 资产未覆盖的方向：非集团线路不走武汉公交官方 /line，直接留空
  const foreign = isForeignLine(key, key);
  // 需要回退的方向列表
  const missing = foreign ? [] : [0, 1].filter((d) => !(out.stopsByDir[d] && out.stopsByDir[d].length));
  // 逐方向回退请求 /line 接口
  for (const d of missing) {
    // 单方向失败不影响另一方向
    try {
      // 用统一协议入口拉线路基础信息
      const res = await boundlessFetch("line", { lineCode: buildLineCode(key, d) });
      // 业务失败时抛出
      if (!res.ok) throw new Error(res.error || "line failed");
      // 官方返回的站点列表先清洗再落盘
      const data = res.data || {};
      // 清洗站点序列（过滤非法坐标 / 排序 / 去重 / 去折返）
      out.stopsByDir[d] = cleanStops(data.stopDetailList || []).stops;
      // 若资产没有 base，用 /line 响应里的同名字段补齐
      if (!out.baseByDir[d]) {
        // 组装兜底 base（字段缺失则留空）
        out.baseByDir[d] = {
          startStop: data.startStop || "",
          endStop: data.endStop || "",
          earlyHour: data.earlyHour || "",
          lastHour: data.lastHour || "",
          price: data.price || "",
        };
      }
    } catch (e) {
      // 请求失败该方向保持空数组（空态提示兜底）
      out.stopsByDir[d] = [];
    }
  }
  // 返回装配结果
  return out;
}

// 拉取单个方向的在线车辆（官方接口 → 掌上公交兜底）
async function fetchDirLive(lineNo, lineName, dir) {
  // 是否非集团线（统一走掌上公交）
  const foreign = isForeignLine(lineNo, lineName);
  // 非集团线直接查掌上公交
  if (foreign) {
    // 掌上公交查询需要完整线路名（含后缀）
    const info = findLine(lineNo) || findLine(lineName);
    // 组合查询用线路名
    const palmName = palmLineNameOf(lineNo || lineName, info);
    // 调用掌上公交实时车辆
    try {
      return await palmFetchRealtime(palmName, dir, lineNo);
    } catch (e) {
      // 失败返回空数组
      return [];
    }
  }
  // 集团线优先请求官方实时接口
  try {
    // 统一协议入口的 detail-data
    const res = await boundlessFetch("detail-data", { lineId: buildLineCode(lineNo, dir) });
    // 业务失败抛错进入降级
    if (!res.ok) throw new Error(res.error || "live failed");
    // 标注到站 / 离站事件（跨轮状态表）
    const list = annotateArrival((res.data && res.data.lineBusDtoList) || [], lineNo, dir);
    // 归一化后的车辆数组
    const out = [];
    // 逐辆解析坐标与编号
    list.forEach((b) => {
      // 纬度
      const lat = parseFloat(b.latitude);
      // 经度
      const lng = parseFloat(b.longitude);
      // 非法坐标丢弃
      if (isNaN(lat) || isNaN(lng)) return;
      // 还原加密车辆自编号
      const orgId = decryptBusId(b.busId);
      // 组装移动端统一车辆对象
      out.push({
        dir,
        busId: b.busId,
        busNo: b.busNo,
        orgId: orgId || "",
        gpsSpeed: b.gpsSpeed,
        arrived: b.arrived,
        arrivalEvent: b.arrivalEvent,
        gpsTime: b.gpsTime,
        time: formatGpsTime(b.gpsTime),
        lat,
        lng,
      });
    });
    // 官方有车直接返回
    if (out.length) {
      // 乱码/缺失的自编号重试补齐后再返回
      await ensureOrgIds(out);
      return out;
    }
  } catch (e) {
    // 官方异常：继续走掌上公交兜底
  }
  // 官方无车或失败 → 掌上公交兜底
  try {
    // 取台账行供解析掌上公交线路名
    const info = findLine(lineNo) || findLine(lineName);
    // 掌上公交回退查询
    return await palmFetchRealtimeFallback(lineNo, info, dir, lineNo);
  } catch (e) {
    // 两条链路都失败返回空
    return [];
  }
}

// 同时拉取上下行两个方向的实时车辆
async function fetchLiveVehicles(lineNo, lineName) {
  // 空线路号直接返回空结构
  if (!lineNo) return emptyDirs();
  // 并发拉取两个方向，单方向失败不影响另一个
  const [up, down] = await Promise.all([
    fetchDirLive(lineNo, lineName, 0),
    fetchDirLive(lineNo, lineName, 1),
  ]);
  // 汇总返回
  return { 0: up || [], 1: down || [] };
}

// ─────────────────────────────────────────────────────────────
// mobile/cityNet.ts — 移动端全市线网底图
//   复用 cityBus 的 loadCityNet（全量线路走向），按移动端预算裁剪并预投影，
//   输出可直接喂给 Canvas 的墨卡托折线，避免每帧做经纬度换算。
// ─────────────────────────────────────────────────────────────
// 经度 → 墨卡托归一化 x
function mercX(lng) {
  return (Number(lng) * Math.PI) / 180
}

// 纬度 → 墨卡托归一化 y
function mercY(lat) {
  return Math.log(Math.tan(Math.PI / 4 + (Number(lat) * Math.PI) / 360))
}

// 最多绘制的方向数 / 点数（移动端解码与逐帧批绘的预算）
const MAX_PATHS = 420
const MAX_POINTS = 16000
// 单条方向最多保留的点数
const MAX_PTS_PER_DIR = 48

// 加载并裁剪全市线网；失败返回空路径，调用方按无底图降级
async function loadMobileCityNet() {
  let net = null
  try {
    net = await loadCityNet()
  } catch (e) {
    net = null
  }
  if (!net || !Array.isArray(net.dirs)) return { paths: [], bbox: null }
  // 站点多的主干线优先（视觉权重高）
  const dirs = net.dirs.filter((d) => d && d.n >= 2).sort((a, b) => b.n - a.n).slice(0, MAX_PATHS)
  const paths = []
  let budget = MAX_POINTS
  for (const d of dirs) {
    if (budget <= 0) break
    // parts 是分段索引对，缺失时整条为一个段
    const parts = Array.isArray(d.parts) && d.parts.length ? d.parts : [[0, d.n - 1]]
    for (const seg of parts) {
      if (!seg) continue
      const from = seg[0]
      const to = seg[1]
      if (to - from < 1 || budget <= 0) continue
      const step = Math.max(1, Math.ceil((to - from + 1) / MAX_PTS_PER_DIR))
      const us = []
      const vs = []
      for (let i = from; i <= to; i += step) {
        const lng = Number(d.p[i * 2])
        const lat = Number(d.p[i * 2 + 1])
        if (!isFinite(lng) || !isFinite(lat)) continue
        us.push(mercX(lng))
        vs.push(mercY(lat))
      }
      if (us.length < 2) continue
      paths.push({ dir: Number(d.dir) ? 1 : 0, u: new Float64Array(us), v: new Float64Array(vs) })
      budget -= us.length
    }
  }
  return { paths, bbox: net.bbox || null }
}

// ─────────────────────────────────────────────────────────────
// mobile/stopLines.ts — 站点可换乘公交线路匹配
//   与桌面端 LineMap.computeStopLines 同一口径：全市线网坐标里逐方向
//   做包围盒快速排除 + 80m 距离精判，再用线路库补起讫站与运营公司。
// ─────────────────────────────────────────────────────────────
// 查指定站点（经纬度）有哪些其它公交线路途经；curNo 为当前线路号（标记 cur）
async function fetchStopTransferLines(lat, lng, curNo) {
  const out = []
  const la = Number(lat)
  const ln = Number(lng)
  if (!isFinite(la) || !isFinite(ln)) return out
  let net = null
  try {
    net = await loadCityNet()
  } catch (e) {
    net = null
  }
  if (!net || !Array.isArray(net.dirs)) return out
  // ≈ 180m 的快速排除带，先把绝大多数方向挡掉再精算
  const M = 0.0016
  const seen = new Map()
  for (const d of net.dirs) {
    if (seen.has(d.no)) continue
    const bb = d.bb
    if (!bb || ln < bb[0] - M || ln > bb[2] + M || la < bb[1] - M || la > bb[3] + M) continue
    const p = d.p
    for (let i = 0; i + 1 < p.length; i += 2) {
      if (Math.abs(p[i] - ln) > M || Math.abs(p[i + 1] - la) > M) continue
      if (distance(la, ln, p[i + 1], p[i]) <= 80) {
        seen.set(d.no, { no: d.no, code: d.code })
        break
      }
    }
  }
  const lib = new Map(allLines().map((l) => [String(l.no), l]))
  const cur = String(curNo || "").trim()
  seen.forEach((d) => {
    const l = lib.get(String(d.no)) || {}
    // 已停运线路不展示：无在运车辆，走向也只是历史档案
    if (l.status === "停运") return
    let org = ""
    let orgTag = null
    try {
      const company = companyOf(l)
      org = company && company.label ? String(company.label) : ""
      // 与 PC 端换乘卡一致：集团解析成「金色圆圈序号 + 简称」，非集团给 logo + 公司名
      const cMatch = org.match(/公交集团[·・]?([一二三四五六七八九])营运公司/)
      const cnToArabic = { "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 }
      if (cMatch) {
        orgTag = { no: cnToArabic[cMatch[1]], short: cMatch[1] + "公司", isForeign: false, logo: "" }
      } else if (company && company.key !== "JT") {
        orgTag = {
          no: "?",
          short: org,
          isForeign: true,
          logo: company.logo ? assetUrl(company.logo) : "",
        }
      }
    } catch (e) {
      org = ""
    }
    out.push({
      no: d.no,
      code: d.code,
      start: l.start || "",
      end: l.end || "",
      order: l.order != null ? l.order : 999999,
      cur: String(d.no) === cur,
      org,
      orgTag,
    })
  })
  out.sort((a, b) => a.order - b.order || (a.cur ? -1 : 1))
  return out
}

// ─────────────────────────────────────────────────────────────
// mobile/scrollMemo.ts — 页面 / 面板滚动位置记忆
//   给滚动容器绑定后：进入时恢复上次 scrollTop，滚动时防抖写入本机存储。
// ─────────────────────────────────────────────────────────────
function bindScrollMemo(el, key) {
  if (!el || typeof el.addEventListener !== 'function') return () => {}
  // 1) 进入时恢复
  try {
    const saved = Number(uni.getStorageSync(key) || 0)
    if (isFinite(saved) && saved > 0) {
      // 等一帧，避免列表还没渲染出来时 scrollTop 被重置
      setTimeout(() => { try { el.scrollTop = saved } catch (e) { /* 忽略 */ } }, 80)
    }
  } catch (e) { /* 忽略 */ }
  // 2) 滚动时防抖保存
  let timer = null
  const onScroll = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      try { uni.setStorageSync(key, String(Math.round(el.scrollTop || 0))) } catch (e) { /* 忽略 */ }
    }, 200)
  }
  el.addEventListener('scroll', onScroll, { passive: true })
  return () => {
    clearTimeout(timer)
    try { el.removeEventListener('scroll', onScroll) } catch (e) { /* 忽略 */ }
  }
}

// 取组件的真实 DOM 节点（兼容 uni-app 的 $el 包装）
function elOf(ref) {
  if (!ref) return null
  return ref.$el || ref
}

export {
  formatGpsTime,
  isForeignLine,
  loadLineStops,
  fetchLiveVehicles,
  loadMobileCityNet,
  fetchStopTransferLines,
  bindScrollMemo,
  elOf,
}
