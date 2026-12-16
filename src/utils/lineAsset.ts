// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// lineAsset.ts — 线路静态资产加载（按公司分片 JSON，内存缓存 + 时间戳防缓存）
// ─────────────────────────────────────────────────────────────
import { assetUrl } from "./asset";
import { shardOf } from "./routeClean";
import { companyKeyOfNo, foreignShardOf } from "./companies";
const ASSET_DIR = "/static/lines/";
const SHARDS = /* @__PURE__ */ new Map();
// 线路号 → 分片相对路径（JT 走 jt/<shard>，其余走 <abbr>/<foreignShard>）
function shardRel(no) {
  const abbr = companyKeyOfNo(no);
  return abbr === "JT" ? "jt/" + shardOf(no) : abbr.toLowerCase() + "/" + foreignShardOf(no, abbr);
}
// 安全 JSON.parse，异常返回 null
function safeJson(s) {
  try {
    return JSON.parse(s);
  } catch (e) {
    return null;
  }
}
// 加载线路分片 JSON：同 key 缓存 Promise，失败删除缓存并 resolve(null)
function loadShard(no) {
  const key = shardRel(no);
  if (SHARDS.has(key))
    return SHARDS.get(key);
  const p = new Promise((resolve) => {
    uni.request({
      // 缓存破坏：静态 JSON 走 HTTP 缓存，用户不强刷就会一直看到旧资产（斜穿/回环修复不生效）。
      // 加时间戳后每次请求都拉新文件，SHARDS 内存缓存仍保证同页不重复请求。
      url: assetUrl(ASSET_DIR + key + ".json?t=" + Date.now()),
      method: "GET",
      timeout: 15e3,
      success: (res) => {
        const body = res && res.statusCode === 200 ? res.data : null;
        const data = body && typeof body === "string" ? safeJson(body) : body;
        if (!data || typeof data !== "object" || !data.lines) {
          SHARDS.delete(key);
          resolve(null);
          return;
        }
        resolve(data);
      },
      fail: () => {
        SHARDS.delete(key);
        resolve(null);
      }
    });
  });
  SHARDS.set(key, p);
  return p;
}
// 加载指定线路的资产行（含 dirs 方向数据），无数据返回 null
async function loadLineAsset(no) {
  const key = String(no == null ? "" : no).trim();
  if (!key)
    return null;
  const shard = await loadShard(key);
  const row = shard && shard.lines && shard.lines[key];
  return row && row.dirs ? row : null;
}
// 取资产行中指定方向的数据（dir 支持数字或字符串键），无数据返回 null
function assetDir(row, dir) {
  if (!row || !row.dirs)
    return null;
  return row.dirs[String(dir)] || row.dirs[dir] || null;
}
var stdin_default = { loadShard, loadLineAsset, assetDir };
export {
  assetDir,
  stdin_default as default,
  loadLineAsset,
  loadShard
};
