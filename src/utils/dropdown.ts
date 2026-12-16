// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// dropdown.ts — 就地下拉全局互斥唯一仲裁器
//   - 全站只有一个 activeId：点开任一下拉会关闭其它下拉（捕获阶段 pointerdown 判点击是否在 active 下拉内）
//   - attachDropdown(vm, stateKey, prefix) 给 Vue 组件包一层 open/close/toggle/dispose API
//   - 用 vm.$el 作根节点 containment 判断，避免浮窗毛玻璃包含块把事件锁在内部
let seq = 0;
const entries = /* @__PURE__ */ new Set();
let activeId = "";
let listening = false;
function notify() {
  entries.forEach((s) => {
    try {
      s.onChange(activeId);
    } catch (e) {
    }
  });
}
function toDom(v) {
  if (!v)
    return null;
  const n = v.$el || v;
  return n && typeof n.contains === "function" ? n : null;
}
function onDocPointerDown(e) {
  if (!activeId)
    return;
  let inside = false;
  entries.forEach((s) => {
    if (s.id !== activeId || inside)
      return;
    const root = toDom(s.getRoot && s.getRoot());
    if (root && root.contains(e.target))
      inside = true;
  });
  if (!inside)
    releaseDropdown(activeId);
}
function listen() {
  if (listening || typeof document === "undefined")
    return;
  document.addEventListener("pointerdown", onDocPointerDown, true);
  listening = true;
}
function unlisten() {
  if (!listening || typeof document === "undefined")
    return;
  document.removeEventListener("pointerdown", onDocPointerDown, true);
  listening = false;
}
function claimDropdown(id) {
  activeId = id;
  notify();
  listen();
}
function releaseDropdown(id) {
  if (activeId !== id)
    return;
  activeId = "";
  notify();
  unlisten();
}
function closeAllDropdowns() {
  if (activeId) {
    activeId = "";
    notify();
  }
  unlisten();
}
function registerDropdown(prefix, onChange, getRoot) {
  const id = `${prefix}-${++seq}`;
  const s = {
    id,
    onChange: typeof onChange === "function" ? onChange : () => {
    },
    getRoot
  };
  entries.add(s);
  if (activeId && activeId !== id)
    s.onChange(activeId);
  return {
    id,
    claim: () => claimDropdown(id),
    release: () => releaseDropdown(id),
    dispose: () => {
      entries.delete(s);
      releaseDropdown(id);
    }
  };
}
function attachDropdown(vm, stateKey, prefix) {
  let selfId = "";
  const dd = registerDropdown(prefix, (id) => {
    if (vm[stateKey] && id !== selfId)
      vm[stateKey] = false;
  }, () => vm.$el);
  selfId = dd.id;
  const api = {
    id: dd.id,
    open() {
      vm[stateKey] = true;
      dd.claim();
    },
    close() {
      vm[stateKey] = false;
      dd.release();
    },
    toggle() {
      if (vm[stateKey])
        api.close();
      else
        api.open();
    },
    dispose() {
      dd.dispose();
      if (vm._dd === api)
        vm._dd = null;
    }
  };
  vm._dd = api;
  return api;
}
export {
  attachDropdown,
  claimDropdown,
  closeAllDropdowns,
  registerDropdown,
  releaseDropdown
};
