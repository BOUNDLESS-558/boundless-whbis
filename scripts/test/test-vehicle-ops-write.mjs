/**
 * 离线回归：验证 /api/vehicle-ops 的批量写入改造。
 *
 * 不连真实数据库：在临时目录造一个 @neondatabase/serverless 的 mock，
 * 再把仓库里的 api/vehicle-ops.ts 复制到该目录并改名为 .mjs 加载 —— Node 从该文件所在目录
 * 向上解析 node_modules，会命中 mock，因此测到的仍是真实 handler 源码。
 * （改扩展名是必要的：package.json 无 "type":"module"，.ts 会被当 CJS 解析而报错。）
 *
 * 断言重点：写库 SQL 条数与车辆数无关（优化核心）、冲突更新语义、
 * 字段归一化、orgId 去重、dailyOnly、鉴权、at 解析。
 *
 * 用法：node scripts/test/test-vehicle-ops-write.mjs
 */
// 引入文件系统模块
import fs from 'node:fs'
// 引入操作系统模块用于创建临时目录
import os from 'node:os'
// 引入路径处理模块
import path from 'node:path'
// 引入严格断言模块
import assert from 'node:assert/strict'
// 引入文件路径与文件 URL 转换工具
import { fileURLToPath, pathToFileURL } from 'node:url'

// 计算仓库根目录路径（脚本在 scripts/test/，需上溯两级到仓库根）
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// 在临时目录创建隔离的测试工作区
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'whbis-ops-test-'))
// 创建记录数据库调用的收集数组
const calls = []
// 将调用数组挂到全局供 mock 写入
globalThis.__opsCalls = calls

// 拼接 mock 数据库包目录路径
const mockDir = path.join(TMP, 'node_modules', '@neondatabase', 'serverless')
// 创建 mock 包目录
fs.mkdirSync(mockDir, { recursive: true })
// 写入 mock 包的 package.json
fs.writeFileSync(
  // 指定 package.json 的写入路径
  path.join(mockDir, 'package.json'),
  // 写入包名版本与模块类型信息
  JSON.stringify({ name: '@neondatabase/serverless', version: '0.0.0-mock', type: 'module', main: 'index.js' }),
// 结束 package.json 写入调用
)
// 写入 mock 包的实现文件
fs.writeFileSync(
  // 指定实现文件的写入路径
  path.join(mockDir, 'index.js'),
  // 定义 mock neon 的模块内容开头
  `export function neon() {
  const sql = async (strings, ...values) => {
    globalThis.__opsCalls.push({ kind: 'tag', text: String(strings && strings.raw ? strings.raw.join('?') : strings), params: values })
    return []
  }
  sql.query = async (text, params) => {
    globalThis.__opsCalls.push({ kind: 'query', text, params })
    return []
  }
  return sql
}
`,
// 结束 mock 实现文件写入调用
)

// 拼接处理器副本所在目录
const handlerDir = path.join(TMP, 'api')
// 创建处理器副本目录
fs.mkdirSync(handlerDir, { recursive: true })
// 指向仓库中的真实处理器源码（TS 迁移后只有 .ts）
const SRC = path.join(ROOT, 'api', 'vehicle-ops.ts')
// 定义处理器副本的目标路径（.mjs 扩展名，让 Node 按 ESM 加载）
const COPY = path.join(handlerDir, 'vehicle-ops.mjs')
// 把真实源码复制到隔离目录
fs.copyFileSync(SRC, COPY)

// 设置模拟数据库连接串
process.env.DATABASE_URL = 'postgresql://mock/mock'
// 动态导入副本处理器模块
const mod = await import(pathToFileURL(COPY).href)
// 取出处理器的默认导出函数
const handler = mod.default

// 定义模拟响应对象工厂
function mockRes() {
  // 返回模拟响应对象字面量
  return {
    // 初始化响应状态码
    statusCode: 0,
    // 初始化响应体
    body: null,
    // 初始化响应头集合
    headers: {},
    // 定义设置响应头的方法
    setHeader(k, v) { this.headers[k] = v; return this },
    // 定义设置状态码的方法
    status(c) { this.statusCode = c; return this },
    // 定义写入 JSON 响应体的方法
    json(o) { this.body = o; return this },
    // 定义结束响应的方法
    end() { return this },
  // 结束响应对象字面量
  }
// 结束 mockRes 工厂函数
}
// 定义构造请求对象的辅助函数
const reqOf = (method, body, headers = {}) => ({ method, body, headers, query: {} })

// 定义构造车辆测试数据的工厂
function bus(i, over = {}) {
  // 返回车辆数据对象字面量
  return {
    // 生成唯一的车辆机构编号
    orgId: `BUS${String(i).padStart(5, '0')}`,
    // 按序号轮换线路号
    lineNo: String(337 + (i % 5)),
    // 填写公司名称
    company: '武汉市公共交通集团有限责任公司一营运公司',
    // 按序号轮换最高速度
    maxSpeed: 40 + (i % 30),
    // 按序号轮换速度样本数
    speedCount: i % 4,
    // 填写上线时间
    onlineAt: '2026-11-26 08:00',
    // 填写下线时间
    offlineAt: '2026-11-26 15:30',
    // 按序号轮换发车次数
    departures: 1 + (i % 3),
    // 初始化换乘线路数组
    transfers: [],
    // 填写所属线路数组
    lines: [String(337 + (i % 5))],
    // 填写样本数
    samples: 1,
    // 展开覆盖参数以定制字段
    ...over,
  // 结束车辆数据对象字面量
  }
// 结束 bus 工厂函数
}

// 定义筛选写库查询调用的方法
const queries = () => calls.filter((c) => c.kind === 'query')
// 定义筛选档案/按日表写入语句的方法（排除保留期清理的 DELETE）
const inserts = () => queries().filter((c) => /INSERT\s+INTO\s+vehicle_ops/i.test(c.text))
// 初始化通过的测试项列表
const passed = []
// 定义执行并登记单项测试的方法
const check = (name, fn) => { fn(); passed.push(name); console.log('  √ ' + name) }

// 进入测试主流程
try {
  // 打印测试标题
  console.log('=== vehicle-ops 批量写入离线回归 ===\n')

  // 1. 空数组不写库
  {
    // 清空数据库调用记录
    calls.length = 0
    // 创建模拟响应对象
    const res = mockRes()
    // 提交空车辆数组请求
    await handler(reqOf('POST', { at: '2026-11-26 15:30', buses: [] }), res)
    // 断言空数组不产生写库 SQL
    check('空 buses → upserted=0 且不写档案 SQL（只做过期清理）', () => {
      // 断言返回写入数为零
      assert.equal(res.body.upserted, 0)
      // 断言没有任何档案写入 SQL（保留期清理的 DELETE 不算写入）
      assert.equal(queries().filter((c) => /INSERT\s+INTO\s+vehicle_ops/i.test(c.text)).length, 0)
    // 结束用例一的断言回调
    })
  // 结束用例一代码块
  }

  // 2. 3 辆车：字段归一化 + 2 条批量 SQL + 语义
  {
    // 清空数据库调用记录
    calls.length = 0
    // 创建模拟响应对象
    const res = mockRes()
    // 提交三辆车的批量写入请求
    await handler(reqOf('POST', {
      // 指定数据时间戳
      at: '2026-11-26 15:30',
      // 构造含异常字段的第二辆车数据
      buses: [bus(1), bus(2, { maxSpeed: '55.5', speedCount: '3', transfers: null, lines: null }), bus(3)],
    // 结束请求体并传入响应对象
    }), res)
    // 取出全部档案写入语句（不含保留期清理 DELETE）
    const q = inserts()
    // 解析第一条查询的 JSON 载荷
    const payload = JSON.parse(q[0] && q[0].params[0])
    // 断言三辆车写入且 SQL 恒为两条
    check('3 辆车 → upserted=3，写库 SQL 恒为 2 条', () => {
      // 断言写入数为三
      assert.equal(res.body.upserted, 3)
      // 断言 SQL 条数为二
      assert.equal(q.length, 2)
      // 断言批量载荷含三条记录
      assert.equal(payload.length, 3)
    // 结束用例二首个断言回调
    })
    // 断言字段归一化处理正确
    check('字段归一化（字符串转数值、null 数组兜底）', () => {
      // 断言字符串速度已转为数值
      assert.equal(payload[1].max_speed, 55.5)
      // 断言字符串样本数已转为数值
      assert.equal(payload[1].speed_count, 3)
      // 断言空换乘数组被兜底
      assert.deepEqual(payload[1].transfers, [])
      // 断言空线路数组被兜底
      assert.deepEqual(payload[1].lines, [])
    // 结束字段归一化断言回调
    })
    // jsonb_to_recordset 按 JSON key 匹配列名：key 写成驼峰会让字段静默变 NULL
    check('payload key 与 jsonb_to_recordset 列定义逐一对应（防静默丢字段）', () => {
      // 提取 SQL 中的列定义文本
      const colText = q[0].text.match(/AS b\(([\s\S]*?)\)\s*ON CONFLICT/)[1]
      // 解析出列名字集合
      const cols = new Set(colText.split(',').map((s) => s.trim().split(/\s+/)[0]))
      // 取载荷对象的全部键
      const keys = Object.keys(payload[0])
      // 逐个断言载荷键都在列定义中
      for (const k of keys) assert.ok(cols.has(k), `payload key "${k}" 不在列定义中，会变 NULL`)
      // 遍历必须具备的关键列
      for (const need of ['org_id', 'line_no', 'max_speed', 'speed_count', 'online_at', 'offline_at']) {
        // 断言必要列都存在
        assert.ok(keys.includes(need), `缺少必要列 ${need}`)
      // 结束必要列检查循环
      }
      // 断言键数量与列数量一致
      assert.equal(keys.length, cols.size)
    // 结束列映射断言回调
    })
    // 断言累计表的累加与极值语义
    check('累计表：累加语义与 GREATEST/LEAST 保留', () => {
      // 断言使用 jsonb_to_recordset 写入
      assert.match(q[0].text, /jsonb_to_recordset\(\$1::jsonb\)/)
      // 断言写入 vehicle_ops 表
      assert.match(q[0].text, /INSERT INTO vehicle_ops \(/)
      // 断言速度样本数采用累加
      assert.match(q[0].text, /speed_count = vehicle_ops\.speed_count \+ EXCLUDED\.speed_count/)
      // 断言最高速度采用 GREATEST 保留
      assert.match(q[0].text, /max_speed = GREATEST\(vehicle_ops\.max_speed, EXCLUDED\.max_speed\)/)
      // 断言上线时间采用 LEAST 保留
      assert.match(q[0].text, /online_at = LEAST\(vehicle_ops\.online_at, EXCLUDED\.online_at\)/)
      // 断言累计写入只带一个参数
      assert.equal(q[0].params.length, 1)
    // 结束累计表断言回调
    })
    // 断言按日表的极值语义与时间戳解析
    check('按日表：累加语义 + NULLIF 空值兜底 + at 解析', () => {
      // 断言写入 vehicle_ops_daily 表
      assert.match(q[1].text, /INSERT INTO vehicle_ops_daily \(/)
      // 断言速度样本数采用累加（每轮超速 +1）
      assert.match(q[1].text, /speed_count = vehicle_ops_daily\.speed_count \+ EXCLUDED\.speed_count/)
      // 断言最高速度取当日最大值
      assert.match(q[1].text, /max_speed = GREATEST\(vehicle_ops_daily\.max_speed, EXCLUDED\.max_speed\)/)
      // 断言上线时间有 NULLIF 空值兜底
      assert.match(q[1].text, /NULLIF\(vehicle_ops_daily\.online_at, ''\)/)
      // 断言日期参数正确
      assert.equal(q[1].params[1], '2026-11-26')
      // 断言时间参数正确
      assert.equal(q[1].params[2], '15:30')
      // 断言按日写入带三个参数
      assert.equal(q[1].params.length, 3)
    // 结束按日表断言回调
    })
  // 结束用例二代码块
  }

  // 3. 核心：2000 辆车 SQL 条数仍是 2
  {
    // 清空数据库调用记录
    calls.length = 0
    // 创建模拟响应对象
    const res = mockRes()
    // 生成两千辆车的测试数据
    const buses = Array.from({ length: 2000 }, (_, i) => bus(i))
    // 记录处理开始时间
    const t0 = Date.now()
    // 提交两千辆车的批量写入请求
    await handler(reqOf('POST', { at: '2026-11-26 15:30', buses }), res)
    // 计算处理器耗时
    const ms = Date.now() - t0
    // 取出全部档案写入语句（不含保留期清理 DELETE）
    const q = inserts()
    // 统计批量载荷总字节数
    const bytes = q.reduce((n, c) => n + String(c.params[0] || '').length, 0)
    // 断言两千辆车仍只写两条 SQL
    check(`2000 辆车 → upserted=2000，SQL 仍为 2 条（旧版需 4000 条）`, () => {
      // 断言写入数为两千
      assert.equal(res.body.upserted, 2000)
      // 断言 SQL 条数为二
      assert.equal(q.length, 2)
      // 断言批量载荷含两千条记录
      assert.equal(JSON.parse(q[0].params[0]).length, 2000)
    // 结束用例三断言回调
    })
    // 打印耗时与载荷体积
    console.log(`     · 本轮 handler 耗时 ${ms}ms，批量 payload 共 ${(bytes / 1024).toFixed(1)} KiB`)
    // 保存统计结果供末尾汇总
    globalThis.__stats = { buses: 2000, sqlCount: q.length, ms, bytes }
  // 结束用例三代码块
  }

  // 4. dailyOnly 只写按日表
  {
    // 清空数据库调用记录
    calls.length = 0
    // 创建模拟响应对象
    const res = mockRes()
    // 以 dailyOnly 模式提交写入请求
    await handler(reqOf('POST', { at: '2026-11-26 15:30', buses: [bus(1)], dailyOnly: true }), res)
    // 断言仅写按日表一条
    check('dailyOnly=true → 只写按日表 1 条', () => {
      // 断言写入数为一
      assert.equal(res.body.upserted, 1)
      // 断言仅有一条档案写入语句
      assert.equal(inserts().length, 1)
      // 断言该调用写入按日表
      assert.match(inserts()[0].text, /INSERT INTO vehicle_ops_daily \(/)
    // 结束用例四断言回调
    })
  // 结束用例四代码块
  }

  // 5. 重复 orgId 去重（批量 ON CONFLICT 不能同批撞两次）
  {
    // 清空数据库调用记录
    calls.length = 0
    // 创建模拟响应对象
    const res = mockRes()
    // 提交含重复编号的车辆请求
    await handler(reqOf('POST', {
      // 指定数据时间戳
      at: '2026-11-26 15:30',
      // 构造两辆同编号一辆异编号的车辆
      buses: [bus(7), bus(7, { maxSpeed: 99 }), bus(8)],
    // 结束请求体并传入响应对象
    }), res)
    // 解析写入载荷
    const payload = JSON.parse(inserts()[0].params[0])
    // 断言重复编号被去重且保留最后一条
    check('重复 orgId → 去重且保留最后一条', () => {
      // 断言写入数为二
      assert.equal(res.body.upserted, 2)
      // 断言载荷只有两条记录
      assert.equal(payload.length, 2)
      // 断言机构编号不重复
      assert.equal(new Set(payload.map((r) => r.org_id)).size, 2)
      // 断言保留最后一条的最高速度
      assert.equal(payload.find((r) => r.org_id === 'BUS00007').max_speed, 99)
    // 结束去重断言回调
    })
  // 结束用例五代码块
  }

  // 6. 鉴权仍生效
  {
    // 保存原有令牌环境变量
    const prev = process.env.VEHICLE_OPS_TOKEN
    // 设置测试用令牌
    process.env.VEHICLE_OPS_TOKEN = 'test-token'
    // 清空数据库调用记录
    calls.length = 0
    // 创建错误令牌的响应对象
    const bad = mockRes()
    // 以错误密钥提交请求
    await handler(reqOf('POST', { buses: [bus(1)] }, { 'x-api-key': 'wrong' }), bad)
    // 创建正确令牌的响应对象
    const okRes = mockRes()
    // 以正确密钥提交请求
    await handler(reqOf('POST', { at: '2026-11-26 15:30', buses: [bus(1)] }, { 'x-api-key': 'test-token' }), okRes)
    // 恢复令牌环境变量
    if (prev === undefined) delete process.env.VEHICLE_OPS_TOKEN
    // 结束环境变量恢复分支
    else process.env.VEHICLE_OPS_TOKEN = prev
    // 断言错误密钥返回 401 正确密钥放行
    check('x-api-key 鉴权：错误 401 / 正确放行', () => {
      // 断言错误请求状态码为 401
      assert.equal(bad.statusCode, 401)
      // 断言正确请求写入数为一
      assert.equal(okRes.body.upserted, 1)
    // 结束鉴权断言回调
    })
  // 结束用例六代码块
  }

  // 7. GET 档案视图未回归
  {
    // 清空数据库调用记录
    calls.length = 0
    // 创建模拟响应对象
    const res = mockRes()
    // 发起 GET 档案请求
    await handler(reqOf('GET', undefined), res)
    // 断言档案视图仍返回更新时间与车辆数组
    check('GET 档案视图仍返回 { updated, buses }', () => {
      // 断言状态码为 200
      assert.equal(res.statusCode, 200)
      // 断言响应体包含 buses 与 updated 字段
      assert.ok('buses' in res.body && 'updated' in res.body)
    // 结束档案视图断言回调
    })
  // 结束用例七代码块
  }

  // 取出保存的统计结果
  const s = globalThis.__stats
  // 打印全部通过项数量
  console.log(`\n=== 全部 ${passed.length} 项通过 ===`)
  // 打印模拟写入规模
  console.log(`· 模拟写入：${s.buses} 辆车 × 2 张表 = ${s.buses * 2} 行记录（upsert）`)
  // 打印 SQL 条数优化幅度
  console.log(`· 写库 SQL：${s.sqlCount} 条（旧实现为 ${s.buses * 2} 条，减少 ${s.buses * 2 - s.sqlCount} 条）`)
  // 声明未连接真实数据库的提示
  console.log('· 注意：本测试使用 mock neon，未连接真实数据库，未写入任何真实数据。')
// 进入 finally 清理块
} finally {
  // 递归删除临时测试目录
  fs.rmSync(TMP, { recursive: true, force: true })
// 结束 finally 清理块
}
