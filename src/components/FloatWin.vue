<template>
  <!-- 地图上的通用悬浮窗：与车辆详情窗（.bus-sheet）同一套视觉与交互 ——
       标题栏是拖动手柄（触摸走模板事件、鼠标走原生监听），📌 固定/解锁位置、✕ 关闭由宿主决定；按钮统一 Emoji + 文字；
       不带遮罩 —— 窗口开着时地图照样能拖拽缩放 -->
  <view class="boundless-float-win" :class="{ 'boundless-dragging': dragging, 'boundless-pinned': pinned, 'boundless-ready': !!pos, 'boundless-fw-page': pageMode }" :style="winStyle" :id="domId">
    <view
      class="boundless-fw-head"
      :title="pinned ? '已固定，点 📌 解锁后可拖动' : '按住标题栏拖动窗口'"
      @touchstart.stop="down"
      @touchmove.stop.prevent="move"
      @touchend.stop="up"
      @touchcancel.stop="up"
    >
      <text class="boundless-fw-grip">⣿</text>
      <text class="boundless-fw-title">{{ title }}</text>
      <text class="boundless-fw-sub" v-if="sub">{{ sub }}</text>
      <view class="boundless-fw-actions">
        <!-- 宿主注入的窗口级动作（如实时线路的「站牌」/「走向图」切换），排在 📌 / ✕ 左侧 -->
        <slot name="actions" />
        <view
          class="boundless-fw-pin"
          :class="{ 'boundless-on': pinned }"
          @click.stop="togglePin"
          :title="pinned ? '取消固定（恢复原拖动）' : '固定位置（锁定拖动）'"
        >📌</view>
        <view class="boundless-fw-close" @click.stop="close" title="关闭">✕</view>
      </view>
    </view>
    <view class="boundless-fw-body">
      <slot />
    </view>
  </view>
</template>

<script>
import { createResizable, readPanelPos, writePanelPos, clampPanelPos } from "../utils/panel.ts"

// 夹在视口内的最小边距（px），免得拖远后窗口找不回来
const PAD = 6

export default {
  name: 'FloatWin',
  props: {
    title: { type: String, default: '' },
    // 标题栏右侧的弱化说明（如「共 29 站」）
    sub: { type: String, default: '' },
    // 窗宽（rpx）：由 uni.upx2px 换算，默认定位与限幅都要用同一个数值
    widthRpx: { type: Number, default: 900 },
    maxHeight: { type: String, default: '74vh' },
    // 缩放记忆键（仅 H5）：传入后出现拖拽手柄，可改尺寸并持久化；不传则尺寸固定
    resizeKey: { type: String, default: '' },
    // 缩放轴：'both'（右下角同时改宽+高，默认；拖动后尺寸固定，刷新内容不改变面板大小）/
    //         'x'（右边手柄只改宽、高度随内容）/ 'y'（底边手柄只改高、宽度固定）
    resizeAxis: { type: String, default: 'both' },
    // 手机端整页态：≤720px 时不做底部抽屉，而是铺满视口当独立页面（线路库 / 收藏 / 账号）。
    // PC 端无影响，仍按 winStyle 的浮窗口径渲染。
    pageMode: { type: Boolean, default: false },
  },
  emits: ['close'],
  // 初始化组件响应式数据：拖动位置、固定状态、唯一 DOM id 与手动缩放尺寸
  data() {
    return {
      // 拖动后的像素位置（null = 用 CSS 默认位置）。
      // y 为 null 表示仍靠 CSS 的 bottom 锚定：窗口内容异步变高时只会往上长，不会掉出屏幕下沿
      pos: null,
      dragging: false,
      // 固定：锁定当前位置（标题栏不再响应拖动），再点一次解锁
      pinned: false,
      // 原生监听要挂在具体 DOM 上，同屏可能有多扇窗，故给根节点一个唯一 id
      domId: 'fw-' + Math.random().toString(36).slice(2, 8),
      // 手动缩放后的像素尺寸（null = 用 props 默认）；winStyle 以此为准，避免位置拖动重渲染把宽度刷回
      rsW: null,
      rsH: null,
    }
  },
  computed: {
    // 位置记忆键：优先用 resizeKey（各面板稳定唯一），没传时退回标题
    posKey() {
      return this.resizeKey || this.title || ''
    },
    // 将 rpx 宽度按设备换算为像素宽度
    widthPx() {
      return Math.round(uni.upx2px(this.widthRpx))
    },
    // 根据拖动位置与缩放尺寸生成浮窗的内联样式
    winStyle() {
      const st = { width: (this.rsW || this.widthPx) + 'px' }
      // 已手动缩放高度时固定像素高度并取消最大高度限制
      if (this.rsH) {
        st.height = this.rsH + 'px'
        st.maxHeight = 'none'
      } else {
        st.maxHeight = this.maxHeight
      }
      // 已拖动过位置时应用绝对定位的 left 与 top 坐标
      if (this.pos) {
        st.left = this.pos.x + 'px'
        // 只有拖过之后才改成 top 锚定（拖之前一律贴底）
        if (this.pos.y != null) {
          st.top = this.pos.y + 'px'
          st.bottom = 'auto'
        }
      }
      return st
    },
  },
  // 挂载后绑定拖动与缩放，恢复记忆位置或居中，并监听视口尺寸变化
  mounted() {
    this.bindDrag()
    // 先挂缩放（会同步应用记忆尺寸到 el.style），再量默认位置，center() 才能量到实际宽度
    this.attachResize()
    // 有上次拖动过的位置就恢复（先过 clamp，换窗口大小也不会飘到屏幕外）；
    // 没有才居中。center() 里同样不能留 transform：根节点带 transform 会把内部
    // fixed 后代（线路库详情弹层 / 刷新下拉遮罩）的包含块锁进窗口里
    if (!this.restorePos()) this.center()
    if (typeof window !== 'undefined') window.addEventListener('resize', this.reclamp)
  },
  // 卸载前解绑拖动与缩放手柄，并移除视口尺寸变化监听
  beforeUnmount() {
    this.unbindDrag()
    // 存在缩放手柄时销毁它并清空引用
    if (this._resizer) { this._resizer.destroy(); this._resizer = null }
    if (typeof window !== 'undefined') window.removeEventListener('resize', this.reclamp)
  },
  methods: {
    // 指针坐标（客户端坐标系；鼠标与触摸事件都兼容）
    _point(e) {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e
      if (!t) return null
      const x = t.clientX != null ? t.clientX : t.x
      const y = t.clientY != null ? t.clientY : t.y
      if (x == null || y == null) return null
      return { x, y }
    },
    // 将横向坐标限制在视口范围内并保留边距
    clampX(x, w) {
      const vw = (typeof window !== 'undefined' && window.innerWidth) || 375
      return Math.min(Math.max(x, PAD), Math.max(PAD, vw - w - PAD))
    },
    // 将纵向坐标限制在视口范围内并保留边距
    clampY(y, h) {
      const vh = (typeof window !== 'undefined' && window.innerHeight) || 667
      return Math.min(Math.max(y, PAD), Math.max(PAD, vh - h - PAD))
    },
    // ✕ / 📌 点下去刚好是拖动起手那一下时不该生效
    close() {
      if (this._suppress) return
      this.$emit('close')
    },
    // 固定：锁定当前位置（标题栏不再响应拖动），再点一次解锁
    togglePin() {
      if (this._suppress) return
      this.pinned = !this.pinned
      uni.showToast({ title: this.pinned ? '已固定位置，点 📌 可解锁拖动' : '已解锁，可拖动', icon: 'none' })
    },
    // 开始拖动：记住指针相对窗口左上角的偏移，之后按绝对位置移动（窗口不会跳）
    down(e) {
      if (this.pinned) return
      // 手机端窗口改由 CSS 固定为底部抽屉 / 整页，拖动没有意义：直接忽略，
      // 否则 inline top/left 会被写入（CSS 靠 !important 盖住，但存储会留下脏位置）
      if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 720px)').matches) return
      // 按在右侧动作键上不算拖动起手，否则一点 ✕ 就顺手把窗推走了
      if (e.target && e.target.closest && e.target.closest('.boundless-fw-actions')) return
      if (e.type === 'mousedown' && Date.now() - (this._lastTouch || 0) < 700) return
      if (e.type === 'touchstart') this._lastTouch = Date.now()
      const rect = this._rootEl && this._rootEl.getBoundingClientRect
        ? this._rootEl.getBoundingClientRect()
        : null
      const p = this._point(e)
      if (!rect || !p) return
      this._drag = { ox: p.x - rect.left, oy: p.y - rect.top, w: rect.width, h: rect.height, x0: p.x, y0: p.y, moved: false }
      // 拖动后改走 top 锚定（用户放哪儿就是哪儿，不再被内容高度往下推）
      this.pos = { x: rect.left, y: rect.top }
      this.dragging = true
      // 鼠标拖动时指针很容易离开标题栏，监听挂到 document 上；触摸事件本身会重定向到起始元素
      if (e.type === 'mousedown' && typeof document !== 'undefined') {
        document.addEventListener('mousemove', this.move)
        document.addEventListener('mouseup', this.up)
      }
    },
    // 拖动过程中按指针位置更新浮窗坐标并收进视口
    move(e) {
      const d = this._drag
      if (!d || this.pinned) return
      if (e.cancelable) e.preventDefault()
      const p = this._point(e)
      if (!p) return
      if (!d.moved && Math.abs(p.x - d.x0) + Math.abs(p.y - d.y0) < 3) return
      d.moved = true
      this.pos = { x: this.clampX(p.x - d.ox, d.w), y: this.clampY(p.y - d.oy, d.h) }
    },
    // 拖动结束时清理拖动状态，落盘位置并抑制收尾点击
    up() {
      const d = this._drag
      this._drag = null
      this.dragging = false
      // 拖动收尾那一下的 click 不该按到 📌 / ✕
      if (d && d.moved) {
        this._suppress = true
        setTimeout(() => { this._suppress = false }, 120)
        // 真的移动过才落盘：默认居中 / 贴底态不写，免得把内容异步变高的窗口固化住
        if (this.pos && this.pos.y != null) writePanelPos(this.posKey, this.pos)
      }
      // 浏览器环境下移除 document 上的鼠标移动与抬起监听以结束拖动
      if (typeof document !== 'undefined') {
        document.removeEventListener('mousemove', this.move)
        document.removeEventListener('mouseup', this.up)
      }
    },
    // 原生绑定：uni-app H5 对 view 的 mouse 事件绑定不可靠，标题栏拖动直接用 DOM 监听
    bindDrag() {
      if (typeof document === 'undefined') return
      const el = document.getElementById(this.domId)
      const head = el && el.querySelector('.boundless-fw-head')
      if (!el || !head) return
      this._rootEl = el
      this._headEl = head
      head.style.touchAction = 'none'
      head.addEventListener('mousedown', this.down)
    },
    // 解绑标题栏拖动监听并清理相关 DOM 与拖动状态引用
    unbindDrag() {
      if (this._headEl) this._headEl.removeEventListener('mousedown', this.down)
      this._headEl = null
      this._rootEl = null
      this._drag = null
      // 浏览器环境下移除 document 上的鼠标移动与抬起监听
      if (typeof document !== 'undefined') {
        document.removeEventListener('mousemove', this.move)
        document.removeEventListener('mouseup', this.up)
      }
    },
    // 恢复上次拖动过的位置；返回是否成功（没记忆 / 取不到实体就交回 center 居中）
    restorePos() {
      const saved = readPanelPos(this.posKey)
      if (!saved || !this._rootEl || !this._rootEl.getBoundingClientRect) return false
      const r = this._rootEl.getBoundingClientRect()
      this.pos = clampPanelPos(saved, r.width, r.height)
      return true
    },
    // 首次打开：只水平居中（纵向仍由 CSS 贴底），高度交给内容自己长
    center() {
      if (this.pos) return
      const vw = (typeof window !== 'undefined' && window.innerWidth) || 375
      const r = this._rootEl && this._rootEl.getBoundingClientRect
        ? this._rootEl.getBoundingClientRect()
        : null
      // 量不到实体时按窗宽估算，不能让窗口因为定位算不出来而一直隐着
      const w = r ? r.width : Math.min(this.widthPx, vw - PAD * 2)
      this.pos = { x: this.clampX((vw - w) / 2, w), y: null }
    },
    // 视口尺寸变化后重新收进屏幕（贴底态只修横向）
    reclamp() {
      if (!this.pos || !this._rootEl) return
      const r = this._rootEl.getBoundingClientRect()
      this.pos = {
        x: this.clampX(this.pos.x, r.width),
        y: this.pos.y == null ? null : this.clampY(this.pos.y, r.height),
      }
    },
    // 挂缩放手柄（仅 H5、仅传了 resizeKey、且非窄屏）；createResizable 会先应用记忆尺寸
    // resizeAxis：'x' 只调宽（右边手柄，高度由内容 + maxHeight 定）／
    //             'y' 只调高（底边手柄，宽度固定）／'both' 宽高一起（右下角）
    attachResize() {
      if (!this.resizeKey || typeof document === 'undefined' || typeof window === 'undefined') return
      if (window.matchMedia && window.matchMedia('(max-width: 720px)').matches) return
      const el = this._rootEl || document.getElementById(this.domId)
      if (!el) return
      this._rootEl = el
      const axis = this.resizeAxis === 'x' ? 'x' : (this.resizeAxis === 'y' ? 'y' : 'both')
      const edge = axis === 'x' ? 'right' : (axis === 'y' ? 'bottom' : 'corner')
      this._resizer = createResizable(el, {
        key: this.resizeKey,
        axis,
        edge,
        heightProp: 'height',
        minW: 320,
        maxW: (window.innerWidth || 1280) - 40,
        minH: 160,
        maxH: (window.innerHeight || 800) - 40,
        onResize: () => this._syncResize(),
      })
    },
    // 把当前实际尺寸回写进 data，交给 winStyle 固定（否则下次因 pos 变化重渲染会用默认值把尺寸刷回去）
    // 只调宽（'x'）不写 rsH（高度继续由内容 + maxHeight 决定）；只调高（'y'）不写 rsW（宽度固定）
    _syncResize() {
      if (!this._rootEl) return
      const r = this._rootEl.getBoundingClientRect()
      if (this.resizeAxis !== 'y') this.rsW = Math.round(r.width)
      if (this.resizeAxis !== 'x') this.rsH = Math.round(r.height)
      this.reclamp()
    },
  },
}
</script>

<style scoped>
/* 默认贴底（横向由 JS 量完实体写 left），拖动后改用 left/top 绝对定位 */
.boundless-float-win {
  position: fixed;
  left: 50%;
  /* 让开底部快捷栏（--boundless-whbis-bar-h 由 LineMap.measureUi 实测写入 documentElement）。
     托盘是固定栏，浮窗贴底 32rpx 会被压住 / 盖住底栏按钮；叠加后任何模式都精确避让。 */
  bottom: calc(32rpx + var(--boundless-whbis-bar-h, 0px));
  max-width: calc(100vw - 40rpx);
  z-index: 26;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  /* ⚠ 根节点上不能有 transform / filter / backdrop-filter：它会把窗口变成
       内部 fixed 后代（线路库详情弹层、刷新下拉遮罩）的包含块，弹层就会被限制在窗口里 */
  /* 顶部一层极淡的玻璃反光：卡片顶部亮、越往下越透明，地图上更有悬浮层次。
     纯背景渐变不会创建包含块，不影响内部 fixed 弹层（线路库详情 / 刷新下拉遮罩）。 */
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.065) 0, rgba(255, 255, 255, 0.016) 68rpx, transparent 156rpx),
    rgba(11, 16, 32, 0.94);
  border: 2rpx solid rgba(255, 255, 255, 0.17);
  border-radius: 36rpx;
  box-shadow: 0 26rpx 70rpx rgba(0, 0, 0, 0.52), 0 2rpx 8rpx rgba(0, 0, 0, 0.28), inset 0 1rpx 0 rgba(255, 255, 255, 0.2);
  /* 圆角裁切：标题栏右侧 padding 小于这里的 border-radius，72rpx 圆形关闭/固定按钮贴边时
     会在圆弧处支出直角（2026-12-04 修复）。overflow:hidden 不影响 position:fixed 的
     后代（线路库详情弹层 / 刷新下拉遮罩），与上面「不能有 transform/filter/backdrop-filter」
     的警告是两套不同机制，可以安全叠加。 */
  overflow: hidden;
  /* 量好位置前不画（否则首帧会从 left:50% 往左跳一下） */
  opacity: 0;
}

/* 底部暗花纹理（2026-12-04）：与 LineMap.vue 的 .bus-sheet/.panel 等面板同一套参数，
   45° 细斜纹 + 主题色极低透明度 + 向上渐隐遮罩，不侵入内容、不挡点击。
   ::after 不在警告范围内（警告只针对根节点自身的 transform/filter/backdrop-filter，
   不影响伪元素），不会破坏内部 fixed 弹层的定位基准。 */
.boundless-float-win::after {
  content: '';
  position: absolute;
  left: 0; right: 0; bottom: 0;
  height: 45%;
  z-index: -1;
  pointer-events: none;
  background: repeating-linear-gradient(45deg,
    rgba(var(--boundless-ac-rgb), 0.05) 0px, rgba(var(--boundless-ac-rgb), 0.05) 1px,
    transparent 1px, transparent 9px);
  mask-image: linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0));
  -webkit-mask-image: linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0));
  border-radius: 0 0 36rpx 36rpx;
}
.boundless-float-win.boundless-ready {
  opacity: 1;
}
/* 拖动中：提升阴影，视觉上“拿起来了” */
.boundless-float-win.boundless-dragging {
  box-shadow: 0 32rpx 84rpx rgba(0, 0, 0, 0.62), 0 0 0 2rpx rgba(103, 232, 249, 0.35);
}
/* 已固定：标题栏不可拖，描边变紫提示“锁定中”（与车辆详情窗同一语言） */
.boundless-float-win.boundless-pinned {
  border-color: rgba(var(--boundless-ac-rgb), 0.55);
}
.boundless-float-win.boundless-pinned .boundless-fw-head {
  cursor: default;
}
/* 标题栏就是拖动手柄：按住任意空白处即可移动窗口 */
.boundless-fw-head {
  flex-shrink: 0;
  position: relative;
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 22rpx 32rpx 18rpx;
  cursor: move;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
}
/* 分隔线两端渐隐，比整条实线更轻，减少窗头噪音 */
.boundless-fw-head::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2rpx;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.14) 16%, rgba(255, 255, 255, 0.14) 84%, transparent);
}
.boundless-fw-grip {
  font-size: 24rpx;
  line-height: 1;
  letter-spacing: -2rpx;
  color: rgba(255, 255, 255, 0.22);
}
.boundless-fw-title {
  font-size: 31rpx;
  font-weight: 800;
  letter-spacing: 0.6rpx;
  color: #fff;
  white-space: nowrap;
}
.boundless-fw-sub {
  flex: 1;
  min-width: 0;
  text-align: right;
  font-size: 21rpx;
  letter-spacing: 0.4rpx;
  color: rgba(255, 255, 255, 0.46);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 动作键靠右成组（sub 为空时也能顶到最右） */
.boundless-fw-actions {
  margin-left: auto;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 12rpx;
}
.boundless-fw-pin,
.boundless-fw-close {
  height: 72rpx;
  line-height: 72rpx;
  padding: 0 18rpx;
  text-align: center;
  border-radius: 999rpx;
  font-size: 24rpx;
  white-space: nowrap;
  color: rgba(255, 255, 255, 0.66);
  background: rgba(255, 255, 255, 0.08);
  border: 2rpx solid transparent;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease, transform 0.12s ease;
}
.boundless-fw-pin:hover,
.boundless-fw-close:hover {
  background: rgba(255, 255, 255, 0.16);
  color: #fff;
}
.boundless-fw-pin:active,
.boundless-fw-close:active {
  transform: scale(0.92);
}
.boundless-fw-pin.boundless-on {
  color: var(--boundless-ac-text);
  background: rgba(var(--boundless-ac-rgb), 0.3);
  border-color: rgba(var(--boundless-ac-rgb), 0.65);
}
/* 内容区自己滚：标题行常驻，窗口高度由根节点的 max-height 卡住。
   滚动条与 .bus-list / .plan-body 同族细轨，避免各悬浮窗出现原生白条 */
.boundless-fw-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 20rpx 12rpx 24rpx;
  box-sizing: border-box;
}

/* —— 与车辆详情窗（.bus-sheet）统一：顶部强调色发光条 / 大号白色标题 / 圆形图标按钮 —— */
.boundless-float-win::before {
  content: '';
  position: absolute;
  top: 0;
  left: 24rpx;
  right: 24rpx;
  height: 4rpx;
  border-radius: 0 0 12rpx 12rpx;
  pointer-events: none;
  background: linear-gradient(90deg, rgba(var(--boundless-ac-rgb), 0.1), rgba(var(--boundless-ac-rgb), 0.9) 30%, rgba(var(--boundless-ac-rgb), 0.9) 70%, rgba(var(--boundless-ac-rgb), 0.1));
  box-shadow: 0 0 12rpx rgba(var(--boundless-ac-rgb), 0.4);
}
.boundless-fw-title { font-size: 34rpx; text-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.3); }
.boundless-fw-pin,
.boundless-fw-close { width: 72rpx; height: 72rpx; padding: 0; border-radius: 50%; font-size: 28rpx; }

/* ── 手机端（≤720px）：浮窗改造成 APP 化的底部抽屉 / 整页 ──
   PC 完全保持原有浮窗口径；这里全部靠 !important 盖住 winStyle 的 inline 定位，
   不碰任何业务状态，窗体的开合 / 尺寸记忆逻辑照旧。 */
/* #ifdef H5 */
@media (max-width: 720px) {
  /* 默认：底部抽屉。贴着底部标签栏上沿展开，顶部留控制卡的空间 */
  .boundless-float-win {
    left: 0 !important;
    right: 0 !important;
    top: auto !important;
    /* --boundless-whbis-bar-h 已由 LineMap.measureUi 实测为「标签栏 + 地图工具条」总预留，
       这里直接用它：抽屉一开仍看得见并点得到「刷新 / 视野 / 实时车辆」，功能不被挡住 */
    bottom: calc(var(--boundless-whbis-bar-h, 0px)) !important;
    width: 100vw !important;
    max-width: none !important;
    height: auto !important;
    max-height: calc(100dvh - var(--boundless-whbis-bar-h, 0px) - 220rpx) !important;
    z-index: 30;
    border-radius: 34rpx 34rpx 0 0;
    border-left: none;
    border-right: none;
    border-bottom: none;
    box-shadow: 0 -18rpx 60rpx rgba(0, 0, 0, 0.6), inset 0 1rpx 0 rgba(255, 255, 255, 0.2);
  }
  .boundless-float-win::after { border-radius: 0 0 0 0; }
  /* 抽屉不需要拖动把柄与固定键（位置固定），只留标题和关闭 */
  .boundless-fw-grip, .boundless-fw-pin { display: none; }
  .boundless-fw-head {
    position: relative;
    justify-content: flex-start;
    padding: 36rpx 28rpx 18rpx;
    cursor: default;
  }
  /* 抽屉把柄：统一 APP _bottom sheet_ 语言，告诉用户这是一层可收起的面板 */
  .boundless-float-win:not(.boundless-fw-page) .boundless-fw-head::before {
    content: '';
    position: absolute;
    top: 12rpx;
    left: 50%;
    transform: translateX(-50%);
    width: 68rpx;
    height: 6rpx;
    border-radius: 999rpx;
    background: rgba(255, 255, 255, 0.28);
  }
  /* 窄屏标题与动作键已经很挤，副标题只会把「走向图」挤成半个字 */
  .boundless-fw-sub { display: none; }
  .boundless-fw-title { font-size: 32rpx; }
  .boundless-fw-body { padding: 12rpx 20rpx 20rpx; }

  /* 整页态：线路库 / 收藏 / 账号。顶部让出状态栏，底部让出标签栏 */
  .boundless-float-win.boundless-fw-page {
    top: 0 !important;
    bottom: 0 !important;
    height: 100dvh !important;
    max-height: none !important;
    z-index: 45;
    border-radius: 0;
    border: none;
    box-shadow: none;
  }
  .boundless-fw-page::after { display: none; }
  .boundless-fw-page::before { left: 0; right: 0; border-radius: 0; }
  .boundless-fw-page .boundless-fw-head {
    padding: calc(20rpx + var(--status-bar-height, 0px)) 28rpx 22rpx;
    background: rgba(11, 16, 32, 0.96);
  }
  .boundless-fw-page .boundless-fw-title { font-size: 38rpx; }
  .boundless-fw-page .boundless-fw-body {
    padding: 0 0 calc(24rpx + var(--boundless-whbis-tab-h, 0px) + env(safe-area-inset-bottom, 0px));
  }
}
/* #endif */


/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .boundless-fw-grip { font-size: 33rpx !important; }
  .boundless-fw-sub { font-size: 30rpx !important; }
  .boundless-fw-pin, .boundless-fw-close { font-size: 33rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
