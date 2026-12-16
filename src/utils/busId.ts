// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// busId.ts — 车辆编号还原（busId = MD5(自编号)）
//   - 加载静态 bus-id-dict.json（~18.6K 条真实编号）
//   - 就绪前 decryptBusId() 返回 null，页面须用 onBusIdReady(cb) 二次刷新
//
import { assetUrl } from "./asset";

// 预置已知车辆（高频命中且可能不在静态字典中的超现实编号）
const KNOWN_BUS_IDS = {
  // 32379 号车
  "2f9fb60d8cd21c36765ffb4c04a86f35": "32379",
  // 3240 号车
  "d15426b9c324676610fbb01360473ed8": "3240",
  // 32426 号车
  "fac99c77695b5655eefadf78498b8430": "32426",
  // 3228 号车
  "040a99f23e8960763e680041c601acab": "3228",
  // 32195 号车
  "6623f60e12e3d40244a0a59f4f765695": "32195",
  // 32415 号车
  "5003307d211c815c97cc8bada9c6edec": "32415",
  // 3306 号车
  "16fc18d787294ad5171100e33d05d4e2": "3306"
};

// 反查字典：MD5 十六进制 → 自编号（完整或纯数字），未加载时为 null
let dict = null;
// 是否已加载完成
let dictReady = false;
// 加载中的 Promise，用于并发去重
let loadingPromise = null;
// 就绪回调队列
const listeners = [];

// 静态字典地址：带版本参数，避免浏览器沿用旧缓存导致新增编号查不到
const DICT_URL = assetUrl("/static/data/bus-id-dict.json") + "?v=2";

// 异步加载静态字典
function loadStaticDict() {
  if (dictReady || loadingPromise) return loadingPromise;

  loadingPromise = new Promise((resolve) => {
    uni.request({
      url: DICT_URL,
      method: "GET",
      timeout: 30000,
      success: (res) => {
        try {
          const body = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
          const byHash = body && body.byHash || {};
          dict = Object.create(null);
          // 先写已知 ID（优先级高），再合并静态字典
          for (const h of Object.keys(KNOWN_BUS_IDS)) dict[h] = KNOWN_BUS_IDS[h];
          for (const h of Object.keys(byHash)) {
            if (!dict[h]) dict[h] = byHash[h];
          }
          dictReady = true;
        } catch (e) {
          dict = null;
          dictReady = false;
        }
      },
      fail: () => {
        dict = null;
        dictReady = false;
      },
      complete: () => {
        const cbs = listeners.splice(0, listeners.length);
        cbs.forEach(cb => {
          try { cb(); } catch (e) {}
        });
        resolve(dict);
      }
    });
  });

  return loadingPromise;
}

// 预热入口：提前加载字典
function warmUp() {
  loadStaticDict();
}

// 核心还原：MD5 → 自编号，未就绪或非法输入返回 null
function decryptBusId(hash) {
  if (!hash || hash.length !== 32) return null;
  const h = hash.toLowerCase();
  // 已知 ID 快路径（即使字典未就绪）
  if (KNOWN_BUS_IDS[h]) return KNOWN_BUS_IDS[h];
  // 字典未就绪，返回 null
  if (!dictReady) return null;
  return dict[h] || null;
}

// 批量还原
function decryptBusIds(hashes) {
  return (hashes || []).map((h) => decryptBusId(h));
}

// 注册就绪回调
function onBusIdReady(cb) {
  if (dictReady) {
    cb();
    return;
  }
  listeners.push(cb);
  loadStaticDict();
}

// 查询就绪状态
function isBusIdReady() {
  return dictReady;
}

// 对外导出
export {
  decryptBusId,
  decryptBusIds,
  isBusIdReady,
  onBusIdReady,
  warmUp
};
