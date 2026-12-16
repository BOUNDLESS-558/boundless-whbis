// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// companies.ts — 营运公司字典（全站唯一真源）
//   - JT 公交集团 / CC 蔡城(C线) / ML 木兰(P线) / HQ 汉奇，含缩写、Logo、颜色、号段正则、分片名
//   - companyOf() 永不返回 null：集团线默认「公交集团」，org 带具体营运公司时一并显示
//   - foreignShardOf() 用 FNV-1a 哈希把非集团线路均匀分到 8 个资产分片
// 四家营运主体的完整字典（缩写 / 名称 / 配色 / Logo / 号段正则 / 资产分片前缀）
const COMPANIES = {
  // 公交集团：武汉公交主体，号段为数字与 电/BRT/K/D/YX 前缀
  JT: {
    // 缩写（资产目录 / 内部标识）
    abbr: "JT",
    // 资产分片前缀：集团走 jt/bNN.json
    assetPrefix: "b",
    // 公司全称
    name: "\u6B66\u6C49\u516C\u4EA4\u96C6\u56E2",
    // 展示用简称
    short: "\u516C\u4EA4\u96C6\u56E2",
    // 集团徽标用官方蓝色 e 标（static/img/brand/logo.png），与品牌行 / favicon 同一张图；
    // 不再用旧的 logo-jt.svg（靛蓝方块 + 公交简笔画），保持全站品牌一致
    color: "#6366f1",
    // 徽标图片路径
    logo: "/static/img/brand/logo.png",
    // 号段正则：数字 / 电 / BRT / K / D / YX 开头
    prefixRe: /^(\d|电|BRT|K|D|YX)/i
  },
  // 蔡城公交：C 字头线路
  CC: {
    // 缩写标识
    abbr: "CC",
    // 资产分片前缀：cc/CCBxx.json
    assetPrefix: "CCB",
    // 公司全称
    name: "\u6B66\u6C49\u8521\u57CE\u516C\u4EA4\u5BA2\u8FD0\u516C\u53F8",
    // 展示用简称
    short: "\u8521\u57CE\u516C\u4EA4",
    // 公司主题色（琥珀）
    color: "#f59e0b",
    // 公司徽标
    logo: "/static/img/brand/logo-cc.svg",
    // 号段正则：C + 数字
    prefixRe: /^C\d/i,
    // 高德返回的公司名关键词，用于归属判定
    amapNames: [/蔡城/, /蔡甸/]
  },
  // 木兰公交：P 字头线路
  ML: {
    // 缩写标识
    abbr: "ML",
    // 资产分片前缀：ml/MLBxx.json
    assetPrefix: "MLB",
    // 公司全称
    name: "\u6B66\u6C49\u6728\u5170\u516C\u4EA4\u5BA2\u8FD0\u516C\u53F8",
    // 展示用简称
    short: "\u6728\u5170\u516C\u4EA4",
    // 公司主题色（翠绿）
    color: "#10b981",
    // 公司徽标
    logo: "/static/img/brand/logo-ml.svg",
    // 号段正则：P + 数字
    prefixRe: /^P\d/i,
    // 高德返回的公司名关键词
    amapNames: [/木兰/, /黄陂/]
  },
  // 汉奇智慧出行：中文前缀线路
  HQ: {
    // 缩写标识
    abbr: "HQ",
    // 资产分片前缀：hq/HQBxx.json
    assetPrefix: "HQB",
    // 公司全称
    name: "\u6C49\u5947\u667A\u6167\u51FA\u884C",
    // 展示用简称
    short: "\u6C49\u5947\u516C\u4EA4",
    // 公司主题色（紫罗兰）
    color: "#a855f7",
    // 公司徽标
    logo: "/static/img/brand/logo-hq.svg",
    // 号段正则：汉奇 或 HQ 开头
    prefixRe: /^(汉奇|HQ)/i,
    // 高德返回的公司名关键词
    amapNames: [/汉奇/]
  }
};
// 中文数字序列，供「第三营运公司」这类 org 名解析
const CN = ["\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D", "\u4E03", "\u516B", "\u4E5D"];
// 按线路号推断所属公司 key（只区分非集团三家，其余归 JT）
function companyKeyOfNo(no) {
  // 线路号归一为去空格字符串
  const s = String(no == null ? "" : no).trim();
  // 空线路号默认集团
  if (!s)
    // 兜底归 JT
    return "JT";
  // 依次用非集团公司的号段正则匹配
  for (const k of ["CC", "ML", "HQ"]) {
    // 命中该公司的号段规则
    if (COMPANIES[k].prefixRe.test(s))
      // 返回该公司 key
      return k;
  }
  // 未命中非集团规则，归入公交集团
  return "JT";
}
// 从线路记录的 org / company 字段解析营运公司信息（无法识别返回 null）
function orgInfo(line) {
  // 取公司全名（兼容 org 与 company 两种字段名）
  const full = String(line && (line.org || line.company) || "").trim();
  // 有全名时先按名称识别
  if (full) {
    // 遍历非集团三家
    for (const k of ["CC", "ML", "HQ"]) {
      // 该公司的字典项
      const c = COMPANIES[k];
      // 关键词命中或全名完全一致即认定归属
      if (c.amapNames.some((re) => re.test(full)) || full === c.name) {
        // 返回识别出的公司信息
        return { key: k, label: c.short, full, color: c.color, logo: c.logo };
      }
    }
    // 集团下属营运公司：形如「第三营运公司」
    const m = full.match(/第([一二三四五六七八九])营运公司/);
    // 命中则按集团分公司展示
    if (m)
      // 简称用「X公司」，颜色 Logo 沿用集团
      return { key: "JT", label: m[1] + "\u516C\u53F8", full, color: COMPANIES.JT.color, logo: COMPANIES.JT.logo };
  }
  // 全名无法识别时回退到显式 companyKey
  if (line && line.companyKey && COMPANIES[line.companyKey]) {
    // 该 key 对应的字典项
    const c = COMPANIES[line.companyKey];
    // 返回字典里的标准信息
    return { key: c.abbr, label: c.short, full: c.name, color: c.color, logo: c.logo };
  }
  // 完全无法判定归属
  return null;
}
// 统一对外入口：返回线路所属公司信息（永不返回 null）
function companyOf(line) {
  // 容错空入参
  const l = line || {};
  // 先按线路号推断
  const byNo = companyKeyOfNo(l.no);
  // 显式 companyKey 优先（非 JT 且字典中存在时）
  const key = l.companyKey && l.companyKey !== "JT" && COMPANIES[l.companyKey] ? l.companyKey : byNo;
  // 非集团线直接返回字典项
  if (key !== "JT") {
    // 对应公司字典项
    const c = COMPANIES[key];
    // 标准公司信息
    return { key: c.abbr, label: c.short, full: c.name, color: c.color, logo: c.logo };
  }
  // 集团线：从 org 里再细分具体营运公司
  const jt = COMPANIES.JT;
  // 原始公司全名
  const full = String(l.org || l.company || "").trim();
  // 尝试解析「第 X 营运公司」
  const m = full.match(/第([一二三四五六七八九])营运公司/);
  // 命中的具体营运公司名（未命中为空串）
  const specific = m ? m[1] + "\u8425\u8FD0\u516C\u53F8" : "";
  // 组装集团线展示信息
  return {
    // 公司 key 固定 JT
    key: "JT",
    // 集团线默认显示「公交集团」；若 org 里带具体营运公司（如「第三营运公司」）则一并显示，
    // 免得收藏夹里一堆 JT 线全挤在同一个「公交集团」标签下无法区分
    label: specific ? jt.short + "\xB7" + specific : jt.short,
    // 全名缺省用集团标准名
    full: full || jt.name,
    // 集团主题色
    color: jt.color,
    // 集团徽标
    logo: jt.logo
  };
}
// 非集团线路的资产分片名：FNV-1a 哈希均匀分到 8 个桶
function foreignShardOf(no, abbr) {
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
  // 取无符号值后对 8 取模，得到 01~08 编号并补零
  return `${abbr}B${String((h >>> 0) % 8 + 1).padStart(2, "0")}`;
}
// 判断是否非集团线路（蔡城 / 木兰 / 汉奇或外部数据源）
function isForeign(line) {
  // 空入参不是非集团线
  if (!line)
    // 直接返回 false
    return false;
  // 显式标注了非集团 companyKey
  if (line.companyKey && line.companyKey !== "JT")
    // 判定为非集团
    return true;
  // 数据源不是武汉公交官方接口（即高德采集）
  if (line.sourceType && line.sourceType !== "wuhanbus")
    // 判定为非集团
    return true;
  // 最后按线路号号段判定
  return companyKeyOfNo(line.no) !== "JT";
}
// 公司字典的数组形态，供筛选器 / 图例遍历
const COMPANY_LIST = Object.values(COMPANIES);
// 中文数字序列的导出别名
const CN_COMPANY = CN;
// 默认导出公司字典
var stdin_default = COMPANIES;
// 对外导出公司判定与字典
export {
  // 中文数字序列
  CN_COMPANY,
  // 公司字典
  COMPANIES,
  // 公司数组
  COMPANY_LIST,
  // 线路号 → 公司 key
  companyKeyOfNo,
  // 线路记录 → 公司信息
  companyOf,
  // 默认导出公司字典
  stdin_default as default,
  // 非集团分片名
  foreignShardOf,
  // 非集团判定
  isForeign,
  // org 字段解析
  orgInfo
};
