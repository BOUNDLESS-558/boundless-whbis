#!/usr/bin/env node
// 标签重叠体检：逐个 rect 比对 .stop-label / .bus-label / 车辆圆点，输出重叠对。
// 用法：node scripts/probes/probe-label-overlap.mjs "页面地址" [等待秒数] [--mobile]
// 共享基础设施见 probe-lib.mjs（浏览器启动 / CDP 连接 / 页面初始化）。

// 导入探针共享模块（浏览器启动、CDP 连接、页面初始化、登录态注入）
import { launchBrowser, awaitCDP, createCDP, setupPage, sleep } from './probe-lib.mjs'

// CDP 调试端口（与其它探针错开）
const PORT = 9338
// 临时用户数据目录名（放在 os.tmpdir() 下）
const PROFILE = 'edge-overlap-prof'
// 被测页面地址（命令行第 1 个参数）
const URL_PAGE = process.argv[2]
// 页面等待秒数，默认 22
const WAIT = Number(process.argv[3] || 22)
// 是否按移动端视口测量（--mobile）
const MOBILE = process.argv.includes('--mobile')

// 未给页面地址则直接报错退出
if (!URL_PAGE) { console.error('请提供页面地址'); process.exit(1) }

// 拉起无头 Edge（复用 probe-lib 的 launchBrowser）
const child = launchBrowser(PORT, PROFILE)

// 拉取调试目标列表，等待 CDP 就绪
const wsUrl = await awaitCDP(PORT)
// 始终没拿到 ws 地址 → 报错、杀浏览器并退出
if (!wsUrl) { console.error('CDP 未就绪'); child.kill(); process.exit(1) }

// 建立与页面的 WebSocket 连接
const ws = new WebSocket(wsUrl)
// 创建 CDP send 函数（复用 probe-lib 的 createCDP）
const { send } = createCDP(ws)

// CDP 连接建立后开始量测
ws.onopen = async () => {
  // 页面初始化：启用域、注入登录态、可选移动端视口、导航、等待渲染（复用 probe-lib 的 setupPage）
  await setupPage(send, URL_PAGE, { mobile: MOBILE, waitMs: WAIT * 1000 })

  // 页面侧量测表达式：收集标签矩形并两两判重叠
  const expression = `(() => {
    const rects = (sel) => [...document.querySelectorAll(sel)].map((el) => {
      const r = el.getBoundingClientRect();
      return { text: el.innerText.trim(), x1: r.left, y1: r.top, x2: r.right, y2: r.bottom };
    }).filter((r) => r.text);
    const stops = rects('.stop-label');
    const buses = rects('.bus-label');
    const dots = [...document.querySelectorAll('.schematic svg g > circle[r="6.5"], .schematic svg g > circle[r="9"]')].map((c) => {
      const r = c.getBoundingClientRect();
      return { x1: r.left, y1: r.top, x2: r.right, y2: r.bottom };
    });
    const hit = (a, b) => !(a.x2 <= b.x1 || b.x2 <= a.x1 || a.y2 <= b.y1 || b.y2 <= a.y1);
    const pad = (r, p) => ({ ...r, x1: r.x1 - p, y1: r.y1 - p, x2: r.x2 + p, y2: r.y2 + p });
    const out = { stopCount: stops.length, busCount: buses.length, stopVsStop: [], stopVsBus: [], busVsBus: [], stopVsDot: [] };
    const brief = (r) => [r.text, Math.round(r.x1), Math.round(r.y1), Math.round(r.x2), Math.round(r.y2)];
    for (let i = 0; i < stops.length; i++) {
      for (let j = i + 1; j < stops.length; j++) {
        if (hit(pad(stops[i], 1), pad(stops[j], 1))) out.stopVsStop.push([brief(stops[i]), brief(stops[j])]);
      }
    }
    stops.forEach((s) => {
      buses.forEach((b) => { if (hit(pad(s, 1), pad(b, 2))) out.stopVsBus.push([brief(s), brief(b)]); });
      dots.forEach((d) => { if (hit(pad(s, 0), pad(d, 2))) out.stopVsDot.push(s.text); });
    });
    for (let i = 0; i < buses.length; i++) {
      for (let j = i + 1; j < buses.length; j++) {
        if (hit(pad(buses[i], 0), pad(buses[j], 0))) out.busVsBus.push([brief(buses[i]), brief(buses[j])]);
      }
    }
    out.stops = stops.map((s) => s.text);
    out.buses = buses.map((b) => b.text);
    return out;
  })()`
  // 在页面上下文执行重叠量测并取回结果
  const res = await send('Runtime.evaluate', { expression, returnByValue: true })
  // 打印量测结果（缩进 JSON）
  console.log(JSON.stringify(res.result && res.result.value, null, 1))
  // AGENTS.md：探针不产出任何文件——不调 captureScreenshot、不写盘，量测值已在上面打印
  ws.close()
  // 杀掉浏览器进程
  child.kill()
  // 正常退出
  process.exit(0)
// ws.onopen 回调结束
}