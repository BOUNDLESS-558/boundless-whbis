/**
 * 方向配色体检：打开首页「实时线路」视图，分别读回「上行 / 下行」的线路带与方向徽标实际渲染色。
 * 用法：node scripts/probes/probe-line-colors.mjs [线路号]
 * 依赖：先 npm run dev:h5，并用 PROBE_BASE 指定地址（默认 http://localhost:5176/boundless-whbis/）
 */
// 导入 Node 子进程模块（启动无头浏览器）
import { spawn } from 'node:child_process'
// 导入 Node 文件系统模块
import fs from 'node:fs'
// 导入 Node 路径模块
import path from 'node:path'
// 导入登录态注入辅助（复用 probe-auth 的实现）
import { seedLogin } from './probe-auth.mjs'

// 待体检的线路号（命令参数，缺省 337）
const LINE_NO = process.argv[2] || '337'
// 探针目标地址（PROBE_BASE 可覆盖）
const BASE = process.env.PROBE_BASE || 'http://localhost:5176/boundless-whbis/'
// 本机 Edge 可执行文件路径
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
// CDP 调试端口
const PORT = 9339
// 临时用户数据目录（每次运行前清空）
const PROFILE = path.join(process.env.TMP || '.', 'edge-line-prof')
// 毫秒级 sleep 工具
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 清空临时用户目录，保证干净会话
fs.rmSync(PROFILE, { recursive: true, force: true })

// 首页深链：view=stops 直接落「实时线路」视图（线路带 + 方向分段都在 LineStops 组件里）
const URL_PAGE = `${BASE}#/pages/map/map?view=stops&lineCode=420100-${LINE_NO}-0&direction=0&lineName=${encodeURIComponent(LINE_NO + '路')}`

// 启动无头 Edge
const child = spawn(EDGE, [
  // 无头模式 / 禁用 GPU / 关闭沙箱
  '--headless=new', '--disable-gpu', '--no-sandbox',
  // 开启 CDP 调试端口
  `--remote-debugging-port=${PORT}`,
  // 指定独立用户数据目录
  `--user-data-dir=${PROFILE}`,
  // 窗口尺寸
  '--window-size=1440,900',
  // 初始空白页
  'about:blank',
// 启动参数结束（忽略 stdio）
], { stdio: 'ignore' })

// 待连接的 WebSocket 地址
let wsUrl = null
// 最多轮询 40 次等待 CDP 就绪
for (let i = 0; i < 40; i++) {
  // 轮询 try 开始
  try {
    // 拉取调试目标列表
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
    // 找第一个 page 类型目标
    const page = list.find((t) => t.type === 'page')
    // 找到则记录 WebSocket 地址并跳出
    if (page) { wsUrl = page.webSocketDebuggerUrl; break }
  // 轮询异常分支
  } catch (e) { /* retry */ }
  // 等待 250ms 后重试
  await sleep(250)
// 轮询循环结束
}
// CDP 未就绪则杀进程退出
if (!wsUrl) { console.error('CDP 未就绪'); child.kill(); process.exit(1) }

// 建立 WebSocket 连接
const ws = new WebSocket(wsUrl)
// 消息自增 id
let id = 0
// 待响应回调表（id → resolve）
const pending = new Map()
// 发送 CDP 命令
const send = (method, params = {}) => {
  // 分配消息 id
  const mid = ++id
  // 发送 JSON 消息
  ws.send(JSON.stringify({ id: mid, method, params }))
  // 返回等待响应的 Promise
  return new Promise((r) => pending.set(mid, r))
// send 结束
}
// 收到消息回调
ws.onmessage = (ev) => {
  // 解析消息
  const m = JSON.parse(ev.data)
  // 有 id 且存在等待者则回填结果并清理
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id) }
// 消息回调结束
}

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

// AGENTS.md：探针不产出任何文件。shot() 保留为空实现，调用点不动。
async function shot(name) {
  // 空实现
  return null
// shot 结束
}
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
  // 启用 Page 域
  await send('Page.enable')
  // 启用 Runtime 域
  await send('Runtime.enable')
  // 注入登录态（避免被登录页拦截）
  await seedLogin({ send, evalV, BASE, sleep })
  // 跳转到深链页面
  await send('Page.navigate', { url: URL_PAGE })
  // 等待页面渲染完成
  await sleep(9000)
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
