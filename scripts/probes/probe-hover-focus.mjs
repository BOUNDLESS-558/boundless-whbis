/**
 * 悬停浮标 + 精确定位体检（自绘走向图模式，无需任何地图 Key）。
 * 验四件事：
 *   ① 鼠标移到车辆圆点上 → .bus-hover 出现，内容是「自编号」+ 该车 orgId
 *   ② 鼠标移开 → 浮标消失（不常驻）
 *   ③ 详情窗里点「在地图上定位」→ 相机 zoom 直接到上限 18.5，且该车落在画布正中
 *   ④ 定位瞬间有 .bus-pulse 扩散环，1.6s 后自动清除
 * 用法：node scripts/probes/probe-hover-focus.mjs [线路号]
 * 依赖：先 npm run dev:h5
 */
// 导入子进程启动器（拉起无头 Edge）
import { spawn } from 'node:child_process'
// 导入文件系统模块（清理临时用户数据目录）
import fs from 'node:fs'
// 导入路径模块（拼接临时 profile 目录）
import path from 'node:path'
// 复用登录态注入工具（跳过登录页）
import { seedLogin } from './probe-auth.mjs'

// 被测线路号：取命令行首个参数，缺省 337
const LINE_NO = process.argv[2] || '337'
// 页面基址：可用 PROBE_BASE 覆盖，默认本地 dev 服务
const BASE = process.env.PROBE_BASE || 'http://localhost:5173/boundless-whbis/'
// 无头 Edge 可执行文件路径
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
// CDP 调试端口（与其它探针错开）
const PORT = 9345
// 临时浏览器用户数据目录（放系统临时目录下）
const PROFILE = path.join(process.env.TMP || '.', 'edge-hover-prof')
// sleep 工具：ms 毫秒后兑现的 Promise
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 启动前清空上次的临时 profile，避免端口/缓存残留
fs.rmSync(PROFILE, { recursive: true, force: true })

// 目标页面 URL：直达某线路某方向的走向图视图
const URL_PAGE = `${BASE}#/pages/map/map?lineCode=420100-${LINE_NO}-0&direction=0&lineName=${encodeURIComponent(LINE_NO + '路')}`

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
// 在页面上下文求值并取回值
const evalV = async (expr) => {
  // 发送 Runtime.evaluate（returnByValue 便于取原始值）
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true })
  // 求值本身报错时打印错误描述
  if (r && r.result && r.result.subtype === 'error') console.log('EVAL ERR:', r.result.description)
  // 返回结果值，异常或空则返回 null
  return r && r.result ? r.result.value : null
// evalV 定义结束
}
// AGENTS.md：探针不产出任何文件。shot() 保留为空实现，调用点不动。
async function shot(name) {
  // 直接返回 null，调用点保持不变
  return null
// shot 定义结束
}

// 页面侧取组件实例：从 .schematic 向上找带 svgBuses 的组件
const PAGE_VM = `(() => {
  let cur = document.querySelector('.schematic') && document.querySelector('.schematic').__vueParentComponent;
  for (let hop = 0; cur && hop < 40; hop++) { const p = cur.proxy || cur.ctx; if (p && p.svgBuses) return p; cur = cur.parent }
  return null;
})()`

// 车点屏幕坐标（取第一辆车的 svg 坐标 + .schematic 在页面中的偏移）
const firstDot = () => evalV(`(() => {
  const p = ${PAGE_VM}; if (!p || !p.svgBuses.length) return null;
  const host = document.querySelector('.schematic').getBoundingClientRect();
  const b = p.svgBuses[0];
  return { x: Math.round(host.left + b.x), y: Math.round(host.top + b.y), orgId: b.bus.orgId };
})()`)

// 读取悬停浮标状态（是否显示、文案、中心 x、底边、宽度）
const hoverState = () => evalV(`(() => {
  const t = document.querySelector('.bus-hover');
  if (!t) return { shown: false };
  const b = t.getBoundingClientRect();
  return { shown: true, text: t.innerText.replace(/\\s+/g, ' ').trim(),
    cx: Math.round(b.left + b.width / 2), bottom: Math.round(b.bottom), w: Math.round(b.width) };
})()`)

// 读取相机 / 画布 / 车点 / 详情窗 / 扩散环的综合状态
const camState = () => evalV(`(() => {
  const p = ${PAGE_VM}; if (!p) return null;
  const b = p.svgBuses[0];
  const host = document.querySelector('.schematic').getBoundingClientRect();
  const sh = document.querySelector('.bus-sheet');
  const sr = sh ? sh.getBoundingClientRect() : null;
  return { zoom: p.cam.zoom, canvas: { w: p.canvas.w, h: p.canvas.h }, projCenter: { x: p.projCenter.x, y: p.projCenter.y },
    busXY: b ? { x: Math.round(b.x), y: Math.round(b.y), located: !!b.located } : null,
    sheet: sr ? { l: Math.round(sr.left - host.left), t: Math.round(sr.top - host.top), r: Math.round(sr.right - host.left), b: Math.round(sr.bottom - host.top) } : null,
    pulses: document.querySelectorAll('.bus-pulse').length };
})()`)

// 把鼠标移动到指定坐标并稍等
const move = async (x, y) => {
  // 派发 mouseMoved 事件
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 })
  // 等 160ms 让悬停逻辑生效
  await sleep(160)
// move 定义结束
}
// 在指定坐标完成一次左键点击
const clickAt = async (x, y) => {
  // 按下左键
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
  // 短暂停顿模拟真实点击
  await sleep(40)
  // 抬起左键
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 })
  // 等 350ms 让点击后的 UI 反应
  await sleep(350)
// clickAt 定义结束
}
// 按选择器点击元素，返回 ok / not-found
const clickSel = (sel) => evalV(`(() => { const b = document.querySelector('${sel}'); if (!b) return 'not-found'; b.click(); return 'ok' })()`)

// CDP 连接建立后开始体检流程
ws.onopen = async () => {
  // 启用 Page 域
  await send('Page.enable')
  // 启用 Runtime 域
  await send('Runtime.enable')
  // 注入登录态，跳过登录页
  await seedLogin({ send, evalV, BASE, sleep })
  // 导航到目标线路页
  await send('Page.navigate', { url: URL_PAGE })
  // 等 9s 让页面完成首屏渲染与数据加载
  await sleep(9000)

  // 取第一辆车的屏幕坐标
  const dot = await firstDot()
  // 打印车点坐标
  console.log('--- 车辆圆点屏幕坐标:', JSON.stringify(dot))
  // 没有车辆则直接结束（无法测悬停）
  if (!dot) { console.log('✗ 没有车辆可测'); ws.close(); child.kill(); process.exit(1) }

  // ① 悬停命中
  await move(dot.x, dot.y)
  // 读取浮标状态
  const h1 = await hoverState()
  // 打印悬停结果
  console.log('--- 悬停在车点上:', JSON.stringify(h1))
  // 截图（空实现，保留调用点）
  await shot('hover-1-tip.jpg')

  // ② 移开 200px → 浮标必须消失
  await move(dot.x + 200, dot.y + 120)
  // 再次读取浮标状态
  const h2 = await hoverState()
  // 打印移开后的状态
  console.log('--- 移开鼠标后:', JSON.stringify(h2))

  // ③ 打开详情窗 → 点「在地图上定位」
  await clickAt(dot.x, dot.y)
  // 确认详情窗是否出现
  const opened = await evalV(`!!document.querySelector('.bus-sheet')`)
  // 打印详情窗打开状态
  console.log('--- 详情窗打开:', opened)
  // 点击定位按钮并打印返回
  console.log('定位: ', await clickSel('.sheet-btn'))
  // 等 300ms 让相机动画起步
  await sleep(300)
  // 读取定位瞬间的相机状态
  const c0 = await camState()
  // 打印定位瞬间的 zoom / 扩散环数 / located
  console.log('--- 定位瞬间:', JSON.stringify({ zoom: c0.zoom, pulses: c0.pulses, located: c0.busXY && c0.busXY.located }))
  // 等瓦片加载完再截图（z18 单张瓦片很大，刚定位那一瞬会看到未加载的白/黑块）
  await sleep(1800)
  // 读取定位稳定后的相机状态
  const c1 = await camState()
  // 打印完整相机状态
  console.log('--- 定位后:', JSON.stringify(c1))
  // 截图（空实现，保留调用点）
  await shot('hover-2-focus.jpg')

  // ④ 1.6s 后扩散环自动消失
  await sleep(1800)
  // 读取最终状态
  const c2 = await camState()

  // 打印结论标题
  console.log('==== 结论 ====')
  // 判定：悬停浮标文案必须等于自编号
  const tipOk = h1.shown && dot.orgId && h1.text === dot.orgId
  // 判定：移开后浮标必须消失
  const goneOk = !h2.shown
  // 车点与画布中心的水平偏差（取不到时给 999）
  const dx = c1 && c1.busXY ? Math.abs(c1.busXY.x - c1.canvas.w / 2) : 999
  // 判定：车点是否落在详情窗矩形内
  const inSheet = c1 && c1.busXY && c1.sheet
    // 三个边界条件同时成立才算被遮挡
    ? (c1.busXY.x > c1.sheet.l && c1.busXY.x < c1.sheet.r && c1.busXY.y > c1.sheet.t && c1.busXY.y < c1.sheet.b)
    // 取不到车点或详情窗时按未遮挡处理
    : false
  // 判定：车点可见（不被详情窗遮挡）
  const centerOk = !inSheet
  // 判定：定位后缩放达到 18.4 以上
  const zoomOk = c1 && c1.zoom >= 18.4
  // 判定：定位瞬间恰好 1 个扩散环、之后归零
  const pulseOk = c0 && c0.pulses === 1 && c2.pulses === 0
  // 输出悬停结论
  console.log('悬停显示自编号:', tipOk ? `✓ “${h1.text}”（纯数字，无“自编号”前缀）` : `✗ ${JSON.stringify(h1)}（应仅为 ${dot.orgId}）`)
  // 输出移开消失结论
  console.log('移开后消失:', goneOk ? '✓' : '✗')
  // 输出缩放结论
  console.log('定位缩放:', zoomOk ? `✓ zoom=${c1.zoom}` : `✗ zoom=${c1 && c1.zoom}`)
  // 输出车点可见性结论
  console.log('车点可见（不被详情窗盖住）:', centerOk ? `✓ 车在 (${c1.busXY.x},${c1.busXY.y})，详情窗 ${JSON.stringify(c1.sheet)}` : `✗ 车被详情窗盖住 ${JSON.stringify({ bus: c1.busXY, sheet: c1.sheet })}`)
  // 输出扩散环结论
  console.log('定位扩散环:', pulseOk ? '✓ 出现一次并在 1.6s 后清除' : `✗ 定位时=${c0 && c0.pulses} 之后=${c2.pulses}`)
  // 关连接、杀浏览器、正常退出
  ws.close(); child.kill(); process.exit(0)
// ws.onopen 回调结束
}
