/**
 * 掌上公交非集团线路采集器（新洲 Z 线 / 木兰 P 线补充）
 *
 * 数据源：wx.mygolbs.com 掌上公交接口
 *   CMD=102：按线路号查站点序列 + 车辆（upperOrDown 在顶层 busline 对象上）
 *   CMD=103：按线路号查元数据（首末班 / 票价 / 起讫站在顶层 routeBean 之外）
 *
 * 注意：响应头 content-encoding: gzip 但实际是明文 UTF-8 JSON，不能 gunzip
 *
 * 用法：
 *   node scripts/scan/scan-palm-foreign.mjs --xz   # 采集新洲 Z 线
 *   node scripts/scan/scan-palm-foreign.mjs --ml   # 采集木兰 P 线
 *   node scripts/scan/scan-palm-foreign.mjs        # 两者都采
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径处理模块
import path from 'node:path'

// 掌上公交接口地址
const HOST = 'https://wx.mygolbs.com/WxBusServer/ApiData.do'
// 采集模式：xz / ml / both
const argv = process.argv.slice(2)
const DO_XZ = argv.includes('--xz')
const DO_ML = argv.includes('--ml')
const DO_BOTH = !DO_XZ && !DO_ML

// 新洲 Z 线号段（掌上公交实测存在的线路）
const XZ_LINES = [
  'Z211', 'Z212', 'Z213', 'Z214', 'Z215', 'Z216', 'Z217',
  'Z221', 'Z222', 'Z223', 'Z224', 'Z225', 'Z226', 'Z227', 'Z228', 'Z229',
  'Z235', 'Z236', 'Z237',
  'Z501', 'Z502', 'Z503', 'Z504', 'Z505', 'Z506', 'Z507', 'Z508', 'Z509'
]

// 木兰 P 线号段（掌上公交可补的线路，高德采集不到的）
const ML_LINES = []
for (let i = 1; i <= 130; i++) ML_LINES.push('P' + i)

// 延时等待函数
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * 掌上公交请求封装
 * 注意：响应头标 gzip 但实际是明文 JSON，直接按 UTF-8 解码
 */
async function palmGet(cmd, lineNo) {
  // 构造请求 URL
  const url = `${HOST}?cmd=${cmd}&lineName=${encodeURIComponent(lineNo)}&cityCode=420100`
  // 发起请求
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MicroMessenger/7.0.20' },
    signal: AbortSignal.timeout(15000)
  })
  // 读取原始字节并按 UTF-8 解码（不能 gunzip）
  const buf = Buffer.from(await resp.arrayBuffer())
  // 解析 JSON
  return JSON.parse(buf.toString('utf8'))
}

/**
 * 采集单条线路的两个方向
 * CMD=102 拿站点，CMD=103 拿元数据
 */
async function collectLine(lineNo, abbr) {
  // 初始化线路数据对象
  const result = { no: lineNo, dirs: {} }
  // 遍历两个方向
  for (const dir of ['0', '1']) {
    // CMD=102 查站点序列
    const buslines = await palmGet('102', lineNo)
    // 找到对应方向的数据
    const bl = (buslines.buslines || []).find((b) => String(b.upperOrDown) === dir)
    // 无数据则跳过
    if (!bl) continue
    // CMD=103 查元数据
    let meta = {}
    try {
      const r103 = await palmGet('103', lineNo)
      // 元数据在顶层 routeName / upperOrDown / beginTime / endTime / planTime / commonts
      const top = r103 || {}
      // 按方向匹配元数据
      const m = (top.data || []).find((d) => String(d.upperOrDown ?? top.upperOrDown) === dir)
      // 组装元数据对象
      meta = {
        startStop: top.routeName ? (m ? m.stationName : '') : '',
        endStop: (top.nihelist || []).length ? (m ? m.endStationName : '') : '',
        earlyHour: top.beginTime || top.planTime || '',
        lastHour: top.endTime || '',
        price: top.commonts || '',
        lineName: top.routeName || lineNo,
      }
    } catch (e) { /* 元数据采集失败不阻断站点 */ }

    // 精简站点列表
    const stops = (bl.routeBean?.data || bl.data || []).map((s, i) => ({
      stopNo: i + 1,
      stopId: `${abbr}B${String(i + 1).padStart(4, '0')}`,
      stopName: s.stationName || s.name || '',
      longitude: parseFloat(s.longitude || s.lng || 0) || 0,
      latitude: parseFloat(s.latitude || s.lat || 0) || 0,
    })).filter((s) => s.stopName)

    // 站点不足两个则跳过该方向
    if (stops.length < 2) continue

    // 组装方向数据
    result.dirs[dir] = {
      base: meta,
      stops,
      company: abbr,
      source: 'mygolbs',
    }
    // 方向间延时防限流
    await sleep(300)
  }
  // 返回采集结果
  return result
}

// 主流程
async function main() {
  // 确定采集哪些线路
  const tasks = []
  if (DO_XZ || DO_BOTH) XZ_LINES.forEach((no) => tasks.push({ no, abbr: 'XZ' }))
  if (DO_ML || DO_BOTH) ML_LINES.forEach((no) => tasks.push({ no, abbr: 'ML' }))

  console.log(`待采集：${tasks.length} 条线路`)
  // 输出文件路径
  const outFile = path.resolve(`.tmp-palm-${DO_XZ || DO_BOTH ? 'xz' : 'ml'}-assets.json`)
  // 初始化结果对象
  const batch = {}
  // 遍历每条线路
  for (let i = 0; i < tasks.length; i++) {
    const { no, abbr } = tasks[i]
    process.stdout.write(`\r  [${i + 1}/${tasks.length}] ${no} ...`)
    try {
      const r = await collectLine(no, abbr)
      // 有方向数据才写入
      if (Object.keys(r.dirs).length) batch[no] = r
    } catch (e) {
      console.log(`  失败：${e.message}`)
    }
  }
  // 写入临时文件
  fs.writeFileSync(outFile, JSON.stringify(batch, null, 2), 'utf8')
  // 输出统计
  console.log(`\n完成：${Object.keys(batch).length} 条 → ${outFile}`)
}

main().catch((e) => { console.error('ERR', e); process.exitCode = 1 })
