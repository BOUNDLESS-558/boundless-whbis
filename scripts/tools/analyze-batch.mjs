/**
 * 分析 bus-number-map.json 的 batch 分布
 * 用法：node scripts/tools/analyze-batch.mjs
 */

import fs from 'node:fs'
import path from 'node:path'

const ROOT = 'D:\\Development\\Workspaces\\boundless-whbis'

console.log('分析 bus-number-map.json ...')
const mapFile = path.resolve(ROOT, 'src/static/data/bus-number-map.json')
const raw = fs.readFileSync(mapFile, 'utf8')
const data = JSON.parse(raw)

// 统计 batch 值分布
const batchCounts = {}
let total = 0

for (const [key, entry] of Object.entries(data.byFull)) {
  if (Object.prototype.hasOwnProperty.call(data.byFull, key)) {
    const batch = entry.batch
    if (!batchCounts[batch]) batchCounts[batch] = 0
    batchCounts[batch]++
    total++
  }
}

// 按 batch 降序排序
const sorted = Object.entries(batchCounts).sort((a, b) => b[1] - a[1] || b[0] - a[0])

console.log('\n=== batch 分布 ===')
for (const [batch, count] of sorted) {
  console.log(`batch ${batch}: ${count} 条`)
}

// 尝试推断年份：通常 batch 值就是年份的后两位，或者 batch 在 0-25 之间
// 假设 2017 年对应 batch 17
const threshold = 17
console.log(`\n>>> 清理 threshold：batch <= ${threshold} (20${threshold}年前) ===`)

let cleanable = 0
const removedKeys = []

for (const [key, entry] of Object.entries(data.byFull)) {
  if (batchCounts[entry.batch] && entry.batch <= threshold) {
    cleanable++
    removedKeys.push(key)
  }
}

console.log(`可清理 ${cleanable} 条 (占 ${(cleanable/total*100).toFixed(2)}%)`)

// 显示批量的？batch 值
const uniqueBatchesToClean = [...new Set(removedKeys.map(k => data.byFull[k].batch))].sort((a,b) => a - b)
console.log(`涉及 batch: ${uniqueBatchesToClean.join(', ')}`)
