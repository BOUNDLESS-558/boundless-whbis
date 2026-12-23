/**
 * 多公司车辆数据抓取器
 * 抓取：武汉公交集团/17+、协力/木兰/蔡城/新洲/尧康 全部
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = path.resolve('.')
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

// 加载 Playwright
async function loadPlaywright() {
  const pwPath = ['.tmp-pw/node_modules/playwright-core/index.js', 'playwright-core']
  for (const p of pwPath) {
    const absPath = path.resolve(ROOT, p)
    try {
      const mod = await import(pathToFileURL(absPath).href)
      if (mod && mod.chromium) return mod
    } catch (e) {
      console.log(`  尝试 ${p} 失败:`, e.message)
    }
  }
  throw new Error('找不到 playwright-core')
}

// 恢复登录态
async function restoreLogin() {
  if (!fs.existsSync(BP_STATE)) {
    throw new Error('登录态文件不存在')
  }

  const authCache = JSON.parse(fs.readFileSync(BP_STATE, 'utf8'))
  const origin = authCache.origins.find(o => o.origin.includes('buspedia'))
  const auth = JSON.parse(origin.localStorage.find(x => x.name === 'auth').value)

  console.log('✓ 登录态有效')
  console.log('  Token 前缀:', auth.token.substring(0, 30) + '...')

  // 检查 token 是否过期
  const now = Date.now()
  const expiration = auth.expiration
  if (now >= expiration) {
    console.log('⚠ 登录态已过期')
    return null
  }

  console.log('  过期时间:', new Date(expiration).toLocaleString())
  return authCache
}

// 主抓取流程
async function main() {
  const pw = await loadPlaywright()
  const { chromium } = pw
  console.log('启动浏览器...')
  const browser = await chromium.launch({ headless: true })

  const result = {
    updated: new Date().toISOString(),
    companies: []
  }

  try {
    const authCache = await restoreLogin()
    if (!authCache) {
      throw new Error('未找到有效登录态')
    }

    const ctx = await browser.newContext()
    await ctx.addCookies(authCache.cookies.filter(c => c.domain.includes('buspedia')))

    const page = await ctx.newPage()

    for (const comp of COMPANIES) {
      console.log(`\n${'='.repeat(60)}`)
      console.log(`开始抓取 ${comp.label} (ID: ${comp.id})...`)

      try {
        // 访问公司页面
        await page.goto(`${BASE}/comp/${comp.id}`, {
          waitUntil: 'domcontentloaded',
          timeout: 30000
        })
        await new Promise(r => setTimeout(r, 3000)) // 等待页面渲染

        // 检查登录状态
        const isLoggedIn = await page.evaluate(() => {
          return !!document.querySelector('button[role="button"]:has-text-like("用户名")') ||
                 !!document.querySelector('[data-testid$="user"]') ||
                 document.body.innerHTML.includes('登录')
        })
        if (!isLoggedIn) {
          throw new Error(`[${comp.id}] 可能未登录或页面错误`)
        }

        // 提取车型列表
        const models = await page.evaluate(() => {
          const models = []
          const selectors = [
            'a[href^="/model/"] article',
            'article.model-card a[href^="/model/"]',
            'div.vehicle-item a[href^="/model/"]',
            'a[href^="/model/"] .card-title'
          ]

          for (const selector of selectors) {
            try {
              const elements = document.querySelectorAll(selector)
              if (elements.length > 0) {
                for (const el of elements) {
                  const link = el
                  const id = link.getAttribute('href')?.split('/').pop()
                  const card = link.closest('article, .model-card, .vehicle-item, .card')
                  if (!card) continue

                  const name = card.querySelector('h3, .title, .name')?.textContent?.trim() || ''
                  const details = Array.from(card.querySelectorAll('p, li, small, .spec')).map(e => e.textContent.trim()).join('  ')

                  if (id && name) {
                    models.push({ id, name, details })
                  }
                }
                break
              }
            } catch (e) {
              // 忽略选择器错误
            }
          }
          return models
        })

        console.log(`  找到 ${models.length} 个车型`)

        const vehicles = []
        let processedCount = 0

        // 逐个提取车型详情
        for (let i = 0; i < models.length; i++) {
          const model = models[i]
          const prefix = `  [`

          try {
            // 访问该车队的页面
            await page.goto(`${BASE}/comp/${model.id}/fleet`, {
              waitUntil: 'domcontentloaded',
              timeout: 30000
            })
            await new Promise(r => setTimeout(r, 2000)) // 等待数据加载

            // 提取年份信息
            const yearInfo = await page.evaluate(() => {
              const candidates = document.querySelectorAll('span.red, .year, .age, .date, small, .meta')
              for (const el of candidates) {
                const text = el.textContent.trim()
                if (/^\d{4}/.test(text) || text.includes('20') || text.includes('202')) {
                  return text
                }
              }
              return '未知年份'
            })

            // 提取编号段
            const segments = await page.evaluate(() => {
              const segs = []
              for (const cell of document.querySelectorAll('.data-cell')) {
                const text = cell.textContent.trim()
                if (text && /\d+[A-Z]?\d*\s*[~,]/.test(text) && /\d{3,}/.test(text)) {
                  segs.push(text)
                }
              }
              return segs.join('\n')
            })

            // 提取车辆表格
            const vehicleTable = await page.evaluate(() => {
              const vlist = []
              const rows = Array.from(document.querySelectorAll('table tr'))
              if (rows.length === 0) return { headers: [], rows: [] }

              const headers = Array.from(rows[0].querySelectorAll('th')).map(t => t.textContent.trim())
              const visibleHeaders = headers.filter(h => h)

              for (let i = 1; i < Math.min(rows.length, 50); i++) {
                const cols = Array.from(rows[i].querySelectorAll('td, th')).map(c => c.textContent.trim())
                if (cols.length >= 3) {
                  vlist.push(cols)
                }
              }

              return { headers: visibleHeaders, rows: vlist }
            })

            // 年份过滤（武汉公交集团）
            let shouldSkip = false
            if (comp.id === 'zek3io' && comp.yearMin) {
              const yearNum = parseInt(yearInfo.replace(/\D/g, ''))
              if (yearNum > 0 && yearNum < comp.yearMin) {
                shouldSkip = true
              }
            }

            if (!shouldSkip) {
              vehicles.push({
                modelId: model.id,
                modelName: model.name,
                details: model.details,
                yearInfo,
                segments,
                vehicleTable,
                vehicleCount: vehicleTable.rows.length,
                generatedAt: new Date().toISOString()
              })
              processedCount++
            }

          } catch (e) {
            console.error(`    ${prefix}车型 ${model.name} 失败: ${e.message}`)
          }

          // 车型间延迟
          await new Promise(r => setTimeout(r, 2000))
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
    console.log(`\n${'='.repeat(60)}`)
    console.log(`✓ 所有数据已保存到: ${path.relative(ROOT, OUT)}`)
    console.log(`  总计 ${COMPANIES.length} 家公司`)
    const total = result.companies.reduce((sum, c) => sum + c.processedCount, 0)
    console.log(`  总车型数: ${total}`)

  } finally {
    await browser.close()
  }
}

main().catch(err => {
  console.error('捕获错误:', err.message)
  console.error('堆栈:', err.stack)
  process.exit(1)
})
