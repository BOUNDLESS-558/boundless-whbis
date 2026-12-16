/**
 * 对比 src/utils 下同名 .js/.ts 文件的语义等价性（仅保留 .ts 的候选）。
 *
 * 用法：node scripts/tools/compare-js-ts.mjs
 *
 * 对比策略：不用压缩比对（esbuild 两次压缩的临时变量名会随机不同，误报差异），
 *          而是「不压缩 + 剥注释/uni 守卫/export 模板」后逐字节比对。
 *
 * 输出：
 *   - IDENTICAL：语义等价，.js 可以安全删除
 *   - DIFFERS：列出首个差异位置，需人工判定
 *   - SKIP：只有一方存在或两者都不存在
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'

// 项目根目录（脚本在 scripts/tools/，需上溯两级到仓库根）
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const UTILS = path.join(ROOT, 'src', 'utils')

// uni 条件编译守卫：uni-app 编译时按平台剔除，Node 看不到
const UNI_RE = /^\s*#\s*(?:ifn?def|endif)\s+[A-Z_]+\s*$/gm
// 注释（单行 / 多行）
const COMMENT_RE = /(?:\/\/.*|\/\*[\s\S]*?\*\/)/g
// 行尾空白
const TRAILING_RE = /[ \t]+$/gm

// 把 .js 的「顶层导出」与 .ts 的「末尾 export 模板」统一成裸声明，
// 这样「同一套逻辑」不会因为导出写法不同而被误判为语义差异。
//   export function f() {}   → function f() {}
//   export const X = 1       → const X = 1
//   export default COMPANIES → COMPANIES          （表达式语句，语义无害）
//   export { A, B }          → 整行删除
//   var stdin_default = X;   → 整行删除（esbuild 插的占位）
function normalizeExports(s) {
  return s
    .replace(/^export function /gm, 'function ')
    .replace(/^export const /gm, 'const ')
    .replace(/^export default \w+\s*;?\s*$/gm, '')
    .replace(/^[ \t]*export\s*\{[\s\S]*?\};?[ \t]*\n?/gm, '')
    .replace(/^var\s+\w+\s*=\s*\w+;\s*$/gm, '')
}

function strip(path) {
  let s = fs.readFileSync(path, 'utf8')
  return normalizeExports(s
    .replace(UNI_RE, '')
    .replace(COMMENT_RE, '')
    .replace(TRAILING_RE, ''))
}

// esbuild 对 .ts 做非压缩转换时会把「export default X」改写为
// 「var stdin_default = X;」再导出，这属于编译产物差异而非语义差异，
// 对比前统一剥掉。
function stripEsbuildVar(s) {
  return s.replace(/^var\s+\w+\s*=\s*\w+;\s*$/gm, '')
}

function normalize(path) {
  const src = strip(path)
  // 不压缩：只让 esbuild 做语法归一（去掉多余括号、标准化分号），保留原始标识符
  const out = transformSync(src, { loader: 'js', minify: false, legalComments: 'none' })
  return out.code
}

const all = fs.readdirSync(UTILS)
const jsOnly = all.filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3))
const tsOnly = new Set(all.filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3)))
const candidates = jsOnly.filter((n) => tsOnly.has(n))

let identical = 0
let differs = 0
for (const name of candidates.sort()) {
  const js = path.join(UTILS, name + '.js')
  const ts = path.join(UTILS, name + '.ts')
  let a, b
  try { a = normalize(js) } catch (e) { console.log(`  ${name}: .js 解析失败 ${e.message}`); continue }
  try { b = normalize(ts) } catch (e) { console.log(`  ${name}: .ts 解析失败 ${e.message}`); continue }
  const same = a === b
  if (same) identical++; else differs++
  const jsSize = fs.statSync(js).size
  const tsSize = fs.statSync(ts).size
  console.log(`${same ? 'IDENTICAL' : 'DIFFERS'}  ${name}  .js=${jsSize}B .ts=${tsSize}B`)
  if (!same) {
    const n = Math.min(a.length, b.length)
    let i = 0
    while (i < n && a[i] === b[i]) i++
    const ctx = 60
    console.log(`    首个差异 @${i}：\n      .js=${JSON.stringify(a.slice(Math.max(0, i - ctx), i + ctx))}\n      .ts=${JSON.stringify(b.slice(Math.max(0, i - ctx), i + ctx))}`)
  }
}

console.log(`\n候选 ${candidates.length} 个：IDENTICAL ${identical}，DIFFERS ${differs}`)
const skip = jsOnly.filter((n) => !tsOnly.has(n))
console.log(`只有 .js 无 .ts：${skip.length} 个 ${skip.join(', ') || '—'}`)
