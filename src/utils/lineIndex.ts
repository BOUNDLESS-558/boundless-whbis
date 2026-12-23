// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// lineIndex.ts — 线路内存索引（全市 lines.json + 外部 foreign-lines.json 合并）
//   提供线路搜索/匹配/状态/排序，是 suggestLines、findLine 等的底层
// ─────────────────────────────────────────────────────────────
// 全市线路库（构建期打进 bundle，联想 0 请求）
import DB from "../static/lines/lines.json";
// 非集团线路库（高德采集的蔡城 / 木兰 / 汉奇）
import FDB from "../static/lines/foreign-lines.json";
// 按线路号推断公司归属
import { companyKeyOfNo } from "./companies";
// 采集时的线路总数（静态快照值）
const LINE_COUNT = DB.count;
// 采集更新时间（静态快照值）
const LINE_UPDATED = DB.updated;
// 当前索引中的线路条数（全市 + 外部合并）
function lineCount() {
  // 直接返回合并池长度
  return pool().length;
}
// 全角字符表（数字 0-9 与大写字母 A-Z）
const FW = "\uFF10\uFF11\uFF12\uFF13\uFF14\uFF15\uFF16\uFF17\uFF18\uFF19\uFF21\uFF22\uFF23\uFF24\uFF25\uFF26\uFF27\uFF28\uFF29\uFF2A\uFF2B\uFF2C\uFF2D\uFF2E\uFF2F\uFF30\uFF31\uFF32\uFF33\uFF34\uFF35\uFF36\uFF37\uFF38\uFF39\uFF3A";
// 半角字符表（与 FW 逐位对应）
const HW = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
// 线路号标准化：全角→半角，去空白/连字符/点，转大写
function normNo(s) {
  // 归一结果缓冲
  let out = "";
  // 逐字符处理
  for (const ch of String(s == null ? "" : s)) {
    // 该字符在全角表中的下标（-1 表示非全角）
    const i = FW.indexOf(ch);
    // 全角转半角，其余原样保留
    out += i >= 0 ? HW[i] : ch;
  }
  // 去掉空白 / 连字符 / 点 / 间隔号后统一大写
  return out.replace(/[\s\-_.·]/g, "").toUpperCase();
}
// 线路号允许字符白名单（数字 / 字母 / 电 / BRT / K / D / C / P / 汉奇 / 连字符）
const _ALLOWED_RE = /^[0-9a-zA-Z电BRTKDCPhanqi\-]+$/;
// 线路号合法性校验（仅允许数字/字母/电/BRT/K/D/C/P/汉奇/连字符）
function isValidLineNo(no) {
  // 用白名单正则做整串校验
  return _ALLOWED_RE.test(String(no == null ? "" : no));
}
// 环线别名：如「408内环」→「408路内环」，用于补充 name 与 no 相同的环线 alt
const loopAlias = (no) => {
  // 匹配「数字 + 内环/外环/内线/外线」
  const m = /^(\d+)(内环|外环|内线|外线)$/.exec(String(no == null ? "" : no));
  // 命中则拼成「数字路内环」再标准化，否则返回空串
  return m ? normNo(`${m[1]}\u8DEF${m[2]}`) : "";
};
// 是否环线（号末尾为内环/外环/内线/外线）
function isLoopLine(no) {
  // 末尾关键字匹配即视为环线
  return /(内环|外环|内线|外线)$/.test(String(no == null ? "" : no).trim());
}
// 全市线路索引（把 lines.json 的记录整理成统一结构）
const INDEX = DB.lines.map((l) => ({
  // 线路号（展示 / 联想用）
  no: l.no,
  // 查询用 lineCode（缺省回退线路号）
  code: l.code || l.no,
  // 线路名
  name: l.name,
  // 标准化线路号，用于精确匹配
  key: normNo(l.no),
  // 环线：name 与 no 相同（都是「408内环」），原本 alt 为空，补上「408路内环」别名
  alt: [normNo(l.name === l.no ? "" : l.name), loopAlias(l.no)].filter(Boolean).join(" "),
  // 起点站名
  start: l.start || "",
  // 终点站名
  end: l.end || "",
  // 站点数（0 表示无站点数据）
  stops: l.stops || 0,
  // 可用方向（缺省仅上行）
  dirs: l.dirs || [0],
  // 票价
  price: l.price || "",
  // 营运状态：有站点即「营运」，否则「停运」
  status: l.status || (l.stops ? "\u8425\u8FD0" : "\u505C\u8FD0"),
  // 停运依据（人工核查，仅停运线有值）：公告 / 人工确认 / 接口推断 / 待复核
  statusSource: l.statusSource || "",
  // 停运日期
  stopDate: l.stopDate || "",
  // 停运说明
  statusNote: l.statusNote || "",
  // 首班时间
  early: l.early || "",
  // 末班时间
  last: l.last || "",
  // 所属营运公司全名（scan-org-live.mjs 从在线车自编号反推写入；无在线车时为空）
  org: l.org || "",
  // 环线（408内环 / 408外环）：按数字部分紧邻 408 排，别因为没有尾部数字掉到 100000 区末尾
  order: (() => {
    // 线路号字符串
    const s = String(l.no);
    // 纯数字线直接按数值排序
    if (/^\d+$/.test(s))
      // 数值即排序键
      return Number(s);
    // 环线按数字部分 + 微小偏移，保证内环在外环之前
    const loop = /^(\d+)(内环|外环|内线|外线)$/.exec(s);
    // 命中环线：数字部分 + 0.1（内）/ 0.2（外）
    if (loop)
      // 内环 0.1，外环 0.2，紧跟同号普通线
      return Number(loop[1]) + (loop[2].startsWith("\u5185") ? 0.1 : 0.2);
    // 其它（K/D/电/BRT 等）：取尾部数字并加 10 万偏移排到数字线之后
    return Number((s.match(/\d+$/) || [0])[0]) + 1e5;
  })()
}));
// 非集团线路索引（foreign-lines.json，字段与集团保持同构）
const FOREIGN_INDEX = (FDB && FDB.lines || []).map((l) => ({
  // 线路号
  no: l.no,
  // 查询用线路编码
  code: l.code || l.no,
  // 线路名（缺省回退线路号）
  name: l.name || l.no,
  // 掌上公交原始线路名（专线 / 摆渡车等实时查询直接用）
  palmName: l.palmName || "",
  // 标准化线路号
  key: normNo(l.no),
  // 别名（线路名与号不同时才收录）
  alt: normNo(l.name === l.no ? "" : l.name),
  // 起点站
  start: l.start || "",
  // 终点站
  end: l.end || "",
  // 站点数
  stops: l.stops || 0,
  // 可用方向
  dirs: l.dirs || [0],
  // 票价
  price: l.price || "",
  // 非集团线默认在营运
  status: l.status || "\u8425\u8FD0",
  // 非集团线不做停运核查
  statusSource: "",
  // 无停运日期
  stopDate: "",
  // 无停运说明
  statusNote: "",
  // 首班时间
  early: l.early || "",
  // 末班时间
  last: l.last || "",
  // 营运公司全名
  org: l.org || "",
  // 公司 key：显式标注优先，否则按号段推断
  companyKey: l.companyKey || companyKeyOfNo(l.no),
  // 数据来源：非集团线统一为高德采集
  sourceType: l.sourceType || "amap",
  // 是否支持实时车辆（非集团线默认不支持）
  realtime: l.realtime === true,
  // 排序键：20 万偏移 + 首个数字，排到集团线之后
  order: 2e5 + Number((String(l.no).match(/\d+/) || [0])[0])
}));
// 合并池：集团线在前，非集团线在后
const POOL = INDEX.concat(FOREIGN_INDEX);
// 取合并后的线路池
function pool() {
  // 返回同一份常量数组引用，避免重复拼接
  return POOL;
}
// 「HH:MM」→ 当天分钟数（非法返回 NaN）
const toMin = (t) => {
  // 匹配时:分
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t == null ? "" : t).trim());
  // 命中则换算为分钟数，否则 NaN
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
// 线路营运状态：停运/已收班/营运中（按首末班时间窗口判断）
function lineStatus(line, now = /* @__PURE__ */ new Date()) {
  // 无线路信息时默认按营运中处理
  if (!line)
    // 乐观默认，避免误标停运
    return { key: "live", label: "\u8425\u8FD0\u4E2D" };
  // 站点数（兼容 stopCount 字段）
  const stops = line.stops != null ? line.stops : line.stopCount;
  // 显式停运或没有站点数据都视为停运
  const isOff = line.status === "\u505C\u8FD0" || !line.status && !stops;
  // 停运线直接返回
  if (isOff)
    // 已停运状态
    return { key: "off", label: "\u5DF2\u505C\u8FD0" };
  // 首班时间转分钟（兼容 earlyHour 字段）
  const em = toMin(line.early != null ? line.early : line.earlyHour);
  // 末班时间转分钟（兼容 lastHour 字段）
  const lm = toMin(line.last != null ? line.last : line.lastHour);
  // 首末班缺失时无法判定，按营运中处理
  if (isNaN(em) || isNaN(lm))
    // 保守默认营运中
    return { key: "live", label: "\u8425\u8FD0\u4E2D" };
  // 当前时刻的当天分钟数
  const mins = now.getHours() * 60 + now.getMinutes();
  // 时间窗口：跨零点时用「或」判断，否则用区间判断
  const inWindow = em <= lm ? mins >= em && mins <= lm : mins >= em || mins <= lm;
  // 在窗口内为营运中，否则已收班
  return inWindow ? { key: "live", label: "\u8425\u8FD0\u4E2D" } : { key: "ended", label: "\u5DF2\u6536\u73ED" };
}
// 关键字线路联想：按匹配度（完全匹配>前缀>包含>别名）排序，过滤停运线，返回前 limit 条
function suggestLines(kw, limit = 8) {
  // 查询串标准化
  const q = normNo(kw);
  // 空查询不返回联想
  if (!q)
    // 返回空列表
    return [];
  // 命中项（含打分）
  const hits = [];
  // 遍历合并池
  for (const l of pool()) {
    // 停运线不参与联想
    if (l.status === "\u505C\u8FD0")
      // 跳过
      continue;
    // 匹配得分（0 表示未命中）
    let score = 0;
    // 完全匹配得分最高
    if (l.key === q)
      // 最高优先级
      score = 1e3;
    else if (l.key.startsWith(q))
      // 前缀匹配：越短越靠前
      score = 800 - Math.min(60, l.key.length - q.length);
    else if (l.key.includes(q))
      // 包含匹配：出现位置越靠前越好
      score = 500 - Math.min(60, l.key.indexOf(q));
    else if (l.alt && l.alt === q)
      // 别名完全匹配
      score = 400;
    else if (l.alt && l.alt.includes(q))
      // 别名包含匹配
      score = 300 - Math.min(60, l.alt.indexOf(q));
    // 有得分才收集
    if (score)
      // 记录线路与得分
      hits.push({ l, score });
  }
  // 得分降序 → 排序键升序 → 线路号字典序，保证结果稳定
  hits.sort((a, b) => b.score - a.score || a.l.order - b.l.order || a.l.key.localeCompare(b.l.key));
  // 截取前 limit 条并只返回线路对象
  return hits.slice(0, limit).map((h) => h.l);
}
// 关键字匹配条数（不含停运线）
function countMatches(kw) {
  // 查询串标准化
  const q = normNo(kw);
  // 空查询返回 0
  if (!q)
    // 无匹配
    return 0;
  // 匹配计数
  let n = 0;
  // 遍历合并池
  for (const l of pool()) {
    // 停运线不计入
    if (l.status === "\u505C\u8FD0")
      // 跳过
      continue;
    // 主键或别名包含查询串即算命中
    if (l.key.includes(q) || l.alt && l.alt.includes(q))
      // 计数加一
      n++;
  }
  // 返回匹配总数
  return n;
}
// 按标准化线路号精确查找线路（全市索引）
function findLine(no) {
  // 查询串标准化
  const q = normNo(no);
  // 空查询无结果
  if (!q)
    // 返回 null
    return null;
  // 在合并池中找标准化号完全一致的线路
  const hit = pool().find((l) => l.key === q);
  // 命中返回线路，否则 null
  return hit || null;
}
// 查找外部线路（仅 foreign-lines.json 索引）
function foreignLineOf(no) {
  // 查询串标准化
  const q = normNo(no);
  // 空查询无结果
  if (!q)
    // 返回 null
    return null;
  // 只在非集团索引中查找
  return FOREIGN_INDEX.find((l) => l.key === q) || null;
}
// 全部线路（全市 + 外部合并）
function allLines() {
  // 返回合并池引用
  return pool();
}
// 线路号前缀归类：BRT/YX/电/K/D/C/P/汉奇 → 大写，其余为数字
function linePrefix(no) {
  // 匹配已知前缀
  const m = /^(BRT|YX|电|K|D|C|P|汉奇)/i.exec(String(no == null ? "" : no));
  // 命中返回大写前缀，否则归入「数字」
  return m ? m[1].toUpperCase() : "\u6570\u5B57";
}
// 对外导出索引与查询 API
export {
  // 静态线路总数
  LINE_COUNT,
  // 静态更新时间
  LINE_UPDATED,
  // 全部线路
  allLines,
  // 关键字匹配数
  countMatches,
  // 精确查找
  findLine,
  // 外部线路查找
  foreignLineOf,
  // 环线判定
  isLoopLine,
  // 线路号合法性
  isValidLineNo,
  // 当前条数
  lineCount,
  // 前缀归类
  linePrefix,
  // 营运状态
  lineStatus,
  // 线路号标准化
  normNo,
  // 关键字联想
  suggestLines
};
