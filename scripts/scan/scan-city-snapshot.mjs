/**
 * 全市车辆实时快照采集（每 30 分钟由 GitHub Actions 触发）
 *
 * 遍历 lines.json 全部在运线路 × 方向，逐方向拉 /detailData，保留【全量】车辆
 * （含静止/低速，与地图打点口径一致）的经纬度/速度/方向/自编号，生成与前端
 * cityBus.ts sweepCity 完全兼容的快照 JSON，POST 到 /api/vehicle-ops?view=city-snapshot
 * 写入 Neon（x-api-key 鉴权）。写库失败非零退出，Actions 不再静默 success。
 *
 * 与 scan-vehicle-ops.mjs 的区别（两者不可互相替代）：
 *   - scan-vehicle-ops.mjs：按自编号聚合营运档案，过滤 <40km/h，不保留经纬度 → 数据面板用
 *   - 本脚本：保留每辆车瞬时位置（不过滤低速）→ 全市线网地图打点 / 车速榜 / 自编号反查用
 *
 * 前端不再逐方向拉取（原 1535 请求/轮由每台设备各自承担），改为进入全市视图直接读本快照，
 * 请求量固定为服务端一轮，不随在线用户数放大，页面关掉也照样更新。
 *
 * 环境变量：SCAN_BASE（上游，默认直连）、VEHICLE_OPS_API / VEHICLE_OPS_TOKEN（写库）、
 *   OPS_CONCURRENCY（默认 6）、OPS_DELAY（默认 25ms）、MD5_DICT_CACHE（字典缓存路径）。
 *   实测并发 16 + 0ms 延迟会被上游限流（后半程全失败），沿用 scan-vehicle-ops 的保守值。
 * 用法：node scripts/scan/scan-city-snapshot.mjs
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径模块
import path from 'node:path'
// 导入 URL→文件路径转换工具
import { fileURLToPath } from 'node:url'
// md5.ts 为前端 ESM，仓库 package.json 无 type:module：用 data: URL 载入（与 scan-foreign.mjs 同法）
const MD5_SRC = fs.readFileSync(new URL('../../src/utils/md5.ts', import.meta.url), 'utf8')
// 以 data URL 方式动态载入 MD5 摘要实现
const { md5 } = await import('data:text/javascript;base64,' + Buffer.from(MD5_SRC).toString('base64'))
// busArrival.ts 同为纯 JS 语义无依赖模块，用 data: URL 载入
const ARRIVAL_SRC = fs.readFileSync(new URL('../../src/utils/busArrival.ts', import.meta.url), 'utf8')
// 以 data URL 方式动态载入到站/离站判定（与前端同口径）
const { annotateArrival } = await import('data:text/javascript;base64,' + Buffer.from(ARRIVAL_SRC).toString('base64'))

// 项目根目录（脚本在 scripts/scan/，需上溯两级到仓库根）
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// 线路库索引（含全部在运线路）
const LINES_FILE = path.resolve(ROOT, 'src/static/lines/lines.json')
// MD5 反查字典缓存路径
const DICT_CACHE = process.env.MD5_DICT_CACHE || path.resolve(ROOT, '.cache/vehicle-ops-md5-dict.json')
// 上游接口根地址（去掉末尾斜杠）
const SCAN_BASE = (process.env.SCAN_BASE || 'https://customized.wuhanbus.com/gps-resapi/wechat/bus').replace(/\/+$/, '')
// 写库 API 根地址
const OPS_API = String(process.env.VEHICLE_OPS_API || '').replace(/\/+$/, '')
// 写库令牌
const TOKEN = String(process.env.VEHICLE_OPS_TOKEN || '')
// 城市编码（武汉）
const CITY = '420100'
// 并发数（默认 6，实测更高会被限流）
const CONCURRENCY = Math.max(1, parseInt(process.env.OPS_CONCURRENCY, 10) || 6)
// 每方向请求后的延迟毫秒数
const DELAY = Math.max(0, parseInt(process.env.OPS_DELAY, 10) || 25)
// 单请求超时
const TIMEOUT = 15000

// 上游公共请求头（openId 必放头部）
const HEADERS = { 'Content-Type': 'application/json', openId: 'wx_openid_dev_001' }
// 上游公共请求体
const COMMON = {
  // 城市编码
  cityCode: CITY,
  // 小程序 AppID
  xiaomaAppId: 'wxaa1d01cdc96a2c0c',
  // 上游 AppKey
  appKey: 'A0CADFE6F3B914A2',
  // 应用类型
  appType: 4,
  // 编码类型
  codeType: 1,
  // 渠道号
  channelId: 23000003,
  // 来源标识
  appSource: 2,
// 公共请求体结束
}

// 与 cityBus.ts SPEED_BANDS 一致：静止 / <20 / 20-40 / >40
const SPEED_MAX = [0.5, 20, 40, Infinity]
// 按速度求档位下标
function speedBandOf(v) {
  // 速度取非负数值
  const s = Math.max(0, Number(v) || 0)
  // 逐档比较，落在首个更大上界即该档
  for (let i = 0; i < SPEED_MAX.length; i++) if (s < SPEED_MAX[i]) return i
  // 超出全部上界则归最后一档
  return SPEED_MAX.length - 1
// speedBandOf 函数体结束
}
// 把 14 位 GPS 时间串格式化为 HH:MM:SS
const fmtGps = (t) => {
  // 转字符串兜底
  const s = String(t || '')
  // 长度 14 才切片，否则给占位符
  return s.length === 14 ? `${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}` : '--'
// fmtGps 函数体结束
}
// sleep 工具：ms 毫秒后兑现的 Promise
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// MD5(busId) -> 明文自编号：与 scan-vehicle-ops 共用缓存文件，命中后每轮省去现场构建
const dict = new Map()
// 尝试复用磁盘缓存
try {
  // 读取并解析缓存文件
  const cached = JSON.parse(fs.readFileSync(DICT_CACHE, 'utf8'))
  // 逐条灌进内存字典
  for (const [k, v] of Object.entries(cached)) dict.set(k, v)
// 首次运行或缓存失效则现场构建
} catch (e) { /* 首次运行或缓存失效：现场构建 */ }
// 字典为空才现场构建
if (!dict.size) {
  // 枚举 0~200000 的全部自编号
  for (let i = 0; i <= 200000; i++) {
    // 当前编号转字符串
    const s = String(i)
    // 求其 MD5
    const h = md5(s)
    // 先到先得，避免碰撞覆盖
    if (!dict.has(h)) dict.set(h, s)
  // 枚举结束
  }
  // 尝试写回缓存
  try {
    // 确保缓存目录存在
    fs.mkdirSync(path.dirname(DICT_CACHE), { recursive: true })
    // 写缓存文件
    fs.writeFileSync(DICT_CACHE, JSON.stringify(Object.fromEntries(dict)))
  // 缓存写失败不影响采集，仅提示
  } catch (e) { console.log(`MD5 字典缓存写入失败（不影响采集）：${e.message}`) }
// 缓存写入分支结束
}
// 打印字典规模
console.log(`MD5 反查字典：${dict.size} 条`)

// 读取线路库索引
const db = JSON.parse(fs.readFileSync(LINES_FILE, 'utf8'))
// 只保留在运且有站点的线路
const lines = (db.lines || []).filter((l) => l.status !== '停运' && l.stops)
// 待采方向列表
const dirs = []
// 遍历在运线路
for (const l of lines) {
  // 线路编码优先，回退线路号
  const code = l.code || l.no
  // 方向缺省为单方向 0
  for (const d of (l.dirs && l.dirs.length ? l.dirs : [0])) {
    // 构造方向任务（含完整 lineId）
    dirs.push({ id: `${CITY}-${code}-${d}`, no: String(l.no), code, dir: d, name: l.name })
  // 方向构造结束
  }
// 线路遍历结束
}
// 打印待采方向总数
console.log(`待采方向：${dirs.length} 个`)

// 拉取某方向的实时车辆数据
async function detailData(lineId) {
  // 发起 POST 请求
  const res = await fetch(SCAN_BASE + '/detailData', {
    // 请求方法
    method: 'POST',
    // 公共头（含 openId）
    headers: HEADERS,
    // 合并公共体并带上 lineId
    body: JSON.stringify({ ...COMMON, lineId }),
    // 超时中断
    signal: AbortSignal.timeout(TIMEOUT),
  // 请求定义结束
  })
  // 返回解析后的响应
  return await res.json()
// detailData 函数体结束
}

// 采集起始时间戳
const t0 = Date.now()
// 全量车辆结果
const buses = []
// 已收录车辆去重集合
const seen = new Set()
// 有车线路集合
const lineSet = new Set()
// 进度计数：游标、完成数、失败数
let next = 0, done = 0, failed = 0
// 按并发数开若干 worker
const workers = Array.from({ length: Math.min(CONCURRENCY, dirs.length) }, async () => {
  // 循环取任务直到取完
  while (true) {
    // 原子取下一个任务下标
    const i = next++
    // 越界即退出该 worker
    if (i >= dirs.length) return
    // 当前方向任务
    const d = dirs[i]
    // 尝试拉取该方向
    try {
      // 发起请求
      const payload = await detailData(d.id)
      // 响应不合法则计入失败
      if (!payload || payload.success !== true || !payload.msg || payload.msg.code !== '20000') {
        // 失败计数 +1
        failed++
      // 响应合法分支
      } else {
        // 标注到站/离站事件后取车辆列表
        const list = annotateArrival((payload.data && payload.data.lineBusDtoList) || [], d.no, d.dir)
        // 遍历该方向车辆
        for (const b of list) {
          // 车辆唯一键：busId 优先
          const busId = b.busId || b.busNo
          // 无键或已收录则跳过
          if (!busId || seen.has(busId)) continue
          // 解析纬度
          const lat = parseFloat(b.latitude)
          // 解析经度
          const lng = parseFloat(b.longitude)
          // 坐标非法则跳过
          if (isNaN(lat) || isNaN(lng)) continue
          // 登记已收录
          seen.add(busId)
          // 登记该线路有车
          lineSet.add(d.no)
          // 组装车辆条目
          buses.push({
            // 车辆 MD5 编号
            busId,
            // 反查明文自编号（小写后查字典）
            orgId: dict.get(String(busId).toLowerCase()) || '',
            // 线路号
            no: d.no,
            // 线路编码
            code: d.code,
            // 方向
            dir: d.dir,
            // 线路名
            lineName: d.name,
            // 纬度
            lat,
            // 经度
            lng,
            // 速度（数值）
            speed: parseFloat(b.gpsSpeed) || 0,
            // 原始速度字段
            gpsSpeed: b.gpsSpeed,
            // 是否在站
            arrived: b.arrived,
            // 到站/离站事件
            arrivalEvent: b.arrivalEvent,
            // GPS 时间戳
            gpsTime: b.gpsTime,
            // 格式化后的时间
            time: fmtGps(b.gpsTime),
            // 速度档位
            band: speedBandOf(b.gpsSpeed),
          // 车辆条目结束
          })
        // 车辆遍历结束
        }
      // 合法响应分支结束
      }
    // 请求抛错也计入失败
    } catch (e) {
      // 失败计数 +1
      failed++
    // 异常捕获结束
    }
    // 完成数 +1
    done++
    // 每 100 个或最后一个打印进度
    if (done % 100 === 0 || done === dirs.length) {
      // 打印当前进度与累计车辆数
      console.log(`进度 ${done}/${dirs.length}，累计 ${buses.length} 辆`)
    // 进度打印分支结束
    }
    // 按配置延迟，防上游限流
    if (DELAY) await sleep(DELAY)
  // worker 循环结束
  }
// worker 函数结束
})
// 等全部 worker 跑完
await Promise.all(workers)

// 组装快照对象
const snap = {
  // 采集起始时间
  at: t0,
  // 总耗时毫秒
  ms: Date.now() - t0,
  // 方向总数
  total: dirs.length,
  // 完成数
  done,
  // 失败数
  failed,
  // 覆盖线路数
  lines: lineSet.size,
  // 车辆总数
  count: buses.length,
  // 车辆明细
  buses,
  // 是否为不完整快照（有失败或未跑完）
  partial: done < dirs.length || failed > 0,
// 快照对象结束
}
// 打印采集汇总
console.log(`采集完成：${buses.length} 辆在运 / ${lineSet.size} 条线 / 成功 ${done - failed} 失败 ${failed} / 耗时 ${Math.round(snap.ms / 1000)}s`)

// 缺少写库配置则报错
if (!OPS_API || !TOKEN) {
  // 提示缺环境变量
  console.error('未配 VEHICLE_OPS_API / VEHICLE_OPS_TOKEN，跳过写库')
  // 置非零退出码
  process.exitCode = 1
// 否则写库
} else {
  // 尝试写库
  try {
    // POST 到 city-snapshot 视图
    const res = await fetch(`${OPS_API}?view=city-snapshot`, {
      // 请求方法
      method: 'POST',
      // JSON 头 + 令牌鉴权
      headers: { 'Content-Type': 'application/json', 'x-api-key': TOKEN },
      // 快照体
      body: JSON.stringify(snap),
      // 超时中断
      signal: AbortSignal.timeout(30000),
    // 请求定义结束
    })
    // 解析响应
    const j = await res.json()
    // HTTP 失败或业务失败
    if (!res.ok || !j.ok) {
      // 打印失败详情
      console.error(`写库失败 HTTP ${res.status}：${JSON.stringify(j)}`)
      // 置非零退出码
      process.exitCode = 1
    // 成功分支
    } else {
      // 打印写入车辆数与时间
      console.log(`√ 已写全市快照：${j.count} 辆，${j.at}`)
    // 成功分支结束
    }
  // 捕获写库异常
  } catch (e) {
    // 打印异常信息
    console.error(`写库异常：${e.message}`)
    // 置非零退出码
    process.exitCode = 1
  // 异常捕获结束
  }
// 写库分支结束
}
