/**
 * 标签重叠体检：逐个 rect 比对 .stop-label / .bus-label / 车辆圆点，输出重叠对
 * 用法：node scripts/probes/probe-label-overlap.mjs "页面地址" [等待秒数] [--mobile]
 */
// 导入子进程启动器（拉起无头 Edge）
import { spawn } from 'node:child_process'
// 导入文件系统模块（清理临时 profile）
import fs from 'node:fs'
// 导入系统模块（取临时目录）
import os from 'node:os'
// 导入路径模块
import path from 'node:path'
// 复用登录态注入工具（跳过登录页）
import { seedLogin } from './probe-auth.mjs'

// 无头 Edge 可执行文件路径
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
// CDP 调试端口（与其它探针错开）
const PORT = 9338
// 被测页面地址（命令行第 1 个参数）
const URL_PAGE = process.argv[2]
// 页面等待秒数，默认 22
const WAIT = Number(process.argv[3] || 22)
// 是否按移动端视口测量（--mobile）
const MOBILE = process.argv.includes('--mobile')
// 临时浏览器用户数据目录
const PROFILE = path.join(os.tmpdir(), 'edge-overlap-prof')
// sleep 工具：ms 毫秒后兑现的 Promise
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 启动前清空上次的临时 profile
fs.rmSync(PROFILE, { recursive: true, force: true })

// 未给页面地址则直接报错退出
if (!URL_PAGE) { console.error('请提供页面地址'); process.exit(1) }

// 拉起无头 Edge（独立 profile + 固定调试端口）
const child = spawn(EDGE, [
  // 无头模式 + 关 GPU + 关沙箱
  '--headless=new', '--disable-gpu', '--no-sandbox',
  // 指定 CDP 调试端口
  `--remote-debugging-port=${PORT}`,
  // 指定独立用户数据目录
  `--user-data-dir=${PROFILE}`,
  // 固定窗口尺寸（PC 版布局）
  '--window-size=1440,900',
  // 起始为空白页，稍后手动导航
  'about:blank',
// 不接管子进程输出
], { stdio: 'ignore' })

// 保存页面 WebSocket 调试地址
let wsUrl = null
// 最多轮询 40 次等待 CDP 就绪
for (let i = 0; i < 40; i++) {
  // 尝试拉取调试目标列表
  try {
    // 请求 /json/list 获取全部调试目标
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
    // 取第一个 page 类型目标
    const page = list.find((t) => t.type === 'page')
    // 拿到目标即记录 ws 地址并跳出轮询
    if (page) { wsUrl = page.webSocketDebuggerUrl; break }
  // 请求失败（CDP 尚未监听）静默重试
  } catch (e) { /* retry */ }
  // 每轮间隔 250ms
  await sleep(250)
// 轮询循环结束
}
// 始终没拿到 ws 地址 → 报错、杀浏览器并退出
if (!wsUrl) { console.error('CDP 未就绪'); child.kill(); process.exit(1) }

// 建立与页面的 WebSocket 连接
const ws = new WebSocket(wsUrl)
// CDP 消息自增 id
let id = 0
// 待回包回调表：id → resolve
const pending = new Map()
// 发送一条 CDP 命令并等待其回包
const send = (method, params = {}) => {
  // 生成本次消息 id
  const mid = ++id
  // 把命令帧发给浏览器
  ws.send(JSON.stringify({ id: mid, method, params }))
  // 登记回调，回包时兑现
  return new Promise((r) => pending.set(mid, r))
// send 定义结束
}
// 接收 CDP 回包
ws.onmessage = (ev) => {
  // 解析回包 JSON
  const m = JSON.parse(ev.data)
  // 有 id 且登记过 → 取出回调、传结果、删登记
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id) }
// onmessage 定义结束
}

// CDP 连接建立后开始量测
ws.onopen = async () => {
  // 启用 Page 域
  await send('Page.enable')
  // 启用 Runtime 域
  await send('Runtime.enable')
  // 注入登录态（基址取 URL 的 # 之前部分）
  await seedLogin({ send, BASE: URL_PAGE.split('#')[0], sleep })
  // 移动端模式：切换到 390×844 视口
  if (MOBILE) await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  // 导航到目标页面
  await send('Page.navigate', { url: URL_PAGE })
  // 等指定秒数让页面渲染稳定
  await sleep(WAIT * 1000)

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
