// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// lineIndex.ts — 线路内存索引（全市 lines.json + 外部 foreign-lines.json 合并）
//   提供线路搜索/匹配/状态/排序，是 suggestLines、findLine 等的底层
// ─────────────────────────────────────────────────────────────
import DB from "../static/lines/lines.json";
import FDB from "../static/lines/foreign-lines.json";
import { companyKeyOfNo } from "./companies";
const LINE_COUNT = DB.count;
const LINE_UPDATED = DB.updated;
function lineCount() {
  return pool().length;
}
const FW = "\uFF10\uFF11\uFF12\uFF13\uFF14\uFF15\uFF16\uFF17\uFF18\uFF19\uFF21\uFF22\uFF23\uFF24\uFF25\uFF26\uFF27\uFF28\uFF29\uFF2A\uFF2B\uFF2C\uFF2D\uFF2E\uFF2F\uFF30\uFF31\uFF32\uFF33\uFF34\uFF35\uFF36\uFF37\uFF38\uFF39\uFF3A";
const HW = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
// 线路号标准化：全角→半角，去空白/连字符/点，转大写
function normNo(s) {
  let out = "";
  for (const ch of String(s == null ? "" : s)) {
    const i = FW.indexOf(ch);
    out += i >= 0 ? HW[i] : ch;
  }
  return out.replace(/[\s\-_.·]/g, "").toUpperCase();
}
const _ALLOWED_RE = /^[0-9a-zA-Z电BRTKDCPhanqi\-]+$/;
// 线路号合法性校验（仅允许数字/字母/电/BRT/K/D/C/P/汉奇/连字符）
function isValidLineNo(no) {
  return _ALLOWED_RE.test(String(no == null ? "" : no));
}
// 环线别名：如「408内环」→「408路内环」，用于补充 name 与 no 相同的环线 alt
const loopAlias = (no) => {
  const m = /^(\d+)(内环|外环|内线|外线)$/.exec(String(no == null ? "" : no));
  return m ? normNo(`${m[1]}\u8DEF${m[2]}`) : "";
};
// 是否环线（号末尾为内环/外环/内线/外线）
function isLoopLine(no) {
  return /(内环|外环|内线|外线)$/.test(String(no == null ? "" : no).trim());
}
const INDEX = DB.lines.map((l) => ({
  no: l.no,
  code: l.code || l.no,
  name: l.name,
  key: normNo(l.no),
  // 环线：name 与 no 相同（都是「408内环」），原本 alt 为空，补上「408路内环」别名
  alt: [normNo(l.name === l.no ? "" : l.name), loopAlias(l.no)].filter(Boolean).join(" "),
  start: l.start || "",
  end: l.end || "",
  stops: l.stops || 0,
  dirs: l.dirs || [0],
  price: l.price || "",
  status: l.status || (l.stops ? "\u8425\u8FD0" : "\u505C\u8FD0"),
  // 停运依据（人工核查，仅停运线有值）：公告 / 人工确认 / 接口推断 / 待复核
  statusSource: l.statusSource || "",
  stopDate: l.stopDate || "",
  statusNote: l.statusNote || "",
  early: l.early || "",
  last: l.last || "",
  // 所属营运公司全名（scan-org-live.mjs 从在线车自编号反推写入；无在线车时为空）
  org: l.org || "",
  // 环线（408内环 / 408外环）：按数字部分紧邻 408 排，别因为没有尾部数字掉到 100000 区末尾
  order: (() => {
    const s = String(l.no);
    if (/^\d+$/.test(s))
      return Number(s);
    const loop = /^(\d+)(内环|外环|内线|外线)$/.exec(s);
    if (loop)
      return Number(loop[1]) + (loop[2].startsWith("\u5185") ? 0.1 : 0.2);
    return Number((s.match(/\d+$/) || [0])[0]) + 1e5;
  })()
}));
const FOREIGN_INDEX = (FDB && FDB.lines || []).map((l) => ({
  no: l.no,
  code: l.code || l.no,
  name: l.name || l.no,
  key: normNo(l.no),
  alt: normNo(l.name === l.no ? "" : l.name),
  start: l.start || "",
  end: l.end || "",
  stops: l.stops || 0,
  dirs: l.dirs || [0],
  price: l.price || "",
  status: l.status || "\u8425\u8FD0",
  statusSource: "",
  stopDate: "",
  statusNote: "",
  early: l.early || "",
  last: l.last || "",
  org: l.org || "",
  companyKey: l.companyKey || companyKeyOfNo(l.no),
  sourceType: l.sourceType || "amap",
  realtime: l.realtime === true,
  order: 2e5 + Number((String(l.no).match(/\d+/) || [0])[0])
}));
const POOL = INDEX.concat(FOREIGN_INDEX);
function pool() {
  return POOL;
}
const toMin = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t == null ? "" : t).trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
// 线路营运状态：停运/已收班/营运中（按首末班时间窗口判断）
function lineStatus(line, now = /* @__PURE__ */ new Date()) {
  if (!line)
    return { key: "live", label: "\u8425\u8FD0\u4E2D" };
  const stops = line.stops != null ? line.stops : line.stopCount;
  const isOff = line.status === "\u505C\u8FD0" || !line.status && !stops;
  if (isOff)
    return { key: "off", label: "\u5DF2\u505C\u8FD0" };
  const em = toMin(line.early != null ? line.early : line.earlyHour);
  const lm = toMin(line.last != null ? line.last : line.lastHour);
  if (isNaN(em) || isNaN(lm))
    return { key: "live", label: "\u8425\u8FD0\u4E2D" };
  const mins = now.getHours() * 60 + now.getMinutes();
  const inWindow = em <= lm ? mins >= em && mins <= lm : mins >= em || mins <= lm;
  return inWindow ? { key: "live", label: "\u8425\u8FD0\u4E2D" } : { key: "ended", label: "\u5DF2\u6536\u73ED" };
}
// 关键字线路联想：按匹配度（完全匹配>前缀>包含>别名）排序，过滤停运线，返回前 limit 条
function suggestLines(kw, limit = 8) {
  const q = normNo(kw);
  if (!q)
    return [];
  const hits = [];
  for (const l of pool()) {
    if (l.status === "\u505C\u8FD0")
      continue;
    let score = 0;
    if (l.key === q)
      score = 1e3;
    else if (l.key.startsWith(q))
      score = 800 - Math.min(60, l.key.length - q.length);
    else if (l.key.includes(q))
      score = 500 - Math.min(60, l.key.indexOf(q));
    else if (l.alt && l.alt === q)
      score = 400;
    else if (l.alt && l.alt.includes(q))
      score = 300 - Math.min(60, l.alt.indexOf(q));
    if (score)
      hits.push({ l, score });
  }
  hits.sort((a, b) => b.score - a.score || a.l.order - b.l.order || a.l.key.localeCompare(b.l.key));
  return hits.slice(0, limit).map((h) => h.l);
}
// 关键字匹配条数（不含停运线）
function countMatches(kw) {
  const q = normNo(kw);
  if (!q)
    return 0;
  let n = 0;
  for (const l of pool()) {
    if (l.status === "\u505C\u8FD0")
      continue;
    if (l.key.includes(q) || l.alt && l.alt.includes(q))
      n++;
  }
  return n;
}
// 按标准化线路号精确查找线路（全市索引）
function findLine(no) {
  const q = normNo(no);
  if (!q)
    return null;
  const hit = pool().find((l) => l.key === q);
  return hit || null;
}
// 查找外部线路（仅 foreign-lines.json 索引）
function foreignLineOf(no) {
  const q = normNo(no);
  if (!q)
    return null;
  return FOREIGN_INDEX.find((l) => l.key === q) || null;
}
// 全部线路（全市 + 外部合并）
function allLines() {
  return pool();
}
// 线路号前缀归类：BRT/YX/电/K/D/C/P/汉奇 → 大写，其余为数字
function linePrefix(no) {
  const m = /^(BRT|YX|电|K|D|C|P|汉奇)/i.exec(String(no == null ? "" : no));
  return m ? m[1].toUpperCase() : "\u6570\u5B57";
}
export {
  LINE_COUNT,
  LINE_UPDATED,
  allLines,
  countMatches,
  findLine,
  foreignLineOf,
  isLoopLine,
  isValidLineNo,
  lineCount,
  linePrefix,
  lineStatus,
  normNo,
  suggestLines
};
