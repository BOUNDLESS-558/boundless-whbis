/**
 * 生成静态 busId 反查字典 (bus-id-dict.json)
 *
 * 基于 src/static/data/bus-number-map.json 中的系统编号（byNum，与后端 orgBusId 口径一致）
 * 与完整编号（byFull），计算每个编号的 MD5（标准字符串 MD5），生成 MD5→编号映射。
 * 同时加入已知 ID 对照表（少量超现实编号）。
 *
 * 用法：
 *   node scripts/tools/generate-busid-dict.mjs
 *
 * 输出：
 *   src/static/data/bus-id-dict.json - 静态字典，前端直接加载
 */
// 导入文件系统模块
import fs from 'node:fs'
// 导入路径模块
import path from 'node:path'
// 导入 URL→文件路径转换工具
import { fileURLToPath } from 'node:url'

// 简单的 MD5 实现（基于 src/utils/md5.js 的纯 JS 版本）
function utf8ToBytes(str) {
  // 字节容器
  const bytes = []
  // 逐字符处理
  for (let i = 0; i < str.length; i++) {
    // 取当前字符码点
    let code = str.charCodeAt(i)
    // 单字节（ASCII）直接入列
    if (code < 0x80) {
      // 推入原码点
      bytes.push(code)
    // 两字节区间
    } else if (code < 0x800) {
      // 按 UTF-8 两字节规则拼装
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    // 三字节区间（BMP 基本平面）
    } else if (code < 0x10000) {
      // 按 UTF-8 三字节规则拼装
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    // 四字节区间（增补平面）
    } else {
      // 按 UTF-8 四字节规则拼装
      bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    // 分支结束
    }
  // 字符遍历结束
  }
  // 返回字节数组
  return bytes
// utf8ToBytes 函数体结束
}

// 对字节数组求 MD5 十六进制摘要
function md5Bytes(bytes) {
  // 初始化状态字 A
  let a = 0x67452301
  // 初始化状态字 B
  let b = 0xefcdab89
  // 初始化状态字 C
  let c = 0x98badcfe
  // 初始化状态字 D
  let d = 0x10325476

  // 原始消息位长
  const bitLen = bytes.length * 8

  // 复制一份用于填充
  const padded = bytes.slice()
  // 先补一个 0x80
  padded.push(0x80)
  // 补零到长度 ≡ 56 (mod 64)
  while (padded.length % 64 !== 56) padded.push(0)

  // 末尾 8 字节写入位长（小端）
  for (let i = 0; i < 8; i++) {
    // 按 8 位一字节取位长
    padded.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 0xff)
  // 位长写入结束
  }

  // 按 64 字节分块处理
  for (let off = 0; off < padded.length; off += 64) {
    // 本块的 16 个字
    const M = new Array(16)
    // 把 64 字节拼成 16 个小端 32 位字
    for (let i = 0; i < 16; i++) {
      // 四个字节按小端合成一个字
      M[i] = padded[off + i * 4] | (padded[off + i * 4 + 1] << 8) | (padded[off + i * 4 + 2] << 16) | (padded[off + i * 4 + 3] << 24)
    // 字拼装结束
    }

    // 工作变量从状态字复制
    let A = a, B = b, C = c, D = d

    // 每轮左移位数表
    const S = [
      // 左移位数表第 1 组（16 轮）
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      // 左移位数表第 2 组（16 轮）
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      // 左移位数表第 3 组（16 轮）
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      // 左移位数表第 4 组（16 轮）
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
    // 左移位数表结束
    ]

    // 常量表 K：floor(abs(sin(i+1)) * 2^32)
    const K = (() => {
      // 常量容器
      const k = new Array(64)
      // 逐轮计算
      for (let i = 0; i < 64; i++) {
        // 取正弦绝对值放大后取低 32 位
        k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) & 0xffffffff
      // 计算结束
      }
      // 返回常量表
      return k
    // 立即执行函数结束
    })()

    // 32 位循环左移
    function rotl(x, c) {
      // 左移与右移拼接
      return (x << c) | (x >>> (32 - c))
    // rotl 函数体结束
    }

    // 64 轮主循环
    for (let i = 0; i < 64; i++) {
      // 本轮非线性函数值与消息字下标
      let F, g
      // 第 1 组（0~15）
      if (i < 16) {
        // F 函数：选择
        F = (B & C) | (~B & D)
        // 消息字下标
        g = i
      // 第 2 组（16~31）
      } else if (i < 32) {
        // F 函数：选择
        F = (D & B) | (~D & C)
        // 消息字下标
        g = (5 * i + 1) % 16
      // 第 3 组（32~47）
      } else if (i < 48) {
        // F 函数：异或
        F = B ^ C ^ D
        // 消息字下标
        g = (3 * i + 5) % 16
      // 第 4 组（48~63）
      } else {
        // F 函数：或非
        F = C ^ (B | ~D)
        // 消息字下标
        g = (7 * i) % 16
      // 分组结束
      }
      // 本轮左移位数
      const s = S[i]
      // 暂存 D
      const tmp = D
      // D ← C
      D = C
      // C ← B
      C = B
      // B 更新并写回
      B = (B + rotl(A + F + K[i] + M[g], s)) | 0
      // A ← 旧 D
      A = tmp
    // 轮循环结束
    }

    // 累加回状态字 A
    a = (a + A) | 0
    // 累加回状态字 B
    b = (b + B) | 0
    // 累加回状态字 C
    c = (c + C) | 0
    // 累加回状态字 D
    d = (d + D) | 0
  // 分块循环结束
  }

  // 把 32 位整数转 8 位小端十六进制
  function toHex(n) {
    // 输出容器
    let out = ''
    // 逐字节处理
    for (let i = 0; i < 4; i++) {
      // 取当前字节
      const byte = (n >>> (i * 8)) & 0xff
      // 补零成两位十六进制
      out += byte.toString(16).padStart(2, '0')
    // 字节遍历结束
    }
    // 返回十六进制串
    return out
  // toHex 函数体结束
  }

  // 按 A/B/C/D 顺序拼出 32 位摘要
  return toHex(a) + toHex(b) + toHex(c) + toHex(d)
// md5Bytes 函数体结束
}

// 字符串 MD5：先转字节再求摘要
function md5(str) {
  // 转 UTF-8 字节
  const bytes = utf8ToBytes(str)
  // 返回摘要
  return md5Bytes(bytes)
// md5 函数体结束
}

// 脚本所在目录
const __dirname = path.dirname(fileURLToPath(import.meta.url))
// 项目根目录（脚本在 scripts/tools/，需上溯两级）
const ROOT = path.resolve(__dirname, '..', '..')

// 从 bus-number-map.json 读取
console.log('读取 bus-number-map.json ...')
// 编号映射文件路径
const mapFile = path.resolve(ROOT, 'src/static/data/bus-number-map.json')
// 读取原始文本
const mapRaw = fs.readFileSync(mapFile, 'utf8')
// 解析 JSON
const mapData = JSON.parse(mapRaw)

// 完整编号映射表
const byFull = mapData.byFull || {}
// 系统编号映射表（orgId 纯数字 → 完整编号列表），才是后端 busId=MD5(orgBusId) 的真实原像
const byNum = mapData.byNum || {}
// 完整编号总数
const total = Object.keys(byFull).length
// 系统编号总数
const numTotal = Object.keys(byNum).length
// 打印条目数
console.log(`找到 ${total} 条完整编号 / ${numTotal} 条系统编号`)

// 预知 ID 对照表（超现实编号，很小）
const KNOWN_BUS_IDS = {
  // 已知编号 32379 的 MD5
  '32379': '2f9fb60d8cd21c36765ffb4c04a86f35',
  // 已知编号 3240 的 MD5
  '3240': 'd15426b9c324676610fbb01360473ed8',
  // 已知编号 32426 的 MD5
  '32426': 'fac99c77695b5655eefadf78498b8430',
  // 已知编号 3228 的 MD5
  '3228': '040a99f23e8960763e680041c601acab',
  // 已知编号 32195 的 MD5
  '32195': '6623f60e12e3d40244a0a59f4f765695',
  // 已知编号 32415 的 MD5
  '32415': '5003307d211c815c97cc8bada9c6edec',
  // 已知编号 3306 的 MD5
  '3306': '16fc18d787294ad5171100e33d05d4e2'
// 已知对照表结束
}

// MD5 十六进制 → fullNumber
const hashToFull = /* @__PURE__ */ Object.create(null)

// 保留已学习的 8 位掌上公交短哈希（learn-bus-ids.mjs 写入，重新生成时不丢失）
try {
  // 读旧字典
  const prev = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'src/static/data/bus-id-dict.json'), 'utf8'))
  // 只挑 8 位键
  for (const [h, v] of Object.entries(prev.byHash || {})) if (h.length === 8) hashToFull[h] = v
// 首次生成时没有旧文件
} catch (e) { /* 忽略 */ }

// 先加入已知 ID（超现实编号），确保优先级高
for (const [full, hash] of Object.entries(KNOWN_BUS_IDS)) {
  // 写入字典
  hashToFull[hash] = full
// 已知表遍历结束
}

// 已处理计数
let processed = 0
// 处理失败清单
const failed = []
// MD5 碰撞计数
let collisionCount = 0

// 先处理系统编号（orgId 纯数字，与后端 busId 口径一致）
for (const orgId of Object.keys(byNum)) {
  // 跳过空编号
  if (!orgId) continue
  // 求 MD5 并统一小写
  const hash = md5(orgId).toString().toLowerCase()
  // 未占用则写入（已知 ID 优先级最高）
  if (!hashToFull[hash]) {
    // 写入字典
    hashToFull[hash] = orgId
  }
}

// 遍历 byFull，计算每个完整编号的 MD5
for (const full in byFull) {
  // 只处理自有属性
  if (!byFull.hasOwnProperty(full)) continue
  // 跳过空字符串
  if (!full) continue // 跳过空字符串
  // 只处理集团编号：非集团条目以「公司:编号」命名，不参与 MD5 反查
  if (String(full).includes(':')) continue
  // 显式标注为非集团的条目同样跳过
  if (byFull[full].companyKey && byFull[full].companyKey !== 'JT') continue

  // 尝试计算摘要
  try {
    // 求 MD5 并统一小写
    const hash = md5(full).toString().toLowerCase()
    // 该摘要已存在 → 视为碰撞
    if (hashToFull[hash]) {
      // 已有 MD5 碰撞，记录但不覆盖
      collisionCount++
      // 记入失败清单
      failed.push({ full, hash, error: 'collision' })
    // 否则正常写入
    } else {
      // 写入字典
      hashToFull[hash] = full
    // 写入分支结束
    }
    // 已处理计数 +1
    processed++
    // 每 2000 条打印一次进度
    if (processed % 2000 === 0) {
      // 打印进度与百分比
      console.log(`已处理 ${processed}/${total} (${(processed/total*100).toFixed(1)}%)`)
    // 进度打印分支结束
    }
  // 捕获计算异常
  } catch (error) {
    // 记入失败清单（带错误信息）
    failed.push({ full, error: error.message })
  // 异常捕获结束
  }
// 编号遍历结束
}

// 构造输出结构
const dict = {
  // 生成时间
  updated: new Date().toISOString(),
  // 数据来源说明
  source: 'buspedia.top/comp/zek3io/fleet/*（已静态化）',
  // 条目数
  size: Object.keys(hashToFull).length,
  // 摘要 → 编号映射
  byHash: hashToFull
// 字典对象结束
}

// 写入文件（压缩 JSON，保留人类可读格式）
const outFile = path.resolve(ROOT, 'src/static/data/bus-id-dict.json')
// 打印写入提示
console.log('\n写入 bus-id-dict.json ...')
// 写盘（缩进 2 便于人工查看）
fs.writeFileSync(outFile, JSON.stringify(dict, null, 2))

// 最终条目数
const finalSize = Object.keys(hashToFull).length
// 打印完成摘要（条数 / 路径 / 体积）
console.log(`\n✅ 完成：\n  - 生成 ${finalSize} 条 MD5 映射\n  - 输出文件：${outFile}\n  - 文件大小：${(fs.statSync(outFile).size / 1024).toFixed(2)} KB`)

// 有失败条目才告警
if (failed.length) {
  // 打印失败条数
  console.warn(`\n⚠️ 警告：${failed.length} 个编号处理失败`)
  // 打印前 5 条失败样例
  console.warn(failed.slice(0, 5))
// 告警分支结束
}

