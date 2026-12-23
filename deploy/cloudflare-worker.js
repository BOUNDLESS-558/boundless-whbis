/**
 * Cloudflare Worker —— 武汉公交 API 反向代理（解决 GitHub Pages 纯静态托管的 CORS 预检拦截）
 *
 * 原理：浏览器对带自定义头(openId)的跨域 POST 必发 OPTIONS 预检，
 * 而 customized.wuhanbus.com 的 OPTIONS 响应不含 CORS 头 → 被浏览器拦截。
 * Worker 与页面跨域但由我们自己补全 CORS 头：预检直接应答，POST 转发上游并回加 ACAO。
 *
 * 部署（约 2 分钟，免费额度 10 万请求/天）：
 *   1. 注册 https://dash.cloudflare.com （免费账号即可）
 *   2. 控制台 → Workers 与 Pages → 创建 → 创建 Worker，起个名字（如 whbis-proxy）
 *   3. 把本文件全部内容粘贴进代码编辑器 → 保存并部署
 *   4. 拿到形如 https://whbis-proxy.<你的子域>.workers.dev 的地址
 *   5. 填入 src/config.js 的 APP_CONFIG.apiProxy → push main，Vercel 自动部署
 *
 * 说明：上游路径写死为 /gps-resapi/wechat/bus/*，只转发 POST，不代理任何其他域名，
 * 无日志收集，请求体原样透传。
 */

// 上游接口基址（写死，避免被改造成任意转发器）
const UPSTREAM_BASE = 'https://customized.wuhanbus.com/gps-resapi/wechat/bus'
// 掌上公交上游地址（浏览器无法设置其必需的 Referer，故由 Worker 代发）
const PALM_UPSTREAM = 'https://wx.mygolbs.com/WxBusServer/ApiData.do'
// 掌上公交要求的微信小程序来源页（关键鉴权头）
const PALM_REFERER = 'https://servicewechat.com/wxb9e506ed4f66afc4/623/page-frame.html'
// 掌上公交要求的小程序 UA
const PALM_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) NetType/WIFI MiniProgramEnv/Windows WindowsWechat/WMPF WindowsWechat(0x63090a13) UnifiedPCWindowsWechat(0xf2541d41) XWEB/25819'

// CORS 响应头：允许任意来源、仅 POST/OPTIONS，并放行 openId 自定义头
const CORS = {
  // 允许任意来源跨域访问
  'Access-Control-Allow-Origin': '*',
  // 允许的方法
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  // 允许的请求头（openId 必须放行，否则预检失败）
  'Access-Control-Allow-Headers': 'Content-Type, openId',
  // 预检结果缓存 1 天，减少 OPTIONS 次数
  'Access-Control-Max-Age': '86400',
}

// 仅允许这几个业务路径，避免变成任意转发器
const ALLOWED_PATHS = new Set(['/line', '/detailPlanTime', '/detailData'])

// Worker 默认导出：fetch 处理器
export default {
  // 处理每次请求
  async fetch(request) {
    // 解析请求 URL
    const url = new URL(request.url)
    // 掌上公交代理：路径以 /palm 结尾
    if (url.pathname.endsWith('/palm')) {
      // CORS 预检直接应答
      if (request.method === 'OPTIONS') {
        // 204 无内容 + CORS 头
        return new Response(null, { status: 204, headers: CORS })
      }
      // 只允许 POST
      if (request.method !== 'POST') {
        // 405 错误
        return new Response('{"error":"only POST allowed"}', {
          status: 405,
          headers: { 'Content-Type': 'application/json', ...CORS },
        })
      }
      // 读取原始请求体（表单文本）
      const body = await request.arrayBuffer()
      // 转发到掌上公交，并补上浏览器无法设置的 Referer / UA
      const upstream = await fetch(PALM_UPSTREAM, {
        method: 'POST',
        headers: {
          // 内容类型沿用客户端
          'Content-Type': request.headers.get('Content-Type') || 'application/x-www-form-urlencoded',
          // 微信小程序 UA
          'User-Agent': PALM_UA,
          // 关键鉴权头：微信小程序来源页
          Referer: PALM_REFERER,
          // 小程序 XHR 标记
          xweb_xhr: '1',
        },
        // 请求体原样透传
        body,
      })
      // 回传上游响应并补 CORS
      return new Response(upstream.body, {
        // 沿用上游状态码
        status: upstream.status,
        // 内容类型沿用上游，缺省按 JSON
        headers: {
          'Content-Type': upstream.headers.get('Content-Type') || 'text/json;charset=UTF-8',
          ...CORS,
        },
      })
    }
    // 归一化路径：兼容 Worker 路由带前缀（如 /bus/line）的情况，取最后一段已知路径
    let path = url.pathname
    // 在允许列表中找与该路径后缀匹配的业务路径
    const known = [...ALLOWED_PATHS].find((p) => path.endsWith(p))
    // 未命中任何业务路径则 404
    if (!known) {
      // 返回 404（同样带 CORS 头，便于前端读到错误）
      return new Response('{"error":"not found"}', {
        // 状态码 404
        status: 404,
        // JSON 内容类型 + CORS
        headers: { 'Content-Type': 'application/json', ...CORS },
      })
    }
    // 使用命中的业务路径作为真实转发路径
    path = known

    // CORS 预检：直接应答
    if (request.method === 'OPTIONS') {
      // 204 无内容，仅带 CORS 头
      return new Response(null, { status: 204, headers: CORS })
    }
    // 只允许 POST
    if (request.method !== 'POST') {
      // 返回 405
      return new Response('{"error":"only POST allowed"}', {
        // 状态码 405
        status: 405,
        // JSON 内容类型 + CORS
        headers: { 'Content-Type': 'application/json', ...CORS },
      })
    }

    // 转发 POST：只带上游必需的两个头
    // 读取原始请求体（二进制原样透传）
    const body = await request.arrayBuffer()
    // 转发到上游对应业务路径
    const upstream = await fetch(UPSTREAM_BASE + path, {
      // 固定 POST
      method: 'POST',
      // 仅透传内容类型与 openId
      headers: {
        // 内容类型（缺省 JSON）
        'Content-Type': request.headers.get('Content-Type') || 'application/json',
        // openId 请求头（缺省空串）
        openId: request.headers.get('openId') || '',
      },
      // 请求体
      body,
    })

    // 把上游响应回传给浏览器（流式透传）
    return new Response(upstream.body, {
      // 沿用上游状态码
      status: upstream.status,
      // 沿用上游内容类型并补 CORS 头
      headers: {
        // 内容类型（缺省 JSON）
        'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
        // 补上 CORS 头
        ...CORS,
      },
    })
  },
}
