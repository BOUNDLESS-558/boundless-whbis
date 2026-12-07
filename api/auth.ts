// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
import { neon } from "@neondatabase/serverless";
import { randomBytes } from "node:crypto";
import { EMBEDDED_ACCOUNTS, genPass, hashPass, normAccount } from "../src/utils/auth";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-auth-token"
};
const FOREVER = 41024448e5;
let _ready = null;
async function ensureReady(sql) {
  if (!_ready) {
    _ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS app_accounts (
        norm_account TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        pass_hash TEXT NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT now()
      )`;
      await sql`CREATE TABLE IF NOT EXISTS app_sessions (
        token TEXT PRIMARY KEY,
        account TEXT NOT NULL,
        expires_at BIGINT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now()
      )`;
      for (const label of EMBEDDED_ACCOUNTS) {
        await sql`
          INSERT INTO app_accounts (norm_account, label, pass_hash)
          VALUES (${normAccount(label)}, ${label}, ${hashPass(label, genPass(label))})
          ON CONFLICT (norm_account) DO NOTHING
        `;
      }
    })().catch((e) => {
      _ready = null;
      throw e;
    });
  }
  return _ready;
}
async function currentSession(sql, req) {
  const token = String(req.headers["x-auth-token"] || "");
  if (!token)
    return null;
  const rows = await sql`SELECT * FROM app_sessions WHERE token = ${token}`;
  const s = rows[0];
  if (!s || Number(s.expires_at) && Date.now() > Number(s.expires_at))
    return null;
  return s;
}
async function handler(req, res) {
  for (const [k, v] of Object.entries(CORS))
    res.setHeader(k, v);
  if (req.method === "OPTIONS")
    return res.status(204).end();
  if (req.method !== "POST")
    return res.status(405).json({ error: "method not allowed" });
  const sql = neon(process.env.DATABASE_URL);
  try {
    await ensureReady(sql);
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const action = String(body.action || "login");
    if (action === "login") {
      const account = String(body.account || "");
      const password = String(body.password || "");
      const norm2 = normAccount(account);
      if (!norm2 || !password)
        return res.status(400).json({ ok: false, error: "\u8BF7\u8F93\u5165\u8D26\u53F7\u548C\u5BC6\u7801" });
      const rows2 = await sql`SELECT * FROM app_accounts WHERE norm_account = ${norm2}`;
      const acc2 = rows2[0];
      if (!acc2)
        return res.status(200).json({ ok: false, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" });
      if (acc2.pass_hash !== hashPass(acc2.label, password)) {
        return res.status(200).json({ ok: false, error: "\u5BC6\u7801\u9519\u8BEF" });
      }
      const days = [7, 15, 30, 0].includes(Number(body.days)) ? Number(body.days) : 30;
      const expiresAt = days > 0 ? Date.now() + days * 864e5 : FOREVER;
      const token = randomBytes(24).toString("hex");
      await sql`
        INSERT INTO app_sessions (token, account, expires_at)
        VALUES (${token}, ${acc2.label}, ${expiresAt})
      `;
      return res.status(200).json({ ok: true, token, account: acc2.label, expiresAt, source: "db" });
    }
    const session = await currentSession(sql, req);
    if (!session)
      return res.status(401).json({ ok: false, error: "\u4F1A\u8BDD\u65E0\u6548\u6216\u5DF2\u8FC7\u671F" });
    const norm = normAccount(session.account);
    const rows = await sql`SELECT * FROM app_accounts WHERE norm_account = ${norm}`;
    const acc = rows[0];
    if (!acc)
      return res.status(200).json({ ok: false, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" });
    if (action === "change") {
      const p = String(body.newPass == null ? "" : body.newPass);
      if (p.length < 6 || p.length > 32) {
        return res.status(200).json({ ok: false, error: "\u65B0\u5BC6\u7801\u9700 6~32 \u4F4D" });
      }
      await sql`UPDATE app_accounts SET pass_hash = ${hashPass(acc.label, p)}, updated_at = now() WHERE norm_account = ${norm}`;
      return res.status(200).json({ ok: true });
    }
    if (action === "reset") {
      await sql`UPDATE app_accounts SET pass_hash = ${hashPass(acc.label, genPass(acc.label))}, updated_at = now() WHERE norm_account = ${norm}`;
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ ok: false, error: "unknown action" });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e && e.message || e) });
  }
}
export {
  handler as default
};
