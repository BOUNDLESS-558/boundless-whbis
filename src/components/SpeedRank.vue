<template>
  <!-- 数据中心：集成进全市视图的常规流式面板，整块内容在内部滚动。
       标题行整行可折叠；grip 单独拖动、操作区 stop 避免误触；
       四档：车速榜 / 营运明细 / 月度归档 / 查车（由宿主页具名插槽提供） -->
  <view class="boundless-rank-card boundless-dc-panel" :class="{ 'boundless-folded': folded, 'boundless-stacked': stacked }" :style="cardStyle" :resize-axis="resizeAxis" :resize-key="resizeKey">
    <!-- ① 概览条：拖柄 + 大标题 + 副标题 + 折叠 / 关闭（导出已移入「榜单设置」行） -->
    <view class="boundless-dc-head" :title="folded ? '展开数据中心' : '折叠数据中心'" @click="toggleFold">
      <text class="boundless-rk-grip boundless-dc-grip" title="按住标题栏任意位置拖动面板（位置自动记忆）" @click.stop>⣿</text>
      <view class="boundless-dc-head-main">
        <text class="boundless-dc-title">📊 数据中心</text>
        <text class="boundless-dc-sub">{{ subText }}</text>
      </view>
      <view class="boundless-dc-head-ops boundless-fd-nodrag" @click.stop>
        <view class="boundless-dc-icon boundless-fold-btn" :class="{ 'boundless-folded': folded }" :title="folded ? '展开' : '折叠'" @click="toggleFold">▾</view>
        <view class="boundless-dc-icon" title="关闭" @click="$emit('close')">✕</view>
      </view>
    </view>

    <view v-show="!folded" class="boundless-dc-body">
      <!-- ② 档位导航：图标在上、文字在下的大号胶囊卡 -->
      <view class="boundless-dc-tabs">
        <view class="boundless-dc-tab" :class="{ 'boundless-on': tab === 'live' }" @click="onTab('live')">
          <text class="boundless-dc-tab-ico">🏁</text>
          <text class="boundless-dc-tab-txt">车速榜</text>
        </view>
        <view class="boundless-dc-tab" :class="{ 'boundless-on': tab === 'archive' }" @click="onTab('archive')">
          <text class="boundless-dc-tab-ico">🗂</text>
          <text class="boundless-dc-tab-txt">月度归档</text>
        </view>
        <view class="boundless-dc-tab" :class="{ 'boundless-on': tab === 'org' }" @click="onTab('org')">
          <text class="boundless-dc-tab-ico">🔍</text>
          <text class="boundless-dc-tab-txt">查车</text>
        </view>
        <view class="boundless-dc-tab" :class="{ 'boundless-on': tab === 'ops' }" @click="onTab('ops')">
          <text class="boundless-dc-tab-ico">📋</text>
          <text class="boundless-dc-tab-txt">营运明细</text>
        </view>
      </view>

      <block v-if="tab === 'live'">
        <!-- ③-0 榜单设置：横向胶囊标题条（标题 + 当前摘要 + 导出），不再可折叠；
             下方控制行常驻，档位切换即时生效 -->
        <view class="boundless-dc-ctl">
          <view class="boundless-dc-ctl-head boundless-fd-nodrag">
            <text class="boundless-dc-sec-ico">🎛</text>
            <text class="boundless-dc-sec-title">榜单设置</text>
            <text class="boundless-dc-sec-sum">{{ ctlSummary }}</text>
          </view>
          <!-- ③ 控制行：分组标签 + 胶囊控件，窄屏可折行 -->
          <view class="boundless-dc-controls">
          <view class="boundless-dc-group">
            <text class="boundless-dc-group-label">榜单维度</text>
            <view class="boundless-dc-seg">
              <view class="boundless-dc-seg-btn" :class="{ 'boundless-on': mode === 'bus' }" @click="onMode('bus')">🚌 单车榜</view>
              <view class="boundless-dc-seg-btn" :class="{ 'boundless-on': mode === 'line' }" @click="onMode('line')">🛣 线路榜</view>
            </view>
          </view>
          <view class="boundless-dc-group boundless-dc-group-line" v-if="mode === 'line'">
            <text class="boundless-dc-group-label">线路号</text>
            <view class="boundless-dc-line-query">
              <input
                class="boundless-dc-line-input"
                v-model="lineNo"
                type="text"
                placeholder="输入线路号，如 337"
                confirm-type="search"
                @input="onLineTyping"
                @confirm="onLineInput"
              />
              <text class="boundless-rk-line-go boundless-dc-line-go" :class="{ 'boundless-busy': lineFetching }" @click="onLineInput">{{ lineFetching ? '⏳ 查询中' : '🔍 查询' }}</text>
            </view>
          </view>
          <view class="boundless-dc-group">
            <text class="boundless-dc-group-label">榜单容量</text>
            <view class="boundless-dc-seg boundless-dc-seg-limits">
              <view
                v-for="n in limits"
                :key="n"
                class="boundless-dc-seg-btn"
                :class="{ 'boundless-on': limit === n }"
                @click="onLimit(n)"
              >🏅 前 {{ n }} 名</view>
            </view>
          </view>
          <!-- 导出：放在榜单设置的展开内容里，与控件同属一层；档位（文字 / Excel / 图片）
               与全站共享，仅实时榜档可用。点胶囊不触发榜单设置折叠。 -->
          <view class="boundless-dc-ctl-export-row" @click.stop>
            <text class="boundless-dc-ctl-export-tip">导出当前榜单</text>
            <CopyPill label="导出" :disabled="!hasData" @copy="copyRank" />
          </view>
          </view>
        </view>

        <!-- 内容区：榜单设置常驻显示，不再随折叠收起；
             营运明细已独立为第 4 档标签页，不在这里渲染。
             四个空态与榜单构成连续的 v-if / v-else-if 链，不可拆开 -->
        <view class="boundless-dc-content">
          <view class="boundless-rank-empty boundless-dc-empty" v-if="mode === 'line' && !lineNo.trim()">
            <text class="boundless-dc-empty-ico">🔢</text>
            <text class="boundless-dc-empty-txt">输入线路号，查看该线路车辆的营运车速（高→低）</text>
          </view>
          <view class="boundless-rank-empty boundless-dc-empty" v-else-if="mode === 'line' && lineFetching">
            <text class="boundless-dc-empty-ico">⏳</text>
            <text class="boundless-dc-empty-txt">正在查询 {{ lineNo }} 路的在运车辆…</text>
          </view>
          <view class="boundless-rank-empty boundless-dc-empty" v-else-if="lineNo.trim() && !hasData && !busy">
            <text class="boundless-dc-empty-ico">🚌</text>
            <text class="boundless-dc-empty-txt">{{ lineNo }} 路当前无在运车辆（{{ lineStampText }}）</text>
          </view>
          <view class="boundless-rank-empty boundless-dc-empty" v-else-if="!hasData">
            <text class="boundless-dc-empty-ico">🚌</text>
            <text class="boundless-dc-empty-txt">{{ busy ? '全网扫描中，稍候即可看到榜单…' : '还没有全市车辆快照，点控制卡的「↻ 重扫」拉取' }}</text>
          </view>

          <view class="boundless-rank-list boundless-dc-list" v-else>
            <view
              class="boundless-rank-row boundless-dc-row"
              v-for="r in rows"
              :key="r.busId"
              :class="{ 'boundless-top1': r.rank === 1, 'boundless-top2': r.rank === 2, 'boundless-top3': r.rank === 3 }"
              @click="$emit('pick', r.bus)"
            >
              <!-- 名次徽章：前三名金银铜高亮 -->
              <view class="boundless-dc-rank">
                <text class="boundless-dc-rank-no">{{ r.rank }}</text>
              </view>
              <!-- 主信息：线路 / 方向 / 自编号，走向 · 公司 · 时刻 -->
              <view class="boundless-dc-main">
                <view class="boundless-dc-line1">
                  <text class="boundless-dc-line-no">{{ r.no }}</text>
                  <text class="boundless-dc-line-unit">路</text>
                  <text class="boundless-dc-dir" :class="'boundless-d' + r.dir">{{ r.dir === 0 ? '上行' : '下行' }}</text>
                  <text class="boundless-dc-org" :title="r.orgId ? (fmtNo(r.orgId) + ' · ' + (busModel(r.orgId) || '车型未知')) : '编号还原中'">{{ r.orgId ? fmtNo(r.orgId) : '编号还原中' }}</text>
                </view>
                <view class="boundless-dc-line2">
                  <text class="boundless-dc-route" :title="r.routeText">{{ r.routeText }}</text>
                  <text class="boundless-dc-sep">·</text>
                  <text class="boundless-dc-company" :title="r.company">{{ shortCompany(r.company) }}</text>
                  <text class="boundless-dc-sep">·</text>
                  <text class="boundless-dc-time">{{ r.time }}</text>
                </view>
              </view>
              <!-- 大号车速数字 + 分档色条 + 漂移警示 -->
              <view class="boundless-dc-speed-wrap">
                <text class="boundless-dc-band" :style="{ background: bandColor(r.band) }"></text>
                <text class="boundless-dc-speed">{{ r.speed }}</text>
                <text class="boundless-dc-unit">km/h</text>
                <text class="boundless-dc-drift" v-if="r.drift" title="速度异常，疑似 GPS 漂移">⚠</text>
              </view>
            </view>
            <view class="boundless-rank-foot boundless-dc-foot">
              <text>{{ mode === 'line' ? lineNo + ' 路在运车辆车速从高到低 · 共 ' + lineTotal + ' 辆 · 点行定位' : '按当前快照车速从高到低排序 · 点行看详情并定位' }}</text>
              <text v-if="driftCount" class="boundless-rank-foot-warn boundless-dc-foot-warn">⚠ {{ driftCount }} 辆疑似 GPS 漂移（&gt;{{ driftSpeed }} km/h），保留仅供参考</text>
            </view>
          </view>
        </view>
      </block>
      <!-- 月度归档：读静态 JSON 回看历史月份 -->
      <OpsArchive v-if="tab === 'archive'" />
      <!-- 自编号查车：UI 由宿主页具名插槽提供 -->
      <view v-if="tab === 'org'" class="boundless-rank-org boundless-dc-org">
        <slot name="org" />
      </view>
      <!-- 营运明细：独立标签页，按日 / 按车辆双模式，含车辆档案搜索与分组列表 -->
      <view v-if="tab === 'ops'" class="boundless-rank-ops boundless-dc-ops">
        <DataPanel />
      </view>
    </view>
  </view>
</template>

<script>
import { RANK_LIMITS, DEFAULT_RANK_LIMIT, DRIFT_SPEED, rankBySpeed, rankByLine } from "../utils/speedRank.ts"
import { bindFloatDrag, createResizable } from "../utils/panel.ts"
import { SPEED_BANDS, fetchLineVehicles } from "../utils/cityBus.ts"
import { formatBusNo, getBusModel, onBusNumberReady, getBrand } from "../utils/busNumber.ts"
import { loadLineAsset, assetDir } from "../utils/lineAsset.ts"
import { distance } from "../utils/geo.ts"
import { copyTable } from "../utils/clipboard.ts"
import CopyPill from './CopyPill.vue'
import DataPanel from './DataPanel.vue'
import OpsArchive from './OpsArchive.vue'

const RANK_LIMIT_KEY = 'whbis:rank-limit'
const RANK_FOLD_KEY = 'whbis:rank-folded'
const RANK_MODE_KEY = 'whbis:rank-mode' // 'bus' 单车榜 / 'line' 线路榜
const RANK_LINE_KEY = 'whbis:rank-line-no' // 线路榜的线路号输入，二次打开恢复
const DATA_TAB_KEY = 'whbis:data-panel-tab' // live 车速榜 / archive 月度归档 / org 自编号查车 / ops 营运明细

export default {
  name: 'SpeedRank',
  components: { CopyPill, DataPanel, OpsArchive },
  props: {
    // 全市快照车辆（已去重）；父组件传入，本组件只读
    buses: { type: Array, default: () => [] },
    // 快照元信息 { at, count, ... }
    meta: { type: Object, default: null },
    busy: { type: Boolean, default: false },
    // 与自编号查车面板同时打开时压缩到上半区，避免两块浮窗重叠
    stacked: { type: Boolean, default: false },
    // 拖动后的位置 {x,y}（父组件持久化）；未拖动时为 null，走 CSS 默认定位
    pos: { type: Object, default: null },
    // 自由缩放：传入 resize-key 后，面板挂载时自动创建右下角拖拽手柄，支持改宽/改高并记忆
    resizeKey: { type: String, default: '' },
    // 缩放轴向：both=宽高均可调（默认），x=仅宽，y=仅高
    resizeAxis: { type: String, default: 'y' },
  },
  // 初始化榜单组件状态，包括档位、折叠态、线路查询与站点缓存
  data() {
    return {
      // 原「车速榜」改名「数据面板」，三档并列；默认停在车速榜，保留原有使用习惯
      tab: 'live',
      limits: RANK_LIMITS,
      limit: DEFAULT_RANK_LIMIT,
      mode: 'bus', // 'bus'=单车榜 / 'line'=线路榜（按线路号查在运车辆车速）
      lineNo: '', // 线路榜查询的线路号（本机记忆）
      folded: false,
      driftSpeed: DRIFT_SPEED,
      mapVersion: 0,
      _unbindDrag: null,
      // 线路榜「查询」的单线实时结果：{ lineNo, at, buses }。只对当前输入线路发请求（1~2 个），
      // 不碰全市快照；输入线路号变化时自动失效，回退到快照过滤。
      lineFetched: null,
      lineFetching: false,
      // 榜单设置（榜单维度/容量/线路号）常驻显示，不再折叠
      // 所处站点缓存：{ [线路号|方向]: [{stopName, latitude, longitude}] }
      // 与自编号查车同源（静态线路资产），榜单变化时异步预取，复制时同步取最近站
      stopCache: {},
    }
  },
  computed: {
    // 根据父组件传入的位置生成浮窗定位样式，未拖动时使用默认定位
    cardStyle() {
      if (!this.pos) return null
      return { left: this.pos.x + 'px', top: this.pos.y + 'px', right: 'auto' }
    },
    // 线路榜优先用「查询」按钮拉到的该线路实时结果；否则回退全市快照本地过滤
    lineSourceBuses() {
      const f = this.lineFetched
      if (!f) return this.buses
      // 只在查询到的线路号与当前输入一致时采用，避免换号后仍显示旧线路车
      const norm = (v) => String(v == null ? '' : v).trim().replace(/路$/, '').toUpperCase()
      const same = norm(this.lineNo) === norm(f.lineNo)
      return same ? f.buses : this.buses
    },
    // 按当前榜单模式计算排名结果，单车榜或线路榜
    result() {
      return this.mode === 'line'
        ? rankByLine(this.lineSourceBuses, this.lineNo, this.limit)
        : rankBySpeed(this.buses, this.limit)
    },
    // 标题副行按当前档位给出上下文：四档各自说清数据来源 / 作用域
    subText() {
      if (this.tab === 'archive') return '按自然月归档 · 静态回看'
      if (this.tab === 'org') return '按自编号尾号查车 · 基于当前全市快照'
      if (this.tab === 'ops') return '按日 / 按车辆查营运档案 · 优先 Vercel API'
      return this.mode === 'line'
        ? this.lineStampText + ' · 线路 ' + (this.lineNo || '—')
        : this.stampText + ' · 全局 ' + this.total + ' 辆'
    },
    // 返回当前榜单的名次行数据
    rows() { return this.result.rows },
    // 返回参与排名的车辆总数
    total() { return this.result.total },
    // 返回线路榜中该线路的在运车辆数
    lineTotal() { return this.result.lineTotal || 0 },
    // 判断当前榜单是否有数据
    hasData() { return this.result.hasData },
    // 返回疑似漂移车辆的数量
    driftCount() { return this.result.driftCount },
    // 明确标注「快照时刻」，不伪装成逐秒实时
    stampText() {
      if (!this.meta || !this.meta.at) return '尚未拉取快照'
      const at = new Date(this.meta.at)
      // 定义两位补零函数，用于格式化快照时刻
      const hh = (n) => String(n).padStart(2, '0')
      return `${hh(at.getHours())}:${hh(at.getMinutes())}:${hh(at.getSeconds())} 快照`
    },
    // 线路榜单线查询时刻：点过「查询」用该线路的实时拉取时刻，否则沿用全市快照
    lineStampText() {
      const f = this.lineFetched
      // 存在单线查询结果时格式化其查询时刻，否则沿用全市快照时刻
      if (f && f.at) {
        const at = new Date(f.at)
        // 定义两位补零函数，用于格式化单线查询时刻
        const hh = (n) => String(n).padStart(2, '0')
        return `${hh(at.getHours())}:${hh(at.getMinutes())}:${hh(at.getSeconds())} 单线查询`
      }
      return this.stampText
    },
    // 榜单设置折叠后的常驻摘要：说清当前选了什么，折叠态也能一眼看明白
    ctlSummary() {
      const mode = this.mode === 'line' ? '线路榜' : '单车榜'
      const parts = [mode]
      if (this.mode === 'line' && String(this.lineNo || '').trim()) {
        parts.push('线路 ' + String(this.lineNo).trim())
      }
      parts.push('前 ' + this.limit + ' 名')
      return parts.join(' · ')
    },
  },
  // 组件创建时从本地存储恢复上次档位、榜单维度与折叠状态
  created() {
    // 档位与折叠态本机记忆，下次开窗沿用
    try {
      const t = uni.getStorageSync(DATA_TAB_KEY)
      // 旧版三档里存过 ops：现在营运明细已并入 live，回落即可
      if (t === 'live' || t === 'ops') this.tab = 'live'
      else if (t === 'archive') this.tab = 'archive'
      else if (t === 'org') this.tab = 'org'
      const n = Number(uni.getStorageSync(RANK_LIMIT_KEY))
      if (RANK_LIMITS.includes(n)) this.limit = n
      this.folded = uni.getStorageSync(RANK_FOLD_KEY) === true
      const m = uni.getStorageSync(RANK_MODE_KEY)
      if (m === 'bus' || m === 'line') this.mode = m
      const ln = uni.getStorageSync(RANK_LINE_KEY)
      if (ln != null) this.lineNo = String(ln)
    } catch (e) { /* 存储不可用仅本次生效 */ }
  },
  // 组件挂载后同步折叠态、监听编号映射就绪并绑定浮窗拖动
  mounted() {
    // 组件可能因切视图被卸载重建：把本机恢复出来的折叠态立即同步给父组件
    this.$emit('fold', !!this.folded)
    // 完整编号映射加载完成后刷新显示
    onBusNumberReady(() => { this.mapVersion++ })
    // 整条标题栏拖动（不再只靠那个 16px 的小 grip）：位置交给父组件持久化。
    // bindFloatDrag 内部已在窄屏直接忽略，移动端整页布局不受影响。
    this.$nextTick(() => {
      const root = this.$el
      const head = root && root.querySelector('.boundless-dc-head')
      // 标题栏与根节点就绪时绑定浮窗拖动，位置变化上抛父组件
      if (head && root) {
        this._unbindDrag = bindFloatDrag(head, root, (pos, phase) => {
          this.$emit('move', pos, phase)
        })
      }
      // 自由缩放：挂右下角手柄，支持改宽/改高并记忆
      if (this.resizeKey && root) {
        this._setupResize()
      }
      // 列表行折叠：子组件 DataPanel 的折叠状态由自身管理，此处不主动干预
    })
  },
  // 组件卸载前解绑拖动并销毁缩放手柄
  beforeUnmount() {
    // 已绑定拖动时先解绑，避免残留监听
    if (this._unbindDrag) { this._unbindDrag(); this._unbindDrag = null }
    // 已创建缩放手柄时先销毁，避免重复挂载
    if (this._resizer) { this._resizer.destroy(); this._resizer = null }
  },
  watch: {
    // 榜单行变化时异步预取涉及线路的站点明细（复制到来的瞬间必须同步，不能等请求）
    rows: {
      immediate: true,
      // 监听榜单行变化，异步预取涉及线路的站点明细
      handler(rs) { this.prefetchStops(rs) },
    },
    // 折叠态变化时写入本地存储并通知父组件重新排布
    folded(v) {
      try { uni.setStorageSync(RANK_FOLD_KEY, !!v) } catch (e) { /* 忽略 */ }
      // 折叠后浮窗高度骤变，通知父组件重新量占位并重排全览
      this.$emit('fold', !!v)
    },
    // 档位切换时写入本地存储并通知父组件重新计算占位
    tab(v) {
      try { uni.setStorageSync(DATA_TAB_KEY, v) } catch (e) { /* 忽略 */ }
      // 档内容高度差异大，交给父组件重排占位的图层避让
      this.$nextTick(() => this.$emit('fold', !!this.folded))
    },
  },
  methods: {
    // 自由缩放：面板已集成进全市视图，根节点本身就是 .rank-card（流式布局），
    // 不能再只查后代节点；兼容旧版外面还包一层容器的情况。
    // 仅高度可调（与实时车辆面板一致），双击底部手柄复位，尺寸落在 resizeKey。
    _setupResize() {
      const root = this.$el
      if (!root) return
      const el = (root.classList && root.classList.contains('boundless-rank-card'))
        ? root
        : root.querySelector('.boundless-rank-card')
      if (!el) return
      // 同一 DOM 节点只挂一次手柄；内容变化后只做一次尺寸校正
      if (el.__rs) {
        if (el.__rs.refit) el.__rs.refit()
        return
      }
      this._resizer = createResizable(el, {
        key: this.resizeKey,
        axis: this.resizeAxis,
        edge: this.resizeAxis === 'y' ? 'bottom' : 'corner',
        minW: 360,
        maxW: 1600,
        minH: 200,
        maxH: 800,
        heightProp: 'height',
        clip: false,
        onResize: () => this.$emit('fold', !!this.folded),
      })
      el.__rs = this._resizer
    },
    // 切换榜单档位，仅接受合法的档位值
    onTab(t) {
      if (t !== 'live' && t !== 'archive' && t !== 'org' && t !== 'ops') return
      this.tab = t
    },
    // 切换榜单整体折叠状态
    toggleFold() {
      this.folded = !this.folded
    },
    // 切换榜单容量档位并记忆到本机
    onLimit(n) {
      if (!RANK_LIMITS.includes(n) || n === this.limit) return
      this.limit = n
      try { uni.setStorageSync(RANK_LIMIT_KEY, n) } catch (e) { /* 忽略 */ }
    },
    // 切换单车榜与线路榜并记忆到本机
    onMode(m) {
      if ((m !== 'bus' && m !== 'line') || m === this.mode) return
      this.mode = m
      try { uni.setStorageSync(RANK_MODE_KEY, m) } catch (e) { /* 忽略 */ }
    },
    // 输入中：只记本机、让旧的查询结果失效（换号后回退到快照过滤），不每敲一键就发请求
    onLineTyping() {
      try { uni.setStorageSync(RANK_LINE_KEY, this.lineNo) } catch (e) { /* 忽略 */ }
      if (this.lineFetched) this.lineFetched = null
    },
    // 线路榜「查询」：只针对当前输入的线路重发请求（该线路各方向，1~2 个），
    // 不触发全市扫描；重复点击就重新拉这一条线。输入为空则清空结果。
    async onLineInput() {
      try { uni.setStorageSync(RANK_LINE_KEY, this.lineNo) } catch (e) { /* 忽略 */ }
      const no = String(this.lineNo || '').trim()
      // 线路号为空时清空单线查询结果并返回
      if (!no) { this.lineFetched = null; return }
      if (this.lineFetching) return
      this.lineFetching = true
      try {
        const res = await fetchLineVehicles(no)
        // 请求期间用户可能又改了线路号：只接收与当前输入一致的结果
        const cur = String(this.lineNo || '').trim()
        if (!res || (cur !== no && cur !== res.lineNo)) return
        // 全部方向都失败且一辆车都没拿到：是请求失败，不是「这条线没车」。
        // 绝不把上一次的好数据替换成空，否则用户看到「无在运车辆」以为没车了。
        if (res.failed > 0 && !res.buses.length) {
          uni.showToast({ title: '单线查询失败，保留上次结果，请重试', icon: 'none' })
          return
        }
        this.lineFetched = { lineNo: no, at: res.at, buses: res.buses }
      } catch (e) {
        uni.showToast({ title: '单线查询失败，保留上次结果，请重试', icon: 'none' })
      } finally {
        this.lineFetching = false
      }
    },
    // 按车速档位返回对应颜色，档位不存在时返回默认色
    bandColor(band) {
      const b = SPEED_BANDS[band]
      return b ? b.color : '#e2e8f0'
    },
    // 公司名缩短：武汉公交集团第一公司 → 一公司（title 保留全称），省横向空间
    shortCompany(c) {
      const s = String(c || '')
      const m = s.match(/公交集团第?([一二三四五六七八九\d]+)公司/)
      if (m) return `${m[1]}公司`
      return s.replace('武汉公交集团', '') || s
    },
    // 将纯数字自编号格式化为完整编号，依赖映射版本号触发刷新
    fmtNo(orgId) {
      void this.mapVersion // 依赖版本号，映射就绪后重渲染
      return formatBusNo(orgId)
    },
    // 按自编号查询车辆型号 + 品牌，依赖映射版本号触发刷新（格式：🚌 品牌 | 型号）
    busModel(orgId) {
      void this.mapVersion
      const model = getBusModel(orgId)
      if (!model) return ''
      const brand = getBrand(model)
      return '🚌 ' + brand + ' | ' + model
    },
    // 异步预取榜单车辆的站点明细：按线路号去重，命中静态资产分片（内存缓存，不重复请求）。
    // 与自编号查车 fillOrgStopNames 同源同口径，复制到来的瞬间只做同步查表。
    async prefetchStops(rows) {
      if (!rows || !rows.length) return
      if (!this._stopLoading) this._stopLoading = {}
      const nos = [...new Set(rows.map((r) => String(r.no)).filter(Boolean))]
      await Promise.all(nos.map(async (no) => {
        if (this.stopCache[no + '|0'] && this.stopCache[no + '|1']) return
        let p = this._stopLoading[no]
        // 站点缓存中缺少该线路时发起加载，并复用进行中的请求
        if (!p) {
          p = (async () => {
            let row = null
            try { row = await loadLineAsset(no) } catch (e) { row = null }
            // 遍历上下行方向，分别缓存该线路各方向的站点经纬度列表
            for (const d of [0, 1]) {
              const dirRow = row ? assetDir(row, d) : null
              const stops = (dirRow && dirRow.stops) || []
              this.stopCache[no + '|' + d] = stops
                .map((s) => ({
                  stopName: s.stopName || '',
                  latitude: parseFloat(s.latitude),
                  longitude: parseFloat(s.longitude),
                }))
                .filter((s) => !isNaN(s.latitude) && !isNaN(s.longitude))
            }
          })()
          this._stopLoading[no] = p
        }
        try { await p } finally { delete this._stopLoading[no] }
      }))
    },
    // 同步：按车辆 GPS 在已缓存的「该线路该方向」站点里找最近站名；无缓存返回空串
    nearestStop(bus) {
      if (!bus) return ''
      const stops = this.stopCache[String(bus.no) + '|' + bus.dir]
      if (!stops || !stops.length || isNaN(bus.lat) || isNaN(bus.lng)) return ''
      let best = '', bestD = Infinity
      // 遍历缓存站点，计算车辆与各站的直线距离以寻找最近站
      for (const s of stops) {
        const d = distance(bus.lat, bus.lng, s.latitude, s.longitude)
        // 遇到更近的站点时更新最近站名与最小距离
        if (d < bestD) { bestD = d; best = s.stopName }
      }
      return best
    },
    // 到站状态：优先用官方 arrived 的跨轮跃变（本轮刚离站显示「离站」），再退回快照状态
    busState(bus) {
      if (!bus) return '行驶中'
      if (bus.arrivalEvent === 'depart') return '离站'
      if (bus.arrivalEvent === 'arrive' || bus.arrived === '1') return '已到站'
      return '行驶中'
    },
    // 复制榜单：档位由 CopyPill 的全站设置决定（文字 / Excel / 图片），数据取自当前 rows
    copyRank() {
      // 榜单为空时提示暂无可复制数据并中止
      if (!this.rows.length) {
        uni.showToast({ title: '暂无可复制的榜单数据', icon: 'none' })
        return
      }
      // 定义方向文案转换函数，将方向值转换为上行或下行
      const dirName = (d) => (d === 0 ? '上行' : d === 1 ? '下行' : '—')
      const isLine = this.mode === 'line'
      const rows = this.rows.map((r) => [
        String(r.rank),
        r.no,
        dirName(r.dir),
        r.orgId ? this.fmtNo(r.orgId) : '',
        String(r.speed),
        r.from && r.to ? `${r.from} → ${r.to}` : (r.routeText || ''),
        r.company || '',
        this.nearestStop(r.bus) || '—',
        this.busState(r.bus),
        r.time || '',
        r.drift ? '疑似漂移' : '',
      ])
      copyTable({
        title: `${isLine ? this.lineNo + ' 路车速榜' : '车速榜'} 前 ${this.limit} 名 · ${this.stampText} · ${isLine ? '该线路 ' + this.lineTotal + ' 辆在运' : '全局 ' + this.total + ' 辆'}`,
        columns: ['名次', '线路', '方向', '自编号', '车速(km/h)', '走向', '营运公司', '所处站点', '到站状态', 'GPS时刻', '备注'],
        rows,
        toast: `已复制${isLine ? this.lineNo + ' 路' : ''}车速榜前 ${this.limit} 名`,
        imageToast: `已导出${isLine ? this.lineNo + ' 路' : ''}车速榜前 ${this.limit} 名图片`,
        excelToast: `已导出${isLine ? this.lineNo + ' 路' : ''}车速榜前 ${this.limit} 名 Excel 文件`,
      })
    },
  },
}
</script>

<style scoped>
/* 数据中心：集成进全市视图的常规流式面板，不再是贴右上的自由浮窗。
   高度仍由 createResizable 写入的 inline height 决定，整块内容交给 .dc-body 滚动。 */
.boundless-rank-card.boundless-dc-panel {
  position: relative;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: rgba(11, 16, 32, 0.9);
  border: 2rpx solid rgba(255, 255, 255, 0.16);
  border-radius: 36rpx;
  box-shadow: 0 24rpx 64rpx rgba(0, 0, 0, 0.55), 0 4rpx 16rpx rgba(0, 0, 0, 0.3), inset 0 1rpx 0 rgba(255, 255, 255, 0.18);
  /* 不用 overflow:hidden：头部导出胶囊的下拉要能溢出显示 */
  overflow: visible;
}

/* 底部暗花纹理（2026-12-04）：与全站其他面板同一套参数。放在面板末端用绝对定位贴底，
   不依赖 overflow:hidden（本面板特意保留 overflow:visible，见上方注释），
   纹理本身不会超出面板矩形范围，不受影响 */
.boundless-dc-panel::after {
  content: '';
  position: absolute;
  left: 0; right: 0; bottom: 0;
  height: 40%;
  z-index: -1;
  pointer-events: none;
  background: repeating-linear-gradient(45deg,
    rgba(var(--boundless-ac-rgb), 0.05) 0px, rgba(var(--boundless-ac-rgb), 0.05) 1px,
    transparent 1px, transparent 9px);
  mask-image: linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0));
  -webkit-mask-image: linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0));
  border-radius: 0 0 36rpx 36rpx;
}
/* 顶部 4rpx 渐变发光条：两端渐隐，颜色取主题强调色 */
.boundless-rank-card.boundless-dc-panel::before {
  content: '';
  position: absolute;
  top: 0;
  left: 24rpx;
  right: 24rpx;
  height: 4rpx;
  border-radius: 0 0 12rpx 12rpx;
  pointer-events: none;
  z-index: 2;
  background: linear-gradient(90deg, rgba(var(--boundless-ac-rgb), 0), rgba(var(--boundless-ac-rgb), 0.9) 30%, rgba(var(--boundless-ac-rgb), 0.9) 70%, rgba(var(--boundless-ac-rgb), 0));
  box-shadow: 0 0 12rpx rgba(var(--boundless-ac-rgb), 0.4);
}
/* 整块内容唯一滚动容器：榜单、营运明细、分区标题一起滚，不再各自限高 */
.boundless-dc-body {
  flex: 1 1 auto;
  min-height: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 0 4rpx 8rpx;
}

/* ① 概览条 */
.boundless-dc-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 22rpx 32rpx 18rpx;
  border-bottom: 1rpx solid rgba(255, 255, 255, 0.06);
  cursor: pointer;
  user-select: none;
}
.boundless-rank-card.boundless-folded .boundless-dc-head { border-bottom: none; }
.boundless-dc-head:hover .boundless-dc-title { color: #fff; }
/* 拖动手柄：只此手柄可拖动，避免误触折叠 / 导出 / 关闭 */
.boundless-rk-grip.boundless-dc-grip {
  flex: 0 0 auto;
  font-size: 26rpx;
  line-height: 1;
  color: rgba(255, 255, 255, 0.38);
  cursor: grab;
  user-select: none;
  padding: 6rpx;
  border-radius: 16rpx;
  background: rgba(255, 255, 255, 0.05);
}
.boundless-rk-grip.boundless-dc-grip:active { cursor: grabbing; color: var(--boundless-ac-text); background: rgba(var(--boundless-ac-rgb), 0.2); }
.boundless-dc-head-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}
.boundless-dc-title {
  font-size: 34rpx;
  font-weight: 800;
  color: #fff;
  letter-spacing: 0.5rpx;
  text-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-dc-sub {
  font-size: 19rpx;
  color: rgba(255, 255, 255, 0.44);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-dc-head-ops { flex: 0 0 auto; display: flex; align-items: center; gap: 10rpx; }
/* 标题栏纯图标按钮：56rpx 圆形 */
.boundless-dc-icon {
  width: 56rpx;
  min-width: 56rpx;
  height: 56rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.66);
  background: rgba(255, 255, 255, 0.07);
  border: 2rpx solid transparent;
  cursor: pointer;
  user-select: none;
  transition: color 0.15s, background 0.15s, border-color 0.15s, transform 0.18s;
}
.boundless-dc-icon:hover { color: #fff; background: rgba(var(--boundless-ac-rgb), 0.24); border-color: rgba(var(--boundless-ac-rgb), 0.5); }
.boundless-dc-icon:active { transform: scale(0.97); }
.boundless-dc-icon.boundless-fold-btn {
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.5);
  background: transparent;
  transition: transform 0.18s ease, color 0.15s, background 0.15s;
}
.boundless-dc-icon.boundless-fold-btn.boundless-folded { transform: rotate(-90deg); }
.boundless-dc-icon.boundless-fold-btn:hover { color: #fff; background: rgba(var(--boundless-ac-rgb), 0.18); border-color: transparent; }

/* ② 档位导航：图标在上、文字在下的大号胶囊卡 */
.boundless-dc-tabs { flex: 0 0 auto; display: flex; gap: 12rpx; padding: 18rpx 20rpx 4rpx; }
.boundless-dc-tab {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  padding: 16rpx 8rpx 14rpx;
  border-radius: 30rpx;
  border: 2rpx solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.62);
  cursor: pointer;
  user-select: none;
  transition: background 0.18s, border-color 0.18s, transform 0.15s, box-shadow 0.18s;
}
.boundless-dc-tab:hover { border-color: rgba(var(--boundless-ac-rgb), 0.55); background: rgba(var(--boundless-ac-rgb), 0.12); }
.boundless-dc-tab:active { transform: scale(0.98); }
.boundless-dc-tab.boundless-on {
  border-color: rgba(245, 158, 11, 0.75);
  background: linear-gradient(135deg, #fde68a, #f59e0b);
  color: rgba(11, 16, 32, 0.92);
  box-shadow: 0 10rpx 24rpx rgba(245, 158, 11, 0.3), inset 0 1rpx 0 rgba(255, 255, 255, 0.45);
}
.boundless-dc-tab-ico { font-size: 34rpx; line-height: 1.1; }
.boundless-dc-tab-txt { font-size: 21rpx; font-weight: 800; white-space: nowrap; }

/* ③-0 榜单设置：横向胶囊标题条（标题 + 当前摘要），下方控制行常驻 */
.boundless-dc-ctl { flex: 0 0 auto; }
/* 榜单设置标题条：左侧强调竖条 + 轻底色，仅作分组标识 */
.boundless-dc-ctl-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin: 20rpx 20rpx 14rpx;
  padding: 14rpx 18rpx;
  border-radius: 22rpx;
  border-top: 1rpx solid rgba(255, 255, 255, 0.06);
  border-left: 4rpx solid var(--boundless-ac);
  border-bottom: 1rpx solid rgba(255, 255, 255, 0.04);
  background: rgba(var(--boundless-ac-rgb), 0.08);
  position: relative;
}
/* 展开内容里的导出行：右对齐，提示文字轻，胶囊不被压缩 */
.boundless-dc-ctl-export-row {
  flex: 1 1 100%;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12rpx;
  padding: 4rpx 2rpx 0;
}
.boundless-dc-ctl-export-tip { font-size: 17rpx; color: rgba(255,255,255,0.4); }
/* 共享的 dc-sec-* 字号（供 .dc-ctl-head 使用，见下方统一定义） */

/* ③ 控制行：分组标签（上）+ 胶囊控件（下） */
.boundless-dc-controls {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14rpx;
  padding: 16rpx 20rpx 14rpx;
}
.boundless-dc-group { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.boundless-dc-group-line { flex: 1 1 100%; }
.boundless-dc-group-label { font-size: 21rpx; color: rgba(255, 255, 255, 0.55); letter-spacing: 1rpx; }
.boundless-dc-seg {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  min-width: 0;
  padding: 6rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.05);
  border: 2rpx solid rgba(255, 255, 255, 0.08);
}
.boundless-dc-seg-btn {
  flex: 1 1 auto;
  min-width: 0;
  text-align: center;
  padding: 10rpx 12rpx;
  border-radius: 999rpx;
  font-size: 21rpx;
  font-weight: 700;
  white-space: nowrap;
  color: rgba(255, 255, 255, 0.6);
  background: transparent;
  border: 2rpx solid transparent;
  cursor: pointer;
  user-select: none;
  transition: background 0.15s, color 0.15s, border-color 0.15s, box-shadow 0.15s;
}
.boundless-dc-seg-btn:hover { color: #fff; background: rgba(255, 255, 255, 0.08); }
.boundless-dc-seg-btn:active { transform: scale(0.97); }
.boundless-dc-seg-btn.boundless-on {
  color: var(--boundless-ac-text);
  background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
  border-color: rgba(var(--boundless-ac-rgb), 0.6);
  box-shadow: 0 6rpx 16rpx rgba(var(--boundless-ac-rgb), 0.3), inset 0 1rpx 0 rgba(255, 255, 255, 0.22);
}
.boundless-dc-seg-limits .boundless-dc-seg-btn { font-size: 19rpx; padding: 9rpx 8rpx; }
.boundless-dc-line-query {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  padding: 6rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.05);
  border: 2rpx solid rgba(255, 255, 255, 0.1);
}
.boundless-dc-line-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 56rpx;
  box-sizing: border-box;
  padding: 0 20rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.06);
  border: 2rpx solid rgba(var(--boundless-ac-rgb), 0.35);
  color: #fff;
  font-size: 24rpx;
  transition: border-color 0.18s, box-shadow 0.18s, background 0.18s;
}
.boundless-rk-line-go.boundless-dc-line-go {
  flex: 0 0 auto;
  height: 56rpx;
  line-height: 56rpx;
  padding: 0 24rpx;
  border-radius: 999rpx;
  font-size: 21rpx;
  font-weight: 800;
  color: #fff;
  white-space: nowrap;
  background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
  border: 2rpx solid transparent;
  cursor: pointer;
  user-select: none;
  transition: box-shadow 0.18s, opacity 0.18s;
}
.boundless-rk-line-go.boundless-dc-line-go.boundless-busy { opacity: 0.55; pointer-events: none; }
/* 键盘 / 点击聚焦：强调色描边 + 4rpx 光晕，输入框 / 分段 / 查询键统一 */
.boundless-dc-tab:focus, .boundless-dc-seg-btn:focus, .boundless-dc-icon:focus, .boundless-dc-line-go:focus, .boundless-dc-line-input:focus {
  outline: none;
  border-color: var(--boundless-ac);
  box-shadow: 0 0 0 4rpx rgba(var(--boundless-ac-rgb), 0.22);
}
.boundless-dc-line-input:focus { background: rgba(255, 255, 255, 0.09); }

/* 内容区与居中空态图标卡 */
.boundless-dc-content { flex: 0 0 auto; min-height: 0; padding-top: 14rpx; }
.boundless-rank-empty.boundless-dc-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  margin: 12rpx 20rpx 20rpx;
  padding: 44rpx 24rpx;
  border-radius: 24rpx;
  background: rgba(255, 255, 255, 0.035);
  border: 2rpx dashed rgba(255, 255, 255, 0.1);
  text-align: center;
}
.boundless-dc-empty-ico { font-size: 56rpx; line-height: 1.2; }
.boundless-dc-empty-txt { max-width: 100%; font-size: 21rpx; color: rgba(255, 255, 255, 0.48); line-height: 1.6; text-align: center; }

/* 现代列表卡：名次徽章 + 主信息 + 大号车速数字 */
.boundless-rank-list.boundless-dc-list { flex: 0 0 auto; min-width: 0; overflow: visible; padding: 4rpx 20rpx 12rpx; }
.boundless-rank-row.boundless-dc-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  min-width: 0;
  margin-bottom: 10rpx;
  padding: 18rpx 20rpx;
  border-radius: 24rpx;
  border: 2rpx solid rgba(255, 255, 255, 0.06);
  background: rgba(255, 255, 255, 0.03);
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, transform 0.15s, box-shadow 0.15s;
}
.boundless-rank-row.boundless-dc-row:hover {
  background: rgba(var(--boundless-ac-rgb), 0.1);
  border-color: rgba(var(--boundless-ac-rgb), 0.35);
  box-shadow: 0 4rpx 16rpx rgba(0, 0, 0, 0.2);
}
.boundless-rank-row.boundless-dc-row:active { transform: scale(0.985); }
/* 名次徽章：前三名金银铜，其余为半透明灰；圆形更紧凑 */
.boundless-dc-rank {
  flex: 0 0 42rpx;
  width: 42rpx;
  height: 42rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.05);
  border: 2rpx solid rgba(255, 255, 255, 0.1);
  flex-shrink: 0;
}
.boundless-dc-rank-no { font-size: 20rpx; font-weight: 800; color: rgba(255, 255, 255, 0.5); font-variant-numeric: tabular-nums; }
.boundless-rank-row.boundless-top1 .boundless-dc-rank { background: linear-gradient(135deg, #fde68a, #f59e0b); border-color: rgba(245, 158, 11, 0.6); box-shadow: 0 4rpx 12rpx rgba(245, 158, 11, 0.3); }
.boundless-rank-row.boundless-top1 .boundless-dc-rank-no { color: rgba(11, 16, 32, 0.85); font-size: 22rpx; }
.boundless-rank-row.boundless-top2 .boundless-dc-rank { background: linear-gradient(135deg, #e5e7eb, #9ca3af); border-color: rgba(156, 163, 175, 0.6); box-shadow: 0 4rpx 12rpx rgba(156, 163, 175, 0.25); }
.boundless-rank-row.boundless-top2 .boundless-dc-rank-no { color: rgba(11, 16, 32, 0.8); font-size: 22rpx; }
.boundless-rank-row.boundless-top3 .boundless-dc-rank { background: linear-gradient(135deg, #fed7aa, #fb923c); border-color: rgba(251, 146, 60, 0.6); box-shadow: 0 4rpx 12rpx rgba(251, 146, 60, 0.25); }
.boundless-rank-row.boundless-top3 .boundless-dc-rank-no { color: rgba(11, 16, 32, 0.85); font-size: 22rpx; }
/* 主信息区：两行，上行线路身份、下行走向与公司时刻 */
.boundless-dc-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.boundless-dc-line1, .boundless-dc-line2 { display: flex; align-items: center; gap: 8rpx; min-width: 0; overflow: hidden; }
.boundless-dc-line-no { font-size: 28rpx; font-weight: 800; line-height: 1; color: #fff; white-space: nowrap; }
.boundless-dc-line-unit { font-size: 16rpx; color: rgba(255, 255, 255, 0.35); margin-left: 2rpx; }
/* 方向徽章：胶囊化，色盲友好双色 */
.boundless-dc-dir {
  flex: 0 0 auto;
  padding: 3rpx 12rpx;
  border-radius: 999rpx;
  font-size: 17rpx;
  font-weight: 700;
  white-space: nowrap;
}
.boundless-dc-dir.boundless-d0 { color: #22d3ee; background: rgba(34, 211, 238, 0.14); border: 1rpx solid rgba(34, 211, 238, 0.3); }
.boundless-dc-dir.boundless-d1 { color: #fb7185; background: rgba(251, 113, 133, 0.14); border: 1rpx solid rgba(251, 113, 133, 0.3); }
/* 营运公司：强调色 + 左侧分隔线，与其他文字拉开层次 */
.boundless-dc-org {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 18rpx;
  font-weight: 700;
  color: var(--boundless-ac-text);
  padding-left: 8rpx;
  border-left: 2rpx solid rgba(255, 255, 255, 0.1);
}
.boundless-dc-line2 { font-size: 17rpx; }
.boundless-dc-route { flex: 1 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: rgba(255, 255, 255, 0.5); }
.boundless-dc-sep { flex: 0 0 auto; color: rgba(255, 255, 255, 0.18); }
.boundless-dc-company {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 140rpx;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: rgba(255, 255, 255, 0.35);
}
.boundless-dc-time { flex: 0 0 auto; color: rgba(255, 255, 255, 0.3); font-variant-numeric: tabular-nums; white-space: nowrap; }
/* 车速区：左侧彩色速度条 + 大号数字 + 单位 + 漂移标 */
.boundless-dc-speed-wrap { flex: 0 0 auto; display: flex; align-items: center; justify-content: flex-end; gap: 8rpx; }
.boundless-dc-band { flex: 0 0 auto; align-self: center; width: 5rpx; height: 36rpx; border-radius: 3rpx; opacity: 0.9; }
.boundless-dc-speed { min-width: 56rpx; font-size: 38rpx; font-weight: 800; line-height: 1; color: var(--boundless-ac-text); text-align: right; font-variant-numeric: tabular-nums; }
.boundless-dc-unit { font-size: 16rpx; color: rgba(255, 255, 255, 0.4); }
.boundless-dc-drift { margin-left: 4rpx; font-size: 17rpx; color: #f59e0b; }
.boundless-rank-foot.boundless-dc-foot {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  padding: 10rpx 4rpx 20rpx;
  font-size: 18rpx;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.36);
}
.boundless-rank-foot-warn.boundless-dc-foot-warn { color: #f59e0b; }

/* 两层折叠标题的统一设计规范（榜单设置行与数据分区标题行同款）：
   - 标题 + 摘要：同字号 20rpx（移动端 24rpx）、同字重 800；
     层级只靠透明度区分（标题 1.0，摘要 0.5），不再一大一小 / 一粗一细。
   - 图标：固定宽度，两行图标与文字起点对齐。
   - 箭头：统一 20rpx（移动端 24rpx）、同透明度、恒靠右。
   - 配色不依赖 var(--boundless-ac-text) 或父级继承（主题色切换会改写变量）。 */
.boundless-dc-ctl-head { color: #e8edf5 !important; }
.boundless-dc-sec-ico { flex: 0 0 30rpx; width: 30rpx; text-align: center; font-size: 20rpx; color: #e8edf5 !important; }
.boundless-dc-sec-title { font-size: 20rpx; font-weight: 800; color: #e8edf5 !important; letter-spacing: 0.5rpx; white-space: nowrap; }
.boundless-dc-sec-sum { flex: 1 1 auto; min-width: 0; font-size: 20rpx; font-weight: 800; color: rgba(232,237,245,0.5) !important; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* v-show 展开时恢复 block 流式布局，保证内容在标题行下方完整铺开 */
.boundless-rank-org.boundless-dc-org {
  flex: 0 0 auto;
  min-height: 0;
  height: 56vh;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 4rpx 20rpx 20rpx;
  overflow: hidden;
}
/* 营运明细：独立标签页，填满 dc-body 可用高度，内部由 DataPanel 自行管理滚动 */
.boundless-rank-ops.boundless-dc-ops {
  flex: 1 1 auto;
  min-height: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 4rpx 20rpx 20rpx;
  overflow: hidden;
}
/* 折叠后只剩概览条，覆盖 createResizable 写入的 inline height */
.boundless-rank-card.boundless-folded { height: auto !important; }
/* 与自编号查车同时打开时收紧档位卡留白（高度仍由 inline height 控制） */
.boundless-rank-card.boundless-stacked .boundless-dc-tabs { padding-top: 12rpx; }

/* PC + 移动端双端兼容：窄屏折行、截断长文本、禁止横向滚动条 */
@media (max-width: 720px) {
  .boundless-rank-card.boundless-dc-panel { width: 100%; max-width: 100%; border-radius: 24rpx; }
  .boundless-dc-head { gap: 10rpx; padding: 16rpx 24rpx 14rpx; }
  .boundless-dc-title { font-size: 28rpx; }
  .boundless-dc-sub { font-size: 17rpx; }
  .boundless-dc-icon { width: 48rpx; min-width: 48rpx; height: 48rpx; font-size: 22rpx; }
  .boundless-dc-tabs { gap: 8rpx; padding: 12rpx 12rpx 2rpx; }
  .boundless-dc-tab { padding: 12rpx 4rpx; border-radius: 18rpx; }
  .boundless-dc-tab-ico { font-size: 28rpx; }
  .boundless-dc-tab-txt { font-size: 18rpx; }
  .boundless-dc-controls { flex-wrap: wrap; gap: 10rpx; padding: 12rpx 12rpx 10rpx; }
  .boundless-dc-group { flex: 1 1 100%; }
  .boundless-dc-seg-btn { font-size: 19rpx; padding: 9rpx 8rpx; }
  .boundless-dc-line-input { height: 52rpx; font-size: 22rpx; }
  .boundless-rk-line-go.boundless-dc-line-go { height: 52rpx; line-height: 52rpx; padding: 0 18rpx; font-size: 19rpx; }
  .boundless-rank-empty.boundless-dc-empty { margin: 10rpx 12rpx 16rpx; padding: 32rpx 16rpx; }
  .boundless-rank-list.boundless-dc-list { padding: 2rpx 12rpx 6rpx; }
  .boundless-rank-row.boundless-dc-row { flex-wrap: wrap; align-items: flex-start; gap: 10rpx; padding: 14rpx 12rpx; }
  .boundless-dc-rank { order: 1; flex: 0 0 44rpx; width: 44rpx; height: 44rpx; border-radius: 14rpx; }
  .boundless-dc-main { order: 2; flex: 1 1 calc(100% - 60rpx); }
  .boundless-dc-speed-wrap { order: 3; flex: 1 1 100%; justify-content: flex-end; margin-top: 2rpx; }
  .boundless-dc-route, .boundless-dc-org, .boundless-dc-company { max-width: 100%; }
  .boundless-dc-company { max-width: 120rpx; }
  .boundless-rank-foot.boundless-dc-foot { font-size: 18rpx; }
  .boundless-rank-org.boundless-dc-org { padding: 4rpx 12rpx 16rpx; }
  .boundless-rank-ops.boundless-dc-ops { padding: 4rpx 12rpx 16rpx; }
  /* 榜单设置行窄屏适配：收窄留白与内边距 */
  .boundless-dc-ctl-head { margin: 12rpx 12rpx 8rpx; padding: 10rpx 12rpx; }
  .boundless-dc-sec-title { font-size: 20rpx !important; }
  .boundless-dc-sec-sum { font-size: 20rpx !important; }
  .boundless-dc-ctl-export-row { flex: 1 1 100%; justify-content: flex-end; padding-top: 2rpx; }
  .boundless-dc-ctl-export-tip { font-size: 16rpx !important; }
}


/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .boundless-rk-grip.boundless-dc-grip { font-size: 35rpx !important; }
  .boundless-dc-sub { font-size: 26rpx !important; }
  .boundless-dc-icon { font-size: 31rpx !important; }
  .boundless-dc-icon.boundless-fold-btn { font-size: 31rpx !important; }
  .boundless-dc-tab-txt { font-size: 27rpx !important; }
  .boundless-dc-group-label { font-size: 28rpx !important; }
  .boundless-dc-seg-btn { font-size: 28rpx !important; }
  .boundless-dc-seg-limits .boundless-dc-seg-btn { font-size: 28rpx !important; }
  .boundless-dc-line-input { font-size: 31rpx !important; }
  .boundless-rk-line-go.boundless-dc-line-go { font-size: 28rpx !important; }
  .boundless-dc-empty-txt { font-size: 30rpx !important; }
  .boundless-dc-rank-no { font-size: 33rpx !important; }
  .boundless-rank-row.boundless-top1 .boundless-dc-rank-no { font-size: 38rpx !important; }
  .boundless-dc-line-unit { font-size: 27rpx !important; }
  .boundless-dc-dir { font-size: 27rpx !important; }
  .boundless-dc-org { font-size: 28rpx !important; }
  .boundless-dc-line2 { font-size: 27rpx !important; }
  .boundless-dc-unit { font-size: 27rpx !important; }
  .boundless-dc-drift { font-size: 27rpx !important; }
  .boundless-rank-foot.boundless-dc-foot { font-size: 27rpx !important; }
  /* 去掉原先 `.dc-section text{30rpx!important}` 的一刀切：它把摘要也顶成 30rpx，
     盖过下面 .dc-sec-*.important，造成与「榜单设置」行一大一小。 */
  .boundless-dc-title { font-size: 38rpx !important; }
  .boundless-dc-tab-ico { font-size: 38rpx !important; }
  /* 两层折叠标题行的移动端字号：两行共用同一套 dc-sec-*，完全一致 */
  .boundless-dc-sec-ico { font-size: 24rpx !important; }
  .boundless-dc-sec-title { font-size: 24rpx !important; }
  .boundless-dc-sec-sum { font-size: 24rpx !important; }
  .boundless-dc-ctl-export-tip { font-size: 24rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
