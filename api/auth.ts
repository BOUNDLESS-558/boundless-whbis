// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// 导入：Neon Serverless 客户端（Vercel Serverless 环境下直连数据库）
import { neon } from "@neondatabase/serverless";
// 导入：Node 加密随机数，用于生成会话 token
import { randomBytes } from "node:crypto";
// 导入：内嵌账号表与密码派生/哈希工具（与前端保持同一套口径）
import { EMBEDDED_ACCOUNTS, genPass, hashPass, normAccount } from "../src/utils/auth";
// CORS 响应头（允许任意来源与指定请求头）
const CORS = {
  // 允许任意来源（前端同域/跨域均可访问）
  "Access-Control-Allow-Origin": "*",
  // 允许的方法
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  // 允许的自定义请求头
  "Access-Control-Allow-Headers": "Content-Type, x-auth-token"
};
// 永不过期的会话过期时间戳（远期时间，约 3270 年）
const FOREVER = 41024448e5;
// 建表/初始化完成的 Promise（进程内缓存，避免每次请求重复执行）
let _ready = null;
// 确保表结构存在并补齐内嵌账号（并发安全，失败后可重试）
async function ensureReady(sql) {
  // 未初始化过才执行
  if (!_ready) {
    // 立即发起初始化并缓存 Promise
    _ready = (async () => {
      // 账号表：标准化账号为主键，存展示名与密码哈希
      await sql`CREATE TABLE IF NOT EXISTS app_accounts (
        norm_account TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        pass_hash TEXT NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT now()
      )`;
      // 会话表：token 为主键，存账号与过期时间戳
      await sql`CREATE TABLE IF NOT EXISTS app_sessions (
        token TEXT PRIMARY KEY,
        account TEXT NOT NULL,
        expires_at BIGINT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now()
      )`;
      // 逐个内嵌账号做「不存在才插入」，避免覆盖用户已改的密码
      for (const label of EMBEDDED_ACCOUNTS) {
        // 插入默认密码哈希（默认密码由 genPass 派生）
        await sql`
          INSERT INTO app_accounts (norm_account, label, pass_hash)
          VALUES (${normAccount(label)}, ${label}, ${hashPass(label, genPass(label))})
          ON CONFLICT (norm_account) DO NOTHING
        `;
      }
    })().catch((e) => {
      // 初始化失败要清空缓存，让下次请求可以重试
      _ready = null;
      // 错误继续上抛给调用方
      throw e;
    });
  }
  // 返回初始化 Promise
  return _ready;
}
// 从请求头 x-auth-token 解析当前会话，无效或过期返回 null
async function currentSession(sql, req) {
  // 取请求头里的令牌
  const token = String(req.headers["x-auth-token"] || "");
  // 无令牌视为未登录
  if (!token)
    // 无会话
    return null;
  // 按令牌查会话
  const rows = await sql`SELECT * FROM app_sessions WHERE token = ${token}`;
  // 取第一条（token 是主键，最多一条）
  const s = rows[0];
  // 无记录或已过期（expires_at 为 0 表示永不过期）都视为无效
  if (!s || Number(s.expires_at) && Date.now() > Number(s.expires_at))
    // 会话无效
    return null;
  // 返回会话记录
  return s;
}
// Vercel Serverless 入口：处理登录 / 改密 / 重置三类动作
async function handler(req, res) {
  // 统一写入 CORS 响应头
  for (const [k, v] of Object.entries(CORS))
    // 逐项设置
    res.setHeader(k, v);
  // 预检请求直接返回 204
  if (req.method === "OPTIONS")
    // 结束预检
    return res.status(204).end();
  // 仅支持 POST
  if (req.method !== "POST")
    // 方法不允许
    return res.status(405).json({ error: "method not allowed" });
  // 按环境变量建立数据库连接（惰性，无连接池常驻）
  const sql = neon(process.env.DATABASE_URL);
  // 业务处理整体 try 包装
  try {
    // 确保表结构就绪
    await ensureReady(sql);
    // 请求体兼容字符串与已解析对象两种形态
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    // 动作名（缺省按登录处理）
    const action = String(body.action || "login");
    // 登录分支
    if (action === "login") {
      // 账号原文
      const account = String(body.account || "");
      // 密码原文
      const password = String(body.password || "");
      // 标准化账号
      const norm2 = normAccount(account);
      // 账号或密码为空则拒绝
      if (!norm2 || !password)
        // 参数缺失
        return res.status(400).json({ ok: false, error: "\u8BF7\u8F93\u5165\u8D26\u53F7\u548C\u5BC6\u7801" });
      // 按标准化账号查账号记录
      const rows2 = await sql`SELECT * FROM app_accounts WHERE norm_account = ${norm2}`;
      // 取账号记录
      const acc2 = rows2[0];
      // 账号不存在
      if (!acc2)
        // 返回账号不存在
        return res.status(200).json({ ok: false, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" });
      // 密码哈希不匹配
      if (acc2.pass_hash !== hashPass(acc2.label, password)) {
        // 返回密码错误
        return res.status(200).json({ ok: false, error: "\u5BC6\u7801\u9519\u8BEF" });
      }
      // 有效期档位（仅允许 7/15/30/0，缺省 30 天）
      const days = [7, 15, 30, 0].includes(Number(body.days)) ? Number(body.days) : 30;
      // 过期时间戳：0 天表示永不过期
      const expiresAt = days > 0 ? Date.now() + days * 864e5 : FOREVER;
      // 生成 48 位十六进制随机令牌
      const token = randomBytes(24).toString("hex");
      // 写入会话表
      await sql`
        INSERT INTO app_sessions (token, account, expires_at)
        VALUES (${token}, ${acc2.label}, ${expiresAt})
      `;
      // 返回令牌与账号信息
      return res.status(200).json({ ok: true, token, account: acc2.label, expiresAt, source: "db" });
    }
    // 非登录动作都需要有效会话
    const session = await currentSession(sql, req);
    // 会话无效
    if (!session)
      // 返回 401
      return res.status(401).json({ ok: false, error: "\u4F1A\u8BDD\u65E0\u6548\u6216\u5DF2\u8FC7\u671F" });
    // 会话账号标准化
    const norm = normAccount(session.account);
    // 查该账号记录
    const rows = await sql`SELECT * FROM app_accounts WHERE norm_account = ${norm}`;
    // 取账号记录
    const acc = rows[0];
    // 账号已被移除
    if (!acc)
      // 返回账号不存在
      return res.status(200).json({ ok: false, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" });
    // 改密分支
    if (action === "change") {
      // 新密码归一为字符串
      const p = String(body.newPass == null ? "" : body.newPass);
      // 长度限制 6~32 位
      if (p.length < 6 || p.length > 32) {
        // 返回长度错误
        return res.status(200).json({ ok: false, error: "\u65B0\u5BC6\u7801\u9700 6~32 \u4F4D" });
      }
      // 更新密码哈希与更新时间
      await sql`UPDATE app_accounts SET pass_hash = ${hashPass(acc.label, p)}, updated_at = now() WHERE norm_account = ${norm}`;
      // 改密成功
      return res.status(200).json({ ok: true });
    }
    // 重置密码分支
    if (action === "reset") {
      // 把密码重置回派生默认密码
      await sql`UPDATE app_accounts SET pass_hash = ${hashPass(acc.label, genPass(acc.label))}, updated_at = now() WHERE norm_account = ${norm}`;
      // 重置成功
      return res.status(200).json({ ok: true });
    }
    // 未知动作
    return res.status(400).json({ ok: false, error: "unknown action" });
  } catch (e) {
    // 未捕获异常统一 500
    return res.status(500).json({ ok: false, error: String(e && e.message || e) });
  }
}
// 具名导出块
export {
  // Vercel Serverless 默认入口
  handler as default
};
