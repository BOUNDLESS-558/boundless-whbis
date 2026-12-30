<template>
  <view
    class="boundless-m-sheet"
    :class="{ 'boundless-is-expanded': expanded, 'boundless-is-dragging': dragging, 'boundless-is-hidden': hidden }"
    :style="sheetStyle"
  >
    <view
      class="boundless-ms-grip-zone"
      @touchstart.stop="onGrabStart"
      @touchmove.stop.prevent="onGrabMove"
      @touchend.stop="onGrabEnd"
      @touchcancel.stop="onGrabEnd"
      @click="onGripTap"
    >
      <view class="boundless-ms-grip-bar"></view>
    </view>
    <view class="boundless-ms-body">
      <slot />
    </view>
  </view>
</template>

<script>
// 底部抽屉：支持收起 / 展开两档，拖拽手柄可上下拉动并吸附
export default {
  name: 'MSheet',
  props: {
    // 是否展开
    expanded: { type: Boolean, default: false },
    // 是否整体隐藏（滑出屏幕）
    hidden: { type: Boolean, default: false },
    // 收起态高度（px）
    peek: { type: Number, default: 156 },
    // 展开态顶部留出高度（px，给 AppBar 让位）
    expandedTop: { type: Number, default: 70 },
  },
  emits: ['update:expanded', 'update:hidden'],
  // 拖拽过程的临时高度与状态
  data() {
    return {
      dragging: false,
      dragH: null,
      startY: 0,
      startH: 0,
      parentH: 0,
    }
  },
  computed: {
    // 抽屉在当前档位下的高度；拖拽中跟随手指，同时把收起高度写入 CSS 变量
    sheetStyle() {
      if (this.dragging && this.dragH != null) {
        return { '--boundless-sheet-peek': this.peek + 'px', height: Math.round(this.dragH) + 'px' }
      }
      return { '--boundless-sheet-peek': this.peek + 'px' }
    },
  },
  // 挂载后测量宿主容器高度（供拖拽时换算）
  mounted() {
    this.measure()
    if (typeof window !== 'undefined') window.addEventListener('resize', this.measure)
  },
  // 卸载前移除尺寸监听
  beforeUnmount() {
    if (typeof window !== 'undefined') window.removeEventListener('resize', this.measure)
  },
  methods: {
    // 量取父容器高度
    measure() {
      this.$nextTick(() => {
        if (typeof document === 'undefined') return
        const el = this.$el && this.$el.parentElement
        this.parentH = el ? el.clientHeight : 0
      })
    },
    // 展开态高度 = 父容器高度 - 顶部偏移
    expandedHeight() {
      return Math.max(220, this.parentH - this.expandedTop)
    },
    // 记录拖拽起点与当前高度
    onGrabStart(e) {
      const t = (e.touches && e.touches[0]) || e
      if (!t || t.clientY == null) return
      this.startY = t.clientY
      this.startH = this.expanded ? this.expandedHeight() : this.peek
      this.dragging = true
      this.dragH = this.startH
      this._tapMoved = false
    },
    // 拖动中：向上拉增高，向下拉减小
    onGrabMove(e) {
      if (!this.dragging) return
      const t = (e.touches && e.touches[0]) || e
      if (!t || t.clientY == null) return
      const delta = this.startY - t.clientY
      if (Math.abs(delta) > 6) this._tapMoved = true
      const maxH = this.expandedHeight()
      this.dragH = Math.min(maxH, Math.max(this.peek, this.startH + delta))
    },
    // 松手：按阈值吸附到展开 / 收起
    onGrabEnd() {
      if (!this.dragging) return
      this.dragging = false
      const h = this.dragH
      this.dragH = null
      const maxH = this.expandedHeight()
      const mid = (this.peek + maxH) / 2
      if (this._tapMoved) {
        // 往下拖到不足收起高度一半：整体隐藏
        if (h != null && h < this.peek * 0.5) {
          this.$emit('update:expanded', false)
          this.$emit('update:hidden', true)
        } else {
          const next = h != null ? h > mid : this.expanded
          if (next !== this.expanded) this.$emit('update:expanded', next)
        }
        // 拖拽结束后的 click 不应再触发“轻点切换”
        this._suppressTap = true
        setTimeout(() => { this._suppressTap = false }, 260)
      }
      this._tapMoved = false
    },
    // 轻点手柄：切换收起 / 展开（拖拽刚结束时抑制误触）
    onGripTap() {
      if (this._suppressTap) return
      this.$emit('update:expanded', !this.expanded)
    },
  },
}
</script>

<style scoped>
.boundless-m-sheet {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 18;
  display: flex;
  flex-direction: column;
  height: var(--boundless-sheet-peek, 156px);
  max-height: calc(100% - 70px);
  background: rgba(13, 18, 36, 0.97);
  border-top-left-radius: 20px;
  border-top-right-radius: 20px;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 -14px 40px rgba(0, 0, 0, 0.5);
  transition: height 0.24s cubic-bezier(0.22, 0.8, 0.3, 1);
  overflow: hidden;
}
.boundless-m-sheet.boundless-is-expanded {
  height: calc(100% - 70px);
}
.boundless-m-sheet.boundless-is-dragging {
  transition: none;
}
/* 整体隐藏：整块滑出屏幕并停止响应点击 */
.boundless-m-sheet.boundless-is-hidden {
  transform: translateY(110%);
  opacity: 0;
  pointer-events: none;
  transition: transform 0.24s cubic-bezier(0.22, 0.8, 0.3, 1), opacity 0.2s ease;
}
.boundless-ms-grip-zone {
  flex: 0 0 auto;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
}
.boundless-ms-grip-bar {
  width: 40px;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.28);
}
.boundless-ms-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
</style>

