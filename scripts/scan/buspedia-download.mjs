/**
 * Buspedia 数据抓取（HTTP API + 纯文本解析）
 * 目标：武汉公交集团/17+，协力/木兰/蔡城/新洲/尧康 全部
 * 使用已缓存的登录态（Cookie）
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const BP_STATE = path.join(ROOT, '.cache/state', 'buspedia-state.json')
const CACHE_DIR = path.join(ROOT, '.cache', 'buspedia-data')
const OUT = path.join(CACHE_DIR, 'multi-company.json')

fs.mkdirSync(CACHE_DIR, { recursive: true })

// 目标公司
const COMPANIES = [
  { id: 'zek3io', label: '武汉公交集团', yearMin: 17 },
  { id: 'sovfeb', label: '协力公交 A' },
  { id: 'djf9pt', label: '协力公交 B' },
  { id: 'u63422', label: '协力公交 C' },
  { id: 'mdyzuv', label: '武汉协力公交' },
  { id: 'mu2a1', label: '木兰公交' },
  { id: 'caicheng', label: '蔡城公交' },
  { id: 'xinzhou', label: '新洲公交' },
  { id: 'yaokang', label: '尧康公交' },
]

// 读取登录态
if (!fs.existsSync(BP_STATE)) {
  console.error('✗ 未找到登录态文件:', BP_STATE)
  process.exit(1)
}

const authCache = JSON.parse(fs.readFileSync(BP_STATE, 'utf8'))
const clientId = authCache.cookies.find(c => c.name === 'busdaz-client-id')?.value || ''

console.log('✓ 登录态有效')
console.log('  Client ID:', clientId.substring(0, 20) + '...')

// 通用请求函数
async function fetchPage(url) {
  try {
    const resp = await fetch(url, {
      headers: {
        'Cookie': `busdaz-client-id=${clientId};`,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
      }
    })
    if (!resp.ok) return null
    return await resp.text()
  } catch (e) {
    console.log(`  请求失败: ${e.message}`)
    return null
  }
}

// 从 HTML 中提取车型列表
function extractFactoryLinks(html) {
  const links = []
  // 匹配所有 <a href="/model/ID">名称</a>
  const regex = /<a href="\/model\/([^"]+)"><[^>]*>([\s\S]*?)<\/a>/g
  let m
  let tagCount = 0
  while ((m = regex.exec(html)) !== null) {
    const id = m[1]
    // 尝试提取名称（标签内的文本）
    let name = m[2].replace(/<[^>]+>/g, '').trim()
    if (!name) name = id

    // 提取详情（通常在 <span class="..."> 中，但简化处理）
    const details = ''

    links.push({ id, name, details })
    tagCount++

    // 限制提取数量
    if (tagCount >= 300) break
  }
  return links
}

// 从 HTML 中提取车队编号段
function extractSegments(html) {
  const segs = []
  // 匹配 <div class="data-cell">内容</div>
  const regex = /<div[^>]*class="data-cell"[^>]*>([\s\S]*?)<\/div>/g
  let m
  while ((m = regex.exec(html)) !== null) {
    const text = m[1].replace(/<[^>]+>/g, ' ').trim()
    if (text && /\d+[A-Z]?\d*\s*[~,]/.test(text) && /\d{3,}/.test(text)) {
      segs.push(text)
    }
  }
  return segs.join('\n')
}

// 从 HTML 中提取车辆表格
function extractVehicleTable(html) {
  const rows = []
  // 匹配表格
  const tableRegex = /<table[^>]*>[\s\S]*?<\/table>/
  const tableMatch = html.match(tableRegex)
  if (!tableMatch) return { headers: [], rows: [] }

  const rowsRegex = /<t[rd][^>]*>[\s\S]*?<\/t[rd]>/g
  let m
  let cells = []
  let currentRow = []

  while ((m = rowsRegex.exec(tableMatch[0])) !== null) {
    const cellText = m[0].replace(/<[^>]+>/g, ' ').trim()
    if (cellText) {
      currentRow.push(cellText)
    }
    // 如果行结束（碰到新的开始标签或表格结束）
    if (m[0].includes('</tr>')) {
      if (currentRow.length >= 3) {
        rows.push(currentRow)
      }
      currentRow = []
    }
  }

  const headers = rows.length > 0 ? rows[0] : []
  const dataRows = rows.slice(1, 50)

  return { headers, rows: dataRows }
}

// 主函数
async function main() {
  const result = {
    updated: new Date().toISOString(),
    companies: [],
    note: '数据抓取完成（HTTP 方式）'
  }

  for (const comp of COMPANIES) {
    console.log(`\n${'=' .repeat(60)}`)
    console.log(`开始抓取 ${comp.label} (ID: ${comp.id})...`)

    try {
      // 1. 获取公司页面 HTML
      const companyUrl = `https://buspedia.top/comp/${comp.id}`
      await new Promise(r => setTimeout(r, 1000))
      const html = await fetchPage(companyUrl)
      if (!html) {
        throw new Error('获取页面失败')
      }

      // 2. 提取车型列表
      const models = extractFactoryLinks(html)
      console.log(`  找到 ${models.length} 个车型`)

      const vehicles = []
      let processedCount = 0

      // 3. 逐个提取车型详情
      for (const model of models) {
        try {
          const fleetUrl = `https://buspedia.top/comp/${model.id}/fleet`
          await new Promise(r => setTimeout(r, 2000)) // 避免限流
          const fleetHtml = await fetchPage(fleetUrl)
          if (!fleetHtml) continue

          // 提取年份（简化：查找常见年份模式）
          const yearMatch = fleetHtml.match(/(20\d{3})/g)?.[0] || '未知年份'
          const yearInfo = yearMatch

          // 提取编号段
          const segments = extractSegments(fleetHtml)

          // 提取车辆表格
          const { headers, rows: vehicleTable } = extractVehicleTable(fleetHtml)

          // 年份过滤（武汉公交集团）
          let shouldSkip = false
          if (comp.id === 'zek3io' && comp.yearMin) {
            const yearNum = parseInt(yearInfo.replace(/\D/g, ''))
            if (yearNum > 0 && yearNum < comp.yearMin) {
              shouldSkip = true
            }
          }

          if (!shouldSkip && segments) {
            vehicles.push({
              modelId: model.id,
              modelName: model.name,
              details: model.details,
              yearInfo,
              segments,
              vehicleTable,
              vehicleCount: vehicleTable.length,
              generatedAt: new Date().toISOString()
            })
            processedCount++
          }

        } catch (e) {
          console.error(`    ✗ ${model.name} 失败: ${e.message}`)
        }

        // 车型间延迟
        await new Promise(r => setTimeout(r, 500))
      }

      result.companies.push({
        id: comp.id,
        label: comp.label,
        modelsCount: models.length,
        vehicles,
        processedCount,
        yearMin: comp.yearMin,
        timestamp: new Date().toISOString(),
        error: null
      })

      console.log(`  ✓ 收入 ${processedCount} 个车型的数据`)

    } catch (e) {
      console.error(`  ✗ 公司 ${comp.id} 处理失败: ${e.message}`)
      result.companies.push({
        id: comp.id,
        label: comp.label,
        modelsCount: 0,
        vehicles: [],
        error: e.message,
        timestamp: new Date().toISOString()
      })
    }

    // 公司间延迟
    await new Promise(r => setTimeout(r, 3000))
  }

  // 保存结果
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2), 'utf8')
  console.log(`\n${'=' .repeat(60)}`)
  console.log(`✓ 所有数据已保存到: ${path.relative(ROOT, OUT)}`)
  console.log(`  总计 ${COMPANIES.length} 家公司`)
  const total = result.companies.reduce((sum, c) => sum + c.processedCount, 0)
  console.log(`  总车型数: ${total}`)

  // 输出各公司统计
  for (const c of result.companies) {
    console.log(`  ${c.label}: ${c.processedCount} / ${c.modelsCount}`)
  }
}

main().catch(err => {
  console.error('捕获错误:', err.message)
  console.error('堆栈:', err.stack)
  process.exit(1)
})
