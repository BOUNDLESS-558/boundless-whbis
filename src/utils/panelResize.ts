// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// panelResize.ts — 可拖拽调整面板尺寸（storage 持久化 + resize grip + 双击重置）
// ─────────────────────────────────────────────────────────────
const STORE_PREFIX = "whbis:panel-size:v1:";
// 数值钳制到 [lo, hi]
function clamp(v, lo, hi) {
  if (hi < lo)
    hi = lo;
  return Math.min(Math.max(v, lo), hi);
}
// 是否窄屏（≤720px），窄屏禁用拖拽与存储恢复
function isNarrow() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 720px)").matches;
}
// 读取存储的面板尺寸 { w, h }，非法/缺失返回 null
function readSize(key) {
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
  return v && typeof v === "object" ? v : null;
}
// 存储面板尺寸
function writeSize(key, size) {
  try {
    uni.setStorageSync(STORE_PREFIX + key, size);
  } catch (e) {
  }
}
// 清除存储的面板尺寸
function clearSize(key) {
  try {
    uni.removeStorageSync(STORE_PREFIX + key);
  } catch (e) {
  }
}
// 创建拖拽 grip 元素（right/left/bottom/corner 四种样式），title 提示双击恢复默认
function makeGrip(edge) {
  const g = document.createElement("div");
  g.className = "rs-grip rs-" + edge;
  const s = g.style;
  s.position = "absolute";
  s.zIndex = "40";
  s.touchAction = "none";
  s.userSelect = "none";
  s.webkitUserSelect = "none";
  if (edge === "right" || edge === "left") {
    s.top = "0";
    s.height = "100%";
    s.width = "9px";
    s.cursor = "ew-resize";
    if (edge === "right")
      s.right = "0";
    else
      s.left = "0";
    s.background = "transparent";
  } else if (edge === "bottom") {
    s.left = "0";
    s.width = "100%";
    s.height = "9px";
    s.cursor = "ns-resize";
    s.bottom = "0";
    s.background = "transparent";
  } else {
    s.right = "0";
    s.bottom = "0";
    s.width = "18px";
    s.height = "18px";
    s.cursor = "nwse-resize";
    s.background = "linear-gradient(135deg, transparent 50%, rgba(103, 232, 249, 0.5) 50%)";
    s.borderBottomRightRadius = "8px";
  }
  g.title = "\u62D6\u52A8\u6539\u53D8\u5927\u5C0F \xB7 \u53CC\u51FB\u6062\u590D\u9ED8\u8BA4";
  return g;
}
// 为元素附加可拖拽调整尺寸能力（grip + pointer 事件 + rAF 节流 + 存储持久化）
//   返回 { destroy, reset, refit }，窄屏或无 key 时返回 noop
function createResizable(el, opts = {}) {
  const noop = { destroy() {
  }, reset() {
  } };
  if (!el || typeof document === "undefined")
    return noop;
  const key = opts.key;
  if (!key)
    return noop;
  const axis = opts.axis || "both";
  const edge = opts.edge || "corner";
  const minW = opts.minW || 240;
  const maxW = opts.maxW || 2e3;
  const minH = opts.minH || 120;
  const maxH = opts.maxH || 2e3;
  const heightProp = opts.heightProp || "height";
  const onResize = typeof opts.onResize === "function" ? opts.onResize : null;
  const rw = axis === "x" || axis === "both";
  const rh = axis === "y" || axis === "both";
  const clip = opts.clip !== false;
  function ensureClip() {
    if (clip && rh && heightProp === "height")
      el.style.overflow = "auto";
  }
  function refit() {
    if (clip || !rh || heightProp !== "height")
      return;
    if (!el.style.height)
      return;
    const cur = el.getBoundingClientRect().height;
    const prev = el.style.height;
    el.style.height = "";
    const border = Math.max(0, el.offsetHeight - el.clientHeight);
    const need = el.scrollHeight + border + 1;
    el.style.height = prev;
    if (need > cur + 1) {
      el.style.height = Math.round(clamp(need, minH, maxH)) + "px";
    }
  }
  function applyStored() {
    if (isNarrow())
      return;
    const s = readSize(key);
    if (!s)
      return;
    if (rw && s.w)
      el.style.width = Math.round(clamp(s.w, minW, maxW)) + "px";
    if (rh && s.h)
      el.style[heightProp] = Math.round(clamp(s.h, minH, maxH)) + "px";
    ensureClip();
    refit();
  }
  applyStored();
  if (onResize)
    onResize();
  const grip = makeGrip(edge);
  el.appendChild(grip);
  let drag = null;
  let raf = 0;
  function start(e) {
    if (isNarrow())
      return;
    e.preventDefault();
    e.stopPropagation();
    const r = el.getBoundingClientRect();
    drag = { x0: e.clientX, y0: e.clientY, w: r.width, h: r.height };
    if (edge !== "corner")
      grip.style.background = "rgba(103, 232, 249, 0.28)";
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
  }
  function move(e) {
    if (!drag)
      return;
    const dx = e.clientX - drag.x0;
    const dy = e.clientY - drag.y0;
    if (raf)
      return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!drag)
        return;
      const vw = typeof window !== "undefined" && window.innerWidth || 1280;
      const vh = typeof window !== "undefined" && window.innerHeight || 800;
      if (rw) {
        const raw = edge === "left" ? drag.w - dx : drag.w + dx;
        el.style.width = Math.round(clamp(raw, minW, Math.min(maxW, vw - 16))) + "px";
      }
      if (rh) {
        const raw = drag.h + dy;
        el.style[heightProp] = Math.round(clamp(raw, minH, Math.min(maxH, vh - 16))) + "px";
        ensureClip();
        refit();
      }
      if (onResize)
        onResize();
    });
  }
  function end() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (edge !== "corner")
      grip.style.background = "transparent";
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", end);
    document.removeEventListener("pointercancel", end);
    drag = null;
    const r = el.getBoundingClientRect();
    const size = {};
    if (rw)
      size.w = Math.round(r.width);
    if (rh)
      size.h = Math.round(r.height);
    writeSize(key, size);
  }
  function reset() {
    clearSize(key);
    el.style.width = "";
    el.style[heightProp] = "";
    if (heightProp === "height")
      el.style.overflow = "";
    if (onResize)
      onResize();
  }
  function dbl(e) {
    e.preventDefault();
    e.stopPropagation();
    reset();
  }
  grip.addEventListener("pointerdown", start);
  grip.addEventListener("dblclick", dbl);
  function destroy() {
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", end);
    document.removeEventListener("pointercancel", end);
    if (raf)
      cancelAnimationFrame(raf);
    if (grip.parentNode)
      grip.parentNode.removeChild(grip);
  }
  return { destroy, reset, refit };
}
export {
  createResizable
};
