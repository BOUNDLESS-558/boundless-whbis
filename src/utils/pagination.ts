// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// pagination.ts — 分页工具（页大小持久化 + 页码列表生成 + 钳制）
// ─────────────────────────────────────────────────────────────
const PAGE_SIZE_OPTS = [10, 20, 50, 100];
const PAGE_SIZE_KEY = "whbis:page-size";
// 读取页大小（storage），非法值回退 20
function getPageSize() {
  try {
    const n = Number(uni.getStorageSync(PAGE_SIZE_KEY));
    if (PAGE_SIZE_OPTS.includes(n))
      return n;
  } catch (e) {
  }
  return 20;
}
// 设置页大小（仅允许 10/20/50/100），返回实际生效值
function setPageSize(n) {
  const v = PAGE_SIZE_OPTS.includes(Number(n)) ? Number(n) : 20;
  try {
    uni.setStorageSync(PAGE_SIZE_KEY, v);
  } catch (e) {
  }
  return v;
}
// 总页数（至少 1）
function pageCount(total, size) {
  return Math.max(1, Math.ceil(Math.max(0, Number(total) || 0) / Math.max(1, Number(size) || 20)));
}
// 分页器页码列表：≤7 页全显，否则首尾+当前前后各1+省略号
function pageList(count, current) {
  const n = Math.max(1, Number(count) || 1);
  const cur = Math.max(1, Number(current) || 1);
  if (n <= 7)
    return Array.from({ length: n }, (_, i) => i + 1);
  const out = [1];
  const from = Math.max(2, cur - 1);
  const to = Math.min(n - 1, cur + 1);
  if (from > 2)
    out.push("\u2026");
  for (let i = from; i <= to; i++)
    out.push(i);
  if (to < n - 1)
    out.push("\u2026");
  out.push(n);
  return out;
}
// 钳制页码到有效范围 [1, n]
function clampPage(page, count) {
  const n = Math.max(1, Number(count) || 1);
  return Math.min(Math.max(1, Number(page) || 1), n);
}
var stdin_default = { PAGE_SIZE_OPTS, getPageSize, setPageSize, pageCount, pageList, clampPage };
export {
  PAGE_SIZE_OPTS,
  clampPage,
  stdin_default as default,
  getPageSize,
  pageCount,
  pageList,
  setPageSize
};
