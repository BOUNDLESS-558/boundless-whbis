// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
import { neon } from "@neondatabase/serverless";
const KEEP_DAYS = Math.max(1, parseInt(process.env.VEHICLE_OPS_KEEP_DAYS, 10) || 31);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-api-key"
};
let _ensureTable = null;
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
      )`;
      await sql`CREATE INDEX IF NOT EXISTS idx_vehicle_ops_line_no ON vehicle_ops (line_no)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_vehicle_ops_updated ON vehicle_ops (updated_at DESC)`;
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
      await sql`CREATE INDEX IF NOT EXISTS idx_vod_date ON vehicle_ops_daily (date DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_vod_company_date ON vehicle_ops_daily (company, date DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_vod_line_date ON vehicle_ops_daily (line_no, date DESC)`;
      await sql`ALTER TABLE vehicle_ops ADD COLUMN IF NOT EXISTS dir INTEGER`;
      await sql`ALTER TABLE vehicle_ops_daily ADD COLUMN IF NOT EXISTS dir INTEGER`;
      await sql`ALTER TABLE vehicle_ops ADD COLUMN IF NOT EXISTS plan_time TEXT`;
      await sql`ALTER TABLE vehicle_ops_daily ADD COLUMN IF NOT EXISTS plan_time TEXT`;
      await sql`CREATE TABLE IF NOT EXISTS vehicle_ops_cron (
        id SERIAL PRIMARY KEY,
        trigger_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        source TEXT NOT NULL,
        action_run_id TEXT,
        status TEXT NOT NULL,
        note TEXT,
        consecutive_failures INTEGER DEFAULT 0
      )`;
      await sql`CREATE INDEX IF NOT EXISTS idx_voc_trigger ON vehicle_ops_cron (trigger_at DESC)`;
      await sql`CREATE TABLE IF NOT EXISTS vehicle_ops_speed_events (
        date DATE NOT NULL,
        org_id TEXT NOT NULL,
        event_at TEXT NOT NULL,
        speed NUMERIC NOT NULL,
        line_no TEXT,
        created_at TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (date, org_id, event_at)
      )`;
      await sql`CREATE INDEX IF NOT EXISTS idx_vse_org_date ON vehicle_ops_speed_events (org_id, date DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_vse_date ON vehicle_ops_speed_events (date DESC)`;
      // 全市车辆实时快照：服务端每 30 分钟扫一份全量位置（含经纬度），前端进入全市视图直接读，
      // 不再由每台设备各自逐方向拉取 1535 次。单行覆盖写，id 恒为 1。
      await sql`CREATE TABLE IF NOT EXISTS city_snapshot (
        id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        snap JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT now()
      )`;
    })().catch((e) => {
      _ensureTable = null;
      throw e;
    });
  }
  return _ensureTable;
}
function parseAt(at) {
  const s = String(at || "");
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  if (m)
    return { date: m[1], recordedAt: m[2] };
  const bj = new Date(Date.now() + 8 * 3600 * 1e3);
  const p = (n) => String(n).padStart(2, "0");
  return {
    date: `${bj.getUTCFullYear()}-${p(bj.getUTCMonth() + 1)}-${p(bj.getUTCDate())}`,
    recordedAt: `${p(bj.getUTCHours())}:${p(bj.getUTCMinutes())}`
  };
}
function bjDate(offsetDays = 0) {
  const bj = new Date(Date.now() + 8 * 3600 * 1e3 - offsetDays * 86400 * 1e3);
  const p = (n) => String(n).padStart(2, "0");
  return `${bj.getUTCFullYear()}-${p(bj.getUTCMonth() + 1)}-${p(bj.getUTCDate())}`;
}
async function purgeDaily(sql, before) {
  const r = await sql.query(
    "WITH del AS (DELETE FROM vehicle_ops_daily WHERE date < $1::date RETURNING 1) SELECT count(*)::int AS n FROM del",
    [before]
  );
  await sql.query("DELETE FROM vehicle_ops_speed_events WHERE date < $1::date", [before]);
  return r[0] && Number(r[0].n) || 0;
}
function toRow(r, daily = false) {
  const out = {
    orgId: r.org_id,
    lineNo: r.line_no,
    company: r.company,
    maxSpeed: Number(r.max_speed),
    speedCount: Number(r.speed_count),
    planTime: String(r.plan_time || ""),
    onlineAt: r.online_at,
    offlineAt: r.offline_at,
    departures: Number(r.departures),
    transfers: r.transfers,
    lines: r.lines,
    samples: Number(r.samples),
    dir: r.dir === null || r.dir === void 0 ? null : Number(r.dir)
  };
  if (daily) {
    out.date = r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date || "");
    out.recordedAt = String(r.recorded_at || "");
  }
  return out;
}
async function dispatchGitHub() {
  const token = process.env.GITHUB_TOKEN;
  if (!token)
    return { github: { ok: false, error: "Vercel \u672A\u914D GITHUB_TOKEN" } };
  try {
    const res = await fetch("https://api.github.com/repos/BOUNDLESS-558/boundless-whbis/actions/workflows/vehicle-ops.yml/dispatches", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "whbis-vercel-cron",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ ref: "main" })
    });
    if (!res.ok)
      return { github: { ok: false, status: res.status, error: (await res.text()).slice(0, 160) } };
    return { github: { ok: true, status: res.status } };
  } catch (e) {
    return { github: { ok: false, error: String(e && e.message || e) } };
  }
}
async function recordTrigger(sql, res, body, extra = {}) {
  const source = String(body && body.source || "cf");
  const note = String(body && body.note || "");
  const noteFull = Object.keys(extra).length ? `${note} ${JSON.stringify(extra)}` : note;
  const rows = await sql`
    INSERT INTO vehicle_ops_cron (trigger_at, source, status, note)
    VALUES (now(), ${source}, 'triggered', ${noteFull})
    RETURNING trigger_at
  `;
  const lastWrite = await sql`SELECT max(updated_at) AS t FROM vehicle_ops`;
  const lastWriteAt = lastWrite[0] && lastWrite[0].t ? new Date(lastWrite[0].t) : null;
  let cf = 0;
  if (lastWriteAt) {
    const r = await sql`SELECT count(*)::int AS n FROM vehicle_ops_cron
      WHERE trigger_at > ${lastWriteAt} AND id < (SELECT max(id) FROM vehicle_ops_cron)`;
    cf = r[0] ? Number(r[0].n) : 0;
    await sql`UPDATE vehicle_ops_cron SET consecutive_failures = ${cf}
      WHERE trigger_at = ${rows[0].trigger_at}
        AND id = (SELECT max(id) FROM vehicle_ops_cron WHERE trigger_at = ${rows[0].trigger_at})`;
  }
  return res.status(200).json({ ok: true, triggerAt: rows[0].trigger_at, consecutiveFailures: cf, ...extra });
}
async function getHealth(sql, res) {
  const trig = await sql`SELECT trigger_at, source, status, consecutive_failures
    FROM vehicle_ops_cron ORDER BY trigger_at DESC LIMIT 1`;
  const wr = await sql`SELECT max(updated_at) AS t, count(*)::int AS n FROM vehicle_ops`;
  const today = await sql`SELECT count(*)::int AS n FROM vehicle_ops_daily WHERE date = ${bjDate(0)}::date`;
  const lastWriteAt = wr[0] && wr[0].t ? new Date(wr[0].t) : null;
  const now = /* @__PURE__ */ new Date();
  const triggerBehind = trig[0] ? Math.round((now - new Date(trig[0].trigger_at)) / 6e4) : null;
  const writeBehind = lastWriteAt ? Math.round((now - lastWriteAt) / 6e4) : null;
  const triggerAgeMin = trig[0] ? (now.getTime() - new Date(trig[0].trigger_at).getTime()) / 6e4 : 0;
  const writeAfterTrigger = !!lastWriteAt && !!trig[0] && lastWriteAt.getTime() >= new Date(trig[0].trigger_at).getTime();
  const ok = !!lastWriteAt && (!trig[0] || writeAfterTrigger || triggerAgeMin < 3);
  return res.status(200).json({
    ok,
    lastTriggerAt: trig[0] ? trig[0].trigger_at : null,
    lastWriteAt: lastWriteAt ? lastWriteAt.toISOString() : null,
    triggerBehindMin: triggerBehind,
    writeBehindMin: writeBehind,
    rowsTotal: wr[0] ? Number(wr[0].n) : 0,
    rowsToday: today[0] ? Number(today[0].n) : 0,
    consecutiveFailures: trig[0] ? Number(trig[0].consecutive_failures || 0) : 0,
    checkedAt: now.toISOString()
  });
}
async function getVehicleHistory(sql, res, q) {
  const orgId = String(q.orgId || "").trim();
  if (!orgId)
    return res.status(400).json({ error: "orgId required" });
  const where = [];
  const params = [];
  const add = (clause, ...values) => {
    let out = clause;
    for (const v of values) {
      params.push(v);
      out = out.replace("?", `$${params.length}`);
    }
    where.push(out);
  };
  add("org_id = ?", orgId);
  if (q.from)
    add("date >= ?::date", q.from);
  if (q.to)
    add("date <= ?::date", q.to);
  const rows = await sql.query(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date, line_no, company, max_speed, speed_count,
            online_at, offline_at, departures, transfers, lines, samples, recorded_at, dir
     FROM vehicle_ops_daily
     WHERE ${where.join(" AND ")}
     ORDER BY date DESC, recorded_at DESC`,
    params
  );
  const cum = await sql`SELECT * FROM vehicle_ops WHERE org_id = ${orgId} LIMIT 1`;
  const c = cum[0] || null;
  if (!rows.length && c) {
    const iso = c.updated_at ? new Date(c.updated_at).toISOString() : "";
    rows.push({
      date: iso ? iso.slice(0, 10) : bjDate(0),
      line_no: c.line_no || "",
      company: c.company || "",
      max_speed: Number(c.max_speed) || 0,
      speed_count: Number(c.speed_count) || 0,
      online_at: c.online_at || "",
      offline_at: c.offline_at || "",
      departures: Number(c.departures) || 0,
      transfers: c.transfers || [],
      lines: c.lines || [],
      samples: Number(c.samples) || 0,
      recorded_at: iso ? iso.slice(11, 16) : "",
      dir: c.dir == null ? null : Number(c.dir)
    });
  }
  const evRows = await sql.query(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date,
            json_agg(json_build_object('at', event_at, 'speed', speed, 'lineNo', line_no)
                     ORDER BY event_at) AS events
     FROM vehicle_ops_speed_events
     WHERE org_id = $1
     GROUP BY date`,
    [orgId]
  );
  const evByDate = {};
  for (const row of evRows)
    evByDate[row.date] = row.events || [];
  return res.status(200).json({
    orgId,
    company: c ? c.company : rows[0] ? rows[0].company : "",
    lineNo: c && c.line_no || rows[0] && rows[0].line_no || "",
    planTime: c && c.plan_time || rows[0] && rows[0].plan_time || "",
    // 累计表的 transfers 是完整历史（含配属变更检测），按日表可能只有采样轮的记录
    transfers: Array.isArray(c && c.transfers) ? c.transfers : [],
    transferCount: Array.isArray(c && c.transfers) ? c.transfers.length : rows.reduce((n, r) => n + (r.transfers || []).length, 0),
    maxSpeed: c ? Number(c.max_speed) : 0,
    totalSpeedCount: c ? Number(c.speed_count) : 0,
    totalDepartures: c ? Number(c.departures) : 0,
    days: rows.map((r) => ({
      date: r.date,
      lineNo: r.line_no,
      recordedAt: r.recorded_at,
      maxSpeed: Number(r.max_speed),
      speedCount: Number(r.speed_count),
      departures: Number(r.departures),
      transfers: r.transfers || [],
      lines: r.lines || [],
      samples: Number(r.samples),
      dir: r.dir === null || r.dir === void 0 ? null : Number(r.dir),
      speedEvents: evByDate[r.date] || []
      // 当日超速事件明细 [{at, speed, lineNo}]
    })),
    updated: rows.length ? String(rows[0].recorded_at || "") : ""
  });
}
async function getDaily(sql, res, q) {
  const where = [];
  const params = [];
  const add = (clause, ...values) => {
    let out = clause;
    for (const v of values) {
      params.push(v);
      out = out.replace("?", `$${params.length}`);
    }
    where.push(out);
  };
  if (q.date)
    add("date = ?::date", q.date);
  else if (q.year)
    add("EXTRACT(YEAR FROM date) = ?", Number(q.year));
  if (q.month && !q.date)
    add("EXTRACT(MONTH FROM date) = ?", Number(q.month));
  if (q.company)
    add("company ILIKE '%' || ? || '%'", q.company);
  if (q.line)
    add("(line_no = ? OR lines::text LIKE '%' || ? || '%')", q.line, q.line);
  if (q.keyword)
    add(
      "(org_id ILIKE '%' || ? || '%' OR line_no ILIKE '%' || ? || '%' OR company ILIKE '%' || ? || '%')",
      q.keyword,
      q.keyword,
      q.keyword
    );
  if (q.speedOnly === "1")
    add("speed_count > 0");
  if (q.transferOnly === "1")
    add("jsonb_array_length(COALESCE(transfers, '[]'::jsonb)) > 0");
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const countRes = await sql.query(`SELECT count(*)::int AS total FROM vehicle_ops_daily ${whereSql}`, params);
  const total = countRes[0] ? Number(countRes[0].total) : 0;
  let limitSql = "";
  if (q.all !== "1") {
    const pageSize = Math.min(500, Math.max(1, parseInt(q.pageSize, 10) || 20));
    const page = Math.max(1, parseInt(q.page, 10) || 1);
    params.push(pageSize, (page - 1) * pageSize);
    limitSql = ` LIMIT $${params.length - 1} OFFSET $${params.length}`;
  }
  const rows = await sql.query(
    `SELECT * FROM vehicle_ops_daily ${whereSql} ORDER BY date DESC, recorded_at DESC, max_speed DESC${limitSql}`,
    params
  );
  const updated = rows.length ? String(rows[0].updated_at || "") : "";
  const days = (await sql`SELECT to_char(date, 'YYYY-MM-DD') AS d FROM vehicle_ops_daily GROUP BY date ORDER BY date DESC`).map((r) => r.d).filter(Boolean);
  const companies = (await sql`SELECT DISTINCT company FROM vehicle_ops_daily WHERE company IS NOT NULL AND company <> '' ORDER BY company`).map((r) => r.company).filter(Boolean);
  const lines = (await sql`SELECT DISTINCT line_no FROM vehicle_ops_daily WHERE line_no IS NOT NULL AND line_no <> '' ORDER BY line_no`).map((r) => r.line_no).filter(Boolean);
  return res.status(200).json({ total, updated, days, companies, lines, rows: rows.map((r) => toRow(r, true)) });
}
const RECORD_COLS = `org_id TEXT, line_no TEXT, company TEXT, max_speed NUMERIC, speed_count INTEGER,
    online_at TEXT, offline_at TEXT, departures INTEGER, transfers JSONB, lines JSONB, samples INTEGER, dir INTEGER`;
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
function normalizeBuses(buses) {
  const map = /* @__PURE__ */ new Map();
  for (const b of buses || []) {
    const orgId = String(b && b.orgId || "");
    if (!orgId)
      continue;
    map.set(orgId, {
      org_id: orgId,
      line_no: String(b && b.lineNo || ""),
      company: String(b && b.company || ""),
      max_speed: Number(b && b.maxSpeed) || 0,
      speed_count: Number(b && b.speedCount) || 0,
      online_at: String(b && b.onlineAt || ""),
      offline_at: String(b && b.offlineAt || ""),
      departures: Number(b && b.departures) || 0,
      transfers: Array.isArray(b && b.transfers) ? b.transfers : [],
      lines: Array.isArray(b && b.lines) ? b.lines : [],
      samples: Number(b && b.samples) || 0,
      dir: b && (b.dir === 0 || b.dir === 1 || b.dir === "0" || b.dir === "1") ? Number(b.dir) : null
    });
  }
  return Array.from(map.values());
}
async function upsertBuses(sql, buses, { date, recordedAt, dailyOnly = false } = {}) {
  const rows = normalizeBuses(buses);
  if (!rows.length)
    return 0;
  const payload = JSON.stringify(rows);
  if (!dailyOnly)
    await sql.query(UPSERT_CUMULATIVE, [payload]);
  await sql.query(UPSERT_DAILY, [payload, date, recordedAt]);
  return rows.length;
}
async function getArchive(sql, res, q) {
  const month = String(q.month || "");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({ error: "month must be YYYY-MM" });
  }
  const [yy, mm] = month.split("-").map(Number);
  const from = `${month}-01`;
  const to = new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  const daily = await sql.query(
    "SELECT * FROM vehicle_ops_daily WHERE date >= $1::date AND date <= $2::date ORDER BY date ASC, org_id ASC",
    [from, to]
  );
  let events = [];
  try {
    events = await sql.query(
      "SELECT date, org_id, event_at, speed, line_no FROM vehicle_ops_speed_events WHERE date >= $1::date AND date <= $2::date ORDER BY date ASC, org_id ASC, event_at ASC",
      [from, to]
    );
  } catch (e) {
  }
  const cumulative = await sql.query("SELECT * FROM vehicle_ops ORDER BY org_id ASC");
  const byOrg = {};
  const put = (orgId) => {
    if (!byOrg[orgId])
      byOrg[orgId] = {
        orgId,
        lineNo: "",
        company: "",
        lines: [],
        maxSpeed: 0,
        speedCount: 0,
        onlineAt: "",
        offlineAt: "",
        departures: 0,
        transfers: [],
        days: {}
      };
    return byOrg[orgId];
  };
  const minAt = (a, b) => a && (!b || a < b) ? a : b || a;
  const maxAt = (a, b) => a && (!b || a > b) ? a : b || a;
  const mergeTransfers = (old, add) => {
    const seen = new Set((old || []).map((t) => `${t.from}|${t.to}|${t.at}`));
    for (const t of add || []) {
      const k = `${t.from}|${t.to}|${t.at}`;
      if (!seen.has(k)) {
        seen.add(k);
        old.push(t);
      }
    }
  };
  for (const r of cumulative) {
    const v = put(r.org_id);
    v.lineNo = r.line_no || v.lineNo;
    v.company = r.company || v.company;
    v.lines = r.lines || v.lines;
    v.maxSpeed = Math.max(v.maxSpeed, Number(r.max_speed) || 0);
    v.onlineAt = minAt(v.onlineAt, r.online_at);
    v.offlineAt = maxAt(v.offlineAt, r.offline_at);
    v.departures += Number(r.departures) || 0;
    mergeTransfers(v.transfers, r.transfers);
  }
  for (const r of daily) {
    const d = r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date || "");
    const v = put(r.org_id);
    v.lineNo = r.line_no || v.lineNo;
    v.company = r.company || v.company;
    v.lines = r.lines && r.lines.length ? r.lines : v.lines;
    v.maxSpeed = Math.max(v.maxSpeed, Number(r.max_speed) || 0);
    v.speedCount += Number(r.speed_count) || 0;
    v.onlineAt = minAt(v.onlineAt, r.online_at);
    v.offlineAt = maxAt(v.offlineAt, r.offline_at);
    v.departures += Number(r.departures) || 0;
    mergeTransfers(v.transfers, r.transfers);
    v.days[d] = {
      date: d,
      lineNo: r.line_no || "",
      recordedAt: String(r.recorded_at || ""),
      speedCount: Number(r.speed_count) || 0,
      maxSpeed: Number(r.max_speed) || 0,
      onlineAt: r.online_at || "",
      offlineAt: r.offline_at || "",
      departures: Number(r.departures) || 0,
      transfers: r.transfers || []
    };
  }
  const eventMap = {};
  for (const e of events) {
    const d = e.date instanceof Date ? e.date.toISOString().slice(0, 10) : String(e.date || "");
    const key = `${e.org_id}|${d}`;
    if (!eventMap[key])
      eventMap[key] = [];
    eventMap[key].push({ at: String(e.event_at || ""), speed: Number(e.speed) || 0, lineNo: e.line_no || "" });
  }
  for (const [key, list] of Object.entries(eventMap)) {
    const [orgId, d] = key.split("|");
    const v = put(orgId);
    if (!v.days[d])
      v.days[d] = { date: d, lineNo: "", recordedAt: "", speedCount: 0, maxSpeed: 0, onlineAt: "", offlineAt: "", departures: 0, transfers: [] };
    v.days[d].speedEvents = list;
  }
  const vehicles = Object.values(byOrg).map((v) => {
    v.days = Object.values(v.days);
    return v;
  });
  return res.status(200).json({
    month,
    from,
    to,
    generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    summary: {
      vehicles: vehicles.length,
      records: daily.length,
      speedEvents: events.length,
      days: new Set(daily.map((r) => r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date || ""))).size
    },
    vehicles
  });
}
async function getCitySnapshot(sql, res) {
  const rows = await sql`SELECT snap, updated_at FROM city_snapshot WHERE id = 1`;
  const r = rows[0] || null;
  if (!r || !r.snap) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ ok: true, empty: true, at: 0, count: 0, buses: [] });
  }
  const snap = typeof r.snap === "string" ? JSON.parse(r.snap) : r.snap;
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ ...snap, ok: true, serverUpdatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : "" });
}
async function saveCitySnapshot(sql, res, body) {
  const snap = {
    at: Number(body && body.at) || Date.now(),
    ms: Number(body && body.ms) || 0,
    total: Number(body && body.total) || 0,
    done: Number(body && body.done) || 0,
    failed: Number(body && body.failed) || 0,
    lines: Number(body && body.lines) || 0,
    count: Number(body && body.count) || 0,
    buses: Array.isArray(body && body.buses) ? body.buses : [],
    partial: !!(body && body.partial)
  };
  await sql`INSERT INTO city_snapshot (id, snap, updated_at)
    VALUES (1, ${JSON.stringify(snap)}::jsonb, now())
    ON CONFLICT (id) DO UPDATE SET snap = EXCLUDED.snap, updated_at = now()`;
  return res.status(200).json({ ok: true, at: snap.at, count: snap.count });
}
async function handler(req, res) {
  for (const [k, v] of Object.entries(CORS))
    res.setHeader(k, v);
  if (req.method === "OPTIONS")
    return res.status(204).end();
  const sql = neon(process.env.DATABASE_URL);
  const q = req.query || {};
  const secret = process.env.CRON_SECRET;
  const auth = String(req.headers.authorization || "");
  const isCron = !!secret && auth === `Bearer ${secret}`;
  try {
    await ensureTable(sql);
    if (req.method === "GET" && isCron) {
      const extra = await dispatchGitHub();
      return await recordTrigger(sql, res, { source: "vercel-cron" }, extra);
    }
    if (req.method === "POST" && q.view === "trigger") {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      return await recordTrigger(sql, res, body);
    }
    if (req.method === "GET" && q.view === "health") {
      return await getHealth(sql, res);
    }
    if (req.method === "GET" && q.view === "city-snapshot") {
      return await getCitySnapshot(sql, res);
    }
    if (req.method === "GET") {
      if (q.view === "daily")
        return await getDaily(sql, res, q);
      if (q.view === "vehicle")
        return await getVehicleHistory(sql, res, q);
      if (q.view === "archive")
        return await getArchive(sql, res, q);
      if (q.view === "vehicles") {
        const rows2 = await sql`SELECT org_id, line_no, company, max_speed, speed_count,
          departures, updated_at, plan_time,
          jsonb_array_length(COALESCE(transfers, '[]'::jsonb)) AS transfer_count
          FROM vehicle_ops ORDER BY speed_count DESC, max_speed DESC`;
        return res.status(200).json({
          updated: rows2[0] ? String(rows2[0].updated_at || "") : "",
          vehicles: rows2.map((r) => ({
            orgId: r.org_id,
            lineNo: r.line_no,
            company: r.company,
            maxSpeed: Number(r.max_speed) || 0,
            speedCount: Number(r.speed_count) || 0,
            departures: Number(r.departures) || 0,
            transferCount: Number(r.transfer_count) || 0,
            planTime: r.plan_time || ""
          }))
        });
      }
      const rows = await sql`SELECT * FROM vehicle_ops ORDER BY updated_at DESC`;
      return res.status(200).json({
        updated: rows[0] ? rows[0].updated_at : "",
        buses: rows.reduce((acc, r) => {
          acc[r.org_id] = toRow(r);
          return acc;
        }, {})
      });
    }
    if (req.method === "DELETE") {
      const token = process.env.VEHICLE_OPS_TOKEN;
      if (token && req.headers["x-api-key"] !== token) {
        return res.status(401).json({ error: "invalid api key" });
      }
      if (req.query?.all === "1") {
        await sql`TRUNCATE TABLE vehicle_ops, vehicle_ops_daily`;
        return res.status(200).json({ ok: true, truncated: ["vehicle_ops", "vehicle_ops_daily"] });
      }
      if (req.query?.before) {
        const before = String(req.query.before);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(before))
          return res.status(400).json({ error: "before must be YYYY-MM-DD" });
        const purged = await purgeDaily(sql, before);
        return res.status(200).json({ ok: true, before, purged });
      }
      if (req.query?.dirMissing === "1") {
        const cum = await sql`DELETE FROM vehicle_ops WHERE dir IS NULL`;
        const daily = await sql`DELETE FROM vehicle_ops_daily WHERE dir IS NULL`;
        const n = (r) => Number(r && (r.count ?? r.length)) || 0;
        return res.status(200).json({ ok: true, dirMissing: { cumulative: n(cum), daily: n(daily) } });
      }
      const orgId = String(req.body && req.body.orgId || req.query?.orgId || "");
      if (!orgId)
        return res.status(400).json({ error: "orgId required" });
      await sql`DELETE FROM vehicle_ops WHERE org_id = ${orgId}`;
      await sql`DELETE FROM vehicle_ops_daily WHERE org_id = ${orgId}`;
      return res.status(200).json({ ok: true, deleted: orgId });
    }
    if (req.method === "POST") {
      const token = process.env.VEHICLE_OPS_TOKEN;
      if (token && req.headers["x-api-key"] !== token) {
        return res.status(401).json({ error: "invalid api key" });
      }
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      // 全市快照走单行覆盖写，与营运档案（按 orgId 累加）完全不同，单独分流
      if (q.view === "city-snapshot")
        return await saveCitySnapshot(sql, res, body);
      const buses = Array.isArray(body.buses) ? body.buses : [];
      const affs = Array.isArray(body.affiliations) ? body.affiliations : [];
      const { date, recordedAt } = parseAt(body.at);
      let affiliated = 0;
      if (affs.length) {
        const rows = affs.filter((a) => a && a.orgId).map((a) => ({
          org_id: String(a.orgId),
          line_no: String(a.lineNo || ""),
          company: String(a.company || ""),
          plan_time: String(a.planTime || "")
        }));
        if (rows.length) {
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
          affiliated = rows.length;
        }
      }
      if (!buses.length) {
        const purged2 = await purgeDaily(sql, bjDate(KEEP_DAYS));
        return res.status(200).json({ ok: true, upserted: 0, affiliated, purged: purged2 });
      }
      const dailyOnly = body.dailyOnly === true;
      const upserted = await upsertBuses(sql, buses, { date, recordedAt, dailyOnly });
      const speedEvents = Array.isArray(body.speedEvents) ? body.speedEvents : [];
      let eventsInserted = 0;
      if (!dailyOnly && speedEvents.length) {
        const evRows = speedEvents.filter((e) => e && e.orgId && e.at && e.speed).map((e) => ({
          org_id: String(e.orgId),
          event_at: String(e.at),
          speed: Number(e.speed),
          line_no: String(e.lineNo || "")
        }));
        if (evRows.length) {
          await sql.query(
            `INSERT INTO vehicle_ops_speed_events (date, org_id, event_at, speed, line_no)
             SELECT $2::date, b.org_id, b.event_at, b.speed, NULLIF(b.line_no, '')
             FROM jsonb_to_recordset($1::jsonb) AS b(org_id TEXT, event_at TEXT, speed NUMERIC, line_no TEXT)
             ON CONFLICT (date, org_id, event_at) DO NOTHING`,
            [JSON.stringify(evRows), date]
          );
          eventsInserted = evRows.length;
        }
      }
      const purged = await purgeDaily(sql, bjDate(KEEP_DAYS));
      return res.status(200).json({ ok: true, upserted, affiliated, purged, eventsInserted });
    }
    return res.status(405).json({ error: "method not allowed" });
  } catch (e) {
    return res.status(500).json({ error: String(e && e.message || e) });
  }
}
export {
  handler as default,
  upsertBuses
};
