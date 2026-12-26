#!/usr/bin/env node
// 方向配色体检：打开首页「实时线路」视图，分别读回「上行 / 下行」的线路带与方向徽标实际渲染色。
// 用法：node scripts/probes/probe-line-colors.mjs [线路号]
// 依赖：先 npm run dev:h5，并用 PROBE_BASE 指定地址（默认 http://localhost:5176/boundless-whbis/）
// 共享基础设施见 probe-lib.mjs（浏览器启动 / CDP 连接 / 页面初始化）。

// 导入探针共享模块（浏览器启动、CDP 连接、页面初始化、登录态注入）
import { launchBrowser, awaitCDP, createCDP, setupPage, shot, sleep } from './probe-lib.mjs'

// 待体检的线路号（命令参数，缺省 337）
const LINE_NO = process.argv[2] || '337'
// 探针目标地址（PROBE_BASE 可覆盖）
const BASE = process.env.PROBE_BASE || 'http://localhost:5176/boundless-whbis/'
// CDP 调试端口（与其它探针错开）
const PORT = 9339
// 临时用户数据目录名（放在 os.tmpdir() 下）
const PROFILE = 'edge-line-prof'

// 首页深链：view=stops 直接落「实时线路」视图（线路带 + 方向分段都在 LineStops 组件里）
const URL_PAGE = `${BASE}#/pages/map/map?view=stops&lineCode=420100-${LINE_NO}-0&direction=0&lineName=${encodeURIComponent(LINE_NO + '路')}`

// 拉起无头 Edge（复用 probe-lib 的 launchBrowser）
const child = launchBrowser(PORT, PROFILE)

// 拉取调试目标列表，等待 CDP 就绪
const wsUrl = await awaitCDP(PORT)
// CDP 未就绪则杀进程退出
if (!wsUrl) { console.error('CDP 未就绪'); child.kill(); process.exit(1) }

// 建立 WebSocket 连接
const ws = new WebSocket(wsUrl)
// 创建 CDP send 函数（复用 probe-lib 的 createCDP）
const { send } = createCDP(ws)

// 读回线路带 / 站点圆点 / 方向徽标的计算样式，确认 CSS 变量真的落到方向色上
const READ = `(() => {
  const cs = (el, prop) => (el ? (getComputedStyle(el).getPropertyValue(prop) || getComputedStyle(el)[prop] || '') : '');
  const strip = document.querySelector('.route-strip');
  const seg = document.querySelector('.seg');
  const dot = [...document.querySelectorAll('.dot')].find((d) => !d.className.includes('terminal'));
  const term = document.querySelector('.dot.terminal');
  // 方向分段要限定在控制卡内，否则会同页顶栏 LineSearch 的视图分段（同为 .seg-tab）撞车
  const on = [...document.querySelectorAll('.mod-ctrl .seg-tab')].find((x) => x.className.includes('on'));
  return {
    stripClass: strip ? strip.className : null,
    vars: strip ? { a: cs(strip, '--line-a'), ring: cs(strip, '--ring') } : null,
    segBg: cs(seg, 'background-image').slice(0, 90),
    dotBorder: cs(dot, 'border-top-color'),
    termFill: cs(term, 'background-color'),
    termRing: cs(term, 'border-top-color'),
    activeTab: on ? on.innerText.trim() : null,
    activeTabBg: cs(on, 'background-image').slice(0, 90),
    nodes: document.querySelectorAll('.node').length,
  };
})()`

// 切换方向分段（上行 / 下行）
async function clickDir(text) {
  // 在控制卡内按文案点击分段按钮
  await send('Runtime.evaluate', {
    // 表达式：找到含指定文案的分段并点击
    expression: `(() => { const b=[...document.querySelectorAll('.mod-ctrl .seg-tab')].find(x=>x.innerText.trim().includes('${text}')); if(b){b.click(); return 'ok'} return 'not-found' })()`,
    // 按值返回
    returnByValue: true,
  // 点击调用结束
  })
  // 等待地图重绘完成
  await sleep(4500)
// clickDir 结束
}

// 连接建立后开始体检
ws.onopen = async () => {
  // 页面初始化：启用域、注入登录态、导航、等待渲染（复用 probe-lib 的 setupPage）
  await setupPage(send, URL_PAGE, { waitMs: 9000 })
  // 输出上行分隔标题
  console.log('--- 上行')
  // 读取上行样式快照
  const up = await send('Runtime.evaluate', { expression: READ, returnByValue: true })
  // 输出上行结果
  console.log(JSON.stringify(up.result && up.result.value, null, 1))
  // 截图占位（不落盘）
  await shot(`colors-line-up-${LINE_NO}.jpg`)
  // 切换到下行
  await clickDir('下行')
  // 输出下行分隔标题
  console.log('--- 下行')
  // 读取下行样式快照
  const down = await send('Runtime.evaluate', { expression: READ, returnByValue: true })
  // 输出下行结果
  console.log(JSON.stringify(down.result && down.result.value, null, 1))
  // 截图占位（不落盘）
  await shot(`colors-line-down-${LINE_NO}.jpg`)
  // 关闭连接、杀浏览器并退出
  ws.close(); child.kill(); process.exit(0)
// onopen 结束
}