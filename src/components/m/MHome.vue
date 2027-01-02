<template>
  <view class="boundless-m-home">
    <!-- 全屏地图画布（线路走向 / 全市分布共用） -->
    <MMap
      ref="map"
      :stops-by-dir="stopsByDir"
      :route-by-dir="routeByDir"
      :buses-by-dir="busesByDir"
      :direction="direction"
      :is-loop="isLoop"
      :city-on="cityOn"
      :city-buses="cityShown"
      :city-net-bbox="cityNetBBox"
      :selected-bus="selectedBus"
      :base-map="baseMap"
      :show-labels="showLabels"
      :city-tag-mode="cityTagMode"
      :city-net="cityNetShown"
      :fit-key="fitKey"
      :empty-text="mapEmptyText"
      @bus-tap="onPickBus"
      @stop-tap="onMapStopTap"
      @city-tap="onCityBusTap"
    />

    <!-- 顶部悬浮：返回 + 搜索入口 + 模式切换 -->
    <view class="boundless-mh-top">
      <view class="boundless-mh-back" v-if="isRoot" data-tip="功能菜单" @click="openMenu">
        <MIcon name="list" :size="22" />
      </view>
      <view class="boundless-mh-back" v-else data-tip="返回上一页" @click="$emit('back')">
        <MIcon name="back" :size="22" />
      </view>
      <view class="boundless-mh-search" data-tip="搜索线路号" @click="$emit('open-search')">
        <MIcon name="search" :size="18" />
        <text class="boundless-mh-search-txt">{{ searchHint }}</text>
      </view>
      <view class="boundless-mh-mode" :class="{ 'boundless-on': cityOn }" data-tip="切换线路 / 全市视图" @click="toggleMode">
        <MIcon :name="cityOn ? 'map' : 'city'" :size="18" />
        <text>{{ cityOn ? '线路' : '全市' }}</text>
      </view>
    </view>

    <!-- 左上角开关：底图 / 标签（从右侧工具列挪出，避免和底部抽屉抢位置） -->
    <view class="boundless-mh-chips">
      <view class="boundless-mh-chip" :class="{ 'boundless-on': baseMap }" data-tip="底图开关" @click="toggleBaseMap">
        <MIcon name="map" :size="16" />
        <text class="boundless-mh-chip-t">底图</text>
      </view>
      <view class="boundless-mh-chip" :class="{ 'boundless-on': showLabels }" data-tip="显示站名与车标签" @click="showLabels = !showLabels">
        <text class="boundless-mh-chip-t">名</text>
        <text class="boundless-mh-chip-t">标签</text>
      </view>
    </view>

    <!-- 右侧悬浮工具列（44px 触控）：缩放 / 全览 / 全屏，仅线路模式；刷新已并入底部抽屉头 -->
    <view class="boundless-mh-tools">
      <template v-if="!cityOn">
        <view class="boundless-mh-tool" data-tip="放大" @click="mapZoom(0.6)"><MIcon name="plus" :size="20" /></view>
        <view class="boundless-mh-tool" data-tip="缩小" @click="mapZoom(-0.6)"><MIcon name="minus" :size="20" /></view>
        <view class="boundless-mh-tool" data-tip="全览线路" @click="mapReset"><MIcon name="fit" :size="20" /></view>
        <view class="boundless-mh-tool" :class="{ 'boundless-on': isFullscreen }" data-tip="全屏 / 退出全屏" @click="toggleFullscreen"><text class="boundless-mh-tool-txt">{{ isFullscreen ? '退' : '全' }}</text></view>
      </template>
    </view>

    <!-- 未选线路时的引导卡（线路模式） -->
    <view class="boundless-mh-hint" v-if="!hasLine && !cityOn">
      <view class="boundless-mh-hint-ico"><MIcon name="search" :size="26" /></view>
      <view class="boundless-mh-hint-main">
        <view class="boundless-mh-hint-title">查一条公交线路</view>
        <view class="boundless-mh-hint-sub">搜索线路号，查看站点、实时车辆与走向</view>
      </view>
      <view class="boundless-m-btn boundless-m-btn--primary boundless-m-btn--sm" @click="$emit('open-search')">搜索</view>
    </view>

    <!-- 线路信息抽屉 -->
    <MSheet
      v-if="hasLine && !cityOn"
      :expanded="sheetExpanded"
      :hidden="sheetHidden"
      :peek="156"
      :expanded-top="64"
      @update:expanded="onSheetExpanded"
      @update:hidden="onSheetHidden"
    >
      <MLinePanel
        :line="line"
        :direction="direction"
        :is-loop="isLoop"
        :stops-by-dir="stopsByDir"
        :route-by-dir="routeByDir"
        :base-by-dir="baseByDir"
        :buses-by-dir="busesByDir"
        :loading="loading"
        :stops-loading="stopsLoading"
        :expanded="sheetExpanded"
        :plans="plans"
        :plan-loading="planLoading"
        :plan-unsupported="planUnsupported"
        @set-dir="setDir"
        @refresh="refreshNow"
        @pick-bus="onPickBus"
        @pick-stop="onPickStop"
        @export="exportBuses"
        @toggle="sheetExpanded = !sheetExpanded"
        @hide="sheetHidden = true"
      />
    </MSheet>

    <!-- 抽屉隐藏后的复原入口：底部悬浮胶囊 -->
    <view class="boundless-mh-reopen" v-if="hasLine && !cityOn && sheetHidden" @click="sheetHidden = false">
      <text class="boundless-m-badge" :class="detailBadgeCls">{{ detailLineName }}</text>
      <text class="boundless-mh-reopen-txt">{{ dirLabel }} · {{ stopsByDir[isLoop ? 0 : direction].length }} 站 · {{ onlineCount }} 辆</text>
      <MIcon name="chevron" :size="16" />
    </view>

    <!-- 全市模式：底部统计卡 + 查车筛选 -->
    <view class="boundless-mh-city" v-if="cityOn">
      <view class="boundless-mh-city-search">
        <MIcon name="search" :size="16" />
        <input
          class="boundless-mh-city-input"
          v-model="cityQuery"
          placeholder="查车：线路号 或 自编号尾号"
          placeholder-class="boundless-mh-city-ph"
        />
        <text class="boundless-mh-city-clear" v-if="cityQuery" @click="cityQuery = ''">✕</text>
      </view>
      <view class="boundless-mh-city-hit" v-if="cityQuery">
        已筛选 {{ cityShown.length }} 辆（共 {{ cityBuses.length }} 辆）
      </view>
      <!-- 图层开关：线网档位 + 自编号标签档位（对齐 PC 端线网/标签切换） -->
      <view class="boundless-mh-city-opts">
        <view class="boundless-mh-city-optg">
          <text class="boundless-mh-city-optl">线网</text>
          <view class="boundless-mh-city-chip" :class="{ 'boundless-on': cityNetMode === 'off' }" @click="cityNetMode = 'off'">关</view>
          <view class="boundless-mh-city-chip" :class="{ 'boundless-on': cityNetMode === 'lite' }" @click="cityNetMode = 'lite'">精简</view>
          <view class="boundless-mh-city-chip" :class="{ 'boundless-on': cityNetMode === 'full' }" @click="cityNetMode = 'full'">全部</view>
        </view>
        <view class="boundless-mh-city-optg">
          <text class="boundless-mh-city-optl">标签</text>
          <view class="boundless-mh-city-chip" :class="{ 'boundless-on': cityTagMode === 0 }" @click="cityTagMode = 0">关</view>
          <view class="boundless-mh-city-chip" :class="{ 'boundless-on': cityTagMode === 1 }" @click="cityTagMode = 1">编号</view>
          <view class="boundless-mh-city-chip" :class="{ 'boundless-on': cityTagMode === 2 }" @click="cityTagMode = 2">编号+线路</view>
        </view>
      </view>
      <view class="boundless-mh-city-stats">
        <view class="boundless-mh-city-stat">
          <text class="boundless-mh-city-num">{{ cityStat.count }}</text>
          <text class="boundless-mh-city-lab">辆在运</text>
        </view>
        <view class="boundless-mh-city-stat">
          <text class="boundless-mh-city-num">{{ cityStat.lines }}</text>
          <text class="boundless-mh-city-lab">条线路</text>
        </view>
        <view class="boundless-mh-city-stat">
          <text class="boundless-mh-city-num">{{ cityStat.avg }}</text>
          <text class="boundless-mh-city-lab">均速 km/h</text>
        </view>
      </view>
      <view class="boundless-mh-city-meta">{{ cityStamp }}</view>
      <view class="boundless-mh-city-btns">
        <view class="boundless-m-btn boundless-m-btn--primary boundless-mh-city-btn" @click="$emit('open-data')">
          <MIcon name="list" :size="18" />
          <text>数据中心</text>
        </view>
        <view class="boundless-m-btn boundless-mh-city-btn" :class="{ 'boundless-is-disabled': cityBusy }" @click="refreshCity">
          <MIcon name="refresh" :size="18" />
          <text>{{ cityScanning ? (cityProgress ? '扫描 ' + cityProgress + '%' : '扫描中…') : (cityBusy ? '加载中…' : '刷新快照') }}</text>
        </view>
      </view>
    </view>

    <!-- 功能菜单：聚合原卡片首页的常用线路与功能入口 -->
    <view class="boundless-mh-menu-mask" v-if="menuOpen" @click="menuOpen = false"></view>
    <view class="boundless-mh-menu" v-if="menuOpen">
      <view class="boundless-mh-menu-grab"></view>
      <view class="boundless-mh-menu-head">
        <text class="boundless-mh-menu-title">功能</text>
        <view class="boundless-mh-menu-close" @click="menuOpen = false"><MIcon name="close" :size="18" /></view>
      </view>
      <block v-if="favs.length">
        <view class="boundless-mh-menu-sec">常用线路</view>
        <view class="boundless-mh-menu-favs">
          <view class="boundless-mh-menu-fav" v-for="f in favs" :key="f.no" @click="pickFav(f)">
            <text class="boundless-mh-menu-fav-no">{{ f.no }}</text>
            <text class="boundless-mh-menu-fav-route">{{ (f.start || '起点未知') + ' → ' + (f.end || '终点未知') }}</text>
          </view>
        </view>
      </block>
      <view class="boundless-mh-menu-grid">
        <view class="boundless-mh-menu-item" @click="openPage('lib')">
          <view class="boundless-mh-menu-ico"><MIcon name="list" :size="20" /></view>
          <text class="boundless-mh-menu-name">线路库</text>
          <text class="boundless-mh-menu-sub">全量线路检索</text>
        </view>
        <view class="boundless-mh-menu-item" @click="openPage('fav')">
          <view class="boundless-mh-menu-ico"><MIcon name="star" :size="20" /></view>
          <text class="boundless-mh-menu-name">收藏夹</text>
          <text class="boundless-mh-menu-sub">最多 10 条</text>
        </view>
        <view class="boundless-mh-menu-item" @click="openPage('data')">
          <view class="boundless-mh-menu-ico"><MIcon name="city" :size="20" /></view>
          <text class="boundless-mh-menu-name">数据中心</text>
          <text class="boundless-mh-menu-sub">车速榜 · 营运明细</text>
        </view>
        <view class="boundless-mh-menu-item" @click="openPage('me')">
          <view class="boundless-mh-menu-ico"><MIcon name="settings" :size="20" /></view>
          <text class="boundless-mh-menu-name">我的</text>
          <text class="boundless-mh-menu-sub">账号 · 偏好设置</text>
        </view>
      </view>
    </view>

    <!-- 车辆 / 站点 / 全市车辆详情面板 -->
    <view class="boundless-mh-detail-mask" v-if="selectedBus || selectedStop" @click="closeDetail"></view>
    <view class="boundless-mh-detail" v-if="selectedBus">
      <view class="boundless-mh-grab"></view>
      <view class="boundless-mh-detail-head">
        <text class="boundless-m-badge" :class="detailBadgeCls">{{ detailLineName }}</text>
        <text class="boundless-mh-detail-dir">{{ detailDirLabel }}</text>
        <view class="boundless-mh-detail-close" data-tip="关闭详情" @click="closeDetail"><MIcon name="close" :size="20" /></view>
      </view>

      <view class="boundless-mh-bus-hero">
        <view class="boundless-mh-bus-id">
          <text class="boundless-mh-bus-no">{{ detailBusNo }}</text>
          <text class="boundless-mh-bus-model">{{ detailBusModel }}</text>
        </view>
        <view class="boundless-mh-bus-metric">
          <text class="boundless-mh-bus-speed">{{ busSpeed }}</text>
          <text class="boundless-mh-bus-unit">km/h</text>
        </view>
        <text class="boundless-mh-bus-state" :class="{ 'boundless-at': busAtStop }">{{ detailStateText }}</text>
      </view>

      <!-- 遥测主带：车速分档数字 + 速度刻度尺 + 呼吸状态灯（与 PC 端车辆详情同款） -->
      <view class="boundless-mh-tm">
        <view class="boundless-mh-tm-top">
          <view class="boundless-mh-tm-speed" :style="{ color: busBand.color }">
            <text class="boundless-mh-tm-num">{{ busSpeed }}</text>
            <text class="boundless-mh-tm-unit">km/h</text>
          </view>
          <text class="boundless-mh-tm-band" :style="{ color: busBand.color, borderColor: busBand.color }">{{ busBand.label }} km/h</text>
          <view class="boundless-mh-tm-live" :class="{ 'boundless-at': busAtStop }"></view>
        </view>
        <view class="boundless-mh-tm-gauge">
          <view class="boundless-mh-tm-track"></view>
          <view class="boundless-mh-tm-fill" :style="{ width: busSpeedPct + '%', background: busBand.color }"></view>
          <view class="boundless-mh-tm-needle" :style="{ left: busSpeedPct + '%', background: busBand.color }"></view>
        </view>
        <view class="boundless-mh-tm-scale">
          <text>0</text>
          <text>20</text>
          <text>40</text>
          <text>60+</text>
        </view>
      </view>

      <view class="boundless-mh-rows">
        <view class="boundless-mh-row">
          <text class="boundless-mh-row-k">所在站点</text>
          <text class="boundless-mh-row-v">{{ detailStopName }}</text>
        </view>
        <view class="boundless-mh-row">
          <text class="boundless-mh-row-k">GPS 时间</text>
          <text class="boundless-mh-row-v">{{ detailGpsTime }}</text>
        </view>
        <view class="boundless-mh-row">
          <text class="boundless-mh-row-k">经纬度</text>
          <text class="boundless-mh-row-v boundless-mh-mono">{{ detailCoord }}</text>
        </view>
      </view>

      <view class="boundless-mh-detail-btns">
        <view class="boundless-m-btn boundless-m-btn--block" @click="focusSelectedBus">
          <MIcon name="locate" :size="18" />
          <text>在地图上定位</text>
        </view>
        <view class="boundless-m-btn boundless-m-btn--primary boundless-m-btn--block" v-if="cityOn && (selectedBus.no || selectedBus.lineName)" @click="openSelectedLine">
          <MIcon name="arrow" :size="18" />
          <text>打开 {{ selectedBus.no || selectedBus.lineName }} 路</text>
        </view>
      </view>
    </view>

    <view class="boundless-mh-detail" v-if="selectedStop">
      <view class="boundless-mh-grab"></view>
      <view class="boundless-mh-detail-head">
        <text class="boundless-m-badge boundless-m-badge--plain">{{ dirLabel }}</text>
        <text class="boundless-mh-detail-stopname">{{ selectedStop.stop.stopName }}</text>
        <view class="boundless-mh-detail-close" @click="closeDetail"><MIcon name="close" :size="20" /></view>
      </view>
      <view class="boundless-mh-stop-sub">第 {{ selectedStop.idx + 1 }} 站 / 共 {{ selectedStop.total }} 站</view>

      <!-- 地铁换乘 -->
      <view class="boundless-mh-sec" v-if="selectedStop.transfers.length">
        <text class="boundless-mh-sec-t">地铁换乘</text>
        <view class="boundless-mh-stop-tags">
          <text class="boundless-mh-stop-metro" v-for="t in selectedStop.transfers" :key="t.subwayLineNo">M {{ t.subwayLineNo }}号线</text>
        </view>
      </view>

      <!-- 公交换乘：全市线网里匹配途经本站的其它线路 -->
      <view class="boundless-mh-sec">
        <view class="boundless-mh-sec-head">
          <text class="boundless-mh-sec-t">换乘公交</text>
          <text class="boundless-mh-sec-c">{{ stopLinesBusy ? '匹配中…' : stopLines.length + ' 条线路' }}</text>
        </view>
        <view class="boundless-mh-stop-empty" v-if="stopLinesBusy">正在全市线网中匹配途经本站的线路…</view>
        <view class="boundless-mh-stop-empty" v-else-if="!stopLines.length">未找到其它途经本站的线路</view>
        <view class="boundless-mh-lines" v-else>
          <view
            class="boundless-mh-line"
            :class="{ 'boundless-cur': l.cur }"
            v-for="l in stopLines"
            :key="l.no"
            @click="openStopLine(l)"
          >
            <view class="boundless-mh-line-top">
              <text class="boundless-mh-line-no">{{ l.no }}{{ /路$/.test(l.no) ? '' : '路' }}</text>
              <view class="boundless-org-tag" v-if="l.orgTag" :class="{ 'boundless-foreign': l.orgTag.isForeign }">
                <image v-if="l.orgTag.logo" class="boundless-org-logo" :src="l.orgTag.logo" mode="aspectFit" />
                <text v-else class="boundless-org-no">{{ l.orgTag.no }}</text>
                <text class="boundless-org-name">{{ l.orgTag.short }}</text>
              </view>
            </view>
            <text class="boundless-mh-line-route">{{ l.start || '—' }} ⇌ {{ l.end || '—' }}</text>
          </view>
        </view>
      </view>

      <view class="boundless-mh-detail-btns boundless-mh-stop-btns">
        <view class="boundless-m-btn" :class="{ 'boundless-is-disabled': selectedStop.idx <= 0 }" @click="stepStop(-1)">上一站</view>
        <view class="boundless-m-btn" :class="{ 'boundless-is-disabled': selectedStop.idx >= selectedStop.total - 1 }" @click="stepStop(1)">下一站</view>
      </view>
    </view>
  </view>
</template>

<script>
import MMap from './MMap.vue'
import MSheet from './MSheet.vue'
import MLinePanel from './MLinePanel.vue'
import MIcon from './MIcon.vue'
import { loadLineStops, fetchLiveVehicles, isForeignLine, loadMobileCityNet, fetchStopTransferLines } from '../../utils/mobile/index.ts'


import { markRaw } from 'vue'
import { boundlessFetch } from '../../utils/api.ts'
import { isLoopLine, findLine } from '../../utils/lineIndex.ts'
import { getRefreshSec, onRefreshSecChange } from '../../utils/settings.ts'
import { formatBusNo, getBusModel, getBrand } from '../../utils/busNumber.ts'
import { distance } from '../../utils/geo.ts'
import { loadServerSnapshot, loadLastSnapshot, saveSnapshot, sweepCity, refreshOrgIds, snapshotAge, SPEED_BANDS, speedBandOf } from '../../utils/cityBus.ts'
import { copyTable } from '../../utils/clipboard.ts'
import { buildLineCode } from '../../config.js'
import { getFavorites, onFavoritesChange, toPick } from '../../utils/favorites.ts'

export default {
  name: 'MHome',
  components: { MMap, MSheet, MLinePanel, MIcon },
  // 当前选中线路（由 MobileApp 持有）
  props: {
    line: {
      type: Object,
      default: () => ({ lineCode: '', lineNo: '', lineName: '', direction: 0 }),
    },
    // 是否栈底首页：是则左上角显示功能菜单按钮，而不是返回键
    isRoot: { type: Boolean, default: true },
  },
  emits: ['pick-line', 'open-search', 'open-data', 'pick-city-line', 'back', 'open-lib', 'open-fav', 'open-me'],
  // 数据状态：站点 / 走向 / 车辆 / 时刻表 / 全市快照 / 抽屉与详情
  data() {
    return {
      mode: 'line',
      direction: 0,
      stopsByDir: { 0: [], 1: [] },
      routeByDir: { 0: [], 1: [] },
      baseByDir: { 0: null, 1: null },
      busesByDir: { 0: [], 1: [] },
      loading: false,
      stopsLoading: false,
      sheetExpanded: false,
      plansByDir: { 0: [], 1: [] },
      planLoading: false,
      planUnsupported: false,
      selectedBus: null,
      selectedStop: null,
      cityBuses: [],
      // 全市模式查车：按线路号 / 自编号筛选
      cityQuery: '',
      // 全市扫描进行中 / 进度百分比
      cityScanning: false,
      cityProgress: 0,
      // 站名 / 车标签总开关
      showLabels: true,
      // 全屏状态
      isFullscreen: false,
      // 全市线网档位：off / lite / full（对齐 PC 端 cycleCityNetMode）
      cityNetMode: 'lite',
      // 全市自编号标签档位：0 关 / 1 编号 / 2 编号+线路
      cityTagMode: 0,
      cityMeta: null,
      cityBusy: false,
      // 全市线网底图（预投影折线，markRaw 避免深度代理）
      cityNet: [],
      cityNetBBox: null,
      netBusy: false,
      // 高德瓦片底图开关（本机记忆）
      baseMap: true,
      // 站点详情：可换乘公交线路（全市线网匹配）
      stopLines: [],
      stopLinesBusy: false,
      // 线路抽屉是否整体隐藏（滑出屏幕，只留底部复原胶囊）
      sheetHidden: false,
      refreshSec: 0,
      // 功能菜单是否展开（聚合原卡片首页的常用线路与功能入口）
      menuOpen: false,
      // 常用线路（收藏夹）
      favs: [],
    }
  },
  computed: {
    // 是否有选中线路
    hasLine() {
      return !!this.line.lineNo
    },
    // 全市模式
    cityOn() {
      return this.mode === 'city'
    },
    // 是否环形线路
    isLoop() {
      return this.hasLine && isLoopLine(this.line.lineName || this.line.lineNo)
    },
    // 展示用线路名（必要时补「路」）
    displayLineName() {
      const n = String(this.line.lineName || this.line.lineNo || '').trim()
      if (!n) return ''
      return /(内环|外环|内线|外线|路)$/.test(n) ? n : n + '路'
    },
    // 搜索胶囊提示文案
    searchHint() {
      if (this.hasLine && !this.cityOn) return this.displayLineName + ' · ' + this.dirLabel
      return '搜索线路号，如 337 / 电1'
    },
    // 地图空态提示
    mapEmptyText() {
      if (this.cityOn) {
        if (this.cityBusy) return '正在加载全市车辆快照…'
        return this.cityBuses.length ? '' : '暂时没有全市车辆快照，点右下角“刷新快照”重试'
      }
      if (!this.hasLine) return ''
      if (this.stopsLoading) return '正在加载线路走向…'
      const total = (this.stopsByDir[0] || []).length + (this.stopsByDir[1] || []).length
      return total ? '' : '未查询到「' + this.line.lineName + '」路的走向数据'
    },
    // 取景触发键：换线路 / 换方向 / 换模式时重新自适应
    fitKey() {
      return (this.cityOn ? 'city' : 'line') + '|' + this.line.lineCode + '|' + this.direction
    },
    // 按线网档位决定实际绘制的线网折线：关 → 空，精简 → 只取前 180 条主干，全部 → 全量
    cityNetShown() {
      const arr = this.cityNet || []
      if (this.cityNetMode === 'off') return []
      if (this.cityNetMode === 'full') return arr
      return arr.slice(0, 180)
    },
    // 全市模式筛选后的车辆（线路号或自编号包含关键字）
    cityShown() {
      const q = String(this.cityQuery || '').trim()
      if (!q) return this.cityBuses
      return this.cityBuses.filter((b) => {
        const no = String(b.no || b.lineName || '')
        const id = String(b.orgId || '') + ' ' + String(b.busNo || '')
        return no.indexOf(q) >= 0 || id.indexOf(q) >= 0
      })
    },
    // 当前方向在线车辆数（环形合并双向）
    onlineCount() {
      if (this.isLoop) return (this.busesByDir[0] || []).length + (this.busesByDir[1] || []).length
      return (this.busesByDir[this.direction] || []).length
    },
    // 当前方向文案
    dirLabel() {
      if (this.isLoop) return '环形'
      return this.direction === 1 ? '下行' : '上行'
    },
    // 当前方向的时刻表
    plans() {
      return this.plansByDir[this.isLoop ? 0 : this.direction] || []
    },
    // 全市统计
    cityStat() {
      const list = this.cityShown || []
      const lines = new Set()
      let sum = 0
      let n = 0
      for (const b of list) {
        if (b.no) lines.add(String(b.no))
        const sp = Number(b.speed != null ? b.speed : b.gpsSpeed)
        if (isFinite(sp)) { sum += sp; n++ }
      }
      return {
        count: list.length,
        lines: lines.size,
        avg: n ? (sum / n).toFixed(1) : '—',
      }
    },
    // 全市快照时间文案
    cityStamp() {
      const at = this.cityMeta && this.cityMeta.at
      if (!at) return this.cityBuses.length ? '本地缓存快照' : '暂无快照'
      const d = new Date(at)
      if (isNaN(d.getTime())) return '快照时间未知'
      const pad = (x) => String(x).padStart(2, '0')
      return `快照 ${pad(d.getHours())}:${pad(d.getMinutes())} · 点车点看详情`
    },
    // 详情：线路名
    detailLineName() {
      if (!this.selectedBus) return ''
      if (this.cityOn) return (this.selectedBus.no || this.selectedBus.lineName || '线路') + ' 路'
      return this.displayLineName
    },
    // 详情：方向徽标样式
    detailBadgeCls() {
      if (this.isLoop) return 'boundless-m-badge--loop'
      return this.selectedBus && this.selectedBus.dir === 1 ? 'boundless-m-badge--down' : ''
    },
    // 详情：方向文案
    detailDirLabel() {
      if (this.isLoop) return '环形'
      if (this.cityOn) return this.selectedBus && this.selectedBus.dir === 1 ? '下行' : '上行'
      return this.dirLabel
    },
    // 详情：自编号
    detailBusNo() {
      if (!this.selectedBus) return ''
      const b = this.selectedBus
      return formatBusNo(b.orgId) || b.orgId || b.busNo || '编号还原中'
    },
    // 详情：车型
    detailBusModel() {
      if (!this.selectedBus) return ''
      const model = getBusModel(this.selectedBus.orgId)
      return model ? getBrand(model) + ' | ' + model : '车型未知'
    },
    // 详情：到站状态文案
    detailStateText() {
      const b = this.selectedBus
      if (!b) return ''
      return String(b.arrived) === '1' ? '在站' : '行驶'
    },
    // 详情：所在站点
    detailStopName() {
      const b = this.selectedBus
      if (!b) return ''
      const d = b.dir != null ? b.dir : this.direction
      if (b.stopName) return b.stopName
      const st = this.nearestStop(b, d)
      return st ? st.stopName : '未知站点'
    },
    // 详情：GPS 时间
    detailGpsTime() {
      const b = this.selectedBus
      if (!b) return '--'
      return b.time || b.gpsTime || '--'
    },
    // 详情：当前车速（数字）
    busSpeed() {
      const b = this.selectedBus
      if (!b) return '—'
      const v = b.gpsSpeed != null ? b.gpsSpeed : b.speed
      return v == null ? '—' : String(v)
    },
    // 详情：车速数值（无数据按 0 处理）
    busSpeedNum() {
      const b = this.selectedBus
      if (!b) return 0
      const v = Number(b.gpsSpeed != null ? b.gpsSpeed : b.speed)
      return isFinite(v) ? Math.max(0, v) : 0
    },
    // 详情：刻度尺指针位置（0~60 km/h 映射到 0~100%）
    busSpeedPct() {
      return Math.max(0, Math.min(100, (this.busSpeedNum / 60) * 100))
    },
    // 详情：车速分档（与 PC 端 / 地图配色同源）
    busBand() {
      return SPEED_BANDS[speedBandOf(this.busSpeedNum)] || { label: '—', color: '#94A3B8' }
    },
    // 详情：是否在站
    busAtStop() {
      const b = this.selectedBus
      return !!b && String(b.arrived) === '1'
    },
    // 详情：坐标
    detailCoord() {
      const b = this.selectedBus
      if (!b) return '--'
      return b.lat != null && b.lng != null ? `${Number(b.lat).toFixed(5)}, ${Number(b.lng).toFixed(5)}` : '--'
    },
  },
  watch: {
    // 换线路：重置并加载站点 / 实时车辆 / 时刻表
    'line.lineCode'() {
      this.onLineChange()
    },
    // 外部线路方向变化时同步到本地
    'line.direction'(v) {
      const d = Number(v || 0)
      if (d !== this.direction) this.direction = d
    },
  },
  // 挂载：初始化线路、刷新设置与自动刷新定时器
  mounted() {
    try {
      const saved = uni.getStorageSync('m_basemap')
      if (saved === '0' || saved === 0) this.baseMap = false
    } catch (e) { /* 存储不可用则默认开 */ }
    this.direction = Number(this.line.direction || 0)
    this.refreshSec = getRefreshSec()
    this._offRefresh = onRefreshSecChange((sec) => {
      this.refreshSec = sec
      this.restartTimer()
    })
    if (this.hasLine) {
      this.loadStops()
      this.loadLive()
      this.loadPlan()
    }
    this.restartTimer()
    try { this.favs = getFavorites() } catch (e) { this.favs = [] }
    this._offFavs = onFavoritesChange((list) => { this.favs = list || [] })
  },
  // 卸载：退订刷新设置并清理定时器
  beforeUnmount() {
    if (this._offRefresh) { this._offRefresh(); this._offRefresh = null }
    if (this._offFavs) { this._offFavs(); this._offFavs = null }
    this.stopTimer()
  },
  methods: {
    // 打开功能菜单并刷新常用线路
    openMenu() {
      try { this.favs = getFavorites() } catch (e) { this.favs = [] }
      this.menuOpen = true
    },
    // 功能菜单入口：按名称把页面切换请求上抛给 MobileApp
    openPage(name) {
      this.menuOpen = false
      if (name === 'lib') this.$emit('open-lib')
      else if (name === 'fav') this.$emit('open-fav')
      else if (name === 'data') this.$emit('open-data')
      else if (name === 'me') this.$emit('open-me')
    },
    // 功能菜单里的常用线路：转成选线对象后上抛
    pickFav(f) {
      this.menuOpen = false
      try { this.$emit('pick-line', toPick(f)) } catch (e) { /* 收藏项脏数据忽略 */ }
    },
    // 底图开关（本机记忆）
    toggleBaseMap() {
      this.baseMap = !this.baseMap
      try { uni.setStorageSync('m_basemap', this.baseMap ? '1' : '0') } catch (e) { /* 忽略 */ }
    },
    // 换线路：清空旧状态后按新线路加载三份数据
    onLineChange() {
      this.sheetHidden = false
      this.selectedBus = null
      this.selectedStop = null
      this.stopsByDir = { 0: [], 1: [] }
      this.routeByDir = { 0: [], 1: [] }
      this.baseByDir = { 0: null, 1: null }
      this.busesByDir = { 0: [], 1: [] }
      this.plansByDir = { 0: [], 1: [] }
      this.planUnsupported = false
      if (!this.hasLine) return
      this.mode = 'line'
      this.direction = Number(this.line.direction || 0)
      this.sheetExpanded = false
      this.loadStops()
      this.loadLive()
      this.loadPlan()
      this.restartTimer()
    },
    // 加载双方向站点与走向几何
    async loadStops() {
      const no = this.line.lineNo
      this.stopsLoading = true
      try {
        const res = await loadLineStops(no)
        if (no !== this.line.lineNo) return
        this.stopsByDir = res.stopsByDir
        this.routeByDir = res.routeByDir
        this.baseByDir = res.baseByDir
      } catch (e) {
        this.stopsByDir = { 0: [], 1: [] }
      } finally {
        if (no === this.line.lineNo) this.stopsLoading = false
      }
    },
    // 加载实时车辆（silent = 自动刷新，不抖动界面）
    async loadLive(silent) {
      if (!this.hasLine) return
      const no = this.line.lineNo
      this.loading = true
      try {
        const buses = await fetchLiveVehicles(no, this.line.lineName)
        if (no !== this.line.lineNo) return
        this.busesByDir = buses
      } catch (e) {
        if (!silent) this.busesByDir = { 0: [], 1: [] }
      } finally {
        if (no === this.line.lineNo) this.loading = false
      }
    },
    // 加载双方向计划发车时刻（仅集团线路）
    async loadPlan() {
      const no = this.line.lineNo
      const foreign = isForeignLine(no, this.line.lineName)
      this.planUnsupported = foreign
      if (foreign || !no) {
        this.plansByDir = { 0: [], 1: [] }
        return
      }
      this.planLoading = true
      try {
        const [a, b] = await Promise.all([0, 1].map(async (d) => {
          try {
            const res = await boundlessFetch('detail-plan-time', { lineId: buildLineCode(no, d) })
            if (!res.ok) return []
            const arr = Array.isArray(res.data) ? res.data : []
            return arr.map((p) => ({ ...p, dir: d, bus: p.orgBusNo || p.orgBusId || '' }))
          } catch (e) {
            return []
          }
        }))
        if (no !== this.line.lineNo) return
        this.plansByDir = { 0: a, 1: b }
      } finally {
        if (no === this.line.lineNo) this.planLoading = false
      }
    },
    // 刷新按钮：实时车辆 + 时刻表
    refreshNow() {
      if (!this.hasLine) return
      this.loadLive()
      this.loadPlan()
    },
    // 切换方向
    setDir(d) {
      if (this.isLoop) return
      this.direction = Number(d) === 1 ? 1 : 0
    },
    // 展开 / 收起抽屉时同步状态
    onSheetExpanded(v) {
      this.sheetExpanded = !!v
    },
    // 抽屉整体隐藏 / 复原
    onSheetHidden(v) {
      this.sheetHidden = !!v
      if (this.sheetHidden) this.sheetExpanded = false
    },
    // 点地图 / 列表上的车辆 → 打开详情
    onPickBus(b) {
      if (!b) return
      this.selectedStop = null
      this.selectedBus = b
    },
    // 点地图站点圆点 → 打开站点详情
    onMapStopTap(stop) {
      const d = stop.dir != null ? stop.dir : this.direction
      const arr = this.stopsByDir[d] || []
      const idx = arr.findIndex((s) => s.stopId === stop.stopId && s.stopName === stop.stopName)
      const i = idx >= 0 ? idx : Number(stop.idx || 0)
      this.onPickStop({ stop: arr[i] || stop, dir: d, idx: i })
    },
    // 列表里点站点 → 构造站点详情（含换乘与总站数）
    onPickStop(payload) {
      if (!payload || !payload.stop) return
      const d = payload.dir != null ? payload.dir : this.direction
      const arr = this.stopsByDir[d] || []
      this.selectedBus = null
      this.selectedStop = {
        dir: d,
        idx: Number(payload.idx || 0),
        total: arr.length,
        stop: payload.stop,
        transfers: Array.isArray(payload.stop.transferInfos) ? payload.stop.transferInfos : [],
      }
      this.loadStopLines()
    },
    // 匹配途经本站的其它公交线路（全市线网坐标 + 80m 精判，与桌面端同口径）
    async loadStopLines() {
      const s = this.selectedStop
      if (!s) {
        this.stopLines = []
        this.stopLinesBusy = false
        return
      }
      const st = s.stop || {}
      const lat = Number(st.latitude != null ? st.latitude : st.lat)
      const lng = Number(st.longitude != null ? st.longitude : st.lng)
      const curNo = String(this.line.lineName || this.line.lineNo || '').trim()
      const token = {}
      this._stopToken = token
      this.stopLines = []
      this.stopLinesBusy = true
      try {
        const list = await fetchStopTransferLines(lat, lng, curNo)
        if (this._stopToken !== token) return
        this.stopLines = list || []
      } catch (e) {
        if (this._stopToken === token) this.stopLines = []
      } finally {
        if (this._stopToken === token) this.stopLinesBusy = false
      }
    },
    // 点换乘线路 → 切到那条线
    openStopLine(l) {
      if (!l || l.cur) return
      this.closeDetail()
      this.$emit('pick-line', {
        lineCode: l.code || buildLineCode(l.no, 0),
        lineName: l.no,
        lineNo: l.no,
        direction: 0,
        startStop: l.start || '',
        endStop: l.end || '',
      })
    },
    // 站点详情：上一站 / 下一站
    stepStop(delta) {
      const s = this.selectedStop
      if (!s) return
      const arr = this.stopsByDir[s.dir] || []
      const i = s.idx + delta
      if (i < 0 || i >= arr.length) return
      this.onPickStop({ stop: arr[i], dir: s.dir, idx: i })
    },
    // 关闭详情面板
    closeDetail() {
      this.selectedBus = null
      this.selectedStop = null
    },
    // 定位选中车辆到地图中心
    focusSelectedBus() {
      const b = this.selectedBus
      if (!b || !this.$refs.map) return
      this.$refs.map.focus(b.lat != null ? b.lat : b.latitude, b.lng != null ? b.lng : b.longitude)
    },
    // 全市车辆详情：打开它所属的线路
    openSelectedLine() {
      const b = this.selectedBus
      if (!b) return
      const no = b.no || b.lineName
      if (!no) return
      this.closeDetail()
      this.mode = 'line'
      this.$emit('pick-city-line', no, Number(b.dir || 0))
    },
    // 在地图上定位（缩放）
    mapZoom(dz) {
      if (this.$refs.map) this.$refs.map.zoomBy(dz)
    },
    // 全屏 / 退出全屏（对齐 PC 端全屏按钮）
    toggleFullscreen() {
      const doc = typeof document !== 'undefined' ? document : null
      if (!doc) return
      const el = doc.documentElement
      const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement
      if (fsEl) {
        const exit = doc.exitFullscreen || doc.webkitExitFullscreen
        if (exit) exit.call(doc)
        this.isFullscreen = false
        return
      }
      const req = el.requestFullscreen || el.webkitRequestFullscreen
      if (req) {
        const p = req.call(el)
        if (p && p.then) p.then(() => { this.isFullscreen = true }).catch(() => {})
        else this.isFullscreen = true
      } else {
        uni.showToast({ title: '当前环境不支持全屏', icon: 'none' })
      }
    },
    // 地图重置视野
    mapReset() {
      if (this.$refs.map) this.$refs.map.reset()
    },
    // 线路模式 ↔ 全市模式
    toggleMode() {
      if (this.cityOn) {
        this.mode = 'line'
        return
      }
      this.mode = 'city'
      this.selectedBus = null
      this.selectedStop = null
      this.loadCity()
      this.loadNet()
    },
    // 加载全市快照：优先服务器快照；但如果本机刚重扫过（source='local'）且还在新鲜期内，直接用本地数据，避免反复重扫 / 覆盖
    async loadCity() {
      this.cityBusy = true
      try {
        const last = loadLastSnapshot()
        if (last && last.buses) this.applyCity(last)
        // 本地重扫结果优先（30 分钟内有效）：直接展示，不再请求服务端、也不自动重扫
        if (last && last.source === 'local' && snapshotAge(last) < 30 * 60 * 1000) {
          return
        }
        try {
          const snap = await Promise.race([
            loadServerSnapshot(),
            new Promise((resolve) => setTimeout(() => resolve(null), 8000)),
          ])
          if (snap) {
            // 服务端快照（下次进入仍会优先本地重扫结果，除非超过新鲜期）
            if (snap.source !== 'local') snap.source = 'server'
            saveSnapshot(snap)
            this.applyCity(snap)
          }
        } catch (e) {
          if (!this.cityBuses.length) uni.showToast({ title: '全市快照加载失败', icon: 'none' })
        }
      } finally {
        this.cityBusy = false
        this.$nextTick(() => {
          if (this.$refs.map && this.cityOn) this.$refs.map.fit()
        })
      }
    },
    // 加载全市线网底图（只加载一次，失败静默降级为只有车点）
    async loadNet() {
      if (this.cityNet.length || this.netBusy) return
      this.netBusy = true
      try {
        const res = await loadMobileCityNet()
        if (res && res.paths && res.paths.length) {
          this.cityNet = markRaw(res.paths)
          if (res.bbox) this.cityNetBBox = markRaw(res.bbox)
        }
      } catch (e) {
        // 线网缺失不影响车点显示
      } finally {
        this.netBusy = false
      }
    },
    // 应用快照到地图与统计
    applyCity(snap) {
      const buses = Array.isArray(snap.buses) ? snap.buses.map((b) => ({ ...b })) : []
      refreshOrgIds(buses)
      this.cityBuses = buses
      this.cityMeta = { at: snap.at, count: snap.count || buses.length }
    },
    // 本机逐方向重扫（强制刷新全市快照）：带进度回调，不因 cityBusy 被拦
    async refreshCity() {
      if (this.cityScanning) return
      this.cityScanning = true
      this.cityBusy = true
      this.cityProgress = 0
      try {
        let snap = null
        try {
          snap = await sweepCity({
            concurrency: 12,
            onProgress: (p) => {
              this.cityProgress = p && p.total ? Math.round((p.done / p.total) * 100) : 0
            },
          })
        } catch (e) { snap = null }
        if (!snap || !snap.count) {
          try { snap = await loadServerSnapshot() } catch (e) { snap = null }
        }
        if (snap) {
          // 本机重扫结果打上 local 标记，后续进入全市模式优先使用它
          snap.source = 'local'
          snap.at = snap.at || Date.now()
          saveSnapshot(snap)
          this.applyCity(snap)
          uni.showToast({ title: `快照已更新：${snap.count || snap.buses.length} 辆`, icon: 'none' })
        } else {
          uni.showToast({ title: '刷新失败，请检查网络', icon: 'none' })
        }
      } finally {
        this.cityBusy = false
        this.cityScanning = false
        this.cityProgress = 0
        this.$nextTick(() => {
          if (this.$refs.map && this.cityOn) this.$refs.map.fit()
        })
      }
    },
    // 点全市车辆点 → 打开详情
    onCityBusTap(b) {
      if (!b) return
      this.selectedStop = null
      this.selectedBus = b
    },
    // 在给定方向的站点中找距车辆最近的一站
    nearestStop(b, d) {
      const arr = this.stopsByDir[d] || []
      const lat = Number(b.lat), lng = Number(b.lng)
      let best = null, bestD = Infinity
      for (const s of arr) {
        const dd = distance(lat, lng, Number(s.latitude), Number(s.longitude))
        if (dd < bestD) { bestD = dd; best = s }
      }
      return best
    },
    // 导出当前方向在线车辆（沿用全站统一的 copyTable 文本 / Excel / 图片三档）
    exportBuses() {
      const d = this.isLoop ? 0 : this.direction
      const buses = this.isLoop
        ? [...(this.busesByDir[0] || []), ...(this.busesByDir[1] || [])]
        : (this.busesByDir[d] || [])
      if (!buses.length) {
        uni.showToast({ title: '当前没有可导出的车辆', icon: 'none' })
        return
      }
      const rows = buses.map((b) => [
        formatBusNo(b.orgId) || b.orgId || '',
        getBusModel(b.orgId) || '',
        String(b.arrived) === '1' ? '在站' : '行驶',
        b.time || '',
        `${b.gpsSpeed != null ? b.gpsSpeed : ''}km/h`,
        `${b.lat != null ? b.lat : ''},${b.lng != null ? b.lng : ''}`,
      ])
      copyTable({
        title: `${this.displayLineName}（${this.dirLabel}）在线车辆`,
        columns: ['自编号', '车型', '状态', '时间', '速度', '坐标'],
        rows,
        text: [`${this.displayLineName}（${this.dirLabel}） 在线 ${buses.length} 辆`, rows.map((r) => r.join('\t')).join('\n')].join('\n'),
        toast: `已复制 ${buses.length} 辆车信息`,
      })
    },
    // 按刷新间隔设置启动 / 重启自动刷新定时器
    restartTimer() {
      this.stopTimer()
      if (!this.refreshSec || !this.hasLine) return
      this._timer = setInterval(() => {
        if (!this.cityOn && this.hasLine && !this.selectedBus) this.loadLive(true)
      }, this.refreshSec * 1000)
    },
    // 停止自动刷新定时器
    stopTimer() {
      if (this._timer) {
        clearInterval(this._timer)
        this._timer = null
      }
    },
  },
}
</script>

<style scoped>
.boundless-m-home {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  background: #070b18;
}
.boundless-mh-top {
  position: absolute;
  left: 12px;
  right: 12px;
  top: calc(env(safe-area-inset-top, 0px) + 8px);
  z-index: 12;
  display: flex;
  align-items: center;
  gap: 8px;
}
.boundless-mh-back {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  color: #eef1ff;
  background: rgba(11, 16, 32, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.35);
}
.boundless-mh-search {
  flex: 1;
  min-width: 0;
  height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 14px;
  border-radius: 14px;
  color: rgba(232, 236, 255, 0.6);
  background: rgba(11, 16, 32, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.35);
}
.boundless-mh-search-txt {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  color: rgba(232, 236, 255, 0.68);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mh-mode {
  flex: 0 0 auto;
  height: 44px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  gap: 5px;
  border-radius: 14px;
  font-size: 13px;
  font-weight: 700;
  color: #eef1ff;
  background: rgba(11, 16, 32, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.35);
}
.boundless-mh-mode.boundless-on {
  color: #fff;
  background: linear-gradient(135deg, rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.95), rgba(6, 182, 212, 0.9));
  border-color: transparent;
}
.boundless-mh-chips {
  position: absolute;
  left: 12px;
  top: calc(env(safe-area-inset-top, 0px) + 60px);
  z-index: 12;
  display: flex;
  align-items: center;
  gap: 8px;
}
.boundless-mh-chip {
  height: 34px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  gap: 5px;
  border-radius: 12px;
  font-size: 12px;
  font-weight: 600;
  color: rgba(238, 241, 255, 0.86);
  background: rgba(11, 16, 32, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.35);
}
.boundless-mh-chip.boundless-on {
  color: #06121f;
  background: linear-gradient(135deg, #67e8f9, #22d3ee);
  border-color: transparent;
}
.boundless-mh-chip-t {
  line-height: 1;
}
.boundless-mh-tools {
  position: absolute;
  right: 12px;
  bottom: calc(env(safe-area-inset-bottom, 0px) + 172px);
  z-index: 12;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.boundless-mh-tool {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  color: #eef1ff;
  background: rgba(11, 16, 32, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.35);
}
.boundless-mh-tool:active {
  transform: scale(0.95);
}
.boundless-mh-tool.boundless-on {
  color: #06121f;
  background: linear-gradient(135deg, #67e8f9, #22d3ee);
  border-color: transparent;
}
.boundless-mh-tool.boundless-spin {
  animation: mh-spin 0.9s linear infinite;
}
@keyframes mh-spin {
  to { transform: rotate(360deg); }
}
.boundless-mh-hint {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 14px;
  z-index: 12;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border-radius: 18px;
  background: rgba(13, 18, 36, 0.96);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
}
.boundless-mh-hint-ico {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  color: #c7d2fe;
  background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.2);
}
.boundless-mh-hint-main {
  flex: 1;
  min-width: 0;
}
.boundless-mh-hint-title {
  font-size: 15px;
  font-weight: 700;
  color: #eef1ff;
}
.boundless-mh-hint-sub {
  margin-top: 2px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.5);
}
.boundless-mh-city {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 12px;
  z-index: 12;
  padding: 12px 14px 14px;
  border-radius: 18px;
  background: rgba(13, 18, 36, 0.96);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
}
.boundless-mh-city-stats {
  display: flex;
  gap: 6px;
}
.boundless-mh-city-stat {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 4px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
}
.boundless-mh-city-num {
  font-size: 19px;
  font-weight: 800;
  color: #eef1ff;
  font-variant-numeric: tabular-nums;
}
.boundless-mh-city-lab {
  font-size: 11px;
  color: rgba(232, 236, 255, 0.5);
}
.boundless-mh-city-meta {
  margin: 8px 2px 10px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mh-city-btns {
  display: flex;
  gap: 8px;
}
.boundless-mh-city-btn {
  flex: 1;
  height: 44px;
}
.boundless-mh-city-btn.boundless-is-disabled {
  opacity: 0.55;
}
.boundless-mh-detail-mask {
  position: absolute;
  inset: 0;
  z-index: 20;
  background: rgba(4, 7, 16, 0.5);
}
.boundless-mh-detail {
  position: absolute;
  left: 50%;
  bottom: 10px;
  z-index: 21;
  width: min(calc(100% - 20px), 460px);
  transform: translateX(-50%);
  max-height: min(80%, 640px);
  overflow-y: auto;
  padding: 6px 16px 16px;
  border-radius: 24px;
  background: linear-gradient(180deg, rgba(22, 30, 54, 0.98), rgba(11, 16, 32, 0.99));
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
  box-sizing: border-box;
  animation: mh-detail-in 0.22s cubic-bezier(0.2, 0.8, 0.3, 1);
}
@keyframes mh-detail-in {
  from { transform: translate(-50%, 18px); opacity: 0; }
  to { transform: translate(-50%, 0); opacity: 1; }
}
.boundless-mh-grab {
  width: 40px;
  height: 4px;
  margin: 6px auto 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
}
/* 车辆详情：自编号 + 车速 + 状态 */
.boundless-mh-bus-hero {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 12px 0 10px;
}
.boundless-mh-bus-id {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.boundless-mh-bus-no {
  font-size: 26px;
  font-weight: 800;
  letter-spacing: 0.6px;
  color: #eef1ff;
  line-height: 1.1;
}
.boundless-mh-bus-model {
  font-size: 12px;
  color: rgba(232, 236, 255, 0.5);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mh-bus-metric {
  flex: 0 0 auto;
  display: flex;
  align-items: baseline;
  gap: 3px;
  padding: 6px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.05);
}
.boundless-mh-bus-speed {
  font-size: 24px;
  font-weight: 800;
  color: #eef1ff;
  font-variant-numeric: tabular-nums;
}
.boundless-mh-bus-unit {
  font-size: 11px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mh-bus-state {
  flex: 0 0 auto;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: #a5f3fc;
  background: rgba(34, 211, 238, 0.16);
}
.boundless-mh-bus-state.boundless-at {
  color: #6ee7b7;
  background: rgba(52, 211, 153, 0.18);
}
/* 明细行 */
.boundless-mh-rows {
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.04);
  padding: 2px 12px;
}
.boundless-mh-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 40px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.boundless-mh-row:last-child {
  border-bottom: none;
}
.boundless-mh-row-k {
  flex: 0 0 auto;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mh-row-v {
  flex: 1;
  min-width: 0;
  text-align: right;
  font-size: 13px;
  font-weight: 600;
  color: #eef1ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mh-mono {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.2px;
}
/* 站点详情：分区 */
.boundless-mh-sec {
  margin-top: 12px;
}
.boundless-mh-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.boundless-mh-sec-t {
  font-size: 13px;
  font-weight: 700;
  color: #eef1ff;
}
.boundless-mh-sec-c {
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mh-stop-empty {
  margin-top: 8px;
  padding: 14px 0;
  text-align: center;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.4);
}
.boundless-mh-lines {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 8px;
  max-height: 32vh;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}
.boundless-mh-line {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.07);
}
.boundless-mh-line:active {
  background: rgba(255, 255, 255, 0.09);
}
.boundless-mh-line.boundless-cur {
  background: rgba(245, 158, 11, 0.14);
  border-color: rgba(245, 158, 11, 0.4);
}
.boundless-mh-line-top {
  display: flex;
  align-items: center;
  gap: 6px;
}
.boundless-mh-line-no {
  font-size: 15px;
  font-weight: 800;
  color: #eef1ff;
  letter-spacing: 0.3px;
}
.boundless-mh-line-org {
  font-size: 10px;
  line-height: 16px;
  padding: 0 5px;
  border-radius: 999px;
  color: #c7d2fe;
  background: rgba(99, 102, 241, 0.2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mh-line-route {
  font-size: 11px;
  color: rgba(232, 236, 255, 0.5);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mh-detail-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.boundless-mh-detail-dir {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  color: rgba(232, 236, 255, 0.6);
}
.boundless-mh-detail-stopname {
  flex: 1;
  min-width: 0;
  font-size: 16px;
  font-weight: 700;
  color: #eef1ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mh-detail-close {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.07);
  color: #eef1ff;
}
.boundless-mh-detail-wave {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 12px 0 10px;
}
.boundless-mh-detail-no {
  font-size: 24px;
  font-weight: 800;
  color: #eef1ff;
  letter-spacing: 0.6px;
}
.boundless-mh-detail-model {
  font-size: 12px;
  color: rgba(232, 236, 255, 0.5);
}
.boundless-mh-detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.boundless-mh-dg-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.045);
}
.boundless-mh-dg-wide {
  grid-column: 1 / -1;
}
.boundless-mh-dg-k {
  font-size: 11px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mh-dg-v {
  font-size: 14px;
  font-weight: 600;
  color: #eef1ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mh-dg-u {
  font-size: 11px;
  font-weight: 400;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mh-detail-btns {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
}
.boundless-mh-stop-sub {
  margin-top: 8px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.5);
}
.boundless-mh-stop-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.boundless-mh-stop-metro {
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 12px;
  color: #c7d2fe;
  background: rgba(99, 102, 241, 0.2);
}
.boundless-mh-stop-btns {
  flex-direction: row;
}
.boundless-mh-stop-btns .boundless-m-btn {
  flex: 1;
}
/* 全市模式查车输入框 */
.boundless-mh-city-search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  margin-bottom: 10px;
  padding: 0 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: rgba(232, 236, 255, 0.6);
}
.boundless-mh-city-input {
  flex: 1;
  min-width: 0;
  height: 40px;
  font-size: 13px;
  color: #eef1ff;
  background: transparent;
  border: none;
  outline: none;
}
.boundless-mh-city-ph {
  color: rgba(232, 236, 255, 0.4);
}
.boundless-mh-city-clear {
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  line-height: 24px;
  text-align: center;
  border-radius: 50%;
  font-size: 12px;
  background: rgba(255, 255, 255, 0.1);
}
.boundless-mh-city-hit {
  margin: -2px 2px 8px;
  font-size: 12px;
  color: var(--boundless-ac-text, #c7d2fe);
}
/* 遥测主带：分档数字 + 刻度尺 + 呼吸灯 */
.boundless-mh-tm {
  margin: 0 0 10px;
  padding: 10px 12px 8px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.07);
}
.boundless-mh-tm-top {
  display: flex;
  align-items: center;
  gap: 8px;
}
.boundless-mh-tm-speed {
  display: flex;
  align-items: baseline;
  gap: 3px;
}
.boundless-mh-tm-num {
  font-size: 26px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.boundless-mh-tm-unit {
  font-size: 11px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mh-tm-band {
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid currentColor;
  font-size: 11px;
  font-weight: 700;
  line-height: 18px;
}
.boundless-mh-tm-live {
  margin-left: auto;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #22d3ee;
  box-shadow: 0 0 0 0 rgba(34, 211, 238, 0.6);
  animation: mh-breathe 1.6s ease-in-out infinite;
}
.boundless-mh-tm-live.boundless-at {
  background: #34d399;
  box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.6);
}
@keyframes mh-breathe {
  0% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.55); opacity: 1; }
  70% { box-shadow: 0 0 0 8px rgba(52, 211, 153, 0); opacity: 0.7; }
  100% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0); opacity: 1; }
}
.boundless-mh-tm-gauge {
  position: relative;
  height: 8px;
  margin-top: 10px;
  border-radius: 999px;
  background: transparent;
}
.boundless-mh-tm-track {
  position: absolute;
  left: 0;
  right: 0;
  top: 2px;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
}
.boundless-mh-tm-fill {
  position: absolute;
  left: 0;
  top: 2px;
  height: 4px;
  border-radius: 999px;
  opacity: 0.9;
}
.boundless-mh-tm-needle {
  position: absolute;
  top: -1px;
  width: 2px;
  height: 10px;
  margin-left: -1px;
  border-radius: 2px;
  box-shadow: 0 0 8px currentColor;
}
.boundless-mh-tm-scale {
  display: flex;
  justify-content: space-between;
  margin-top: 4px;
  font-size: 10px;
  color: rgba(232, 236, 255, 0.35);
}
/* 抽屉隐藏后的底部复原胶囊 */
.boundless-mh-reopen {
  position: absolute;
  left: 50%;
  bottom: calc(env(safe-area-inset-bottom, 0px) + 14px);
  transform: translateX(-50%);
  z-index: 19;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 28px);
  padding: 8px 14px 8px 10px;
  border-radius: 999px;
  background: rgba(14, 20, 38, 0.94);
  border: 1px solid rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.45);
  box-shadow: 0 0 0 1px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.25), 0 0 22px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.3), 0 12px 32px rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
  color: #eef1ff;
}
.boundless-mh-reopen-txt {
  font-size: 12px;
  color: var(--boundless-ac-text, #c7d2fe);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mh-tool-txt {
  font-size: 14px;
  font-weight: 700;
}
/* 全市模式图层开关 */
.boundless-mh-city-opts {
  margin-bottom: 8px;
}
.boundless-mh-city-optg {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}
.boundless-mh-city-optl {
  flex: 0 0 auto;
  font-size: 11px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mh-city-chip {
  padding: 1px 9px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 18px;
  color: rgba(232, 236, 255, 0.6);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.boundless-mh-city-chip.boundless-on {
  color: #06121f;
  background: linear-gradient(135deg, #67e8f9, #22d3ee);
  border-color: transparent;
}
/* 功能菜单（聚合原首页的常用线路与功能入口） */
.boundless-mh-menu-mask {
  position: absolute;
  inset: 0;
  z-index: 20;
  background: rgba(4, 8, 18, 0.55);
}
.boundless-mh-menu {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 21;
  padding: 8px 16px calc(env(safe-area-inset-bottom, 0px) + 18px);
  border-radius: 24px 24px 0 0;
  background: rgba(12, 18, 36, 0.97);
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 -12px 32px rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
}
.boundless-mh-menu-grab {
  width: 36px;
  height: 4px;
  margin: 2px auto 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
}
.boundless-mh-menu-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.boundless-mh-menu-title {
  font-size: 15px;
  font-weight: 700;
  color: #eef1ff;
}
.boundless-mh-menu-close {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  color: rgba(232, 236, 255, 0.7);
  background: rgba(255, 255, 255, 0.06);
}
.boundless-mh-menu-sec {
  margin: 10px 2px 8px;
  font-size: 12px;
  color: rgba(200, 210, 235, 0.55);
}
.boundless-mh-menu-favs {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding-bottom: 2px;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.boundless-mh-menu-favs::-webkit-scrollbar {
  display: none;
}
.boundless-mh-menu-fav {
  flex: 1 0 156px;
  min-width: 156px;
  padding: 12px 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.boundless-mh-menu-fav-no {
  display: block;
  font-size: 16px;
  font-weight: 700;
  color: #f1f4ff;
}
.boundless-mh-menu-fav-route {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: rgba(226, 232, 255, 0.48);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mh-menu-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 12px;
}
.boundless-mh-menu-item {
  display: flex;
  flex-direction: column;
  padding: 14px;
  border-radius: 18px;
  background: linear-gradient(160deg, rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.16), rgba(255, 255, 255, 0.015) 62%), rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.07);
}
.boundless-mh-menu-item:active {
  transform: scale(0.98);
  background: rgba(255, 255, 255, 0.08);
}
.boundless-mh-menu-ico {
  width: 38px;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  color: var(--boundless-ac-text, #c7d2fe);
  background: linear-gradient(160deg, rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.3), rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.08));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
}
.boundless-mh-menu-name {
  margin-top: 8px;
  font-size: 15px;
  font-weight: 600;
  color: #edf1ff;
}
.boundless-mh-menu-sub {
  font-size: 11px;
  color: rgba(226, 232, 255, 0.48);
}
</style>

