/**
 * Cloudflare Worker —— boundless/api 统一 API 协议转接服务
 *
 * 职责：把三个异构上游接口统一为 boundless/api 契约，前端只需对接一个入口，
 *       不再关心各上游的路径、鉴权方式与响应形状差异。
 *
 *   service=bus  → 武汉公交实时 API（customized.wuhanbus.com）
 *   service=auth → Vercel 账号认证 API（/api/auth）
 *   service=ops  → Vercel 车辆营运 API（/api/vehicle-ops）
 *
 * 统一请求：POST /boundless/api/:service/:action
 * 统一响应：{ ok: true, data, source, at } 或 { ok: false, error, code, source }
 *
 * 各服务鉴权方式保留（openId header / x-auth-token / x-api-key / Authorization Bearer），
 * 客户端按需传入，未传时使用环境变量默认值。
 *
 * 部署：wrangler deploy（见 deploy/wrangler-api.toml）
 * 环境变量（可选，未设置时使用默认值）：
 *   VERCEL_APP     → Vercel 应用地址（默认 https://boundless-whbis.vercel.app）
 *   BUS_UPSTREAM   → 武汉公交 API 直连地址（默认 customized.wuhanbus.com）
 *   OPENID         → 默认 openId（默认 wx_openid_dev_001）
 */

// ── 默认配置 ──────────────────────────────────────────────
const DEFAULT_VERCEL_APP = 'https://boundless-whbis.vercel.app'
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
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, openId, x-auth-token, x-api-key, Authorization',
  'Access-Control-Max-Age': '86400',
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

// ── bus 服务：武汉公交实时 API ────────────────────────────
// 上游仅支持 POST，路径写死为 /line /detailPlanTime /detailData
const BUS_PATHS = new Set(['/line', '/detailPlanTime', '/detailData'])

async function handleBus(request, env, action) {
  if (request.method !== 'POST') {
    return json(unifyErr('only POST allowed', '405', 'bus'), 405)
  }

  const upstreamBase = trimBase(env.BUS_UPSTREAM || DEFAULT_BUS_UPSTREAM)
  const upstreamPath = '/' + action

  if (!BUS_PATHS.has(upstreamPath)) {
    return json(unifyErr(`unknown bus action: ${action}`, '404', 'bus'), 404)
  }

  const clientBody = await readJson(request)
  if (clientBody === null) {
    return json(unifyErr('invalid JSON body', '400', 'bus'), 400)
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
}

// ── auth 服务：Vercel 账号认证 API ────────────────────────
// 上游仅支持 POST，action 从 body.action 读取（网关从路径注入）
async function handleAuth(request, env, action) {
  if (request.method !== 'POST') {
    return json(unifyErr('only POST allowed', '405', 'auth'), 405)
  }

  const upstreamBase = trimBase(env.VERCEL_APP || DEFAULT_VERCEL_APP) + '/api/auth'

  const clientBody = await readJson(request)
  if (clientBody === null) {
    return json(unifyErr('invalid JSON body', '400', 'auth'), 400)
  }

  // 注入 action（上游从 body.action 读取）
  const body = Object.assign({}, clientBody, { action })

  const headers = {
    'Content-Type': 'application/json',
  }

  // 转发 x-auth-token（change/reset 需要会话认证）
  const authToken = request.headers.get('x-auth-token')
  if (authToken) headers['x-auth-token'] = authToken

  try {
    const res = await fetch(upstreamBase, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })

    const payload = await res.json()

    if (payload && payload.ok === true) {
      return json(unifyOk({
        token: payload.token,
        account: payload.account,
        expiresAt: payload.expiresAt,
        source: payload.source,
      }, 'vercel-auth'))
    }

    return json(unifyErr(payload?.error || 'auth failed', '400', 'vercel-auth'))
  } catch (e) {
    return json(unifyErr(e.message || 'network error', '502', 'vercel-auth'), 502)
  }
}

// ── ops 服务：Vercel 车辆营运 API ─────────────────────────
// 上游通过 ?view= 分发，支持 GET（读）/ POST（写/触发）/ DELETE（删）
async function handleOps(request, env, action) {
  const upstreamBase = trimBase(env.VERCEL_APP || DEFAULT_VERCEL_APP) + '/api/vehicle-ops'
  const url = new URL(upstreamBase)
  url.searchParams.set('view', action)

  // 转发客户端查询参数（除 view 外，避免覆盖路径映射）
  const reqUrl = new URL(request.url)
  for (const [k, v] of reqUrl.searchParams) {
    if (k !== 'view') url.searchParams.set(k, v)
  }

  const headers = {
    'Content-Type': 'application/json',
  }

  // 转发鉴权头（x-api-key 写操作 / Authorization Bearer cron 触发）
  const apiKey = request.headers.get('x-api-key')
  if (apiKey) headers['x-api-key'] = apiKey

  const authHeader = request.headers.get('Authorization')
  if (authHeader) headers['Authorization'] = authHeader

  // POST / DELETE 可能有请求体
  let body = undefined
  if (request.method === 'POST' || request.method === 'DELETE') {
    const text = await request.text()
    if (text) body = text
  }

  try {
    const res = await fetch(url.toString(), {
      method: request.method,
      headers,
      body,
    })

    const payload = await res.json()

    // 上游有些响应带 ok 字段，有些不带；统一包装
    if (payload && payload.ok === true) {
      return json(unifyOk(payload, 'vercel-ops'))
    }
    if (payload && payload.error) {
      return json(unifyErr(payload.error, String(res.status), 'vercel-ops'), res.status)
    }
    // 无 ok/error 字段的成功响应（如 daily/vehicle/archive/vehicles 列表）
    return json(unifyOk(payload, 'vercel-ops'))
  } catch (e) {
    return json(unifyErr(e.message || 'network error', '502', 'vercel-ops'), 502)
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
        upstreams: {
          bus: trimBase(env.BUS_UPSTREAM || DEFAULT_BUS_UPSTREAM),
          auth: trimBase(env.VERCEL_APP || DEFAULT_VERCEL_APP) + '/api/auth',
          ops: trimBase(env.VERCEL_APP || DEFAULT_VERCEL_APP) + '/api/vehicle-ops',
        },
      }, 'gateway'))
    }

    // 路由匹配 /boundless/api/:service/:action
    const match = path.match(/^\/boundless\/api\/([^/]+)\/([^/]+?)\/?$/)
    if (!match) {
      return json(unifyErr('not found', '404', 'gateway'), 404)
    }

    const [, service, action] = match

    if (service === 'bus') return await handleBus(request, env, action)
    if (service === 'auth') return await handleAuth(request, env, action)
    if (service === 'ops') return await handleOps(request, env, action)

    return json(unifyErr(`unknown service: ${service}`, '404', 'gateway'), 404)
  },
}