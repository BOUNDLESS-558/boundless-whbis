<template>
  <!-- 发车时刻表面板：挂在地图右侧栏、实时车辆面板下方，独立成块可折叠。
       上行与下行同时列出（各一组），不再随控制卡视角二选一；
       版式与车辆面板同出一辙（标题行含公司徽标胶囊 + 列表），字号完全对齐：
       标题 30rpx / 方向徽标 20rpx / 主数据 34rpx / 次要 24rpx / 提示 20rpx / 空态 26rpx -->
  <view class="boundless-plans" :class="{ 'boundless-folded': collapsed }">
    <!-- 标题栏：单行锁定不换行。[标题] 左区；[折叠] 胶囊按钮右区固定宽度。刷新/导出已挪到面板内部工具行（见下方 plan-tools-row）；营运公司胶囊同样在面板内部（见下方 plan-org-row） -->
    <view class="boundless-plan-head">
      <view class="boundless-plan-title">发车时刻</view>
      <view class="boundless-plan-actions">
        <view class="boundless-ph-fold" :class="{ 'boundless-folded': collapsed }" @click="collapsed = !collapsed" :title="collapsed ? '展开' : '折叠'">▾</view>
      </view>
    </view>

    <!-- 折叠态提示：居中的图标徽章 + 文案卡片，与实时车辆面板（LineMap.vue）同一规格 -->
    <view class="boundless-plan-folded-tip" v-if="collapsed">
      <view class="boundless-pft-badge">
        <text class="boundless-pft-icon">🚏</text>
      </view>
      <text class="boundless-pft-text">点击右侧「展开」查看发车时刻</text>
    </view>
    <view class="boundless-plan-body" v-show="!collapsed">
      <!-- 顶部一行：营运公司徽标（左，单行横向滚动，占据剩余宽度）+ 刷新/导出胶囊（右，不被压缩） -->
      <view class="boundless-plan-top-row">
        <view class="boundless-plan-org-row" v-if="operatorCompanies.length || orgBadge">
          <view class="boundless-org-tag" v-for="c in operatorCompanies" :key="c.no" :title="`${c.label}（双击定位到线路库）`" @dblclick="goCompany(c)">
            <text class="boundless-org-no">{{ c.no }}</text>
            <text class="boundless-org-name">{{ c.short }}</text>
          </view>
          <view class="boundless-org-tag boundless-foreign" v-if="orgBadge" :title="`${orgBadge.full}（双击定位到线路库）`" @dblclick="goCompany(orgBadge)">
            <image class="boundless-org-logo" :src="companyLogo" mode="aspectFit" />
            <text class="boundless-org-name">{{ orgBadge.label }}</text>
          </view>
        </view>
        <view class="boundless-plan-tools-row">
          <view class="boundless-tool-badge" :class="{ 'boundless-busy': loading }" @click="loadPlan()" title="刷新发车时刻">
            <text class="boundless-tb-ico" :class="{ 'boundless-spin': loading }">↻</text>
            <text class="boundless-tb-txt">刷新</text>
          </view>
          <view class="boundless-tool-badge" :class="{ 'boundless-disabled': !totalCount }" @click="copyPlans" :title="copyTitle">
            <text class="boundless-tb-ico">📤</text>
            <text class="boundless-tb-txt">导出</text>
          </view>
        </view>
      </view>
      <!-- 所有方向均无班次：合并为一张居中的空态卡片，避免上下行各自重复一坨空态提示 -->
      <view class="boundless-plan-empty boundless-all" v-if="allEmpty">
          <view class="boundless-empty-badge">
            <text class="boundless-empty-icon">{{ loading ? '⏳' : '🚏' }}</text>
          </view>
          <text class="boundless-empty-text">{{ loading ? '时刻表加载中…' : (sourceUnsupported ? '当前数据源不提供计划发车时刻' : (isLoop ? '暂无环形计划发车数据' : '暂无计划发车数据')) }}</text>
        </view>
        <template v-else>
        <view class="boundless-plan-group" v-for="g in groups" :key="g.key" :class="g.loop ? 'boundless-loop' : 'boundless-d' + g.dir">
          <!-- 分组头：方向徽标（与车辆列表的 .bus-dir 同一尺寸与着色） + 该方向班次数 -->
          <view class="boundless-pg-head">
            <text class="boundless-pg-dir" :class="g.loop ? 'boundless-loop' : 'boundless-d' + g.dir">{{ g.label }}</text>
            <text class="boundless-pg-count">{{ g.plans.length }} 班</text>
            <view class="boundless-pg-rule"></view>
          </view>

          <view class="boundless-plan-row" v-for="(p, i) in g.plans" :key="planKey(p)" @mouseenter="showPlanTip($event, p, g)" @mouseleave="hidePlanTip">
            <!-- 左列：自编号 + 车型（沿用车辆面板字体与 🚌 图标）；右列：发车时间 + 状态徽标 -->
            <view class="boundless-plan-left">
              <text class="boundless-plan-org" v-if="p.bus">{{ fmtNo(p.bus) }}</text>
              <text class="boundless-plan-org boundless-unknown" v-else>未知编号</text>
              <text class="boundless-plan-model" v-if="p.bus && busModel(p.bus)">{{ busModel(p.bus) }}</text>
            </view>
            <view class="boundless-plan-right">
              <text class="boundless-plan-time">{{ p.planStartTime || '--' }}</text>
              <text class="boundless-plan-badge boundless-departed" v-if="planStatus(p) === 'departed'">已发</text>
              <text class="boundless-plan-badge boundless-pending" v-else-if="planStatus(p) === 'pending'">待发</text>
            </view>
          </view>

          <view class="boundless-plan-empty" v-if="!g.plans.length">
            <view class="boundless-empty-badge">
              <text class="boundless-empty-icon">{{ loading ? '⏳' : '🚏' }}</text>
            </view>
            <text class="boundless-empty-text">{{ loading ? '时刻表加载中…' : (g.loop ? '暂无环形计划发车数据' : '暂无' + g.name + '计划发车数据') }}</text>
          </view>
        </view>
        </template>
    </view>
  </view>
</template>

<script>
import { boundlessFetch, decryptBusId, onBusIdReady, isBusIdReady } from "../utils/api.ts"
import { buildLineCode } from '../config.js'
import { isLoopLine, foreignLineOf } from "../utils/lineIndex.ts"
import { copyTable } from "../utils/clipboard.ts"
import { formatBusNo, getBusModel, onBusNumberReady, getBrand } from "../utils/busNumber.ts"
import { orgCompanyOf } from "../utils/speedRank.ts"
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
      // 当前数据源不提供计划发车时刻（如掌上公交）：true 时列表区显示专门空态，且不再发请求
      sourceUnsupported: false,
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
    // 是否非集团线路（蔡城 / 木兰 / 协力 / 新洲 / 汉奇，走掌上公交数据源）
    isForeignLine() {
      // 以非集团台账为准（P 前缀由木兰 / 协力共用，不能只看号段）
      return !!foreignLineOf(this.lineNo) || !!foreignLineOf(this.lineName)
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
      // 发车时刻走武汉公交官方 /detailPlanTime（仅集团线路）；非集团线路走掌上公交，
      // 该数据源不提供计划发车时刻，下面直接给空态。实时车辆同理按线路类型分流。
      // 回到支持的数据源：清掉「源不支持」标记，走正常拉取
      this.sourceUnsupported = false
      // 非集团线路走掌上公交：该数据源不提供计划发车时刻，直接显示空态，避免两方向失败 toast
      if (this.isForeignLine) {
        // 清空两个方向的班次
        this.plansByDir = { 0: [], 1: [] }
        // 标记数据源不支持
        this.sourceUnsupported = true
        // 结束加载态
        this.loading = false
        // 不再请求官方接口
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
.boundless-plans {
  display: flex;
  flex-direction: column;
  /* 宿主（.plan-side）给高度：标题行固定，班次列表吃掉余下空间并自己滚 */
  flex: 1 1 auto;
  min-height: 0;
}
/* ---- 标题栏：与车辆面板 .panel-header 同构（标题左置 + 右操作键） ----
     强制单行不换行：标题 flex:1 吃掉剩余空间，胶囊按钮组固定宽度 flex-shrink:0。
     线路号徽章与数量徽章已移除（手机端分档栏已带名称与数量，PC 端线路名在控制卡） */
.boundless-plan-head {
  flex-shrink: 0;
  display: flex;
  flex-flow: row nowrap;
  align-items: center;
  gap: 12rpx;
  overflow: hidden;
  margin-bottom: 8rpx;
}
.boundless-plan-title {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 30rpx;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.96);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
}
/* 营运公司胶囊：与实时车辆面板（LineMap.vue）逐字同款，全站统一。
   中性玻璃底 + 金色文字圆角胶囊（集团文字胶囊 / 非集团 Logo+文字胶囊），与标题、按钮同行呈现 */
.boundless-org-tag {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-width: 0;
  cursor: pointer;
  height: 40rpx;
  padding: 0 16rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.06);
  border: 1rpx solid rgba(251, 191, 36, 0.32);
  white-space: nowrap;
  box-sizing: border-box;
  transition: background 0.18s, border-color 0.18s;
}
.boundless-org-tag:hover {
  background: rgba(251, 191, 36, 0.14);
  border-color: rgba(251, 191, 36, 0.55);
}
.boundless-org-name {
  font-size: 20rpx;
  line-height: 1;
  font-weight: 700;
  color: #fde68a;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.boundless-org-logo {
  width: 28rpx;
  height: 28rpx;
  border-radius: 50%;
  margin-right: 10rpx;
  flex-shrink: 0;
}
.boundless-org-tag.boundless-foreign {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.18);
}
.boundless-org-tag.boundless-foreign .boundless-org-name {
  color: rgba(255, 255, 255, 0.9);
  font-weight: 700;
}
/* 集团公司序号徽章：金色圆形数字，与实时车辆面板（LineMap.vue .org-no）同款 */
.boundless-org-no {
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
/* 面板内部工具行：刷新/导出合并为同一个金色玻璃胶囊，单独一行靠右，与营运公司徽标 .org-tag 同款造型 */
.boundless-plan-tools-row {
  flex-shrink: 0;
  display: flex;
  flex-flow: row nowrap;
  align-items: center;
  justify-content: center;
  width: fit-content;
  height: 40rpx;
  margin-left: auto;
  margin-bottom: 10rpx;
  border-radius: 999rpx;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.06);
  border: 1rpx solid rgba(251, 191, 36, 0.32);
  box-sizing: border-box;
}
/* 胶囊内的单个按钮：透明底，悬停时整段高亮，按钮之间用金色细线分隔 */
.boundless-tool-badge {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  cursor: pointer;
  height: 100%;
  padding: 0 16rpx;
  background: transparent;
  white-space: nowrap;
  box-sizing: border-box;
  transition: background 0.18s, transform 0.12s;
}
.boundless-tool-badge + .boundless-tool-badge {
  border-left: 1rpx solid rgba(251, 191, 36, 0.4);
}
.boundless-tool-badge:hover {
  background: rgba(251, 191, 36, 0.16);
}
.boundless-tool-badge:active {
  transform: scale(0.95);
}
.boundless-tool-badge.boundless-disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.boundless-tool-badge.boundless-busy {
  opacity: 0.6;
}
/* 徽章内图标/文字：与公司徽标文字同色金色 */
.boundless-tb-ico {
  font-size: 20rpx;
  line-height: 1;
  color: #fde68a;
}
.boundless-tb-ico.boundless-spin {
  animation: plan-spin 0.9s linear infinite;
}
.boundless-tb-txt {
  font-size: 20rpx;
  font-weight: 700;
  color: #fde68a;
  letter-spacing: 0.5rpx;
}
/* 营运公司徽章行：面板内单行横向排列不换行；超出时横向滚动（隐藏滚动条），徽章不被压缩；内容未超宽时居中展示 */
/* 徽标行：套同一张玻璃卡片（圆角+浅色底），不再是裸露浮动的胶囊，和实时车辆面板的 .info-row 质感一致 */
.boundless-plan-org-row {
  flex-shrink: 0;
  display: flex;
  flex-flow: row nowrap;
  align-items: center;
  justify-content: safe center;
  gap: 10rpx;
  margin-bottom: 12rpx;
  padding: 10rpx 12rpx;
  border-radius: 12rpx;
  background: rgba(255, 255, 255, 0.03);
  overflow-x: auto;
  white-space: nowrap;
  scrollbar-width: none;
}
/* 隐藏 WebKit 内核下的横向滚动条 */
.boundless-plan-org-row::-webkit-scrollbar {
  display: none;
}
/* 徽章行内每枚胶囊保持自然宽度 */
.boundless-plan-org-row .boundless-org-tag {
  flex: 0 0 auto;
}
/* 顶部一行：营运公司徽标 + 刷新/导出收进同一张玻璃胶囊（统一背景/边框/圆角），
   内部用金色细线分隔两段，不再是各自悬浮的两枚独立胶囊，与实时车辆面板 .panel-top-row 同款造型 */
.boundless-plan-top-row {
  flex-shrink: 0;
  display: flex;
  flex-flow: row nowrap;
  align-items: stretch;
  height: 40rpx;
  margin-bottom: 12rpx;
  border-radius: 20rpx;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.06);
  border: 1rpx solid rgba(251, 191, 36, 0.32);
  box-sizing: border-box;
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.09), 0 6rpx 18rpx rgba(0, 0, 0, 0.22),
    0 0 0 1rpx rgba(251, 191, 36, 0.05);
}
.boundless-plan-top-row .boundless-plan-org-row {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  margin-bottom: 0;
  padding: 0 16rpx;
  gap: 0;
  border-radius: 0;
  background: transparent;
  /* 水平居中（内容超宽时 safe 回退为起始对齐，仍可横向滚动）；垂直方向与胶囊同高居中 */
  justify-content: safe center;
  align-items: center;
}
.boundless-plan-top-row .boundless-plan-org-row .boundless-org-tag {
  height: auto;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: 0;
  transition: opacity 0.18s;
}
.boundless-plan-top-row .boundless-plan-org-row .boundless-org-tag:hover {
  background: transparent;
  border-color: transparent;
  opacity: 0.8;
}
/* 胶囊内的集团分公司序号圆牌：缩小到与 40rpx 胶囊相称的尺寸，保住金色圆形徽标的识别度 */
.boundless-plan-top-row .boundless-plan-org-row .boundless-org-no {
  width: 28rpx;
  height: 28rpx;
  margin-right: 8rpx;
  font-size: 19rpx;
  box-shadow: 0 2rpx 6rpx rgba(251, 191, 36, 0.45), inset 0 1rpx 0 rgba(255, 255, 255, 0.6);
}
.boundless-plan-top-row .boundless-plan-org-row .boundless-org-tag + .boundless-org-tag {
  margin-left: 10rpx;
  padding-left: 10rpx;
  border-left: 1rpx solid rgba(251, 191, 36, 0.4);
}
.boundless-plan-top-row .boundless-plan-tools-row {
  flex: 0 0 auto;
  height: 100%;
  margin-left: 0;
  margin-bottom: 0;
  background: transparent;
  border: none;
  border-radius: 0;
}
/* 仅当左侧确有公司徽标行时才加分隔线，避免徽标缺失时胶囊左边出现多余竖线 */
.boundless-plan-org-row + .boundless-plan-tools-row {
  border-left: 1rpx solid rgba(251, 191, 36, 0.4);
}
/* 标题栏右侧操作区：导出 + 折叠并排，胶囊按钮组固定宽度右对齐，任何情况下不换行 */
.boundless-plan-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6rpx;
  margin-left: auto;
  flex-flow: row nowrap;
}
@keyframes plan-spin {
  to { transform: rotate(360deg); }
}
.boundless-panel-meta {
  order: 2;
  flex: 0 0 100%;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
  padding: 2rpx 0 0;
}
.boundless-meta-label {
  flex: 0 0 auto;
  font-size: 18rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.38);
  letter-spacing: 0.5rpx;
}
/* 折叠态提示：居中的图标徽章 + 文案卡片，与实时车辆面板（LineMap.vue .panel-folded-tip）同一规格 */
.boundless-plan-folded-tip {
  /* 与实时车辆面板 .panel-folded-tip 同规格：吃掉标题行以下的全部高度，
     空态卡片铺满整卡，不留大片空白（旧版缺 flex 导致只按内容高度，下方空一截） */
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 22rpx;
  padding: 24rpx 16rpx;
  margin: 4rpx 0 8rpx;
  border-radius: 24rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 1rpx solid rgba(255, 255, 255, 0.08);
}
/* 图标徽章：主题色描边 + 底，与全站主题色语言一致 */
.boundless-pft-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 96rpx;
  height: 96rpx;
  border-radius: 50%;
  background: rgba(var(--boundless-ac-rgb), 0.14);
  border: 2rpx solid rgba(var(--boundless-ac-rgb), 0.4);
  box-shadow: 0 0 24rpx rgba(var(--boundless-ac-rgb), 0.2);
}
.boundless-pft-icon {
  font-size: 48rpx;
  line-height: 1;
}
.boundless-pft-text {
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.55);
  text-align: center;
  line-height: 1.4;
}
/* 折叠键：与导出按钮同款胶囊（▾ 字形居中），与按钮组视觉统一 */
.boundless-ph-fold {
  flex: 0 0 auto;
  min-width: 42rpx;
  height: 42rpx;
  padding: 0 12rpx;
  line-height: 42rpx;
  text-align: center;
  border-radius: 999rpx;
  font-size: 24rpx;
  color: rgba(255,255,255,0.8);
  background: rgba(255, 255, 255, 0.05);
  border: 1rpx solid rgba(255, 255, 255, 0.1);
  cursor: pointer;
  transition: transform 0.25s, background 0.2s;
}
.boundless-ph-fold:hover {
  background: rgba(var(--boundless-ac-rgb), 0.3);
}
.boundless-ph-fold.boundless-folded {
  transform: rotate(-90deg);
}
/* ---- 班次列表：上下行两组同屏，卡高不够时整块自己滚 ---- */
.boundless-plan-body {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  /* 滚到顶/底不要把惯性传给地图，也别让细滚动条压在时间数字上 */
  overscroll-behavior: contain;
}
/* 分组方向色变量：驱动班次卡片左侧方向色竖条 */
.boundless-plan-group.boundless-d0 { --boundless-dir-rgb: 34, 211, 238; }
.boundless-plan-group.boundless-d1 { --boundless-dir-rgb: 251, 113, 133; }
.boundless-plan-group.boundless-loop { --boundless-dir-rgb: 167, 139, 250; }
/* 分组头：整行压在方向色上，与车辆列表里的分组感一致 */
.boundless-pg-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 12rpx 0 4rpx;
}
/* 方向徽标：与车辆列表里的 .bus-dir 同一尺寸与着色规则 */
.boundless-pg-dir {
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
.boundless-pg-dir.boundless-d0 {
  color: #67e8f9;
  background: rgba(6, 182, 212, 0.18);
  border: 2rpx solid rgba(34, 211, 238, 0.45);
}
.boundless-pg-dir.boundless-d1 {
  color: #fda4af;
  background: rgba(225, 29, 72, 0.18);
  border: 2rpx solid rgba(251, 113, 133, 0.45);
}
/* 环形线路：合并组徽标用独立紫罗兰色 */
.boundless-pg-dir.boundless-loop {
  color: #ddd6fe;
  background: rgba(139, 92, 246, 0.18);
  border: 2rpx solid rgba(167, 139, 250, 0.45);
}
.boundless-pg-count {
  flex: 0 0 auto;
  font-size: 20rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.46);
  white-space: nowrap;
}
.boundless-pg-rule {
  flex: 1;
  min-width: 16rpx;
  height: 1rpx;
  background: linear-gradient(90deg, rgba(var(--boundless-dir-rgb, 34, 211, 238), 0.45), rgba(255, 255, 255, 0));
}
.boundless-plan-row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 16rpx 18rpx 16rpx 18rpx;
  margin-top: 10rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 1rpx solid rgba(255, 255, 255, 0.06);
  border-left: 6rpx solid rgba(var(--boundless-dir-rgb, 34, 211, 238), 0.72);
  box-sizing: border-box;
  transition: background 0.18s, border-color 0.18s, transform 0.12s;
}
.boundless-plan-row:hover {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.12);
  border-left-color: rgba(var(--boundless-dir-rgb, 34, 211, 238), 0.95);
  transform: translateX(2rpx);
}
.boundless-plan-time {
  min-width: 0;
  font-size: 34rpx;
  font-weight: 800;
  line-height: 1;
  color: rgba(255,255,255,0.96);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.5rpx;
  white-space: nowrap;
  text-shadow: 0 2rpx 8rpx rgba(0, 0, 0, 0.3);
}
/* 右列：发车时间在上、状态徽标在下；与车辆卡片右列（车速 + 时间）左右镜像 */
.boundless-plan-right {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  gap: 5rpx;
  padding-left: 4rpx;
}
/* 状态徽标：小胶囊放在时间下方，不抢主数据；pending=待发（琥珀）/ departed=已发（绿） */
.boundless-plan-badge {
  flex: 0 0 auto;
  padding: 2rpx 10rpx;
  border-radius: 999rpx;
  font-size: 18rpx;
  font-weight: 700;
  line-height: 1.4;
  border: 1rpx solid transparent;
}
.boundless-plan-badge.boundless-pending {
  color: #fcd34d;
  background: rgba(252, 211, 77, 0.14);
  border-color: rgba(252, 211, 77, 0.3);
}
.boundless-plan-badge.boundless-departed {
  color: #6ee7b7;
  background: rgba(16, 185, 129, 0.14);
  border-color: rgba(16, 185, 129, 0.32);
}
/* 左列：自编号 + 车型（车辆面板同排样式） */
.boundless-plan-left {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 5rpx;
}
/* 车辆自编号：沿用车辆面板 .bus-org 字体（36rpx / 800 / 主色），未知编号时压暗 */
.boundless-plan-org {
  font-size: 34rpx;
  line-height: 1.15;
  font-weight: 800;
  color: #f4fdff;
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  letter-spacing: 0.5rpx;
}
.boundless-plan-org.boundless-unknown {
  color: rgba(255, 255, 255, 0.42);
}
/* 车辆型号：与实时车辆面板同款独立胶囊标签（🚌 + 型号），不再与自编号同行 */
.boundless-plan-model {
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
/* 空态（该方向无班次 / 加载中）：卡片式图标徽章 + 文字居中 */
.boundless-plan-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  padding: 24rpx 0 16rpx;
}
/* 图标徽章：主题色描边 + 底，与折叠提示 .pft-badge 同源 */
.boundless-empty-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 96rpx;
  height: 96rpx;
  border-radius: 50%;
  background: linear-gradient(135deg, rgba(var(--boundless-ac-rgb), 0.2), rgba(var(--boundless-ac-rgb), 0.06));
  border: 3rpx solid rgba(var(--boundless-ac-rgb), 0.4);
  box-shadow: 0 0 28rpx rgba(var(--boundless-ac-rgb), 0.18);
}
.boundless-empty-icon {
  font-size: 44rpx;
  line-height: 1;
}
.boundless-empty-text {
  color: rgba(255, 255, 255, 0.6);
  font-size: 28rpx;
  font-weight: 500;
  letter-spacing: 0.5rpx;
  line-height: 1.5;
}
/* 全方向均空的合并空态卡片：铺满整张卡并居中，视觉更整体，避免两方向各挂一坨重复空态 */
.boundless-plan-empty.boundless-all {
  flex: 1 1 auto;
  min-height: 220rpx;
  margin: 4rpx 0 8rpx;
  border-radius: 28rpx;
  background: rgba(255, 255, 255, 0.03);
  border: 2rpx solid rgba(255, 255, 255, 0.06);
  padding: 40rpx 24rpx;
}
.boundless-plan-empty.boundless-all .boundless-empty-badge {
  width: 120rpx;
  height: 120rpx;
}
.boundless-plan-empty.boundless-all .boundless-empty-icon {
  font-size: 56rpx;
}

/* ---- 手机端（≤720px）：与车辆面板同一套顶栏结构 ----
   注意：本组件是 <style scoped>，手机端样式必须写在这里，
   宿主 map.vue 的 .plan-side .plan-title { display:none } 作用不到组件内部。
   标题栏保持单行不换行；公司徽标胶囊与标题、按钮同行 ---- */
@media (max-width: 720px) {
  .boundless-plan-head {
    justify-content: space-between;
    align-items: center;
    flex-flow: row nowrap;
    min-height: 48rpx;
    margin-bottom: 8rpx;
    gap: 8rpx;
    overflow: hidden;
  }
  .boundless-plan-title { display: none; }
  .boundless-plan-actions { gap: 6rpx; flex-shrink: 0; }
  .boundless-tool-badge { padding: 0 14rpx; height: 38rpx; min-width: 62rpx; white-space: nowrap; }
  .boundless-tb-txt { font-size: 24rpx; }
  /* 手机端公司徽标胶囊：字号缩小，紧凑排列 */
  .boundless-org-tag { height: 36rpx; padding: 0 12rpx; }
  .boundless-org-logo { width: 24rpx; height: 24rpx; margin-right: 6rpx; }
  .boundless-org-name { font-size: 22rpx; }
  /* 手机端集团序号圆徽同步缩小 */
  .boundless-org-no { width: 30rpx; height: 30rpx; font-size: 20rpx; margin-right: 6rpx; }
  .boundless-pg-dir { font-size: 24rpx; }
  .boundless-pg-count { font-size: 24rpx; }
  .boundless-plan-org { font-size: 38rpx; }
  .boundless-plan-model { font-size: 24rpx; }
  .boundless-plan-time { font-size: 36rpx; }
  .boundless-plan-badge { font-size: 21rpx; }
  .boundless-empty-text { font-size: 28rpx; }
}


/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .boundless-pft-badge { width: 112rpx !important; height: 112rpx !important; }
  .boundless-pft-icon { font-size: 56rpx !important; }
  .boundless-pft-text { font-size: 33rpx !important; }
  .boundless-empty-badge { width: 96rpx !important; height: 96rpx !important; }
  .boundless-plan-empty.boundless-all .boundless-empty-badge { width: 116rpx !important; height: 116rpx !important; }
  .boundless-empty-icon { font-size: 44rpx !important; }
  .boundless-plan-empty.boundless-all .boundless-empty-icon { font-size: 56rpx !important; }
  .boundless-org-name { font-size: 27rpx !important; }
  .boundless-pg-dir { font-size: 29rpx !important; }
  .boundless-pg-count { font-size: 29rpx !important; }
  .boundless-plan-badge { font-size: 26rpx !important; }
  .boundless-plan-model { font-size: 27rpx !important; }
  .boundless-empty-text { font-size: 35rpx !important; }
  .boundless-tool-badge { font-size: 29rpx !important; }
  .boundless-plan-org { font-size: 38rpx !important; }
  .boundless-plan-time { font-size: 38rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {

  .boundless-pft-badge { width: 112rpx !important; height: 112rpx !important; }
  .boundless-pft-icon { font-size: 56rpx !important; }
  .boundless-pft-text { font-size: 33rpx !important; }

  .boundless-empty-badge { width: 96rpx !important; height: 96rpx !important; }
  .boundless-plan-empty.boundless-all .boundless-empty-badge { width: 116rpx !important; height: 116rpx !important; }
  .boundless-empty-icon { font-size: 44rpx !important; }
  .boundless-plan-empty.boundless-all .boundless-empty-icon { font-size: 56rpx !important; }

  .boundless-org-name { font-size: 27rpx !important; }
  .boundless-pg-dir { font-size: 29rpx !important; }
  .boundless-pg-count { font-size: 29rpx !important; }
  .boundless-plan-badge { font-size: 26rpx !important; }
  .boundless-plan-model { font-size: 27rpx !important; }
  .boundless-empty-text { font-size: 35rpx !important; }
  .boundless-tool-badge { font-size: 26rpx !important; min-width: 62rpx !important; }
  /* 顶部胶囊内的分公司圆牌：胶囊本体只有 40rpx 高，覆盖上面的全局字号强升，否则文字会溢出圆牌 */
  .boundless-plan-top-row .boundless-plan-org-row .boundless-org-no { width: 32rpx !important; height: 32rpx !important; font-size: 19rpx !important; }
  .boundless-plan-top-row .boundless-plan-org-row .boundless-org-name { font-size: 24rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
