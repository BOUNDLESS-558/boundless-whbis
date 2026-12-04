/**
 * 检查实时线路面板 #actions 插槽是否渲染了按钮
 * 用法：node scripts/probe-actions.mjs
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { seedLogin } from './probe-auth.mjs'

const BASE = process.env.PROBE_BASE || 'http://localhost:5173/boundless-whbis/'
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9347
const PROFILE = path.join(process.env.TMP || '.', 'edge-act-prof')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.rmSync(PROFILE, { recursive: true, force: true })

const URL = `${BASE}#/pages/map/map?lineCode=420100-707-0&direction=0&lineName=707%E8%B7%AF`

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  '--window-size=1440,900',
  'about:blank',
], { stdio: 'ignore' })

let wsUrl = null
for (let i = 0; i < 40; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
    const page = list.find((t) => t.type === 'page')
    if (page) { wsUrl = page.webSocketDebuggerUrl; break }
  } catch (e) { /* retry */ }
  await sleep(250)
}
if (!wsUrl) { console.error('CDP 未就绪'); child.kill(); process.exit(1) }

const ws = new WebSocket(wsUrl)
let id = 0
const pending = new Map()
const send = (method, params = {}) => {
  const mid = ++id
  ws.send(JSON.stringify({ id: mid, method, params }))
  return new Promise((r) => pending.set(mid, r))
}
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id) }
}
const evalV = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true })
  if (r && r.result && r.result.subtype === 'error') console.log('EVAL ERR:', r.result.description)
  return r && r.result ? r.result.value : null
}

ws.onopen = async () => {
  await send('Page.enable')
  await send('Runtime.enable')
  await seedLogin({ send, evalV, BASE, sleep })
  await send('Page.navigate', { url: URL })
  await sleep(8000)

  // 点底栏「实时线路」按钮打开面板
  await evalV(`(() => { const b = document.querySelector('.bb-stops'); if (b) b.click(); return 'clicked' })()`)
  await sleep(3000)

  // 先看页面整体结构
  const dump = await evalV(`(() => {
    const fwActions = document.querySelectorAll('.fw-actions');
    const actionsHTML = fwActions.length ? fwActions[0].outerHTML : 'none';
    // 列出 fw-actions 内所有子元素
    const kids = fwActions.length ? Array.from(fwActions[0].children).map(c => ({
      tag: c.tagName,
      class: c.className,
      text: c.innerText ? c.innerText.replace(/\\s+/g, ' ').trim().slice(0, 40) : ''
    })) : [];
    return { fwActions: fwActions.length, kids, actionsHTML: actionsHTML.slice(0, 800) };
  })()`)

  console.log('=== 页面结构 ===')
  console.log(JSON.stringify(dump, null, 2))

  ws.close(); child.kill(); process.exit(0)
}