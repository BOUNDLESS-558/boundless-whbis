#!/usr/bin/env node
// 探针共享基础设施：无头 Edge 启动、CDP 连接、页面初始化、登录态注入。
// 被 probe-line-colors / probe-label-overlap 等探针复用，消除重复的浏览器启动与 CDP 样板代码。
// 用法：import { launchBrowser, awaitCDP, createCDP, setupPage, shot, sleep } from './probe-lib.mjs'

// 导入子进程模块（启动无头浏览器）
import { spawn } from 'node:child_process'
// 导入文件系统模块（清理临时 profile 目录）
import fs from 'node:fs'
// 导入系统模块（取临时目录路径）
import os from 'node:os'
// 导入路径模块
import path from 'node:path'
// 导入登录态注入辅助（复用 probe-auth 的实现）
import { seedLogin } from './probe-auth.mjs'

// 本机 Edge 可执行文件路径（固定值，与各探针保持一致）
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'

// 毫秒级 sleep 工具：ms 毫秒后兑现的 Promise
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 拉起无头 Edge，返回子进程句柄。
// port：CDP 调试端口；profile：临时用户数据目录名（放在 os.tmpdir() 下）；windowSize：窗口尺寸字符串。
function launchBrowser(port, profile, windowSize = '1440,900') {
  // 拼接完整临时 profile 路径
  const PROFILE = path.join(os.tmpdir(), profile)
  // 启动前清空上次的临时 profile，保证干净会话
  fs.rmSync(PROFILE, { recursive: true, force: true })
  // 生成并返回子进程
  return spawn(EDGE, [
    // 无头模式 + 关 GPU + 关沙箱
    '--headless=new', '--disable-gpu', '--no-sandbox',
    // 指定 CDP 调试端口
    `--remote-debugging-port=${port}`,
    // 指定独立用户数据目录
    `--user-data-dir=${PROFILE}`,
    // 固定窗口尺寸
    `--window-size=${windowSize}`,
    // 起始为空白页，稍后手动导航
    'about:blank',
  // 不接管子进程输出
  ], { stdio: ignore })
}

// 轮询等待 CDP 就绪，返回第一个 page 类型目标的 WebSocket 地址。
// port：CDP 端口；最多轮询 40 次，每次间隔 250ms。
// 返回 wsUrl 字符串，超时返回 null。
async function awaitCDP(port) {
  // 最多轮询 40 次
  for (let i = 0; i < 40; i++) {
    // try 开始
    try {
      // 请求 /json/list 获取全部调试目标
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      // 取第一个 page 类型目标
      const page = list.find((t) => t.type === 'page')
      // 拿到目标即返回 ws 地址
      if (page) return page.webSocketDebuggerUrl
    // 请求失败（CDP 尚未监听）静默重试
    } catch (e) { /* retry */ }
    // 每轮间隔 250ms
    await sleep(250)
  // 轮询循环结束
  }
  // 超时未就绪
  return null
}

// 在已建立的 WebSocket 连接上创建 CDP send 函数并接收入站消息。
// ws：已连接的 WebSocket；返回 { send }，send(method, params) 发送命令并等待回包。
function createCDP(ws) {
  // 消息自增 id
  let id = 0
  // 待回包回调表：id → resolve
  const pending = new Map()
  // 发送一条 CDP 命令并等待回包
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
  // 返回 send 函数供外部调用
  return { send }
}

// 页面初始化：启用 Page/Runtime 域、注入登录态、可选切换移动端视口、导航到目标页并等待渲染。
// send：CDP send 函数；url：目标页面地址；options：可选配置。
// options.mobile：是否切换到 390×844 移动端视口；options.waitMs：导航后等待毫秒数；options.base：登录态基址。
async function setupPage(send, url, { mobile = false, waitMs = 9000, base } = {}) {
  // 启用 Page 域
  await send('Page.enable')
  // 启用 Runtime 域
  await send('Runtime.enable')
  // 注入登录态（基址取 URL 的 # 之前部分）
  await seedLogin({ send, BASE: base || url.split('#')[0], sleep })
  // 移动端模式：切换到 390×844 视口
  if (mobile) await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  // 导航到目标页面
  await send('Page.navigate', { url })
  // 等指定秒数让页面渲染稳定
  await sleep(waitMs)
}

// AGENTS.md：探针不产出任何文件。shot() 保留为空实现，调用点不动。
// name：截图文件名（仅用于日志，不实际写盘）。
async function shot(name) {
  // 空实现，不调用 captureScreenshot、不写盘
  return null
}

// 导出共享函数供各探针使用
export { launchBrowser, awaitCDP, createCDP, setupPage, shot, sleep, EDGE }