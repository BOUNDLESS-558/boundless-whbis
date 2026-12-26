#!/usr/bin/env node
// 扫描项目内功能可能重复、可以合并的脚本，生成候选合并清单。
// 用法：node scripts/tools/analyze-merge-candidates.mjs [项目根目录]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(HERE, '..', '..')
const OUT_REPORT = path.join(ROOT, 'scripts', 'tools', 'merge-candidates-report.md')

const SKIP_DIRS = new Set(['node_modules', '.git', 'unpackage', 'dist', '.hbuilderx', '.vscode', '.idea', 'android-app', '.gradle'])
const EXTS = new Set(['.mjs', '.js', '.cjs', '.ts', '.vue', '.ps1', '.bat', '.cmd', '.sh'])
const MAX_BYTES = 600 * 1024
const SIM_THRESHOLD = 0.3

const files = []
;(function walk(dir) {
  let entries
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const e of entries) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p); continue }
    if (!e.isFile()) continue
    if (!EXTS.has(path.extname(e.name).toLowerCase())) continue
    try {
      const st = fs.statSync(p)
      if (st.size > 0 && st.size <= MAX_BYTES) files.push(p)
    } catch {}
  }
})(ROOT)

const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/')

function signature(text) {
  const lines = []
  for (const raw of text.split(/\r?\n/)) {
    const t = raw.trim()
    if (!t) continue
    if (t.startsWith('//') || t.startsWith('/*') || t.startsWith('*') || t.startsWith('#')) continue
    lines.push(t)
  }
  return new Set(lines)
}

const info = new Map()
for (const f of files) {
  let text
  try { text = fs.readFileSync(f, 'utf8') } catch { continue }
  const set = signature(text)
  if (set.size < 8) continue
  const imports = new Set()
  for (const m of text.matchAll(/(?:import[^'"`]*from\s*|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g)) {
    const spec = m[1]
    if (!spec.startsWith('.')) continue
    let target = path.resolve(path.dirname(f), spec)
    if (!fs.existsSync(target)) {
      for (const ext of ['.mjs', '.js', '.ts', '.vue', '.cjs']) {
        if (fs.existsSync(target + ext)) { target += ext; break }
      }
    }
    if (fs.existsSync(target)) imports.add(rel(target))
  }
  info.set(rel(f), { size: set.size, lineCount: text.split(/\r?\n/).length, set, imports })
}

function jaccard(a, b) {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a]
  let inter = 0
  for (const x of small) if (large.has(x)) inter++
  const union = a.size + b.size - inter
  return union ? inter / union : 0
}

const names = [...info.keys()]
const pairs = []
for (let i = 0; i < names.length; i++) {
  for (let j = i + 1; j < names.length; j++) {
    const a = info.get(names[i])
    const b = info.get(names[j])
    if (Math.min(a.size, b.size) / Math.max(a.size, b.size) < 0.35) continue
    const sim = jaccard(a.set, b.set)
    if (sim >= SIM_THRESHOLD) pairs.push({ a: names[i], b: names[j], sim })
  }
}
pairs.sort((x, y) => y.sim - x.sim)

const parent = new Map(names.map((n) => [n, n]))
const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x) } return x }
const union = (x, y) => { const rx = find(x); const ry = find(y); if (rx !== ry) parent.set(rx, ry) }
for (const p of pairs) union(p.a, p.b)

const groups = new Map()
for (const n of names) {
  const r = find(n)
  if (!groups.has(r)) groups.set(r, [])
  groups.get(r).push(n)
}
const clusters = [...groups.values()].filter((g) => g.length > 1)
clusters.sort((x, y) => y.length - x.length)

const STAMP = /[-_.](amap|live|net|foreign|newbus|new|old|api|v\d+)$/i
function stemFamily(file) {
  const base = path.basename(file, path.extname(file))
  return base.replace(STAMP, '').toLowerCase()
}
const byStem = new Map()
for (const n of names) {
  const k = stemFamily(n)
  if (!byStem.has(k)) byStem.set(k, [])
  byStem.get(k).push(n)
}
const nameFamilies = [...byStem.entries()].filter(([, v]) => v.length > 1)

const importers = new Map()
for (const [n, v] of info) {
  for (const t of v.imports) {
    if (!importers.has(t)) importers.set(t, [])
    importers.get(t).push(n)
  }
}
const sharedHelpers = [...importers.entries()].filter(([, v]) => v.length > 1)

let pkgScripts = {}
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  pkgScripts = pkg.scripts || {}
} catch {}
const refsByFile = new Map()
for (const [key, cmd] of Object.entries(pkgScripts)) {
  for (const m of String(cmd).matchAll(/scripts\/[\w./-]+\.(?:mjs|js|cjs|ts)/g)) {
    if (!refsByFile.has(m[0])) refsByFile.set(m[0], [])
    refsByFile.get(m[0]).push(key)
  }
}

const lines = []
lines.push('# 可合并脚本候选报告')
lines.push('')
lines.push(`扫描根目录：\`${ROOT}\``)
lines.push(`参与分析的文件数：${names.length}（跳过依赖/构建产物目录和空文件、超小文件）`)
lines.push(`相似度阈值：Jaccard >= ${SIM_THRESHOLD}`)
lines.push('')
lines.push('## 一、内容高度相似的文件组（优先合并候选）')
lines.push('')
if (!clusters.length) lines.push('（没有超过阈值的相似文件组）')
clusters.forEach((g, i) => {
  g.sort((x, y) => info.get(y).size - info.get(x).size)
  const canonical = g[0]
  lines.push(`### 组 ${i + 1}：建议保留 \`${canonical}\`，合并其余 ${g.length - 1} 个`)
  lines.push('')
  for (const n of g) {
    const jobs = (refsByFile.get(n) || []).join(', ') || '-'
    lines.push(`- \`${n}\` ｜ ${info.get(n).lineCount} 行 ｜ package.json 引用：${jobs}`)
  }
  lines.push('')
  lines.push('组内相似度：')
  for (const p of pairs.filter((p) => g.includes(p.a) && g.includes(p.b))) {
    lines.push(`- \`${p.a}\` ↔ \`${p.b}\`：${(p.sim * 100).toFixed(0)}%`)
  }
  lines.push('')
})
lines.push('## 二、文件名同族（同一功能的不同变体，人工确认是否合并）')
lines.push('')
if (!nameFamilies.length) lines.push('（无）')
for (const [k, v] of nameFamilies) {
  lines.push(`- 族 \`${k}\`：${v.map((x) => `\`${x}\``).join('、')}`)
}
lines.push('')
lines.push('## 三、被多个脚本共用的辅助模块（保留，不要当重复文件合并）')
lines.push('')
if (!sharedHelpers.length) lines.push('（无）')
for (const [h, users] of sharedHelpers.sort((a, b) => b[1].length - a[1].length)) {
  lines.push(`- \`${h}\` ← 被 ${users.length} 处引用：${users.map((u) => `\`${u}\``).join('、')}`)
}
lines.push('')
lines.push('## 四、全部参与分析的脚本文件')
lines.push('')
for (const n of names.sort()) lines.push(`- \`${n}\` ｜ ${info.get(n).lineCount} 行`)
lines.push('')

fs.writeFileSync(OUT_REPORT, lines.join('\n'), 'utf8')
console.log('report: ' + OUT_REPORT)
console.log('files analyzed: ' + names.length)
console.log('similar groups: ' + clusters.length)
for (const g of clusters) console.log('  - ' + g.join(' | '))
