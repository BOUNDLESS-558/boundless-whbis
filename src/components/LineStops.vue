<template>
  <view class="stops" :class="{ plain: plain, 'min-mode': minMode }">
    <!-- ════════════════════════════════════════════════════════ -->
    <!-- 非极简模式：原有完整布局                                -->
    <!-- ════════════════════════════════════════════════════════ -->
    <template v-if="!minMode">
    <!-- 卡1：线路头 —— 徽标 / 走向 / 公司 + 营运指标行 -->
    <view class="mod">
      <view class="mod-row head-row">
        <view class="line-badge" :class="isLoop ? 'loop' : (dir === 0 ? 'up' : 'down')">{{ lineName }}</view>
        <view class="hd-body">
          <view class="hd-route">
            <text class="hd-tag hd-tag-first">起</text>
            <text class="hd-start">{{ activeBase.startStop || startStop || '起点' }}</text>
            <text class="hd-arrow">⇌</text>
            <text class="hd-tag hd-tag-last">终</text>
            <text class="hd-end">{{ activeBase.endStop || endStop || '终点' }}</text>
          </view>
        </view>
        <!-- 收藏当前线路：与搜索联想 / 线路库 / 地图面板共用同一份收藏夹 -->
        <FavStar v-if="lineNo" :line="favLine" />
      </view>

      <view class="mod-div"></view>

      <!-- 指标行：首末班 / 票价 / 站数 / 在线（点"在线"一键复制车辆明细） -->
      <view class="mod-row ops-row">
        <view class="ops-item">
          <text class="ops-value">{{ activeBase.earlyHour || '--' }}</text>
          <text class="ops-label">首班</text>
        </view>
        <view class="ops-item">
          <text class="ops-value">{{ activeBase.lastHour || '--' }}</text>
          <text class="ops-label">末班</text>
        </view>
        <view class="ops-item">
          <text class="ops-value">¥{{ activeBase.price || '--' }}</text>
          <text class="ops-label">票价</text>
        </view>
        <view class="ops-item ops-click" @dblclick="copyStopsInfo" title="双击复制当前线路走向的全部站点信息">
          <text class="ops-value">{{ activeCols.length }}</text>
          <text class="ops-label">站点</text>
        </view>
        <view class="ops-item ops-click" @click="copyOnlineBuses" :title="`在线 ${onlineCount} 辆 · 点击复制当前方向在线车辆明细`">
          <text class="ops-value online">{{ onlineCount }}</text>
          <text class="ops-label online-label">在线</text>
        </view>
      </view>
      <!-- 非集团线路：数据来自高德静态采集，不提供实时车辆 -->
      <view class="st-foreign" v-if="isForeignLine">
        <image v-if="companyLogo" class="st-foreign-logo" :src="companyLogo" mode="aspectFit" />
        <text>{{ foreignCompany ? foreignCompany.label : '其它公交' }} · 静态站点与走向（高德），无实时车辆与发车计划</text>
      </view>
    </view>

    <!-- 卡2：控制卡 —— 方向分段 + 刷新胶囊 -->
    <view class="mod mod-ctrl" :class="{ 'menu-open': refreshMenu }">
      <view class="mod-row dir-row">
        <view class="seg-groove grow">
          <!-- 环形线没有上下行：不给上/下切换，只留一个不可点的「环形」 -->
          <view class="seg-tab loop on" v-if="isLoop">⭕ 环形</view>
          <template v-else>
            <view class="seg-tab up" :class="{ on: dir === 0 }" @click="setDir(0)">⬆️ 上行</view>
            <view class="seg-tab down" :class="{ on: dir === 1 }" @click="setDir(1)">⬇️ 下行</view>
          </template>
        </view>
        <!-- 营运公司徽标：上行/下行徽标后紧跟显示，双击可定位到线路库 -->
        <view class="dir-orgs" v-if="operatorCompanies.length || (isForeignLine && foreignCompany)">
          <view class="org-tag" v-for="c in operatorCompanies" :key="c.no" :title="`${c.label}（双击定位到线路库）`" @dblclick="goCompany(c)">
            <text class="org-no">{{ c.no }}</text>
            <text class="org-name">{{ c.short }}</text>
          </view>
          <view class="org-tag foreign" v-if="isForeignLine && foreignCompany" :title="`${foreignCompany.full}（双击定位到线路库）`" @dblclick="goCompany(foreignCompany)">
            <image class="org-logo" :src="companyLogo" mode="aspectFit" />
            <text class="org-name">{{ foreignCompany.label }}</text>
          </view>
        </view>
        <!-- 刷新控件：与地图页 .refresh-pill 同一套设计 ——
             左半 ↻ 立即拉一次，右半显示当前间隔并可展开 手动 / 15 / 20 / 30 秒 -->
        <view class="refresh-wrap">
          <view class="refresh-pill" :class="{ busy: loading, auto: refreshSec > 0 }">
            <view class="rp-refresh" @click="onRefresh" :title="loading ? '刷新中…' : '立即刷新'">
              <text class="rp-ico" :class="{ spin: loading }">↻</text>
            </view>
            <view class="rp-split"></view>
            <view class="rp-mode" @click="toggleRefreshMenu" :title="refreshTitle">
              <text class="rp-txt">{{ refreshLabel }}</text>
              <text class="rp-caret" :class="{ open: refreshMenu }">▾</text>
            </view>
          </view>
          <view class="refresh-menu" v-if="refreshMenu">
            <view
              class="rm-item"
              v-for="opt in refreshOptions"
              :key="opt.sec"
              :class="{ on: refreshSec === opt.sec }"
              @click="setRefreshSec(opt.sec)"
            >
              <text class="rm-label">{{ opt.label }}</text>
              <text class="rm-tip">{{ opt.tip }}</text>
              <text class="rm-check" v-if="refreshSec === opt.sec">✓</text>
            </view>
          </view>
        </view>
        <text class="lt-count">共 {{ activeCols.length }} 站 · {{ onlineCount }} 辆在线</text>
      </view>
    </view>

    <!-- 卡3：线路带（横向滚动，PC 支持拖拽/滚轮）：整条带颜色随方向切换，上行青蓝 / 下行玫红 -->
    <view
      class="mod mod-strip"
      v-if="activeCols.length"
      :class="dir === 1 ? 'dir-down' : 'dir-up'"
    >
      <view class="route-strip" ref="strip">
        <view class="strip-inner">
          <view class="node" v-for="(stop, i) in activeCols" :key="stop.stopId">
            <!-- 车辆浮层（高度自适应单站最多车辆数，保证线路对齐且信息完整） -->
            <view class="node-bus" :style="busZoneStyle">
              <view
                class="bchip"
                :class="busState(b) === '到站' ? 'arrived' : busState(b) === '离站' ? 'departed' : 'running'"
                v-for="b in stop.buses"
                :key="b.busId"
                @mouseenter="showBusTip($event, b, stop)"
                @mouseleave="hideBusTip"
              >
                <text class="b-org">{{ b.orgId ? fmtNo(b.orgId) : '?' }}</text>
                <!-- 车型：与发车时刻 / 实时车辆面板同一套显示（🚌 + 型号小字），无数据不占位 -->
                <text class="b-model" v-if="busModel(b.orgId)">🚌 {{ busModel(b.orgId) }}</text>
                <text class="b-meta">{{ b.time }} · {{ b.gpsSpeed }}km/h</text>
                <text class="b-state">{{ busState(b) }}</text>
              </view>
            </view>
            <!-- 连续线段 + 站点：首站=起点(绿) / 末站=终点(琥珀)，中间站空心环，明确"起""终" -->
            <view class="node-mid">
              <view class="seg" :class="{ first: i === 0, last: i === activeCols.length - 1 }"></view>
              <view
                class="dot"
                :class="{
                  terminal: isTerminal(i, activeCols.length),
                  't-first': i === 0,
                  't-last': i === activeCols.length - 1,
                  busy: stop.buses && stop.buses.length,
                }"
              >
                <text class="dot-no" v-if="i !== 0 && i !== activeCols.length - 1">{{ stop.stopNo }}</text>
                <text class="dot-end" v-else>{{ i === 0 ? '起' : '终' }}</text>
              </view>
            </view>
            <!-- 站名 + 换乘 -->
            <view class="node-label">
              <text class="node-name" :style="nameZoneStyle">{{ stop.stopName }}</text>
              <view class="node-badge" v-if="i === 0 || i === activeCols.length - 1">
                <text class="nb" :class="i === 0 ? 'nb-first' : 'nb-last'">{{ i === 0 ? '始发站' : '终点站' }}</text>
              </view>
              <view class="node-tags" v-if="stop.transferInfos && stop.transferInfos.length">
                <text class="ttag" v-for="t in stop.transferInfos" :key="t.subwayLineNo"><text class="ttag-m">M</text> {{ t.subwayLineNo }}号线</text>
              </view>
            </view>
          </view>
        </view>
      </view>
    </view>

    <!-- 方向无站点时的空状态 -->
    <view class="mod mod-empty" v-if="!activeCols.length && !loading">
      <view class="empty-icon">🚏</view>
      <view class="empty-text">暂无{{ dir === 0 ? '上行' : '下行' }}站点数据</view>
    </view>

    </template>

    <!-- ════════════════════════════════════════════════════════ -->
    <!-- 极简模式：只显示线路头 + 候车信息 + 站点序列 + 车辆自编号  -->
    <!-- 排列固定竖向（每站一行）；上下行切换与退出入口收在头部操作条 -->
    <!-- ════════════════════════════════════════════════════════ -->
    <template v-else>
      <!-- 极简线路头：线路号 + 上下行标识 + 营运信息 + 起讫站 -->
      <view class="mod mod-min-head">
        <view class="min-head-top">
          <view class="line-badge" :class="isLoop ? 'loop' : (dir === 0 ? 'up' : 'down')">{{ lineName }}</view>
          <view class="min-dir-label" :class="isLoop ? 'loop' : (dir === 0 ? 'up' : 'down')">{{ isLoop ? '环形' : (dir === 0 ? '上行' : '下行') }}</view>
          <view class="min-head-info" v-if="activeBase.earlyHour || activeBase.lastHour || activeBase.price">
            <text v-if="activeBase.earlyHour" class="min-time-tag">首 {{ activeBase.earlyHour }}</text>
            <text v-if="activeBase.lastHour" class="min-time-tag">末 {{ activeBase.lastHour }}</text>
            <text v-if="activeBase.price" class="min-price-tag">¥{{ activeBase.price }}</text>
          </view>
        </view>
        <!-- 起讫站条：起/终小标记 + 两侧等宽站名（左对齐 / 右对齐）+ 居中箭头。
             旧版两个 flex:1 文本都左对齐，导致「箭头居中、终点站名紧贴箭头、右侧大片留白」 -->
        <view class="min-head-route">
          <text class="min-terminal-tag first">起</text>
          <text class="min-stop start">{{ activeBase.startStop || startStop || '起点' }}</text>
          <text class="min-arrow">→</text>
          <text class="min-stop end">{{ activeBase.endStop || endStop || '终点' }}</text>
          <text class="min-terminal-tag last">终</text>
        </view>

        <!-- 极简模式隐藏了方向分段 / 统计块 / 原刷新胶囊，这里补回上下行切换、
             三个明确的导出按钮（线路信息 / 站点信息 / 在线车辆）以及同款刷新胶囊 -->
        <view class="min-tools">
          <view class="min-dir-seg">
            <!-- 环形线没有上下行：只留一个不可点的「环形」 -->
            <view class="min-dir-btn loop on" v-if="isLoop">⭕ 环形</view>
            <template v-else>
              <view class="min-dir-btn" :class="{ on: dir === 0, up: dir === 0 }" @click="setDir(0)">⬆️ 上行</view>
              <view class="min-dir-btn" :class="{ on: dir === 1, down: dir === 1 }" @click="setDir(1)">⬇️ 下行</view>
            </template>
          </view>
          <!-- 营运公司徽标：紧跟上下行按钮后，双击定位到线路库 -->
          <view class="min-orgs" v-if="operatorCompanies.length || (isForeignLine && foreignCompany)">
            <view class="org-tag" v-for="c in operatorCompanies" :key="c.no" :title="`${c.label}（双击定位到线路库）`" @dblclick="goCompany(c)">
              <text class="org-no">{{ c.no }}</text>
              <text class="org-name">{{ c.short }}</text>
            </view>
            <view class="org-tag foreign" v-if="isForeignLine && foreignCompany" :title="`${foreignCompany.full}（双击定位到线路库）`" @dblclick="goCompany(foreignCompany)">
              <image class="org-logo" :src="companyLogo" mode="aspectFit" />
              <text class="org-name">{{ foreignCompany.label }}</text>
            </view>
          </view>
          <!-- 复制出口统一走 utils/clipboard.js 的 copyTable；档位由 CopyPill 右半的三档下拉决定，
               与车辆面板 / 发车时刻 / 线路库的复制按钮共享同一份设置 -->
          <view class="min-copy-group">
            <CopyPill label="导出线路信息" @copy="copyLineInfo" />
            <CopyPill label="导出站点信息" :disabled="!activeCols.length" @copy="copyStopsInfo" />
            <CopyPill label="导出在线车辆" :disabled="!onlineCount" @copy="copyOnlineBuses" />
          </view>
          <view class="refresh-wrap min-refresh" :class="{ 'menu-open': refreshMenu }">
            <view class="refresh-pill" :class="{ busy: loading, auto: refreshSec > 0 }">
              <view class="rp-refresh" @click="onRefresh" :title="loading ? '刷新中…' : '立即刷新'">
                <text class="rp-ico" :class="{ spin: loading }">↻</text>
              </view>
              <view class="rp-split"></view>
              <view class="rp-mode" @click="toggleRefreshMenu" :title="refreshTitle">
                <text class="rp-txt">{{ refreshLabel }}</text>
                <text class="rp-caret" :class="{ open: refreshMenu }">▾</text>
              </view>
            </view>
            <view class="refresh-menu" v-if="refreshMenu">
              <view
                class="rm-item"
                v-for="opt in refreshOptions"
                :key="opt.sec"
                :class="{ on: refreshSec === opt.sec }"
                @click="setRefreshSec(opt.sec)"
              >
                <text class="rm-label">{{ opt.label }}</text>
                <text class="rm-tip">{{ opt.tip }}</text>
                <text class="rm-check" v-if="refreshSec === opt.sec">✓</text>
              </view>
            </view>
          </view>
        </view>
      </view>

      <!-- 极简站点序列：每站一行 -->
      <view class="mod mod-min-stops" v-if="activeCols.length">
        <view
          class="min-stop-row"
          v-for="(stop, i) in activeCols"
          :key="stop.stopId"
          :class="{ 'min-stop-first': i === 0, 'min-stop-last': i === activeCols.length - 1 }"
        >
          <view class="min-stop-dot" :class="{ 'min-dot-first': i === 0, 'min-dot-last': i === activeCols.length - 1 }"></view>
          <view class="min-stop-content">
            <text class="min-stop-name">{{ stop.stopName }}</text>
            <text
              class="min-metro-tag"
              v-for="t in (stop.transferInfos || [])"
              :key="t.subwayLineNo"
              :title="'可换乘地铁 ' + t.subwayLineNo + ' 号线'"
            ><text class="min-metro-m">M</text> {{ t.subwayLineNo }}号线</text>
            <text class="min-stop-no" v-if="i !== 0 && i !== activeCols.length - 1">#{{ stop.stopNo }}</text>
          </view>
          <!-- 车辆自编号（若有） -->
          <view class="min-buses" v-if="stop.buses && stop.buses.length">
            <text
              class="min-bus-chip"
              v-for="b in stop.buses.slice(0, 3)"
              :key="b.busId"
              @mouseenter="showBusTip($event, b, stop)"
              @mouseleave="hideBusTip"
            >{{ b.orgId ? fmtNo(b.orgId) : (b.busNo || '?') }}</text>
            <text class="min-bus-more" v-if="stop.buses.length > 3">+{{ stop.buses.length - 3 }}</text>
          </view>
        </view>
      </view>

      <!-- 极简模式空状态 -->
      <view class="mod mod-empty" v-if="!activeCols.length && !loading">
        <view class="empty-icon">🚏</view>
        <view class="empty-text">暂无{{ dir === 0 ? '上行' : '下行' }}站点数据</view>
      </view>
    </template>

    <!-- 完整 / 极简两种模式共用的「点外部关闭」遮罩：放在 v-if / v-else 之外，
         否则会打断模板配对；两种模式的下拉同一时刻只会渲染一个 -->
    <view class="rm-mask" v-if="refreshMenu" @click="closeRefreshMenu"></view>

    <!-- 车辆行·自定义悬浮提示（横版 .bchip / 竖版 .min-bus-chip 共用）：与实时车辆
         （待发车辆）面板的 .bus-tip 完全同构 —— 方向色徽标 + 编号 + 公司，车型/所在站点/
         状态/坐标逐行对齐。渲染在组件根节点（与 .rm-mask 同级），避免被 .mod 的毛玻璃
         包含块锁住；定位用鼠标的视口坐标 clientX/clientY + position:fixed，不跟手指针微动。 -->
    <view
      class="bus-tip"
      v-if="busTipData"
      :style="busTipStyle"
      :class="busTipData.loop ? 'loop' : 'd' + busTipData.dir"
    >
      <view class="bt-head">
        <text class="bt-dir">{{ busTipData.dirName }}</text>
        <text class="bt-no">{{ busTipData.no }}</text>
        <text class="bt-org">{{ busTipData.orgCompany }}</text>
      </view>
      <view class="bt-row"><text class="bt-k">车型</text><text class="bt-v">{{ busTipData.model }}</text></view>
      <view class="bt-row"><text class="bt-k">所在站点</text><text class="bt-v">{{ busTipData.stop }}</text></view>
      <view class="bt-row"><text class="bt-k">状态</text><text class="bt-v">{{ busTipData.time }} · {{ busTipData.speed }}km/h · {{ busTipData.state }}</text></view>
      <view class="bt-row"><text class="bt-k">坐标</text><text class="bt-v bt-coord">{{ busTipData.coord }}</text></view>
    </view>
  </view>
</template>

<script>
import { boundlessFetch, decryptBusId, onBusIdReady } from "../utils/api.ts"
import { matchBusesToStops } from "../utils/geo.ts"
import { annotateArrival } from "../utils/busArrival.ts"
import { buildLineCode } from '../config.js'
import {
  getRefreshSec, setRefreshSec as saveRefreshSec, onRefreshSecChange, REFRESH_OPTS,
} from "../utils/settings.ts"
import { cleanStops } from "../utils/routeClean.ts"
import { loadLineAsset, assetDir } from "../utils/lineAsset.ts"
import { copyTable, renderRoutePng } from "../utils/clipboard.ts"
import { attachDropdown } from "../utils/dropdown.ts"
import { companyKeyOfNo, orgInfo } from "../utils/companies.ts"
import { isLoopLine } from "../utils/lineIndex.ts"
import { assetUrl } from "../utils/asset.ts"
import { formatBusNo, getBusModel, onBusNumberReady } from "../utils/busNumber.ts"
import { getBrand } from "../utils/busBrand.ts"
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
      refreshSec: 15,
      refreshMenu: false,
      // 车辆行自定义悬浮提示：数据 + 触发点的视口坐标（clientX/clientY，与 position:fixed 同源）
      busTipData: null,
      _busTipPos: null,
      _timer: null,
    }
  },
  computed: {
    // 是否环形线路（408内环/外环…）：没有上下行，方向切换与文案统一改「环形」
    isLoop() {
      return isLoopLine(this.lineName || this.lineNo)
    },
    // 非集团线路（高德静态数据源）：站点与走向可用，但没有实时车辆
    isForeignLine() {
      return companyKeyOfNo(this.lineName || this.lineNo) !== 'JT'
    },
    // 非集团线路时返回其对应的营运公司信息
    foreignCompany() {
      if (!this.isForeignLine) return null
      const no = this.lineName || this.lineNo
      return orgInfo({ no, companyKey: companyKeyOfNo(no) })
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
    // 刷新控件右半显示的文案（与地图页一致：0 → 手动，其余 → N秒）
    refreshLabel() {
      return this.refreshSec > 0 ? `${this.refreshSec}秒` : '手动'
    },
    // 生成刷新控件的悬停提示文案
    refreshTitle() {
      return this.refreshSec > 0 ? `每 ${this.refreshSec} 秒自动刷新` : '手动刷新（点 ↻ 拉取）'
    },
    // 返回自动刷新间隔的可选档位列表
    refreshOptions() {
      return REFRESH_OPTS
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
    attachDropdown(this, 'refreshMenu', 'refresh-stops')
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
    if (this._dd) this._dd.dispose()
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
    // 刷新间隔下拉：展开权交给全站仲裁器，点复制胶囊等其它菜单时自动收起
    toggleRefreshMenu() { if (this._dd) this._dd.toggle() },
    // 关闭自动刷新的下拉菜单
    closeRefreshMenu() { if (this._dd) this._dd.close() },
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
      this.closeRefreshMenu()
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
    // 选择间隔：写入全站唯一真源，由广播驱动本视图 + 其余所有刷新控件
    setRefreshSec(sec) {
      this.closeRefreshMenu()
      // 选择的刷新间隔与当前一致时不重复触发设置更新
      if (sec === this.refreshSec) {
        // 重复点同一项：把计时器拨回起点（相当于“从现在开始重新计数”）
        this.restartAutoRefresh()
        return
      }
      saveRefreshSec(sec)
      uni.showToast({ title: sec > 0 ? `已开启：每 ${sec} 秒自动刷新` : '已改为手动刷新', icon: 'none' })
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
        `${b.orgId ? this.fmtNo(b.orgId) : (b.busNo || '?')} · ${this.busModel(b.orgId) || '车型未知'} · ${this.companyOf(b.orgId || b.busNo)}\n` +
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
        orgCompany: this.companyOf(b.orgId || b.busNo),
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
            `${b.orgId ? this.fmtNo(b.orgId) : (b.busNo || '?')}\t${this.companyOf(b.orgId || b.busNo)}\t${stop.stopName || '未知站点'}\t${b.time}\t${b.gpsSpeed}km/h\t${state}\t${coord}`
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
      // 非集团线路是静态资产：不发 /detailData（接口无此线路），把已有站点原样保留
      if (this.isForeignLine) {
        this.$emit('updated', this.currentTime())
        this.loading = false
        return
      }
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
/* 非集团线路的数据来源说明条 */
.st-foreign {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin: 0 20rpx 18rpx;
  padding: 12rpx 16rpx;
  border-radius: 20rpx;
  font-size: 21rpx;
  line-height: 1.4;
  color: rgba(255, 255, 255, 0.62);
  background: rgba(255, 255, 255, 0.05);
  border: 2rpx solid rgba(255, 255, 255, 0.08);
}
.st-foreign-logo { flex: 0 0 auto; width: 36rpx; height: 36rpx; border-radius: 14rpx; }
/* 模块卡：整卡包裹（背景/圆角/描边/阴影），内部只靠 .mod-row + .mod-div 分块 */
.mod {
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
.mod-ctrl {
  z-index: 20;
}
/* 下拉展开期间把整卡 / 胶囊壳提到「点外部关闭」遮罩(z-index:29)之上：
   形成层叠上下文的容器会把内部下拉的 z-index:30 困住，
   若不提层，全屏 .rm-mask 会盖住菜单，点任何选项都只触发遮罩关闭（表现为选项点不动）。
   收回后移除，不影响原层级 —— 与 LineMap 的 .panel.menu-open 同一套解法 */
.mod-ctrl.menu-open,
.refresh-wrap.menu-open {
  z-index: 31;
}
/* 线路带要裁掉横向滚动内容的圆角溢出 */
.mod-strip {
  overflow: hidden;
}
.mod-row {
  display: flex;
  align-items: center;
  gap: 20rpx;
  padding: 22rpx 26rpx;
  box-sizing: border-box;
}
.mod-div {
  height: 2rpx;
  margin: 0 26rpx;
  background: rgba(255, 255, 255, 0.07);
}
.stops {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}
/* 裸形态：卡壳（背景/描边/阴影/毛玻璃）交给宿主窗，只靠一条细线分区 */
.stops.plain {
  gap: 0;
}
.stops.plain .mod {
  background: none;
  border: none;
  border-radius: 0;
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.stops.plain .mod + .mod {
  border-top: 2rpx solid rgba(255, 255, 255, 0.09);
}
/* ---- 卡1：线路头 ---- */
.head-row {
  padding: 24rpx 26rpx 20rpx;
}
.line-badge {
  flex: 0 0 auto;
  min-width: 104rpx;
  padding: 14rpx 16rpx;
  box-sizing: border-box;
  text-align: center;
  font-size: 34rpx;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: 1rpx;
  font-variant-numeric: tabular-nums;
  color: #fff;
  border-radius: 26rpx;
  background: linear-gradient(135deg, var(--ac), var(--ac-2));
  box-shadow: 0 10rpx 26rpx rgba(var(--ac-rgb), 0.35), inset 0 1rpx 0 rgba(255, 255, 255, 0.34);
}
.line-badge.down {
  color: #fff;
  background: linear-gradient(135deg, var(--ac), var(--ac-2));
  box-shadow: 0 10rpx 26rpx rgba(var(--ac-rgb), 0.35), inset 0 1rpx 0 rgba(255, 255, 255, 0.34);
}
/* 环形线路徽标：独立紫罗兰色，与上行青 / 下行玫红都拉开距离 */
.line-badge.loop {
  color: #fff;
  background: linear-gradient(135deg, var(--ac), var(--ac-2));
  box-shadow: 0 10rpx 26rpx rgba(var(--ac-rgb), 0.35), inset 0 1rpx 0 rgba(255, 255, 255, 0.34);
}
.hd-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}
.hd-route {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  font-size: 27rpx;
  font-weight: 600;
  line-height: 1.45;
  color: #fff;
}
.hd-start, .hd-end {
  white-space: normal;
  word-break: break-all;
}
.hd-arrow {
  margin: 0 12rpx;
  color: rgba(255, 255, 255, 0.42);
}
/* 起讫站前的起/终小标记：与站点条同配色（起点绿 / 终点琥珀） */
.hd-tag {
  flex: 0 0 auto;
  align-self: center;
  margin-right: 8rpx;
  padding: 1rpx 9rpx;
  border-radius: 14rpx;
  font-size: 19rpx;
  font-weight: 800;
  color: #0b1020;
}
.hd-tag-first {
  background: #22c55e;
}
.hd-tag-last {
  background: #f59e0b;
}
/* 跟在起讫站右侧：margin-left:auto 把徽标推到行尾，垂直居中（.hd-route 是 baseline 对齐，需单独覆盖）；
   .hd-route 自身 flex-wrap，窄屏放不下时整组徽标换行到下一行并仍靠右，不撑破头部 */
.hd-orgs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  align-self: center;
  margin-left: auto;
}
/* 营运公司徽标：与实时车辆面板（LineMap.vue）逐字同款，全站统一 */
.org-tag {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-width: 0;
  background: linear-gradient(135deg, rgba(251, 191, 36, 0.18), rgba(251, 191, 36, 0.06));
  border: 2rpx solid rgba(251, 191, 36, 0.42);
  border-radius: 999rpx;
  padding: 2rpx 18rpx 2rpx 2rpx;
  margin: 0 12rpx 0 0;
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
/* 指标行：5 项排成数据看板，项与项之间用渐隐竖线分隔，比纯留白更整齐 */
.ops-row {
  padding: 22rpx 6rpx;
  gap: 0;
}
.ops-item {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
}
.ops-item + .ops-item::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 2rpx;
  height: 44rpx;
  pointer-events: none;
  background: linear-gradient(180deg, transparent, rgba(255, 255, 255, 0.14), transparent);
}
.ops-value {
  font-size: 32rpx;
  font-weight: 800;
  letter-spacing: -0.4rpx;
  color: #fff;
  font-variant-numeric: tabular-nums;
}
.ops-value.online {
  color: #67e8f9;
}
.ops-label {
  font-size: 18rpx;
  letter-spacing: 0.5rpx;
  color: rgba(255, 255, 255, 0.42);
  margin-top: 4rpx;
}
/* 在线格子：可点击一键复制 */
.ops-click {
  cursor: pointer;
  padding: 8rpx 0;
  border-radius: 22rpx;
  transition: background 0.2s, transform 0.1s;
}
.ops-click:hover {
  background: rgba(103, 232, 249, 0.12);
}
.ops-click:active {
  transform: scale(0.94);
}
.ops-label.online-label {
  color: #67e8f9;
}
/* ---- 卡2：控制卡（凹槽分段，与地图页 .ctrl-dir 同源） ---- */
.seg-groove {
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
.seg-groove.grow {
  flex: 0 0 auto;
}
.seg-tab {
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
.seg-tab:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.10);
}
/* 上/下行选中态直接用方向色，与线路带同色 */
.seg-tab.up.on {
  color: #062a33;
  background: linear-gradient(135deg, #67e8f9, #06b6d4);
  box-shadow: 0 6rpx 18rpx rgba(6, 182, 212, 0.32);
}
.seg-tab.down.on {
  color: #fff;
  background: linear-gradient(135deg, #fb7185, #e11d48);
  box-shadow: 0 6rpx 18rpx rgba(225, 29, 72, 0.32);
}
/* 环形线没有上下行：只留一个不可点的「环形」标识（v-if 替代上/下切换） */
.seg-tab.loop {
  color: #ede9fe;
  background: rgba(124, 58, 237, 0.2);
  border: 2rpx solid rgba(167, 139, 250, 0.45);
  font-weight: 700;
  cursor: default;
}
.seg-tab.loop:hover {
  color: #ede9fe;
  background: rgba(124, 58, 237, 0.2);
}
.lt-count {
  flex: 0 0 auto;
  font-size: 21rpx;
  white-space: nowrap;
  color: rgba(255, 255, 255, 0.62);
}
/* 方向行：分段 + 刷新胶囊 + 统计 */
.dir-row {
  padding: 16rpx 22rpx;
  gap: 14rpx;
}
/* 竖版模式：上下行按钮后的营运公司徽标 */
.min-orgs {
  display: flex;
  align-items: center;
  gap: 6rpx;
  flex-wrap: wrap;
}
.min-orgs .org-tag {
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
.min-orgs .org-no {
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
.min-orgs .org-name {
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
.min-orgs .org-logo {
  width: 36rpx;
  height: 36rpx;
  border-radius: 50%;
  margin-right: 10rpx;
  flex-shrink: 0;
}
.min-orgs .org-tag.foreign {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.18);
}
.min-orgs .org-tag.foreign .org-name {
  color: rgba(255, 255, 255, 0.9);
  font-weight: 700;
}
/* 刷新控件：与地图页同一套设计 —— 左半 ↻ 立即刷一次，右半显示当前间隔并可展开设置 */
.refresh-wrap {
  position: relative;
  flex-shrink: 0;
}
.refresh-pill {
  display: flex;
  align-items: stretch;
  border-radius: 999rpx;
  overflow: hidden;
  background: linear-gradient(135deg, var(--ac), var(--ac-2));
  box-shadow: 0 10rpx 24rpx rgba(var(--ac-rgb), 0.42), inset 0 1rpx 0 rgba(255, 255, 255, 0.3);
  transition: box-shadow 0.2s;
}
/* 自动刷新进行中：外圈加一道青色光环，一眼看出“正在自动跑” */
.refresh-pill.auto {
  box-shadow: 0 0 0 3rpx rgba(103, 232, 249, 0.55), 0 10rpx 24rpx rgba(var(--ac-rgb), 0.42);
}
.refresh-pill.busy .rp-refresh {
  opacity: 0.55;
}
.rp-refresh {
  display: flex;
  align-items: center;
  padding: 12rpx 16rpx 12rpx 24rpx;
  cursor: pointer;
}
.rp-ico {
  font-size: 28rpx;
  line-height: 1;
  color: #fff;
}
.rp-ico.spin {
  animation: rp-spin 0.9s linear infinite;
}
@keyframes rp-spin {
  to {
    transform: rotate(360deg);
  }
}
.rp-split {
  width: 2rpx;
  margin: 14rpx 0;
  background: rgba(255, 255, 255, 0.38);
}
.rp-mode {
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 12rpx 22rpx 12rpx 16rpx;
  cursor: pointer;
}
.rp-txt {
  font-size: 24rpx;
  font-weight: 700;
  color: #fff;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.rp-caret {
  font-size: 18rpx;
  color: rgba(255, 255, 255, 0.88);
  transition: transform 0.2s;
}
.rp-caret.open {
  transform: rotate(180deg);
}
/* 间隔下拉：按钮贴在行尾，右对齐向左展开，否则会顶出页面右边界 */
.refresh-menu {
  position: absolute;
  top: calc(100% + 14rpx);
  right: 0;
  z-index: 30;
  width: 310rpx;
  max-width: calc(100vw - 40rpx);
  padding: 10rpx;
  background: rgba(17, 24, 44, 0.96);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border: 2rpx solid rgba(255, 255, 255, 0.16);
  border-radius: 28rpx;
  box-shadow: 0 18rpx 44rpx rgba(0, 0, 0, 0.5);
}
.rm-item {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 16rpx;
  border-radius: 22rpx;
  cursor: pointer;
}
.rm-item:hover {
  background: rgba(255, 255, 255, 0.08);
}
.rm-item.on {
  background: rgba(6, 182, 212, 0.22);
}
.rm-label {
  font-size: 24rpx;
  font-weight: 600;
  color: #fff;
  white-space: nowrap;
}
.rm-tip {
  flex: 1;
  font-size: 19rpx;
  color: rgba(255, 255, 255, 0.42);
  text-align: right;
  white-space: nowrap;
}
.rm-check {
  font-size: 22rpx;
  color: #67e8f9;
}
/* 下拉的“点外部关闭”透明遮罩：压在菜单之下、其余内容之上 */
.rm-mask {
  position: fixed;
  left: 0;
  top: 0;
  width: 100vw;
  height: 100vh;
  z-index: 29;
}
/* ── 车辆行·自定义悬浮提示：与实时车辆（待发车辆）面板 .bus-tip 完全同构 ──
   深色玻璃底 + 方向色顶缘发光条 + 圆角面板；固定在触发行的鼠标视口坐标旁，
   pointer-events:none 保证鼠标离开车辆 chip 时立即消失且不挡交互。 */
.bus-tip {
  position: fixed;
  z-index: 80;
  width: 360px;
  max-width: calc(100vw - 16px);
  box-sizing: border-box;
  padding: 18rpx 20rpx 16rpx;
  border-radius: 36rpx;
  background: rgba(11, 16, 32, 0.86);
  backdrop-filter: blur(30px) saturate(180%);
  -webkit-backdrop-filter: blur(30px) saturate(180%);
  border: 2rpx solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 24rpx 64rpx rgba(0, 0, 0, 0.5), inset 0 1rpx 0 rgba(255, 255, 255, 0.18);
  pointer-events: none;
}
.bus-tip::before {
  content: '';
  position: absolute;
  top: 0; left: 24rpx; right: 24rpx;
  height: 4rpx;
  border-radius: 0 0 12rpx 12rpx;
  pointer-events: none;
}
.bus-tip.d0::before { background: linear-gradient(90deg, rgba(34, 211, 238, 0.1), rgba(34, 211, 238, 0.9) 30%, rgba(6, 182, 212, 0.9) 70%, rgba(34, 211, 238, 0.1)); box-shadow: 0 0 12rpx rgba(34, 211, 238, 0.4); }
.bus-tip.d1::before { background: linear-gradient(90deg, rgba(251, 113, 133, 0.1), rgba(251, 113, 133, 0.9) 30%, rgba(244, 63, 94, 0.9) 70%, rgba(251, 113, 133, 0.1)); box-shadow: 0 0 12rpx rgba(251, 113, 133, 0.4); }
.bus-tip.loop::before { background: linear-gradient(90deg, rgba(167, 139, 250, 0.1), rgba(167, 139, 250, 0.9) 30%, rgba(139, 92, 246, 0.9) 70%, rgba(167, 139, 250, 0.1)); box-shadow: 0 0 12rpx rgba(167, 139, 250, 0.4); }
.bus-tip.d0 { border-color: rgba(34, 211, 238, 0.35); }
.bus-tip.d1 { border-color: rgba(251, 113, 133, 0.35); }
.bus-tip.loop { border-color: rgba(167, 139, 250, 0.35); }
.bt-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding-bottom: 10rpx;
  margin-bottom: 10rpx;
  border-bottom: 1rpx solid rgba(255, 255, 255, 0.08);
}
.bt-dir {
  flex: 0 0 auto;
  font-size: 20rpx;
  font-weight: 700;
  padding: 2rpx 12rpx;
  border-radius: 999rpx;
}
.bus-tip.d0 .bt-dir { color: #0E7490; background: rgba(34, 211, 238, 0.9); }
.bus-tip.d1 .bt-dir { color: #BE185D; background: rgba(251, 113, 133, 0.9); }
.bus-tip.loop .bt-dir { color: #6D28D9; background: rgba(167, 139, 250, 0.9); }
.bt-no {
  flex: 0 0 auto;
  font-size: 24rpx;
  font-weight: 800;
  color: #fff;
}
.bt-org {
  flex: 1;
  min-width: 0;
  text-align: right;
  font-size: 19rpx;
  color: rgba(255, 255, 255, 0.5);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bt-row {
  display: flex;
  align-items: baseline;
  gap: 10rpx;
  padding: 4rpx 0;
  font-size: 21rpx;
}
.bt-k {
  flex: 0 0 auto;
  width: 110rpx;
  color: rgba(255, 255, 255, 0.4);
}
.bt-v {
  flex: 1;
  min-width: 0;
  color: rgba(255, 255, 255, 0.86);
}
.bt-coord {
  font-variant-numeric: tabular-nums;
  font-size: 19rpx;
}
/* 窄屏浮窗贴底：下拉向上展开，避免被视口底边 / .fw-body 滚动容器裁掉 */
@media (max-width: 720px) {
  .refresh-menu {
    top: auto;
    bottom: calc(100% + 14rpx);
  }
}
/* 连通式线路带 */
.route-strip {
  overflow-x: auto;
  overflow-y: hidden;
  white-space: nowrap;
  cursor: grab;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
/* 方向色变量：与地图页 DIR_STYLE 同源 —— 上行青蓝 / 下行玫红 */
.dir-up {
  --line-a: #06b6d4;
  --line-b: #22d3ee;
  --ring: #67e8f9;
  --num: #a5f3fc;
  --glow: rgba(34, 211, 238, 0.22);
}
.dir-down {
  --line-a: #e11d48;
  --line-b: #fb7185;
  --ring: #fda4af;
  --num: #fecdd3;
  --glow: rgba(251, 113, 133, 0.22);
}
.route-strip::-webkit-scrollbar {
  display: none;
}
/* ⚠ 横向滚动容器内的内容行必须 shrink-to-fit，否则被 flex 压到容器宽（内容被裁切而非滚动） */
.strip-inner {
  display: inline-flex;
  flex-direction: row;
  align-items: flex-start;
  min-width: 100%;
  padding: 28rpx 32rpx 32rpx;
}
.node {
  flex-shrink: 0;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  min-width: v-bind('nodeMinW');
}
/* 车辆浮层（高度由内联 busZoneStyle 动态控制，保证线路对齐） */
.node-bus {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  overflow-y: auto;
  scrollbar-width: none;
}
.node-bus::-webkit-scrollbar {
  display: none;
}
/* 车辆少时第一张卡贴底（靠近线路）；车辆多超出高度时 auto 外边距为 0，从顶部滚动，不会被裁掉 */
.node-bus > .bchip:first-child {
  margin-top: auto;
}
/* 连续线段 + 站点 */
.node-mid {
  position: relative;
  width: 100%;
  height: 40rpx;
}
.seg {
  position: absolute;
  left: 0;
  right: 0;
  top: 17rpx;
  height: 6rpx;
  background: #06b6d4; /* 不支持 CSS 变量时的兜底 */
  background: linear-gradient(90deg, var(--line-a), var(--line-b));
  border-radius: 10rpx;
}
.seg.first { left: 50%; }
.seg.last { right: 50%; }
.dot {
  position: absolute;
  left: 50%;
  top: 0;
  transform: translateX(-50%);
  width: 40rpx;
  height: 40rpx;
  border-radius: 50%;
  background: #0b1020;
  border: 4rpx solid var(--ac-hi); /* 兜底 */
  border-color: var(--ring);
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2;
}
.dot-no {
  font-size: 18rpx;
  font-weight: 700;
  color: var(--ac-text);
  color: var(--num);
}
/* 首末站：实心方向色 + 白环，与地图页站点标记一致 */
.dot.terminal {
  background: #22d3ee;
  background: var(--line-b);
  border-color: #ffffff;
}
.dot.terminal .dot-no {
  color: #0b1020;
}
/* 起点 / 终点：绿 / 琥珀，与方向色（青 / 玫红）区分，明确“起”“终”两端 */
.dot.t-first {
  background: #22c55e;
  border-color: #ffffff;
}
.dot.t-last {
  background: #f59e0b;
  border-color: #ffffff;
}
.dot .dot-end {
  font-size: 20rpx;
  font-weight: 800;
  color: #0b1020;
}
/* 站名下的首末站徽标：起点绿 / 终点琥珀 */
.node-badge {
  margin-top: 6rpx;
}
.nb {
  display: inline-block;
  font-size: 18rpx;
  font-weight: 700;
  line-height: 1.4;
  padding: 1rpx 10rpx;
  border-radius: 14rpx;
  color: #ffffff;
}
.nb-first {
  background: #22c55e;
}
.nb-last {
  background: #f59e0b;
}
/* 有车的站：白环 + 方向色光晕 */
.dot.busy {
  border-color: #ffffff;
  box-shadow: 0 0 0 6rpx rgba(103, 232, 249, 0.22);
  box-shadow: 0 0 0 6rpx var(--glow);
}
/* 站名 + 换乘 */
.node-label {
  margin-top: 20rpx;
  width: 168rpx;
  text-align: center;
}
.node-name {
  display: block;
  font-size: 24rpx;
  color: #fff;
  line-height: 1.5;
  letter-spacing: 1rpx;
  white-space: normal;
  word-break: break-all;
  /* 高度由内联 nameZoneStyle 按最长站名行数动态预留，使换乘标签纵向对齐 */
}
.node-tags {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-top: 10rpx;
}
.ttag {
  display: block;
  font-size: 18rpx;
  /* 地铁换乘标签用紫色，避开与上行（青蓝）/ 下行（玫红）方向色撞色 */
  color: #c4b5fd;
  background: rgba(var(--ac-rgb), 0.16);
  border: 2rpx solid rgba(var(--ac-rgb), 0.3);
  border-radius: 14rpx;
  padding: 2rpx 12rpx;
  margin-bottom: 6rpx;
  white-space: nowrap;
}
.ttag:last-child {
  margin-bottom: 0;
}
/* 地铁标识：紫色圆角方块里的白色 M（Metro 通用地铁标识），
   不依赖 emoji 字体渲染、跨设备一致，与公交车辆图标彻底区分 */
.ttag-m {
  display: inline-block;
  width: 24rpx;
  height: 24rpx;
  line-height: 24rpx;
  text-align: center;
  border-radius: 20rpx;
  background: #7c3aed;
  color: #fff;
  font-size: 15rpx;
  font-weight: 800;
  margin-right: 6rpx;
  vertical-align: middle;
}
/* 车辆胶囊 */
.bchip {
  min-width: 130rpx;
  box-sizing: border-box;
  border-radius: 20rpx;
  padding: 8rpx 12rpx;
  margin-bottom: 10rpx;
  text-align: center;
  background: rgba(11, 16, 32, 0.72);
  border: 2rpx solid rgba(255, 255, 255, 0.16);
}
.bchip.arrived {
  border-color: rgba(52, 211, 153, 0.55);
  background: rgba(52, 211, 153, 0.16);
}
/* 刚离站：与地图四态同一套橙色语言，区别于行驶中的琥珀 */
.bchip.departed {
  border-color: rgba(249, 115, 22, 0.55);
  background: rgba(249, 115, 22, 0.16);
}
.bchip.running {
  border-color: rgba(251, 191, 36, 0.55);
  background: rgba(251, 191, 36, 0.16);
}
.b-org {
  display: block;
  font-size: 26rpx;
  font-weight: 800;
  color: #fff;
  font-variant-numeric: tabular-nums;
}
/* 车型：自编号下方小字（与发车时刻 .plan-model / 实时车辆 .bus-model 同款语言），过长省略 */
.b-model {
  display: block;
  font-size: 19rpx;
  color: rgba(var(--ac-rgb), 0.85);
  margin-top: 2rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.b-meta {
  display: block;
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.78);
  margin-top: 4rpx;
  font-variant-numeric: tabular-nums;
}
.b-state {
  display: block;
  font-size: 17rpx;
  color: rgba(255, 255, 255, 0.58);
  margin-top: 3rpx;
}
/* 空状态 */
.mod-empty {
  padding: 70rpx 40rpx;
  text-align: center;
}
.empty-icon {
  font-size: 80rpx;
}
.empty-text {
  color: rgba(255, 255, 255, 0.6);
  font-size: 28rpx;
  margin-top: 20rpx;
}

/* ════════════════════════════════════════════════════════ */
/* 极简站牌模式样式                                         */
/* ════════════════════════════════════════════════════════ */
/* 宿主窗是 6% 透光的玻璃卡，地图走向曲线会淡淡透进站点列表显得杂乱；
   极简模式铺一层实底，只留面板自身层次（深色值在浅色皮肤下会被根节点反色成浅灰） */
.stops.min-mode {
  gap: 0;
  background: #0b1020;
  border-radius: 20rpx;
}
.stops.min-mode .mod {
  border-radius: 0;
}

/* 极简线路头 */
.mod-min-head {
  padding: 24rpx 26rpx 20rpx;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}
.min-head-top {
  display: flex;
  align-items: center;
  gap: 14rpx;
  flex-wrap: wrap;
}
.min-dir-label {
  font-size: 22rpx;
  font-weight: 700;
  padding: 4rpx 14rpx;
  border-radius: 26rpx;
  line-height: 1.4;
}
.min-dir-label.up {
  color: #67e8f9;
  background: rgba(103, 232, 249, 0.14);
}
.min-dir-label.down {
  color: #fda4af;
  background: rgba(251, 113, 133, 0.14);
}
.min-dir-label.loop {
  color: #ddd6fe;
  background: rgba(124, 58, 237, 0.16);
}
/* 起讫站条：独立浅底卡片，两侧站名等宽且分别左 / 右对齐，箭头居中，视觉对称 */
.min-head-route {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 14rpx 16rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 2rpx solid rgba(255, 255, 255, 0.06);
  font-size: 26rpx;
  font-weight: 600;
  color: #fff;
}
.min-terminal-tag {
  flex: 0 0 auto;
  font-size: 18rpx;
  font-weight: 800;
  color: #0b1020;
  padding: 2rpx 8rpx;
  border-radius: 12rpx;
  line-height: 1.5;
}
.min-terminal-tag.first {
  background: #22c55e;
}
.min-terminal-tag.last {
  background: #f59e0b;
}
.min-stop {
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.min-stop.start {
  text-align: left;
}
.min-stop.end {
  text-align: right;
}
.min-arrow {
  flex: 0 0 auto;
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.45);
}
.min-head-info {
  display: flex;
  gap: 10rpx;
  margin-left: auto;
}
.min-time-tag,
.min-price-tag {
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.62);
  background: rgba(255, 255, 255, 0.07);
  padding: 5rpx 12rpx;
  border-radius: 16rpx;
  white-space: nowrap;
}
.min-price-tag {
  color: #67e8f9;
  background: rgba(103, 232, 249, 0.12);
}

/* 极简模式操作条：方向分段被隐藏，这里补回上下行切换 + 同款刷新胶囊 */
.min-tools {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12rpx;
  padding-top: 18rpx;
  border-top: 2rpx solid rgba(255, 255, 255, 0.09);
}
.min-dir-seg {
  display: flex;
  gap: 8rpx;
}
.min-dir-btn {
  height: 52rpx;
  line-height: 52rpx;
  padding: 0 22rpx;
  box-sizing: border-box;
  border-radius: 999rpx;
  font-size: 23rpx;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.6);
  background: rgba(255, 255, 255, 0.06);
  border: 2rpx solid rgba(255, 255, 255, 0.12);
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.18s, color 0.18s, transform 0.12s;
}
.min-dir-btn:active {
  transform: scale(0.95);
}
.min-dir-btn.on.up {
  color: #062a33;
  background: linear-gradient(135deg, #67e8f9, #22d3ee);
  border-color: transparent;
  box-shadow: 0 6rpx 18rpx rgba(34, 211, 238, 0.35);
}
.min-dir-btn.on.down {
  color: #fff;
  background: linear-gradient(135deg, #fb7185, #e11d48);
  border-color: transparent;
  box-shadow: 0 6rpx 18rpx rgba(225, 29, 72, 0.35);
}
/* 极简态方向切换：环形线只留一个不可点的「环形」 */
.min-dir-btn.loop {
  color: #ede9fe;
  background: rgba(124, 58, 237, 0.2);
  border: 2rpx solid rgba(167, 139, 250, 0.45);
  font-weight: 700;
  cursor: default;
}
.min-dir-btn.loop:active {
  transform: none;
}
/* 极简模式复制胶囊组：与上下行按钮同高（52rpx），紧凑排在方向切换之后 */
.min-copy-group {
  display: flex;
  gap: 8rpx;
  margin-left: 8rpx;
  flex-wrap: wrap;
}
/* 三个胶囊并排：档位文字（文本 / Excel / 图片）整体收窄一档，避免把操作条挤成两行 */
.min-copy-group .copy-pill {
  height: 52rpx;
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.12);
}
.min-copy-group .copy-pill .cp-main {
  padding: 0 16rpx;
  font-size: 22rpx;
}
.min-copy-group .copy-pill .cp-ico {
  font-size: 20rpx;
}
.min-copy-group .copy-pill .cp-mode {
  padding: 0 12rpx 0 10rpx;
}
.min-copy-group .copy-pill .cp-mode-txt {
  font-size: 19rpx;
}
/* 极简模式刷新胶囊：与上下行按钮同行、靠右对齐，复用完整模式那一套胶囊样式 */
.min-refresh {
  margin-left: auto;
}
.min-refresh .refresh-pill {
  box-shadow: none;
}

/* 极简站点序列：每站一行 */
.mod-min-stops {
  padding: 4rpx 0;
}
.min-stop-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 14rpx 26rpx;
  position: relative;
  transition: background 0.15s ease;
}
/* 首末站轻微提亮，与中间站拉开层次 */
.min-stop-row.min-stop-first,
.min-stop-row.min-stop-last {
  background: rgba(255, 255, 255, 0.03);
}
/* 桌面端悬停反馈：放在首末站规则之后，保证也能覆盖到首末站行 */
.min-stop-row:hover {
  background: rgba(255, 255, 255, 0.05);
}
.min-stop-row:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 58rpx;
  right: 26rpx;
  bottom: 0;
  height: 1rpx;
  background: rgba(255, 255, 255, 0.06);
}
.min-stop-dot {
  width: 20rpx;
  height: 20rpx;
  border-radius: 50%;
  border: 3rpx solid rgba(255, 255, 255, 0.45);
  background: transparent;
  flex-shrink: 0;
  position: relative;
}
.min-stop-dot::after {
  content: '';
  position: absolute;
  left: 7rpx;
  top: 20rpx;
  bottom: -22rpx;
  width: 3rpx;
  background: rgba(255, 255, 255, 0.15);
}
.min-stop-row:last-child .min-stop-dot::after {
  display: none;
}
.min-dot-first {
  border-color: #4ade80;
  background: rgba(74, 222, 128, 0.2);
}
.min-dot-last {
  border-color: #fbbf24;
  background: rgba(251, 191, 36, 0.2);
}
.min-stop-content {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 10rpx;
}
.min-stop-name {
  font-size: 27rpx;
  color: #fff;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 纵向站点名后的地铁换乘标识：M 徽章 + 线路号，紫色避开上/下行方向色 */
.min-metro-tag {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  font-size: 18rpx;
  color: #c4b5fd;
  background: rgba(var(--ac-rgb), 0.16);
  border: 2rpx solid rgba(var(--ac-rgb), 0.3);
  border-radius: 14rpx;
  padding: 2rpx 8rpx;
  white-space: nowrap;
}
/* 地铁标识：紫色圆角方块里的白色 M，不依赖 emoji、跨设备一致，与公交车辆图标区分 */
.min-metro-m {
  flex: 0 0 auto;
  width: 24rpx;
  height: 24rpx;
  line-height: 24rpx;
  text-align: center;
  border-radius: 20rpx;
  background: #7c3aed;
  color: #fff;
  font-size: 15rpx;
  font-weight: 800;
  margin-right: 6rpx;
}
/* 序号靠内容区右端对齐，长站名也不会把它挤得忽左忽右 */
.min-stop-no {
  margin-left: auto;
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.42);
  flex-shrink: 0;
}
.min-buses {
  display: flex;
  gap: 6rpx;
  flex-shrink: 0;
  align-items: center;
}
.min-bus-chip {
  font-size: 22rpx;
  color: #67e8f9;
  background: rgba(103, 232, 249, 0.12);
  padding: 2rpx 10rpx;
  border-radius: 14rpx;
  white-space: nowrap;
  max-width: 120rpx;
  overflow: hidden;
  text-overflow: ellipsis;
}
.min-bus-more {
  font-size: 18rpx;
  color: rgba(103, 232, 249, 0.6);
}

/* ── 手机端抽屉里的紧凑排版 ──
   标题 / 概览 / 工具栏统一收紧，竖版模式把「方向 + 刷新」放同一行、
   复制按钮独占下一行，消掉原先刷新胶囊孤零零占一整行的空白。 */
/* #ifdef H5 */
@media (max-width: 720px) {
  .stops.plain .mod-row { padding: 14rpx 20rpx; }
  .stops.plain .mod-div { margin: 0 20rpx; }
  .head-row { padding: 16rpx 20rpx 14rpx; }
  .ops-row { gap: 8rpx; }
  .ops-item { padding: 6rpx 0; }
  .dir-row { gap: 10rpx; }
  .mod-min-head { padding: 18rpx 20rpx 14rpx; gap: 12rpx; }
  .min-tools {
    display: grid;
    grid-template-columns: auto auto 1fr;
    align-items: center;
    gap: 10rpx 12rpx;
    padding-top: 14rpx;
  }
  .min-dir-seg { grid-column: 1; grid-row: 1; }
  .min-orgs { grid-column: 2; grid-row: 1; }
  .min-refresh { grid-column: 3; grid-row: 1; justify-self: end; }
  .min-copy-group { grid-column: 1 / -1; grid-row: 2; }
  .min-stop { padding: 14rpx 20rpx; }
}
/* #endif */



/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .st-foreign { font-size: 30rpx !important; }
  .hd-route { font-size: 36rpx !important; }
  .hd-tag { font-size: 28rpx !important; }
  .org-no { font-size: 33rpx !important; }
  .org-name { font-size: 27rpx !important; }
  .ops-label { font-size: 27rpx !important; }
  .seg-tab { font-size: 33rpx !important; }
  .lt-count { font-size: 30rpx !important; }
  .rp-ico { font-size: 38rpx !important; }
  .rp-txt { font-size: 33rpx !important; }
  .rp-caret { font-size: 27rpx !important; }
  .rm-label { font-size: 33rpx !important; }
  .rm-tip { font-size: 28rpx !important; }
  .rm-check { font-size: 31rpx !important; }
  .bt-dir { font-size: 29rpx !important; }
  .bt-no { font-size: 33rpx !important; }
  .bt-org { font-size: 28rpx !important; }
  .bt-row { font-size: 30rpx !important; }
  .bt-coord { font-size: 28rpx !important; }
  .dot-no { font-size: 27rpx !important; }
  .dot .dot-end { font-size: 29rpx !important; }
  .nb { font-size: 27rpx !important; }
  .node-name { font-size: 33rpx !important; }
  .ttag { font-size: 27rpx !important; }
  .ttag-m { font-size: 24rpx !important; }
  .b-org { font-size: 35rpx !important; }
  .b-model { font-size: 28rpx !important; }
  .b-meta { font-size: 31rpx !important; }
  .b-state { font-size: 26rpx !important; }
  .empty-text { font-size: 38rpx !important; }
  .min-dir-label { font-size: 31rpx !important; }
  .min-head-route { font-size: 35rpx !important; }
  .min-terminal-tag { font-size: 27rpx !important; }
  .min-arrow { font-size: 33rpx !important; }
  .min-time-tag, .min-price-tag { font-size: 29rpx !important; }
  .min-dir-btn { font-size: 32rpx !important; }
  .min-copy-group .copy-pill .cp-main { font-size: 31rpx !important; }
  .min-copy-group .copy-pill .cp-ico { font-size: 29rpx !important; }
  .min-copy-group .copy-pill .cp-mode-txt { font-size: 28rpx !important; }
  .min-stop-name { font-size: 36rpx !important; }
  .min-metro-tag { font-size: 27rpx !important; }
  .min-metro-m { font-size: 24rpx !important; }
  .min-stop-no { font-size: 29rpx !important; }
  .min-bus-chip { font-size: 31rpx !important; }
  .min-bus-more { font-size: 27rpx !important; }
  .min-orgs .org-no { font-size: 33rpx !important; }
  .min-orgs .org-name { font-size: 27rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
