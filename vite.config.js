// 导入 Vite 配置定义函数
import { defineConfig } from 'vite'
// 导入 uni-app 的 Vite 插件（多端编译核心）
import uni from '@dcloudio/vite-plugin-uni'
// https://vitejs.dev/config/
export default defineConfig({
  // 插件列表（uni-app 插件驱动多端编译）
  plugins: [
    // 注册 uni-app 插件
    uni(),
  // 插件列表结束
  ],
  // H5 本地开发跨域代理：将 /api 代理到武汉公交接口服务
  server: {
    // 绑定所有网卡（IPv4 + IPv6）：避免只绑 ::1 时，localhost 被解析到 127.0.0.1
    // 或局域网/手机访问时连不上（表现为 ERR_CONNECTION_TIMED_OUT）
    host: true,
    // 开发服务器端口
    port: 5173,
    // 请求代理规则
    proxy: {
      // 掌上公交 API：上游按微信小程序 Referer 鉴权，浏览器 fetch 无法设置该头，由 dev server 代发
      '/palm-api': {
        // 代理目标：掌上公交接口域名
        target: 'https://wx.mygolbs.com',
        // 改写 Host 头
        changeOrigin: true,
        // URL 重写：/palm-api 前缀换成真实接口路径
        rewrite: (p) => p.replace(/^\/palm-api/, '/WxBusServer/ApiData.do'),
        // 补齐上游要求的来源页与 UA（浏览器禁止脚本设置这两个头）
        headers: {
          Referer: 'https://servicewechat.com/wxb9e506ed4f66afc4/623/page-frame.html',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) NetType/WIFI MiniProgramEnv/Windows WindowsWechat/WMPF WindowsWechat(0x63090a13) UnifiedPCWindowsWechat(0xf2541d41) XWEB/25819',
        },
      // /palm-api 代理规则结束
      },
      // 车辆营运 API（Vercel Serverless + Neon，含全市快照 /api/vehicle-ops?view=city-snapshot）。
      // 本地 dev 没有这个路由（vite 只代理了 /api 给公交接口），loadServerSnapshot 只能拿到空缓存；
      // 把它代理到 Vercel 预览地址，让本地全市视图也能读到真实快照（只读 GET，不需要 x-api-key）。
      // ⚠ 必须写在 /api 前面：vite/http-proxy 按首次匹配，/api/vehicle-ops 也会被 /api 前缀命中，
      // 后放会被上游公交接口吞掉（3014 类错误）。
      '/api/vehicle-ops': {
        // 代理目标：Vercel 部署的预览站点（main push 自动重建）
        target: 'https://boundless-whbis.vercel.app',
        changeOrigin: true,
      // /api/vehicle-ops 代理规则结束
      },
      // 把 /api 代理到武汉公交上游接口
      '/api': {
        // 代理目标：武汉公交实时接口域名
        target: 'https://customized.wuhanbus.com',
        // 改写 Origin 头，绕过上游跨域限制
        changeOrigin: true,
        // URL 重写：/api 前缀换成真实接口路径
        rewrite: (p) => p.replace(/^\/api/, '/gps-resapi/wechat/bus'),
      // /api 代理规则结束
      },
      // 把 /static 代理到线上站点（本地复用线上静态资产）
      '/static': {
        // 代理目标：生产站点域名
        target: 'https://boundless-whbis.vercel.app',
        // 改写 Origin 头
        changeOrigin: true,
        // 禁用 SSL 证书验证（开发模式下可跳过证书验证，避免 HTTPS 连接失败）
        secure: false,
      // /static 代理规则结束
      },
    // 代理规则对象结束
    },
    // 探针脚本会把日志与截图写到 .openchamber，打包产物写到 dist；
    // 不排除的话 vite 会去 watch 这些文件，探针正在写入时抛 EBUSY 并直接杀掉 dev server。
    watch: {
      // 忽略探针日志、构建产物与 IDE 目录，防止写入时 EBUSY 杀掉 dev server
      ignored: ['**/.openchamber/**', '**/dist/**', '**/.idea/**'],
    // 监视配置结束
    },
  // 服务器配置结束
  },
// 配置对象与 defineConfig 调用结束
})
