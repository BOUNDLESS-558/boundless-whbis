// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
import { buildLineCode } from "../config";
const KEY = "whbis:fav-lines:v1";
const FAV_MAX = 10;
const listeners = /* @__PURE__ */ new Set();
function read() {
  try {
    const v = uni.getStorageSync(KEY);
    const arr = typeof v === "string" ? JSON.parse(v) : v;
    if (!Array.isArray(arr))
      return [];
    return arr.filter((x) => x && x.no).slice(0, FAV_MAX);
  } catch (e) {
    return [];
  }
}
function write(arr) {
  try {
    uni.setStorageSync(KEY, arr.slice(0, FAV_MAX));
  } catch (e) {
  }
  const snapshot = arr.slice(0, FAV_MAX);
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch (e) {
    }
  });
  return snapshot;
}
function getFavorites() {
  return read();
}
function favCount() {
  return read().length;
}
function isFavorite(no) {
  const k = String(no == null ? "" : no).trim().toUpperCase();
  return !!k && read().some((x) => String(x.no).toUpperCase() === k);
}
function onFavoritesChange(fn) {
  if (typeof fn === "function")
    listeners.add(fn);
  return () => listeners.delete(fn);
}
function toggleFavorite(line) {
  const no = String(line && (line.no || line.lineName) || "").trim();
  if (!no)
    return { ok: false, added: false, reason: "\u7EBF\u8DEF\u53F7\u4E3A\u7A7A", list: read() };
  const arr = read();
  const i = arr.findIndex((x) => String(x.no).toUpperCase() === no.toUpperCase());
  if (i >= 0) {
    arr.splice(i, 1);
    return { ok: true, added: false, list: write(arr) };
  }
  if (arr.length >= FAV_MAX) {
    return { ok: false, added: false, reason: `\u6536\u85CF\u5939\u6700\u591A ${FAV_MAX} \u6761\uFF0C\u8BF7\u5148\u79FB\u9664\u4E00\u6761`, list: arr };
  }
  const item = {
    no,
    code: String(line && (line.code || line.lineCode) || no),
    name: String(line && (line.name || line.lineName) || no),
    start: String(line && (line.start || line.startStop) || ""),
    end: String(line && (line.end || line.endStop) || ""),
    org: String(line && (line.org || line.company) || ""),
    companyKey: line && line.companyKey || "",
    ts: Date.now()
  };
  arr.unshift(item);
  return { ok: true, added: true, list: write(arr) };
}
function removeFavorite(no) {
  const k = String(no == null ? "" : no).toUpperCase();
  return write(read().filter((x) => String(x.no).toUpperCase() !== k));
}
function clearFavorites() {
  return write([]);
}
function toPick(item) {
  const raw = String(item.code || item.no || "");
  const lineCode = raw.includes("-") ? raw : buildLineCode(raw, 0);
  return {
    lineCode,
    lineName: item.name || item.no,
    direction: 0,
    startStop: item.start || "",
    endStop: item.end || "",
    companyKey: item.companyKey || "",
    fromFav: true
    // 标识来自收藏夹：即使当前在全市视图也应换线查询，而非就地筛选
  };
}
var stdin_default = { getFavorites, isFavorite, toggleFavorite, removeFavorite, clearFavorites, onFavoritesChange, toPick, FAV_MAX };
export {
  FAV_MAX,
  clearFavorites,
  stdin_default as default,
  favCount,
  getFavorites,
  isFavorite,
  onFavoritesChange,
  removeFavorite,
  toPick,
  toggleFavorite
};
