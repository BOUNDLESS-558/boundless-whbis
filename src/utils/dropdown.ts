// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// dropdown.ts — 就地下拉全局互斥唯一仲裁器
//   - 全站只有一个 activeId：点开任一下拉会关闭其它下拉（捕获阶段 pointerdown 判点击是否在 active 下拉内）
//   - attachDropdown(vm, stateKey, prefix) 给 Vue 组件包一层 open/close/toggle/dispose API
//   - 用 vm.$el 作根节点 containment 判断，避免浮窗毛玻璃包含块把事件锁在内部
// 自增序号，保证每个下拉实例 id 唯一
let seq = 0;
// 已注册的下拉实例集合
const entries = /* @__PURE__ */ new Set();
// 当前处于展开态的下拉 id（空串表示全站无下拉展开）
let activeId = "";
// 是否已挂载 document 级监听，避免重复绑定
let listening = false;
// 把当前 activeId 广播给所有已注册实例
function notify() {
  // 逐个回调实例的 onChange
  entries.forEach((s) => {
    // 单个实例抛错不影响其它实例
    try {
      // 通知其实例当前谁是 active
      s.onChange(activeId);
    } catch (e) {
      // 忽略单个实例的异常
    }
  });
}
// 把 Vue 实例 / DOM 元素归一为可做 contains 判断的 DOM 节点
function toDom(v) {
  // 空值直接返回 null
  if (!v)
    // 无可判定节点
    return null;
  // Vue 实例取 $el，DOM 元素直接用
  const n = v.$el || v;
  // 只有具备 contains 方法才是有效 DOM 节点
  return n && typeof n.contains === "function" ? n : null;
}
// 捕获阶段监听 pointerdown：点在 active 下拉之外则收起
function onDocPointerDown(e) {
  // 当前没有展开的下拉，无需处理
  if (!activeId)
    // 直接返回
    return;
  // 点击是否落在 active 下拉的根节点内部
  let inside = false;
  // 遍历实例找到 active 那个并做包含判断
  entries.forEach((s) => {
    // 跳过非 active 实例，或已确认在内部的情况
    if (s.id !== activeId || inside)
      // 无需继续判断
      return;
    // 该实例的根 DOM
    const root = toDom(s.getRoot && s.getRoot());
    // 命中包含关系
    if (root && root.contains(e.target))
      // 标记点击在内部，不应收起
      inside = true;
  });
  // 点击落在外部：收起当前下拉
  if (!inside)
    // 释放 active 下拉
    releaseDropdown(activeId);
}
// 挂载 document 级监听（仅 H5，非浏览器环境跳过）
function listen() {
  // 已挂载或非浏览器环境直接返回
  if (listening || typeof document === "undefined")
    // 无需挂载
    return;
  // 捕获阶段监听，先于元素自身事件，保证能及时收起
  document.addEventListener("pointerdown", onDocPointerDown, true);
  // 标记已挂载
  listening = true;
}
// 卸载 document 级监听（无展开下拉时及时释放）
function unlisten() {
  // 未挂载或非浏览器环境无需卸载
  if (!listening || typeof document === "undefined")
    // 直接返回
    return;
  // 移除监听，避免常驻开销
  document.removeEventListener("pointerdown", onDocPointerDown, true);
  // 标记已卸载
  listening = false;
}
// 认领展开权：新下拉展开会挤掉旧下拉
function claimDropdown(id) {
  // 切换全局唯一 activeId
  activeId = id;
  // 广播状态，让其它下拉自行收起
  notify();
  // 确保 document 监听已挂载
  listen();
}
// 释放展开权：仅当释放者就是 active 时才生效
function releaseDropdown(id) {
  // 非当前 active 释放无效，避免误收别人
  if (activeId !== id)
    // 直接返回
    return;
  // 清空 activeId
  activeId = "";
  // 广播收起
  notify();
  // 卸载 document 监听
  unlisten();
}
// 强制收起所有下拉（如路由切换、弹层打开时）
function closeAllDropdowns() {
  // 存在展开下拉时才广播
  if (activeId) {
    // 清空 activeId
    activeId = "";
    // 通知所有实例收起
    notify();
  }
  // 无论是否有展开都卸载监听
  unlisten();
}
// 注册一个下拉实例，返回其操作句柄
function registerDropdown(prefix, onChange, getRoot) {
  // 生成唯一 id：前缀 + 自增序号
  const id = `${prefix}-${++seq}`;
  // 实例登记表项
  const s = {
    // 实例唯一标识
    id,
    // 状态变更回调（非函数时给空实现，避免调用崩溃）
    onChange: typeof onChange === "function" ? onChange : () => {
    },
    // 根节点提供者，用于 containment 判断
    getRoot
  };
  // 加入实例集合
  entries.add(s);
  // 已有其它下拉展开时，立即通知本实例初始态（通常是收起）
  if (activeId && activeId !== id)
    // 同步当前 activeId
    s.onChange(activeId);
  // 返回操作句柄
  return {
    // 实例 id
    id,
    // 认领展开权
    claim: () => claimDropdown(id),
    // 释放展开权
    release: () => releaseDropdown(id),
    // 注销实例
    dispose: () => {
      // 从集合移除
      entries.delete(s);
      // 释放可能持有的展开权
      releaseDropdown(id);
    }
  };
}
// 给 Vue 组件挂载下拉能力：自动维护组件上的布尔状态
function attachDropdown(vm, stateKey, prefix) {
  // 自身 id 稍后回填（注册回调创建时还拿不到）
  let selfId = "";
  // 注册实例：被其它下拉抢占时把自身状态置 false
  const dd = registerDropdown(prefix, (id) => {
    // 自身处于展开且 active 换成了别人 → 收起自己
    if (vm[stateKey] && id !== selfId)
      // 收起组件内的下拉状态
      vm[stateKey] = false;
  }, () => vm.$el);
  // 回填自身 id，供回调判断「是不是自己被抢」
  selfId = dd.id;
  // 对外的操作 API
  const api = {
    // 实例 id
    id: dd.id,
    // 展开下拉
    open() {
      // 同步组件状态
      vm[stateKey] = true;
      // 抢占全局展开权，挤掉其它下拉
      dd.claim();
    },
    // 收起下拉
    close() {
      // 同步组件状态
      vm[stateKey] = false;
      // 释放全局展开权
      dd.release();
    },
    // 切换展开 / 收起
    toggle() {
      // 当前展开则收起
      if (vm[stateKey])
        // 收起
        api.close();
      else
        // 展开
        api.open();
    },
    // 注销（组件卸载时调用）
    dispose() {
      // 释放实例占用的全局状态
      dd.dispose();
      // 清掉组件上的挂载标记
      if (vm._dd === api)
        // 解除引用，避免内存泄漏
        vm._dd = null;
    }
  };
  // 挂到组件上，便于卸载时取用
  vm._dd = api;
  // 返回操作 API
  return api;
}
// 对外导出下拉仲裁 API
export {
  // 给 Vue 组件挂载下拉能力
  attachDropdown,
  // 认领展开权
  claimDropdown,
  // 强制收起全部下拉
  closeAllDropdowns,
  // 注册下拉实例
  registerDropdown,
  // 释放展开权
  releaseDropdown
};
