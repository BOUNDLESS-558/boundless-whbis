// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// panelPos.ts — 浮动面板位置持久化 + 拖拽绑定 + 侧边栏折叠状态
// ─────────────────────────────────────────────────────────────
const STORE_PREFIX = "whbis:panel-pos:v1:";
// 数值钳制到 [lo, hi]
function clamp(v, lo, hi) {
  if (hi < lo)
    hi = lo;
  return Math.min(Math.max(v, lo), hi);
}
// 读取面板位置 { x, y }，非法/缺失返回 null
function readPanelPos(key) {
  if (!key)
    return null;
  let v;
  try {
    v = uni.getStorageSync(STORE_PREFIX + key);
  } catch (e) {
    return null;
  }
  if (!v)
    return null;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch (e) {
      return null;
    }
  }
  if (!v || typeof v !== "object")
    return null;
  const x = Number(v.x);
  const y = Number(v.y);
  if (!isFinite(x) || !isFinite(y))
    return null;
  return { x, y };
}
// 写入面板位置（坐标取整后存储）
function writePanelPos(key, pos) {
  if (!key || !pos)
    return;
  try {
    uni.setStorageSync(STORE_PREFIX + key, { x: Math.round(pos.x), y: Math.round(pos.y) });
  } catch (e) {
  }
}
// 清除面板位置存储
function clearPanelPos(key) {
  if (!key)
    return;
  try {
    uni.removeStorageSync(STORE_PREFIX + key);
  } catch (e) {
  }
}
// 读取侧边栏折叠状态
const SIDE_FOLD_KEY = "whbis:side-fold";
function readSideFold() {
  try {
    const v = uni.getStorageSync(SIDE_FOLD_KEY);
    return v === "1" || v === 1 || v === true || v && v.data === "1";
  } catch (e) {
    return false;
  }
}
// 保存侧边栏折叠状态（折叠时存 "1"，展开时删除）
function saveSideFold(collapsed) {
  try {
    if (collapsed)
      uni.setStorageSync(SIDE_FOLD_KEY, "1");
    else
      uni.removeStorageSync(SIDE_FOLD_KEY);
  } catch (e) {
  }
}
// 面板位置钳制到视口内（含面板尺寸与边距），防止拖出可视区
function clampPanelPos(pos, w, h, pad = 6) {
  if (!pos)
    return null;
  const vw = typeof window !== "undefined" && window.innerWidth || 375;
  const vh = typeof window !== "undefined" && window.innerHeight || 667;
  const ww = Number(w) > 0 ? Number(w) : 320;
  const hh = Number(h) > 0 ? Number(h) : 360;
  return {
    x: clamp(Number(pos.x) || 0, pad, Math.max(pad, vw - ww - pad)),
    y: clamp(Number(pos.y) || 0, pad, Math.max(pad, vh - hh - pad))
  };
}
// 绑定浮动面板拖拽（鼠标+触摸），移动端整条标题栏点击=折叠不拖动；返回清理函数
function bindFloatDrag(handle, panel, onDrag) {
  if (!handle || !panel || typeof document === "undefined")
    return () => {
    };
  let d = null;
  const pt = (e) => e.touches && e.touches[0] ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : { x: e.clientX, y: e.clientY };
  const down = (e) => {
    // 移动端为整页/抽屉布局，整条标题栏都可点（点击=折叠），拖动没有意义；
    // 忽略以免写脏位置、破坏全页样式（与 FloatWin 的移动端策略一致）
    if (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 720px)").matches) return;
    if (e.target && e.target.closest && e.target.closest(".fd-nodrag"))
      return;
    const p = pt(e);
    const r = panel.getBoundingClientRect();
    d = { ox: p.x - r.left, oy: p.y - r.top, x0: p.x, y0: p.y, w: r.width, h: r.height, moved: false, last: null };
    if (e.type === "mousedown") {
      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
    }
  };
  const move = (e) => {
    if (!d)
      return;
    if (e.cancelable)
      e.preventDefault();
    const p = pt(e);
    if (!d.moved && Math.abs(p.x - d.x0) + Math.abs(p.y - d.y0) < 3)
      return;
    d.moved = true;
    d.last = clampPanelPos({ x: p.x - d.ox, y: p.y - d.oy }, d.w, d.h);
    onDrag(d.last, "move");
  };
  const up = () => {
    const moved = d && d.moved;
    if (d && d.moved && d.last)
      onDrag(d.last, "end");
    d = null;
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", up);
    // 整条标题栏可拖后，松手那一下浏览器仍会派发 click 到标题栏（fold），
    // 这里补一次捕获阶段的 click 拦截，避免"拖完顺手把面板折叠了"
    if (moved && typeof document !== "undefined") {
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      document.addEventListener("click", swallow, true);
      setTimeout(() => document.removeEventListener("click", swallow, true), 0);
    }
  };
  handle.addEventListener("mousedown", down);
  handle.addEventListener("touchstart", down, { passive: true });
  handle.addEventListener("touchmove", move, { passive: false });
  handle.addEventListener("touchend", up);
  handle.addEventListener("touchcancel", up);
  return () => {
    handle.removeEventListener("mousedown", down);
    handle.removeEventListener("touchstart", down);
    handle.removeEventListener("touchmove", move);
    handle.removeEventListener("touchend", up);
    handle.removeEventListener("touchcancel", up);
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", up);
  };
}
export {
  bindFloatDrag,
  clampPanelPos,
  clearPanelPos,
  readPanelPos,
  readSideFold,
  saveSideFold,
  writePanelPos
};
