/**
 * 线网扫描：枚举武汉公交线路号 → 生成 src/static/lines/lines.json
 *
 * 背景：后端只有「按 lineCode 查单条线路」的 /line，没有线路列表接口。
 * 因此把线路号当枚举空间逐个探测：只要 lineDetailBaseDto.lineName 有值，即判定该线路真实存在
 * （⚠ 站点列表为空不算不存在，见 probe() 里的注释）。
 * 无人值守、可分批、可断点续扫（--merge 累加），结果落盘为前端可直接读取的 JSON。
 *
 * ⚠ 前缀白名单：电 / BRT / K / D / YX（YX = 集团夜行公交）/ H（惠民）/ J（集团 J1~J11）。
 *   其余字母（P、T、V、G、Z…）不是本集团线路，即使接口能返回数据也一律剔除；
 *   --prefix 传了白名单外的值会直接报错退出，别再扫字母表。
 *   J 线注意：官方接口只认集团的 J1~J11（J8 实测有数据）；江夏公交的 J201~J323
 *   不属于集团、官方接口查不到（实测 lineId 找不到），走掌上公交资产。
 *
 * 用法：
 *   node scripts/scan/scan-lines.mjs                     # 默认扫 1~999（含反向复核）
 *   node scripts/scan/scan-lines.mjs --from 1 --to 60    # 小样本试跑
 *   node scripts/scan/scan-lines.mjs --prefix 电,BRT,K,D,YX # 追加带前缀的线路号（含集团夜行 YX 线）
 *   node scripts/scan/scan-lines.mjs --codes YX9,YX10,YX518 --merge  # 只扫指定候选（跳过默认数字/前缀枚举）
 *   node scripts/scan/scan-lines.mjs --merge             # 与现有 JSON 合并（分批扫描累加）
 *   node scripts/scan/scan-lines.mjs --no-dir1           # 跳过反向复核（请求量减半，dirs 只记 [0]）
 *   node scripts/scan/scan-lines.mjs --out other.json    # 改输出路径
 *   node scripts/scan/scan-lines.mjs --net               # 只生全市线网底图 src/static/net/network.json（站点坐标串）
 *
 * --net 单独一条道：它读已生成的 lines.json 拿“哪些线在营运”，再逐方向把站点经纬度拉回来，
 * 产物是地图全市视图的线网底图（静态资产，走 HTTP 缓存，不占运行时 API 配额）。
 *
 * 注意：这是**数据生成器**，不是回归探针 —— 项目里唯一允许主动写文件的 script，
 * 因为它的产物（线路库 JSON）本身就是用户要求交付的数据资产。
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径处理模块
import path from 'node:path'

// 定义接口基础地址，可用环境变量覆盖
const BASE = process.env.SCAN_BASE || 'https://customized.wuhanbus.com/gps-resapi/wechat/bus'
// 定义城市代码常量
const CITY = '420100'
// 定义统一请求头配置
const HEADERS = { 'Content-Type': 'application/json', openId: 'wx_openid_dev_001' }
// 定义公共请求参数对象开始
const COMMON = {
  // 城市代码属性
  cityCode: CITY,
  // 小程序应用编号属性
  xiaomaAppId: 'wxaa1d01cdc96a2c0c',
  // 应用密钥属性
  appKey: 'A0CADFE6F3B914A2',
  // 应用类型属性
  appType: 4,
  // 编码类型属性
  codeType: 1,
  // 渠道编号属性
  channelId: 23000003,
  // 应用来源属性
  appSource: 2,
// 公共参数对象结束
}

// ---- 参数 ----
const argv = process.argv.slice(2)
// 定义参数解析函数开始
const argOf = (name, dflt) => {
  // 在参数数组中查找指定选项位置
  const i = argv.indexOf('--' + name)
  // 选项存在且后跟非选项值则返回该值
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1]
  // 否则返回默认值
  return dflt
// 参数解析函数结束
}
// 定义判断选项是否存在的函数
const has = (name) => argv.includes('--' + name)
// 解析扫描起始编号
const FROM = Number(argOf('from', 1))
// 解析扫描结束编号
const TO = Number(argOf('to', 999))
// 解析并发数并保证至少为一
const CONCURRENCY = Math.max(1, Number(argOf('concurrency', 4)))
// 解析请求间隔并保证非负
const DELAY = Math.max(0, Number(argOf('delay', 120)))
// 解析线路号前缀白名单为数组
const PREFIXES = String(argOf('prefix', '')).split(',').map((s) => s.trim()).filter(Boolean)
// 精确候选：给 YX 这类「内部编码与线路名不同」的号段补录用，避免为了几条线把 1~999 全扫一遍
const CODES = String(argOf('codes', '')).split(',').map((s) => s.trim()).filter(Boolean)
// 线路号形态白名单：纯数字 / 电 / BRT / K / D / YX / H / J 是本集团营运线路。
// YX = 集团夜行公交（用户 2026-11-09 要求并入线路库）。
// H = 惠民公交（用户 2026-11-20 确认归武汉集团；后端内部编码 81~99，对外号 H81~H99，
//     buspedia 也归在集团 zek3io 下、自编号首位 1~7 是集团分公司号）。
// J = 集团第五营运公司的 J1~J11（官方接口实测 J1/J8 有数据；江夏 J201~J323 官方无数据）。
// 其余字母前缀（P、T、G、Z…）即使接口能返回数据也不是本集团线路，扫了纯属浪费请求。
// Y = 阳逻区域线路 / V = 江夏区域线路 / 夜行 = 夜间线路，实测均属集团。
const PREFIX_OK = ['电', 'BRT', 'K', 'D', 'YX', 'H', 'J', 'Y', 'V', '夜行']
// 与其它公司共用前缀、但确属集团的个别线路：P170 为阳逻集团线（P 前缀其余归木兰 / 协力），
// 不能为了它把 P 整体加进白名单，否则全量扫描会把木兰 / 协力线路收进集团库。
const GROUP_EXTRA_NO = new Set(['P170'])
// 筛出不在白名单内的非法前缀
const BAD_PREFIX = PREFIXES.filter((p) => !PREFIX_OK.includes(p))
// 存在非法前缀则进入报错分支
if (BAD_PREFIX.length) {
  // 输出非法前缀错误信息
  console.error(`前缀 ${BAD_PREFIX.join(', ')} 不是本集团线路，已拒绝执行。可用前缀只有：${PREFIX_OK.join(' / ')}`)
  // 退出进程并返回错误码
  process.exit(1)
// 报错分支结束
}
// 环线编码（2026-11-15 实测）：官方 /line 对「408路」这类内外环线路，用的是
// 420100-408内环-0 / 420100-408外环-0 两个**独立** lineCode，纯数字 420100-408-0
// 返回「线路找不到」。纯数字枚举永远扫不到它们，故提供 --loops 生成环线候选：
//   node scripts/scan/scan-lines.mjs --codes 408 --loops --merge   # 精确补录 408 内外环
//   node scripts/scan/scan-lines.mjs --loops --merge               # 全量环线发现（低频，低频！候选 ×3）
// --loop-suffixes 可自定义后缀；环线只有 dir0，建议配合 --no-dir1 省一半请求。
const LOOP_SUFFIXES = String(argOf('loop-suffixes', '内环,外环')).split(',').map((s) => s.trim()).filter(Boolean)
// 判断是否启用环线候选生成
const LOOPS = has('loops')
// 环线线路号形态：数字号 + 中文环线后缀。注意别放开成任意中文后缀，避免脏数据混入。
const LOOP_NO = /^(\d+)(内环|外环|内线|外线)$/
/** 排序键：环线按数字部分紧邻原号排（408内环→408.1），别落到中文区末尾 */
// 定义编号排序键函数开始
const numKey = (s) => {
  // 将传入值转为字符串
  const str = String(s == null ? '' : s)
  // 提取字符串开头的数字部分
  const m = /^(\d+)/.exec(str)
  // 无数字则返回非数值
  if (!m) return NaN
  // 匹配环线后缀用于微调排序
  const loop = LOOP_NO.exec(str)
  // 环线按数字加后缀权重排，普通号按数字排
  return loop ? Number(m[1]) + (loop[2].startsWith('内') ? 0.1 : 0.2) : Number(m[1])
// 排序键函数结束
}
// 判断是否启用反向复核
const VERIFY_DIR1 = !has('no-dir1')
// 判断是否启用合并模式
const MERGE = has('merge')
// 只对现有 JSON 重跑第 6 步（编号规整 / 白名单 / 去重），不联网；改完后处理逻辑时用它
const NORMALIZE_ONLY = has('normalize-only')
// 全市线网底图模式（产物是 src/static/net/network.json，与线路库互不干扰）
const NET = has('net')
// 解析输出路径，底图与线路库分开
const OUT = path.resolve(argOf('out', NET ? 'src/static/net/network.json' : 'src/static/lines/lines.json'))

// 定义延时等待函数
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 人工标注字段：不来自 /line 接口，由 scan-org-live.mjs（org）或人工核查（停运依据）写入。
// ⚠ 第 5 步合并、第 6 步去重都是「以新探测结果为基础」，不显式透传就会被一次 --merge 抹掉。
const MANUAL_FIELDS = ['org', 'statusSource', 'stopDate', 'statusNote']
// 只补强不降级：dst 缺值时才从 src 回填
const carryManual = (dst, src) => {
  // 遍历每个人工字段
  for (const k of MANUAL_FIELDS) {
    // 仅当目标缺值时从源回填
    if (src[k] != null && src[k] !== '' && (dst[k] == null || dst[k] === '')) dst[k] = src[k]
  // 字段遍历结束
  }
// 补强函数结束
}

/** 探测一条线路的某个方向；返回 { ok, dto, stops } 或 { ok:false, reason }；withPts 时附带站点坐标串 */
// 定义单条线路单方向探测函数开始
async function probe(code, dir, withPts) {
  // 最多重试三次
  for (let attempt = 0; attempt < 3; attempt++) {
    // 进入本次尝试
    try {
      // 发起线路详情接口请求开始
      const res = await fetch(BASE + '/line', {
        // 请求方法为 POST
        method: 'POST',
        // 使用统一请求头
        headers: HEADERS,
        // 请求体拼接公共参数与线路编码
        body: JSON.stringify({ ...COMMON, lineCode: `${CITY}-${code}-${dir}` }),
        // 设置十五秒超时中断信号
        signal: AbortSignal.timeout(15000),
      // 请求配置结束
      })
      // 解析接口返回的 JSON
      const payload = await res.json()
      // 判断接口是否返回成功业务码
      if (payload && payload.success === true && payload.msg && payload.msg.code === '20000') {
        // 提取线路基础信息对象
        const dto = (payload.data && payload.data.lineDetailBaseDto) || null
        // 提取站点列表
        const stops = (payload.data && payload.data.stopDetailList) || []
        // ⚠ 不能把“站点为空”当成不存在：实测 2/3/5/11/19 路都是 20000 + 有 lineName、但 stopDetailList 为空
        // （服务端站点数据缺失）。只要 lineName 回来就是真实线路，站数记 0 由另一个方向补。
        if (!dto || !dto.lineName) return { ok: false, reason: 'empty' }
        // 组装成功结果对象
        const r = { ok: true, dto, stops: stops.length }
        // 若需要站点坐标串
        if (withPts) {
          // 初始化坐标数组
          const pts = []
          // 遍历每个站点
          for (const s of stops) {
            // 解析站点纬度
            const la = parseFloat(s.latitude)
            // 解析站点经度
            const ln = parseFloat(s.longitude)
            // 缺坐标的站后端回的是 0.0/0.0：不挡的话 bbox 会拉到几内亚湾，走向还会穿到海里去
            if (isNaN(la) || isNaN(ln) || la < 24 || la > 54 || ln < 73 || ln > 135) continue
            // 将有效坐标按精度压入数组
            pts.push(+ln.toFixed(5), +la.toFixed(5))
          // 站点遍历结束
          }
          // 把坐标串挂到结果对象
          r.pts = pts
        // 坐标处理分支结束
        }
        // 返回成功结果
        return r
      // 成功分支结束
      }
      // 提取接口错误消息
      const msg = (payload && payload.msg && payload.msg.message) || ''
      // 线路不存在是确定性结果，不重试
      if (/线路找不到|不存在/.test(msg) || (payload && payload.msg && payload.msg.code === '3014')) {
        // 返回不存在结果
        return { ok: false, reason: 'notfound' }
      // 条件分支结束
      }
      // 第三次尝试仍失败则返回业务错误
      if (attempt === 2) return { ok: false, reason: 'biz:' + msg }
    // 捕获网络或解析异常
    } catch (e) {
      // 第三次尝试异常则返回网络错误
      if (attempt === 2) return { ok: false, reason: 'net:' + (e && e.message ? e.message : e) }
    // 异常捕获结束
    }
    // 失败后按次数递增延时再试
    await sleep(600 * (attempt + 1))
  // 重试循环结束
  }
  // 重试耗尽返回失败结果
  return { ok: false, reason: 'retry-exhausted' }
// 探测函数结束
}

/** 简易并发池：保持顺序收集结果，单条失败不中断整体 */
// 定义并发池函数开始
async function pool(items, worker, concurrency) {
  // 创建与任务等长的结果数组
  const out = new Array(items.length)
  // 初始化下一个任务下标
  let next = 0
  // 创建指定数量的并发执行器开始
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    // 执行器无限循环取任务
    while (true) {
      // 取出当前下标并递增
      const i = next++
      // 下标越界则退出循环
      if (i >= items.length) return
      // 执行任务并按原顺序保存结果
      out[i] = await worker(items[i], i)
      // 配置间隔则等待指定毫秒
      if (DELAY) await sleep(DELAY)
    // 循环结束
    }
  // 执行器创建结束
  })
  // 等待所有执行器完成
  await Promise.all(runners)
  // 返回按顺序收集的结果
  return out
// 并发池函数结束
}

// 定义编号格式化函数
const fmt = (n) => String(n).padStart(4, ' ')
// 记录脚本开始时间戳
const t0 = Date.now()

// —— --net：全市线网底图（读线路库→逐方向拉站点坐标→落 src/static/net/network.json）——
if (NET) {
  // 读取已有线路库文件路径
  const LIB = path.resolve(argOf('lib', 'src/static/lines/lines.json'))
  // 线路库不存在则报错退出
  if (!fs.existsSync(LIB)) { console.error('找不到线路库：' + LIB + '（先跑一次普通的 scan-lines）'); process.exit(1) }
  // 解析线路库 JSON
  const lib = JSON.parse(fs.readFileSync(LIB, 'utf8'))
  // 只扫营运线：停运线没有在运车辆，画在地图上纯属干扰
  const todo = []
  // 遍历线路库中每条线路
  for (const l of lib.lines || []) {
    // 跳过停运或无站点线路
    if (l.status === '停运' || !l.stops) continue
    // 按方向生成网底图抓取任务
    for (const d of (l.dirs && l.dirs.length ? l.dirs : [0])) todo.push({ no: l.no, code: l.code || l.no, dir: d })
  // 线路遍历结束
  }
  // 定义网底图排序函数开始
  const netSort = (a, b) => {
    // 取第一条线路号的数值
    const na = Number(a.no)
    // 取第二条线路号的数值
    const nb = Number(b.no)
    // 两者均为数字则按数值排序
    if (!isNaN(na) && !isNaN(nb)) return na - nb
    // 仅首个为数字则排在前
    if (!isNaN(na)) return -1
    // 仅次个为数字则排在后
    if (!isNaN(nb)) return 1
    // 均非数字则按中文规则比较
    return String(a.no).localeCompare(String(b.no), 'zh-Hans-CN')
  // 排序函数结束
  }
  // 输出线网扫描任务概况
  console.log(`线网：${new Set(todo.map((t) => t.no)).size} 条线路 / ${todo.length} 个方向，并发 ${CONCURRENCY}，间隔 ${DELAY}ms`)
  // 初始化已抓计数
  let nd = 0
  // 并发抓取每个方向的站点坐标开始
  const netRes = await pool(todo, async (t) => {
    // 以带坐标模式探测该方向
    const r = await probe(t.code, t.dir, true)
    // 已抓计数递增
    nd++
    // 每抓二十五个输出一次进度
    if (nd % 25 === 0 || nd === todo.length) process.stdout.write(`\r  线网 ${fmt(nd)}/${fmt(todo.length)}`)
    // 返回线路与方向的抓取结果
    return { no: t.no, code: t.code, dir: t.dir, r }
  // 并发抓取结束
  }, CONCURRENCY)
  // 换行结束进度输出
  process.stdout.write('\n')
  // 创建按线路号聚合的映射
  const netByNo = new Map()
  // 初始化跳过方向计数
  let skipped = 0
  // 遍历抓取结果
  for (const it of netRes) {
    // 有效坐标不足四个则跳过
    if (!it.r || !it.r.ok || !it.r.pts || it.r.pts.length < 4) { skipped++; continue }
    // 首次出现该线路号则创建聚合项
    if (!netByNo.has(it.no)) netByNo.set(it.no, { no: it.no, code: it.code, dirs: [] })
    // 把方向坐标串加入对应线路
    netByNo.get(it.no).dirs.push({ d: it.dir, p: it.r.pts })
  // 结果遍历结束
  }
  // 按排序规则整理网底图线路
  const netLines = [...netByNo.values()].sort(netSort)
  // 初始化经纬度边界值
  let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity
  // 初始化站点坐标计数
  let stopCount = 0
  // 遍历网底图线路
  for (const l of netLines) {
    // 遍历每条线路的各方向
    for (const d of l.dirs) {
      // 累加站点坐标数量
      stopCount += d.p.length / 2
      // 按坐标对步长遍历经纬度
      for (let i = 0; i + 1 < d.p.length; i += 2) {
        // 更新最小经度
        if (d.p[i] < minLng) minLng = d.p[i]
        // 更新最大经度
        if (d.p[i] > maxLng) maxLng = d.p[i]
        // 更新最小纬度
        if (d.p[i + 1] < minLat) minLat = d.p[i + 1]
        // 更新最大纬度
        if (d.p[i + 1] > maxLat) maxLat = d.p[i + 1]
      // 坐标对遍历结束
      }
    // 方向遍历结束
    }
  // 线路遍历结束
  }
  // 组装网底图输出对象开始
  const netOut = {
    // 城市代码属性
    city: CITY,
    // 城市名称属性
    cityName: '武汉',
    // 数据更新时间属性
    updated: new Date().toISOString(),
    // 数据来源说明属性
    source: 'customized.wuhanbus.com /line 站点坐标串',
    // 包围盒属性，坐标取五位精度
    bbox: [minLng, minLat, maxLng, maxLat].map((n) => +n.toFixed(5)),
    // 线路数量属性
    count: netLines.length,
    // 方向数量属性
    dirCount: netLines.reduce((s, l) => s + l.dirs.length, 0),
    // 站点坐标数量属性
    stopCount,
    // 线路数据属性
    lines: netLines,
  // 输出对象结束
  }
  // 递归创建输出目录
  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  // 写入网底图 JSON 文件
  fs.writeFileSync(OUT, JSON.stringify(netOut) + '\n', 'utf8')
  // 计算输出文件 KB 大小
  const nkb = (fs.statSync(OUT).size / 1024).toFixed(1)
  // 输出写入结果与耗时
  console.log(`\n写入 ${path.relative(process.cwd(), OUT)}：${netLines.length} 条线路 / ${netOut.dirCount} 个方向 / ${stopCount} 个站点坐标，${nkb} KB，用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`)
  // 输出包围盒与跳过方向说明
  console.log(`bbox = ${netOut.bbox.join(', ')}${skipped ? ` · 不足 2 个有效坐标而未绘的方向 ${skipped} 个（定制线缺位，属上游数据缺失）` : ''}`)
  // 退出进程
  process.exit(0)
// 网底图模式分支结束
}

// 1) 生成候选：纯数字 + 各前缀
const candidates = []
// 仅规整模式分支开始
if (NORMALIZE_ONLY) {
  // 未配合合并参数则报错退出
  if (!MERGE) { console.error('--normalize-only 必须配合 --merge（否则无数据可算）'); process.exit(1) }
  // 输出文件不存在则报错退出
  if (!fs.existsSync(OUT)) { console.error('找不到已有 JSON：' + OUT); process.exit(1) }
  // 提示仅重算已有数据
  console.log('仅重算已有 JSON（不联网）')
// 若有精确候选则进入精确分支
} else if (CODES.length) {
  // 遍历精确候选线路号
  for (const c of CODES) {
    // 加入候选数组
    candidates.push(c)
    // 启用环线时为精确号追加后缀
    if (LOOPS) for (const s of LOOP_SUFFIXES) candidates.push(c + s)
  // 精确候选遍历结束
  }
  // 输出精确候选概况
  console.log(`精确候选 ${candidates.length} 条（${candidates.join(', ')}），并发 ${CONCURRENCY}，间隔 ${DELAY}ms`)
// 否则进入默认枚举分支
} else {
  // 从起始到结束遍历数字编号
  for (let n = FROM; n <= TO; n++) {
    // 加入数字候选
    candidates.push(String(n))
    // 启用环线时为数字追加后缀
    if (LOOPS) for (const s of LOOP_SUFFIXES) candidates.push(n + s)
  // 数字遍历结束
  }
  // 为各前缀组合数字生成候选
  for (const p of PREFIXES) for (let n = FROM; n <= TO; n++) candidates.push(p + n)
  // 输出扫描范围与候选概况
  console.log(`扫描范围 ${FROM}~${TO}${PREFIXES.length ? ' + 前缀 [' + PREFIXES.join(', ') + ']' : ''}${LOOPS ? ' + 环线 [' + LOOP_SUFFIXES.join('/') + ']' : ''}，候选 ${candidates.length} 条，并发 ${CONCURRENCY}，间隔 ${DELAY}ms`)
// 条件分支结束
}

// 2) 探测方向 0
let done = 0
// 初始化命中线路数组
const found = []
// 初始化失败原因统计对象
const reasons = {}
// 初始化空数据样例数组
const emptySamples = []
// 并发探测方向零开始
const hits = candidates.length ? await pool(candidates, async (code) => {
  // 探测当前候选的方向零
  const r = await probe(code, 0)
  // 已完成计数递增
  done++
  // 命中则记录线路信息
  if (r.ok) found.push({ code, dto: r.dto, stops: r.stops })
  // 否则进入失败处理分支
  else {
    // 取失败原因的主类型
    const k = r.reason.split(':')[0]
    // 累加该原因的计数
    reasons[k] = (reasons[k] || 0) + 1
    // 20000 但缺基础信息/站点的号：可能是停运、定制线或隐藏接口，先记下来供人工比对
    if (k === 'empty' && emptySamples.length < 15) emptySamples.push(code)
  // 失败处理分支结束
  }
  // 每完成二十个输出一次进度
  if (done % 20 === 0 || done === candidates.length) {
    // 输出当前进度与命中数
    process.stdout.write(`\r  探测 ${fmt(done)}/${candidates.length} · 命中 ${fmt(found.length)}`)
  // 进度条件结束
  }
  // 返回探测结果
  return r
// 并发探测结束
}, CONCURRENCY) : []
// 网络全断时绝不写盘：命中 0 + 有「非不存在」类失败说明是上游故障/限流，
// 此时 --merge 会把 probe 元数据（扫描范围/命中数）覆盖成本轮的 0，且让旧库看起来"刚扫过"。
if (candidates.length && !found.length && fs.existsSync(OUT)) {
  // 检测是否存在网络或业务类失败
  const netFail = Object.entries(reasons).some(([k]) => k === 'net' || k === 'biz' || k === 'retry-exhausted')
  // 若判定为上游故障
  if (netFail) {
    // 输出拒绝写盘说明
    console.error('× 本轮 0 命中且存在网络/业务异常，判定为上游故障，拒绝写盘（保护已有线路库与 probe 元数据）')
    // 退出进程返回错误码
    process.exit(2)
  // 故障分支结束
  }
// 保护判断结束
}
// 若有候选则输出统计
if (candidates.length) {
  // 换行结束进度输出
  process.stdout.write('\n')
  // 输出方向零完成概况
  console.log(`方向 0 完成：命中 ${found.length} 条，耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`)
  // 筛选非不存在的失败原因
  const badReasons = Object.entries(reasons).filter(([k]) => k !== 'notfound')
  // 输出异常原因统计
  if (badReasons.length) console.log('  非"不存在"类返回：' + badReasons.map(([k, v]) => `${k}×${v}`).join(' · '))
  // 输出空数据号段样例
  if (emptySamples.length) console.log('  其中 empty 号段：' + emptySamples.join(', '))
// 统计输出分支结束
}

// 3) 反向复核（可选）
const dirsOf = new Map()
// 启用反向复核且有命中时
if (VERIFY_DIR1 && found.length) {
  // 初始化复核计数
  let d2 = 0
  // 并发复核每条命中线路
  await pool(found, async (f) => {
    // 探测该线路的方向一
    const r = await probe(f.code, 1)
    // 按结果记录可用方向列表
    dirsOf.set(f.code, r.ok ? [0, 1] : [0])
    // 某方向可能缺站点/起讫站，用另一方向的字段补全（反向的起点就是正向的终点）
    if (r.ok) {
      // 方向一站数更多则更新站数
      if (r.stops > f.stops) f.stops = r.stops
      // 缺起点则用反向终点补全
      if (!f.dto.startStop) f.dto.startStop = r.dto.endStop
      // 缺终点则用反向起点补全
      if (!f.dto.endStop) f.dto.endStop = r.dto.startStop
      // 缺首班时间则用反向补全
      if (!f.dto.earlyHour) f.dto.earlyHour = r.dto.earlyHour
      // 缺末班时间则用反向补全
      if (!f.dto.lastHour) f.dto.lastHour = r.dto.lastHour
    // 补全分支结束
    }
    // 复核计数递增
    d2++
    // 每二十个输出一次复核进度
    if (d2 % 20 === 0 || d2 === found.length) process.stdout.write(`\r  反向复核 ${fmt(d2)}/${found.length}`)
    // 返回复核结果
    return r
  // 并发复核结束
  }, CONCURRENCY)
  // 换行结束进度输出
  process.stdout.write('\n')
  // 统计双向线路数量
  const both = [...dirsOf.values()].filter((d) => d.length === 2).length
  // 输出反向复核完成概况
  console.log(`反向复核完成：双向 ${both} 条 / 仅上行 ${found.length - both} 条`)
// 否则进入单方向分支
} else {
  // 所有命中线路仅记方向零
  found.forEach((f) => dirsOf.set(f.code, [0]))
// 条件分支结束
}

// 4) 归一化 + 排序
const byNo = (a, b) => {
  // 取第一条线路的排序键
  const na = numKey(a.no)
  // 取第二条线路的排序键
  const nb = numKey(b.no)
  // 均为数字则按键排序并用中文比较兜底
  if (!isNaN(na) && !isNaN(nb)) return na - nb || String(a.no).localeCompare(String(b.no), 'zh-Hans-CN')
  // 仅首个为数字则排在前
  if (!isNaN(na)) return -1
  // 仅次个为数字则排在后
  if (!isNaN(nb)) return 1
  // 均非数字则按中文规则比较
  return String(a.no).localeCompare(String(b.no), 'zh-Hans-CN')
// 排序函数结束
}
// 把命中线路映射为规范结构并排序开始
const fresh = found.map((f) => ({
  // 线路号属性
  no: f.code,
  // 探测时用的 lineCode（后端内部编码）；不一定等于真实线路号，见下面第 6 步
  code: f.code,
  // 线路名称属性
  name: (f.dto.lineName || f.code).trim(),
  // 起点站属性
  start: (f.dto.startStop || '').trim(),
  // 终点站属性
  end: (f.dto.endStop || '').trim(),
  // 首班时间属性
  early: (f.dto.earlyHour || '').trim(),
  // 末班时间属性
  last: (f.dto.lastHour || '').trim(),
  // 票价属性
  price: String(f.dto.price == null ? '' : f.dto.price).trim(),
  // 站点数量属性
  stops: f.stops,
  // 线路类型属性
  type: f.dto.lineType == null ? 0 : f.dto.lineType,
  // 可用方向属性
  dirs: dirsOf.get(f.code) || [0],
// 映射结束并按线路号排序
})).sort(byNo)

// 5) 合并已有数据（分批扫描时保留之前扫到的线路）；旧文档整体留着
let merged = fresh
// 初始化旧文档为空
let oldDoc = null
// 若输出文件已存在
if (fs.existsSync(OUT)) {
  // 尝试解析旧文档，失败则忽略
  try { oldDoc = JSON.parse(fs.readFileSync(OUT, 'utf8')) } catch (e) { oldDoc = null }
// 存在判断结束
}
// 启用合并且有旧文档时
if (MERGE && oldDoc) {
  // 进入合并尝试分支
  try {
    // 取出旧文档
    const old = oldDoc
    // 按线路号建立旧线路映射
    const map = new Map((old.lines || []).map((l) => [l.no, l]))
    // 遍历每条新线路
    fresh.forEach((f) => {
      // 查找同号旧线路
      const o = map.get(f.no)
      // 分批扫描可能用了 --no-dir1，或某方向本身缺字段：合并时只能补强，不能把已有信息降级
      if (o) {
        // 合并方向并去重排序
        f.dirs = [...new Set([...(o.dirs || []), ...(f.dirs || [])])].sort((x, y) => x - y)
        // 站数缺失则回填旧站数
        if (!f.stops) f.stops = o.stops || 0
        // 起点缺失则回填旧起点
        if (!f.start) f.start = o.start || ''
        // 终点缺失则回填旧终点
        if (!f.end) f.end = o.end || ''
        // 首班缺失则回填旧首班
        if (!f.early) f.early = o.early || ''
        // 末班缺失则回填旧末班
        if (!f.last) f.last = o.last || ''
        // 已标记停运的线路，即使后端缓存仍返回站点数据也不恢复（人工确认已停运）
        if (o.status === '停运') f.status = '停运'
        // 补强人工标注字段
        carryManual(f, o)
      // 同号处理分支结束
      }
      // 以新线路覆盖映射中的同号项
      map.set(f.no, f)
    // 遍历结束
    })
    // 按排序规则整理合并结果
    merged = [...map.values()].sort(byNo)
    // 输出合并前后线路数量
    console.log(`合并旧库：旧 ${(old.lines || []).length} 条 → 合并后 ${merged.length} 条`)
  // 捕获合并异常
  } catch (e) {
    // 输出旧数据解析失败说明
    console.log('旧 JSON 解析失败，忽略合并：' + e.message)
  // 异常捕获结束
  }
// 合并分支结束
}

// 6) 编号规整 + 白名单 + 去重
// ⚠ 后端 lineCode 是内部编码，lineName 才是真实线路号：1001→电1、2001→J1、81→H81。
// 若只按 lineCode 判断，J/H 线会以数字编号溜进库里，还会和「电1」重复。
// 环线（408内环 / 408外环）是官方真实线路号，必须放行：否则 --loops 扫到了也会被剔除。
// 同时保留 FOREIGN 正则的语义——N408 / W408 这类字母前缀别名仍按「非本集团」剔除，
// 避免同一个环线在库里出现中文号 + 字母别名两份重复记录。
// Y / V / 夜行 已加入集团白名单；P170 是共用前缀里的特例，由 GROUP_EXTRA_NO 单独放行。
const isLegalNo = (no) => GROUP_EXTRA_NO.has(no) || /^\d+$/.test(no) || LOOP_NO.test(no) || PREFIX_OK.some((p) => no.startsWith(p))
// 定义规范线路号正则（J / Y / V / 夜行 = 集团特殊号段）
const NAME_OK = new RegExp('^(\\d+|电\\d+|BRT\\d+|K\\d+|D\\d+|YX\\d+|H\\d+|J\\d+|Y\\d+|V\\d+|P\\d+|夜行\\d+|\\d+(内环|外环|内线|外线))$')
// H（惠民）、YX（夜行）、J / Y / V 等白名单前缀必须放行；N408 等其余字母前缀 → 非本集团
const FOREIGN = /^(?!BRT|K|D|YX|H|J|Y|V)([A-Za-z]+)\d/
// 定义无效线路关键词正则
const JUNK = /测试|内部/
// 初始化保留数组
const kept = []
// 初始化剔除数组
const dropped = []
// 初始化改名记录数组
const renamed = []
// 遍历合并后线路
for (const l of merged) {
  // 缺内部编码则用线路号补齐
  if (!l.code) l.code = l.no
  // 取规范线路名
  const nm = String(l.name || '').trim()
  // 含无效词或非本集团前缀则剔除（P170 等共用前缀特例除外）
  if (JUNK.test(nm) || (FOREIGN.test(nm) && !GROUP_EXTRA_NO.has(l.no) && !GROUP_EXTRA_NO.has(nm))) { dropped.push(l); continue }
  // 名称合法则用名称作真实号否则用原号
  const realNo = NAME_OK.test(nm) ? nm : l.no
  // 真实号不合法则剔除
  if (!isLegalNo(realNo)) { dropped.push(l); continue }
  // 真实号与原号不同则记录改名
  if (realNo !== l.no) renamed.push(`${l.no}→${realNo}`)
  // 更新线路号为真实号
  l.no = realNo
  // 加入保留数组
  kept.push(l)
// 遍历结束
}
// 输出编号修正概况
if (renamed.length) console.log(`按 lineName 修正编号 ${renamed.length} 条：${renamed.join(', ')}`)
// 输出剔除线路概况
if (dropped.length) console.log(`剔除非本集团/无效线路 ${dropped.length} 条：${dropped.map((l) => `${l.no}(${l.name})`).join(', ')}`)

// 同一线路可能扫到两种 lineCode（“电1” 与 “1001”）：合并字段，优先保留「编号本身就是 lineCode」的那条
const byReal = new Map()
// 遍历保留线路
for (const l of kept) {
  // 查找同号已有线路
  const prev = byReal.get(l.no)
  // 首次出现则直接登记并继续
  if (!prev) { byReal.set(l.no, l); continue }
  // 判断是否保留新记录
  const keepNew = prev.code !== prev.no && l.code === l.no
  // 选出保留的基础记录
  const base = keepNew ? l : prev
  // 选出被合并的另一条记录
  const other = keepNew ? prev : l
  // 合并方向并去重排序
  base.dirs = [...new Set([...(base.dirs || []), ...(other.dirs || [])])].sort((x, y) => x - y)
  // 基础记录缺站数则回填
  if (!base.stops) base.stops = other.stops || 0
  // 基础记录缺起点则回填
  if (!base.start) base.start = other.start || ''
  // 基础记录缺终点则回填
  if (!base.end) base.end = other.end || ''
  // 基础记录缺首班则回填
  if (!base.early) base.early = other.early || ''
  // 基础记录缺末班则回填
  if (!base.last) base.last = other.last || ''
  // 补强人工标注字段
  carryManual(base, other)
  // 以基础记录更新映射
  byReal.set(l.no, base)
// 遍历结束
}
// 输出重复编号合并概况
if (byReal.size !== kept.length) console.log(`合并重复编号：${kept.length} 条 → ${byReal.size} 条`)
// 按排序规则整理去重结果
merged = [...byReal.values()].sort(byNo)

// 7) 运行状态（静态基座）：探测不到站点数据（stops=0）= 已从营运线网撤下 = 停运；
//    有站点数据 = 仍在营运线网。至于「营运中 / 已收班」随一天时间变化，不在静态数据里写死，
//    由前端 utils/lineIndex.js 的 lineStatus() 结合首末班时间实时判定，这里只落一个稳定的基座字段。
//    停运的可信度由人工核查写入 statusSource（公告 / 人工确认 / 接口推断 / 待复核）+ stopDate + statusNote，
//    本脚本不自动生成、只负责透传，避免把「探测不到站点」和「官方公告取消」混成一个语义。
for (const l of merged) {
  // 无运行状态时按有无站点判定营运或停运
  if (!l.status) l.status = l.stops ? '营运' : '停运'
// 遍历结束
}
// 统计停运线路数量
const offCount = merged.filter((l) => l.status === '停运').length
// 输出营运与停运线路数量
console.log(`运行状态：营运 ${merged.length - offCount} 条 / 停运（无站点数据）${offCount} 条`)

// --merge 小样本（--codes / --from--to 补录）只更新数据，不把 probe 的「全量扫描范围」
// 覆盖成本轮的几个候选；同时记一条 append 说明本轮补了什么，便于追溯。
const prevProbe = MERGE && oldDoc && oldDoc.probe ? oldDoc.probe : null
// 判断是否为本轮部分补录
const isPartial = MERGE && !!prevProbe && (CODES.length || LOOPS || FROM > 1 || TO < 999 || NORMALIZE_ONLY)
// 组装输出对象开始
const out = {
  // 城市代码属性
  city: CITY,
  // 城市名称属性
  cityName: '武汉',
  // 数据更新时间属性
  updated: new Date().toISOString(),
  // 数据来源说明属性
  source: 'customized.wuhanbus.com /line 枚举探测',
  // 探测元信息按是否部分补录分支开始
  probe: isPartial ? {
    // 展开旧探测元信息
    ...prevProbe,
    // 追加记录对象开始
    append: {
      // 追加时间属性
      at: new Date().toISOString(),
      // 追加精确候选属性
      codes: CODES.length ? CODES : undefined,
      // 追加环线后缀属性
      loops: LOOPS ? LOOP_SUFFIXES : undefined,
      // 追加起始编号属性
      from: CODES.length ? undefined : FROM,
      // 追加结束编号属性
      to: CODES.length ? undefined : TO,
      // 本轮扫描数量属性
      scanned: candidates.length,
      // 本轮命中数量属性
      hit: fresh.length,
    // 追加记录结束
    },
  // 否则进入完整扫描元信息分支
  } : {
    // 起始编号属性
    from: FROM,
    // 结束编号属性
    to: TO,
    // 前缀列表属性
    prefixes: PREFIXES,
    // 是否反向复核属性
    dir1Verified: VERIFY_DIR1,
    // 扫描数量属性
    scanned: candidates.length,
    // 命中数量属性
    hit: fresh.length,
    // 是否仅规整属性
    normalizeOnly: NORMALIZE_ONLY || undefined,
  // 元信息分支结束
  },
  // 线路总数属性
  count: merged.length,
  // 线路数据属性
  lines: merged,
// 输出对象结束
}

// 递归创建输出目录
fs.mkdirSync(path.dirname(OUT), { recursive: true })
// 写入线路库 JSON 文件
fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n', 'utf8')

// 计算输出文件 KB 大小
const kb = (fs.statSync(OUT).size / 1024).toFixed(1)
// 输出写入结果与耗时
console.log(`\n写入 ${path.relative(process.cwd(), OUT)}：${merged.length} 条线路，${kb} KB，用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`)
// 输出前五条线路样例
console.log('样例：' + merged.slice(0, 5).map((l) => `${l.name}(${l.start}→${l.end}, ${l.stops}站, dirs=${l.dirs.join('/')})`).join(' · '))
