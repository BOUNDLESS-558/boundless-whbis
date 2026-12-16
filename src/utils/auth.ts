// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// auth.ts — 登录认证 / 会话 / 密码 / 记住我 工具集
//   核心能力：内嵌账号静态鉴权、MD5 密码哈希、本地会话读写、
//   后端 authRequest 调用、记住我（AES-like XOR + base64）加解密。
//   所有存储经 uni.getStorageSync / setStorageSync，异常时静默降级。
// ─────────────────────────────────────────────────────────────
// 导入：MD5 摘要实现（密码哈希与密钥流派生共用）
import { md5 } from "./md5";
// 导入：全局配置（后端认证接口地址 authApi）
import { APP_CONFIG } from "../config";
// storage 键：当前会话
const SESSION_KEY = "whbis:session";
// storage 键：后端下发的会话令牌
const AUTH_TOKEN_KEY = "whbis:auth-token";
// storage 键：本地自定义密码覆盖表
const PASS_OVERRIDE_KEY = "whbis:pass-override";
// storage 键：会话有效期（天）
const SESSION_DAYS_KEY = "whbis:session-days";
// 会话有效期可选档位（0 表示永不过期）
const SESSION_DAY_OPTS = [7, 15, 30, 0];
// 旧版会话的兜底有效期：30 天（毫秒）
const LEGACY_TTL = 30 * 24 * 3600 * 1e3;
// 内嵌预置账号白名单（账号原文，仅这些账号可登录）
const EMBEDDED_ACCOUNTS = [
  // 账号 1
  "Jay11011910",
  // 账号 2
  "wxid_7buto3i56z2122",
  // 账号 3
  "tomboyfreak",
  // 账号 4
  "WH6120GD",
  // 账号 5
  "wuhanbus585",
  // 账号 6
  "BOUNDLESS_558",
  // 账号 7
  "l296625",
  // 账号 8
  "wxid_byqyi6k0nr3r22",
  // 账号 9
  "WG6120BEVHR3",
  // 账号 10
  "Lazian-",
  // 账号 11
  "XY8xiaoyu8",
  // 账号 12
  "turbo"
];
// 标准化账号 → 原账号 的查找表，用于登录成功后回填展示名
const EMBEDDED_MAP = new Map(EMBEDDED_ACCOUNTS.map((n) => [normAccount(n), n]));
// 默认密码派生用的固定盐前缀
const PASS_SECRET = "whbis:pass:v1:";
// 默认密码字母表（大小写字母 + 数字）
const PASS_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
// 默认密码长度：13 位
const PASS_LEN = 13;
// 根据账号生成内嵌默认密码：MD5(PASS_SECRET + norm) → 取前 13 个字节映射到 PASS_ALPHABET
function genPass(account) {
  // 账号标准化后参与摘要
  const norm = normAccount(account);
  // 计算 32 位十六进制摘要
  const h = md5(PASS_SECRET + norm);
  // 输出密码缓冲
  let out = "";
  // 逐位生成 13 个字符
  for (let i = 0; i < PASS_LEN; i++) {
    // 取摘要第 i 组两位十六进制转字节
    const byte = parseInt(h.substr(i * 2, 2), 16);
    // 字节对字母表长度取模后取字符
    out += PASS_ALPHABET[byte % PASS_ALPHABET.length];
  }
  // 返回确定性默认密码
  return out;
}
// 账号标准化：去空格转小写，用于 storage key 与内嵌账号表的统一匹配
function normAccount(s) {
  // null/undefined 归一为空串，再 trim + 小写
  return String(s == null ? "" : s).trim().toLowerCase();
}
// 读取 uni storage 并解析为对象：字符串自动 JSON.parse，异常返回 {}
function readStore(key) {
  // 原始存储值
  let v;
  // 读取可能抛错（存储不可用）
  try {
    // 同步读取
    v = uni.getStorageSync(key);
  } catch (e) {
    // 存储异常按空对象处理
    return {};
  }
  // 空值直接返回空对象
  if (!v)
    // 无数据
    return {};
  // 字符串形态需要尝试解析为 JSON
  if (typeof v === "string") {
    // 解析可能失败（历史脏数据）
    try {
      // 尝试 JSON 解析
      v = JSON.parse(v);
    } catch (e) {
      // 解析失败按空对象处理
      return {};
    }
  }
  // 仅对象形态有效，其余归一为空对象
  return v && typeof v === "object" ? v : {};
}
// 写入 uni storage，返回是否成功
function writeStore(key, val) {
  // 写入可能抛错（配额/权限）
  try {
    // 同步写入
    uni.setStorageSync(key, val);
    // 写入成功
    return true;
  } catch (e) {
    // 写入失败
    return false;
  }
}
// 调用后端认证接口（POST APP_CONFIG.authApi），携带可选 x-auth-token；失败统一返回 null
function authRequest(data, token) {
  // 包装为只 resolve 的 Promise（不抛错）
  return new Promise((resolve) => {
    // 请求构造可能抛错
    try {
      // 发起认证请求
      uni.request({
        // 后端认证接口地址
        url: APP_CONFIG.authApi,
        // 固定 POST
        method: "POST",
        // 超时 6 秒（认证不宜久等）
        timeout: 6e3,
        // 请求头
        header: {
          // JSON 内容类型
          "Content-Type": "application/json",
          // 有令牌才附带鉴权头，否则不带该键
          ...token ? { "x-auth-token": token } : {}
        },
        // 业务数据
        data,
        // 成功回调：仅 HTTP 200 且返回体存在才有效
        success: (res) => resolve(res && res.statusCode === 200 ? res.data || null : null),
        // 失败回调：统一 null
        fail: () => resolve(null)
      });
    } catch (e) {
      // 构造异常时也返回 null
      resolve(null);
    }
  });
}
// 密码哈希：MD5(PASS_SECRET + "u:" + normAccount + ":" + pwd)，用于本地覆盖存储
function hashPass(account, pwd) {
  // 加盐 + 账号 + 密码拼接后取摘要
  return md5(PASS_SECRET + "u:" + normAccount(account) + ":" + String(pwd));
}
// 读取本地密码覆盖表（key=normAccount, value=hashPass），异常返回 {}
function readOverrides() {
  // 读取覆盖表存储
  const v = readStore(PASS_OVERRIDE_KEY);
  // 仅对象有效，其余归一为空对象
  return v && typeof v === "object" ? v : {};
}
// 是否已为该账号设置过本地自定义密码
function hasCustomPass(account) {
  // 覆盖表中存在该账号的哈希即视为已自定义
  return !!readOverrides()[normAccount(account)];
}
// 校验密码：优先本地覆盖表比对哈希，其次与内嵌默认密码 genPass 比较
function verifyPass(account, password) {
  // 空密码直接失败
  if (!password)
    // 不通过
    return false;
  // 取该账号的自定义密码哈希
  const h = readOverrides()[normAccount(account)];
  // 有自定义密码则只比哈希
  if (h)
    // 哈希一致即通过
    return h === hashPass(account, password);
  // 无自定义密码则与派生默认密码明文比对
  return String(password) === genPass(account);
}
// 设置本地自定义密码（仅内嵌账号可设），存入覆盖表；返回 { ok, error? }
function setPassword(account, newPass) {
  // 标准化账号
  const acc = normAccount(account);
  // 账号为空或不在白名单内则拒绝
  if (!acc || !EMBEDDED_MAP.has(acc))
    // 返回账号不存在
    return { ok: false, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" };
  // 新密码归一为字符串
  const p = String(newPass == null ? "" : newPass);
  // 长度限制 6~32 位
  if (p.length < 6 || p.length > 32)
    // 返回长度错误
    return { ok: false, error: "\u65B0\u5BC6\u7801\u9700 6~32 \u4F4D" };
  // 读取现有覆盖表
  const o = readOverrides();
  // 写入该账号的密码哈希
  o[acc] = hashPass(account, p);
  // 落盘失败要回滚提示
  if (!writeStore(PASS_OVERRIDE_KEY, o))
    // 返回存储不可用
    return { ok: false, error: "\u5B58\u50A8\u4E0D\u53EF\u7528\uFF0C\u5BC6\u7801\u672A\u4FDD\u5B58" };
  // 设置成功
  return { ok: true };
}
// 清除本地密码覆盖（恢复默认密码），返回 { ok, error? }
function localReset(account) {
  // 标准化账号
  const acc = normAccount(account);
  // 读取覆盖表
  const o = readOverrides();
  // 仅有覆盖记录时才需要删除
  if (o[acc]) {
    // 删除该账号的自定义密码
    delete o[acc];
    // 落盘失败要提示
    if (!writeStore(PASS_OVERRIDE_KEY, o))
      // 返回未恢复
      return { ok: false, error: "\u5B58\u50A8\u4E0D\u53EF\u7528\uFF0C\u672A\u6062\u590D" };
  }
  // 重置成功
  return { ok: true };
}
// 改密：有 token 时优先调后端 change 接口（source=db），失败回退到本地 setPassword
async function changePassword(account, newPass) {
  // 新密码归一为字符串
  const p = String(newPass == null ? "" : newPass);
  // 长度限制 6~32 位
  if (p.length < 6 || p.length > 32)
    // 返回长度错误
    return { ok: false, error: "\u65B0\u5BC6\u7801\u9700 6~32 \u4F4D" };
  // 取本地保存的后端令牌
  const token = String(uni.getStorageSync(AUTH_TOKEN_KEY) || "");
  // 有令牌才走后端
  if (token) {
    // 调用后端改密
    const r = await authRequest({ action: "change", newPass: p }, token);
    // 后端成功则同步本地覆盖表，保持双端一致
    if (r && r.ok) {
      // 本地也记一份，离线登录仍可用新密码
      setPassword(account, p);
      // 返回成功并标记来源为数据库
      return { ok: true, source: "db" };
    }
    // 后端明确报错则直接返回错误，不再回退
    if (r && r.error)
      // 透传后端错误
      return { ok: false, error: r.error };
  }
  // 无令牌或后端不可用：走本地改密
  return setPassword(account, p);
}
// 重置密码：有 token 时优先调后端 reset 接口（source=db），失败回退到本地 localReset
async function resetPassword(account) {
  // 取本地保存的后端令牌
  const token = String(uni.getStorageSync(AUTH_TOKEN_KEY) || "");
  // 有令牌才走后端
  if (token) {
    // 调用后端重置
    const r = await authRequest({ action: "reset" }, token);
    // 后端成功则同步清理本地覆盖
    if (r && r.ok) {
      // 本地也清掉自定义密码
      localReset(account);
      // 返回成功并标记来源为数据库
      return { ok: true, source: "db" };
    }
    // 后端明确报错则直接返回错误
    if (r && r.error)
      // 透传后端错误
      return { ok: false, error: r.error };
  }
  // 无令牌或后端不可用：走本地重置
  return localReset(account);
}
// 计算会话过期时间戳：优先 ses.expiresAt，其次 loginAt + LEGACY_TTL（30天），0 表示永不过期
function expiryOf(ses) {
  // 无会话视为不过期（由调用方另行判空）
  if (!ses)
    // 0 = 不设过期
    return 0;
  // 显式 0 表示永不过期
  if (ses.expiresAt === 0)
    // 直接返回 0
    return 0;
  // 有明确过期时间戳则直接使用
  if (ses.expiresAt)
    // 返回存储的过期时间
    return ses.expiresAt;
  // 旧版会话无 expiresAt：按登录时间 + 30 天兜底
  return (ses.loginAt || 0) + LEGACY_TTL;
}
// 获取当前登录账号（已过期或非法账号返回 null），供 isLoggedIn 复用
function currentAccount() {
  // 读取会话
  const ses = readStore(SESSION_KEY);
  // 会话缺失或无账号则视为未登录
  if (!ses || !ses.account)
    // 未登录
    return null;
  // 缺登录时间视为脏数据
  if (!ses.loginAt)
    // 未登录
    return null;
  // 计算过期时间戳
  const exp = expiryOf(ses);
  // 已过期则视为未登录
  if (exp && Date.now() > exp)
    // 未登录
    return null;
  // 账号已从白名单移除则视为非法
  if (!EMBEDDED_MAP.has(normAccount(ses.account)))
    // 未登录
    return null;
  // 返回会话中的账号原文
  return ses.account;
}
// 获取当前会话信息 { account, loginAt, expiresAt }，未登录或已过期返回 null
function getSessionInfo() {
  // 读取会话
  const ses = readStore(SESSION_KEY);
  // 关键字段缺失视为无会话
  if (!ses || !ses.account || !ses.loginAt)
    // 无会话
    return null;
  // 账号不在白名单视为非法
  if (!EMBEDDED_MAP.has(normAccount(ses.account)))
    // 无会话
    return null;
  // 计算过期时间戳
  const exp = expiryOf(ses);
  // 已过期则视为无会话
  if (exp && Date.now() > exp)
    // 无会话
    return null;
  // 返回精简后的会话信息
  return { account: ses.account, loginAt: ses.loginAt, expiresAt: exp };
}
// 读取会话有效期（天），默认 30；仅允许 7/15/30/0（0=永不过期）
function getSessionDays() {
  // 存储读取可能抛错
  try {
    // 读取并转数字
    const v = Number(uni.getStorageSync(SESSION_DAYS_KEY));
    // 仅接受预设档位
    if (SESSION_DAY_OPTS.includes(v))
      // 返回该档位
      return v;
  } catch (e) {
    // 读取异常时落到默认值
  }
  // 默认 30 天
  return 30;
}
// 设置会话有效期（天），同时刷新当前会话的 expiresAt；返回实际生效值
function setSessionDays(days) {
  // 入参不合法则回落 30 天
  const d = SESSION_DAY_OPTS.includes(Number(days)) ? Number(days) : 30;
  // 持久化该档位
  writeStore(SESSION_DAYS_KEY, d);
  // 读取当前会话以同步刷新
  const ses = readStore(SESSION_KEY);
  // 会话有效（账号在白名单且有登录时间）才刷新过期时间
  if (ses && ses.account && EMBEDDED_MAP.has(normAccount(ses.account)) && ses.loginAt) {
    // 0 天表示永不过期，否则从现在起算
    ses.expiresAt = d > 0 ? Date.now() + d * 864e5 : 0;
    // 写回会话
    writeStore(SESSION_KEY, ses);
  }
  // 返回实际生效的档位
  return d;
}
// 是否已登录（currentAccount 非空）
function isLoggedIn() {
  // 有有效账号即为已登录
  return !!currentAccount();
}
// 登录主流程：先试后端 login → 失败且密码错误时尝试默认密码同步 → 最后回退本地鉴权
async function login(account, password) {
  // 标准化账号
  const acc = normAccount(account);
  // 账号或密码为空则直接拒绝
  if (!acc || !password)
    // 返回参数缺失
    return { ok: false, error: "\u8BF7\u8F93\u5165\u8D26\u53F7\u548C\u5BC6\u7801" };
  // 取会话有效期档位
  const days = getSessionDays();
  // 第一步：调后端登录
  const db = await authRequest({ action: "login", account, password, days });
  // 后端登录成功：直接建立本地会话
  if (db && db.ok) {
    // 写会话（账号优先用后端回填，其次白名单原文，最后原始入参）
    writeStore(SESSION_KEY, {
      // 会话账号
      account: db.account || EMBEDDED_MAP.get(acc) || account,
      // 登录时间
      loginAt: Date.now(),
      // 过期时间戳（0 = 永不过期）
      expiresAt: db.expiresAt || 0
    });
    // 保存后端令牌供改密/重置使用
    writeStore(AUTH_TOKEN_KEY, db.token || "");
    // 返回成功并标记来源为数据库
    return { ok: true, source: "db" };
  }
  // 后端有明确错误时的分支处理
  if (db && db.error) {
    // 「密码错误」且本地校验通过（说明本地改过密码、后端仍是默认密码）→ 用默认密码重新登录并同步
    if (db.error === "\u5BC6\u7801\u9519\u8BEF" && EMBEDDED_MAP.has(acc) && verifyPass(account, password)) {
      // 用派生默认密码再次登录
      const def = await authRequest({ action: "login", account, password: genPass(account), days });
      // 默认密码登录成功则把本地新密码推给后端
      if (def && def.ok) {
        // 后端改密为当前密码，实现双端同步
        await authRequest({ action: "change", newPass: String(password) }, def.token);
        // 建立本地会话
        writeStore(SESSION_KEY, { account: def.account || EMBEDDED_MAP.get(acc), loginAt: Date.now(), expiresAt: def.expiresAt || 0 });
        // 保存令牌
        writeStore(AUTH_TOKEN_KEY, def.token || "");
        // 返回成功并标记为同步来源
        return { ok: true, source: "db-synced" };
      }
    } else {
      // 其他后端错误直接返回，不再回退本地
      return { ok: false, error: db.error };
    }
  }
  // 第二步：本地兜底鉴权——账号必须在白名单内
  if (!EMBEDDED_MAP.has(acc))
    // 返回账号不存在
    return { ok: false, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" };
  // 本地密码校验
  if (!verifyPass(account, password))
    // 返回密码错误
    return { ok: false, error: "\u5BC6\u7801\u9519\u8BEF" };
  // 校验通过：建立本地会话
  writeStore(SESSION_KEY, {
    // 会话账号取白名单原文
    account: EMBEDDED_MAP.get(acc),
    // 登录时间
    loginAt: Date.now(),
    // 按档位计算过期时间（0 = 永不过期）
    expiresAt: days > 0 ? Date.now() + days * 864e5 : 0
  });
  // 返回成功并标记来源为本地
  return { ok: true, source: "local" };
}
// 退出登录：清除本地会话 token 与账号信息
function logout() {
  // 删除可能抛错（存储不可用）
  try {
    // 清除会话
    uni.removeStorageSync(SESSION_KEY);
    // 清除后端令牌
    uni.removeStorageSync(AUTH_TOKEN_KEY);
  } catch (e) {
    // 忽略清理异常
  }
}
// storage 键：记住我凭证
const REMEMBER_KEY = "whbis:remember-me";
// 记住我密钥流派生盐
const REMEMBER_SECRET = "whbis:remember:v1:";
// base64 字母表
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
// base64 编码（无依赖，兼容 Uint8Array）
function b64enc(bytes) {
  // 输出缓冲
  let s = "";
  // 每次处理 3 字节
  for (let i = 0; i < bytes.length; i += 3) {
    // 第 1 字节
    const b0 = bytes[i];
    // 第 2 字节（可能越界）
    const b1 = bytes[i + 1];
    // 第 3 字节（可能越界）
    const b2 = bytes[i + 2];
    // 第 1 个字符：b0 高 6 位
    s += B64[b0 >> 2];
    // 第 2 个字符：b0 低 2 位 + b1 高 4 位
    s += B64[(b0 & 3) << 4 | b1 >> 4];
    // 第 3 个字符：b1 缺失补 =，否则 b1 低 4 位 + b2 高 2 位
    s += b1 === void 0 ? "=" : B64[(b1 & 15) << 2 | b2 >> 6];
    // 第 4 个字符：b2 缺失补空串（注意此处不加 =），否则 b2 低 6 位
    s += b2 === void 0 ? "" : B64[b2 & 63];
  }
  // 返回 base64 字符串
  return s;
}
// base64 解码为字节数组（去掉填充后按 4 字符一组还原）
function b64dec(str) {
  // 去掉尾部填充符
  const clean = String(str).replace(/=+$/, "");
  // 输出字节数组
  const bytes = [];
  // 每次取 4 个字符
  for (let i = 0; i < clean.length; i += 4) {
    // 第 1 个字符的索引值
    const c0 = B64.indexOf(clean[i]);
    // 第 2 个字符的索引值
    const c1 = B64.indexOf(clean[i + 1]);
    // 第 3 个字符的索引值
    const c2 = B64.indexOf(clean[i + 2]);
    // 第 4 个字符的索引值
    const c3 = B64.indexOf(clean[i + 3]);
    // 还原第 1 字节：c0 高 6 位 + c1 高 2 位
    bytes.push(c0 << 2 | c1 >> 4);
    // 第 3 个字符存在且合法才还原第 2 字节
    if (clean[i + 2] && c2 !== -1)
      // 第 2 字节：c1 低 4 位 + c2 高 4 位
      bytes.push((c1 & 15) << 4 | c2 >> 2);
    // 第 4 个字符存在且合法才还原第 3 字节
    if (clean[i + 3] && c3 !== -1)
      // 第 3 字节：c2 低 2 位 + c3 全 6 位
      bytes.push((c2 & 3) << 6 | c3);
  }
  // 返回字节数组
  return bytes;
}
// 从账号派生确定性密钥流：MD5(REMEMBER_SECRET + norm + ":" + n) 逐块填充至 len 字节
function deriveKeystream(account, len) {
  // 密钥流派生基串（盐 + 标准化账号）
  const base = REMEMBER_SECRET + normAccount(account);
  // 密钥流字节缓冲
  const ks = [];
  // 块计数器，保证每次摘要输入不同
  let n = 0;
  // 填满所需长度为止
  while (ks.length < len) {
    // 计算当前块的 32 位摘要
    const h = md5(base + ":" + n);
    // 逐字节压入（不足长度时提前停止）
    for (let i = 0; i < h.length && ks.length < len; i += 2)
      // 两位十六进制转字节
      ks.push(parseInt(h.substr(i, 2), 16));
    // 进入下一块
    n++;
  }
  // 返回定长密钥流
  return ks;
}
// 字符串 → UTF-8 字节数组（兼容 surrogate pair）
function utf8Bytes(str) {
  // encodeURIComponent 转百分号编码后用 unescape 还原为字节序列，再取 charCode
  return Array.from(unescape(encodeURIComponent(String(str))), (c) => c.charCodeAt(0));
}
// UTF-8 字节数组 → 字符串（与 utf8Bytes 互逆）
function bytesUtf8(bytes) {
  // 字节拼成字符串 → escape 转百分号编码 → decodeURIComponent 还原 UTF-8
  return decodeURIComponent(escape(String.fromCharCode.apply(null, bytes)));
}
// 逐字节 XOR，密钥流不足时静默截断
function xor(a, k) {
  // 明文/密文字节与密钥流逐位异或
  return a.map((b, i) => b ^ k[i]);
}
// 加密保存「记住我」：密码 XOR 密钥流后 base64 存入 storage
function saveRemember(account, password) {
  // 标准化账号（用于派生密钥流）
  const norm = normAccount(account);
  // 账号原文（去首尾空格）用于回显
  const raw = String(account == null ? "" : account).trim();
  // 账号或密码缺失则不保存
  if (!norm || !password)
    // 保存失败
    return false;
  // 密码转 UTF-8 字节
  const inB = utf8Bytes(password);
  // 与同长度密钥流异或得到密文
  const ct = xor(inB, deriveKeystream(norm, inB.length));
  // 落盘：账号原文 + base64 密文
  return writeStore(REMEMBER_KEY, { a: raw || norm, c: b64enc(ct) });
}
// 读取并解密「记住我」：base64 解码后 XOR 密钥流还原明文密码，异常返回 null
function loadRemember() {
  // 读取存储
  const v = readStore(REMEMBER_KEY);
  // 缺账号或密文则视为未保存
  if (!v || !v.a || !v.c)
    // 无凭证
    return null;
  // 解密过程可能因脏数据抛错
  try {
    // base64 解码得到密文字节
    const ct = b64dec(v.c);
    // 异或密钥流还原明文字节
    const pt = xor(ct, deriveKeystream(normAccount(v.a), ct.length));
    // 返回账号与明文密码
    return { account: v.a, password: bytesUtf8(pt) };
  } catch (e) {
    // 解密失败按无凭证处理
    return null;
  }
}
// 清除「记住我」存储
function clearRemember() {
  // 删除可能抛错
  try {
    // 移除记住我凭证
    uni.removeStorageSync(REMEMBER_KEY);
  } catch (e) {
    // 忽略清理异常
  }
}
// 是否已保存「记住我」凭证
function hasRemember() {
  // 读取存储
  const v = readStore(REMEMBER_KEY);
  // 账号与密文齐备才算已保存
  return !!(v && v.a && v.c);
}
// 未登录时跳转登录页并携带 redirect 参数，已登录直接返回 true
function requireLogin() {
  // 已登录则放行
  if (isLoggedIn())
    // 无需跳转
    return true;
  // 默认登录页路径
  let url = "/pages/login/login";
  // 取当前 hash 路由
  const hash = String(window.location.hash || "");
  // 形如 #/xxx 的 hash 才可作为回跳目标
  if (hash.startsWith("#/")) {
    // 去掉 # 后编码为 redirect 参数
    url += "?redirect=" + encodeURIComponent(hash.slice(1));
  }
  // 重定向到登录页
  uni.redirectTo({ url });
  // 返回未登录
  return false;
}
// 具名导出块
export {
  // 内嵌预置账号白名单
  EMBEDDED_ACCOUNTS,
  // 会话有效期可选档位
  SESSION_DAY_OPTS,
  // 改密（后端优先，本地兜底）
  changePassword,
  // 清除记住我
  clearRemember,
  // 当前登录账号
  currentAccount,
  // 派生默认密码
  genPass,
  // 读取会话有效期档位
  getSessionDays,
  // 读取会话信息
  getSessionInfo,
  // 是否设过本地自定义密码
  hasCustomPass,
  // 是否有记住我凭证
  hasRemember,
  // 密码哈希
  hashPass,
  // 是否已登录
  isLoggedIn,
  // 读取记住我凭证
  loadRemember,
  // 登录主流程
  login,
  // 退出登录
  logout,
  // 账号标准化
  normAccount,
  // 登录守卫
  requireLogin,
  // 重置密码（后端优先，本地兜底）
  resetPassword,
  // 保存记住我
  saveRemember,
  // 设置本地自定义密码
  setPassword,
  // 设置会话有效期档位
  setSessionDays,
  // 校验密码
  verifyPass
};
