// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// busBrand.ts — 加载车型 - 品牌映射表，按品牌归并，供面板展示和导出使用
// ─────────────────────────────────────────────────────────────
import BRAND_MAP from '../static/data/bus-brand-map.json';

// 缓存已加载的品牌名列表
let CACHE: Record<string, any[]> = null;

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

/** 根据车型字符串获取品牌名（不区分大小写） */
export function getBrand(model: string | null): string {
  if (!model) return '未知';
  // 先直接匹配（大小写敏感）
  const direct = BRAND_MAP[model] || '未知';
  if (direct !== '未知') return direct;
  // 如果没找到，尝试将车型转为大写再匹配一次
  const upper = String(model).toUpperCase();
  const result = BRAND_MAP[upper] || BRAND_MAP[upper.toLowerCase()];
  return result || '未知';
}

/** 获取车型对应的品牌信息对象（含品牌和车型） */
export function getBrandInfo(model: string | null): { brand: string; model: string } | null {
  if (!model) return null;
  const brand = getBrand(model);
  return { brand, model };
}

/** 按品牌归并的车辆信息列表（合并自编号全称和车型） */
export function getBrandGroup(model: string | null) {
  if (!model) return [];
  const brand = getBrand(model);
  const group = ensureCache()[brand.toUpperCase()] || [];
  return group.sort((a, b) => a.model.localeCompare(b.model));
}

/** 获取品牌选项列表（不区分大小写） */
export function getBrandOptions() {
  const set = new Set(Object.keys(ensureCache()).map(k => k.toLowerCase()));
  return Array.from(set).sort();
}

/** 根据车型列表返回品牌分布对象 */
export function getBrandDistribution(models: string[]): Record<string, number> {
  const dist: Record<string, number> = Object.create(null);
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

