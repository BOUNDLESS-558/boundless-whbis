import fs from 'node:fs'

// 读取可访问性快照文件
const snapshotPath = 'C:\\Users\\PC\\.codebuddy\\browser-logs\\snapshot-2026-12-23T10-21-19-573Z-s0sug9.log'
const content = fs.readFileSync(snapshotPath, 'utf-8')

// 解析 YAML 数组结构
const lines = content.split('\n')
const modelIds = []
const modelNames = []

for (let i = 0; i < lines.length; i++) {
  const line = lines[i]
  
  // 匹配：- role: link
  if (line.trim().startsWith('- role: link')) {
    // 提取下一行的 name
    const nextLine = lines[i + 1]
    const refLine = lines[i + 2]

    // name 行格式: "      name: ZK6135BEVGS1"
    const nameMatch = nextLine.match(/name:\s*(.+)$/)
    // ref 行格式: "      ref: e20"
    const refMatch = refLine.match(/ref:\s*(\w+)$/i)

    if (nameMatch && refMatch) {
      const name = nameMatch[1].trim()
      const ref = refMatch[1]

      // 车型名称通常以数字或大写字母开头，包含字母和数字
      if (/^[0-9A-Z][a-zA-Z0-9]*$/.test(name)) {
        modelIds.push(ref)
        modelNames.push(name)
      }
    }
  }
}

console.log(`\n从快照中提取到 ${modelNames.length} 个车型数据\n`)
for (const [i, name] of modelNames.entries()) {
  console.log(`${i + 1}. ${name} (id: ${modelIds[i]})`)
}

// 保存到文件
const outPath = 'd:/Development/Workspaces/boundless-whbis/.cache/buspedia-data/wuhan-transport-models.json'
const data = {
  companies: ['武汉公交集团'],
  models: modelNames.map((name, i) => ({
    id: modelIds[i],
    name: name,
    yearMin: 17
  })),
  origin: 'wuhan-transportation-snapshot',
  fetchedAt: new Date().toISOString()
}

fs.writeFileSync(outPath, JSON.stringify(data, null, 2))
console.log(`\n数据已保存到: ${outPath}`)
