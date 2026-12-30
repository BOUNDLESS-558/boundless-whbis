// @ts-nocheck — 纯 JS 语义（无类型标注）：Node 20 可直接运行
// ─────────────────────────────────────────────────────────────
// scan-buspedia-fleet.mjs — 从 buspedia 采集「车型 / 车辆 / 自编号」并更新 bus-number-map.json
//   登录态：.cache/state/buspedia-state.json（Playwright storageState，含 token / Client-Id）
//   API：https://api.buspedia.top（BDO1 加密响应，按 Client-Id 解密）
//   口径：公交集团只取 2017 年起，其它营运公司取全部年份
//   缓存：.cache/buspedia-models/<modelId>.json（模型详情）与 .cache/state/buspedia-comps.json（公司目录）
// ─────────────────────────────────────────────────────────────
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径处理模块
import path from 'node:path'
// 导入 zlib（BDO1 解压兜底）
import zlib from 'node:zlib'

// 项目根目录（脚本位于 scripts/scan）
const ROOT = path.resolve(import.meta.dirname, '..', '..')
// 登录态文件路径
const STATE = path.join(ROOT, '.cache/state/buspedia-state.json')
// 公司目录缓存
const COMPS_CACHE = path.join(ROOT, '.cache/state/buspedia-comps.json')
// 车型详情缓存目录
const MODEL_DIR = path.join(ROOT, '.cache/buspedia-models')
// 目标映射表
const OUT = path.join(ROOT, 'src/static/data/bus-number-map.json')
// 武汉地区 ID（buspedia 地区索引实测值）
const REGION_ID = 246

// 读取登录态
const state = JSON.parse(fs.readFileSync(STATE, 'utf8'))
// Client-Id（cookie 与 localStorage 一致）
const clientId = (state.cookies || []).find((c) => c.name === 'busdaz-client-id')?.value || ''
// buspedia 来源站
const origin = (state.origins || []).find((o) => o.origin.includes('buspedia')) || { localStorage: [] }
// auth 对象（token / clientId / 过期时间）
const auth = JSON.parse((origin.localStorage.find((x) => x.name === 'auth') || {}).value || '{}')
// 缺 token 直接报错退出
if (!auth.token) { console.error('登录态缺少 token，请先重新登录'); process.exit(1) }

// 与浏览器一致的请求头（缺 UA / sec-ch-ua 会被反爬返回伪数据或错误编码）
const H = {
  Accept: 'application/json',
  'accept-language': 'zh-CN',
  lang: 'zh-cn',
  Referer: 'https://buspedia.top/',
  Origin: 'https://buspedia.top',
  'Client-Id': clientId,
  Cookie: 'busdaz-client-id=' + clientId,
  Authorization: 'Bearer ' + auth.token,
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/147.0.0.0 Safari/537.36 Edg/147.0.0.0',
  'sec-ch-ua': '"Microsoft Edge";v="147", "Not.A/Brand";v="8", "Chromium";v="147"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
}

// BDO1 响应解密：XOR 密钥流，必要时 zlib/gzip/brotli 解压，最后 UTF-8 JSON 解析
function decodeBody(bufIn) {
  // 可变缓冲
  let buf = bufIn
  // BDO1 魔数（66 68 79 49）
  if (buf.length >= 4 && buf[0] === 66 && buf[1] === 68 && buf[2] === 79 && buf[3] === 49) {
    // 密钥为 Client-Id 的 UTF-8 字节
    const key = new TextEncoder().encode(clientId || '\0')
    // 去掉 4 字节头
    const out = new Uint8Array(buf.length - 4)
    // 逐字节异或
    for (let i = 0; i < out.length; i++) out[i] = buf[i + 4] ^ key[i % key.length] ^ ((i * 31 + 93) & 255)
    // 转回 Buffer
    buf = Buffer.from(out)
  }
  // 0x78 开头是 zlib（另兼容 gzip / brotli）
  if (buf[0] === 0x78) { for (const fn of [zlib.inflateSync, zlib.gunzipSync, zlib.brotliDecompressSync]) { try { buf = fn(buf); break } catch (e) { /* 换下一种 */ } } }
  // 文本化
  const text = buf.toString('utf8')
  // 正常 JSON 直接返回，异常返回原文供排查
  try { return JSON.parse(text) } catch (e) { return text }
}

// 带重试的 GET：网络抖动 / 5xx 重试三次
async function get(pathname) {
  // 最后一次错误
  let lastErr = null
  // 最多三次
  for (let i = 0; i < 3; i++) {
    // 单次请求
    try {
      // 发起请求
      const r = await fetch('https://api.buspedia.top' + pathname, { headers: H, signal: AbortSignal.timeout(60000) })
      // 读取并解密响应
      const data = decodeBody(Buffer.from(await r.arrayBuffer()))
      // 429 / 5xx 视为可重试
      if (r.status === 429 || r.status >= 500) { lastErr = new Error('HTTP ' + r.status); await sleep(1200 * (i + 1)); continue }
      // 其余状态直接返回（含 404）
      return { status: r.status, data }
    // 捕获网络异常
    } catch (e) {
      // 暂存错误
      lastErr = e
      // 退避
      await sleep(1200 * (i + 1))
    }
  }
  // 三次都失败
  throw lastErr
}

// 延时
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 武汉地区全部公司目录（缓存）：[ { id, title, business } ]
async function loadComps() {
  // 有缓存直接读
  if (fs.existsSync(COMPS_CACHE)) return JSON.parse(fs.readFileSync(COMPS_CACHE, 'utf8'))
  // 拉地区详情
  const reg = (await get('/region/' + REGION_ID)).data
  // 公司列表
  const comps = reg.comps || []
  // 结果
  const rows = []
  // 逐个取公司基本信息（名称 / 业务类型）
  for (const c of comps) {
    // 基本信息
    const b = (await get('/comp/' + c.id + '/basic')).data
    // 记录 ID / 名称 / 业务
    rows.push({ id: c.id, title: (b && b.title) || '', business: c.business || '' })
    // 轻微限速
    await sleep(100)
  }
  // 写缓存
  fs.writeFileSync(COMPS_CACHE, JSON.stringify(rows, null, 2) + '\n', 'utf8')
  // 返回
  return rows
}

// 目标营运公司定义：key 与项目 companies.ts 对齐；match 用于在目录里找公司
const TARGETS = [
  { key: 'JT', match: /公共交通集团/, yearMin: 2017 },
  { key: 'CC', match: /蔡城/ },
  { key: 'ML', match: /木兰/ },
  { key: 'HQ', match: /汉奇/ },
  { key: 'XZ', match: /新洲/ },
  { key: 'XL', match: /协力/ },
  { key: 'YK', match: /尧康/ },
  { key: 'JC', match: /江夏/ },
  { key: 'SS', match: /盛世通|盛世通/ },
]

// 自编号段展开：支持「700P131~133」「9-0728~0737」「A1~3, 5」等混合格式
function expandNo(list) {
  // 结果
  const out = []
  // 逐行
  for (const line of list || []) {
    // 按逗号 / 顿号 / 分号 / 空白拆分多段
    for (const part of String(line).split(/[,，、;；\s]+/)) {
      // 去首尾空格
      const p = part.trim()
      // 空段跳过
      if (!p) continue
      // 连号范围：前缀(以非数字结尾) + 起始 + ~ + 结束
      // 前缀用贪婪的「.*\D」保证 2006-1509~1563 不会被切成 2006-1 / 509~1563
      const m = p.match(/^(.*\D)?(\d+)~(\d+)$/)
      // 命中范围
      if (m) {
        // 起始、结束数值
        const a = Number(m[2]), b = Number(m[3])
        // 位数（取起止较长者，保留前导零）
        const width = Math.max(m[2].length, m[3].length)
        // 范围合理且跨度有限才展开
        if (b >= a && b - a <= 2000) {
          // 逐个补零
          for (let n = a; n <= b; n++) out.push(m[1] + String(n).padStart(width, '0'))
        }
      // 单个编号原样保留
      } else out.push(p)
    }
  }
  // 返回展开结果
  return out
}

// 从完整自编号提取结构化字段（兼容集团「125G2019」与外部「9-0728」）
function parseFull(full) {
  // 集团式：1 位公司 + 1~2 位批次 + 可选字母 + 车号
  const m = String(full).match(/^(\d)(\d{1,2})?([A-Z])?(\d+)$/)
  // 命中集团式
  if (m) return { company: Number(m[1]), batch: Number(m[2] || 0), letter: m[3] || '', num: m[4] }
  // 外部式：取末尾数字串作为车号，首位数字作为公司号
  const tail = String(full).match(/(\d+)$/)
  // 首位数字
  const d = String(full).match(/^(\d)/)
  // 返回兜底结构
  return { company: d ? Number(d[1]) : 0, batch: 0, letter: '', num: tail ? tail[1] : '' }
}

// 主流程
async function main() {
  // 确保车型缓存目录存在
  fs.mkdirSync(MODEL_DIR, { recursive: true })
  // 公司目录
  const comps = await loadComps()
  // 现有映射表（先补强不降级）
  const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'))
  // 完整编号表
  const byFull = { ...(prev.byFull || {}) }
  // 系统编号表
  const byNum = { ...(prev.byNum || {}) }
  // 旧表全部来自集团车队页：补齐缺失的 companyKey，便于统计与筛选
  for (const v of Object.values(byFull)) if (v && !v.companyKey) v.companyKey = 'JT'
  // 统计
  const stat = { models: 0, segmentLines: 0, fullNumbers: 0 }
  // 逐家采集
  for (const t of TARGETS) {
    // 目录里命中该公司的条目（可能有多个同名主体）
    const hits = comps.filter((c) => t.match.test(c.title))
    // 未收录则跳过
    if (!hits.length) { console.log(`[${t.key}] 未在 buspedia 目录中找到，跳过`); continue }
    // 该公司全部车型 id（去重）
    const modelIds = new Map()
    // 遍历命中公司
    for (const h of hits) {
      // 车型列表接口
      const r = await get('/comp/' + h.id + '/models')
      // models 对象：年份分组 → 车型数组
      const groups = (r.data && r.data.models) || {}
      // 逐年过滤
      for (const [yk, arr] of Object.entries(groups)) {
        // 遍历车型
        for (const mm of arr || []) {
          // 集团只取 2017 年起（年份取车型自身 year，缺失时取分组键）
          const y = Number(mm.year || yk)
          // 年份过滤
          if (t.yearMin && isFinite(y) && y < t.yearMin) continue
          // 登记车型 id（重复保留首个）
          if (mm.model_id && !modelIds.has(mm.model_id)) modelIds.set(mm.model_id, mm)
        }
      }
    }
    // 采集每个车型详情
    for (const [mid, mm] of modelIds) {
      // 缓存文件
      const cf = path.join(MODEL_DIR, mid + '.json')
      // 有缓存读缓存，否则请求并写缓存
      let det
      if (fs.existsSync(cf)) det = JSON.parse(fs.readFileSync(cf, 'utf8'))
      else { det = (await get('/model/' + mid)).data; fs.writeFileSync(cf, JSON.stringify(det), 'utf8'); await sleep(150) }
      // 车型代码（优先详情，回退列表）
      const model = (det && det.model && det.model.model) || mm.model || ''
      // 有自编号段才计数
      let hasSeg = false
      // 遍历详情各个分区
      for (const sec of (det && det.data) || []) {
        // 生产年份数组
        const ys = sec.data && sec.data['生产年份']
        // 非数组跳过
        if (!Array.isArray(ys)) continue
        // 逐年份
        for (const y of ys) {
          // 逐批次
          for (const b of y.batches || []) {
            // 批次生产年份
            const by = Number(b.year)
            // 集团年份过滤
            if (t.yearMin && isFinite(by) && by > 0 && by < t.yearMin) continue
            // 无自编号段跳过
            if (!Array.isArray(b.no) || !b.no.length) continue
            // 标记有段
            hasSeg = true
            // 段行数
            stat.segmentLines += b.no.length
            // 展开自编号
            for (const full of expandNo(b.no)) {
              // 跳过展开期产生的 undefined / 空串脏值，避免写入 byNum 后被前端误补全
              if (!full || String(full).includes('undefined')) continue
              // 结构化字段
              const p = parseFull(full)
              // 完整编号表的键：非集团加公司前缀，避免纯数字编号跨公司互撞
              const fullKey = t.key === 'JT' ? full : t.key + ':' + full
              // 写入完整编号表（含公司 / 车型 / 批次 / 年份；批次类型与数量属批次级信息，不逐车重复存）
              byFull[fullKey] = { company: p.company, batch: p.batch, letter: p.letter, num: p.num, model, modelId: mid, companyKey: t.key, year: by || b.year || '' }
              // 系统编号只维护集团：外部公司的车牌/编号不参与 orgId 反查，避免污染主表
              if (t.key !== 'JT') continue
              // 系统编号键（公司号 + 原样车号 / 去零车号）
              const keys = new Set([`${p.company}${p.num}`, `${p.company}${String(Number(p.num))}`])
              // 逐个键登记
              for (const k of keys) {
                // 该键的完整编号数组
                const arr = (byNum[k] ||= [])
                // 已有则跳过
                if (arr.includes(full)) continue
                // 追加
                arr.push(full)
                // 批次新的排前面（前端取 arr[0]）
                arr.sort((a, bb) => ((byFull[bb] && byFull[bb].batch) || 0) - ((byFull[a] && byFull[a].batch) || 0))
              }
            }
          }
        }
      }
      // 该车型有段则计入车型数
      if (hasSeg) stat.models++
    }
    // 输出进度
    console.log(`[${t.key}] ${hits.map((h) => h.title).join(' / ')}：车型 ${modelIds.size} 个`)
  }
  // 统计完整编号数
  stat.fullNumbers = Object.keys(byFull).length
  // 写回映射表
  fs.writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString(), source: 'buspedia.top（多公司车队页，BDO1 解密采集）', stat, byFull, byNum }, null, 2) + '\n', 'utf8')
  // 完成提示
  console.log('已更新', OUT, JSON.stringify(stat))
}

// 执行主流程
main().catch((e) => { console.error('ERR', e); process.exitCode = 1 })
