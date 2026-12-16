// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// busId.ts — 车辆编号还原（busId = MD5(自编号)）
//   - 枚举 0~200000 建 MD5→自编号 反查字典，分片异步（每片 8000 + setTimeout）防卡 UI
//   - 就绪前 decryptBusId() 返回 null，页面须用 onBusIdReady(cb) 二次刷新
//   - 终止条件必须 end >= DICT_MAX；预置 7 个已知 ID 走快路径
import { md5 } from "./md5";
const DICT_MAX = 2e5;
const CHUNK_SIZE = 8e3;
const KNOWN_BUS_IDS = {
  "2f9fb60d8cd21c36765ffb4c04a86f35": "32379",
  "d15426b9c324676610fbb01360473ed8": "3240",
  "fac99c77695b5655eefadf78498b8430": "32426",
  "040a99f23e8960763e680041c601acab": "3228",
  "6623f60e12e3d40244a0a59f4f765695": "32195",
  "5003307d211c815c97cc8bada9c6edec": "32415",
  "16fc18d787294ad5171100e33d05d4e2": "3306"
};
let dict = null;
let dictReady = false;
let building = false;
const listeners = [];
function startBuild() {
  if (building || dictReady)
    return;
  building = true;
  dict = /* @__PURE__ */ Object.create(null);
  for (const [h, id] of Object.entries(KNOWN_BUS_IDS))
    dict[h] = id;
  let n = 0;
  const step = () => {
    const end = Math.min(n + CHUNK_SIZE, DICT_MAX);
    for (let i = n; i < end; i++) {
      const s = String(i);
      const h = md5(s);
      if (dict[h] === void 0)
        dict[h] = s;
    }
    n = end;
    if (end >= DICT_MAX) {
      dictReady = true;
      building = false;
      const cbs = listeners.splice(0, listeners.length);
      cbs.forEach((cb) => {
        try {
          cb();
        } catch (e) {
        }
      });
    } else {
      setTimeout(step, 0);
    }
  };
  setTimeout(step, 0);
}
function warmUp() {
  startBuild();
}
function decryptBusId(hash) {
  if (!hash || hash.length !== 32)
    return null;
  const h = hash.toLowerCase();
  if (KNOWN_BUS_IDS[h])
    return KNOWN_BUS_IDS[h];
  if (!dict)
    startBuild();
  if (!dictReady)
    return null;
  return dict[h] || null;
}
function decryptBusIds(hashes) {
  return (hashes || []).map((h) => decryptBusId(h));
}
function onBusIdReady(cb) {
  if (dictReady) {
    cb();
    return;
  }
  listeners.push(cb);
  startBuild();
}
function isBusIdReady() {
  return dictReady;
}
export {
  decryptBusId,
  decryptBusIds,
  isBusIdReady,
  onBusIdReady,
  warmUp
};
