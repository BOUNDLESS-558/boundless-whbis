// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// api.ts — 上游武汉公交实时接口封装（全站唯一请求入口）
//   - 三段 base 切换：H5 dev 用 /api 代理 → prod 用 apiPrimary（Vercel 同域）→
//     apiProxy（Cloudflare Worker）→ DIRECT_BASE 直连；429 / 5xx / 网络错误自动降级并冷却 5 分钟
//   - POST + application/json，openId 必须放 header（放 query/body 服务端返回 90001）
//   - 响应判据：payload.success===true && payload.msg.code==='20000'，取 payload.data
//   - 暴露 fetchLine / fetchPlanTime / fetchRealTime 三个业务入口，以及车辆编号还原相关函数
//   - boundlessFetch(action, body)：统一协议入口，kebab-case action → 上游路径，
//     响应归一化为 { ok, data|error, source, at }，不改变底层 post() 链路
// 导入：全局配置（城市码 / appKey / openId 等固定参数）
import { APP_CONFIG } from "../config";
// 导入：车辆编号还原能力（单个/批量/预热/就绪回调/就绪查询），由 api 层统一再导出
import { decryptBusId, decryptBusIds, warmUp, onBusIdReady, isBusIdReady } from "./busId";
// 导入：纯 JS MD5 实现（RFC 1321 兼容，掌上公交签名用）
import { md5 } from "./md5";
// H5 开发环境走 vite 代理前缀
const PROXY_PREFIX = "/api";
// 上游接口直连基址（三段切换的最后一档）
const DIRECT_BASE = "https://customized.wuhanbus.com/gps-resapi/wechat/bus";
// 按 uni-app 条件编译分端：H5 端有 CORS 限制，需要三段基址降级；App/小程序无 CORS，直连
// #ifdef H5
const isH5 = true;
// #endif
// #ifndef H5
const isH5 = false;
// #endif
// 去掉基址尾部多余斜杠，避免拼出双斜杠
const trimBase = (u) => String(u).replace(/\/+$/, "");
// 生产环境候选基址：Vercel 同域转发优先，其次 Cloudflare Worker 反代，过滤空值并统一去尾斜杠
const PROD_BASES = [APP_CONFIG.apiPrimary, APP_CONFIG.apiProxy].filter(Boolean).map(trimBase);
// 末尾追加直连基址作为最终兜底
PROD_BASES.push(DIRECT_BASE);
// 最终基址列表：H5 下按 dev/prod 分档，非 H5 一律直连
const BASES = isH5 ? process.env.NODE_ENV !== "production" ? [PROXY_PREFIX] : PROD_BASES : [DIRECT_BASE];
// 降级冷却时长：5 分钟
const DEMOTE_MS = 5 * 60 * 1e3;
// 各基址的降级截止时间戳（键为基址字符串）
const demotedUntil = {};
// 按冷却状态给基址排序：未降级的优先，已降级的排到末尾
function orderedBases() {
  // 当前时间戳
  const now = Date.now();
  // 可用基址（未降级或冷却已过）
  const ok = BASES.filter((b) => !(demotedUntil[b] > now));
  // 仍在冷却中的基址
  const bad = BASES.filter((b) => demotedUntil[b] > now);
  // 可用在前、冷却在后
  return ok.concat(bad);
}
// 每个请求都要附带的公共业务参数
function baseBody() {
  // 从全局配置取固定字段组装请求体基础部分
  return {
    // 城市编码
    cityCode: APP_CONFIG.cityCode,
    // 小程序 AppId
    xiaomaAppId: APP_CONFIG.xiaomaAppId,
    // 应用 Key
    appKey: APP_CONFIG.appKey,
    // 应用类型
    appType: APP_CONFIG.appType,
    // 编码类型
    codeType: APP_CONFIG.codeType,
    // 渠道号
    channelId: APP_CONFIG.channelId,
    // 来源标识
    appSource: APP_CONFIG.appSource
  };
}
// 带基址降级的主请求函数：按顺序尝试各基址，传输层错误才降级重试
async function post(path, body = {}) {
  // 按冷却状态排好序的候选基址
  const bases = orderedBases();
  // 记录最后一次错误，全部失败时抛出
  let lastErr = null;
  // 依次尝试每个基址
  for (let i = 0; i < bases.length; i++) {
    // 单次请求可能抛错，需捕获后决定是否换基址
    try {
      // 成功则直接返回数据
      return await postOnce(bases[i], path, body);
    } catch (e) {
      // 暂存本次错误
      lastErr = e;
      // 业务错误（非传输层）不重试，直接抛出
      if (!e || !e.transport)
        // 上抛给调用方
        throw e;
      // 还有备选基址时把当前基址打入冷却
      if (bases.length > 1)
        // 记录冷却截止时间
        demotedUntil[bases[i]] = Date.now() + DEMOTE_MS;
    }
  }
  // 所有基址都失败，抛出最后一个错误
  throw lastErr;
}
// 单基址单次请求：uni.request 包装成 Promise，区分传输层与业务层错误
function postOnce(base, path, body) {
  // 返回 Promise，成功 resolve payload.data，失败 reject Error
  return new Promise((resolve, reject) => {
    // 发起请求
    uni.request({
      // 基址 + 路径
      url: base + path,
      // 上游只支持 POST
      method: "POST",
      // 请求头
      header: {
        // JSON 内容类型
        "Content-Type": "application/json",
        // ★ openId 必须走 header，服务端只认这里
        openId: APP_CONFIG.openId
      },
      // 公共参数 + 业务参数合并
      data: Object.assign(baseBody(), body),
      // 超时 15 秒
      timeout: 15e3,
      // HTTP 层成功回调（仍可能是业务失败）
      success: (res) => {
        // 4xx / 5xx（含 429 限流与 5xx 服务端故障）一律视为传输层问题，可换基址
        if (res.statusCode >= 400) {
          // 构造带状态码的错误
          const err = new Error("\u4EE3\u7406\u7EBF\u8DEF\u4E0D\u53EF\u7528\uFF08HTTP " + res.statusCode + "\uFF09");
          // 标记为传输层错误以触发降级
          err.transport = true;
          // 直接 reject
          return reject(err);
        }
        // 取响应体
        const payload = res.data;
        // 响应体不是对象（如代理返回 HTML 错误页）：同样按传输层问题降级，别把错误页当业务失败
        if (!payload || typeof payload !== "object") {
          // 构造响应异常错误
          const err = new Error("代理线路响应异常");
          // 标记为传输层错误以触发降级
          err.transport = true;
          // 直接 reject
          return reject(err);
        }
        // 判据：success===true 且 msg.code==='20000'
        if (payload && payload.success === true && payload.msg && payload.msg.code === "20000") {
          // 只把 data 交给业务层
          resolve(payload.data);
        } else {
          // 优先取服务端错误文案
          const msg = payload && payload.msg && payload.msg.message || "\u8BF7\u6C42\u5931\u8D25";
          // 业务失败：不带 transport 标记，不重试
          reject(new Error(msg));
        }
      },
      // 网络层失败回调
      fail: (err) => {
        // 取 uni 的 errMsg 作为错误信息
        const e = new Error(err && err.errMsg || "\u7F51\u7EDC\u9519\u8BEF");
        // 标记为传输层错误以触发降级
        e.transport = true;
        // reject
        reject(e);
      }
    });
  });
}
// 线路查询：按 lineCode 拉线路基础信息
function fetchLine(lineCode) {
  // POST /line，参数 lineCode
  return post("/line", { lineCode });
}
// 发车时刻查询：按 lineId 拉计划发车时间
function fetchPlanTime(lineId) {
  // POST /detailPlanTime，参数 lineId
  return post("/detailPlanTime", { lineId });
}
// 实时车辆查询：按 lineId 拉车辆快照
function fetchRealTime(lineId) {
  // POST /detailData，参数 lineId
  return post("/detailData", { lineId });
}

// ── boundless/api 统一协议入口 ─────────────────────────────
// kebab-case action → 上游路径，与武汉公交实时API接口文档一一对应
const BOUNDLESS_ROUTES = {
  // 线路基础信息
  'line': '/line',
  // 实时车辆数据
  'detail-data': '/detailData',
  // 计划发车时刻
  'detail-plan-time': '/detailPlanTime',
  // 站点信息
  'station': '/station',
};

/**
 * boundlessFetch — 统一 API 协议入口
 * @param {string} action - kebab-case 动作名（line / detail-data / detail-plan-time / station）
 * @param {object} body - 业务参数（如 { lineCode } / { lineId } / { destinationId }）
 * @returns {Promise<{ok: boolean, data?: any, error?: string, code?: string, source: string, at: string}>}
 *
 * 响应归一化：成功时 { ok:true, data, source:'wuhanbus', at }，
 * 失败时 { ok:false, error, code, source:'wuhanbus' }。
 * 底层仍走 post() 的三段 base 切换与退避冷却，不改变现有请求链路。
 */
async function boundlessFetch(action, body = {}) {
  // 动作名映射到上游路径
  const upstreamPath = BOUNDLESS_ROUTES[action];
  // 未知动作直接返回失败，不发请求
  if (!upstreamPath) {
    // 归一化失败结构，code 固定 404
    return { ok: false, error: 'unknown action: ' + action, code: '404', source: 'wuhanbus' };
  }
  // 请求过程统一 try 包装
  try {
    // 走底层 post 链路（含基址降级）
    const data = await post(upstreamPath, body);
    // 归一化成功结构，附 ISO 时间戳
    return { ok: true, data, source: 'wuhanbus', at: new Date().toISOString() };
  } catch (e) {
    // 归一化失败结构，错误转字符串
    return { ok: false, error: String(e && e.message || e), code: '500', source: 'wuhanbus' };
  }
}

// ═══════════════════════════════════════════════════════════════
// palmBus.ts 内联 — 掌上公交（wx.mygolbs.com）实时车辆与线路查询封装
//   - POST + application/x-www-form-urlencoded，SIGN = MD5(CMD#TIMESTAMP#zsgjwxapi01)
//   - 响应头虽标 gzip，实际为明文 UTF-8 JSON，不要 gunzip
//   - 归一化 CMD=104 车辆为项目统一结构（兼容 8 位 MD5 前缀与明文车牌两种 busNumber）
// ═══════════════════════════════════════════════════════════════
// 掌上公交接口直连地址（无代理环境才使用）
const PALM_HOST = "https://wx.mygolbs.com/WxBusServer/ApiData.do";
// 上游要求的微信小程序来源页（浏览器禁止脚本设置 Referer）
const PALM_REFERER = "https://servicewechat.com/wxb9e506ed4f66afc4/623/page-frame.html";
// 上游要求的小程序 UA
const PALM_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) NetType/WIFI MiniProgramEnv/Windows WindowsWechat/WMPF WindowsWechat(0x63090a13) UnifiedPCWindowsWechat(0xf2541d41) XWEB/25819";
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
// ═══════════════════════════════════════════════════════════════
// 默认导出：业务入口 + 编号还原 + 掌上公交的聚合对象
var stdin_default = {
  // 线路查询
  fetchLine,
  // 发车时刻查询
  fetchPlanTime,
  // 实时车辆查询
  fetchRealTime,
  // 统一协议入口
  boundlessFetch,
  // 单个编号还原
  decryptBusId,
  // 掌上公交实时车辆
  palmFetchRealtime,
  // 掌上公交线路名解析
  palmLineNameOf,
  // 掌上公交集团线路名兜底
  palmGroupLineName,
  // 掌上公交集团线路实时车辆兜底
  palmFetchRealtimeFallback
};
// 具名导出块
export {
  // 单个编号还原
  decryptBusId,
  // 批量编号还原
  decryptBusIds,
  // 默认导出（对象聚合）
  stdin_default as default,
  // 线路查询
  fetchLine,
  // 发车时刻查询
  fetchPlanTime,
  // 实时车辆查询
  fetchRealTime,
  // 统一协议入口
  boundlessFetch,
  // 编号字典是否已就绪
  isBusIdReady,
  // 编号字典就绪回调
  onBusIdReady,
  // 编号字典预热
  warmUp,
  // 掌上公交底层请求封装
  palmRequest,
  // 掌上公交实时车辆归一化入口
  palmFetchRealtime,
  // 掌上公交线路名解析
  palmLineNameOf,
  // 掌上公交集团线路名解析（官方接口不可用时兜底）
  palmGroupLineName,
  // 掌上公交集团线路实时车辆兜底查询
  palmFetchRealtimeFallback
};
