/**
 * 按自然月归档车辆营运信息（超速次数 / 最早上线 / 最后下线 / 调配记录）。
 *
 * 背景：按日明细由 /api/vehicle-ops 保留 31 天后自动清理；本脚本在月末清理前
 * 把整月数据拉下来，写入 src/static/vehicle-ops/archive/YYYY-MM.json 入库，
 * 前端「数据面板 → 月度归档」可直接读静态文件回看任意历史月份。
 *
 * 用法：
 *   node scripts/archive-vehicle-ops.mjs [--month=YYYY-MM] [--dry] [--check-last-day]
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
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const API = String(process.env.VEHICLE_OPS_API || '').replace(/\/$/, '')
const TOKEN = String(process.env.VEHICLE_OPS_TOKEN || '')
const OUT_DIR = path.join(ROOT, 'src', 'static', 'vehicle-ops', 'archive')
const INDEX = path.join(OUT_DIR, 'index.json')

const argOf = (name) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : null
}
const flag = (name) => process.argv.includes(`--${name}`)
const DRY = flag('dry')

/** 本地调试用：最小 .env 读取器（只取本脚本需要的两个键，绝不回显） */
function loadLocalEnv() {
  const file = path.join(ROOT, '.env')
  if (!fs.existsSync(file)) return
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(VEHICLE_OPS_API|VEHICLE_OPS_TOKEN)\s*=\s*(.*?)\s*$/)
    if (!m) continue
    let v = m[2]
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    if (!process.env[m[1]]) process.env[m[1]] = v
  }
}
loadLocalEnv()

/** 北京时间日期（UTC+8），避免 CI 服务器时区影响「自然月」判断 */
function bjNow() {
  return new Date(Date.now() + 8 * 3600 * 1000)
}
function bjParts(d = bjNow()) {
  const p = (n) => String(n).padStart(2, '0')
  return {
    year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(),
    ym: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}`,
  }
}
function isLastDayOfMonth() {
  const { year, month, day } = bjParts()
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return day === last
}

async function main() {
  if (flag('check-last-day') && !isLastDayOfMonth()) {
    const p = bjParts()
    console.log(`跳过：北京时间 ${p.ym}-${String(p.day).padStart(2, '0')} 不是当月最后一天（本月共 ${new Date(Date.UTC(p.year, p.month, 0)).getUTCDate()} 天）`)
    return
  }
  const api = String(process.env.VEHICLE_OPS_API || API || '').replace(/\/$/, '')
  if (!api) {
    console.error('缺少 VEHICLE_OPS_API（可用 --dry 只看月份判断）')
    process.exitCode = 1
    return
  }
  const month = argOf('month') || bjParts().ym
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    console.error('month 必须是 YYYY-MM')
    process.exitCode = 1
    return
  }
  const url = `${api}?view=archive&month=${encodeURIComponent(month)}`
  const headers = { Accept: 'application/json' }
  if (TOKEN) headers['x-api-key'] = TOKEN
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) })
  if (!res.ok) {
    console.error(`归档接口返回 HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
    process.exitCode = 1
    return
  }
  const data = await res.json()
  if (!data || !Array.isArray(data.vehicles)) {
    console.error('归档接口响应缺少 vehicles 数组')
    process.exitCode = 1
    return
  }
  const s = data.summary || {}
  console.log(`归档 ${month}：${s.vehicles || 0} 车 / ${s.records || 0} 条按日记录 / ${s.speedEvents || 0} 条超速事件 / ${s.days || 0} 天`)
  if (DRY) return

  // 只保留前端回看需要的字段，避免把累计表的冗余列一并塞进仓库
  const compact = {
    month,
    from: data.from,
    to: data.to,
    generatedAt: data.generatedAt,
    summary: s,
    vehicles: data.vehicles.map((v) => ({
      orgId: v.orgId, lineNo: v.lineNo, company: v.company, lines: v.lines,
      maxSpeed: v.maxSpeed, speedCount: v.speedCount,
      onlineAt: v.onlineAt, offlineAt: v.offlineAt,
      departures: v.departures, transfers: v.transfers,
      days: v.days,
    })),
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const file = path.join(OUT_DIR, `${month}.json`)
  const text = JSON.stringify(compact)
  fs.writeFileSync(file, text, 'utf8')

  // 索引按月份倒序，前端下拉只读这一份小文件
  let index = { updated: '', months: [] }
  try {
    const old = JSON.parse(fs.readFileSync(INDEX, 'utf8'))
    if (old && Array.isArray(old.months)) index = old
  } catch (e) { /* 首次归档 */ }
  index.months = index.months.filter((m) => m.month !== month)
  index.months.push({
    month, from: compact.from, to: compact.to, generatedAt: compact.generatedAt,
    vehicles: s.vehicles || 0, records: s.records || 0,
    speedEvents: s.speedEvents || 0, days: s.days || 0,
    file: `${month}.json`, size: text.length,
  })
  index.months.sort((a, b) => String(b.month).localeCompare(String(a.month)))
  index.updated = compact.generatedAt
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n', 'utf8')
  console.log(`已写入 ${path.relative(ROOT, file)}（${(text.length / 1024 / 1024).toFixed(2)} MB）与 archive/index.json`)
}

main().catch((e) => {
  console.error('归档失败:', String((e && e.message) || e))
  process.exitCode = 1
})
