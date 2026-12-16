// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// pagination.ts — 分页工具（页大小持久化 + 页码列表生成 + 钳制）
// ─────────────────────────────────────────────────────────────
// 允许选择的页大小档位（设置面板与分页器共用）
const PAGE_SIZE_OPTS = [10, 20, 50, 100];
// 页大小持久化键：全站共用一份，避免各列表各存一份
const PAGE_SIZE_KEY = "whbis:page-size";
// 读取页大小（storage），非法值回退 20
function getPageSize() {
  // storage 读取可能抛异常（隐私模式 / 配额满），需兜底
  try {
    // 转数字后判断是否在允许档位内
    const n = Number(uni.getStorageSync(PAGE_SIZE_KEY));
    // 命中白名单档位则直接返回
    if (PAGE_SIZE_OPTS.includes(n))
      // 返回持久化的页大小
      return n;
  } catch (e) {
    // 读取失败按默认值处理，不向上抛错
  }
  // 默认每页 20 条
  return 20;
}
// 设置页大小（仅允许 10/20/50/100），返回实际生效值
function setPageSize(n) {
  // 非白名单值一律归一为 20，防止写脏数据
  const v = PAGE_SIZE_OPTS.includes(Number(n)) ? Number(n) : 20;
  // 写入 storage 失败不影响本次返回
  try {
    // 持久化页大小
    uni.setStorageSync(PAGE_SIZE_KEY, v);
  } catch (e) {
    // 写入异常静默处理
  }
  // 返回真正生效的页大小
  return v;
}
// 总页数（至少 1）
function pageCount(total, size) {
  // 总条数与页大小都做下限保护，避免除零与负数页
  return Math.max(1, Math.ceil(Math.max(0, Number(total) || 0) / Math.max(1, Number(size) || 20)));
}
// 分页器页码列表：≤7 页全显，否则首尾+当前前后各1+省略号
function pageList(count, current) {
  // 归一总页数（至少 1 页）
  const n = Math.max(1, Number(count) || 1);
  // 归一当前页（至少第 1 页）
  const cur = Math.max(1, Number(current) || 1);
  // 页数较少时全部平铺，无需省略号
  if (n <= 7)
    // 生成 1..n 的连续页码数组
    return Array.from({ length: n }, (_, i) => i + 1);
  // 页数较多：首尾固定，中间只保留当前页附近
  const out = [1];
  // 中间区段左边界：不早于第 2 页
  const from = Math.max(2, cur - 1);
  // 中间区段右边界：不晚于倒数第 2 页
  const to = Math.min(n - 1, cur + 1);
  // 左侧有断裂时插入省略号占位
  if (from > 2)
    // 用省略号表示中间被折叠的页码
    out.push("\u2026");
  // 追加当前页附近的连续页码
  for (let i = from; i <= to; i++)
    // 逐页写入
    out.push(i);
  // 右侧有断裂时插入省略号占位
  if (to < n - 1)
    // 用省略号表示末尾被折叠的页码
    out.push("\u2026");
  // 末页始终可见
  out.push(n);
  // 返回页码序列（数字与省略号混排）
  return out;
}
// 钳制页码到有效范围 [1, n]
function clampPage(page, count) {
  // 总页数下限保护
  const n = Math.max(1, Number(count) || 1);
  // 把页码夹在 1 与总页数之间
  return Math.min(Math.max(1, Number(page) || 1), n);
}
// 默认导出聚合对象，便于整体引用
var stdin_default = { PAGE_SIZE_OPTS, getPageSize, setPageSize, pageCount, pageList, clampPage };
// 对外暴露全部常量与函数
export {
  // 页大小可选档位
  PAGE_SIZE_OPTS,
  // 页码钳制
  clampPage,
  // 默认导出聚合对象
  stdin_default as default,
  // 读取页大小
  getPageSize,
  // 计算总页数
  pageCount,
  // 生成页码列表
  pageList,
  // 设置页大小
  setPageSize
};
