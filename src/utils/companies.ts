// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// companies.ts — 营运公司字典（全站唯一真源）
//   - JT 公交集团 / CC 蔡城(C线) / ML 木兰(P线) / HQ 汉奇 / XZ 新洲(Z线) / XL 协力(P线) / YK 尧康(4308)
//     / JC 江夏(J2xx·J3xx) / SS 盛世通，含缩写、Logo、颜色、号段正则、分片名
//   - companyOf() 永不返回 null：集团线默认「公交集团」，org 带具体营运公司时一并显示
//   - foreignShardOf() 用 FNV-1a 哈希把非集团线路均匀分到 8 个资产分片
// 九家营运主体的完整字典（缩写 / 名称 / 配色 / Logo / 号段正则 / 资产分片前缀 / buspedia 车队 id）
//   buspedia.top 的公司车队页 id（如 https://buspedia.top/comp/u63422），供采集脚本与自编号映射对齐；
//   汉奇暂未在 buspedia 收录，字段留空。
const COMPANIES = {
  // 公交集团：武汉公交主体，号段为数字与 电/BRT/K/D/YX 前缀
  JT: {
    // 缩写（资产目录 / 内部标识）
    abbr: "JT",
    // 资产分片前缀：集团走 jt/JTNN.json
    assetPrefix: "JT",
    // 公司全称
    name: "\u6B66\u6C49\u516C\u4EA4\u96C6\u56E2",
    // 展示用简称
    short: "\u516C\u4EA4\u96C6\u56E2",
    // 集团徽标用官方蓝色 e 标（static/img/brand/logo.png），与品牌行 / favicon 同一张图；
    // 不再用旧的 logo-jt.svg（靛蓝方块 + 公交简笔画），保持全站品牌一致
    color: "#6366f1",
    // 徽标图片路径
    logo: "/static/img/brand/logo.png",
    // buspedia.top 公司车队页 id（武汉公交集团 = zek3io）
    buspedia: "zek3io",
    // 号段正则：数字 / 电 / BRT / K / D / YX 开头
    prefixRe: /^(\d|电|BRT|K|D|YX)/i
  },
  // 蔡城公交：C 字头线路
  CC: {
    // 缩写标识
    abbr: "CC",
    // 资产分片前缀：cc/CCxx.json
    assetPrefix: "CC",
    // 公司全称
    name: "\u6B66\u6C49\u8521\u57CE\u516C\u4EA4\u5BA2\u8FD0\u516C\u53F8",
    // 展示用简称
    short: "\u8521\u57CE\u516C\u4EA4",
    // 公司主题色（琥珀）
    color: "#f59e0b",
    // 公司徽标
    logo: "/static/img/brand/logo-cc.svg",
    // buspedia.top 公司车队页 id（蔡城公交 = sovfeb）
    buspedia: "sovfeb",
    // 号段正则：C + 数字
    prefixRe: /^C\d/i,
    // 高德返回的公司名关键词，用于归属判定
    amapNames: [/蔡城/, /蔡甸/]
  },
  // 木兰公交：P 字头线路
  ML: {
    // 缩写标识
    abbr: "ML",
    // 资产分片前缀：ml/MLxx.json
    assetPrefix: "ML",
    // 公司全称
    name: "\u6B66\u6C49\u6728\u5170\u516C\u4EA4\u5BA2\u8FD0\u516C\u53F8",
    // 展示用简称
    short: "\u6728\u5170\u516C\u4EA4",
    // 公司主题色（翠绿）
    color: "#10b981",
    // 公司徽标
    logo: "/static/img/brand/logo-ml.svg",
    // buspedia.top 公司车队页 id（木兰公路客运 = u63422）
    buspedia: "u63422",
    // 号段正则：P + 数字
    prefixRe: /^P\d/i,
    // 高德返回的公司名关键词
    amapNames: [/木兰/, /黄陂/]
  },
  // 汉奇智慧出行：中文前缀线路
  HQ: {
    // 缩写标识
    abbr: "HQ",
    // 资产分片前缀：hq/HQxx.json
    assetPrefix: "HQ",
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
  },
  // 新洲公交：Z 字头线路（掌上公交 CMD=102/103 采集，高德无数据）
  XZ: {
    // 缩写标识
    abbr: "XZ",
    // 资产分片前缀：xz/XZxx.json
    assetPrefix: "XZ",
    // 公司全称
    name: "\u65B0\u6D32\u516C\u4EA4",
    // 展示用简称
    short: "\u65B0\u6D32\u516C\u4EA4",
    // 公司主题色（青蓝）
    color: "#0ea5e9",
    // 公司徽标：新洲公交专用 Logo（不复用公交集团蓝色 e 标）
    logo: "/static/img/brand/logo-xz.svg",
    // buspedia.top 公司车队页 id（新洲公交 = djf9pt）
    buspedia: "djf9pt",
    // 号段正则：Z + 数字
    prefixRe: /^Z\d/i,
    // 高德返回的公司名关键词（掌上公交 routeBean.company 含「新洲公交」）
    amapNames: [/新洲/]
  },
  // 协力公交：P 字头线路（与木兰共用 P 前缀，归属只能靠台账 companyKey / org 区分）
  XL: {
    // 缩写标识
    abbr: "XL",
    // 资产分片前缀：xl/XLxx.json
    assetPrefix: "XL",
    // 公司全称（掌上公交 routeBean.company 原文）
    name: "\u6B66\u6C49\u5E02\u534F\u529B\u516C\u4EA4\u6709\u9650\u8D23\u4EFB\u516C\u53F8",
    // 展示用简称
    short: "\u534F\u529B\u516C\u4EA4",
    // 公司主题色（黄绿，与木兰翠绿 / 新洲青蓝区分）
    color: "#84cc16",
    // 公司徽标：协力公交专用 Logo
    logo: "/static/img/brand/logo-xl.svg",
    // buspedia.top 公司车队页 id（协力公交客运 = mdyzuv）
    buspedia: "mdyzuv",
    // 号段正则：与木兰同为 P + 数字，不能作为唯一判据（companyKeyOfNo 不遍历 XL）
    prefixRe: /^P\d/i,
    // 高德 / 掌上公交返回的公司名关键词
    amapNames: [/协力/]
  },
  // 尧康公交：4308 路（掌上公交公司字段为空，靠号段与台账确认）
  YK: {
    // 缩写标识
    abbr: "YK",
    // 资产分片前缀：yk/YKxx.json
    assetPrefix: "YK",
    // 公司全称
    name: "\u6B66\u6C49\u5C27\u5EB7\u516C\u4EA4\u6709\u9650\u516C\u53F8",
    // 展示用简称
    short: "\u5C27\u5EB7\u516C\u4EA4",
    // 公司主题色（蓝绿，与协力黄绿 / 新洲青蓝区分）
    color: "#14b8a6",
    // 公司徽标：尧康公交专用 Logo
    logo: "/static/img/brand/logo-yk.svg",
    // buspedia.top 公司车队页 id（尧康公交 = l7yn46）
    buspedia: "l7yn46",
    // 号段正则：4308 路（数字号段，需在集团兜底之前命中）
    prefixRe: /^4308/i,
    // 高德 / 掌上公交返回的公司名关键词
    amapNames: [/尧康/]
  },
  // 江夏公交：J2xx / J3xx（湖北公路客运集团，与集团 J1~J11 号段不重叠）
  JC: {
    // 缩写标识
    abbr: "JC",
    // 资产分片前缀：jc/JCxx.json
    assetPrefix: "JC",
    // 公司全称
    name: "\u6E56\u5317\u516C\u8DEF\u5BA2\u8FD0\u96C6\u56E2\u6C5F\u590F\u516C\u4EA4\u6709\u9650\u516C\u53F8",
    // 展示用简称
    short: "\u6C5F\u590F\u516C\u4EA4",
    // 公司主题色（橙色，与蔡城琥珀 / 协力黄绿区分）
    color: "#f97316",
    // 公司徽标：江夏公交专用 Logo
    logo: "/static/img/brand/logo-jc.svg",
    // buspedia.top 公司车队页 id（湖北公路客运集团江夏公交 = 4sy9bt）
    buspedia: "4sy9bt",
    // 号段正则：J + 三位数字（J201~J323；集团 J1~J11 是一位或两位数字，不会命中）
    prefixRe: /^J\d{3}/i,
    // 高德 / 掌上公交返回的公司名关键词
    amapNames: [/江夏/]
  },
  // 盛世通运输：新洲区域的 Z/2xx 线（与公交集团号段重叠，只能靠台账 / 公司名区分）
  SS: {
    // 缩写标识
    abbr: "SS",
    // 资产分片前缀：ss/SSxx.json
    assetPrefix: "SS",
    // 公司全称
    name: "\u6E56\u5317\u516C\u8DEF\u5BA2\u8FD0\u96C6\u56E2\u76DB\u4E16\u901A\u8FD0\u8F93\u6709\u9650\u516C\u53F8",
    // 展示用简称
    short: "\u76DB\u4E16\u901A\u516C\u4EA4",
    // 公司主题色（石板灰，与其它非集团配色区分）
    color: "#64748b",
    // 公司徽标：盛世通专用 Logo
    logo: "/static/img/brand/logo-ss.svg",
    // buspedia.top 公司车队页 id（湖北公路客运（集团）盛世通运输 = 0e3nzt）
    buspedia: "0e3nzt",
    // 号段正则：无独占号段（219/279/Z209/Z220 均与其它公司重叠），归属只看台账 / 公司名
    prefixRe: /^$/,
    // 高德 / 掌上公交返回的公司名关键词
    amapNames: [/盛世通/]
  }
};
// 中文数字序列，供「第三营运公司」这类 org 名解析
const CN = ["\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D", "\u4E03", "\u516B", "\u4E5D"];
// 按线路号推断所属公司 key（只区分能靠号段判定的公司，其余归 JT）
//   ⚠ P 前缀由木兰与协力共用，这里默认判为木兰；协力线路必须由调用方
//     带上台账 companyKey / org（见 companyOf / orgInfo），不能只凭线路号。
function companyKeyOfNo(no) {
  // 线路号归一为去空格字符串
  const s = String(no == null ? "" : no).trim();
  // 空线路号默认集团
  if (!s)
    // 兜底归 JT
    return "JT";
  // 依次用号段可区分的非集团公司正则匹配（XL 与 ML 共用 P 前缀，故意不列入）
  for (const k of ["CC", "ML", "HQ", "XZ", "YK", "JC"]) {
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
    // 遍历非集团各家（协力与木兰同为 P 线，靠公司名关键词区分）
    for (const k of ["CC", "ML", "HQ", "XZ", "XL", "YK", "JC", "SS"]) {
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
  // 再按公司全名识别（P 线共用前缀时，公司名才是权威判据）
  const byOrg = orgInfo(l);
  // 显式 companyKey 优先；其次公司名识别结果；最后才按号段推断
  const key = l.companyKey && l.companyKey !== "JT" && COMPANIES[l.companyKey] ? l.companyKey : byOrg ? byOrg.key : byNo;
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
  // 取无符号值后对 8 取模，得到 01~08 编号并补零（统一「大写缩写+两位数字」）
  return `${abbr}${String((h >>> 0) % 8 + 1).padStart(2, "0")}`;
}
// 判断是否非集团线路（蔡城 / 木兰 / 汉奇 / 新洲 / 协力或外部数据源）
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
