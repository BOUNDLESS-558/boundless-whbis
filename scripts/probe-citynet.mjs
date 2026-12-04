/**
 * 全市线网诊断探针
 * 用法：node scripts/probe-citynet.mjs
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { seedLogin } from './probe-auth.mjs'

const BASE = process.env.PROBE_BASE || 'http://localhost:5173/boundless-whbis/'
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9348
const PROFILE = path.join(process.env.TMP || '.', 'edge-city-prof')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.rmSync(PROFILE, { recursive: true, force: true })

const URL = `${BASE}#/pages/map/map`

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

const MAP_VM = `(() => {
  let cur = document.querySelector('.schematic') && document.querySelector('.schematic').__vueParentComponent;
  for (let hop = 0; cur && hop < 40; hop++) { const p = cur.proxy || cur.ctx; if (p && p.canvas) return p; cur = cur.parent }
  return null;
})()`

ws.onopen = async () => {
  await send('Page.enable')
  await send('Runtime.enable')
  await seedLogin({ send, evalV, BASE, sleep })
  await send('Page.navigate', { url: URL + '?view=city' })
  await send('Page.reload')
  await sleep(10000)

  const state = await evalV(`(() => {
    const p = ${MAP_VM}; if (!p) return { err: 'no map' };
    return {
      cityOn: p.cityOn,
      cityNetMode: p.cityNetMode,
      cityNetPaths: p.cityNetPaths ? p.cityNetPaths.length : 0,
      cityDots: p.cityDots ? p.cityDots.length : 0,
      cityShown: p.cityShown ? p.cityShown.length : 0,
      hasNet: !!p._net,
      netDirCount: p._net ? p._net.dirCount : 0,
      netCount: p._net ? p._net.count : 0,
      netStopCount: p._net ? p._net.stopCount : 0,
      camZoom: p.cam ? p.cam.zoom : null,
      camU: p.cam ? p.cam.u : null,
      camV: p.cam ? p.cam.v : null,
      projCenter: p.projCenter ? { x: p.projCenter.x, y: p.projCenter.y } : null,
      canvas: p.canvas,
      mapCenter: p.mapCenter,
      mapScale: p.mapScale,
      useMap: p.useMap,
    };
  })()`)

  console.log('=== 全市态状态 ===')
  console.log(JSON.stringify(state, null, 2))

  // 检查 SVG 内容
  const svg = await evalV(`(() => {
    const svg = document.querySelector('.route-svg');
    if (!svg) return { err: 'no svg' };
    const paths = svg.querySelectorAll('path');
    const pathData = Array.from(paths).slice(0, 5).map(p => ({
      d: p.getAttribute('d') ? p.getAttribute('d').slice(0, 80) : '',
      stroke: p.getAttribute('stroke'),
      sw: p.getAttribute('stroke-width'),
      op: p.getAttribute('opacity'),
    }));
    return { pathCount: paths.length, samplePaths: pathData };
  })()`)
  console.log('=== SVG paths ===')
  console.log(JSON.stringify(svg, null, 2))

  ws.close(); child.kill(); process.exit(0)
}