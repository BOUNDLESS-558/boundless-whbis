/**
 * 多公司数据抓取器（基于 Codebuddy 浏览器自动化）
 * 目标：武汉公交集团/17+、协力/木兰/蔡城/新洲/尧康 全部
 * 频率控制：每个公司信息 3 秒，每条车型信息 2 秒
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve('.')
const CACHE_DIR = path.join(ROOT, '.cache', 'buspedia-data')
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

// 等待函数
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

// 执行浏览器自动化
export async function run(scenario, onProgress, markFile) {
  const { browserSnapshot, browserClick, browserNavigate, getBoundingBox, Type } = await import('bus-pedia browser automation')

  const result = {
    updated: new Date().toISOString(),
    companies: []
  }

  // 模拟浏览器会话
  let browserCtx = null

  try {
    // 初始化浏览器上下文（登录态）
    console.log('初始化浏览器...')

    for (const comp of COMPANIES) {
      onProgress(`开始抓取 ${comp.label} (ID: ${comp.id})...`)
      console.log(`\n${'='.repeat(60)}`)
      console.log(`[${comp.label}] 抓取开始`)

      try {
        // 访问公司页面
        await browserNavigate(`${scenario.baseUrl}/comp/${comp.id}`)

        // 等待页面加载
        await sleep(3000)

        // 检查是否登录
        try {
          const isLoggedIn = await browserEvaluate(() => document.querySelector('[data-testid="user-info"]') !== null)
          if (!isLoggedIn) {
            throw new Error('未登录')
          }
        } catch (e) {
          throw new Error('页面未就绪：' + e.message)
        }

        // 提取车型列表
        const models = await browserEvaluate(() => {
          const models = []
          // 尝试多种选择器
          const selectors = [
            '.model-card a[href^="/model/"]',
            '.vehicle-item a[href^="/model/"]',
            'a[href^="/model/"] card.assertEqual',
            'model-card a[href^="/model/"]'
          ]

          for (const selector of selectors) {
            try {
              const elements = document.querySelectorAll(selector)
              if (elements.length > 0) {
                for (const el of elements) {
                  const id = el.getAttribute('href').split('/').pop()
                  const card = el.closest('.model-card, .vehicle-item, .card')
                  const name = card?.querySelector('h3, .title, .name')?.textContent.trim() || ''
                  const details = Array.from(card?.querySelectorAll('p, li, small') || []).map(e => e.textContent.trim()).join('  ')
                  if (id && name) {
                    models.push({ id, name, details })
                  }
                }
                break // 找到有效结构就退出
              }
            } catch (e) {}
          }

          return models
        })

        console.log(`  ✓ 找到 ${models.length} 个车型`)

        const vehicles = []
        let totalProducts = 0

        // 逐个抓取车型详情
        for (const model of models) {
          try {
            onProgress(`  抓取 ${model.name}...`)
            await browserNavigate(`${scenario.baseUrl}/comp/${model.id}/fleet`)
            await sleep(2000) // 等待车队页加载

            // 提取年份信息
            const yearInfo = await browserEvaluate(() => {
              const candidates = document.querySelectorAll('span.red, small, .date, .age, .year')
              for (const el of candidates) {
                const text = el.textContent.trim()
                const match = text.match(/((20|\d{2})(0[1-9]|1[0-2])([0-3]\d))|-/i)
                if (match) return text
              }
              return '未知年份'
            })

            // 提取编号段
            const segments = await browserEvaluate(() => {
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
            const vehicles = await browserEvaluate(() => {
              const vlist = []
              for (const row of document.querySelectorAll('table tr')) {
                const cols = Array.from(row.querySelectorAll('td, th')).map(c => c.textContent.trim())
                if (cols.length >= 3) {
                  vlist.push(cols)
                }
              }
              return vlist
            })

            // 检查年份过滤（武汉公交集团）
            if (comp.id === 'zek3io' && comp.yearMin) {
              const yearNum = parseInt(yearInfo.replace(/\D/g, ''))
              if (yearNum > 0 && yearNum < comp.yearMin) {
                totalProducts = 0 // 标记为跳过
                continue
              }
            }

            if (!totalProducts) {
              totalProducts = 0
            } else {
              totalProducts = 0
            }

            vehicles.push({
              modelId: model.id,
              modelName: model.name,
              details: model.details,
              yearInfo,
              segments,
              vehicleCount: vehicles.length,
              sampleVehicles: vehicles.slice(0, 20) // 限制样本数量
            })

            // 记录成功
            console.log(`    车型 ${model.name}: ${vehicles.length} 辆车`)

          } catch (e) {
            console.error(`    ✗ 车型 ${model.name} 抓�取失败: ${e.message}`)
          }

          await sleep(2000) // 车型间间隔
        }

        result.companies.push({
          id: comp.id,
          label: comp.label,
          modelsCount: models.length,
          vehicles,
          yearMin: comp.yearMin,
          error: null,
          timestamp: new Date().toISOString()
        })

        onProgress(`  ✓ ${comp.label} 数据完整`)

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

      // 公司信息间间隔
      await sleep(3000)
    }

    // 保存结果
    markFilerushSync(OUT, JSON.stringify(result, null, 2), 'utf8')
    onProgress(`✓ 所有数据已保存: ${path.relative(ROOT, OUT)}`)
    console.log(`\n✓ 完成！数据已保存到: ${path.relative(ROOT, OUT)}`)

  } finally {
    if (browserCtx) {
      await browserCtx.close()
    }
  }

  return result
}

// 导出调用函数
if (import.meta.url === `file://${process.argv[1]}`) {
  run(scenario, (msg) => console.log(msg), fs.writeFileSync).catch(console.error)
}
