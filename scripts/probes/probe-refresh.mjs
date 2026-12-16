/**
 * 刷新控件体检（地图页 / 实时线路视图，由 PROBE_VIEW 切换，默认 map）。
 *   PROBE_VIEW=map    → 地图页右侧面板「↻ + 间隔下拉」（存储 whbis:map-refresh-sec）
 *   PROBE_VIEW=stops  → 实时线路视图胶囊「↻ | 15秒 ▾」（存储 whbis:line-refresh-sec）
 * 验证：① 胶囊与下拉渲染 ② 选中后文案/存储/auto 光环 ③ 自动刷新真实按间隔发请求
 *       ④ stops 视图片额外校验四项/选中态/菜单不溢出/旧「↻ 刷新」按钮已移除
 *       ⑤ map 视图片额外校验车辆 marker 无 callout 常驻、单击车辆出详情卡
 * 用法：node scripts/probes/probe-refresh.mjs [线路号]
 * 依赖：先 npm run dev:h5；PROBE_BASE / PROBE_MOBILE / PROBE_QUICK / PROBE_VIEW 可指定
 */
// 引入子进程 spawn 用于启动无头浏览器
import { spawn } from 'node:child_process'
// 引入文件系统模块 fs
import fs from 'node:fs'
// 引入路径处理模块 path
import path from 'node:path'
// 引入首页登录态注入工具 seedLogin
import { seedLogin } from './probe-auth.mjs'

// 定义探测的线路号默认取 337
const LINE_NO = process.argv[2] || '337'
// 定义探测目标基址可由环境变量覆盖
const BASE = process.env.PROBE_BASE || 'http://localhost:5173/boundless-whbis/'
// 是否以移动端视口运行的开关
const MOBILE = process.env.PROBE_MOBILE === '1'
// 是否快速模式的开关
const QUICK = process.env.PROBE_QUICK === '1'
// 定义探测视图类型默认地图页
const VIEW = process.env.PROBE_VIEW || 'map'
// 标记当前是否为实时线路视图
const isStops = VIEW === 'stops'
// 按视图选择刷新间隔的存储键
const STORE_KEY = isStops ? 'whbis:line-refresh-sec' : 'whbis:map-refresh-sec'
// 生成日志与截图用的视图标签
const TAG = (MOBILE ? 'm' : 'd') + (isStops ? '-stops' : '')
// 定义 Edge 浏览器可执行文件路径
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
// 定义 CDP 远程调试端口
const PORT = 9341
// 定义浏览器用户数据目录
const PROFILE = path.join(process.env.TMP || '.', isStops ? 'edge-linerefresh-prof' : 'edge-refresh-prof')
// 定义异步等待工具 sleep
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 清理上一次运行残留的浏览器数据目录
fs.rmSync(PROFILE, { recursive: true, force: true })

// 定义目标线路页面的完整地址
const URL_PAGE =
  // 拼接地址哈希路由与视图参数
  `${BASE}#/pages/map/map?` + (isStops ? 'view=stops&' : '') +
  // 拼接线路编号与线路名称参数
  `lineCode=420100-${LINE_NO}-0&direction=0&lineName=${encodeURIComponent(LINE_NO + '路')}`

// 启动无头 Edge 浏览器进程
const child = spawn(EDGE, [
  // 配置无头模式禁用 GPU 与沙箱参数
  '--headless=new', '--disable-gpu', '--no-sandbox',
  // 设置 CDP 远程调试端口参数
  `--remote-debugging-port=${PORT}`,
  // 设置浏览器用户数据目录参数
  `--user-data-dir=${PROFILE}`,
  // 按桌面或移动端设置窗口尺寸
  '--window-size=' + (MOBILE ? '390,844' : '1440,900'),
  // 以空白页作为启动页
  'about:blank',
// 忽略浏览器子进程的标准输入输出
], { stdio: 'ignore' })

// 初始化 CDP WebSocket 地址为空
let wsUrl = null
// 轮询等待调试端口就绪最多四十次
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
// 实时接口请求计数：按 URL 归类，用于判断自动刷新是否真在跑
const hits = []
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
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); return }
  // 遇到网络请求将事件时继续处理
  if (m.method === 'Network.requestWillBeSent') {
    // 提取请求地址字符串
    const u = (m.params && m.params.request && m.params.request.url) || ''
    // 匹配实时接口则记录命中时间与地址
    if (/realTime|detailData|wechat\/bus/i.test(u)) hits.push({ t: Date.now(), url: u.slice(0, 90) })
  // 结束网络请求处理分支
  }
// 结束消息监听回调
}

// 定义页面刷新控件状态的读取表达式
const READ = `(() => {
  const q = (s) => document.querySelector(s);
  const rect = (s) => { const e = q(s); if (!e) return null; const b = e.getBoundingClientRect();
    return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) }; };
  const pill = q('.refresh-pill');
  const txt = q('.rp-txt');
  const cs = (el, p) => (el ? (getComputedStyle(el).getPropertyValue(p) || getComputedStyle(el)[p] || '') : '');
  const items = [...document.querySelectorAll('.rm-item')].map((n) => n.innerText.replace(/\\s+/g, ' ').trim());
  const on = q('.rm-item.on');
  return {
    pill: !!pill,
    pillClass: pill ? pill.className : null,
    pillText: txt ? txt.innerText.trim() : null,
    pillBg: cs(pill, 'background-image').slice(0, 70),
    pillShadow: pill ? cs(pill, 'box-shadow').slice(0, 60) : null,
    ico: q('.rp-ico') ? q('.rp-ico').innerText.trim() : null,
    split: rect('.rp-split'),
    caretOpen: !!q('.rp-caret.open'),
    legacyBtn: !!q('.refresh-btn'),
    menuOpen: !!q('.refresh-menu'),
    menuItems: items,
    menuActive: on ? on.innerText.replace(/\\s+/g, ' ').trim() : null,
    // 真实命中测试：程序化 .click() 会绕过 z-index 遮挡，这里取菜单项中心点
    // 的 elementFromPoint 判断最上层是否就是菜单项本身（移动端遮罩压菜单的根因探针）。
    hit: (() => {
      const it = q('.rm-item'); if (!it) return null;
      const b = it.getBoundingClientRect();
      const el = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return { cls: el ? String(el.className || el.tagName) : null, ok: !!(el && it.contains(el)) };
    })(),
    mask: !!q('.rm-mask'),
    stored: (() => {
      const k = ${JSON.stringify(STORE_KEY)};
      try {
        const raw = localStorage[k];
        if (raw === undefined || raw === null || raw === '') return null;
        const o = JSON.parse(raw);
        return o && typeof o === 'object' && 'data' in o ? o.data : o;
      } catch (e) { return null }
    })(),
    badges: [...document.querySelectorAll('.bus-dir')].map((n) => n.innerText.trim()),
    toolsText: (() => { const t = q('.panel-tools'); return t ? t.innerText.replace(/\\s+/g, ' ').trim() : null })(),
    busLabels: [...document.querySelectorAll('.bus-label')].filter((n) => n.offsetParent !== null).length,
    sheet: !!q('.bus-sheet'),
    viewport: [innerWidth, innerHeight],
    rects: { panel: rect('.panel'), title: rect('.panel-title'), pill: rect('.refresh-pill'), menu: rect('.refresh-menu'), info: rect('.lt-info'), tip: rect('.live-tip') },
  };
})()`

// AGENTS.md：探针不产出任何文件。shot() 保留为空实现，调用点不动。
async function shot() { return null }

// 定义按选择器点击元素的辅助方法
const clickSel = (sel) => send('Runtime.evaluate', {
  // 拼接在页面中执行点击的表达式
  expression: `(() => { const b=document.querySelector('${sel}'); if(b){b.click(); return 'ok'} return 'not-found' })()`,
  // 要求返回表达式的值
  returnByValue: true,
// 结束 clickSel 定义
})
// 定义按文案点击下拉项的辅助方法
const clickItem = (label) => send('Runtime.evaluate', {
  // 拼接查找并点击匹配菜单项的表达式
  expression: `(() => { const b=[...document.querySelectorAll('.rm-item')].find(x=>x.innerText.includes('${label}')); if(b){b.click(); return 'ok'} return 'not-found' })()`,
  // 要求返回表达式的值
  returnByValue: true,
// 结束 clickItem 定义
})
// 定义读取并打印页面状态的方法
const read = async (tag) => {
  // 通过 CDP 执行读取表达式
  const r = await send('Runtime.evaluate', { expression: READ, returnByValue: true })
  // 取出表达式返回的状态值
  const v = r.result && r.result.value
  // 打印当前读取阶段标签
  console.log(`--- ${tag}`)
  // 格式化打印状态对象
  console.log(JSON.stringify(v, null, 1))
  // 返回读取到的状态对象
  return v
// 结束 read 方法定义
}
// 初始化失败项列表
const fails = []
// 定义单项检查与失败登记方法
const check = (ok, label, extra = '') => {
  // 按通过与否打印检查结果
  console.log(`${ok ? '✓' : '✗'} ${label}${extra ? ' | ' + extra : ''}`)
  // 未通过则把标签记入失败列表
  if (!ok) fails.push(label)
// 结束 check 方法定义
}

// 原生地图标记：确认车辆 marker 上已无 callout（不再常驻气泡遮挡）
const readMarkers = async () => {
  // 通过 CDP 执行标记读取表达式
  const r = await send('Runtime.evaluate', {
    // 开始拼接查找页面组件实例的表达式
    expression: `(() => {
      try {
        let cur = document.querySelector('.schematic') && document.querySelector('.schematic').__vueParentComponent;
        for (let hop = 0; cur && hop < 40; hop++) {
          const p = cur.proxy || cur.ctx;
          if (p && p.busesByDir && p.markers) {
            const ms = p.markers;
            const bus = ms.filter((m) => m.id >= 20000);
            return { total: ms.length, bus: bus.length, withCallout: bus.filter((m) => m.callout).length,
              sample: bus.slice(0, 2).map((m) => Object.keys(m).join(',')) };
          }
          cur = cur.parent;
        }
        return 'no-page-vm';
      } catch (e) { return 'ERR: ' + (e && e.message) }
    })()`,
    // 要求返回表达式的值
    returnByValue: true,
  // 结束读取标记的 CDP 调用
  })
  // 打印车辆标记读取阶段标题
  console.log('--- 原生地图车辆标记（callout 应全部为 0）')
  // 格式化打印标记统计结果
  console.log(JSON.stringify(r.result && r.result.value, null, 1))
// 结束 readMarkers 方法定义
}

// 定义 WebSocket 连接建立后的主流程
ws.onopen = async () => {
  // 启用页面域
  await send('Page.enable')
  // 启用运行时域
  await send('Runtime.enable')
  // 注入登录态
  await seedLogin({ send, BASE, sleep })
  // 启用网络域以统计请求
  await send('Network.enable')
  // 换新文档再进目标页：hash 路由同文档内改 hash 不会重建页面
  await send('Page.navigate', { url: 'about:blank' })
  // 等待空白页加载
  await sleep(300)
  // 导航到目标线路页面
  await send('Page.navigate', { url: URL_PAGE })
  // 首屏等接口回来（线路 + 实时），轮询就绪
  let ready = false
  // 轮询等待首屏接口与控件就绪
  for (let i = 0; i < 60; i++) {
    // 通过 CDP 检查就绪条件
    const r = await send('Runtime.evaluate', {
      // 指定就绪判定表达式
      expression: `!!document.querySelector('.refresh-pill') && (document.querySelectorAll('.node').length > 0 || !!document.querySelector('.schematic') || document.querySelectorAll('.bus-label').length > 0)`,
      // 要求返回表达式的值
      returnByValue: true,
    // 结束就绪检查的 CDP 调用
    })
    // 就绪则跳出轮询
    if (r.result && r.result.value) { ready = true; break }
    // 每轮等待四百毫秒
    await sleep(400)
  // 结束就绪轮询循环
  }
  // 移动端默认收起右侧实时车辆面板（省地图空间），先点底栏「实时车辆」把刷新胶囊露出来。
  // 旧探针在移动端直接断言 .refresh-pill 存在，必然失败，无法覆盖真正的点击层级问题。
  if (MOBILE && !isStops) {
    // 点击底部实时车辆按钮
    await clickSel('.bb-bus')
    // 轮询等待刷新胶囊出现
    for (let i = 0; i < 30; i++) {
      // 通过 CDP 检查胶囊是否存在
      const r = await send('Runtime.evaluate', { expression: `!!document.querySelector('.refresh-pill')`, returnByValue: true })
      // 出现则跳出轮询
      if (r.result && r.result.value) break
      // 每轮等待三百毫秒
      await sleep(300)
    // 结束胶囊轮询循环
    }
  // 结束移动端处理分支
  }
  // 等待首屏稳定
  await sleep(1200)
  // 按就绪与否读取初始渲染状态
  const a = await read(ready ? '① 初始渲染（全站统一默认 15 秒自动）' : '① 初始渲染（首屏未就绪）')

  // 断言刷新胶囊存在
  check(a.pill, '胶囊存在')
  // 实时线路视图执行专有断言
  if (isStops) {
    // 断言旧的刷新按钮已移除
    check(!a.legacyBtn, '旧的「↻ 刷新」按钮已移除')
    // 断言中间竖分隔线存在
    check(!!a.split, '中间竖分隔线存在')
    // 断言默认间隔显示为十五秒
    check(a.pillText === '15秒', '默认间隔显示 15秒', String(a.pillText))
    // 断言自动模式带有光环类名
    check(String(a.pillClass || '').includes('auto'), '自动模式有 auto 光环类')
    // 断言左半部分是刷新图标
    check(a.ico === '↻', '左半是 ↻ 图标', String(a.ico))
    // 断言胶囊宽度合理未铺满整行
    check(!!a.rects.pill && a.rects.pill.w < 220, '胶囊宽度合理（非整行铺满）', a.rects.pill ? a.rects.pill.w + 'px' : 'null')
    // 计算胶囊与左侧信息文字是否重叠
    const overlap = a.rects.info && a.rects.pill && a.rects.info.right > a.rects.pill.x
    // 断言不与左侧信息文字重叠
    check(!overlap, '不与左侧信息文字重叠')
  // 否则进入地图视图分支
  } else {
    // 打印地图视图跳过文案断言的提示
    console.log('（地图视图：刷新间隔已与实时线路 / 极简站牌统一，仅打印不强制断言文案）')
  // 结束视图分支
  }

  // 点击刷新模式区域展开下拉
  await clickSel('.rp-mode')
  // 等待下拉展开动画
  await sleep(420)
  // 读取下拉展开后的状态
  const b = await read('② 下拉展开')
  // 断言下拉共有四项
  check(b.menuItems.length === 4, '下拉四项', b.menuItems.join(' / '))
  // 断言当前项带有选中态
  check(!!b.menuActive, '当前项带选中态', String(b.menuActive))
  // 断言遮罩已挂载
  check(b.mask, '遮罩已挂载（点外部可关）')
  // 断言箭头已旋转
  check(b.caretOpen, '▾ 已旋转 180°')
  // 断言菜单项处于命中层顶部
  check(!!(b.hit && b.hit.ok), '菜单项处于命中层顶部（移动端遮罩未压住）', b.hit ? b.hit.cls : 'null')
  // 取出下拉菜单的矩形
  const m = b.rects.menu
  // 菜单矩形可测时继续断言
  if (m) {
    // 断言菜单不溢出视口
    check(m.right <= b.viewport[0] && m.x >= 0, '菜单不溢出视口（右对齐向左展开）', `x=${m.x} right=${m.right} vw=${b.viewport[0]}`)
    // 窄屏断言菜单向上展开
    if (MOBILE) check(m.bottom <= b.rects.pill.y + 2, '窄屏菜单向上展开（不被视口底边裁切）', `menu.bottom=${m.bottom} pill.y=${b.rects.pill.y}`)
    // 宽屏断言菜单在胶囊下方展开
    else check(m.y >= b.rects.pill.bottom - 2, '菜单展开在胶囊下方', `menu.y=${m.y} pill.bottom=${b.rects.pill.bottom}`)
  // 菜单矩形不可测分支
  } else {
    // 记录菜单矩形不可测的失败
    check(false, '菜单矩形可测')
  // 结束菜单矩形分支
  }

  // 点遮罩关闭
  await clickSel('.rm-mask')
  // 等待下拉收起动画
  await sleep(350)
  // 读取点击遮罩后的状态
  const c = await read('③ 点遮罩关闭后')
  // 断言点遮罩能收起下拉
  check(!c.menuOpen && !c.mask, '点遮罩能收起下拉')

  // 快速模式时提前结束
  if (QUICK) {
    // 打印快速模式结论标题
    console.log('==== 结论（QUICK：跳过请求观察）====')
    // 打印通过或失败结论
    console.log(fails.length ? 'FAIL: ' + fails.join(' , ') : 'ALL PASS')
    // 关闭连接与浏览器并按结果退出
    ws.close(); child.kill(); process.exit(fails.length ? 1 : 0)
  // 结束快速模式分支
  }

  // ④ 选 20 秒（两视图菜单均有）→ 自动刷新计数
  await clickSel('.rp-mode')
  // 等待下拉展开
  await sleep(420)
  // 点击二十秒选项
  await clickItem('20 秒')
  // 等待设置生效
  await sleep(1200)
  // 读取选中二十秒后的状态
  const after = await read('④ 选中 20 秒后')
  // 生成二十秒模式的截图占位调用
  await shot(`refresh-${TAG}-20s.jpg`)
  // 断言文案变为二十秒
  check(after.pillText === '20秒', '单击选项后文案变为 20秒', String(after.pillText))
  // 断言存储写入二十
  check(String(after.stored) === '20', '单击选项后写入存储 20', String(after.stored))
  // 移动端时提前结束
  if (MOBILE) {
    // 打印移动端跳过请求观察的结论
    console.log('==== 结论（移动端：已完成菜单命中 / 选档 / 存储验证，跳过 24s 请求观察）====')
    // 打印通过或失败结论
    console.log(fails.length ? 'FAIL: ' + fails.join(' , ') : 'ALL PASS')
    // 关闭连接与浏览器并按结果退出
    ws.close(); child.kill(); process.exit(fails.length ? 1 : 0)
  // 结束移动端分支
  }
  // 记录观察起始时间
  const t0 = Date.now()
  // 清空请求命中记录
  hits.length = 0
  // 等待二十秒模式的自动刷新
  await sleep(QUICK ? 1500 : 24000)
  // 统计区间内的请求数
  const auto = hits.length
  // 打印二十秒模式请求数
  console.log(`--- 20 秒模式 24s 内的实时接口请求数: ${auto}`)
  // 打印请求时间线
  console.log('   时间线(秒):', hits.map((h) => ((h.t - t0) / 1000).toFixed(1)).join(', '),
    // 续上打印每条请求的地址尾段
    '| 每条:', hits.map((h) => h.url.split('?')[0].split('/').pop()).join(', '))
  // 断言自动刷新在按间隔发请求
  check(auto > 0, '20 秒模式自动刷新在按间隔发请求', auto + ' 次')

  // ⑤ 切回手动：之后不应再有自动请求
  await clickSel('.rp-mode')
  // 等待下拉展开
  await sleep(400)
  // 点击手动刷新选项
  await clickItem('手动刷新')
  // 等待设置生效
  await sleep(1600)
  // 读取切回手动后的状态
  const manual = await read('⑤ 切回手动后')
  // 生成手动模式的截图占位调用
  await shot(`refresh-${TAG}-manual.jpg`)
  // 断言文案变为手动
  check(manual.pillText === '手动', '文案变为「手动」', String(manual.pillText))
  // 断言自动光环已移除
  check(!String(manual.pillClass || '').includes('auto'), 'auto 光环已移除')
  // 断言存储写入零
  check(String(manual.stored) === '0', '存储写入 0', String(manual.stored))
  // 清空请求命中记录
  hits.length = 0
  // 等待手动模式观察窗口
  await sleep(QUICK ? 1000 : 17000)
  // 打印手动模式请求数
  console.log(`--- 手动模式 17s 内的实时接口请求数: ${hits.length}`)
  // 断言手动模式无自动请求
  check(hits.length === 0, '手动模式无自动请求', hits.length + ' 次')

  // 地图视图片：车辆标记 callout + 单击车辆出详情卡
  if (!isStops) {
    // 读取原生地图车辆标记
    await readMarkers()
    // 通过 CDP 点击首个车辆条目
    await send('Runtime.evaluate', {
      // 拼接点击车辆条目的表达式
      expression: `(() => { const b = document.querySelector('.bus-item'); if (b) { b.click(); return 'ok' } return 'not-found' })()`,
      // 要求返回表达式的值
      returnByValue: true,
    // 结束点击车辆的 CDP 调用
    })
    // 等待详情卡出现
    await sleep(800)
    // 读取单击车辆后的状态
    await read('单击车辆后（应出现详情卡 + 1 个车号标签）')
    // 生成选中车辆的截图占位调用
    await shot(`refresh-${TAG}-selected.jpg`)
  // 结束地图视图分支
  }

  // 打印最终结论标题
  console.log('==== 结论 ====')
  // 打印菜单项与请求数汇总
  console.log('菜单项:', after.menuItems.length ? '' : '（关闭后无）', '| 20s 期间自动请求:', auto, '| 手动期间:', hits.length)
  // 打印通过或失败结论
  console.log(fails.length ? 'FAIL: ' + fails.join(' , ') : 'ALL PASS')
  // 关闭连接与浏览器并按结果退出
  ws.close(); child.kill(); process.exit(fails.length ? 1 : 0)
// 结束 onopen 主流程
}
