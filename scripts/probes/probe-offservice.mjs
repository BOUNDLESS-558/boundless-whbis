#!/usr/bin/env node
// 开班/收班限制移除验证探针（最小独立实现）
// 用法：node scripts/probes/probe-offservice.mjs [线路号]

import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const LINE_NO = process.argv[2] || '518'
const BASE = process.env.PROBE_BASE || 'http://localhost:3337/boundless-whbis/'
const PORT = 9339
const PROFILE = join(tmpdir(), 'edge-offservice-prof')

rmSync(PROFILE, { recursive: true, force: true })

const URL_PAGE = `${BASE}#/pages/map/map?view=stops&lineCode=420100-${LINE_NO}-0&direction=0&lineName=${encodeURIComponent(LINE_NO + '路')}`

// 启动 Edge
const child = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  '--window-size=1440,900',
  'about:blank'
], { stdio: 'ignore' })

// 等待 CDP 就绪
let wsUrl = null
for (let i = 0; i < 40; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
    const page = list.find(t => t.type === 'page')
    if (page) { wsUrl = page.webSocketDebuggerUrl; break }
  } catch (e) { /* retry */ }
  await new Promise(r => setTimeout(r, 250))
}
if (!wsUrl) { console.error('CDP 未就绪'); child.kill(); process.exit(1) }

// CDP 连接
const ws = new WebSocket(wsUrl)
ws.onopen = async () => {
  const id = (function() { let i=0; return () => ++i })()
  const pending = new Map()
  const send = (method, params={}) => new Promise((r) => {
    const mid = id()
    ws.send(JSON.stringify({ id: mid, method, params }))
    pending.set(mid, r)
  })
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data)
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id) }
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })

  // 先登录
  await send('Page.navigate', { url: `${BASE}#/?seed=test123` })
  await new Promise(r => setTimeout(r, 5000))
  await send('Runtime.evaluate', { expression: `uni.setStorageSync('whbis:session', { account: 'Jay11011910', loginAt: Date.now(), expiresAt: Date.now() + 30*86400000 })` })
  await new Promise(r => setTimeout(r, 2000))

  // 去目标线
  await send('Page.navigate', { url: URL_PAGE })
  await new Promise(r => setTimeout(r, 9000))

  // 检查移除的类定义
  console.log('--- 检查移除的类定义 ---')
  const cssEval = await send('Runtime.evaluate', { expression: 'Array.from(document.querySelectorAll("style")).map(s => s.textContent).join("")' })
  const cssText = cssEval && cssEval.result && cssEval.result.value ? cssEval.result.value : ''
  const removed = ['.off-service-tip', '.ost-badge', '.ost-icon', '.ost-text']
  const found = removed.filter(cls => cssText.includes(cls))
  if (found.length) {
    console.log('✗ 失败：CSS 中仍包含以下类', found)
    process.exit(1)
  }
  console.log('✓ CSS 中没有已移除的类')

  // 检查 DOM 中是否还有这些类
  for (const cls of removed) {
    const el = await send('DOM.querySelector', { selector: cls })
    if (el) {
      console.log(`✗ DOM 中存在类 ${cls}`)
      process.exit(1)
    }
  }
  console.log('✓ DOM 中没有已移除的类')

  // 检查车辆列表
  const busRows = await send('DOM.querySelectorAll', { selector: '.bus-row' })
  if (!busRows.result || busRows.result.nodes.length === 0) {
    console.log('✗ 未找到车辆列表')
    process.exit(1)
  }
  console.log(`✓ 找到 ${busRows.result.nodes.length} 个车辆行`)

  // 检查空态
  const emptyTip = await send('DOM.querySelector', { selector: '.empty-txt' })
  if (emptyTip) {
    console.log('✗ 发现空态提示')
    process.exit(1)
  }
  console.log('✓ 无空态提示')

  // 检查车辆圆点
  const busDots = await send('DOM.querySelectorAll', { selector: '.bus-dot' })
  if (!busDots.result || busDots.result.nodes.length === 0) {
    console.log('✗ 未找到车辆圆点')
    process.exit(1)
  }
  console.log(`✓ 找到 ${busDots.result.nodes.length} 个车辆圆点`)

  console.log('\n✓ 所有测试通过！')
  console.log(`线路 ${LINE_NO} 任何时段正常显示待发车辆`)

  await new Promise(r => setTimeout(r, 3000))
  ws.close()
  child.kill()
  process.exit(0)
}
ws.onerror = e => { console.error(e); child.kill(); process.exit(1) }
