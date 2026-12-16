// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// speedRank.ts — 车速排行（全市/按线路），含营运公司名与走向文本
// ─────────────────────────────────────────────────────────────
// 按线路号在索引中查线路记录（取起终点站）
import { findLine } from "./lineIndex";
// 中文序号（第 N 公司的 N）
const CN_ORG = ["", "\u7B2C\u4E00", "\u7B2C\u4E8C", "\u7B2C\u4E09", "\u7B2C\u56DB", "\u7B2C\u4E94", "\u7B2C\u516D", "\u7B2C\u4E03", "\u7B2C\u516B", "\u7B2C\u4E5D"];
// 根据车辆 orgId 首位数字映射到「武汉公交集团第N公司」中文名
function orgCompanyOf(b) {
  // 取 orgId 首位字符（代表营运公司编号）
  const d = String(b && b.orgId || "").charAt(0);
  // 1~9 映射为集团第 N 公司，其余标记未知
  return d >= "1" && d <= "9" ? `\u6B66\u6C49\u516C\u4EA4\u96C6\u56E2${CN_ORG[Number(d)]}\u516C\u53F8` : "\u672A\u77E5\u516C\u53F8";
}
// 线路走向缓存：按 no|dir 缓存 { from, to, text, known }，dir=1 时起终点互换
const ROUTE_CACHE = /* @__PURE__ */ new Map();
// 取线路走向（起终点），带缓存与下行反转
function routeOf(no, dir) {
  // 缓存键：线路号 + 方向
  const key = `${no}|${dir}`;
  // 命中缓存直接返回，避免重复查索引
  if (ROUTE_CACHE.has(key))
    // 返回已缓存的走向对象
    return ROUTE_CACHE.get(key);
  // 在线路索引中查该线路
  const l = findLine(no);
  // 起点站（缺省空串）
  let from = l && l.start || "";
  // 终点站（缺省空串）
  let to = l && l.end || "";
  // 下行（方向 1）起终点互换
  if (Number(dir) === 1) {
    // 暂存原起点
    const t = from;
    // 起点改为原终点
    from = to;
    // 终点改为原起点
    to = t;
  }
  // 组装走向对象
  const r = {
    // 起点站名
    from,
    // 终点站名
    to,
    // 展示文本：起 → 终，缺一侧时只显示已有的一侧
    text: from && to ? `${from} \u2192 ${to}` : from || to || "",
    // 起终点都拿到才算走向已知
    known: !!(from && to)
  };
  // 写入缓存，后续同线路方向直接命中
  ROUTE_CACHE.set(key, r);
  // 返回走向
  return r;
}
// 榜单容量可选档位
const RANK_LIMITS = [10, 20, 50];
// 榜单默认容量
const DEFAULT_RANK_LIMIT = 20;
// 超速（漂移）判定阈值：km/h
const DRIFT_SPEED = 80;
// 全市车速排行：按 gpsSpeed 降序，同速按时间/车号稳定排序，返回前 limit 条
function rankBySpeed(buses, limit = DEFAULT_RANK_LIMIT) {
  // 容错非数组入参
  const list = Array.isArray(buses) ? buses : [];
  // 归一榜单容量到合法档位
  const n = RANK_LIMITS.includes(Number(limit)) ? Number(limit) : DEFAULT_RANK_LIMIT;
  // 已计入的车辆 id，用于跨线路去重
  const seen = /* @__PURE__ */ new Set();
  // 收集「车辆 + 车速」对
  const scored = [];
  // 逐车筛选
  list.forEach((b) => {
    // 无车辆 id 或已出现过则跳过
    if (!b || !b.busId || seen.has(b.busId))
      // 不参与排名
      return;
    // 车速优先取 gpsSpeed，兼容旧字段 speed
    const speed = Number(b.gpsSpeed != null ? b.gpsSpeed : b.speed);
    // 非法或负数车速不计入
    if (!isFinite(speed) || speed < 0)
      // 跳过脏数据
      return;
    // 标记该车已计入
    seen.add(b.busId);
    // 收集有效条目
    scored.push({ bus: b, speed });
  });
  // 排序：车速降序 → 时间降序 → 车号升序（保证结果稳定）
  scored.sort((a, b) => {
    // 车速不同时按车速降序
    if (b.speed !== a.speed)
      // 快的在前
      return b.speed - a.speed;
    // 时间字符串比较（ISO 格式可直接字典序）
    const ta = String(a.bus.time || "");
    // 对比方时间
    const tb = String(b.bus.time || "");
    // 时间不同时新时间在前
    if (ta !== tb)
      // 较晚的排前
      return tb > ta ? 1 : -1;
    // 最后按车号兜底排序，避免顺序抖动
    return String(a.bus.busId) < String(b.bus.busId) ? -1 : 1;
  });
  // 截取前 n 条并展开为展示行
  const rows = scored.slice(0, n).map((x, i) => {
    // 该条目对应的车辆
    const b = x.bus;
    // 该车所属线路的走向
    const rt = routeOf(b.no, b.dir);
    // 组装榜单行
    return {
      // 名次从 1 开始
      rank: i + 1,
      // 车速（km/h）
      speed: x.speed,
      // 原始车辆对象，供详情窗使用
      bus: b,
      // 线路号
      no: b.no,
      // 线路展示名
      lineName: b.lineName || "",
      // 方向 0 上行 / 1 下行
      dir: b.dir,
      // 公司 + 自编号
      orgId: b.orgId || "",
      // 车辆 MD5 标识
      busId: b.busId,
      // GPS 时间
      time: b.time || "",
      // 到站快照状态
      arrived: b.arrived,
      // 纬度
      lat: b.lat,
      // 经度
      lng: b.lng,
      // 车速分档（0~N），非数字时归 0
      band: typeof b.band === "number" ? b.band : 0,
      // 是否超过超速阈值
      drift: x.speed > DRIFT_SPEED,
      // 所属营运公司（与车辆详情窗同一口径）
      company: orgCompanyOf(b),
      // 走向：起点站开往终点站（下行已反转）
      from: rt.from,
      // 终点站
      to: rt.to,
      // 走向展示文本，未知时回退线路名
      routeText: rt.known ? rt.text : b.lineName || "\u8D70\u5411\u672A\u77E5",
      // 走向是否已知
      routeKnown: rt.known
    };
  });
  // 返回榜单行与汇总指标
  return {
    // 榜单行
    rows,
    // 参与排名的车辆总数
    total: scored.length,
    // 超速车辆数
    driftCount: scored.filter((x) => x.speed > DRIFT_SPEED).length,
    // 是否有数据
    hasData: scored.length > 0
  };
}
// 指定线路车速排行：按 no/lineName/code 段匹配线路号，其余同 rankBySpeed
function rankByLine(buses, lineNo, limit = DEFAULT_RANK_LIMIT) {
  // 归一榜单容量到合法档位
  const n = RANK_LIMITS.includes(Number(limit)) ? Number(limit) : DEFAULT_RANK_LIMIT;
  // 查询线路号去空格
  const raw = String(lineNo == null ? "" : lineNo).trim();
  // 归一化比较键：去「路」后缀 + 转大写
  const norm = (v) => String(v == null ? "" : v).trim().replace(/路$/, "").toUpperCase();
  // 目标比较键
  const want = norm(raw);
  // 线路号为空时返回空榜单
  if (!want)
    // 空结果，附带原始线路号
    return { rows: [], total: 0, driftCount: 0, hasData: false, lineNo: raw, lineTotal: 0 };
  // 已计入的车辆 id
  const seen = /* @__PURE__ */ new Set();
  // 收集「车辆 + 车速」对
  const scored = [];
  // 逐车筛选（容错非数组）
  (Array.isArray(buses) ? buses : []).forEach((b) => {
    // 无车辆 id 或重复则跳过
    if (!b || !b.busId || seen.has(b.busId))
      // 不参与排名
      return;
    // 线路编码第二段即线路号（{cityCode}-{线路号}-{方向}）
    const codeSeg = String(b.code || "").split("-")[1];
    // 三种字段任一命中目标线路号即算本线车辆
    const hit = [b.no, b.lineName, codeSeg].some((v) => norm(v) === want);
    // 非本线车辆跳过
    if (!hit)
      // 不参与排名
      return;
    // 车速优先取 gpsSpeed，兼容旧字段
    const speed = Number(b.gpsSpeed != null ? b.gpsSpeed : b.speed);
    // 非法车速不计入
    if (!isFinite(speed) || speed < 0)
      // 跳过脏数据
      return;
    // 标记已计入
    seen.add(b.busId);
    // 收集有效条目
    scored.push({ bus: b, speed });
  });
  // 排序规则与全市榜一致：车速 → 时间 → 车号
  scored.sort((a, b) => {
    // 车速不同按降序
    if (b.speed !== a.speed)
      // 快的在前
      return b.speed - a.speed;
    // 对比方时间
    const ta = String(a.bus.time || "");
    // 当前方时间
    const tb = String(b.bus.time || "");
    // 时间不同按新到旧
    if (ta !== tb)
      // 较晚排前
      return tb > ta ? 1 : -1;
    // 车号兜底排序
    return String(a.bus.busId) < String(b.bus.busId) ? -1 : 1;
  });
  // 截取前 n 条并展开为展示行
  const rows = scored.slice(0, n).map((x, i) => {
    // 该条目对应的车辆
    const b = x.bus;
    // 该车线路走向
    const rt = routeOf(b.no, b.dir);
    // 组装榜单行（字段与全市榜保持一致）
    return {
      // 名次
      rank: i + 1,
      // 车速
      speed: x.speed,
      // 原始车辆对象
      bus: b,
      // 线路号
      no: b.no,
      // 线路展示名
      lineName: b.lineName || "",
      // 方向
      dir: b.dir,
      // 公司 + 自编号
      orgId: b.orgId || "",
      // 车辆 MD5 标识
      busId: b.busId,
      // GPS 时间
      time: b.time || "",
      // 到站快照
      arrived: b.arrived,
      // 纬度
      lat: b.lat,
      // 经度
      lng: b.lng,
      // 车速分档
      band: typeof b.band === "number" ? b.band : 0,
      // 是否超速
      drift: x.speed > DRIFT_SPEED,
      // 所属营运公司
      company: orgCompanyOf(b),
      // 起点站
      from: rt.from,
      // 终点站
      to: rt.to,
      // 走向文本
      routeText: rt.known ? rt.text : b.lineName || "\u8D70\u5411\u672A\u77E5",
      // 走向是否已知
      routeKnown: rt.known
    };
  });
  // 返回榜单行与汇总指标（附带线路号与本线车辆数）
  return {
    // 榜单行
    rows,
    // 本线参与排名的车辆总数
    total: scored.length,
    // 本线超速车辆数
    driftCount: scored.filter((x) => x.speed > DRIFT_SPEED).length,
    // 是否有数据
    hasData: scored.length > 0,
    // 查询用的原始线路号
    lineNo: raw,
    // 本线车辆总数（与 total 同值，供 UI 区分口径）
    lineTotal: scored.length
  };
}
// 对外导出榜单计算与常量
export {
  // 中文序号表
  CN_ORG,
  // 默认榜单容量
  DEFAULT_RANK_LIMIT,
  // 超速阈值
  DRIFT_SPEED,
  // 容量档位
  RANK_LIMITS,
  // 车辆 → 营运公司名
  orgCompanyOf,
  // 按线路排行
  rankByLine,
  // 全市排行
  rankBySpeed,
  // 线路走向查询
  routeOf
};
