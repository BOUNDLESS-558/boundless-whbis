// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// panelResize.ts — 可拖拽调整面板尺寸（storage 持久化 + resize grip + 双击重置）
// ─────────────────────────────────────────────────────────────
// 面板尺寸存储键前缀（v1 版本化）
const STORE_PREFIX = "whbis:panel-size:v1:";
// 数值钳制到 [lo, hi]
function clamp(v, lo, hi) {
  // 上下界倒挂时以下界为准
  if (hi < lo)
    // 修正上界
    hi = lo;
  // 先抬到下限再压到上限
  return Math.min(Math.max(v, lo), hi);
}
// 是否窄屏（≤720px），窄屏禁用拖拽与存储恢复
function isNarrow() {
  // 非浏览器环境或旧环境无 matchMedia 时视为非窄屏
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 720px)").matches;
}
// 读取存储的面板尺寸 { w, h }，非法/缺失返回 null
function readSize(key) {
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
  // 空值视为从未调整过
  if (!v)
    // 返回 null 走默认尺寸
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
  // 只有对象形态才有效
  return v && typeof v === "object" ? v : null;
}
// 存储面板尺寸
function writeSize(key, size) {
  // 写入失败（配额 / 隐私模式）不影响交互
  try {
    // 持久化尺寸对象
    uni.setStorageSync(STORE_PREFIX + key, size);
  } catch (e) {
    // 静默忽略写入异常
  }
}
// 清除存储的面板尺寸
function clearSize(key) {
  // 删除失败不影响交互
  try {
    // 移除该面板的尺寸记录
    uni.removeStorageSync(STORE_PREFIX + key);
  } catch (e) {
    // 静默忽略删除异常
  }
}
// 创建拖拽 grip 元素（right/left/bottom/corner 四种样式），title 提示双击恢复默认
function makeGrip(edge) {
  // 创建 grip 容器
  const g = document.createElement("div");
  // 基础类 + 方位类，便于 CSS 定制
  g.className = "rs-grip rs-" + edge;
  // 内联样式句柄
  const s = g.style;
  // 绝对定位，贴合面板边缘
  s.position = "absolute";
  // 层级高于内容，保证可点到
  s.zIndex = "40";
  // 禁用触摸手势（滚动 / 缩放），避免与拖拽冲突
  s.touchAction = "none";
  // 禁止选中文本
  s.userSelect = "none";
  // WebKit 前缀的禁止选中
  s.webkitUserSelect = "none";
  // 左右侧边：整列竖条
  if (edge === "right" || edge === "left") {
    // 贴顶
    s.top = "0";
    // 占满高度
    s.height = "100%";
    // 宽度 9px 便于点中
    s.width = "9px";
    // 左右缩放光标
    s.cursor = "ew-resize";
    // 右侧贴右边缘
    if (edge === "right")
      // 定位到右边
      s.right = "0";
    else
      // 左侧贴左边缘
      s.left = "0";
    // 默认透明，拖拽时高亮
    s.background = "transparent";
  } else if (edge === "bottom") {
    // 底边：整行横条，贴左
    s.left = "0";
    // 占满宽度
    s.width = "100%";
    // 高度 9px
    s.height = "9px";
    // 上下缩放光标
    s.cursor = "ns-resize";
    // 贴底
    s.bottom = "0";
    // 默认透明
    s.background = "transparent";
  } else {
    // 右下角：18×18 三角提示块
    s.right = "0";
    // 贴底
    s.bottom = "0";
    // 宽 18px
    s.width = "18px";
    // 高 18px
    s.height = "18px";
    // 斜向缩放光标
    s.cursor = "nwse-resize";
    // 渐变画出一个右下角三角
    s.background = "linear-gradient(135deg, transparent 50%, rgba(103, 232, 249, 0.5) 50%)";
    // 右下圆角与面板轮廓呼应
    s.borderBottomRightRadius = "8px";
  }
  // 悬停提示操作方式
  g.title = "\u62D6\u52A8\u6539\u53D8\u5927\u5C0F \xB7 \u53CC\u51FB\u6062\u590D\u9ED8\u8BA4";
  // 返回 grip 元素
  return g;
}
// 为元素附加可拖拽调整尺寸能力（grip + pointer 事件 + rAF 节流 + 存储持久化）
//   返回 { destroy, reset, refit }，窄屏或无 key 时返回 noop
function createResizable(el, opts = {}) {
  // 空实现，供不可用场景直接返回
  const noop = { destroy() {
  }, reset() {
  } };
  // 非浏览器环境或元素缺失
  if (!el || typeof document === "undefined")
    // 返回空实现
    return noop;
  // 存储键（每个面板唯一）
  const key = opts.key;
  // 无键名无法持久化，直接降级
  if (!key)
    // 返回空实现
    return noop;
  // 可调整维度：x 仅宽 / y 仅高 / both 双向
  const axis = opts.axis || "both";
  // grip 方位：left / right / bottom / corner
  const edge = opts.edge || "corner";
  // 最小宽度
  const minW = opts.minW || 240;
  // 最大宽度
  const maxW = opts.maxW || 2e3;
  // 最小高度
  const minH = opts.minH || 120;
  // 最大高度
  const maxH = opts.maxH || 2e3;
  // 高度写入哪个样式属性（height / maxHeight）
  const heightProp = opts.heightProp || "height";
  // 尺寸变化回调（宿主用于重排）
  const onResize = typeof opts.onResize === "function" ? opts.onResize : null;
  // 是否允许改宽
  const rw = axis === "x" || axis === "both";
  // 是否允许改高
  const rh = axis === "y" || axis === "both";
  // 是否在改高后自动裁切滚动（默认开）
  const clip = opts.clip !== false;
  // 开启内容区滚动，避免内容溢出面板
  function ensureClip() {
    // 仅在「改高 + 用 height 属性 + 允许裁切」时生效
    if (clip && rh && heightProp === "height")
      // 内容超出时出现滚动条
      el.style.overflow = "auto";
  }
  // 自适应高度：内容变高时把面板撑到刚好容纳
  function refit() {
    // 裁切模式 / 不改高 / 非 height 属性时不处理
    if (clip || !rh || heightProp !== "height")
      // 无需自适应
      return;
    // 当前没有显式高度说明是自适应态
    if (!el.style.height)
      // 交给 CSS 自然撑开
      return;
    // 当前实际渲染高度
    const cur = el.getBoundingClientRect().height;
    // 记录原高度以便恢复
    const prev = el.style.height;
    // 临时清空高度，测量内容自然高度
    el.style.height = "";
    // 边框占用高度（offsetHeight 含边框，clientHeight 不含）
    const border = Math.max(0, el.offsetHeight - el.clientHeight);
    // 内容所需总高度（+1 防止亚像素截断）
    const need = el.scrollHeight + border + 1;
    // 恢复原高度
    el.style.height = prev;
    // 内容确实变高时才扩展
    if (need > cur + 1) {
      // 扩展到内容高度（受最大高度约束）
      el.style.height = Math.round(clamp(need, minH, maxH)) + "px";
    }
  }
  // 应用上次存储的尺寸
  function applyStored() {
    // 窄屏布局固定，忽略存储尺寸
    if (isNarrow())
      // 直接返回
      return;
    // 读取存储的尺寸
    const s = readSize(key);
    // 无记录则保持默认
    if (!s)
      // 直接返回
      return;
    // 恢复宽度
    if (rw && s.w)
      // 钳制后写回样式
      el.style.width = Math.round(clamp(s.w, minW, maxW)) + "px";
    // 恢复高度
    if (rh && s.h)
      // 钳制后写回对应样式属性
      el.style[heightProp] = Math.round(clamp(s.h, minH, maxH)) + "px";
    // 恢复滚动裁切
    ensureClip();
    // 按内容再自适应一次
    refit();
  }
  // 初始化时先恢复尺寸
  applyStored();
  // 尺寸就绪后通知宿主重排
  if (onResize)
    // 触发一次回调
    onResize();
  // 创建拖拽 grip
  const grip = makeGrip(edge);
  // 挂到面板内
  el.appendChild(grip);
  // 当前拖拽会话（未拖拽为 null）
  let drag = null;
  // requestAnimationFrame 句柄，用于节流
  let raf = 0;
  // 按下：记录起始尺寸并挂全局 pointer 监听
  function start(e) {
    // 窄屏禁用拖拽
    if (isNarrow())
      // 直接返回
      return;
    // 阻止默认行为（选中 / 拖拽图片）
    e.preventDefault();
    // 阻止冒泡，避免触发面板自身点击
    e.stopPropagation();
    // 面板当前包围盒
    const r = el.getBoundingClientRect();
    // 记录起始指针位置与尺寸
    drag = { x0: e.clientX, y0: e.clientY, w: r.width, h: r.height };
    // 侧边 / 底边 grip 拖拽时高亮
    if (edge !== "corner")
      // 半透明青色提示
      grip.style.background = "rgba(103, 232, 249, 0.28)";
    // 全局监听移动，保证指针移出 grip 仍能跟随
    document.addEventListener("pointermove", move);
    // 全局监听抬起
    document.addEventListener("pointerup", end);
    // 全局监听取消（系统手势中断）
    document.addEventListener("pointercancel", end);
  }
  // 移动：按位移计算新尺寸（rAF 节流）
  function move(e) {
    // 无拖拽会话
    if (!drag)
      // 直接返回
      return;
    // 横向位移
    const dx = e.clientX - drag.x0;
    // 纵向位移
    const dy = e.clientY - drag.y0;
    // 已有一帧待处理，跳过本次（合并高频事件）
    if (raf)
      // 直接返回
      return;
    // 下一帧统一处理
    raf = requestAnimationFrame(() => {
      // 清空句柄
      raf = 0;
      // 帧内拖拽已结束
      if (!drag)
        // 直接返回
        return;
      // 视口宽（回退 1280）
      const vw = typeof window !== "undefined" && window.innerWidth || 1280;
      // 视口高（回退 800）
      const vh = typeof window !== "undefined" && window.innerHeight || 800;
      // 允许改宽
      if (rw) {
        // 左侧 grip 反向计算宽度
        const raw = edge === "left" ? drag.w - dx : drag.w + dx;
        // 钳制到 [最小宽, 视口宽 - 边距]
        el.style.width = Math.round(clamp(raw, minW, Math.min(maxW, vw - 16))) + "px";
      }
      // 允许改高
      if (rh) {
        // 向下拖增大高度
        const raw = drag.h + dy;
        // 钳制到 [最小高, 视口高 - 边距]
        el.style[heightProp] = Math.round(clamp(raw, minH, Math.min(maxH, vh - 16))) + "px";
        // 维持滚动裁切
        ensureClip();
        // 按内容自适应
        refit();
      }
      // 通知宿主重排
      if (onResize)
        // 触发回调
        onResize();
    });
  }
  // 抬起：收尾、落盘尺寸
  function end() {
    // 取消未执行的帧回调
    if (raf) {
      // 取消动画帧
      cancelAnimationFrame(raf);
      // 清空句柄
      raf = 0;
    }
    // 恢复 grip 常态背景
    if (edge !== "corner")
      // 透明
      grip.style.background = "transparent";
    // 解绑全局移动监听
    document.removeEventListener("pointermove", move);
    // 解绑全局抬起监听
    document.removeEventListener("pointerup", end);
    // 解绑全局取消监听
    document.removeEventListener("pointercancel", end);
    // 清空会话
    drag = null;
    // 读取最终尺寸
    const r = el.getBoundingClientRect();
    // 待存储的尺寸对象
    const size = {};
    // 允许改宽则记录宽度
    if (rw)
      // 取整后记录
      size.w = Math.round(r.width);
    // 允许改高则记录高度
    if (rh)
      // 取整后记录
      size.h = Math.round(r.height);
    // 落盘尺寸
    writeSize(key, size);
  }
  // 重置为默认尺寸（清存储 + 清内联样式）
  function reset() {
    // 清掉持久化记录
    clearSize(key);
    // 清空宽度样式
    el.style.width = "";
    // 清空高度样式
    el.style[heightProp] = "";
    // 高度模式下同时清滚动裁切
    if (heightProp === "height")
      // 恢复默认 overflow
      el.style.overflow = "";
    // 通知宿主重排
    if (onResize)
      // 触发回调
      onResize();
  }
  // 双击 grip：恢复默认尺寸
  function dbl(e) {
    // 阻止默认双击行为
    e.preventDefault();
    // 阻止冒泡
    e.stopPropagation();
    // 执行重置
    reset();
  }
  // 绑定按下事件
  grip.addEventListener("pointerdown", start);
  // 绑定双击重置
  grip.addEventListener("dblclick", dbl);
  // 销毁：解绑监听并移除 grip
  function destroy() {
    // 解绑全局移动监听
    document.removeEventListener("pointermove", move);
    // 解绑全局抬起监听
    document.removeEventListener("pointerup", end);
    // 解绑全局取消监听
    document.removeEventListener("pointercancel", end);
    // 取消未执行的帧回调
    if (raf)
      // 取消动画帧
      cancelAnimationFrame(raf);
    // grip 已挂载则移除
    if (grip.parentNode)
      // 从 DOM 摘除
      grip.parentNode.removeChild(grip);
  }
  // 返回控制器
  return { destroy, reset, refit };
}
// 对外导出面板缩放能力
export {
  // 创建可缩放面板
  createResizable
};
