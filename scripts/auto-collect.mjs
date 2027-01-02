#!/usr/bin/env node
// 指定脚本解释器为节点环境
/**
 * 自动采集编排器（每日 CI / 本地可跑）
 *
 * 串联整条流水线：
 *   线路枚举 → 走向几何(OSRM 兜底) → 高德(foreign / routes-amap / poi-newbus / amap-ids)
 *   → 资产清单 + 线网底图 → 交叉验证报告 → 提交数据到当前分支 → Vercel 自动构建部署
 *
 * 设计原则（对应需求 2/3/5「自动化、减人力、不漏数据」）：
 *   - 缺密钥的步骤自动跳过，保证「免 Key 部分（官方 /line + OSRM）」始终可跑；
 *   - 单步失败不阻断后续；仅「提交 + 部署」失败才让 job 失败；
 *   - 只在数据有变化时提交，避免空提交污染历史；
 *   - 全量重枚举（FULL_SCAN=1）默认只在周日触发，平日仅规范化 + 增量刷新走向。
 *
 * 环境变量：
 *   SCAN_BASE        上游 /line 反代（默认脚本内无则走官方域名）
 *   AMAP_KEY/AMAP_SECRET/AMAP_WEB_COOKIE  高德相关步骤用，缺则跳过
 *   FULL_SCAN=1      全量重枚举线路（含环线），否则仅 normalize-only + 增量刷新
 *   SKIP_DEPLOY=1    已废弃（部署已迁移到 Vercel，本脚本不再构建/部署）
 */
// 从子进程模块导入同步执行命令函数
import { execFileSync } from 'node:child_process'
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径处理模块
import path from 'node:path'

// 取当前工作目录作为项目根目录
const ROOT = process.cwd()
// 定义判断环境变量是否非空的箭头函数
const has = (k) => process.env[k] && String(process.env[k]).length > 0
// 检测是否配置了高德应用密钥
const AMAP_KEY = has('AMAP_KEY')
// 检测是否配置了高德网页会话凭证
const AMAP_COOKIE = has('AMAP_WEB_COOKIE')
// 检测是否执行全量重枚举
const FULL_SCAN = has('FULL_SCAN')
// 检测是否覆盖写入资产
const OVERWRITE = has('OVERWRITE')

// 采集器统一透传的环境变量
const SCAN_ENV = {}
// 遍历需要透传的环境变量名
for (const k of ['SCAN_BASE', 'AMAP_KEY', 'AMAP_SECRET', 'AMAP_WEB_COOKIE']) {
  // 若变量存在则写入透传对象
  if (process.env[k]) SCAN_ENV[k] = process.env[k]
// 遍历结束
}

// 定义执行单个步骤的函数
function step(name, cmd, { optional = false } = {}) {
  // 打印步骤开始分隔标题
  console.log(`\n=== ${name} ===`)
  // 尝试执行步骤命令
  try {
    // 以子进程同步执行节点脚本
    execFileSync('node', cmd, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...SCAN_ENV } })
    // 执行成功返回真
    return true
  // 捕获执行异常
  } catch (e) {
    // 拼装退出码提示信息
    const info = `步骤「${name}」退出码 ${e.status ?? '?'}`
    // 若为可选步骤
    if (optional) {
      // 打印可选步骤跳过提示
      console.log('· 可选步骤跳过：' + info)
      // 返回假
      return false
    // 条件结束
    }
    // 打印错误提示
    console.error('× ' + info)
    // 抛出异常中断
    throw e
  // 异常处理结束
  }
// 函数结束
}

// 定义执行命令的函数
function git(args) {
  // 同步执行并去除结果首尾空白
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()
// 函数结束
}
// 定义判断是否有暂存改动的函数
function hasStagedChanges() {
  // 尝试检查暂存区
  try {
    // 以静默方式检查暂存差异
    execFileSync('git', ['diff', '--cached', '--quiet'], { cwd: ROOT })
    // 无变化返回假
    return false // 0 = 无变化
  // 捕获非零退出码
  } catch {
    // 有变化返回真
    return true // 非 0 = 有变化
  // 异常处理结束
  }
// 函数结束
}

// ── 规则：逐线路标注站点数据来源（高德 API vs OSRM 兜底）──
// 集团线路走向有两条来源（见 AGENTS.md「线路静态资产优先」）：
//   source='amap' —— 高德公交 API 官方轨迹 + 高德站点（A，优选）；
//   source='osrm' —— 高德未收录时，用 OSRM 驾车路网近似的兜底走向 + 集团站点（B，非 API 获取）。
// 每次采集（无论全量/增量）都会由 scan-routes.mjs --detect-changes 逐方向重新探测上游
// /line 的站点签名；高德侧命中官方站点即复用。本函数在收尾时扫描全部资产分片，
// 在 Actions 日志里逐条、分组、可读地打印每条线路实际采用的站点来源与存储文件名，
// 并把 OSRM 兜底的线路导出到 reports/osrm-lines.json 随 reports 一起提交。
const COMPANY_GROUPS = [
  // 公交集团分组
  { dir: 'jt', label: '公交集团' },
  // 蔡城公交分组
  { dir: 'cc', label: '蔡城公交' },
  // 木兰公交分组
  { dir: 'ml', label: '木兰公交' },
  // 汉奇公交分组
  { dir: 'hq', label: '汉奇公交' },
// 数组结束
]

// 读取线路库 no -> org，用于在日志里显示「具体营运公司」
function loadLineOrgMap() {
  // 初始化映射对象
  const map = {}
  // 拼装线路库文件路径
  const p = path.join(ROOT, 'src/static/lines/lines.json')
  // 尝试读取线路库
  try {
    // 解析线路库内容
    const lib = JSON.parse(fs.readFileSync(p, 'utf8'))
    // 兼容数组与对象两种线路结构
    const arr = Array.isArray(lib.lines) ? lib.lines : (Array.isArray(lib) ? lib : [])
    // 遍历线路写入编号到公司映射
    for (const l of arr) if (l && l.no) map[l.no] = l.org || ''
  // 读取失败则忽略
  } catch {}
  // 返回映射对象
  return map
// 函数结束
}

// 把集团 org 全名压成「第三营运公司」这类短标签
function shortOrg(org, fallback) {
  // 无公司名则返回缺省值
  if (!org) return fallback
  // 正则匹配第几营运公司
  const m = String(org).match(/第([一二三四五六七八九])营运公司/)
  // 匹配到则生成短标签否则返回缺省
  return m ? `公交集团·第${m[1]}营运公司` : fallback
// 函数结束
}

// 定义扫描站点数据来源的函数
function scanStationSources() {
  // 拼装线路静态资源根目录
  const linesRoot = path.join(ROOT, 'src/static/lines')
  // 加载线路公司映射
  const orgMap = loadLineOrgMap()
  // 初始化结果数组
  const all = []
  // 遍历营运公司分组
  for (const { dir, label } of COMPANY_GROUPS) {
    // 拼装该分组目录路径
    const full = path.join(linesRoot, dir)
    // 目录不存在则跳过
    if (!fs.existsSync(full)) continue
    // 遍历分组下的分片文件
    for (const file of fs.readdirSync(full).filter((f) => f.endsWith('.json'))) {
      // 声明分片数据变量
      let data
      // 尝试读取分片
      try {
        // 解析分片内容
        data = JSON.parse(fs.readFileSync(path.join(full, file), 'utf8'))
      // 读取失败分支
      } catch {
        // 跳过该分片
        continue
      // 异常处理结束
      }
      // 遍历分片中的线路编号
      for (const no of Object.keys(data.lines || {})) {
        // 取当前线路对象
        const line = data.lines[no]
        // 取线路方向配置，缺省空对象
        const dirs = (line && line.dirs) || {}
        // 取上行与下行两个方向
        const d0 = dirs['0'], d1 = dirs['1']
        // 筛选来源为高德的方向
        const amapDirs = ['0', '1'].filter((k) => dirs[k] && dirs[k].source === 'amap')
        // 筛选使用兜底路网的方向
        const osrmDirs = ['0', '1'].filter((k) => dirs[k] && dirs[k].source === 'osrm')
        // 两类来源都没有则跳过
        if (!amapDirs.length && !osrmDirs.length) continue
        // 压入线路来源记录
        all.push({
          // 线路编号字段
          no,
          // 线路名称字段
          name: (line && (line.name || line.lineName)) || '',
          // 营运公司字段
          company: dir === 'jt' ? shortOrg(orgMap[no], label) : label,
          // 分组标签字段
          group: label,
          // 分片相对路径字段
          shard: `${dir}/${file}`,
          // 分片文件名也字段
          file: file,
          // 高德方向列表字段
          amapDirs,
          // 兜底方向列表字段
          osrmDirs,
          // 站点数量字段
          stops: (d0 && d0.stops ? d0.stops.length : (d1 && d1.stops ? d1.stops.length : 0)),
        // 记录构造结束
        })
      // 线路遍历结束
      }
    // 文件遍历结束
    }
  // 分组遍历结束
  }
  // 定义按线路号自然排序的比较函数
  const byNo = (a, b) => String(a.no).localeCompare(String(b.no), undefined, { numeric: true })
  // 结果数组按线路号排序
  all.sort(byNo)
  // 返回结果数组
  return all
// 函数结束
}

// 定义写出站点来源报告的函数
function writeStationSourceReport() {
  // 扫描全部线路站点来源
  const all = scanStationSources()
  // 过滤出使用兜底来源的线路
  const osrmRows = all.filter((r) => r.osrmDirs.length)
    // 映射为精简的报告行
    .map((r) => ({ no: r.no, name: r.name, company: r.company, shard: r.shard, osrmDirs: r.osrmDirs }))

  // ── 可读日志：每次采集后逐条标注全部线路的站点来源 ──
  const pad = (s, n) => {
    // 将输入转为字符串
    const str = String(s == null ? '' : s)
    // 中文按 2 列宽计，保证等宽对齐
    const w = [...str].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 2 : 1), 0)
    // 返回补空格后的字符串
    return str + ' '.repeat(Math.max(0, n - w))
  // 函数结束
  }
  // 打印分隔标题线
  console.log('\n' + '═'.repeat(72))
  // 打印清单标题
  console.log('  线路站点数据来源清单')
  // 打印更新说明
  console.log('  ★ 每次执行 Actions 都重新获取全部线路的站点信息：逐方向探测上游 /line，高德官方站点命中即复用')
  // 打印分隔线
  console.log('═'.repeat(72))
  // 遍历营运公司分组
  for (const { label } of COMPANY_GROUPS) {
    // 筛选该分组的线路
    const rows = all.filter((r) => r.group === label)
    // 无线路则跳过
    if (!rows.length) continue
    // 统计纯高德站点线路数
    const amapCount = rows.filter((r) => r.amapDirs.length && !r.osrmDirs.length).length
    // 统计兜底线路数
    const osrmCount = rows.filter((r) => r.osrmDirs.length).length
    // 打印分组汇总
    console.log(`\n【${label}】高德站点 ${amapCount} 条 · OSRM 兜底 ${osrmCount} 条`)
    // 打印分组分隔线
    console.log('  ' + '─'.repeat(68))
    // 遍历该组线路
    for (const r of rows) {
      // 定义方向中文描述函数
      const dirDesc = (ds) => ds.map((k) => (k === '0' ? '上行' : '下行')).join('/')
      // 计算来源描述：高德加兜底
      const src = r.osrmDirs.length && r.amapDirs.length
        // 高德方向片段
        ? `高德站点(${dirDesc(r.amapDirs)}) + OSRM兜底(${dirDesc(r.osrmDirs)})`
        // 否则仅兜底分支
        : r.osrmDirs.length
          // 兜底来源描述
          ? `无高德站点数据，正在使用 OSRM 兜底(${dirDesc(r.osrmDirs)})`
          // 高德来源描述
          : `正在使用高德地图站点数据信息(${dirDesc(r.amapDirs)})`
      // 打印单条线路来源信息
      console.log(`  ${pad(r.no, 14)}${pad(r.company, 26)} ${src}，信息存储文件名『${r.file}』`)
    // 线路遍历结束
    }
  // 分组遍历结束
  }
  // 打印分隔线
  console.log('═'.repeat(72))
  // 打印合计统计
  console.log(`  合计 ${all.length} 条：高德站点 ${all.filter((r) => r.amapDirs.length && !r.osrmDirs.length).length} 条 · OSRM 兜底 ${osrmRows.length} 条`)
  // 打印结尾分隔线
  console.log('═'.repeat(72) + '\n')

  // 构造报告对象
  const report = {
    // 报告更新时间字段
    updatedAt: new Date().toISOString(),
    // 规则说明字段
    rule: '每条线路按方向标注站点来源：source=amap（高德官方站点）或 source=osrm（高德未收录、OSRM 兜底）。每次采集逐方向重新探测上游 /line 站点签名；高德官方站点命中即复用。',
    // 兜底线路数字段
    total: osrmRows.length,
    // 线路明细字段
    lines: osrmRows,
  // 对象结束
  }
  // 创建报告目录
  fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true })
  // 写出兜底线路报告文件
  fs.writeFileSync(path.join(ROOT, 'reports/osrm-lines.json'), JSON.stringify(report, null, 2) + '\n')
  // 返回兜底线路数量
  return osrmRows.length
// 函数结束
}

// ── 1. 线路枚举：全量(周) / 仅规范化(日) ──
if (FULL_SCAN) {
  // 执行全量线路枚举步骤
  step('线路枚举（全量 + 环线）', ['scripts/scan/scan-lines.mjs', '--from', '1', '--to', '999', '--loops', '--merge', '--no-dir1', '--delay', '80'])
// 否则分支
} else {
  // 日更不重新打 API：仅把现有资产重新规范化/排序，保持 lines.json 可复现、稳定
  step('线路枚举（规范化）', ['scripts/scan/scan-lines.mjs', '--normalize-only', '--merge'])
// 条件结束
}

// ── 2. 走向几何（B：OSRM 免 Key 驾车路网近似；高德未收录的线路兜底）──
//   非全量轮次开启 --detect-changes：强制重探上游 /line，按站点签名变化登记「变化线路」
//   （.cache/state/changed-lines.txt），供步骤 3 增量重拉高德走向（实现「线路更新后获取最新走向」）。
if (FULL_SCAN) {
  // 执行全量路网贴路步骤
  step('走向几何（OSRM 贴路）', ['scripts/scan/scan-routes.mjs', '--delay', '60', '--osrm-delay', '400'])
// 否则分支
} else {
  // 执行增量检测走向步骤
  step('走向几何 + 增量检测（OSRM 贴路）', ['scripts/scan/scan-routes.mjs', '--delay', '60', '--osrm-delay', '400', '--detect-changes'])
// 条件结束
}

// ── 2.5 营运公司（在线车辆自编号反推，只补强不降级）──
//   每轮捞当时有在线车的线路补 org；单次覆盖有限，靠定时反复跑累积（buspedia 未收录的 D/K/YX 线靠它补）。
//   注意顺序：必须在步骤 1 的 scan-lines --merge 之后跑，否则新写 org 可能被那一步的规范化覆盖。
step('营运公司（在线车辆反推）', ['scripts/scan/scan-org-live.mjs'], { optional: true })

// ── 3~6. 高德相关（主辅链路，失败不阻断）──
// 主方案 = SSR（ditu.amap.com/ssr/api，免 Web 服务 Key，仅需会话 Cookie）：
//   返回站点 xy_coords / POI id / 换乘 / 公司 / 长度 / 包围盒，--overwrite 直接覆盖
//   route + stops，作为最终落盘的权威数据源。配额池与 Key 完全独立。
// 辅助方案 = linename 主链路（需 AMAP_KEY）：只补 SSR 未命中 / 台账未完成的线路，
//   用 --retry-unmatched（不带 --force），避免反过来覆盖 SSR 已写好的数据。
//
// 依赖说明：SSR 需要资产里已有 amap.id（线路 POI id）。id 由「POI id 回填」步骤
//   （scan-amap-ids.mjs，需 Key+Cookie）写入；首次全库无 id 时先跑这一步，后续 SSR 自持。
// 执行顺序：① POI id 回填（前置）→ ② SSR 主方案覆盖 → ③ 主链路辅助补漏 → ④ 站点补齐。

// ① POI id 回填：SSR 的前置，把 amap.id 写进资产（无 Key 时跳过，SSR 用已有 id）
if (AMAP_KEY) {
  // 执行站点编号回填步骤
  step('高德 POI id 回填（SSR 前置）', ['scripts/scan/scan-amap-ids.mjs'], { optional: true })
// 条件结束
}

// ② SSR 主方案：--overwrite 让 SSR 的站点/走向成为最终数据；无 Key 也能独立跑
if (AMAP_COOKIE) {
  // 执行高德主方案采集步骤
  step('高德 SSR 主方案（站点·走向·换乘）', ['scripts/scan/scan-poi-newbus.mjs', '--overwrite', '--delay', '350'], { optional: true })
// 否则分支
} else {
  // 打印跳过主方案提示
  console.log('\n（跳过高德 SSR 主方案：未配置 AMAP_WEB_COOKIE，将退回主链路兜底）')
// 条件结束
}

// ③ 主链路辅助补漏 + ④ 站点补齐（需 AMAP_KEY）
if (AMAP_KEY) {
  // 执行非集团线路采集步骤
  step('非集团线路（蔡城/木兰/汉奇）', ['scripts/scan/scan-foreign.mjs', '--delay', '1200'], { optional: true })
  // 辅助：只处理台账未完成的线路（SSR 覆盖的大多在台账为 done，自动跳过），不再全量覆盖。
  // --batch-size 3 + queryAmap 内 3 次退避重试，降低限流导致的「查无此线」误判。
  step('高德主链路（辅助补漏）', ['scripts/scan/scan-routes-amap.mjs', '--retry-unmatched', '--batch-size', '3', '--delay', '1100', '--ci-log'], { optional: true })
  // 补齐仍残留的半成品：source 已是 amap、但站点还是集团 MD5 站号；已换高德站的不动。
  step('高德站点补齐（集团站 → 高德站）', ['scripts/scan/scan-routes-amap.mjs', '--backfill-stops', '--delay', '1100', '--ci-log'], { optional: true })
// 否则分支
} else {
  // 打印跳过辅助步骤提示
  console.log('\n（跳过高德主链路辅助步骤：未配置 AMAP_KEY）')
// 条件结束
}

// ── 7. 资产清单 + 线网底图 ──
step('资产清单 manifest', ['scripts/build/build-manifest.mjs'])
// 执行非集团线网底图步骤
step('非集团线网底图', ['scripts/build/build-foreign-net.mjs'])

// ── 8. 交叉验证（官方 vs 高德，输出质量报告）──
step('交叉验证报告', ['scripts/validate/validate-cross.mjs'], { optional: true })

// ── 8.5 规则：逐线路标注站点来源（高德 API / OSRM 兜底）──
//   Actions 日志逐条打印全部线路的站点来源（公司/线路/文件名），随 reports 提交 OSRM 清单。
const osrmTotal = writeStationSourceReport()
// 打印兜底线路统计
console.log(`· OSRM 兜底（非 API 获取）线路 ${osrmTotal} 条 → reports/osrm-lines.json`)

// ── 8.6 车辆编号映射学习：本地已有映射直接使用，缺失的用在线明文补齐并随数据提交 ──
step('车辆编号映射学习', ['scripts/scan/learn-bus-ids.mjs'], { optional: true })

// ── 9. 提交数据到当前分支（main）──
const DATA_PATHS = [
  // 线路数据路径
  'src/static/lines',
  // 线网数据路径
  'src/static/net',
  // 车辆编号字典路径（学习到的新映射）
  'src/static/data/bus-id-dict.json',
  // 报告目录路径
  'reports',
  // 站点签名基线文件路径（已入库，用于跨轮次增量对比）
  'scripts/.stops-sig.json',
// 数组结束
]
// 注：采集中间状态（amap 进度台账、变更线路清单等）统一写在 .cache/state/（整目录 gitignore），
// 不属于入库数据，故不在此 add。
// 直接 git add 会因 pathspec 不匹配整体报错退出（status 128），故先过滤出实际存在的路径再 add，
// 兼容任意 git 版本（避免依赖 --ignore-missing 的版本相关行为）。
const existingPaths = DATA_PATHS.filter((p) => fs.existsSync(p))
// 将路径加入暂存区
git(['add', ...existingPaths])
// 若存在暂存改动
if (hasStagedChanges()) {
  // 打印暂存差异统计
  console.log('\n' + git(['diff', '--cached', '--stat']))
  // 配置提交用户名
  git(['config', 'user.name', 'github-actions[bot]'])
  // 配置提交邮箱
  git(['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com'])
  // 提交数据到当前分支
  git(['commit', '-m', `数据: 自动采集更新 ${new Date().toISOString().slice(0, 10)} [skip ci]`])
  // CI 下 actions/checkout 多为 detached HEAD，不能用 `git push origin HEAD`（会报
  // “not currently on a branch”）。显式指定远端分支引用，本地无 GITHUB_REF_NAME 时回退当前分支/main。
  let pushBranch = process.env.GITHUB_REF_NAME
  // 未指定分支时
  if (!pushBranch) {
    // 回退到当前分支或主干
    try { const b = git(['rev-parse', '--abbrev-ref', 'HEAD']); pushBranch = b === 'HEAD' ? 'main' : b } catch { pushBranch = 'main' }
  // 条件结束
  }
  // 先 fetch 远端，避免非 fast-forward 被拒（远端可能有其他 CI 轮次或人工提交）
  try {
    // 拉取指定远端分支
    git(['fetch', 'origin', pushBranch])
    // 打印拉取成功
    console.log(`· 已 fetch 远端 ${pushBranch}`)
  // 捕获拉取异常
  } catch (e) {
    // 打印拉取失败告警
    console.log(`· fetch 失败（继续尝试推送）：${e.message}`)
  // 异常处理结束
  }
  // 远端有新提交时先 rebase 本地改动，再推送
  try {
    // 变基到远端分支
    git(['rebase', `origin/${pushBranch}`])
    // 打印变基成功
    console.log(`· 已 rebase 到 origin/${pushBranch}`)
  // 捕获变基异常
  } catch (e) {
    // 打印冲突并改用合并提示
    console.log(`· rebase 冲突，回退并改用 merge：${e.message}`)
    // 尝试中止变基
    try { git(['rebase', '--abort']) } catch {}
    // 尝试合并远端分支
    try {
      // 无编辑合并远端分支：冲突时以本次刚采集的数据为准（-X ours）
      git(['merge', '--no-edit', '-X', 'ours', `origin/${pushBranch}`])
      // 打印合并成功
      console.log(`· 已 merge origin/${pushBranch}`)
    // 捕获合并异常
    } catch (me) {
      // 打印合并失败错误
      console.error('× merge 也失败，放弃推送：' + me.message)
      // 抛出异常放弃推送
      throw me
    // 异常处理结束
    }
  // 条件结束
  }
  // 推送到远端分支
  git(['push', 'origin', `HEAD:refs/heads/${pushBranch}`])
  // 打印推送成功
  console.log(`· 数据已提交并推送到分支 ${pushBranch}`)
// 否则分支
} else {
  // 打印无变化跳过提交
  console.log('\n· 数据无变化，跳过提交')
// 条件结束
}

// ── 10. 部署：已迁移到 Vercel（main push 自动构建部署）──
// 原「构建 H5 + 强推 pages 分支」已移除：GitHub Pages 已关闭、pages 分支已删除。
// CI 只需把采集数据提交到 main，Vercel 会自动触发构建部署，无需在此重复构建。
console.log('\n· 部署交由 Vercel：数据已提交到 main，Vercel 会自动构建部署')

