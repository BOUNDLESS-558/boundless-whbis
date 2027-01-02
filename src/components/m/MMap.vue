<template>
  <view
    class="boundless-mmap"
    ref="wrap"
    @touchstart.stop="onTouchStart"
    @touchmove.stop.prevent="onTouchMove"
    @touchend.stop="onTouchEnd"
    @touchcancel.stop="onTouchEnd"
  >
    <view class="boundless-mmap-canvas" ref="cv"></view>
    <view class="boundless-mmap-empty" v-if="emptyText">
      <view class="boundless-mmap-empty-ico">
        <MIcon name="map" :size="34" />
      </view>
      <text class="boundless-mmap-empty-txt">{{ emptyText }}</text>
    </view>
  </view>
</template>

<script>
import MIcon from './MIcon.vue'
import { formatBusNo } from '../../utils/busNumber.ts'

// 方向配色（与桌面端 DIR_STYLE 同源：上行青蓝 / 下行玫红 / 环线紫）
const COLOR_UP = '#22d3ee'
const COLOR_DOWN = '#fb7185'
const COLOR_LOOP = '#a78bfa'

// 速度分档配色（与桌面端 SPEED_BANDS 同源）
const SPEED_COLORS = [
  { max: 0.5, color: '#94a3b8' },
  { max: 20, color: '#4ade80' },
  { max: 40, color: '#f59e0b' },
  { max: Infinity, color: '#ef4444' },
]

// 墨卡托投影：经度 → 归一化 x
function mx(lng) {
  return (Number(lng) * Math.PI) / 180
}

// 墨卡托投影：纬度 → 归一化 y
function my(lat) {
  return Math.log(Math.tan(Math.PI / 4 + (Number(lat) * Math.PI) / 360))
}

// 将坐标数组兼容成 [{lat,lng}]（支持 {latitude,longitude} / {lat,lng} / [lng,lat]）
function normPts(arr) {
  if (!Array.isArray(arr)) return []
  const out = []
  for (const p of arr) {
    if (!p) continue
    let lat, lng
    if (Array.isArray(p)) {
      lng = Number(p[0])
      lat = Number(p[1])
    } else {
      lat = Number(p.latitude != null ? p.latitude : p.lat)
      lng = Number(p.longitude != null ? p.longitude : p.lng)
    }
    if (isFinite(lat) && isFinite(lng) && lat !== 0 && lng !== 0) {
      out.push({ lat, lng, raw: p })
    }
  }
  return out
}

// 高德瓦片图片缓存（模块级）：跨线路 / 跨模式复用，避免每次重绘都重新请求
const TILE_CACHE = new Map()



// 车速 → 颜色
function speedColor(v) {
  const s = Number(v) || 0
  for (const b of SPEED_COLORS) {
    if (s < b.max) return b.color
  }
  return '#ef4444'
}

export default {
  name: 'MMap',
  components: { MIcon },
  props: {
    // 双方向站点：{ 0: [...], 1: [...] }
    stopsByDir: { type: Object, default: () => ({ 0: [], 1: [] }) },
    // 双方向走向几何：{ 0: [...], 1: [...] }
    routeByDir: { type: Object, default: () => ({ 0: [], 1: [] }) },
    // 双方向在线车辆：{ 0: [...], 1: [...] }
    busesByDir: { type: Object, default: () => ({ 0: [], 1: [] }) },
    // 视角方向过滤：0 上行 / 1 下行 / 2 全部
    direction: { type: Number, default: 0 },
    // 是否环形线（统一紫罗兰色）
    isLoop: { type: Boolean, default: false },
    // 全市模式
    cityOn: { type: Boolean, default: false },
    // 全市车辆快照数组
    cityBuses: { type: Array, default: () => [] },
    // 取景触发键：变化时自动自适应视野（换线路 / 切换全市）
    fitKey: { type: String, default: '' },
    // 空态提示文案
    emptyText: { type: String, default: '' },
    // 当前选中的车辆（高亮 + 常驻标签）
    selectedBus: { type: Object, default: null },
    // 全市线网底图：每条折线已预投影为墨卡托坐标 { dir, u: Float64Array, v: Float64Array }
    cityNet: { type: Array, default: () => [] },
    // 全市线网包围盒（无车辆时用来定视野）
    cityNetBBox: { type: Object, default: null },
    // 高德标准瓦片底图开关（GCJ-02，与公交接口坐标同源）
    baseMap: { type: Boolean, default: true },
    // 站名 / 车标签总开关（PC 端「标签」开关对应项）
    showLabels: { type: Boolean, default: true },
    // 全市模式自编号标签档位：0 关 / 1 仅编号 / 2 线路号+编号
    cityTagMode: { type: Number, default: 0 },
  },
  emits: ['bus-tap', 'stop-tap', 'city-tap'],
  // 画布、相机与手势状态
  data() {
    return {
      canvasW: 0,
      canvasH: 0,
      // 相机：墨卡托坐标 + 每弧度像素数
      cam: { x: 0, y: 0, scale: 1100 },
      ready: false,
      // 当前可见车辆（供命中检测）
      hitBuses: [],
      hitStops: [],
    }
  },
  watch: {
    // 走向 / 站点 / 全市快照到位后：还没自动取景过就补一次自适应，否则只重绘
    stopsByDir() { this.onDataChange() },
    routeByDir() { this.onDataChange() },
    cityBuses() { this.onDataChange() },
    cityNet() { this.onDataChange() },
    selectedBus() { this.requestDraw() },
    baseMap() { this.requestDraw() },
    showLabels() { this.requestDraw() },
    cityTagMode() { this.requestDraw() },
    busesByDir() { this.requestDraw() },
    direction() { this.requestDraw() },
    cityOn() { this.requestDraw() },
    // 取景键变化 → 重新自适应（数据尚未到齐时由 onDataChange 补取景）
    fitKey(v) {
      if (!v) return
      this._autoFit = true
      this.nextTickFit()
    },
  },
  // 挂载后创建原生 canvas、绑定尺寸监听并首次自适应
  mounted() {
    this.initCanvas()
    this._autoFit = true
    this.syncSize()
    this.nextTickFit()
    if (typeof window !== 'undefined') {
      this._onResize = () => this.syncSize()
      window.addEventListener('resize', this._onResize)
    }
    if (typeof ResizeObserver !== 'undefined' && this.$refs.wrap && this.$refs.wrap.$el) {
      this._ro = new ResizeObserver(() => this.syncSize())
      this._ro.observe(this.$refs.wrap.$el)
    }
    this._onWheel = (e) => {
      if (e.cancelable) e.preventDefault()
      const rect = this.elRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      this.zoomAt(px, py, -e.deltaY * 0.0016)
    }
    if (this.$refs.wrap && this.$refs.wrap.$el) {
      this.$refs.wrap.$el.addEventListener('wheel', this._onWheel, { passive: false })
      this._onDown = (e) => this.onMouseDown(e)
      this.$refs.wrap.$el.addEventListener('mousedown', this._onDown)
    }
  },
  // 卸载前清理画布、监听器与待执行帧
  beforeUnmount() {
    if (typeof window !== 'undefined' && this._onResize) window.removeEventListener('resize', this._onResize)
    if (this._ro) { this._ro.disconnect(); this._ro = null }
    if (this._raf && typeof window !== 'undefined') window.cancelAnimationFrame(this._raf)
    this._raf = null
    if (this.$refs.wrap && this.$refs.wrap.$el && this._onWheel) {
      this.$refs.wrap.$el.removeEventListener('wheel', this._onWheel)
    }
    if (this.$refs.wrap && this.$refs.wrap.$el && this._onDown) {
      this.$refs.wrap.$el.removeEventListener('mousedown', this._onDown)
    }
    if (typeof window !== 'undefined') {
      if (this._onMove) window.removeEventListener('mousemove', this._onMove)
      if (this._onUp) window.removeEventListener('mouseup', this._onUp)
    }
  },
  methods: {
    // 取宿主 DOM 节点（uni-app H5 的 uni-view）
    rootEl() {
      const r = this.$refs.wrap
      return r && (r.$el || r)
    },
    // 宿主元素的边界矩形
    elRect() {
      const el = this.rootEl()
      return el && el.getBoundingClientRect ? el.getBoundingClientRect() : { left: 0, top: 0, width: this.canvasW, height: this.canvasH }
    },
    // 在容器内创建原生 canvas（自管 DPR，避免 uni canvas 双重缩放）
    initCanvas() {
      if (typeof document === 'undefined') return
      const host = this.rootEl()
      if (!host) return
      const box = host.querySelector('.boundless-mmap-canvas')
      if (!box) return
      const cv = document.createElement('canvas')
      cv.style.display = 'block'
      cv.style.width = '100%'
      cv.style.height = '100%'
      box.appendChild(cv)
      this._cv = cv
      this._ctx = cv.getContext('2d')
    },
    // 同步画布像素尺寸（按 DPR 放大背板）
    syncSize() {
      const el = this.rootEl()
      if (!el || !this._cv) return
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1
      if (w === this.canvasW && h === this.canvasH && this._dpr === dpr) return
      this.canvasW = w
      this.canvasH = h
      this._dpr = dpr
      this._cv.width = Math.round(w * dpr)
      this._cv.height = Math.round(h * dpr)
      // 画布尺寸刚就绪时，若仍在自动取景态则顺带取一次景
      if (this._autoFit) this.fit()
      else this.requestDraw()
    },
    // 下一帧执行重绘（合并高频手势事件）
    requestDraw() {
      if (this._raf) return
      if (typeof window === 'undefined' || !window.requestAnimationFrame) {
        this.draw()
        return
      }
      this._raf = window.requestAnimationFrame(() => {
        this._raf = null
        this.draw()
      })
    },
    // 数据到位后：仍处于自动取景态就补一次自适应，否则仅重绘
    onDataChange() {
      if (this._autoFit) this.fit()
      else this.requestDraw()
    },
    // 等待 DOM 尺寸稳定后再自适应
    nextTickFit() {
      this.$nextTick(() => {
        this.syncSize()
        this.fit()
      })
    },
    // 屏幕坐标 ↔ 墨卡托互转
    project(lat, lng) {
      const s = this.cam.scale
      return {
        x: (mx(lng) - this.cam.x) * s + this.canvasW / 2,
        y: this.canvasH / 2 - (my(lat) - this.cam.y) * s,
      }
    },
    // 墨卡托 → 屏幕坐标（与 project 相反，便于反算中心）
    unprojectScreen(px, py) {
      const s = this.cam.scale
      return {
        x: this.cam.x + (px - this.canvasW / 2) / s,
        y: this.cam.y - (py - this.canvasH / 2) / s,
      }
    },
    // 收集当前用于取景的点（站点 + 走向 + 车辆 / 全市点）
    fitPoints() {
      const pts = []
      if (this.cityOn) {
        for (const b of this.cityBuses || []) {
          const lat = Number(b.lat != null ? b.lat : b.latitude)
          const lng = Number(b.lng != null ? b.lng : b.longitude)
          if (isFinite(lat) && isFinite(lng) && lat && lng) pts.push({ lat, lng })
        }
        // 没车辆时退到线网包围盒，保证点进全市模式至少能看见武汉全貌
        if (!pts.length && this.cityNetBBox) {
          const bb = this.cityNetBBox
          if (isFinite(Number(bb.minLat)) && isFinite(Number(bb.maxLat))) {
            pts.push({ lat: Number(bb.minLat), lng: Number(bb.minLng) }, { lat: Number(bb.maxLat), lng: Number(bb.maxLng) })
          }
        }
        return pts
      }
      const dirs = this.direction === 2 ? [0, 1] : [this.direction]
      for (const d of dirs) {
        for (const p of normPts(this.routeByDir[d])) pts.push(p)
        for (const p of normPts(this.stopsByDir[d])) pts.push(p)
      }
      if (!pts.length) {
        for (const d of [0, 1]) {
          for (const p of normPts(this.routeByDir[d])) pts.push(p)
          for (const p of normPts(this.stopsByDir[d])) pts.push(p)
        }
      }
      return pts
    },
    // 自适应视野：把所有关键点包进屏幕（留出四周余量）
    fit() {
      const pts = this.fitPoints()
      const w = this.canvasW
      const h = this.canvasH
      if (!pts.length || !w || !h) {
        // 数据 / 尺寸还没到，保持自动取景态，等后续变化再补
        this._autoFit = true
        this.requestDraw()
        return
      }
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
      for (const p of pts) {
        const x = mx(p.lng)
        const y = my(p.lat)
        if (!isFinite(x) || !isFinite(y)) continue
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
      if (!isFinite(minX)) return
      const spanX = Math.max(1e-7, maxX - minX)
      const spanY = Math.max(1e-7, maxY - minY)
      const pad = 0.82
      const scale = Math.min((w * pad) / spanX, (h * pad) / spanY)
      this.cam = {
        x: (minX + maxX) / 2,
        y: (minY + maxY) / 2,
        scale: Math.max(40, scale),
      }
      // 记录全览比例尺：短线路的全览本身就比最大放大级别大，用它兜底避免一放大就弹回全览
      this._fitScale = this.cam.scale
      this._autoFit = false
      this.requestDraw()
    },
    // 以屏幕点 (px,py) 为锚点缩放（factor > 1 放大）
    zoomAt(px, py, deltaLog2) {
      const before = this.unprojectScreen(px, py)
      const f = Math.pow(2, deltaLog2)
      const next = Math.max(0.01, this.cam.scale * f)
      this.cam = { ...this.cam, scale: next }
      const after = this.unprojectScreen(px, py)
      this.cam = {
        x: this.cam.x + (before.x - after.x),
        y: this.cam.y + (before.y - after.y),
        scale: next,
      }
      this.requestDraw()
    },
    // 对外：缩放按钮（dz 为 log2 增量）
    zoomBy(dz) {
      this._autoFit = false
      this.zoomAt(this.canvasW / 2, this.canvasH / 2, dz)
    },
    // 对外：重新自适应
    reset() {
      this.fit()
    },
    // 对外：把视野居中到指定经纬度（用于详情窗“定位”）
    focus(lat, lng) {
      if (!isFinite(Number(lat)) || !isFinite(Number(lng))) return
      this._autoFit = false
      const scale = Math.max(this.cam.scale, 42000)
      this.cam = { x: mx(lng), y: my(lat), scale }
      this.requestDraw()
    },
    // 鼠标按下：与触摸同一套平移 / 点击逻辑
    onMouseDown(e) {
      if (e.button != null && e.button !== 0) return
      this._moved = false
      this._pan = { x: e.clientX, y: e.clientY }
      this._start = { x: e.clientX, y: e.clientY }
      this._mouseDown = true
      if (typeof window !== 'undefined') {
        this._onMove = (ev) => this.onMouseMove(ev)
        this._onUp = (ev) => this.onMouseUp(ev)
        window.addEventListener('mousemove', this._onMove)
        window.addEventListener('mouseup', this._onUp)
      }
    },
    // 鼠标拖动平移
    onMouseMove(e) {
      if (!this._mouseDown || !this._pan) return
      const dx = e.clientX - this._pan.x
      const dy = e.clientY - this._pan.y
      if (Math.abs(e.clientX - this._start.x) + Math.abs(e.clientY - this._start.y) > 5) {
        this._moved = true
        this._autoFit = false
      }
      this._pan = { x: e.clientX, y: e.clientY }
      const s = this.cam.scale
      this.cam = { ...this.cam, x: this.cam.x - dx / s, y: this.cam.y + dy / s }
      this.requestDraw()
    },
    // 鼠标抬起：未拖动则按点击做命中检测
    onMouseUp(e) {
      this._mouseDown = false
      if (typeof window !== 'undefined') {
        if (this._onMove) window.removeEventListener('mousemove', this._onMove)
        if (this._onUp) window.removeEventListener('mouseup', this._onUp)
        this._onMove = null
        this._onUp = null
      }
      const pan = this._pan
      this._pan = null
      if (!pan || this._moved) return
      const rect = this.elRect()
      this.hitTest(e.clientX - rect.left, e.clientY - rect.top)
    },
    // 单指按下：记录起点
    onTouchStart(e) {
      const ts = e.touches || []
      this._moved = false
      if (ts.length >= 2) {
        const a = ts[0], b = ts[1]
        this._pinch = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
        this._pinchMid = { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }
        this._pan = null
      } else if (ts.length === 1) {
        this._pan = { x: ts[0].clientX, y: ts[0].clientY }
        this._pinch = 0
        this._start = { x: ts[0].clientX, y: ts[0].clientY }
      }
    },
    // 拖动 / 双指捏合
    onTouchMove(e) {
      const ts = e.touches || []
      if (ts.length >= 2 && this._pinch) {
        const a = ts[0], b = ts[1]
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
        const mid = { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }
        const rect = this.elRect()
        if (d > 0 && this._pinch > 0) {
          this._moved = true
          this._autoFit = false
          this.zoomAt(mid.x - rect.left, mid.y - rect.top, Math.log2(d / this._pinch))
          if (this._pinchMid) {
            const dx = mid.x - this._pinchMid.x
            const dy = mid.y - this._pinchMid.y
            const s = this.cam.scale
            this.cam = { ...this.cam, x: this.cam.x - dx / s, y: this.cam.y + dy / s }
          }
        }
        this._pinch = d
        this._pinchMid = mid
        return
      }
      if (ts.length === 1 && this._pan) {
        const dx = ts[0].clientX - this._pan.x
        const dy = ts[0].clientY - this._pan.y
        if (Math.abs(ts[0].clientX - this._start.x) + Math.abs(ts[0].clientY - this._start.y) > 5) {
          this._moved = true
          this._autoFit = false
        }
        this._pan = { x: ts[0].clientX, y: ts[0].clientY }
        const s = this.cam.scale
        this.cam = { ...this.cam, x: this.cam.x - dx / s, y: this.cam.y + dy / s }
        this.requestDraw()
      }
    },
    // 抬手：未发生拖动时做命中检测
    onTouchEnd(e) {
      const wasTap = !this._moved && this._pan && this._start
      const pt = wasTap && (e.changedTouches && e.changedTouches[0] ? { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY } : this._start)
      this._pan = null
      this._pinch = 0
      this._pinchMid = null
      if (!pt) return
      const rect = this.elRect()
      this.hitTest(pt.x - rect.left, pt.y - rect.top)
    },
    // 命中检测：先找最近车辆（24px），再找最近站点（22px）
    hitTest(px, py) {
      let bestBus = null, bestBusD = 24
      for (const item of this.hitBuses) {
        const d = Math.hypot(item.sx - px, item.sy - py)
        if (d < bestBusD) { bestBusD = d; bestBus = item.bus }
      }
      if (bestBus) {
        if (this.cityOn) this.$emit('city-tap', bestBus)
        else this.$emit('bus-tap', bestBus)
        return
      }
      let bestStop = null, bestStopD = 22
      for (const item of this.hitStops) {
        const d = Math.hypot(item.sx - px, item.sy - py)
        if (d < bestStopD) { bestStopD = d; bestStop = item.stop }
      }
      if (bestStop) this.$emit('stop-tap', bestStop)
    },
    // 计算当前应绘制的方向
    activeDirs() {
      if (this.isLoop) return [this.direction === 1 ? 1 : 0]
      if (this.cityOn) return []
      return this.direction === 2 ? [0, 1] : [this.direction]
    },
    // 主绘制函数
    draw() {
      const ctx = this._ctx
      const w = this.canvasW
      const h = this.canvasH
      if (!ctx || !w || !h) return
      const dpr = this._dpr || 1
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      // 背景
      ctx.fillStyle = '#070b18'
      ctx.fillRect(0, 0, w, h)
      // 高德瓦片底图：瓦片之上压一层深色遮罩，让走向线 / 站名 / 车辆仍是主体
      const tiled = this.baseMap && this.drawTiles(ctx)
      if (tiled) {
        ctx.fillStyle = 'rgba(7, 11, 24, 0.62)'
        ctx.fillRect(0, 0, w, h)
      }
      // 极淡网格（无底图时的底色层次）
      if (!tiled) {
        ctx.strokeStyle = 'rgba(148, 163, 255, 0.06)'
        ctx.lineWidth = 1
        for (let x = 0; x < w; x += 56) {
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke()
        }
        for (let y = 0; y < h; y += 56) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke()
        }
      }
      this.hitBuses = []
      this.hitStops = []
      if (this.cityOn) {
        this.drawCityNet(ctx)
        this.drawCity(ctx)
        return
      }
      const dirs = this.activeDirs()
      // 1) 走向线
      for (const d of dirs) {
        const pts = normPts(this.routeByDir[d]).map((p) => this.project(p.lat, p.lng))
        if (pts.length < 2) continue
        ctx.beginPath()
        pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
        ctx.strokeStyle = this.isLoop ? COLOR_LOOP : d === 0 ? COLOR_UP : COLOR_DOWN
        ctx.lineWidth = 5
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        ctx.stroke()
      }
      // 2) 站点：先画圆点并收集像素坐标，站名第二步统一排布避让
      const boxes = []
      const stopDots = []
      for (const d of dirs) {
        const arr = this.stopsByDir[d] || []
        arr.forEach((st, idx) => {
          const lat = Number(st.latitude != null ? st.latitude : st.lat)
          const lng = Number(st.longitude != null ? st.longitude : st.lng)
          if (!isFinite(lat) || !isFinite(lng)) return
          const p = this.project(lat, lng)
          if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) return
          const terminal = idx === 0 || idx === arr.length - 1
          ctx.beginPath()
          ctx.arc(p.x, p.y, terminal ? 6.5 : 4.5, 0, Math.PI * 2)
          ctx.fillStyle = terminal ? (idx === 0 ? '#22c55e' : '#f59e0b') : '#0b1020'
          ctx.fill()
          ctx.strokeStyle = terminal ? '#ffffff' : (this.isLoop ? COLOR_LOOP : d === 0 ? COLOR_UP : COLOR_DOWN)
          ctx.lineWidth = 2
          ctx.stroke()
          this.hitStops.push({ sx: p.x, sy: p.y, stop: { ...st, dir: d, idx } })
          stopDots.push({ x: p.x, y: p.y, name: st.stopName || '', terminal, idx })
        })
      }
      // 相邻站点最小像素间距：决定站名 / 车标签标多密（太密只留起终点）
      const minGap = this.minDotGap(stopDots)
      // 站距越密抽稀越大；但始终保留一定数量站名（不低于约 14 个抽样点）
      let stopStep = minGap >= 34 ? 1 : minGap >= 20 ? 2 : minGap >= 11 ? 3 : 0
      if (!stopStep) stopStep = Math.max(1, Math.ceil(stopDots.length / 14))
      if (this.showLabels) stopDots.forEach((s, i) => {
        if (!s.name) return
        if (!s.terminal) {
          if (i % stopStep !== 0) return
        }
        const tag = s.terminal ? (s.idx === 0 ? '起·' : '终·') : ''
        const text = tag + s.name
        const tw = this.measureLabel(ctx, text)
        let right = i % 2 === 0
        if (s.x < 120) right = true
        else if (s.x > w - 120) right = false
        const lx = right ? s.x + 11 : s.x - 11 - tw
        const box = { x1: lx - 3, x2: lx + tw + 3, y1: s.y - 9, y2: s.y + 9 }
        if (!s.terminal && !this.boxFree(box, boxes)) return
        boxes.push(box)
        this.drawLabel(ctx, text, lx, s.y, s.terminal ? '#ffffff' : 'rgba(226,232,255,0.92)')
      })
      // 3) 车辆：方向箭头 + 自编号/速度标签 + 选中高亮
      // 预投影走向：本帧所有车辆共用同一份像素折线，避免每辆车都重算一遍
      const routePix = {}
      for (const d of dirs) routePix[d] = normPts(this.routeByDir[d]).map((p) => this.project(p.lat, p.lng))
      const totalBuses = dirs.reduce((n, d) => n + ((this.busesByDir[d] || []).length), 0)
      const busLabelsOn = minGap >= 34 || totalBuses <= 16
      for (const d of dirs) {
        const arr = this.busesByDir[d] || []
        for (const b of arr) {
          const lat = Number(b.lat), lng = Number(b.lng)
          if (!isFinite(lat) || !isFinite(lng)) continue
          const p = this.project(lat, lng)
          if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) continue
          const color = this.isLoop ? COLOR_LOOP : d === 0 ? COLOR_UP : COLOR_DOWN
          const sel = this.isSameBus(b)
          // 光晕
          ctx.beginPath()
          ctx.arc(p.x, p.y, sel ? 18 : 12, 0, Math.PI * 2)
          ctx.fillStyle = this.rgba(color, sel ? 0.3 : 0.18)
          ctx.fill()
          // 车身
          ctx.beginPath()
          ctx.arc(p.x, p.y, sel ? 9 : 7, 0, Math.PI * 2)
          ctx.fillStyle = color
          ctx.fill()
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = sel ? 3 : 2
          ctx.stroke()
          // 朝向箭头：沿走向切线方向的小三角
          const ang = this.routeHeading(lat, lng, d, routePix[d])
          if (ang != null) {
            const r0 = sel ? 10 : 8
            const r1 = sel ? 19 : 15
            ctx.save()
            ctx.translate(p.x, p.y)
            ctx.rotate(ang)
            ctx.beginPath()
            ctx.moveTo(r1, 0)
            ctx.lineTo(r0, -4.5)
            ctx.lineTo(r0, 4.5)
            ctx.closePath()
            ctx.fillStyle = color
            ctx.fill()
            ctx.strokeStyle = 'rgba(7,11,24,0.85)'
            ctx.lineWidth = 1
            ctx.stroke()
            ctx.restore()
          }
          this.hitBuses.push({ sx: p.x, sy: p.y, bus: { ...b, dir: b.dir != null ? b.dir : d } })
          // 车标签：上下行方向 · 自编号 · 速度
          if (!sel && (!this.showLabels || !busLabelsOn)) continue
          const label = this.busLabel(b, d)
          if (!label) continue
          const tw = this.measureLabel(ctx, label, 11)
          let lx = Math.max(4, Math.min(w - tw - 4, p.x - tw / 2))
          let ly = p.y - (sel ? 26 : 22)
          let box = { x1: lx - 4, x2: lx + tw + 4, y1: ly - 9, y2: ly + 9 }
          // 与站名 / 其它车标签冲突时往上挪，最多挪 3 次
          for (let k = 0; k < 3 && !this.boxFree(box, boxes); k++) {
            ly -= 18
            box = { x1: lx - 4, x2: lx + tw + 4, y1: ly - 9, y2: ly + 9 }
          }
          if (ly < 10) ly = p.y + 22
          boxes.push(box)
          this.drawLabel(ctx, label, lx, ly, sel ? '#ffffff' : 'rgba(226,232,255,0.9)', 'rgba(7,11,24,0.72)')
        }
      }
    },
    // 相邻站点的最小像素间距（用于决定标签密度）
    minDotGap(dots) {
      let minGap = Infinity
      for (let i = 1; i < dots.length; i++) {
        const g = Math.hypot(dots[i].x - dots[i - 1].x, dots[i].y - dots[i - 1].y)
        if (g > 0.5 && g < minGap) minGap = g
      }
      return isFinite(minGap) ? minGap : 999
    },
    // 车辆在走向线上的切线方向（屏幕弧度），无走向时返回 null
    routeHeading(lat, lng, d, pts) {
      if (!pts) pts = normPts(this.routeByDir[d]).map((p) => this.project(p.lat, p.lng))
      if (!pts || pts.length < 2) return null
      const me = this.project(lat, lng)
      let best = Infinity
      let ang = null
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i]
        const dx = b.x - a.x, dy = b.y - a.y
        const len2 = dx * dx + dy * dy
        if (len2 < 1e-6) continue
        let t = ((me.x - a.x) * dx + (me.y - a.y) * dy) / len2
        t = Math.max(0, Math.min(1, t))
        const px = a.x + t * dx, py = a.y + t * dy
        const dist2 = (px - me.x) * (px - me.x) + (py - me.y) * (py - me.y)
        if (dist2 < best) { best = dist2; ang = Math.atan2(dy, dx) }
      }
      return ang
    },
    // 是否是当前选中的车辆
    isSameBus(b) {
      const s = this.selectedBus
      if (!s || !b) return false
      if (b.busId && s.busId) return b.busId === s.busId
      if (b.orgId && s.orgId) return b.orgId === s.orgId
      return Number(b.lat) === Number(s.lat) && Number(b.lng) === Number(s.lng)
    },
    // 车标签文案：上下行方向 · 自编号 · 速度（与 PC 端标签口径一致）
    busLabel(b, d) {
      const no = formatBusNo(b.orgId) || b.orgId || b.busNo || ''
      const sp = Number(b.gpsSpeed != null ? b.gpsSpeed : b.speed)
      const spTxt = isFinite(sp) ? Math.round(sp) + 'km/h' : ''
      const dir = b.dir != null ? Number(b.dir) : Number(d)
      const dirTxt = this.isLoop ? '环形' : (dir === 1 ? '下行' : '上行')
      return [dirTxt, no, spTxt].filter(Boolean).join(' · ')
    },
    // 统一字体
    setFont(ctx, size) {
      ctx.font = '600 ' + (size || 11) + 'px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
    },
    // 量文字宽度
    measureLabel(ctx, text, size) {
      this.setFont(ctx, size)
      return ctx.measureText(text).width
    },
    // 描边文字（可选深色底块）
    drawLabel(ctx, text, x, y, color, bg) {
      this.setFont(ctx, 11)
      const tw = ctx.measureText(text).width
      if (bg) {
        ctx.fillStyle = bg
        ctx.fillRect(x - 4, y - 10, tw + 8, 20)
      }
      ctx.lineWidth = 3
      ctx.strokeStyle = 'rgba(5,8,20,0.9)'
      ctx.strokeText(text, x, y)
      ctx.fillStyle = color || 'rgba(232,236,255,0.92)'
      ctx.fillText(text, x, y)
    },
    // 文字框是否与已有标签冲突
    boxFree(box, boxes) {
      for (const b of boxes) {
        if (!(box.x2 < b.x1 || b.x2 < box.x1 || box.y2 < b.y1 || b.y2 < box.y1)) return false
      }
      return true
    },
    // 高德标准瓦片底图：相机签名复用 + 模块级图片缓存，避免每帧重建瓦片列表 / 重复请求
    drawTiles(ctx) {
      const w = this.canvasW
      const h = this.canvasH
      if (!w || !h) return false
      const s = this.cam.scale
      if (!isFinite(s) || s <= 0) return false
      // 由比例尺反算 zoom：世界宽 = 256 * 2^z 像素，对应 2π 墨卡托弧度
      const zf = Math.log2((s * Math.PI * 2) / 256)
      // 瓦片级别与缩放同级（0–18 全范围支持），不再被夹到 3–17，避免极限缩放下取不到瓦片
      let zt = Math.max(0, Math.min(18, Math.floor(zf)))
      // 视口内瓦片太多时逐级降到更粗一级，保证一次最多十几张
      let n = Math.pow(2, zt)
      let size = 256 * Math.pow(2, zf - zt)
      let guard = 0
      while (zt > 0 && (w / size > 8 || h / size > 8) && guard++ < 20) {
        zt -= 1
        n = Math.pow(2, zt)
        size = 256 * Math.pow(2, zf - zt)
      }
      // 视口四角对应的墨卡托范围 → 瓦片编号
      const uLeft = this.cam.x - w / 2 / s
      const uRight = this.cam.x + w / 2 / s
      const vTop = this.cam.y + h / 2 / s
      const vBottom = this.cam.y - h / 2 / s
      const toU = (x) => (x / n) * Math.PI * 2 - Math.PI
      // slippy 瓦片 y=0 在北、向下递增；墨卡托 v 向北递增，所以这里反号
      const toV = (y) => (0.5 - y / n) * Math.PI * 2
      const tx0 = Math.floor(((uLeft + Math.PI) / (Math.PI * 2)) * n)
      const tx1 = Math.floor(((uRight + Math.PI) / (Math.PI * 2)) * n)
      const ty0 = Math.floor((0.5 - vTop / (Math.PI * 2)) * n)
      const ty1 = Math.floor((0.5 - vBottom / (Math.PI * 2)) * n)
      if (tx1 - tx0 > 20 || ty1 - ty0 > 30) return false
      // 相机签名：完全相同就直接复用上次算好的瓦片摆放表
      const sig = zt + '|' + tx0 + ',' + tx1 + ',' + ty0 + ',' + ty1 + '|' + s.toFixed(2) + '|' + this.cam.x.toFixed(6) + ',' + this.cam.y.toFixed(6)
      let list = this._tileList
      if (this._tileSig !== sig || !list) {
        this._tileSig = sig
        list = []
        for (let tx = tx0; tx <= tx1; tx++) {
          for (let ty = ty0; ty <= ty1; ty++) {
            if (ty < 0 || ty >= n) continue
            const wx = ((tx % n) + n) % n
            const key = zt + '/' + wx + '/' + ty
            let rec = TILE_CACHE.get(key)
            if (!rec) {
              const img = new Image()
              img.decoding = 'async'
              rec = { img, ok: false, failed: false, tries: 0, wx, ty, zt }
              img.onload = () => { rec.ok = true; this.requestDraw() }
              img.onerror = () => {
                // 失败重试：换备用域名再取一次，仍失败才标失败（避免个别瓦片偶发丢失）
                if (rec.tries < 1) {
                  rec.tries += 1
                  img.src = 'https://wprd0' + ((Math.abs(wx + ty) % 4) + 1) + '.is.autonavi.com/appmaptile?lang=zh_cn&size=1&style=7&x=' + wx + '&y=' + ty + '&z=' + zt
                } else {
                  rec.failed = true
                }
              }
              img.src = 'https://webrd0' + ((Math.abs(tx + ty) % 4) + 1) + '.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=' + wx + '&y=' + ty + '&z=' + zt
              TILE_CACHE.set(key, rec)
            }
            list.push({
              rec,
              x: (toU(tx) - this.cam.x) * s + w / 2,
              y: h / 2 - (toV(ty) - this.cam.y) * s,
              size: Math.ceil(size) + 1,
            })
          }
        }
        this._tileList = list
      }
      let drawn = 0
      for (const t of list) {
        if (!t.rec.ok) continue
        try {
          ctx.drawImage(t.rec.img, t.x, t.y, t.size, t.size)
          drawn++
        } catch (e) { /* 单张瓦片绘制失败忽略 */ }
      }
      // 缓存超过 400 张时清掉最早的一批，避免长期拖动吃内存
      if (TILE_CACHE.size > 400) {
        const old = [...TILE_CACHE.keys()].slice(0, 200)
        old.forEach((k) => TILE_CACHE.delete(k))
      }
      return drawn > 0
    },
    // 全市线网底图（预投影折线一次性批绘，按方向合并成两次 stroke）
    drawCityNet(ctx) {
      const paths = this.cityNet || []
      if (!paths.length) return
      const s = this.cam.scale
      const cx = this.canvasW / 2
      const cy = this.canvasH / 2
      const w = this.canvasW
      const h = this.canvasH
      for (const dir of [0, 1]) {
        let any = false
        ctx.beginPath()
        for (const p of paths) {
          if ((p.dir ? 1 : 0) !== dir) continue
          const u = p.u, v = p.v
          let started = false
          for (let i = 0; i < u.length; i++) {
            const x = (u[i] - this.cam.x) * s + cx
            const y = cy - (v[i] - this.cam.y) * s
            if (x < -60 || x > w + 60 || y < -60 || y > h + 60) { started = false; continue }
            if (started) ctx.lineTo(x, y)
            else { ctx.moveTo(x, y); started = true }
            any = true
          }
        }
        if (!any) continue
        ctx.strokeStyle = dir === 0 ? 'rgba(34,211,238,0.20)' : 'rgba(251,113,133,0.22)'
        ctx.lineWidth = 1.1
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        ctx.stroke()
      }
    },
    // 六位十六进制颜色 + 透明度 → rgba 字符串
    rgba(hex, a) {
      const m = /^#([0-9a-fA-F]{6})$/.exec(hex)
      if (!m) return hex
      const n = parseInt(m[1], 16)
      return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
    },
    // 绘制全市车辆分布点（选中车高亮 + 标签）
    drawCity(ctx) {
      const arr = this.cityBuses || []
      for (const b of arr) {
        const lat = Number(b.lat != null ? b.lat : b.latitude)
        const lng = Number(b.lng != null ? b.lng : b.longitude)
        if (!isFinite(lat) || !isFinite(lng)) continue
        const p = this.project(lat, lng)
        if (p.x < -10 || p.x > this.canvasW + 10 || p.y < -10 || p.y > this.canvasH + 10) continue
        const color = speedColor(b.speed != null ? b.speed : b.gpsSpeed)
        const sel = this.isSameBus(b)
        if (sel) {
          ctx.beginPath()
          ctx.arc(p.x, p.y, 13, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(255,255,255,0.22)'
          ctx.fill()
        }
        ctx.beginPath()
        ctx.arc(p.x, p.y, sel ? 7 : 4.5, 0, Math.PI * 2)
        ctx.fillStyle = color
        ctx.fill()
        ctx.strokeStyle = sel ? '#ffffff' : 'rgba(255,255,255,0.7)'
        ctx.lineWidth = sel ? 2.4 : 1.2
        ctx.stroke()
        this.hitBuses.push({ sx: p.x, sy: p.y, bus: b })
        if (!sel && !this.cityTagMode) continue
        let label = this.cityBusLabel(b)
        if (!sel && this.cityTagMode === 1) label = formatBusNo(b.orgId) || b.orgId || b.busNo || ''
        if (!label) continue
        const tw = this.measureLabel(ctx, label, 11)
        const lx = Math.max(4, Math.min(this.canvasW - tw - 4, p.x - tw / 2))
        this.drawLabel(ctx, label, lx, Math.max(12, p.y - 24), '#ffffff', 'rgba(7,11,24,0.78)')
      }
    },
    // 全市车辆标签：线路号 · 上下行方向 · 自编号 · 速度
    cityBusLabel(b) {
      const no = b.no || b.lineName || ''
      const id = formatBusNo(b.orgId) || b.orgId || ''
      const sp = Number(b.speed != null ? b.speed : b.gpsSpeed)
      const spTxt = isFinite(sp) ? Math.round(sp) + 'km/h' : ''
      const dirTxt = Number(b.dir) === 1 ? '下行' : '上行'
      return [no ? no + '路' : '', dirTxt, id, spTxt].filter(Boolean).join(' · ')
    },
  },
}
</script>

<style scoped>
.boundless-mmap {
  position: absolute;
  inset: 0;
  background: #070b18;
  overflow: hidden;
  touch-action: none;
}
.boundless-mmap-canvas {
  position: absolute;
  inset: 0;
}
.boundless-mmap-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  pointer-events: none;
  padding: 0 36px;
  text-align: center;
}
.boundless-mmap-empty-ico {
  color: rgba(232, 236, 255, 0.28);
}
.boundless-mmap-empty-txt {
  font-size: 13px;
  line-height: 1.6;
  color: rgba(232, 236, 255, 0.5);
}
</style>


