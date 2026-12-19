<template>
  <!-- 发车时刻表面板：挂在地图右侧栏、实时车辆面板下方，独立成块可折叠。
       上行与下行同时列出（各一组），不再随控制卡视角二选一；
       版式与车辆面板同出一辙（标题行 + 折叠键 + 列表），字号完全对齐：
       标题 30rpx / 方向徽标 20rpx / 主数据 34rpx / 次要 24rpx / 提示 20rpx / 空态 26rpx -->
  <view class="plans" :class="{ folded: collapsed }">
    <!-- 标题栏：与车辆面板同构；线路徽标+标题+数量在一行，导出/折叠在右侧，营运信息单独一行元信息 -->
    <view class="plan-head">
      <view class="panel-title-row">
        <view class="pli-badge" v-if="lineName">{{ lineName }}{{ roadUnit ? '路' : '' }}</view>
        <view class="plan-title">发车时刻</view>
        <view class="panel-count">{{ totalCount }} 班</view>
        <view class="pli-companies" v-if="operatorCompanies.length || orgBadge">
          <view class="org-tag" v-for="c in operatorCompanies" :key="c.no" :title="`${c.label}（双击定位到线路库）`" @dblclick="goCompany(c)">
            <text class="org-no">{{ c.no }}</text>
            <text class="org-name">{{ c.short }}</text>
          </view>
          <view class="org-tag foreign" v-if="orgBadge" :title="`${orgBadge.full}（双击定位到线路库）`" @dblclick="goCompany(orgBadge)">
            <image class="org-logo" :src="companyLogo" mode="aspectFit" />
            <text class="org-name">{{ orgBadge.label }}</text>
          </view>
        </view>
      </view>
      <view class="plan-actions">
        <view class="plan-export" :class="{ disabled: !totalCount }" @click="copyPlans" :title="copyTitle">
          <text class="pe-ico">📤</text>
          <text class="pe-txt">导出</text>
        </view>
        <view class="ph-fold" :class="{ folded: collapsed }" @click="collapsed = !collapsed" :title="collapsed ? '展开' : '折叠'">▾</view>
      </view>
    </view>

    <!-- 折叠态提示：居中的图标徽章 + 文案卡片，与实时车辆面板（LineMap.vue）同一规格 -->
    <view class="plan-folded-tip" v-if="collapsed">
      <view class="pft-badge">
        <text class="pft-icon">🚏</text>
      </view>
      <text class="pft-text">点击右侧「展开」查看发车时刻</text>
    </view>
    <view class="plan-body" v-show="!collapsed">
      <!-- 出营或未到营运时间：居中图标徽章 + 文案 -->
      <view v-if="isOffService" class="off-service-tip">
        <view class="ost-badge">
          <text class="ost-icon">🚏</text>
        </view>
        <text class="ost-text">{{ isOffService.reason === 'before' ? '当前线路未开班' : '当前线路已收班' }},暂无待发车辆信息。</text>
      </view>
      <!-- 其余情况显示分组列表 -->
      <template v-else>
        <!-- 所有方向均无班次：合并为一张居中的空态卡片，避免上下行各自重复一坨空态提示 -->
        <view class="plan-empty all" v-if="allEmpty">
          <view class="empty-badge">
            <text class="empty-icon">{{ loading ? '⏳' : '🚏' }}</text>
          </view>
          <text class="empty-text">{{ loading ? '时刻表加载中…' : (isLoop ? '暂无环形计划发车数据' : '暂无计划发车数据') }}</text>
        </view>
        <template v-else>
        <view class="plan-group" v-for="g in groups" :key="g.key" :class="g.loop ? 'loop' : 'd' + g.dir">
          <!-- 分组头：方向徽标（与车辆列表的 .bus-dir 同一尺寸与着色） + 该方向班次数 -->
          <view class="pg-head">
            <text class="pg-dir" :class="g.loop ? 'loop' : 'd' + g.dir">{{ g.label }}</text>
            <text class="pg-count">{{ g.plans.length }} 班</text>
            <view class="pg-rule"></view>
          </view>

          <view class="plan-row" v-for="(p, i) in g.plans" :key="planKey(p)" @mouseenter="showPlanTip($event, p, g)" @mouseleave="hidePlanTip">
            <!-- 左列：自编号 + 车型（沿用车辆面板字体与 🚌 图标）；右列：发车时间 + 状态徽标 -->
            <view class="plan-left">
              <text class="plan-org" v-if="p.bus">{{ fmtNo(p.bus) }}</text>
              <text class="plan-org unknown" v-else>未知编号</text>
              <text class="plan-model" v-if="p.bus && busModel(p.bus)">{{ busModel(p.bus) }}</text>
            </view>
            <view class="plan-right">
              <text class="plan-time">{{ p.planStartTime || '--' }}</text>
              <text class="plan-badge departed" v-if="planStatus(p) === 'departed'">已发</text>
              <text class="plan-badge pending" v-else-if="planStatus(p) === 'pending'">待发</text>
            </view>
          </view>

          <view class="plan-empty" v-if="!g.plans.length">
            <view class="empty-badge">
              <text class="empty-icon">{{ loading ? '⏳' : '🚏' }}</text>
            </view>
            <text class="empty-text">{{ loading ? '时刻表加载中…' : (g.loop ? '暂无环形计划发车数据' : '暂无' + g.name + '计划发车数据') }}</text>
          </view>
        </view>
        </template>
      </template>
    </view>
  </view>
</template>

<script>
import { boundlessFetch, decryptBusId, onBusIdReady, isBusIdReady } from "../utils/api.ts"
import { buildLineCode } from '../config.js'
import { isLoopLine } from "../utils/lineIndex.ts"
import { copyTable } from "../utils/clipboard.ts"
import { formatBusNo, getBusModel, onBusNumberReady } from "../utils/busNumber.ts"
import { orgCompanyOf } from "../utils/speedRank.ts"
import { getBrand } from "../utils/busBrand.ts"
import { COPY_MODE_OPTS, getCopyMode, onCopyModeChange } from "../utils/settings.ts"

// 方向常量：0 上行 / 1 下行（两方向同屏，顺序与地图控制卡一致）
const DIRS = [0, 1]

export default {
  name: 'LinePlan',
  // count：把剩余班次数上抛给宿主，供手机端合并卡的分档直接显示「班次 N」
  emits: ['show-plan-tip', 'hide-plan-tip', 'go-company', 'count'],
  props: {
    lineNo: { type: String, default: '' },
    // 当前在线车辆标识（busId MD5 + 纯数字自编号），用于判定班次是否已实际发出
    onlineBusKeys: { type: Array, default: () => [] },
    // 当前线路展示名（如 337 / H81），用于在面板标题下方显示线路号徽章
    lineName: { type: String, default: '' },
    // 是否在数字后显示「路」字（内环/外环/内线/外线不加）
    roadUnit: { type: Boolean, default: true },
    // 所属营运公司列表，每项 { no, short, label }
    operatorCompanies: { type: Array, default: () => [] },
    // 非集团线路的公司徽标（来自公司字典），{ full, label }
    orgBadge: { type: Object, default: null },
    // 公司 Logo URL
    companyLogo: { type: String, default: '' },
    // 方向过滤：2=双向同屏（默认），0=仅上行，1=仅下行；跟随地图控制卡方向按钮
    dirFilter: { type: Number, default: 2 },
    // 线路基础信息（含首末班，用于判断是否处于营业时间内）
    busInfo: { type: Object, default: null },
  },
  // 初始化组件响应式数据：编号映射版本、双方向班次、加载状态、已发记录与折叠状态
  data() {
    return {
      // 完整编号映射加载版本号（就绪后 ++，触发班次自编号显示刷新）
      mapVersion: 0,
      DIRS,
      // 双方向各存一份：/detailPlanTime 按方向（lineId 末位 0|1）分别拉
      plansByDir: { 0: [], 1: [] },
      loading: false,
      // 已发出班次的持久记录：key=班次 id（busId/自编号 + 发车时刻），value=true。
      // 一旦车在线命中就记下，到终点下线后不再复活；换线路时清空。
      departedIds: {},
      // 折叠只收班次列表，标题行常驻（与实时车辆面板的 ▾ 同一语义）
      collapsed: false,
      // 全站导出方式档位（真源在 settings，按钮角标与提示实时跟随）
      copyMode: getCopyMode(),
    }
  },
  computed: {
    // 当前导出档配置（角标文案取 short），找不到时回退第一项
    cur() {
      return COPY_MODE_OPTS.find((o) => o.key === this.copyMode) || COPY_MODE_OPTS[0]
    },
    // 导出按钮悬浮提示：说明导出方式与全站切换入口
    copyTitle() {
      return `导出发车时刻（当前：${this.cur.label}，方式可在「账号与设置 → 导出方式」切换）`
    },
    // 是否环形线路：环形无上下行，合并成一组「环形」
    isLoop() {
      return isLoopLine(this.lineNo)
    },
    // 当前时间是否超出营运时间（首班之前 / 末班之后）
    isOffService() {
      const b = this.busInfo
      if (!b || !b.early || !b.last) return false
      const now = new Date()
      const hh = now.getHours()
      const mm = now.getMinutes()
      const currentTime = parseInt(hh, 10) * 100 + mm

      // 解析首班 / 末班（如 "06:00" -> 600）
      const [sH, sM] = String(b.early).split(':').map(Number)
      const [eH, eM] = String(b.last).split(':').map(Number)
      const firstTime = parseInt(sH, 10) * 100 + sM
      const lastTime = parseInt(eH, 10) * 100 + eM

      // 在首班之前
      if (currentTime < firstTime) return { reason: 'before', label: '未开班' }
      // 在末班之后
      if (currentTime > lastTime) return { reason: 'after', label: '已收班' }
      return false
    },
    // 各方向按计划发车时间升序、并剔除已发班次（后端 startOrder 不可靠，序号由排序生成）
    sortedByDir() {
      // 定义按计划发车时间升序排列班次的比较函数
      const by = (a, b) => (a.planStartTime || '').localeCompare(b.planStartTime || '')
      // 定义过滤已发班次并按发车时间排序的处理函数
      const visible = (arr) => arr.filter((p) => !this.isDeparted(p)).sort(by)
      return { 0: visible(this.plansByDir[0]), 1: visible(this.plansByDir[1]) }
    },
    // 展示分组：普通线路分上行/下行两组；环形线合并为一组「环形」
    // （去重，避免两方向返回同一班次时重复列出）
    // dirFilter 过滤：2=双向同屏，0=仅上行，1=仅下行；环形线不受过滤影响
    groups() {
      // 非环形线路按方向分组展示，并按方向过滤条件筛选分组
      if (!this.isLoop) {
        const dirs = this.dirFilter === 2 ? DIRS : [this.dirFilter]
        return dirs.map((d) => ({
          key: 'd' + d,
          dir: d,
          name: d === 0 ? '上行' : '下行',
          label: d === 0 ? '⬆️ 上行' : '⬇️ 下行',
          loop: false,
          plans: this.sortedByDir[d],
        }))
      }
      const seen = new Set()
      const plans = this.sortedByDir[0]
        .concat(this.sortedByDir[1])
        .sort((a, b) => (a.planStartTime || '').localeCompare(b.planStartTime || ''))
        .filter((p) => {
          // 同一辆车可排多个不同时刻的班次，去重键必须带上发车时刻，只凭 busId 会误删
          const key = this.planKey(p)
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
      return [{ key: 'loop', dir: 0, name: '环形', label: '⟳ 环形', loop: true, plans }]
    },
    // 统计所有方向分组中的班次总数
    totalCount() {
      return this.groups.reduce((n, g) => n + g.plans.length, 0)
    },
    // 是否所有方向均无班次（含加载中）：用于把上下行的重复空态合并成一张居中卡片，
    // 避免每个方向各挂一坨同款「图标 + 文字」的空态，视觉上重复臃肿
    allEmpty() {
      return this.groups.length > 0 && this.groups.every((g) => !g.plans.length)
    },
  },
  watch: {
    // 班次数变化即上抛（首次也抛一次），手机端分档据此显示数量
    totalCount: {
      immediate: true,
      // 班次数变化时向父组件上抛 count 事件
      handler(v) { this.$emit('count', v) },
    },
    // 换线路：丢弃上一条的班次与已发记录再拉
    lineNo(v) {
      if (!v) return
      this.plansByDir = { 0: [], 1: [] }
      this.departedIds = {}
      this.loadPlan()
    },
    // 在线车辆刷新：新上线的车即时补记为已发，班次随即从时刻表移除
    onlineBusKeys() {
      this.markDeparted()
    },
  },
  // 组件挂载后加载班次计划，并订阅编号映射与自编号字典就绪回调
  mounted() {
    this.loadPlan()
    // 车辆自编号靠 MD5 字典还原：字典还没建好时先订阅，就绪后补拉一次
    if (!isBusIdReady()) onBusIdReady(() => this.loadPlan())
    // 完整编号映射加载完成后刷新显示
    onBusNumberReady(() => { this.mapVersion++ })
    // 订阅全站导出方式切换：任一处改动后本按钮角标实时跟随
    this._offCopyMode = onCopyModeChange((key) => { this.copyMode = key })
  },
  // Vue2 销毁前退订导出方式变化，避免内存泄漏
  beforeDestroy() { this.teardownCopyMode() },
  // Vue 3 命名的等价钩子：两端都写，谁生效都只清理一次
  beforeUnmount() { this.teardownCopyMode() },
  methods: {
    // 退订导出方式变化订阅，避免重复清理
    teardownCopyMode() {
      if (this._offCopyMode) { this._offCopyMode(); this._offCopyMode = null }
    },
    // 纯数字自编号 → 完整编号（依赖 mapVersion，映射就绪后重渲染）
    fmtNo(orgId) {
      void this.mapVersion
      return formatBusNo(orgId)
    },
    // 车辆具体型号 + 品牌（buspedia 自编号映射的 model 字段，格式：🚌 品牌 | 型号）
    busModel(orgId) {
      void this.mapVersion
      const model = getBusModel(orgId)
      if (!model) return ''
      const brand = getBrand(model)
      return '🚌 ' + brand + ' | ' + model
    },
    // 班次稳定 id：busId + 发车时刻（同一辆车可排多个班次，仅凭 busId 会把不同时刻的班次混为一个）
    planKey(p) {
      return `${p.busId || p.bus || ''}|${p.planStartTime || ''}`
    },
    // 已发班次是否应从时刻表移除：命中持久 departedIds，或当前在线（watch 会补记，避免渲染时序漏判）
    isDeparted(p) {
      return !!this.departedIds[this.planKey(p)] || this.isBusOnline(p)
    },
    // 扫描班次：凡当前在线的，记入 departedIds 永久标记为已发（车下线后不复活）。
    // 在 onlineBusKeys 变化时调用；返回是否有新增，便于按需跳过无谓渲染。
    markDeparted() {
      const keys = this.onlineBusKeys || []
      if (!keys.length) return
      let changed = false
      // 遍历上下行两个方向，扫描并标记当前在线的班次为已发
      for (const d of [0, 1]) {
        for (const p of (this.plansByDir[d] || [])) {
          if (!this.departedIds[this.planKey(p)] && this.isBusOnline(p)) {
            this.$set(this.departedIds, this.planKey(p), true)
            changed = true
          }
        }
      }
      return changed
    },
    // 该班次是否「待发」：计划发车时间晚于当前时刻（当天未到点）。
    // planStartTime 为 HH:MM，只比时刻不比日期；已过点的班次不标。
    isPending(p) {
      const t = String(p.planStartTime || '').trim()
      const m = t.match(/^(\d{1,2}):(\d{2})$/)
      if (!m) return false
      const now = new Date()
      const hh = parseInt(m[1], 10)
      const mm = parseInt(m[2], 10)
      // 与当前时刻比较：晚于当前即待发；同分钟及以上已过点
      return (hh > now.getHours()) || (hh === now.getHours() && mm > now.getMinutes())
    },
    // 班次车辆是否已在线运行：用 busId(MD5) 或还原的纯数字自编号命中在线集合。
    // 已在线说明车实际上路（可能提前发车），此时不能再显示「待发」。
    isBusOnline(p) {
      const keys = this.onlineBusKeys || []
      if (!keys.length) return false
      const id = String(p.busId || '').toLowerCase()
      const no = String(p.bus || '')
      return keys.some((k) => {
        const s = String(k)
        return (id && s.toLowerCase() === id) || (no && s === no)
      })
    },
    // 班次综合状态：departed=已在线（含提前发出）/ pending=未在线且未到点 / ''=已过点且未在线
    planStatus(p) {
      if (this.isBusOnline(p)) return 'departed'
      return this.isPending(p) ? 'pending' : ''
    },
    // 班次行悬浮提示：与实时车辆面板 busTip 同构（原生 title）。
    // 计划发车无实时位置/速度，展示方向 / 完整自编号 / 营运公司 / 发车时刻 / MD5 原值备查。
    planTip(p, g) {
      const no = p.bus ? this.fmtNo(p.bus) : (p.orgBusNo || '未知编号')
      const model = p.bus ? (this.busModel(p.bus) || '车型未知') : ''
      const company = p.bus ? orgCompanyOf({ orgId: p.bus }) : '未知公司'
      const dir = g && g.name ? g.name : this.dirLabel(p.dir)
      const time = p.planStartTime || '--'
      const hash = p.busId ? `\n车辆编号：${p.busId}` : ''
      return `${dir} · ${no} · ${model} · ${company}\n计划发车：${time}${hash}`
    },
    // 班次行悬停提示（自绘，替代原生 title）：与实时车辆面板 .bus-tip 同构，
    // 跟方向色联动，固定挂在触发行右侧不跟鼠标移动。
    // 提示框渲染在 LineMap.vue（.plan-side 有 overflow:hidden + backdrop-filter 会困住 fixed），
    // 数据经 emit 上抛，由宿主组件渲染。
    showPlanTip(evt, p, g) {
      const dir = Number(g && g.dir != null ? g.dir : p.dir)
      const loop = !!(g && g.loop) || this.isLoop
      const no = p.bus ? this.fmtNo(p.bus) : (p.orgBusNo || '未知编号')
      const model = p.bus ? (this.busModel(p.bus) || '车型未知') : ''
      const company = p.bus ? orgCompanyOf({ orgId: p.bus }) : '未知公司'
      // 用鼠标事件坐标定位（clientX/clientY 是视口坐标，与 position:fixed 同源），
      // 比遍历 DOM 取 getBoundingClientRect 更可靠（uni-app H5 子组件里 currentTarget 可能不是 DOM 元素）
      const cx = typeof evt.clientX === 'number' ? evt.clientX : 0
      const cy = typeof evt.clientY === 'number' ? evt.clientY : 0
      this.$emit('show-plan-tip', {
        dir, loop,
        dirLabel: loop ? '环形' : (dir === 0 ? '⬆️ 上行' : '⬇️ 下行'),
        no,
        orgCompany: company,
        model,
        time: p.planStartTime || '--',
        hash: p.busId || '',
        pos: { top: cy, left: cx + 12 },
      })
    },
    // 向父组件上抛隐藏班次提示浮层的事件
    hidePlanTip() {
      this.$emit('hide-plan-tip')
    },
    // 单个方向的计划发车（/detailPlanTime 用 lineId，格式与 lineCode 相同）
    async fetchDir(no, dir) {
      const res = await boundlessFetch('detail-plan-time', { lineId: buildLineCode(no, dir) })
      if (!res.ok) throw new Error(res.error)
      const data = res.data
      const arr = Array.isArray(data) ? data : []
      return arr.map((p) => ({
        ...p,
        dir,
        bus: p.orgBusId || p.orgBusNo || decryptBusId(p.busId) || '',
      }))
    },
    // 并行拉取上下行班次计划，丢弃线路切换后的过期响应并标记已发班次
    async loadPlan() {
      // 换线时在途请求不会自动作废：每次加载发一个令牌，回来时已有更新的加载在跑就丢弃结果，
      // 否则上一条线路的慢响应会盖掉新线路的班次（时刻表残留旧线路的根因）
      const token = (this._planToken = (this._planToken || 0) + 1)
      // 无线路编号时清空班次列表并直接返回
      if (!this.lineNo) {
        this.plansByDir = { 0: [], 1: [] }
        return
      }
      this.loading = true
      // 两个方向独立成败：一边报错不拖累另一边（空数组是后端常态，不算错误）
      const [up, down] = await Promise.all(
        DIRS.map((d) => this.fetchDir(this.lineNo, d).catch((e) => (token !== this._planToken ? [] : this.warn(d, e))))
      )
      if (token !== this._planToken) return // 已切线路，丢弃过期响应
      this.plansByDir = { 0: up, 1: down }
      this.loading = false
      // 班次刚到时在线车辆可能早已就位（watch 不会因它再变），主动标记一次避免漏判
      this.markDeparted()
    },
    // 方向文案：环形线统一「环形」，普通线路「上行 / 下行」
    dirLabel(dir) {
      return this.isLoop ? '环形' : (dir === 0 ? '上行' : '下行')
    },
    // 拉取失败：该方向置空（走空态文案），只提示一次
    warn(dir, e) {
      uni.showToast({ title: `${this.dirLabel(dir)}时刻表加载失败：${e.message}`, icon: 'none' })
      return []
    },
    // 一键复制全部班次时刻：文本/图片由「设置 → 复制方式」统一决定（含完整自编号与车型）
    copyPlans() {
      const rows = []
      // 直接按展示分组导出：普通线路方向列是「上行/下行」，环形线统一「环形」
      this.groups.forEach((g) => {
        g.plans.forEach((p) => {
          const no = p.bus ? this.fmtNo(p.bus) : '--'
          const model = p.bus ? (this.busModel(p.bus) || '--') : '--'
          rows.push([g.name, p.planStartTime || '--', no, model])
        })
      })
      // 没有可复制班次时弹出提示并终止复制
      if (!rows.length) { uni.showToast({ title: '暂无可复制班次', icon: 'none' }); return }
      copyTable({
        title: `${this.lineNo || ''} 发车时刻（共 ${rows.length} 班）`,
        columns: ['方向', '发车时间', '车辆', '车型'],
        rows,
        toast: `已复制 ${rows.length} 班时刻`,
        imageToast: `已导出 ${rows.length} 班时刻图片`,
        excelToast: `已导出 ${rows.length} 班时刻 Excel 文件`,
      })
    },
    // 双击营运公司徽标 → 跳转线路库并按该公司筛选，同时定位到当前线路（数据经 emit 上抛给 LineMap）
    goCompany(badge) {
      if (!badge) return
      let f = null
      // 营运公司徽标为外部公司或带 key 时按公司 key 构造筛选条件
      if (badge.foreign || badge.key) {
        const key = badge.key || (this.orgBadge ? this.orgBadge.key : '')
        if (key) f = { org: key, jtOrg: '全部' }
      } else if (badge.short) {
        f = { org: 'JT', jtOrg: badge.short }
      }
      if (f) {
        // 携带当前线路号，让线路库能直接定位到目标线路
        f.lineNo = this.lineName || this.lineNo || ''
        this.$emit('go-company', f)
      }
    },
  },
}
</script>

<style scoped>
.plans {
  display: flex;
  flex-direction: column;
  /* 宿主（.plan-side）给高度：标题行固定，班次列表吃掉余下空间并自己滚 */
  flex: 1 1 auto;
  min-height: 0;
}
/* ---- 标题栏：与车辆面板 .panel-header 同构（左标题含计数 + 右折叠键） ---- */
.plan-head {
  flex-shrink: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 14rpx;
}
.plans.folded .plan-head { margin-bottom: 0; }
.pli-badge {
  flex-shrink: 0;
  height: 42rpx;
  padding: 0 14rpx;
  border-radius: 10rpx;
  background: rgba(var(--ac-rgb), 0.16);
  border: 1rpx solid rgba(var(--ac-rgb), 0.32);
  font-size: 22rpx;
  font-weight: 800;
  color: #bff7ff;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  letter-spacing: 0.4rpx;
}
.pli-companies {
  display: flex;
  align-items: center;
  gap: 6rpx;
  margin-left: auto;
  flex-shrink: 0;
}
/* 所属营运公司徽标：与实时车辆面板（LineMap.vue）逐字同款，全站统一 */
.org-tag {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-width: 0;
  cursor: pointer;
  background: linear-gradient(135deg, rgba(251, 191, 36, 0.18), rgba(251, 191, 36, 0.06));
  border: 2rpx solid rgba(251, 191, 36, 0.42);
  border-radius: 999rpx;
  padding: 2rpx 18rpx 2rpx 2rpx;
  white-space: nowrap;
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.14), 0 3rpx 8rpx rgba(251, 191, 36, 0.12);
}
.org-no {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36rpx;
  height: 36rpx;
  border-radius: 50%;
  font-size: 24rpx;
  font-weight: 800;
  color: #1a1205;
  background: linear-gradient(135deg, #fde68a, #fbbf24 45%, #f59e0b);
  box-shadow: 0 4rpx 12rpx rgba(251, 191, 36, 0.5), inset 0 1rpx 0 rgba(255, 255, 255, 0.6),
    inset 0 -2rpx 4rpx rgba(180, 83, 9, 0.3);
  margin-right: 10rpx;
  flex-shrink: 0;
}
.org-name {
  font-size: 18rpx;
  line-height: 1;
  font-weight: 700;
  color: #fde68a;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-shadow: 0 1rpx 2rpx rgba(0, 0, 0, 0.3);
}
.org-logo {
  width: 36rpx;
  height: 36rpx;
  border-radius: 50%;
  margin-right: 10rpx;
  flex-shrink: 0;
}
.org-tag.foreign {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.18);
}
.org-tag.foreign .org-name {
  color: rgba(255, 255, 255, 0.9);
  font-weight: 700;
}
.plan-title {
  font-size: 30rpx;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.96);
  line-height: 1.2;
  white-space: nowrap;
}
/* 工具行：与车辆面板 .panel-tools 同构（左提示，右复制按钮） */
/* 标题栏右侧操作区：导出 + 折叠并排，避免导出按钮单独占一行 */
.plan-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8rpx;
  margin-left: auto;
}
/* 导出按钮：与折叠键同高（42rpx），胶囊风格，与面板底色自然融合，
     不再用独立的大号 CopyPill 胶囊（那样在标题栏右侧过于突兀） */
.plan-export {
  flex: 0 0 auto;
  height: 42rpx;
  line-height: 42rpx;
  padding: 0 16rpx;
  border-radius: 999rpx;
  font-size: 20rpx;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.72);
  background: rgba(255, 255, 255, 0.05);
  border: 1rpx solid rgba(255, 255, 255, 0.08);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  transition: background 0.18s, color 0.18s, border-color 0.18s, transform 0.12s;
  white-space: nowrap;
}
.plan-export:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  border-color: rgba(255, 255, 255, 0.16);
}
.plan-export:active {
  transform: scale(0.95);
}
.plan-export.disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.panel-title-row {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10rpx;
}
.panel-count {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 42rpx;
  padding: 0 14rpx;
  border-radius: 10rpx;
  font-size: 20rpx;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.72);
  background: rgba(255, 255, 255, 0.06);
  border: 1rpx solid rgba(255, 255, 255, 0.08);
  white-space: nowrap;
  box-sizing: border-box;
}
.panel-meta {
  order: 2;
  flex: 0 0 100%;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
  padding: 2rpx 0 0;
}
.meta-label {
  flex: 0 0 auto;
  font-size: 18rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.38);
  letter-spacing: 0.5rpx;
}
/* 方向汇总条：与实时车辆面板同一套「X 上行 · X 下行」醒目胶囊 */
.dir-sum {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8rpx;
  margin-bottom: 12rpx;
}
.ds-chip {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  height: 38rpx;
  padding: 0 14rpx;
  border-radius: 999rpx;
  font-size: 21rpx;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.3rpx;
  border: 2rpx solid transparent;
  box-sizing: border-box;
  white-space: nowrap;
}
.ds-chip.d0 {
  color: #67e8f9;
  background: rgba(6, 182, 212, 0.16);
  border-color: rgba(34, 211, 238, 0.45);
  box-shadow: 0 0 16rpx rgba(34, 211, 238, 0.12);
}
.ds-chip.d1 {
  color: #fda4af;
  background: rgba(225, 29, 72, 0.18);
  border-color: rgba(251, 113, 133, 0.45);
  box-shadow: 0 0 16rpx rgba(251, 113, 133, 0.12);
}
.ds-chip.loop {
  color: #ddd6fe;
  background: rgba(139, 92, 246, 0.18);
  border-color: rgba(167, 139, 250, 0.45);
}
.ds-sep {
  flex: 0 0 auto;
  font-size: 22rpx;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.35);
}
/* 折叠态提示：居中的图标徽章 + 文案卡片，与实时车辆面板（LineMap.vue .panel-folded-tip）同一规格 */
.plan-folded-tip {
  /* 与实时车辆面板 .panel-folded-tip 同规格：吃掉标题行以下的全部高度，
     空态卡片铺满整卡，不留大片空白（旧版缺 flex 导致只按内容高度，下方空一截） */
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 22rpx;
  padding: 24rpx 16rpx;
  margin: 8rpx 0 12rpx;
  border-radius: 24rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 1rpx solid rgba(255, 255, 255, 0.08);
}
/* 图标徽章：主题色描边 + 底，与全站主题色语言一致 */
.pft-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 96rpx;
  height: 96rpx;
  border-radius: 50%;
  background: rgba(var(--ac-rgb), 0.14);
  border: 2rpx solid rgba(var(--ac-rgb), 0.4);
  box-shadow: 0 0 24rpx rgba(var(--ac-rgb), 0.2);
}
.pft-icon {
  font-size: 48rpx;
  line-height: 1;
}
.pft-text {
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.55);
  text-align: center;
  line-height: 1.4;
}
/* 折叠键：与标题行徽标/数量同高，视觉统一 */
.ph-fold {
  flex: 0 0 auto;
  width: 42rpx;
  height: 42rpx;
  line-height: 42rpx;
  text-align: center;
  border-radius: 10rpx;
  font-size: 24rpx;
  color: rgba(255,255,255,0.8);
  background: rgba(255, 255, 255, 0.05);
  border: 1rpx solid rgba(255, 255, 255, 0.1);
  cursor: pointer;
  transition: transform 0.25s, background 0.2s;
}
.ph-fold:hover {
  background: rgba(var(--ac-rgb), 0.3);
}
.ph-fold.folded {
  transform: rotate(-90deg);
}
/* ---- 班次列表：上下行两组同屏，卡高不够时整块自己滚 ----
   必须 display:flex + column：否则内部 .plan-empty.all / .off-service-tip 的 flex:1
   在 block 容器里不生效，空态只按 min-height 显示，卡片下方留大片空白 */
.plan-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  /* 滚到顶/底不要把惯性传给地图，也别让细滚动条压在时间数字上 */
  overscroll-behavior: contain;
}
/* 分组方向色变量：驱动班次卡片左侧方向色竖条 */
.plan-group.d0 { --dir-rgb: 34, 211, 238; }
.plan-group.d1 { --dir-rgb: 251, 113, 133; }
.plan-group.loop { --dir-rgb: 167, 139, 250; }
/* 分组头：整行压在方向色上，与车辆列表里的分组感一致 */
.pg-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 12rpx 0 4rpx;
}
/* 方向徽标：与车辆列表里的 .bus-dir 同一尺寸与着色规则 */
.pg-dir {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38rpx;
  padding: 0 12rpx;
  border-radius: 14rpx;
  font-size: 22rpx;
  font-weight: 800;
  letter-spacing: 0.3rpx;
}
.pg-dir.d0 {
  color: #67e8f9;
  background: rgba(6, 182, 212, 0.18);
  border: 2rpx solid rgba(34, 211, 238, 0.45);
}
.pg-dir.d1 {
  color: #fda4af;
  background: rgba(225, 29, 72, 0.18);
  border: 2rpx solid rgba(251, 113, 133, 0.45);
}
/* 环形线路：合并组徽标用独立紫罗兰色 */
.pg-dir.loop {
  color: #ddd6fe;
  background: rgba(139, 92, 246, 0.18);
  border: 2rpx solid rgba(167, 139, 250, 0.45);
}
.pg-count {
  flex: 0 0 auto;
  font-size: 20rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.46);
  white-space: nowrap;
}
.pg-rule {
  flex: 1;
  min-width: 16rpx;
  height: 1rpx;
  background: linear-gradient(90deg, rgba(var(--dir-rgb, 34, 211, 238), 0.45), rgba(255, 255, 255, 0));
}
.plan-row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 14rpx 14rpx 14rpx 16rpx;
  margin-top: 10rpx;
  border-radius: 16rpx;
  background: rgba(255, 255, 255, 0.035);
  border: 1rpx solid rgba(255, 255, 255, 0.06);
  border-left: 4rpx solid rgba(var(--dir-rgb, 34, 211, 238), 0.72);
  box-sizing: border-box;
  transition: background 0.18s, border-color 0.18s;
}
.plan-row:hover {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.1);
  border-left-color: rgba(var(--dir-rgb, 34, 211, 238), 0.95);
}
.plan-time {
  min-width: 0;
  font-size: 32rpx;
  font-weight: 800;
  line-height: 1;
  color: rgba(255,255,255,0.94);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.4rpx;
  white-space: nowrap;
}
/* 右列：发车时间在上、状态徽标在下；与车辆卡片右列（车速 + 时间）左右镜像 */
.plan-right {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  gap: 5rpx;
  padding-left: 4rpx;
}
/* 状态徽标：小胶囊放在时间下方，不抢主数据；pending=待发（琥珀）/ departed=已发（绿） */
.plan-badge {
  flex: 0 0 auto;
  padding: 2rpx 10rpx;
  border-radius: 999rpx;
  font-size: 18rpx;
  font-weight: 700;
  line-height: 1.4;
  border: 1rpx solid transparent;
}
.plan-badge.pending {
  color: #fcd34d;
  background: rgba(252, 211, 77, 0.14);
  border-color: rgba(252, 211, 77, 0.3);
}
.plan-badge.departed {
  color: #6ee7b7;
  background: rgba(16, 185, 129, 0.14);
  border-color: rgba(16, 185, 129, 0.32);
}
/* 左列：自编号 + 车型（车辆面板同排样式） */
.plan-left {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 5rpx;
}
/* 车辆自编号：沿用车辆面板 .bus-org 字体（34rpx / 800 / 主色），未知编号时压暗 */
.plan-org {
  font-size: 32rpx;
  line-height: 1.15;
  font-weight: 800;
  color: #f4fdff;
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.plan-org.unknown {
  color: rgba(255, 255, 255, 0.42);
}
/* 车辆型号：与实时车辆面板同款独立胶囊标签（🚌 + 型号），不再与自编号同行 */
.plan-model {
  align-self: flex-start;
  max-width: 100%;
  padding: 2rpx 12rpx;
  border-radius: 10rpx;
  font-size: 19rpx;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.68);
  background: rgba(255, 255, 255, 0.07);
  border: 1rpx solid rgba(255, 255, 255, 0.09);
  letter-spacing: 0.2rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  box-sizing: border-box;
}
/* 空态（该方向无班次 / 加载中）：图标徽章 + 文字居中，与折叠/出营提示同一套视觉语言 */
.plan-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  padding: 20rpx 0 16rpx;
}
/* 图标徽章：主题色描边 + 底，与折叠提示 .pft-badge 同源 */
.empty-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 84rpx;
  height: 84rpx;
  border-radius: 50%;
  background: rgba(var(--ac-rgb), 0.12);
  border: 2rpx solid rgba(var(--ac-rgb), 0.32);
}
.empty-icon {
  font-size: 40rpx;
  line-height: 1;
}
.empty-text {
  color: rgba(255, 255, 255, 0.55);
  font-size: 26rpx;
}
/* 全方向均空的合并空态卡片：铺满整张卡并居中，视觉更整体，避免两方向各挂一坨重复空态 */
.plan-empty.all {
  flex: 1 1 auto;
  min-height: 200rpx;
  margin: 4rpx 0 8rpx;
  border-radius: 24rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 1rpx solid rgba(255, 255, 255, 0.08);
}
.plan-empty.all .empty-badge {
  width: 104rpx;
  height: 104rpx;
}
.plan-empty.all .empty-icon {
  font-size: 52rpx;
}

/* 统一面板风格：大号白色标题 + 细线分区 */
.plan-title { font-size: 34rpx; font-weight: 800; letter-spacing: 0.5rpx; text-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.3); }

/* ---- 手机端（≤720px）：与车辆面板同一套顶栏结构 ----
   注意：本组件是 <style scoped>，手机端样式必须写在这里，
   宿主 map.vue 的 .plan-side .plan-title { display:none } 作用不到组件内部。 */
@media (max-width: 720px) {
  .plan-head {
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    min-height: 48rpx;
    margin-bottom: 4rpx;
    gap: 8rpx;
  }
  .panel-title-row { flex: 1 1 auto; min-width: 0; gap: 8rpx; flex-wrap: wrap; }
  .plan-title { display: none; }
  .panel-count { font-size: 20rpx; padding: 2rpx 10rpx; }
  .panel-title-row .pli-companies {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    flex-wrap: nowrap;
  }
  .plan-actions { gap: 8rpx; }
  .plan-export { font-size: 24rpx; padding: 0 18rpx; }
  /* ---- 移动端字号统一放大（1rpx≈0.5px，原 18~22rpx 在手机上仅 9~11px 偏小） ---- */
  .pli-badge { font-size: 26rpx; height: 36rpx; padding: 0 16rpx; }
  .org-no { font-size: 28rpx; }
  .org-name { font-size: 22rpx; }
  .pg-dir { font-size: 24rpx; }
  .pg-count { font-size: 24rpx; }
  .plan-org { font-size: 38rpx; }
  .plan-model { font-size: 24rpx; }
  .plan-time { font-size: 36rpx; }
  .plan-badge { font-size: 21rpx; }
  .ds-chip { font-size: 24rpx; height: 44rpx; padding: 0 16rpx; }
  .ds-sep { font-size: 25rpx; }
  .empty-text { font-size: 28rpx; }
}


/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .pft-badge, .ost-badge { width: 112rpx !important; height: 112rpx !important; }
  .pft-icon { font-size: 56rpx !important; }
  .ost-icon { font-size: 56rpx !important; }
  .ost-text { font-size: 32rpx !important; }
  .pft-text { font-size: 33rpx !important; }
  .empty-badge { width: 96rpx !important; height: 96rpx !important; }
  .plan-empty.all .empty-badge { width: 116rpx !important; height: 116rpx !important; }
  .empty-icon { font-size: 44rpx !important; }
  .plan-empty.all .empty-icon { font-size: 56rpx !important; }
  .pli-badge { font-size: 31rpx !important; }
  .org-no { font-size: 33rpx !important; }
  .org-name { font-size: 27rpx !important; }
  .pg-dir { font-size: 29rpx !important; }
  .pg-count { font-size: 29rpx !important; }
  .plan-badge { font-size: 26rpx !important; }
  .plan-model { font-size: 27rpx !important; }
  .ds-chip { font-size: 29rpx !important; height: 48rpx !important; }
  .ds-sep { font-size: 29rpx !important; }
  .empty-text { font-size: 35rpx !important; }
  .plan-export { font-size: 29rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
/* 出营或未到营运时间：居中图标徽章 + 文案，与折叠提示同一视觉语言 */
.off-service-tip {
  /* 吃掉 .plan-body 的全部剩余高度，空态卡片铺满整张卡，下方不留白 */
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 22rpx;
  padding: 32rpx 16rpx;
  margin: 4rpx 0 8rpx;
  border-radius: 24rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 1rpx solid rgba(255, 255, 255, 0.08);
}
/* 图标徽章：主题色描边 + 底，与折叠提示 .pft-badge 同源 */
.ost-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 96rpx;
  height: 96rpx;
  border-radius: 50%;
  background: rgba(var(--ac-rgb), 0.14);
  border: 2rpx solid rgba(var(--ac-rgb), 0.4);
  box-shadow: 0 0 24rpx rgba(var(--ac-rgb), 0.2);
}
.ost-icon {
  font-size: 48rpx;
  line-height: 1;
}
.ost-text {
  font-size: 26rpx;
  color: rgba(255, 255, 255, 0.55);
  text-align: center;
  line-height: 1.4;
}

/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {

  .ost-badge { width: 112rpx !important; height: 112rpx !important; }
  .ost-icon { font-size: 56rpx !important; }
  .ost-text { font-size: 32rpx !important; }

  .pft-badge { width: 112rpx !important; height: 112rpx !important; }
  .pft-icon { font-size: 56rpx !important; }
  .pft-text { font-size: 33rpx !important; }

  .empty-badge { width: 96rpx !important; height: 96rpx !important; }
  .plan-empty.all .empty-badge { width: 116rpx !important; height: 116rpx !important; }
  .empty-icon { font-size: 44rpx !important; }
  .plan-empty.all .empty-icon { font-size: 56rpx !important; }

  .pli-badge { font-size: 31rpx !important; }
  .org-no { font-size: 33rpx !important; }
  .org-name { font-size: 27rpx !important; }
  .pg-dir { font-size: 29rpx !important; }
  .pg-count { font-size: 29rpx !important; }
  .plan-badge { font-size: 26rpx !important; }
  .plan-model { font-size: 27rpx !important; }
  .ds-chip { font-size: 29rpx !important; height: 48rpx !important; }
  .ds-sep { font-size: 29rpx !important; }
  .empty-text { font-size: 35rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
