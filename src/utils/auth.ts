// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// auth.ts — 登录认证 / 会话 / 密码 / 记住我 工具集
//   核心能力：内嵌账号静态鉴权、MD5 密码哈希、本地会话读写、
//   后端 authRequest 调用、记住我（AES-like XOR + base64）加解密。
//   所有存储经 uni.getStorageSync / setStorageSync，异常时静默降级。
// ─────────────────────────────────────────────────────────────
import { md5 } from "./md5";
import { APP_CONFIG } from "../config";
const SESSION_KEY = "whbis:session";
const AUTH_TOKEN_KEY = "whbis:auth-token";
const PASS_OVERRIDE_KEY = "whbis:pass-override";
const SESSION_DAYS_KEY = "whbis:session-days";
const SESSION_DAY_OPTS = [7, 15, 30, 0];
const LEGACY_TTL = 30 * 24 * 3600 * 1e3;
const EMBEDDED_ACCOUNTS = [
  "Jay11011910",
  "wxid_7buto3i56z2122",
  "tomboyfreak",
  "WH6120GD",
  "wuhanbus585",
  "BOUNDLESS_558",
  "l296625",
  "wxid_byqyi6k0nr3r22",
  "WG6120BEVHR3",
  "Lazian-",
  "XY8xiaoyu8",
  "turbo"
];
const EMBEDDED_MAP = new Map(EMBEDDED_ACCOUNTS.map((n) => [normAccount(n), n]));
const PASS_SECRET = "whbis:pass:v1:";
const PASS_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const PASS_LEN = 13;
// 根据账号生成内嵌默认密码：MD5(PASS_SECRET + norm) → 取前 13 个字节映射到 PASS_ALPHABET
function genPass(account) {
  const norm = normAccount(account);
  const h = md5(PASS_SECRET + norm);
  let out = "";
  for (let i = 0; i < PASS_LEN; i++) {
    const byte = parseInt(h.substr(i * 2, 2), 16);
    out += PASS_ALPHABET[byte % PASS_ALPHABET.length];
  }
  return out;
}
// 账号标准化：去空格转小写，用于 storage key 与内嵌账号表的统一匹配
function normAccount(s) {
  return String(s == null ? "" : s).trim().toLowerCase();
}
// 读取 uni storage 并解析为对象：字符串自动 JSON.parse，异常返回 {}
function readStore(key) {
  let v;
  try {
    v = uni.getStorageSync(key);
  } catch (e) {
    return {};
  }
  if (!v)
    return {};
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch (e) {
      return {};
    }
  }
  return v && typeof v === "object" ? v : {};
}
// 写入 uni storage，返回是否成功
function writeStore(key, val) {
  try {
    uni.setStorageSync(key, val);
    return true;
  } catch (e) {
    return false;
  }
}
// 调用后端认证接口（POST APP_CONFIG.authApi），携带可选 x-auth-token；失败统一返回 null
function authRequest(data, token) {
  return new Promise((resolve) => {
    try {
      uni.request({
        url: APP_CONFIG.authApi,
        method: "POST",
        timeout: 6e3,
        header: {
          "Content-Type": "application/json",
          ...token ? { "x-auth-token": token } : {}
        },
        data,
        success: (res) => resolve(res && res.statusCode === 200 ? res.data || null : null),
        fail: () => resolve(null)
      });
    } catch (e) {
      resolve(null);
    }
  });
}
// 密码哈希：MD5(PASS_SECRET + "u:" + normAccount + ":" + pwd)，用于本地覆盖存储
function hashPass(account, pwd) {
  return md5(PASS_SECRET + "u:" + normAccount(account) + ":" + String(pwd));
}
// 读取本地密码覆盖表（key=normAccount, value=hashPass），异常返回 {}
function readOverrides() {
  const v = readStore(PASS_OVERRIDE_KEY);
  return v && typeof v === "object" ? v : {};
}
// 是否已为该账号设置过本地自定义密码
function hasCustomPass(account) {
  return !!readOverrides()[normAccount(account)];
}
// 校验密码：优先本地覆盖表比对哈希，其次与内嵌默认密码 genPass 比较
function verifyPass(account, password) {
  if (!password)
    return false;
  const h = readOverrides()[normAccount(account)];
  if (h)
    return h === hashPass(account, password);
  return String(password) === genPass(account);
}
// 设置本地自定义密码（仅内嵌账号可设），存入覆盖表；返回 { ok, error? }
function setPassword(account, newPass) {
  const acc = normAccount(account);
  if (!acc || !EMBEDDED_MAP.has(acc))
    return { ok: false, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" };
  const p = String(newPass == null ? "" : newPass);
  if (p.length < 6 || p.length > 32)
    return { ok: false, error: "\u65B0\u5BC6\u7801\u9700 6~32 \u4F4D" };
  const o = readOverrides();
  o[acc] = hashPass(account, p);
  if (!writeStore(PASS_OVERRIDE_KEY, o))
    return { ok: false, error: "\u5B58\u50A8\u4E0D\u53EF\u7528\uFF0C\u5BC6\u7801\u672A\u4FDD\u5B58" };
  return { ok: true };
}
// 清除本地密码覆盖（恢复默认密码），返回 { ok, error? }
function localReset(account) {
  const acc = normAccount(account);
  const o = readOverrides();
  if (o[acc]) {
    delete o[acc];
    if (!writeStore(PASS_OVERRIDE_KEY, o))
      return { ok: false, error: "\u5B58\u50A8\u4E0D\u53EF\u7528\uFF0C\u672A\u6062\u590D" };
  }
  return { ok: true };
}
// 改密：有 token 时优先调后端 change 接口（source=db），失败回退到本地 setPassword
async function changePassword(account, newPass) {
  const p = String(newPass == null ? "" : newPass);
  if (p.length < 6 || p.length > 32)
    return { ok: false, error: "\u65B0\u5BC6\u7801\u9700 6~32 \u4F4D" };
  const token = String(uni.getStorageSync(AUTH_TOKEN_KEY) || "");
  if (token) {
    const r = await authRequest({ action: "change", newPass: p }, token);
    if (r && r.ok) {
      setPassword(account, p);
      return { ok: true, source: "db" };
    }
    if (r && r.error)
      return { ok: false, error: r.error };
  }
  return setPassword(account, p);
}
// 重置密码：有 token 时优先调后端 reset 接口（source=db），失败回退到本地 localReset
async function resetPassword(account) {
  const token = String(uni.getStorageSync(AUTH_TOKEN_KEY) || "");
  if (token) {
    const r = await authRequest({ action: "reset" }, token);
    if (r && r.ok) {
      localReset(account);
      return { ok: true, source: "db" };
    }
    if (r && r.error)
      return { ok: false, error: r.error };
  }
  return localReset(account);
}
// 计算会话过期时间戳：优先 ses.expiresAt，其次 loginAt + LEGACY_TTL（30天），0 表示永不过期
function expiryOf(ses) {
  if (!ses)
    return 0;
  if (ses.expiresAt === 0)
    return 0;
  if (ses.expiresAt)
    return ses.expiresAt;
  return (ses.loginAt || 0) + LEGACY_TTL;
}
// 获取当前登录账号（已过期或非法账号返回 null），供 isLoggedIn 复用
function currentAccount() {
  const ses = readStore(SESSION_KEY);
  if (!ses || !ses.account)
    return null;
  if (!ses.loginAt)
    return null;
  const exp = expiryOf(ses);
  if (exp && Date.now() > exp)
    return null;
  if (!EMBEDDED_MAP.has(normAccount(ses.account)))
    return null;
  return ses.account;
}
// 获取当前会话信息 { account, loginAt, expiresAt }，未登录或已过期返回 null
function getSessionInfo() {
  const ses = readStore(SESSION_KEY);
  if (!ses || !ses.account || !ses.loginAt)
    return null;
  if (!EMBEDDED_MAP.has(normAccount(ses.account)))
    return null;
  const exp = expiryOf(ses);
  if (exp && Date.now() > exp)
    return null;
  return { account: ses.account, loginAt: ses.loginAt, expiresAt: exp };
}
// 读取会话有效期（天），默认 30；仅允许 7/15/30/0（0=永不过期）
function getSessionDays() {
  try {
    const v = Number(uni.getStorageSync(SESSION_DAYS_KEY));
    if (SESSION_DAY_OPTS.includes(v))
      return v;
  } catch (e) {
  }
  return 30;
}
// 设置会话有效期（天），同时刷新当前会话的 expiresAt；返回实际生效值
function setSessionDays(days) {
  const d = SESSION_DAY_OPTS.includes(Number(days)) ? Number(days) : 30;
  writeStore(SESSION_DAYS_KEY, d);
  const ses = readStore(SESSION_KEY);
  if (ses && ses.account && EMBEDDED_MAP.has(normAccount(ses.account)) && ses.loginAt) {
    ses.expiresAt = d > 0 ? Date.now() + d * 864e5 : 0;
    writeStore(SESSION_KEY, ses);
  }
  return d;
}
// 是否已登录（currentAccount 非空）
function isLoggedIn() {
  return !!currentAccount();
}
// 登录主流程：先试后端 login → 失败且密码错误时尝试默认密码同步 → 最后回退本地鉴权
async function login(account, password) {
  const acc = normAccount(account);
  if (!acc || !password)
    return { ok: false, error: "\u8BF7\u8F93\u5165\u8D26\u53F7\u548C\u5BC6\u7801" };
  const days = getSessionDays();
  const db = await authRequest({ action: "login", account, password, days });
  if (db && db.ok) {
    writeStore(SESSION_KEY, {
      account: db.account || EMBEDDED_MAP.get(acc) || account,
      loginAt: Date.now(),
      expiresAt: db.expiresAt || 0
    });
    writeStore(AUTH_TOKEN_KEY, db.token || "");
    return { ok: true, source: "db" };
  }
  if (db && db.error) {
    if (db.error === "\u5BC6\u7801\u9519\u8BEF" && EMBEDDED_MAP.has(acc) && verifyPass(account, password)) {
      const def = await authRequest({ action: "login", account, password: genPass(account), days });
      if (def && def.ok) {
        await authRequest({ action: "change", newPass: String(password) }, def.token);
        writeStore(SESSION_KEY, { account: def.account || EMBEDDED_MAP.get(acc), loginAt: Date.now(), expiresAt: def.expiresAt || 0 });
        writeStore(AUTH_TOKEN_KEY, def.token || "");
        return { ok: true, source: "db-synced" };
      }
    } else {
      return { ok: false, error: db.error };
    }
  }
  if (!EMBEDDED_MAP.has(acc))
    return { ok: false, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" };
  if (!verifyPass(account, password))
    return { ok: false, error: "\u5BC6\u7801\u9519\u8BEF" };
  writeStore(SESSION_KEY, {
    account: EMBEDDED_MAP.get(acc),
    loginAt: Date.now(),
    expiresAt: days > 0 ? Date.now() + days * 864e5 : 0
  });
  return { ok: true, source: "local" };
}
// 退出登录：清除本地会话 token 与账号信息
function logout() {
  try {
    uni.removeStorageSync(SESSION_KEY);
    uni.removeStorageSync(AUTH_TOKEN_KEY);
  } catch (e) {
  }
}
const REMEMBER_KEY = "whbis:remember-me";
const REMEMBER_SECRET = "whbis:remember:v1:";
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
// base64 编码（无依赖，兼容 Uint8Array）
function b64enc(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    s += B64[b0 >> 2];
    s += B64[(b0 & 3) << 4 | b1 >> 4];
    s += b1 === void 0 ? "=" : B64[(b1 & 15) << 2 | b2 >> 6];
    s += b2 === void 0 ? "" : B64[b2 & 63];
  }
  return s;
}
// base64 解码为字节数组（去掉填充后按 4 字符一组还原）
function b64dec(str) {
  const clean = String(str).replace(/=+$/, "");
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64.indexOf(clean[i]);
    const c1 = B64.indexOf(clean[i + 1]);
    const c2 = B64.indexOf(clean[i + 2]);
    const c3 = B64.indexOf(clean[i + 3]);
    bytes.push(c0 << 2 | c1 >> 4);
    if (clean[i + 2] && c2 !== -1)
      bytes.push((c1 & 15) << 4 | c2 >> 2);
    if (clean[i + 3] && c3 !== -1)
      bytes.push((c2 & 3) << 6 | c3);
  }
  return bytes;
}
// 从账号派生确定性密钥流：MD5(REMEMBER_SECRET + norm + ":" + n) 逐块填充至 len 字节
function deriveKeystream(account, len) {
  const base = REMEMBER_SECRET + normAccount(account);
  const ks = [];
  let n = 0;
  while (ks.length < len) {
    const h = md5(base + ":" + n);
    for (let i = 0; i < h.length && ks.length < len; i += 2)
      ks.push(parseInt(h.substr(i, 2), 16));
    n++;
  }
  return ks;
}
// 字符串 → UTF-8 字节数组（兼容 surrogate pair）
function utf8Bytes(str) {
  return Array.from(unescape(encodeURIComponent(String(str))), (c) => c.charCodeAt(0));
}
// UTF-8 字节数组 → 字符串（与 utf8Bytes 互逆）
function bytesUtf8(bytes) {
  return decodeURIComponent(escape(String.fromCharCode.apply(null, bytes)));
}
// 逐字节 XOR，密钥流不足时静默截断
function xor(a, k) {
  return a.map((b, i) => b ^ k[i]);
}
// 加密保存「记住我」：密码 XOR 密钥流后 base64 存入 storage
function saveRemember(account, password) {
  const norm = normAccount(account);
  const raw = String(account == null ? "" : account).trim();
  if (!norm || !password)
    return false;
  const inB = utf8Bytes(password);
  const ct = xor(inB, deriveKeystream(norm, inB.length));
  return writeStore(REMEMBER_KEY, { a: raw || norm, c: b64enc(ct) });
}
// 读取并解密「记住我」：base64 解码后 XOR 密钥流还原明文密码，异常返回 null
function loadRemember() {
  const v = readStore(REMEMBER_KEY);
  if (!v || !v.a || !v.c)
    return null;
  try {
    const ct = b64dec(v.c);
    const pt = xor(ct, deriveKeystream(normAccount(v.a), ct.length));
    return { account: v.a, password: bytesUtf8(pt) };
  } catch (e) {
    return null;
  }
}
// 清除「记住我」存储
function clearRemember() {
  try {
    uni.removeStorageSync(REMEMBER_KEY);
  } catch (e) {
  }
}
// 是否已保存「记住我」凭证
function hasRemember() {
  const v = readStore(REMEMBER_KEY);
  return !!(v && v.a && v.c);
}
// 未登录时跳转登录页并携带 redirect 参数，已登录直接返回 true
function requireLogin() {
  if (isLoggedIn())
    return true;
  let url = "/pages/login/login";
  const hash = String(window.location.hash || "");
  if (hash.startsWith("#/")) {
    url += "?redirect=" + encodeURIComponent(hash.slice(1));
  }
  uni.redirectTo({ url });
  return false;
}
export {
  EMBEDDED_ACCOUNTS,
  SESSION_DAY_OPTS,
  changePassword,
  clearRemember,
  currentAccount,
  genPass,
  getSessionDays,
  getSessionInfo,
  hasCustomPass,
  hasRemember,
  hashPass,
  isLoggedIn,
  loadRemember,
  login,
  logout,
  normAccount,
  requireLogin,
  resetPassword,
  saveRemember,
  setPassword,
  setSessionDays,
  verifyPass
};
