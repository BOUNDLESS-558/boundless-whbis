/**
 * 车辆完整自编号采集（buspedia.top 车队页 → bus-number-map.json）
 *
 * 背景：后端 /detailData 的 busId = MD5(orgBusId)，只能还原出纯数字自编号
 *   （如 22517）。buspedia 的车队页列出「完整自编号段」，形如
 *   `125B2023~2025`（1公司 + 25 + 车型字母B + 车号2023~2025），
 *   用户希望优先显示这种完整形式。
 *
 * 数据源（需登录，用户 2026-11-20 提供账号）：
 *   1) https://buspedia.top/comp/zek3io          —— 武汉集团车队表，提取所有 /model/{id} 车型
 *   2) https://buspedia.top/comp/zek3io/fleet/{id} —— 每个车型页各年份批次列的「自编号段」（所有含编号段特征的 .data-cell）
 *
 * 编号段格式：每行 `{公司号}{25}{车型字母}{车号范围}`，7 行对应 1~7 公司。
 *   范围写法：`2023~2025`（连号）、`311~313, 315~321`（多段）、`2043`（单号）。
 *
 * 用法：
 *   $env:BP_USER="账号"; $env:BP_PASS="密码"; node scripts/scan/scan-busnumber.mjs           # 全量采集
 *   node scripts/scan/scan-busnumber.mjs --limit 30      # 只抓前 30 个车型（验证用）
 *   node scripts/scan/scan-busnumber.mjs --fresh         # 忽略断点，重新抓
 *   node scripts/scan/scan-busnumber.mjs --parse-only    # 只从已抓原始数据生成映射表，不联网
 *
 * 环境变量：
 *   BP_USER / BP_PASS   buspedia 账号（必需，除非 --parse-only）
 *   EDGE_PATH           Edge 可执行文件（默认系统安装路径）
 *
 * 设计：
 *   - Playwright + Edge 渲染（该站 API 需登录且 Node 直连不稳，浏览器渲染最可靠）；
 *   - 强重试 + 断点续跑：每抓一个车型立即落盘 .cache/state/busnumber-runtime.json，中断后重跑自动续；
 *   - 认证靠浏览器登录后 localStorage 的 JWT，Cookie 过期会重新登录。
 *
 * 依赖：playwright-core（脚本内按需从 .tmp-pw 加载；CI 用 npx playwright 或预装）。
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径处理模块
import path from 'node:path'
// 导入 URL 与文件路径转换工具
import { fileURLToPath, pathToFileURL } from 'node:url'

// 根据当前脚本路径求所在目录
const __dirname = path.dirname(fileURLToPath(import.meta.url))
// 求项目根目录（脚本在 scripts/scan/，需上溯两级）
const ROOT = path.resolve(__dirname, '..', '..')
// 运行时状态目录（.cache/state：不入库、不进 H5 产物）
const STATE_DIR = path.resolve(ROOT, '.cache/state')
// 确保状态目录存在（后续写断点与登录态文件前需要）
fs.mkdirSync(STATE_DIR, { recursive: true })
// 定义断点续跑状态文件路径
const RUNTIME = path.join(STATE_DIR, 'busnumber-runtime.json')
// 定义 buspedia 浏览器登录态文件路径
const BP_STATE = path.join(STATE_DIR, 'buspedia-state.json')
// 定义最终映射表输出路径
const OUT = path.resolve(ROOT, 'src/static/data/bus-number-map.json')
// 定义 Edge 可执行文件路径，可用环境变量覆盖
const EDGE = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
// 读取 buspedia 登录账号
const USER = process.env.BP_USER || ''
// 读取 buspedia 登录密码
const PASS = process.env.BP_PASS || ''
// 定义集团在 buspedia 的公司编号
const COMP = 'zek3io' // 武汉公交集团在 buspedia 的 comp id
// 定义 buspedia 站点主机地址
const BASE = 'https://buspedia.top'

// 获取命令行参数数组
const argv = process.argv.slice(2)
// 定义参数解析函数
const argOf = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
// 定义判断选项是否存在的函数
const has = (n) => argv.includes('--' + n)
// 解析只抓前若干个车型的限制数
const LIMIT = Number(argOf('limit', 0))
// 解析并发数并保证至少为一
const CONCURRENCY = Math.max(1, Number(process.env.BP_CONCURRENCY || argOf('concurrency', 4)))
// 判断是否忽略断点重新抓
const FRESH = has('fresh')
// 判断是否仅解析已抓数据不联网
const PARSE_ONLY = has('parse-only')
// 定义延时等待函数
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 动态加载 playwright-core（优先项目 .tmp-pw，其次全局） */
// 定义动态加载 playwright-core 函数开始
async function loadPlaywright() {
  // 遍历候选加载路径开始
  for (const p of [
    // 项目临时目录下的 playwright-core 路径
    path.join(ROOT, '.tmp-pw/node_modules/playwright-core/index.js'),
    // 全局模块名路径
    'playwright-core',
  // 候选路径数组结束
  ]) {
    // 进入本次加载尝试
    try {
      // 按路径类型动态导入模块
      const mod = p.endsWith('.js') ? (await import(pathToFileURL(p).href)).default : (await import(p)).default
      // 模块含 chromium 则返回
      if (mod && mod.chromium) return mod
    // 导入失败则尝试下一个
    } catch (e) { /* 试下一个 */ }
  // 候选遍历结束
  }
  // 全部失败则抛出安装提示错误
  throw new Error('找不到 playwright-core。请运行：npm install playwright-core --no-save --prefix ./.tmp-pw')
// 加载函数结束
}

// ——— 解析：编号段 → 完整编号映射 ———
/**
 * 解析一行编号段，如 "325N340~343, 345~353, 355"
 * @returns {Array<{full:string, company:number, letter:string, num:string}>}
 */
// 定义编号段展开函数开始
export function expandSegment(line) {
  // 初始化展开结果数组
  const out = []
  // 格式：公司号(1位) + 批次码(1~2位数字) + 车型字母(可选) + 车号范围
  // 例：125B2023、115Y562~596、105A123、16Y0001~0037、325G322
  const m = String(line).trim().match(/^(\d)(\d{1,2})?([A-Z])?(.+)$/)
  // 匹配失败则返回空数组
  if (!m) return out
  // 取公司号
  const company = Number(m[1])
  // 取批次码用于新旧年份冲突时优先取新
  const batch = Number(m[2] || 0) // 批次码=年份后两位（如 07→2007、17→2017），用于新旧年份冲突时优先取新
  // 取车型字母，可为空
  const letter = m[3] || ''
  // 取车号范围主体
  const body = m[4]
  // 拆分逗号段，展开 ~ 范围
  for (const part of body.split(',')) {
    // 去掉段首尾空格
    const p = part.trim()
    // 匹配连号范围
    const rg = p.match(/^(\d+)~(\d+)$/)
    // 命中连号范围时
    if (rg) {
      // 取范围起止数值
      const a = Number(rg[1]), b = Number(rg[2])
      // 保留原文位数避免误匹配
      const width = rg[1].length // 保留原文位数（如 001~050 补零到 3 位，避免误匹配无零的短编号）
      // 范围合理且跨度不超限则展开
      if (b >= a && b - a <= 2000) {
        // 从起始到结束逐个车号
        for (let n = a; n <= b; n++) {
          // 按原文位数补零生成车号文本
          const s = String(n).padStart(width, '0')
          // 组装完整编号并压入结果
          out.push({ company, batch, letter, num: s, full: `${company}${m[2] || ''}${letter}${s}` })
        // 车号遍历结束
        }
      // 范围条件结束
      }
    // 否则若为单个车号
    } else if (/^\d+$/.test(p)) {
      // 组装完整编号并压入结果
      out.push({ company, batch, letter, num: p, full: `${company}${m[2] || ''}${letter}${p}` })
    // 单号分支结束
    }
  // 逗号段遍历结束
  }
  // 返回展开结果
  return out
// 展开函数结束
}

// 定义映射表构建函数开始
function buildMap(rows) {
  // 初始化完整编号到信息的映射
  const byFull = {}
  // 初始化系统编号到完整编号列表的映射
  const byNum = {} // num → [full]（跨公司/车型可能重复，保留全部）
  // 初始化编号段行数统计
  let segLines = 0
  // 遍历车型数据
  for (const r of rows) {
    // 按行拆分该车型的编号段文本
    for (const line of (r.segments || '').split('\n')) {
      // 空行则跳过
      if (!line.trim()) continue
      // 编号段行数递增
      segLines++
      // 展开当前行得到完整编号列表
      for (const x of expandSegment(line)) {
        // 登记完整编号对应的公司与车型信息
        byFull[x.full] = { company: x.company, batch: x.batch, letter: x.letter, num: x.num, model: r.model, modelId: r.id }
        // 系统编号 = 公司号(首位) + 车号，中间不含批次码/字母
        //   buspedia 319N2379（3公司+19批次+N车型+2379车号）→ 系统 32379
        // 车号可能带前导零（如 322N001），系统 MD5 还原无零 → 同时登记去零版本
        const keys = new Set([
          // 公司号加原样车号的键
          `${x.company}${x.num}`,
          // 公司号加去零车号的键
          `${x.company}${String(Number(x.num))}`,
        // 键集合结束
        ])
        // 遍历每个系统编号键
        for (const key of keys) {
          // 取该键对应的完整编号数组，不存在则创建
          const arr = (byNum[key] ||= [])
          // 已存在则不重复添加
          if (arr.includes(x.full)) continue
          // 加入完整编号
          arr.push(x.full)
          // 新旧年份冲突（车号相同、批次不同）：按批次码降序，新年份排最前（前端取 arr[0]）
          //   如 107E1314(批次07) 与 117E1314(批次17) → 以 117E1314 为准
          arr.sort((a, b) => (byFull[b]?.batch || 0) - (byFull[a]?.batch || 0))
        // 键遍历结束
        }
      // 完整编号遍历结束
      }
    // 编号段行遍历结束
    }
  // 车型遍历结束
  }
  // 返回组装结果对象开始
  return {
    // 更新时间属性
    updated: new Date().toISOString(),
    // 数据来源属性
    source: 'buspedia.top/comp/zek3io/fleet/*（需登录采集）',
    // 统计信息属性
    stat: { models: rows.filter((r) => r.segments).length, segmentLines: segLines, fullNumbers: Object.keys(byFull).length },
    // 完整编号映射属性
    byFull,
    // 系统编号映射属性
    byNum,
  // 结果对象结束
  }
// 构建函数结束
}

// 仅解析模式分支开始
if (PARSE_ONLY) {
  // 读取断点状态文件
  const state = JSON.parse(fs.readFileSync(RUNTIME, 'utf8'))
  // 用已抓编号段组装车型数据
  const rows = state.models.map((m) => ({ ...m, segments: state.done[m.id] || '' }))
  // 构建映射表
  const out = buildMap(rows)
  // 写入最终映射表 JSON
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n', 'utf8')
  // 输出生成结果概况
  console.log(`已生成 ${path.relative(ROOT, OUT)}：${out.stat.fullNumbers} 个完整编号 / ${out.stat.segmentLines} 行编号段 / ${out.stat.models} 车型`)
  // 退出进程
  process.exit(0)
// 仅解析分支结束
}

// 缺少账号密码则进入报错分支
if (!USER || !PASS) {
  // 输出缺少环境变量示例
  console.error('× 缺少 BP_USER / BP_PASS 环境变量。示例：')
  // 输出 PowerShell 设置示例
  console.error('  $env:BP_USER="账号"; $env:BP_PASS="密码"; node scripts/scan/scan-busnumber.mjs')
  // 退出进程返回错误码
  process.exit(1)
// 报错分支结束
}

// 加载 playwright 模块
const pw = await loadPlaywright()
// 解构出 chromium 浏览器对象
const { chromium } = pw
// 走系统代理：Edge 默认读取系统代理设置。显式传 --proxy-server 反而在部分代理下 ERR_PROXY_CONNECTION_FAILED
const launchOpts = { executablePath: EDGE, headless: true }
// 启动无头浏览器
const browser = await chromium.launch(launchOpts)

// 初始化断点状态对象
let state = { models: [], done: {} }
// 非重新抓且状态文件存在则读取续跑
if (!FRESH && fs.existsSync(RUNTIME)) { try { state = JSON.parse(fs.readFileSync(RUNTIME, 'utf8')) } catch {} }

// 定义带重试的页面跳转函数开始
async function goto(p, url, tries = 6, waitMs = 1000) {
  // 最多重试指定次数
  for (let t = 1; t <= tries; t++) {
    // 进入本次跳转尝试
    try {
      // 打开页面并等待 DOM 就绪
      await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 })
      // 等待指定毫秒
      await p.waitForTimeout(waitMs)
      // 成功返回真
      return true
    // 捕获跳转异常
    } catch (e) {
      // 最后一次尝试失败则返回假
      if (t === tries) return false
      // 失败后按次数递增延时
      await sleep(1500 * t)
    // 异常捕获结束
    }
  // 重试循环结束
  }
// 跳转函数结束
}

/** 读取已保存的登录态 token（未过期则直接注入，跳过不稳定的表单登录） */
// 定义读取已保存登录态函数开始
function savedAuth() {
  // 进入读取尝试
  try {
    // 读取 Playwright 存储状态文件
    const s = JSON.parse(fs.readFileSync(BP_STATE, 'utf8'))
    // 找到含 buspedia 的来源项
    const origin = s.origins.find((o) => o.origin.includes('buspedia'))
    // 解析本地存储中的认证信息
    const auth = JSON.parse(origin.localStorage.find((x) => x.name === 'auth').value)
    // 取客户端编号 Cookie
    const clientId = s.cookies.find((c) => c.name === 'busdaz-client-id')?.value || ''
    // 令牌未过期则返回认证信息
    if (auth.token && auth.expiration && Date.now() < auth.expiration) return { auth, clientId }
  // 读取失败则忽略
  } catch {}
  // 无有效登录态则返回空
  return null
// 函数结束
}

/** 创建登录页：重新登录账号，延长 Cookie 时间，确保稳定 */
// 定义创建已登录页面函数开始
async function makeLoggedPage() {
  // 最多重试五次登录
  for (let attempt = 1; attempt <= 5; attempt++) {
    // 创建浏览器上下文
    const c = await browser.newContext()
    // 在上下文中新建页面
    const p = await c.newPage()
    // 进入本次登录尝试
    try {
      // 1. 打开首页，等待登录按钮出现
      let ready = false
      // 最多尝试八次打开首页
      for (let t = 1; t <= 8; t++) {
        // 打开首页并等待登录按钮
        if (!await goto(p, BASE + '/', 3, 1500)) continue
        // 进入按钮等待分支
        try {
          // 等待登录按钮出现
          await p.getByRole('button', { name: '登录', exact: true }).first().waitFor({ timeout: 8000 })
          // 标记就绪
          ready = true
          // 跳出尝试循环
          break
        // 等待失败则忽略
        } catch {}
      // 尝试循环结束
      }
      // 未就绪则抛出错误
      if (!ready) throw new Error('首页登录按钮未出现')

      // 2. 点击登录按钮，切换到账号登录 tab
      await p.getByRole('button', { name: '登录', exact: true }).first().click({ timeout: 15000 })
      // 等待八百毫秒
      await p.waitForTimeout(800)
      // 点击账号登录标签
      await p.getByRole('button', { name: '账号登录' }).click({ timeout: 15000 })
      // 等待五百毫秒
      await p.waitForTimeout(500)

      // 3. 填写用户名和密码
      await p.locator('input[name=login]').fill(USER)
      // 填写密码输入框
      await p.locator('input[name=password]').fill(PASS)

      // 4. 点击登录提交
      await p.getByRole('button', { name: '登录', exact: true }).last().click({ timeout: 15000 })

      // 5. 等待登录完成，检查 token
      await p.waitForTimeout(3000)
      // 从浏览器读取认证信息
      const auth = await p.evaluate(() => {
        // 在页面中解析本地存储的认证
        try { return JSON.parse(localStorage.getItem('auth') || '{}') } catch { return {} }
      // 求值结束
      })
      // 无令牌则抛出错误
      if (!auth.token) throw new Error('无 token')

      // 6. 延长 Cookie 时间：设置更长的过期时间
      const cookies = await c.cookies()
      // 遍历每个 Cookie
      for (const ck of cookies) {
        // 关键 Cookie 则延长过期时间
        if (ck.name === 'busdaz-client-id' || ck.name.includes('token') || ck.name.includes('session')) {
          // 重写 Cookie 设置七天有效期
          await c.addCookies([{ ...ck, expires: Math.floor(Date.now() / 1000) + 86400 * 7 }])
        // Cookie 遍历结束
        }
      // 条件分支结束
      }

      // 7. 存盘，后续复用
      await ctxStorageSave(p, c)
      // 返回上下文页面及复用标记
      return { ctx: c, page: p, reused: false }
    // 捕获登录异常
    } catch (e) {
      // 输出本次登录失败信息
      console.log(`  登录尝试 ${attempt}/5 失败：${e.message.slice(0, 50)}`)
      // 关闭当前上下文
      await c.close()
      // 按次数递增延时重试
      await sleep(2000 * attempt)
    // 异常捕获结束
    }
  // 登录重试循环结束
  }
  // 五次均失败则抛出错误
  throw new Error('登录失败（已重试5次）')
// 函数结束
}

// 定义保存浏览器存储状态函数开始
async function ctxStorageSave(p, c) {
  // 进入保存尝试
  try {
    // 打开首页以生成存储状态
    await p.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 20000 })
    // 导出上下文存储状态
    const state = await c.storageState()
    // 写入状态文件
    fs.writeFileSync(BP_STATE, JSON.stringify(state, null, 2))
  // 保存失败则忽略
  } catch {}
// 函数结束
}

// 车型列表：用独立登录页抓一次
if (!state.models.length) {
  // 输出登录并读取车型列表提示
  console.log('登录并读取车型列表…')
  // 创建已登录页面
  const { ctx: c0, page: p0 } = await makeLoggedPage()
  // 打开公司页，失败则关闭并抛错
  if (!await goto(p0, `${BASE}/comp/${COMP}`, 6, 2500)) { await c0.close(); throw new Error('公司页打不开') }
  // 在页面中提取所有车型链接
  state.models = await p0.evaluate(() => {
    // 初始化车型结果数组
    const out = []
    // 遍历车型链接元素
    for (const a of document.querySelectorAll('a[href^="/model/"]')) {
      // 从链接取出车型编号
      const id = a.getAttribute('href').split('/').pop()
      // 取链接文本作为车型名
      const text = a.innerText.trim()
      // 编号与名称合法则加入结果
      if (id && text && /^[A-Z0-9\-]+$/.test(text)) out.push({ id, model: text })
    // 链接遍历结束
    }
    // 按编号去重后的车型列表
    return [...new Map(out.map((m) => [m.id, m])).values()]
  // 页面求值结束
  })
  // 写入车型列表到断点状态
  fs.writeFileSync(RUNTIME, JSON.stringify(state, null, 2))
  // 关闭公司页上下文
  await c0.close()
  // 输出车型数量
  console.log(`车型 ${state.models.length} 个`)
// 无车型分支结束
}

// 重试模式：把空值视为待抓（--retry），默认只抓从未抓过的
if (has('retry')) for (const k of Object.keys(state.done)) if (!state.done[k]) delete state.done[k]
// 筛选从未抓过或本次需重抓的车型
const todo = (LIMIT ? state.models.slice(0, LIMIT) : state.models).filter((m) => state.done[m.id] === undefined || state.done[m.id] === '')
// 输出待抓数量与并发概况
console.log(`待抓 ${todo.length} / ${state.models.length} 车型（${CONCURRENCY} 并发）`)
// 单线程抓取：一个登录页，逐个抓，每个立即落盘
console.log(`  登录…`)
// 创建已登录页面用于逐个抓取
let { ctx: c0, page: p0 } = await makeLoggedPage()
// 初始化已抓计数
let n = 0
// 初始化连续空结果计数
let consecutiveEmpty = 0
// 遍历待抓车型
for (const m of todo) {
  // 拼接该车型的车队页地址
  const url = `${BASE}/comp/${COMP}/fleet/${m.id}`
  // 初始化编号段文本
  let cell = ''
  // 每个车型最多尝试三次
  for (let t = 1; t <= 3; t++) {
    // 打开车队页
    if (await goto(p0, url, 4, 300)) {
      // 该站有二次客户端重定向，等 networkidle 稳定后再取，否则 evaluate 上下文被销毁抓到空
      await p0.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
      // 等待八百毫秒
      await p0.waitForTimeout(800)
      // 最多四次重试读取编号段
      for (let r = 1; r <= 4 && !cell; r++) {
        // 在页面中读取含编号段特征的格子
        cell = await p0.evaluate(() => {
          // 车队页每个年份批次列都有一个 .data-cell 自编号段；取所有含编号段特征的格子
          const cells = [...document.querySelectorAll('.data-cell')]
          // 初始化编号段数组
          const segs = cells
            // 映射为单元格文本
            .map((e) => e.innerText.trim())
            // 过滤出含范围或逗号且位数足够的文本
            .filter((t) => t && /\d+[A-Z]?\d*\s*[~,]/.test(t) && /\d{3,}/.test(t))
          // 用换行拼接所有编号段
          return segs.join('\n')
        // 读取失败则按空串处理
        }).catch(() => '')
        // 读空则再等一秒
        if (!cell) await p0.waitForTimeout(1000)
      // 读取重试结束
      }
      // 读到数据则清零连续空计数并跳出
      if (cell) { consecutiveEmpty = 0; break }
    // 打开失败分支结束
    }
    // 连续抓不到：强制表单登录刷新 token（旧 token 可能已作废）
    if (t === 1 && consecutiveEmpty >= 1) {
      // 进入重登尝试
      try {
        // 输出登录态失效提示
        console.log('    ↻ 登录态失效，强制重新登录…')
        // 重新登录拿到新页面
        const fresh = await makeLoggedPage()
        // 关闭旧上下文并替换为新页面
        await c0.close(); c0 = fresh.ctx; p0 = fresh.page
      // 重登失败则输出提示
      } catch (e) { console.log('    重登失败：' + e.message.slice(0, 40)) }
    // 重登捕获结束
    }
  // 强制重登分支结束
  }
  // 仍读空则连续空计数递增
  if (!cell) consecutiveEmpty++
  // 把该车型结果写入断点状态
  state.done[m.id] = cell
  // 写入断点状态文件
  fs.writeFileSync(RUNTIME, JSON.stringify(state, null, 2))
  // 已抓计数递增
  n++
  // 统计已有数据的车型数量
  const okCount = Object.values(state.done).filter(Boolean).length
  // 输出当前车型抓取进度
  console.log(`  [${n}/${todo.length}] ${m.model}: ${cell ? '✓' : '✗ 空'}（累计有数据 ${okCount}）`)
// 车型遍历结束
}
// 关闭页面上下文
await c0.close()
// 关闭浏览器
await browser.close()

// 用已抓编号段组装车型数据
const rows = state.models.map((m) => ({ ...m, segments: state.done[m.id] || '' }))
// 构建最终映射表
const out = buildMap(rows)
// 写入最终映射表 JSON
fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n', 'utf8')
// 输出完成概况
console.log(`\n完成：${out.stat.models} 车型 / ${out.stat.fullNumbers} 个完整编号 → ${path.relative(ROOT, OUT)}`)
