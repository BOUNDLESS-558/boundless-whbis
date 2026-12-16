// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// panelPos.ts — 浮动面板位置持久化 + 拖拽绑定 + 侧边栏折叠状态
// ─────────────────────────────────────────────────────────────
// 面板位置存储键前缀（v1 版本化，便于后续结构升级）
const STORE_PREFIX = "whbis:panel-pos:v1:";
// 数值钳制到 [lo, hi]
function clamp(v, lo, hi) {
  // 上下界倒挂时以下界为准，避免 NaN / 反向区间
  if (hi < lo)
    // 修正上界
    hi = lo;
  // 先抬到下限再压到上限
  return Math.min(Math.max(v, lo), hi);
}
// 读取面板位置 { x, y }，非法/缺失返回 null
function readPanelPos(key) {
  // 无键名无法定位存储项
  if (!key)
    // 直接返回 null
    return null;
  // 原始存储值
  let v;
  // storage 读取可能抛错
  try {
    // 按前缀 + 键名取值
    v = uni.getStorageSync(STORE_PREFIX + key);
  } catch (e) {
    // 读取失败视为无记录
    return null;
  }
  // 空值视为从未拖动过
  if (!v)
    // 返回 null 让调用方用默认位置
    return null;
  // 字符串形态需二次解析
  if (typeof v === "string") {
    // 解析失败说明数据损坏
    try {
      // 转成对象
      v = JSON.parse(v);
    } catch (e) {
      // 脏数据按无记录处理
      return null;
    }
  }
  // 非对象（数字 / 数组等）一律不认
  if (!v || typeof v !== "object")
    // 返回 null
    return null;
  // 归一横坐标
  const x = Number(v.x);
  // 归一纵坐标
  const y = Number(v.y);
  // 非有限数值（NaN / Infinity）视为非法
  if (!isFinite(x) || !isFinite(y))
    // 返回 null
    return null;
  // 返回合法坐标
  return { x, y };
}
// 写入面板位置（坐标取整后存储）
function writePanelPos(key, pos) {
  // 键名或坐标缺失则不写
  if (!key || !pos)
    // 直接返回
    return;
  // 写入失败（配额 / 隐私模式）不影响调用方
  try {
    // 取整存储，避免浮点噪声
    uni.setStorageSync(STORE_PREFIX + key, { x: Math.round(pos.x), y: Math.round(pos.y) });
  } catch (e) {
    // 静默忽略写入异常
  }
}
// 清除面板位置存储
function clearPanelPos(key) {
  // 无键名无需清理
  if (!key)
    // 直接返回
    return;
  // 删除失败不影响调用方
  try {
    // 移除该面板的位置记录
    uni.removeStorageSync(STORE_PREFIX + key);
  } catch (e) {
    // 静默忽略删除异常
  }
}
// 读取侧边栏折叠状态
const SIDE_FOLD_KEY = "whbis:side-fold";
// 读取侧边栏折叠状态（兼容 "1" / 1 / true 及 uni 包装后的 data 字段）
function readSideFold() {
  // storage 读取可能抛错
  try {
    // 取出折叠标记
    const v = uni.getStorageSync(SIDE_FOLD_KEY);
    // 兼容多种存法：字符串 "1"、数字 1、布尔 true、{ data: "1" }
    return v === "1" || v === 1 || v === true || v && v.data === "1";
  } catch (e) {
    // 读取失败按未折叠处理
    return false;
  }
}
// 保存侧边栏折叠状态（折叠时存 "1"，展开时删除）
function saveSideFold(collapsed) {
  // 写入 / 删除失败不影响调用方
  try {
    // 折叠：写入标记
    if (collapsed)
      // 存 "1" 表示已折叠
      uni.setStorageSync(SIDE_FOLD_KEY, "1");
    else
      // 展开：删除标记，保持存储干净
      uni.removeStorageSync(SIDE_FOLD_KEY);
  } catch (e) {
    // 静默忽略异常
  }
}
// 面板位置钳制到视口内（含面板尺寸与边距），防止拖出可视区
function clampPanelPos(pos, w, h, pad = 6) {
  // 无坐标则无钳制对象
  if (!pos)
    // 返回 null
    return null;
  // 视口宽（非浏览器环境回退 375）
  const vw = typeof window !== "undefined" && window.innerWidth || 375;
  // 视口高（非浏览器环境回退 667）
  const vh = typeof window !== "undefined" && window.innerHeight || 667;
  // 面板宽（非法值回退 320）
  const ww = Number(w) > 0 ? Number(w) : 320;
  // 面板高（非法值回退 360）
  const hh = Number(h) > 0 ? Number(h) : 360;
  // 分别钳制横纵坐标，保证整块面板留在视口内
  return {
    // 横向：左侧不小于 pad，右侧不越界
    x: clamp(Number(pos.x) || 0, pad, Math.max(pad, vw - ww - pad)),
    // 纵向：顶部不小于 pad，底部不越界
    y: clamp(Number(pos.y) || 0, pad, Math.max(pad, vh - hh - pad))
  };
}
// 绑定浮动面板拖拽（鼠标+触摸），移动端整条标题栏点击=折叠不拖动；返回清理函数
function bindFloatDrag(handle, panel, onDrag) {
  // 句柄 / 面板缺失或非浏览器环境：返回空清理函数
  if (!handle || !panel || typeof document === "undefined")
    // 无可绑定对象
    return () => {
    };
  // 当前拖拽会话状态（未拖拽时为 null）
  let d = null;
  // 从鼠标 / 触摸事件中取视口坐标
  const pt = (e) => e.touches && e.touches[0] ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : { x: e.clientX, y: e.clientY };
  // 按下：记录起始偏移与面板尺寸，进入拖拽会话
  const down = (e) => {
    // 移动端为整页/抽屉布局，整条标题栏都可点（点击=折叠），拖动没有意义；
    // 忽略以免写脏位置、破坏全页样式（与 FloatWin 的移动端策略一致）
    if (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 720px)").matches) return;
    // 面板内的按钮 / 输入区不参与拖动
    if (e.target && e.target.closest && e.target.closest(".fd-nodrag"))
      // 交给元素自身处理
      return;
    // 按下点视口坐标
    const p = pt(e);
    // 面板当前包围盒（含宽高，用于钳制）
    const r = panel.getBoundingClientRect();
    // 记录抓取偏移、起始点、尺寸与是否已移动
    d = { ox: p.x - r.left, oy: p.y - r.top, x0: p.x, y0: p.y, w: r.width, h: r.height, moved: false, last: null };
    // 鼠标按下时挂全局 move / up，保证拖出面板仍能跟随
    if (e.type === "mousedown") {
      // 监听鼠标移动
      document.addEventListener("mousemove", move);
      // 监听鼠标松开
      document.addEventListener("mouseup", up);
    }
  };
  // 移动：按抓取偏移计算新位置并回调
  const move = (e) => {
    // 无拖拽会话（未按下或已结束）
    if (!d)
      // 直接返回
      return;
    // 触摸移动需阻止页面滚动
    if (e.cancelable)
      // 阻止默认滚动行为
      e.preventDefault();
    // 当前指针视口坐标
    const p = pt(e);
    // 位移小于 3px 视为抖动，避免误判为拖动
    if (!d.moved && Math.abs(p.x - d.x0) + Math.abs(p.y - d.y0) < 3)
      // 未达到拖动阈值
      return;
    // 标记已真正开始拖动
    d.moved = true;
    // 计算并钳制到视口内的新位置
    d.last = clampPanelPos({ x: p.x - d.ox, y: p.y - d.oy }, d.w, d.h);
    // 通知宿主更新位置
    onDrag(d.last, "move");
  };
  // 松开：收尾回调、清会话、解绑全局监听
  const up = () => {
    // 记录本次是否真的拖动过
    const moved = d && d.moved;
    // 拖动过则把最终位置交给宿主落盘
    if (d && d.moved && d.last)
      // 结束事件，宿主在此写 localStorage
      onDrag(d.last, "end");
    // 清空会话
    d = null;
    // 解绑鼠标移动监听
    document.removeEventListener("mousemove", move);
    // 解绑鼠标松开监听
    document.removeEventListener("mouseup", up);
    // 整条标题栏可拖后，松手那一下浏览器仍会派发 click 到标题栏（fold），
    // 这里补一次捕获阶段的 click 拦截，避免"拖完顺手把面板折叠了"
    if (moved && typeof document !== "undefined") {
      // 吞掉紧随其后的 click
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      // 捕获阶段拦截，先于标题栏自身的点击处理
      document.addEventListener("click", swallow, true);
      // 下一轮宏任务立刻移除，只拦这一下
      setTimeout(() => document.removeEventListener("click", swallow, true), 0);
    }
  };
  // 绑定鼠标按下
  handle.addEventListener("mousedown", down);
  // 绑定触摸开始（passive 提升滚动性能，仅记录起点）
  handle.addEventListener("touchstart", down, { passive: true });
  // 绑定触摸移动（非 passive，因为需要 preventDefault）
  handle.addEventListener("touchmove", move, { passive: false });
  // 绑定触摸结束
  handle.addEventListener("touchend", up);
  // 绑定触摸取消（来电 / 手势中断）
  handle.addEventListener("touchcancel", up);
  // 返回清理函数，供组件卸载时解绑
  return () => {
    // 解绑鼠标按下
    handle.removeEventListener("mousedown", down);
    // 解绑触摸开始
    handle.removeEventListener("touchstart", down);
    // 解绑触摸移动
    handle.removeEventListener("touchmove", move);
    // 解绑触摸结束
    handle.removeEventListener("touchend", up);
    // 解绑触摸取消
    handle.removeEventListener("touchcancel", up);
    // 解绑全局鼠标移动
    document.removeEventListener("mousemove", move);
    // 解绑全局鼠标松开
    document.removeEventListener("mouseup", up);
  };
}
// 对外导出位置持久化与拖拽绑定 API
export {
  // 绑定拖拽
  bindFloatDrag,
  // 位置钳制
  clampPanelPos,
  // 清除位置
  clearPanelPos,
  // 读取位置
  readPanelPos,
  // 读取折叠态
  readSideFold,
  // 保存折叠态
  saveSideFold,
  // 写入位置
  writePanelPos
};
