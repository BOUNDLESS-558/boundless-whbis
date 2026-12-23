/**
 * 多公司车辆数据抓取器（buspedia.top）
 * 目标：武汉公交集团/17+、协力公交/全部、木兰公交/全部、蔡城公交/全部、新洲公交/全部、尧康公交/全部
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..', '..')
const CACHE_DIR = path.join(ROOT, '.cache', 'buspedia-data')
const OUT = path.join(ROOT, '.cache', 'buspedia-data', 'multi-company-data.json')

// 公司配置：公司 ID / 标签 / 抓取年份下限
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

// 创建缓存目录
fs.mkdirSync(CACHE_DIR, { recursive: true })

// 读取登录态
const BP_STATE = path.join(ROOT, '.cache/state', 'buspedia-state.json')
if (!fs.existsSync(BP_STATE)) {
  console.error('✗ 未找到登录态文件')
  process.exit(1)
}

console.log('✓ 登录态就绪')

// 使用 Playwright（通过 loadPlaywright 动态加载）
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

// 主抓取逻辑
async function main() {
  const pw = await loadPlaywright()
  const { chromium } = pw

  console.log('启动浏览器...')
  const browser = await chromium.launch({ headless: true })

  const state = {
    updated: new Date().toISOString(),
    companies: []
  }

  try {
    for (const comp of COMPANIES) {
      console.log(`\n正在抓取 ${comp.label} (${comp.id})...`)

      // 创建新上下文，使用登录态
      const ctx = await browser.newContext()
      try {
        await ctx.addCookies([
          { name: 'busdaz-client-id', value: 'b9df2b87-c6ce-48b3-9b85-afb88366e2d1', domain: 'buspedia.top', path: '/' }
        ])

        const page = await ctx.newPage()
        await page.goto(`${BASE}/comp/${comp.id}`, { waitUntil: 'domcontentloaded', timeout: 30000 })

        // 等待页面加载完成
        await page.waitForTimeout(3000)

        // 提取车型列表
        const companyModels = await page.evaluate(() => {
          const models = []
          for (const card of document.querySelectorAll('a[href^="/model/"]')) {
            const id = card.getAttribute('href').split('/').pop()
            const name = card.querySelector('h3')?.textContent.trim() || card.querySelector('.card-title')?.textContent.trim() || ''
            const details = Array.from(card.querySelectorAll('p, li, small')).map(e => e.textContent.trim()).join('  ')
            if (id && name) {
              models.push({ id, name, details })
            }
          }
          return models
        })

        console.log(`  找到 ${companyModels.length} 个车型`)

        // 抓取每个车型的详细车辆信息
        const vehicles = []
        const yearMin = comp.yearMin ?? 0

        for (let i = 0; i < companyModels.length; i++) {
          const m = companyModels[i]
          console.log(`  抓取 ${m.name} ...`)

          try {
            const vehicleDetail = await page.evaluate((modelId) => {
              return new Promise((resolve) => {
                // 访问该车队的页面
                window.location.href = `/comp/${modelId.replace('model_', '')}/fleet`
              })
            }, '/model/' + m.id)

            // 如果直接 evaluate 无法获取车队数据，需要导航到新页面
            await page.goto(`${BASE}/comp/${m.id}/fleet`, { waitUntil: 'domcontentloaded', timeout: 30000 })
            await page.waitForTimeout(2000)

            // 提取编号段和车辆列表
            const result = await page.evaluate(() => {
              const segments = []
              const vehicles = []

              // 提取编号段（.data-cell）
              for (const cell of document.querySelectorAll('.data-cell')) {
                const text = cell.textContent.trim()
                if (text && /\d+[A-Z]?\d*\s*[~,]/.test(text) && /\d{3,}/.test(text)) {
                  segments.push(text)
                }
              }

              // 提取车辆表格数据（如果有）
              for (const row of document.querySelectorAll('table tr')) {
                const cols = Array.from(row.querySelectorAll('td, th')).map(c => c.textContent.trim())
                if (cols.length >= 3) {
                  vehicles.push(cols)
                }
              }

              return { segments: segments.join('\n'), vehicles }
            })

            if (result.segments) {
              vehicles.push({
                modelId: m.id,
                modelName: m.name,
                modelDetails: m.details,
                segments: result.segments,
                vehicleTable: result.vehicles
              })
            }
          } catch (e) {
            console.error(`    抓取失败: ${e.message}`)
          }

          // 延迟避免限流
          await new Promise(r => setTimeout(r, 1000))
        }

        state.companies.push({
          id: comp.id,
          label: comp.label,
          yearMin: comp.yearMin,
          modelsCount: companyModels.length,
          vehicles: vehicles
        })

      } finally {
        await ctx.close()
      }
    }

    // 保存数据
    fs.writeFileSync(OUT, JSON.stringify(state, null, 2), 'utf8')
    console.log(`\n✓ 数据已保存到: ${path.relative(ROOT, OUT)}`)
    console.log(`  共 ${COMPANIES.length} 家公司`)
    console.log(`  总车型数: ${state.companies.reduce((sum, c) => sum + c.modelsCount, 0)}`)

  } finally {
    await browser.close()
  }
}

main().catch(console.error)
