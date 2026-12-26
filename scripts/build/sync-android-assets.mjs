/**
 * 同步 Android 原生 App 数据资产
 *
 * 以 src/static/ 为唯一数据源，生成 Android 工程需要的数据资产到
 * android-app/app/src/main/assets/（生成物，已在 .gitignore 中排除）。
 *
 * 用法：
 *   node scripts/build/sync-android-assets.mjs            # 执行同步
 *   node scripts/build/sync-android-assets.mjs --dry-run  # 仅预览差异，不写文件
 *
 * 行为：
 *   - 文件级增量：内容 hash 相同则跳过
 *   - 源文件缺失或写入失败时以非零退出码退出
 */
// 导入 Node 文件系统模块
import fs from 'node:fs'
// 导入 Node 路径模块
import path from 'node:path'
// 导入 Node 加密模块（用于文件 hash）
import crypto from 'node:crypto'
// 导入 URL 转换工具（推导项目根目录）
import { fileURLToPath } from 'node:url'

// 当前脚本文件路径
const __filename = fileURLToPath(import.meta.url)
// 当前脚本所在目录
const __dirname = path.dirname(__filename)
// 项目根目录（scripts/build → 上两级）
const ROOT = path.resolve(__dirname, '..', '..')
// 数据资产唯一来源目录
const SRC = path.join(ROOT, 'src', 'static')
// Android 资产生成目录
const DEST = path.join(ROOT, 'android-app', 'app', 'src', 'main', 'assets')
// 是否为预览模式
const DRY_RUN = process.argv.includes('--dry-run')
// Android 需要同步的公司分片目录
const COMPANY_DIRS = ['jt', 'cc', 'ml', 'hq', 'xz', 'xl', 'yk', 'jc', 'ss']
// 线路索引等根级文件
const ROOT_FILES = ['lines.json', 'manifest.json', 'foreign-lines.json']

// 计算文件 sha256，用于增量判断
function hashFile(file) {
  // 读取文件内容
  const buf = fs.readFileSync(file)
  // 返回十六进制摘要
  return crypto.createHash('sha256').update(buf).digest('hex')
}

// 收集所有同步任务（from → to）
function collectJobs() {
  // 同步任务列表
  const jobs = []
  // 缺失的源文件列表
  const missing = []
  // 根级线路文件：src/static/lines/{lines,manifest,foreign-lines}.json → assets/lines/
  for (const name of ROOT_FILES) {
    // 源文件路径
    const from = path.join(SRC, 'lines', name)
    // 记录缺失源文件
    if (!fs.existsSync(from)) missing.push(from)
    // 加入同步任务（Android 侧 LineRepositoryImpl 以 assets/lines/lines.json 为索引路径）
    jobs.push({ from, to: path.join(DEST, 'lines', name) })
  }
  // 各公司分片目录：src/static/lines/<company>/*.json → assets/lines/<company>/*.json
  for (const dir of COMPANY_DIRS) {
    // 公司分片源目录
    const srcDir = path.join(SRC, 'lines', dir)
    // 目录不存在时记录缺失
    if (!fs.existsSync(srcDir)) {
      // 跳过不存在的公司目录（并非所有公司都有线路）
      continue
    }
    // 遍历公司目录内的文件
    for (const file of fs.readdirSync(srcDir)) {
      // 仅同步 JSON 分片
      if (!file.toLowerCase().endsWith('.json')) continue
      // 加入同步任务
      jobs.push({
        from: path.join(srcDir, file),
        to: path.join(DEST, 'lines', dir, file),
      })
    }
  }
  // 车辆编号还原字典：src/static/data/bus-id-dict.json → assets/data/bus-id-dict.json
  const dictFrom = path.join(SRC, 'data', 'bus-id-dict.json')
  // 检查字典是否存在
  if (!fs.existsSync(dictFrom)) missing.push(dictFrom)
  // 加入同步任务
  jobs.push({ from: dictFrom, to: path.join(DEST, 'data', 'bus-id-dict.json') })
  // 返回任务列表与缺失列表
  return { jobs, missing }
}

// 同步入口
function main() {
  // 收集任务
  const { jobs, missing } = collectJobs()
  // 源文件缺失直接失败
  if (missing.length > 0) {
    // 打印缺失项
    console.error(`缺少 ${missing.length} 个源资产：`)
    // 逐行打印绝对路径
    for (const m of missing) console.error('  - ' + path.relative(ROOT, m))
    // 非零退出码
    process.exit(1)
  }
  // 统计计数
  let copied = 0
  // 跳过的文件数
  let skipped = 0
  // 失败数
  let failed = 0
  // 逐任务处理
  for (const job of jobs) {
    // 目标文件已存在时比对 hash
    const same =
      fs.existsSync(job.to) && hashFile(job.from) === hashFile(job.to)
    // 内容相同则跳过
    if (same) {
      // 计数
      skipped++
      // 进入下一个任务
      continue
    }
    // 预览模式只打印差异
    if (DRY_RUN) {
      // 打印将同步的文件
      console.log('  [dry-run] 需要同步: ' + path.relative(ROOT, job.to))
      // 计入待同步数
      copied++
      // 进入下一个任务
      continue
    }
    // 真实写入
    try {
      // 确保目标目录存在
      fs.mkdirSync(path.dirname(job.to), { recursive: true })
      // 复制源文件到目标路径
      fs.copyFileSync(job.from, job.to)
      // 打印同步结果
      console.log('  同步: ' + path.relative(ROOT, job.to))
      // 计数
      copied++
    } catch (err) {
      // 打印失败原因
      console.error('  失败: ' + path.relative(ROOT, job.to) + ' — ' + err.message)
      // 计数
      failed++
    }
  }
  // 打印汇总
  console.log(
    (DRY_RUN ? '[dry-run] ' : '') +
      `Android 资产同步完成：同步 ${copied}，跳过 ${skipped}，失败 ${failed}（共 ${jobs.length} 个文件）`
  )
  // 有失败时非零退出
  if (failed > 0) process.exit(1)
}

// 执行主流程
main()
