/**
 * 复制胶囊 + 全站下拉互斥体检：
 *   ① 五处复制入口统一为「左键执行 + 右键档位下拉（纯文本 / Excel / 图片）」，
 *      档位在任意一处切换后其余胶囊（含跨视图）即时同步，菜单恒垂直向下且与档位键右对齐；
 *   ② 复制 / 刷新间隔 / 搜索联想三类就地菜单同屏只留一个，点空白处统一收起。
 * 用法：node scripts/probes/probe-copy-menu.mjs [线路号]
 * 依赖：先 npm run dev:h5；PROBE_BASE 可指定端口
 * 不落盘、不截图，结论只在控制台
 */
// 导入子进程启动器（拉起无头 Edge）
import { spawn } from 'node:child_process'
// 导入文件系统模块（清理临时 profile）
import fs from 'node:fs'
// 导入路径模块
import path from 'node:path'
// 复用登录态注入工具（跳过登录页）
import { seedLogin } from './probe-auth.mjs'

// 被测线路号：取命令行首个参数，缺省 337
const LINE_NO = process.argv[2] || '337'
// 页面基址：可用 PROBE_BASE 覆盖
const BASE = process.env.PROBE_BASE || 'http://localhost:5173/boundless-whbis/'
// 无头 Edge 可执行文件路径
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
// CDP 调试端口（与其它探针错开）
const PORT = 9347
// 临时浏览器用户数据目录
const PROFILE = path.join(process.env.TMP || '.', 'edge-copymenu-prof')
// sleep 工具：ms 毫秒后兑现的 Promise
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 启动前清空上次的临时 profile
fs.rmSync(PROFILE, { recursive: true, force: true })

// 目标页面 URL：直达某线路某方向的走向图视图
const MAP_URL = `${BASE}#/pages/map/map?lineCode=420100-${LINE_NO}-0&direction=0&lineName=${encodeURIComponent(LINE_NO + '路')}`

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

// 在页面上下文求值并取回值（支持 Promise）
const evalV = async (expr) => {
  // 发送 Runtime.evaluate，等待 Promise 结果
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
  // 求值抛异常时返回错误标记
  if (r && r.exceptionDetails) return { __err: r.exceptionDetails.text }
  // 返回结果值，异常或空则返回 null
  return r && r.result ? r.result.value : null
// evalV 定义结束
}

// 页面侧读取表达式：收集复制胶囊 / 菜单 / 浮窗 / 联想等状态
const READ = `(() => {
  const pills = [...document.querySelectorAll('.copy-pill')];
  const txt = (n) => (n ? n.innerText.replace(/\\s+/g, ' ').trim() : null);
  const m = document.querySelector('.cp-menu');
  const mb = m ? m.getBoundingClientRect() : null;
  return {
    hash: location.hash.slice(0, 60),
    minTools: !!document.querySelector('.min-tools'),
    wins: [...document.querySelectorAll('.float-win .fw-title')].map((n) => n.innerText.trim()),
    minStore: uni.getStorageSync('whbis:min-stops-mode'),
    minHead: !!document.querySelector('.min-head-top'),
    parents: pills.map((p) => (p.parentElement ? p.parentElement.className : null)),
    count: pills.length,
    pills: pills.map((p) => {
      const b = p.getBoundingClientRect();
      return { main: txt(p.querySelector('.cp-main')), mode: txt(p.querySelector('.cp-mode-txt')), h: Math.round(b.height) };
    }),
    menuOpen: !!m,
    menu: [...document.querySelectorAll('.cp-opt')].map(txt),
    menuOn: txt(document.querySelector('.cp-opt.on')),
    menuRect: mb ? {
      w: Math.round(mb.width), h: Math.round(mb.height),
      inView: mb.top >= 0 && mb.left >= 0 && mb.right <= innerWidth + 0.5 && mb.bottom <= innerHeight + 0.5,
    } : null,
    menuDir: (() => {
      const m = document.querySelector('.cp-menu');
      const a = document.querySelector('.copy-pill.menu-open .cp-mode');
      if (!m || !a) return null;
      const mb = m.getBoundingClientRect(), ab = a.getBoundingClientRect();
      return { menuTop: Math.round(mb.top), anchorBottom: Math.round(ab.bottom),
               down: mb.top >= ab.bottom - 1, gap: Math.round(mb.top - ab.bottom),
               rightAligned: Math.abs(mb.right - ab.right) <= 2, bottomInView: mb.bottom <= innerHeight + 0.5 };
    })(),
    cpMenus: document.querySelectorAll('.cp-menu').length,
    refreshMenu: !!document.querySelector('.refresh-menu'),
    suggest: !!document.querySelector('.sug-panel'),
    store: localStorage.getItem('whbis:copy-mode'),
  };
})()`

// 按选择器点击第 i 个元素，找不到返回 null
const click = (sel, i = 0) => evalV(`(() => { const n = document.querySelectorAll('${sel}')[${i}]; if (!n) return null; n.click(); return true })()`)

// CDP 连接建立后开始体检流程
ws.onopen = async () => {
  // 启用 Page 域
  await send('Page.enable')
  // 启用 Runtime 域
  await send('Runtime.enable')
  // 注入登录态，跳过登录页
  await seedLogin({ send, BASE, sleep })

  // 清掉历史档位，从默认 text 起验
  await send('Page.navigate', { url: 'about:blank' })
  // 等 300ms 让跳转生效
  await sleep(300)
  // 回到应用入口
  await send('Page.navigate', { url: BASE })
  // 等 1.5s 让应用初始化
  await sleep(1500)
  // 清掉复制档位、置极简站牌开关，并打印当前存储
  console.log('SEED=' + JSON.stringify(await evalV(
    // 清复制档位并打开极简站牌
    `uni.removeStorageSync('whbis:copy-mode'); uni.setStorageSync('whbis:min-stops-mode', true);` +
    // 读回两个存储值
    `({ minMode: uni.getStorageSync('whbis:min-stops-mode'), copyMode: uni.getStorageSync('whbis:copy-mode') })`
  // 打印初始化结果
  )))

  // ① 地图页：车辆面板 + 发车时刻两个胶囊
  await send('Page.navigate', { url: 'about:blank' })
  // 等 500ms 让跳转生效
  await sleep(500)
  // 导航到地图页
  await send('Page.navigate', { url: MAP_URL })
  // 等 11s 让地图与面板渲染完成
  await sleep(11000)
  // 打印地图页的胶囊状态
  console.log('A=地图页 ' + JSON.stringify(await evalV(READ)))

  // ② 点控制卡「线路」档位，开实时线路浮窗（极简面板的 3 个胶囊一起在场）
  console.log('TABS=' + JSON.stringify(await evalV(
    // 收集全部页签名并点击「线路」
    `(() => { const all = [...document.querySelectorAll('.seg-tab')]; return { tabs: all.map((n) => n.innerText.trim()), clicked: all.find((n) => n.innerText.trim() === '线路') ? !!all.find((n) => n.innerText.trim() === '线路').click() : null } })()`
  // 打印点击结果
  )))
  // 等 7s 让浮窗与数据加载完成
  await sleep(7000)
  // 打印实时线路窗的胶囊状态
  console.log('B=实时线路窗 ' + JSON.stringify(await evalV(READ)))

  // ③ 窗头点「▤ 极简站牌」：极简面板的 3 个复制胶囊随之出现
  await evalV(`(() => { const b = [...document.querySelectorAll('.fw-actions .fw-act')].find((n) => n.innerText.includes('极简')); if (!b) return null; b.click(); return true })()`)
  // 等 1.5s 让极简面板出现
  await sleep(1500)
  // 打印极简面板的胶囊状态
  console.log('C=极简面板 ' + JSON.stringify(await evalV(READ)))

  // ④ 展开第一个胶囊（线路）的档位下拉
  await evalV(`(() => { const a = document.querySelectorAll('.copy-pill .cp-mode'); a[0].click(); return a.length })()`)
  // 等 350ms 让菜单展开
  await sleep(350)
  // 打印展开下拉后的状态
  console.log('D=展开下拉 ' + JSON.stringify(await evalV(READ)))

  // ⑤ 选「复制为 Excel」：同屏 5 个胶囊应全部同步
  await click('.cp-opt', 1)
  // 等 450ms 让同步生效
  await sleep(450)
  // 打印切换 Excel 后的状态
  console.log('E=切Excel ' + JSON.stringify(await evalV(READ)))

  // ⑥ 再从最后一个胶囊切「图片」：5 个同样一起变
  await evalV(`(() => { const a = document.querySelectorAll('.copy-pill .cp-mode'); a[a.length - 1].click(); return a.length })()`)
  // 等 350ms 让菜单展开
  await sleep(350)
  // 点下拉第 3 项（图片）
  await click('.cp-opt', 2)
  // 等 450ms 让同步生效
  await sleep(450)
  // 打印切换图片后的状态
  console.log('F=切图片 ' + JSON.stringify(await evalV(READ)))

  // ⑦ 线路库：列表头的「匹配 N 条」旁也应是同一枚胶囊（继承「图片」档位）
  await evalV(`(() => { const t = [...document.querySelectorAll('.seg-tab')].find((n) => n.innerText.trim() === '线路库'); if (!t) return null; t.click(); return true })()`)
  // 等 6s 让线路库加载完成
  await sleep(6000)
  // 打印线路库的胶囊状态
  console.log('G=线路库 ' + JSON.stringify(await evalV(READ)))

  // ⑧ 矮视口：按钮离视口底边不足一屏菜单高度时，仍须垂直向下（旧实现在这里会翻到上方）
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 420, deviceScaleFactor: 1, mobile: false })
  // 等 1.6s 让布局重排
  await sleep(1600)
  // 点第一个胶囊的档位键
  await evalV(`(() => { const a = document.querySelectorAll('.copy-pill .cp-mode'); a[0].click(); return a.length })()`)
  // 等 350ms 让菜单展开
  await sleep(350)
  // 打印矮视口下的菜单方向
  console.log('H=矮视口展开 ' + JSON.stringify(await evalV(READ)))

  // 恢复 1440×900 视口
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  // 等 1.2s 让布局重排
  await sleep(1200)

  // ⑨ 互斥：展开刷新间隔下拉时，复制下拉必须收起
  await evalV(`(() => { const a = document.querySelector('.rp-mode'); if (!a) return null; a.click(); return true })()`)
  // 等 350ms 让互斥生效
  await sleep(350)
  // 打印刷新挤掉复制的结果
  console.log('I=刷新挤掉复制 ' + JSON.stringify(await evalV(READ)))

  // ⑩ 反向：展开复制下拉时，刷新下拉必须收起
  await evalV(`(() => { const a = document.querySelector('.copy-pill .cp-mode'); if (!a) return null; a.click(); return true })()`)
  // 等 350ms 让互斥生效
  await sleep(350)
  // 打印复制挤掉刷新的结果
  console.log('J=复制挤掉刷新 ' + JSON.stringify(await evalV(READ)))

  // ⑪ 同屏连点两个复制胶囊：只能留一个菜单
  await evalV(`(() => { const a = document.querySelectorAll('.copy-pill .cp-mode'); if (a.length < 2) return null; a[0].click(); a[1].click(); return a.length })()`)
  // 等 350ms 让互斥生效
  await sleep(350)
  // 打印胶囊互斥结果
  console.log('K=胶囊互斥 ' + JSON.stringify(await evalV(READ)))

  // ⑫ 点空白处：所有就地菜单统一收起
  await evalV(`document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))`)
  // 等 350ms 让菜单收起
  await sleep(350)
  // 打印点空白后的状态
  console.log('L=点空白 ' + JSON.stringify(await evalV(READ)))

  // ⑬ 搜索联想同样参与互斥：切回地图页让搜索框可见，再用 CDP 真实键入
  await evalV(`(() => { const t = [...document.querySelectorAll('.seg-tab')].find((n) => n.innerText.trim() === '地图'); if (!t) return null; t.click(); return true })()`)
  // 等 1.2s 让视图切换
  await sleep(1200)
  // 聚焦搜索输入框
  await evalV(`(() => { const i = document.querySelector('input.search-input') || document.querySelector('.search-input input') || document.querySelector('input'); if (!i) return null; i.focus(); return i.className })()`)
  // 用 CDP 真实键入 337 触发联想
  await send('Input.insertText', { text: '337' })
  // 等 700ms 让联想面板出现
  await sleep(700)
  // 打印联想展开状态
  console.log('M=联想展开 ' + JSON.stringify(await evalV(READ)))

  // ⑭ 联想面板过去没有点外部关闭，现在由仲裁器统一接管
  await evalV(`document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))`)
  // 等 350ms 让联想收起
  await sleep(350)
  // 打印联想点空白后的状态
  console.log('N=联想点空白 ' + JSON.stringify(await evalV(READ)))

  // 杀掉浏览器进程
  child.kill()
  // 正常退出
  process.exit(0)
// ws.onopen 回调结束
}
