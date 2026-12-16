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
        // 429 限流或 5xx 服务端故障视为传输层问题，可换基址
        if (res.statusCode === 429 || res.statusCode >= 500) {
          // 构造带状态码的错误
          const err = new Error("\u4EE3\u7406\u7EBF\u8DEF\u4E0D\u53EF\u7528\uFF08HTTP " + res.statusCode + "\uFF09");
          // 标记为传输层错误以触发降级
          err.transport = true;
          // 直接 reject
          return reject(err);
        }
        // 取响应体
        const payload = res.data;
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

// 默认导出：业务入口 + 编号还原的聚合对象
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
  decryptBusId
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
  warmUp
};
