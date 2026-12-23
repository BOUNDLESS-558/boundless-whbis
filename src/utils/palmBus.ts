// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// palmBus.ts — 掌上公交（wx.mygolbs.com）实时车辆与线路查询封装
//   - POST + application/x-www-form-urlencoded，SIGN = MD5(CMD#TIMESTAMP#zsgjwxapi01)
//   - 响应头虽标 gzip，实际为明文 UTF-8 JSON，不要 gunzip
//   - 归一化 CMD=104 车辆为项目统一结构（兼容 8 位 MD5 前缀与明文车牌两种 busNumber）
// ─────────────────────────────────────────────────────────────
// 导入纯 JS MD5 实现（RFC 1321 兼容）
import { md5 } from "./md5";
// 导入车辆编号还原（8 / 32 位 MD5 → 自编号）
import { decryptBusId } from "./busId";
// 导入全局配置（Worker 反代地址）
import { APP_CONFIG } from "../config";
// 掌上公交接口直连地址（无代理环境才使用）
const PALM_HOST = "https://wx.mygolbs.com/WxBusServer/ApiData.do";
// 上游要求的微信小程序来源页（浏览器禁止脚本设置 Referer）
const PALM_REFERER = "https://servicewechat.com/wxb9e506ed4f66afc4/623/page-frame.html";
// 上游要求的小程序 UA
const PALM_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) NetType/WIFI MiniProgramEnv/Windows WindowsWechat/WMPF WindowsWechat(0x63090a13) UnifiedPCWindowsWechat(0xf2541d41) XWEB/25819";
// 是否 H5 端：默认 false，条件编译只在 H5 构建时置 true
let isH5 = false;
// #ifdef H5
isH5 = true;
// #endif
// Worker 反代基址（去掉尾部斜杠）
const PALM_PROXY = String(APP_CONFIG.apiProxy || "").replace(/\/+$/, "");
// 请求地址：H5 dev 走 vite /palm-api 代理；其余走 Worker /palm；无代理时直连
const PALM_URL = isH5 && process.env.NODE_ENV !== "production"
  ? "/palm-api"
  : PALM_PROXY ? PALM_PROXY + "/palm" : PALM_HOST;
// 签名密钥（见 api-analysis.md，非登录态数据查询密钥）
const SIGN_KEY = "zsgjwxapi01";
// 城市名（UTF-8 需 URL 编码）
const CITY_NAME = "武汉市";
// 单请求超时（毫秒）
const TIMEOUT = 15e3;
// 方向换算：项目 0/1 → 掌上公交 1/2
const DIR_MAP = { 0: "1", 1: "2" };
// 请求缓存：避免短时间内重复签名与请求（60 秒）
const CACHE = new Map();
// 缓存有效期（毫秒）
const CACHE_MS = 60e3;
// 延时等待函数（重试退避）
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * 调用掌上公交接口：拼 TIMESTAMP / system / SIGN，含一次重试
 * @param {object} params 业务参数（CMD 等）
 * @returns {Promise<object>} JSON 响应体
 */
// 调用掌上公交接口：拼 TIMESTAMP / system / SIGN，含一次重试
async function palmRequest(params) {
  // 生成毫秒时间戳
  const ts = String(Date.now());
  // 计算签名
  const sign = md5(params.CMD + "#" + ts + "#" + SIGN_KEY);
  // 拼表单体（中文自动按 UTF-8 百分号编码）
  const body = new URLSearchParams({ ...params, CITYNAME: CITY_NAME, TIMESTAMP: ts, system: "wechat", SIGN: sign }).toString();
  // 缓存键（去掉时间戳与签名的业务参数）
  const cacheKey = body.replace(/&TIMESTAMP=\d+/, "").replace(/&SIGN=[0-9a-f]+/, "");
  // 命中且未过期时直接返回
  const hit = CACHE.get(cacheKey);
  // 命中且未过期时直接返回缓存响应
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  // 最多尝试 2 次
  let lastErr = null;
  // 最多尝试 2 次，应对偶发网络抖动
  for (let i = 0; i < 2; i++) {
    // 单次请求 try 块开始
    try {
      // 请求头：代理只需内容类型；直连才补上游要求的伪装头
      const headers = { "Content-Type": "application/x-www-form-urlencoded" };
      // 直连时补 UA / Referer / 小程序标记（浏览器会丢弃这些头，故默认走代理）
      if (PALM_URL === PALM_HOST) {
        // 小程序 UA
        headers["User-Agent"] = PALM_UA;
        // 来源页
        headers["Referer"] = PALM_REFERER;
        // XHR 标记
        headers["xweb_xhr"] = "1";
      }
      // 发起 POST 请求
      const resp = await fetch(PALM_URL, {
        // POST 方法
        method: "POST",
        // 请求头
        headers,
        // 请求体
        body,
        // 超时保护
        signal: AbortSignal.timeout(TIMEOUT)
      // fetch 选项对象结束
      });
      // 明文 UTF-8 JSON 解析
      const data = JSON.parse(await resp.text());
      // 写入短时缓存
      CACHE.set(cacheKey, { at: Date.now(), data });
      // 返回响应
      return data;
    // 捕获单次请求异常，准备退避重试
    } catch (e) {
      // 暂存错误并退避重试
      lastErr = e;
      // 首次失败时等待 300 毫秒再重试
      if (i === 0) await sleep(300);
    // catch 分支结束
    }
  // 重试循环结束
  }
  // 两次均失败才抛出
  throw lastErr;
// 请求函数体结束
}
/**
 * 调用 CMD=104 并归一化为项目实时车辆数组
 * @param {string} lineName 掌上公交完整线路名（如「Z211路-新洲公交」）
 * @param {number} dir 项目方向（0 上行 / 1 下行）
 * @param {string} displayNo 项目展示用线路号（用于 arrive 事件按线路追踪）
 * @returns {Promise<Array>} 归一化车辆数组
 */
// 调用 CMD=104 并归一化为项目实时车辆数组
async function palmFetchRealtime(lineName, dir, displayNo) {
  // 项目方向转掌上公交方向
  const pd = DIR_MAP[String(dir)] || "1";
  // 请求实时车辆（STATIONORDER=1 以首站为参考，返回全线路在线车）
  const res = await palmRequest({ CMD: "104", LINENAME: lineName, DIRECTION: pd, STATIONORDER: "1" });
  // 无数据时返回空数组（status=-1 或 list 为空）
  if (!res || !Array.isArray(res.list)) return [];
  // speedlist 与 list 按下标一一对应
  const speeds = Array.isArray(res.speedlist) ? res.speedlist : [];
  // 遍历车辆并归一
  return res.list.map((b, i) => {
    // 车辆坐标（已是 GCJ-02）
    const lat = parseFloat(b.bus_lat);
    // 车辆经度（已是 GCJ-02）
    const lng = parseFloat(b.bus_lng);
    // 原始编号：8 位 MD5 前缀或明文车牌
    const raw = String(b.busNumber || "").trim();
    // 能还原就还原（集团车辆）；车牌等非 MD5 编号返回 null
    const decoded = decryptBusId(raw);
    // 最终编号：还原值优先，否则原样展示
    const orgId = decoded || raw;
    // 展示编号：自编号或明文车牌
    const busNo = orgId;
    // 速度：speedlist 的单位为 0.1km/h（如 450 → 45km/h），归一为 km/h
    const rawSpeed = parseFloat(speeds[i] && speeds[i].speed);
    // 无效速度置 0
    const gpsSpeed = isFinite(rawSpeed) ? rawSpeed / 10 : 0;
    // 在站判据：statusType "1" 在站 / "0" 行驶（对齐 data[].arrive）
    const arrived = String(b.statusType) === "1" ? "1" : "0";
    // 组装与 fetchDirLive 同构的车辆对象
    return {
      // 项目方向
      dir,
      // 原始编号（MD5 前缀或车牌）
      busId: raw,
      // 展示编号（自编号或车牌）
      busNo,
      // 还原后的自编号（明文车牌时为空）
      orgId,
      // 车速 km/h
      gpsSpeed,
      // 快照在站状态
      arrived,
      // 到站/离站事件（首帧无跨轮跃变，留空）
      arrivalEvent: "",
      // GPS 毫秒时间戳
      gpsTime: b._recTime || "",
      // 最近站点名
      nearStop: b.stationName || "",
      // 纬度
      lat,
      // 经度
      lng,
      // 线路号（供到站事件追踪）
      lineNo: displayNo || lineName,
      // 数据源标记
      fromPalm: true
    // 组装单辆车对象结束
    };
  // 过滤坐标非法的车辆并返回
  }).filter((b) => isFinite(b.lat) && isFinite(b.lng));
// 实时车辆函数体结束
}
/**
 * 根据线路号解析掌上公交完整线路名（优先查索引里的 name 字段）
 * @param {string} no 项目线路号（如「Z211路」「P3路快」）
 * @param {object} lineInfo 可选的线路索引行（含 name / lineName）
 * @returns {string} 掌上公交可查的完整线路名
 */
// 根据线路号解析掌上公交完整线路名
function palmLineNameOf(no, lineInfo) {
  // 优先用索引里的完整名（如「Z211路-新洲公交」）
  const name = String((lineInfo && (lineInfo.name || lineInfo.lineName)) || "").trim();
  // 公司缩写（foreign-lines 行带 companyKey：XZ / ML / XL / CC / HQ / YK / JC / SS）
  const company = String((lineInfo && lineInfo.companyKey) || "").toUpperCase();
  // 台账记录的掌上公交原始线路名（最可靠，优先使用）
  const palmName = String((lineInfo && lineInfo.palmName) || "").trim();
  // 有原始名直接返回，避免给「专线 / 摆渡车 / 循环线」乱补「路」字
  if (palmName) return palmName;
  // 已带公司后缀直接使用
  if (name.includes("-")) return name;
  // 线路号归一为去空格字符串
  const s = String(no == null ? "" : no).trim();
  // 补「路」的小工具：已带路则原样，环线/区间等后缀把路插在其前
  const withLu = (v) => {
    // 归一为字符串
    const t = String(v == null ? "" : v).trim();
    // 空值或已带「路」直接返回
    if (!t || t.includes("路")) return t;
    // 识别常见后缀
    const m = /^(.*?)(内环|外环|区间|快线|快|支线|支)$/.exec(t);
    // 命中后缀则插「路」，否则末尾补「路」
    return m ? m[1] + "路" + m[2] : t + "路";
  };
  // 蔡城：掌上公交目录为「C1路-蔡城公交」
  if (company === "CC" || /^C\d/i.test(s)) {
    // 先保证带「路」
    const base = withLu(name || s);
    // 已有公司后缀则原样，否则补上
    return /-蔡城公交$/.test(base) ? base : base + "-蔡城公交";
  }
  // 江夏：目录为「J201路-江夏公交」（J2xx/J3xx，与集团 J1~J11 不重叠）
  if (company === "JC" || /^J\d{3}/i.test(s)) {
    // 先保证带「路」
    const base = withLu(name || s);
    // 已有公司后缀则原样，否则补上
    return /-江夏公交$/.test(base) ? base : base + "-江夏公交";
  }
  // 汉奇：目录为「汉奇12路」「汉奇22号线」，不加公司后缀
  if (company === "HQ" || /^汉奇/.test(s)) {
    // 台账名优先
    const base = name || s;
    // 已带路/线后缀则原样，否则补「路」
    return /[路线]$/.test(base) ? base : base + "路";
  }
  // 新洲 Z 线（「Z211」补「路」，「Z211路」「Z224路区间」直接补公司后缀）
  if (/^Z\d/i.test(s)) return /^Z\d+$/i.test(s) ? s + "路-新洲公交" : s + "-新洲公交";
  // 协力 P 线：与木兰共用 P 前缀，必须靠台账 companyKey 区分（如「P35路-协力公交」）
  if (company === "XL") {
    // 先保证带「路」
    const base = withLu(name || s);
    // 已带公司后缀则原样，否则补「协力公交」
    return /-协力公交$/.test(base) ? base : base + "-协力公交";
  }
  // 木兰与协力联营（如 P169）：公司仍归木兰，但掌上公交目录名带「木兰协力」
  if (company === "ML" && String((lineInfo && lineInfo.org) || "").includes("协力")) {
    // 先保证带「路」
    const base = withLu(name || s);
    // 已带联营后缀则原样，否则补「木兰协力」
    return /-木兰协力$/.test(base) ? base : base + "-木兰协力";
  }
  // 木兰 P 线（「P1」补「路」，「P1路」「P3路快」直接补公司后缀）
  if (/^P\d/i.test(s)) return /^P\d+$/i.test(s) ? s + "路-木兰公交" : s + "-木兰公交";
  // 尧康：目录名就是「4308路」，不带公司后缀
  if (company === "YK") return withLu(name || s);
  // 盛世通：目录名形如「219路-盛世通」，无后缀时补上
  if (company === "SS") {
    // 先保证带「路」
    const base = withLu(name || s);
    // 已带公司后缀则原样，否则补「盛世通」
    return /-盛世通$/.test(base) ? base : base + "-盛世通";
  }
  // 其他非集团线路：有台账名用台账名，否则原样
  return withLu(name) || s;
// 线路名解析函数体结束
}
/**
 * 集团线路 → 掌上公交线路名（官方接口不可用时的兜底查询）
 * @param {string} no 项目线路号（如「337」「408内环」「电1」）
 * @param {object} lineInfo 可选的线路索引行（含 name / lineName）
 * @returns {string} 掌上公交可查的线路名（如「337路」「408路内环」）
 */
// 集团线路号 → 掌上公交线路名
function palmGroupLineName(no, lineInfo) {
  // 线路号归一为去空格字符串
  const s = String(no == null ? "" : no).trim();
  // 台账显示名（可能带「路」或环线后缀）
  const name = String((lineInfo && (lineInfo.name || lineInfo.lineName)) || "").trim();
  // 仅当显示名像线路名（不太长且不含起讫站分隔符）时才采用，避免把「A站-B站」当线路名
  const looksLikeLine = !!name && name.length <= 10 && !/[-–—]/.test(name);
  // 选定的基础名：优先台账显示名，否则用线路号
  const base = looksLikeLine ? name : s;
  // 空值保护：原样返回
  if (!base) return s;
  // 已带「路」直接使用（如「530路内环」）
  if (base.includes("路")) return base;
  // 环线/区间等后缀：把「路」插在后缀前（如「408内环」→「408路内环」）
  const m = /^(.*?)(内环|外环|区间|快线|快|支线|支)$/.exec(base);
  // 命中后缀规则时插「路」
  if (m) return m[1] + "路" + m[2];
  // 普通线路号补「路」（如「337」→「337路」、「电1」→「电1路」）
  return base + "路";
// 集团线路名函数体结束
}
/**
 * 集团线路实时车辆兜底：依次尝试「带环线后缀」与「去掉环线后缀」的掌上公交线路名
 * @param {string} no 项目线路号
 * @param {object} lineInfo 线路索引行（含 name）
 * @param {number} dir 项目方向（0 上行 / 1 下行）
 * @param {string} displayNo 展示用线路号（到站事件追踪）
 * @returns {Promise<Array>} 归一化车辆数组，全部候选失败时为空数组
 */
// 集团线路实时车辆兜底查询
async function palmFetchRealtimeFallback(no, lineInfo, dir, displayNo) {
  // 首选线路名（带「路」与环线后缀）
  const primary = palmGroupLineName(no, lineInfo);
  // 候选名列表从首选开始
  const candidates = [primary];
  // 去掉「内环/外环」的备选名（掌上公交对部分环线只收基础线路号）
  const stripped = primary.replace(/(内环|外环)/, "");
  // 与首选不同才追加，避免重复请求
  if (stripped !== primary) candidates.push(stripped);
  // 逐个候选尝试
  for (const name of candidates) {
    // 单个候选失败不影响后续候选
    try {
      // 查询该候选名的实时车辆
      const list = await palmFetchRealtime(name, dir, displayNo);
      // 有车即返回
      if (list.length) return list;
    // 候选查询异常：继续下一个
    } catch (e) { /* 继续下一个候选 */ }
  // 候选循环结束
  }
  // 全部候选无车或失败：返回空数组
  return [];
// 兜底查询函数体结束
}
// 默认导出聚合对象
var stdin_default = { palmRequest, palmFetchRealtime, palmLineNameOf, palmGroupLineName, palmFetchRealtimeFallback };
// 具名导出
export {
  // 底层请求封装
  palmRequest,
  // 实时车辆归一化入口
  palmFetchRealtime,
  // 线路名解析
  palmLineNameOf,
  // 集团线路名解析（官方接口不可用时兜底）
  palmGroupLineName,
  // 集团线路实时车辆兜底查询
  palmFetchRealtimeFallback,
  // 默认导出聚合对象
  stdin_default as default
// 默认导出聚合对象结束
};
