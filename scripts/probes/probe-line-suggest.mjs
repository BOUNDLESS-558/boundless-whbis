/**
 * 首页线路号联想体检。验五件事：
 *   ① 输入即出面板：贴着搜索行下沿、宽度撑满主控卡、浮在上层（不撑高布局）
 *   ② 排序口径：完全相等 > 前缀 > 包含（输入 3 → 3 路排第一；输入 k1 → K1、K2 之后才是 K202）
 *   ③ 面板头两行：命中总数 + 线路库总条数（来自 src/static/lines/lines.json）
 *   ④ 白名单：J / P / T / V / G / H / Z 等非本集团前缀必须「未收录」（库里只有 数字 / 电 / BRT / K / D）
 *   ⑤ 点选一条 → 面板与遮罩一起关闭、输入框回填，随后切到地图态（控制卡线路号 = 命中线路）
 * 只打控制台，不写截图 / 日志 / 构建产物（本项目约定：探针不留产物）
 * 用法：node scripts/probes/probe-line-suggest.mjs
 * 依赖：先 npm run dev:h5
 */
// 引入子进程 spawn 用于启动无头浏览器
import { spawn } from 'node:child_process'
// 引入文件系统模块 fs
import fs from 'node:fs'
// 引入路径处理模块 path
import path from 'node:path'
// 引入首页登录态注入工具 seedLogin
import { seedLogin } from './probe-auth.mjs'

// 定义探测目标基址，可由环境变量覆盖
const BASE = process.env.PROBE_BASE || 'http://localhost:5173/boundless-whbis/'
// 定义 Edge 浏览器可执行文件路径
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
// 定义 CDP 远程调试端口
const PORT = 9356
// 定义浏览器用户数据目录
const PROFILE = path.join(process.env.TMP || '.', 'edge-sug-prof')
// 定义异步等待工具 sleep
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 清理上一次运行残留的浏览器数据目录
fs.rmSync(PROFILE, { recursive: true, force: true })

// 首页就是 map 页：冷启动（未选线）时是「独立顶栏搜索卡 + 线路库整屏」，
// 联想面板挂在这一份 LineSearch（plain=false，带遮罩与齿轮）里
const URL_HOME = `${BASE}#/pages/map/map`
// 定义首页就绪判定表达式
const READY = `!!window.uni && !!document.querySelector('.home-top .mod-main input')`

// 启动无头 Edge 浏览器进程
const child = spawn(EDGE, [
  // 配置无头模式禁用 GPU 与沙箱参数
  '--headless=new', '--disable-gpu', '--no-sandbox',
  // 设置 CDP 远程调试端口参数
  `--remote-debugging-port=${PORT}`,
  // 设置浏览器用户数据目录参数
  `--user-data-dir=${PROFILE}`,
  // 设置浏览器窗口尺寸
  '--window-size=1440,900',
  // 以空白页作为启动页
  'about:blank',
// 忽略浏览器子进程的标准输入输出
], { stdio: 'ignore' })

// 初始化 CDP WebSocket 地址为空
let wsUrl = null
// 轮询等待调试端口就绪，最多四十次
for (let i = 0; i < 40; i++) {
  // 尝试拉取调试目标列表
  try {
    // 请求 CDP 页面列表并解析为 JSON
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
    // 找出类型为 page 的调试目标
    const page = list.find((t) => t.type === 'page')
    // 找到页面则记录其 WebSocket 地址并跳出循环
    if (page) { wsUrl = page.webSocketDebuggerUrl; break }
  // 连接失败时捕获异常以便重试
  } catch (e) { /* retry */ }
  // 每次重试前等待二百五十毫秒
  await sleep(250)
// 结束调试端口轮询循环
}
// 未取得调试地址则报错并退出
if (!wsUrl) { console.error('CDP 未就绪'); child.kill(); process.exit(1) }

// 与调试目标建立 WebSocket 连接
const ws = new WebSocket(wsUrl)
// 初始化 CDP 消息编号计数器
let id = 0
// 创建存放待响应 Promise 的映射表
const pending = new Map()
// 定义向 CDP 发送命令的方法
const send = (method, params = {}) => {
  // 递增生成唯一的消息编号
  const mid = ++id
  // 以 JSON 字符串形式发送 CDP 命令
  ws.send(JSON.stringify({ id: mid, method, params }))
  // 登记编号并返回等待响应的 Promise
  return new Promise((r) => pending.set(mid, r))
// 结束 send 方法定义
}
// 监听 CDP 推送的消息
ws.onmessage = (ev) => {
  // 解析收到的消息体
  const m = JSON.parse(ev.data)
  // 按编号兑现对应的等待 Promise
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id) }
// 结束消息监听回调
}
// 定义执行页面表达式并取值的工具
const evalV = async (expr) => {
  // 通过 CDP 执行传入的表达式
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true })
  // 表达式执行出错时打印错误信息
  if (r && r.result && r.result.subtype === 'error') console.log('EVAL ERR:', r.result.description)
  // 返回表达式的求值结果
  return r && r.result ? r.result.value : null
// 结束 evalV 工具定义
}
// vite 按需编译，首屏明显变慢：轮询等元素出来，别用固定 sleep 赌时间
const waitFor = async (expr, ms = 24000) => {
  // 按四百毫秒步长循环轮询条件
  for (let t = 0; t < ms; t += 400) {
    // 条件成立则立即返回真
    if (await evalV(`(() => { try { return (${expr}) } catch (e) { return false } })()`)) return true
    // 每轮等待四百毫秒
    await sleep(400)
  // 结束轮询循环
  }
  // 超时仍未满足则返回假
  return false
// 结束 waitFor 工具定义
}

/** 往搜索框里塞值：uni-app 的 <input> 在 H5 下是 uni-input 套原生 input，直接派发原生 input 事件 */
// 定义向搜索框输入文本的方法
const typeIn = (v) => evalV(`(() => {
  const card = document.querySelector('.mod-main');
  const el = card && card.querySelector('input');
  if (!el) return { err: 'no input' };
  el.focus();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(el, ${JSON.stringify(v)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return { value: el.value };
})()`)

// 定义页面结构与位置的测量表达式
const MEASURE = `(() => {
  const r = (n) => { const b = n.getBoundingClientRect(); return { l: +b.left.toFixed(1), t: +b.top.toFixed(1), r: +b.right.toFixed(1), b: +b.bottom.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) } };
  const card = document.querySelector('.mod-main');
  const row = document.querySelector('.search-row');
  const panel = document.querySelector('.sug-panel');
  const mask = document.querySelector('.sug-mask');
  const items = [...document.querySelectorAll('.sug-item')].map((n) => ({
    no: (n.querySelector('.sug-no') || {}).innerText || '',
    route: ((n.querySelector('.sug-route') || {}).innerText || '').replace(/\\s+/g, ' ').trim(),
    meta: ((n.querySelector('.sug-meta') || {}).innerText || '').replace(/\\s+/g, ' ').trim(),
  }));
  const ps = panel ? getComputedStyle(panel) : null;
  return {
    vw: window.innerWidth, vh: window.innerHeight,
    rpx: +(document.documentElement.clientWidth / 750).toFixed(3),
    card: card ? r(card) : null,
    row: row ? r(row) : null,
    panel: panel ? {
      box: r(panel), cls: panel.className, z: ps.zIndex, pos: ps.position, bg: ps.backgroundColor,
      clientH: panel.clientHeight, scrollH: panel.scrollHeight,
      overflow: panel.scrollHeight > panel.clientHeight + 1,
    } : null,
    headT: (document.querySelector('.sug-head-t') || {}).innerText || '',
    headS: (document.querySelector('.sug-head-s') || {}).innerText || '',
    items,
    none: (document.querySelector('.sug-empty') || {}).innerText || '',
    mask: mask ? { box: r(mask), z: getComputedStyle(mask).zIndex } : null,
    val: card ? (card.querySelector('input') || {}).value : null,
    // 点选后应切到地图态：LineMap 挂载 + 控制卡方向行的线路号徽章 = 命中的线路号
    mapOn: !!document.querySelector('.lmap-page'),
    ctrlOn: !!document.querySelector('.ctrl .dir-cur'),
    curNo: ((document.querySelector('.ctrl .dir-cur .dc-no') || {}).innerText || '').trim(),
  };
})()`

// 定义联想功能测试用例列表
const cases = [
  // 用例：纯数字输入完全相等优先
  { kw: '3', note: '纯数字：完全相等优先' },
  // 用例：三位数精确命中
  { kw: '538', note: '三位数精确命中' },
  // 用例：中文前缀电字
  { kw: '电', note: '中文前缀（5 条：电1/2/3/4/8）' },
  // 用例：字母前缀加数字
  { kw: 'k1', note: '字母前缀 + 数字（K1、K2 先于 K202）' },
  // 用例：全角数字归一化
  { kw: '５３８', note: '全角数字归一化' },
  // 用例：非本集团前缀 J1 应未收录
  { kw: 'J1', note: '非本集团前缀（应未收录）', expectNone: true },
  // 用例：非本集团前缀 G73 应未收录
  { kw: 'G73', note: '非本集团前缀（应未收录）', expectNone: true },
// 结束测试用例列表
]

// 定义单个用例的判定函数
const judge = (m, c) => {
  // 初始化判定结果数组
  const out = []
  // 未找到搜索卡片则直接返回错误
  if (!m || !m.card) return ['✗ 没找到搜索卡片']
  // 处理期望未收录的白名单用例
  if (c.expectNone) {
    // 记录未收录提示的判定结果
    out.push(`「${c.kw}」面板=${m.panel ? '在' : '不在'} 未收录提示=${m.none ? '「' + m.none + '」' : '无'} ${m.panel && m.none && !m.items.length ? '✓' : '✗（白名单失效，误收录）'}`)
    // 返回白名单用例判定结果
    return out
  // 结束白名单分支
  }
  // 面板未出现则记录错误并返回
  if (!m.panel) { out.push(`✗ 输入「${c.kw}」后面板没出现`); return out }
  // 浮层定位：贴在搜索行下沿、宽度跟主控卡一致（卡片有 2rpx 描边，容差 6px）
  const gapT = +(m.panel.box.t - m.row.b) .toFixed(1)
  // 计算面板左边与卡片的偏差
  const dl = +(m.panel.box.l - m.card.l).toFixed(1)
  // 计算面板右边与卡片的偏差
  const dr = +(m.panel.box.r - m.card.r).toFixed(1)
  // 记录面板定位与层级判定结果
  out.push(`面板 ${m.panel.box.w}×${m.panel.box.h}px position=${m.panel.pos} z=${m.panel.z} 距搜索行下沿 ${gapT}px 左右对齐 dl=${dl} dr=${dr} ${gapT >= 0 && gapT <= 14 && Math.abs(dl) <= 6 && Math.abs(dr) <= 6 ? '✓' : '✗'}`)
  // 记录不透明底色与内部滚动情况
  out.push(`  不透明底色=${m.panel.bg} 内部滚动=${m.panel.overflow ? '有（' + m.panel.clientH + '/' + m.panel.scrollH + '）' : '无'}`)
  // 记录面板头命中数与总数判定
  out.push(`面板头：「${m.headT}」/「${m.headS}」${/^相关线路 \d+ 条$/.test(m.headT) ? '✓' : '✗'}`)
  // 记录遮罩层级判定结果
  out.push(`遮罩=${m.mask ? '在 z=' + m.mask.z : '无'} ${m.mask && Number(m.mask.z) < Number(m.panel.z) ? '✓（低于面板）' : '✗'}`)
  // 记录条目数量与各线路号
  out.push(`条目 ${m.items.length} 条：` + m.items.map((x) => x.no).join(' · '))
  // 打印前三条联想项详情
  m.items.slice(0, 3).forEach((x) => out.push(`  ${x.no} | ${x.route} | ${x.meta}`))
  // 排序口径
  const first = m.items[0] ? m.items[0].no : ''
  // 判定首项是否符合预期
  if (c.first) out.push(`首项=${first} 期望=${c.first} ${first === c.first ? '✓' : '✗'}`)
  // 判定条目是否全部以指定前缀开头
  if (c.prefix) out.push(`全部以「${c.prefix}」开头=${m.items.every((x) => x.no.startsWith(c.prefix)) ? '✓' : '✗'}`)
  // 判定命中总数是否符合预期
  if (c.total) out.push(`命中总数 ${c.total} ${new RegExp('相关线路 ' + c.total + ' 条').test(m.headT) ? '✓' : '✗'}`)
  // 返回判定结果数组
  return out
// 结束 judge 判定函数
}

// 定义执行单个测试用例的方法
const runCase = async (c) => {
  // 向搜索框输入用例关键词
  await typeIn(c.kw)
  // 等待联想面板渲染完成
  await sleep(600)
  // 读取面板测量数据
  const m = await evalV(MEASURE)
  // 打印当前用例标题
  console.log(`\n---- 输入「${c.kw}」（${c.note}）----`)
  // 逐行打印判定结果
  for (const line of judge(m, c)) console.log(line)
  // 返回测量数据
  return m
// 结束 runCase 方法
}

// 定义 WebSocket 连接建立后的主流程
ws.onopen = async () => {
  // 启用页面域
  await send('Page.enable')
  // 启用运行时域
  await send('Runtime.enable')
  // 注入登录态
  await seedLogin({ send, evalV, BASE, sleep })

  // 遍历桌面与移动两类视口
  for (const vp of [{ w: 1440, h: 900, tag: 'desktop', mobile: false }, { w: 390, h: 844, tag: 'mobile', mobile: true }]) {
    // 设置当前视口的设备尺寸
    await send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.mobile })
    // 移动端开启触摸事件模拟
    if (vp.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    // 导航打开首页
    await send('Page.navigate', { url: URL_HOME })
    // 等待首页顶栏就绪
    const up = await waitFor(READY)
    // 打印当前视口与就绪状态
    console.log(`\n======== ${vp.tag} ${vp.w}x${vp.h}（实测视口 ${await evalV('window.innerWidth')}px，顶栏就绪=${up ? '✓' : '✗'}）========`)

    // 遍历所有联想测试用例
    for (const c of cases) {
      // 为纯数字用例设置期望首项
      if (c.kw === '3') { c.first = '3' }
      // 为精确命中用例设置期望首项
      if (c.kw === '538' || c.kw === '５３８') { c.first = '538' }
      // 为中文前缀用例设置期望与总数
      if (c.kw === '电') { c.first = '电1'; c.prefix = '电'; c.total = 5 }
      // 为字母前缀用例设置期望前缀与首项
      if (c.kw === 'k1') { c.prefix = 'K'; c.first = 'K1' }
      // 执行当前用例
      await runCase(c)
    // 结束用例循环
    }

    // 点选交互（只在桌面视口做一次）
    if (vp.tag === 'desktop') {
      // 输入电字触发联想面板
      await typeIn('电')
      // 等待面板渲染完成
      await sleep(600)
      // 记录首条联想项线路号
      const before = await evalV(`(() => { const n = document.querySelector('.sug-item'); return n ? n.querySelector('.sug-no').innerText : null })()`)
      // 点击首条联想项
      await evalV(`document.querySelector('.sug-item').click()`)
      // 选线后整块视图换成地图（顶栏卸载、搜索行并入控制卡），要给数据加载留时间
      await waitFor(`!!document.querySelector('.ctrl .dir-cur .dc-no')`, 20000)
      // 再等待数据加载稳定
      await sleep(1500)
      // 读取点选后的页面数据
      const after = await evalV(MEASURE)
      // 点选后：联想面板与遮罩关闭；搜索行随顶栏搬进控制卡，输入框按选中的线路号回填；
      // 地图挂载 + 方向行线路号徽章显示同一条线路，才算真的「直达对应线路」
      const ok = !!(after && !after.panel && !after.mask && after.val === before
        // 续上判定地图挂载与控制卡线路号一致
        && after.mapOn && after.ctrlOn && after.curNo === before)
      // 打印点选用例标题
      console.log(`\n---- 点选「${before}」----`)
      // 打印面板关闭遮罩关闭与回填判定
      console.log(`面板关闭=${after && !after.panel ? '✓' : '✗'} 遮罩关闭=${after && !after.mask ? '✓' : '✗'} 输入框回填=${after && after.val} ${after && after.val === before ? '✓' : '✗'}`)
      // 打印地图挂载与控制卡线路号判定
      console.log(`地图挂载=${after && after.mapOn ? '✓' : '✗'} 控制卡在=${after && after.ctrlOn ? '✓' : '✗'} 控制卡线路号=${after && after.curNo} 期望=${before} ${after && after.curNo === before ? '✓' : '✗'} 综合=${ok ? '✓' : '✗'}`)
    // 结束桌面点选分支
    }
  // 结束视口循环
  }

  // 关闭连接与浏览器并按结果退出
  ws.close(); child.kill(); process.exit(0)
// 结束 onopen 主流程
}
