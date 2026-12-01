/**
 * Vercel Serverless Function：车辆营运信息读写 API
 *
 * GET  /api/vehicle-ops                       → 返回全部车辆档案（旧数据面板兼容）
 * GET  /api/vehicle-ops?view=daily&date=...   → 按日/公司/线路筛选 + 分页的数据面板数据
 * GET  /api/vehicle-ops?view=vehicle&orgId=... → 车辆档案：按自编号查跨日超速/调配历史
 * GET  /api/vehicle-ops?view=archive&month=YYYY-MM → 整月归档（Actions 月末落静态 JSON）
 * POST /api/vehicle-ops                       → upsert 本轮采集的车辆档案（Actions 写入）
 * DELETE /api/vehicle-ops?orgId=...           → 删除累计档案
 * DELETE /api/vehicle-ops?before=YYYY-MM-DD  → 手动清理早于该日的按日明细（自动窗口清理的兜底）
 *
 * 明细保留：每次 POST 写入后自动删除超过 VEHICLE_OPS_KEEP_DAYS（默认 31）天的
 * vehicle_ops_daily 行，保证按日明细最多保留约一个月；累计表 vehicle_ops 不受影响。
 *
 * 环境变量（Vercel 面板 → Settings → Environment Variables）：
 *   DATABASE_URL       Neon Postgres 连接串（Marketplace 集成自动注入）
 *   VEHICLE_OPS_TOKEN  自定义 API 密钥（POST/DELETE 鉴权用，必须与 GitHub Secret 同值）
 *   VEHICLE_OPS_KEEP_DAYS（可选）按日明细保留天数，默认 31
 *
 * 数据库表：首次请求时自动 CREATE TABLE IF NOT EXISTS（api/init.sql 仅作留档参考）。
 */
import { neon } from '@neondatabase/serverless'

// 按日明细保留窗口（天）：每次采集写入后自动删除早于窗口的 vehicle_ops_daily 行，
// 保证明细最多保留约一个月；累计表 vehicle_ops（历史最高/累计超速等）不清。
// 可用环境变量 VEHICLE_OPS_KEEP_DAYS 覆盖（默认 31，即「今天往前 30 天」）。
const KEEP_DAYS = Math.max(1, parseInt(process.env.VEHICLE_OPS_KEEP_DAYS, 10) || 31)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, x-api-key',
}

let _ensureTable = null
function ensureTable(sql) {
  if (!_ensureTable) {
    _ensureTable = (async () => {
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
      )`
      await sql`CREATE INDEX IF NOT EXISTS idx_vehicle_ops_line_no ON vehicle_ops (line_no)`
      await sql`CREATE INDEX IF NOT EXISTS idx_vehicle_ops_updated ON vehicle_ops (updated_at DESC)`

      // 按日营运信息：数据面板的历史真源（PK = 日期 + 自编号）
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
      )`
      await sql`CREATE INDEX IF NOT EXISTS idx_vod_date ON vehicle_ops_daily (date DESC)`
      await sql`CREATE INDEX IF NOT EXISTS idx_vod_company_date ON vehicle_ops_daily (company, date DESC)`
      await sql`CREATE INDEX IF NOT EXISTS idx_vod_line_date ON vehicle_ops_daily (line_no, date DESC)`
      // 营运方向：0 = 上行，1 = 下行（最后一次采到的方向）
      await sql`ALTER TABLE vehicle_ops ADD COLUMN IF NOT EXISTS dir INTEGER`
      await sql`ALTER TABLE vehicle_ops_daily ADD COLUMN IF NOT EXISTS dir INTEGER`
      // 计划发车时间（来自 /detailPlanTime 的 planTime，每次采集覆盖为最近一次查到的当日班次）
      await sql`ALTER TABLE vehicle_ops ADD COLUMN IF NOT EXISTS plan_time TEXT`
      await sql`ALTER TABLE vehicle_ops_daily ADD COLUMN IF NOT EXISTS plan_time TEXT`

      // 采集触发台账：由 CF Worker / Vercel Cron 上报每次触发，供 health 接口对账
      // （触发时间 vs 最近一次写入时间），是"采集是否真写库"的唯一可观测依据。
      await sql`CREATE TABLE IF NOT EXISTS vehicle_ops_cron (
        id SERIAL PRIMARY KEY,
        trigger_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        source TEXT NOT NULL,
        action_run_id TEXT,
        status TEXT NOT NULL,
        note TEXT,
        consecutive_failures INTEGER DEFAULT 0
      )`
      await sql`CREATE INDEX IF NOT EXISTS idx_voc_trigger ON vehicle_ops_cron (trigger_at DESC)`
      // 超速事件明细表（2026-11-30 新增）
      await sql`CREATE TABLE IF NOT EXISTS vehicle_ops_speed_events (
        date DATE NOT NULL,
        org_id TEXT NOT NULL,
        event_at TEXT NOT NULL,
        speed NUMERIC NOT NULL,
        line_no TEXT,
        created_at TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (date, org_id, event_at)
      )`
      await sql`CREATE INDEX IF NOT EXISTS idx_vse_org_date ON vehicle_ops_speed_events (org_id, date DESC)`
      await sql`CREATE INDEX IF NOT EXISTS idx_vse_date ON vehicle_ops_speed_events (date DESC)`
    })().catch((e) => { _ensureTable = null; throw e })
  }
  return _ensureTable
}

/** 采集时刻 AT = 'YYYY-MM-DD HH:mm' → { date, recordedAt } */
function parseAt(at) {
  const s = String(at || '')
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/)
  if (m) return { date: m[1], recordedAt: m[2] }
  // 无 at 时按北京时间兜底（采集脚本始终带 at，这里只保护手工调用）
  const bj = new Date(Date.now() + 8 * 3600 * 1000)
  const p = (n) => String(n).padStart(2, '0')
  return {
    date: `${bj.getUTCFullYear()}-${p(bj.getUTCMonth() + 1)}-${p(bj.getUTCDate())}`,
    recordedAt: `${p(bj.getUTCHours())}:${p(bj.getUTCMinutes())}`,
  }
}

/** 北京时间日期字符串，offsetDays 天前（0 = 今天） */
function bjDate(offsetDays = 0) {
  const bj = new Date(Date.now() + 8 * 3600 * 1000 - offsetDays * 86400 * 1000)
  const p = (n) => String(n).padStart(2, '0')
  return `${bj.getUTCFullYear()}-${p(bj.getUTCMonth() + 1)}-${p(bj.getUTCDate())}`
}

/**
 * 清理按日明细：删除早于 before（YYYY-MM-DD）的行。
 * 命中索引 idx_vod_date，幂等；累计表 vehicle_ops 不受影响。
 * 返回本次删除的行数（WITH ... RETURNING + count 一次查询完成）。
 */
async function purgeDaily(sql, before) {
  const r = await sql.query(
    'WITH del AS (DELETE FROM vehicle_ops_daily WHERE date < $1::date RETURNING 1) SELECT count(*)::int AS n FROM del',
    [before],
  )
  // 超速事件明细与按日表保持同一保留窗口
  await sql.query('DELETE FROM vehicle_ops_speed_events WHERE date < $1::date', [before])
  return (r[0] && Number(r[0].n)) || 0
}

/** 旧结构行 → 数据面板 camelCase 行 */
function toRow(r, daily = false) {
  const out = {
    orgId: r.org_id, lineNo: r.line_no, company: r.company,
    maxSpeed: Number(r.max_speed), speedCount: Number(r.speed_count),
    planTime: String(r.plan_time || ''),
    onlineAt: r.online_at, offlineAt: r.offline_at,
    departures: Number(r.departures), transfers: r.transfers, lines: r.lines,
    samples: Number(r.samples),
    dir: r.dir === null || r.dir === undefined ? null : Number(r.dir),
  }
  if (daily) {
    out.date = r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date || '')
    out.recordedAt = String(r.recorded_at || '')
  }
  return out
}

/**
 * Vercel Cron 兜底：直接调 GitHub Actions dispatch（CF 完全挂掉时的最后防线）。
 * 仅当 source=vercel-cron 且 Vercel 配了 GITHUB_TOKEN + CRON_SECRET 时启用。
 */
async function dispatchGitHub() {
  const token = process.env.GITHUB_TOKEN
  if (!token) return { github: { ok: false, error: 'Vercel 未配 GITHUB_TOKEN' } }
  try {
    const res = await fetch('https://api.github.com/repos/BOUNDLESS-558/boundless-whbis/actions/workflows/vehicle-ops.yml/dispatches', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'whbis-vercel-cron',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: 'main' }),
    })
    if (!res.ok) return { github: { ok: false, status: res.status, error: (await res.text()).slice(0, 160) } }
    return { github: { ok: true, status: res.status } }
  } catch (e) {
    return { github: { ok: false, error: String((e && e.message) || e) } }
  }
}

/**
 * CF Worker / Vercel Cron 上报一次采集触发。写入触发时间，并据「最近一次写入时间」
 * 推算连续失败轮次（触发了但之后没写入），供 health 接口与 CF Worker 的自动重试对账。
 */
async function recordTrigger(sql, res, body, extra = {}) {
  const source = String((body && body.source) || 'cf')
  const note = String((body && body.note) || '')
  const noteFull = Object.keys(extra).length ? `${note} ${JSON.stringify(extra)}` : note
  // neon 的 tagged template 直接返回行数组（只有 sql.query() 才返回 { rows }）
  const rows = await sql`
    INSERT INTO vehicle_ops_cron (trigger_at, source, status, note)
    VALUES (now(), ${source}, 'triggered', ${noteFull})
    RETURNING trigger_at
  `
  const lastWrite = await sql`SELECT max(updated_at) AS t FROM vehicle_ops`
  const lastWriteAt = lastWrite[0] && lastWrite[0].t ? new Date(lastWrite[0].t) : null
  let cf = 0
  if (lastWriteAt) {
    // 刚插入的这条触发还没采集，不计入失败；只数它之前、上次成功写入之后的触发轮次
    const r = await sql`SELECT count(*)::int AS n FROM vehicle_ops_cron
      WHERE trigger_at > ${lastWriteAt} AND id < (SELECT max(id) FROM vehicle_ops_cron)`
    cf = r[0] ? Number(r[0].n) : 0
    // 写回刚插入那行的连续失败次数，避免每次 health 都重算全表
    await sql`UPDATE vehicle_ops_cron SET consecutive_failures = ${cf}
      WHERE trigger_at = ${rows[0].trigger_at}
        AND id = (SELECT max(id) FROM vehicle_ops_cron WHERE trigger_at = ${rows[0].trigger_at})`
  }
  return res.status(200).json({ ok: true, triggerAt: rows[0].trigger_at, consecutiveFailures: cf, ...extra })
}

/**
 * 健康检查：对比最近一次触发与最近一次写入，判断采集是否真落地。
 * 判据：最近一次写入必须晚于最近一次触发，才算"这轮真写库"；
 * 触发距今 <3 分钟时可能仍在采集中（单轮 70~80s），暂不判失败避免误报。
 */
async function getHealth(sql, res) {
  const trig = await sql`SELECT trigger_at, source, status, consecutive_failures
    FROM vehicle_ops_cron ORDER BY trigger_at DESC LIMIT 1`
  const wr = await sql`SELECT max(updated_at) AS t, count(*)::int AS n FROM vehicle_ops`
  const today = await sql`SELECT count(*)::int AS n FROM vehicle_ops_daily WHERE date = ${bjDate(0)}::date`
  const lastWriteAt = wr[0] && wr[0].t ? new Date(wr[0].t) : null
  const now = new Date()
  const triggerBehind = trig[0] ? Math.round((now - new Date(trig[0].trigger_at)) / 60000) : null
  const writeBehind = lastWriteAt ? Math.round((now - lastWriteAt) / 60000) : null
  const triggerAgeMin = trig[0] ? (now.getTime() - new Date(trig[0].trigger_at).getTime()) / 60000 : 0
  const writeAfterTrigger = !!lastWriteAt && !!trig[0] &&
    lastWriteAt.getTime() >= new Date(trig[0].trigger_at).getTime()
  const ok = !!lastWriteAt && (!trig[0] || writeAfterTrigger || triggerAgeMin < 3)
  return res.status(200).json({
    ok,
    lastTriggerAt: trig[0] ? trig[0].trigger_at : null,
    lastWriteAt: lastWriteAt ? lastWriteAt.toISOString() : null,
    triggerBehindMin: triggerBehind,
    writeBehindMin: writeBehind,
    rowsTotal: wr[0] ? Number(wr[0].n) : 0,
    rowsToday: today[0] ? Number(today[0].n) : 0,
    consecutiveFailures: trig[0] ? Number(trig[0].consecutive_failures || 0) : 0,
    checkedAt: now.toISOString(),
  })
}

/**
 * 车辆档案：按自编号（纯数字 orgId）查跨日历史。
 * 返回该车每日记录（日期/线路/最高车速/超速次数/发车/线路集合），
 * 并在前端可据此推导调配（相邻记录 line_no 变化）。
 */
async function getVehicleHistory(sql, res, q) {
  const orgId = String(q.orgId || '').trim()
  if (!orgId) return res.status(400).json({ error: 'orgId required' })
  const where = []
  const params = []
  const add = (clause, ...values) => {
    let out = clause
    for (const v of values) { params.push(v); out = out.replace('?', `$${params.length}`) }
    where.push(out)
  }
  // org_id 条件也必须走 add()，否则字面量 '?' 不会被替换成 $1，SQL 占位符不合法（查询静默失败/报错，
  // 前端表现为「有汇总徽标但查不到明细」——这是本次修复的根因）
  add('org_id = ?', orgId)
  if (q.from) add('date >= ?::date', q.from)
  if (q.to) add('date <= ?::date', q.to)
  const rows = await sql.query(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date, line_no, company, max_speed, speed_count,
            online_at, offline_at, departures, transfers, lines, samples, recorded_at, dir
     FROM vehicle_ops_daily
     WHERE ${where.join(' AND ')}
     ORDER BY date DESC, recorded_at DESC`,
    params,
  )
  // 累计档案（车型/公司/总超速等）从 vehicle_ops 取
  const cum = await sql`SELECT * FROM vehicle_ops WHERE org_id = ${orgId} LIMIT 1`
  const c = cum[0] || null
  // 只有配属登记（在线 / 待发计划）、尚无营运采样的车：按日表没有记录，但累计表已有档案。
  // 列表（?view=vehicles）读累计表所以能看见它，详情若只读按日表就会完全空白——
  // 这里用累计表合成一条「当前概要」，让点进去仍有公司/线路/车速等信息可看。
  if (!rows.length && c) {
    const iso = c.updated_at ? new Date(c.updated_at).toISOString() : ''
    rows.push({
      date: iso ? iso.slice(0, 10) : bjDate(0),
      line_no: c.line_no || '',
      company: c.company || '',
      max_speed: Number(c.max_speed) || 0,
      speed_count: Number(c.speed_count) || 0,
      online_at: c.online_at || '',
      offline_at: c.offline_at || '',
      departures: Number(c.departures) || 0,
      transfers: c.transfers || [],
      lines: c.lines || [],
      samples: Number(c.samples) || 0,
      recorded_at: iso ? iso.slice(11, 16) : '',
      dir: c.dir == null ? null : Number(c.dir),
    })
  }
  // 超速事件明细：同一 orgId 在所有日期的事件，GROUP BY date 便于前端按日索引
  const evRows = await sql.query(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date,
            json_agg(json_build_object('at', event_at, 'speed', speed, 'lineNo', line_no)
                     ORDER BY event_at) AS events
     FROM vehicle_ops_speed_events
     WHERE org_id = $1
     GROUP BY date`,
    [orgId],
  )
  const evByDate = {}
  for (const row of evRows) evByDate[row.date] = row.events || []

  return res.status(200).json({
    orgId,
    company: c ? c.company : (rows[0] ? rows[0].company : ''),
    lineNo: (c && c.line_no) || (rows[0] && rows[0].line_no) || '',
    planTime: (c && c.plan_time) || (rows[0] && rows[0].plan_time) || '',
    // 累计表的 transfers 是完整历史（含配属变更检测），按日表可能只有采样轮的记录
    transfers: Array.isArray(c && c.transfers) ? c.transfers : [],
    transferCount: Array.isArray(c && c.transfers) ? c.transfers.length
      : rows.reduce((n, r) => n + ((r.transfers || []).length), 0),
    maxSpeed: c ? Number(c.max_speed) : 0,
    totalSpeedCount: c ? Number(c.speed_count) : 0,
    totalDepartures: c ? Number(c.departures) : 0,
    days: rows.map((r) => ({
      date: r.date, lineNo: r.line_no, recordedAt: r.recorded_at,
      maxSpeed: Number(r.max_speed), speedCount: Number(r.speed_count),
      departures: Number(r.departures), transfers: r.transfers || [],
      lines: r.lines || [], samples: Number(r.samples),
      dir: r.dir === null || r.dir === undefined ? null : Number(r.dir),
      speedEvents: evByDate[r.date] || [],   // 当日超速事件明细 [{at, speed, lineNo}]
    })),
    updated: rows.length ? String(rows[0].recorded_at || '') : '',
  })
}

/** 数据面板：按日/公司/线路筛选 + 分页（服务端下推） */
async function getDaily(sql, res, q) {
  const where = []
  const params = []
  const add = (clause, ...values) => {
    let out = clause
    for (const v of values) {
      params.push(v)
      out = out.replace('?', `$${params.length}`)
    }
    where.push(out)
  }

  if (q.date) add('date = ?::date', q.date)
  else if (q.year) add('EXTRACT(YEAR FROM date) = ?', Number(q.year))
  if (q.month && !q.date) add('EXTRACT(MONTH FROM date) = ?', Number(q.month))
  if (q.company) add("company ILIKE '%' || ? || '%'", q.company)
  if (q.line) add("(line_no = ? OR lines::text LIKE '%' || ? || '%')", q.line, q.line)
  if (q.keyword) add(
    "(org_id ILIKE '%' || ? || '%' OR line_no ILIKE '%' || ? || '%' OR company ILIKE '%' || ? || '%')",
    q.keyword, q.keyword, q.keyword,
  )
  // 快捷档：配车多的线路先在服务端收敛，避免把上千行拉到浏览器再过滤
  if (q.speedOnly === '1') add('speed_count > 0')
  if (q.transferOnly === '1') add("jsonb_array_length(COALESCE(transfers, '[]'::jsonb)) > 0")
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

  const countRes = await sql.query(`SELECT count(*)::int AS total FROM vehicle_ops_daily ${whereSql}`, params)
  const total = countRes[0] ? Number(countRes[0].total) : 0

  let limitSql = ''
  if (q.all !== '1') {
    const pageSize = Math.min(500, Math.max(1, parseInt(q.pageSize, 10) || 20))
    const page = Math.max(1, parseInt(q.page, 10) || 1)
    params.push(pageSize, (page - 1) * pageSize)
    limitSql = ` LIMIT $${params.length - 1} OFFSET $${params.length}`
  }

  const rows = await sql.query(
    `SELECT * FROM vehicle_ops_daily ${whereSql} ORDER BY date DESC, recorded_at DESC, max_speed DESC${limitSql}`,
    params,
  )
  const updated = rows.length ? String(rows[0].updated_at || '') : ''
  // 筛选项：从按日表取全量候选值，供面板生成 日期 / 公司 / 线路 下拉
  const days = (await sql`SELECT to_char(date, 'YYYY-MM-DD') AS d FROM vehicle_ops_daily GROUP BY date ORDER BY date DESC`)
    .map((r) => r.d).filter(Boolean)
  const companies = (await sql`SELECT DISTINCT company FROM vehicle_ops_daily WHERE company IS NOT NULL AND company <> '' ORDER BY company`)
    .map((r) => r.company).filter(Boolean)
  const lines = (await sql`SELECT DISTINCT line_no FROM vehicle_ops_daily WHERE line_no IS NOT NULL AND line_no <> '' ORDER BY line_no`)
    .map((r) => r.line_no).filter(Boolean)
  return res.status(200).json({ total, updated, days, companies, lines, rows: rows.map((r) => toRow(r, true)) })
}

/**
 * 批量写入：整轮车辆档案压成 2 条 SQL（累计表 + 按日表），不再逐车 await。
 * 逐车串行时 N 辆车要跑 2N 条 SQL，在 Serverless 单次请求里很容易逼近函数超时；
 * 批量后 SQL 条数与车辆数无关（恒为 2，dailyOnly 时 1）。
 * 各 ON CONFLICT 子句的累加 / 取极值语义与旧逐车版保持一致。
 */
const RECORD_COLS = `org_id TEXT, line_no TEXT, company TEXT, max_speed NUMERIC, speed_count INTEGER,
    online_at TEXT, offline_at TEXT, departures INTEGER, transfers JSONB, lines JSONB, samples INTEGER, dir INTEGER`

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
    -- 调配历史必须合并去重，不能 EXCLUDED 覆盖：采集脚本每轮只带本轮新检测到的
    -- transfers，直接覆盖会让跨轮次的调配记录全部丢失。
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
`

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
    -- 天累计：每轮采集若超速则 +1（单轮 speed_count 为 0/1），不再取 MAX（永远只显示 1）
    speed_count = vehicle_ops_daily.speed_count + EXCLUDED.speed_count,
    online_at = LEAST(
      COALESCE(NULLIF(vehicle_ops_daily.online_at, ''), EXCLUDED.online_at), EXCLUDED.online_at
    ),
    offline_at = GREATEST(vehicle_ops_daily.offline_at, EXCLUDED.offline_at),
    departures = vehicle_ops_daily.departures + EXCLUDED.departures,
    -- 同累计表：按日调配记录也合并去重，避免新一轮采样把当天早些时候的调配抹掉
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
`

/**
 * 归一化单行字段（与旧逐车逻辑一致），并按 orgId 去重，
 * 避免批量 ON CONFLICT 报 "affect row a second time"。
 * ⚠ key 必须是 snake_case 且与 RECORD_COLS 的列名逐一对应：
 * jsonb_to_recordset 按 JSON key 匹配列名，写成驼峰会让字段静默变 NULL。
 */
function normalizeBuses(buses) {
  const map = new Map()
  for (const b of buses || []) {
    const orgId = String((b && b.orgId) || '')
    if (!orgId) continue
    map.set(orgId, {
      org_id: orgId,
      line_no: String((b && b.lineNo) || ''),
      company: String((b && b.company) || ''),
      max_speed: Number(b && b.maxSpeed) || 0,
      speed_count: Number(b && b.speedCount) || 0,
      online_at: String((b && b.onlineAt) || ''),
      offline_at: String((b && b.offlineAt) || ''),
      departures: Number(b && b.departures) || 0,
      transfers: Array.isArray(b && b.transfers) ? b.transfers : [],
      lines: Array.isArray(b && b.lines) ? b.lines : [],
      samples: Number(b && b.samples) || 0,
      dir: b && (b.dir === 0 || b.dir === 1 || b.dir === '0' || b.dir === '1') ? Number(b.dir) : null,
    })
  }
  return Array.from(map.values())
}

export async function upsertBuses(sql, buses, { date, recordedAt, dailyOnly = false } = {}) {
  const rows = normalizeBuses(buses)
  if (!rows.length) return 0
  const payload = JSON.stringify(rows)
  if (!dailyOnly) await sql.query(UPSERT_CUMULATIVE, [payload])
  await sql.query(UPSERT_DAILY, [payload, date, recordedAt])
  return rows.length
}

/**
 * 月度归档：按月导出整月按日明细 + 超速事件 + 累计档案，供 Actions 落静态 JSON。
 * 明细默认只留 31 天，本接口用「自然月」边界（from=月初，to=月末）取数，
 * 月末归档 workflow 在清理发生前调用，保证 28/30/31 天的月份都能完整留档。
 * GET /api/vehicle-ops?view=archive&month=YYYY-MM（只读、不鉴权）
 */
async function getArchive(sql, res, q) {
  const month = String(q.month || '')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({ error: 'month must be YYYY-MM' })
  }
  const [yy, mm] = month.split('-').map(Number)
  const from = `${month}-01`
  const to = new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10)
  const daily = await sql.query(
    'SELECT * FROM vehicle_ops_daily WHERE date >= $1::date AND date <= $2::date ORDER BY date ASC, org_id ASC',
    [from, to],
  )
  let events = []
  try {
    events = await sql.query(
      'SELECT date, org_id, event_at, speed, line_no FROM vehicle_ops_speed_events WHERE date >= $1::date AND date <= $2::date ORDER BY date ASC, org_id ASC, event_at ASC',
      [from, to],
    )
  } catch (e) { /* 老库可能还没有事件表，归档主数据不受影响 */ }
  const cumulative = await sql.query('SELECT * FROM vehicle_ops ORDER BY org_id ASC')

  const byOrg = {}
  const put = (orgId) => {
    if (!byOrg[orgId]) byOrg[orgId] = {
      orgId, lineNo: '', company: '', lines: [], maxSpeed: 0, speedCount: 0,
      onlineAt: '', offlineAt: '', departures: 0, transfers: [], days: {},
    }
    return byOrg[orgId]
  }
  const minAt = (a, b) => (a && (!b || a < b) ? a : (b || a))
  const maxAt = (a, b) => (a && (!b || a > b) ? a : (b || a))
  const mergeTransfers = (old, add) => {
    const seen = new Set((old || []).map((t) => `${t.from}|${t.to}|${t.at}`))
    for (const t of (add || [])) {
      const k = `${t.from}|${t.to}|${t.at}`
      if (!seen.has(k)) { seen.add(k); old.push(t) }
    }
  }
  for (const r of cumulative) {
    const v = put(r.org_id)
    v.lineNo = r.line_no || v.lineNo
    v.company = r.company || v.company
    v.lines = r.lines || v.lines
    v.maxSpeed = Math.max(v.maxSpeed, Number(r.max_speed) || 0)
    v.onlineAt = minAt(v.onlineAt, r.online_at)
    v.offlineAt = maxAt(v.offlineAt, r.offline_at)
    v.departures += Number(r.departures) || 0
    mergeTransfers(v.transfers, r.transfers)
  }
  for (const r of daily) {
    const d = r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date || '')
    const v = put(r.org_id)
    v.lineNo = r.line_no || v.lineNo
    v.company = r.company || v.company
    v.lines = r.lines && r.lines.length ? r.lines : v.lines
    v.maxSpeed = Math.max(v.maxSpeed, Number(r.max_speed) || 0)
    v.speedCount += Number(r.speed_count) || 0
    v.onlineAt = minAt(v.onlineAt, r.online_at)
    v.offlineAt = maxAt(v.offlineAt, r.offline_at)
    v.departures += Number(r.departures) || 0
    mergeTransfers(v.transfers, r.transfers)
    v.days[d] = {
      date: d, lineNo: r.line_no || '', recordedAt: String(r.recorded_at || ''),
      speedCount: Number(r.speed_count) || 0, maxSpeed: Number(r.max_speed) || 0,
      onlineAt: r.online_at || '', offlineAt: r.offline_at || '',
      departures: Number(r.departures) || 0, transfers: r.transfers || [],
    }
  }
  // 超速事件按车+日归并，静态回看时可直接列出「哪天几点在哪条线超了多少」
  const eventMap = {}
  for (const e of events) {
    const d = e.date instanceof Date ? e.date.toISOString().slice(0, 10) : String(e.date || '')
    const key = `${e.org_id}|${d}`
    if (!eventMap[key]) eventMap[key] = []
    eventMap[key].push({ at: String(e.event_at || ''), speed: Number(e.speed) || 0, lineNo: e.line_no || '' })
  }
  for (const [key, list] of Object.entries(eventMap)) {
    const [orgId, d] = key.split('|')
    const v = put(orgId)
    if (!v.days[d]) v.days[d] = { date: d, lineNo: '', recordedAt: '', speedCount: 0, maxSpeed: 0, onlineAt: '', offlineAt: '', departures: 0, transfers: [] }
    v.days[d].speedEvents = list
  }
  const vehicles = Object.values(byOrg).map((v) => {
    v.days = Object.values(v.days)
    return v
  })
  return res.status(200).json({
    month, from, to, generatedAt: new Date().toISOString(),
    summary: { vehicles: vehicles.length, records: daily.length, speedEvents: events.length,
      days: new Set(daily.map((r) => (r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date || '')))).size },
    vehicles,
  })
}

export default async function handler(req, res) {
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v)
  if (req.method === 'OPTIONS') return res.status(204).end()

  const sql = neon(process.env.DATABASE_URL)
  const q = req.query || {}
  const secret = process.env.CRON_SECRET
  const auth = String(req.headers.authorization || '')
  const isCron = !!secret && auth === `Bearer ${secret}`
  try {
    await ensureTable(sql)
    // Vercel Cron 兜底：只发 GET 且自动带 CRON_SECRET，走触发逻辑 + GitHub dispatch。
    // 全部走主路径 /api/vehicle-ops + query，避开 Vercel 文件系统路由对子路径的 404。
    if (req.method === 'GET' && isCron) {
      const extra = await dispatchGitHub()
      return await recordTrigger(sql, res, { source: 'vercel-cron' }, extra)
    }
    // CF Worker 触发上报：POST ?view=trigger（幂等台账，不鉴权）
    if (req.method === 'POST' && q.view === 'trigger') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
      return await recordTrigger(sql, res, body)
    }
    // 健康检查：GET ?view=health（只读，不鉴权）
    if (req.method === 'GET' && q.view === 'health') {
      return await getHealth(sql, res)
    }

    if (req.method === 'GET') {
      if (q.view === 'daily') return await getDaily(sql, res, q)
      if (q.view === 'vehicle') return await getVehicleHistory(sql, res, q)
      if (q.view === 'archive') return await getArchive(sql, res, q)
      if (q.view === 'vehicles') {
        // 车辆选择列表：累计表全量（轻量字段），前端用 buspedia 映射补全完整编号/车型
        const rows = await sql`SELECT org_id, line_no, company, max_speed, speed_count,
          departures, updated_at, plan_time,
          jsonb_array_length(COALESCE(transfers, '[]'::jsonb)) AS transfer_count
          FROM vehicle_ops ORDER BY speed_count DESC, max_speed DESC`
        return res.status(200).json({
          updated: rows[0] ? String(rows[0].updated_at || '') : '',
          vehicles: rows.map((r) => ({
            orgId: r.org_id, lineNo: r.line_no, company: r.company,
            maxSpeed: Number(r.max_speed) || 0, speedCount: Number(r.speed_count) || 0,
            departures: Number(r.departures) || 0,
            transferCount: Number(r.transfer_count) || 0,
            planTime: r.plan_time || '',
          })),
        })
      }
      const rows = await sql`SELECT * FROM vehicle_ops ORDER BY updated_at DESC`
      return res.status(200).json({
        updated: rows[0] ? rows[0].updated_at : '',
        buses: rows.reduce((acc, r) => {
          acc[r.org_id] = toRow(r)
          return acc
        }, {}),
      })
    }

    if (req.method === 'DELETE') {
      const token = process.env.VEHICLE_OPS_TOKEN
      if (token && req.headers['x-api-key'] !== token) {
        return res.status(401).json({ error: 'invalid api key' })
      }
      // ?all=1 清空两张表（累计表 + 按日表），用于重新采集前重置数据
      if (req.query?.all === '1') {
        await sql`TRUNCATE TABLE vehicle_ops, vehicle_ops_daily`
        return res.status(200).json({ ok: true, truncated: ['vehicle_ops', 'vehicle_ops_daily'] })
      }
      // ?before=YYYY-MM-DD：手动清理早于该日的按日明细（自动窗口清理的兜底 / 手工归档用）
      if (req.query?.before) {
        const before = String(req.query.before)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(before)) return res.status(400).json({ error: 'before must be YYYY-MM-DD' })
        const purged = await purgeDaily(sql, before)
        return res.status(200).json({ ok: true, before, purged })
      }
      // ?dirMissing=1：删除旧版无营运方向的记录（两张表），让下一轮采集能重新写入真实 dir
      if (req.query?.dirMissing === '1') {
        const cum = await sql`DELETE FROM vehicle_ops WHERE dir IS NULL`
        const daily = await sql`DELETE FROM vehicle_ops_daily WHERE dir IS NULL`
        const n = (r) => Number(r && (r.count ?? r.length)) || 0
        return res.status(200).json({ ok: true, dirMissing: { cumulative: n(cum), daily: n(daily) } })
      }
      const orgId = String((req.body && req.body.orgId) || req.query?.orgId || '')
      if (!orgId) return res.status(400).json({ error: 'orgId required' })
      await sql`DELETE FROM vehicle_ops WHERE org_id = ${orgId}`
      await sql`DELETE FROM vehicle_ops_daily WHERE org_id = ${orgId}`
      return res.status(200).json({ ok: true, deleted: orgId })
    }

    if (req.method === 'POST') {
      const token = process.env.VEHICLE_OPS_TOKEN
      if (token && req.headers['x-api-key'] !== token) {
        return res.status(401).json({ error: 'invalid api key' })
      }
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
      const buses = Array.isArray(body.buses) ? body.buses : []
      const affs = Array.isArray(body.affiliations) ? body.affiliations : []
      const { date, recordedAt } = parseAt(body.at)
      // 配属登记：在线营运状态 / 待发计划确定的 公司 + 配属线路，只更新累计表的 line_no/company，
      // 不计超速/发车，不进按日表（避免按日视图混入低速/待发车辆）
      let affiliated = 0
      if (affs.length) {
        const rows = affs.filter((a) => a && a.orgId).map((a) => ({
          org_id: String(a.orgId), line_no: String(a.lineNo || ''), company: String(a.company || ''),
          plan_time: String(a.planTime || ''),
        }))
        if (rows.length) {
          // 配属登记也做调配检测：同一辆车前后两轮配属线路不同即记一条 transfer。
          // 低速/待发车辆从不进按日表，这里是其调配历史的唯一来源。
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
              updated_at = now()`, [JSON.stringify(rows), `${date} ${recordedAt}`])
          affiliated = rows.length
        }
      }
      if (!buses.length) {
        // 无车辆数据（仅配属登记轮）也顺手滚动明细窗口，保证清理不被空数据轮次跳过
        const purged = await purgeDaily(sql, bjDate(KEEP_DAYS))
        return res.status(200).json({ ok: true, upserted: 0, affiliated, purged })
      }
      // 回填历史快照时只写按日表，避免把历史数据重复累加进累计表 vehicle_ops
      const dailyOnly = body.dailyOnly === true

      // 整轮 2 条批量 SQL，替代旧的逐车 2N 条串行写入
      const upserted = await upsertBuses(sql, buses, { date, recordedAt, dailyOnly })
      // 超速事件明细（2026-11-30 新增）：批量 INSERT，ON CONFLICT DO NOTHING 幂等安全
      const speedEvents = Array.isArray(body.speedEvents) ? body.speedEvents : []
      let eventsInserted = 0
      if (!dailyOnly && speedEvents.length) {
        const evRows = speedEvents
          .filter((e) => e && e.orgId && e.at && e.speed)
          .map((e) => ({
            org_id: String(e.orgId),
            event_at: String(e.at),
            speed: Number(e.speed),
            line_no: String(e.lineNo || ''),
          }))
        if (evRows.length) {
          await sql.query(
            `INSERT INTO vehicle_ops_speed_events (date, org_id, event_at, speed, line_no)
             SELECT $2::date, b.org_id, b.event_at, b.speed, NULLIF(b.line_no, '')
             FROM jsonb_to_recordset($1::jsonb) AS b(org_id TEXT, event_at TEXT, speed NUMERIC, line_no TEXT)
             ON CONFLICT (date, org_id, event_at) DO NOTHING`,
            [JSON.stringify(evRows), date],
          )
          eventsInserted = evRows.length
        }
      }
      // 明细窗口滚动：删除早于保留期的按日行（累计表 vehicle_ops 不动）
      const purged = await purgeDaily(sql, bjDate(KEEP_DAYS))
      return res.status(200).json({ ok: true, upserted, affiliated, purged, eventsInserted })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (e) {
    return res.status(500).json({ error: String(e && e.message || e) })
  }
}
