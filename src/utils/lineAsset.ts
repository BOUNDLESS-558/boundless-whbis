// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// lineAsset.ts — 线路静态资产加载（按公司分片 JSON，内存缓存 + 时间戳防缓存）
// ─────────────────────────────────────────────────────────────
// 资源基址拼接（适配子路径部署）
import { assetUrl } from "./asset";
// 集团线路分片名计算（64 桶哈希）
import { shardOf } from "./routeClean";
// 公司归属判定与「其它公司」分片名计算
import { companyKeyOfNo, foreignShardOf } from "./companies";
// 分片目录（相对 static 根）
const ASSET_DIR = "/static/lines/";
// 分片缓存：key = 相对路径，value = 加载中的 Promise（同页去重）
const SHARDS = /* @__PURE__ */ new Map();
// 线路号 → 分片相对路径（JT 走 jt/<shard>，其余走 <abbr>/<foreignShard>）
function shardRel(no) {
  // 先判定线路属于哪家营运主体
  const abbr = companyKeyOfNo(no);
  // 集团线走 jt 目录的哈希分片，其它公司走各自缩写目录
  return abbr === "JT" ? "jt/" + shardOf(no) : abbr.toLowerCase() + "/" + foreignShardOf(no, abbr);
}
// 安全 JSON.parse，异常返回 null
function safeJson(s) {
  // 解析失败（脏数据 / 截断）时不抛错，交给调用方回退
  try {
    // 正常解析 JSON 文本
    return JSON.parse(s);
  } catch (e) {
    // 解析异常统一返回 null
    return null;
  }
}
// 加载线路分片 JSON：同 key 缓存 Promise，失败删除缓存并 resolve(null)
function loadShard(no) {
  // 计算该线路所属分片的相对路径，作为缓存键
  const key = shardRel(no);
  // 已有加载中 / 已完成的 Promise 时直接复用
  if (SHARDS.has(key))
    // 返回缓存的 Promise，避免重复请求
    return SHARDS.get(key);
  // 发起一次性请求并包装为 Promise
  const p = new Promise((resolve) => {
    // 通过 uni.request 拉取静态 JSON（跨端统一）
    uni.request({
      // 缓存破坏：静态 JSON 走 HTTP 缓存，用户不强刷就会一直看到旧资产（斜穿/回环修复不生效）。
      // 加时间戳后每次请求都拉新文件，SHARDS 内存缓存仍保证同页不重复请求。
      url: assetUrl(ASSET_DIR + key + ".json?t=" + Date.now()),
      // 静态资源走 GET
      method: "GET",
      // 超时 15 秒，避免弱网下无限等待
      timeout: 15e3,
      // 请求成功回调
      success: (res) => {
        // 仅 200 视为有效响应，其余按无数据处理
        const body = res && res.statusCode === 200 ? res.data : null;
        // 文本响应需二次解析，已解析对象直接使用
        const data = body && typeof body === "string" ? safeJson(body) : body;
        // 结构校验：必须是对象且含 lines 字段
        if (!data || typeof data !== "object" || !data.lines) {
          // 结构异常时清缓存，允许下次重试
          SHARDS.delete(key);
          // 以 null 表示该分片不可用，调用方回退原链路
          resolve(null);
          // 结束本次加载
          return;
        }
        // 返回解析后的分片数据
        resolve(data);
      },
      // 网络失败回调
      fail: () => {
        // 失败同样清缓存，避免把失败结果永久缓存
        SHARDS.delete(key);
        // 以 null 通知调用方走回退逻辑
        resolve(null);
      }
    });
  });
  // 先写入缓存再返回，保证并发调用拿到同一个 Promise
  SHARDS.set(key, p);
  // 返回加载 Promise
  return p;
}
// 加载指定线路的资产行（含 dirs 方向数据），无数据返回 null
async function loadLineAsset(no) {
  // 线路号归一为去空格字符串
  const key = String(no == null ? "" : no).trim();
  // 空线路号直接返回 null
  if (!key)
    // 无有效线路号，无需发请求
    return null;
  // 等待所属分片加载完成
  const shard = await loadShard(key);
  // 从分片中取出该线路的资产行
  const row = shard && shard.lines && shard.lines[key];
  // 只有带 dirs 的行才是有效走向资产
  return row && row.dirs ? row : null;
}
// 取资产行中指定方向的数据（dir 支持数字或字符串键），无数据返回 null
function assetDir(row, dir) {
  // 资产行或方向表缺失时返回 null
  if (!row || !row.dirs)
    // 无方向数据可用
    return null;
  // 先按字符串键查，再按原始键查，兼容数字 / 字符串两种存法
  return row.dirs[String(dir)] || row.dirs[dir] || null;
}
// 默认导出聚合对象
var stdin_default = { loadShard, loadLineAsset, assetDir };
// 对外导出分片加载、线路资产加载与方向取值
export {
  // 取指定方向的走向数据
  assetDir,
  // 默认导出聚合对象
  stdin_default as default,
  // 加载单条线路资产
  loadLineAsset,
  // 加载分片 JSON
  loadShard
};
