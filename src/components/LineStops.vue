<template>
  <view class="boundless-stops" :class="{ 'boundless-plain': plain, 'boundless-min-mode': minMode }">
    <!-- ════════════════════════════════════════════════════════ -->
    <!-- 非极简模式：原有完整布局                                -->
    <!-- ════════════════════════════════════════════════════════ -->
    <template v-if="!minMode">
    <!-- 卡1：线路头 —— 徽标 / 走向 / 公司 + 营运指标行 -->
    <view class="boundless-mod">
      <view class="boundless-mod-row boundless-head-row">
        <view class="boundless-line-badge" :class="isLoop ? 'boundless-loop' : (dir === 0 ? 'boundless-up' : 'boundless-down')">{{ lineName }}</view>
        <view class="boundless-hd-body">
          <view class="boundless-hd-route">
            <text class="boundless-hd-tag boundless-hd-tag-first">起</text>
            <text class="boundless-hd-start">{{ activeBase.startStop || startStop || '起点' }}</text>
            <text class="boundless-hd-arrow">⇌</text>
            <text class="boundless-hd-tag boundless-hd-tag-last">终</text>
            <text class="boundless-hd-end">{{ activeBase.endStop || endStop || '终点' }}</text>
          </view>
          <!-- 营运公司徽标 —— 圆形徽标 + 公司名，横向滚动，永不换行 -->
          <view class="boundless-hd-orgs" v-if="operatorCompanies.length || (isForeignLine && foreignCompany)">
            <view class="boundless-hd-orgs-inner">
              <view class="boundless-org-tag" v-for="c in operatorCompanies" :key="c.no" :title="`${c.label}（双击定位到线路库）`" @dblclick="goCompany(c)">
                <text class="boundless-org-no">{{ c.no }}</text>
                <text class="boundless-org-name">{{ c.short }}</text>
              </view>
              <view class="boundless-org-tag boundless-foreign" v-if="isForeignLine && foreignCompany" :title="`${foreignCompany.full}（双击定位到线路库）`" @dblclick="goCompany(foreignCompany)">
                <image class="boundless-org-logo" :src="companyLogo" mode="aspectFit" />
                <text class="boundless-org-name">{{ foreignCompany.label }}</text>
              </view>
            </view>
          </view>
        </view>
        <!-- 收藏当前线路：与搜索联想 / 线路库 / 地图面板共用同一份收藏夹 -->
        <FavStar v-if="lineNo" :line="favLine" />
      </view>

      <view class="boundless-mod-div"></view>

      <!-- 指标行：首末班 / 票价 / 站数 / 在线（点"在线"一键复制车辆明细） -->
      <view class="boundless-mod-row boundless-ops-row">
        <view class="boundless-ops-item">
          <text class="boundless-ops-value">{{ activeBase.earlyHour || '--' }}</text>
          <text class="boundless-ops-label">首班</text>
        </view>
        <view class="boundless-ops-item">
          <text class="boundless-ops-value">{{ activeBase.lastHour || '--' }}</text>
          <text class="boundless-ops-label">末班</text>
        </view>
        <view class="boundless-ops-item">
          <text class="boundless-ops-value">¥{{ activeBase.price || '--' }}</text>
          <text class="boundless-ops-label">票价</text>
        </view>
        <view class="boundless-ops-item boundless-ops-click" @dblclick="copyStopsInfo" title="双击复制当前线路走向的全部站点信息">
          <text class="boundless-ops-value">{{ activeCols.length }}</text>
          <text class="boundless-ops-label">站点</text>
        </view>
        <view class="boundless-ops-item boundless-ops-click" @click="copyOnlineBuses" :title="`在线 ${onlineCount} 辆 · 点击复制当前方向在线车辆明细`">
          <text class="boundless-ops-value boundless-online">{{ onlineCount }}</text>
          <text class="boundless-ops-label boundless-online-label">在线</text>
        </view>
      </view>
    </view>

    <!-- 卡2：控制卡 —— 方向分段 + 刷新胶囊 -->
    <view class="boundless-mod boundless-mod-ctrl">
      <view class="boundless-mod-row boundless-dir-row">
        <view class="boundless-seg-groove boundless-grow">
          <!-- 环形线没有上下行：不给上/下切换，只留一个不可点的「环形」 -->
          <view class="boundless-seg-tab boundless-loop boundless-on" v-if="isLoop">⭕ 环形</view>
          <template v-else>
            <view class="boundless-seg-tab boundless-up" :class="{ 'boundless-on': dir === 0 }" @click="setDir(0)">⬆️ 上行</view>
            <view class="boundless-seg-tab boundless-down" :class="{ 'boundless-on': dir === 1 }" @click="setDir(1)">⬇️ 下行</view>
          </template>
        </view>
        <!-- 刷新控件：单段「↻ 立即刷新」，间隔由「账号与设置 → 刷新间隔」全局配置，当前档位用 title 提示 -->
        <view class="boundless-refresh-pill" :class="{ 'boundless-busy': loading, 'boundless-auto': refreshSec > 0 }">
          <view class="boundless-rp-refresh" @click="onRefresh" :title="refreshTitle">
            <text class="boundless-rp-ico" :class="{ 'boundless-spin': loading }">↻</text>
          </view>
        </view>
        <text class="boundless-lt-count">共 {{ activeCols.length }} 站 · {{ onlineCount }} 辆在线</text>
      </view>
    </view>

    <!-- 卡3：线路带（横向滚动，PC 支持拖拽/滚轮）：整条带颜色随方向切换，上行青蓝 / 下行玫红 -->
    <view
      class="boundless-mod boundless-mod-strip"
      v-if="activeCols.length"
      :class="dir === 1 ? 'boundless-dir-down' : 'boundless-dir-up'"
    >
      <view class="boundless-route-strip" ref="strip">
        <view class="boundless-strip-inner">
          <view class="boundless-node" v-for="(stop, i) in activeCols" :key="stop.stopId">
            <!-- 车辆浮层（高度自适应单站最多车辆数，保证线路对齐且信息完整） -->
            <view class="boundless-node-bus" :style="busZoneStyle">
              <view
                class="boundless-bchip"
                :class="busState(b) === '到站' ? 'boundless-arrived' : busState(b) === '离站' ? 'boundless-departed' : 'boundless-running'"
                v-for="b in stop.buses"
                :key="b.busId"
                @mouseenter="showBusTip($event, b, stop)"
                @mouseleave="hideBusTip"
              >
                <view class="boundless-bchip-top">
                  <text class="boundless-b-org">{{ b.orgId ? fmtNo(b.orgId) : '?' }}</text>
                  <view class="boundless-b-state-dot"></view>
                </view>
                <!-- 车型：与发车时刻 / 实时车辆面板同一套显示（busModel 自带 🚌 前缀），无数据不占位 -->
                <text class="boundless-b-model" v-if="busModel(b.orgId)">{{ busModel(b.orgId) }}</text>
                <view class="boundless-b-meta">
                  <text>{{ b.time }}</text>
                  <text class="boundless-b-meta-sep">·</text>
                  <text>{{ b.gpsSpeed }}km/h</text>
                  <text class="boundless-b-state-text">{{ busState(b) }}</text>
                </view>
              </view>
            </view>
            <!-- 连续线段 + 站点：首站=起点(绿) / 末站=终点(琥珀)，中间站空心环，明确"起""终" -->
            <view class="boundless-node-mid">
              <view class="boundless-seg" :class="{ 'boundless-first': i === 0, 'boundless-last': i === activeCols.length - 1 }"></view>
              <view
                class="boundless-dot"
                :class="{
                  'boundless-terminal': isTerminal(i, activeCols.length),
                  'boundless-t-first': i === 0,
                  'boundless-t-last': i === activeCols.length - 1,
                  'boundless-busy': stop.buses && stop.buses.length,
                }"
              >
                <text class="boundless-dot-no" v-if="i !== 0 && i !== activeCols.length - 1">{{ stop.stopNo }}</text>
                <text class="boundless-dot-end" v-else>{{ i === 0 ? '起' : '终' }}</text>
              </view>
            </view>
            <!-- 站名 + 换乘 -->
            <view class="boundless-node-label">
              <text class="boundless-node-name" :style="nameZoneStyle">{{ stop.stopName }}</text>
              <view class="boundless-node-badge" v-if="i === 0 || i === activeCols.length - 1">
                <text class="boundless-nb" :class="i === 0 ? 'boundless-nb-first' : 'boundless-nb-last'">{{ i === 0 ? '始发站' : '终点站' }}</text>
              </view>
              <view class="boundless-node-tags" v-if="stop.transferInfos && stop.transferInfos.length">
                <text class="boundless-ttag" v-for="t in stop.transferInfos" :key="t.subwayLineNo"><text class="boundless-ttag-m">M</text> {{ t.subwayLineNo }}号线</text>
              </view>
            </view>
          </view>
        </view>
      </view>
    </view>

    <!-- 方向无站点时的空状态 -->
    <view class="boundless-mod boundless-mod-empty" v-if="!activeCols.length && !loading">
      <view class="boundless-empty-card">
        <view class="boundless-empty-icon-badge">
          <view class="boundless-empty-icon">🚏</view>
        </view>
        <view class="boundless-empty-text">暂无{{ dir === 0 ? '上行' : '下行' }}站点数据</view>
      </view>
    </view>

    </template>

    <!-- ════════════════════════════════════════════════════════ -->
    <!-- 极简模式：只显示线路头 + 候车信息 + 站点序列 + 车辆自编号  -->
    <!-- 排列固定竖向（每站一行）；上下行切换与退出入口收在头部操作条 -->
    <!-- ════════════════════════════════════════════════════════ -->
    <template v-else>
      <!-- 极简线路头：线路号 + 上下行标识 + 营运信息 + 起讫站 -->
      <view class="boundless-mod boundless-mod-min-head">
        <view class="boundless-min-head-top">
          <view class="boundless-line-badge" :class="isLoop ? 'boundless-loop' : (dir === 0 ? 'boundless-up' : 'boundless-down')">{{ lineName }}</view>
          <view class="boundless-min-dir-label" :class="isLoop ? 'boundless-loop' : (dir === 0 ? 'boundless-up' : 'boundless-down')">{{ isLoop ? '环形' : (dir === 0 ? '上行' : '下行') }}</view>
          <view class="boundless-min-head-info" v-if="activeBase.earlyHour || activeBase.lastHour || activeBase.price">
            <text v-if="activeBase.earlyHour" class="boundless-min-time-tag">首 {{ activeBase.earlyHour }}</text>
            <text v-if="activeBase.lastHour" class="boundless-min-time-tag">末 {{ activeBase.lastHour }}</text>
            <text v-if="activeBase.price" class="boundless-min-price-tag">¥{{ activeBase.price }}</text>
          </view>
        </view>
        <!-- 起讫站条：起/终小标记 + 两侧等宽站名（左对齐 / 右对齐）+ 居中箭头。
             旧版两个 flex:1 文本都左对齐，导致「箭头居中、终点站名紧贴箭头、右侧大片留白」 -->
        <view class="boundless-min-head-route">
          <text class="boundless-min-terminal-tag boundless-first">起</text>
          <text class="boundless-min-stop boundless-start">{{ activeBase.startStop || startStop || '起点' }}</text>
          <text class="boundless-min-arrow">→</text>
          <text class="boundless-min-stop boundless-end">{{ activeBase.endStop || endStop || '终点' }}</text>
          <text class="boundless-min-terminal-tag boundless-last">终</text>
        </view>

        <!-- 极简模式隐藏了方向分段 / 统计块 / 原刷新胶囊，这里补回上下行切换、
             三个明确的导出按钮（线路信息 / 站点信息 / 在线车辆）以及同款刷新胶囊 -->
        <view class="boundless-min-tools">
          <view class="boundless-min-dir-seg">
            <!-- 环形线没有上下行：只留一个不可点的「环形」 -->
            <view class="boundless-min-dir-btn boundless-loop boundless-on" v-if="isLoop">⭕ 环形</view>
            <template v-else>
              <view class="boundless-min-dir-btn" :class="{ 'boundless-on': dir === 0, 'boundless-up': dir === 0 }" @click="setDir(0)">⬆️ 上行</view>
              <view class="boundless-min-dir-btn" :class="{ 'boundless-on': dir === 1, 'boundless-down': dir === 1 }" @click="setDir(1)">⬇️ 下行</view>
            </template>
          </view>
          <!-- 营运公司徽标：紧跟上下行按钮后，双击定位到线路库 -->
          <view class="boundless-min-orgs" v-if="operatorCompanies.length || (isForeignLine && foreignCompany)">
            <view class="boundless-org-tag" v-for="c in operatorCompanies" :key="c.no" :title="`${c.label}（双击定位到线路库）`" @dblclick="goCompany(c)">
              <text class="boundless-org-no">{{ c.no }}</text>
              <text class="boundless-org-name">{{ c.short }}</text>
            </view>
            <view class="boundless-org-tag boundless-foreign" v-if="isForeignLine && foreignCompany" :title="`${foreignCompany.full}（双击定位到线路库）`" @dblclick="goCompany(foreignCompany)">
              <image class="boundless-org-logo" :src="companyLogo" mode="aspectFit" />
              <text class="boundless-org-name">{{ foreignCompany.label }}</text>
            </view>
          </view>
          <!-- 复制出口统一走 utils/clipboard.js 的 copyTable；档位由 CopyPill 右半的三档下拉决定，
               与车辆面板 / 发车时刻 / 线路库的复制按钮共享同一份设置 -->
          <view class="boundless-min-copy-group">
            <CopyPill label="导出线路信息" @copy="copyLineInfo" />
            <CopyPill label="导出站点信息" :disabled="!activeCols.length" @copy="copyStopsInfo" />
            <CopyPill label="导出在线车辆" :disabled="!onlineCount" @copy="copyOnlineBuses" />
          </view>
          <view class="boundless-refresh-pill boundless-min-refresh" :class="{ 'boundless-busy': loading, 'boundless-auto': refreshSec > 0 }">
            <view class="boundless-rp-refresh" @click="onRefresh" :title="refreshTitle">
              <text class="boundless-rp-ico" :class="{ 'boundless-spin': loading }">↻</text>
            </view>
          </view>
        </view>
      </view>

      <!-- 极简站点序列：每站一行 -->
      <view class="boundless-mod boundless-mod-min-stops" v-if="activeCols.length">
        <view
          class="boundless-min-stop-row"
          v-for="(stop, i) in activeCols"
          :key="stop.stopId"
          :class="{ 'boundless-min-stop-first': i === 0, 'boundless-min-stop-last': i === activeCols.length - 1 }"
        >
          <view class="boundless-min-stop-dot" :class="{ 'boundless-min-dot-first': i === 0, 'boundless-min-dot-last': i === activeCols.length - 1 }"></view>
          <view class="boundless-min-stop-content">
            <text class="boundless-min-stop-name">{{ stop.stopName }}</text>
            <text
              class="boundless-min-metro-tag"
              v-for="t in (stop.transferInfos || [])"
              :key="t.subwayLineNo"
              :title="'可换乘地铁 ' + t.subwayLineNo + ' 号线'"
            ><text class="boundless-min-metro-m">M</text> {{ t.subwayLineNo }}号线</text>
            <text class="boundless-min-stop-no" v-if="i !== 0 && i !== activeCols.length - 1">#{{ stop.stopNo }}</text>
          </view>
          <!-- 车辆自编号（若有） -->
          <view class="boundless-min-buses" v-if="stop.buses && stop.buses.length">
            <text
              class="boundless-min-bus-chip"
              v-for="b in stop.buses.slice(0, 3)"
              :key="b.busId"
              @mouseenter="showBusTip($event, b, stop)"
              @mouseleave="hideBusTip"
            >{{ b.orgId ? fmtNo(b.orgId) : (b.busNo || '?') }}</text>
            <text class="boundless-min-bus-more" v-if="stop.buses.length > 3">+{{ stop.buses.length - 3 }}</text>
          </view>
        </view>
      </view>

<!-- 极简模式空状态 -->
    <view class="boundless-mod boundless-mod-empty" v-if="!activeCols.length && !loading">
      <view class="boundless-empty-card">
        <view class="boundless-empty-icon-badge">
          <view class="boundless-empty-icon">🚏</view>
        </view>
        <view class="boundless-empty-text">暂无{{ dir === 0 ? '上行' : '下行' }}站点数据</view>
      </view>
    </view>
    </template>

    <!-- 车辆行·自定义悬浮提示（横版 .bchip / 竖版 .min-bus-chip 共用）：与实时车辆
         （待发车辆）面板的 .bus-tip 完全同构 —— 方向色徽标 + 编号 + 公司，车型/所在站点/
         状态/坐标逐行对齐。渲染在组件根节点，避免被 .mod 的毛玻璃
         包含块锁住；定位用鼠标的视口坐标 clientX/clientY + position:fixed，不跟手指针微动。 -->
    <view
      class="boundless-bus-tip"
      v-if="busTipData"
      :style="busTipStyle"
      :class="busTipData.loop ? 'boundless-loop' : 'boundless-d' + busTipData.dir"
    >
      <view class="boundless-bt-head">
        <text class="boundless-bt-dir">{{ busTipData.dirName }}</text>
        <text class="boundless-bt-no">{{ busTipData.no }}</text>
        <text class="boundless-bt-org">{{ busTipData.orgCompany }}</text>
      </view>
      <view class="boundless-bt-row"><text class="boundless-bt-k">车型</text><text class="boundless-bt-v">{{ busTipData.model }}</text></view>
      <view class="boundless-bt-row"><text class="boundless-bt-k">所在站点</text><text class="boundless-bt-v">{{ busTipData.stop }}</text></view>
      <view class="boundless-bt-row"><text class="boundless-bt-k">状态</text><text class="boundless-bt-v">{{ busTipData.time }} · {{ busTipData.speed }}km/h · {{ busTipData.state }}</text></view>
      <view class="boundless-bt-row"><text class="boundless-bt-k">坐标</text><text class="boundless-bt-v boundless-bt-coord">{{ busTipData.coord }}</text></view>
    </view>
  </view>
</template>

<script>
import { boundlessFetch, decryptBusId, onBusIdReady, palmFetchRealtime, palmLineNameOf } from "../utils/api.ts"
import { matchBusesToStops } from "../utils/geo.ts"
import { annotateArrival } from "../utils/busArrival.ts"
import { buildLineCode } from '../config.js'
import {
  getRefreshSec, onRefreshSecChange,
} from "../utils/settings.ts"
import { cleanStops } from "../utils/routeClean.ts"
import { loadLineAsset, assetDir } from "../utils/lineIndex.ts"
import { copyTable, renderRoutePng } from "../utils/clipboard.ts"
import { companyKeyOfNo, orgInfo } from "../utils/companies.ts"
import { isLoopLine, foreignLineOf } from "../utils/lineIndex.ts"
import { assetUrl } from "../utils/asset.ts"
import { formatBusNo, getBusModel, onBusNumberReady, getBrand } from "../utils/busNumber.ts"
import FavStar from './FavStar.vue'
import CopyPill from './CopyPill.vue'

// 自动刷新间隔（秒）：0 = 手动。全站统一真源在 utils/settings.js，
// 实时线路 / 地图页 / 账号与设置里的刷新控件共用一份值并即时同步。

export default {
  name: 'LineStops',
  components: { FavStar, CopyPill },
  props: {
    lineNo: { type: String, default: '' },
    lineName: { type: String, default: '' },
    direction: { type: Number, default: 0 },
    startStop: { type: String, default: '' },
    endStop: { type: String, default: '' },
    // 裸形态：挂在地图悬浮窗（FloatWin）里时，窗壳只有一张，三块内容不再各自套玻璃卡
    plain: { type: Boolean, default: false },
    // 极简站牌模式：隐藏多余控件，只保留线路头 + 候车信息 + 站点序列
    minMode: { type: Boolean, default: false },
  },
  emits: ['set-dir', 'updated', 'go-company'],
  // 初始化线路站牌组件的响应式数据，包括双方向站点、刷新设置与提示状态
  data() {
    return {
      // 完整编号映射加载版本号（就绪后 ++，触发车辆编号显示刷新）
      mapVersion: 0,
      dir: Number(this.direction || 0),
      // 双方向数据：0=上行，1=下行
      diagram: {
        0: { cols: [], base: {} },
        1: { cols: [], base: {} },
      },
      loading: false,
      // 刷新间隔（秒）：真源在设置面板，本组件只读跟随用于自动刷新定时器
      refreshSec: 15,
      // 车辆行自定义悬浮提示：数据 + 触发点的视口坐标（clientX/clientY，与 position:fixed 同源）
      busTipData: null,
      _busTipPos: null,
      _timer: null,
      _stripCleanup: null,
    }
  },
  computed: {
    // 是否环形线路（408内环/外环…）：没有上下行，方向切换与文案统一改「环形」
    isLoop() {
      return isLoopLine(this.lineName || this.lineNo)
    },
    // 是否非集团线路，或仅有掌上公交数据的集团补充线
    isForeignLine() {
      // 线路号以展示名为主
      const no = this.lineName || this.lineNo
      // 补充台账命中（含集团 JT 补充线）即按掌上公交源处理，否则看号段
      return !!foreignLineOf(no) || companyKeyOfNo(no) !== 'JT'
    },
    // 非集团线路时返回其对应的营运公司信息
    foreignCompany() {
      // 集团线路没有「其它公司」徽标
      if (!this.isForeignLine) return null
      // 展示线路号优先，其次查询编码
      const no = this.lineName || this.lineNo
      // 台账行：P 前缀由木兰 / 协力共用，公司归属以台账 companyKey / org 为准
      const info = foreignLineOf(no) || foreignLineOf(this.lineNo)
      // 台账优先，未收录时回退号段推断；org 全名交给 orgInfo 兜底识别
      return orgInfo({ no, companyKey: (info && info.companyKey) || companyKeyOfNo(no), org: info && info.org })
    },
    // 返回非集团线路所属公司的徽标地址
    companyLogo() {
      const c = this.foreignCompany
      return c && c.logo ? assetUrl(c.logo) : ''
    },
    // 收藏按钮需要的线路摘要（起讫站优先用实时返回的 base，回退宿主传入值）
    favLine() {
      return {
        no: this.lineName || this.lineNo,
        code: this.lineNo,
        name: this.lineName || this.lineNo,
        start: this.activeBase.startStop || this.startStop,
        end: this.activeBase.endStop || this.endStop,
      }
    },
    // 返回当前方向线路的基础信息
    activeBase() {
      return this.diagram[this.dir].base || {}
    },
    // 返回当前方向的站点列表
    activeCols() {
      return this.diagram[this.dir].cols || []
    },
    // 统计当前方向所有站点上的在线车辆总数
    onlineCount() {
      return this.activeCols.reduce((n, s) => n + (s.buses ? s.buses.length : 0), 0)
    },
    // 当前方向中，单站最多停靠车辆数（用于计算浮层区高度）
    maxBuses() {
      return this.activeCols.reduce((m, s) => Math.max(m, s.buses ? s.buses.length : 0), 0)
    },
    // 车辆浮层区高度：固定上限为 3 辆的高度（每辆约 108rpx，下限 170rpx）；
    // 超过 3 辆时在浮层内滚动，避免整条线路的站点行被撑得过高
    busZoneStyle() {
      const count = Math.min(this.maxBuses, 3)
      const h = Math.max(170, count * 108 + 24)
      return { height: h + 'rpx' }
    },
    // 当前方向中最长站名的行数（每行约 6 个汉字）/ 字宽（约 28rpx/汉字），用于动态预留节点宽度
    // 避免 .node 固定 180rpx 导致长站名折叠不可见
    maxNameWidth() {
      return this.activeCols.reduce((m, s) => {
        const len = (s.stopName || '').length
        // 2行以内撑满节点宽度；超过则单站展开到内容实际宽
        if (len <= 12) return m
        return Math.max(m, len * 28 + 40) // +40rpx 余量给首末站徽标/换乘标签
      }, 180)
    },
    // 按最长站名宽度计算站点节点的最小宽度
    nodeMinW() {
      return this.maxNameWidth + 'rpx'
    },
    // 计算当前方向最长站名所占的行数
    maxNameLines() {
      const perLine = 6
      return this.activeCols.reduce((m, s) => {
        const len = (s.stopName || '').length
        return Math.max(m, Math.ceil(len / perLine) || 1)
      }, 1)
    },
    // 站名区高度：按最长站名行数预留（行高 36rpx），保证标签纵向对齐
    nameZoneStyle() {
      const lines = Math.min(Math.max(this.maxNameLines, 1), 4)
      return { minHeight: lines * 36 + 'rpx' }
    },
    // 刷新按钮悬停提示：说明当前间隔档位与全局设置入口（间隔不再在按钮上切换）
    refreshTitle() {
      const cur = this.refreshSec > 0 ? `当前每 ${this.refreshSec} 秒自动刷新` : '当前为手动刷新'
      return `立即刷新（${cur}，间隔可在「账号与设置 → 刷新间隔」修改）`
    },
    // 车辆悬浮提示定位：视口坐标定 fixed，右侧不够翻到左侧，底部不够翻到光标上方；
    // 绝不依赖 transform/backdrop-filter 祖先，避免提示框被「锁在左上角」。
    busTipStyle() {
      const pos = this._busTipPos
      if (!pos) return {}
      const vw = (typeof window !== 'undefined' && window.innerWidth) || 375
      const vh = (typeof window !== 'undefined' && window.innerHeight) || 667
      const tipW = 360 // 与 CSS .bus-tip 的 width 对应
      const tipH = 300 // 提示框预估高度（4 行 + 头部），用于底部翻转保护
      const overflowRight = pos.left + tipW > vw - 8
      const left = overflowRight ? Math.max(8, pos.left - tipW - 20) : pos.left
      const top = pos.top + tipH > vh - 8 ? Math.max(8, pos.top - tipH - 12) : pos.top
      return { top: top + 'px', left: left + 'px' }
    },
    // 所属营运公司：由车辆自编号（orgId）首位数字推断，1 → 武汉公交集团第一营运公司，以此类推
    operatorCompanies() {
      const cn = ['', '第一', '第二', '第三', '第四', '第五', '第六', '第七', '第八', '第九']
      const set = new Set()
      this.activeCols.forEach((s) =>
        (s.buses || []).forEach((b) => {
          const d = String(b.orgId || '').charAt(0)
          if (d >= '1' && d <= '9') set.add(Number(d))
        })
      )
      return [...set]
        .sort((a, b) => a - b)
        // short 用于头部行内紧凑显示（「一公司」，与线路库 orgOf().label 口径一致），
        // label 保留全名放 title，避免窄徽标挤掉起讫站名
        .map((no) => ({ no, label: `武汉公交集团${cn[no]}营运公司`, short: `${cn[no].slice(1)}公司` }))
    },
  },
  watch: {
    // 宿主页切换方向 → 本视图跟随（本组件内的分段键也会反向通知宿主）
    direction(v) {
      const d = Number(v || 0)
      if (d !== this.dir) this.applyDir(d)
    },
    // 换线路：清空缓存重拉
    lineNo(v) {
      if (!v) return
      this.diagram = { 0: { cols: [], base: {} }, 1: { cols: [], base: {} } }
      this.loadAll()
    },
  },
  // 组件挂载后监听全局刷新事件，并在数据到达后绑定站点条滚动
  mounted() {
    this.refreshSec = getRefreshSec()
    // 任意一处刷新控件改动都会广播到这里，保证完整模式 / 极简模式胶囊显示一致
    this._offRefresh = onRefreshSecChange((sec) => this.applyRefreshSec(sec))
    this.loadAll()
    // 编号字典就绪后重新还原自编号并刷新
    onBusIdReady(() => this.loadLive())
    // 完整编号映射加载完成后刷新显示
    onBusNumberReady(() => { this.mapVersion++ })
    this.restartAutoRefresh()
  },
  // 组件卸载前清理全局刷新监听与站点条事件绑定
  beforeUnmount() {
    // 存在全局刷新监听时先解绑，避免重复订阅
    if (this._offRefresh) {
      this._offRefresh()
      this._offRefresh = null
    }
    this.stopAutoRefresh()
    // 存在站点条事件清理函数时先解绑旧监听，避免事件叠加
    if (this._stripCleanup) {
      this._stripCleanup()
      this._stripCleanup = null
    }
  },
  methods: {
    // 纯数字自编号 → 完整编号（依赖 mapVersion，映射就绪后重渲染）
    fmtNo(orgId) {
      void this.mapVersion
      return formatBusNo(orgId)
    },
    // 按车辆自编号查询其车辆型号 + 品牌（格式：🚌 品牌 | 型号）
    busModel(orgId) {
      void this.mapVersion
      const model = getBusModel(orgId)
      if (!model) return ''
      const brand = getBrand(model)
      return '🚌 ' + brand + ' | ' + model
    },
    // 切换当前行车方向并通知宿主页同步
    setDir(dir) {
      if (this.dir === dir) return
      this.applyDir(dir)
      // 方向由宿主统一持有（地图视图 / 时刻表视图要同步）
      this.$emit('set-dir', dir)
    },
    // 双击营运公司徽标 → 跳转线路库并按该公司筛选，同时定位到当前线路
    goCompany(badge) {
      if (!badge) return
      let f = null
      // 非集团线路：按公司 key 筛
      if (badge.foreign || badge.key) {
        const key = badge.key || (this.foreignCompany ? this.foreignCompany.key : '')
        if (key) f = { org: key, jtOrg: '全部' }
      } else if (badge.short) {
        // 集团下属营运公司：short 如「三公司」，映射到 JT + jtOrg
        f = { org: 'JT', jtOrg: badge.short }
      }
      if (f) {
        f.lineNo = this.lineName || this.lineNo || ''
        this.$emit('go-company', f)
      }
    },
    // 应用指定方向，用于宿主页方向变化时同步视图
    applyDir(dir) {
      this.dir = dir
    },
    // 手动刷新实时车辆（点胶囊左半的 ↻）
    async onRefresh() {
      if (this.loading) return
      await this.loadLive()
      uni.showToast({ title: '实时数据已刷新', icon: 'none' })
    },
    // 统一真源变化回调：无论是本视图下拉、竖版布局胶囊、地图页还是设置面板改的，
    // 都会经 settings.setRefreshSec 广播到这里，所有刷新控件显示同一个值。
    applyRefreshSec(sec) {
      if (sec === this.refreshSec) return
      this.refreshSec = sec
      this.restartAutoRefresh()
      if (sec > 0) this.loadLive(true)
    },
    // 兼容宿主 fire() 的历史转发入口（设置面板改值时也可直接推过来）
    onGlobalRefresh(sec) {
      this.applyRefreshSec(sec)
    },
    // 重建自动刷新定时器（间隔改变、宿主页面重新显示时调用；先清旧再建，避免叠多个）
    restartAutoRefresh() {
      this.stopAutoRefresh()
      if (!this.refreshSec) return
      this._timer = setInterval(() => this.loadLive(true), this.refreshSec * 1000)
    },
    // 清除自动刷新定时器，停止轮询在线车辆
    stopAutoRefresh() {
      // 定时器存在时将其清除并置空
      if (this._timer) {
        clearInterval(this._timer)
        this._timer = null
      }
    },
    // 由车辆自编号（orgId）首位数字推断所属营运公司，1 → 武汉公交集团第一营运公司，以此类推
    companyOf(id) {
      const cn = ['', '第一', '第二', '第三', '第四', '第五', '第六', '第七', '第八', '第九']
      const d = String(id || '').charAt(0)
      return d >= '1' && d <= '9' ? `武汉公交集团${cn[Number(d)]}营运公司` : '营运公司未知'
    },
    // 车辆所属营运公司：掌上公交车辆直接显示线路营运主体（明文车牌无法按自编号号段推断）
    busCompanyLabel(b) {
      // 掌上公交来源车辆
      if (b && b.fromPalm) return (this.foreignCompany && this.foreignCompany.full) || '掌上公交'
      // 官方车辆沿用自编号首位推断
      return this.companyOf(b && (b.orgId || b.busNo))
    },
    // 运行状态：优先用官方 arrived 的跨轮跃变，本轮刚离站显示「离站」
    busState(b) {
      if (!b) return '行驶'
      if (b.arrivalEvent === 'depart') return '离站'
      if (b.arrivalEvent === 'arrive' || b.arrived === '1') return '到站'
      return '行驶'
    },
    // 在线车辆悬浮提示：编号 / 营运公司 / 所在站点 / 时间 / 速度 / 状态 / 经纬度（与复制列一致）
    busTip(b, stop) {
      const state = this.busState(b)
      const coord = b.lat != null && b.lng != null ? `${b.lat}, ${b.lng}` : '经纬度未知'
      return (
        `${b.orgId ? this.fmtNo(b.orgId) : (b.busNo || '?')} · ${this.busModel(b.orgId) || '车型未知'} · ${this.busCompanyLabel(b)}\n` +
        `所在站点：${stop.stopName || '未知站点'}\n` +
        `${b.time || '--'} · ${b.gpsSpeed != null ? b.gpsSpeed + 'km/h' : '--'} · ${state}\n` +
        coord
      )
    },
    // 车辆行·自定义悬浮提示：复用 busTip() 同一份数据口径，拆成结构化字段逐行上色，
    // 与实时车辆（待发车辆）面板的 .bus-tip 视觉完全一致。
    showBusTip(evt, b, stop) {
      if (!b) return
      const dir = Number(b.dir != null ? b.dir : this.dir)
      const loop = this.isLoop || isLoopLine(this.lineName || this.lineNo)
      const coord = b.lat != null && b.lng != null ? `${b.lat}, ${b.lng}` : '经纬度未知'
      this.busTipData = {
        dir,
        loop,
        dirName: loop ? '环形' : (dir === 0 ? '上行' : '下行'),
        no: b.orgId ? this.fmtNo(b.orgId) : (b.busNo || '?'),
        orgCompany: this.busCompanyLabel(b),
        model: this.busModel(b.orgId) || '未知',
        stop: (stop && stop.stopName) || '未知站点',
        time: String(b.time || '--').slice(0, 5),
        speed: b.gpsSpeed,
        state: this.busState(b),
        coord,
      }
      // 视口坐标（clientX/clientY 与 position:fixed 同源），不取 getBoundingClientRect：
      // 后者会从 transform/backdrop-filter 祖先算起，导致提示框被锁在窗口左上角。
      const cx = typeof evt.clientX === 'number' ? evt.clientX : 0
      const cy = typeof evt.clientY === 'number' ? evt.clientY : 0
      this._busTipPos = { top: cy, left: cx + 12 }
    },
    // 清空车辆悬浮提示的数据与定位信息
    hideBusTip() {
      this.busTipData = null
      this._busTipPos = null
    },
    // 一键复制当前方向在线车辆信息（编号 / 营运公司 / 所在站点 / 时间 / 速度 / 状态 / 经纬度），多辆车逐行换行
    copyOnlineBuses() {
      const lines = []
      this.activeCols.forEach((stop) => {
        ;(stop.buses || []).forEach((b) => {
          const state = this.busState(b)
          const coord = b.lat != null && b.lng != null ? `${b.lat},${b.lng}` : '--'
          lines.push(
            `${b.orgId ? this.fmtNo(b.orgId) : (b.busNo || '?')}\t${this.busCompanyLabel(b)}\t${stop.stopName || '未知站点'}\t${b.time}\t${b.gpsSpeed}km/h\t${state}\t${coord}`
          )
        })
      })
      // 当前没有在线车辆时提示用户并中止复制
      if (!lines.length) {
        uni.showToast({ title: '当前无在线车辆', icon: 'none' })
        return
      }
      const dirName = this.isLoop ? '环形' : (this.dir === 0 ? '上行' : '下行')
      copyTable({
        title: `${this.lineName || this.lineNo}（${dirName}） 在线 ${lines.length} 辆`,
        columns: ['编号', '营运公司', '所在站点', '时间', '速度', '状态', '经纬度'],
        rows: lines.map((s) => s.split('\t')),
        toast: `已复制 ${lines.length} 辆车信息`,
        imageToast: `已导出 ${lines.length} 辆车信息图片`,
        excelToast: `已导出 ${lines.length} 辆车信息 Excel 文件`,
      })
    },
    // 复制线路基本信息（线路号 / 方向 / 起讫站 / 首末班 / 票价 / 站数 / 在线数）。
    // 与 copyStopsInfo / copyOnlineBuses 一样统一走 copyTable，自动跟随「复制方式」设置。
    copyLineInfo() {
      const b = this.activeBase || {}
      const dirName = this.isLoop ? '环形' : (this.dir === 0 ? '上行' : '下行')
      const rows = [
        ['线路', this.lineName || this.lineNo || '—'],
        ['方向', dirName],
        ['起点站', b.startStop || this.startStop || '—'],
        ['终点站', b.endStop || this.endStop || '—'],
        ['首班', b.earlyHour || '—'],
        ['末班', b.lastHour || '—'],
        ['票价', b.price ? `¥${b.price}` : '—'],
        ['站点数', String(this.activeCols.length)],
        ['在线车辆', `${this.onlineCount} 辆`],
      ]
      copyTable({
        title: `${this.lineName || this.lineNo}（${dirName}） 线路信息`,
        columns: ['项目', '内容'],
        rows,
        toast: '已复制线路信息',
        imageToast: '已导出线路信息图片',
        excelToast: '已导出线路信息 Excel 文件',
      })
    },
    // 双击「站点」统计块 / 极简面板「站点」按钮 → 复制当前线路走向的全部站点信息
    copyStopsInfo() {
      const cols = this.activeCols
      // 当前方向没有站点数据时提示用户并中止复制
      if (!cols || !cols.length) {
        uni.showToast({ title: '当前方向无站点数据', icon: 'none' })
        return
      }
      const dirName = this.isLoop ? '环形' : (this.dir === 0 ? '上行' : '下行')
      const rows = cols.map((s, i) => {
        const transfer = (s.transferInfos || [])
          .map((t) => (t && t.subwayLineNo ? t.subwayLineNo + '号线' : ''))
          .filter(Boolean)
          .join('/')
        const mark = i === 0 ? '起点站' : i === cols.length - 1 ? '终点站' : ''
        return [String(i + 1), s.stopName || '未知站点', String(s.stopNo || ''), transfer || '—', mark || '—']
      })
      copyTable({
        title: `${this.lineName || this.lineNo}（${dirName}） 沿线 ${cols.length} 站`,
        columns: ['序号', '站名', '站号', '换乘', '标记'],
        rows,
        toast: `已复制 ${cols.length} 站信息`,
        imageToast: `已导出 ${cols.length} 站信息图片`,
        excelToast: `已导出 ${cols.length} 站信息 Excel 文件`,
      })
    },
    // 复制当前方向的仿真线路走向图为 PNG（上行走上行、下行走下行），写入剪贴板
    copyRouteImage() {
      const dirName = this.isLoop ? '环形' : (this.dir === 0 ? '上行' : '下行')
      const cols = this.activeCols
      // 当前方向无站点数据时提示用户并中止生成走向图
      if (!cols || !cols.length) {
        uni.showToast({ title: '当前方向无站点数据', icon: 'none' })
        return
      }
      const png = renderRoutePng({
        lineName: this.lineName || this.lineNo,
        lineNo: this.lineNo,
        dirName,
        startStop: this.activeBase.startStop || this.startStop || '起点',
        endStop: this.activeBase.endStop || this.endStop || '终点',
        earlyHour: this.activeBase.earlyHour || '',
        lastHour: this.activeBase.lastHour || '',
        price: this.activeBase.price || '',
        cols: cols.map((c) => ({
          stopName: c.stopName,
          hasSubway: !!(c.transferInfos && c.transferInfos.length),
        })),
      })
      // 走向图生成失败时提示用户并中止复制
      if (!png) {
        uni.showToast({ title: '生成走向图失败', icon: 'none' })
        return
      }
      // H5：把 base64 dataURL 写入剪贴板
      if (typeof document !== 'undefined' && navigator.clipboard) {
        // 将 dataURL 转为 Blob 再写入剪贴板（clipboard.writeText 只能写文本）
        const arr = png.split(',')
        const mime = arr[0].match(/:(.*?);/)[1]
        const bstr = atob(arr[1])
        let n = bstr.length
        const u8arr = new Uint8Array(n)
        while (n--) u8arr[n] = bstr.charCodeAt(n)
        const blob = new Blob([u8arr], { type: mime })
        const item = new ClipboardItem({ [mime]: blob })
        navigator.clipboard.write([item]).then(() => {
          uni.showToast({ title: `已复制${dirName}走向图为图片`, icon: 'none' })
        }).catch(() => {
          uni.showToast({ title: '复制失败，请重试', icon: 'none' })
        })
      } else {
        uni.showToast({ title: '当前环境不支持图片复制', icon: 'none' })
      }
    },
    // H5：为线路带绑定鼠标拖拽 + 滚轮横向滚动（PC 端可用）
    // ⚠ .route-strip 在 v-if 内且依赖异步站点数据：mounted 时通常还不存在（$refs.strip 为空），
    //   所以数据到达后要再重试一次；每次先解绑旧监听，避免 window 事件叠加
    bindStripScroll() {
      // 已有站点条事件清理函数时先解绑旧监听，避免事件叠加
      if (this._stripCleanup) {
        this._stripCleanup()
        this._stripCleanup = null
      }
      const r = this.$refs.strip
      const el = r && (r.$el || r)
      if (!el || typeof el.addEventListener !== 'function') return
      let down = false
      let startX = 0
      let startLeft = 0
      // 定义鼠标按下处理，记录起点横坐标与当前滚动位置
      const onDown = (e) => {
        down = true
        startX = e.pageX
        startLeft = el.scrollLeft
        el.style.cursor = 'grabbing'
      }
      // 定义鼠标移动处理，按水平位移更新站点条的滚动位置
      const onMove = (e) => {
        if (!down) return
        el.scrollLeft = startLeft - (e.pageX - startX)
      }
      // 定义鼠标松开处理，结束拖拽并恢复光标样式
      const onUp = () => {
        if (!down) return
        down = false
        el.style.cursor = 'grab'
      }
      // 定义滚轮处理，将竖向滚轮转为站点条横向滚动
      const onWheel = (e) => {
        // 竖向滚轮转为横向滚动
        if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
          el.scrollLeft += e.deltaY
          e.preventDefault()
        }
      }
      el.addEventListener('mousedown', onDown)
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      el.addEventListener('wheel', onWheel, { passive: false })
      this._stripCleanup = () => {
        el.removeEventListener('mousedown', onDown)
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        el.removeEventListener('wheel', onWheel)
      }
    },
    // 判断指定站点是否为首站或末站
    isTerminal(i, len) {
      return i === 0 || i === len - 1
    },
    // 加载全部（两个方向站点 + 实时车辆）
    async loadAll() {
      await Promise.all([this.loadDirStops(0), this.loadDirStops(1)])
      await this.loadLive()
      // 站点数据到达后 .route-strip 才随 v-if 渲染出来，此时才能拿到 ref 并绑定拖拽/滚轮
      this.$nextTick(() => this.bindStripScroll())
    },
    // 加载某方向站点与基础信息：优先读静态资产（两个方向共享一次分片请求），
    // 资产缺失时回退实时 /line，并对站点序列做同样的清洗。
    async loadDirStops(dir) {
      const code = buildLineCode(this.lineNo, dir)
      try {
        const asset = await loadLineAsset(this.lineNo)
        const row = assetDir(asset, dir)
        if (row && Array.isArray(row.stops) && row.stops.length) {
          this.diagram[dir].base = row.base || {}
          this.diagram[dir].cols = row.stops.map((s) => ({ ...s, buses: [] }))
          return
        }
      } catch (e) { /* 资产不可用：走实时接口 */ }
      try {
        const res = await boundlessFetch('line', { lineCode: code })
        if (!res.ok) throw new Error(res.error)
        this.diagram[dir].base = (res.data && res.data.lineDetailBaseDto) || {}
        const stops = cleanStops((res.data && res.data.stopDetailList) || []).stops
        this.diagram[dir].cols = stops.map((s) => ({ ...s, buses: [] }))
      } catch (e) {
        this.diagram[dir].cols = []
        uni.showToast({ title: `线路加载失败：${e.message}`, icon: 'none' })
      }
    },
    // 加载两个方向实时车辆
    async loadLive(silent = false) {
      if (!this.lineNo) return
      // 保持原有逻辑，让所有线路（含非集团）都由 boundlessFetch 统一兜底
      // 删除原 isForeignLine 的早期 return 以允许触底
      if (!silent) this.loading = true
      try {
        const [up, down] = await Promise.all([this.fetchDirBuses(0), this.fetchDirBuses(1)])
        this.diagram[0].cols = up
        this.diagram[1].cols = down
        this.$emit('updated', this.currentTime())
      } catch (e) {
        if (!silent) uni.showToast({ title: `实时数据加载失败：${e.message}`, icon: 'none' })
      } finally {
        if (!silent) this.loading = false
      }
    },
    // 拉取并匹配某方向车辆到站点
    async fetchDirBuses(dir) {
      const code = buildLineCode(this.lineNo, dir)
      let cols = this.diagram[dir].cols
      // 站点列表为空时先加载该方向的站点数据
      if (!cols || !cols.length) {
        await this.loadDirStops(dir)
        cols = this.diagram[dir].cols
      }
      const stops = cols.map(({ buses, ...rest }) => rest)
      if (!stops.length) return []
      // 非集团线路（蔡城 / 木兰 / 协力 / 新洲 / 汉奇）：实时车辆只有掌上公交提供
      if (this.isForeignLine) {
        try {
          // 台账行用于解析掌上公交完整线路名
          const info = foreignLineOf(this.lineName || this.lineNo) || foreignLineOf(this.lineNo)
          // 按台账公司拼线路名（协力 P 线不能拼成木兰）
          const palmName = palmLineNameOf(this.lineNo || this.lineName, info)
          // 拉取该方向在线车辆（含明文车牌或 MD5 前缀）
          const buses = await palmFetchRealtime(palmName, dir, this.lineNo)
          // 按坐标匹配到站点序列
          const { stopsWithBuses } = matchBusesToStops(buses, stops)
          // 返回带车辆的站点列
          return stopsWithBuses
        } catch (e) {
          // 掌上公交不可用时返回空车列，不打断另一方向
          return stops.map((s) => ({ ...s, buses: [] }))
        }
      }
      const res = await boundlessFetch('detail-data', { lineId: code })
      if (!res.ok) throw new Error(res.error)
      const list = annotateArrival((res.data && res.data.lineBusDtoList) || [], this.lineNo, dir)
      const buses = list.map((b) => {
        const lat = parseFloat(b.latitude)
        const lng = parseFloat(b.longitude)
        return {
          busId: b.busId,
          orgId: decryptBusId(b.busId) || '',
          busNo: b.busNo,
          arrived: b.arrived,
          arrivalEvent: b.arrivalEvent,
          gpsTime: b.gpsTime,
          order: b.busOrder,
          gpsSpeed: b.gpsSpeed,
          time: this.formatGpsTime(b.gpsTime),
          lat: isNaN(lat) ? null : lat,
          lng: isNaN(lng) ? null : lng,
        }
      })
      const { stopsWithBuses } = matchBusesToStops(buses, stops)
      return stopsWithBuses
    },
    // 格式化 GPS 时间（yyyyMMddHHmmss -> HH:mm）
    formatGpsTime(t) {
      if (!t || t.length !== 14) return '--'
      return `${t.slice(8, 10)}:${t.slice(10, 12)}`
    },
    // 返回当前本地时间的时分秒字符串
    currentTime() {
      const d = new Date()
      // 定义两位补零函数，用于格式化当前时间
      const p = (n) => String(n).padStart(2, '0')
      return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
    },
  },
}
</script>

<style scoped>
/* 模块卡：整卡包裹（背景/圆角/描边/阴影），内部只靠 .mod-row + .mod-div 分块 */
.boundless-mod {
  position: relative;
  box-sizing: border-box;
  border-radius: 32rpx;
  /* 顶部一层极淡反光，与 FloatWin 的玻璃质感呼应；卡片越往下越透明 */
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.05) 0, rgba(255, 255, 255, 0.012) 60rpx, transparent 140rpx),
    rgba(17, 22, 33, 0.86);
  backdrop-filter: blur(30px) saturate(170%);
  -webkit-backdrop-filter: blur(30px) saturate(170%);
  border: 2rpx solid rgba(255, 255, 255, 0.1);
  box-shadow: 0 26rpx 64rpx rgba(0, 0, 0, 0.5), inset 0 1rpx 0 rgba(255, 255, 255, 0.1);
}
/* 控制卡得压在线路带卡之上，否则刷新间隔下拉会被下一张卡遮住 */
.boundless-mod-ctrl {
  z-index: 20;
}
/* 线路带要裁掉横向滚动内容的圆角溢出 */
.boundless-mod-strip {
  overflow: hidden;
}
.boundless-mod-row {
  display: flex;
  align-items: center;
  gap: 20rpx;
  padding: 22rpx 26rpx;
  box-sizing: border-box;
}
.boundless-mod-div {
  height: 2rpx;
  margin: 0 26rpx;
  background: rgba(255, 255, 255, 0.07);
}
.boundless-stops {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}
/* 裸形态：卡壳（背景/描边/阴影/毛玻璃）交给宿主窗，只靠一条细线分区 */
.boundless-stops.boundless-plain {
  gap: 0;
}
.boundless-stops.boundless-plain .boundless-mod {
  background: none;
  border: none;
  border-radius: 0;
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.boundless-stops.boundless-plain .boundless-mod + .boundless-mod {
  border-top: 2rpx solid rgba(255, 255, 255, 0.09);
}
/* ---- 卡1：线路头 ---- */
.boundless-head-row {
  padding: 26rpx 26rpx 22rpx;
  gap: 18rpx;
  align-items: flex-start;
}
.boundless-line-badge {
  flex: 0 0 auto;
  min-width: 110rpx;
  padding: 16rpx 18rpx;
  box-sizing: border-box;
  text-align: center;
  font-size: 36rpx;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: 1rpx;
  font-variant-numeric: tabular-nums;
  color: #fff;
  border-radius: 28rpx;
  background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
  box-shadow: 0 12rpx 28rpx rgba(var(--boundless-ac-rgb), 0.38), inset 0 1rpx 0 rgba(255, 255, 255, 0.34);
}
.boundless-line-badge.boundless-down {
  color: #fff;
  background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
  box-shadow: 0 12rpx 28rpx rgba(var(--boundless-ac-rgb), 0.38), inset 0 1rpx 0 rgba(255, 255, 255, 0.34);
}
/* 环形线路徽标：独立紫罗兰色，与上行青 / 下行玫红都拉开距离 */
.boundless-line-badge.boundless-loop {
  color: #fff;
  background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
  box-shadow: 0 12rpx 28rpx rgba(var(--boundless-ac-rgb), 0.38), inset 0 1rpx 0 rgba(255, 255, 255, 0.34);
}
.boundless-hd-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}
.boundless-hd-route {
  display: flex;
  align-items: baseline;
  flex-wrap: nowrap;
  font-size: 28rpx;
  font-weight: 600;
  line-height: 1.5;
  color: #fff;
  overflow-x: auto;
  overflow-y: hidden;
  -webkit-overflow-scrolling: touch;
}
.boundless-hd-route::-webkit-scrollbar {
  display: none;
}
.boundless-hd-start, .boundless-hd-end {
  white-space: normal;
  word-break: break-all;
}
.boundless-hd-arrow {
  margin: 0 14rpx;
  color: rgba(255, 255, 255, 0.42);
}
/* 起讫站前的起/终小标记：与站点条同配色（起点绿 / 终点琥珀） */
.boundless-hd-tag {
  flex: 0 0 auto;
  align-self: center;
  margin-right: 10rpx;
  padding: 2rpx 10rpx;
  border-radius: 16rpx;
  font-size: 20rpx;
  font-weight: 800;
  color: #0b1020;
}
.boundless-hd-tag-first {
  background: #22c55e;
}
.boundless-hd-tag-last {
  background: #f59e0b;
}
/* 营运公司徽标 —— 直接放在行内，横向滚动，永不换行 */
.boundless-hd-orgs {
  display: flex;
  align-items: center;
  gap: 10rpx;
  overflow-x: auto;
  overflow-y: hidden;
  flex-shrink: 0;
  -webkit-overflow-scrolling: touch;
}
.boundless-hd-orgs::-webkit-scrollbar {
  display: none;
}
.boundless-hd-orgs-inner {
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  gap: 10rpx;
  align-items: center;
  padding-bottom: 4rpx;
}
.boundless-org-tag {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  min-width: 0;
  cursor: pointer;
  background: linear-gradient(135deg, rgba(251, 191, 36, 0.22), rgba(251, 191, 36, 0.06));
  border: 2.5rpx solid rgba(251, 191, 36, 0.6);
  border-radius: 999rpx;
  /* 左右内边距与 44rpx 圆牌/Logo 相称，内容在胶囊内垂直居中 */
  padding: 4rpx 12rpx 4rpx 6rpx;
  white-space: nowrap;
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.2), 0 3rpx 10rpx rgba(251, 191, 36, 0.18), 0 0 12rpx rgba(251, 191, 36, 0.08);
  transition: transform 0.12s, box-shadow 0.2s;
}
.boundless-org-tag:hover {
  transform: scale(1.06);
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.2), 0 3rpx 14rpx rgba(251, 191, 36, 0.26), 0 0 18rpx rgba(251, 191, 36, 0.18);
}
/* 集团分公司序号圆牌：金色圆形数字（与实时车辆面板同款），直径对齐非集团 Logo 的 44rpx */
.boundless-org-no {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  font-size: 26rpx;
  font-weight: 800;
  color: #1a1205;
  background: linear-gradient(135deg, #fde68a, #fbbf24 45%, #f59e0b);
  box-shadow: 0 3rpx 10rpx rgba(251, 191, 36, 0.45), inset 0 1rpx 0 rgba(255, 255, 255, 0.6),
    inset 0 -2rpx 4rpx rgba(180, 83, 9, 0.3);
  margin-right: 8rpx;
  flex-shrink: 0;
}
.boundless-org-name {
  font-size: 22rpx;
  line-height: 1;
  font-weight: 700;
  color: #fde68a;
  white-space: nowrap;
  text-shadow: 0 1rpx 2rpx rgba(0, 0, 0, 0.3);
}
.boundless-org-tag.boundless-foreign {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.18);
}
.boundless-org-tag.boundless-foreign .boundless-org-name {
  color: rgba(255, 255, 255, 0.9);
  font-weight: 700;
}
.boundless-org-logo {
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  margin-right: 8rpx;
  flex-shrink: 0;
}

/* 指标行：5 项排成数据看板 */
.boundless-ops-row {
  display: flex;
  align-items: center;
  gap: 0;
  padding: 18rpx 20rpx;
  background: rgba(255, 255, 255, 0.035);
  border: 2rpx solid rgba(255, 255, 255, 0.06);
  border-radius: 24rpx;
  margin: 0 20rpx;
  flex-shrink: 0;
}
.boundless-ops-item {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6rpx;
  min-width: 0;
  padding: 0 4rpx;
  flex: 1;
}
.boundless-ops-item + .boundless-ops-item::before {
  content: '';
  position: absolute;
  left: 0;
  top: 18%;
  height: 64%;
  width: 2rpx;
  background: linear-gradient(180deg, transparent, rgba(255, 255, 255, 0.12), transparent);
  pointer-events: none;
}
.boundless-ops-value {
  font-size: 34rpx;
  font-weight: 800;
  letter-spacing: -0.5rpx;
  color: #fff;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}
.boundless-ops-value.boundless-online {
  color: #67e8f9;
  text-shadow: 0 0 16rpx rgba(103, 232, 249, 0.4);
}
.boundless-ops-label {
  font-size: 19rpx;
  letter-spacing: 0.5rpx;
  color: rgba(255, 255, 255, 0.42);
  font-weight: 500;
  white-space: nowrap;
}
.boundless-ops-click {
  cursor: pointer;
  padding: 8rpx 0;
  border-radius: 22rpx;
  transition: background 0.2s, transform 0.1s;
}
.boundless-ops-click:hover {
  background: rgba(103, 232, 249, 0.14);
}
.boundless-ops-click:active {
  transform: scale(0.94);
}
.boundless-ops-label.boundless-online-label {
  color: #67e8f9;
  font-weight: 600;
}

/* ---- 卡2：控制卡（凹槽分段，与地图页 .ctrl-dir 同源） ---- */
.boundless-seg-groove {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 6rpx;
  box-sizing: border-box;
  background: rgba(255, 255, 255, 0.06);
  border: 2rpx solid rgba(255, 255, 255, 0.10);
  border-radius: 22rpx;
}
.boundless-seg-groove.boundless-grow {
  flex: 0 0 auto;
}
.boundless-seg-tab {
  flex: 1;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 52rpx;
  padding: 0 18rpx;
  box-sizing: border-box;
  font-size: 24rpx;
  line-height: 1;
  white-space: nowrap;
  color: rgba(255, 255, 255, 0.68);
  border-radius: 18rpx;
  cursor: pointer;
  transition: background 0.18s, color 0.18s;
}
.boundless-seg-tab:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.10);
}
/* 上/下行选中态直接用方向色，与线路带同色 */
.boundless-seg-tab.boundless-up.boundless-on {
  color: #062a33;
  background: linear-gradient(135deg, #67e8f9, #06b6d4);
  box-shadow: 0 6rpx 18rpx rgba(6, 182, 212, 0.32);
}
.boundless-seg-tab.boundless-down.boundless-on {
  color: #fff;
  background: linear-gradient(135deg, #fb7185, #e11d48);
  box-shadow: 0 6rpx 18rpx rgba(225, 29, 72, 0.32);
}
/* 环形线没有上下行：只留一个不可点的「环形」标识（v-if 替代上/下切换） */
.boundless-seg-tab.boundless-loop {
  color: #ede9fe;
  background: rgba(124, 58, 237, 0.2);
  border: 2rpx solid rgba(167, 139, 250, 0.45);
  font-weight: 700;
  cursor: default;
}
.boundless-seg-tab.boundless-loop:hover {
  color: #ede9fe;
  background: rgba(124, 58, 237, 0.2);
}
.boundless-lt-count {
  flex: 0 0 auto;
  font-size: 21rpx;
  white-space: nowrap;
  color: rgba(255, 255, 255, 0.62);
}
/* 方向行：分段 + 刷新胶囊 + 统计（公司徽标已移至线路头） */
.boundless-dir-row {
  padding: 18rpx 22rpx;
  gap: 14rpx;
  align-items: center;
}

/* 极简模式操作条：方向分段被隐藏，这里补回上下行切换 + 同款刷新胶囊 */
.boundless-min-tools {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 12rpx;
  padding-top: 18rpx;
  border-top: 2rpx solid rgba(255, 255, 255, 0.09);
  overflow-x: auto;
  overflow-y: hidden;
}
.boundless-min-tools::-webkit-scrollbar {
  display: none;
}
.boundless-min-dir-seg {
  display: flex;
  gap: 8rpx;
  flex-shrink: 0;
}
</style>