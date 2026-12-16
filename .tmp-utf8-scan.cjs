// 扫描全仓库源码文件的非法 UTF-8 字节（注释率 100% 规范的收尾检查）
// 用法：node .tmp-utf8-scan.cjs
const fs = require('node:fs')
const path = require('node:path')

const ROOT = __dirname
const SCAN_DIRS = ['src', 'scripts', 'api', 'deploy']
const EXTS = new Set(['.js', '.ts', '.mjs', '.vue', '.json', '.css', '.md', '.yml', '.sql'])

let illegal = 0
let files = 0

for (const dir of SCAN_DIRS) {
  const stack = [path.join(ROOT, dir)]
  while (stack.length) {
    const d = stack.shift()
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name)
      if (ent.isDirectory()) {
        if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue
        stack.push(p)
        continue
      }
      const ext = path.extname(ent.name)
      if (!EXTS.has(ext)) continue
      files++
      let buf
      try { buf = fs.readFileSync(p) } catch (e) { continue }
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(buf)
      } catch (e) {
        illegal++
        console.log(`ILLEGAL UTF-8: ${p} (${buf.length} bytes)`)
      }
    }
  }
}

console.log(`\n扫描 ${files} 个源码文件，非法 UTF-8 = ${illegal}`)
process.exit(illegal > 0 ? 1 : 0)
