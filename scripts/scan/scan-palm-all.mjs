// @ts-nocheck — 纯 JS 语义（无类型标注）：Node 20 与 Vite 均可直接读取
// ─────────────────────────────────────────────────────────────
// scan-palm-all.mjs — 掌上公交新洲 / 木兰 / 汉奇 / 蔡城 / 协力 / 尧康全量采集器
//   数据源：wx.mygolbs.com/WxBusServer/ApiData.do（POST form-urlencoded + SIGN）
//   CMD=102 枚举线路 → CMD=103 拉两方向站点/首末班/票价 → CMD=104 记录当前在线车辆
//   产出批次 JSON 供 scripts/build/build-foreign-assets.mjs 合并进静态分片
// ─────────────────────────────────────────────────────────────
// 导入 Node 文件系统模块
import fs from 'node:fs'
// 导入 Node 路径模块
import path from 'node:path'
// 导入项目纯 JS MD5 实现（data URL 动态加载，兼容无 type:module 环境）
const MD5_SRC = fs.readFileSync(path.resolve('src/utils/md5.ts'), 'utf8')
// 以 data URL 加载 md5 模块
const { md5 } = await import('data:text/javascript;base64,' + Buffer.from(MD5_SRC).toString('base64'))

// 掌上公交接口地址
const HOST = 'https://wx.mygolbs.com/WxBusServer/ApiData.do'
// 微信内置浏览器 UA（与抓包一致）
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) NetType/WIFI MiniProgramEnv/Windows WindowsWechat/WMPF WindowsWechat(0x63090a13) UnifiedPCWindowsWechat(0xf2541d41) XWEB/25819'
// 签名密钥（见 api-analysis.md）
const SIGN_KEY = 'zsgjwxapi01'
// 城市名（UTF-8 需 URL 编码）
const CITY = '武汉市'
// 输出目录（临时产物，不入库）
const OUT_DIR = path.resolve('.cache/state')

// 读取非集团线路台账
function loadLedger() {
  // 读取失败按空表处理
  try {
    // 解析台账 JSON
    const j = JSON.parse(fs.readFileSync(path.resolve('src/static/lines/foreign-lines.json'), 'utf8'))
    // 返回线路数组
    return (j && j.lines) || []
  // 捕获读取/解析异常
  } catch (e) {
    // 空表
    return []
  }
}

// 非集团线路台账（把掌上公交线路名对齐到项目线路号）
const LEDGER = loadLedger()

// 命令行参数（--only 线路号1,线路号2 用于小范围验证）
const ARGV = process.argv.slice(2)
// --only 的位置
const ONLY_AT = ARGV.indexOf('--only')
// --only 的线路号列表（为空表示全量）
const ONLY = ONLY_AT >= 0 && ARGV[ONLY_AT + 1] ? ARGV[ONLY_AT + 1].split(',').map((s) => s.trim()).filter(Boolean) : []
// 并发度（防止上游限流与连接超时）
const CONCURRENCY = 4
// 单次请求超时（毫秒）
const TIMEOUT = 15000

// 延时等待函数
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * 调用掌上公交接口：拼 TIMESTAMP / system / SIGN 并解析 JSON
 * @param {object} params 业务参数（如 { CMD:'103', LINENAME:'...', DIRECTION:'1' }）
 * @returns {Promise<object>} 解析后的响应体
 */
// 掌上公交请求封装：生成签名并解析 JSON（含三次退避重试）
async function palmCall(params) {
  // 毫秒时间戳转字符串
  const ts = String(Date.now())
  // 计算签名：MD5(CMD + '#' + TIMESTAMP + '#zsgjwxapi01')
  const sign = md5(params.CMD + '#' + ts + '#' + SIGN_KEY)
  // 拼表单体（中文参数由 URLSearchParams 统一 UTF-8 编码）
  const body = new URLSearchParams({ ...params, CITYNAME: CITY, TIMESTAMP: ts, system: 'wechat', SIGN: sign }).toString()
  // 最多尝试 3 次，应对上游偶发连接超时
  let lastErr = null
  // 最多尝试 3 次，应对上游偶发连接超时
  for (let attempt = 0; attempt < 3; attempt++) {
    // 发起 POST 请求
    try {
      // 发起 POST 请求并读取响应
      const resp = await fetch(HOST, {
        // POST 方法
        method: 'POST',
        // 请求头（响应头虽标 gzip，实际为明文 JSON，按 UTF-8 解码即可）
        headers: {
          // 表单编码
          'Content-Type': 'application/x-www-form-urlencoded',
          // 移动端 UA
          'User-Agent': UA,
          // 小程序 XHR 标记
          'xweb_xhr': '1',
          // 小程序来源页
          'Referer': 'https://servicewechat.com/wxb9e506ed4f66afc4/623/page-frame.html'
        // 请求头对象结束
        },
        // 请求体
        body,
        // 超时保护
        signal: AbortSignal.timeout(TIMEOUT)
      // fetch 选项对象结束
      })
      // 读取文本并按 JSON 解析
      const text = await resp.text()
      // 正常解析直接返回
      try { return JSON.parse(text) } catch (e) { lastErr = new Error('JSON 解析失败: ' + text.slice(0, 120)) }
    // 捕获单次请求异常，准备退避重试
    } catch (e) {
      // 暂存网络错误
      lastErr = e
    // 单次尝试分支结束
    }
    // 退避等待后重试
    if (attempt < 2) await sleep(400 * (attempt + 1))
  // 重试循环结束
  }
  // 三次均失败才抛出
  throw lastErr
// 请求函数体结束
}

/**
 * 线路号归一化键：去公司后缀 / 括号 / 尾部「路·线·号线」/ 空白
 * @param {string} v 线路号或线路名
 * @returns {string} 归一化键
 */
// 归一化线路号用于跨数据源匹配
function baseKey(v) {
  // 转大写并去首尾空白
  let s = String(v || '').trim().toUpperCase()
  // 旅游专线保留全名，避免把景区名当成公司后缀删掉
  if (!/^旅游专线/.test(s)) s = s.replace(/-[^-]+$/, '')
  // 去掉括号说明
  s = s.replace(/[（(].*?[)）]/g, '')
  // 去掉尾部「路 / 线 / 号线」
  s = s.replace(/(号线|路|线)$/, '')
  // 去掉空白
  return s.replace(/\s+/g, '')
}

/**
 * 把掌上公交线路名对齐到项目台账线路号
 * @param {string} fullName 掌上公交 lineName（如「C1路-蔡城公交」）
 * @param {string} abbr 公司缩写
 * @returns {string} 项目线路号（如「C1」）
 */
// 掌上公交线路名 → 项目线路号
function matchLedgerNo(fullName, abbr) {
  // 同公司的台账行
  const list = LEDGER.filter((l) => (l.companyKey || '') === abbr)
  // 全名精确命中
  const exact = list.find((l) => l.no === fullName || l.name === fullName)
  // 命中即返回
  if (exact) return exact.no
  // 归一化后的键
  const k = baseKey(fullName)
  // 按归一化号或名匹配
  const hit = list.find((l) => baseKey(l.no) === k || baseKey(l.name) === k)
  // 命中返回台账号
  if (hit) return hit.no
  // 未命中：去掉公司后缀与尾部「路」，但保留括号说明
  // （「同济航天城医院免费专线（阳逻线）」等多个变体只靠括号区分，不能一起抹掉）
  return String(fullName || '').replace(/-[^-]+$/, '').replace(/路$/, '').trim()
}

/**
 * 把 CMD=103 的站点数组转成项目资产格式
 * @param {Array} data CMD=103 的 data 数组
 * @param {string} abbr 公司缩写
 * @returns {Array} 站点序列
 */
// 把掌上公交站点数组转成项目资产站点序列
function toStops(data, abbr) {
  // 遍历站点并按序号生成 stopId
  return (data || []).map((s, i) => ({
    // 站点序号（从 1 开始）
    stopNo: i + 1,
    // 站点 ID（公司缩写 + 四位序号）
    stopId: `${abbr}B${String(i + 1).padStart(4, '0')}`,
    // 站点名称
    stopName: s.stationName || s.name || '',
    // 经度
    longitude: Number(s.station_lon || s.longitude || s.lng || 0) || 0,
    // 纬度
    latitude: Number(s.station_lat || s.latitude || s.lat || 0) || 0,
    // 高德原始站点 ID（若存在）
    originId: s.stationID || s.stationId || ''
  // 过滤空站名并返回站点数组
  })).filter((s) => s.stopName)
// 站点转换函数体结束
}

/**
 * 采集单条线路的两个方向
 * @param {object} line CMD=102 中的线路条目
 * @param {string} abbr 公司缩写（XZ / ML / HQ / CC / XL / YK）
 * @returns {Promise<object>} { no, dirs } 批次行
 */
// 采集单条线路双方向站点与首末班
async function collectLine(line, abbr) {
  // 对齐到项目台账线路号
  const no = matchLedgerNo(line.lineName, abbr)
  // 结果对象
  const row = { no, dirs: {} }
  // 逐个方向采集
  for (const dir of [1, 2]) {
    // 掌上公交方向 1/2 → 项目方向 0/1
    const key = dir === 1 ? '0' : '1'
    // 站点与元数据请求（失败不影响另一方向）
    let r103 = null
    // 请求 CMD=103 获取站点与首末班
    try { r103 = await palmCall({ CMD: '103', LINENAME: line.lineName, DIRECTION: String(dir) }) }
    // 站点请求失败仅记录日志，不阻断另一方向
    catch (e) { console.error(`  [103] ${no} 方向${dir} 失败: ${e.message}`) }
    // 站点至少两个才算有效方向
    if (!r103 || !Array.isArray(r103.data) || r103.data.length < 2) continue
    // 实时车辆请求（只用于记录在线数与格式，不写进静态资产）
    let busCount = 0
    // 请求 CMD=104 记录本方向当前在线车辆数
    try {
      // 以首站为参考点拉实时车辆
      const r104 = await palmCall({ CMD: '104', LINENAME: line.lineName, DIRECTION: String(dir), STATIONORDER: '1' })
      // 统计车辆数
      busCount = (r104.list || []).length
    // 实时车辆请求失败不影响静态资产
    } catch (e) { /* 实时车辆失败不影响静态资产 */ }
    // 站点序列
    const stops = toStops(r103.data, abbr)
    // 首末班：firstLast[0] 与 routeBean.seutimes 为权威来源（beginTime/endTime 常为空）
    const fl = (r103.firstLast && r103.firstLast[0]) || (line.routeBean && line.routeBean.seutimes && line.routeBean.seutimes[0]) || {}
    // 组装方向资产（字段与 build-foreign-assets.mjs 一致）
    row.dirs[key] = {
      // 基础信息
      base: {
        // 起点站
        startStop: r103.data[0]?.stationName || line.from || '',
        // 终点站
        endStop: r103.data[r103.data.length - 1]?.stationName || line.to || '',
        // 首班时间
        earlyHour: String(fl.first || r103.beginTime || '').trim(),
        // 末班时间
        lastHour: String(fl.last || r103.endTime || '').trim(),
        // 票价文本：只取第一个数字（多段票价如「2.0元/5.0元」避免拼成 2.05.0）
        price: (String(r103.commonts || line.routeBean?.comments || '').match(/\d+(?:\.\d+)?/) || [''])[0],
        // 展示线路名
        lineName: r103.routeName || line.lineName
      // 方向基础信息对象结束
      },
      // 站点序列
      stops,
      // 公司缩写
      company: abbr,
      // 数据源标记
      source: 'mygolbs',
      // 实时车辆可用（掌上公交该线路 hasReal=1；4308 等无实时线路为 0）
      realtime: String(line.routeBean?.hasReal ?? '1') === '1',
      // 本轮采样在线车辆数（仅元信息）
      liveCount: busCount
    // 方向资产对象结束
    }
    // 轻微延时防限流
    await sleep(120)
  // 方向循环结束
  }
  // 返回采集结果
  return row
// 单线采集函数体结束
}

/**
 * 主流程：枚举全部非集团线路并采集写入批次文件
 */
// 主流程：枚举线路、并发采集并落盘
async function main() {
  // 确保输出目录存在
  fs.mkdirSync(OUT_DIR, { recursive: true })
  // 按关键词枚举线路（CMD=102 返回双方向，需按 lineName 去重）
  const map = new Map()
  // 关键词与公司缩写（协力与木兰共用 P 前缀，必须单独枚举；尧康在掌上公交无公司名，只能按线路号枚举）
  const KEYWORDS = [['新洲', 'XZ'], ['木兰', 'ML'], ['汉奇', 'HQ'], ['蔡城', 'CC'], ['协力', 'XL'], ['4308', 'YK'], ['江夏', 'JC'], ['盛世通', 'SS'], ['马口', 'CC'], ['同济航天城', 'XZ'], ['凤娃', 'XZ'],
    // 仅掌上公交可查的集团补充线（官方接口查不到，但仍归集团）
    ['定制微公交', 'JT'], ['空港', 'JT'], ['区间', 'JT'], ['D715', 'JT'], ['风貌通', 'JT'], ['清潭湖', 'JT'], ['天兴洲', 'JT'], ['武东阳逻', 'JT'], ['绿道三期', 'JT']]
  // 逐个关键词搜索
  for (const [kw, abbr] of KEYWORDS) {
    // 线路搜索请求
    const r = await palmCall({ CMD: '102', KEYWORD: kw })
    // 遍历返回条目并按 lineName 去重
    for (const b of (r.buslines || [])) {
      // 跳过重复方向
      if (map.has(b.lineName)) continue
      // 公司归属以 routeBean.company 为准，关键词仅作兜底
      const company = String(b.routeBean?.company || '')
      // 按公司全名判定缩写（新洲/木兰/汉奇/蔡城/协力/尧康/江夏/盛世通）
      const finalAbbr = /新洲/.test(company) ? 'XZ' : /木兰/.test(company) ? 'ML' : /汉奇/.test(company) ? 'HQ' : /蔡城/.test(company) ? 'CC' : /协力/.test(company) ? 'XL' : /尧康/.test(company) ? 'YK' : /江夏/.test(company) ? 'JC' : /盛世通/.test(company) ? 'SS' : abbr
      // 登记线路
      map.set(b.lineName, { ...b, abbr: finalAbbr })
    // 条目循环结束
    }
  // 关键词循环结束
  }
  // 转成数组；--only 时只保留指定线路号或线路名
  const items = [...map.values()].filter((it) => !ONLY.length || ONLY.includes(matchLedgerNo(it.lineName, it.abbr)) || ONLY.includes(it.lineName))
  // 批次容器：九家公司（JT 为仅掌上公交可查的集团补充线）
  const batch = { JT: {}, XZ: {}, ML: {}, HQ: {}, CC: {}, XL: {}, YK: {}, JC: {}, SS: {} }
  // 游标
  let idx = 0
  // 已完成计数
  let done = 0
  // 并发 worker
  async function worker() {
    // 逐条取任务
    while (idx < items.length) {
      // 取出当前项并前移游标
      const item = items[idx++]
      // 采集单条线路
      const row = await collectLine(item, item.abbr)
      // 有有效方向才写入批次
      if (Object.keys(row.dirs).length) batch[item.abbr][row.no] = row
      // 进度输出
      done++
      // 每 20 条或全部完成时输出进度
      if (done % 20 === 0 || done === items.length) console.log(`进度 ${done}/${items.length}`)
    // worker 循环结束
    }
  // 并发 worker 函数体结束
  }
  // 启动并发
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  // 合并批次文件路径
  const allPath = path.join(OUT_DIR, 'palm-all-batch.json')
  // 写入合并批次
  fs.writeFileSync(allPath, JSON.stringify(batch, null, 2) + '\n', 'utf8')
  // 逐公司输出独立批次（兼容旧流程）
  for (const abbr of Object.keys(batch)) {
    // 单公司批次路径
    const p = path.join(OUT_DIR, `palm-${abbr.toLowerCase()}-batch.json`)
    // 写入单公司批次
    fs.writeFileSync(p, JSON.stringify(batch[abbr], null, 2) + '\n', 'utf8')
    // 输出采集汇总
    console.log(`采集完成：${abbr} ${Object.keys(batch[abbr]).length} 条 → ${p}`)
  // 公司循环结束
  }
  // 输出合并文件位置
  console.log(`合并批次 → ${allPath}`)
// 主流程函数体结束
}

// 执行主流程
main().catch((e) => { console.error('ERR', e); process.exitCode = 1 })
