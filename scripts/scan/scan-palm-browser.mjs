/**
 * 浏览器端掌上公交采集工具
 *
 * 使用方法：
 *   1. 在微信开发者工具或浏览器中打开掌上公交小程序页面
 *   2. 打开浏览器开发者工具控制台
 *   3. 粘贴本文件内容并执行
 *   4. 脚本会自动采集所有 Z 线数据并下载 JSON 文件
 *
 * 或在 Node.js 环境中（需先获取 SIGN）：
 *   $env:PALM_BUS_SIGN="从抓包获取的SIGN"
 *   node scripts/scan/scan-palm-browser.mjs
 */
// 掌上公交接口地址
const PALM_BASE = 'https://wx.mygolbs.com/WxBusServer/ApiData.do'
// 签名（从环境变量或浏览器拦截获取）
const SIGN = typeof process !== 'undefined' && process.env?.PALM_BUS_SIGN || window.__PALM_SIGN__ || ''

// Z 线号段（已知存在的线路）
const Z_LINES = [
  'Z209', 'Z211', 'Z212', 'Z213', 'Z214', 'Z215', 'Z216', 'Z217',
  'Z221', 'Z222', 'Z223', 'Z224', 'Z225', 'Z226', 'Z227', 'Z228', 'Z229',
  'Z235', 'Z236', 'Z237',
  'Z501', 'Z502', 'Z503', 'Z504', 'Z505', 'Z506', 'Z507', 'Z508', 'Z509'
]

/**
 * 调用掌上公交 CMD=103 获取站点数据
 */
async function getLineStations(lineName, direction) {
  const body = `CMD=103&LINENAME=${encodeURIComponent(lineName)}&DIRECTION=${direction}&CITYNAME=${encodeURIComponent('武汉市')}&TIMESTAMP=${Date.now()}&system=wechat&SIGN=${SIGN}`
  const res = await fetch(PALM_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Mozilla/5.0 MicroMessenger/7.0.20' },
    body
  })
  return await res.json()
}

/**
 * 主采集流程
 */
async function collect() {
  if (!SIGN) {
    console.error('请先设置 SIGN：在浏览器控制台输入 window.__PALM_SIGN__ = "你的SIGN值"')
    console.error('或设置环境变量: $env:PALM_BUS_SIGN="你的SIGN值"')
    return
  }

  const batch = {}
  console.log(`开始采集 ${Z_LINES.length} 条 Z 线...`)

  for (const no of Z_LINES) {
    process.stdout.write(`\r  采集 ${no} ...`)
    try {
      // 尝试两个方向
      const dirs = {}
      for (const dir of [1, 2]) {
        const r = await getLineStations(`${no}路`, dir)
        if (r.routeName && r.data && r.data.length >= 2) {
          dirs[dir === 1 ? '0' : '1'] = {
            base: {
              startStop: r.data[0]?.stationName || '',
              endStop: r.data[r.data.length - 1]?.stationName || '',
              earlyHour: '',
              lastHour: '',
              price: (r.commonts || '').replace(/[^\d.]/g, '') || '',
              lineName: r.routeName || no,
            },
            stops: r.data.map((s, i) => ({
              stopNo: i + 1,
              stopId: `XZB${String(i + 1).padStart(4, '0')}`,
              stopName: s.stationName || '',
              longitude: s.station_lon || 0,
              latitude: s.station_lat || 0,
            })),
            company: 'XZ',
            source: 'mygolbs',
          }
        }
        await new Promise(r => setTimeout(r, 300))
      }
      if (Object.keys(dirs).length) {
        batch[no] = { no, dirs }
        console.log(` ✓ (${Object.keys(dirs).length} 方向, ${Object.values(dirs)[0]?.stops.length} 站)`)
      } else {
        console.log(` ✗ 无数据`)
      }
    } catch (e) {
      console.log(` ✗ 错误: ${e.message}`)
    }
  }

  console.log(`\n采集完成: ${Object.keys(batch).length} 条`)
  console.log('线路:', Object.keys(batch).join(', '))

  // 下载 JSON
  const json = JSON.stringify(batch, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '.tmp-xz-palm-assets.json'
  a.click()
  URL.revokeObjectURL(url)
  console.log('已下载 .tmp-xz-palm-assets.json')

  // 同时保存到全局变量供复制
  window.__XZ_ASSETS__ = batch
  console.log('window.__XZ_ASSETS__ 已设置，可直接在控制台查看')
}

// 自动执行
if (typeof window !== 'undefined') {
  // 浏览器环境
  window.collectXZLines = collect
  console.log('运行 collectXZLines() 开始采集')
} else {
  // Node.js 环境
  collect().catch(e => console.error('ERR', e))
}
