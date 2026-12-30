// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// settings.ts — 全局设置（主题/强调色/刷新/复制模式/字体/签名牌/AMAP 配置）
//   选项数据表（强调色色板 / 字体档位）拆至 settings-presets.ts，本文件只保留读写与应用逻辑
// ─────────────────────────────────────────────────────────────
import { normAccount, getSessionDays, setSessionDays } from "./auth";
// 导入静态选项数据表（强调色色板 + 字体档位，纯数据模块）
import { ACCENT_PRESETS, FONT_OPTS } from "./settings-presets";
// storage 键：主题（仅 dark）
const SKIN_KEY = "whbis:skin";
// storage 键：强调色
const ACCENT_KEY = "whbis:accent";
// storage 键：默认刷新间隔（秒）
const REFRESH_KEY = "whbis:refresh-default";
// storage 键：用户个人资料（显示名等）
const PROFILE_KEY = "whbis:profile";
// storage 键：复制模式（text/excel/image）
const COPY_MODE_KEY = "whbis:copy-mode";
// 主题选项（按规范仅保留黑色皮肤）
const SKIN_OPTS = [
  // 唯一档位：黑色
  { key: "dark", label: "\u9ED1\u8272" }
// 主题选项结束
];
// 刷新间隔合法档位（0 = 手动刷新）
const REFRESH_DEFAULT_OPTS = [0, 15, 20, 30];
// 刷新间隔下拉选项（文案 + 提示）
const REFRESH_OPTS = [
  // 手动刷新档
  { sec: 0, label: "\u624B\u52A8\u5237\u65B0", tip: "\u70B9 \u21BB \u624D\u62C9\u53D6" },
  // 15 秒档
  { sec: 15, label: "15 \u79D2", tip: "\u6700\u7075\u654F" },
  // 20 秒档
  { sec: 20, label: "20 \u79D2", tip: "\u8F83\u7075\u654F" },
  // 30 秒档
  { sec: 30, label: "30 \u79D2", tip: "\u7701\u6D41\u91CF" }
// 下拉选项结束
];
// 默认强调色（靛蓝）
const DEFAULT_ACCENT = "#6366f1";
// 颜色值标准化：补 # 前缀、展开 3 位简写，合法返回 #rrggbb 否则 null
function normHex(v) {
  // 归一：空值转空串、去空格、转小写
  let s = String(v == null ? "" : v).trim().toLowerCase();
  // 缺少 # 前缀则补上
  if (s.charAt(0) !== "#")
    // 补 # 前缀
    s = "#" + s;
  // 3 位简写色需展开为 6 位
  if (/^#[0-9a-f]{3}$/.test(s))
    // 逐位复制成 #rrggbb
    s = "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
  // 合法 6 位色返回，否则 null
  return /^#[0-9a-f]{6}$/.test(s) ? s : null;
// normHex 函数体结束
}
// #rrggbb → [r, g, b] 三元组
function hexToRgb(hex) {
  // 去掉 # 后按 16 进制解析
  const n = parseInt(hex.slice(1), 16);
  // 分别取红 / 绿 / 蓝分量
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
// hexToRgb 函数体结束
}
// RGB → HSL（h: 0-360, s: 0-100, l: 0-100）
function rgbToHsl(r, g, b) {
  // 红分量归一到 0~1
  r /= 255;
  // 绿分量归一到 0~1
  g /= 255;
  // 蓝分量归一到 0~1
  b /= 255;
  // 最大分量
  const mx = Math.max(r, g, b);
  // 最小分量
  const mn = Math.min(r, g, b);
  // 明度 L
  const l = (mx + mn) / 2;
  // 色相 H 初值
  let h = 0;
  // 饱和度 S 初值
  let s = 0;
  // 三分量不完全相同才计算色相与饱和度
  if (mx !== mn) {
    // 色差
    const d = mx - mn;
    // 饱和度按明度是否过半采用不同公式
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    // 红色为最大分量
    if (mx === r)
      // 色相公式（红为 max）
      h = (g - b) / d + (g < b ? 6 : 0);
    // 绿色为最大分量
    else if (mx === g)
      // 色相公式（绿为 max）
      h = (b - r) / d + 2;
    // 蓝色为最大分量
    else
      // 色相公式（蓝为 max）
      h = (r - g) / d + 4;
    // 0~1 折算为 0~360
    h *= 60;
  // 色相/饱和度计算结束
  }
  // 返回 [h, s%, l%]
  return [h, s * 100, l * 100];
// rgbToHsl 函数体结束
}
// HSL → #rrggbb（h: 0-360, s/l: 0-100），自动归一化 hue
function hslToHex(h, s, l) {
  // 色相先归一化到 0~360
  h = (h % 360 + 360) % 360;
  // 饱和度归一到 0~1
  s /= 100;
  // 明度归一到 0~1
  l /= 100;
  // 色度 C
  const c = (1 - Math.abs(2 * l - 1)) * s;
  // 过渡量 X
  const x = c * (1 - Math.abs(h / 60 % 2 - 1));
  // 偏移量 m
  const m = l - c / 2;
  // 红分量初值
  let r = 0;
  // 绿分量初值
  let g = 0;
  // 蓝分量初值
  let b = 0;
  // 0~60°：红 → 黄
  if (h < 60) {
    // 红取 C
    r = c;
    // 绿取 X
    g = x;
  // 60~120°：黄 → 绿
  } else if (h < 120) {
    // 红取 X
    r = x;
    // 绿取 C
    g = c;
  // 120~180°：绿 → 青
  } else if (h < 180) {
    // 绿取 C
    g = c;
    // 蓝取 X
    b = x;
  // 180~240°：青 → 蓝
  } else if (h < 240) {
    // 绿取 X
    g = x;
    // 蓝取 C
    b = c;
  // 240~300°：蓝 → 洋红
  } else if (h < 300) {
    // 红取 X
    r = x;
    // 蓝取 C
    b = c;
  // 300~360°：洋红 → 红
  } else {
    // 红取 C
    r = c;
    // 蓝取 X
    b = x;
  // 色相扇区判断结束
  }
  // 分量加偏移并转两位十六进制
  const to = (v) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  // 拼成 #rrggbb
  return "#" + to(r) + to(g) + to(b);
// hslToHex 函数体结束
}
// 从强调色派生 CSS 变量色阶（ac/hi/deep/text/ac2 + rgb 字符串），默认色直接返回预设
function accentScale(hex) {
  // 归一色值，非法则用默认色
  const base = normHex(hex) || DEFAULT_ACCENT;
  // 默认色直接返回预设色阶（避免浮点误差偏色）
  if (base === DEFAULT_ACCENT) {
    // 默认色色阶对象
    return {
      // 主色
      ac: "#6366f1",
      // 高亮色
      hi: "#818cf8",
      // 深色
      deep: "#4f46e5",
      // 浅字色
      text: "#c7d2fe",
      // 辅助色 2（装饰用）
      ac2: "#06b6d4",
      // 主色 rgb 分量串
      rgb: "99, 102, 241",
      // 辅助色 rgb 分量串
      rgb2: "6, 182, 212"
    // 默认色阶对象结束
    };
  // 默认色分支结束
  }
  // 取 HSL 分量
  const [h, s, l] = rgbToHsl(...hexToRgb(base));
  // 分量夹取工具（限制上下界）
  const cl = (v, lo, hi2) => Math.max(lo, Math.min(hi2, v));
  // 辅助色 2 的色相偏转 308°
  const h2 = (h + 308) % 360;
  // 派生色阶对象
  return {
    // 主色即基础色
    ac: base,
    // 高亮色：明度 +8，夹在 60~92
    hi: hslToHex(h, s, cl(l + 8, 60, 92)),
    // 深色：饱和度 -4、明度 -12，并限制下界
    deep: hslToHex(h, cl(s - 4, 30, 100), cl(l - 12, 28, 60)),
    // 浅字色：明度 +21，夹在 70~90
    text: hslToHex(h, s, cl(l + 21, 70, 90)),
    // 辅助色 2：按偏转色相生成
    ac2: hslToHex(h2, s, cl(l, 35, 70)),
    // 主色 rgb 串
    rgb: hexToRgb(base).join(", "),
    // 辅助色 2 rgb 串
    rgb2: hexToRgb(hslToHex(h2, s, cl(l, 35, 70))).join(", ")
  // 派生色阶对象结束
  };
// accentScale 函数体结束
}
// 读取当前强调色（storage 无值返回 DEFAULT_ACCENT）
function getAccent() {
  // 归一存储值，非法回退默认色
  return normHex(readRaw(ACCENT_KEY, DEFAULT_ACCENT)) || DEFAULT_ACCENT;
// getAccent 函数体结束
}
// 应用强调色到 document.documentElement CSS 变量（--boundless-ac/--boundless-ac-hi/--boundless-ac-deep/...）
function applyAccent(hex) {
  // 非浏览器环境可能没有 document
  try {
    // 派生色阶
    const sc = accentScale(hex);
    // 根元素内联样式
    const st = document.documentElement.style;
    // 主色变量
    st.setProperty("--boundless-ac", sc.ac);
    // 高亮变量
    st.setProperty("--boundless-ac-hi", sc.hi);
    // 深色变量
    st.setProperty("--boundless-ac-deep", sc.deep);
    // 浅字色变量
    st.setProperty("--boundless-ac-text", sc.text);
    // 辅助色变量
    st.setProperty("--boundless-ac-2", sc.ac2);
    // 主色 rgb 变量
    st.setProperty("--boundless-ac-rgb", sc.rgb);
    // 辅助色 2 rgb 变量
    st.setProperty("--boundless-ac2-rgb", sc.rgb2);
  // 忽略非浏览器环境的异常
  } catch (e) {
  // catch 函数体结束
  }
// applyAccent 函数体结束
}
// 设置强调色（存储 + 应用），返回实际生效色
function setAccent(hex) {
  // 归一校验
  const n = normHex(hex);
  // 合法才写入
  if (n) {
    // 存储
    writeRaw(ACCENT_KEY, n);
    // 立即应用
    applyAccent(n);
  // 合法分支结束
  }
  // 返回实际生效色
  return getAccent();
// setAccent 函数体结束
}
// 预览强调色（仅应用不存储），用于色板面板悬停预览
function previewAccent(hex) {
  // 直接应用到 CSS 变量
  applyAccent(hex);
// previewAccent 函数体结束
}
// 当前强调色的 rgba() 字符串
function accentRgba(alpha) {
  // 取当前强调色 RGB
  const [r, g, b] = hexToRgb(getAccent());
  // 拼成 rgba（alpha 由调用方给定）
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
// accentRgba 函数体结束
}
// 读取 uni storage 原始值，空/异常返回 fallback
function readRaw(key, fallback) {
  // 读取可能抛错
  try {
    // 同步读取存储值
    const v = uni.getStorageSync(key);
    // 空串与 null 视为未设置
    return v === "" || v == null ? fallback : v;
  // 读取异常分支
  } catch (e) {
    // 异常时回退默认值
    return fallback;
  // catch 函数体结束
  }
// readRaw 函数体结束
}
// 写入 uni storage 原始值（异常静默）
function writeRaw(key, v) {
  // 写入可能抛错
  try {
    // 同步写入
    uni.setStorageSync(key, v);
  // 写入异常分支
  } catch (e) {
  // 忽略写入失败
  }
// writeRaw 函数体结束
}
// 读取主题（仅 dark），非法值回退 dark
function getSkin() {
  // 取存储值，缺省 dark
  const v = readRaw(SKIN_KEY, "dark");
  // 仅接受合法档位，否则 dark
  return SKIN_OPTS.some((o) => o.key === v) ? v : "dark";
// getSkin 函数体结束
}
// 解析后主题（当前等同 getSkin，保留供未来系统主题扩展）
function resolvedSkin() {
  // 直接复用 getSkin
  return getSkin();
// resolvedSkin 函数体结束
}
// 应用主题到 document.documentElement.dataset.skin
function applySkin() {
  // 非浏览器环境可能没有 document
  try {
    // 按规范固定写 dark
    document.documentElement.dataset.skin = "dark";
  // 异常分支
  } catch (e) {
  // 忽略异常
  }
// applySkin 函数体结束
}
// 监听系统主题变化（预留，当前主题仅 dark）
function watchSystemSkin() {
// watchSystemSkin 函数体结束
}
// 设置主题（当前仅写死 dark），返回生效值
function setSkin(skin) {
  // 落盘固定值
  writeRaw(SKIN_KEY, "dark");
  // 立即应用
  applySkin();
  // 返回生效值
  return getSkin();
// setSkin 函数体结束
}
// 刷新间隔变更监听器集合
const _refreshListeners = /* @__PURE__ */ new Set();
// 旧版刷新间隔键（迁移用）
const LEGACY_REFRESH_KEYS = ["whbis:line-refresh-sec", "whbis:map-refresh-sec"];
// 刷新间隔标准化：仅允许 0/15/20/30 秒，非法回退 15
function normalizeRefreshSec(sec) {
  // 转数字
  const v = Number(sec);
  // 仅接受合法档位，否则 15
  return REFRESH_DEFAULT_OPTS.includes(v) ? v : 15;
// normalizeRefreshSec 函数体结束
}
// 读取刷新间隔：优先新键，其次旧键迁移，最后默认 15 秒
function getRefreshSec() {
  // 先读新键
  const raw = readRaw(REFRESH_KEY, "");
  // 新键有值直接返回
  if (raw !== "" && raw != null)
    // 返回标准化后的值
    return normalizeRefreshSec(raw);
  // 新键为空则尝试从旧键迁移
  for (const key of LEGACY_REFRESH_KEYS) {
    // 读旧键
    const old = readRaw(key, "");
    // 旧键有值则迁移
    if (old !== "" && old != null) {
      // 标准化旧值
      const v = normalizeRefreshSec(old);
      // 写回新键
      writeRaw(REFRESH_KEY, v);
      // 返回迁移结果
      return v;
    // 旧键命中分支结束
    }
  // 旧键循环结束
  }
  // 都没有则默认 15 秒
  return 15;
// getRefreshSec 函数体结束
}
// 设置刷新间隔（同时写新旧键），通知所有监听器，返回生效值
function setRefreshSec(sec) {
  // 标准化入参
  const v = normalizeRefreshSec(sec);
  // 写新键
  writeRaw(REFRESH_KEY, v);
  // 同步写旧键（兼容尚未迁移的读端）
  LEGACY_REFRESH_KEYS.forEach((key) => writeRaw(key, v));
  // 遍历通知监听器
  _refreshListeners.forEach((cb) => {
    // 单个监听器异常不影响其他
    try {
      // 回调新值
      cb(v);
    // 异常分支
    } catch (e) {
    // 忽略异常
    }
  // 监听器循环结束
  });
  // 返回生效值
  return v;
// setRefreshSec 函数体结束
}
// 监听刷新间隔变化，返回取消订阅函数
function onRefreshSecChange(cb) {
  // 非函数直接返回空订阅
  if (typeof cb !== "function")
    // 返回空取消函数
    return () => {
    // 空函数体
    };
  // 登记监听器
  _refreshListeners.add(cb);
  // 返回取消订阅函数
  return () => _refreshListeners.delete(cb);
// onRefreshSecChange 函数体结束
}
// 兼容旧名：默认刷新间隔读取别名
const getRefreshDefault = getRefreshSec;
// 兼容旧名：默认刷新间隔写入别名
const setRefreshDefault = setRefreshSec;
// 复制模式选项
const COPY_MODE_OPTS = [
  // 纯文本
  { key: "text", label: "\u590D\u5236\u4E3A\u7EAF\u6587\u672C", short: "\u6587\u672C", note: "TSV \u8868\u683C\uFF0C\u53EF\u7C98\u8FDB Excel" },
  // Excel 文件
  { key: "excel", label: "\u5BFC\u51FA\u4E3A Excel \u6587\u4EF6", short: "Excel", note: "\u4E0B\u8F7D .xlsx \u6587\u4EF6\uFF0CExcel / WPS \u53EF\u76F4\u63A5\u6253\u5F00" },
  // 图片文件
  { key: "image", label: "\u5BFC\u51FA\u4E3A\u56FE\u7247\u6587\u4EF6", short: "\u56FE\u7247", note: "\u4E0B\u8F7D .png \u56FE\u7247\uFF0C\u5E26\u751F\u6210\u65F6\u95F4\uFF0C\u624B\u673A\u540C\u6837\u53EF\u7528" }
// 复制模式选项结束
];
// 复制模式标准化：仅允许 text/excel/image，非法回退 text
function normalizeCopyMode(v) {
  // normalizeCopyMode 结束
  return COPY_MODE_OPTS.some((o) => o.key === v) ? v : "text";
// normalizeCopyMode 函数体结束
}
// 读取复制模式（默认 text）
function getCopyMode() {
  // getCopyMode 结束
  return normalizeCopyMode(readRaw(COPY_MODE_KEY, "text"));
// getCopyMode 函数体结束
}
// 复制模式变更监听器集合
const _copyListeners = /* @__PURE__ */ new Set();
// 设置复制模式，通知所有监听器，返回生效值
function setCopyMode(key) {
  // 标准化入参
  const v = normalizeCopyMode(key);
  // 落盘
  writeRaw(COPY_MODE_KEY, v);
  // 遍历通知监听器
  _copyListeners.forEach((cb) => {
    // 单个监听器异常不影响其他
    try {
      // 回调新值
      cb(v);
    // 异常分支
    } catch (e) {
    // 忽略异常
    }
  // 监听器循环结束
  });
  // 返回生效值
  return v;
// setCopyMode 函数体结束
}
// 监听复制模式变化，返回取消订阅函数
function onCopyModeChange(cb) {
  // 非函数直接返回空订阅
  if (typeof cb !== "function")
    // 返回空取消函数
    return () => {
    // 空函数体
    };
  // 登记监听器
  _copyListeners.add(cb);
  // 返回取消订阅函数
  return () => _copyListeners.delete(cb);
// onCopyModeChange 函数体结束
}
// 读取用户个人资料（显示名等），异常返回 {}
function readProfile() {
  // 原始存储值
  let v;
  // 读取可能抛错
  try {
    // 同步读取
    v = uni.getStorageSync(PROFILE_KEY);
  // 读取异常分支
  } catch (e) {
    // 异常按空资料处理
    return {};
  // catch 函数体结束
  }
  // 空值处理
  if (!v)
    // 返回空资料
    return {};
  // 字符串形态需要解析
  if (typeof v === "string") {
    // 解析可能抛错
    try {
      // 解析 JSON
      v = JSON.parse(v);
    // 解析失败分支
    } catch (e) {
      // 脏数据按空处理
      return {};
    // 解析 try 函数体结束
    }
  // 字符串分支结束
  }
  // 仅对象有效，其余归一为空对象
  return v && typeof v === "object" ? v : {};
// readProfile 函数体结束
}
// 获取账号显示名（未设置返回空字符串）
function getDisplayName(account) {
  // 按标准化账号取记录
  const row = readProfile()[normAccount(account)];
  // 返回显示名（无则空串）
  return row && row.name || "";
// getDisplayName 函数体结束
}
// 设置账号显示名（≤16 字符，空值删除 name 字段），返回实际生效名
function setDisplayName(account, name) {
  // 去空格并截断 16 字
  const n = String(name == null ? "" : name).trim().slice(0, 16);
  // 标准化账号作为键
  const k = normAccount(account);
  // 空账号直接返回
  if (!k)
    // 返回空串
    return "";
  // 读取现有资料
  const p = readProfile();
  // 有名字则写入
  if (n)
    // 合并该账号原有字段
    p[k] = { ...p[k] || {}, name: n };
  // 名字为空则删除字段
  else if (p[k]) {
    // 删除 name 字段
    delete p[k].name;
    // 该账号已无其他字段
    if (!Object.keys(p[k]).length)
      // 整条记录一并删除
      delete p[k];
  // 删除分支结束
  }
  // 落盘
  writeRaw(PROFILE_KEY, p);
  // 返回生效名
  return n;
// setDisplayName 函数体结束
}
// storage 键：UI 字体 key
const FONT_KEY = "whbis:ui-font";
// 默认字体档位（系统默认）
const DEFAULT_FONT = "system";
// 基础字体栈：所有字体档位最终都回退到这里
const BASE_FONT_STACK = "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'HarmonyOS Sans SC', 'Source Han Sans CN', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
// 读取当前 UI 字体 key（非法值回退 system）
function getFont() {
  // 取存储值（缺省默认字体）
  const v = readRaw(FONT_KEY, DEFAULT_FONT);
  // 合法档位才返回，否则回退默认
  return FONT_OPTS.some((o) => o.key === v) ? v : DEFAULT_FONT;
// getFont 函数体结束
}
// 字体 key → font-family 字符串（含 BASE_FONT_STACK 兜底）
function getFontFamily(key) {
  // 未传 key 时用当前字体，找不到回退第一档
  const opt = FONT_OPTS.find((o) => o.key === (key || getFont())) || FONT_OPTS[0];
  // 有自定义字体族则拼上基础栈兜底
  return opt.family ? `${opt.family}, ${BASE_FONT_STACK}` : BASE_FONT_STACK;
// getFontFamily 函数体结束
}
// 注入字体 CSS <link>（按 cssKey 去重，避免重复加载）
function injectCss(url) {
  // 字体 CSS 容器元素 id
  const ID = "whbis-font-css";
  // 取容器，不存在则惰性创建
  const host = document.getElementById(ID) || (() => {
    // 创建容器元素
    const h = document.createElement("div");
    // 设置容器 id
    h.id = ID;
    // 容器不参与布局
    h.style.display = "none";
    // 挂到 head 上
    document.head.appendChild(h);
    // 返回容器
    return h;
  // 容器惰性创建结束
  })();
  // 同一 URL 已注入过则跳过
  if (host.querySelector(`link[data-h="${cssKey(url)}"]`))
    // 直接返回
    return;
  // 创建 link 元素
  const link = document.createElement("link");
  // 声明为样式表
  link.rel = "stylesheet";
  // 指向字体 CSS 地址
  link.href = url;
  // 记录短哈希，供去重选择器使用
  link.dataset.h = cssKey(url);
  // 插入容器（display:none，不影响渲染但会加载）
  host.appendChild(link);
// injectCss 函数体结束
}
// URL → 短哈希 key（用于 <link data-h> 去重）
function cssKey(url) {
  // 哈希初值
  let h = 0;
  // 逐字符滚动
  for (let i = 0; i < url.length; i++)
    // 31 进制滚动哈希，保持 32 位无符号
    h = h * 31 + url.charCodeAt(i) >>> 0;
  // 36 进制短串，加 f 前缀避免以数字开头
  return "f" + h.toString(36);
// cssKey 函数体结束
}
// 应用字体：注入 CSS + 设置 --boundless-app-font 变量
function applyFont(key) {
  // 非浏览器环境可能没有 document
  try {
    // 解析字体档位（找不到回退第一档）
    const opt = FONT_OPTS.find((o) => o.key === (key || getFont())) || FONT_OPTS[0];
    // 注入该档位所需的字体 CSS
    opt.css.forEach(injectCss);
    // 写入全局字体变量
    document.documentElement.style.setProperty("--boundless-app-font", getFontFamily(key));
  // 异常分支
  } catch (e) {
  // 忽略异常
  }
// applyFont 函数体结束
}
// 设置字体（存储 + 应用），仅合法 key 生效，返回实际字体
function setFont(key) {
  // 仅合法 key 才落盘并应用
  if (FONT_OPTS.some((o) => o.key === key)) {
    // 落盘
    writeRaw(FONT_KEY, key);
    // 立即应用
    applyFont(key);
  // 合法分支结束
  }
  // 返回实际生效字体
  return getFont();
// setFont 函数体结束
}
// 预载字体 CSS：默认首屏 20 档 + 当前档，避免 300 档全量注入过多 <link>
function ensureFontPreviews(opts) {
  // 300 档全量预载会注入 600+ 个 <link>；改为只预载传入档位或首屏 20 档 + 当前档。
  try {
    // 传了档位就预载传入项，否则只预载首屏 20 档
    const list = Array.isArray(opts) && opts.length ? opts : FONT_OPTS.slice(0, 20);
    // 当前选中档位
    const cur = FONT_OPTS.find((o) => o.key === getFont());
    // 当前档位不在列表里则补上
    if (cur && !list.some((o) => o.key === cur.key)) list.push(cur);
    // 逐档逐条注入 CSS
    list.forEach((o) => o.css.forEach(injectCss));
  // 异常分支
  } catch (e) {
  // 忽略异常
  }
// ensureFontPreviews 函数体结束
}
// 模拟站牌开关读取（布尔语义兼容 true/"true"/1/"1"）
const SIGNBOARD_KEY = "whbis:sim-signboard";
// 读取模拟站牌开关
function getSimSignboard() {
  // 原始存储值
  const v = readRaw(SIGNBOARD_KEY, false);
  // 兼容布尔与字符串 / 数字形态
  return v === true || v === "true" || v === 1 || v === "1";
// getSimSignboard 函数体结束
}
// 设置模拟站牌开关
function setSimSignboard(on) {
  // 归一为布尔后落盘
  writeRaw(SIGNBOARD_KEY, !!on);
  // 返回生效值
  return getSimSignboard();
// setSimSignboard 函数体结束
}
// 最少站点数模式开关（布尔语义同上）
const MIN_MODE_KEY = "whbis:min-stops-mode";
// 读取最少站点数模式
function getMinStopsMode() {
  // 原始存储值
  const v = readRaw(MIN_MODE_KEY, false);
  // 兼容布尔与字符串 / 数字形态
  return v === true || v === "true" || v === 1 || v === "1";
// getMinStopsMode 函数体结束
}
// 设置最少站点数模式
function setMinStopsMode(on) {
  // 归一为布尔后落盘
  writeRaw(MIN_MODE_KEY, !!on);
  // 返回生效值
  return getMinStopsMode();
// setMinStopsMode 函数体结束
}
// 高德 Key 读写（存储为逗号分隔的 key,secret 字符串）
const AMAP_KEY_KEY = "whbis:amap-key";
// 读取高德 Key
function getAmapKey() {
  // 转字符串去空格（无值时为空串）
  return String(readRaw(AMAP_KEY_KEY, "") || "").trim();
// getAmapKey 函数体结束
}
// 设置高德 Key
function setAmapKey(key) {
  // 入参归一为去空格字符串
  const v = String(key == null ? "" : key).trim();
  // 落盘
  writeRaw(AMAP_KEY_KEY, v);
  // 返回生效值
  return v;
// setAmapKey 函数体结束
}
// 高德 key/secret 对：按逗号拆分存储值
function getAmapKeyPair() {
  // 取原始存储串
  const v = getAmapKey();
  // 兼容中英文逗号拆分
  const parts = String(v).split(/[,，]/);
  // 返回拆分结果
  return {
    // 前半段为 Web 端 JS API Key
    key: (parts[0] || "").trim(),
    // 其余部分合并为安全密钥
    secret: (parts.slice(1).join(",") || "").trim()
  // 返回对结束
  };
// getAmapKeyPair 函数体结束
}
// 设置高德 key/secret 对
function setAmapKeyPair(key, secret) {
  // Key 归一
  const k = String(key == null ? "" : key).trim();
  // 密钥归一
  const s = String(secret == null ? "" : secret).trim();
  // 有密钥则拼成 key,secret，否则只存 key
  return setAmapKey(s ? `${k},${s}` : k);
// setAmapKeyPair 函数体结束
}
// 高德配额用量：按天计数，今天日期为 key
const AMAP_USAGE_KEY = "whbis:amap-usage";
// 当前日期字符串
function todayStr() {
  // 取当前时间
  const d = /* @__PURE__ */ new Date();
  // 两位补零工具
  const p = (n) => String(n).padStart(2, "0");
  // 拼成 YYYY-MM-DD
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
// todayStr 函数体结束
}
// 读取今日高德用量
function getAmapUsageToday() {
  // 原始记录
  let v = null;
  // 读取可能抛错
  try {
    // 同步读取
    v = uni.getStorageSync(AMAP_USAGE_KEY);
    // 字符串形态尝试解析
    if (typeof v === "string")
      // 解析 JSON
      v = JSON.parse(v);
  // 读取异常分支
  } catch (e) {
    // 脏数据按无记录处理
    v = null;
  // catch 函数体结束
  }
  // 非当天记录一律视为 0
  if (!v || typeof v !== "object" || v.date !== todayStr())
    // 返回 0
    return 0;
  // 计数值转数字
  const n = Number(v.count);
  // 非法计数归一为 0
  return Number.isFinite(n) && n > 0 ? n : 0;
// getAmapUsageToday 函数体结束
}
// 今日高德用量 +1
function bumpAmapUsage() {
  // 今日计数 +1
  const n = getAmapUsageToday() + 1;
  // 以当天日期为键落盘
  writeRaw(AMAP_USAGE_KEY, { date: todayStr(), count: n });
  // 返回新计数
  return n;
// bumpAmapUsage 函数体结束
}
// 高德 Web 端 Cookie（免 Key 方案的会话 Cookie，留空回退到仓库 Secrets）
const AMAP_WEB_COOKIE_KEY = "whbis:amap-web-cookie";
// 读取高德 Web Cookie
function getAmapWebCookie() {
  // 转为去空格字符串（无值为空串）
  return String(readRaw(AMAP_WEB_COOKIE_KEY, "") || "").trim();
// getAmapWebCookie 函数体结束
}
// 设置高德 Web Cookie
function setAmapWebCookie(cookie) {
  // 入参归一
  const v = String(cookie == null ? "" : cookie).trim();
  // 落盘
  writeRaw(AMAP_WEB_COOKIE_KEY, v);
  // 返回生效值
  return v;
// setAmapWebCookie 函数体结束
}
// 构建 AMAP_WEB_COOKIE 的 JSON 配置文本（含安全提示注释）
function buildAmapCookieConfig(cookie) {
  // 序列化配置对象
  return JSON.stringify({
    // Cookie 值（去首尾空白）
    cookie: String(cookie == null ? "" : cookie).trim(),
    // 使用说明与安全提示
    note: "\u514D Key \u65B9\u6848\u7684\u9AD8\u5FB7\u7F51\u9875\u4F1A\u8BDD Cookie\u3002Actions \u8BFB\u53D6\u6B64\u6587\u4EF6\u7684 cookie \u5B57\u6BB5\u6CE8\u5165 AMAP_WEB_COOKIE\uFF1B\u7559\u7A7A\u5219\u56DE\u9000\u5230\u4ED3\u5E93 Secrets\u3002\u8BF7\u52FF\u63D0\u4EA4\u4ED6\u4EBA Cookie\u3002"
  // 两空格缩进，便于人工编辑
  }, null, 2);
// buildAmapCookieConfig 函数体结束
}
// 具名导出块
export {
  // 强调色预设色板
  ACCENT_PRESETS,
  // 基础字体栈
  BASE_FONT_STACK,
  // 复制模式选项
  COPY_MODE_OPTS,
  // 默认强调色
  DEFAULT_ACCENT,
  // 默认字体档位
  DEFAULT_FONT,
  // 字体档位表
  FONT_OPTS,
  // 刷新间隔合法档位
  REFRESH_DEFAULT_OPTS,
  // 刷新间隔下拉选项
  REFRESH_OPTS,
  // 主题选项
  SKIN_OPTS,
  // 当前强调色的 rgba 字符串
  accentRgba,
  // 从强调色派生 CSS 变量色阶
  accentScale,
  // 应用强调色
  applyAccent,
  // 应用字体
  applyFont,
  // 应用主题
  applySkin,
  // 构建高德 Cookie 配置文本
  buildAmapCookieConfig,
  // 高德配额计数 +1
  bumpAmapUsage,
  // 按页预载字体 CSS
  ensureFontPreviews,
  // 读取强调色
  getAccent,
  // 读取高德 Key
  getAmapKey,
  // 读取高德 key/secret 对
  getAmapKeyPair,
  // 读取今日高德用量
  getAmapUsageToday,
  // 读取高德 Web Cookie
  getAmapWebCookie,
  // 读取复制模式
  getCopyMode,
  // 读取账号显示名
  getDisplayName,
  // 读取字体档位
  getFont,
  // 字体档位转 font-family
  getFontFamily,
  // 读取最少站点数模式
  getMinStopsMode,
  // 读取默认刷新间隔（旧名别名）
  getRefreshDefault,
  // 读取刷新间隔
  getRefreshSec,
  // 读取会话有效期（来自 auth）
  getSessionDays,
  // 读取模拟站牌开关
  getSimSignboard,
  // 读取主题
  getSkin,
  // 订阅复制模式变化
  onCopyModeChange,
  // 订阅刷新间隔变化
  onRefreshSecChange,
  // 预览强调色（不落盘）
  previewAccent,
  // 解析后的主题
  resolvedSkin,
  // 设置强调色
  setAccent,
  // 设置高德 Key
  setAmapKey,
  // 设置高德 key/secret 对
  setAmapKeyPair,
  // 设置高德 Web Cookie
  setAmapWebCookie,
  // 设置复制模式
  setCopyMode,
  // 设置账号显示名
  setDisplayName,
  // 设置字体
  setFont,
  // 设置最少站点数模式
  setMinStopsMode,
  // 设置默认刷新间隔（旧名别名）
  setRefreshDefault,
  // 设置刷新间隔
  setRefreshSec,
  // 设置会话有效期（来自 auth）
  setSessionDays,
  // 设置模拟站牌开关
  setSimSignboard,
  // 设置主题
  setSkin,
  // 监听系统主题（预留）
  watchSystemSkin
// 导出块结束
};
