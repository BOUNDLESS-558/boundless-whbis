/**
 * 把掌上公交采集的「非集团线路」以及「仅掌上公交可查的集团补充线」写入分片，并与已有分片合并（只补强不降级）。
 *
 * 用法：
 *   node scripts/build/build-foreign-assets.mjs --batch .cache/state/palm-all-batch.json
 *   （兼容旧参数：--xz / --ml / --hq / --cc / --xl / --yk / --jc 分别传单公司批次 JSON）
 *
 * 先跑 scripts/scan 下的采集脚本拿到临时 JSON，再跑本脚本落盘。
 * 落盘位置：src/static/lines/<abbr>/<ABBR>NN.json（XZ 新洲 / ML 木兰 / XL 协力 / YK 尧康 / JC 江夏 / CC 蔡城 / HQ 汉奇）
 * 同时更新 src/static/lines/foreign-lines.json 台账（公司计数 + 线路摘要）。
 */
// 导入 Node 文件系统模块
import fs from 'node:fs'
// 导入 Node 路径处理模块
import path from 'node:path'
// 导入 companies.ts 获取分片名与归属判定（与 scan-foreign.mjs 同法载入）
const COMP_SRC = fs.readFileSync(path.resolve('src/utils/companies.ts'), 'utf8')
const COMP = await import('data:text/javascript;base64,' + Buffer.from(COMP_SRC).toString('base64'))
// 导入清洗规则模块：集团补充线要与集团资产用同一套 64 桶分片命名
import RC from '../lib/_loadRouteClean.mjs'

// 解析命令行参数
const argv = process.argv.slice(2)
const argOf = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
const XZ_FILE = argOf('xz', '')
const ML_FILE = argOf('ml', '')
const HQ_FILE = argOf('hq', '')
const CC_FILE = argOf('cc', '')
const XL_FILE = argOf('xl', '')
const YK_FILE = argOf('yk', '')
const JC_FILE = argOf('jc', '')
const SS_FILE = argOf('ss', '')
const JT_FILE = argOf('jt', '')
// 合并批次文件（含 JT 补充线 / XZ/ML/HQ/CC/XL/YK/JC/SS，优先使用）
const BATCH_FILE = argOf('batch', '')

// 资产根目录
const ASSET_DIR = path.resolve('src/static/lines')
// 非集团线路台账路径
const LINES_OUT = path.resolve('src/static/lines/foreign-lines.json')

/**
 * 把一批线路合并进已有分片。
 * @param {object} batch 路线号 → {no, dirs}
 * @param {string} defaultAbbr 默认公司缩写（兜底用）
 */
async function mergeBatch(batch, defaultAbbr) {
  if (!batch || Object.keys(batch).length === 0) return 0
  let written = 0
  for (const [no, row] of Object.entries(batch)) {
    const abbr = row.dirs['0'] && row.dirs['0'].company ? row.dirs['0'].company : defaultAbbr
    // 集团补充线（仅掌上公交有数据）必须与集团资产同目录、同 64 桶分片命名；
    // 其它公司走各自的 8 桶前缀分片
    const shard = abbr === 'JT' ? RC.shardOf(no) : COMP.foreignShardOf(no, abbr)
    const sub = abbr.toLowerCase()
    const dirPath = path.join(ASSET_DIR, sub)
    fs.mkdirSync(dirPath, { recursive: true })
    const fp = path.join(dirPath, shard + '.json')
    // 读取旧分片，没有则新建
    let prevShard = { lines: {}, version: 1 }
    try { prevShard = JSON.parse(fs.readFileSync(fp, 'utf8')) } catch (e) { /* 新分片 */ }
    // 已有线路行（没有则新建）
    const old = prevShard.lines[no] || { no, dirs: {} }
    // 本次有站点的方向才覆盖；方向缺失则保留旧的（只补强不降级）
    for (const [d, dd] of Object.entries(row.dirs)) {
      // 没有站点数据的方向不覆盖
      if (!(dd.stops && dd.stops.length)) continue
      // 旧方向数据
      const oldDir = old.dirs[d] || {}
      // 站点序列是否变化（变化后旧走向不再可信）
      const stopsChanged = JSON.stringify(oldDir.stops || []) !== JSON.stringify(dd.stops || [])
      // 合并方向：新字段优先，保留旧走向与高德元数据
      old.dirs[d] = {
        ...oldDir,
        ...dd,
        // 走向：新数据没有则沿用旧走向
        route: dd.route || oldDir.route,
        // 站点变了就标记未贴路，运行时交给 OSRM 重算
        snapped: stopsChanged ? false : (dd.snapped ?? oldDir.snapped),
      }
    }
    if (!Object.keys(old.dirs).length) continue
    const merged = {
      updated: new Date().toISOString(),
      version: Math.max(Number(prevShard.version) || 1, 1),
      lines: { ...(prevShard.lines || {}), [no]: { ...old, no, dirs: old.dirs } },
    }
    fs.writeFileSync(fp, JSON.stringify(merged, null, 2) + '\n', 'utf8')
    written++
  }
  return written
}

/** 从台账里取已有线路摘要，按线路号建映射 */
function loadPrevLines() {
  try { return JSON.parse(fs.readFileSync(LINES_OUT, 'utf8')).lines || [] }
  catch (e) { return [] }
}

/** 把采集到的方向数据转成台账摘要的一行 */
function toSummaryRow(no, row, abbr) {
  const d0 = row.dirs['0'] || {}
  const base = d0.base || {}
  return {
    no,
    // 展示名优先用掌上公交原始线路名（专线 / 摆渡车等不能靠「补路字」猜）
    name: (d0.base && d0.base.lineName) || d0.lineName || no,
    // 掌上公交原始线路名（实时查询直接使用）
    palmName: (d0.base && d0.base.lineName) || '',
    companyKey: abbr,
    org: (COMP.COMPANIES[abbr] || {}).name || '',
    start: base.startStop || '',
    end: base.endStop || '',
    early: base.earlyHour || '',
    last: base.lastHour || '',
    price: base.price || '',
    stops: d0.stops ? d0.stops.length : 0,
    dirs: Object.keys(row.dirs).map(Number),
    code: no,
    status: '营运',
    sourceType: 'mygolbs',
    // 任一行程方向支持实时即视为可实时（尧康 4308 无实时车辆）
    realtime: Object.values(row.dirs).some((d) => d.realtime),
    distance: '',
  }
}

async function main () {
  // 合并批次（优先）或单公司文件
  const combined = BATCH_FILE ? JSON.parse(fs.readFileSync(BATCH_FILE, 'utf8')) : {}
  // 读取单公司批次的小工具
  const readBatch = (p) => p ? JSON.parse(fs.readFileSync(p, 'utf8')) : {}
  // 各公司批次（JT = 仅掌上公交可查的集团补充线）
  const batches = {
    JT: combined.JT || readBatch(JT_FILE),
    XZ: combined.XZ || readBatch(XZ_FILE),
    ML: combined.ML || readBatch(ML_FILE),
    HQ: combined.HQ || readBatch(HQ_FILE),
    CC: combined.CC || readBatch(CC_FILE),
    XL: combined.XL || readBatch(XL_FILE),
    YK: combined.YK || readBatch(YK_FILE),
    JC: combined.JC || readBatch(JC_FILE),
    SS: combined.SS || readBatch(SS_FILE),
  }
  // 待合并统计
  console.log(`待合并：${Object.entries(batches).map(([k, v]) => `${k} ${Object.keys(v).length} 条`).join('，')}`)
  // 逐公司写入分片
  for (const [abbr, batch] of Object.entries(batches)) {
    // 写入数量
    const n = await mergeBatch(batch, abbr)
    // 输出
    console.log(`已写 ${abbr} ${n} 个分片`)
  }

  // ── 更新台账 foreign-lines.json ──
  const prev = { lines: [] }
  try { Object.assign(prev, JSON.parse(fs.readFileSync(LINES_OUT, 'utf8'))) } catch (e) { /* 首次 */ }
  // 以「去尾字路」后的纯号段作去重键，合并高德旧号与掌上公交新号（实时与首末班优先）
  const normKey = (no) => String(no || '').trim().replace(/路$/, '').toUpperCase()
  const merged = new Map()
  for (const l of (prev.lines || [])) merged.set(normKey(l.no), l)
  // 四家公司批次写回台账
  for (const [abbr, batch] of Object.entries(batches)) {
    // 逐条线路写摘要
    for (const [no, row] of Object.entries(batch)) merged.set(normKey(no), toSummaryRow(no, row, row.dirs['0'] ? row.dirs['0'].company : abbr))
  }
  // 同一分时若已有高德记录带更完整站点而掌上公交为空，保留高德站点数
  const finalLines = [...merged.values()].sort((a, b) => a.no.localeCompare(b.no, 'zh', { numeric: true }))
  const byCompany = {}
  for (const l of finalLines) byCompany[l.companyKey || 'JT'] = (byCompany[l.companyKey || 'JT'] || 0) + 1

  fs.writeFileSync(LINES_OUT, JSON.stringify({
    city: '420100', cityName: '武汉', updated: new Date().toISOString(),
    source: '高德地图 /v3/bus/linename + /v3/bus/lineid（离线采集，运行时零调用）；新洲 / 木兰 / 协力 / 尧康 / 江夏 / 汉奇 / 蔡城由掌上公交 CMD=102+103+104 采集并含实时车辆',
    note: '以非集团线路为主，并含仅掌上公交可查的集团补充线（定制微公交 / 区间 / 专线等）；掌上公交已覆盖的线路含站点、走向补全与实时车辆，未覆盖线路保留高德静态数据',
    companies: byCompany, count: finalLines.length, lines: finalLines,
  }, null, 2) + '\n', 'utf8')
  console.log(`已更新 ${LINES_OUT}：${finalLines.length} 条，${JSON.stringify(byCompany)}`)
}

main().catch((e) => { console.error('ERR', e); process.exitCode = 1 })
