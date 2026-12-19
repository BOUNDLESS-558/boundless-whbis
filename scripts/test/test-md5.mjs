/**
 * MD5 实现单元测试
 * 运行： node scripts/test/test-md5.mjs
 * 验证手写 MD5 与已知标准值一致（RFC 1321 测试向量 + 接口实测数据）
 */
// 导入文件系统模块（用于以 data URL 方式载入 .ts 源码）
import fs from 'node:fs'
// md5.ts 为前端 ESM，仓库 package.json 无 type:module：用 data: URL 载入（与 scan-foreign.mjs 同法）
const MD5_SRC = fs.readFileSync(new URL('../../src/utils/md5.ts', import.meta.url), 'utf8')
// 以 data URL 方式动态载入 MD5 摘要与逆向枚举实现
const { md5, md5Reverse } = await import('data:text/javascript;base64,' + Buffer.from(MD5_SRC).toString('base64'))

// 测试用例：[原文, 期望 MD5]
const cases = [
  // RFC 1321 官方测试向量
  ['', 'd41d8cd98f00b204e9800998ecf8427e'],
  // RFC 向量：a
  ['a', '0cc175b9c0f1b6a831c399e269772661'],
  // RFC 向量：abc
  ['abc', '900150983cd24fb0d6963f7d28e17f72'],
  // RFC 向量：message digest
  ['message digest', 'f96b697d7cb7938d525a2f31aaf161d0'],
  // RFC 向量：26 个小写字母
  ['abcdefghijklmnopqrstuvwxyz', 'c3fcd3d76192e4007dfb496cca67e13b'],
  // RFC 向量：62 位字母数字
  ['ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', 'd174ab98d277d9f5a5611c2c9f419d9f'],
  // RFC 向量：80 位数字
  ['12345678901234567890123456789012345678901234567890123456789012345678901234567890', '57edf4a22be3c955ac49da2e2107b67a'],
  // 接口实测数据（busId = MD5(orgBusId)）
  ['32379', '2f9fb60d8cd21c36765ffb4c04a86f35'],
  // 实测：自编号 3240
  ['3240', 'd15426b9c324676610fbb01360473ed8'],
  // 实测：自编号 32426
  ['32426', 'fac99c77695b5655eefadf78498b8430'],
  // 实测：自编号 3228
  ['3228', '040a99f23e8960763e680041c601acab'],
  // 实测：自编号 32195
  ['32195', '6623f60e12e3d40244a0a59f4f765695'],
  // 实测：自编号 32415
  ['32415', '5003307d211c815c97cc8bada9c6edec'],
  // 实测：自编号 3306
  ['3306', '16fc18d787294ad5171100e33d05d4e2'],
// 用例表结束
]

// 失败计数
let failed = 0
// 逐个用例校验摘要
for (const [plain, expected] of cases) {
  // 实际摘要
  const got = md5(plain)
  // 是否与期望一致
  const ok = got === expected
  // 失败则累加
  if (!ok) failed++
  // 输出单条结果
  console.log(`${ok ? 'PASS' : 'FAIL'}  md5(${JSON.stringify(plain)}) = ${got}${ok ? '' : `  (expected ${expected})`}`)
// 摘要循环结束
}

// 逆向还原测试
console.log('\n--- md5Reverse ---')
// 仅用接口实测数据（跳过 RFC 纯文本向量）
for (const [plain, hash] of cases.slice(7)) {
  // 逆向枚举还原
  const rev = md5Reverse(hash, 200000)
  // 是否还原成功
  const ok = rev === plain
  // 失败则累加
  if (!ok) failed++
  // 输出单条结果
  console.log(`${ok ? 'PASS' : 'FAIL'}  md5Reverse(${hash.slice(0, 12)}...) = ${rev}${ok ? '' : `  (expected ${plain})`}`)
// 逆向循环结束
}

// 实测线上车辆编号（覆盖 5千~8万 区间，验证枚举范围足够）
console.log('\n--- 线上车辆编号还原 ---')
// 线上实测用例：[自编号, 对应 MD5]
const liveCases = [
  // 线上：自编号 5263
  ['5263', 'cc638784cf213986ec75983a4aa08cdb'],
  // 线上：自编号 5302
  ['5302', 'b7046757c3682a28c5bf2024e57678a0'],
  // 线上：自编号 7908
  ['7908', '42d0c639a21482dcd8e1c447efe87e89'],
  // 线上：自编号 12447
  ['12447', '165fdc9623e63b94742e6dd07b81e45b'],
  // 线上：自编号 22527
  ['22527', '44c2630eab1d5a8bea8cef42cac127cd'],
  // 线上：自编号 52826
  ['52826', 'c370ec3d80532ba4afe5af93000db96e'],
  // 线上：自编号 53144
  ['53144', '57f2b3cf26b3d12b9ecd389b401a1300'],
  // 线上：自编号 72541
  ['72541', 'bed5623adc8b12bc67a4221a5d5cccc4'],
// 线上用例表结束
]
// 逐个线上用例校验
for (const [plain, hash] of liveCases) {
  // 逆向枚举还原
  const rev = md5Reverse(hash, 200000)
  // 是否还原成功
  const ok = rev === plain
  // 失败则累加
  if (!ok) failed++
  // 输出单条结果
  console.log(`${ok ? 'PASS' : 'FAIL'}  md5Reverse(${hash.slice(0, 12)}...) = ${rev}${ok ? '' : `  (expected ${plain})`}`)
// 线上循环结束
}

// 汇总结果
console.log(failed === 0 ? '\nALL TESTS PASSED' : `\n${failed} TEST(S) FAILED`)
// 以退出码反映结果
process.exit(failed === 0 ? 0 : 1)
