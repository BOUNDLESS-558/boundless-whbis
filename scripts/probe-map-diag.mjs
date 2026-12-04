/**
 * 地图空白诊断探针：同时检查线路走向（line 707）与全市线网。
 * 验证：
 *   ① 线路态：stopsByDir / routeByDir / svgRoutes / svgStops 是否非空
 *   ② 全市态：_net 是否加载、cityNetPaths 是否非空、cityNetMode
 * 用法：node scripts/probe-map-diag.mjs [线路号]
 * 依赖：先 npm run dev:h5
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { seedLogin } from './probe-auth.mjs'

const LINE_NO = process.argv[2] || '707'
const BASE = process.env.PROBE_BASE || 'http://localhost:5173/boundless-whbis/'
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9346
const PROFILE = path.join(process.env.TMP || '.', 'edge-diag-prof')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.rmSync(PROFILE, { recursive: true, force: true })

const URL_LINE = `${BASE}#/pages/map/map?lineCode=420100-${LINE_NO}-0&direction=0&lineName=${encodeURIComponent(LINE_NO + '路')}`
const URL_CITY = `${BASE}#/pages/map/map`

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

// 获取 LineMap 组件实例（从 .schematic 的 __vueParentComponent 向上找）
const MAP_VM = `(() => {
  let cur = document.querySelector('.schematic') && document.querySelector('.schematic').__vueParentComponent;
  for (let hop = 0; cur && hop < 40; hop++) { const p = cur.proxy || cur.ctx; if (p && p.canvas) return p; cur = cur.parent }
  return null;
})()`

const lineState = () => evalV(`(() => {
  const p = ${MAP_VM}; if (!p) return { err: 'no map' };
  return {
    stopsByDir0: (p.stopsByDir && p.stopsByDir[0] ? p.stopsByDir[0].length : 0),
    stopsByDir1: (p.stopsByDir && p.stopsByDir[1] ? p.stopsByDir[1].length : 0),
    routeByDir0: (p.routeByDir && p.routeByDir[0] ? p.routeByDir[0].length : 0),
    routeByDir1: (p.routeByDir && p.routeByDir[1] ? p.routeByDir[1].length : 0),
    svgRoutes: p.svgRoutes ? p.svgRoutes.length : 0,
    svgStops: p.svgStops ? p.svgStops.length : 0,
    svgBuses: p.svgBuses ? p.svgBuses.length : 0,
    canvas: p.canvas,
    camZoom: p.cam ? p.cam.zoom : null,
    cityOn: p.cityOn,
    stopsLoaded: p.stopsLoaded,
    lineNo: p.lineNo,
    lineName: p.lineName,
  };
})()`)

const cityState = () => evalV(`(() => {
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
    camZoom: p.cam ? p.cam.zoom : null,
    canvas: p.canvas,
  };
})()`)

const tileState = () => evalV(`(() => {
  const p = ${MAP_VM}; if (!p) return { err: 'no map' };
  const layer = document.querySelector('.tile-layer');
  const imgs = layer ? layer.querySelectorAll('img') : [];
  const loaded = [];
  imgs.forEach((img, i) => { if (i < 5) loaded.push({ i, nw: img.naturalWidth, nh: img.naturalHeight, complete: img.complete }); });
  const lr = layer ? layer.getBoundingClientRect() : null;
  const cs = layer ? getComputedStyle(layer) : null;
  return {
    showBaseMap: p.showBaseMap,
    tilesLen: p.tiles ? p.tiles.length : 0,
    tileLayerExists: !!layer,
    tileLayerRect: lr ? { w: Math.round(lr.width), h: Math.round(lr.height), top: Math.round(lr.top), left: Math.round(lr.left) } : null,
    tileLayerDisplay: cs ? cs.display : null,
    tileLayerVisibility: cs ? cs.visibility : null,
    tileLayerOpacity: cs ? cs.opacity : null,
    tileLayerZIndex: cs ? cs.zIndex : null,
    tileLayerChildren: layer ? layer.children.length : 0,
    imgCount: imgs.length,
    sampleLoaded: loaded,
    firstTileUrl: p.tiles && p.tiles[0] ? p.tiles[0].url : null,
  };
})()`)

const canvasInfo = () => evalV(`(() => {
  const c = document.querySelector('.schematic');
  const svg = document.querySelector('.route-svg');
  if (!c) return { err: 'no canvas' };
  const r = c.getBoundingClientRect();
  const sr = svg ? svg.getBoundingClientRect() : null;
  return {
    host: { w: Math.round(r.width), h: Math.round(r.height) },
    svg: sr ? { w: Math.round(sr.width), h: Math.round(sr.height), viewBox: svg.getAttribute('viewBox') } : null,
    svgChildren: svg ? svg.children.length : 0,
  };
})()`)

ws.onopen = async () => {
  await send('Page.enable')
  await send('Runtime.enable')
  await seedLogin({ send, evalV, BASE, sleep })

  // ── ① 线路态 ──
  await send('Page.navigate', { url: URL_LINE })
  await sleep(8000)
  console.log('=== 线路态 (line ' + LINE_NO + ') ===')
  console.log('canvas DOM:', JSON.stringify(await canvasInfo()))
  console.log('LineMap state:', JSON.stringify(await lineState(), null, 2))
  console.log('Tile state:', JSON.stringify(await tileState(), null, 2))

  // ── ② 全市态 ──
  // 重新加载页面（onLoad 只触发一次，?view=city 需要页面重载才能被 onLoad 处理）
  await send('Page.navigate', { url: URL_CITY + '?view=city' })
  await send('Page.reload')
  await sleep(10000)
  // 确保线网开启（默认 lite，切到 full 以便看到更多线）
  await evalV(`(() => { const p = ${MAP_VM}; if (p && p.cityNetMode !== 'full' && p.cycleCityNetMode) p.cycleCityNetMode(); return 'ok' })()`)
  await sleep(3000)
  console.log('=== 全市态 ===')
  console.log('canvas DOM:', JSON.stringify(await canvasInfo()))
  console.log('LineMap city state:', JSON.stringify(await cityState(), null, 2))
  console.log('Tile state:', JSON.stringify(await tileState(), null, 2))

  // ── ③ 检查静态资产 ──
  const assetCheck = await evalV(`(() => {
    const p = ${MAP_VM};
    return { lineNo: p && p.lineNo, useMap: p && p.useMap, cityNetBusy: p && p.cityNetBusy };
  })()`)
  console.log('=== 静态资产状态 ===')
  console.log(JSON.stringify(assetCheck, null, 2))

  ws.close(); child.kill(); process.exit(0)
}