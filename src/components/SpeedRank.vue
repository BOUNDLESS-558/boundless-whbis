<template>
  <!-- 数据中心：集成进全市视图的常规流式面板，整块内容在内部滚动。
       标题行整行可折叠；grip 单独拖动、操作区 stop 避免误触；
       三档：车速榜（内含营运明细）/ 月度归档 / 查车（由宿主页具名插槽提供） -->
  <view class="rank-card dc-panel" :class="{ folded: folded, stacked: stacked }" :style="cardStyle" :resize-axis="resizeAxis" :resize-key="resizeKey">
    <!-- ① 概览条：拖柄 + 大标题 + 副标题 + 折叠 / 关闭（导出已移入「榜单设置」行） -->
    <view class="dc-head" :title="folded ? '展开数据中心' : '折叠数据中心'" @click="toggleFold">
      <text class="rk-grip dc-grip" title="按住标题栏任意位置拖动面板（位置自动记忆）" @click.stop>⣿</text>
      <view class="dc-head-main">
        <text class="dc-title">📊 数据中心</text>
        <text class="dc-sub">{{ subText }}</text>
      </view>
      <view class="dc-head-ops fd-nodrag" @click.stop>
        <view class="dc-icon fold-btn" :class="{ folded: folded }" :title="folded ? '展开' : '折叠'" @click="toggleFold">▾</view>
        <view class="dc-icon" title="关闭" @click="$emit('close')">✕</view>
      </view>
    </view>

    <view v-show="!folded" class="dc-body">
      <!-- ② 档位导航：图标在上、文字在下的大号胶囊卡 -->
      <view class="dc-tabs">
        <view class="dc-tab" :class="{ on: tab === 'live' }" @click="onTab('live')">
          <text class="dc-tab-ico">🏁</text>
          <text class="dc-tab-txt">车速榜</text>
        </view>
        <view class="dc-tab" :class="{ on: tab === 'archive' }" @click="onTab('archive')">
          <text class="dc-tab-ico">🗂</text>
          <text class="dc-tab-txt">月度归档</text>
        </view>
        <view class="dc-tab" :class="{ on: tab === 'org' }" @click="onTab('org')">
          <text class="dc-tab-ico">🔍</text>
          <text class="dc-tab-txt">查车</text>
        </view>
      </view>

      <block v-if="tab === 'live'">
        <!-- ③-0 榜单设置：可独立折叠（面板级折叠之外的第二层）
             标题行常驻并显示当前选择摘要，折叠后只留这一行，随时可再展开 -->
        <view class="dc-ctl" :class="{ folded: ctlFolded }">
          <view class="dc-ctl-head fd-nodrag" :title="ctlFolded ? '展开榜单设置' : '折叠榜单设置'" @click="toggleCtl">
            <text class="dc-sec-ico">🎛</text>
            <text class="dc-sec-title">榜单设置</text>
            <text class="dc-sec-sum">{{ ctlSummary }}</text>
            <text class="dc-sec-arrow">{{ ctlFolded ? '▸' : '▾' }}</text>
          </view>
          <!-- ③ 控制行：分组标签 + 胶囊控件，窄屏可折行 -->
          <view v-show="!ctlFolded" class="dc-controls">
          <view class="dc-group">
            <text class="dc-group-label">榜单维度</text>
            <view class="dc-seg">
              <view class="dc-seg-btn" :class="{ on: mode === 'bus' }" @click="onMode('bus')">🚌 单车榜</view>
              <view class="dc-seg-btn" :class="{ on: mode === 'line' }" @click="onMode('line')">🛣 线路榜</view>
            </view>
          </view>
          <view class="dc-group dc-group-line" v-if="mode === 'line'">
            <text class="dc-group-label">线路号</text>
            <view class="dc-line-query">
              <input
                class="dc-line-input"
                v-model="lineNo"
                type="text"
                placeholder="输入线路号，如 337"
                confirm-type="search"
                @input="onLineTyping"
                @confirm="onLineInput"
              />
              <text class="rk-line-go dc-line-go" :class="{ busy: lineFetching }" @click="onLineInput">{{ lineFetching ? '⏳ 查询中' : '🔍 查询' }}</text>
            </view>
          </view>
          <view class="dc-group">
            <text class="dc-group-label">榜单容量</text>
            <view class="dc-seg dc-seg-limits">
              <view
                v-for="n in limits"
                :key="n"
                class="dc-seg-btn"
                :class="{ on: limit === n }"
                @click="onLimit(n)"
              >🏅 前 {{ n }} 名</view>
            </view>
          </view>
          <!-- 导出：放在榜单设置的展开内容里，与控件同属一层；档位（文字 / Excel / 图片）
               与全站共享，仅实时榜档可用。点胶囊不触发榜单设置折叠。 -->
          <view class="dc-ctl-export-row" @click.stop>
            <text class="dc-ctl-export-tip">导出当前榜单</text>
            <CopyPill label="导出" :disabled="!hasData" @copy="copyRank" />
          </view>
          </view>
        </view>

        <!-- 内容区：榜单设置折叠时连车速榜列表一起收起（截图里红框这块榜单选行）；
             营运明细仍是独立的一层，只受自己标题条控制，不受这里影响。
             四个空态与榜单构成连续的 v-if / v-else-if 链，不可拆开 -->
        <view v-show="!ctlFolded" class="dc-content">
          <view class="rank-empty dc-empty" v-if="mode === 'line' && !lineNo.trim()">
            <text class="dc-empty-ico">🔢</text>
            <text class="dc-empty-txt">输入线路号，查看该线路车辆的营运车速（高→低）</text>
          </view>
          <view class="rank-empty dc-empty" v-else-if="mode === 'line' && lineFetching">
            <text class="dc-empty-ico">⏳</text>
            <text class="dc-empty-txt">正在查询 {{ lineNo }} 路的在运车辆…</text>
          </view>
          <view class="rank-empty dc-empty" v-else-if="lineNo.trim() && !hasData && !busy">
            <text class="dc-empty-ico">🚌</text>
            <text class="dc-empty-txt">{{ lineNo }} 路当前无在运车辆（{{ lineStampText }}）</text>
          </view>
          <view class="rank-empty dc-empty" v-else-if="!hasData">
            <text class="dc-empty-ico">🚌</text>
            <text class="dc-empty-txt">{{ busy ? '全网扫描中，稍候即可看到榜单…' : '还没有全市车辆快照，点控制卡的「↻ 重扫」拉取' }}</text>
          </view>

          <view class="rank-list dc-list" v-else>
            <view
              class="rank-row dc-row"
              v-for="r in rows"
              :key="r.busId"
              :class="{ top1: r.rank === 1, top2: r.rank === 2, top3: r.rank === 3 }"
              @click="$emit('pick', r.bus)"
            >
              <!-- 名次徽章：前三名金银铜高亮 -->
              <view class="dc-rank">
                <text class="dc-rank-no">{{ r.rank }}</text>
              </view>
              <!-- 主信息：线路 / 方向 / 自编号，走向 · 公司 · 时刻 -->
              <view class="dc-main">
                <view class="dc-line1">
                  <text class="dc-line-no">{{ r.no }}</text>
                  <text class="dc-line-unit">路</text>
                  <text class="dc-dir" :class="'d' + r.dir">{{ r.dir === 0 ? '上行' : '下行' }}</text>
                  <text class="dc-org" :title="r.orgId ? (fmtNo(r.orgId) + ' · ' + (busModel(r.orgId) || '车型未知')) : '编号还原中'">{{ r.orgId ? fmtNo(r.orgId) : '编号还原中' }}</text>
                </view>
                <view class="dc-line2">
                  <text class="dc-route" :title="r.routeText">{{ r.routeText }}</text>
                  <text class="dc-sep">·</text>
                  <text class="dc-company" :title="r.company">{{ shortCompany(r.company) }}</text>
                  <text class="dc-sep">·</text>
                  <text class="dc-time">{{ r.time }}</text>
                </view>
              </view>
              <!-- 大号车速数字 + 分档色条 + 漂移警示 -->
              <view class="dc-speed-wrap">
                <text class="dc-band" :style="{ background: bandColor(r.band) }"></text>
                <text class="dc-speed">{{ r.speed }}</text>
                <text class="dc-unit">km/h</text>
                <text class="dc-drift" v-if="r.drift" title="速度异常，疑似 GPS 漂移">⚠</text>
              </view>
            </view>
            <view class="rank-foot dc-foot">
              <text>{{ mode === 'line' ? lineNo + ' 路在运车辆车速从高到低 · 共 ' + lineTotal + ' 辆 · 点行定位' : '按当前快照车速从高到低排序 · 点行看详情并定位' }}</text>
              <text v-if="driftCount" class="rank-foot-warn dc-foot-warn">⚠ {{ driftCount }} 辆疑似 GPS 漂移（&gt;{{ driftSpeed }} km/h），保留仅供参考</text>
            </view>
          </view>
        </view>

        <!-- ④ 分区标题条 + 营运明细：整条可点击折叠，可单独收起明细表格 -->
        <view class="rk-ops-sep dc-section" :class="{ folded: opsFolded }" :title="opsFolded ? '展开营运明细' : '折叠营运明细'" @click="toggleOps">
          <view class="dc-sec-head fd-nodrag">
            <text class="dc-sec-ico">📋</text>
            <text class="dc-sec-title">营运明细 · 按日 / 按车辆</text>
            <text class="dc-sec-arrow">{{ opsFolded ? '▸' : '▾' }}</text>
          </view>
          <view v-show="!opsFolded" class="dc-sec-body" @click.stop>
            <DataPanel ref="opsC" />
          </view>
        </view>
      </block>
      <!-- 月度归档：读静态 JSON 回看历史月份 -->
      <OpsArchive v-if="tab === 'archive'" />
      <!-- 自编号查车：UI 由宿主页具名插槽提供 -->
      <view v-if="tab === 'org'" class="rank-org dc-org">
        <slot name="org" />
      </view>
    </view>
  </view>
</template>

<script>
import { RANK_LIMITS, DEFAULT_RANK_LIMIT, DRIFT_SPEED, rankBySpeed, rankByLine } from "../utils/speedRank.ts"
import { bindFloatDrag } from "../utils/panelPos.ts"
import { createResizable } from "../utils/panelResize.ts"
import { SPEED_BANDS, fetchLineVehicles } from "../utils/cityBus.ts"
import { formatBusNo, getBusModel, onBusNumberReady } from "../utils/busNumber.ts"
import { getBrand } from "../utils/busBrand.ts"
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
const DATA_TAB_KEY = 'whbis:data-panel-tab' // live 车速榜（内含营运明细）/ archive 月度归档 / org 自编号查车；旧 ops 值回落 live
const CTL_FOLD_KEY = 'whbis:rank-ctl-folded' // 榜单设置（榜单维度/容量）折叠态
const OPS_FOLD_KEY = 'whbis:rank-ops-folded' // 营运明细折叠态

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
      // 榜单设置（榜单维度/容量/线路号）折叠态：常驻摘要行，折叠后只留这一行
      ctlFolded: false,
      // 营运明细折叠态：分区标题条常驻，折叠后只留标题条
      opsFolded: false,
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
    // 标题副行按当前档位给出上下文：三档各自说清数据来源 / 作用域
    subText() {
      if (this.tab === 'archive') return '按自然月归档 · 静态回看'
      if (this.tab === 'org') return '按自编号尾号查车 · 基于当前全市快照'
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
      // 两层折叠态本机记忆，下次开窗沿用
      this.ctlFolded = uni.getStorageSync(CTL_FOLD_KEY) === true
      this.opsFolded = uni.getStorageSync(OPS_FOLD_KEY) === true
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
      const head = root && root.querySelector('.dc-head')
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
    // 两层内折叠态本机记忆 + 折叠后通知父组件重排占位（高度变化明显）
    ctlFolded(v) {
      try { uni.setStorageSync(CTL_FOLD_KEY, !!v) } catch (e) { /* 忽略 */ }
      this.$nextTick(() => this.$emit('fold', !!this.folded))
    },
    // 营运明细折叠态变化时写入本地存储并通知父组件重排
    opsFolded(v) {
      try { uni.setStorageSync(OPS_FOLD_KEY, !!v) } catch (e) { /* 忽略 */ }
      this.$nextTick(() => this.$emit('fold', !!this.folded))
    },
  },
  methods: {
    // 折叠榜单设置：收起三组控件 + 车速榜列表；营运明细独立，不受影响
    toggleCtl() {
      this.ctlFolded = !this.ctlFolded
    },
    // 折叠营运明细：分区标题条常驻，可随时再展开
    toggleOps() {
      this.opsFolded = !this.opsFolded
    },
    // 自由缩放：面板已集成进全市视图，根节点本身就是 .rank-card（流式布局），
    // 不能再只查后代节点；兼容旧版外面还包一层容器的情况。
    // 仅高度可调（与实时车辆面板一致），双击底部手柄复位，尺寸落在 resizeKey。
    _setupResize() {
      const root = this.$el
      if (!root) return
      const el = (root.classList && root.classList.contains('rank-card'))
        ? root
        : root.querySelector('.rank-card')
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
      if (t !== 'live' && t !== 'archive' && t !== 'org') return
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
.rank-card.dc-panel {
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
.dc-panel::after {
  content: '';
  position: absolute;
  left: 0; right: 0; bottom: 0;
  height: 40%;
  z-index: -1;
  pointer-events: none;
  background: repeating-linear-gradient(45deg,
    rgba(var(--ac-rgb), 0.05) 0px, rgba(var(--ac-rgb), 0.05) 1px,
    transparent 1px, transparent 9px);
  mask-image: linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0));
  -webkit-mask-image: linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0));
  border-radius: 0 0 36rpx 36rpx;
}
/* 顶部 4rpx 渐变发光条：两端渐隐，颜色取主题强调色 */
.rank-card.dc-panel::before {
  content: '';
  position: absolute;
  top: 0;
  left: 24rpx;
  right: 24rpx;
  height: 4rpx;
  border-radius: 0 0 12rpx 12rpx;
  pointer-events: none;
  z-index: 2;
  background: linear-gradient(90deg, rgba(var(--ac-rgb), 0), rgba(var(--ac-rgb), 0.9) 30%, rgba(var(--ac-rgb), 0.9) 70%, rgba(var(--ac-rgb), 0));
  box-shadow: 0 0 12rpx rgba(var(--ac-rgb), 0.4);
}
/* 整块内容唯一滚动容器：榜单、营运明细、分区标题一起滚，不再各自限高 */
.dc-body {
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
.dc-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 22rpx 32rpx 18rpx;
  border-bottom: 1rpx solid rgba(255, 255, 255, 0.06);
  cursor: pointer;
  user-select: none;
}
.rank-card.folded .dc-head { border-bottom: none; }
.dc-head:hover .dc-title { color: #fff; }
/* 拖动手柄：只此手柄可拖动，避免误触折叠 / 导出 / 关闭 */
.rk-grip.dc-grip {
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
.rk-grip.dc-grip:active { cursor: grabbing; color: var(--ac-text); background: rgba(var(--ac-rgb), 0.2); }
.dc-head-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}
.dc-title {
  font-size: 34rpx;
  font-weight: 800;
  color: #fff;
  letter-spacing: 0.5rpx;
  text-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dc-sub {
  font-size: 19rpx;
  color: rgba(255, 255, 255, 0.44);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dc-head-ops { flex: 0 0 auto; display: flex; align-items: center; gap: 10rpx; }
/* 标题栏纯图标按钮：56rpx 圆形 */
.dc-icon {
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
.dc-icon:hover { color: #fff; background: rgba(var(--ac-rgb), 0.24); border-color: rgba(var(--ac-rgb), 0.5); }
.dc-icon:active { transform: scale(0.97); }
.dc-icon.fold-btn {
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.5);
  background: transparent;
  transition: transform 0.18s ease, color 0.15s, background 0.15s;
}
.dc-icon.fold-btn.folded { transform: rotate(-90deg); }
.dc-icon.fold-btn:hover { color: #fff; background: rgba(var(--ac-rgb), 0.18); border-color: transparent; }

/* ② 档位导航：图标在上、文字在下的大号胶囊卡 */
.dc-tabs { flex: 0 0 auto; display: flex; gap: 12rpx; padding: 18rpx 20rpx 4rpx; }
.dc-tab {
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
.dc-tab:hover { border-color: rgba(var(--ac-rgb), 0.55); background: rgba(var(--ac-rgb), 0.12); }
.dc-tab:active { transform: scale(0.98); }
.dc-tab.on {
  border-color: rgba(245, 158, 11, 0.75);
  background: linear-gradient(135deg, #fde68a, #f59e0b);
  color: rgba(11, 16, 32, 0.92);
  box-shadow: 0 10rpx 24rpx rgba(245, 158, 11, 0.3), inset 0 1rpx 0 rgba(255, 255, 255, 0.45);
}
.dc-tab-ico { font-size: 34rpx; line-height: 1.1; }
.dc-tab-txt { font-size: 21rpx; font-weight: 800; white-space: nowrap; }

/* ③-0 榜单设置折叠头：常驻摘要行，折叠后只留这一行，随时可再展开 */
.dc-ctl { flex: 0 0 auto; }
/* 两层折叠标题条共用一套 UI：左侧强调竖条 + 同色底 + 同字号/间距/圆角。
   与下方 .rk-ops-sep.dc-section 的视觉语言完全一致（用户反馈两行不统一）。 */
.dc-ctl-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin: 20rpx 20rpx 14rpx;
  padding: 14rpx 18rpx;
  border-radius: 22rpx;
  border-top: 1rpx solid rgba(255, 255, 255, 0.06);
  border-left: 4rpx solid var(--ac);
  border-bottom: 1rpx solid rgba(255, 255, 255, 0.04);
  background: rgba(var(--ac-rgb), 0.08);
  position: relative;
  cursor: pointer;
  user-select: none;
  transition: background 0.15s, border-color 0.15s;
}
.dc-ctl-head::before {
  content: '';
  position: absolute;
  left: 0; top: 0; bottom: 0;
  width: 3rpx;
  background: var(--ac);
  border-radius: 0 8rpx 8rpx 0;
}
.dc-ctl-head:hover { background: rgba(var(--ac-rgb), 0.12); }
/* 折叠态收紧留白、去掉底部分割线（与营运明细一致） */
.dc-ctl.folded .dc-ctl-head { margin-bottom: 0; padding-top: 10rpx; padding-bottom: 10rpx; border-bottom-color: transparent; }
/* 展开内容里的导出行：右对齐，提示文字轻，胶囊不被压缩 */
.dc-ctl-export-row {
  flex: 1 1 100%;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12rpx;
  padding: 4rpx 2rpx 0;
}
.dc-ctl-export-tip { font-size: 17rpx; color: rgba(255,255,255,0.4); }
/* 共享的 dc-sec-* 字号/箭头（同时供 .dc-ctl-head 与 .rk-ops-sep 使用，见下方统一定义） */

/* ③ 控制行：分组标签（上）+ 胶囊控件（下） */
.dc-controls {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14rpx;
  padding: 16rpx 20rpx 14rpx;
}
.dc-group { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.dc-group-line { flex: 1 1 100%; }
.dc-group-label { font-size: 21rpx; color: rgba(255, 255, 255, 0.55); letter-spacing: 1rpx; }
.dc-seg {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  min-width: 0;
  padding: 6rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.05);
  border: 2rpx solid rgba(255, 255, 255, 0.08);
}
.dc-seg-btn {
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
.dc-seg-btn:hover { color: #fff; background: rgba(255, 255, 255, 0.08); }
.dc-seg-btn:active { transform: scale(0.97); }
.dc-seg-btn.on {
  color: var(--ac-text);
  background: linear-gradient(135deg, var(--ac), var(--ac-2));
  border-color: rgba(var(--ac-rgb), 0.6);
  box-shadow: 0 6rpx 16rpx rgba(var(--ac-rgb), 0.3), inset 0 1rpx 0 rgba(255, 255, 255, 0.22);
}
.dc-seg-limits .dc-seg-btn { font-size: 19rpx; padding: 9rpx 8rpx; }
.dc-line-query {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  padding: 6rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.05);
  border: 2rpx solid rgba(255, 255, 255, 0.1);
}
.dc-line-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 56rpx;
  box-sizing: border-box;
  padding: 0 20rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.06);
  border: 2rpx solid rgba(var(--ac-rgb), 0.35);
  color: #fff;
  font-size: 24rpx;
  transition: border-color 0.18s, box-shadow 0.18s, background 0.18s;
}
.rk-line-go.dc-line-go {
  flex: 0 0 auto;
  height: 56rpx;
  line-height: 56rpx;
  padding: 0 24rpx;
  border-radius: 999rpx;
  font-size: 21rpx;
  font-weight: 800;
  color: #fff;
  white-space: nowrap;
  background: linear-gradient(135deg, var(--ac), var(--ac-2));
  border: 2rpx solid transparent;
  cursor: pointer;
  user-select: none;
  transition: box-shadow 0.18s, opacity 0.18s;
}
.rk-line-go.dc-line-go.busy { opacity: 0.55; pointer-events: none; }
/* 键盘 / 点击聚焦：强调色描边 + 4rpx 光晕，输入框 / 分段 / 查询键统一 */
.dc-tab:focus, .dc-seg-btn:focus, .dc-icon:focus, .dc-line-go:focus, .dc-line-input:focus {
  outline: none;
  border-color: var(--ac);
  box-shadow: 0 0 0 4rpx rgba(var(--ac-rgb), 0.22);
}
.dc-line-input:focus { background: rgba(255, 255, 255, 0.09); }

/* 内容区与居中空态图标卡 */
.dc-content { flex: 0 0 auto; min-height: 0; padding-top: 14rpx; }
.rank-empty.dc-empty {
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
.dc-empty-ico { font-size: 56rpx; line-height: 1.2; }
.dc-empty-txt { max-width: 100%; font-size: 21rpx; color: rgba(255, 255, 255, 0.48); line-height: 1.6; text-align: center; }

/* 现代列表卡：名次徽章 + 主信息 + 大号车速数字 */
.rank-list.dc-list { flex: 0 0 auto; min-width: 0; overflow: visible; padding: 4rpx 20rpx 12rpx; }
.rank-row.dc-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
  min-width: 0;
  margin-bottom: 10rpx;
  padding: 16rpx 16rpx;
  border-radius: 20rpx;
  border: 2rpx solid rgba(255, 255, 255, 0.07);
  background: rgba(255, 255, 255, 0.035);
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, transform 0.15s;
}
.rank-row.dc-row:hover { background: rgba(var(--ac-rgb), 0.12); border-color: rgba(var(--ac-rgb), 0.45); }
.rank-row.dc-row:active { transform: scale(0.985); }
.dc-rank {
  flex: 0 0 48rpx;
  width: 48rpx;
  height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  background: rgba(255, 255, 255, 0.05);
  border: 2rpx solid rgba(255, 255, 255, 0.12);
}
.dc-rank-no { font-size: 24rpx; font-weight: 800; color: rgba(255, 255, 255, 0.55); font-variant-numeric: tabular-nums; }
.rank-row.top1 .dc-rank { background: rgba(245, 158, 11, 0.18); border-color: rgba(245, 158, 11, 0.55); }
.rank-row.top1 .dc-rank-no { color: #f59e0b; font-size: 28rpx; }
.rank-row.top2 .dc-rank { background: rgba(255, 255, 255, 0.12); border-color: rgba(255, 255, 255, 0.42); }
.rank-row.top2 .dc-rank-no { color: rgba(255, 255, 255, 0.9); }
.rank-row.top3 .dc-rank { background: rgba(245, 158, 11, 0.08); border-color: rgba(245, 158, 11, 0.32); }
.rank-row.top3 .dc-rank-no { color: rgba(245, 158, 11, 0.75); }
.dc-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.dc-line1, .dc-line2 { display: flex; align-items: center; gap: 8rpx; min-width: 0; overflow: hidden; }
.dc-line-no { font-size: 30rpx; font-weight: 800; line-height: 1; color: #fff; white-space: nowrap; }
.dc-line-unit { font-size: 18rpx; color: rgba(255, 255, 255, 0.4); margin-left: 2rpx; }
.dc-dir { flex: 0 0 auto; padding: 2rpx 10rpx; border-radius: 999rpx; font-size: 18rpx; font-weight: 700; }
.dc-dir.d0 { color: #22d3ee; background: rgba(34, 211, 238, 0.14); border: 2rpx solid rgba(34, 211, 238, 0.3); }
.dc-dir.d1 { color: #fb7185; background: rgba(251, 113, 133, 0.14); border: 2rpx solid rgba(251, 113, 133, 0.3); }
.dc-org {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 19rpx;
  font-weight: 700;
  color: var(--ac-text);
  padding-left: 8rpx;
  border-left: 2rpx solid rgba(255, 255, 255, 0.1);
}
.dc-line2 { font-size: 18rpx; }
.dc-route { flex: 1 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: rgba(255, 255, 255, 0.58); }
.dc-sep { flex: 0 0 auto; color: rgba(255, 255, 255, 0.22); }
.dc-company { flex: 0 1 auto; min-width: 0; max-width: 160rpx; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: rgba(255, 255, 255, 0.38); }
.dc-time { flex: 0 0 auto; color: rgba(255, 255, 255, 0.34); font-variant-numeric: tabular-nums; white-space: nowrap; }
.dc-speed-wrap { flex: 0 0 auto; display: flex; align-items: center; justify-content: flex-end; gap: 8rpx; }
.dc-band { flex: 0 0 auto; align-self: center; width: 6rpx; height: 42rpx; border-radius: 3rpx; opacity: 0.9; }
.dc-speed { min-width: 64rpx; font-size: 42rpx; font-weight: 800; line-height: 1; color: var(--ac-text); text-align: right; font-variant-numeric: tabular-nums; }
.dc-unit { font-size: 18rpx; color: rgba(255, 255, 255, 0.45); }
.dc-drift { margin-left: 4rpx; font-size: 18rpx; color: #f59e0b; }
.rank-foot.dc-foot {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  padding: 10rpx 4rpx 20rpx;
  font-size: 18rpx;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.36);
}
.rank-foot-warn.dc-foot-warn { color: #f59e0b; }

/* ④ 营运明细分区标题条（不再是卡片套卡片的分隔线）
   2026-12-14：加 margin-top 留白与上方车速榜拉开距离，加底部分割线让两块功能区有明确分界
   折叠时：标题条随车速榜一起收起到概览条；展开时：标题条加顶部留白，防止与车速榜重叠 */
.rk-ops-sep.dc-section {
  flex: 0 0 auto;
  margin: 20rpx 20rpx 14rpx;
  padding: 14rpx 18rpx;
  border-radius: 22rpx;
  border-top: 1rpx solid rgba(255, 255, 255, 0.06);
  border-left: 4rpx solid var(--ac);
  background: rgba(var(--ac-rgb), 0.08);
  border-bottom: 1rpx solid rgba(255, 255, 255, 0.04);
  position: relative;
  z-index: 1;
}
.rk-ops-sep.dc-section::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3rpx;
  background: var(--ac);
  border-radius: 0 8rpx 8rpx 0;
}
/* 不再用 `.dc-section text` 一刀切：它会把摘要文字也顶成标题字号，
   与「榜单设置」那行一大一小。每个子类各自控字号（见下方 .dc-sec-*）。 */
/* 营运明细分区标题条：整条可点击折叠，右侧箭头常驻，折叠态只留标题条。
   必须 column 布局：标题行在上、明细表在下；若用 row，.dc-sec-body 会被挤到标题旁边，
   展开时表格与标题同排、折叠时残留半截高度——这就是「折叠存在问题」的根因。 */
.rk-ops-sep.dc-section { display: flex; flex-direction: column; align-items: stretch; gap: 0; }
.rk-ops-sep.dc-section .dc-sec-head { flex: 0 0 auto; width: 100%; min-width: 0; display: flex; align-items: center; gap: 10rpx; cursor: pointer; user-select: none; }
/* 两层折叠标题的统一设计规范（榜单设置 / 营运明细两行完全同款）：
   - 标题 + 摘要：同字号 20rpx（移动端 24rpx）、同字重 800；
     层级只靠透明度区分（标题 1.0，摘要 0.5），不再一大一小 / 一粗一细。
   - 图标：固定宽度，两行图标与文字起点对齐。
   - 箭头：统一 20rpx（移动端 24rpx）、同透明度、恒靠右。
   - 配色不依赖 var(--ac-text) 或父级继承（主题色切换会改写变量）。 */
.dc-ctl-head, .rk-ops-sep.dc-section .dc-sec-head { color: #e8edf5 !important; }
.dc-sec-ico { flex: 0 0 30rpx; width: 30rpx; text-align: center; font-size: 20rpx; color: #e8edf5 !important; }
.dc-sec-title { font-size: 20rpx; font-weight: 800; color: #e8edf5 !important; letter-spacing: 0.5rpx; white-space: nowrap; }
.dc-sec-sum { flex: 1 1 auto; min-width: 0; font-size: 20rpx; font-weight: 800; color: rgba(232,237,245,0.5) !important; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 箭头恒靠右：榜单设置行有 .dc-sec-sum 撑开，营运明细行无摘要，
   靠 margin-left:auto 统一把箭头推到最右 */
.dc-sec-arrow { flex: 0 0 auto; margin-left: auto; font-size: 20rpx; color: rgba(232,237,245,0.55) !important; transition: transform 0.18s ease; }
.dc-ctl.folded .dc-ctl-head .dc-sec-arrow,
.rk-ops-sep.dc-section.folded .dc-sec-arrow { transform: rotate(-90deg); }
/* 折叠后只留标题条：去掉展开态的上下留白与底部分割线，避免残留空白 */
.rk-ops-sep.dc-section.folded { margin-bottom: 0; padding-top: 10rpx; padding-bottom: 10rpx; border-bottom-color: transparent; }
/* v-show 展开时恢复 block 流式布局，保证 DataPanel 表格在标题行下方完整铺开 */
.rk-ops-sep.dc-section .dc-sec-body { width: 100%; display: block; }
.rank-org.dc-org {
  flex: 0 0 auto;
  min-height: 0;
  height: 56vh;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 4rpx 20rpx 20rpx;
  overflow: hidden;
}
/* 折叠后只剩概览条，覆盖 createResizable 写入的 inline height */
.rank-card.folded { height: auto !important; }
/* 与自编号查车同时打开时收紧档位卡留白（高度仍由 inline height 控制） */
.rank-card.stacked .dc-tabs { padding-top: 12rpx; }

/* PC + 移动端双端兼容：窄屏折行、截断长文本、禁止横向滚动条 */
@media (max-width: 720px) {
  .rank-card.dc-panel { width: 100%; max-width: 100%; border-radius: 24rpx; }
  .dc-head { gap: 10rpx; padding: 16rpx 24rpx 14rpx; }
  .dc-title { font-size: 28rpx; }
  .dc-sub { font-size: 17rpx; }
  .dc-icon { width: 48rpx; min-width: 48rpx; height: 48rpx; font-size: 22rpx; }
  .dc-tabs { gap: 8rpx; padding: 12rpx 12rpx 2rpx; }
  .dc-tab { padding: 12rpx 4rpx; border-radius: 18rpx; }
  .dc-tab-ico { font-size: 28rpx; }
  .dc-tab-txt { font-size: 18rpx; }
  .dc-controls { flex-wrap: wrap; gap: 10rpx; padding: 12rpx 12rpx 10rpx; }
  .dc-group { flex: 1 1 100%; }
  .dc-seg-btn { font-size: 19rpx; padding: 9rpx 8rpx; }
  .dc-line-input { height: 52rpx; font-size: 22rpx; }
  .rk-line-go.dc-line-go { height: 52rpx; line-height: 52rpx; padding: 0 18rpx; font-size: 19rpx; }
  .rank-empty.dc-empty { margin: 10rpx 12rpx 16rpx; padding: 32rpx 16rpx; }
  .rank-list.dc-list { padding: 2rpx 12rpx 6rpx; }
  .rank-row.dc-row { flex-wrap: wrap; align-items: flex-start; gap: 10rpx; padding: 14rpx 12rpx; }
  .dc-rank { order: 1; flex: 0 0 44rpx; width: 44rpx; height: 44rpx; border-radius: 14rpx; }
  .dc-main { order: 2; flex: 1 1 calc(100% - 60rpx); }
  .dc-speed-wrap { order: 3; flex: 1 1 100%; justify-content: flex-end; margin-top: 2rpx; }
  .dc-route, .dc-org, .dc-company { max-width: 100%; }
  .dc-company { max-width: 120rpx; }
  .rk-ops-sep.dc-section { margin: 20rpx 20rpx 14rpx; }
  .rank-foot.dc-foot { font-size: 18rpx; }
  .rank-org.dc-org { padding: 4rpx 12rpx 16rpx; }
  /* 两层折叠标题行窄屏适配：两行同款留白/字号， tighten 但保持一致 */
  .dc-ctl-head, .rk-ops-sep.dc-section { margin: 12rpx 12rpx 8rpx; padding: 10rpx 12rpx; }
  .dc-sec-title { font-size: 20rpx !important; }
  .dc-sec-sum { font-size: 20rpx !important; }
  .dc-ctl-export-row { flex: 1 1 100%; justify-content: flex-end; padding-top: 2rpx; }
  .dc-ctl-export-tip { font-size: 16rpx !important; }
}


/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .rk-grip.dc-grip { font-size: 35rpx !important; }
  .dc-sub { font-size: 26rpx !important; }
  .dc-icon { font-size: 31rpx !important; }
  .dc-icon.fold-btn { font-size: 31rpx !important; }
  .dc-tab-txt { font-size: 27rpx !important; }
  .dc-group-label { font-size: 28rpx !important; }
  .dc-seg-btn { font-size: 28rpx !important; }
  .dc-seg-limits .dc-seg-btn { font-size: 28rpx !important; }
  .dc-line-input { font-size: 31rpx !important; }
  .rk-line-go.dc-line-go { font-size: 28rpx !important; }
  .dc-empty-txt { font-size: 30rpx !important; }
  .dc-rank-no { font-size: 33rpx !important; }
  .rank-row.top1 .dc-rank-no { font-size: 38rpx !important; }
  .dc-line-unit { font-size: 27rpx !important; }
  .dc-dir { font-size: 27rpx !important; }
  .dc-org { font-size: 28rpx !important; }
  .dc-line2 { font-size: 27rpx !important; }
  .dc-unit { font-size: 27rpx !important; }
  .dc-drift { font-size: 27rpx !important; }
  .rank-foot.dc-foot { font-size: 27rpx !important; }
  /* 去掉原先 `.dc-section text{30rpx!important}` 的一刀切：它把摘要也顶成 30rpx，
     盖过下面 .dc-sec-*.important，造成与「榜单设置」行一大一小。 */
  .dc-title { font-size: 38rpx !important; }
  .dc-tab-ico { font-size: 38rpx !important; }
  /* 两层折叠标题行的移动端字号：两行共用同一套 dc-sec-*，完全一致 */
  .dc-sec-ico { font-size: 24rpx !important; }
  .dc-sec-title { font-size: 24rpx !important; }
  .dc-sec-sum { font-size: 24rpx !important; }
  .dc-sec-arrow { font-size: 24rpx !important; }
  .dc-ctl-export-tip { font-size: 24rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
