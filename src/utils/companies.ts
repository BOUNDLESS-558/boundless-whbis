// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// companies.ts — 营运公司字典（全站唯一真源）
//   - JT 公交集团 / CC 蔡城(C线) / ML 木兰(P线) / HQ 汉奇，含缩写、Logo、颜色、号段正则、分片名
//   - companyOf() 永不返回 null：集团线默认「公交集团」，org 带具体营运公司时一并显示
//   - foreignShardOf() 用 FNV-1a 哈希把非集团线路均匀分到 8 个资产分片
const COMPANIES = {
  JT: {
    abbr: "JT",
    assetPrefix: "b",
    name: "\u6B66\u6C49\u516C\u4EA4\u96C6\u56E2",
    short: "\u516C\u4EA4\u96C6\u56E2",
    // 集团徽标用官方蓝色 e 标（static/img/logo.png），与品牌行 / favicon 同一张图；
    // 不再用旧的 logo-jt.svg（靛蓝方块 + 公交简笔画），保持全站品牌一致
    color: "#6366f1",
    logo: "/static/img/logo.png",
    prefixRe: /^(\d|电|BRT|K|D|YX)/i
  },
  CC: {
    abbr: "CC",
    assetPrefix: "CCB",
    name: "\u6B66\u6C49\u8521\u57CE\u516C\u4EA4\u5BA2\u8FD0\u516C\u53F8",
    short: "\u8521\u57CE\u516C\u4EA4",
    color: "#f59e0b",
    logo: "/static/img/logo-cc.svg",
    prefixRe: /^C\d/i,
    amapNames: [/蔡城/, /蔡甸/]
  },
  ML: {
    abbr: "ML",
    assetPrefix: "MLB",
    name: "\u6B66\u6C49\u6728\u5170\u516C\u4EA4\u5BA2\u8FD0\u516C\u53F8",
    short: "\u6728\u5170\u516C\u4EA4",
    color: "#10b981",
    logo: "/static/img/logo-ml.svg",
    prefixRe: /^P\d/i,
    amapNames: [/木兰/, /黄陂/]
  },
  HQ: {
    abbr: "HQ",
    assetPrefix: "HQB",
    name: "\u6C49\u5947\u667A\u6167\u51FA\u884C",
    short: "\u6C49\u5947\u516C\u4EA4",
    color: "#a855f7",
    logo: "/static/img/logo-hq.svg",
    prefixRe: /^(汉奇|HQ)/i,
    amapNames: [/汉奇/]
  }
};
const CN = ["\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D", "\u4E03", "\u516B", "\u4E5D"];
function companyKeyOfNo(no) {
  const s = String(no == null ? "" : no).trim();
  if (!s)
    return "JT";
  for (const k of ["CC", "ML", "HQ"]) {
    if (COMPANIES[k].prefixRe.test(s))
      return k;
  }
  return "JT";
}
function orgInfo(line) {
  const full = String(line && (line.org || line.company) || "").trim();
  if (full) {
    for (const k of ["CC", "ML", "HQ"]) {
      const c = COMPANIES[k];
      if (c.amapNames.some((re) => re.test(full)) || full === c.name) {
        return { key: k, label: c.short, full, color: c.color, logo: c.logo };
      }
    }
    const m = full.match(/第([一二三四五六七八九])营运公司/);
    if (m)
      return { key: "JT", label: m[1] + "\u516C\u53F8", full, color: COMPANIES.JT.color, logo: COMPANIES.JT.logo };
  }
  if (line && line.companyKey && COMPANIES[line.companyKey]) {
    const c = COMPANIES[line.companyKey];
    return { key: c.abbr, label: c.short, full: c.name, color: c.color, logo: c.logo };
  }
  return null;
}
function companyOf(line) {
  const l = line || {};
  const byNo = companyKeyOfNo(l.no);
  const key = l.companyKey && l.companyKey !== "JT" && COMPANIES[l.companyKey] ? l.companyKey : byNo;
  if (key !== "JT") {
    const c = COMPANIES[key];
    return { key: c.abbr, label: c.short, full: c.name, color: c.color, logo: c.logo };
  }
  const jt = COMPANIES.JT;
  const full = String(l.org || l.company || "").trim();
  const m = full.match(/第([一二三四五六七八九])营运公司/);
  const specific = m ? m[1] + "\u8425\u8FD0\u516C\u53F8" : "";
  return {
    key: "JT",
    // 集团线默认显示「公交集团」；若 org 里带具体营运公司（如「第三营运公司」）则一并显示，
    // 免得收藏夹里一堆 JT 线全挤在同一个「公交集团」标签下无法区分
    label: specific ? jt.short + "\xB7" + specific : jt.short,
    full: full || jt.name,
    color: jt.color,
    logo: jt.logo
  };
}
function foreignShardOf(no, abbr) {
  const s = String(no == null ? "" : no).trim();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${abbr}B${String((h >>> 0) % 8 + 1).padStart(2, "0")}`;
}
function isForeign(line) {
  if (!line)
    return false;
  if (line.companyKey && line.companyKey !== "JT")
    return true;
  if (line.sourceType && line.sourceType !== "wuhanbus")
    return true;
  return companyKeyOfNo(line.no) !== "JT";
}
const COMPANY_LIST = Object.values(COMPANIES);
const CN_COMPANY = CN;
var stdin_default = COMPANIES;
export {
  CN_COMPANY,
  COMPANIES,
  COMPANY_LIST,
  companyKeyOfNo,
  companyOf,
  stdin_default as default,
  foreignShardOf,
  isForeign,
  orgInfo
};
