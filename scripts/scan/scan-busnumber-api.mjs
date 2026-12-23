/**
 * 车辆完整自编号采集（buspedia.top API 直接调用）
 * 源文件存在登录态，通过 Cookie + Authorization 直接调用 API
 *
 * 用法：
 *   $env:EDGE_PATH="Edge path"; node scripts/scan/scan-busnumber-api.mjs
 *
 * 环境变量：
 *   BP_USER / BP_PASS - 仅用于测试（实际不需要）
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..', '..')
const BP_STATE = path.join(ROOT, '.cache/state', 'buspedia-state.json')
const OUT = path.resolve(ROOT, 'src/static/data/bus-number-map.json')

console.log('读取登录态...')

if (!fs.existsSync(BP_STATE)) {
  console.error('✗ 未找到登录态文件:', BP_STATE)
  process.exit(1)
}

const state = JSON.parse(fs.readFileSync(BP_STATE, 'utf8'))

// 解析 auth token
const origin = state.origins.find(o => o.origin.includes('buspedia'))
const auth = JSON.parse(origin.localStorage.find(x => x.name === 'auth').value)
const token = auth.token

// 提取关键 cookie
const clientId = state.cookies.find(c => c.name === 'busdaz-client-id')?.value || ''

console.log('Token 样式:', token.substring(0, 30) + '...')
console.log('Client ID:', clientId)

// API 基础
const BASE = 'https://api.buspedia.top'

// 构造 Cookie 头
const cookieHeader = `busdaz-client-id=${clientId}; ${state.cookies.map(c => `${c.name}=${c.value}`).join('; ')}`

// 获取车型列表
console.log('获取车型列表...')
try {
  const resp = await fetch(`${BASE}/comp/ze3io/fleet`, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Cookie': cookieHeader,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'application/json',
      'Referer': 'https://buspedia.top/comp/ze3io'
    }
  })
  if (!resp.ok) {
    console.error('✗ 获取车型列表失败:', resp.status, resp.statusText)
    process.exit(1)
  }
  const data = await resp.json()
  console.log('车型列表:', data.length, '个')

  // 开始抓取车队数据
  const allSegments = []
  for (const m of data) {
    const modelId = m.id
    const modelName = m.model
    console.log(`  抓取车型 ${modelName} (ID: ${modelId})...`)

    try {
      const fleetResp = await fetch(`${BASE}/fleet/ze3io${modelId}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Cookie': cookieHeader,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/json',
          'Referer': 'https://buspedia.top/comp/ze3io'
        }
      })

      if (!fleetResp.ok) {
        console.error(`    跳过: ${fleetResp.status}`)
        continue
      }

      const fleetData = await fleetResp.json()

      // 提取编号段
      const segments = []
      for (const batch of fleetData.batches || []) {
        for (const batchLine of batch.lines || []) {
          // 循环 batchLine.segments 数组
          for (const seg of (batchLine.segments || [])) {
            // 从 segment 中提取编号范围文本
            const text = seg.text?.replace('\n', ' ')
            if (text) {
              segments.push(text)
            }
          }
        }
      }

      // 仅当有编号段时记录
      if (segments.length > 0) {
        allSegments.push({
          id: modelId,
          model: modelName,
          segments: segments.join('\n')
        })
      }
    } catch (e) {
      console.error(`    错误: ${e.message}`)
    }

    // 延时分隔
    await new Promise(r => setTimeout(r, 2000))
  }

  // 构建映射表
  const byFull = {}
  const byNum = {}
  let segLines = 0

  for (const r of allSegments) {
    for (const line of (r.segments || '').split('\n')) {
      if (!line.trim()) continue
      segLines++
      const m = line.trim().match(/^(\d)(\d{1,2})?([A-Z])?(.+)$/)
      if (!m) continue
      const company = Number(m[1])
      const batch = Number(m[2] || 0)
      const letter = m[3] || ''
      const body = m[4]
      for (const part of body.split(',')) {
        const p = part.trim()
        const rg = p.match(/^(\d+)~(\d+)$/)
        if (rg) {
          const a = Number(rg[1]), b = Number(rg[2])
          const width = rg[1].length
          for (let n = a; n <= b; n++) {
            const s = String(n).padStart(width, '0')
            const full = `${company}${m[2] || ''}${letter}${s}`
            byFull[full] = { company, batch, letter, num: s, model: r.model, modelId: r.id }
            const keys = new Set([`${company}${s}`, `${company}${String(Number(s))}`])
            for (const key of keys) {
              const arr = byNum[key] ||= []
              if (arr.includes(full)) continue
              arr.push(full)
              arr.sort((a, b) => (byFull[b]?.batch || 0) - (byFull[a]?.batch || 0))
            }
          }
        } else if (/^\d+$/.test(p)) {
          const full = `${company}${m[2] || ''}${letter}${p}`
          byFull[full] = { company, batch, letter, num: p, model: r.model, modelId: r.id }
          const keys = new Set([`${company}${p}`, `${company}${String(Number(p))}`])
          for (const key of keys) {
            const arr = byNum[key] ||= []
            if (arr.includes(full)) continue
            arr.push(full)
            arr.sort((a, b) => (byFull[b]?.batch || 0) - (byFull[a]?.batch || 0))
          }
        }
      }
    }
  }

  const out = {
    updated: new Date().toISOString(),
    source: 'buspedia.top/API direct call',
    stat: { models: allSegments.length, segmentLines: segLines, fullNumbers: Object.keys(byFull).length },
    byFull,
    byNum
  }

  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n', 'utf8')
  console.log(`\n完成：${out.stat.models} 车型 / ${out.stat.fullNumbers} 个完整编号 / ${out.stat.segmentLines} 行编号段 -> ${path.relative(ROOT, OUT)}`)
} catch (e) {
  console.error('捕获错误:', e)
  process.exit(1)
}
