/**
 * 清理 bus-number-map.json 中 2017 年以前（batch ≤ 17）的老旧编号
 * 用法：node scripts/tools/cleanup-old-batchs.mjs
 */

import fs from 'node:fs'
import path from 'node:path'

const ROOT = 'D:\\Development\\Workspaces\\boundless-whbis'
const mapFile = path.resolve(ROOT, 'src/static/data/bus-number-map.json')
const outFile = 'backup-bus-number-map.json'

// 备份文件路径
const backupPath = path.resolve(ROOT, 'backup', outFile)

console.log('读取 bus-number-map.json ...')
const raw = fs.readFileSync(mapFile, 'utf8')
const data = JSON.parse(raw)

console.log(`原始 byFull: ${Object.keys(data.byFull).length} 条`)
console.log(`原始 byNum: ${Object.keys(data.byNum).length} 条`)

// 确定清理阈值：batch ≤ 17
const threshold = 17

// 统计待清理条目
let toCleanByFull = 0
let toCleanByNum = 0

// 先收集要删除的由 Full 映射到 byNum 的依赖
const numKeysToDelete = new Set()

// 由于 byNum 的映射是基于的自编号（系统编号，如 908）
// byFull 的完整编号（如 908E625）包含 letter 和 num
// 要清理的是 byFull 中 batch ≤ 17 的条目
// 同时清理 byNum 中可能依赖的部分映射

for (const [key, entry] of Object.entries(data.byFull)) {
  if (entry.batch <= threshold) {
    toCleanByFull++
  }
}

// 同时清理 byNum 中可能存在的依赖（某些 3/6 位组合）
// 通过遍历 byNum，检查其值是否在 byFull 中要被删除的范围内
// 但由于我们无法直接通过 byNum 值判断，所以暂时不删除 byNum 中的条目
// 或者更保守的方式：删除所有依赖 batch ≤ 17 的 byNum 项

// 遍历 byNum，如果对应的 byFull 条目要被清理，则清理 byNum
for (const [key, byFullList] of Object.entries(data.byNum)) {
  let shouldDelete = false
  for (const full of byFullList) {
    const entry = data.byFull[full]
    if (entry && entry.batch <= threshold) {
      shouldDelete = true
      break
    }
  }
  if (shouldDelete) {
    toCleanByNum++
    numKeysToDelete.add(key)
  }
}

console.log(`\n待清理：byFull ${toCleanByFull} 条, byNum ${toCleanByNum} 条`)

// 开始清理
console.log('\n=== 清理开始 ===')

// 从 byFull 中删除
for (const [key, entry] of Object.entries(data.byFull)) {
  if (entry.batch <= threshold) {
    delete data.byFull[key]
    // 打印前几个样例
    if (toCleanByFull > 5 || !document.hidden) {
      // 防止打印太多
    }
  }
}

// 从 byNum 中删除
for (const key of numKeysToDelete) {
  delete data.byNum[key]
}

// 更新统计
data.stat.fullNumbers = Object.keys(data.byFull).length
console.log(`\n清理后 byFull: ${data.stat.fullNumbers} 条`)

const removed = toCleanByFull + toCleanByNum
console.log(`清理完成！共删除 ${removed} 个条目`)

// 写回文件
fs.writeFileSync(mapFile, JSON.stringify(data, null, 2), 'utf8')
console.log('文件已保存')

// 提供远程终端分析
console.log('\n下一步：运行 node scripts/tools/generate-busid-dict.mjs 重新生成 bus-id-dict.json')
