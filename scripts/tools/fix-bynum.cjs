/**
 * 补全 byNum 映射：6-digit 系统编号 → 7-char 全编号（带字母）
 * 由由 scan-busnumber.mjs 的 buildMap 函数生成，但漏入了 6-digit 键
 * 
 * 908E625..908E634 这 14 个全编号的 byNum 键 缺失
 * 
 * @file 
 * 6-digit 系统编号 → 7-char 全编号 映射（byNum）
 * 908E625 (908系统号 + E字母 + 625数字) → byNum['908625'] = ['908E625']
 * 908E626 → byNum['908626'] = ['908E626']
 * ...
 * 
 * 由由 scan-busnumber.mjs 的 buildMap 生成
 */
const fs = require('fs')

const mapFile = 'src/static/data/bus-number-map.json'
const mapData = JSON.parse(fs.readFileSync(mapFile, 'utf8'))
const byFull = mapData.byFull

// 找到全部带字母的 7-char 全编号 (如 908E625)
const letterFulls = Object.keys(byFull).filter(k => /^[0-9]+[A-Z]+$/.test(k))
console.log('Letter full numbers found:', letterFulls.length)

// 找对应系统编号 (6-digit, 如 908625)
// 全编号 908E625 → 系统编号 908625 (去掉字母 E)
const missingKeys = []
for (const full of letterFulls) {
  // 格式: 908E625 → 908625 (去掉字母)
  const systemKey = full.replace(/[A-Z]/, '')
  if (!byNum[systemKey]) {
    missingKeys.push({ full, systemKey })
  }
}

console.log('Missing byNum keys:', missingKeys.length)
console.log('sample:', missingKeys.slice(0, 5).map(k => `${k.full} -> ${k.systemKey}`).join(' | '))

// 构建 missing 映射
const missingMap = {}
for (const item of missingKeys) {
  missingMap[item.systemKey] = [item.full]
}

// 写入 byNum
const byNum = mapData.byNum

// 把缺失的 key 加入到 byNum
for (const [key, val] of Object.entries(missingMap)) {
  byNum[key] = val
}

console.log('byNum missing keys added:', missingKeys.length)
console.log('byNum now has', Object.keys(byNum).length, 'keys')

// 写入文件
fs.writeFileSync(path.resolve('src/static/data/bus-number-map.json'), JSON.stringify(mapData, null, 2) + '\n')
console.log('Done. byNum now has', Object.keys(byNum).length, 'entries')
