/**
 * Buspedia API 请求示例（尝试直接获取数据）
 * 使用无效的登录态测试 API 端点
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const BP_STATE = path.join(ROOT, '.cache/state', 'buspedia-state.json')

if (!fs.existsSync(BP_STATE)) {
  console.error('✗ 未找到登录态文件:', BP_STATE)
  process.exit(1)
}

const authCache = JSON.parse(fs.readFileSync(BP_STATE, 'utf8'))
const cookies = authCache.cookies.filter(c => c.domain.includes('buspedia'))

console.log('□ 尝试测试 API 端点...')

// 可能的 API 端点
const endpoints = [
  'https://api.buspedia.top/comp/ze3io/models',
  'https://api.buspedia.top/companies/ze3io/models',
  'https://api.buspedia.top/comp/ze3io/vehicles',
  'https://api.buspedia.top/comp/ze3io/fleets',
  'https://api.buspedia.top/models?company_id=ze3io',
  'https://api.buspedia.top/comp/ze3io'
]

// 请求选项
async function testEndpoint(url, idx) {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'Cookie': cookies.map(c => `${c.name}=${c.value}`).join('; '),
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'application/json',
      'Referer': 'https://buspedia.top/comp/ze3io'
    }
  })
  const status = res.status
  const text = await res.text()

  console.log(`[${idx}] ${url} -> ${status}`)
  if (status === 200 || status === 304) {
    // 尝试解析 JSON
    try {
      const json = JSON.parse(text)
      console.log('   数据预览:', JSON.stringify(json).slice(0, 200))
    } catch {}
  }

  if (status >= 400) await new Promise(r => setTimeout(r, 2000))
}

// 测试所有端点
(async () => {
  for (let i = 0; i < endpoints.length; i++) {
    await testEndpoint(endpoints[i], i)
  }

  console.log('\n\n□ 尝试直接访问公司页面 HTML:')
  // 测试公司页面
  const htmlRes = await fetch('https://buspedia.top/comp/ze3io', {
    headers: {
      'Cookie': cookies.map(c => `${c.name}=${c.value}`).join('; '),
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html'
    }
  })
  const html = await htmlRes.text()
  console.log('HTML 长度:', html.length)
  console.log('URL 是否改变:', htmlRes.url)
  // 尝试提取车型名称
  const cands = html.matchAll(/name="([^"]+)"/g)
  for (const m of cands) {
    if (m[1].match(/^[0-9A-Z][a-zA-Z0-9-]*$/)) {
      console.log('车型名称:', m[1])
    }
  }
})().catch(console.error)
