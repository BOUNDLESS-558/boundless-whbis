/**
 * 验证 bus-id-dict.json 静态字典的正确性
 * 运行：node scripts/test/test-busid.mjs
 */
// 导入文件读取函数（同步读字典 JSON）
import { readFileSync } from 'node:fs'
// 导入路径模块
import path from 'node:path'
// 导入 URL→文件路径转换工具
import { fileURLToPath } from 'node:url'

// 脚本所在目录
const __dirname = path.dirname(fileURLToPath(import.meta.url))
// 项目根目录（脚本在 scripts/test/，需上溯两级到仓库根）
const ROOT = path.resolve(__dirname, '..', '..')
// 静态字典路径
const DICT_FILE = path.resolve(ROOT, 'src/static/data/bus-id-dict.json')

// 读取并解析字典
console.log('读取 bus-id-dict.json ...')
// 同步读取字典原始文本
const dictRaw = readFileSync(DICT_FILE, 'utf8')
// 解析 JSON
const dict = JSON.parse(dictRaw)

// MD5 → 完整编号映射表
const byHash = dict.byHash || {}
// 字典声明的条目数（回退到实际键数）
const total = dict.size || Object.keys(byHash).length

// 打印字典规模
console.log(`找到 ${total} 条 MD5 映射\n`)

// 测试用例：[hash, expected fullNumber]
const CASES = [
  // 已知车辆（来自 KNOWN_BUS_IDS，超现实编号）
  ['2f9fb60d8cd21c36765ffb4c04a86f35', '32379'],
  // 用例：编号 3240 的 MD5 反查
  ['d15426b9c324676610fbb01360473ed8', '3240'],
  // 用例：编号 32426 的 MD5 反查
  ['fac99c77695b5655eefadf78498b8430', '32426'],
  // 用例：编号 3228 的 MD5 反查
  ['040a99f23e8960763e680041c601acab', '3228'],
  // 用例：编号 32195 的 MD5 反查
  ['6623f60e12e3d40244a0a59f4f765695', '32195'],
  // 用例：编号 32415 的 MD5 反查
  ['5003307d211c815c97cc8bada9c6edec', '32415'],
  // 用例：编号 3306 的 MD5 反查
  ['16fc18d787294ad5171100e33d05d4e2', '3306'],
  // 系统编号 orgId（来自 byNum，后端 busId = MD5(orgBusId) 的真实口径）
  ['2d95666e2649fcfc6e3af75e09f5adb9', '3030'],
  // 真实编号（来自 bus-number-map.json 的 byFull）
  ['22b3e938e79dfb6809a26319ab5f0533', '125G2019'],
  // 用例：编号 125G2020 的 MD5 反查
  ['712de3b529b1d3b500a99bb1854ae70a', '125G2020'],
  // 用例：编号 125G2021 的 MD5 反查
  ['25f62941427b60ee57f63f2da1188b97', '125G2021'],
  // 用例：编号 125G2022 的 MD5 反查
  ['def78b58d633203b19913f6f0c85cbac', '125G2022'],
  // 用例：编号 225G2018 的 MD5 反查
  ['88c13e78ee8b1d84cb1fa015171bc85b', '225G2018'],
  // 用例：编号 225G2019 的 MD5 反查
  ['ecf5eebcf9f01634b560249bb4ef72cc', '225G2019'],
  // 用例：编号 225G2020 的 MD5 反查
  ['8c22956eab955b1108be7b0552c47c9b', '225G2020'],
  // 用例：编号 225G2021 的 MD5 反查
  ['33ac3816fd546a7762c070282f9060bd', '225G2021'],
  // 用例：编号 225G2022 的 MD5 反查
  ['3c635624837c940de0c44776762485ef', '225G2022'],
  // 用例：编号 325G322 的 MD5 反查
  ['4b4f8c96b9a8d09dd3fc7b7c2a6dccaf', '325G322'],
  // 用例：编号 325G323 的 MD5 反查
  ['79fea1caa76e5ea265380411db9e6d33', '325G323'],
  // 用例：编号 325G325 的 MD5 反查
  ['7e3eba16e76fa0c0e783d62de5de8b58', '325G325'],
  // 用例：编号 325G326 的 MD5 反查
  ['de395d522f7f3d9f76486e7478e4113d', '325G326'],
  // 用例：编号 425G2803 的 MD5 反查
  ['90b7bdf9330301143a2d2dcf637bfed1', '425G2803'],
  // 用例：编号 425G2804 的 MD5 反查
  ['d1f659f0054140221cd3b57b3ded2ca5', '425G2804'],
  // 纯数字编号（在未包含完整编号的情况下，应映射到纯数字串）
  // 这些来自 bus-number-map.json 的 byFull 中纯数字的编号（但 byFull 实际只包含完整编号如 125G2019，纯数字编号应不在 byFull 中，但我们在 byHash 中可以有纯数字编号）
  // 为确保完整性，可以加入一些真实纯数字 hash（如有）
]

// 失败用例计数
let failed = 0
// 测试起始时间
const t0 = Date.now()

// 遍历全部测试用例
for (const [hash, expected] of CASES) {
  // 从字典反查明文编号
  const got = byHash[hash]
  // 比对反查结果与期望值
  const ok = got === expected
  // 不一致（失败）分支
  if (!ok) {
    // 失败计数 +1
    failed++
    // 打印失败详情
    console.log(`FAIL  decryptBusId(${hash}) = ${got} (expected ${expected})`)
  // 一致（通过）分支
  } else {
    // 打印通过详情
    console.log(`PASS  ${hash} -> ${got}`)
  // 分支结束
  }
// 用例遍历结束
}

// 计算耗时
const ms = Date.now() - t0
// 打印测试结论（通过/失败）与耗时
console.log(`\n✅ 测试 ${failed === 0 ? '通过' : '失败'}，耗时 ${ms}ms -`)

// 按失败数决定退出码：全通过返回 0
process.exit(failed === 0 ? 0 : 1)
