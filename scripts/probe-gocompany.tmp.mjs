/**
 * 临时探针：双击营运公司徽标 → 线路库公司筛选。
 * 验证链路：LineMap/LinePlan goCompany → emit go-company → map.vue onGoCompany →
 *           view='db' + pendingCompanyFilter → LineDb companyFilter watcher → org/jtOrg 生效。
 * 用法：node scripts/probe-gocompany.tmp.mjs [线路号]（默认 337，有实时车辆）
 * 依赖：先 npm run dev:h5；用完即删。
 */
import { spawn } from 'node:child_process'
import path from 'node:path'
import { seedLogin } from './probe-auth.mjs'

const LINE_NO = process.argv[2] || '337'
const BASE = process.env.PROBE_BASE || 'http://localhost:5173/boundless-whbis/'
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9347
const PROFILE = path.join(process.env.TMP || '.', 'edge-gocomp-prof')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
import fs from 'node:fs'
fs.rmSync(PROFILE, { recursive: true, force: true })

const URL_LINE = `${BASE}#/pages/map/map?lineCode=420100-${LINE_NO}-0&direction=0&lineName=${encodeURIComponent(LINE_NO + '路')}`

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

// 从 DOM 节点向上找宿主组件（map.vue 实例）
const HOST_VM = `(() => {
  const root = document.querySelector('.home');
  let cur = root && root.__vueParentComponent;
  for (let hop = 0; cur && hop < 40; hop++) { const p = cur.proxy || cur.ctx; if (p && p.switchView && p.onGoCompany) return p; cur = cur.parent }
  return null;
})()`

const MAP_VM = `(() => {
  let cur = document.querySelector('.schematic') && document.querySelector('.schematic').__vueParentComponent;
  for (let hop = 0; cur && hop < 40; hop++) { const p = cur.proxy || cur.ctx; if (p && p.canvas) return p; cur = cur.parent }
  return null;
})()`

const LINEDB_VM = `(() => {
  let cur = document.querySelector('.db-mod') && document.querySelector('.db-mod').__vueParentComponent;
  for (let hop = 0; cur && hop < 40; hop++) { const p = cur.proxy || cur.ctx; if (p && p.filtered && p.orgOpts) return p; cur = cur.parent }
  return null;
})()`

const state = () => evalV(`(() => {
  const h = ${HOST_VM};
  const db = ${LINEDB_VM};
  return {
    view: h ? h.view : null,
    hasLine: h ? h.hasLine : null,
    pendingCompanyFilter: h ? h.pendingCompanyFilter : null,
    dbExists: !!db,
    dbOrg: db ? db.org : null,
    dbJtOrg: db ? db.jtOrg : null,
    dbFilteredCount: db ? db.filtered.length : null,
  };
})()`)

ws.onopen = async () => {
  await send('Page.enable')
  await send('Runtime.enable')
  await seedLogin({ send, evalV, BASE, sleep })

  await send('Page.navigate', { url: URL_LINE })
  await sleep(9000)

  const pre = await evalV(`(() => {
    const m = ${MAP_VM};
    if (!m) return { err: 'no map' };
    return {
      lineName: m.lineName,
      operatorCompanies: m.operatorCompanies,
      orgBadge: m.orgBadge ? m.orgBadge.label : null,
    };
  })()`)
  console.log('=== 线路态 ===')
  console.log(JSON.stringify(pre, null, 2))

  // 找线路内容面板里的第一个集团营运公司徽标（.pli-companies .org-tag，非 foreign）
  const dblclickResult = await evalV(`(() => {
    const tag = document.querySelector('.pli-companies .org-tag:not(.foreign)');
    if (!tag) return 'NO_BADGE';
    const r = tag.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click',
     'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick']
      .forEach((t) => tag.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: t === 'click' || t === 'dblclick' ? (t === 'dblclick' ? 2 : 1) : 1 })));
    return tag.innerText;
  })()`)
  console.log('=== 双击徽标 ===')
  console.log('dblclicked:', dblclickResult)
  await sleep(1200)
  console.log('state after dblclick:', JSON.stringify(await state(), null, 2))

  // 二次验证：车辆详情窗徽标（打开第一辆车）
  const sheetResult = await evalV(`(() => {
    const m = ${MAP_VM};
    const buses = m.svgBuses || [];
    if (!buses.length) return 'NO_BUSES';
    // 点第一辆车的圆点打开详情窗
    const node = buses[0].el && buses[0].el.node ? buses[0].el.node : buses[0];
    return 'skip';
  })()`)
  console.log('sheet skip:', sheetResult)

  // 三次验证：再双击一次（应仍停留在 db 档，筛选不叠加错乱）
  await evalV(`(() => {
    const tag = document.querySelector('.pli-companies .org-tag:not(.foreign)');
    if (!tag) return 'NO_BADGE';
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click',
     'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick']
      .forEach((t) => tag.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, detail: t === 'dblclick' ? 2 : 1 })));
    return 'ok';
  })()`)
  await sleep(1200)
  console.log('state after 2nd dblclick:', JSON.stringify(await state(), null, 2))

  ws.close(); child.kill(); process.exit(0)
}
