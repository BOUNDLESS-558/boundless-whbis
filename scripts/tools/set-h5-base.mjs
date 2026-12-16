/**
 * 按部署目标切换 manifest.json 的 h5.router.base：
 *   - Vercel / 根域部署：base = "/"
 *   - GitHub Pages 项目子路径：base = "/boundless-whbis/"
 *
 * 用法：node scripts/tools/set-h5-base.mjs /             （根域）
 *       node scripts/tools/set-h5-base.mjs /boundless-whbis/  （子路径，默认恢复）
 *
 * 直接文本替换，保留 manifest.json 里的注释（uni-app 的 manifest 带 JSONC 注释，不能 JSON.parse）。
 */
// 导入 Node 文件系统模块
import fs from 'node:fs'
// 导入 Node 路径模块
import path from 'node:path'
// 导入 ESM 下的 __dirname 等价实现
import { fileURLToPath } from 'node:url'

// 当前脚本所在目录
const __dirname = path.dirname(fileURLToPath(import.meta.url))
// 目标文件：项目根下的 src/manifest.json（脚本在 scripts/tools/，需上溯两级）
const FILE = path.resolve(__dirname, '../../src/manifest.json')
// 目标 base（命令第二个参数，缺省为 GitHub Pages 子路径）
const target = (process.argv[2] || '/boundless-whbis/').trim()

// 读取 manifest 原文
const src = fs.readFileSync(FILE, 'utf8')
// 仅替换 "base" 字段的值，保留其余文本与注释
const out = src.replace(/("base"\s*:\s*)"[^"]*"/, `$1"${target}"`)
// 内容未变化说明已是目标值或未匹配到
if (out === src) {
  // 提示未改动
  console.log(`base 已是 ${target} 或替换失败，未改动`)
} else {
  // 写回文件
  fs.writeFileSync(FILE, out, 'utf8')
  // 提示替换成功
  console.log(`√ h5.router.base → ${target}`)
}
