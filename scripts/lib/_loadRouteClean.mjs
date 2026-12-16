/**
 * 把 src/utils/routeClean.ts 的源码以 ESM 模块载入 Node。
 *
 * 项目 package.json 没有 "type": "module"，Node 会把 src/utils/*.ts 当 CJS 解析，
 * 直接 import 会报 "Cannot use import statement outside a module"。
 * routeClean.ts 是零依赖纯 ESM，所以用 data: URL 载入同一份源码 —— 离线生成器与
 * 运行时共用唯一真源，不复制第二套算法（改清洗规则只改一个文件）。
 */
// 导入 Node 文件系统模块
import fs from 'node:fs'

// 以相对当前脚本的路径读取清洗规则源码（.ts 与 .js 语义完全一致，仅保留 .ts 一份）
const src = fs.readFileSync(new URL('../../src/utils/routeClean.ts', import.meta.url), 'utf8')
// 把源码编码为 data: URL 后动态 import，绕过 CJS/ESM 判定
const mod = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'))
// 默认导出该模块的命名空间，供调用方按名取用
export default mod
