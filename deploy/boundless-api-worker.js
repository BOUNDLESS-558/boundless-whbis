/**
 * Cloudflare Worker —— boundless/api 统一 API 协议转接服务
 *
 * 职责：把武汉公交实时 API 的四个接口（/line /detailData /detailPlanTime /station）
 *       统一为单一入口 POST /boundless/api/:action，响应统一为 { ok, data|error, source, at }。
 *       前端只需对接一个入口，不再关心各接口的路径、参数名与响应形状差异。
 *
 *   action=line            → POST /line           （线路及站点信息）
 *   action=detail-data     → POST /detailData      （在线运营车辆实时 GPS）
 *   action=detail-plan-time → POST /detailPlanTime  （计划发车班次/时刻表）
 *   action=station         → POST /station         （站点实时信息，途经线路+即将到站）
 *
 * 统一请求：POST /boundless/api/:action
 * 统一响应：{ ok: true, data, source, at } 或 { ok: false, error, code, source }
 *
 * 各接口鉴权方式一致（openId header），由网关统一透传；未传时使用环境变量默认值。
 *
 * 部署：wrangler deploy（见 deploy/wrangler-api.toml）
 * 环境变量（可选，未设置时使用默认值）：
 *   BUS_UPSTREAM → 武汉公交 API 地址（默认 https://customized.wuhanbus.com/gps-resapi/wechat/bus）
 *   OPENID       → 默认 openId（默认 wx_openid_dev_001）
 */

// ── 默认配置 ──────────────────────────────────────────────
const DEFAULT_BUS_UPSTREAM = 'https://customized.wuhanbus.com/gps-resapi/wechat/bus'
const DEFAULT_OPENID = 'wx_openid_dev_001'

// 武汉公交 API 请求体基础字段（与 src/config.js 保持一致）
const BUS_BASE_BODY = {
  cityCode: '420100',
  xiaomaAppId: 'wxaa1d01cdc96a2c0c',
  appKey: 'A0CADFE6F3B914A2',
  appType: 4,
  codeType: 1,
  channelId: 23000003,
  appSource: 2,
}

// ── CORS ──────────────────────────────────────────────────
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, openId',
  'Access-Control-Max-Age': '86400',
}

// ── 路由表：boundless/api action → 上游路径 ────────────────
// kebab-case 命名，与前端 fetchLine / fetchRealTime / fetchPlanTime 对应
const ACTION_MAP = {
  'line': '/line',
  'detail-data': '/detailData',
  'detail-plan-time': '/detailPlanTime',
  'station': '/station',
}

// ── 响应归一化 ────────────────────────────────────────────
function unifyOk(data, source) {
  return { ok: true, data, source, at: new Date().toISOString() }
}

function unifyErr(error, code, source) {
  return { ok: false, error: String(error || 'unknown error'), code: code || '500', source }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  })
}

// ── 工具 ──────────────────────────────────────────────────
function trimBase(u) {
  return String(u).replace(/\/+$/, '')
}

async function readJson(request) {
  try {
    const text = await request.text()
    if (!text) return {}
    return JSON.parse(text)
  } catch (e) {
    return null
  }
}

// ── 主入口 ────────────────────────────────────────────────
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    const path = url.pathname

    // CORS 预检：直接应答
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS })
    }

    // 健康检查：GET /boundless/api/health
    if (path === '/boundless/api/health' || path === '/boundless/api/health/') {
      return json(unifyOk({
        service: 'boundless-api',
        upstream: trimBase(env.BUS_UPSTREAM || DEFAULT_BUS_UPSTREAM),
        actions: Object.keys(ACTION_MAP),
      }, 'gateway'))
    }

    // 路由匹配 /boundless/api/:action
    const match = path.match(/^\/boundless\/api\/([^/]+?)\/?$/)
    if (!match) {
      return json(unifyErr('not found', '404', 'gateway'), 404)
    }

    const action = match[1]
    const upstreamPath = ACTION_MAP[action]
    if (!upstreamPath) {
      return json(unifyErr(`unknown action: ${action}`, '404', 'gateway'), 404)
    }

    // 仅支持 POST
    if (request.method !== 'POST') {
      return json(unifyErr('only POST allowed', '405', 'gateway'), 405)
    }

    const upstreamBase = trimBase(env.BUS_UPSTREAM || DEFAULT_BUS_UPSTREAM)
    const clientBody = await readJson(request)
    if (clientBody === null) {
      return json(unifyErr('invalid JSON body', '400', 'gateway'), 400)
    }

    // 合并基础字段（客户端可覆盖）
    const body = Object.assign({}, BUS_BASE_BODY, clientBody)
    const openId = request.headers.get('openId') || env.OPENID || DEFAULT_OPENID

    // 带退避重试的转发（429/5xx/网络错误重试一次，间隔 1s）
    let lastErr = null
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(upstreamBase + upstreamPath, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            openId,
          },
          body: JSON.stringify(body),
        })

        const payload = await res.json()

        // 响应判据：payload.success===true && payload.msg.code==='20000'
        if (payload && payload.success === true && payload.msg && payload.msg.code === '20000') {
          return json(unifyOk(payload.data, 'wuhanbus'))
        }

        // 业务错误（非 20000），不重试直接返回
        const msg = (payload && payload.msg && payload.msg.message) || 'request failed'
        return json(unifyErr(msg, payload?.msg?.code || '400', 'wuhanbus'))
      } catch (e) {
        lastErr = e
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 1000))
          continue
        }
      }
    }

    return json(unifyErr(lastErr?.message || 'network error', '502', 'wuhanbus'), 502)
  },
}