<script>
import { warmUp } from './utils/api.ts'
import { warmUpBusNumber } from './utils/busNumber.ts'
import { applySkin, applyAccent, applyFont } from './utils/settings.ts'
// #ifdef H5
import { assetUrl } from './utils/asset.ts'
// #endif

export default {
  onLaunch: function () {
    // 启动时后台构建车辆编号字典（分片执行，不阻塞界面）
    warmUp()
    // 后台预加载完整自编号映射表（含车型字母，走 HTTP 缓存）
    warmUpBusNumber()
    // 皮肤：统一应用黑色到 <html data-skin>
    applySkin()
    // 主题色：把（可能自定义过的）强调色变量族挂到 <html>，全站按钮/页签/选中态跟随
    applyAccent()
    // 界面字体：按设置注入 webfont CSS 并写 --boundless-app-font（选过的字体启动即恢复）
    applyFont()
    // #ifdef H5
    // 子路径部署（如 GitHub Pages /repo/）时，将基址感知的背景图写入 CSS 变量
    document.documentElement.style.setProperty('--boundless-app-bg-image', `url("${assetUrl('/static/img/brand/background.jpg')}")`)
    // favicon 同样基址感知（manifest 生成的 link 带的是站点根绝对路径）
    const fav = document.querySelector('link[rel="icon"]')
    if (fav) fav.setAttribute('href', assetUrl('/static/img/brand/logo.png'))
    // #endif
  },
  onShow: function () {},
  onHide: function () {},
}
</script>

<style>
/* 全局主题：现代极光渐变背景 + 精致字体 */

/* 主题色变量族默认值（= 历史靛蓝配色），挂在 :root（即 documentElement）。
   注意：必须放 :root 而非 page —— settings.applyAccent() 把用户选择写到 documentElement，
   若 page 也声明默认值，会作为更近的祖先遮蔽 <html> 上的改动，导致选色无反应。*/
::root {
  --boundless-ac: #6366f1;
  --boundless-ac-hi: #818cf8;
  --boundless-ac-deep: #4f46e5;
  --boundless-ac-text: #c7d2fe;
  --boundless-ac-2: #06b6d4;
  --boundless-ac-rgb: 99, 102, 241;
  --boundless-ac2-rgb: 6, 182, 212;
}
page {
  /* 字体随「账号与设置 → 界面字体」切换：--boundless-app-font 挂在 <html>（settings.applyFont），
     未设置时回退到历史系统栈，与逐字一致 */
  font-family: var(--boundless-app-font, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'HarmonyOS Sans SC',
    'Source Han Sans CN', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Segoe UI', Roboto,
    Helvetica, Arial, sans-serif);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
  color: #eef1ff;
  background-color: #070b18;
  /* 背景图 + 深色遮罩（保证文字可读）+ 底部渐变兑底 */
  background-image:
    linear-gradient(rgba(7, 11, 24, 0.62), rgba(7, 11, 24, 0.72)),
    var(--boundless-app-bg-image, url('/static/img/brand/background.jpg')),
    linear-gradient(160deg, #070b18 0%, #0b1130 46%, #080d1e 100%);
  background-size: cover, cover, auto;
  background-position: center, center, center;
  background-repeat: no-repeat, no-repeat, no-repeat;
  background-attachment: fixed;
  min-height: 100vh;
}

/* 文字选中效果 */
:::selection {
  background: rgba(var(--boundless-ac-rgb), 0.45);
  color: #ffffff;
}

/* ── 统一滚动条：所有面板 / 列表共用一套细窄半透明风格（与深色玻璃面板协调）──
   rpx 在 ::-webkit-scrollbar 伪元素上不一定被编译，故用 px 直接定宽 */
* {
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.26) transparent;
}
::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.26);
  border-radius: 999px;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.42);
}
::-webkit-scrollbar-corner {
  background: transparent;
}

</style>