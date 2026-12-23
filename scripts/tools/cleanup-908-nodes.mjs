/**
 * 清理 bus-number-map.json 中 908 相关的老旧编号
 * 用法：node scripts/tools/cleanup-908-nodes.mjs
 */

import fs from 'node:fs'
import path from 'node:path'

// 项目根目录（硬编码，避免路径解析问题）
const ROOT = 'D:\\Development\\Workspaces\\boundless-whbis'

console.log('读取 bus-number-map.json ...')
const mapFile = path.resolve(ROOT, 'src/static/data/bus-number-map.json')
const raw = fs.readFileSync(mapFile, 'utf8')
const data = JSON.parse(raw)

console.log(`原始 byFull: ${Object.keys(data.byFull).length} 条`)
console.log(`原始 byNum: ${Object.keys(data.byNum).length} 条`)

// 要删除的 byFull 键列表
const toRemoveFull = [
  '908E625', '908E626', '908E627', '908E628', '908E629',
  '908E630', '908E631', '908E632', '908E633', '908E634',
  '908E622', '908E623', '908E624', '908E635' // 如有冗余一并清理
]

// 要删除的 byNum 键列表
const toRemoveNum = ['908', '908625', '908626', '908627', '908628', '908629', '908630', '908631', '908632', '908633', '908634']

// 从 byFull 中删除
for (const key of toRemoveFull) {
  if (data.byFull[key]) {
    delete data.byFull[key]
    console.log(`- 删除 byFull[${key}]`)
  }
}

// 从 byNum 中删除（按数字排序，保留 908 这样的）
for (const key of toRemoveNum) {
  if (data.byNum[key]) {
    delete data.byNum[key]
    console.log(`- 删除 byNum[${key}]`)
  }
}

// 更新统计
data.stat = data.stat || {}
data.stat.fullNumbers = Object.keys(data.byFull).length
console.log(`\n更新 byFull: ${data.stat.fullNumbers} 条`)

// 重写文件，保持 JSON 格式
const outFile = mapFile
fs.writeFileSync(outFile, JSON.stringify(data, null, 2), 'utf8')
console.log(`\n✅ 完成：已清理 ${toRemoveFull.length + toRemoveNum.length} 个条目，文件已保存`)
