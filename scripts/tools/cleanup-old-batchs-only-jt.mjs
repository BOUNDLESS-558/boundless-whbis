/**
 * 只清理公交集团（company=1）2017 年以前（batch ≤ 17）的老旧编号
 * 用法：node scripts/tools/cleanup-old-batchs-only-jt.mjs
 */

import fs from 'node:fs'
import path from 'node:path'

const ROOT = 'D:\\Development\\Workspaces\\boundless-whbis'
const mapFile = path.resolve(ROOT, 'src/static/data/bus-number-map.json')

console.log('读取 bus-number-map.json ...')
const raw = fs.readFileSync(mapFile, 'utf8')
const data = JSON.parse(raw)

console.log(`原始 byFull: ${Object.keys(data.byFull).length} 条`)
console.log(`原始 byNum: ${Object.keys(data.byNum).length} 条`)

// 确定清理阈值：batch ≤ 17
const threshold = 17
// 只清理公交集团（company = 1）
const companyFilter = 1

// 统计待清理条目
let toCleanByFull = 0
let toCleanByNum = 0

// 先收集要删除的 byFull 条目
const toRemoveFull = new Set()

for (const [key, entry] of Object.entries(data.byFull)) {
  if (entry.company === companyFilter && entry.batch <= threshold) {
    toRemoveFull.add(key)
    toCleanByFull++
  }
}

console.log(`\n待清理 byFull（仅 JT）: ${toCleanByFull} 条`)

// 从 byNum 中删除：检查其对应的 byFull 条目是否要被清理
const numKeysToDelete = new Set()

for (const [key, byFullList] of Object.entries(data.byNum)) {
  let shouldDelete = false
  for (const full of byFullList) {
    if (toRemoveFull.has(full)) {
      shouldDelete = true
      break
    }
  }
  if (shouldDelete) {
    toCleanByNum++
    numKeysToDelete.add(key)
  }
}

console.log(`待清理 byNum: ${toCleanByNum} 条`)

// 开始清理
console.log('\n=== 清理开始 ===')

// 从 byFull 中删除
for (const key of toRemoveFull) {
  delete data.byFull[key]
}

// 从 byNum 中删除
for (const key of numKeysToDelete) {
  delete data.byNum[key]
}

// 更新统计
data.stat.fullNumbers = Object.keys(data.byFull).length
console.log(`\n清理后 byFull: ${data.stat.fullNumbers} 条`)

const removed = toCleanByFull + toCleanByNum
console.log(`清理完成！共删除 ${removed} 个条目（仅公交集团）`)

// 写回文件
fs.writeFileSync(mapFile, JSON.stringify(data, null, 2), 'utf8')
console.log('文件已保存')

console.log('\n下一步：运行 node scripts/tools/generate-busid-dict.mjs 重新生成 bus-id-dict.json')
