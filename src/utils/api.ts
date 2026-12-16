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
import { APP_CONFIG } from "../config";
import { decryptBusId, decryptBusIds, warmUp, onBusIdReady, isBusIdReady } from "./busId";
const PROXY_PREFIX = "/api";
const DIRECT_BASE = "https://customized.wuhanbus.com/gps-resapi/wechat/bus";
const isH5 = true;
const trimBase = (u) => String(u).replace(/\/+$/, "");
const PROD_BASES = [APP_CONFIG.apiPrimary, APP_CONFIG.apiProxy].filter(Boolean).map(trimBase);
PROD_BASES.push(DIRECT_BASE);
const BASES = isH5 ? process.env.NODE_ENV !== "production" ? [PROXY_PREFIX] : PROD_BASES : [DIRECT_BASE];
const DEMOTE_MS = 5 * 60 * 1e3;
const demotedUntil = {};
function orderedBases() {
  const now = Date.now();
  const ok = BASES.filter((b) => !(demotedUntil[b] > now));
  const bad = BASES.filter((b) => demotedUntil[b] > now);
  return ok.concat(bad);
}
function baseBody() {
  return {
    cityCode: APP_CONFIG.cityCode,
    xiaomaAppId: APP_CONFIG.xiaomaAppId,
    appKey: APP_CONFIG.appKey,
    appType: APP_CONFIG.appType,
    codeType: APP_CONFIG.codeType,
    channelId: APP_CONFIG.channelId,
    appSource: APP_CONFIG.appSource
  };
}
async function post(path, body = {}) {
  const bases = orderedBases();
  let lastErr = null;
  for (let i = 0; i < bases.length; i++) {
    try {
      return await postOnce(bases[i], path, body);
    } catch (e) {
      lastErr = e;
      if (!e || !e.transport)
        throw e;
      if (bases.length > 1)
        demotedUntil[bases[i]] = Date.now() + DEMOTE_MS;
    }
  }
  throw lastErr;
}
function postOnce(base, path, body) {
  return new Promise((resolve, reject) => {
    uni.request({
      url: base + path,
      method: "POST",
      header: {
        "Content-Type": "application/json",
        // ★ openId 必须走 header，服务端只认这里
        openId: APP_CONFIG.openId
      },
      data: Object.assign(baseBody(), body),
      timeout: 15e3,
      success: (res) => {
        if (res.statusCode === 429 || res.statusCode >= 500) {
          const err = new Error("\u4EE3\u7406\u7EBF\u8DEF\u4E0D\u53EF\u7528\uFF08HTTP " + res.statusCode + "\uFF09");
          err.transport = true;
          return reject(err);
        }
        const payload = res.data;
        if (payload && payload.success === true && payload.msg && payload.msg.code === "20000") {
          resolve(payload.data);
        } else {
          const msg = payload && payload.msg && payload.msg.message || "\u8BF7\u6C42\u5931\u8D25";
          reject(new Error(msg));
        }
      },
      fail: (err) => {
        const e = new Error(err && err.errMsg || "\u7F51\u7EDC\u9519\u8BEF");
        e.transport = true;
        reject(e);
      }
    });
  });
}
function fetchLine(lineCode) {
  return post("/line", { lineCode });
}
function fetchPlanTime(lineId) {
  return post("/detailPlanTime", { lineId });
}
function fetchRealTime(lineId) {
  return post("/detailData", { lineId });
}

// ── boundless/api 统一协议入口 ─────────────────────────────
// kebab-case action → 上游路径，与武汉公交实时API接口文档一一对应
const BOUNDLESS_ROUTES = {
  'line': '/line',
  'detail-data': '/detailData',
  'detail-plan-time': '/detailPlanTime',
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
  const upstreamPath = BOUNDLESS_ROUTES[action];
  if (!upstreamPath) {
    return { ok: false, error: 'unknown action: ' + action, code: '404', source: 'wuhanbus' };
  }
  try {
    const data = await post(upstreamPath, body);
    return { ok: true, data, source: 'wuhanbus', at: new Date().toISOString() };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e), code: '500', source: 'wuhanbus' };
  }
}

var stdin_default = {
  fetchLine,
  fetchPlanTime,
  fetchRealTime,
  boundlessFetch,
  decryptBusId
};
export {
  decryptBusId,
  decryptBusIds,
  stdin_default as default,
  fetchLine,
  fetchPlanTime,
  fetchRealTime,
  boundlessFetch,
  isBusIdReady,
  onBusIdReady,
  warmUp
};
