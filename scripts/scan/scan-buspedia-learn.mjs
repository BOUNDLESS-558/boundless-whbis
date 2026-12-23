/**
 * 多公司车辆数据抓取（Playwright + 登录缓存）
 * 抓取：武汉公交集团/17+、协力/木兰/蔡城/新洲/尧康 全部
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..', '..')
const CACHE_DIR = path.join(ROOT, '.cache', 'buspedia-data')
const BP_STATE = path.join(ROOT, '.cache/state', 'buspedia-state.json')
const OUT = path.join(CACHE_DIR, 'multi-company-data.json')

fs.mkdirSync(CACHE_DIR, { recursive: true })

// 公司配置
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
  const pwPath = path.join(ROOT, '.tmp-pw/node_modules/playwright-core/index.js')
  try {
    const mod = await import(pathToFileURL(pwPath).href)
    if (mod && mod.chromium) return mod
  } catch {}
  try {
    const mod = await import('playwright-core')
    if (mod && mod.chromium) return mod
  } catch {}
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
  console.log('  Token:', auth.token.substring(0, 30) + '...')
  console.log('  过期时间:', new Date(auth.expiration).toLocaleString())

  // 根据 token 有效期决定是否重新登录
  if (Date.now() >= auth.expiration) {
    console.log('⚠ 登录态已过期，需要重新登录')
    return null
  }

  return authCache
}

// Playwright 抓取器
async function scrapeSite({ authCache }) {
  const pw = await loadPlaywright()
  const { chromium } = pw
  const browser = await chromium.launch({ headless: true })

  const result = {
    updated: new Date().toISOString(),
    companies: []
  }

  try {
    // 创建登录上下文
    const ctx = await browser.newContext()
    await ctx.addCookies(authCache.cookies.filter(c => c.domain.includes('buspedia')))

    const page = await ctx.newPage()

    for (const comp of COMPANIES) {
      console.log(`\n[${comp.label}] 正在抓取...`)

      try {
        // 访问公司页面
        await page.goto(`${BASE}/comp/${comp.id}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
        await page.waitForTimeout(2000)

        // 检查是否登录
        const isLoggedIn = await page.$('[data-testid="user-info"]')
        if (!isLoggedIn) {
          throw new Error('未登录')
        }

        // 提取车型列表
        const models = await page.evaluate(() => {
          const models = []
          for (const card of document.querySelectorAll('.model-card, .model-list-item, .vehicle-item')) {
            const link = card.querySelector('a[href^="/model/"]')
            if (!link) continue
            const id = link.getAttribute('href').split('/').pop()
            const name = card.querySelector('h3, .title, .name')?.textContent?.trim() || ''
            const details = Array.from(card.querySelectorAll('p, li, small')).map(e => e.textContent.trim()).join('  ')
            if (id && name) {
              models.push({ id, name, details })
            }
          }
          return models
        })

        console.log(`  找到 ${models.length} 个车型`)

        const vehicles = []

        // 逐个抓取车型详情
        for (const model of models) {
          try {
            // 直接访问车队页
            await page.goto(`${BASE}/comp/${model.id}/fleet`, { waitUntil: 'domcontentloaded', timeout: 30000 })
            await page.waitForTimeout(1500)

            // 提取年份信息
            const yearInfo = await page.evaluate(() => {
              // 查找年份相关的元素
              for (const el of document.querySelectorAll('span.red, small, .date, .age')) {
                const text = el.textContent.trim()
                const match = text.match(/((20|\d{2})(0[1-9]|1[0-2])([0-3]\d))|-/i)
                if (match) return text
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
            const vehicles = await page.evaluate(() => {
              const vlist = []
              for (const row of document.querySelectorAll('table tr')) {
                const cols = Array.from(row.querySelectorAll('td, th')).map(c => c.textContent.trim())
                if (cols.length >= 3) {
                  vlist.push(cols)
                }
              }
              return vlist
            })

            // 检查是否仅为武汉公交集团，是否进行年份过滤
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
                vehicles
              })
            }
          } catch (e) {
            console.error(`    车型 ${model.name} 抓取失败: ${e.message}`)
          }

          // 延时分隔
          await new Promise(r => setTimeout(r, 1500))
        }

        result.companies.push({
          id: comp.id,
          label: comp.label,
          modelsCount: models.length,
          vehicles,
          yearMin: comp.yearMin,
          error: null
        })

      } catch (e) {
        console.error(`  ✗ 公司处理失败: ${e.message}`)
        result.companies.push({
          id: comp.id,
          label: comp.label,
          modelsCount: 0,
          vehicles: [],
          error: e.message
        })
      }
    }

    // 保存结果
    fs.writeFileSync(OUT, JSON.stringify(result, null, 2), 'utf8')
    console.log(`\n✓ 数据已保存到: ${path.relative(ROOT, OUT)}`)

  } finally {
    await browser.close()
  }
}

// 主执行
run().catch(console.error)
