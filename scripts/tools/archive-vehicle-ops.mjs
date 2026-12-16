/**
 * 按自然月归档车辆营运信息（超速次数 / 最早上线 / 最后下线 / 调配记录）。
 *
 * 背景：按日明细由 /api/vehicle-ops 保留 31 天后自动清理；本脚本在月末清理前
 * 把整月数据拉下来，写入 src/static/vehicle-ops/archive/YYYY-MM.json 入库，
 * 前端「数据面板 → 月度归档」可直接读静态文件回看任意历史月份。
 *
 * 用法：
 *   node scripts/tools/archive-vehicle-ops.mjs [--month=YYYY-MM] [--dry] [--check-last-day]
 *
 *   --month        指定归档月份（默认北京时间当月）
 *   --dry          只统计不写文件
 *   --check-last-day  不是当月最后一天就跳过（Actions 每月 28-31 日触发时用，
 *                     天然兼容 28/29/30/31 天，不依赖「31 日」这个固定日期）
 *
 * 环境变量：VEHICLE_OPS_API（必填，API 根地址，如 https://域名/api/vehicle-ops）
 *           VEHICLE_OPS_TOKEN（可选，GET 不鉴权；带上便于私有部署）
 * 本地调试会自动读取仓库根目录 .env（不入库），不会打印任何密钥。
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径模块
import path from 'node:path'
// 导入 URL→文件路径转换工具
import { fileURLToPath } from 'node:url'

// 项目根目录（脚本在 scripts/tools/，需上溯两级到仓库根）
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// API 根地址（去掉末尾斜杠）
const API = String(process.env.VEHICLE_OPS_API || '').replace(/\/$/, '')
// 写库令牌（GET 不鉴权，私有部署时才需要）
const TOKEN = String(process.env.VEHICLE_OPS_TOKEN || '')
// 归档输出目录
const OUT_DIR = path.join(ROOT, 'src', 'static', 'vehicle-ops', 'archive')
// 归档索引文件路径
const INDEX = path.join(OUT_DIR, 'index.json')

// 读取形如 --name=value 的参数值，缺省 null
const argOf = (name) => {
  // 找到该开关
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  // 截取等号后的部分
  return hit ? hit.slice(name.length + 3) : null
// argOf 定义结束
}
// 判断是否带某布尔开关
const flag = (name) => process.argv.includes(`--${name}`)
// 是否只统计不写文件
const DRY = flag('dry')

/** 本地调试用：最小 .env 读取器（只取本脚本需要的两个键，绝不回显） */
// 读取仓库根目录 .env
function loadLocalEnv() {
  // 文件不存在则直接返回
  const file = path.join(ROOT, '.env')
  // 逐行解析
  if (!fs.existsSync(file)) return
  // 只匹配本脚本关心的两个键
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    // 非目标键跳过
    const m = line.match(/^\s*(VEHICLE_OPS_API|VEHICLE_OPS_TOKEN)\s*=\s*(.*?)\s*$/)
    // 取等号后的原始值
    if (!m) continue
    // 去掉首尾成对的引号
    let v = m[2]
    // 引号剥离分支结束
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    // 环境变量未设置时才用 .env 的值（不覆盖已有）
    if (!process.env[m[1]]) process.env[m[1]] = v
  // 行遍历结束
  }
// loadLocalEnv 函数体结束
}
// 加载本地 .env（CI 上无此文件，走 Secrets）
loadLocalEnv()

/** 北京时间日期（UTC+8），避免 CI 服务器时区影响「自然月」判断 */
// 当前北京时间（在 UTC 基础上加 8 小时）
function bjNow() {
  // bjNow 函数体结束
  return new Date(Date.now() + 8 * 3600 * 1000)
// bjNow 函数体结束
}
// 把日期拆成 年/月/日 与 YYYY-MM
function bjParts(d = bjNow()) {
  // 两位补零工具
  const p = (n) => String(n).padStart(2, '0')
  // 返回拆解结果
  return {
    // 年、月、日（用 UTC 取值，因为已手动加了 8 小时）
    year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(),
    // 月份字符串 YYYY-MM
    ym: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}`,
  // bjParts 函数体结束
  }
// bjParts 函数体结束
}
// 判断今天是否为当月最后一天
function isLastDayOfMonth() {
  // 取当前北京时间的年月日
  const { year, month, day } = bjParts()
  // 本月天数：下月第 0 天即本月最后一天
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  // 日期相等即为最后一天
  return day === last
// isLastDayOfMonth 函数体结束
}

// 主流程
async function main() {
  // 带 --check-last-day 且今天不是月末则跳过
  if (flag('check-last-day') && !isLastDayOfMonth()) {
    // 取当前日期分量
    const p = bjParts()
    // 打印跳过原因（含本月总天数）
    console.log(`跳过：北京时间 ${p.ym}-${String(p.day).padStart(2, '0')} 不是当月最后一天（本月共 ${new Date(Date.UTC(p.year, p.month, 0)).getUTCDate()} 天）`)
    // 提前返回
    return
  // 跳过分支结束
  }
  // 再次确认 API 根地址（允许 .env 之外的运行时注入）
  const api = String(process.env.VEHICLE_OPS_API || API || '').replace(/\/$/, '')
  // 地址为空则报错
  if (!api) {
    // 提示缺少环境变量
    console.error('缺少 VEHICLE_OPS_API（可用 --dry 只看月份判断）')
    // 置非零退出码
    process.exitCode = 1
    // 提前返回
    return
  // 缺少地址分支结束
  }
  // 归档月份：参数优先，缺省北京时间当月
  const month = argOf('month') || bjParts().ym
  // 月份格式必须是 YYYY-MM
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    // 格式错误提示
    console.error('month 必须是 YYYY-MM')
    // 置非零退出码
    process.exitCode = 1
    // 提前返回
    return
  // 格式校验分支结束
  }
  // 归档接口地址（带 view=archive 与 month 参数）
  const url = `${api}?view=archive&month=${encodeURIComponent(month)}`
  // 请求头：声明接受 JSON
  const headers = { Accept: 'application/json' }
  // 有令牌则带上鉴权头
  if (TOKEN) headers['x-api-key'] = TOKEN
  // 发起请求（30s 超时）
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) })
  // HTTP 非 2xx 则报错
  if (!res.ok) {
    // 打印状态码与响应片段
    console.error(`归档接口返回 HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
    // 置非零退出码
    process.exitCode = 1
    // 提前返回
    return
  // HTTP 失败分支结束
  }
  // 解析响应 JSON
  const data = await res.json()
  // 响应结构不合法（缺 vehicles 数组）则报错
  if (!data || !Array.isArray(data.vehicles)) {
    // 提示响应缺字段
    console.error('归档接口响应缺少 vehicles 数组')
    // 置非零退出码
    process.exitCode = 1
    // 提前返回
    return
  // 结构校验分支结束
  }
  // 取汇总信息（可能缺省）
  const s = data.summary || {}
  // 打印本月归档统计
  console.log(`归档 ${month}：${s.vehicles || 0} 车 / ${s.records || 0} 条按日记录 / ${s.speedEvents || 0} 条超速事件 / ${s.days || 0} 天`)
  // --dry 模式到此为止，不写文件
  if (DRY) return

  // 只保留前端回看需要的字段，避免把累计表的冗余列一并塞进仓库
  const compact = {
    // 归档月份
    month,
    // 统计起始时间
    from: data.from,
    // 统计结束时间
    to: data.to,
    // 生成时间
    generatedAt: data.generatedAt,
    // 汇总信息
    summary: s,
    // 车辆明细（逐车裁剪字段）
    vehicles: data.vehicles.map((v) => ({
      // 车辆基本身份字段
      orgId: v.orgId, lineNo: v.lineNo, company: v.company, lines: v.lines,
      // 速度相关字段
      maxSpeed: v.maxSpeed, speedCount: v.speedCount,
      // 上线/下线时间
      onlineAt: v.onlineAt, offlineAt: v.offlineAt,
      // 发车与调配次数
      departures: v.departures, transfers: v.transfers,
      // 出现天数
      days: v.days,
    // 车辆映射结束
    })),
  // 归档对象结束
  }
  // 确保归档目录存在
  fs.mkdirSync(OUT_DIR, { recursive: true })
  // 归档文件路径
  const file = path.join(OUT_DIR, `${month}.json`)
  // 序列化后的 JSON 文本
  const text = JSON.stringify(compact)
  // 写盘
  fs.writeFileSync(file, text, 'utf8')

  // 索引按月份倒序，前端下拉只读这一份小文件
  let index = { updated: '', months: [] }
  // 尝试读取已有索引
  try {
    // 解析旧索引
    const old = JSON.parse(fs.readFileSync(INDEX, 'utf8'))
    // 结构合法才沿用
    if (old && Array.isArray(old.months)) index = old
  // 首次归档或解析失败则保持默认
  } catch (e) { /* 首次归档 */ }
  // 先剔除同月旧记录（重跑覆盖）
  index.months = index.months.filter((m) => m.month !== month)
  // 追加本月条目
  index.months.push({
    // 月份与统计区间
    month, from: compact.from, to: compact.to, generatedAt: compact.generatedAt,
    // 车辆数、记录数
    vehicles: s.vehicles || 0, records: s.records || 0,
    // 超速事件数、天数
    speedEvents: s.speedEvents || 0, days: s.days || 0,
    // 文件名与体积
    file: `${month}.json`, size: text.length,
  // 条目对象结束
  })
  // 按月份倒序排序
  index.months.sort((a, b) => String(b.month).localeCompare(String(a.month)))
  // 刷新索引更新时间
  index.updated = compact.generatedAt
  // 写回索引文件
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n', 'utf8')
  // 打印写入结果与体积
  console.log(`已写入 ${path.relative(ROOT, file)}（${(text.length / 1024 / 1024).toFixed(2)} MB）与 archive/index.json`)
// main 函数体结束
}

// 统一捕获异常
main().catch((e) => {
  // 打印失败原因
  console.error('归档失败:', String((e && e.message) || e))
  // 置非零退出码
  process.exitCode = 1
// catch 回调结束
})
