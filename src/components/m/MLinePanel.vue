<template>
  <view class="boundless-mlp">
    <!-- 线路头：徽标 + 起讫站 + 首末班，折叠态也常驻；运营公司徽标跟在路线徽标下方 -->
    <view class="boundless-mlp-head">
      <view class="boundless-mlp-head-side">
        <!-- 线路徽标兼作方向切换：点击在上下行之间切换（环形线只显示「环形」不可切） -->
        <view
          class="boundless-m-badge boundless-mlp-badge"
          :class="badgeCls"
          :data-tip="isLoop ? '环形线路' : '点击切换上下行'"
          @click.stop="onDirTap"
        >
          <text>{{ lineNoText }}</text>
          <text class="boundless-mlp-badge-dir">{{ isLoop ? '环形' : (direction === 1 ? '下行' : '上行') }}</text>
        </view>
      </view>
      <view class="boundless-mlp-head-main">
        <view class="boundless-mlp-route" @click.stop="copyLineInfo">
          <text>{{ startName }}</text>
          <text class="boundless-mlp-arrow">→</text>
          <text>{{ endName }}</text>
          <view class="boundless-org-tag" v-for="o in orgTags" :key="o.key" :class="{ 'boundless-foreign': o.isForeign }">
            <image v-if="o.logo" class="boundless-org-logo" :src="o.logo" mode="aspectFit" />
            <text v-else class="boundless-org-no">{{ o.no }}</text>
            <text class="boundless-org-name">{{ o.short }}</text>
          </view>
        </view>
        <view class="boundless-mlp-meta">
          <text v-if="base.earlyHour">首班 {{ base.earlyHour }}</text>
          <text v-if="base.lastHour" class="boundless-mlp-sep">·</text>
          <text v-if="base.lastHour">末班 {{ base.lastHour }}</text>
          <text v-if="base.price" class="boundless-mlp-sep">·</text>
          <text v-if="base.price">票价 ¥{{ base.price }}</text>
          <text class="boundless-mlp-sep">·</text>
          <text>{{ stops.length }} 站 · {{ onlineCount }} 辆在线</text>
        </view>
      </view>
      <!-- 工具分组：菜单 / 标签 / 全市 / 刷新 / 收藏 / 展开收起，与公司徽标同一行靠右 -->
      <view class="boundless-mlp-tools">
        <view class="boundless-mlp-toolgrp">
          <view class="boundless-mlp-qbtn" data-tip="功能菜单" @click.stop="$emit('open-menu')"><MIcon name="list" :size="16" /></view>
          <view class="boundless-mlp-qbtn" :class="{ 'boundless-on': showLabels }" data-tip="显示 / 隐藏站名与车标签" @click.stop="$emit('toggle-labels')"><MIcon :name="showLabels ? 'eye' : 'eye-off'" :size="16" /></view>
          <view class="boundless-mlp-qbtn" data-tip="切换到全市视图" @click.stop="$emit('open-city')"><MIcon name="city" :size="16" /></view>
          <view class="boundless-mlp-qbtn" :class="{ 'boundless-spin': loading || planLoading }" data-tip="刷新营运车辆与待发车辆" @click.stop="$emit('refresh')"><MIcon name="refresh" :size="16" /></view>
          <view class="boundless-mlp-qbtn boundless-mlp-qbtn--fav"><FavStar :line="favLine" small /></view>
          <view class="boundless-mlp-qbtn boundless-mlp-toggle" :class="{ 'boundless-open': expanded }" data-tip="展开详情 / 收起隐藏" @click.stop="onToggle"><MIcon name="chevron" :size="16" /></view>
        </view>
      </view>
    </view>

    <!-- 展开态：三档内容 -->
    <block v-if="expanded">
      <!-- 指标行：首末班 / 票价 / 站数 / 在线（点站数复制站点明细、点在线复制车辆明细） -->
      <view class="boundless-mlp-ops">
        <view class="boundless-mlp-ops-i">
          <text class="boundless-mlp-ops-v">{{ base.earlyHour || '--' }}</text>
          <text class="boundless-mlp-ops-l">首班</text>
        </view>
        <view class="boundless-mlp-ops-i">
          <text class="boundless-mlp-ops-v">{{ base.lastHour || '--' }}</text>
          <text class="boundless-mlp-ops-l">末班</text>
        </view>
        <view class="boundless-mlp-ops-i">
          <text class="boundless-mlp-ops-v">¥{{ base.price || '--' }}</text>
          <text class="boundless-mlp-ops-l">票价</text>
        </view>
        <view class="boundless-mlp-ops-i boundless-mlp-ops-tap" data-tip="点击复制站点明细" @click="copyStopsInfo">
          <text class="boundless-mlp-ops-v">{{ stops.length }}</text>
          <text class="boundless-mlp-ops-l">站点 ⧉</text>
        </view>
        <view class="boundless-mlp-ops-i boundless-mlp-ops-tap" data-tip="点击复制在线车辆明细" @click="copyOnlineBuses">
          <text class="boundless-mlp-ops-v boundless-online">{{ onlineCount }}</text>
          <text class="boundless-mlp-ops-l">在线 ⧉</text>
        </view>
      </view>

      <view class="boundless-mlp-tabs">
        <view class="boundless-mlp-tab" :class="{ 'boundless-is-on': tab === 'stops' }" @click="tab = 'stops'">站点 {{ stops.length }}</view>
        <view class="boundless-mlp-tab" :class="{ 'boundless-is-on': tab === 'buses' }" @click="tab = 'buses'">车辆 {{ onlineCount }}</view>
        <view class="boundless-mlp-tab" :class="{ 'boundless-is-on': tab === 'plan' }" @click="tab = 'plan'">时刻表</view>
      </view>

      <view class="boundless-mlp-scroll">
        <!-- 站点 -->
        <block v-if="tab === 'stops'">
          <!-- 布局切换：列表 / 站牌横条（对齐 PC 端横竖版布局切换） -->
          <view class="boundless-mlp-sort" v-if="stops.length">
            <text class="boundless-mlp-sort-i" :class="{ 'boundless-is-on': stopLayout === 'list' }" @click="stopLayout = 'list'">列表</text>
            <text class="boundless-mlp-sort-i" :class="{ 'boundless-is-on': stopLayout === 'strip' }" @click="stopLayout = 'strip'">站牌</text>
          </view>
          <scroll-view class="boundless-mlp-strip" scroll-x v-if="stopLayout === 'strip' && stops.length">
            <view class="boundless-mlp-strip-row">
              <view
                class="boundless-mlp-strip-stop"
                v-for="(s, i) in stops"
                :key="'strip' + i"
                @click="$emit('pick-stop', { stop: s, dir: direction, idx: i })"
              >
                <view class="boundless-mlp-strip-dot" :class="{ 'boundless-term': i === 0 || i === stops.length - 1 }"></view>
                <text class="boundless-mlp-strip-name">{{ s.stopName }}</text>
                <text class="boundless-mlp-strip-tag" v-if="i === 0">起</text>
                <text class="boundless-mlp-strip-tag boundless-last" v-else-if="i === stops.length - 1">终</text>
                <view class="boundless-mlp-strip-buses" v-if="busesByStop[i] && busesByStop[i].length">
                  <text class="boundless-mlp-sb" v-for="(b, bi) in busesByStop[i]" :key="(b.busId || 'sb') + bi">
                    {{ fmtNo(b.orgId) }}
                  </text>
                </view>
              </view>
            </view>
          </scroll-view>
          <block v-if="stopLayout === 'list'">
          <view class="boundless-mlp-empty" v-if="stopsLoading">正在加载站点…</view>
          <view class="boundless-mlp-empty" v-else-if="!stops.length">暂无站点数据</view>
          <view
            class="boundless-mlp-stop"
            v-for="(s, i) in stops"
            :key="(s.stopId || 's') + i"
            @click="$emit('pick-stop', { stop: s, dir: direction, idx: i })"
          >
            <view class="boundless-mlp-stop-rail">
              <view class="boundless-mlp-stop-line" :class="{ 'boundless-first': i === 0, 'boundless-last': i === stops.length - 1 }"></view>
              <view class="boundless-mlp-stop-dot" :class="{ 'boundless-term': i === 0 || i === stops.length - 1 }"></view>
            </view>
            <view class="boundless-mlp-stop-main">
              <view class="boundless-mlp-stop-name">
                <text class="boundless-mlp-stop-tag" v-if="i === 0">起</text>
                <text class="boundless-mlp-stop-tag boundless-last" v-if="i === stops.length - 1 && stops.length > 1">终</text>
                <text>{{ s.stopName }}</text>
              </view>
              <view class="boundless-mlp-stop-tags" v-if="s.transferInfos && s.transferInfos.length">
                <text class="boundless-mlp-metro" v-for="t in s.transferInfos" :key="t.subwayLineNo">M {{ t.subwayLineNo }}号线</text>
              </view>
              <!-- 该站到站/在途车辆（同站多车时换行，超过 4 行内部滚动，最多支持 10 辆以上） -->
              <view class="boundless-mlp-stop-buses" v-if="busesByStop[i] && busesByStop[i].length">
                <text class="boundless-mlp-sb" v-for="(b, bi) in busesByStop[i]" :key="(b.busId || 'sb') + bi">
                  {{ fmtNo(b.orgId) }} · {{ b.gpsSpeed != null ? b.gpsSpeed : '—' }}km/h
                </text>
              </view>
            </view>
            <MIcon name="chevron" :size="16" />
          </view>
          </block>
        </block>

        <!-- 车辆 -->
        <block v-else-if="tab === 'buses'">
          <view class="boundless-mlp-sort" v-if="buses.length > 1">
            <text class="boundless-mlp-sort-i" :class="{ 'boundless-is-on': busSort === 'default' }" @click="busSort = 'default'">默认</text>
            <text class="boundless-mlp-sort-i" :class="{ 'boundless-is-on': busSort === 'speed' }" @click="busSort = 'speed'">按车速</text>
            <text class="boundless-mlp-sort-i" :class="{ 'boundless-is-on': busSort === 'stop' }" @click="busSort = 'stop'">在站优先</text>
          </view>
          <view class="boundless-mlp-empty" v-if="!buses.length">{{ loading ? '正在加载车辆…' : '当前方向没有在线车辆' }}</view>
          <view class="boundless-mlp-bus" v-for="(b, i) in sortedBuses" :key="(b.busId || 'b') + i" @click="$emit('pick-bus', b)">
            <view class="boundless-mlp-bus-main">
              <view class="boundless-mlp-bus-line1">
                <text class="boundless-mlp-bus-no">{{ fmtNo(b.orgId) }}</text>
                <text class="boundless-mlp-bus-state" :class="{ 'boundless-at': String(b.arrived) === '1' }">{{ String(b.arrived) === '1' ? '在站' : '行驶' }}</text>
              </view>
              <text class="boundless-mlp-bus-model">{{ busModel(b.orgId) || '车型未知' }}</text>
            </view>
            <view class="boundless-mlp-bus-right">
              <view class="boundless-mlp-speed-row">
                <text class="boundless-mlp-speed">{{ b.gpsSpeed != null ? b.gpsSpeed : '—' }}</text>
                <text class="boundless-mlp-unit">km/h</text>
              </view>
              <text class="boundless-mlp-time">{{ b.time || '--' }}</text>
            </view>
          </view>
        </block>

        <!-- 时刻表 -->
        <block v-else>
          <view class="boundless-mlp-copy-row" v-if="plans.length">
            <text class="boundless-mlp-copy-t">共 {{ plans.length }} 个班次</text>
            <view class="boundless-m-btn boundless-m-btn--sm" @click="copyPlans">复制时刻表</view>
          </view>
          <view class="boundless-mlp-empty" v-if="planLoading">时刻表加载中…</view>
          <view class="boundless-mlp-empty" v-else-if="planUnsupported">非集团线路暂不提供计划发车时刻</view>
          <view class="boundless-mlp-empty" v-else-if="!plans.length">暂无计划发车数据</view>
          <view class="boundless-mlp-plan" v-for="(p, i) in plans" :key="i">
            <text class="boundless-mlp-plan-time">{{ p.planStartTime || '--:--' }}</text>
            <text
              class="boundless-mlp-plan-go"
              :class="{ 'boundless-on': planStatus(p) === 'departed', 'boundless-pending': planStatus(p) === 'pending' }"
            >{{ planStatus(p) === 'departed' ? '已发' : (planStatus(p) === 'pending' ? '待发' : '') }}</text>
            <text class="boundless-mlp-plan-bus">{{ p.bus || '待分配' }}</text>
          </view>
        </block>
      </view>

      <view class="boundless-mlp-foot">
        <view class="boundless-m-btn boundless-m-btn--sm" data-tip="导出当前方向在线车辆（文本 / 图片 / Excel）" @click="$emit('export')">
          <MIcon name="export" :size="16" />
          <text>导出车辆</text>
        </view>
        <view class="boundless-m-btn boundless-m-btn--sm" data-tip="复制当前方向走向图为图片" @click="copyRouteImage">
          <MIcon name="map" :size="16" />
          <text>走向图</text>
        </view>
      </view>
    </block>
  </view>
</template>

<script>
import MIcon from './MIcon.vue'
import FavStar from '../FavStar.vue'
import { formatBusNo, getBusModel, getBrand } from '../../utils/busNumber.ts'
import { copyTable, renderRoutePng } from '../../utils/clipboard.ts'
import { companyKeyOfNo, orgInfo } from '../../utils/companies.ts'
import { foreignLineOf, findLine } from '../../utils/lineIndex.ts'
import { assetUrl } from '../../utils/asset.ts'
import { distance } from '../../utils/geo.ts'

export default {
  name: 'MLinePanel',
  components: { MIcon, FavStar },
  // 线路与两个方向的数据，全部由 MHome 加载后传入
  props: {
    line: { type: Object, default: () => ({}) },
    direction: { type: Number, default: 0 },
    isLoop: { type: Boolean, default: false },
    stopsByDir: { type: Object, default: () => ({ 0: [], 1: [] }) },
    routeByDir: { type: Object, default: () => ({ 0: [], 1: [] }) },
    baseByDir: { type: Object, default: () => ({ 0: null, 1: null }) },
    busesByDir: { type: Object, default: () => ({ 0: [], 1: [] }) },
    loading: { type: Boolean, default: false },
    stopsLoading: { type: Boolean, default: false },
    expanded: { type: Boolean, default: false },
    plans: { type: Array, default: () => [] },
    planLoading: { type: Boolean, default: false },
    planUnsupported: { type: Boolean, default: false },
    showLabels: { type: Boolean, default: true },
  },
  emits: ['set-dir', 'refresh', 'pick-bus', 'pick-stop', 'export', 'toggle', 'hide', 'open-city', 'toggle-labels', 'open-menu'],
  // 当前子标签与车辆编号映射版本
  data() {
    return {
      tab: 'stops',
      mapVersion: 0,
      // 车辆列表排序：default 原序 / speed 车速降序 / stop 在站优先
      busSort: 'default',
      // 站点布局：list 列表 / strip 站牌横条
      stopLayout: 'list',
    }
  },
  computed: {
    // 展示用线路号（含「路」时不再重复追加）
    lineNoText() {
      const n = this.line.lineName || this.line.lineNo || ''
      return /路$/.test(n) ? n : n + (n ? '路' : '')
    },
    // 当前方向的站点序列（环形线用 0 方向）
    stops() {
      const d = this.isLoop ? 0 : this.direction
      return this.stopsByDir[d] || []
    },
    // 当前方向的在线车辆（环形线合并两个方向）
    buses() {
      if (this.isLoop) return [...(this.busesByDir[0] || []), ...(this.busesByDir[1] || [])]
      return this.busesByDir[this.direction] || []
    },
    // 在线车辆数
    onlineCount() {
      return this.buses.length
    },
    // 当前方向基础信息（首末班 / 票价 / 起讫站）
    base() {
      return this.baseByDir[this.isLoop ? 0 : this.direction] || {}
    },
    // 起点站名
    startName() {
      const d = this.isLoop ? 0 : this.direction
      const st = this.stopsByDir[d] || []
      return this.base.startStop || (st.length ? st[0].stopName : '') || '起点'
    },
    // 终点站名
    endName() {
      const d = this.isLoop ? 0 : this.direction
      const st = this.stopsByDir[d] || []
      return this.base.endStop || (st.length ? st[st.length - 1].stopName : '') || '终点'
    },
    // 徽标配色：上行 / 下行 / 环形
    badgeCls() {
      if (this.isLoop) return 'boundless-m-badge--loop'
      return this.direction === 1 ? 'boundless-m-badge--down' : ''
    },
    // 当前方向（环形合并双向）的全部在线车辆
    allBuses() {
      if (this.isLoop) return [...(this.busesByDir[0] || []), ...(this.busesByDir[1] || [])]
      return this.busesByDir[this.direction] || []
    },
    // 运营公司徽标：优先静态台账（线路库 org 字段），台账缺 org 时再用当前方向在线车辆自编号首位兜底
    orgChips() {
      const cn = ['', '第一', '第二', '第三', '第四', '第五', '第六', '第七', '第八', '第九']
      const num = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 }
      const mk = (no) => ({ no, label: '武汉公交集团' + cn[no] + '营运公司', short: cn[no].slice(1) + '公司' })
      // 1) 静态对照表：线路库台账里的 org 全名（如「武汉公交集团第五营运公司」）
      const no = this.line.lineNo || this.line.lineName || ''
      const info = findLine(no) || findLine(this.line.lineName)
      if (info) {
        try {
          const oi = orgInfo(info)
          const label = String((oi && oi.label) || '')
          const m = label.match(/第?([一二三四五六七八九])营运?公司?|^([一二三四五六七八九])公司/)
          const ch = m && (m[1] || m[2])
          if (ch && num[ch]) return [mk(num[ch])]
        } catch (e) { /* 台账缺失时走车辆兜底 */ }
      }
      // 2) 兜底：从在线车辆自编号首位推断（PC LineStops.operatorCompanies 口径）
      const set = new Set()
      this.buses.forEach((b) => {
        const d = String(b.orgId || '').charAt(0)
        if (d >= '1' && d <= '9') set.add(Number(d))
      })
      return [...set].sort((a, b) => a - b).map(mk)
    },
    // 运营公司徽标胶囊（与 PC 端 .org-tag 同一套结构与样式）
    orgTags() {
      const list = this.orgChips.map((o) => ({ key: 'g' + o.no, no: o.no, short: o.short, label: o.label, isForeign: false, logo: '' }))
      const foreign = this.foreignCompany
      if (foreign) {
        const label = String(foreign.label || foreign.short || '')
        list.push({
          key: 'f',
          no: '?',
          short: label || '非集团',
          isForeign: true,
          logo: foreign.logo ? assetUrl(foreign.logo) : '',
        })
      }
      return list
    },
    // 非集团线路的运营公司（走台账归属，与 PC 端 LineStops 同口径）
    foreignCompany() {
      const no = this.line.lineName || this.line.lineNo || ''
      if (!no) return null
      const key = companyKeyOfNo(no)
      const info = foreignLineOf(no) || foreignLineOf(this.line.lineNo)
      if (key === 'JT' && !info) return null
      try {
        return orgInfo({ no, companyKey: (info && info.companyKey) || key, org: info && info.org })
      } catch (e) {
        return null
      }
    },
    // 收藏按钮需要的线路摘要
    favLine() {
      const no = this.line.lineNo || this.line.lineName || ''
      return {
        no,
        code: this.line.lineCode || no,
        name: this.line.lineName || no,
        start: this.startName,
        end: this.endName,
        companyKey: companyKeyOfNo(no),
      }
    },
    // 每站挂载的车辆：按经纬度就近匹配到站序（同站多车全部列出）
    busesByStop() {
      const arr = this.stops || []
      const out = arr.map(() => [])
      if (!arr.length) return out
      this.buses.forEach((b) => {
        const lat = Number(b.lat != null ? b.lat : b.latitude)
        const lng = Number(b.lng != null ? b.lng : b.longitude)
        if (!isFinite(lat) || !isFinite(lng)) return
        let best = -1
        let bestD = Infinity
        for (let i = 0; i < arr.length; i++) {
          const s = arr[i]
          const sla = Number(s.latitude != null ? s.latitude : s.lat)
          const sln = Number(s.longitude != null ? s.longitude : s.lng)
          if (!isFinite(sla) || !isFinite(sln)) continue
          const d = distance(lat, lng, sla, sln)
          if (d < bestD) { bestD = d; best = i }
        }
        if (best >= 0) out[best].push(b)
      })
      return out
    },
    // 在线车辆标识集合（busId / 自编号 / 格式化自编号），用于标记时刻表里的「已上线」
    onlineKeys() {
      const set = new Set()
      this.allBuses.forEach((b) => {
        if (b.busId) set.add(String(b.busId))
        if (b.orgId) set.add(String(b.orgId))
        if (b.busNo) set.add(String(b.busNo))
        const f = formatBusNo(b.orgId)
        if (f) set.add(String(f))
      })
      return set
    },
    // 车辆列表按所选排序
    sortedBuses() {
      const arr = [...this.buses]
      if (this.busSort === 'speed') {
        arr.sort((a, b) => Number(b.gpsSpeed || 0) - Number(a.gpsSpeed || 0))
      } else if (this.busSort === 'stop') {
        arr.sort((a, b) => (String(b.arrived) === '1' ? 1 : 0) - (String(a.arrived) === '1' ? 1 : 0))
      }
      return arr
    },
  },
  methods: {
    // 头部切换按钮：收起态 → 展开；展开态 → 整体隐藏
    onToggle() {
      if (this.expanded) this.$emit('hide')
      else this.$emit('toggle')
    },
    // 点击线路徽标切换方向（上行 ↔ 下行；环形线不切换）
    onDirTap() {
      if (this.isLoop) return
      this.$emit('set-dir', this.direction === 1 ? 0 : 1)
    },
    // 班次综合状态（与 PC LinePlan.planStatus 同口径）：
    // departed = 已在线（含提前发出）/ pending = 未在线且未到点 / '' = 已过点且未在线
    planStatus(p) {
      if (!p) return ''
      if (this.isPlanOnline(p)) return 'departed'
      const t = String(p.planStartTime || '').trim()
      const m = /^(\d{1,2}):(\d{2})/.exec(t)
      if (!m) return ''
      const now = new Date()
      const mins = now.getHours() * 60 + now.getMinutes()
      const plan = Number(m[1]) * 60 + Number(m[2])
      return plan > mins ? 'pending' : ''
    },
    // 计划班次是否对应在线车辆
    isPlanOnline(p) {
      const bus = String((p && (p.bus || p.orgBusNo || p.orgBusId)) || '').trim()
      if (!bus) return false
      const set = this.onlineKeys
      if (set.has(bus)) return true
      const digits = bus.replace(/[^0-9]/g, '')
      if (!digits) return false
      for (const k of set) {
        if (String(k).replace(/[^0-9]/g, '') === digits) return true
      }
      return false
    },
    // 复制当前方向走向图为 PNG 图片（与 PC 端 copyRouteImage 同一实现）
    copyRouteImage() {
      const dirName = this.isLoop ? '环形' : (this.direction === 0 ? '上行' : '下行')
      const cols = this.stops
      if (!cols || !cols.length) {
        uni.showToast({ title: '当前方向无站点数据', icon: 'none' })
        return
      }
      const b = this.base || {}
      const png = renderRoutePng({
        lineName: this.line.lineName || this.line.lineNo,
        lineNo: this.line.lineNo,
        dirName,
        startStop: b.startStop || this.startName || '起点',
        endStop: b.endStop || this.endName || '终点',
        earlyHour: b.earlyHour || '',
        lastHour: b.lastHour || '',
        price: b.price || '',
        cols: cols.map((c) => ({
          stopName: c.stopName,
          hasSubway: !!(c.transferInfos && c.transferInfos.length),
        })),
      })
      if (!png) {
        uni.showToast({ title: '生成走向图失败', icon: 'none' })
        return
      }
      if (typeof document !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        const arr = png.split(',')
        const mime = arr[0].match(/:(.*?);/)[1]
        const bstr = atob(arr[1])
        let n = bstr.length
        const u8arr = new Uint8Array(n)
        while (n--) u8arr[n] = bstr.charCodeAt(n)
        const blob = new Blob([u8arr], { type: mime })
        const item = new ClipboardItem({ [mime]: blob })
        navigator.clipboard.write([item]).then(() => {
          uni.showToast({ title: '已复制' + dirName + '走向图为图片', icon: 'none' })
        }).catch(() => {
          uni.showToast({ title: '复制失败，请重试', icon: 'none' })
        })
      } else {
        uni.showToast({ title: '当前环境不支持图片复制', icon: 'none' })
      }
    },
    // 复制线路基本信息（点线路头触发，字段与 PC 端 copyLineInfo 对齐）
    copyLineInfo() {
      const b = this.base || {}
      const dirName = this.isLoop ? '环形' : (this.direction === 0 ? '上行' : '下行')
      const rows = [
        ['线路', this.lineNoText],
        ['方向', dirName],
        ['起点站', this.startName],
        ['终点站', this.endName],
        ['首班时间', b.earlyHour || '--'],
        ['末班时间', b.lastHour || '--'],
        ['票价', '¥' + (b.price || '--')],
        ['站点数', String(this.stops.length)],
        ['在线车辆', String(this.onlineCount)],
      ]
      copyTable({
        title: this.lineNoText + '（' + dirName + '） 线路信息',
        columns: ['项目', '内容'],
        rows,
        toast: '已复制线路信息',
        imageToast: '已导出线路信息图片',
        excelToast: '已导出线路信息 Excel 文件',
      })
    },
    // 复制当前方向计划发车时刻（与 PC 端 copyPlans 对齐）
    copyPlans() {
      const arr = this.plans || []
      if (!arr.length) {
        uni.showToast({ title: '暂无发车时刻数据', icon: 'none' })
        return
      }
      const dirName = this.isLoop ? '环形' : (this.direction === 0 ? '上行' : '下行')
      const rows = arr.map((p) => [
        p.planStartTime || '--:--',
        this.isPlanOnline(p) ? '已上线' : '待发',
        p.bus || '待分配',
      ])
      copyTable({
        title: this.lineNoText + '（' + dirName + '） 计划发车 ' + rows.length + ' 班',
        columns: ['计划时间', '状态', '自编号'],
        rows,
        toast: '已复制 ' + rows.length + ' 个班次',
        imageToast: '已导出时刻表图片',
        excelToast: '已导出时刻表 Excel 文件',
      })
    },
    // 复制当前方向站点明细（与桌面端同表头，走统一 copyTable 出口）
    copyStopsInfo() {
      const cols = this.stops
      if (!cols || !cols.length) {
        uni.showToast({ title: '当前方向无站点数据', icon: 'none' })
        return
      }
      const dirName = this.isLoop ? '环形' : (this.direction === 0 ? '上行' : '下行')
      const rows = cols.map((s, i) => {
        const transfer = (s.transferInfos || [])
          .map((t) => (t && t.subwayLineNo ? t.subwayLineNo + '号线' : ''))
          .filter(Boolean)
          .join('/')
        const mark = i === 0 ? '起点站' : i === cols.length - 1 ? '终点站' : ''
        return [String(i + 1), s.stopName || '未知站点', String(s.stopNo || ''), transfer || '—', mark || '—']
      })
      copyTable({
        title: this.lineNoText + '（' + dirName + '） 沿线 ' + cols.length + ' 站',
        columns: ['序号', '站名', '站号', '换乘', '标记'],
        rows,
        toast: '已复制 ' + cols.length + ' 站信息',
        imageToast: '已导出 ' + cols.length + ' 站信息图片',
        excelToast: '已导出 ' + cols.length + ' 站信息 Excel 文件',
      })
    },
    // 复制当前方向在线车辆明细
    copyOnlineBuses() {
      const arr = this.buses
      if (!arr.length) {
        uni.showToast({ title: '当前无在线车辆', icon: 'none' })
        return
      }
      const dirName = this.isLoop ? '环形' : (this.direction === 0 ? '上行' : '下行')
      const rows = arr.map((b) => {
        const coord = b.lat != null && b.lng != null ? b.lat + ',' + b.lng : '--'
        return [
          this.fmtNo(b.orgId),
          this.busModel(b.orgId) || '车型未知',
          String(b.time || b.gpsTime || '--'),
          String(b.gpsSpeed != null ? b.gpsSpeed : '--') + 'km/h',
          String(b.arrived) === '1' ? '在站' : '行驶',
          coord,
        ]
      })
      copyTable({
        title: this.lineNoText + '（' + dirName + '） 在线 ' + rows.length + ' 辆',
        columns: ['编号', '车型', '时间', '速度', '状态', '经纬度'],
        rows,
        toast: '已复制 ' + rows.length + ' 辆车信息',
        imageToast: '已导出 ' + rows.length + ' 辆车信息图片',
        excelToast: '已导出 ' + rows.length + ' 辆车信息 Excel 文件',
      })
    },
    // 自编号格式化（依赖映射版本触发重渲染）
    fmtNo(orgId) {
      void this.mapVersion
      return formatBusNo(orgId) || orgId || '未知编号'
    },
    // 车型展示（品牌 + 型号）
    busModel(orgId) {
      void this.mapVersion
      const model = getBusModel(orgId)
      if (!model) return ''
      return getBrand(model) + ' | ' + model
    },
  },
}
</script>

<style scoped>
.boundless-mlp {
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 0 14px 0;
}
.boundless-mlp-head {
  flex: 0 0 auto;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding-bottom: 10px;
}
/* 左侧竖排：线路徽标在上，运营公司徽标跟在正下方 */
.boundless-mlp-head-side {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
.boundless-mlp-head-main {
  flex: 1;
  min-width: 0;
}
.boundless-mlp-route {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
  color: #eef1ff;
  white-space: nowrap;
  overflow: hidden;
}
.boundless-mlp-route text {
  white-space: nowrap;
}
.boundless-mlp-route .boundless-org-tag {
  margin-left: 4px;
}
.boundless-mlp-route text {
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mlp-arrow {
  flex: 0 0 auto;
  color: rgba(232, 236, 255, 0.4);
}
.boundless-mlp-meta {
  margin-top: 3px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.5);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mlp-sep {
  margin: 0 4px;
}
@keyframes mlp-spin {
  to { transform: rotate(360deg); }
}
/* 线路徽标兼作方向切换：线路号 + 方向文字，同色系胶囊 */
.boundless-mlp-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
.boundless-mlp-badge-dir {
  font-size: 11px;
  font-weight: 700;
  opacity: 0.82;
}
.boundless-mlp-tools {
  flex: 0 0 auto;
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}
.boundless-mlp-toolgrp {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.boundless-mlp-qbtn {
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  color: #eef1ff;
  background: transparent;
}
.boundless-mlp-qbtn.boundless-on {
  color: #06121f;
  background: linear-gradient(135deg, #67e8f9, #22d3ee);
}
.boundless-mlp-qbtn.boundless-spin .boundless-mi {
  animation: mlp-spin 0.9s linear infinite;
}
.boundless-mlp-tabs {
  flex: 0 0 auto;
  display: flex;
  gap: 6px;
  padding: 2px 0 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.boundless-mlp-tab {
  flex: 1;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
  color: rgba(232, 236, 255, 0.6);
  background: rgba(255, 255, 255, 0.04);
}
.boundless-mlp-tab.boundless-is-on {
  color: #fff;
  background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.24);
  box-shadow: inset 0 0 0 1px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.5);
}
.boundless-mlp-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 8px 0 6px;
}
.boundless-mlp-empty {
  padding: 36px 10px;
  text-align: center;
  font-size: 13px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mlp-stop {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 4px 2px;
  color: rgba(232, 236, 255, 0.4);
}
.boundless-mlp-stop-rail {
  position: relative;
  flex: 0 0 auto;
  width: 16px;
  align-self: stretch;
  display: flex;
  align-items: center;
  justify-content: center;
}
.boundless-mlp-stop-line {
  position: absolute;
  left: 50%;
  top: 0;
  bottom: 0;
  width: 2px;
  transform: translateX(-50%);
  background: rgba(148, 163, 255, 0.3);
}
.boundless-mlp-stop-line.boundless-first {
  top: 50%;
}
.boundless-mlp-stop-line.boundless-last {
  bottom: 50%;
}
.boundless-mlp-stop-dot {
  position: relative;
  z-index: 1;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #0b1020;
  border: 2px solid #cbd5e1;
}
.boundless-mlp-stop-dot.boundless-term {
  width: 14px;
  height: 14px;
  background: #22d3ee;
  border-color: #ffffff;
}
.boundless-mlp-stop-main {
  flex: 1;
  min-width: 0;
}
.boundless-mlp-stop-name {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 14px;
  font-weight: 500;
  color: #eef1ff;
}
.boundless-mlp-stop-tag {
  flex: 0 0 auto;
  padding: 0 4px;
  border-radius: 4px;
  font-size: 10px;
  line-height: 16px;
  color: #052e16;
  background: #22c55e;
}
.boundless-mlp-stop-tag.boundless-last {
  color: #422006;
  background: #f59e0b;
}
.boundless-mlp-stop-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 3px;
}
.boundless-mlp-metro {
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  line-height: 16px;
  color: #c7d2fe;
  background: rgba(99, 102, 241, 0.2);
}
.boundless-mlp-bus {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 6px 0;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
}
.boundless-mlp-bus:active {
  background: rgba(255, 255, 255, 0.08);
}
.boundless-mlp-bus-main {
  flex: 1;
  min-width: 0;
}
.boundless-mlp-bus-line1 {
  display: flex;
  align-items: center;
  gap: 6px;
}
.boundless-mlp-bus-no {
  font-size: 16px;
  font-weight: 800;
  color: #eef1ff;
  letter-spacing: 0.4px;
}
.boundless-mlp-bus-state {
  padding: 0 6px;
  border-radius: 999px;
  font-size: 10px;
  line-height: 16px;
  color: #a5f3fc;
  background: rgba(34, 211, 238, 0.16);
}
.boundless-mlp-bus-state.boundless-at {
  color: #6ee7b7;
  background: rgba(52, 211, 153, 0.16);
}
.boundless-mlp-bus-model {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  color: rgba(232, 236, 255, 0.45);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mlp-bus-right {
  flex: 0 0 auto;
  text-align: right;
}
.boundless-mlp-speed-row {
  display: flex;
  align-items: baseline;
  justify-content: flex-end;
  gap: 3px;
}
.boundless-mlp-speed {
  font-size: 20px;
  font-weight: 800;
  color: #eef1ff;
}
.boundless-mlp-unit {
  font-size: 10px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mlp-time {
  display: block;
  margin-top: 1px;
  font-size: 11px;
  color: rgba(232, 236, 255, 0.42);
}
.boundless-mlp-plan {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 4px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.boundless-mlp-plan-time {
  font-size: 15px;
  font-weight: 700;
  color: #eef1ff;
  font-variant-numeric: tabular-nums;
}
.boundless-mlp-plan-bus {
  font-size: 12px;
  color: rgba(232, 236, 255, 0.55);
}
.boundless-mlp-foot {
  flex: 0 0 auto;
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 0 calc(10px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

/* 运营公司徽标行 */
.boundless-mlp-orgs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-bottom: 8px;
}
.boundless-mlp-org {
  padding: 0 8px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 20px;
  color: #c7d2fe;
  background: rgba(99, 102, 241, 0.18);
  border: 1px solid rgba(99, 102, 241, 0.32);
}
/* 工具组里的收藏星标：撑满小方按钮并居中 */
.boundless-mlp-qbtn--fav {
  color: #eef1ff;
}
.boundless-mlp-qbtn--fav .boundless-fav-star {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: transparent;
}
/* 展开 / 收起切换：只转内层箭头（收起朝上、展开朝下），按钮本体与提示不动 */
.boundless-mlp-toggle .boundless-mi {
  transform: rotate(-90deg);
  transition: transform 0.2s ease;
}
.boundless-mlp-toggle.boundless-open {
  background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.22);
}
.boundless-mlp-toggle.boundless-open .boundless-mi {
  transform: rotate(90deg);
}
/* 指标行：首末班 / 票价 / 站数 / 在线 */
.boundless-mlp-ops {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  padding: 8px 0 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.07);
}
.boundless-mlp-ops-i {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.boundless-mlp-ops-tap:active {
  opacity: 0.6;
}
.boundless-mlp-ops-v {
  font-size: 15px;
  font-weight: 700;
  color: #eef1ff;
  font-variant-numeric: tabular-nums;
}
.boundless-mlp-ops-v.boundless-online {
  color: #22d3ee;
}
.boundless-mlp-ops-l {
  font-size: 11px;
  color: rgba(232, 236, 255, 0.45);
}
/* 车辆排序 */
.boundless-mlp-sort {
  display: flex;
  gap: 6px;
  padding: 2px 0 8px;
}
.boundless-mlp-sort-i {
  height: 28px;
  padding: 0 10px;
  display: flex;
  align-items: center;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
  color: rgba(232, 236, 255, 0.6);
  background: rgba(255, 255, 255, 0.05);
}
.boundless-mlp-sort-i.boundless-is-on {
  color: #06121f;
  background: linear-gradient(135deg, #67e8f9, #22d3ee);
}
/* 时刻表班次状态 */
.boundless-mlp-plan-go {
  flex: 0 0 auto;
  margin-left: auto;
  margin-right: 8px;
  padding: 0 6px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 18px;
  color: rgba(232, 236, 255, 0.55);
  background: rgba(255, 255, 255, 0.06);
}
.boundless-mlp-plan-go.boundless-on {
  color: #6ee7b7;
  background: rgba(52, 211, 153, 0.16);
}
.boundless-mlp-plan-go.boundless-pending {
  color: #fcd34d;
  background: rgba(251, 191, 36, 0.16);
}
/* 站点上的车辆标签：换行铺开，最多显示 4 行（约 10 辆以上）后内部滚动 */
.boundless-mlp-stop-buses {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 5px;
  max-height: 76px;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}
.boundless-mlp-sb {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10px;
  line-height: 16px;
  color: #a5f3fc;
  background: rgba(34, 211, 238, 0.14);
  border: 1px solid rgba(34, 211, 238, 0.28);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.boundless-mlp-strip-buses {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 3px;
  margin-top: 3px;
  max-height: 66px;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}
.boundless-mlp-strip-stop {
  flex: 0 0 auto;
  width: 84px;
  align-self: flex-start;
}
</style>
