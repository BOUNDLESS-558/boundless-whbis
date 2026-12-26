// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// busNumber.ts — 车牌号/自编号 ↔ 线路号 映射（异步加载 bus-number-map.json）
//   核心：orgId（公司+自编号）→ 线路号列表 / 车型 / 批次；全量车辆清单
// ─────────────────────────────────────────────────────────────
// 资源基址拼接
import { assetUrl } from "./asset";
// 车型 - 品牌映射表（按品牌归并，供面板展示和导出使用）
import BRAND_MAP from '../static/data/bus-brand-map.json';
// ═══════════════════════════════════════════════════════════════
// busBrand.ts 内联 — 车型 ↔ 品牌映射（getBrand / getBrandGroup / getBrandOptions / getBrandDistribution）
// ═══════════════════════════════════════════════════════════════
// 缓存已加载的品牌名列表
let CACHE = null;

function ensureCache() {
  if (CACHE) return CACHE;
  CACHE = Object.create(null);
  for (const model in BRAND_MAP) {
    const brand = BRAND_MAP[model];
    // 转为大写键，方便查询
    const key = brand.toUpperCase();
    if (!CACHE[key]) CACHE[key] = [];
    CACHE[key].push({ model, brand });
  }
  return CACHE;
}

// 根据车型字符串获取品牌名（不区分大小写）
function getBrand(model) {
  if (!model) return '未知';
  // 先直接匹配（大小写敏感）
  const direct = BRAND_MAP[model] || '未知';
  if (direct !== '未知') return direct;
  // 如果没找到，尝试将车型转为大写再匹配一次
  const upper = String(model).toUpperCase();
  const result = BRAND_MAP[upper] || BRAND_MAP[upper.toLowerCase()];
  return result || '未知';
}

// 获取车型对应的品牌信息对象（含品牌和车型）
function getBrandInfo(model) {
  if (!model) return null;
  const brand = getBrand(model);
  return { brand, model };
}

// 按品牌归并的车辆信息列表（合并自编号全称和车型）
function getBrandGroup(model) {
  if (!model) return [];
  const brand = getBrand(model);
  const group = ensureCache()[brand.toUpperCase()] || [];
  return group.sort((a, b) => a.model.localeCompare(b.model));
}

// 获取品牌选项列表（不区分大小写）
function getBrandOptions() {
  const set = new Set(Object.keys(ensureCache()).map(k => k.toLowerCase()));
  return Array.from(set).sort();
}

// 根据车型列表返回品牌分布对象
function getBrandDistribution(models) {
  const dist = Object.create(null);
  let unknownCnt = 0;
  for (const model of models) {
    const brand = getBrand(model);
    if (brand === '未知') {
      unknownCnt++;
    } else {
      dist[brand] = (dist[brand] || 0) + 1;
    }
  }
  if (unknownCnt > 0) dist['未知'] = unknownCnt;
  return dist;
}
// ═══════════════════════════════════════════════════════════════
// 映射表缓存：加载完成后为对象，未加载时为 null
let MAP = null;
// 加载中的 Promise，用于并发去重
let pending = null;
// 加载完成回调队列
const listeners = [];
// 惰性加载 bus-number-map.json：缓存 MAP，重复调用返回同一 Promise，加载完成回调 listeners
function ensureLoaded() {
  // 已加载：直接返回已缓存的映射表
  if (MAP)
    // 用 Promise 包一层，保持返回类型一致
    return Promise.resolve(MAP);
  // 正在加载：复用同一个 Promise，避免重复请求
  if (pending)
    // 返回进行中的加载
    return pending;
  // 首次加载：发请求并缓存 Promise
  pending = new Promise((resolve) => {
    // 拉取静态映射表
    uni.request({
      // 映射表地址（已拼基址）
      url: assetUrl("/static/data/bus-number-map.json"),
      // 静态资源走 GET
      method: "GET",
      // 超时 30 秒，映射表体积较大
      timeout: 3e4,
      // 加载成功回调
      success: (res) => {
        // 解析与结构整理可能抛错，需包裹
        try {
          // 文本响应需二次解析，已解析对象直接使用
          const body = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
          // byNum 是主映射：orgId → 线路号列表
          MAP = body && body.byNum || {};
          // byFull 是自编号全称表，存在时整理成大写键字典
          if (body && body.byFull && MAP) {
            // 大写键字典，兼容用户输入大小写混写
            const bf = /* @__PURE__ */ Object.create(null);
            // 遍历原始全称映射
            Object.keys(body.byFull).forEach((k) => {
              // 把全称统一转大写作为字典键
              bf[k.toUpperCase()] = body.byFull[k];
            });
            // 挂到主表上供后续车型 / 批次查询
            MAP.__byFull = bf;
          }
        } catch (e) {
          // 解析失败按空表处理，不影响页面渲染
          MAP = {};
        }
      },
      // 网络失败回调
      fail: () => {
        // 失败给空表，后续调用得到「无数据」而非不断重试
        MAP = {};
      },
      // 无论成功失败都要广播就绪
      complete: () => {
        // 取出并清空等待回调
        const cbs = listeners.splice(0, listeners.length);
        // 逐个执行，异常互不影响
        cbs.forEach((cb) => {
          // 回调异常吞掉，避免中断广播
          try {
            // 通知调用方数据已就绪
            cb();
          } catch (e) {
            // 忽略单个回调异常
          }
        });
        // 兑现 Promise，交付最终映射表
        resolve(MAP);
      }
    });
  });
  // 返回加载 Promise 供并发方复用
  return pending;
}
// 预热：触发加载但不等待，供首页提前拉取
function warmUpBusNumber() {
  // 仅触发，不关心结果
  ensureLoaded();
}
// 返回全量车辆清单（按公司+自编号排序），每项含 orgId/full/company/model/batch
function getAllVehicles() {
  // 未加载或缺少全称表时无数据可给
  if (!MAP || !MAP.__byFull)
    // 返回空清单
    return [];
  // 结果收集数组
  const out = [];
  // 遍历全称表
  for (const full in MAP.__byFull) {
    // 该自编号对应的元数据（公司 / 自编号 / 车型 / 批次）
    const m = MAP.__byFull[full];
    // 缺少自编号数字的记录跳过
    if (!m || !m.num)
      // 脏数据不参与列表
      continue;
    // 拼出 orgId：公司编号 + 自编号数字
    const orgId = String(m.company || "") + String(Number(m.num));
    // 写入标准化后的车辆条目
    out.push({
      // 公司+自编号，上游接口的车辆主键
      orgId,
      // 自编号全称（含车型字母）
      full,
      // 公司编号，缺省 0
      company: Number(m.company) || 0,
      // 车型字符串，缺省空
      model: m.model || "",
      // 批次号，缺省 0
      batch: Number(m.batch) || 0
    });
  }
  // 先按公司再按自编号数值排序，保证列表稳定
  out.sort((a, b) => a.company - b.company || Number(a.orgId) - Number(b.orgId));
  // 返回排序后的全量清单
  return out;
}
// orgId → 线路号（取映射列表首个，无映射返回原值或 String(orgId)）
function formatBusNo(orgId) {
  // 空入参原样返回
  if (!orgId)
    // 保持原有透传语义
    return orgId;
  // 映射表未就绪时退化为字符串化
  if (!MAP)
    // 无数据可用，退回原始编号
    return String(orgId);
  // 取该 orgId 的线路号列表
  const list = MAP[String(orgId)];
  // 存列表且非空时取首个，否则回退原始编号
  return list && list.length ? list[0] : String(orgId);
}
// orgId → 车型字符串（经 formatBusNo 桥接到 byFull 映射），无数据返回空
function getBusModel(orgId) {
  // 入参或映射表缺失时无车型可给
  if (!orgId || !MAP)
    // 返回空车型
    return "";
  // 先拿到自编号全称
  const full = formatBusNo(orgId);
  // 全称为空或与入参相同说明没查到映射
  if (!full || full === String(orgId))
    // 无映射即无车型
    return "";
  // 大小写两种键都尝试，提高命中率
  const m = MAP.__byFull && (MAP.__byFull[String(full).toUpperCase()] || MAP.__byFull[full]);
  // 命中则返回车型字符串
  return m && m.model ? String(m.model) : "";
}
// 线路号 → orgId（公司+自编号）：数字直接返回，否则按 byNum / byFull 反查
function parseBusNo(full) {
  // 入参或映射表缺失时原样返回
  if (!full || !MAP)
    // 无法反查，透传原值
    return full;
  // 去空格后的查询串
  const q = String(full).trim();
  // 纯数字本身就是 orgId，无需反查
  if (/^\d+$/.test(q))
    // 直接返回数字串
    return q;
  // 大小写不敏感匹配用的键
  const upper = q.toUpperCase();
  // 第一轮：在 byNum 的线路号列表里找全称
  for (const num in MAP) {
    // 该 orgId 对应的线路号列表
    const list = MAP[num];
    // 命中则返回对应数字 orgId
    if (Array.isArray(list) && list.some((s) => typeof s === "string" && s.toUpperCase() === upper))
      // 找到归属的 orgId
      return num;
  }
  // 第二轮：在 byFull 全称表里找元数据
  const fullMap = MAP.__byFull;
  // 命中全称表
  if (fullMap && fullMap[upper]) {
    // 该全称的元数据
    const meta = fullMap[upper];
    // 按「公司 + 批次 + 自编号」拼潜在 orgId
    const num = String(meta.company || "") + String(meta.batch || "") + String(meta.num || "");
    // 只有拼出来是纯数字才认作 orgId
    if (/^\d+$/.test(num))
      // 返回拼装结果
      return num;
  }
  // 全部未命中，回退缩空格后的原串
  return q;
}
// 注册加载完成回调：已加载则立即执行，否则排队并在加载完成后触发
function onBusNumberReady(cb) {
  // 已加载：直接同步回调
  if (MAP) {
    // 立即通知调用方
    cb();
    // 结束
    return;
  }
  // 排队等待加载完成
  listeners.push(cb);
  // 确保加载已启动
  ensureLoaded();
}
// 映射表是否已加载完成
function isBusNumberReady() {
  // 双感叹号转布尔
  return !!MAP;
}
// 对外导出映射查询 API
export {
  // 车型 → 品牌
  getBrand,
  // 车型 → 品牌信息对象
  getBrandInfo,
  // 按品牌归并车型列表
  getBrandGroup,
  // 品牌选项列表
  getBrandOptions,
  // 品牌分布统计
  getBrandDistribution,
  // orgId → 线路号
  formatBusNo,
  // 全量车辆清单
  getAllVehicles,
  // orgId → 车型
  getBusModel,
  // 加载状态查询
  isBusNumberReady,
  // 加载完成回调
  onBusNumberReady,
  // 线路号 → orgId
  parseBusNo,
  // 预热加载
  warmUpBusNumber
};
