// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// vehicle-ops.ts — 车辆营运档案数据接口（Vercel Serverless + Neon）
// GET：健康检查 / 按日列表 / 单车历史 / 月度归档 / 车辆榜单 / 全市快照
// POST：写营运档案（累计表 + 按日表 + 超速事件）/ 写全市快照
// DELETE：按自编号、按日期、按方向缺失、全量清空
import { neon } from "@neondatabase/serverless";
// 营运档案保留天数（默认 31 天，至少 1 天）
const KEEP_DAYS = Math.max(1, parseInt(process.env.VEHICLE_OPS_KEEP_DAYS, 10) || 31);
// CORS 响应头（允许 GET/POST/DELETE 与 x-api-key）
const CORS = {
  // 允许任意来源
  "Access-Control-Allow-Origin": "*",
  // 允许的方法
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  // 允许的请求头
  "Access-Control-Allow-Headers": "Content-Type, x-api-key"
// CORS 定义结束
};
// 建表初始化 Promise（进程内缓存，避免每次请求重复建表）
let _ensureTable = null;
// 确保所有表 / 索引 / 列存在（并发安全，失败后可重试）
function ensureTable(sql) {
  // 未初始化过才执行
  if (!_ensureTable) {
    // 立即发起初始化并缓存 Promise
    _ensureTable = (async () => {
      // 建累计档案表（自编号为主键）
      await sql`CREATE TABLE IF NOT EXISTS vehicle_ops (
        org_id TEXT PRIMARY KEY,
        line_no TEXT,
        company TEXT,
        max_speed NUMERIC DEFAULT 0,
        speed_count INTEGER DEFAULT 0,
        online_at TEXT,
        offline_at TEXT,
        departures INTEGER DEFAULT 0,
        transfers JSONB DEFAULT '[]'::jsonb,
        lines JSONB DEFAULT '[]'::jsonb,
        samples INTEGER DEFAULT 0,
        updated_at TIMESTAMPTZ DEFAULT now()
      )`;
      // 线路号索引（按线路筛选）
      await sql`CREATE INDEX IF NOT EXISTS idx_vehicle_ops_line_no ON vehicle_ops (line_no)`;
      // 更新时间索引（按时间倒序取最新）
      await sql`CREATE INDEX IF NOT EXISTS idx_vehicle_ops_updated ON vehicle_ops (updated_at DESC)`;
      // 建按日明细表（日期 + 自编号为主键）
      await sql`CREATE TABLE IF NOT EXISTS vehicle_ops_daily (
        date DATE NOT NULL,
        org_id TEXT NOT NULL,
        recorded_at TEXT NOT NULL DEFAULT '',
        line_no TEXT,
        company TEXT,
        max_speed NUMERIC DEFAULT 0,
        speed_count INTEGER DEFAULT 0,
        online_at TEXT,
        offline_at TEXT,
        departures INTEGER DEFAULT 0,
        transfers JSONB DEFAULT '[]'::jsonb,
        lines JSONB DEFAULT '[]'::jsonb,
        samples INTEGER DEFAULT 0,
        updated_at TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (date, org_id)
      )`;
      // 按日表日期索引
      await sql`CREATE INDEX IF NOT EXISTS idx_vod_date ON vehicle_ops_daily (date DESC)`;
      // 按日表公司 + 日期复合索引
      await sql`CREATE INDEX IF NOT EXISTS idx_vod_company_date ON vehicle_ops_daily (company, date DESC)`;
      // 按日表线路 + 日期复合索引
      await sql`CREATE INDEX IF NOT EXISTS idx_vod_line_date ON vehicle_ops_daily (line_no, date DESC)`;
      // 兼容旧库：累计表补 dir 列
      await sql`ALTER TABLE vehicle_ops ADD COLUMN IF NOT EXISTS dir INTEGER`;
      // 兼容旧库：按日表补 dir 列
      await sql`ALTER TABLE vehicle_ops_daily ADD COLUMN IF NOT EXISTS dir INTEGER`;
      // 兼容旧库：累计表补 plan_time 列
      await sql`ALTER TABLE vehicle_ops ADD COLUMN IF NOT EXISTS plan_time TEXT`;
      // 兼容旧库：按日表补 plan_time 列
      await sql`ALTER TABLE vehicle_ops_daily ADD COLUMN IF NOT EXISTS plan_time TEXT`;
      // 建调度记录表（记录每次触发的来源与状态）
      await sql`CREATE TABLE IF NOT EXISTS vehicle_ops_cron (
        id SERIAL PRIMARY KEY,
        trigger_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        source TEXT NOT NULL,
        action_run_id TEXT,
        status TEXT NOT NULL,
        note TEXT,
        consecutive_failures INTEGER DEFAULT 0
      )`;
      // 调度记录按触发时间倒序索引
      await sql`CREATE INDEX IF NOT EXISTS idx_voc_trigger ON vehicle_ops_cron (trigger_at DESC)`;
      // 建超速事件表（日期 + 自编号 + 事件时间为联合主键）
      await sql`CREATE TABLE IF NOT EXISTS vehicle_ops_speed_events (
        date DATE NOT NULL,
        org_id TEXT NOT NULL,
        event_at TEXT NOT NULL,
        speed NUMERIC NOT NULL,
        line_no TEXT,
        created_at TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (date, org_id, event_at)
      )`;
      // 超速事件按自编号 + 日期索引
      await sql`CREATE INDEX IF NOT EXISTS idx_vse_org_date ON vehicle_ops_speed_events (org_id, date DESC)`;
      // 超速事件按日期索引
      await sql`CREATE INDEX IF NOT EXISTS idx_vse_date ON vehicle_ops_speed_events (date DESC)`;
      // 全市车辆实时快照：服务端每 30 分钟扫一份全量位置（含经纬度），前端进入全市视图直接读，
      // 不再由每台设备各自逐方向拉取 1535 次。单行覆盖写，id 恒为 1。
      await sql`CREATE TABLE IF NOT EXISTS city_snapshot (
        id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        snap JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT now()
      )`;
    // 初始化失败时清空缓存，让下次请求可以重试
    })().catch((e) => {
      // 清空缓存
      _ensureTable = null;
      // 错误继续上抛给调用方
      throw e;
    // 初始化 IIFE 结束
    });
  // 未初始化分支结束
  }
  // 返回初始化 Promise
  return _ensureTable;
// ensureTable 结束
}
// 解析采集时间戳 → { date, recordedAt }
function parseAt(at) {
  // 入参转字符串
  const s = String(at || "");
  // 匹配「YYYY-MM-DD HH:MM」形态
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  // 命中则直接拆分
  if (m)
    // 返回日期与时间
    return { date: m[1], recordedAt: m[2] };
  // 未命中则按北京时间补当前时间
  const bj = new Date(Date.now() + 8 * 3600 * 1e3);
  // 两位补零工具
  const p = (n) => String(n).padStart(2, "0");
  // 返回兜底对象
  return {
    // 日期部分
    date: `${bj.getUTCFullYear()}-${p(bj.getUTCMonth() + 1)}-${p(bj.getUTCDate())}`,
    // 时分部分
    recordedAt: `${p(bj.getUTCHours())}:${p(bj.getUTCMinutes())}`
  // 兜底对象结束
  };
// parseAt 结束
}
// 北京时间日期字符串（可回溯 offsetDays 天）
function bjDate(offsetDays = 0) {
  // 当前时间加 8 小时偏移后回退指定天数
  const bj = new Date(Date.now() + 8 * 3600 * 1e3 - offsetDays * 86400 * 1e3);
  // 两位补零工具
  const p = (n) => String(n).padStart(2, "0");
  // 拼成 YYYY-MM-DD
  return `${bj.getUTCFullYear()}-${p(bj.getUTCMonth() + 1)}-${p(bj.getUTCDate())}`;
// bjDate 结束
}
// 清理早于 before 的按日明细与超速事件
async function purgeDaily(sql, before) {
  // 删除按日明细并统计删除行数
  const r = await sql.query(
    // SQL 主体
    "WITH del AS (DELETE FROM vehicle_ops_daily WHERE date < $1::date RETURNING 1) SELECT count(*)::int AS n FROM del",
    // 参数
    [before]
  // 删除超速事件
  );
  // 返回删除行数
  await sql.query("DELETE FROM vehicle_ops_speed_events WHERE date < $1::date", [before]);
  // purgeDaily 结束
  return r[0] && Number(r[0].n) || 0;
// purgeDaily 函数体结束
}
// 数据库行 → 前端对象（daily 为 true 时补日期与记录时间）
function toRow(r, daily = false) {
  // 输出对象
  const out = {
    // 自编号
    orgId: r.org_id,
    // 线路号
    lineNo: r.line_no,
    // 公司
    company: r.company,
    // 最高车速
    maxSpeed: Number(r.max_speed),
    // 超速次数
    speedCount: Number(r.speed_count),
    // 计划发车时间
    planTime: String(r.plan_time || ""),
    // 上线时间
    onlineAt: r.online_at,
    // 下线时间
    offlineAt: r.offline_at,
    // 发车次数
    departures: Number(r.departures),
    // 调配记录
    transfers: r.transfers,
    // 配属线路
    lines: r.lines,
    // 采样次数
    samples: Number(r.samples),
    // 方向（null 表示未知）
    dir: r.dir === null || r.dir === void 0 ? null : Number(r.dir)
  // 输出对象结束
  };
  // 按日记录需要补日期字段
  if (daily) {
    // 日期转 YYYY-MM-DD
    out.date = r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date || "");
    // 记录时间（HH:MM）
    out.recordedAt = String(r.recorded_at || "");
  // 按日分支结束
  }
  // 返回对象
  return out;
// toRow 结束
}
// 通过 GitHub API 触发 vehicle-ops 工作流
async function dispatchGitHub() {
  // 读取 GitHub 令牌
  const token = process.env.GITHUB_TOKEN;
  // 未配置令牌则直接失败
  if (!token)
    // 返回未配置错误
    return { github: { ok: false, error: "Vercel \u672A\u914D GITHUB_TOKEN" } };
  // 请求可能抛错
  try {
    // 调用 workflow_dispatch 接口
    const res = await fetch("https://api.github.com/repos/BOUNDLESS-558/boundless-whbis/actions/workflows/vehicle-ops.yml/dispatches", {
      // 方法 POST
      method: "POST",
      // 请求头
      headers: {
        // Bearer 令牌
        Authorization: `Bearer ${token}`,
        // GitHub JSON 媒体类型
        Accept: "application/vnd.github+json",
        // API 版本
        "X-GitHub-Api-Version": "2022-11-28",
        // 自定义 UA（GitHub 要求）
        "User-Agent": "whbis-vercel-cron",
        // JSON 请求体
        "Content-Type": "application/json"
      // 请求头结束
      },
      // 指定在 main 分支运行
      body: JSON.stringify({ ref: "main" })
    // 请求体结束
    });
    // 非 2xx 视为失败
    if (!res.ok)
      // 返回状态码与错误摘要
      return { github: { ok: false, status: res.status, error: (await res.text()).slice(0, 160) } };
    // 成功
    return { github: { ok: true, status: res.status } };
  // 请求异常分支
  } catch (e) {
    // 返回异常信息
    return { github: { ok: false, error: String(e && e.message || e) } };
  // catch 结束
  }
// dispatchGitHub 结束
}
// 记录一次调度触发（含连续失败计数）
async function recordTrigger(sql, res, body, extra = {}) {
  // 触发来源（默认 cf）
  const source = String(body && body.source || "cf");
  // 备注
  const note = String(body && body.note || "");
  // 附加信息并入备注
  const noteFull = Object.keys(extra).length ? `${note} ${JSON.stringify(extra)}` : note;
  // 写入调度记录
  const rows = await sql`
    INSERT INTO vehicle_ops_cron (trigger_at, source, status, note)
    VALUES (now(), ${source}, 'triggered', ${noteFull})
    RETURNING trigger_at
  `;
  // 查最后一次写库时间
  const lastWrite = await sql`SELECT max(updated_at) AS t FROM vehicle_ops`;
  // 转 Date（无则 null）
  const lastWriteAt = lastWrite[0] && lastWrite[0].t ? new Date(lastWrite[0].t) : null;
  // 连续失败计数初值
  let cf = 0;
  // 有写库时间才统计
  if (lastWriteAt) {
    // 统计最后一次写库之后的触发次数
    const r = await sql`SELECT count(*)::int AS n FROM vehicle_ops_cron
      WHERE trigger_at > ${lastWriteAt} AND id < (SELECT max(id) FROM vehicle_ops_cron)`;
    // 取计数
    cf = r[0] ? Number(r[0].n) : 0;
    // 回写连续失败次数
    await sql`UPDATE vehicle_ops_cron SET consecutive_failures = ${cf}
      WHERE trigger_at = ${rows[0].trigger_at}
        AND id = (SELECT max(id) FROM vehicle_ops_cron WHERE trigger_at = ${rows[0].trigger_at})`;
  // 回写结束
  }
  // 返回调度结果
  return res.status(200).json({ ok: true, triggerAt: rows[0].trigger_at, consecutiveFailures: cf, ...extra });
// recordTrigger 结束
}
// 健康检查：返回调度与写库的延迟情况
async function getHealth(sql, res) {
  // 最近一次调度记录
  const trig = await sql`SELECT trigger_at, source, status, consecutive_failures
    FROM vehicle_ops_cron ORDER BY trigger_at DESC LIMIT 1`;
  // 累计表写库时间与行数
  const wr = await sql`SELECT max(updated_at) AS t, count(*)::int AS n FROM vehicle_ops`;
  // 今日按日记录数
  const today = await sql`SELECT count(*)::int AS n FROM vehicle_ops_daily WHERE date = ${bjDate(0)}::date`;
  // 写库时间转 Date
  const lastWriteAt = wr[0] && wr[0].t ? new Date(wr[0].t) : null;
  // 当前时间
  const now = /* @__PURE__ */ new Date();
  // 调度滞后分钟数
  const triggerBehind = trig[0] ? Math.round((now - new Date(trig[0].trigger_at)) / 6e4) : null;
  // 写库滞后分钟数
  const writeBehind = lastWriteAt ? Math.round((now - lastWriteAt) / 6e4) : null;
  // 调度距今分钟数
  const triggerAgeMin = trig[0] ? (now.getTime() - new Date(trig[0].trigger_at).getTime()) / 6e4 : 0;
  // 本次调度之后是否已有写库
  const writeAfterTrigger = !!lastWriteAt && !!trig[0] && lastWriteAt.getTime() >= new Date(trig[0].trigger_at).getTime();
  // 健康判据：有写库且（无调度记录 或 写库晚于调度 或 调度在 3 分钟内）
  const ok = !!lastWriteAt && (!trig[0] || writeAfterTrigger || triggerAgeMin < 3);
  // 返回健康报告
  return res.status(200).json({
    // 是否健康
    ok,
    // 最近调度时间
    lastTriggerAt: trig[0] ? trig[0].trigger_at : null,
    // 最近写库时间
    lastWriteAt: lastWriteAt ? lastWriteAt.toISOString() : null,
    // 调度滞后分钟
    triggerBehindMin: triggerBehind,
    // 写库滞后分钟
    writeBehindMin: writeBehind,
    // 累计表总行数
    rowsTotal: wr[0] ? Number(wr[0].n) : 0,
    // 今日行数
    rowsToday: today[0] ? Number(today[0].n) : 0,
    // 连续失败次数
    consecutiveFailures: trig[0] ? Number(trig[0].consecutive_failures || 0) : 0,
    // 检查时间
    checkedAt: now.toISOString()
  // 报告对象结束
  });
// getHealth 结束
}
// 单车历史：按日明细 + 累计档案 + 当日超速事件
async function getVehicleHistory(sql, res, q) {
  // 自编号参数
  const orgId = String(q.orgId || "").trim();
  // 必填校验
  if (!orgId)
    // 返回参数缺失
    return res.status(400).json({ error: "orgId required" });
  // WHERE 子句集合
  const where = [];
  // SQL 参数集合
  const params = [];
  // 追加一个条件（? 占位自动替换为 $n）
  const add = (clause, ...values) => {
    // 当前子句
    let out = clause;
    // 逐个替换占位符
    for (const v of values) {
      // 压入参数
      params.push(v);
      // 替换为 $n
      out = out.replace("?", `$${params.length}`);
    // 子句替换结束
    }
    // 收入条件集合
    where.push(out);
  // 追加结束
  };
  // 必带自编号条件
  add("org_id = ?", orgId);
  // 有起始日期则加下界
  if (q.from)
    // 加日期下界
    add("date >= ?::date", q.from);
  // 有结束日期则加上界
  if (q.to)
    // 加日期上界
    add("date <= ?::date", q.to);
  // 查询按日明细
  const rows = await sql.query(
    // SQL 主体（显式列，日期格式化为字符串）
    `SELECT to_char(date, 'YYYY-MM-DD') AS date, line_no, company, max_speed, speed_count,
            online_at, offline_at, departures, transfers, lines, samples, recorded_at, dir
     FROM vehicle_ops_daily
     WHERE ${where.join(" AND ")}
     ORDER BY date DESC, recorded_at DESC`,
    // 参数
    params
  // 查询结束
  );
  // 查累计档案
  const cum = await sql`SELECT * FROM vehicle_ops WHERE org_id = ${orgId} LIMIT 1`;
  // 取累计记录
  const c = cum[0] || null;
  // 按日无记录但累计有档案时，用累计补一条兜底
  if (!rows.length && c) {
    // 累计更新时间 ISO 串
    const iso = c.updated_at ? new Date(c.updated_at).toISOString() : "";
    // 补一条伪按日记录
    rows.push({
      // 日期
      date: iso ? iso.slice(0, 10) : bjDate(0),
      // 线路号
      line_no: c.line_no || "",
      // 公司
      company: c.company || "",
      // 最高车速
      max_speed: Number(c.max_speed) || 0,
      // 超速次数
      speed_count: Number(c.speed_count) || 0,
      // 上线时间
      online_at: c.online_at || "",
      // 下线时间
      offline_at: c.offline_at || "",
      // 发车次数
      departures: Number(c.departures) || 0,
      // 调配记录
      transfers: c.transfers || [],
      // 配属线路
      lines: c.lines || [],
      // 采样次数
      samples: Number(c.samples) || 0,
      // 记录时间
      recorded_at: iso ? iso.slice(11, 16) : "",
      // 方向
      dir: c.dir == null ? null : Number(c.dir)
    // 伪记录结束
    });
  // 兜底分支结束
  }
  // 查超速事件（按日聚合为 JSON）
  const evRows = await sql.query(
    // SQL 主体
    `SELECT to_char(date, 'YYYY-MM-DD') AS date,
            json_agg(json_build_object('at', event_at, 'speed', speed, 'lineNo', line_no)
                     ORDER BY event_at) AS events
     FROM vehicle_ops_speed_events
     WHERE org_id = $1
     GROUP BY date`,
    // 参数
    [orgId]
  // 查询结束
  );
  // 日期 → 事件数组 映射
  const evByDate = {};
  // 逐日填充
  for (const row of evRows)
    // 存映射
    evByDate[row.date] = row.events || [];
  // 返回单车历史
  return res.status(200).json({
    // 自编号
    orgId,
    // 公司（累计优先）
    company: c ? c.company : rows[0] ? rows[0].company : "",
    // 线路号（累计优先）
    lineNo: c && c.line_no || rows[0] && rows[0].line_no || "",
    // 计划发车时间（累计优先）
    planTime: c && c.plan_time || rows[0] && rows[0].plan_time || "",
    // 累计表的 transfers 是完整历史（含配属变更检测），按日表可能只有采样轮的记录
    transfers: Array.isArray(c && c.transfers) ? c.transfers : [],
    // 调配次数
    transferCount: Array.isArray(c && c.transfers) ? c.transfers.length : rows.reduce((n, r) => n + (r.transfers || []).length, 0),
    // 最高车速（累计）
    maxSpeed: c ? Number(c.max_speed) : 0,
    // 累计超速次数
    totalSpeedCount: c ? Number(c.speed_count) : 0,
    // 累计发车次数
    totalDepartures: c ? Number(c.departures) : 0,
    // 按日明细
    days: rows.map((r) => ({
      // 日期
      date: r.date,
      // 线路号
      lineNo: r.line_no,
      // 记录时间
      recordedAt: r.recorded_at,
      // 当日最高车速
      maxSpeed: Number(r.max_speed),
      // 当日超速次数
      speedCount: Number(r.speed_count),
      // 当日发车次数
      departures: Number(r.departures),
      // 当日调配记录
      transfers: r.transfers || [],
      // 当日配属线路
      lines: r.lines || [],
      // 当日采样次数
      samples: Number(r.samples),
      // 方向
      dir: r.dir === null || r.dir === void 0 ? null : Number(r.dir),
      // 当日超速事件
      speedEvents: evByDate[r.date] || []
      // 当日超速事件明细 [{at, speed, lineNo}]
    })),
    // 最近更新时间
    updated: rows.length ? String(rows[0].recorded_at || "") : ""
  // 返回对象结束
  });
// getVehicleHistory 结束
}
// 按日列表查询（多条件筛选 + 分页）
async function getDaily(sql, res, q) {
  // WHERE 子句集合
  const where = [];
  // SQL 参数集合
  const params = [];
  // 追加一个条件（? 占位自动替换为 $n）
  const add = (clause, ...values) => {
    // 当前子句
    let out = clause;
    // 逐个替换占位符
    for (const v of values) {
      // 压入参数
      params.push(v);
      // 替换为 $n
      out = out.replace("?", `$${params.length}`);
    // 子句替换结束
    }
    // 收入条件集合
    where.push(out);
  // 追加结束
  };
  // 指定日期
  if (q.date)
    // 精确到某天
    add("date = ?::date", q.date);
  // 否则按年份筛选
  else if (q.year)
    // 按年筛选
    add("EXTRACT(YEAR FROM date) = ?", Number(q.year));
  // 有月份且未指定日期
  if (q.month && !q.date)
    // 按月筛选
    add("EXTRACT(MONTH FROM date) = ?", Number(q.month));
  // 有公司筛选
  if (q.company)
    // 公司模糊匹配
    add("company ILIKE '%' || ? || '%'", q.company);
  // 有线路筛选
  if (q.line)
    // 线路号精确或配属线路 JSON 内包含
    add("(line_no = ? OR lines::text LIKE '%' || ? || '%')", q.line, q.line);
  // 有关键词
  if (q.keyword)
    // 关键词同时匹配自编号 / 线路号 / 公司
    add(
      // SQL 主体
      "(org_id ILIKE '%' || ? || '%' OR line_no ILIKE '%' || ? || '%' OR company ILIKE '%' || ? || '%')",
      // 关键词 1
      q.keyword,
      // 关键词 2
      q.keyword,
      // 关键词 3
      q.keyword
    // 条件结束
    );
  // 只看有超速的记录
  if (q.speedOnly === "1")
    // 超速次数大于 0
    add("speed_count > 0");
  // 只看有调配的记录
  if (q.transferOnly === "1")
    // 调配记录非空
    add("jsonb_array_length(COALESCE(transfers, '[]'::jsonb)) > 0");
  // 拼出 WHERE 子句（无条件则空串）
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  // 统计总条数
  const countRes = await sql.query(`SELECT count(*)::int AS total FROM vehicle_ops_daily ${whereSql}`, params);
  // 总条数
  const total = countRes[0] ? Number(countRes[0].total) : 0;
  // 分页 SQL 片段
  let limitSql = "";
  // 非全量导出才分页
  if (q.all !== "1") {
    // 每页条数（1~500，默认 20）
    const pageSize = Math.min(500, Math.max(1, parseInt(q.pageSize, 10) || 20));
    // 页码（至少 1）
    const page = Math.max(1, parseInt(q.page, 10) || 1);
    // 追加 LIMIT / OFFSET 参数
    params.push(pageSize, (page - 1) * pageSize);
    // 拼出 LIMIT / OFFSET 片段
    limitSql = ` LIMIT $${params.length - 1} OFFSET $${params.length}`;
  // 分页分支结束
  }
  // 查询当页数据
  const rows = await sql.query(
    // SQL 主体
    `SELECT * FROM vehicle_ops_daily ${whereSql} ORDER BY date DESC, recorded_at DESC, max_speed DESC${limitSql}`,
    // 参数
    params
  // 查询结束
  );
  // 最近更新时间
  const updated = rows.length ? String(rows[0].updated_at || "") : "";
  // 可选日期列表
  const days = (await sql`SELECT to_char(date, 'YYYY-MM-DD') AS d FROM vehicle_ops_daily GROUP BY date ORDER BY date DESC`).map((r) => r.d).filter(Boolean);
  // 可选公司列表
  const companies = (await sql`SELECT DISTINCT company FROM vehicle_ops_daily WHERE company IS NOT NULL AND company <> '' ORDER BY company`).map((r) => r.company).filter(Boolean);
  // 可选线路列表
  const lines = (await sql`SELECT DISTINCT line_no FROM vehicle_ops_daily WHERE line_no IS NOT NULL AND line_no <> '' ORDER BY line_no`).map((r) => r.line_no).filter(Boolean);
  // 返回列表结果
  return res.status(200).json({ total, updated, days, companies, lines, rows: rows.map((r) => toRow(r, true)) });
// getDaily 结束
}
// 车辆记录的列定义（累计表与按日表共用，供 jsonb_to_recordset 解析）
const RECORD_COLS = `org_id TEXT, line_no TEXT, company TEXT, max_speed NUMERIC, speed_count INTEGER,
    online_at TEXT, offline_at TEXT, departures INTEGER, transfers JSONB, lines JSONB, samples INTEGER, dir INTEGER`;
// 累计表 upsert：按自编号累加超速 / 发车 / 采样，调配记录合并去重
const UPSERT_CUMULATIVE = `
  INSERT INTO vehicle_ops (
    org_id, line_no, company, max_speed, speed_count,
    online_at, offline_at, departures, transfers, lines, samples, dir, updated_at
  )
  SELECT
    b.org_id, b.line_no, b.company, b.max_speed, b.speed_count,
    b.online_at, b.offline_at, b.departures, b.transfers, b.lines, b.samples, b.dir, now()
  FROM jsonb_to_recordset($1::jsonb) AS b(${RECORD_COLS})
  ON CONFLICT (org_id) DO UPDATE SET
    line_no = EXCLUDED.line_no,
    dir = COALESCE(EXCLUDED.dir, vehicle_ops.dir),
    company = EXCLUDED.company,
    max_speed = GREATEST(vehicle_ops.max_speed, EXCLUDED.max_speed),
    speed_count = vehicle_ops.speed_count + EXCLUDED.speed_count,
    online_at = LEAST(vehicle_ops.online_at, EXCLUDED.online_at),
    offline_at = GREATEST(vehicle_ops.offline_at, EXCLUDED.offline_at),
    departures = vehicle_ops.departures + EXCLUDED.departures,
    -- \u8C03\u914D\u5386\u53F2\u5FC5\u987B\u5408\u5E76\u53BB\u91CD\uFF0C\u4E0D\u80FD EXCLUDED \u8986\u76D6\uFF1A\u91C7\u96C6\u811A\u672C\u6BCF\u8F6E\u53EA\u5E26\u672C\u8F6E\u65B0\u68C0\u6D4B\u5230\u7684
    -- transfers\uFF0C\u76F4\u63A5\u8986\u76D6\u4F1A\u8BA9\u8DE8\u8F6E\u6B21\u7684\u8C03\u914D\u8BB0\u5F55\u5168\u90E8\u4E22\u5931\u3002
    transfers = (
      SELECT COALESCE(jsonb_agg(e ORDER BY e->>'at'), '[]'::jsonb)
      FROM (
        SELECT DISTINCT ON (e->>'from', e->>'to', e->>'at') e
        FROM jsonb_array_elements(
          COALESCE(vehicle_ops.transfers, '[]'::jsonb) || COALESCE(EXCLUDED.transfers, '[]'::jsonb)
        ) AS e
      ) u
    ),
    lines = EXCLUDED.lines,
    samples = vehicle_ops.samples + EXCLUDED.samples,
    updated_at = now()
`;
// 按日表 upsert：按 (日期, 自编号) 累加当日统计
const UPSERT_DAILY = `
  INSERT INTO vehicle_ops_daily (
    date, org_id, recorded_at, line_no, company, max_speed, speed_count,
    online_at, offline_at, departures, transfers, lines, samples, dir, updated_at
  )
  SELECT
    $2::date, b.org_id, $3::text, b.line_no, b.company, b.max_speed, b.speed_count,
    b.online_at, b.offline_at, b.departures, b.transfers, b.lines, b.samples, b.dir, now()
  FROM jsonb_to_recordset($1::jsonb) AS b(${RECORD_COLS})
  ON CONFLICT (date, org_id) DO UPDATE SET
    recorded_at = EXCLUDED.recorded_at,
    line_no = EXCLUDED.line_no,
    dir = COALESCE(EXCLUDED.dir, vehicle_ops_daily.dir),
    company = EXCLUDED.company,
    max_speed = GREATEST(vehicle_ops_daily.max_speed, EXCLUDED.max_speed),
    -- \u5929\u7D2F\u8BA1\uFF1A\u6BCF\u8F6E\u91C7\u96C6\u82E5\u8D85\u901F\u5219 +1\uFF08\u5355\u8F6E speed_count \u4E3A 0/1\uFF09\uFF0C\u4E0D\u518D\u53D6 MAX\uFF08\u6C38\u8FDC\u53EA\u663E\u793A 1\uFF09
    speed_count = vehicle_ops_daily.speed_count + EXCLUDED.speed_count,
    online_at = LEAST(
      COALESCE(NULLIF(vehicle_ops_daily.online_at, ''), EXCLUDED.online_at), EXCLUDED.online_at
    ),
    offline_at = GREATEST(vehicle_ops_daily.offline_at, EXCLUDED.offline_at),
    departures = vehicle_ops_daily.departures + EXCLUDED.departures,
    -- \u540C\u7D2F\u8BA1\u8868\uFF1A\u6309\u65E5\u8C03\u914D\u8BB0\u5F55\u4E5F\u5408\u5E76\u53BB\u91CD\uFF0C\u907F\u514D\u65B0\u4E00\u8F6E\u91C7\u6837\u628A\u5F53\u5929\u65E9\u4E9B\u65F6\u5019\u7684\u8C03\u914D\u62B9\u6389
    transfers = (
      SELECT COALESCE(jsonb_agg(e ORDER BY e->>'at'), '[]'::jsonb)
      FROM (
        SELECT DISTINCT ON (e->>'from', e->>'to', e->>'at') e
        FROM jsonb_array_elements(
          COALESCE(vehicle_ops_daily.transfers, '[]'::jsonb) || COALESCE(EXCLUDED.transfers, '[]'::jsonb)
        ) AS e
      ) u
    ),
    lines = EXCLUDED.lines,
    samples = GREATEST(vehicle_ops_daily.samples, EXCLUDED.samples),
    updated_at = now()
`;
// 入参车辆数组 → 数据库行数组（按自编号去重，后写覆盖先写）
function normalizeBuses(buses) {
  // 自编号 → 行 映射
  const map = /* @__PURE__ */ new Map();
  // 逐车处理
  for (const b of buses || []) {
    // 自编号
    const orgId = String(b && b.orgId || "");
    // 无自编号则跳过
    if (!orgId)
      // 下一辆
      continue;
    // 写入（同自编号后者覆盖前者）
    map.set(orgId, {
      // 自编号
      org_id: orgId,
      // 线路号
      line_no: String(b && b.lineNo || ""),
      // 公司
      company: String(b && b.company || ""),
      // 最高车速
      max_speed: Number(b && b.maxSpeed) || 0,
      // 超速次数
      speed_count: Number(b && b.speedCount) || 0,
      // 上线时间
      online_at: String(b && b.onlineAt || ""),
      // 下线时间
      offline_at: String(b && b.offlineAt || ""),
      // 发车次数
      departures: Number(b && b.departures) || 0,
      // 调配记录
      transfers: Array.isArray(b && b.transfers) ? b.transfers : [],
      // 配属线路
      lines: Array.isArray(b && b.lines) ? b.lines : [],
      // 采样次数
      samples: Number(b && b.samples) || 0,
      // 方向（仅接受 0 / 1）
      dir: b && (b.dir === 0 || b.dir === 1 || b.dir === "0" || b.dir === "1") ? Number(b.dir) : null
    // 行对象结束
    });
  // 循环结束
  }
  // 返回行数组
  return Array.from(map.values());
// normalizeBuses 结束
}
// 写入车辆档案（累计表 + 按日表）
async function upsertBuses(sql, buses, { date, recordedAt, dailyOnly = false } = {}) {
  // 归一化入参
  const rows = normalizeBuses(buses);
  // 无数据直接返回 0
  if (!rows.length)
    // 返回 0
    return 0;
  // JSON 序列化后作为参数传递
  const payload = JSON.stringify(rows);
  // 非仅写按日时才更新累计表
  if (!dailyOnly)
    // 写累计表
    await sql.query(UPSERT_CUMULATIVE, [payload]);
  // 始终写按日表
  await sql.query(UPSERT_DAILY, [payload, date, recordedAt]);
  // 返回写入行数
  return rows.length;
// upsertBuses 结束
}
// 月度归档：按月汇总累计档案 + 按日明细 + 超速事件
async function getArchive(sql, res, q) {
  // 月份参数
  const month = String(q.month || "");
  // 格式校验 YYYY-MM
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    // 返回格式错误
    return res.status(400).json({ error: "month must be YYYY-MM" });
  // 拆分年与月
  }
  // 月份起始日
  const [yy, mm] = month.split("-").map(Number);
  // 月份结束日（下月第 0 天）
  const from = `${month}-01`;
  // 查该月按日明细
  const to = new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  // SQL 主体
  const daily = await sql.query(
    // 参数
    "SELECT * FROM vehicle_ops_daily WHERE date >= $1::date AND date <= $2::date ORDER BY date ASC, org_id ASC",
    // 查询结束
    [from, to]
  // 超速事件初值
  );
  // 事件表可能尚未建立
  let events = [];
  // 查该月超速事件
  try {
    // SQL 主体
    events = await sql.query(
      // 参数
      "SELECT date, org_id, event_at, speed, line_no FROM vehicle_ops_speed_events WHERE date >= $1::date AND date <= $2::date ORDER BY date ASC, org_id ASC, event_at ASC",
      // 查询结束
      [from, to]
    // 异常分支
    );
  // 忽略（老库无该表时按空处理）
  } catch (e) {
  // catch 结束
  }
  // 查全部累计档案
  const cumulative = await sql.query("SELECT * FROM vehicle_ops ORDER BY org_id ASC");
  // 自编号 → 归档条目
  const byOrg = {};
  // 取或创建归档条目
  const put = (orgId) => {
    // 首次出现则初始化
    if (!byOrg[orgId])
      // 初始化条目
      byOrg[orgId] = {
        // 自编号
        orgId,
        // 线路号
        lineNo: "",
        // 公司
        company: "",
        // 配属线路
        lines: [],
        // 最高车速
        maxSpeed: 0,
        // 超速次数
        speedCount: 0,
        // 上线时间
        onlineAt: "",
        // 下线时间
        offlineAt: "",
        // 发车次数
        departures: 0,
        // 调配记录
        transfers: [],
        // 按日明细
        days: {}
      // 条目初始化结束
      };
    // 返回条目
    return byOrg[orgId];
  // put 结束
  };
  // 取较早时间（空值容错）
  const minAt = (a, b) => a && (!b || a < b) ? a : b || a;
  // 取较晚时间（空值容错）
  const maxAt = (a, b) => a && (!b || a > b) ? a : b || a;
  // 合并调配记录（按 from|to|at 去重）
  const mergeTransfers = (old, add) => {
    // 已存在记录集合
    const seen = new Set((old || []).map((t) => `${t.from}|${t.to}|${t.at}`));
    // 逐条尝试加入
    for (const t of add || []) {
      // 去重键
      const k = `${t.from}|${t.to}|${t.at}`;
      // 新记录才加入
      if (!seen.has(k)) {
        // 登记键
        seen.add(k);
        // 追加记录
        old.push(t);
      // 加入分支结束
      }
    // 循环结束
    }
  // mergeTransfers 结束
  };
  // 先合并累计档案
  for (const r of cumulative) {
    // 取或创建条目
    const v = put(r.org_id);
    // 线路号（空值不覆盖）
    v.lineNo = r.line_no || v.lineNo;
    // 公司（空值不覆盖）
    v.company = r.company || v.company;
    // 配属线路
    v.lines = r.lines || v.lines;
    // 最高车速取大
    v.maxSpeed = Math.max(v.maxSpeed, Number(r.max_speed) || 0);
    // 上线时间取早
    v.onlineAt = minAt(v.onlineAt, r.online_at);
    // 下线时间取晚
    v.offlineAt = maxAt(v.offlineAt, r.offline_at);
    // 发车次数累加
    v.departures += Number(r.departures) || 0;
    // 合并调配记录
    mergeTransfers(v.transfers, r.transfers);
  // 累计循环结束
  }
  // 再合并按日明细
  for (const r of daily) {
    // 日期转 YYYY-MM-DD
    const d = r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date || "");
    // 取或创建条目
    const v = put(r.org_id);
    // 线路号（空值不覆盖）
    v.lineNo = r.line_no || v.lineNo;
    // 公司（空值不覆盖）
    v.company = r.company || v.company;
    // 配属线路（空则不覆盖）
    v.lines = r.lines && r.lines.length ? r.lines : v.lines;
    // 最高车速取大
    v.maxSpeed = Math.max(v.maxSpeed, Number(r.max_speed) || 0);
    // 超速次数累加
    v.speedCount += Number(r.speed_count) || 0;
    // 上线时间取早
    v.onlineAt = minAt(v.onlineAt, r.online_at);
    // 下线时间取晚
    v.offlineAt = maxAt(v.offlineAt, r.offline_at);
    // 发车次数累加
    v.departures += Number(r.departures) || 0;
    // 合并调配记录
    mergeTransfers(v.transfers, r.transfers);
    // 当日明细
    v.days[d] = {
      // 日期
      date: d,
      // 线路号
      lineNo: r.line_no || "",
      // 记录时间
      recordedAt: String(r.recorded_at || ""),
      // 当日超速次数
      speedCount: Number(r.speed_count) || 0,
      // 当日最高车速
      maxSpeed: Number(r.max_speed) || 0,
      // 上线时间
      onlineAt: r.online_at || "",
      // 下线时间
      offlineAt: r.offline_at || "",
      // 当日发车次数
      departures: Number(r.departures) || 0,
      // 当日调配记录
      transfers: r.transfers || []
    // 当日明细结束
    };
  // 按日循环结束
  }
  // 自编号|日期 → 事件列表
  const eventMap = {};
  // 逐条事件分组
  for (const e of events) {
    // 日期转 YYYY-MM-DD
    const d = e.date instanceof Date ? e.date.toISOString().slice(0, 10) : String(e.date || "");
    // 分组键
    const key = `${e.org_id}|${d}`;
    // 首次出现则建数组
    if (!eventMap[key])
      // 建空数组
      eventMap[key] = [];
    // 推入事件（时间 / 车速 / 线路号）
    eventMap[key].push({ at: String(e.event_at || ""), speed: Number(e.speed) || 0, lineNo: e.line_no || "" });
  // 事件循环结束
  }
  // 把事件挂到对应日期的明细上
  for (const [key, list] of Object.entries(eventMap)) {
    // 拆出自编号与日期
    const [orgId, d] = key.split("|");
    // 取或创建条目
    const v = put(orgId);
    // 该日无明细则补一条空明细
    if (!v.days[d])
      // 补空明细
      v.days[d] = { date: d, lineNo: "", recordedAt: "", speedCount: 0, maxSpeed: 0, onlineAt: "", offlineAt: "", departures: 0, transfers: [] };
    // 挂上事件列表
    v.days[d].speedEvents = list;
  // 挂载循环结束
  }
  // 按日映射转数组
  const vehicles = Object.values(byOrg).map((v) => {
    // 映射转数组
    v.days = Object.values(v.days);
    // 返回条目
    return v;
  // 转换结束
  });
  // 返回月度归档
  return res.status(200).json({
    // 月份
    month,
    // 起始日
    from,
    // 结束日
    to,
    // 生成时间
    generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    // 汇总统计
    summary: {
      // 车辆数
      vehicles: vehicles.length,
      // 记录条数
      records: daily.length,
      // 超速事件数
      speedEvents: events.length,
      // 覆盖天数
      days: new Set(daily.map((r) => r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date || ""))).size
    // 汇总结束
    },
    // 车辆归档列表
    vehicles
  // 返回对象结束
  });
// getArchive 结束
}
// 读取全市车辆快照（单行表 id=1）
async function getCitySnapshot(sql, res) {
  // 查快照行
  const rows = await sql`SELECT snap, updated_at FROM city_snapshot WHERE id = 1`;
  // 取第一行
  const r = rows[0] || null;
  // 无快照
  if (!r || !r.snap) {
    // 禁用缓存
    res.setHeader("Cache-Control", "no-store");
    // 返回空快照结构
    return res.status(200).json({ ok: true, empty: true, at: 0, count: 0, buses: [] });
  // 空分支结束
  }
  // 字符串形态需解析
  const snap = typeof r.snap === "string" ? JSON.parse(r.snap) : r.snap;
  // 禁用缓存
  res.setHeader("Cache-Control", "no-store");
  // 返回快照并附服务端更新时间
  return res.status(200).json({ ...snap, ok: true, serverUpdatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : "" });
// getCitySnapshot 结束
}
// 写入全市车辆快照（单行覆盖写）
async function saveCitySnapshot(sql, res, body) {
  // 归一化快照结构
  const snap = {
    // 快照时间戳
    at: Number(body && body.at) || Date.now(),
    // 本轮耗时
    ms: Number(body && body.ms) || 0,
    // 方向总数
    total: Number(body && body.total) || 0,
    // 已完成数
    done: Number(body && body.done) || 0,
    // 失败数
    failed: Number(body && body.failed) || 0,
    // 命中线路数
    lines: Number(body && body.lines) || 0,
    // 车辆总数
    count: Number(body && body.count) || 0,
    // 车辆明细
    buses: Array.isArray(body && body.buses) ? body.buses : [],
    // 是否为不完整快照
    partial: !!(body && body.partial)
  // 归一化结束
  };
  // 单行 upsert
  await sql`INSERT INTO city_snapshot (id, snap, updated_at)
    VALUES (1, ${JSON.stringify(snap)}::jsonb, now())
    ON CONFLICT (id) DO UPDATE SET snap = EXCLUDED.snap, updated_at = now()`;
  // 返回写入结果
  return res.status(200).json({ ok: true, at: snap.at, count: snap.count });
// saveCitySnapshot 结束
}
// Vercel Serverless 入口：GET 读 / POST 写 / DELETE 清
async function handler(req, res) {
  // 统一写入 CORS 响应头
  for (const [k, v] of Object.entries(CORS))
    // 逐项设置
    res.setHeader(k, v);
  // 预检请求直接返回 204
  if (req.method === "OPTIONS")
    // 结束预检
    return res.status(204).end();
  // 按环境变量建立数据库连接
  const sql = neon(process.env.DATABASE_URL);
  // 查询参数
  const q = req.query || {};
  // 调度密钥
  const secret = process.env.CRON_SECRET;
  // 请求头 Authorization
  const auth = String(req.headers.authorization || "");
  // 是否为 Vercel Cron 调用（Bearer 匹配）
  const isCron = !!secret && auth === `Bearer ${secret}`;
  // 业务处理整体 try 包装
  try {
    // 确保表结构就绪
    await ensureTable(sql);
    // Cron 调用：转发触发 GitHub 工作流
    if (req.method === "GET" && isCron) {
      // 触发工作流
      const extra = await dispatchGitHub();
      // 记录触发结果
      return await recordTrigger(sql, res, { source: "vercel-cron" }, extra);
    // Cron 分支结束
    }
    // 外部 POST 触发（仅记录调度）
    if (req.method === "POST" && q.view === "trigger") {
      // 请求体兼容字符串与对象
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      // 记录触发
      return await recordTrigger(sql, res, body);
    // 触发分支结束
    }
    // 健康检查
    if (req.method === "GET" && q.view === "health") {
      // 返回健康报告
      return await getHealth(sql, res);
    // 健康分支结束
    }
    // 全市快照读取
    if (req.method === "GET" && q.view === "city-snapshot") {
      // 返回快照
      return await getCitySnapshot(sql, res);
    // 快照分支结束
    }
    // 其余 GET 视图分流
    if (req.method === "GET") {
      // 按日列表
      if (q.view === "daily")
        // 返回按日列表
        return await getDaily(sql, res, q);
      // 按日分支结束
      if (q.view === "vehicle")
        // 单车历史
        return await getVehicleHistory(sql, res, q);
      // 返回单车历史
      if (q.view === "archive")
        // 单车分支结束
        return await getArchive(sql, res, q);
      // 月度归档
      if (q.view === "vehicles") {
        // 返回月度归档
        const rows2 = await sql`SELECT org_id, line_no, company, max_speed, speed_count,
          departures, updated_at, plan_time,
          jsonb_array_length(COALESCE(transfers, '[]'::jsonb)) AS transfer_count
          FROM vehicle_ops ORDER BY speed_count DESC, max_speed DESC`;
        // SQL 主体
        return res.status(200).json({
          // 列续
          updated: rows2[0] ? String(rows2[0].updated_at || "") : "",
          // 数据表
          vehicles: rows2.map((r) => ({
            // 排序
            orgId: r.org_id,
            // 查询结束
            lineNo: r.line_no,
            // 返回榜单
            company: r.company,
            // 最近更新时间
            maxSpeed: Number(r.max_speed) || 0,
            // 车辆列表
            speedCount: Number(r.speed_count) || 0,
            // 自编号
            departures: Number(r.departures) || 0,
            // 线路号
            transferCount: Number(r.transfer_count) || 0,
            // 公司
            planTime: r.plan_time || ""
          // 最高车速
          }))
        // 超速次数
        });
      // 发车次数
      }
      // 调配次数
      const rows = await sql`SELECT * FROM vehicle_ops ORDER BY updated_at DESC`;
      // 计划发车时间
      return res.status(200).json({
        // 车辆对象结束
        updated: rows[0] ? rows[0].updated_at : "",
        // 列表结束
        buses: rows.reduce((acc, r) => {
          // 返回对象结束
          acc[r.org_id] = toRow(r);
          // 榜单分支结束
          return acc;
        // 默认视图：全量累计档案
        }, {})
      // 查询全部累计档案
      });
    // 返回档案映射
    }
    // 最近更新时间
    if (req.method === "DELETE") {
      // 自编号 → 档案
      const token = process.env.VEHICLE_OPS_TOKEN;
      // 逐条转换
      if (token && req.headers["x-api-key"] !== token) {
        // 写入映射
        return res.status(401).json({ error: "invalid api key" });
      // 返回映射
      }
      // 归约结束
      if (req.query?.all === "1") {
        // 返回对象结束
        await sql`TRUNCATE TABLE vehicle_ops, vehicle_ops_daily`;
        // 默认视图结束
        return res.status(200).json({ ok: true, truncated: ["vehicle_ops", "vehicle_ops_daily"] });
      // GET 分支结束
      }
      // DELETE 分支（需要 x-api-key）
      if (req.query?.before) {
        // 校验令牌
        const before = String(req.query.before);
        // 不匹配则拒绝
        if (!/^\d{4}-\d{2}-\d{2}$/.test(before))
          // 返回 401
          return res.status(400).json({ error: "before must be YYYY-MM-DD" });
        // 令牌校验结束
        const purged = await purgeDaily(sql, before);
        // 全量清空
        return res.status(200).json({ ok: true, before, purged });
      // 清空两张表
      }
      // 返回清空结果
      if (req.query?.dirMissing === "1") {
        // 全量清空分支结束
        const cum = await sql`DELETE FROM vehicle_ops WHERE dir IS NULL`;
        // 按日期清理
        const daily = await sql`DELETE FROM vehicle_ops_daily WHERE dir IS NULL`;
        // 截止日期
        const n = (r) => Number(r && (r.count ?? r.length)) || 0;
        // 格式校验
        return res.status(200).json({ ok: true, dirMissing: { cumulative: n(cum), daily: n(daily) } });
      // 返回格式错误
      }
      // 执行清理
      const orgId = String(req.body && req.body.orgId || req.query?.orgId || "");
      // 返回清理结果
      if (!orgId)
        // 按日期清理分支结束
        return res.status(400).json({ error: "orgId required" });
      // 清理方向缺失的记录
      await sql`DELETE FROM vehicle_ops WHERE org_id = ${orgId}`;
      // 删除累计表中方向为空的行
      await sql`DELETE FROM vehicle_ops_daily WHERE org_id = ${orgId}`;
      // 删除按日表中方向为空的行
      return res.status(200).json({ ok: true, deleted: orgId });
    // 兼容不同驱动返回的行数形态
    }
    // 返回清理结果
    if (req.method === "POST") {
      // 方向清理分支结束
      const token = process.env.VEHICLE_OPS_TOKEN;
      // 指定自编号删除
      if (token && req.headers["x-api-key"] !== token) {
        // 自编号来源（body 或 query）
        return res.status(401).json({ error: "invalid api key" });
      // 必填校验
      }
      // 返回参数缺失
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      // 全市快照走单行覆盖写，与营运档案（按 orgId 累加）完全不同，单独分流
      if (q.view === "city-snapshot")
        // 返回删除结果
        return await saveCitySnapshot(sql, res, body);
      // DELETE 分支结束
      const buses = Array.isArray(body.buses) ? body.buses : [];
      // POST 分支（需要 x-api-key）
      const affs = Array.isArray(body.affiliations) ? body.affiliations : [];
      // 校验令牌
      const { date, recordedAt } = parseAt(body.at);
      // 不匹配则拒绝
      let affiliated = 0;
      // 返回 401
      if (affs.length) {
        // 令牌校验结束
        const rows = affs.filter((a) => a && a.orgId).map((a) => ({
          // 请求体兼容字符串与对象
          org_id: String(a.orgId),
          // 线路号
          line_no: String(a.lineNo || ""),
          // 全市快照走单行覆盖写，单独分流
          company: String(a.company || ""),
          // 写入快照
          plan_time: String(a.planTime || "")
        // 车辆数组
        }));
        // 配属关系数组
        if (rows.length) {
          // 解析采集时间
          await sql.query(`INSERT INTO vehicle_ops (org_id, line_no, company, plan_time, online_at, offline_at, updated_at)
            SELECT b.org_id, b.line_no, b.company, NULLIF(b.plan_time, ''), $2, $2, now()
            FROM jsonb_to_recordset($1::jsonb) AS b(org_id TEXT, line_no TEXT, company TEXT, plan_time TEXT)
            ON CONFLICT (org_id) DO UPDATE SET
              line_no = COALESCE(NULLIF(EXCLUDED.line_no, ''), vehicle_ops.line_no),
              company = COALESCE(NULLIF(EXCLUDED.company, ''), vehicle_ops.company),
              plan_time = COALESCE(EXCLUDED.plan_time, vehicle_ops.plan_time),
              transfers = CASE
                WHEN COALESCE(vehicle_ops.line_no, '') <> ''
                 AND COALESCE(EXCLUDED.line_no, '') <> ''
                 AND vehicle_ops.line_no <> EXCLUDED.line_no
                 AND COALESCE(vehicle_ops.transfers->-1->>'to', '') <> EXCLUDED.line_no
                THEN COALESCE(vehicle_ops.transfers, '[]'::jsonb) || jsonb_build_array(
                  jsonb_build_object('from', vehicle_ops.line_no, 'to', EXCLUDED.line_no, 'at', $2)
                )
                ELSE vehicle_ops.transfers
              END,
              updated_at = now()`, [JSON.stringify(rows), `${date} ${recordedAt}`]);
          // 记录配属更新条数
          affiliated = rows.length;
        // 有行分支结束
        }
      // 配属处理分支结束
      }
      // 本轮无车辆数据
      if (!buses.length) {
        // 仅做过期清理
        const purged2 = await purgeDaily(sql, bjDate(KEEP_DAYS));
        // 返回结果
        return res.status(200).json({ ok: true, upserted: 0, affiliated, purged: purged2 });
      // 无车辆分支结束
      }
      // 是否只写按日表
      const dailyOnly = body.dailyOnly === true;
      // 写入车辆档案
      const upserted = await upsertBuses(sql, buses, { date, recordedAt, dailyOnly });
      // 超速事件数组
      const speedEvents = Array.isArray(body.speedEvents) ? body.speedEvents : [];
      // 写入事件条数
      let eventsInserted = 0;
      // 非仅按日且有事件才写
      if (!dailyOnly && speedEvents.length) {
        // 过滤有效事件并映射为行
        const evRows = speedEvents.filter((e) => e && e.orgId && e.at && e.speed).map((e) => ({
          // 自编号
          org_id: String(e.orgId),
          // 事件时间
          event_at: String(e.at),
          // 车速
          speed: Number(e.speed),
          // 线路号
          line_no: String(e.lineNo || "")
        // 行对象结束
        }));
        // 有有效行才写库
        if (evRows.length) {
          // 写入超速事件（重复忽略）
          await sql.query(
            // 批量插入超速事件（重复事件忽略）
            `INSERT INTO vehicle_ops_speed_events (date, org_id, event_at, speed, line_no)
             SELECT $2::date, b.org_id, b.event_at, b.speed, NULLIF(b.line_no, '')
             FROM jsonb_to_recordset($1::jsonb) AS b(org_id TEXT, event_at TEXT, speed NUMERIC, line_no TEXT)
             ON CONFLICT (date, org_id, event_at) DO NOTHING`,
            // 参数：事件数组 + 采集日期
            [JSON.stringify(evRows), date]
          // 查询结束
          );
          // 记录写入条数
          eventsInserted = evRows.length;
        // 有行分支结束
        }
      // 事件分支结束
      }
      // 按保留天数清理过期数据
      const purged = await purgeDaily(sql, bjDate(KEEP_DAYS));
      // 返回写入结果
      return res.status(200).json({ ok: true, upserted, affiliated, purged, eventsInserted });
    // POST 分支结束
    }
    // 其他方法不允许
    return res.status(405).json({ error: "method not allowed" });
  // 异常统一 500
  } catch (e) {
    // 未捕获异常统一 500
    return res.status(500).json({ error: String(e && e.message || e) });
  // catch 结束
  }
// handler 结束
}
// 具名导出块
export {
  // Vercel Serverless 默认入口
  handler as default,
  // 写入函数（供采集脚本直接复用）
  upsertBuses
// 导出块结束
};
