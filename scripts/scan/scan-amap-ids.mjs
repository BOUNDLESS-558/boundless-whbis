/**
 * 线路 POI id 回填器：为 src/static/lines/ 里 source:'amap' 的方向补 amap.id。
 *
 * 为什么需要它：兼容模式 scan-poi-newbus.mjs 按 id 调 www.amap.com/ssr/api/getPoiNewbus，
 * 但历史资产（1531 个方向）没有存线路 POI id —— 主链路 scan-routes-amap.mjs 早期版本没落这个字段。
 * 现在两条采集器都已补上 amap.id，历史资产只需用本脚本回填一次。
 *
 * id 从哪来：/v3/assistant/inputtips?datatype=busline 按线路名精确匹配，返回的 tips[].id
 * 就是 getPoiNewbus 需要的 id（实测 337 → 900000128833、681 → 900000162531，与浏览器抓包一致）。
 * 该接口与 /v3/bus/linename 日配额池独立：linename 报 10044 时它仍可用（见 scan-routes-amap.mjs
 * 的备用链路）。实测对 451 条 amap 线路抽样 30 条，命中率 100%，通常每线返回 2 个 id（双向）。
 * id 有两种格式（900000... / 420100...），实测都能喂给 getPoiNewbus。
 *
 * 双向定向：inputtips 的 tip 只有 id + name，没有起讫站。用 getPoiNewbus 返回的
 * front_name / terminal_name 与资产 base.startStop / endStop 比对来区分上下行；
 * 响应里的 direc 字段就是对向 id，可省一次请求。
 * 用 --no-verify 可跳过定向（不调网页接口、不需 Cookie），直接把候选 id 按 dirs 顺序分配。
 *
 * 用法：
 *   $env:AMAP_KEY="你的高德Web服务Key"
 *   $env:AMAP_WEB_COOKIE="..."        # 仅默认（需定向）模式必填
 *   $env:NODE_USE_ENV_PROXY="1"       # 本机需代理时
 *   node scripts/scan/scan-amap-ids.mjs --only 337,681,243 --dry   # 小样本先验证
 *   node scripts/scan/scan-amap-ids.mjs                             # 全量回填
 *   node scripts/scan/scan-amap-ids.mjs --no-verify                 # 不调网页接口，只按序号分配
 *
 * 只补强不降级：已有 amap.id 的方向默认跳过（--force 才重写），绝不改 route / stops / source。
 * 断点续跑：每处理完一条线立即落盘；--only / --limit 可分批。
 */
// 引入文件系统模块
import fs from 'node:fs'
// 引入路径处理模块
import path from 'node:path'
// 引入文件 URL 转路径工具
import { fileURLToPath } from 'node:url'

// 计算当前脚本所在目录
const __dirname = path.dirname(fileURLToPath(import.meta.url))
// 计算仓库根目录（脚本在 scripts/scan/，需上溯两级）
const ROOT = path.resolve(__dirname, '..', '..')

// ── 参数 ──
const argv = process.argv.slice(2)
// 定义读取具名参数的辅助函数
function arg(name, dflt) {
  // 在参数数组中查找指定选项的位置
  const i = argv.indexOf('--' + name)
  // 找到选项且其后有非选项值时返回该值
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1]
  // 未找到则返回默认值
  return dflt
// 结束 arg 函数定义
}
// 定义判断选项是否存在的辅助函数
const has = (n) => argv.includes('--' + n)
// 解析需要处理的线路号白名单
const ONLY = String(arg('only', '')).split(',').map((s) => s.trim()).filter(Boolean)
// 解析每次请求之间的延迟
const DELAY = Math.max(0, Number(arg('delay', 250)))
// 解析最多处理的线路数
const MAX = Math.max(0, Number(arg('limit', 0)))
// 是否启用只演算不落盘的试运行
const DRY = has('dry')
// 是否强制重写已有编号
const FORCE = has('force')
// 是否跳过网页接口定向
const NO_VERIFY = has('no-verify')
// 解析输出分片目录路径
const OUT = path.resolve(ROOT, arg('out', 'src/static/lines'))

// 读取高德 Web 服务 Key
const KEY = process.env.AMAP_KEY || ''
// 缺少 Key 时进入报错分支
if (!KEY) {
  // 提示需要设置 AMAP_KEY 环境变量
  console.error('缺少 AMAP_KEY：inputtips 是高德 Web 服务接口，需要 Key（与 linename 配额池独立）。')
  // 给出 PowerShell 下的设置示例
  console.error('  PowerShell:  $env:AMAP_KEY="你的Key"')
  // 以退出码二终止程序
  process.exit(2)
// 结束缺 Key 分支
}
// 读取高德网页会话 Cookie
const CK = process.env.AMAP_WEB_COOKIE || ''
// 默认模式下缺 Cookie 时进入报错分支
if (!NO_VERIFY && !CK) {
  // 提示定向模式需要会话 Cookie
  console.error('默认模式需要 AMAP_WEB_COOKIE 做双向定向（getPoiNewbus 需会话 Cookie）。')
  // 提示可用跳过定向的选项
  console.error('若只需按 dirs 顺序粗分配，加 --no-verify 即可不调网页接口、不需 Cookie。')
  // 以退出码二终止程序
  process.exit(2)
// 结束缺 Cookie 分支
}
// 存在代理环境变量时启用 Node 代理
if (!process.env.NODE_USE_ENV_PROXY && (process.env.HTTPS_PROXY || process.env.HTTP_PROXY)) {
  // 设置启用环境变量代理的开关
  process.env.NODE_USE_ENV_PROXY = '1'
// 结束代理设置分支
}
// 定义接口使用的城市名称
const CITYNAME = '武汉'
// 定义浏览器 User-Agent 字符串
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36'
// 从 Cookie 中提取 CSRF 令牌
const CSRF = decodeURIComponent((CK.match(/x-csrf-token=([^;]+)/) || [])[1] || '')
// 从 Cookie 中提取设备标识
const DIU = (CK.match(/(?:^|;\s*)diu=([^;]+)/) || [])[1] || ''
// 定义异步等待工具
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 定义站名归一化函数
const norm = (s) => String(s || '').replace(/\s|[（(].*?[)）]|站$/g, '')

// ── 分片读写 ──
const SHARDS = new Map()
// 创建待落盘分片集合
const dirty = new Set()
// 分片按公司分子目录（jt/cc/ml/hq），递归收集所有分片
function shardPath(k, sub) { return path.join(OUT, sub, k + '.json') }
// 定义递归收集所有分片键的函数
function listShardKeys() {
  // 初始化分片键结果数组
  const out = []
  // 遍历输出目录下的子目录
  for (const sub of fs.existsSync(OUT) ? fs.readdirSync(OUT) : []) {
    // 拼接子目录完整路径
    const p = path.join(OUT, sub)
    // 跳过非目录条目
    if (!fs.statSync(p).isDirectory()) continue
    // 遍历子目录下的文件
    for (const f of fs.readdirSync(p)) {
      // 匹配分片文件名则记录键与子目录
      if (/^(?:JT\d+|CC\d+|ML\d+|HQ\d+|XZ\d+)\.json$/.test(f)) out.push({ key: f.replace(/\.json$/, ''), sub })
    // 结束文件遍历
    }
  // 结束子目录遍历
  }
  // 返回收集到的分片键列表
  return out
// 结束 listShardKeys 定义
}
// 定义加载单个分片的函数
function loadShard(k, sub) {
  // 生成带子目录的缓存键
  const ck = sub + '/' + k
  // 已缓存则直接返回分片数据
  if (SHARDS.has(ck)) return SHARDS.get(ck)
  // 准备默认分片数据结构
  let data = { updated: '', version: 0, lines: {} }
  // 尝试读取并解析分片文件
  try {
    // 读取分片 JSON 文件
    const j = JSON.parse(fs.readFileSync(shardPath(k, sub), 'utf8'))
    // 解析成功且结构合法时采用文件内容
    if (j && j.lines && typeof j.lines === 'object') data = j
  // 读取失败时按新分片处理
  } catch (e) { /* 新分片 */ }
  // 把分片数据写入缓存
  SHARDS.set(ck, data)
  // 返回分片数据
  return data
// 结束 loadShard 定义
}
// 创建已处理分片集合
const seenShards = new Set()
// 定义把脏分片写回磁盘的函数
function saveDirty() {
  // 取出所有待落盘的缓存键
  const keys = [...dirty]
  // 清空待落盘集合
  dirty.clear()
  // 遍历每个待落盘分片
  for (const ck of keys) {
    // 取出分片数据
    const s = SHARDS.get(ck)
    // 数据不存在则跳过
    if (!s) continue
    // 定位缓存键中的斜杠位置
    const i = ck.lastIndexOf('/')
    // 拆分出分片键与子目录
    const k = ck.slice(i + 1), sub = ck.slice(0, i)
    // 更新分片的时间戳
    s.updated = new Date().toISOString()
    // 非试运行模式下写入分片文件
    if (!DRY) fs.writeFileSync(shardPath(k, sub), JSON.stringify(s) + '\n', 'utf8')
    // 记录该分片已处理
    seenShards.add(ck)
  // 结束分片遍历
  }
// 结束 saveDirty 定义
}

// ── inputtips：按线路名精确匹配拿候选 id ──
// 线路号 != 高德线路名（蔡甸214路 / Z220路 / 530路外环 / 汉奇22号线 / P41路），
// 所以除「线路号+路」外，还要用资产里存的高德全名 / 上游 lineName 的括号前部分兜底。
function keywordsOf(no, rows) {
  // 按线路号生成基础关键词
  const out = /(路|线)$/.test(no) ? [no] : [no + '路', no]
  // 遍历每条资产方向行
  for (const { row } of rows) {
    // 取出高德全名与上游线路名作为候选
    const cands = [row.amap && row.amap.name, row.base && row.base.lineName]
    // 遍历候选名称
    for (const c of cands) {
      // 候选为空则跳过
      if (!c) continue
      // 截取括号前的名称部分
      const name = String(c).split(/[(（]/)[0].trim()
      // 名称有效且不重复则加入列表
      if (name && name.length >= 2 && !out.includes(name)) out.push(name)
    // 结束候选遍历
    }
  // 结束资产行遍历
  }
  // 返回关键词列表
  return out
// 结束 keywordsOf 定义
}
// 定义按关键词查询候选编号的函数
async function queryIds(no, rows) {
  // 初始化网络瞬断标志
  let transient = false
  // 遍历每个关键词
  for (const kw of keywordsOf(no, rows)) {
    // 组装接口请求参数对象
    const p = { keywords: kw, city: CITYNAME, citylimit: 'true', datatype: 'busline', key: KEY, output: 'json' }
    // 把参数编码为查询字符串
    const qs = Object.entries(p).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')
    // 高频批量时偶发 fetch 瞬断：重试 2 次，否则会把「网络抖动」误记成「高德未收录」
    for (let attempt = 0; attempt < 3; attempt++) {
      // 进入单次请求尝试
      try {
        // 调用高德输入提示接口
        const r = await fetch(`https://restapi.amap.com/v3/assistant/inputtips?${qs}`, { signal: AbortSignal.timeout(15000) })
        // 解析接口返回的 JSON
        const j = await r.json()
        // 配额耗尽则标记并终止
        if (j.infocode === '10044') { QUOTA_OUT = true; return null }
        // 限流错误则退避后重试
        if (j.infocode === '10003' || j.infocode === '10004') { await sleep(600 * (attempt + 1)); continue }
        // 状态异常或无提示数组则跳出重试
        if (j.status !== '1' || !Array.isArray(j.tips)) break
        // 按名称精确匹配并提取编号
        const exact = j.tips.filter((t) => t && t.id && norm(t.name) === norm(kw)).map((t) => String(t.id))
        // 命中精确编号则直接返回
        if (exact.length) return exact
        // 无精确匹配则换下一个关键词
        break   // 该关键词确实无精确匹配，换下一个
      // 请求异常时捕获错误
      } catch (e) {
        // 标记发生网络瞬断
        transient = true
        // 退避等待后重试
        await sleep(400 * (attempt + 1))
      // 结束异常捕获
      }
    // 结束重试循环
    }
  // 结束关键词遍历
  }
  // 所有关键词都因网络失败 → 本轮无法判定，别记成「未收录」，下轮重试
  return transient ? null : []
// 结束 queryIds 定义
}
// 初始化配额耗尽标志
let QUOTA_OUT = false

// ── getPoiNewbus：拿起讫站给 id 定向（同时可复用 direc 补对向）──
async function peek(id, no, rows) {
  // 取首个关键词作为查询词
  const kw = keywordsOf(no, rows)[0]
  // 编码查询词
  const q = encodeURIComponent(kw)
  // 拼接网页接口地址
  const url = `https://www.amap.com/ssr/api/getPoiNewbus?id=${encodeURIComponent(id)}&keywords=${q}&city=420100`
  // 拼接 Referer 请求头地址
  const ref = `https://www.amap.com/ssr/search/busline_detail?query_type=TQUERY&query=${q}&city=420100&busId=${encodeURIComponent(id)}&keywords=${q}&key_name=${q}`
  // 组装请求头对象
  const h = {
    // 填写浏览器标识与接受类型
    'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Referer': ref,
    // 填写会话 Cookie 与安全请求头
    'Cookie': CK, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty',
  // 结束请求头对象
  }
  // 有 CSRF 令牌时加入请求头
  if (CSRF) h['x-csrf-token'] = CSRF
  // 有设备标识时加入请求头
  if (DIU) h['x-adiu'] = DIU
  // 进入请求尝试分支
  try {
    // 调用网页接口并禁用重定向
    const r = await fetch(url, { headers: h, redirect: 'manual', signal: AbortSignal.timeout(20000) })
    // 非二百状态视为会话失效
    if (r.status !== 200) { SESSION_BAD = true; return null }
    // 解析网页接口返回的 JSON
    const j = await r.json()
    // 取出首条线路数据
    const b = j && j.data && j.data.busline_list && j.data.busline_list[0]
    // 无线路数据则返回空
    if (!b) return null
    // 返回编号与起讫站及反向编号
    return { id: String(b.id), front: b.front_name, terminal: b.terminal_name, direc: b.direc ? String(b.direc) : null }
  // 请求异常时返回空
  } catch (e) { return null }
// 结束 peek 函数定义
}
// 初始化会话失效标志
let SESSION_BAD = false

// 起讫站与该方向资产 base 的吻合度：2=正序，1=反序（资产方向编码可能与高德相反），0=不吻合
function dirScore(info, base) {
  // 归一化资产的起讫站
  const s = norm(base && base.startStop), e = norm(base && base.endStop)
  // 归一化响应的起讫站
  const f = norm(info.front), t = norm(info.terminal)
  // 任一组缺失则返回零分
  if (!s || !e || !f || !t) return 0
  // 定义包含匹配的辅助函数
  const eq = (a, b) => a.includes(b) || b.includes(a)
  // 正序吻合返回二分
  if (eq(f, s) && eq(t, e)) return 2
  // 反序吻合返回一分
  if (eq(f, e) && eq(t, s)) return 1
  // 均不吻合返回零分
  return 0
// 结束 dirScore 定义
}
// 双向互斥分配：每个方向各拿一个不同的 id，按吻合度降序贪心，未分配的退回候选顺序
function assignIds(rows, infos, ids) {
  // 初始化方向与编号的评分对
  const pairs = []
  // 遍历每条资产方向行
  for (let i = 0; i < rows.length; i++) {
    // 遍历每个候选编号信息
    for (let j = 0; j < infos.length; j++) {
      // 计算该组合的方向吻合度
      const sc = dirScore(infos[j], rows[i].row.base)
      // 吻合度大于零则记录评分对
      if (sc > 0) pairs.push({ i, j, sc })
    // 结束候选信息遍历
    }
  // 结束方向行遍历
  }
  // 按吻合度降序排序评分对
  pairs.sort((a, b) => b.sc - a.sc)
  // 准备与方向行等长的分配结果
  const out = new Array(rows.length).fill(null)
  // 创建已使用编号集合
  const used = new Set()
  // 遍历排序后的评分对
  for (const p of pairs) {
    // 方向已分配或编号已用则跳过
    if (out[p.i] || used.has(p.j)) continue
    // 把编号分配给对应方向
    out[p.i] = infos[p.j].id
    // 标记该编号已使用
    used.add(p.j)
  // 结束评分对遍历
  }
  // 未分配的回退到候选编号
  return out.map((v, i) => v || ids[i] || ids[0])
// 结束 assignIds 定义
}

// ── 主流程 ──
const keys = listShardKeys()
// 创建线路号到方向行的映射
const targets = new Map() // no → [{ key, sub, dir, row }]
// 遍历每个分片键
for (const { key, sub } of keys) {
  // 加载当前分片
  const shard = loadShard(key, sub)
  // 遍历分片中的线路
  for (const [no, line] of Object.entries(shard.lines || {})) {
    // 遍历线路中的方向
    for (const [dir, row] of Object.entries(line.dirs || {})) {
      // 跳过非高德来源的方向
      if (!row || row.source !== 'amap') continue  // OSRM 兜底行不需要 id
      // 非强制模式下跳过已有编号的方向
      if (!FORCE && row.amap && row.amap.id) continue
      // 仅处理白名单中的线路
      if (ONLY.length && !ONLY.includes(String(no))) continue
      // 线路首次出现时初始化数组
      if (!targets.has(no)) targets.set(no, [])
      // 记录该方向的定位信息
      targets.get(no).push({ key, sub, dir, row })
    // 结束方向遍历
    }
  // 结束线路遍历
  }
// 结束分片遍历
}
// 把待办映射转为数组
const todos = [...targets.entries()]
// 按最大条数限制截断待办
if (MAX) todos.length = Math.min(todos.length, MAX)
// 打印待处理线路与方向数量
console.log(`amap.id 回填：${todos.length} 条线待处理（${todos.reduce((n, e) => n + e[1].length, 0)} 个方向）` +
  // 续上打印模式与试运行标记
  `${NO_VERIFY ? '（--no-verify 粗分配）' : '（getPoiNewbus 定向）'}${DRY ? '（dry，不落盘）' : ''}`)
// 无待办线路则提示并退出
if (!todos.length) { console.log('全部已回填，无需处理。'); process.exit(0) }

// 初始化处理统计对象
const stats = { done: 0, hit: 0, miss: 0, verified: 0, assigned: 0, transient: 0 }
// 遍历每条待办线路
for (const [no, rows] of todos) {
  // 配额耗尽或会话失效则中止
  if (QUOTA_OUT || SESSION_BAD) break
  // 查询该线路的候选编号
  const ids = await queryIds(no, rows)
  // 查询返回空标记时进入分支
  if (ids === null) {
    // 配额耗尽则中止
    if (QUOTA_OUT) break
    // 记一次网络瞬断
    stats.transient++   // 网络瞬断：不记账、不落盘，下轮自动重试
    // 跳过本线路
    continue
  // 结束瞬断分支
  }
  // 无候选编号则记未命中并继续
  if (!ids.length) { stats.miss++; stats.done++; continue }
  // 记一次命中
  stats.hit++

  // 初始化候选详情列表
  let infos = []
  // 默认模式下才调用网页接口
  if (!NO_VERIFY) {
    // 每个候选 id 调一次 getPoiNewbus 拿起讫站；响应里的 direc 就是对向 id，
    // 直接构造「起讫站互换」的对向 info，省掉第二次请求。
    const seen = new Set()
    // 遍历每个候选编号
    for (const id of ids.slice(0, 4)) {
      // 已处理过则跳过
      if (seen.has(id)) continue
      // 查询该编号的起讫站
      const info = await peek(id, no, rows)
      // 会话失效则中止
      if (SESSION_BAD) break
      // 取得有效信息时进入分支
      if (info) {
        // 记录编号与起讫站信息
        infos.push({ id: info.id, front: info.front, terminal: info.terminal })
        // 标记该编号已处理
        seen.add(info.id)
        // 有反向编号时构造对向信息
        if (info.direc && !seen.has(info.direc)) {
          // 记录起讫站互换的对向信息
          infos.push({ id: info.direc, front: info.terminal, terminal: info.front })
          // 标记反向编号已处理
          seen.add(info.direc)
        // 结束对向信息分支
        }
      // 结束有效信息分支
      }
      // 每次查询后按配置延迟
      await sleep(DELAY)
    // 结束候选编号遍历
    }
    // 累加已定向数量
    stats.verified += infos.length
  // 结束默认模式分支
  }

  // 调用分配函数得到各方向编号
  const assigned = assignIds(rows, infos, ids)
  // 遍历每条方向行
  for (let i = 0; i < rows.length; i++) {
    // 取出分片键子目录与行对象
    const { key, sub, row } = rows[i]
    // 确保高德字段对象存在
    row.amap = row.amap || {}
    // 写入分配到的编号
    row.amap.id = assigned[i]
    // 累加已写入方向数
    stats.assigned++
    // 标记该分片待落盘
    dirty.add(sub + '/' + key)
  // 结束方向行遍历
  }
  // 累加已处理线路数
  stats.done++
  // 每处理若干条立即落盘
  if (stats.done % 25 === 0 || stats.done === todos.length) {
    // 组装进度提示文本
    const msg = `  已处理 ${stats.done}/${todos.length}（命中线路 ${stats.hit}，回填方向 ${stats.assigned}）`
    // 在持续集成环境打印进度
    if (process.env.GITHUB_ACTIONS) console.log(msg)
    // 否则以回车覆盖方式打印进度
    else process.stdout.write(`\r${msg}`)
    // 写回所有脏分片
    saveDirty()
  // 结束进度分支
  }
  // 每轮结束后按配置延迟
  await sleep(DELAY)
// 结束待办线路循环
}
// 循环结束后再次写回分片
saveDirty()
// 非持续集成环境补一行换行
if (!process.env.GITHUB_ACTIONS) process.stdout.write('\n')
// 打印回填完成统计
console.log(`完成：命中线路 ${stats.hit}，未收录 ${stats.miss}，网络瞬断 ${stats.transient}，回填 ${stats.assigned} 个方向，写出分片 ${seenShards.size} 个` +
  // 续上打印试运行标记
  `${DRY ? '（dry）' : ''}`)
// 发生网络瞬断时提示下轮重试
if (stats.transient) console.log('存在网络瞬断的线路：未记账，重跑本命令即可自动续采。')
// 配额耗尽时提示更换密钥
if (QUOTA_OUT) console.log('inputtips 配额耗尽，已停止；已回填部分已落盘，次日 0 点后重跑自动续采。')
// 会话失效时提示更新 Cookie
if (SESSION_BAD) console.log('AMAP_WEB_COOKIE 失效（302），重新抓取后重跑；或加 --no-verify 跳过定向。')
// 按配额或会话状态设置退出码
process.exit(QUOTA_OUT || SESSION_BAD ? 1 : 0)
