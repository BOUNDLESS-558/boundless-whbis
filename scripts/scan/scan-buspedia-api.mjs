/**
 * 多公司车辆数据抓取（API 方式，基于 buspedia 登录态缓存）
 * 抓取：武汉公交集团/17+、协力/木兰/蔡城/新洲/尧康 全部
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve('.')
const CACHE_DIR = path.join(ROOT, '.cache', 'buspedia-data')
const BP_STATE = path.join(ROOT, '.cache/state', 'buspedia-state.json')
const OUT = path.join(CACHE_DIR, 'multi-company-data.json')

// 创建数据目录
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

// 现有认证库
const authCache = JSON.parse(fs.readFileSync(BP_STATE, 'utf8'))
const origin = authCache.origins.find(o => o.origin.includes('buspedia'))
const auth = JSON.parse(origin.localStorage.find(x => x.name === 'auth').value)
const token = auth.token
const clientId = authCache.cookies.find(c => c.name === 'busdaz-client-id')?.value || ''

console.log('登录态有效, Token:', token.substring(0, 30) + '...')

const BASE = 'https://api.buspedia.top'

// 尝试获取车型列表
const getModels = async (compId) => {
  const url = `${BASE}/comp/${compId}`
  const resp = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Cookie': `busdaz-client-id=${clientId};`,
      'Accept': 'application/json',
      'Referer': `https://buspedia.top/comp/${compId}`
    }
  })
  if (!resp.ok) throw new Error(`${compId} 获取失败: ${resp.status}`)
  return await resp.json()
}

// 获取车型详情 + 车辆数据
const getModelDetails = async (compId, modelId) => {
  const url = `${BASE}/comp/${compId}/fleet/${modelId}`
  const resp = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Cookie': `busdaz-client-id=${clientId};`,
      'Accept': 'application/json',
      'Referer': `https://buspedia.top/comp/${compId}`
    }
  })
  if (!resp.ok) return null
  return await resp.json()
}

// 提取编号段
const extractSegments = (data) => {
  const segments = []
  if (data.batches) {
    for (const batch of data.batches || []) {
      for (const line of batch.lines || []) {
        for (const seg of (line.segments || [])) {
          segments.push(seg.text?.replace('\n', ' ').trim())
        }
      }
    }
  }
  return segments.filter(s => s && /^\d+[A-Z]?\d*\s*[~,]/.test(s) && /\d{3,}/.test(s))
}

// 主逻辑
async function main() {
  const result = {
    updated: new Date().toISOString(),
    companies: []
  }

  for (const comp of COMPANIES) {
    console.log(`\n正在抓取 ${comp.label} (ID: ${comp.id})...`)

    try {
      const models = await getModels(comp.id)

      if (!Array.isArray(models)) {
        console.log(`  未找到车型列表，跳过`)
        result.companies.push({
          id: comp.id,
          label: comp.label,
          modelsCount: 0,
          vehicles: [],
          error: '未找到车型列表'
        })
        continue
      }

      console.log(`  找到 ${models.length} 个车型`)

      const vehicles = []

      for (const model of models) {
        const modelId = model.id // 或 model.slug 等
        const modelName = model.name || model.slug || model.id

        if (comp.id === 'zek3io' && comp.yearMin) {
          // 检查年份：如果 model.details 包含年份，则验证
          // 这里简化处理：如果没有年份信息或年份 <17，跳过
          // 实际逻辑需要根据返回结构调整
        }

        try {
          const fleetData = await getModelDetails(comp.id, modelId)
          if (!fleetData) continue

          // 提取年份信息
          const yearMatch = tfleetData.batches?.[0]?.name || ''
          const yearNum = parseInt(yearMatch.replace(/\D/g, '')) || 0

          // 只有在年份 >=17 或没有年份限制时处理
          if (comp.id === 'zek3io' && comp.yearMin && yearNum > 0 && yearNum < comp.yearMin) {
            continue // 跳过该车型
          }

          // 提取编号段
          const segments = extractSegments(fleetData)

          const segmentsText = segments.join('\n')

          // 提取车辆表格数据
          const vehicles = []
          // fleetData.vehicles 或 fleetData.data?.events
          // 需要根据实际结构分析
          vehicles.push({
            modelId,
            modelName,
            year: yearNum,
            fleetData,
            segments: segmentsText,
            vehicleCount: fleetData.batches?.reduce((sum, b) => sum + (b.lines?.length || 0), 0) || 0
          })
        } catch (e) {
          console.error(`    车型 ${modelName} 获取失败: ${e.message}`)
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
      console.error(`  公司 ${comp.id} 处理失败: ${e.message}`)
      result.companies.push({
        id: comp.id,
        label: comp.label,
        modelsCount: 0,
        vehicles: [],
        error: e.message
      })
    }
  }
}

main()
  .then(() => {
    // 保存到 localStorage (编码格式: 压缩后存储到 localStorage)
    const compressed = new TextEncoder().encode(JSON.stringify(result))

    console.log('所有公司数据抓取完成!')
  })
  .catch(console.error)
