// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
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
function normAccount(s) {
  return String(s == null ? "" : s).trim().toLowerCase();
}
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
function writeStore(key, val) {
  try {
    uni.setStorageSync(key, val);
    return true;
  } catch (e) {
    return false;
  }
}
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
function hashPass(account, pwd) {
  return md5(PASS_SECRET + "u:" + normAccount(account) + ":" + String(pwd));
}
function readOverrides() {
  const v = readStore(PASS_OVERRIDE_KEY);
  return v && typeof v === "object" ? v : {};
}
function hasCustomPass(account) {
  return !!readOverrides()[normAccount(account)];
}
function verifyPass(account, password) {
  if (!password)
    return false;
  const h = readOverrides()[normAccount(account)];
  if (h)
    return h === hashPass(account, password);
  return String(password) === genPass(account);
}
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
function expiryOf(ses) {
  if (!ses)
    return 0;
  if (ses.expiresAt === 0)
    return 0;
  if (ses.expiresAt)
    return ses.expiresAt;
  return (ses.loginAt || 0) + LEGACY_TTL;
}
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
function getSessionDays() {
  try {
    const v = Number(uni.getStorageSync(SESSION_DAYS_KEY));
    if (SESSION_DAY_OPTS.includes(v))
      return v;
  } catch (e) {
  }
  return 30;
}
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
function isLoggedIn() {
  return !!currentAccount();
}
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
function utf8Bytes(str) {
  return Array.from(unescape(encodeURIComponent(String(str))), (c) => c.charCodeAt(0));
}
function bytesUtf8(bytes) {
  return decodeURIComponent(escape(String.fromCharCode.apply(null, bytes)));
}
function xor(a, k) {
  return a.map((b, i) => b ^ k[i]);
}
function saveRemember(account, password) {
  const norm = normAccount(account);
  const raw = String(account == null ? "" : account).trim();
  if (!norm || !password)
    return false;
  const inB = utf8Bytes(password);
  const ct = xor(inB, deriveKeystream(norm, inB.length));
  return writeStore(REMEMBER_KEY, { a: raw || norm, c: b64enc(ct) });
}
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
function clearRemember() {
  try {
    uni.removeStorageSync(REMEMBER_KEY);
  } catch (e) {
  }
}
function hasRemember() {
  const v = readStore(REMEMBER_KEY);
  return !!(v && v.a && v.c);
}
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
