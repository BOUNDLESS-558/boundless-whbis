// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// favorites.ts — 线路收藏夹（storage 持久化 + 变更监听，最多 10 条）
// ─────────────────────────────────────────────────────────────
// 由线路号 + 方向拼装查询编码
import { buildLineCode } from "../config";
// 收藏持久化键（版本化，便于后续结构升级）
const KEY = "whbis:fav-lines:v1";
// 收藏条数上限
const FAV_MAX = 10;
// 变更监听器集合（收藏增删后广播）
const listeners = /* @__PURE__ */ new Set();
// 读取收藏列表（storage 解析 + 有效字段过滤 + 上限截断），异常返回 []
function read() {
  // storage 读取与解析均可能抛错，需统一兜底
  try {
    // 取出原始存储值（可能是 JSON 字符串或已解析数组）
    const v = uni.getStorageSync(KEY);
    // 字符串需二次解析，其余按原值使用
    const arr = typeof v === "string" ? JSON.parse(v) : v;
    // 非数组视为脏数据
    if (!Array.isArray(arr))
      // 返回空收藏
      return [];
    // 过滤掉缺少线路号的脏项，并截断到上限
    return arr.filter((x) => x && x.no).slice(0, FAV_MAX);
  } catch (e) {
    // 解析失败按空收藏处理
    return [];
  }
}
// 写入收藏列表（截断至上限）并通知所有监听器，返回快照
function write(arr) {
  // 写入失败（配额满 / 隐私模式）不影响内存快照与广播
  try {
    // 持久化截断后的列表
    uni.setStorageSync(KEY, arr.slice(0, FAV_MAX));
  } catch (e) {
    // 静默忽略写入异常
  }
  // 生成写入后的快照，供监听器与调用方使用
  const snapshot = arr.slice(0, FAV_MAX);
  // 逐个通知监听器
  listeners.forEach((fn) => {
    // 单个监听器异常不影响其它监听器
    try {
      // 推送最新收藏快照
      fn(snapshot);
    } catch (e) {
      // 忽略监听器内部异常
    }
  });
  // 返回最新快照
  return snapshot;
}
// 获取收藏列表
function getFavorites() {
  // 每次读取都走 storage，保证跨页面一致
  return read();
}
// 收藏数量
function favCount() {
  // 直接按当前列表长度计数
  return read().length;
}
// 判断线路号是否已收藏（大小写不敏感）
function isFavorite(no) {
  // 查询键：去空格 + 转大写，忽略输入格式差异
  const k = String(no == null ? "" : no).trim().toUpperCase();
  // 空键直接判否，否则在收藏列表里线性查找
  return !!k && read().some((x) => String(x.no).toUpperCase() === k);
}
// 监听收藏变更，返回取消订阅函数
function onFavoritesChange(fn) {
  // 仅接受函数类型回调
  if (typeof fn === "function")
    // 加入监听器集合
    listeners.add(fn);
  // 返回退订函数
  return () => listeners.delete(fn);
}
// 切换收藏状态：已收藏则移除，未收藏则添加（超限返回失败原因）
function toggleFavorite(line) {
  // 线路号归一（兼容 no / lineName 两种字段）
  const no = String(line && (line.no || line.lineName) || "").trim();
  // 线路号为空无法收藏
  if (!no)
    // 返回失败并附当前列表
    return { ok: false, added: false, reason: "\u7EBF\u8DEF\u53F7\u4E3A\u7A7A", list: read() };
  // 读取当前收藏列表
  const arr = read();
  // 查找是否已收藏（忽略大小写）
  const i = arr.findIndex((x) => String(x.no).toUpperCase() === no.toUpperCase());
  // 已收藏：本次操作是取消收藏
  if (i >= 0) {
    // 从列表移除该项
    arr.splice(i, 1);
    // 写回并返回结果
    return { ok: true, added: false, list: write(arr) };
  }
  // 未收藏但已达上限：拒绝新增
  if (arr.length >= FAV_MAX) {
    // 返回超限原因与当前列表
    return { ok: false, added: false, reason: `\u6536\u85CF\u5939\u6700\u591A ${FAV_MAX} \u6761\uFF0C\u8BF7\u5148\u79FB\u9664\u4E00\u6761`, list: arr };
  }
  // 组装收藏项（尽量从线路对象带出展示字段）
  const item = {
    // 线路号（收藏主键）
    no,
    // 查询用线路编码，缺省回退线路号
    code: String(line && (line.code || line.lineCode) || no),
    // 线路展示名
    name: String(line && (line.name || line.lineName) || no),
    // 起点站名
    start: String(line && (line.start || line.startStop) || ""),
    // 终点站名
    end: String(line && (line.end || line.endStop) || ""),
    // 营运公司全名
    org: String(line && (line.org || line.company) || ""),
    // 公司 key（用于筛选 / 徽标）
    companyKey: line && line.companyKey || "",
    // 收藏时间戳，用于排序
    ts: Date.now()
  };
  // 新收藏插到最前，保证最近收藏优先
  arr.unshift(item);
  // 写回并返回成功结果
  return { ok: true, added: true, list: write(arr) };
}
// 移除指定线路收藏
function removeFavorite(no) {
  // 移除键：转大写以忽略大小写差异
  const k = String(no == null ? "" : no).toUpperCase();
  // 过滤掉该线路后写回
  return write(read().filter((x) => String(x.no).toUpperCase() !== k));
}
// 清空收藏
function clearFavorites() {
  // 写入空列表即清空
  return write([]);
}
// 收藏项 → 线路选择参数（含 fromFav 标记，确保换线查询而非就地筛选）
function toPick(item) {
  // 优先用完整线路编码，缺失时回退线路号
  const raw = String(item.code || item.no || "");
  // 已带方向的编码直接使用，否则按上行补全
  const lineCode = raw.includes("-") ? raw : buildLineCode(raw, 0);
  // 返回可直接喂给查询流程的参数对象
  return {
    // 查询用线路编码
    lineCode,
    // 展示用线路名
    lineName: item.name || item.no,
    // 默认从上行开始查
    direction: 0,
    // 起点站名
    startStop: item.start || "",
    // 终点站名
    endStop: item.end || "",
    // 公司 key
    companyKey: item.companyKey || "",
    // 来自收藏夹的标记
    fromFav: true
    // 标识来自收藏夹：即使当前在全市视图也应换线查询，而非就地筛选
  };
}
// 默认导出聚合对象
var stdin_default = { getFavorites, isFavorite, toggleFavorite, removeFavorite, clearFavorites, onFavoritesChange, toPick, FAV_MAX };
// 对外导出收藏夹 API
export {
  // 收藏上限
  FAV_MAX,
  // 清空收藏
  clearFavorites,
  // 默认导出聚合对象
  stdin_default as default,
  // 收藏数量
  favCount,
  // 读取收藏列表
  getFavorites,
  // 是否已收藏
  isFavorite,
  // 收藏变更监听
  onFavoritesChange,
  // 移除收藏
  removeFavorite,
  // 收藏项 → 查询参数
  toPick,
  // 切换收藏
  toggleFavorite
};
