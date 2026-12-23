/**
 * Buspedia 多公司车辆数据抓取（纯 HTTP API，基于 cookie）
 * 目标：武汉公交集团/17+、协力/木兰/蔡城/新洲/尧康 全部
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const CACHE_DIR = path.join(ROOT, '.cache', 'buspedia-data')
const BP_STATE = path.join(ROOT, '.cache/state', 'buspedia-state.json')
const OUT = path.join(CACHE_DIR, 'multi-company-data.json')

fs.mkdirSync(CACHE_DIR, { recursive: true })

// 公司列表
const COMPANIES = [
  { id: 'zek3io', label: '武汉公交集团', yearMin: 17 },
  { id: 'sovfeb', label: '协力公交 A' },
  { id: 'djf9pt', label: '协力公交 B' },
  { id: 'u63422', label: '协力公交 C' },
  { id: 'mdyzuv', label: '武汉协力公交' },
  { id: 'mu2a1', label: '木兰公交' },
  { id: 'caicheng', label: '蔡城公交 (C 线)' },
  { id: 'xinzhou', label: '新洲公交' },
  { id: 'yaokang', label: '尧康公交' },
]

const BASE = 'https://buspedia.top'

// 加载登录态
const authCache = JSON.parse(fs.readFileSync(BP_STATE, 'utf8'))
const clientId = authCache.cookies.find(c => c.name === 'busdaz-client-id')?.value || ''

console.log('✓ 登录态就绪')
console.log('  Client ID:', clientId.substring(0, 20) + '...')

// 发送请求
async function sendRequest(url) {
  const options = {
    method: 'GET',
    headers: {
      'Cookie': `busdaz-client-id=${clientId};`,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'application/json',
      'Referer': 'https://buspedia.top/'
    }
  }

  try {
    const response = await fetch(url, options)
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`)
    }
    return await response.json()
  } catch (e) {
    console.error(`✗ ${e.message}`)
    return null
  }
}

// 主抓取逻辑
async function main() {
  const result = {
    updated: new Date().toISOString(),
    companies: []
  }

  for (const comp of COMPANIES) {
    console.log(`\n${'='.repeat(60)}`)
    console.log(`开始抓取 ${comp.label} (ID: ${comp.id})...`)

    try {
      // 获取公司车型列表
      const modelsUrl = `${BASE}/comp/${comp.id}`
      let modelsData = await sendRequest(modelsUrl)

      if (!modelsData) {
        throw new Error('无法获取车型列表')
      }

      // 从页面 HTML 中提取车型链接（因为 API 可能返回不完整）
      const htmlResp = await fetch(modelsUrl, { headers: { Cookie: `busdaz-client-id=${clientId};` } })
      const htmlText = await htmlResp.text()

      // 正则匹配车型链接（简化：匹配所有 href="/model/xxx"）
      const modelLinks = []
      const linkRegex = /href="\/model\/([^"]+)"/g
      let lr
      while ((lr = linkRegex.exec(htmlText)) !== null) {
        const id = lr[1]
        const name = htmlText.substring(lr.index, lr.index + 500).match(/<h3[^>]*>([^<]+)<\/h3>/)?.[1] || ''
        const details = htmlText.substring(lr.index, lr.index + 1000).match(/<div[^>]*class="[^"]*details[^"]*"[^>]*>([^<]+)<\/div>/)?.[1] || ''
        if (id && name) {
          modelLinks.push({ id, name, details })
        }
      }

      // 如果正则没匹配到，尝试其他方法提取车型名称
      if (modelLinks.length === 0) {
        // 从 HTML 中提取所有车型卡片的文本
        modelsData = [] // 从页面获取
      } else {
        modelsData = modelLinks
      }

      // 如果 modelsData 是 HTML 字符串，尝试解析
      if (typeof modelsData === 'string') {
        // 这不是 JSON，说明访问 HTML
        modelsData = await parseModelLinks(htmlText)
      }

      console.log(`  找到 ${modelsData.length} 个车型`)

      const vehicles = []
      let processedCount = 0

      // 逐个提取车型详情
      for (let i = 0; i < modelsData.length; i++) {
        const model = modelsData[i]
        try {
          // 访问该车队的 HTML 页面
          const fleetUrl = `${BASE}/comp/${model.id}/fleet`
          const fleetHtmlResp = await fetch(fleetUrl, { headers: { Cookie: `busdaz-client-id=${clientId};` } })
          const fleetHtml = await fleetHtmlResp.text()

          if (!fleetHtml) {
            continue
          }

          // 从 HTML 中提取年份
          const yearMatch = fleetHtml.match(/<span[^>]*class="year"[^>]*>([^<]+)<\/span>/) || fleetHtml.match(/<span[^>]*class="red"[^>]*>([^<]+)<\/span>/)
          const yearInfo = yearMatch ? yearMatch[1] : '未知年份'

          // 提取编号段
          const segs = []
          const segRegex = /<div[^>]*class="data-cell"[^>]*>([^<]+)<\/div>/g
          let sr
          while ((sr = segRegex.exec(fleetHtml)) !== null) {
            const text = sr[1].trim()
            if (text && /\d+[A-Z]?\d*\s*[~,]/.test(text) && /\d{3,}/.test(text)) {
              segs.push(text)
            }
          }
          const segments = segs.join('\n')

          // 提取车辆表格
          const rows = []
          const tableRegex = /<table[^>]*>[\s\S]*?<\/table>/
          const tableMatch = fleetHtml.match(tableRegex)
          if (tableMatch) {
            const tableHtml = tableMatch[0]
            // 提取行
            const rowRegex = /<tr[^>]*>[\s\S]*?<\/tr>/g
            let tr
            while ((tr = rowRegex.exec(tableHtml)) !== null) {
              const cols = Array.from(tr[0].matchAll(/<t[hd][^>]*>([^<]+)</g)).map(m => m[1].trim())
              if (cols.length >= 3) {
                rows.push(cols)
              }
            }
          }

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
              vehicleTable: rows,
              vehicleCount: rows.length,
              generatedAt: new Date().toISOString()
            })
            processedCount++
          }

        } catch (e) {
          console.error(`    ✗ 车型 ${model.name} 失败: ${e.message}`)
        }

        // 车型间延迟
        await new Promise(r => setTimeout(r, 2000))
      }

      result.companies.push({
        id: comp.id,
        label: comp.label,
        modelsCount: modelsData.length,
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
  console.log(`\n${'='.repeat(60)}`)
  console.log(`✓ 所有数据已保存到: ${path.relative(ROOT, OUT)}`)
  console.log(`  总计 ${COMPANIES.length} 家公司`)
  const total = result.companies.reduce((sum, c) => sum + c.processedCount, 0)
  console.log(`  总车型数: ${total}`)
}

// 从 HTML 解析车型链接
function parseModelLinks(htmlText) {
  const links = []
  const regex = /href="\/model\/([^"]+)"/g
  let m
  while ((m = regex.exec(htmlText)) !== null) {
    const id = m[1]
    // 尝试提取车型名称
    const nameMatch = htmlText.substring(m.index).match(/<h3[^>]*>([^<]+)<\/h3>/)
    const name = nameMatch ? nameMatch[1] : ''
    // 尝试提取详情
    const detailsMatch = htmlText.substring(m.index).match(/<div[^>]*class="[^"]*details[^"]*"[^>]*>([^<]+)<\/div>/)
    const details = detailsMatch ? detailsMatch[1] : ''
    if (id && name) {
      links.push({ id, name, details })
    }
  }
  return links
}

main().catch(err => {
  console.error('捕获错误:', err.message)
  console.error('堆栈:', err.stack)
  process.exit(1)
})
