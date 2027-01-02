<template>
  <view class="boundless-lmap-page" :class="{ 'boundless-fs': isFullscreen }" :style="panelFlowStyle">
    <!-- 有地图 Key：渲染原生地图；:key 变化时整体重建，杜绝旧 callout 浮层残留 -->
    <map
      v-if="useMap"
      :key="mapKey"
      class="boundless-map"
      :latitude="mapCenter.lat"
      :longitude="mapCenter.lng"
      :markers="markers"
      :polyline="polylines"
      :scale="mapScale"
      :show-location="false"
      @markertap="onMarkerTap"
      @regionchange="onRegionChange"
    ></map>

    <!-- 无地图 Key：自绘线路走向图（Web Mercator 投影，全屏可拖动缩放，不依赖任何 Key） -->
    <!-- 手势在 mounted 里用原生监听绑定（uni-app 对 view 的 wheel/mouse 事件支持不可靠） -->
    <view v-else class="boundless-schematic" :class="{ 'boundless-has-tiles': showBaseMap }">
      <!-- 仿真站牌面板已撤销（2026-12-04），站牌风格走向通过实时线路窗头的「📷 走向图」导出呈现 -->
      <!-- 底图：高德标准瓦片（免 Key；GCJ-02 与武汉接口同源，零纠偏） -->
      <view class="boundless-tile-layer" v-if="showBaseMap">
        <image
          v-for="t in tiles"
          :key="t.key"
          class="boundless-tile"
          :src="t.url"
          :style="{ left: t.left + 'px', top: t.top + 'px', width: t.size + 'px', height: t.size + 'px' }"
        />
        <!-- 瓦片是浅色的，压一层暗色蒙版保证白字站名/车号可读 -->
        <view class="boundless-tile-shade"></view>
      </view>
      <!-- 自绘渲染层（H5）：Canvas 2D 立即绘制（原 SVG v-for 会产生上千 DOM 节点，1300+ 车点时
           拖动/缩放严重掉帧）。算法层（投影/贴路/聚合/数据数组）完全不动，drawCanvas() 只读取
           renderSchematic() 已算好的数组逐图层绘制；点击命中改为坐标半径反查，见 onCanvasClick。
           注意：不能直接用 uni 的 <canvas> 组件——uni-h5 的 hidpi 猴补会在 ctx.__hidpi__ 为真时
           把绘制坐标再乘 pixelRatio，与自管 DPR 背板叠加成双重缩放导致全线错位；这里改用普通
           <view> 容器 + drawCanvas() 动态创建原生 <canvas>，背板尺寸与变换完全自控。 -->
      <!-- #ifdef H5 -->
      <view class="boundless-route-canvas" id="routeCanvas"></view>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <!-- 非 H5 端（App 自绘回退）保留 SVG 渲染，避免条件编译导致的空白 -->
      <svg class="boundless-route-svg" :viewBox="`0 0 ${canvas.w} ${canvas.h}`" preserveAspectRatio="none">
        <!-- 经纬网格（随相机平移缩放） -->
        <line
          v-for="g in gridLines"
          :key="g.key"
          :x1="g.x1"
          :y1="g.y1"
          :x2="g.x2"
          :y2="g.y2"
          stroke="rgba(148, 163, 255, 0.10)"
          stroke-width="1"
        />
        <!-- 走向线：外发光 + 主线（按方向分色，全部模式双方向同屏） -->
        <path
          v-for="r in svgRoutes"
          :key="'rg' + r.dir"
          :d="r.d"
          fill="none"
          :stroke="r.color"
          stroke-width="18"
          stroke-linecap="round"
          stroke-linejoin="round"
          opacity="0.12"
        />
        <path
          v-for="r in svgRoutes"
          :key="'r' + r.dir"
          :d="r.d"
          fill="none"
          :stroke="r.color"
          :stroke-dasharray="r.dash"
          :stroke-width="r.w"
          :opacity="r.op"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <!-- 行进方向箭头：实心三角 + 白边，双方向同屏时靠色相+朝向直观区分 -->
        <g v-for="(a, i) in routeArrows" :key="'a' + i" :transform="`translate(${a.x},${a.y}) rotate(${a.deg})`">
          <path d="M-6,-5 L6,0 L-6,5 Z" fill="#fff" :stroke="a.color" stroke-width="1.8" stroke-linejoin="round" />
        </g>
        <!-- 站点（首末站实心 + 白环，其余空心环取方向色） -->
        <g v-for="(s, i) in svgStops" :key="'s' + i">
          <circle
            :cx="s.x"
            :cy="s.y"
            :r="s.terminal ? 6 : 4"
            :fill="s.terminal ? s.color : '#0b1020'"
            :stroke="s.terminal ? '#ffffff' : s.color"
            :stroke-width="s.terminal ? 2.5 : 2"
            style="cursor: pointer"
            @click="onStopTap(s)"
          />
        </g>
        <!-- 实时车辆（单击弹出详情面板）：白环把车点从同色走向线上拉开 -->
        <g v-for="b in svgBuses" :key="b.key" style="cursor: pointer" @click="onBusTap(b.bus)">
          <!-- 定位成功后的扩散环：告诉用户"就是这个点" -->
          <circle v-if="b.located" class="boundless-bus-pulse" :cx="b.x" :cy="b.y" r="9" fill="none" :stroke="b.color" stroke-width="2.4" />
          <circle :cx="b.x" :cy="b.y" r="15" :fill="b.color" opacity="0.16" />
          <circle
            :cx="b.x"
            :cy="b.y"
            :r="b.selected ? 9 : 6.5"
            :fill="b.color"
            stroke="#ffffff"
            :stroke-width="b.selected ? 3 : 2.2"
          />
        </g>
        <!-- 全市线网走向：远景按方向色合并成两条巨路径，近景逐条；始终在车点层之下 -->
        <path
          v-for="r in cityNetPaths"
          :key="'cn' + r.key"
          :d="r.d"
          fill="none"
          :stroke="r.color"
          :stroke-width="r.w"
          :opacity="r.op"
          :stroke-dasharray="r.dash || 'none'"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <!-- 全市实时分布：速度分色车点 + 像素网格聚合团（仅在其它图层之上、线网之下） -->
        <g v-for="d in cityDots" :key="'ct' + d.key" style="cursor: pointer" @click="onCityDotTap(d)">
          <circle v-if="d.located" class="boundless-bus-pulse" :cx="d.x" :cy="d.y" :r="d.r" fill="none" :stroke="d.color" stroke-width="2.4" />
          <circle :cx="d.x" :cy="d.y" :r="d.r + 6" :fill="d.color" opacity="0.18" />
          <circle
            :cx="d.x"
            :cy="d.y"
            :r="d.r"
            :fill="d.color"
            stroke="#ffffff"
            :stroke-width="d.bus ? 1.8 : 2.4"
          />
        </g>
      </svg>
      <!-- #endif -->
      <!-- 站名 / 车号文字：SVG 里的 <text> 会被 uni-app 编译成 uni-text 而无法渲染，故用 HTML 层叠加 -->
      <view class="boundless-label-layer">
        <view
          v-for="s in labelStops"
          :key="'lb' + s.dir + '-' + s.idx"
          class="boundless-stop-label"
          :class="{ 'boundless-left': s.anchor === 'end', 'boundless-terminal': s.terminal, 'boundless-end-first': s.endKind === 'first', 'boundless-end-last': s.endKind === 'last' }"
          :style="{ left: s.lx + 'px', top: s.ly + 'px' }"
          @click="onStopLabelTap(s)"
        >
          <text v-if="s.endTag" class="boundless-lb-end">{{ s.endTag }}·</text><text>{{ s.name }}</text>
        </view>
        <view
          v-for="b in svgBuses"
          :key="'bl' + b.key"
          class="boundless-bus-label"
          :class="b.edge ? 'boundless-edge-' + b.edge : ''"
          :style="{ left: b.x + 'px', top: b.labelY + 'px', color: b.color }"
          v-show="b.label"
        >
          <text>{{ b.label }}</text>
        </view>
        <!-- 聚合团的车辆数：SVG 里的 <text> 渲染不出来，同样走 HTML 层 -->
        <view
          v-for="c in cityCounts"
          :key="'cc' + c.key"
          class="boundless-city-count"
          :style="{ left: c.x + 'px', top: c.y + 'px' }"
        >
          <text>{{ c.n }}</text>
        </view>
        <!-- 全市近景的自编号标签（只在缩放门槛以上出现，且做过碰撞避让） -->
        <view
          v-for="t in cityTags"
          :key="'tg' + t.key"
          class="boundless-city-tag"
          :class="{ 'boundless-sel': t.sel }"
          :style="{ left: t.x + 'px', top: t.y + 'px', color: t.color }"
        >
          <text>{{ t.text }}</text>
        </view>
      </view>
      <!-- 空态提示（不拦截手势）：区分「仍在加载」「查无此线（已加载完但无数据）」「未输入」 -->
      <view class="boundless-canvas-empty" v-if="!cityOn && !svgStops.length && !svgBuses.length">
        <text class="boundless-empty-big">{{ lineNo && stopsLoaded ? '🔍' : '🚌' }}</text>
        <text class="boundless-empty-txt">{{ !lineNo ? '输入线路号查询，即可绘制走向与在运车辆' : (stopsLoaded ? '未查询到「' + lineNo + '」路的线路走向，请检查线路号' : '正在加载线路走向…') }}</text>
      </view>
      <view class="boundless-canvas-empty" v-else-if="cityOn && !cityBusy && !cityDots.length">
        <text class="boundless-empty-big">🌐</text>
        <text class="boundless-empty-txt">{{ cityFilterNo ? '筛选「' + cityFilterNo + '」没有匹配的车辆' : '快照里没有车辆（可能已收班，点 ↻ 重扫试试）' }}</text>
      </view>
      <!-- 图例（线路态：上下行走向；全市态换成下面的车速 + 线网图例） -->
      <view class="boundless-schematic-legend" v-if="!cityOn">
        <!-- 环形线没有上下行：图例只留一个「环形走向」 -->
        <template v-if="isLoop">
          <text class="boundless-legend-item"><text class="boundless-ln boundless-loop"></text>环形走向</text>
        </template>
        <template v-else>
          <text class="boundless-legend-item"><text class="boundless-ln boundless-up"></text>上行走向</text>
          <text class="boundless-legend-item"><text class="boundless-ln boundless-down"></text>下行走向</text>
        </template>
        <text class="boundless-legend-item"><text class="boundless-dot boundless-stop"></text>站点 / 车辆</text>
      </view>
    </view>

    <!-- 鼠标悬停车辆图标的浮标：始终显示「线路号 · 自编号 · 营运方向」完整格式，
         与地图标签文本格式一致；鼠标离开即消失（不常驻遮挡）；触屏无 hover，单击车图标直接看详情浮窗 -->
    <view class="boundless-bus-hover" v-if="hoverTip" :style="{ left: hoverTip.x + 'px', top: hoverTip.y + 'px' }">
      <text class="boundless-bh-no">{{ hoverTip.no || '…' }}</text>
      <text class="boundless-bh-line" v-if="hoverTip.line">{{ hoverTip.line }}</text>
    </view>

    <!-- 左上角控制卡：搜索 + 线路信息一体化设计，全市态切换时整体展开为统计区 -->
    <view class="boundless-ctrl">
      <!-- ◎ 宿主注入的首块（首页地图视图：视图分段 + 线路搜索联想）。
           顶栏卡不再浮在地图外面，而是并入这张控制卡，与方向行 / 视图工具行共用一个卡壳 -->
      <slot name="top"></slot>
      <!-- 地图模式切换（第 5 点）：实时地图与全市公交合并为一张画布，切模式不换组件、
           不重建地图；只改 cityMode prop。两档语义写全，避免用户分不清按了会去哪。 -->
      <view class="boundless-mode-switch" v-if="viewKey === 'map'">
        <text class="boundless-ms-cap">🗺 地图模式</text>
        <view class="boundless-ms-track">
          <view
            class="boundless-ms-btn"
            :class="{ 'boundless-on': !cityMode }"
            @click="$emit('mode-change', 'line')"
            title="线路走向：查看单条线路的站点、车辆与方向"
          >
            <text class="boundless-ms-ico">🛣</text>
            <text class="boundless-ms-txt">线路走向</text>
            <text class="boundless-ms-sub">单线实时</text>
          </view>
          <view
            class="boundless-ms-btn"
            :class="{ 'boundless-on': cityMode }"
            @click="$emit('mode-change', 'city')"
            title="全市线网：查看全网在运车辆、线网与数据中心"
          >
            <text class="boundless-ms-ico">🌐</text>
            <text class="boundless-ms-txt">全市线网</text>
            <text class="boundless-ms-sub">全网概览</text>
          </view>
        </view>
      </view>
      <view class="boundless-ctrl-div" v-if="hasTopSlot && !embedded"></view>

      <!-- ① 搜索行（仅独立页渲染；嵌入态线路由宿主页给定） -->
      <view class="boundless-ctrl-search" v-if="!embedded">
        <view class="boundless-ctrl-back" @click="goBack" title="返回">‹</view>
        <text class="boundless-ctrl-icon">🔍</text>
        <input
          class="boundless-ctrl-input"
          v-model="searchNo"
          type="text"
          placeholder="输入线路号，如 337 / 电1"
          placeholder-class="boundless-ctrl-ph"
          confirm-type="search"
          @confirm="doSearchMap"
        />
        <view class="boundless-ctrl-go" @click="doSearchMap">🔍 查询</view>
      </view>

      <!-- 走向提示：线路态计算中/失败时才显示，不占无效位置 -->
      <view class="boundless-view-alert" v-if="!cityOn && routeAlert">{{ routeAlert }}</view>

      <!-- 全市公交区：指标区（数字重 / 标签轻）+ 次操作键行。
           线路号与自编号通查不在这里：顶栏搜索是全站唯一查询入口，全市态下查询=就地
           筛选线路 / 定位车辆（已筛选芯片可清除/打开线路）；卡片加高是安全的（fitRect 读实测 bottom） -->
      <block v-if="cityOn">
        <view class="boundless-ctrl-city">
          <view class="boundless-cc-figs">
            <view class="boundless-cc-fig">
              <text class="boundless-f-num">{{ cityFig.count }}</text>
              <text class="boundless-f-lab">辆在运</text>
            </view>
            <view class="boundless-cc-fig">
              <text class="boundless-f-num">{{ cityFig.lines }}</text>
              <text class="boundless-f-lab">条线路</text>
            </view>
            <view class="boundless-cc-fig">
              <text class="boundless-f-num">{{ cityFig.main }}</text>
              <text class="boundless-f-sub" v-if="cityFig.sub">{{ cityFig.sub }}</text>
              <text class="boundless-f-lab">{{ cityFig.lab }}</text>
            </view>
            <!-- 已筛选某条线：芯片整体可点 = 正式打开这条线路；✕ 才是看回全市 -->
            <view class="boundless-cc-chip" v-if="cityFilterNo" :title="'只看 ' + cityFilterNo + ' 路 · 点卡片打开线路，✕ 看回全市'" @click="openFilteredLine">
              <text class="boundless-chip-txt">已筛选 {{ cityFilterNo }}</text>
              <FavStar :line="cityFavLine" small />
              <text class="boundless-chip-x" @click.stop="clearCityQuery" title="清除筛选，看回全市">✕</text>
            </view>
          </view>
          <view class="boundless-cc-meta">
            <text class="boundless-cm-item">{{ cityStampText }} · {{ cityNetNote }}</text>
          </view>
          <text class="boundless-cc-warn" v-if="cityWarnText">⚠ {{ cityWarnText }}</text>
          <view class="boundless-cc-bar" :class="cityProgress ? 'boundless-cc-bar-det' : 'boundless-cc-bar-busy'" v-if="cityBusy"><view class="boundless-cc-bar-in" :style="cityProgress ? { width: cityProgress + '%' } : {}"></view></view>
        </view>
      </block>
    </view>

    <!-- 全市图例：线网走向 + 车速分档，两种渲染模式共用，贴左下角（线路态的走向图例此时已隐藏） -->
    <view class="boundless-city-legend" v-if="cityOn">
      <text class="boundless-cl-head">全市线网 / 车速 km/h</text>
      <text class="boundless-cl-item"><text class="boundless-cl-line boundless-up"></text>上行走向</text>
      <text class="boundless-cl-item"><text class="boundless-cl-line boundless-down"></text>下行走向</text>
      <text class="boundless-cl-item" v-for="(bnd, i) in cityBands" :key="'cb' + i">
        <text class="boundless-cl-dot" :style="{ background: bnd.color }"></text>{{ bnd.label }}
      </text>
      <text class="boundless-cl-tip">点车点看详情 · 点数字团放大</text>
    </view>

    <!-- 数据中心（第 4 点）：不再是游离浮窗，而是「全市线网」模式内的一块常驻数据区，
         只在 cityOn 时渲染（第 2 点：导航栏入口也只在全市模式出现）。
         容器承担定位与拖动，卡片本体是流式布局；缩放高度仍交给 SpeedRank 自己。
         四档功能全部保留：车速榜 / 营运明细 / 月度归档 / 自编号查车（具名插槽）。 -->
    <view v-if="cityOn && rankOpen" class="boundless-city-data-dock" :style="rankDockStyle">
      <SpeedRank
        :buses="cityBuses"
        :meta="cityMeta"
        :busy="cityBusy"
        resize-key="rank-card"
        resize-axis="y"
        @pick="onRankPick"
        @fold="onRankFold"
        @close="closeRank"
        @move="onRankMove"
      >
      <!-- 自编号查车：已并入「数据中心」成为第 4 档。状态与匹配逻辑仍在本组件，
           只把 UI 交给插槽，因此不再有独立浮窗 / 拖动 / 底栏开合按钮 -->
      <template #org>
        <view class="boundless-os-body boundless-org-embedded">
          <view class="boundless-os-input-row">
            <input
              class="boundless-os-input"
              v-model="orgSearchInput"
              type="text"
              placeholder="尾号查询：2426 / 426 / 325F311"
              confirm-type="search"
              @input="onOrgInput"
              @confirm="doOrgSearch"
            />
            <view class="boundless-os-go" @click="doOrgSearch">🔍 查车</view>
          </view>
          <view class="boundless-os-tip">
            <text class="boundless-os-tip-ico">💡</text>
            <text class="boundless-os-tip-txt">输入自编号尾号，跨公司实时匹配</text>
            <text class="boundless-os-tip-badge">快照 {{ cityBuses.length }} 辆</text>
          </view>

          <block v-if="orgResults.length">
            <view class="boundless-os-count" @click.stop>
              <view class="boundless-os-count-info">
                <text>找到 <text class="boundless-os-count-n">{{ orgResults.length }}</text> 辆</text>
                <text class="boundless-os-count-key">尾号 {{ orgQueryDigits }}</text>
              </view>
              <!-- 复制结果：档位（文字 / Excel / 图片）与全站共享，放在计数行右侧避免头部挤压 -->
              <CopyPill label="导出" :disabled="!orgResults.length" @copy="copyOrgResults" />
            </view>
            <scroll-view class="boundless-os-list" scroll-y>
              <view class="boundless-os-row" v-for="b in orgResults" :key="b.busId" @click="onOrgHitPick(b)">
                <view class="boundless-osr-top">
                  <text class="boundless-osr-no">{{ b.no }} 路</text>
                  <text class="boundless-osr-dir" :class="'boundless-d' + b.dir">{{ b.dir === 0 ? '上行' : '下行' }}</text>
                  <text class="boundless-osr-org" :title="`${busNoText(b)} · ${busModelText(b) || '车型未知'}`">{{ busNoText(b) }}</text>
                  <text class="boundless-osr-locate">定位 ›</text>
                </view>
                <view class="boundless-osr-sub">
                  <text class="boundless-osr-route">{{ b.routeText }}</text>
                  <text class="boundless-osr-speed">{{ b.speed != null ? b.speed + ' km/h' : '—' }}</text>
                </view>
                <view class="boundless-osr-foot">
                  <text class="boundless-osr-company" v-if="b.company">{{ b.company }}</text>
                  <text class="boundless-osr-stop" :title="b.stopName ? '所处站点：' + b.stopName : '站点信息加载中'">📍{{ b.stopName || '站点…' }}</text>
                </view>
              </view>
            </scroll-view>
          </block>
          <view class="boundless-os-miss" v-else-if="orgSearchMsg">{{ orgSearchMsg }}</view>
        </view>
      </template>
      </SpeedRank>
    </view>

    <!-- 底部快捷操作栏：按「功能语义」分组，每组带组名，图标 + 全称文字，
         用户一眼就能知道每个选项是干什么的（不再是一排含义模糊的小图标）。
         线路模式与全市模式各显示自己那一组，互不混排。 -->
    <view class="boundless-bottom-bar" v-if="lineNo || cityOn || viewKey === 'map'">
      <!-- ① 扫描：刷新数据 -->
      <view class="boundless-bb-group boundless-bb-g-scan">
        <text class="boundless-bb-cap">🔄 数据刷新</text>
        <view class="boundless-bb-rows">
          <view class="boundless-bb-item" @click="bottomRescan" :title="cityOn ? (cityBusy ? '重扫中…' : '本机逐方向重扫全市车辆') : (loading ? '刷新中…' : '立即刷新线路')">
            <text class="boundless-bb-ico" :class="{ 'boundless-spin': cityBusy || loading }">🔄</text>
            <text class="boundless-bb-label">{{ cityOn ? '刷新快照' : '刷新线路' }}</text>
          </view>
        </view>
      </view>

      <!-- ② 视野：缩放 / 全览 / 图层 -->
      <view class="boundless-bb-group boundless-bb-g-view">
        <text class="boundless-bb-cap">🎯 地图视野</text>
        <view class="boundless-bb-rows">
          <view class="boundless-bb-item" @click="zoomBy(0.6)" title="放大地图视野">
            <text class="boundless-bb-ico">➕</text>
            <text class="boundless-bb-label">放大</text>
          </view>
          <view class="boundless-bb-item" @click="zoomBy(-0.6)" title="缩小地图视野">
            <text class="boundless-bb-ico">➖</text>
            <text class="boundless-bb-label">缩小</text>
          </view>
          <view class="boundless-bb-item" :class="{ 'boundless-on': cityOn ? false : true }" @click="resetView" :title="cityOn ? '全览全市在运车辆' : '全览整条线路'">
            <text class="boundless-bb-ico">🎯</text>
            <text class="boundless-bb-label">{{ cityOn ? '全览全市' : '全览线路' }}</text>
          </view>
          <view class="boundless-bb-item" :class="{ 'boundless-on': showStopLabels }" @click="toggleLabels" title="显示 / 隐藏站点名称标签">
            <text class="boundless-bb-ico">📍</text>
            <text class="boundless-bb-label">站名标签</text>
          </view>
          <view class="boundless-bb-item" v-if="!useMap" :class="{ 'boundless-on': showBaseMap }" @click="toggleBaseMap" :title="showBaseMap ? '隐藏底图瓦片' : '显示底图瓦片'">
            <text class="boundless-bb-ico">🗺</text>
            <text class="boundless-bb-label">地图底图</text>
          </view>
        </view>
      </view>

      <!-- ③ 线路模式：方向单按钮，点一次循环 双向 → 仅上行 → 仅下行 -->
      <view class="boundless-bb-group boundless-bb-g-dir" v-if="!cityOn">
        <text class="boundless-bb-cap">🧭 车辆方向</text>
        <view class="boundless-bb-rows">
          <view class="boundless-bb-item boundless-on" @click="cycleDirView" :title="'点击切换车辆方向（当前：' + dirModeText + '）'">
            <text class="boundless-bb-ico">{{ dirFilter === 0 ? '⬆️' : dirFilter === 1 ? '⬇️' : '🔀' }}</text>
            <text class="boundless-bb-label">{{ dirModeText }}</text>
          </view>
        </view>
      </view>

      <!-- ④ 线路模式：线路内容视图与面板（第 6 点，按钮直接切到对应视图） -->
      <view class="boundless-bb-group boundless-bb-g-line" v-if="!cityOn && lineNo">
        <text class="boundless-bb-cap">🚏 线路面板</text>
        <view class="boundless-bb-rows">
          <!-- 单一开关：一次同时开合「实时线路浮窗」（站点序列 · 在线车辆 · 营运信息）与右侧栏（实时车辆 + 发车时刻） -->
          <view class="boundless-bb-item boundless-bb-stops" :class="{ 'boundless-on': stopsOpen || busPanelsOpen }" @click="toggleLinePanels" title="打开 / 关闭实时线路浮窗与实时车辆、发车时刻面板">
            <text class="boundless-bb-ico">🚏</text>
            <text class="boundless-bb-label">实时线路</text>
          </view>
        </view>
      </view>

      <!-- ⑤ 全市模式：数据中心 + 标签 / 线网。数据中心入口只在这里出现（第 2 点），
           单列一组并加醒目标识，线路模式绝不会出现。 -->
      <view class="boundless-bb-group boundless-bb-g-city" v-if="cityOn">
        <text class="boundless-bb-cap">📊 全市数据</text>
        <view class="boundless-bb-rows">
          <view class="boundless-bb-item boundless-bb-rank" :class="{ 'boundless-on': rankOpen }" @click="toggleRank" title="数据中心：车速榜 / 营运明细 / 月度归档 / 自编号查车">
            <text class="boundless-bb-ico">📊</text>
            <text class="boundless-bb-label">数据中心</text>
          </view>
          <view class="boundless-bb-item" :class="{ 'boundless-on': cityTagMode > 0 }" :title="'编号标签：' + cityTagModeLabel + '（点击切换）'" @click="toggleCityTags">
            <text class="boundless-bb-ico">🏷</text>
            <text class="boundless-bb-label">{{ cityTagModeLabel }}</text>
          </view>
          <view class="boundless-bb-item" :class="{ 'boundless-on': cityNetMode !== 'off' }" :title="'线网显示：' + cityNetModeLabel + '（点击切换 精简/全部/关闭）'" @click="cycleCityNetMode">
            <text class="boundless-bb-ico">🕸</text>
            <text class="boundless-bb-label">{{ cityNetModeLabel }}</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 右侧栏：实时车辆面板在上，发车时刻表面板独立挂在它下方（两张卡各自成块，不共用一个面板壳）。
         全市态整栏隐藏：这里的内容属于「当前这一条线」，与全市分布不是一个作用域，且要把画面让给车点 -->
    <view class="boundless-side-col" :class="{ 'boundless-plan-on': busTab === 'plan' }" v-if="!cityOn && busPanelsOpen" v-show="!hidePanels">
      <!-- 手机端：实时车辆与发车时刻共用一张卡，顶部分档切换；PC 隐藏本行，仍保持两卡独立 -->
      <view class="boundless-sheet-tabs">
        <!-- 分档直接带数量；卡内重复的「实时车辆（N辆）/ 发车时刻（共N班）」标题在手机端隐藏 -->
        <view class="boundless-st-tab" :class="{ 'boundless-on': busTab === 'bus' }" @click="busTab = 'bus'">🚌 车辆 <text class="boundless-st-n">{{ shownBuses.length }}</text></view>
        <view class="boundless-st-tab" v-if="planVisible" :class="{ 'boundless-on': busTab === 'plan' }" @click="busTab = 'plan'">🕐 班次 <text class="boundless-st-n">{{ planCount }}</text></view>
      </view>
      <!-- 实时车辆面板（可折叠，列表随视角方向过滤）。
           标题行只留标题文字 + 折叠键；刷新/导出挪到面板内部独立工具行（靠右对齐）；
           公司徽标胶囊横条独立成行且居中对齐 -->
      <view class="boundless-panel" :class="{ 'boundless-collapsed': panelCollapsed }">
        <!-- 标题栏：[标题] —— 左区；[折叠] —— 右区 -->
        <view class="boundless-panel-header">
          <view class="boundless-panel-title">实时车辆</view>
          <view class="boundless-panel-actions">
            <view class="boundless-collapse-btn" :class="{ 'boundless-folded': panelCollapsed }" @click="panelCollapsed = !panelCollapsed" :title="panelCollapsed ? '展开' : '折叠'">▾</view>
          </view>
        </view>
        <!-- 折叠态提示：标题栏 + 工具栏仍显示，列表区被隐藏；做成居中的图标徽章 + 文案卡片，
             与展开态的空态/营运状态提示保持同一套视觉语言 -->
        <view class="boundless-panel-folded-tip" v-if="panelCollapsed">
          <view class="boundless-pft-badge">
            <text class="boundless-pft-icon">🚏</text>
          </view>
          <text class="boundless-pft-text">点击右侧「展开」查看车辆列表</text>
        </view>
        <view class="boundless-panel-body" v-show="!panelCollapsed">
          <!-- 整体胶囊外壳：营运公司徽标 + 刷新/导出 + 首末班合成一张玻璃胶囊，上下两段以金色细线分隔 -->
          <view class="boundless-panel-cap">
          <!-- 顶部一行：营运公司徽标（左，单行横向滚动）+ 刷新/导出（右，不被压缩） -->
          <view class="boundless-panel-top-row">
            <view class="boundless-org-row" v-if="operatorCompanies.length || orgBadge">
              <view class="boundless-org-tag" v-for="c in operatorCompanies" :key="c.no" :title="`${c.label}（双击定位到线路库）`" @dblclick="goCompany(c)">
                <text class="boundless-org-no">{{ c.no }}</text>
                <text class="boundless-org-name">{{ c.short }}</text>
              </view>
              <view class="boundless-org-tag boundless-foreign" v-if="orgBadge" :title="`${orgBadge.full}（双击定位到线路库）`" @dblclick="goCompany(orgBadge)">
                <image class="boundless-org-logo" :src="orgBadgeLogo" mode="aspectFit" />
                <text class="boundless-org-name">{{ orgBadge.label }}</text>
              </view>
            </view>
            <view class="boundless-panel-tools-row">
              <view class="boundless-tool-badge" :class="{ 'boundless-busy': loading }" @click="refreshNow" :title="refreshTitle">
                <text class="boundless-tb-ico" :class="{ 'boundless-spin': loading }">↻</text>
                <text class="boundless-tb-txt">刷新</text>
              </view>
              <view class="boundless-tool-badge" :class="{ 'boundless-disabled': !shownBuses.length }" @click="runExport" :title="exportTitle">
                <text class="boundless-tb-ico">📤</text>
                <text class="boundless-tb-txt">导出</text>
              </view>
            </view>
          </view>
          <!-- 首班/末班独占一行，整行玻璃胶囊（.line-hours 自带圆角与底色） -->
          <view class="boundless-line-hours" v-if="lineHours.ready">
            <view class="boundless-lh-item boundless-open">
              <text class="boundless-lh-k">首班</text>
              <text class="boundless-lh-v">{{ lineHours.early }}</text>
            </view>
            <view class="boundless-lh-item boundless-close">
              <text class="boundless-lh-k">末班</text>
              <text class="boundless-lh-v">{{ lineHours.last }}</text>
            </view>
          </view>
          </view>
          <!-- 普通 view + overflow-y 自己滚：不用 <scroll-view>，它在 flex 限高下内层会涨到内容高（宿主 overflow 可视），车一多就画到卡外面 -->
          <view class="boundless-bus-list" v-if="shownBuses.length">
            <view class="boundless-bus-group" v-for="g in groupedBuses" :key="'g' + g.dir" :class="g.loop ? 'boundless-loop' : 'boundless-d' + g.dir">
              <view class="boundless-bus-group-head">
                <text class="boundless-bus-dir" :class="g.loop ? 'boundless-loop' : 'boundless-d' + g.dir">{{ g.name }}</text>
                <text class="boundless-bus-group-count">{{ g.buses.length }} 辆</text>
                <view class="boundless-bus-group-rule"></view>
              </view>
              <view class="boundless-bus-item" v-for="(bus, i) in g.buses" :key="bus.dir + '-' + i" @click="selectBus(bus)" @mouseenter="showBusTip($event, bus)" @mouseleave="hideBusTip">
                <!-- 卡片左列：上行自编号 + 车型，下行到离站状态 + 所在站点 + 临近地铁 -->
                <view class="boundless-bus-left">
                  <view class="boundless-bus-head">
                    <!-- 自编号（由 MD5 加密值还原，补全车型字母，如 325F311）独占主行 -->
                    <text class="boundless-bus-org" :title="busNoText(bus)">{{ busNoText(bus) }}</text>
                    <text class="boundless-bus-model">{{ busModelText(bus) || '车型未知' }}</text>
                  </view>
                  <view class="boundless-bus-loc">
                    <text class="boundless-bus-state" :class="busStateCls(bus)">{{ busStateText(bus) }}</text>
                    <view class="boundless-bus-place">
                      <text class="boundless-bus-stop" :title="'所在站点：' + nearStopOf(bus)">📍 {{ nearStopOf(bus) }}</text>
                      <!-- 临近地铁：取所在站点 transferInfos（与线路站点面板同一数据源），专用地铁图标 + 线路号，最多平铺 2 枚 -->
                      <view class="boundless-bus-metro" v-for="t in nearStopTransfers(bus).slice(0, 2)" :key="t.subwayLineNo" :style="metroTagStyle(t)" :title="'临近地铁 ' + t.subwayLineNo + ' 号线'">
                        <text class="boundless-metro-ico"></text>
                        <text class="boundless-metro-no">{{ t.subwayLineNo }}</text>
                      </view>
                      <text class="boundless-bus-metro-more" v-if="nearStopTransfers(bus).length > 2" :title="'另有 ' + (nearStopTransfers(bus).length - 2) + ' 条地铁线路'">+{{ nearStopTransfers(bus).length - 2 }}</text>
                    </view>
                  </view>
                </view>
                <!-- 卡片右列：按速度档着色的车速 + GPS 更新时间，上下两行收拢成同一列 -->
                <view class="boundless-bus-right">
                  <view class="boundless-bus-speed" :style="speedStyle(bus)" :title="`当前 GPS 车速 ${bus.gpsSpeed} km/h（速度档 ${speedBandText(bus)}）`">
                    <text class="boundless-bus-kmh">{{ bus.gpsSpeed }}</text>
                    <text class="boundless-bus-unit">km/h</text>
                  </view>
                  <text class="boundless-bus-time" :title="'GPS 更新时间 ' + bus.time">{{ bus.time }}</text>
                </view>
              </view>
            </view>
          </view>
          <!-- 在线车辆空态：保留原有「没有在线车辆」文案（环形线路不拼方向词） -->
          <view class="boundless-plan-empty boundless-all" v-else>
            <view class="boundless-empty-badge">
              <text class="boundless-empty-icon">🚌</text>
            </view>
            <text class="boundless-empty-text">当前{{ dirFilterLabel === '全部' ? '' : dirFilterLabel }}没有在线车辆</text>
          </view>
        </view>
      </view>

      <!-- 实时车辆行·自定义悬浮提示（2026-12-04）：替代原生 title（浏览器系统绘制，无法
           定制颜色），改为跟方向色联动的自绘提示框。固定在触发行右侧，不跟手指针移动
           （比跟随鼠标更稳定，不会因为鼠标微动而抖动位置）；内容复用 busTip() 已有的数据来源，
           只是拆成结构化字段以便逐行上色，而不是一大段纯文本。
           复用 .bus-sheet 的深色玻璃底 + 方向色顶缘 + 圆角面板风格，与详情浮窗同源。 -->
      <view class="boundless-bus-tip" v-if="busTipData" :style="busTipStyle" :class="busTipData.loop ? 'boundless-loop' : 'boundless-d' + busTipData.dir">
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

      <!-- 发车时刻表面板：跟随控制卡方向按钮切换上行/下行/双向；自带折叠键 -->
      <view class="boundless-plan-side" v-if="lineNo && planVisible">
        <!-- 传在线车辆标识：发车时刻据此判断班次是否已实际发出，消除过点残留的「待发」 -->
        <LinePlan
        :line-no="lineNo"
        :online-bus-keys="onlineBusKeys"
        :line-name="lineName"
        :road-unit="roadUnit"
        :operator-companies="operatorCompanies"
        :org-badge="orgBadge"
        :company-logo="companyLogo"
        :dir-filter="dirFilter"
        @show-plan-tip="onShowPlanTip"
        @hide-plan-tip="onHidePlanTip"
        @go-company="$emit('go-company', $event)"
        @count="planCount = $event"
      />
      </view>
    </view>

    <!-- 发车时刻表行·自定义悬浮提示：渲染在 .side-col 外（.plan-side 有 overflow:hidden + backdrop-filter
         会困住 fixed），数据由 LinePlan emit 上抛 -->
    <view class="boundless-plan-tip" v-if="planTipData" :style="planTipStyle" :class="planTipData.loop ? 'boundless-loop' : 'boundless-d' + planTipData.dir">
      <view class="boundless-pt-head">
        <text class="boundless-pt-dir">{{ planTipData.dirLabel }}</text>
        <text class="boundless-pt-no">{{ planTipData.no }}</text>
        <text class="boundless-pt-org">{{ planTipData.orgCompany }}</text>
      </view>
      <view class="boundless-pt-row"><text class="boundless-pt-k">车型</text><text class="boundless-pt-v">{{ planTipData.model }}</text></view>
      <view class="boundless-pt-row"><text class="boundless-pt-k">计划发车</text><text class="boundless-pt-v">{{ planTipData.time }}</text></view>
      <view class="boundless-pt-row" v-if="planTipData.hash"><text class="boundless-pt-k">车辆编号</text><text class="boundless-pt-v boundless-pt-coord">{{ planTipData.hash }}</text></view>
    </view>

    <!-- 车辆详情窗：单击地图标记 / 示意图车辆 / 右侧列表项弹出。可拖动、可固定位置、可关闭；
         不带全屏遮罩 —— 窗口开着时地图仍可拖拽缩放，不遮挡操作 -->
    <view class="boundless-bus-sheet" v-if="selectedBus" :class="[sheetDirCls, { 'boundless-pinned': sheetPinned, 'boundless-dragging': sheetDragging }]" :style="sheetStyle">
      <view
        class="boundless-sheet-head"
        :title="sheetPinned ? '已固定，点 📌 解锁后可拖动' : '按住标题栏拖动窗口'"
        @touchstart.stop="sheetDown"
        @touchmove.stop.prevent="sheetMove"
        @touchend.stop="sheetUp"
        @touchcancel.stop="sheetUp"
      >
        <view class="boundless-sheet-title">
          <text class="boundless-sheet-grip">⣿</text>
          <text class="boundless-sheet-line" :title="sheetTitle">{{ sheetTitle }}</text>
          <text class="boundless-sheet-dir" :class="sheetIsLoop ? 'boundless-loop' : 'boundless-d' + selectedBus.dir">{{ dirLabel(selectedBus.dir, sheetIsLoop) }}</text>
          <view class="boundless-org-tag" :class="{ 'boundless-foreign': selectedBusOrg && selectedBusOrg.foreign }" v-if="selectedBusOrg" :title="`${selectedBusOrg.label}（双击定位到线路库）`" @dblclick="goCompany(selectedBusOrg)">
            <image v-if="selectedBusOrg.foreign" class="boundless-org-logo" :src="companyLogo" mode="aspectFit" />
            <text v-else class="boundless-org-no">{{ selectedBusOrg.no }}</text>
            <text class="boundless-org-name">{{ selectedBusOrg.short }}</text>
          </view>
        </view>
        <view class="boundless-sheet-actions">
          <view
            class="boundless-sheet-pin"
            :class="{ 'boundless-on': sheetPinned }"
            @click.stop="toggleSheetPin"
            :title="sheetPinned ? '取消固定（恢复拖动）' : '固定位置（锁定拖动）'"
          >📌</view>
          <view class="boundless-sheet-close" @click.stop="closeSheet" title="关闭">✕</view>
        </view>
      </view>
      <!-- 营运公司已并入标题行（方向徽标右侧），不再单独占行 -->
      <!-- 当前走向：连线行程条（起点→车辆→终点），细线 + 渐进填充代替干巴巴的箭头 -->
      <view class="boundless-sheet-route" v-if="sheetRoute">
        <view class="boundless-sr-end-block boundless-sr-end-start">
          <text class="boundless-sr-k">起点站</text>
          <view class="boundless-sr-v-row">
            <text class="boundless-sr-dot boundless-sr-start"></text>
            <text class="boundless-sr-v" :title="sheetRoute.from">{{ sheetRoute.from }}</text>
          </view>
        </view>
        <view class="boundless-sr-link">
          <view class="boundless-sr-link-line"></view>
          <text class="boundless-sr-link-ico">🚌</text>
        </view>
        <view class="boundless-sr-end-block boundless-sr-end-end">
          <text class="boundless-sr-k">终点站</text>
          <view class="boundless-sr-v-row">
            <text class="boundless-sr-v" :title="sheetRoute.to">{{ sheetRoute.to }}</text>
            <text class="boundless-sr-dot boundless-sr-end"></text>
          </view>
        </view>
      </view>
      <!-- 遥测主带：车速大数字 + 四段分档刻度尺（与车速榜同一套分档色）｜呼吸状态灯 + 状态大字。
           这是这辆车"现在怎么样"的一句话答案，从普通网格里提出来做成主视觉 -->
      <view class="boundless-sheet-tele">
        <view class="boundless-stx-speed">
          <view class="boundless-stx-num-row" :title="'GPS 车速 ' + (selectedBus.gpsSpeed ?? '—') + ' km/h'">
            <text class="boundless-stx-num" :style="{ color: speedBandColor }">{{ selectedBus.gpsSpeed ?? '—' }}</text>
            <text class="boundless-stx-unit">km/h</text>
          </view>
          <view class="boundless-stx-scale" title="速度分档：静止 / 低速 / 中速 / 快速（与车速榜同一套色）">
            <view
              v-for="(band, bi) in cityBands"
              :key="band.key"
              class="boundless-stx-seg"
              :class="{ 'boundless-on': speedBandIdx === bi }"
              :style="{ '--boundless-band': band.color }"
            ></view>
          </view>
          <view class="boundless-stx-band-label">{{ speedBandLabel }}档</view>
        </view>
        <view class="boundless-stx-div"></view>
        <view class="boundless-stx-state">
          <view class="boundless-stx-lamp-wrap">
            <text class="boundless-stx-lamp" :class="busStateCls(selectedBus)" :style="{ '--boundless-lamp': busStateColor }"></text>
          </view>
          <view class="boundless-stx-state-txt">
            <text class="boundless-stx-state-v" :style="{ color: busStateColor }">{{ busStateText(selectedBus) }}</text>
            <text class="boundless-stx-state-k">运行状态</text>
          </view>
        </view>
      </view>
      <!-- 身份档案：三行布局——① 自编号/车型 ② 所在站点（通栏） ③ GPS时间/坐标，统一「标签上 / 值下」，
           车型与所在站点各自独立成格（不再挤在自编号下方）；所在站点口径与实时车辆列表的 📍 nearStopOf 一致 -->
      <view class="boundless-sheet-grid">
        <view class="boundless-sg-cell boundless-sg-col-a">
          <text class="boundless-sg-k">自编号</text>
          <view class="boundless-sg-v boundless-sg-no" :title="busNoText(selectedBus)">{{ busNoText(selectedBus) }}</view>
        </view>
        <view class="boundless-sg-cell boundless-sg-col-b">
          <text class="boundless-sg-k">车型</text>
          <view class="boundless-sg-v boundless-sg-model" :title="busModelText(selectedBus) || '暂无车型数据'">{{ busModelText(selectedBus) || '车型未知' }}</view>
        </view>
        <view class="boundless-sg-cell boundless-sg-cell-wide">
          <text class="boundless-sg-k">所在站点</text>
          <view class="boundless-sg-v boundless-sg-stop boundless-sg-stop-rich" :title="'最近站点：' + nearStopOf(selectedBus)">
            <text class="boundless-sg-stop-name">📍 {{ nearStopOf(selectedBus) }}</text>
            <!-- 临近地铁：与实时车辆列表同一套专用地铁图标与线路色 -->
            <view class="boundless-bus-metro" v-for="t in nearStopTransfers(selectedBus).slice(0, 3)" :key="t.subwayLineNo" :style="metroTagStyle(t)" :title="'临近地铁 ' + t.subwayLineNo + ' 号线'">
              <text class="boundless-metro-ico"></text>
              <text class="boundless-metro-no">{{ t.subwayLineNo }}</text>
            </view>
          </view>
        </view>
        <view class="boundless-sg-cell boundless-sg-col-a">
          <text class="boundless-sg-k">GPS 时间</text>
          <view class="boundless-sg-v boundless-sg-time">{{ selectedBus.time }}</view>
        </view>
        <view class="boundless-sg-cell boundless-sg-col-b">
          <text class="boundless-sg-k">坐标 · GCJ-02</text>
          <view class="boundless-sg-v boundless-sg-coord" :title="busCoord">{{ busCoord }}</view>
        </view>
      </view>
      <view class="boundless-sheet-btns">
        <view class="boundless-sheet-btn boundless-primary" @click="focusBus(selectedBus)" title="居中并把地图放到最大，精确查看这辆车">📍 在地图上定位</view>
        <!-- 全市态下的出口：从一辆车跳到它所属的线路（看得到走向、站点与同线其他车） -->
        <view class="boundless-sheet-btn boundless-go" v-if="cityOn && selectedBus.code" @click="openCityLine(selectedBus)" :title="'切换到 ' + selectedBus.no + ' 路地图'">🗺 打开 {{ selectedBus.no }} 路</view>
      </view>
    </view>

    <!-- 站点详情窗：点站名 / 站点圆点弹出（与车辆详情窗同一套玻璃浮窗与拖拽交互，
         class 保留 bus-sheet 以复用 bindSheetDrag/clampSheetPos 的 DOM 查找；两窗互斥同显） -->
    <view class="boundless-bus-sheet boundless-stop-sheet" v-if="selectedStop" :class="[stopDirCls, { 'boundless-pinned': sheetPinned, 'boundless-dragging': sheetDragging }]" :style="sheetStyle">
      <view
        class="boundless-sheet-head"
        :title="sheetPinned ? '已固定，点 📌 解锁后可拖动' : '按住标题栏拖动窗口'"
        @touchstart.stop="sheetDown"
        @touchmove.stop.prevent="sheetMove"
        @touchend.stop="sheetUp"
        @touchcancel.stop="sheetUp"
      >
        <view class="boundless-sheet-title">
          <text class="boundless-sheet-grip">⣿</text>
          <text class="boundless-sheet-line" :title="selectedStop.name">{{ selectedStop.name }}</text>
          <text class="boundless-sheet-dir" :class="isLoop ? 'boundless-loop' : 'boundless-d' + selectedStop.dir">{{ dirLabel(selectedStop.dir) }}</text>
        </view>
        <view class="boundless-sheet-actions">
          <view
            class="boundless-sheet-pin"
            :class="{ 'boundless-on': sheetPinned }"
            @click.stop="toggleSheetPin"
            :title="sheetPinned ? '取消固定（恢复拖动）' : '固定位置（锁定拖动）'"
          >📌</view>
          <view class="boundless-sheet-close" @click.stop="closeSheet" title="关闭">✕</view>
        </view>
      </view>
      <!-- 方向 / 所属线路 / 换乘条数合并成一行元信息，省掉两行左右分栏 -->
      <view class="boundless-sheet-nav">
        <view class="boundless-sn-btn" v-if="hasAdjNav" :class="{ 'boundless-dis': !hasPrevStop }" @click="hasPrevStop && gotoAdjacentStop(-1)" :title="hasPrevStop ? '上一站' : '已是本方向首站'">
          <text class="boundless-sn-arrow">‹</text><text class="boundless-sn-label">上一站</text>
        </view>
        <view class="boundless-sheet-sub boundless-sn-mid">
          <view class="boundless-ss-tag"><text class="boundless-ss-dot"></text><text class="boundless-ss-tag-t">{{ dirLabel(selectedStop.dir) }} · {{ stopLineLabel }}</text></view>
          <text class="boundless-ss-org">{{ stopLinesBusy ? '匹配中…' : stopLines.length + ' 条可换乘' }}</text>
        </view>
        <view class="boundless-sn-btn" v-if="hasAdjNav" :class="{ 'boundless-dis': !hasNextStop }" @click="hasNextStop && gotoAdjacentStop(1)" :title="hasNextStop ? '下一站' : '已是本方向末站'">
          <text class="boundless-sn-label">下一站</text><text class="boundless-sn-arrow">›</text>
        </view>
      </view>
      <!-- 换乘线路：两列卡片网格。10 条左右一屏看全，不必逐条滚动；
           上排线路号（当前线路琥珀高亮 + 标记），下排「开往 终点站」，完整起讫站留在 title -->
      <view class="boundless-st-list">
        <view
          class="boundless-st-chip"
          v-for="t in stopLines"
          :key="t.no"
          :class="{ 'boundless-cur': t.cur }"
          @click="openStopLine(t)"
          :title="(t.cur ? '当前线路 · ' : '点击切换至 ') + t.no + ' 路（' + (t.start || '?') + ' → ' + (t.end || '?') + '）· ' + (t.company ? t.company.full || t.company.label : '')"
        >
          <view class="boundless-st-top">
            <text class="boundless-st-no">{{ t.no }}</text>
            <!-- 所属营运公司徽标：紧跟在线路号后方，公司色描边 + 半透明底，
                 一眼看出这条换乘线是哪家在跑（公交集团 / 蔡城 / 木兰 / 汉奇） -->
            <view
              class="boundless-org-tag"
              :class="{ 'boundless-foreign': t.orgTag && t.orgTag.isForeign }"
              v-if="t.orgTag"
              :title="t.company.full || t.company.label"
            >
              <image v-if="t.orgTag.isForeign" class="boundless-org-logo" :src="t.orgTag.logo" mode="aspectFit" />
              <text v-else class="boundless-org-no">{{ t.orgTag.no }}</text>
              <text class="boundless-org-name" :title="t.company.label">{{ t.orgTag.short }}</text>
            </view>
            <text class="boundless-st-cur" v-if="t.cur">当前</text>
            <view class="boundless-st-go" v-else>↗</view>
          </view>
          <view class="boundless-st-end" :title="(t.start || '?') + ' → ' + (t.end || '?')">
            <text class="boundless-st-to">开往</text><text class="boundless-st-dest">{{ t.end || '起讫站未知' }}</text>
          </view>
        </view>
        <view class="boundless-st-none" v-if="stopLinesBusy"><text>正在全市线网中匹配途经本站的线路…</text></view>
        <view class="boundless-st-none" v-else-if="!stopLines.length">
          <text>全市线网中未找到其它途经该站的线路</text>
        </view>
      </view>
    </view>

    <!-- 全屏切换（仅嵌入态）：把整块地图从 72vh 宿主里提出来铺满视口；再点一次或按 ESC 退出 -->
    <view class="boundless-fs-btn" v-if="embedded && fsEnabled" @click="toggleFullscreen" :title="isFullscreen ? '退出全屏（ESC）' : '全屏查看'">
      <text class="boundless-fs-ico">{{ isFullscreen ? '⤡' : '⛶' }}</text>
      <text class="boundless-fs-txt">{{ isFullscreen ? '退出全屏' : '全屏' }}</text>
    </view>

  </view>
</template>

<script>
import { markRaw as _markRaw } from 'vue'
import { boundlessFetch, decryptBusId, onBusIdReady, palmFetchRealtime, palmLineNameOf, palmFetchRealtimeFallback } from "../utils/api.ts"
import { isGoodBusNo, ensureOrgIds } from "../utils/busId.ts"
import { fetchRoadRoute } from "../utils/geo.ts"
import { APP_CONFIG, buildLineCode, useNativeMap } from '../config.js'
import { getAmapKey, bumpAmapUsage } from "../utils/settings.ts"
import { assetUrl } from "../utils/asset.ts"
import { distance, build as kdtreeBuild, nearest as kdtreeNearest, estimateDirection, heading } from "../utils/geo.ts"
import { annotateArrival } from "../utils/busArrival.ts"
import { allLines, findLine, isLoopLine, foreignLineOf } from "../utils/lineIndex.ts"
import { createResizable, readPanelPos, writePanelPos, clampPanelPos } from "../utils/panel.ts"
import {
  loadServerSnapshot, loadLastSnapshot, saveSnapshot, snapshotAge, sweepCity,
  findBusByOrgId, searchBusesByOrgSuffix, refreshOrgIds, clusterPoints, SPEED_BANDS, speedBandOf,
  loadCityNet, netSearchLines, bboxIntersects,
} from "../utils/cityBus.ts"
import LinePlan from './LinePlan.vue'
import SpeedRank from './SpeedRank.vue'
import {
  getRefreshSec, onRefreshSecChange,
  accentRgba, getAccent,
  COPY_MODE_OPTS, getCopyMode,
} from "../utils/settings.ts"
import { cleanStops, dedupLegacyStops, pointsOf, fromFlat } from "../utils/routeClean.ts"
import { loadLineAsset, assetDir } from "../utils/lineIndex.ts"
// 渲染层数组每次整体替换、从不就地修改：跳过 Vue 深度代理，减少大数组的响应式开销（卡顿主因之一）。
// 冻结/不可扩展对象无法打标记，原样返回。
const markRaw = (v) => (v && typeof v === 'object' && Object.isExtensible(v) ? _markRaw(v) : v)
import { orgCompanyOf, routeOf } from "../utils/speedRank.ts"
import { formatBusNo, getBusModel, onBusNumberReady, getBrand } from "../utils/busNumber.ts"
import { copyTable } from "../utils/clipboard.ts"
import { orgInfo, COMPANIES, companyKeyOfNo, companyOf } from "../utils/companies.ts"
import FavStar from './FavStar.vue'
import CopyPill from './CopyPill.vue'
// 车辆所在站点缓存：按组件实例隔离（模块级 WeakMap，避免在渲染期往实例上挂未声明属性）
const NEAR_STOP_CACHE = new WeakMap()

// —— 方向配色（全站统一）：上行 = 青蓝，下行 = 玫红 ——
// 色相相隔约 150°，在浅色高德底图与深色自绘画布上都清晰；不依赖红绿对比，色盲用户也能分辨。
// casing/inner 用于原生地图的双层折线（白色外描边 + 方向色主线，路线高亮质感），
// svgStroke 用于自绘走向图，bus 为车辆圆点与车号（同色系提亮，靠白色描边与主线拉开层次）。
// labelText 是站名文字色：取同色系压暗两档，浅色底图上比主线更易读，又仍属于该方向色。
// ⚠ 详情页 line.vue 的线路带、方向徽标必须沿用同一套色，否则两个页面对「上下行」的颜色理解会打架。
const DIR_STYLE = {
  0: { name: '上行', casing: '#FFFFFF', inner: '#06B6D4', svgStroke: '#22D3EE', bus: '#67E8F9', labelText: '#0E7490' },
  1: { name: '下行', casing: '#FFFFFF', inner: '#F43F5E', svgStroke: '#FB7185', bus: '#FDA4AF', labelText: '#BE185D' },
}
// 环形线路专用配色（环线没有上下行）：走向 / 站点 / 车辆统一改用紫罗兰色系，
// 与上行青、下行玫红都明显拉开，避免被误读成某一方向。
const LOOP_STYLE = {
  name: '环形', casing: '#FFFFFF', inner: '#8B5CF6', svgStroke: '#A78BFA', bus: '#C4B5FD', labelText: '#6D28D9',
}
// 刷新间隔（秒）：0 = 手动。全站统一真源在 utils/settings.js，
// 地图页与实时线路 / 账号与设置里的刷新控件共用一份值并即时同步。
// —— 全市实时分布 ——
// 默认：快照由服务端后台每 30 分钟扫描写入 Neon（city-snapshot.yml），前端只读，
// 本地 localStorage 仅作离线兜底；点「刷新快照」时改由本机逐方向向上游重扫（sweepCity）。
// 数据中心开启态：本机记忆。常驻——默认打开，只有点浮窗右上角 ✕ 才清除；
// 切视图 / LineMap 被卸载重建都不该让它自动消失（全市态专属，回到全市态自动复现）
const RANK_OPEN_KEY = 'whbis:rank-open'
// 自编号查车（数据中心第 4 档）的输入值：本机记忆，与面板开合无关
const ORG_INPUT_KEY = 'whbis:org-search-input'
// 数据中心拖动后的位置：复用 panelPos.js 的读写/夹取。
// 面板已从「自由浮窗」改成「全市视图内的集成区」，旧键 rank-card 里存的是浮窗时代
// 的视口坐标（常落在左上），会把集成区拉离布局位。换新键让旧记忆自然失效，
// 用户在新布局里拖过之后才按新坐标定位。
const RANK_POS_KEY = 'city-data-dock'
// 聚合网格边长（px）：原生 marker 是 DOM 节点，成本高→网格稀一点；自绘走 SVG，可以密一点
const CITY_CELL_NATIVE = 52
const CITY_CELL_SVG = 34
// 放大到该级别以上就不再聚合（视野里本来没几辆车，聚合反而遮住个体）
const CITY_CLUSTER_MIN_ZOOM = 15
// 原生 marker id 分段：站点 5000~6999、本线车辆 20000/30000 段，全市车点用 5 万/6 万段避开
const CITY_DOT_ID = 50000
const CITY_CLUSTER_ID = 60000
// —— 全市线网底图的绘制预算 ——
// 远景（整个武汉市）1187 个方向逐条画会生成 1100+ 个 <path>，每次拖帧都要重建一遍 vnode；
// 低于该缩放时按方向色合并成两条巨型 path（全市尺度下网络靠密度表达，单条颜色本来也看不清）
const CITY_NET_FUSE_ZOOM = 12.6
// 线网显示模式：off 关闭 / lite 精简（只画主干+当前视野重点，默认）/ full 全部逐条
const CITY_NET_MODE_KEY = 'whbis:city-net-mode'
const CITY_NET_MODES = ['lite', 'full', 'off']
// 精简模式逐条绘制上限（只突出站点多的主干，其余交给淡色背景纹理）
const CITY_NET_LITE_PATHS = 90
// 近景逐条绘制时的方向数上限（视口裁剪后本就剩不了几条，再多彩虹也会糊成一团）
const CITY_NET_MAX_PATHS = 260
// 单次渲染的投影点预算：超了就按整条线等距抽稀（远景本就看不出弯折）
const CITY_NET_MAX_PTS = 16000
// 原生 <map> 的折线条数上限：uni-h5 每条折线都是独立覆盖物，200 条已明显吃力
const CITY_NET_MAX_NATIVE = 180
// 自编号标签门槛：全市 1300 辆车全标会糊屏，缩放到近景才标且有数量上限
const CITY_TAG_MIN_ZOOM = 13.4
const CITY_TAG_MIN_SCALE = 15.4
const CITY_TAG_MAX = 120
const CN_ORG = ['', '第一', '第二', '第三', '第四', '第五', '第六', '第七', '第八', '第九']
// 行驶状态：到站 / 离站 / 行驶 / 停靠
// 官方 arrived 是快照状态、不是事件：0→1 / 1→0 的跨轮跃变由 busArrival.js 识别为到站/离站事件。
// 跃变（arrivalEvent）优先于本地推算；仅在官方字段缺失或首帧无从比较时，才用位移阈值兜底。
// 「离站」兜底：车辆已离开上一站 > DEPARTED_DIST_THRESHOLD，但仍可能因 GPS 延迟显示速度为 0。
const DEPARTED_DIST_THRESHOLD = 500 // 米：离前一站超过此距离才认为是「已离站」（兜底）

/**
 * 将车位投到路线 polyline，返回沿线累积距离（米）
 * 用于 nearStopOf 和 nearStopData 共享定位逻辑。
 */
function cumDistAlongRoute(segs, lat, lng) {
  if (!segs || segs.length < 2) return null
  let projI = 0, bestD2 = Infinity
  // 遍历路线各相邻线段，寻找与车辆位置投影距离最近的路段
  for (let i = 0; i < segs.length - 1; i++) {
    const a = segs[i], c = segs[i + 1]
    const dx = c.lng - a.lng, dy = c.lat - a.lat
    const len2 = dx * dx + dy * dy
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((lng - a.lng) * dx + (lat - a.lat) * dy) / len2)) : 0
    const px = a.lng + t * dx, py = a.lat + t * dy
    const d2 = (px - lng) ** 2 + (py - lat) ** 2
    // 记录距车辆最近的路段索引及其投影距离
    if (d2 < bestD2) { bestD2 = d2; projI = i }
  }
  // ⚠ 必须统一用米：下面与站点累计里程（haversine 米数）二分比较，
  // 旧版这里直接对经纬度差开方（单位是度），两套单位混用会让站点段定位整体偏移。
  let cum = 0
  // 累加目标路段之前各段里程，得到车位沿线的累计距离
  for (let i = 0; i < projI; i++) {
    const a = segs[i], c = segs[i + 1]
    cum += distance(a.lat, a.lng, c.lat, c.lng)
  }
  {
    const a = segs[projI], c = segs[projI + 1]
    const dx = c.lng - a.lng, dy = c.lat - a.lat
    const len2 = dx * dx + dy * dy
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((lng - a.lng) * dx + (lat - a.lat) * dy) / len2)) : 0
    cum += t * distance(a.lat, a.lng, c.lat, c.lng)
  }
  return cum
}

/**
 * 辅助：route 统一为 [{lat,lng}] 格式
 */
function normSegs(raw) {
  if (!Array.isArray(raw) || raw.length < 2) return null
  const first = raw[0]
  if (Array.isArray(first) && typeof first[0] === 'number') return raw.map(([ll, la]) => ({ lat: la, lng: ll }))
  if (first && typeof first.lat === 'number') return raw
  return null
}

// 计算车辆距前一站、当前站与下一站的距离
function nearStopData(b, stops, route) {
  if (!stops?.length) return { toPrev: Infinity, toCur: Infinity, toNext: Infinity }
  const lat = parseFloat(b.lat) || 0, lng = parseFloat(b.lng) || 0
  const segs = normSegs(route)
  // 用 cumDist 找到站点段 [i, i+1]（与 nearStopOf 同逻辑）
  if (segs) {
    const cum = cumDistAlongRoute(segs, lat, lng)
    // 成功取得沿线累计距离时，用站点累计里程定位所在站段
    if (cum !== null) {
      const cumStops = [0]
      // 逐段累加相邻站点距离，构建站点累计里程数组
      for (let i = 0; i < stops.length - 1; i++) {
        cumStops.push(cumStops[i] + distance(parseFloat(stops[i].latitude), parseFloat(stops[i].longitude), parseFloat(stops[i + 1].latitude), parseFloat(stops[i + 1].longitude)))
      }
      let lo = 0, hi = cumStops.length - 1
      // 二分查找车辆累计距离落在的站点区间索引
      while (lo < hi) { const m = (lo + hi + 1) >> 1; cumStops[m] <= cum ? (lo = m) : (hi = m - 1) }
      const i = lo
      if (i >= stops.length - 1) return { toPrev: Infinity, toCur: Infinity, toNext: Infinity }
      const dI = distance(lat, lng, parseFloat(stops[i].latitude), parseFloat(stops[i].longitude))
      const dIp1 = distance(lat, lng, parseFloat(stops[i + 1].latitude), parseFloat(stops[i + 1].longitude))
      // 若车位在 segment [i,i+1] 但更靠近 i+2，则退化为 i+1 作为当前站
      const dNext = i + 2 < stops.length ? distance(lat, lng, parseFloat(stops[i + 2].latitude), parseFloat(stops[i + 2].longitude)) : Infinity
      return {
        toPrev: dI,
        toCur: dIp1 <= dI ? dIp1 : dI,
        toNext: dNext,
      }
    }
  }
  // 无路线时退化为 haversine 最近站
  let bestI = -1, bestD = Infinity
  // 无路线轨迹时遍历所有站点寻找最近站
  for (let i = 0; i < stops.length; i++) {
    const d = distance(lat, lng, parseFloat(stops[i].latitude), parseFloat(stops[i].longitude))
    // 记录距车辆最近的站点索引及距离
    if (d < bestD) { bestD = d; bestI = i }
  }
  if (bestI < 0) return { toPrev: Infinity, toCur: Infinity, toNext: Infinity }
  return {
    toPrev: bestI > 0 ? distance(lat, lng, parseFloat(stops[bestI - 1].latitude), parseFloat(stops[bestI - 1].longitude)) : Infinity,
    toCur: bestD,
    toNext: bestI < stops.length - 1 ? distance(lat, lng, parseFloat(stops[bestI + 1].latitude), parseFloat(stops[bestI + 1].longitude)) : Infinity,
  }
}
// 依据官方到站跃变、距离与速度判定车辆行驶状态
function busStateOf(b, stops, route) {
  // ① 官方 arrived 的跨轮跃变是本轮权威信号：1→0 即刚离站，不再依赖位移阈值
  if (b.arrivalEvent === 'depart') return '离站'
  if (b.arrivalEvent === 'arrive' || b.arrived === '1') return '到站'
  // ② 首帧 / 官方字段缺失时，退回距离 + 速度推算
  const d = nearStopData(b, stops, route)
  const spd = parseFloat(b.gpsSpeed || 0)
  if (d.toPrev > DEPARTED_DIST_THRESHOLD && d.toCur <= d.toNext) return '离站'
  if (spd === 0) return '停靠'
  return '行驶'
}

// 把点投影到线段数组上，返回最近段索引 bestI 和投影点坐标 proj{Lat,Lng}
function projectOnSegs(segs, lat, lng) {
  let bestDist = Infinity, bestI = -1
  // 遍历线段数组，寻找与给定点投影距离最近的路段
  for (let i = 0; i < segs.length - 1; i++) {
    const a = segs[i], c = segs[i + 1]
    const dx = c.lng - a.lng, dy = c.lat - a.lat
    const len2 = dx * dx + dy * dy
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((lng - a.lng) * dx + (lat - a.lat) * dy) / len2)) : 0
    const projLat = a.lat + t * dy, projLng = a.lng + t * dx
    const d = (projLat - lat) ** 2 + (projLng - lng) ** 2
    // 记录距离最小的路段索引及其投影点
    if (d < bestDist) { bestDist = d; bestI = i }
  }
  if (bestI < 0) return null
  const a = segs[bestI], c = segs[bestI + 1]
  const dx = c.lng - a.lng, dy = c.lat - a.lat
  const len2 = dx * dx + dy * dy
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((lng - a.lng) * dx + (lat - a.lat) * dy) / len2)) : 0
  return { i: bestI, lat: a.lat + t * dy, lng: a.lng + t * dx }
}

// —— 自绘走向图的 Web Mercator 投影工具 ——
// 经纬度 → 单位平面坐标（u/v 均在 0~1），屏幕像素 = (u - cam.u) * 256 * 2^zoom + 屏幕偏移
const mercX = (lng) => (lng + 180) / 360
// 将纬度转换为 Web Mercator 归一化纵坐标
const mercY = (lat) => {
  const r = (lat * Math.PI) / 180
  return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2
}
// 计算指定缩放级别下单世界像素尺寸
const zoomScale = (z) => 256 * Math.pow(2, z)
// Mercator 逆投影：定位时要把"希望车出现的屏幕点"反算成地图中心
const invMercX = (u) => u * 360 - 180
// 将 Web Mercator 归一化纵坐标逆变换为纬度
const invMercY = (v) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180) / Math.PI
// 将数值限制在指定最小值与最大值之间
const clampNum = (v, min, max) => Math.min(max, Math.max(min, v))
// 估算文本像素宽度（font-size 11px：汉字约 11px、数字/拉丁约 7px），用于标签避让碰撞判定
function textW(s) {
  let w = 0
  for (const ch of String(s || '')) w += ch.charCodeAt(0) > 255 ? 11 : 7
  return w
}
// 沿「行驶方向右侧」把整条轨迹平移若干米：上下行同屏时分居道路两侧。
// 不偏移时两条线在多数街道上几乎完全重合，后绘制的一方会把先绘制的整条盖掉，等于看不见下行。
// 经纬度按局部平面近似换算（武汉纬度 30.5°，1° 纬度 ≈ 110.5km、1° 经度 ≈ 95.5km），误差可忽略。
function offsetPolyline(points, meters) {
  if (!meters || points.length < 2) return points
  const ky = 110540
  const kx = 111320 * Math.max(0.2, Math.cos((points[0].latitude * Math.PI) / 180))
  const n = points.length
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)]
    const b = points[Math.min(n - 1, i + 1)]
    const ex = (b.longitude - a.longitude) * kx // 前进方向东分量（米）
    const ey = (b.latitude - a.latitude) * ky   // 前进方向北分量（米）
    const len = Math.hypot(ex, ey) || 1
    // 右手法向量（东, 北）=（hy, -hx）
    return {
      latitude: p.latitude - ((ex / len) * meters) / ky,
      longitude: p.longitude + ((ey / len) * meters) / kx,
    }
  })
}
// 走向路径构造：
// - snapped（已贴路、轨迹点密集）：点够密，直接用直线段连接最自然顺滑，
//   任何曲线插值反而会在每段外鼓、产生波浪式弯折（旧实现的症结）。
// - 非 snapped（站间直连回退、点稀疏）：用 Catmull‑Rom 转贝塞尔的样条，
//   曲线严格经过每个站点、切线连续，把折角圆滑成自然转弯，且不甩头越界。
function smoothPath(pts, snapped) {
  if (!pts.length) return ''
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`
  // 将坐标值格式化为保留一位小数的字符串
  const f = (n) => n.toFixed(1)
  // 已贴路或点数不足时用直线段连接生成路径
  if (snapped || pts.length < 3) {
    let d = `M ${f(pts[0].x)} ${f(pts[0].y)}`
    for (let i = 1; i < pts.length; i++) d += ` L ${f(pts[i].x)} ${f(pts[i].y)}`
    return d
  }
  // Catmull‑Rom：对每段 P[i]→P[i+1] 取控制点 c1/c2（端点钳位），转成三次贝塞尔
  let d = `M ${f(pts[0].x)} ${f(pts[0].y)}`
  // 逐段以 Catmull-Rom 转三次贝塞尔生成平滑曲线路径
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2] || p2
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(p2.x)} ${f(p2.y)}`
  }
  return d
}

// Canvas 化：把 smoothPath / pathOf 产出的 SVG path（仅 M/L/C 三种指令 + 可选 Z）
// 解析成 Canvas 2D 指令。避免依赖 Path2D（App 端 WebView 不一定可用），纯字符串解析。
// 所有坐标都是屏幕像素（renderSchematic 已投影），无需任何坐标变换。
function tracePath(ctx, d) {
  if (!d) return
  // 提取命令字与后面的数值，兼容 "M 1.0 2.0 L 3 4" 与 "M1,2L3,4" 两种写法
  const tokens = String(d).match(/[MLCZ]|-?\d+(?:\.\d+)?/g)
  if (!tokens || !tokens.length) return
  let i = 0
  const num = () => parseFloat(tokens[i++]) || 0
  ctx.beginPath()
  while (i < tokens.length) {
    const cmd = tokens[i++]
    if (cmd === 'M') {
      ctx.moveTo(num(), num())
    } else if (cmd === 'L') {
      ctx.lineTo(num(), num())
    } else if (cmd === 'C') {
      ctx.bezierCurveTo(num(), num(), num(), num(), num(), num())
    } else if (cmd === 'Z') {
      ctx.closePath()
    }
  }
}

// 把屏幕点吸附到折线最近线段的垂足。走向线经过 sideShift 分轨 + 贴路几何重采样后，
// 已经不再穿过站台的原始经纬度投影点，若站点圆点仍用原始坐标画，就会与线路系统性错开
// （弯道 / 上下行同屏时最明显）。超过 maxDist 说明这条走向确实不经过该站点，保留原点，
// 以免把站点硬拽到错误的走廊上掩盖数据问题。
function snapToRoute(pts, x, y, maxDist = 40) {
  if (!pts || pts.length < 2) return null
  let best = null
  let bestD2 = Infinity
  // 遍历折线各线段求点到线段的最近投影垂足
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len2 = dx * dx + dy * dy
    if (len2 < 1e-6) continue
    let t = ((x - a.x) * dx + (y - a.y) * dy) / len2
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const px = a.x + t * dx
    const py = a.y + t * dy
    const d2 = (x - px) * (x - px) + (y - py) * (y - py)
    // 记录距离最近的投影垂足点
    if (d2 < bestD2) {
      bestD2 = d2
      best = { x: px, y: py }
    }
  }
  return best && bestD2 <= maxDist * maxDist ? best : null
}

export default {
  components: { LinePlan, SpeedRank, FavStar, CopyPill },
  props: {
    lineCodeProp: { type: String, default: '' },
    initDirection: { type: Number, default: 0 },
    lineNameProp: { type: String, default: '' },
    embedded: { type: Boolean, default: false },
    // 宿主已把地图铺满整屏时不再需要「全屏查看」键（首页地图视图即如此）
    fsEnabled: { type: Boolean, default: true },
    // 全市模式由宿主的「地图内部模式」驱动（判据只留在宿主一处，组件不再自带开关）
    cityMode: { type: Boolean, default: false },
    // 地图内部模式：'line' 线路走向 / 'city' 全市线网；仅用于模式按钮高亮
    mapMode: { type: String, default: 'line' },
    // 宿主当前顶层视图档位（map / db / fav）：底栏据此决定显隐与高亮
    viewKey: { type: String, default: 'map' },
    // 实时线路面板的开合状态：窗本身由宿主渲染，
    // 这里仅用于底部栏「线路面板」组按钮的高亮
    stopsOpen: { type: Boolean, default: false },
    // 搜索联想下拉展开时隐藏右侧栏（实时车辆 + 发车时刻），避免遮挡候选列表
    hidePanels: { type: Boolean, default: false },
  },
  // 返回组件的初始响应式数据对象
  data() {
    return {
      // 完整编号映射加载版本号（就绪后 ++，触发车辆编号显示刷新）
      mapVersion: 0,
      lineCode: '',
      // 线路号（lineCode 的第二段，双方向编码共用）
      lineNo: '',
      direction: 0,
      lineName: '',
      // 各方向线路基础营运信息（取自线路静态资产 base.earlyHour/lastHour，缺省回退线路库索引）
      lineBaseByDir: { 0: null, 1: null },
      // 搜索框输入的线路号
      searchNo: '',
      // 车辆视角方向：0 上行 / 1 下行 / 2 全部（默认双方向同屏）
      dirFilter: 2,
      // 手机端「实时车辆 / 发车时刻」合用一张卡的分档（纯 UI 态；PC 仍两张卡上下排列）
      busTab: 'bus',
      // 时刻表剩余班次（由 LinePlan count 事件上抛），只用于手机端分档上的数量角标
      planCount: 0,
      // 双方向数据缓存：站点 / 道路吸附轨迹 / 实时车辆
      stopsByDir: { 0: [], 1: [] },
      // 本线路站点加载是否已结束（含「查无此线」的空结果）：用于区分「正在加载」与「线路不存在」
      stopsLoaded: false,
      routeByDir: { 0: [], 1: [] },
      // K-d Tree 索引（按方向）：每方向站点变时重建，查询 nearest 是 O(log N)
      kdtrees: { 0: null, 1: null },
      // 上一帧的车辆位置快照（用于 estimateDirection 的运动向量计算）
      prevBusesByDir: { 0: [], 1: [] },
      // 走向贴路状态：idle 未开始 / loading 计算中 / ok 已贴路 / fail 失败（当前为站间直连）
      routeState: { 0: 'idle', 1: 'idle' },
      // 该方向的贴路几何是否来自静态资产且已贴路（是则跳过运行时 OSRM，避免重复请求）
      assetSnapped: { 0: false, 1: false },
      // 该方向是否已由用户自填高德 KEY 拉到官方公交轨迹（优先于 OSRM，阻止其回写覆盖）
      amapOfficial: { 0: false, 1: false },
      busesByDir: { 0: [], 1: [] },
      // 当前选中查看详情的车辆（null=不显示详情窗）
      selectedBus: null,
      // 实时车辆行·自定义悬浮提示（2026-12-04）：显示的数据（null=不显示）；
      // _busTipPos 是鼠标进入那一刻量好的触发行视口坐标，不放进 busTipData 本身
      // （busTipData 用于模板渲染内容，分开便于 showBusTip 独立更新位置）
      busTipData: null,
      _busTipPos: null,
      // 发车时刻表行·自定义悬浮提示数据（null=不显示），由 LinePlan emit 上抛
      planTipData: null,
      // 详情窗：拖动后的像素位置（null = 用 CSS 默认位置）/ 是否已固定（锁定拖动）/ 是否正在拖动
      sheetPos: null,
      sheetPinned: false,
      sheetDragging: false,
      // 站点详情窗：点站名 / 站点圆点弹出；换乘线路列表由全市线网坐标匹配异步补齐
      selectedStop: null,
      stopLines: [],
      stopLinesBusy: false,
      loading: false,
      // 地图重建键：uni-app H5 的 callout 浮层在标记更新/清空时会泄漏残留，每次刷新后 +1 强制重建地图
      mapKey: 0,
      // 右侧面板折叠状态
      panelCollapsed: false,
      // 实时车辆 + 发车时刻面板是否展开：PC 端首次选线路自动展开，移动端默认收起，
      // 底部栏「实时线路」按钮与实时线路浮窗同开同合（2027-01-02 合并）
      busPanelsOpen: false,
      // 是否已按屏幕宽度初始化过 busPanelsOpen——只在第一次真正拿到线路时判断一次，
      // 之后换线路不重判，避免覆盖用户手动开关过的选择（见 applyHostLine/initBusPanelsOpen）
      _busPanelsInited: false,
      // 刷新间隔（秒）：0 = 手动刷新；其余 = 自动刷新。真源在设置面板，本组件只读跟随
      refreshSec: 0,
      // 原生地图缩放级别（regionchange 时同步，重建地图后保持用户视角）
      mapScale: 13,
      mapCenter: { lat: 30.5, lng: 114.2 },
      // 自绘走向图：画布尺寸(px) / 相机(Web Mercator 单位坐标 u,v + 缩放) / 相机中心屏幕位置
      canvas: { w: 375, h: 667 },
      cam: { u: 0.5, v: 0.4, zoom: 13 },
      projCenter: { x: 187, y: 333 },
      // UI 占位（控制卡 / 右侧面板 / 车速榜 / 图例），用于计算路线可绘制区域
      uiRects: { ctrl: null, side: null, legend: null, rank: null, stage: null },
      // 底部快捷栏实测高度(px)：measureUi 写入，供 fitRect 计算可绘区、CSS 变量供贴底面板避让
      barReserve: 0,
      // 相机是否已按线路自适应过一次（避免 15s 刷新时视图乱跳）
      camInited: false,
      showStopLabels: true,
      // 标准地图底图（高德瓦片，免 Key）：开关 + 当前视口的瓦片列表
      showBaseMap: true,
      tiles: [],
      svgStops: [],
      svgBuses: [],
      svgRoutes: [],
      routeArrows: [],
      gridLines: [],
      // 站名标签（HTML 层渲染，带避让后仅保留不重叠的）
      labelStops: [],
      // 鼠标悬停车辆图标的浮标（{ x, y, no }：x/y 为相对 .page 的像素位）
      hoverTip: null,
      // 嵌入态全屏开关：true 时根节点挂 .fs（fixed 铺满视口）
      isFullscreen: false,
      // 刚定位过的车辆：在自绘图上画一圈扩散波，告诉用户"就是这一个点"
      locatedBus: null,
      // 全市快照内容被就地改写过的计数（refreshOrgIds 不走响应式 setter，靠它推 marker 重算）
      cityDirty: 0,
      // —— 全市实时分布（快照 = 分布图数据源 + 自编号反查索引）——
      cityOn: false,
      // 全市快照拉取中（默认读服务端；手动「刷新快照」时本机逐方向重扫，带进度）
      cityBusy: false,
      // 本机重扫进度（0-100）：仅在手动刷新时非 0，服务端读取用不定长进度条
      cityProgress: 0,
      // 快照里的车辆（已按 busId 去重）
      cityBuses: [],
      // 本轮扫描元信息：{ at, ms, total, done, failed, lines, count, partial }
      cityMeta: null,
      // 车速榜浮窗开关（只在全市态显示，纯本地排序快照，不发额外请求）。
      // 初值从本机恢复：LineMap 常因「未选线路时切出全市视图」被整个卸载，
      // 只靠组件内 data 会丢状态；只有关闭按钮会把它清掉。
      // 常驻：默认打开，只有显式存过 0（用户点过 ✕）才隐藏
      rankOpen: (() => {
        try { return uni.getStorageSync(RANK_OPEN_KEY) !== 0 } catch (e) { return true }
      })(),
      // 榜单是否折叠（由 SpeedRank 抛回）：折叠后只剩标题一条，不该继续占用右侧绘制区
      rankFolded: false,
      // 数据中心拖动后的位置（{x,y} 视口绝对坐标，null=用 CSS 默认定位）
      // 夹取尺寸按 dock 实际宽度（760rpx≈380px）给，别用旧的 720 ——
      // 否则 1440 宽屏下 x 上界被算成 1440-720-6=714，拖到右边的面板 reload 后会被拽回来
      rankPos: clampPanelPos(readPanelPos(RANK_POS_KEY), 380, 600),
      // 自编号查车（数据中心第 4 档）：输入 / 结果 / 提示均为本组件状态
      orgSearchInput: (() => {
        try { return String(uni.getStorageSync(ORG_INPUT_KEY) || '') } catch (e) { return '' }
      })(),
      orgQueryDigits: '',
      orgResults: [],
      orgSearchMsg: '',
      // 查车结果「所处站点」缓存：{ [线路号|方向]: [{stopName,latitude,longitude}] }
      // 站点明细按线路异步加载，命中后回填 b.stopName；复制时数据已就绪，保证富格式在手势栈内同步写入
      orgStopCache: {},
      // 按线路号筛选（缩小到某条线的车，不重新请求）
      cityFilterNo: '',
      // 自绘模式下的全市圆点/聚合团（屏幕坐标，由 renderSchematic 算出）
      cityDots: [],
      // 全市线网走向路径（自绘模式）：[{ key, d, color, w, op }]
      cityNetPaths: [],
      // 线网显示模式：lite（默认，只突出主干）/ full（全部逐条）/ off（关闭线网）
      cityNetMode: 'lite',
      // 全市自编号标签（自绘模式，走 HTML 标签层）：[{ key, x, y, text, color, sel }]
      cityTags: [],
      // 线网统计（只放文案要用的字段；几何本体挂 this._net，5w 个数字进 data 会拖慢每帧）
      cityNetStat: null,
      cityNetBusy: false,
      // 线网就绪计数：_net 非响应式，靠它推原生折线重算
      cityNetTick: 0,
      // 线路号查询命中线网时的条目（统计行要显示它的方向数/站数）
      cityHitLine: null,
      // 编号标签模式：0=关闭 1=仅自编号 2=自编号+线路号（337 · 319N2379）
      cityTagMode: 1,
      // 原生视野变更计数：_view 是普通属性（非响应式），全市聚合要靠它触发重算
      viewTick: 0,
    }
  },
  computed: {
    // 实时车辆行自绘悬浮提示的定位样式：由 showBusTip 取触发行视口坐标写入 _busTipPos，
    // 这里转成 top/left 内联样式；提示框固定挂在触发行右侧，不跟鼠标移动。
    busTipStyle() {
      const p = this._busTipPos
      if (!p) return null
      const vw = (typeof window !== 'undefined' && window.innerWidth) || 375
      const vh = (typeof window !== 'undefined' && window.innerHeight) || 667
      const tipW = 360
      const overflowRight = p.left + tipW > vw - 8
      const left = overflowRight ? Math.max(8, p.left - tipW - 20) : p.left
      // 顶部约束：提示框不会因鼠标靠近屏幕顶部而溢出
      return { top: Math.max(4, p.top) + 'px', left: left + 'px' }
    },
    // 数据中心已集成进全市视图：拖动手柄 `.rk-grip` 仍由 SpeedRank 绑定，
    // 但位置改由外层 dock 承担（卡片本体是流式布局，不能再写 left/top）。
    // 未拖动过时返回 null，走 CSS 默认贴右侧位置；拖动后用视口绝对坐标定位。
    rankDockStyle() {
      if (!this.rankPos) return null
      return { left: this.rankPos.x + 'px', top: this.rankPos.y + 'px', right: 'auto' }
    },
    // 车速分档颜色：与车速榜 SPEED_BANDS 同一套色（灰/绿/amber/红），一眼看出快慢
    speedBandColor() {
      const v = Number(this.selectedBus && this.selectedBus.gpsSpeed) || 0
      const band = speedBandOf(v)
      return SPEED_BANDS[band] ? SPEED_BANDS[band].color : '#e2e8f0'
    },
    // 车速分档下标 / 标签：遥测主带刻度尺高亮当前档位
    speedBandIdx() {
      return speedBandOf(Number(this.selectedBus && this.selectedBus.gpsSpeed) || 0)
    },
    // 返回当前选中车辆车速所属分档的文字标签
    speedBandLabel() {
      const b = SPEED_BANDS[this.speedBandIdx]
      return b ? b.label : '—'
    },
    // 车辆窗方向类：顶缘方向光线 / 走向线颜色随上行青蓝、下行玫红、环线紫罗兰。
    // 全市态点开别线的车时宿主 lineName 为空，按车辆自己的线路号补判环线
    // 站点窗与车辆窗同一套方向语言：顶部发光条 / 徽标 / 强调色随上行·下行·环线切换
    stopDirCls() {
      const s = this.selectedStop
      if (!s) return ''
      if (this.isLoop) return 'boundless-dir-loop'
      return s.dir === 1 ? 'boundless-dir-1' : 'boundless-dir-0'
    },
    // 站点导航：idx 存在才整体渲染「上一站/下一站」导航键（旧入口缺失 idx 时不显示两个无意义空壳）
    hasAdjNav() {
      return Number.isInteger(this.selectedStop && this.selectedStop.idx)
    },
    // 「上一站 / 下一站」按钮是否可用：已到该方向站点序列的首/末站时禁用（置灰不可点）
    hasPrevStop() {
      const s = this.selectedStop
      return !!(s && Number.isInteger(s.idx) && s.idx > 0)
    },
    // 判断当前站点是否还存在下一站可供导航
    hasNextStop() {
      const s = this.selectedStop
      if (!s || !Number.isInteger(s.idx)) return false
      const stops = this.stopsByDir[s.dir] || []
      return s.idx < stops.length - 1
    },
    // 返回详情窗方向徽标的样式类
    sheetDirCls() {
      const b = this.selectedBus
      if (!b) return ''
      if (this.isLoop || isLoopLine(b.no)) return 'boundless-dir-loop'
      return b.dir === 1 ? 'boundless-dir-1' : 'boundless-dir-0'
    },
    // 运行状态颜色：到站=绿 / 离站=橙 / 行驶=青 / 停靠=琥珀，与自编号、车速同一套大字+配色模式
    busStateColor() {
      const s = busStateOf(this.selectedBus, this.stopsByDir[this.selectedBus.dir], this.routeByDir[this.selectedBus.dir])
      return s === '到站' ? '#6ee7b7' : s === '离站' || s === '已离站' ? '#fb923c' : s === '行驶' ? '#67e8f9' : '#fcd34d'
    },
    // 当前线路的公司 key：外部台账显式标注优先，否则按号段推断
    currentCompanyKey() {
      // 线路号以当前展示名为主
      const no = this.lineName || this.lineNo
      // 外部线路台账行（可能带显式 companyKey）
      const info = foreignLineOf(no)
      // 台账标注优先，缺失时回退号段推断
      return (info && info.companyKey) || companyKeyOfNo(no)
    },
    // 当前线路是否为「非集团线路」（蔡城 / 木兰 / 汉奇 / 新洲 / 协力）
    isForeignLine() {
      // 线路号可能不带 Z/P/C 等前缀（如「旅游专线-…」），优先查外部线路台账
      const no = this.lineName || this.lineNo
      return !!foreignLineOf(no) || companyKeyOfNo(no) !== 'JT'
    },
    // 当前非集团线路是否尝试掌上公交实时车辆（非集团线路统一走掌上公交）
    palmRealtime() {
      // 掌上公交是蔡城 / 木兰 / 汉奇 / 新洲唯一的实时车辆来源；
      // 未收录或当前无车时接口返回空列表，由空态提示兜底
      return this.isForeignLine
    },
    // 掌上公交查询用的完整线路名（如「Z211路-新洲公交」）
    palmLineName() {
      const info = findLine(this.lineNo) || findLine(this.lineName)
      return palmLineNameOf(this.lineNo || this.lineName, info)
    },
    // 非集团线路的公司信息（Logo / 名称 / 颜色），供控制卡徽标与收藏按钮使用
    foreignCompany() {
      if (!this.isForeignLine) return null
      const no = this.lineName || this.lineNo
      return orgInfo({ no, companyKey: this.currentCompanyKey }) ||
        { key: '', label: '其它公交', color: COMPANIES.JT.color, logo: COMPANIES.JT.logo }
    },
    // 返回所选车辆所属公司的徽标地址
    companyLogo() {
      const c = this.foreignCompany
      return c && c.logo ? assetUrl(c.logo) : ''
    },
    // 控制卡上的公司徽标：非集团线路来自高德静态数据、没有实时车辆，
    // operatorCompanies 恒为空，这里直接取公司字典里的徽标（集团线不走这条，避免重复）
    orgBadge() {
      return this.isForeignLine ? this.foreignCompany : null
    },
    // 控制卡徽标的图片地址：公司字典里是站点根路径（/static/...），必须经 assetUrl 拼上 h5 base，否则子路径部署下 404、图标空白
    orgBadgeLogo() {
      const b = this.orgBadge
      return b && b.logo ? assetUrl(b.logo) : ''
    },
    // 全市公交「已筛选」芯片的收藏摘要
    cityFavLine() {
      // 线路号字符串
      const no = String(this.cityFilterNo || '').trim()
      // 非集团线路的公司归属以台账为准（P 前缀由木兰 / 协力共用），未收录再按号段推断
      const companyKey = (foreignLineOf(no) || {}).companyKey || companyKeyOfNo(no)
      // 收藏摘要与其它入口保持同构
      return { no, code: no, name: no, companyKey }
    },
    // 收藏按钮的线路摘要（起讫站从当前方向的站点序列首末取）
    favLine() {
      const no = this.lineName || this.lineNo
      const stops = this.stopsByDir[this.direction] || []
      return {
        no, code: this.lineNo || no, name: no,
        start: stops.length ? (stops[0].stopName || '') : '',
        end: stops.length ? (stops[stops.length - 1].stopName || '') : '',
        companyKey: this.isForeignLine ? this.currentCompanyKey : 'JT',
        org: this.foreignCompany ? this.foreignCompany.full : '',
      }
    },
    // 宿主是否注入了 top 插槽
    hasTopSlot() {
      return !!this.$slots.top
    },
    // 渲染方式由「地图服务设置」决定：选"走向图"时即使填了 Key 也用自绘；
    // 未设置时按有无 Key 自动选择（保持旧行为）
    useMap() {
      return useNativeMap()
    },
    // 当前在线车辆的身份标识集合（busId MD5 + 还原的纯数字自编号），传给发车时刻面板：
    // 班次若能在此集合命中，说明车已实际在线运行（可能提前发出），不再标「待发」。
    onlineBusKeys() {
      const keys = []
      // 遍历上下行两个方向收集在线车辆标识
      for (const d of [0, 1]) {
        for (const b of (this.busesByDir[d] || [])) {
          if (b.busId) keys.push(b.busId)
          if (b.orgId) keys.push(b.orgId)
        }
      }
      return keys
    },
    // 发车时刻面板是否显示：非集团线路没有待发时刻，整块不占位
    planVisible() {
      return !this.isForeignLine
    },
    // 当前视角方向下的车辆列表（元素含 dir 字段 0/1）
    shownBuses() {
      const all = [...this.busesByDir[0], ...this.busesByDir[1]]
      return this.dirFilter === 2 ? all : all.filter((b) => b.dir === this.dirFilter)
    },
    // 按方向分组（参考发车时刻的分组方式）：全部视角分上行/下行两组，单方向只一组；空组不渲染。
    // 环形线没有上下行之分，直接合成一组，组名「环形」。
    groupedBuses() {
      // 环形线路不区分上下行时合并为单一分组
      if (this.isLoop) {
        const buses = [...this.busesByDir[0], ...this.busesByDir[1]]
        return buses.length ? [{ dir: 0, name: '环形', loop: true, buses }] : []
      }
      const name = { 0: '上行', 1: '下行' }
      const dirs = this.dirFilter === 2 ? [0, 1] : [this.dirFilter]
      return dirs
        .map((d) => ({ dir: d, name: name[d], buses: this.busesByDir[d] || [] }))
        .filter((g) => g.buses.length)
    },
    // 当前线路的开班 / 收班时间：优先取当前视角方向的线路资产 base，缺失回退线路库索引（early/last）
    lineHours() {
      const dirs = this.dirFilter === 2 ? [0, 1] : [this.dirFilter]
      let early = ''
      let last = ''
      // 逐个方向读取资产基础信息，首个非空值作为线路时间
      for (const d of dirs) {
        const base = this.lineBaseByDir[d]
        if (base) {
          if (!early) early = String(base.earlyHour || base.early || '').trim()
          if (!last) last = String(base.lastHour || base.last || '').trim()
        }
      }
      const hit = findLine(this.lineNo || this.lineName || '')
      if (!early) early = String((hit && hit.early) || '').trim()
      if (!last) last = String((hit && hit.last) || '').trim()
      return { early: early || '--', last: last || '--', ready: !!(early || last) }
    },
    // 是否环形线路（408内环/外环…）：无上下行，换独立配色、隐藏方向切换、时刻表用「环形」
    isLoop() {
      return isLoopLine(this.lineName || this.lineNo)
    },
    // 返回方向筛选按钮上显示的当前文字
    dirFilterLabel() {
      return this.dirFilter === 2 ? '全部' : DIR_STYLE[this.dirFilter].name
    },
    // 方向单按钮上显示的当前模式：双向 / 仅上行 / 仅下行
    dirModeText() {
      return this.dirFilter === 0 ? '仅上行' : this.dirFilter === 1 ? '仅下行' : '双向'
    },
    // 刷新按钮悬停提示：说明当前间隔档位与全局设置入口（间隔不再在按钮上切换）
    refreshTitle() {
      const cur = this.refreshSec > 0 ? `当前每 ${this.refreshSec} 秒自动刷新` : '当前为手动刷新'
      return `立即刷新（${cur}，间隔可在「账号与设置 → 刷新间隔」修改）`
    },
    // 导出按钮悬停提示：说明当前导出档位与切换入口（档位不再在按钮上切换）
    exportTitle() {
      // 没有在线车辆时提示无可导出内容
      if (!this.shownBuses.length) return '当前没有可导出的内容'
      // 取当前档位文案，找不到时回退第一项
      const cur = COPY_MODE_OPTS.find((o) => o.key === getCopyMode()) || COPY_MODE_OPTS[0]
      return `按「${cur.label}」方式导出（方式可在「账号与设置 → 导出方式」切换）`
    },
    // 走向尚未贴路时的提示（初屏/服务故障时画的是站间直连，必须说明白）
    routeAlert() {
      const s = this.routeState
      if (s[0] === 'loading' || s[1] === 'loading') return '走向贴路计算中…（当前为站间直连，稍后自动替换）'
      const failed = ['fail'].includes(s[0]) && ['fail'].includes(s[1])
      if (failed) return '贴路服务暂不可用，当前为站间直连；可点"刷新"重试'
      return ''
    },
    // 详情窗标题：优先显示这辆车自己的线路号；只有「车辆确实属于当前线路」时才用
    // this.lineName（展示名更完整）。不能无条件用 lineName——线路态下车速榜/线路榜允许
    // 查询并直接点开「当前线路之外」的车（见上方修复说明），那时 lineName 是别的线路。
    // 实时车辆行·自定义悬浮提示的定位样式（2026-12-04）：固定定位 + 视口边界保护，
    // 贴在触发行右侧；如果右侧空间不够（贴近窄屏/控制卡右边缘），翻到左侧显示，
    // 避免提示框被裁出屏幕看不全
    busTipStyle() {
      const pos = this._busTipPos
      if (!pos) return {}
      const vw = (typeof window !== 'undefined' && window.innerWidth) || 375
      const vh = (typeof window !== 'undefined' && window.innerHeight) || 667
      const tipW = 360 // 预估宽度（px），与 CSS 里 .bus-tip 的 width 对应
      const overflowRight = pos.left + tipW > vw - 8
      const left = overflowRight ? Math.max(8, pos.left - tipW - 20) : pos.left
      // 顶部约束：提示框不会因鼠标靠近屏幕顶部而溢出
      return { top: Math.max(4, pos.top) + 'px', left: left + 'px' }
    },
    // 发车时刻表行·悬停提示定位：同 busTipStyle 逻辑
    planTipStyle() {
      const d = this.planTipData
      if (!d || !d.pos) return {}
      const vw = (typeof window !== 'undefined' && window.innerWidth) || 375
      const vh = (typeof window !== 'undefined' && window.innerHeight) || 667
      const tipW = 360
      const overflowRight = d.pos.left + tipW > vw - 8
      const left = overflowRight ? Math.max(8, d.pos.left - tipW - 20) : d.pos.left
      // 顶部约束：提示框不会因鼠标靠近屏幕顶部而溢出
      return { top: Math.max(4, d.pos.top) + 'px', left: left + 'px' }
    },
    // 返回车辆详情窗显示的标题
    sheetTitle() {
      const busNo = (this.selectedBus && this.selectedBus.no) || ''
      if (this.cityOn) return busNo
      if (busNo && String(busNo) !== String(this.lineNo || '')) return busNo
      return this.lineName
    },
    // 详情窗标题的环线判定：同一个 bug 根因——sheetDirCls 已经用 isLoopLine(b.no) 兜底
    // 过「车辆不属于当前线路」的情况，标题栏的 sheet-dir class 之前直接写裸 isLoop，
    // 没有这层防护，同样会在「线路态下查看别的线路的车」时判错。跟 sheetDirCls 保持同一逻辑。
    sheetIsLoop() {
      const b = this.selectedBus
      if (!b) return this.isLoop
      return this.isLoop || isLoopLine(b.no)
    },
    // 详情窗「当前走向」：这辆车所属方向的起点站 → 终点站。
    // 优先取已加载的该方向站点明细（API/静态资产，最准）；没加载过（如全市态
    // 从车点直接点开、还没进过这条线）就退回本地静态索引 lines.json，
    // routeOf 会按方向反转下行，保证「上行 A→B / 下行 B→A」不会写反。
    sheetRoute() {
      const b = this.selectedBus
      if (!b) return null
      const dir = Number(b.dir)
      const d = dir === 0 || dir === 1 ? dir : Number(this.direction || 0)
      const no = (b.no != null && b.no !== '') ? b.no : this.lineNo
      // stopsByDir 属于 this.lineNo 这条线。全市态点开别线的车时它不会清空，
      // 必须先比对线路号，否则会把上一条线的起讫站安到这辆车上。
      const sameLine = String(no) === String(this.lineNo || '')
      const arr = sameLine ? (this.stopsByDir[d] || []) : []
      // 站点序列充足时取首末站作为详情窗起讫站
      if (arr.length > 1) {
        const from = String(arr[0].stopName || '').trim()
        const to = String(arr[arr.length - 1].stopName || '').trim()
        if (from && to) return { dir: d, from, to }
      }
      const rt = routeOf(no, d)
      return rt.known ? { dir: d, from: rt.from, to: rt.to } : null
    },
    // 详情窗坐标：接口给的是 17 位小数，横排必然折行。收敛到 6 位（≈0.1m，
    // 已高于 GPS 定位精度），用等宽数字单行展示，完整原始值仍可从别处复制。
    busCoord() {
      const b = this.selectedBus
      if (!b) return ''
      // 将经纬度数值格式化为保留六位小数的字符串
      const f = (v) => {
        const n = Number(v)
        return isFinite(n) && n !== 0 ? n.toFixed(6) : '—'
      }
      return `${f(b.lng)}, ${f(b.lat)}`
    },
    // 站点窗元信息里的线路名：宿主有时传「337」、有时传「337路」，统一只加一次「路」；
    // 环线（408内环/外环等）名称已含方向语素，不再追加「路」
    stopLineLabel() {
      const s = String(this.lineName || this.lineNo || '').trim()
      if (!s || /路$/.test(s) || /(内环|外环|内线|外线)$/.test(s)) return s
      return `${s} 路`
    },
    // —— 全市实时分布 ——
    // 快照里经线路筛选后的车辆（纯本地过滤，不发请求）
    cityShown() {
      if (!this.cityOn) return []
      const q = String(this.cityFilterNo || '').trim()
      if (!q) return this.cityBuses
      return this.cityBuses.filter((b) => String(b.no).includes(q) || String(b.lineName || '').includes(q))
    },
    // 聚合团的车辆数标签：SVG 里的 <text> 渲染不出来，单独走 HTML 标签层
    cityCounts() {
      return this.cityDots.filter((d) => !d.bus)
    },
    // 返回车速分档配置供全市视图标签着色使用
    cityBands() {
      return SPEED_BANDS
    },
    // 统计区的三个指标格：把一句话拆成「数字 + 标签」，读取中把主格换成「读取中」
    cityFig() {
      const m = this.cityMeta
      // 读取快照时根据本机重扫进度切换主格显示文案
      if (this.cityBusy) {
        // 本机重扫有逐方向进度，主格直接显示百分比；读服务端快照仍是不定长「读取中」
        if (this.cityProgress) {
          return { count: m ? m.count : '…', lines: m ? m.lines : '—', main: this.cityProgress + '%', sub: '', lab: '本机重扫' }
        }
        return { count: m ? m.count : '…', lines: m ? m.lines : '—', main: '读取中', sub: '', lab: '服务端快照' }
      }
      if (!m) return { count: '—', lines: '—', main: '—', sub: '', lab: '个方向' }
      return { count: m.count, lines: m.lines, main: m.done, sub: '/ ' + m.total, lab: '个方向' }
    },
    // 时间戳只留"什么时候"，耗时是开发指标（已写在完成 toast 里），不占用户一行
    cityStampText() {
      const m = this.cityMeta
      if (!m) return '尚未拉取'
      const at = new Date(m.at)
      // 将时间数值补零格式化为两位数字符串
      const hh = (n) => String(n).padStart(2, '0')
      return `${hh(at.getHours())}:${hh(at.getMinutes())}:${hh(at.getSeconds())} 更新`
    },
    // 需要用户动手的异常单独成行（琥珀色），不再混在统计里被当成普通数字扫过去
    cityWarnText() {
      const m = this.cityMeta
      if (!m) return '服务端每 30 分钟更新一次全市快照'
      const bits = []
      if (m.partial) bits.push(`本轮 ${m.failed || 0} 个方向未采到，数据仅供参考`)
      const age = Math.round(snapshotAge(m) / 60000)
      if (age >= 45) bits.push(`快照已过 ${age} 分钟，位置仅供参考`)
      return bits.join(' · ')
    },
    // 编号标签按钮标签：三档循环
    cityTagModeLabel() {
      return ['关闭', '自编号', '自编号+线路号+方向'][this.cityTagMode] || '编号标签'
    },
    // 返回线网显示模式按钮上的文字
    cityNetModeLabel() {
      return this.cityNetMode === 'lite' ? '线网·精简' : this.cityNetMode === 'full' ? '线网·全部' : '线网·关闭'
    },
    // 线网底图的状态文案（原生模式下要明说「视野内只绘这么多条」，否则用户会以为全市只这些线）
    cityNetNote() {
      if (this.cityNetBusy) return '线网底图加载中…'
      const st = this.cityNetStat
      if (!st) return '线网底图缺失（跑 npm run scan:net 生成）'
      // 线路筛选命中线网时返回该线路的方向数与站数文案
      if (this.cityFilterNo && this.cityHitLine) {
        const d = this.cityHitLine.dirs.length
        return `${this.cityHitLine.no} · ${d} 方向 · 最多 ${this.cityHitLine.stops} 站`
      }
      if (this.cityFilterNo) return `筛选「${this.cityFilterNo}」· 无走向数据`
      if (this.useMap) return `线网 ${st.count} 条（视野内最多绘 ${CITY_NET_MAX_NATIVE} 条）`
      return `线网 ${st.count} 条 · ${st.dirCount} 方向 · ${st.stopCount} 站`
    },
    // 地图标记：站点（圆点 + 站名常显）+ 车辆（七行信息卡分色）；用 computed 以便自编号字典就绪后自动刷新
    markers() {
      // 全市态：整张地图只放车点（裁剪 + 聚合后），站点与本线车辆全部让位
      if (this.cityOn) return this.cityNativeMarkers()
      const dirs = this.dirFilter === 2 ? [0, 1] : [this.dirFilter]
      const STOP_ID = 5000
      const stopMarkers = []
      dirs.forEach((dir) => {
        const st = this.routeStyle(dir)
        const total = (this.stopsByDir[dir] || []).length
        ;(this.stopsByDir[dir] || []).forEach((s, i) => {
          // API 坐标已是 GCJ-02，直接使用，切勿再转（否则整体偏移数百米）
          const lat = parseFloat(s.latitude)
          const lng = parseFloat(s.longitude)
          if (isNaN(lat) || isNaN(lng)) return
          // 首末站用实心大圆突出终点，中间站用白心圆环：密集路段不再糊成一条深色带
          const isEnd = i === 0 || i === total - 1
          const stopMarker = {
            id: STOP_ID + dir * 1000 + i,
            latitude: lat,
            longitude: lng,
            // 不传 title：uni-h5 会把 title 当成 callout 内容，虽然默认隐藏，
            // 但 MapMarker 的 click 监听会 callout.visible = !visible —— 点一下就冒出一个白框盖住站名。站名已由 label 渲染。
            iconPath: assetUrl(isEnd ? `/static/img/map/stop-end-${dir}.png` : `/static/img/map/stop-dot-${dir}.png`),
            // 11px 在整线视野（scale ~13）下几乎看不见，提到 13px；首末站 19px 保持明显加重
            width: isEnd ? 19 : 13,
            height: isEnd ? 19 : 13,
          }
          // 站名开关：关闭时不挂 label，让工具行「站名」在原生模式下也能显隐站名贴片
          if (this.showStopLabels) {
            // 起点 / 终点加「起·/终·」前缀（绿/琥珀语义同自绘模式，marker 图标保持方向色）
            const endPrefix = isEnd ? (i === 0 ? '起' : '终') + '·' : ''
            stopMarker.label = {
              content: endPrefix + s.stopName,
              // 站点文字跟随方向色（青蓝/玫红），与参考图一致；底色近纯白保证浅色底图上可读
              color: st.labelText,
              fontSize: 10,
              borderRadius: 8,
              bgColor: 'rgba(255, 255, 255, 0.97)',
              padding: 4,
              textAlign: 'center',
              // uni-h5 的 label 会按方向色描一圈边，与参考图冲突；显式置透明
              borderColor: 'rgba(0, 0, 0, 0)',
              borderWidth: 0,
            }
          }
          stopMarkers.push(stopMarker)
        })
      })
      const busMarkers = []
      dirs.forEach((dir) => {
        ;(this.busesByDir[dir] || []).forEach((b, idx) => {
          // 键名必须是 latitude/longitude（否则地图内部 LngLat 报错会中断后续渲染）
          busMarkers.push({
            id: (dir + 2) * 10000 + idx,
            latitude: b.lat,
            longitude: b.lng,
            iconPath: assetUrl(`/static/img/map/bus-live-${dir}.png`),
            width: 30,
            height: 30,
            // 不给 marker 挂 callout，也**不能传 title**：uni-h5 的 MapMarker 会在点击时
            // 把 title 生成的 callout 切到可见（callout.visible = !visible），
            // 于是每点一次车图标，车头上方就多出一个"337 3240"白框，直到地图重建才消失。
            // 线路号/自编号/上下行/车速等只在详情浮窗里展示。
          })
        })
      })
      // 站点在下、车辆在上
      return [...stopMarkers, ...busMarkers]
    },
    // 营运走向：优先用道路吸附轨迹，取不到时回退站点直线
    // 每方向两层：白色外描边 + 方向色主线；下行主线用虚线，与上行贴近时也能分辨
    // 注意绘制顺序：先铺完所有外描边再画主线，否则后画方向的粗外描边会把先画方向的主线整条盖住
    polylines() {
      if (this.cityOn) return this.cityNativeNet()
      const dirs = this.dirFilter === 2 ? [0, 1] : [this.dirFilter]
      const split = dirs.length > 1 ? 14 : 0
      const sameDir = dirs.length > 1 && this.routeSameDirection()
      const casings = []
      const lines = []
      dirs.forEach((dir) => {
        let points = this.routeByDir[dir] || []
        // 道路轨迹点不足时回退为站点直线坐标
        if (points.length < 2) {
          // API 坐标已是 GCJ-02，直接用于连线
          points = (this.stopsByDir[dir] || [])
            .map((s) => ({ latitude: parseFloat(s.latitude), longitude: parseFloat(s.longitude) }))
            .filter((p) => !isNaN(p.latitude) && !isNaN(p.longitude))
        }
        if (points.length < 2) return
        // 同向重合时 dir1 反向偏移，两条折线分居两侧（与自绘 sideShift 兜底一致）
        const pts = offsetPolyline(points, sameDir && dir === 1 ? -split : split)
        const st = this.routeStyle(dir)
        casings.push({ points: pts, color: st.casing, width: 9, arrowLine: false })      // 白色外描边
        // 主线统一用提亮一档的 direction 色（与自绘 svgStroke 同源）。
        // 不再给下行加 dottedLine：玫红虚线压在同一条走廊上会与青蓝主线互相打架，
        // 方向靠 14m 分轨偏移 + 色相已经能分清。
        lines.push({ points: pts, color: st.svgStroke, width: 5, arrowLine: true })
      })
      return [...casings, ...lines]
    },
    // 全市态的原生折线：视野裁剪 + 条数封顶。
    // uni-h5 每条折线都是一个独立覆盖物，1000 多条会把地图彻底拖死，所以只绘视野内的前 180 条
    // （统计行会明说这个上限，不让用户误以为全市就这些线；完整线网请用"走向图"渲染方式）
    cityNativeNet() {
      void this.viewTick
      void this.cityNetTick
      void this.cityDirty
      const net = this._net
      if (!net || this.cityNetMode === 'off') return []
      const vp = this._cityViewport()
      const rect = this._cityRect(vp.w, vp.h)
      // lite 模式只绘站数最多的主干（原生覆盖物成本高，比自绘更该收敛）
      const cap = this.cityNetMode === 'lite' && !this.cityFilterNo ? Math.min(CITY_NET_LITE_PATHS, CITY_NET_MAX_NATIVE) : CITY_NET_MAX_NATIVE
      let dirs = this.pickCityDirs(rect, cap)
      // 精简模式下无筛选且方向较多时按站数截取主干方向
      if (this.cityNetMode === 'lite' && !this.cityFilterNo && dirs.length > 2) {
        dirs = [...dirs].sort((a, b) => b.n - a.n).slice(0, cap)
      }
      const out = []
      // 遍历筛选出的方向逐条构造全市折线
      for (const d of dirs) {
        if (d.n < 2) continue
        const step = Math.max(1, Math.ceil(d.n / 80))
        const points = []
        // 按 parts（[from,to] 索引对）分段：跳变（飞线）处拆成多条折线，不跨段硬连
        const parts = d.parts || [[0, d.n - 1]]
        const st = DIR_STYLE[d.dir]
        // 按 [起点,终点] 索引对分段构造折线，跳变处拆开
        for (const [from, to] of parts) {
          if (to - from < 1) continue
          const pts = []
          for (let i = from; i <= to; i += step) pts.push({ latitude: d.p[i * 2 + 1], longitude: d.p[i * 2] })
          if ((to - from) % step !== 0) pts.push({ latitude: d.p[to * 2 + 1], longitude: d.p[to * 2] })
          if (pts.length < 2) continue
          out.push({ points: pts, color: st.inner, width: this.cityFilterNo ? 5 : 2, arrowLine: false, dottedLine: !!d.suspect })
        }
      }
      return out
    },
    // 线路号是否在名称后追加「路」单位：环线（408内环 / 外环 / 内线 / 外线）名称已含方向语素，
    // 再追加会变成「408内环路」；新洲 Z 线（Z211路）名称已含「路」，再追加会变成「Z211路路」，
    // 故已有「路」结尾时同样不追加
    roadUnit() {
      const nm = String(this.lineName || '').trim()
      return !/(内环|外环|内线|外线|路)$/.test(nm)
    },
    // 所属营运公司：由在线车辆自编号（orgId，纯数字）首位推断，1 → 第一营运公司，依次类推
    operatorCompanies() {
      const set = new Set()
      this.shownBuses.forEach((b) => {
        // 掌上公交车辆编号不是集团自编号，跳过首位推断
        if (b.fromPalm) return
        const d = String(b.orgId || '').charAt(0)
        if (d >= '1' && d <= '9') set.add(Number(d))
      })
      return [...set]
        .sort((a, b) => a - b)
        // short 用于控制卡里的徽标（一行放不下全名，全名留给 title / 车辆详情窗）
        // 展示口径：只用单字序号「一公司 / 二公司」，去掉「第」；全名仍保留「第一营运公司」供 title
        .map((no) => ({ no, short: `${CN_ORG[no].replace(/^第/, '')}公司`, label: `武汉公交集团${CN_ORG[no]}营运公司` }))
    },
    // 车辆详情窗的所属公司徽标：与实时车辆面板同款（圆形序号 + 短名）。
    // 非集团线路（无 orgId 首位数字）走公司字典徽标，保证每辆车都有归属。
    selectedBusOrg() {
      const b = this.selectedBus
      if (!b) return null
      // 掌上公交车辆不套集团营运公司，直接显示非集团徽标
      if (b.fromPalm) {
        const badge = this.orgBadge
        return badge ? { no: '', short: badge.label, label: badge.full, foreign: true } : { no: '', short: '掌上公交', label: '掌上公交（非集团车辆）', foreign: true }
      }
      const d = String(b.orgId || '').charAt(0)
      // 自编号首位为 1-9 时按序号构造所属公司徽标
      if (d >= '1' && d <= '9') {
        const no = Number(d)
        return { no, short: `${CN_ORG[no].replace(/^第/, '')}公司`, label: `武汉公交集团${CN_ORG[no]}营运公司`, foreign: false }
      }
      const badge = this.orgBadge
      if (badge) return { no: '', short: badge.label, label: badge.full, foreign: true }
      return null
    },
    // 详情窗位置：拖动过后用 left/top 绝对定位（覆盖默认的居中贴底）
    sheetStyle() {
      if (!this.sheetPos) return null
      return {
        left: this.sheetPos.x + 'px',
        top: this.sheetPos.y + 'px',
        bottom: 'auto',
        transform: 'none',
      }
    },
    // 移动端浮窗统一下移到控制卡下方：控制卡在窄屏是通栏，固定 top:24rpx 会盖住输入面板。
    // 用实测高度算出相对本组件根节点的偏移，写成 CSS 变量供车速榜 / 查车窗共用；
    // 用户手动拖过位置的窗由各自内联 style 优先，不受影响。
    panelFlowStyle() {
      const c = this.uiRects.ctrl
      const stage = this.uiRects.stage
      if (!c || !stage) return null
      return { '--boundless-whbis-float-top': Math.max(12, Math.round(c.bottom - stage.top + 12)) + 'px' }
    },
  },
  watch: {
    // 详情窗出现后给标题栏挂上原生鼠标拖动（uni-app 对 view 的 mouse 事件绑定不可靠）
    selectedBus(v) {
      if (v) this.$nextTick(() => this.bindSheetDrag())
      else this.unbindSheetDrag()
    },
    // 站点窗与车辆窗共用同一套拖拽绑定（两窗互斥同显，querySelector 只会命中在屏的那扇）
    selectedStop(v) {
      if (v) this.$nextTick(() => this.bindSheetDrag())
      else this.unbindSheetDrag()
    },
    // 地图重建（刷新 / 换方向 / 定位）会换掉 DOM，悬停监听要重新挂到新节点上
    mapKey() {
      this.$nextTick(() => this.bindHover())
    },
    // 仿真站牌面板已撤销，画布不再有站牌层，无需手势切换
    // 侧栏（实时车辆 + 发车时刻）随「全市 / 单线路」视图切换而销毁重建，
    // 重建后必须重新挂缩放手柄并把记忆的尺寸（宽 + 高）还原，否则宽度记不住
    cityOn(v) {
      this.$nextTick(() => this.setupPanelResize())
    },
    // 宿主页顶部「上行/下行」切换 → 地图视角单向跟随（地图内仍可用「全部 / ⇄」自由查看）
    initDirection(v) {
      const d = Number(v || 0)
      if (d !== 2 && d !== this.dirFilter) this.setDirView(d)
    },
    // 宿主页换线：线码/线路名两个 prop 任一变化都原子同步（旧实现拆成多个 watch，
    // 子组件 watch 先于父组件刷新自身 lineName 那批回调，单独触发会读到滞后的 prop，曾把线路名停在上一条）
    lineCodeProp() { this.applyHostLine() },
    // 线路名 prop 变化时同样原子同步宿主线路信息
    lineNameProp() { this.applyHostLine() },
    // 数据中心浮窗出现/收起会改变右侧可绘制区，重新量一次占位
    rankOpen() {
      if (!this.rankOpen) this.rankFolded = false
      this.$nextTick(() => this.measureUi())
    },
    // 全市公交视图：宿主顶部分段是唯一入口，本组件不再自带开关
    cityMode(v) {
      // 宿主开启全市模式且尚未进入时切换到全市视图
      if (v) { if (!this.cityOn) this.enterCity() }
      else if (this.cityOn) this.exitCity()
    },
  },
  // 组件挂载后初始化线路并执行一系列启动任务
  mounted() {
    this.initFromProps()
    // 完整编号映射加载完成后刷新车辆编号显示（列表/详情窗自动更新，画布标签手动重绘）
    onBusNumberReady(() => {
      this.mapVersion++
      try { if (this.drawCityTags) this.drawCityTags() } catch (e) {}
      // 重绘线路走向图自绘层：车辆点旁的完整编号标签（svgBuses.label）依赖映射表
      try { this.renderSchematic() } catch (e) {}
    })
    // 恢复详情窗上次拖动过的位置（车辆窗 / 站点窗共用同一套浮窗与位置）
    // 此刻浮窗还没渲染，先按估算尺寸夹一次；开窗后 bindSheetDrag 会用实际尺寸再夹
    if (!this.sheetPos) this.sheetPos = clampPanelPos(readPanelPos('bus-sheet'), 320, 360)
    // #ifdef H5
    this._onWinResize = () => {
      this.syncCanvasSize()
      // 宽度变化会改变折行，记忆高度可能不够高；先按内容撑高再量占位
      if (this._resizers) this._resizers.forEach((r) => { if (r && r.refit) r.refit() })
      this.measureUi()
      // 窗口变小/旋转后详情窗可能跑到屏幕外，重新收进视口
      this.clampSheetPos()
    }
    window.addEventListener('resize', this._onWinResize)
    // #endif
    // #ifdef H5
    // 嵌入态全屏时允许按 ESC 快速退出
    if (this.embedded) {
      this._onFsKey = (e) => {
        if (e.key === 'Escape' && this.isFullscreen) this.toggleFullscreen()
      }
      window.addEventListener('keydown', this._onFsKey)
    }
    // #endif
    this.$nextTick(() => {
      this.bindGestures()
      this.bindHover()
      this.setupPanelResize()
    })
    // 订阅全站统一刷新设置：实时线路 / 设置面板任一处改动都会同步到地图页
    this._offRefresh = onRefreshSecChange((sec) => this.applyRefreshSec(sec))
    // 拉起自动刷新定时器（组件没有 onShow，这里统一兜底启动；
    // 独立页通过 wrapper 的 onShow 转发 restartAutoRefresh 会先停后起，重复调用无害）
    this.restartAutoRefresh()
  },
  // 页面显示时重新拉起自动刷新并重建画布绑定
  onShow() {
    // 从设置页返回后画布/绑定可能需要重建；自动刷新定时器重新拉起
    this.restartAutoRefresh()
    this.$nextTick(() => {
      this.measureUi()
      this.bindGestures()
      this.bindHover()
    })
  },
  // 页面隐藏时暂停自动刷新定时器
  onHide() {
    // 离开页面（如进设置页）先暂停自动刷新，回来时由 onShow 恢复
    this.stopAutoRefresh()
  },
  // 组件销毁前调用 cleanup 统一释放资源
  beforeUnmount() {
    this.cleanup()
  },
  methods: {
    // 纯数字自编号 → 完整编号（依赖 mapVersion，映射就绪后重渲染）
    fmtNo(orgId) {
      void this.mapVersion
      return formatBusNo(orgId)
    },
    // 车辆展示编号：掌上公交车辆用原始车牌/前缀，不套集团自编号字典
    busNoText(b) {
      if (b && b.fromPalm) return String(b.busNo || b.orgId || '') || '未知'
      return b && b.orgId ? this.fmtNo(b.orgId) : ((b && b.busNo) || '未知')
    },
    // 车辆型号：掌上公交车辆没有集团车型库，返回空由模板显示占位
    busModelText(b) {
      if (b && b.fromPalm) return ''
      return b && b.orgId ? this.busModel(b.orgId) : ''
    },
    // 车辆具体型号 + 品牌（来自 buspedia 自编号映射的 model 字段，格式：🚌 品牌 | 型号）
    busModel(orgId) {
      void this.mapVersion
      const model = getBusModel(orgId)
      if (!model) return ''
      const brand = getBrand(model)
      return '🚌 ' + brand + ' | ' + model
    },
    // 底栏「实时线路」按钮：同时开合实时线路浮窗（站点序列）与右侧栏（实时车辆 + 发车时刻）
    toggleLinePanels() {
      // 两个面板任一已开即视为展开态，再点一次统一收起
      const want = !(this.stopsOpen || this.busPanelsOpen)
      // 右侧栏由本组件直接管理
      this.busPanelsOpen = want
      // 展开后重新测量 UI（侧栏宽度参与画布布局）
      if (want) this.$nextTick(() => this.measureUi())
      // 浮窗归宿主管理：状态不一致时才发事件切换，避免重复开合
      if (this.stopsOpen !== want) this.$emit('view-change', 'stops')
    },
    // 按当前视口宽度决定首次展开态：PC（>=720）自动展开，移动端默认收起。
    // 只应在「第一次真正拿到线路」时调一次（见 initFromProps / applyHostLine 的调用处），
    // 调用前要保证 this.canvas.w 已经是最新值（syncCanvasSize 已执行过）。
    initBusPanelsOpen() {
      this._busPanelsInited = true
      this.busPanelsOpen = this.canvas.w >= 720
    },
    // 组件/页面卸载时统一清理（解绑手势、悬停、详情窗拖动、定位定时器、自动刷新）
    cleanup() {
      // #ifdef H5
      if (this._onWinResize) window.removeEventListener('resize', this._onWinResize)
      if (this._onFsKey) window.removeEventListener('keydown', this._onFsKey)
      // 全屏状态下被卸载（如切 Tab）时，别把 body 滚动锁留在页面上
      if (this.isFullscreen) document.body.style.overflow = ''
      // #endif
      this._onWinResize = null
      // 取消待执行的重绘 / 量测帧，避免卸载后仍跑一次全市全量投影或 layout
      for (const k of ['_raf', '_measureRaf', '_pulseRaf']) {
        // 遍历待取消的动画帧键，逐项取消并清空引用
        if (this[k]) {
          if (typeof window !== 'undefined' && window.cancelAnimationFrame) window.cancelAnimationFrame(this[k])
          this[k] = null
        }
      }
      this.unbindGestures()
      this.unbindHover()
      this.unbindSheetDrag()
      // 销毁所有面板缩放手柄并清空数组引用
      if (this._resizers) { this._resizers.forEach((r) => r && r.destroy && r.destroy()); this._resizers = null }
      if (this._locTimer) clearTimeout(this._locTimer)
      // 在途的全网扫描不随卸载中止：任务是模块级单例，跑完写入快照缓存，重新进入全市态时接上进度或直接复用
      if (this._offRefresh) {
        this._offRefresh()
        this._offRefresh = null
      }
      this.stopAutoRefresh()
    },
    // 组件化入口：从 props 读取线路并首次加载（页面形态下由 mounted 调用）
    // 宿主换线：四个线相关 prop 收敛到这一个同步点，全部以 prop 现值为准重建线路上下文
    applyHostLine() {
      const code = this.lineCodeProp || ''
      const name = this.lineNameProp || ''
      const lineNo = String(code).split('-')[1] || name || ''
      if (code === this.lineCode && lineNo === this.lineNo) return
      this.lineName = name || lineNo
      this.lineNo = lineNo
      this.lineCode = code
      this.searchNo = this.lineName
      if (!this.lineName && !this.lineNo) return
      // 首次真正拿到线路时才按屏幕宽度定展开态；之后换线路不重判，避免覆盖用户手动开关过的选择
      if (!this._busPanelsInited) this.initBusPanelsOpen()
      // 清空旧线路缓存，避免叠加
      this.stopsByDir = { 0: [], 1: [] }
      this.stopsLoaded = false
      this.routeByDir = { 0: [], 1: [] }
      this.routeState = { 0: 'idle', 1: 'idle' }
      this.assetSnapped = { 0: false, 1: false }
      this.amapOfficial = { 0: false, 1: false }
      this.lineBaseByDir = { 0: null, 1: null }
      this.busesByDir = { 0: [], 1: [] }
      this.selectedBus = null
      this.camInited = false
      this._userMoved = false
      this._view = null
      if (this.useMap) this.mapKey++
      this.loadAllStops()
      this.loadLive()
    },
    // 从 props 初始化线路上下文与画布并加载数据
    initFromProps() {
      this.lineCode = this.lineCodeProp || ''
      this.direction = Number(this.initDirection || 0)
      this.lineName = this.lineNameProp || ''
      this.lineNo = this.lineCode.split('-')[1] || this.lineName || ''
      this.searchNo = this.lineName || this.lineNo
      this._userMoved = false
      // 先量出画布尺寸与 UI 占位，再拉数据（自绘走向图依赖这些尺寸做自适应）
      this.syncCanvasSize()
      // 挂载时若已带着线路 props 进来（例如直达链接），这里就是「首次获得线路」的时机，
      // 按屏幕宽度定初始展开态（PC 自动展开、移动端收起）。真正的入口在 applyHostLine()
      // ——见那里的 initBusPanelsOpen() 调用：用户选线路大多数时候走的是 lineCodeProp/
      // lineNameProp 的 watch → applyHostLine()，不会重新触发 mounted()/initFromProps()，
      // 这里单独设置过 busPanelsOpen 曾导致它永远停在 data() 里的默认值 false（真正的 bug）。
      if (this.lineNo) this.initBusPanelsOpen()
      this.$nextTick(() => this.measureUi())
      this.loadRefreshPref()
      this.loadCityPref()
      // 宿主开启全市模式时进入全市视图
      if (this.cityMode) {
        // 全市公交视图不依赖选线：本线站点/轨迹/车辆一条都不拉（没线路时拉了只会拿到 420100--0 这种垃圾编码）
        this.enterCity()
      } else {
        this.loadAllStops()
        this.loadLive()
      }
      // 编号字典就绪后刷新自编号显示（双方向缓存都要补）
      onBusIdReady(() => {
        // 遍历双方向在编号字典就绪后补车辆自编号明文
        for (const dir of [0, 1]) {
          this.busesByDir[dir] = this.busesByDir[dir].map((b) => ({
            ...b,
            orgId: decryptBusId(b.busId) || b.orgId || '',
          }))
        }
        // 全市快照可能扫于字典就绪之前，这里统一补一遍自编号明文
        if (this.cityBuses.length && refreshOrgIds(this.cityBuses)) this.cityDirty++
        // 解码结果仍缺失/乱码的：先清掉乱码，再走重试补齐，绝不给用户看乱码
        for (const dir of [0, 1]) {
          this.busesByDir[dir].forEach((b) => {
            if (!isGoodBusNo(b.orgId)) {
              const v = decryptBusId(b.busId)
              b.orgId = isGoodBusNo(v) ? v : ''
            }
          })
          ensureOrgIds(this.busesByDir[dir])
        }
        // 自编号就绪后标记图文会变化，原生模式重建地图保证渲染一致；自绘模式标记走 SVG/HTML 图层，无需重建
        if (this.useMap) this.mapKey++
        // 自编号就绪后营运公司徽章才出现，控制卡会变高 → 重新量取占位
        this.$nextTick(() => this.measureUi())
      })
    },
    // 搜索框"查询"：在当前页直接切换到输入的线路（保持当前视角方向）
    doSearchMap() {
      const no = (this.searchNo || '').trim()
      // 搜索线路号为空时提示用户输入
      if (!no) {
        uni.showToast({ title: '请输入线路号', icon: 'none' })
        return
      }
      // 已停运线路不加载：无在运车辆可画，走向只是历史档案（线路库仍可查）。
      // 只拦手动输入；URL 进页 / 收藏直达不拦，保留查看历史档案的能力。
      const hit = findLine(no)
      // 搜索命中已停运线路时提示并阻止加载
      if (hit && hit.status === '停运') {
        uni.showToast({ title: `「${hit.no}路」已停运${hit.stopDate ? '（' + hit.stopDate + ' 起）' : ''}`, icon: 'none' })
        return
      }
      const dir = this.dirFilter === 2 ? this.direction : this.dirFilter
      // 命中线路库时归一：请求用内部 code（H81→81），展示用对外号 hit.no
      this.loadByLine(hit ? (hit.code || hit.no) : no, dir, hit ? hit.no : no)
    },
    /**
     * 双方向几何是否「同向重合」：起终点都相近时，法向偏移会把两条线推向同一侧，
     * 后画的方向整条盖住先画的（曾出现在 amap 采集未反转 reversed 方向的资产上）。
     * 装载时已按 reversed 反转，这里再兜一层：命中就给 dir1 用反向偏移。
     */
    routeSameDirection() {
      const a = this.routeByDir[0] || []
      const b = this.routeByDir[1] || []
      if (a.length < 2 || b.length < 2) return false
      // 定义判断两个坐标点是否近似重合的函数
      const near = (p, q) => p && q &&
        Math.abs(Number(p.latitude) - Number(q.latitude)) < 1e-5 &&
        Math.abs(Number(p.longitude) - Number(q.longitude)) < 1e-5
      return near(a[0], b[0]) && near(a[a.length - 1], b[b.length - 1])
    },
    // 走向色板：环形线统一用独立紫罗兰色，普通线路按上行/下行取色
    routeStyle(dir) {
      return this.isLoop ? LOOP_STYLE : DIR_STYLE[dir]
    },
    // 方向文案：环形线统一称「环形」，普通线路「上行 / 下行」
    dirLabel(dir, loop) {
      const isLoop = loop !== undefined ? loop : this.isLoop
      return isLoop ? '环形' : (dir === 0 ? '上行' : '下行')
    },
    // 切换视角方向：0 上行 / 1 下行 / 2 全部（站点与轨迹已双方向缓存，切换仅重绘）
    // 自绘模式：走向/站点/车辆都是 SVG + HTML 图层，改 dirFilter 重算 svg* 即可，
    // 底图瓦片随 cam 不变、完全不动。地图 <map> 组件（原生模式）则需重建以切换 marker 集合，
    // 但自绘模式没有 <map>，mapKey++ 对性能无益只有徒劳开销——故自绘模式不重建。
    setDirView(d) {
      if (d !== 2) this.direction = d
      this.dirFilter = d
      if (this.useMap) this.mapKey++
      this.renderSchematic()
    },
    // 切换方向按钮：全部 → 上行 → 下行 → 全部 循环
    cycleDirView() {
      const next = this.dirFilter === 2 ? 0 : this.dirFilter === 0 ? 1 : 2
      this.setDirView(next)
      uni.showToast({ title: `视角：${this.dirFilterLabel}`, icon: 'none' })
    },
    // 在当前页加载指定线路（重建双方向站点/轨迹/实时车辆）
    // no 为请求用的内部编码（81），displayName 为对外展示号（H81）；缺省时展示号=no
    loadByLine(no, dir, displayName) {
      this.lineName = displayName || no
      this.lineNo = no
      this.direction = dir
      this.lineCode = buildLineCode(no, dir)
      // 清空上一条线路的全部缓存，避免叠加
      this.stopsByDir = { 0: [], 1: [] }
      this.stopsLoaded = false
      this.routeByDir = { 0: [], 1: [] }
      this.routeState = { 0: 'idle', 1: 'idle' }
      this.assetSnapped = { 0: false, 1: false }
      this.amapOfficial = { 0: false, 1: false }
      this.lineBaseByDir = { 0: null, 1: null }
      this.busesByDir = { 0: [], 1: [] }
      this.selectedBus = null
      // 新线路需要重新自适应视角（丢弃旧线路记住的视野）
      this.camInited = false
      this._userMoved = false
      this._view = null
      // 原生模式才需要重建 <map>；自绘模式 mapKey 只是标记重建的副作用键，保持不动
      if (this.useMap) this.mapKey++
      this.loadAllStops()
      this.loadLive()
    },
    // 加载双方向站点（全部模式与一次性轨迹规划都需要）
    async loadAllStops() {
      // 静态资产优先：一次 HTTP（浏览器缓存）同时拿到「离线清洗过的站点明细」与
      // 「离线算好的走向几何」。命中即不发 /line，也不受 OSRM 公共 demo 限速影响。
      // 资产是分片按需加载的，缺失/404 会返回 null，下面原链路照常兜底。
      let asset = null
      try { asset = await loadLineAsset(this.lineNo) } catch (e) { asset = null }
      // 静态资产命中时按方向写入站点与走向几何
      if (asset) {
        // 遍历两个方向分别读取静态资产中的站点与轨迹
        for (const d of [0, 1]) {
          const row = assetDir(asset, d)
          if (row && row.base) this.lineBaseByDir[d] = row.base
          if (!row || !Array.isArray(row.stops) || row.stops.length < 2) continue
          // 资产里可能残留改线前的旧站（同序号+同名的新旧两版），渲染前剔除
          this.stopsByDir[d] = dedupLegacyStops(row.stops)
          const flat = Array.isArray(row.route) && row.route.length >= 4 ? row.route : null
          let geo = flat ? fromFlat(flat) : []
          // 采集端 scan-routes-amap.mjs 已按 amap.reversed 把几何反转后写盘（dirRoute），
          // route 点序此刻已与本方向站序一致；amap.reversed 仅作元数据标记。
          // 这里绝不能再反转一次：否则几何方向倒过来，与站点首尾错开，
          // ptsOf() 的首末站锚定会把首站硬接到远端几何端点，画出横跨全线的 V 形绕行。
          if (geo.length > 1) {
            this.routeByDir[d] = geo
            this.routeState[d] = 'ok'
            this.assetSnapped[d] = row.snapped === true
          }
        }
      }
      // 资产没覆盖到的方向仍走 /line，但站点序列先清洗：
      // 过滤 0/0 与越界、按 stopNo 排序、去重、剔孤立错点与折返簇（否则会画出巨大折返）
      // 非集团线不走武汉公交官方 /line（编码体系不同），缺资产直接留空
      const missing = this.isForeignLine ? [] : [0, 1].filter((d) => !(this.stopsByDir[d] && this.stopsByDir[d].length))
      // 遍历资产未覆盖的方向从 /line 拉取并清洗站点
      for (const d of missing) {
        try {
          const res = await boundlessFetch('line', { lineCode: buildLineCode(this.lineNo, d) })
          if (!res.ok) throw new Error(res.error)
          this.stopsByDir[d] = cleanStops((res.data && res.data.stopDetailList) || []).stops
        } catch (e) {
          this.stopsByDir[d] = []
        }
      }
      // 站点加载结束（资产 / /line 都试过），即便结果为空也是「查无此线」，不再是「正在加载」
      this.stopsLoaded = true
      // 站点序列定稿后重建 K-d tree：下一次 loadLive 拿到的车辆就近站匹配从 O(N) 降到 O(log N)
      for (const d of [0, 1]) {
        const arr = this.stopsByDir[d] || []
        const pts = arr.map((s, i) => ({ lat: parseFloat(s.latitude), lng: parseFloat(s.longitude), i }))
        this.kdtrees[d] = pts.length >= 2 ? kdtreeBuild(pts).tree : null
      }
      // 地图中心移到基准线路中段，保证切线路时新走向可见（无在线车辆时尤其需要）
      const stops = this.stopsByDir[this.direction] || []
      // 站点存在时将地图中心移到线路中段站
      if (stops.length) {
        const mid = stops[Math.floor(stops.length / 2)]
        const mla = parseFloat(mid.latitude), mln = parseFloat(mid.longitude)
        if (!isNaN(mla) && !isNaN(mln)) this.mapCenter = { lat: mla, lng: mln }
      }
      if (!this.camInited) this.fitRoute()
      else this.renderSchematic()
      this.planRouteAlongRoads()
      // 自绘走向：OSRM 立即后台补算（保证无 KEY 时走向即时可用）；
      // 有用户自填高德 KEY 时并行拉官方轨迹，成功后覆盖 OSRM（取不到则保留 OSRM 结果）
      this.planRouteViaOsrm()
      this.planRouteViaAmapKey()
    },
    // 等待高德 SDK 核心就绪（限 12s）：uni-app 只加载地图核心，插件需按需再加载
    waitForAMap() {
      return new Promise((resolve, reject) => {
        const t0 = Date.now()
        // 轮询等待高德 SDK 核心就绪的递归检查函数
        const check = () => {
          if (window.AMap && typeof window.AMap.plugin === 'function') return resolve(window.AMap)
          if (Date.now() - t0 > 12000) return reject(new Error('AMap 加载超时'))
          setTimeout(check, 250)
        }
        check()
      })
    },
    // 返回上一页（嵌入式形态下由首页承载，不需要返回，直接忽略）
    goBack() {
      if (this.embedded) return
      // 地图页就是首页：没有「上一层」可回，回顶栏起始态即可
      uni.reLaunch({ url: '/pages/map/map' })
    },
    // 按需加载高德插件（LineSearch / Driving），带超时保护
    loadPlugin(AMap, name) {
      return new Promise((resolve) => {
        const cls = name.split('.')[1]
        if (AMap[cls]) return resolve(true)
        let settled = false
        // 确保插件加载回调只解析一次并带超时兜底
        const done = () => { if (!settled) { settled = true; resolve(!!AMap[cls]) } }
        try { AMap.plugin([name], done) } catch (e) { return resolve(false) }
        setTimeout(done, 8000)
      })
    },
    // 生成双方向线路轨迹：优先高德官方公交线路真实轨迹（一次搜索匹配两个方向），取不到再逐段驾车吸附兜底
    async planRouteAlongRoads() {
      if (!this.useMap) return
      try {
        const AMap = await this.waitForAMap()
        const official = await this.fetchOfficialLines(AMap)
        // 遍历两个方向用官方轨迹替换已匹配的线路几何
        for (const dir of [0, 1]) {
          if (official[dir] && official[dir].length > 1) this.routeByDir[dir] = official[dir]
        }
        // 原生模式才需要重建 <map> 清 callout 残留；自绘模式没有 <map>，mapKey++ 只是徒劳
        if (this.useMap) this.mapKey++
        this.renderSchematic()
        // 官方轨迹缺失且有站点缓存的方向 → 逐段驾车吸附兜底
        for (const dir of [0, 1]) {
          const has = this.routeByDir[dir] && this.routeByDir[dir].length > 1
          const stops = this.stopsByDir[dir] || []
          if (!has && stops.length > 1) await this.planByDriving(AMap, dir)
        }
      } catch (e) {
        // 保持直线回退，不打扰用户
      } finally {
        // 原生地图模式（useMap）也走同一套状态标记：几何在就是 ok，不在就是 fail（画细虚线并提示）
        for (const dir of [0, 1]) {
          this.routeState[dir] = this.routeByDir[dir] && this.routeByDir[dir].length > 1 ? 'ok' : 'fail'
        }
        this.renderSchematic()
      }
    },
    // 用户自填高德 KEY：动态注入 JS API（自绘模式没有原生 <map>，不会自动加载 AMap），
    // 再用 LineSearch 官方公交轨迹替换 OSRM 贴路，换取更精确的线路走向。
    // 注入失败 / 超时 / 轨迹不匹配时返回 false，由调用方回退 OSRM；全程静默不打扰用户。
    loadAmapJsApi(key) {
      // 只有「当前这个 KEY 注入的」AMap 才能复用。换 KEY 后全局 window.AMap 仍是旧 SDK，
      // 直接复用会让新 KEY 永远不生效——必须先清掉再重新注入（这是「配置 KEY 不起作用」的根因之一）。
      if (window.AMap && typeof window.AMap.plugin === 'function' && window.__whbisAmapKey === key) {
        return Promise.resolve(window.AMap)
      }
      // 同一 KEY 的注入只发一次，并发请求共享同一个 Promise
      if (this._amapInject && this._amapInject.key === key) return this._amapInject.promise
      const promise = new Promise((resolve, reject) => {
        const t0 = Date.now()
        // 轮询等待用户 KEY 注入的高德 SDK 就绪
        const check = () => {
          if (window.AMap && typeof window.AMap.plugin === 'function') return resolve(window.AMap)
          if (Date.now() - t0 > 12000) return reject(new Error('AMap 注入超时'))
          setTimeout(check, 250)
        }
        // 安全密钥：高德 JS API 2.0 起 Web 端 key 需配对安全密钥，用户可在 KEY 后用英文逗号附带
        const [jsKey, jsSecret] = String(key).split(/[,，]/).map((s) => (s || '').trim())
        if (jsSecret) window._AMapSecurityConfig = { securityJsCode: jsSecret }
        else { try { delete window._AMapSecurityConfig } catch (e) { window._AMapSecurityConfig = undefined } }
        // 换 KEY / 重新注入：清掉旧 SDK，避免新 KEY 被旧实例吞掉
        try { delete window.AMap } catch (e) { window.AMap = undefined }
        window.__whbisAmapKey = key
        const script = document.createElement('script')
        script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(jsKey)}&plugin=AMap.LineSearch`
        script.async = true
        script.onerror = () => { this._amapInject = null; reject(new Error('AMap 脚本加载失败')) }
        document.head.appendChild(script)
        check()
      })
      this._amapInject = { key, promise }
      return promise
    },
    // 自绘模式用用户自填高德 KEY 拉取官方轨迹替换 OSRM
    async planRouteViaAmapKey() {
      if (this.useMap) return false
      const key = getAmapKey()
      if (!key) return false
      try {
        const AMap = await this.loadAmapJsApi(key)
        const official = await this.fetchOfficialLines(AMap)
        let ok = false
        // 遍历两方向用官方轨迹替换 OSRM 贴路结果
        for (const dir of [0, 1]) {
          // 官方轨迹存在且点数足够时写入该方向并标记
          if (official[dir] && official[dir].length > 1) {
            this.routeByDir[dir] = official[dir]
            this.routeState[dir] = 'ok'
            this.amapOfficial[dir] = true
            ok = true
          }
        }
        if (ok) this.renderSchematic()
        return ok
      } catch (e) {
        return false
      }
    },
    // 无 Key 模式走向吸附：OSRM 免 Key 公共路由，按线路-方向缓存 7 天；失败保持站点连线。
    // 资产已贴路的方向跳过（0 请求）；资产只有「干净站点连线」的方向后台补算，成功即平滑替换，
    // 不把已有实线切成 loading 虚线，避免闪烁。
    async planRouteViaOsrm() {
      if (this.useMap) return
      const DIRS = [0, 1]
      const todo = DIRS.filter((dir) =>
        !this.assetSnapped[dir] && !this.amapOfficial[dir] && cleanStops(this.stopsByDir[dir] || []).stops.length > 1
      )
      if (!todo.length) return
      todo.forEach((dir) => {
        if (!this.routeByDir[dir] || this.routeByDir[dir].length < 2) this.routeState[dir] = 'loading'
      })
      this.renderSchematic()
      // 逐个方向用 OSRM 拉取道路吸附轨迹并更新状态
      for (const dir of todo) {
        const stops = pointsOf(cleanStops(this.stopsByDir[dir] || []).stops)
        try {
          const res = await fetchRoadRoute(stops, `${this.lineNo}-${dir}`)
          // fetchRoadRoute 返回 { points, stats }，须取 .points（历史 bug：当数组用导致补算永远不生效）
          const pts = Array.isArray(res) ? res : (res && res.points)
          // 等待期间高德官方轨迹可能已就位：此时不再用 OSRM 结果覆盖更精确的轨迹
          if (this.amapOfficial[dir]) continue
          // OSRM 返回有效点时写入轨迹并触发重绘
          if (pts && pts.length > 1) {
            this.routeByDir[dir] = pts
            this.routeState[dir] = 'ok'
            this.assetSnapped[dir] = true // 本会话内不再重复请求
            this.renderSchematic()
          } else if (!this.routeByDir[dir] || this.routeByDir[dir].length < 2) {
            this.routeState[dir] = 'fail'
          }
        } catch (e) {
          if (!this.routeByDir[dir] || this.routeByDir[dir].length < 2) this.routeState[dir] = 'fail'
        }
      }
      this.renderSchematic()
    },
    // 切换标准底图显示并重绘画布
    toggleBaseMap() {
      this.showBaseMap = !this.showBaseMap
      this.renderSchematic()
    },
    // 按相机算出当前视口需要的底图瓦片（XYZ 编号，256px/张）
    // 使用高德免 Key 标准瓦片（GCJ-02 栅格，与公交接口坐标同源，覆盖层无需纠偏）。
    renderTiles() {
      // 关闭底图时清空瓦片并复位签名后返回
      if (!this.showBaseMap) {
        if (this.tiles.length) this.tiles = []
        this._tileSig = '' // 关底图时清签名，再开启时一定重新赋值
        return
      }
      const { w, h } = this.canvas
      if (!w || !h) return
      const s = zoomScale(this.cam.zoom)
      const zt = clampNum(Math.floor(this.cam.zoom), 3, 18)
      const n = Math.pow(2, zt)
      const size = 256 * Math.pow(2, this.cam.zoom - zt)
      // 视口四边对应的瓦片编号（瓦片编号 u→x 直接用 u * 2^z，与 Mercator 同构）
      const tx0 = Math.floor((this.cam.u - this.projCenter.x / s) * n)
      const tx1 = Math.floor((this.cam.u + (w - this.projCenter.x) / s) * n)
      const ty0 = Math.floor((this.cam.v - this.projCenter.y / s) * n)
      const ty1 = Math.floor((this.cam.v + (h - this.projCenter.y) / s) * n)
      const out = []
      // 遍历视口横向瓦片编号生成瓦片列表
      for (let tx = tx0; tx <= tx1; tx++) {
        // 遍历视口纵向瓦片编号生成瓦片列表
        for (let ty = ty0; ty <= ty1; ty++) {
          if (ty < 0 || ty >= n) continue
          // 经度方向循环：越过 180° 时取模（本地用不到，但避免负数编号）
          const wx = ((tx % n) + n) % n
          const left = (tx / n - this.cam.u) * s + this.projCenter.x
          const top = (ty / n - this.cam.v) * s + this.projCenter.y
          // 子域轮换分散请求；高德用标准 slippy（自下而上）
          const sub = Math.abs(tx + ty) % 4
          // 高德地图标准瓦片（唯一底图）
          const url = `https://webrd0${sub + 1}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=${wx}&y=${ty}&z=${zt}`
          out.push({
            key: `${zt}/${tx}/${ty}`,
            url,
            left: Math.round(left),
            top: Math.round(top),
            size: Math.ceil(size) + 1,
          })
        }
      }
      const next = out.slice(0, 120)
      // 微小平移/缩放时瓦片像素坐标（已 round）常常不变。若内容签名与上一帧相同，
      // 保留旧数组引用，避免 Vue 每帧 diff / 重建全部 <image> 节点（流畅度主因之一）。
      const sig = next.map((t) => `${t.key}@${t.left},${t.top},${t.size}`).join('|')
      // 瓦片签名变化时替换数组引用以避免无效 diff
      if (sig !== this._tileSig) {
        this._tileSig = sig
        this.tiles = markRaw(next)
      }
    },
    // 高德官方公交线路真实轨迹：LineSearch 按线路名搜索，用各方向首站坐标就近匹配，返回 {0: pts, 1: pts}（GCJ-02）
    fetchOfficialLines(AMap) {
      return new Promise(async (resolve) => {
        const out = { 0: [], 1: [] }
        if (!this.lineName || !this.stopsByDir[0].length || !this.stopsByDir[1].length) return resolve(out)
        const ok = await this.loadPlugin(AMap, 'AMap.LineSearch')
        if (!ok) return resolve(out)
        let settled = false
        // 确保官方线路搜索回调只解析一次并清定时器
        const done = () => { if (!settled) { settled = true; clearTimeout(timer); resolve(out) } }
        const timer = setTimeout(done, 10000)
        try {
          const ls = new AMap.LineSearch({ city: '武汉', citylimit: true, types: 'BUS' })
          // 将高德点位对象统一转换为 {lng,lat} 结构
          const toXY = (p) => ({ lng: typeof p.getLng === 'function' ? p.getLng() : p.lng, lat: typeof p.getLat === 'function' ? p.getLat() : p.lat })
          // 高德按线名搜索可能返回同名/近似线，必须校验轨迹是否与本线站点吻合，
          // 否则会把 K524 之类画成另一条线的走向（完全偏离）。吻合判定：平均偏离 <900m 且
          // 远离轨迹(>1.5km)的站点占比 <25%；不吻合则丢弃，回退资产/站点连线。
          const meters = (lat1, lng1, lat2, lng2) => {
            const R = 6371000, r = (d) => (d * Math.PI) / 180
            const dLat = r(lat2 - lat1), dLng = r(lng2 - lng1)
            const a = Math.sin(dLat / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(dLng / 2) ** 2
            return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
          }
          // 判断官方轨迹是否与本线站点吻合以排除同名错线
          const routeMatchesStops = (pts, stops) => {
            if (!pts.length || !stops.length) return false
            let sum = 0, far = 0, n = 0
            // 遍历站点计算其到轨迹的最近点距离判定吻合度
            for (const s of stops) {
              const la = parseFloat(s.latitude), ln = parseFloat(s.longitude)
              if (isNaN(la) || isNaN(ln)) continue
              n++
              let best = Infinity
              // 遍历轨迹点求站点到轨迹的最小距离
              for (const p of pts) { const dd = meters(la, ln, p.latitude, p.longitude); if (dd < best) best = dd }
              sum += best; if (best > 1500) far++
            }
            if (!n) return false
            return sum / n < 900 && far < n * 0.25
          }
          bumpAmapUsage() // 本机日用量 +1（仅统计，不影响高德账号实际账单）
          ls.search(this.lineName, (status, result) => {
            // 搜索状态非 complete 时给出 KEY 无效提示并结束
            if (status !== 'complete') {
              // KEY 无效 / 类型不匹配（Web服务 Key 用在 JS API 会返回 USERKEY_PLAT_NOMATCH）时
              // 高德只回调 error，不给具体原因；这里给出明确可操作的提示，避免「配了没反应」。
              if (getAmapKey()) {
                uni.showToast({ title: '高德 KEY 未生效：需「Web端(JS API)」类型 Key', icon: 'none', duration: 3000 })
              }
              return done()
            }
            const lines = (result && (result.lineInfo || result.lineList)) || []
            if (!lines.length) return done()
            // 每个方向选路径起点距该方向首站最近的轨迹（上下行各取一条，已用方向不重复选）
            const used = new Set()
            // 遍历两个方向各选起点最近的官方轨迹
            for (const dir of [0, 1]) {
              const first = this.stopsByDir[dir][0]
              const fl = parseFloat(first.latitude), fn = parseFloat(first.longitude)
              let line = null, best = Infinity
              // 遍历候选轨迹选择与方向首站最近的一条
              for (const l of lines) {
                if (used.has(l)) continue
                const p0 = l.path && l.path[0]
                if (!p0) continue
                const xy = toXY(p0)
                const d = (xy.lat - fl) ** 2 + (xy.lng - fn) ** 2
                // 记录距首站最近的轨迹作为该方向线路
                if (d < best) { best = d; line = l }
              }
              if (!line && lines.length === 1) line = lines[0]
              if (!line) continue
              used.add(line)
              const pts = (line.path || []).map(toXY)
                .map((xy) => ({ latitude: xy.lat, longitude: xy.lng }))
                .filter((p) => !isNaN(p.latitude) && !isNaN(p.longitude))
              // 校验：与本站点的贴合度太差 → 判定为同名错线，丢弃（回退资产/站点路线）
              out[dir] = routeMatchesStops(pts, this.stopsByDir[dir]) ? pts : []
            }
            done()
          })
        } catch (e) { done() }
      })
    },
    // 回退方案：指定方向相邻站点逐段驾车路径规划吸附到道路（单段失败只回退那一小段）
    async planByDriving(AMap, dir) {
      // API 坐标已是 GCJ-02，直接喂给驾车规划
      const pts = (this.stopsByDir[dir] || [])
        .map((s) => ({ lat: parseFloat(s.latitude), lng: parseFloat(s.longitude) }))
        .filter((p) => !isNaN(p.lat) && !isNaN(p.lng))
      if (pts.length < 2) return
      const ok = await this.loadPlugin(AMap, 'AMap.Driving')
      if (!ok) return
      const driving = new AMap.Driving({ policy: AMap.DrivingPolicy ? AMap.DrivingPolicy.LEAST_TIME : 0 })
      const result = [{ latitude: pts[0].lat, longitude: pts[0].lng }]
      // 逐段对相邻站点做驾车路径规划并追加结果
      for (let i = 0; i < pts.length - 1; i++) {
        const segPts = await this.driveRoute(AMap, driving, pts[i], pts[i + 1], [])
        const use = segPts.length ? segPts : [pts[i], pts[i + 1]]
        // 将每段规划得到的点依次追加且去重
        for (const p of use) {
          const last = result[result.length - 1]
          if (!last || Math.abs(last.latitude - p.lat) > 1e-9 || Math.abs(last.longitude - p.lng) > 1e-9) {
            result.push({ latitude: p.lat, longitude: p.lng })
          }
        }
      }
      this.routeByDir[dir] = result
      if (this.useMap) this.mapKey++
      this.renderSchematic()
    },
    // 一批路径规划（含途经点）：Promise 化 + 10s 超时保护，失败返回空数组由调用方回退直线
    driveRoute(AMap, driving, origin, destination, waypoints) {
      return new Promise((resolve) => {
        let done = false
        // 驾车规划完成回调只解析一次并清理定时器
        const finish = (points) => {
          if (done) return
          done = true
          clearTimeout(timer)
          resolve(points)
        }
        const timer = setTimeout(() => finish([]), 10000)
        try {
          const opts = waypoints && waypoints.length
            ? { waypoints: waypoints.map((w) => new AMap.LngLat(w.lng, w.lat)) }
            : {}
          // 高德 JS API 2.0 经纬度规划签名：search(origin, destination, opts, callback)
          driving.search(
            new AMap.LngLat(origin.lng, origin.lat),
            new AMap.LngLat(destination.lng, destination.lat),
            opts,
            (status, result) => {
              const paths = []
              try {
                // 规划状态 complete 且含路线时提取各步骤路径点
                if (status === 'complete' && result.routes && result.routes.length) {
                  const steps = result.routes[0].steps || []
                  steps.forEach((st) => (st.path || []).forEach((pt) => paths.push({ lat: pt.getLat(), lng: pt.getLng() })))
                }
              } catch (err) { /* 忽略解析异常，回退直线 */ }
              finish(paths)
            }
          )
        } catch (err) {
          finish([])
        }
      })
    },
    // 加载实时车辆：双方向全部在运车辆一次拉齐（标记与连线由 computed 自动生成）
    // silent = 自动刷新触发：不关详情弹层、不改地图中心（沿用用户当前视野）
    async loadLive(silent) {
      if (!this.lineNo) return
      this.loading = true
      // 先清空上一批车辆，让地图移除旧标记，避免旧位置气泡残留叠加
      this.busesByDir = { 0: [], 1: [] }
      if (!silent) this.selectedBus = null
      await this.$nextTick()
      try {
        const [up, down] = await Promise.all([this.fetchDirLive(0), this.fetchDirLive(1)])
        // 用上一帧位置 + 当前线路 polyline 估算每辆车的朝向（上行/下行）。
        // 原先方向全靠后端 dir 字段，遇到环线或 GPS heading 与线路走向不一致时容易翻；
        // 本算法在 60° 容差内判定同向/反向，置信度低于阈值（0.3）的保持原 dir。
        const prev = this.prevBusesByDir || { 0: [], 1: [] }
        // 估算各方向车辆行驶方向并为车辆附加推算字段
        const estBuses = (dir) => {
          const arr = (up && dir === 0 ? up : down) || []
          const polyline = this.routeByDir[dir] || []
          return arr.map((b, i) => {
            const pb = (prev[dir] || [])[i]
            const res = polyline.length >= 3
              ? estimateDirection(b, pb, polyline)
              : { direction: null, confidence: 0 }
            // 推算方向与置信度达标时采用该推算结果
            if (res.direction !== null && res.confidence >= 0.3) {
              return { ...b, _estDir: res.direction, _estConf: res.confidence }
            }
            return { ...b, _estDir: b.dir, _estConf: 0 }
          })
        }
        this.busesByDir = { 0: estBuses(0), 1: estBuses(1) }
        this.prevBusesByDir = { 0: [...(up || [])], 1: [...(down || [])] }
        // 自动刷新静默模式下不关闭详情窗与不移动视野
        if (silent) {
          // 自动刷新会重建地图（清 callout 残留），重建后回到 props 指定的中心；
          // 这里先还原用户平移/缩放后的视野，避免每隔 N 秒被拽回首辆车
          if (this._view) {
            this.mapCenter = { lat: this._view.center.lat, lng: this._view.center.lng }
            this.mapScale = this._view.scale
          }
        } else {
          // 聚焦地图到当前视角首辆车位置（API 坐标已是 GCJ-02）
          const first = this.shownBuses[0]
          if (first) this.mapCenter = { lat: first.lat, lng: first.lng }
        }
        // 重建地图组件，彻底清除上批标记与气泡残留（仅原生地图需要；自绘模式标记走 SVG/HTML 图层，无需重建）
        if (this.useMap) this.mapKey++
        // 首次拿到车辆时重新自适应（包含车辆分布），此后仅重绘避免画面跳动
        if (!this.camInited) this.fitRoute()
        // 车辆到位后营运公司徽章出现会让控制卡变高，需重新量取占位（未手动调整视角时会自动重排）
        else this.$nextTick(() => this.measureUi())
      } catch (e) {
        this.busesByDir = { 0: [], 1: [] }
      } finally {
        this.loading = false
      }
    },
    // 拉取并解析某方向在线车辆：掌上公交原生线路直连掌上公交；
    // 集团线先走武汉公交官方接口，官方报错或返回空列表时自动降级掌上公交
    async fetchDirLive(dir) {
      // 掌上公交原生线路（新洲 / 掌上木兰）：直接查询
      if (this.palmRealtime) {
        return await palmFetchRealtime(this.palmLineName, dir, this.lineNo)
      }
      // 集团线：先请求官方实时车辆接口
      try {
        const res = await boundlessFetch('detail-data', { lineId: buildLineCode(this.lineNo, dir) })
        // 官方业务失败按异常处理，进入降级分支
        if (!res.ok) throw new Error(res.error)
        // 用官方 arrived 的跨轮跃变标注本轮到站/离站事件（首帧无跃变，走距离兜底）
        const list = annotateArrival((res.data && res.data.lineBusDtoList) || [], this.lineNo, dir)
        // 归一化后的车辆数组
        const out = []
        // 逐辆解析坐标与编号
        list.forEach((b) => {
          // 提取纬度
          const lat = parseFloat(b.latitude)
          // 提取经度
          const lng = parseFloat(b.longitude)
          // 坐标非法则丢弃
          if (isNaN(lat) || isNaN(lng)) return
          // 还原加密车辆编号
          const orgId = decryptBusId(b.busId)
          // 组装与掌上公交同构的车辆对象
          out.push({
            dir,
            busId: b.busId,
            busNo: b.busNo,
            orgId: orgId || '',
            gpsSpeed: b.gpsSpeed,
            arrived: b.arrived,
            arrivalEvent: b.arrivalEvent,
            gpsTime: b.gpsTime,
            time: this.formatGpsTime(b.gpsTime),
            lat,
            lng,
          })
        })
        // 官方有车时直接返回，保持原有口径
        if (out.length) return out
      } catch (e) {
        // 官方接口不可用：继续走掌上公交兜底
      }
      // 官方拿不到（报错或空列表）→ 自动改走掌上公交
      try {
        // 取线路台账行用于解析掌上公交线路名
        const info = findLine(this.lineNo) || findLine(this.lineName)
        // 按集团线路名规则查询掌上公交（含环线后缀的多候选兜底）
        return await palmFetchRealtimeFallback(this.lineNo, info, dir, this.lineNo)
      } catch (e) {
        // 掌上公交也失败：返回空数组，不打断另一方向
        return []
      }
    },
    // —— 刷新间隔：全站唯一真源 ——
    loadRefreshPref() {
      this.refreshSec = getRefreshSec()
    },
    // 统一真源变化回调：本视图下拉 / 实时线路 / 设置面板任一处改动都会广播到这里
    applyRefreshSec(sec) {
      if (sec === this.refreshSec) return
      this.refreshSec = sec
      this.restartAutoRefresh()
      if (sec > 0 && !this.loading) this.loadLive(true)
    },
    // 兼容宿主 fire() 的历史转发入口
    onGlobalRefresh(sec) {
      this.applyRefreshSec(sec)
    },
    // 高德 KEY 变更（设置面板）即时跟随：重置官方轨迹标记后按当前线路重规划。
    // 清空 KEY 时已有官方轨迹需退回 OSRM/资产；有 KEY 时重新注入（KEY 可能换了）。
    onAmapKeyChange() {
      if (this.useMap || !this.lineNo) return
      this.amapOfficial = { 0: false, 1: false }
      this._amapInject = null
      // 清空 KEY 时把已贴路的方向重新交给 OSRM；有 KEY 时高德轨迹并行覆盖
      const key = getAmapKey()
      if (!key) this.assetSnapped = { 0: false, 1: false }
      this.planRouteViaOsrm()
      if (key) this.planRouteViaAmapKey()
      else this.renderSchematic()
    },
    // 底部栏「重扫」：线路态 = 刷新线路，全市态 = 本机逐方向重扫车辆（读服务端快照是进入时的默认行为）
    bottomRescan() {
      // 全市态下触发本机逐方向重扫快照
      if (this.cityOn) {
        this.runCity(true)
      } else {
        this.refreshNow()
      }
    },
    // 单击 ↻：立即拉一次（自动刷新模式下也用于手动补一次）
    refreshNow() {
      if (this.loading) return
      this.loadLive()
    },
    // 点导出：与 CopyPill 同口径——无内容时提示，否则按当前档位触发 copyOnlineBuses
    runExport() {
      if (!this.shownBuses.length) {
        uni.showToast({ title: '当前没有可导出的内容', icon: 'none' })
        return
      }
      this.copyOnlineBuses()
    },
    // 重建定时器（0 = 手动，不建定时器）
    restartAutoRefresh() {
      this.stopAutoRefresh()
      // 设置刷新间隔非零时启动自动刷新定时器
      if (this.refreshSec) {
        this._autoTimer = setInterval(() => {
          // 详情弹层打开时跳过，别把正在看的车辆信息刷没了
          if (this.selectedBus) return
          this.loadLive(true)
        }, this.refreshSec * 1000)
      }
    },
    // 停止自动刷新定时器并清空引用
    stopAutoRefresh() {
      // 存在自动刷新定时器时清除并置空
      if (this._autoTimer) {
        clearInterval(this._autoTimer)
        this._autoTimer = null
      }
    },
    // —— 全市公交视图：线网底图 / 快照 / 图层 / 双查询 ——
    async enterCity() {
      this.cityOn = true
      this.selectedBus = null
      // 全市取景与本线取景是两套，进来先作废上一次的自适应标记与视野
      this.camInited = false
      this._userMoved = false
      this._view = null
      this.loadCityPref()
      // 常驻查车窗：恢复的输入立即重算结果，不必等用户再敲一次
      if (this.orgSearchInput) this.doOrgSearch()
      // 线网是静态资产（不占 API 配额），与快照并行拉取：到位后自己重排
      this.ensureCityNet()
      this.restartAutoRefresh()
      // 有旧快照就先拿出来看（零请求），再后台刷新服务端最新快照
      const last = loadLastSnapshot()
      // 存在上次快照时先展示并提示正在刷新
      if (last) {
        this.applyCity(last)
        this.fitCity()
        const mins = Math.max(1, Math.round(snapshotAge(last) / 60000))
        uni.showToast({ title: `展示 ${mins} 分钟前的快照 · 正在刷新`, icon: 'none' })
      } else {
        this.fitCity()
      }
      await this.runCity(false)
    },
    // 退出全市视图并清理全市相关状态
    exitCity() {
      // 服务端快照读取不打断：切走视图后照常写入缓存，回到全市态直接复用；
      // 但本机逐方向重扫（点「刷新快照」触发）要取消剩余方向，别在后台空打好几百个请求
      if (this._sweepToken) {
        this._sweepToken.cancelled = true
        this._sweepToken = null
      }
      this.cityOn = false
      // 不重置 rankOpen：切出全市态只是把浮窗藏起来（v-if 带 cityOn），
      // 回到全市态要自动复现；只有浮窗右上角 ✕ 才会真正关闭
      this.cityDots = []
      this.cityNetPaths = []
      this.cityTags = []
      this.cityFilterNo = ''
      this.cityHitLine = null
      this.selectedBus = null
      // 回到线路视图：清掉全市视野与"用户已移动"标记，重新量占位并自适应整条线
      this.camInited = false
      this._userMoved = false
      this._view = null
      this.restartAutoRefresh()
      if (this.useMap) this.mapKey++
      this.$nextTick(() => this.measureUi())
    },
    // 从本地恢复编号标签档位与线网显示模式偏好
    loadCityPref() {
      try {
        const t = uni.getStorageSync('whbis:city-tags')
        if (t !== '' && t != null) this.cityTagMode = Number(t)
        const nm = uni.getStorageSync(CITY_NET_MODE_KEY)
        if (CITY_NET_MODES.includes(nm)) this.cityNetMode = nm
      } catch (e) { /* 存储不可用保持默认 */ }
    },
    // 线网显示模式循环：精简（默认，只突出主干）→ 全部（逐条）→ 关闭 → 精简
    cycleCityNetMode() {
      const i = CITY_NET_MODES.indexOf(this.cityNetMode)
      this.cityNetMode = CITY_NET_MODES[(i + 1) % CITY_NET_MODES.length]
      try { uni.setStorageSync(CITY_NET_MODE_KEY, this.cityNetMode) } catch (e) { /* 忽略 */ }
      // 原生模式重建折线覆盖物；自绘模式重画线网
      if (this.useMap) this.mapKey++
      else { this.renderCityNet(zoomScale(this.cam.zoom), this.canvas.w, this.canvas.h); this.drawCanvas() }
      uni.showToast({ title: this.cityNetModeLabel, icon: 'none' })
    },
    // 载入全市线网底图。几何本体挂 this._net 而不是 data：五万多个数字进 Vue 深代理
    // 会拖慢每一帧，而且它加载完就不再变，变的只是相机。
    ensureCityNet() {
      if (this._net) return Promise.resolve(this._net)
      if (this._netPromise) return this._netPromise
      this.cityNetBusy = true
      this._netPromise = loadCityNet()
        .then((net) => {
          this.cityNetBusy = false
          this._netPromise = null
          if (!net) return null
          // 预投影：经纬度一次性换成 Mercator 单位坐标，重绘时只剩「减相机 + 乘缩放」
          for (const d of net.dirs) {
            const n = d.n
            const mu = new Float64Array(n)
            const mv = new Float64Array(n)
            // 逐个线网点做 Mercator 预投影存入 Float64Array
            for (let i = 0; i < n; i++) {
              mu[i] = mercX(d.p[i * 2])
              mv[i] = mercY(d.p[i * 2 + 1])
            }
            d.mu = mu
            d.mv = mv
          }
          this._net = net
          this.cityNetStat = { count: net.count, dirCount: net.dirCount, stopCount: net.stopCount, updated: net.updated }
          this.cityNetTick++
          if (!this.cityOn) return net
          // 底图比快照晚到时，不该把用户已经拖到的视野抢回来
          if (!this.camInited) this.fitCity()
          else this.renderSchematic()
          if (this.useMap) this.mapKey++
          return net
        })
        .catch(() => {
          this.cityNetBusy = false
          this._netPromise = null
          return null
        })
      return this._netPromise
    },
    // 当前视口的经纬矩形（两种渲染模式的视野来源不同：原生看 _view，自绘看 cam）
    _cityRect(w, h) {
      let s
      let u0
      let v0
      // 原生模式下按 _view 视野换算裁剪矩形范围
      if (this.useMap) {
        const v = this._view || {}
        s = zoomScale(v.scale || this.mapScale || 13)
        const c = v.center || this.mapCenter
        u0 = mercX(c.lng) - (w / 2) / s
        v0 = mercY(c.lat) - (h / 2) / s
      } else {
        s = zoomScale(this.cam.zoom)
        u0 = this.cam.u - this.projCenter.x / s
        v0 = this.cam.v - this.projCenter.y / s
      }
      return {
        minLng: invMercX(u0),
        maxLng: invMercX(u0 + w / s),
        // Mercator 的 v 向南增大，所以矩形上边 v0 对应最高纬度
        minLat: invMercY(v0 + h / s),
        maxLat: invMercY(v0),
      }
    },
    // 视口内要绘的方向：先按包围盒裁剪，超预算时留站点多的（主干线视觉权重更高）
    pickCityDirs(rect, cap) {
      const net = this._net
      if (!net) return []
      const q = String(this.cityFilterNo || '').trim()
      const hit = []
      // 遍历线网方向按筛选与包围盒挑选视口内方向
      for (const d of net.dirs) {
        if (q && String(d.no) !== q && String(d.code) !== q) continue
        if (!bboxIntersects(d.bb, rect)) continue
        hit.push(d)
      }
      if (hit.length <= cap) return hit
      hit.sort((a, b) => b.n - a.n)
      return hit.slice(0, cap)
    },
    // 全市线网走向（自绘模式）。三种模式：
    //   off   —— 只画车点，不画线网（车流分布看得最清楚）
    //   lite  —— 默认：淡色全网纹理打底 + 只突出站点多的主干线（上限 90 条），层次分明不再糊成一团
    //   full  —— 旧行为：视野内每条线逐条加重（最多 260 条），线路多时会密，供需要逐条辨认时用
    // 命中线路号筛选时一律逐条加重该线，避免单条走向被背景纹理漫掉。
    renderCityNet(s, w, h) {
      const net = this._net
      // 线网缺失或关闭模式时不绘制直接返回
      if (!net || this.cityNetMode === 'off') {
        this.cityNetPaths = []
        return
      }
      const rect = this._cityRect(w, h)
      const q = String(this.cityFilterNo || '').trim()
      const filtered = !!q
      const fuse = this.cam.zoom < CITY_NET_FUSE_ZOOM
      // lite：视野内主干优先（按站数），full：上限放宽到 260
      const modeCap = filtered ? CITY_NET_MAX_PATHS : (this.cityNetMode === 'lite' ? CITY_NET_LITE_PATHS : CITY_NET_MAX_PATHS)
      const allDirs = this.pickCityDirs(rect, Math.max(modeCap, fuse ? net.dirCount : 0))
      // 精简模式：分「背景纹理」与「主干突出」两层。
      //   背景 = 未被选中的线，合并成两条极淡巨路径（保留网络形状，不抢视线）；
      //   主干 = 站数最多的前 modeCap 条，逐条正常描边。
      let detailDirs = allDirs
      let bgDirs = []
      // 精简模式下未筛选且方向过多时收敛绘制数量
      if (this.cityNetMode === 'lite' && !filtered && allDirs.length > modeCap) {
        const byN = [...allDirs].sort((a, b) => b.n - a.n)
        detailDirs = byN.slice(0, modeCap)
        const picked = new Set(detailDirs)
        bgDirs = allDirs.filter((d) => !picked.has(d))
      }
      // 点预算按真正逐条绘制的线计算（背景层单独拼、也吃总量，一并计入）
      let total = 0
      for (const d of detailDirs) total += d.n
      for (const d of bgDirs) total += d.n
      const step = total > CITY_NET_MAX_PTS ? Math.ceil(total / CITY_NET_MAX_PTS) : 1
      const cu = this.cam.u
      const cv = this.cam.v
      const cx = this.projCenter.x
      const cy = this.projCenter.y
      // 热点：上千条线 × 上万点逐帧拼 SVG path。Math.round 数值拼接比 toFixed(1) 的字符串
      // 格式化更快（两者都是 0.1px 精度），是拖动卡顿的主因之一。
      const r1 = (v) => Math.round(v * 10) / 10
      // 按 parts（[from,to] 索引对）分段画：跨站跳变（飞线）处断开，每段各自 M 起笔，不跨段硬连
      const pathOf = (d) => {
        const parts = d.parts || [[0, d.n - 1]]
        const seg = []
        // 按 [起点,终点] 索引对逐点生成线网路径
        for (const [from, to] of parts) {
          if (to - from < 1) continue
          let first = true
          // 在起始与结束索引间按步长取点追加到路径
          for (let i = from; i <= to; i += step) {
            const x = r1((d.mu[i] - cu) * s + cx)
            const y = r1((d.mv[i] - cv) * s + cy)
            seg.push((first ? 'M' : 'L') + x + ' ' + y)
            first = false
          }
          if ((to - from) % step !== 0) {
            const x = r1((d.mu[to] - cu) * s + cx)
            const y = r1((d.mv[to] - cv) * s + cy)
            seg.push('L' + x + ' ' + y)
          }
        }
        return seg.join('')
      }
      const paths = []
      // ① 背景纹理层（淡、细、先画）：远景合并全部、近景只合并非主干；完全不抢视线
      const bgPool = bgDirs.length ? bgDirs : (fuse && !filtered ? allDirs : [])
      // 背景纹理路径存在时并入绘制列表
      if (bgPool.length) {
        const buf = [[], []]
        for (const d of bgPool) buf[d.dir].push(pathOf(d))
        // 按下行、上行顺序把背景路径合并为淡色路径
        for (const dir of [1, 0]) {
          if (!buf[dir].length) continue
          paths.push({ key: 'fuse' + dir, d: buf[dir].join(''), color: DIR_STYLE[dir].svgStroke, w: 1.2, op: 0.22 })
        }
      }
      // ② 主干 / 逐条层：lite 用中等粗细+较高透明度，full/filtered 用旧口径（w4）
      // lite 模式任何缩放都画主干（上限 90 条），否则远景只剩淡纹理→看起来「有站没线连」；
      // full 模式远景仍只保留淡纹理（1000+ 条 w4 会糊屏且白画一遍）。
      const drawIndividual = filtered || !fuse || this.cityNetMode === 'lite'
      // 需要逐条绘制时遍历明细方向
      if (drawIndividual) {
        const lineW = this.cityNetMode === 'lite' && !filtered ? 2.6 : 4
        const lineOp = this.cityNetMode === 'lite' && !filtered ? 0.85 : 1
        // 遍历明细方向逐条生成折线，可疑线画淡虚线
        for (const d of detailDirs) {
          if (d.n < 2) continue
          // 坐标可疑的方向改用淡虚线提示不画实飞线
          if (d.suspect) {
            // 坐标可疑（2 点跨城 / 全跳变）：极淡虚线提示「这条线存在但坐标不可信」，不画成实飞线
            paths.push({ key: d.code + '-' + d.dir, d: pathOf(d), color: DIR_STYLE[d.dir].svgStroke, w: 1.2, op: 0.3, dash: '3 4' })
          } else {
            paths.push({ key: d.code + '-' + d.dir, d: pathOf(d), color: DIR_STYLE[d.dir].svgStroke, w: lineW, op: lineOp })
          }
        }
      }
      this.cityNetPaths = markRaw(paths)
    },
    // 自编号标签（自绘模式）：只在近景出现，并做像素级避让，数量封顶。
    // mode 0=关闭 1=仅自编号 2=自编号+线路号（337 · 319N2379）
    buildCityTags(dots) {
      if (!this.cityTagMode) return []
      if (this.cam.zoom < CITY_TAG_MIN_ZOOM) return []
      const cands = dots.filter((d) => d.bus && d.bus.orgId)
      // 选中/刚定位的车优先占位，其余按速度档高到低（快车的自编号更有意义）
      cands.sort((a, b) => (this._tagPri(b.bus) - this._tagPri(a.bus)) || (b.bus.band - a.bus.band))
      const taken = []
      const out = []
      // 遍历候选圆点按优先级排序构建标签
      for (const d of cands) {
        if (out.length >= CITY_TAG_MAX) break
        const org = this.busNoText(d.bus)
        const dirTxt = d.bus.dir === 0 ? '上行' : '下行'
        const text = this.cityTagMode === 2 ? `${d.bus.no || ''} · ${org} · ${dirTxt}` : org
        const bw = textW(text) * 0.8
        const y = d.y - 17
        const box = { x1: d.x - bw / 2, x2: d.x + bw / 2, y1: y - 6, y2: y + 6 }
        if (taken.some((b) => !(box.x2 <= b.x1 || b.x2 <= box.x1 || box.y2 <= b.y1 || b.y2 <= box.y1))) continue
        taken.push(box)
        out.push({ key: text + '-' + d.bus.busId, x: d.x, y, text, color: SPEED_BANDS[d.bus.band].color, sel: d.bus === this.selectedBus })
      }
      return out
    },
    // 按车辆是否被选中或刚定位计算标签优先级
    _tagPri(bus) {
      if (bus === this.selectedBus) return 3
      if (bus === this.locatedBus) return 2
      return 1
    },
    // 切换全市自编号标签的显示档位
    toggleCityTags() {
      this.cityTagMode = (this.cityTagMode + 1) % 3
      try {
        uni.setStorageSync('whbis:city-tags', this.cityTagMode)
      } catch (e) { /* 忽略 */ }
      this.renderSchematic()
      if (this.useMap) this.mapKey++
    },
    // 读取全市快照（默认）：服务端后台每 30 分钟扫一份（含经纬度）写入 Neon，前端只读；
    // URL 带时间戳绕过 CDN 缓存，保证拿到最新一份。
    // force = 用户点「刷新快照」：本机直接逐方向向上游拉取（sweepCity），不再读服务端快照；
    // 本机全扫失败 / 一辆没拉到时才回退服务端快照，别把空画面留给用户。
    async runCity(force) {
      if (this.cityBusy) return
      if (!this.cityOn) this.cityOn = true
      this.cityBusy = true
      this.cityProgress = 0
      try {
        let snap = null
        let errMsg = ''
        // 强制刷新时本机逐方向重扫全市快照
        if (force) {
          const token = { cancelled: false }
          this._sweepToken = token
          try {
            snap = await sweepCity({
              token,
              concurrency: 12,
              onProgress: (p) => {
                this.cityProgress = p.total ? Math.round((p.done / p.total) * 100) : 0
              },
            })
          } catch (e) {
            errMsg = String((e && e.message) || e)
          } finally {
            this._sweepToken = null
          }
          // 切出全市态时已取消：结果不再上屏（快照缓存由 sweepCity 按既有语义处理）
          if (token.cancelled) return
          // 本机重扫无结果时回退读取服务端快照
          if (!snap || !snap.count) {
            try {
              snap = await loadServerSnapshot()
            } catch (e) {
              errMsg = errMsg || String((e && e.message) || e)
            }
          }
        } else {
          try {
            snap = await loadServerSnapshot()
          } catch (e) {
            errMsg = String((e && e.message) || e)
          }
        }

        // 快照存在时应用到视图并保存后对焦提示
        if (snap) {
          this.applyCity(snap)
          saveSnapshot(snap)
          if (!this.cityOn) return
          this.fitCity()
          const title = force
            ? `本机重扫完成：${snap.count} 辆在运（${Math.max(1, Math.round((snap.ms || 0) / 1000))}s）`
            : `全市快照：${snap.count} 辆在运（${snapshotAge(snap) < 60000 ? '刚刚' : Math.round(snapshotAge(snap) / 60000) + '分钟前'}）`
          uni.showToast({ title, icon: 'none' })
        } else {
          uni.showToast({ title: errMsg ? '拉取失败：' + errMsg : '服务器无可用快照，请检查网络连接', icon: 'none' })
        }
      } finally {
        this.cityBusy = false
        this.cityProgress = 0
      }
    },
    // 把快照装进视图（不动视野，交给调用方决定要不要 fit）
    applyCity(snap) {
      this.cityMeta = {
        at: snap.at,
        ms: snap.ms,
        total: snap.total,
        done: snap.done,
        failed: snap.failed,
        lines: snap.lines,
        count: snap.count,
        partial: !!snap.partial,
      }
      this.cityBuses = markRaw((snap.buses || []).map((b) => markRaw(b)))
      // 常驻查车窗：快照刷新后按当前输入重算（首屏恢复的输入此时才有数据可匹配）
      if (this.orgSearchInput) this.doOrgSearch()
      // 详情窗可能开着上一批的对象，跟到新对象上，跟不到就关掉
      if (this.selectedBus) {
        const again = this.cityBuses.find((b) => b.busId === this.selectedBus.busId)
        this.selectedBus = again || null
      }
      if (this.useMap) this.mapKey++
      else this.renderSchematic()
    },
    // 全市视野：筛选命中某条线时按那条线取景，否则按车辆包围盒；两者都还没到位就落到线网整体
    fitCity() {
      const q = String(this.cityFilterNo || '').trim()
      const pts = []
      const net = this._net
      // 存在筛选线路与线网时收集其走向点集
      if (q && net) {
        // 遍历线网方向收集筛选线路的点集
        for (const d of net.dirs) {
          if (String(d.no) !== q && String(d.code) !== q) continue
          for (let i = 0; i + 1 < d.p.length; i += 2) pts.push({ lat: d.p[i + 1], lng: d.p[i] })
        }
      }
      const list = q ? this.cityShown : this.cityBuses
      // 筛选线路无走向点时改用车辆包围盒定视野
      if (!pts.length) {
        // 车辆列表也为空时用线网整体包围盒
        if (!list.length) {
          // 刚进视图、连快照都没有：用线网整体包围盒，至少把武汉市框住
          const bb = net && net.bbox
          if (!bb) return
          this._userMoved = false
          this.fitPoints([{ lat: bb.minLat, lng: bb.minLng }, { lat: bb.maxLat, lng: bb.maxLng }])
          this.camInited = true
          return
        }
        // 一千多辆全进包围盒没必要，等距抽 200 个点足够定边界
        const step = Math.max(1, Math.ceil(list.length / 200))
        for (let i = 0; i < list.length; i += step) pts.push({ lat: list[i].lat, lng: list[i].lng })
      } else {
        // 命中线路的在运车辆一并包进来（它们可能在端点外的区间车上）
        for (const b of list) pts.push({ lat: b.lat, lng: b.lng })
      }
      this._userMoved = false
      this.fitPoints(pts)
      this.camInited = true
    },
    // 全市态的原生标记：先按当前视野裁剪，再做像素网格聚合，最后按速度分档取图标。
    // 1300 个 DOM marker 会把 <map> 拖垮，聚合后稳定在两三百个。
    cityNativeMarkers() {
      void this.viewTick // _view 不是响应式的，靠这个计数感知平移/缩放后重算
      void this.cityDirty // 自编号补完也算内容变更
      const list = this.cityShown
      const hit = new Map()
      this._cityHit = hit
      if (!list.length) return []
      // 裁剪区用宿主 <map> 的实测矩形：嵌入态下它不是整窗，this.canvas 只作兜底
      const vp = this._cityViewport()
      const w = vp.w
      const h = vp.h
      const items = []
      const pad = 40
      // 遍历筛选后的车辆生成原生地图圆点标记
      for (const b of list) {
        const p = this._projectTo(b.lat, b.lng, w, h)
        if (p.x < -pad || p.y < -pad || p.x > w + pad || p.y > h + pad) continue
        items.push({ x: p.x, y: p.y, b })
      }
      const scale = (this._view && this._view.scale) || this.mapScale || 13
      const cell = scale >= CITY_CLUSTER_MIN_ZOOM ? 0 : CITY_CELL_NATIVE
      // 近景才给单车标自编号：1300 个 label 覆盖物会把 <map> 压死
      const showTag = this.cityTagMode > 0 && scale >= CITY_TAG_MIN_SCALE
      let tagCount = 0
      const out = []
      clusterPoints(items, cell).forEach((c, i) => {
        // 聚合结果命中单车时准备编号标签信息
        if (c.bus) {
          const id = CITY_DOT_ID + i
          const marker = {
            id,
            latitude: c.bus.lat,
            longitude: c.bus.lng,
            // 同样不传 title：uni-h5 会在点击时把 title 生成的 callout 切到可见
            iconPath: assetUrl(`/static/img/map/bus-city-${c.bus.band}.png`),
            width: 15,
            height: 15,
          }
          // 缩放达到门槛且名额未用时为车辆附加自编号标签
          if (showTag && tagCount < CITY_TAG_MAX && c.bus.orgId) {
            tagCount++
            const org = this.busNoText(c.bus)
            const dirTxt = c.bus.dir === 0 ? '上行' : '下行'
            const labelContent = this.cityTagMode === 2 ? `${c.bus.no || ''} · ${org} · ${dirTxt}` : org
            marker.label = {
              content: labelContent,
              color: '#0B1020',
              fontSize: 10,
              borderRadius: 8,
              bgColor: 'rgba(255, 255, 255, 0.95)',
              padding: 3,
              textAlign: 'center',
              borderColor: 'rgba(0, 0, 0, 0)',
              borderWidth: 0,
            }
          }
          out.push(marker)
          hit.set(id, { bus: c.bus })
        } else {
          const id = CITY_CLUSTER_ID + i
          const ll = this._unproject(c.x, c.y, w, h)
          out.push({
            id,
            latitude: ll.lat,
            longitude: ll.lng,
            iconPath: assetUrl('/static/img/map/bus-city-cluster.png'),
            width: 30,
            height: 30,
            label: {
              content: String(c.n),
              color: '#FFFFFF',
              fontSize: 11,
              fontWeight: 'bold',
              borderRadius: 12,
              bgColor: accentRgba(0.92), // 聚合数字标签底色跟随主题色（marker 吃不到 CSS 变量）
              padding: 3,
              textAlign: 'center',
              borderColor: 'rgba(0, 0, 0, 0)',
              borderWidth: 0,
            },
          })
          hit.set(id, { lat: ll.lat, lng: ll.lng, n: c.n })
        }
      })
      return out
    },
    // 全市裁剪/聚合用的视口尺寸：优先取当前渲染宿主元素的实测矩形
    _cityViewport() {
      const host = this._hoverHostEl()
      const r = host && host.getBoundingClientRect ? host.getBoundingClientRect() : null
      if (r && r.width > 1 && r.height > 1) return { w: r.width, h: r.height }
      return this.canvas
    },
    // 屏幕像素 → 经纬度（_projectTo 的逆运算）：聚合团要把它换算回中心点才能定位
    _unproject(x, y, w, h) {
      // 原生模式下按 _view 逆投影将屏幕点转为经纬度
      if (this.useMap) {
        const v = this._view || {}
        const s = zoomScale(v.scale || this.mapScale || 13)
        const c = v.center || this.mapCenter
        return {
          lat: invMercY(mercY(c.lat) + (y - h / 2) / s),
          lng: invMercX(mercX(c.lng) + (x - w / 2) / s),
        }
      }
      const s = zoomScale(this.cam.zoom)
      return {
        lat: invMercY(this.cam.v + (y - this.projCenter.y) / s),
        lng: invMercX(this.cam.u + (x - this.projCenter.x) / s),
      }
    },
    // 自绘模式下的车点/聚合团点击
    onCityDotTap(d) {
      if (this._suppressClick) return
      // 点击圆点命中车辆时打开其详情窗
      if (d.bus) {
        this.selectBus(d.bus)
        return
      }
      // 聚合团：以该点为锚放大，把团展开成单车
      this.zoomAt(d.x, d.y, 1.2)
    },
    // 通查（顶栏搜索是全站唯一查询入口，宿主在全市态把 pick 转交到这里）：
    // ① 线路号命中线网 → 收景到那条线（只绘它的两个方向）；
    // ② 底图无几何但快照里有它的车 → 退化成「只筛车」；
    // ③ 线路维度全空 → 再按车辆自编号在快照里找车（正向 MD5，无需编号字典）；
    // ④ 全空才报未命中。一框通吃线路号与自编号（3240 这类自编号不是线路号）
    cityFilterByNo(raw) {
      raw = String(raw == null ? '' : raw).trim()
      // 查询内容为空时提示输入并结束
      if (!raw) {
        uni.showToast({ title: '请输入线路号或车辆自编号', icon: 'none' })
        return
      }
      const hit = netSearchLines(raw, 1)[0] || null
      // 线网未命中时继续在快照车辆中查找
      if (!hit) {
        const inSnap = this.cityBuses.some((b) => String(b.no).includes(raw) || String(b.code) === raw)
        // 快照中也无匹配时再按自编号查找车辆
        if (!inSnap) {
          const b = findBusByOrgId(raw, this.cityBuses)
          // 自编号也未命中时提示未找到并清空查询
          if (!b) {
            uni.showToast({ title: `线网与在运车辆里都没有「${raw}」`, icon: 'none' })
            this.clearCityQuery()
            return
          }
          // 筛选会把它藏起来，先整组清掉再定位
          this.cityFilterNo = ''
          this.cityHitLine = null
          this.selectBus(b)
          this.focusBus(b)
          uni.showToast({ title: `自编号 ${b.orgId || raw} · ${b.no} 路（${b.dir === 0 ? '上行' : '下行'}）已定位`, icon: 'none' })
          return
        }
        this.cityHitLine = null
        this.cityFilterNo = raw
        this._applyCityFilter(true)
        uni.showToast({ title: `「${raw}」暂无走向数据，已按在运车辆筛选`, icon: 'none' })
        return
      }
      // 归一成线网里的真实线路号：lineCode 与展示线路号不是一回事（1001 是电1、2001 是 J1），
      // 拿用户敲进去的数字段去精确匹配会一条都不中
      this.cityHitLine = hit
      this.cityFilterNo = hit.no
      this.selectedBus = null
      this._applyCityFilter(true)
      uni.showToast({ title: `${hit.no} 路 · ${hit.dirs.length} 个方向 · 已定位走向`, icon: 'none' })
    },
    // 清除线路筛选，看回全市（不动视野：用户可能正盯着某个角落）
    clearCityQuery() {
      if (!this.cityFilterNo && !this.cityHitLine) return
      this.cityHitLine = null
      this.cityFilterNo = ''
      this._applyCityFilter(false)
    },
    // 筛选一变就要重取景 + 重算图层：原生靠重建 <map>（折线是 computed），自绘直接排一次
    _applyCityFilter(fit) {
      // 需要自适应时调用 fitCity 对焦全市
      if (fit) {
        this.camInited = false
        this._userMoved = false
        this.fitCity()
      }
      if (this.useMap) this.mapKey++
      else this.renderSchematic()
    },
    // 从一辆车跳到它所属的线路（交给宿主换线，同时退出全市图层）；fromCity 标记 = 全市内部
    // 的「打开线路」出口，宿主在全市态收到它仍走换线，而不是当成顶栏查询转交筛选
    openCityLine(bus) {
      if (!bus || !bus.code) return
      this.exitCity()
      this.$emit('pick-line', {
        lineCode: buildLineCode(bus.code, bus.dir),
        lineName: bus.no || bus.code,
        direction: Number(bus.dir || 0),
        startStop: '',
        endStop: '',
        fromCity: true,
      })
    },
    // 「已筛选」芯片点击：把当前筛选的线路正式打开（退出全市 → 宿主换线）；✕ 才是看回全市
    openFilteredLine() {
      const no = String(this.cityFilterNo || '').trim()
      if (!no) return
      // 优先用线网命中的真实 lineCode（电1 的 code 是 1001 这类），快照兜底，最后才按号码拼
      let code = this.cityHitLine && this.cityHitLine.code
      // 未取到真实线路码时按号码拼装兜底 lineCode
      if (!code) {
        const b =
          this.cityBuses.find((x) => String(x.no) === no) ||
          this.cityBuses.find((x) => String(x.no).includes(no))
        code = b && b.code
      }
      if (!code) code = buildLineCode(no, 0)
      this.exitCity()
      this.$emit('pick-line', {
        lineCode: code,
        lineName: no,
        direction: 0,
        startStop: '',
        endStop: '',
        fromCity: true,
      })
    },
    // 原生地图平移/缩放后记住视野，供自动刷新重建地图时还原
    onRegionChange(e) {
      const d = (e && e.detail) || {}
      const c = d.centerLocation || d.center
      if (!c || c.latitude == null || c.longitude == null) return
      this._view = {
        center: { lat: Number(c.latitude), lng: Number(c.longitude) },
        scale: d.scale != null ? Number(d.scale) : this.mapScale,
      }
      // 全市聚合以屏幕像素为网格，视野一变裁剪与团心全部跟着变，必须 bump 一下才能重算 marker
      if (this.cityOn) this.viewTick++
    },
    // —— 自绘走向图：画布尺寸 / 相机 / 手势交互 ——
    syncCanvasSize() {
      // #ifdef H5
      this.canvas = { w: window.innerWidth, h: window.innerHeight }
      // #endif
      // #ifndef H5
      try {
        const info = uni.getSystemInfoSync()
        this.canvas = { w: Math.round(info.windowWidth), h: Math.round(info.windowHeight) }
      } catch (e) { /* 保留默认尺寸 */ }
      // #endif
      this.projCenter = { x: this.canvas.w / 2, y: this.canvas.h / 2 }
      this.renderSchematic()
    },
    // 面板自由缩放（仅 H5/桌面）：给控制卡 / 右侧栏 / 车辆卡 / 时刻表卡挂拖拽手柄，
    // 尺寸记忆在 localStorage（键见 panelResize.js），双击手柄复位。
    // 幂等：同一 DOM 节点只挂一次（__rs 标记）；面板随 v-if 重建出的新节点在下次 measureUi 时补挂。
    setupPanelResize() {
      if (typeof document === 'undefined' || typeof window === 'undefined') return
      const vh = window.innerHeight || 800
      // 左侧控制卡（.ctrl）高度固定、由 CSS 自然贴合内容，**不接可缩放手柄**：
      // 用户曾拖出虚高记忆 → 面板底部留大片空白；且顶栏是卡内首块，拉高只会压缩地图可视区。
      // 清掉历史记忆键 + 可能残留的内联高度 / 手柄 DOM（从旧版升级上来的页面样式仍生效），
      // 让卡片回到 CSS 自然高度。右侧车辆卡 / 时刻表卡仍开放调高度（maxHeight + 内部列表滚动）。
      try {
        uni.removeStorageSync('whbis:panel-size:v1:ctrl')
        const ctrlEl = document.querySelector('.boundless-ctrl')
        // 控制卡存在时清理历史高度与残留手柄
        if (ctrlEl) {
          ctrlEl.style.height = ''
          ctrlEl.style.overflow = ''
          const oldGrip = ctrlEl.querySelector('.boundless-rs-grip')
          if (oldGrip) oldGrip.remove()
          ctrlEl.__rs = null
          // 控制卡存在旧 ResizeObserver 时先断开
          if (ctrlEl.__ro) { ctrlEl.__ro.disconnect(); ctrlEl.__ro = null }
        }
      } catch (e) { /* 存储不可用忽略 */ }
      // 用 height（非 maxHeight）固定面板高度：用户拖到的高度就是最终高度，
      // 刷新车辆数据只改变内部列表内容、面板不再随内容一起长高/缩短。
      const specs = [
        { sel: '.boundless-panel', opts: { key: 'panel', axis: 'y', edge: 'bottom', heightProp: 'height', clip: true, minH: 120, maxH: vh - 48, onResize: () => this.scheduleMeasure() } },
        { sel: '.boundless-plan-side', opts: { key: 'plan', axis: 'y', edge: 'bottom', heightProp: 'height', clip: true, minH: 120, maxH: vh - 48, onResize: () => this.scheduleMeasure() } },
      ]
      specs.forEach((sp) => {
        const el = document.querySelector(sp.sel)
        if (!el) return
        // 节点已挂手柄时只需再校正一次高度：单线路/全市切换后内容变高，
        // 记忆里较小的旧高度要把卡片撑到内容高，否则底部按钮会溢到卡片外
        if (el.__rs) {
          if (el.__rs.refit) el.__rs.refit()
        } else {
          el.__rs = createResizable(el, sp.opts)
          ;(this._resizers || (this._resizers = [])).push(el.__rs)
        }
      })
    },
    // 量取控制卡 / 右侧栏（车辆面板 + 时刻表面板）/ 图例实际占位（此项目样式用 rpx，不能用固定 px 推算）
    // 面板拖动 / 多 watcher 同帧触发时会连续多次 measureUi，每次都是 6 个 boundingClientRect
    // （强制 layout）。合并到每帧一次：拖动跟手由 panelResize 自己写 style，量测延后一帧无感。
    scheduleMeasure() {
      if (this._measureRaf) return
      const raf = (typeof window !== 'undefined' && window.requestAnimationFrame)
        ? (cb) => window.requestAnimationFrame(cb)
        : (cb) => setTimeout(cb, 16)
      this._measureRaf = raf(() => {
        this._measureRaf = null
        this.measureUi()
      })
    },
    // 测量控制卡、侧栏等 UI 元素在画布中的占位
    measureUi() {
      const q = uni.createSelectorQuery().in(this)
      q.select('.boundless-ctrl').boundingClientRect()
      q.select('.boundless-side-col').boundingClientRect()
      q.select('.boundless-schematic-legend').boundingClientRect()
      q.select('.boundless-schematic').boundingClientRect()
      q.select('.boundless-city-legend').boundingClientRect()
      q.select('.boundless-rank-card').boundingClientRect()
      q.select('.boundless-lmap-page').boundingClientRect()
      q.select('.boundless-bottom-bar').boundingClientRect()
      q.exec((res) => {
        const arr = res || []
        const prevCtrl = this.uiRects.ctrl
        const prevSide = this.uiRects.side
        const prevRank = this.uiRects.rank
        this.uiRects = {
          ctrl: arr[0] || null,
          side: arr[1] || null,
          legend: arr[2] || arr[4] || null,
          rank: arr[5] || null,
          // 根节点选择器在部分端查不到时退回 $el，保证 CSS 变量始终能算出来
          stage: arr[6] || (() => {
            const el = this.$el && (this.$el.$el || this.$el)
            return el && el.getBoundingClientRect ? el.getBoundingClientRect() : null
          })(),
        }
        // 底部快捷栏（组名 + 按钮行）实测高度写成全局 CSS 变量：所有贴底面板
        // （车速图例 / 实时线路浮窗 / 车辆面板）据此上移，避免被底栏压住或互相盖住。
        // 写在 documentElement 上而非组件根：FloatWin 是 map 页的兄弟节点，继承不到组件根变量。
        const bar = arr[7]
        // 底栏存在且可读取高度时写入 barReserve 并发布 CSS 变量
        if (bar && bar.height && typeof document !== 'undefined' && document.documentElement) {
          // 手机端多了一层 APP 底部标签栏：可绘区与贴底浮窗要连它一起避让。
          // PC 端 --boundless-whbis-tab-h 不存在，取 0，原有口径完全不变。
          let tabH = 0
          if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 720px)').matches) {
            const host = document.querySelector('.boundless-home') || document.documentElement
            tabH = parseFloat(getComputedStyle(host).getPropertyValue('--boundless-whbis-tab-h')) || 0
          }
          this.barReserve = Math.round(bar.height + 8 + tabH)
          document.documentElement.style.setProperty('--boundless-whbis-bar-h', this.barReserve + 'px')
        }
        // H5 有原生标题栏（--window-top），窗口高度不等于画布高度，以实际画布矩形为准
        const box = arr[3]
        const prevCanvas = this.canvas
        // 主舞台盒子尺寸有效时更新画布尺寸
        if (box && box.width && box.height) {
          this.canvas = { w: Math.round(box.width), h: Math.round(box.height) }
        }
        // 控制卡/面板高度会随异步数据（营运公司徽章、车辆数）变化，画布也可能因窗口缩放变化；
        // 占位变了就得重排，但用户已手动平移/缩放时保持其视角不动
        const changed = (prev, now) => !!(prev && now && Math.abs(now.bottom - prev.bottom) > 8)
        // 榜单从无到有/从有到无会吃掉右侧整块绘制区，必须重排（changed 只比较都有值的情况）
        const rankToggled = !!prevRank !== !!this.uiRects.rank
        const grew = changed(prevCtrl, this.uiRects.ctrl) || changed(prevSide, this.uiRects.side) ||
          rankToggled || changed(prevRank, this.uiRects.rank)
        const resized = prevCanvas.w !== this.canvas.w || prevCanvas.h !== this.canvas.h
        if (!this.camInited || ((grew || resized) && !this._userMoved)) this.fitRoute()
        else this.renderSchematic()
        // 面板可能刚随 v-if 出现（如切离全市态出侧栏、载入线路出时刻表卡）→ 补挂缩放手柄
        this.setupPanelResize()
      })
    },
    // 可绘制矩形：避开左上控制卡、右侧栏 / 车速榜浮窗（桌面）/ 底部横栏（手机）、底部图例
    fitRect() {
      const { w, h } = this.canvas
      const c = this.uiRects.ctrl
      // 折叠时榜单只剩标题一条，不再占用右侧绘制区（收起前那一大片要避让）
      const p = this.uiRects.side || (this.rankFolded ? null : this.uiRects.rank)
      const lg = this.uiRects.legend
      let x0 = 28
      let y0 = c ? Math.min(c.bottom + 26, h * 0.58) : h * 0.3
      let x1 = w - 28
      // 底部预留：取「图例高度」与「底部快捷栏高度」的较大值，两者可能共存（移动端图例在栏上方）。
      // 只扣图例会让线路/车点被底栏压住，而不是被图例压住。
      let y1 = h - Math.max((lg ? lg.height : 30) + 40, 40 + (parseFloat(this.barReserve) || 0))
      // 侧栏或榜单存在时按其位置收缩可绘制区
      if (p) {
        if (p.top > h * 0.5) y1 = Math.min(y1, p.top - 24)
        else if (p.width < w * 0.5) x1 = Math.min(x1, w - p.width - 46)
      }
      // 可用宽度过窄时放宽左右边距
      if (x1 - x0 < 220) { x0 = 20; x1 = w - 20 }
      // 可用高度过窄时放宽上下边距
      if (y1 - y0 < 200) { y0 = Math.min(y0, Math.max(60, h * 0.2)); y1 = h - 80 }
      return { x0, y0, x1, y1 }
    },
    // 相机自适应到整条线路（含在线车辆），并让线路中心落在可绘制区域中心
    fitRoute() {
      // 全市态下"全览"览的是车点包围盒，不能拿本线站点把视野拽回去
      if (this.cityOn) { this.fitCity(); return }
      const pts = []
      ;[0, 1].forEach((d) => {
        ;(this.stopsByDir[d] || []).forEach((st) => {
          const lat = parseFloat(st.latitude)
          const lng = parseFloat(st.longitude)
          if (!isNaN(lat) && !isNaN(lng)) pts.push({ lat, lng })
        })
        // 贴路几何会绕出站点包围盒（真实绕行 / 掉头），只按站点算视野会把这些段挤到边缘甚至裁掉
        ;(this.routeByDir[d] || []).forEach((p) => {
          const lat = parseFloat(p.latitude)
          const lng = parseFloat(p.longitude)
          if (!isNaN(lat) && !isNaN(lng)) pts.push({ lat, lng })
        })
      })
      this.shownBuses.forEach((b) => pts.push({ lat: b.lat, lng: b.lng }))
      this.fitPoints(pts)
    },
    // 把一组点装进可绘制区（线路全览与全市分布共用同一套换算）
    fitPoints(pts) {
      // 点集为空时回退绘制示意线路图
      if (!pts.length) { this.renderSchematic(); return }
      const us = pts.map((p) => mercX(p.lng))
      const vs = pts.map((p) => mercY(p.lat))
      const minU = Math.min(...us), maxU = Math.max(...us)
      const minV = Math.min(...vs), maxV = Math.max(...vs)
      const rect = this.fitRect()
      const availW = Math.max(160, rect.x1 - rect.x0)
      const availH = Math.max(160, rect.y1 - rect.y0)
      const sFit = Math.min(availW / Math.max(maxU - minU, 1e-7), availH / Math.max(maxV - minV, 1e-7))
      this.cam = {
        u: (minU + maxU) / 2,
        v: (minV + maxV) / 2,
        zoom: clampNum(Math.log2(sFit / 256), 8, 18.5),
      }
      this.projCenter = { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 }
      this.camInited = true
      // 原生 <map> 不走 cam 相机，必须单独换算 scale/center：
      // 不写的话 mapScale 会永远停在 data 里的初始值 13，跨区线路（如 337 横跨汉阳—武昌）
      // 就被压成屏幕中间一小团，是「走向图不好看」最主要的原因。
      this.fitNativeView(pts, rect)
      this.renderSchematic()
    },
    // 原生地图视野自适应：按线路包围盒选出「刚好装下整条线」的最大 scale
    // 可绘制区沿用 fitRect()（已扣掉左上控制卡与右侧车辆面板的遮挡），
    // 中心也要按可绘制区中心反算，否则线路会被控制卡压住一半。
    fitNativeView(pts, rect) {
      if (!this.useMap || !pts.length) return
      const us = pts.map((p) => mercX(p.lng))
      const vs = pts.map((p) => mercY(p.lat))
      const minU = Math.min(...us), maxU = Math.max(...us)
      const minV = Math.min(...vs), maxV = Math.max(...vs)
      const availW = Math.max(160, rect.x1 - rect.x0)
      const availH = Math.max(160, rect.y1 - rect.y0)
      const sFit = Math.min(availW / Math.max(maxU - minU, 1e-7), availH / Math.max(maxV - minV, 1e-7))
      const raw = Math.log2(sFit / 256)
      // 上限 16：再大站名就会挤爆；下限 9：极短线路（单站/环线）也不至于贴到一栋楼
      const scale = clampNum(Math.round(raw), 9, 16)
      const s = zoomScale(scale)
      const cw = this.canvas.w
      const ch = this.canvas.h
      const cu = (minU + maxU) / 2 - ((rect.x0 + rect.x1) / 2 - cw / 2) / s
      const cv = (minV + maxV) / 2 - ((rect.y0 + rect.y1) / 2 - ch / 2) / s
      this.mapScale = scale
      this.mapCenter = { lat: invMercY(cv), lng: invMercX(cu) }
      // 同步 _view：否则紧接着的 silent 刷新会按旧视野把画面拽回初始中心
      this._view = { center: this.mapCenter, scale }
      // fitNativeView 仅在原生地图分支被调用（useMap 为真），此处重建是原生地图的正常行为
      if (this.useMap) this.mapKey++
    },
    // 重置相机视角到线路默认自适应位置
    resetView() {
      // 全览：清掉"用户已调整视角"标记并重新自适应（全市态下览的是车点包围盒）
      this._userMoved = false
      this.camInited = false
      // 先重新量取占位，再自适应（控制卡可能已经变了高度）
      this.measureUi()
    },
    // 切换站名标签的显示开关
    toggleLabels() {
      this.showStopLabels = !this.showStopLabels
      // 原生模式站名挂在 marker.label 上，markers 重算后需重建 <map> 才可靠刷新；自绘模式重算图层即可
      if (this.useMap) this.mapKey++
      else this.renderSchematic()
    },
    // 按给定增量缩放相机视图
    zoomBy(dz) {
      // 原生地图：不走自绘相机，直接加减 <map> 的 scale 层级并重建。
      // 以「当前视野」为基准（用户可能已平移过），只改缩放、保持中心不动，避免跳回旧中心。
      if (this.useMap) {
        this._userMoved = true
        const cur = this._view || { center: this.mapCenter, scale: this.mapScale }
        const center = cur.center || this.mapCenter
        const step = dz > 0 ? 1 : -1
        const scale = clampNum((cur.scale || this.mapScale || 13) + step, 4, 19)
        if (scale === this.mapScale) return
        this.mapCenter = { lat: center.lat, lng: center.lng }
        this.mapScale = scale
        this._view = { center: this.mapCenter, scale }
        this.mapKey++
        return
      }
      this.zoomAt(this.canvas.w / 2, this.canvas.h / 2, dz)
    },
    // 以 (px,py) 为锚点缩放：锚点下的地理位置保持不动
    zoomAt(px, py, dz) {
      this._userMoved = true
      const s0 = zoomScale(this.cam.zoom)
      const uUnder = this.cam.u + (px - this.projCenter.x) / s0
      const vUnder = this.cam.v + (py - this.projCenter.y) / s0
      const zoom = clampNum(this.cam.zoom + dz, 8, 18.5)
      const s1 = zoomScale(zoom)
      this.cam = {
        u: uUnder - (px - this.projCenter.x) / s1,
        v: vUnder - (py - this.projCenter.y) / s1,
        zoom,
      }
      this.scheduleRender()
    },
    // 指针坐标 → 画布内坐标（鼠标 / 触摸统一处理）
    _pointOf(t) {
      const x = t.clientX != null ? t.clientX : t.pageX
      const y = t.clientY != null ? t.clientY : t.pageY
      const r = this._rect || { left: 0, top: 0 }
      return { x: x - r.left, y: y - r.top }
    },
    // 从触摸或鼠标事件中提取相对画布的坐标点
    _eventPoint(e) {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e
      return this._pointOf(t)
    },
    // 缓存事件对应的画布矩形供手势换算使用
    _cacheRect(e) {
      try {
        const el = e.currentTarget
        const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null
        if (r) this._rect = { left: r.left, top: r.top }
      } catch (err) { /* 忽略 */ }
      if (!this._rect) this._rect = { left: 0, top: 0 }
    },
    // 原生手势监听：uni-app H5 对 view 的 wheel / mouse 事件绑定不可靠，直接绑定 DOM
    bindGestures() {
      const el = document.querySelector('.boundless-schematic')
      if (!el) return
      // 仿真站牌面板已撤销，手势绑定不受其影响
      if (this._boundEl === el) return
      this.unbindGestures()
      this._boundEl = el
      el.style.touchAction = 'none'
      el.addEventListener('mousedown', this.onDragStart)
      el.addEventListener('mousemove', this.onDragMove)
      el.addEventListener('mouseup', this.onDragEnd)
      el.addEventListener('mouseleave', this.onDragEnd)
      // #ifdef H5
      // Canvas 自绘层：点击命中检测（原 SVG 是各圆点 @click，现统一在容器上按坐标反查）
      el.addEventListener('click', this.onCanvasClick)
      // #endif
      el.addEventListener('wheel', this.onWheel, { passive: false })
      el.addEventListener('touchstart', this.onTouchStart, { passive: true })
      el.addEventListener('touchmove', this.onTouchMove, { passive: false })
      el.addEventListener('touchend', this.onTouchEnd)
      el.addEventListener('touchcancel', this.onTouchEnd)
    },
    // 解绑画布上的拖动与缩放手势监听
    unbindGestures() {
      const el = this._boundEl
      if (!el) return
      el.removeEventListener('mousedown', this.onDragStart)
      el.removeEventListener('mousemove', this.onDragMove)
      el.removeEventListener('mouseup', this.onDragEnd)
      el.removeEventListener('mouseleave', this.onDragEnd)
      el.removeEventListener('click', this.onCanvasClick)
      el.removeEventListener('wheel', this.onWheel)
      el.removeEventListener('touchstart', this.onTouchStart)
      el.removeEventListener('touchmove', this.onTouchMove)
      el.removeEventListener('touchend', this.onTouchEnd)
      el.removeEventListener('touchcancel', this.onTouchEnd)
      this._boundEl = null
    },
    // 记录拖动起点坐标与状态
    onDragStart(e) {
      this._cacheRect(e)
      const p = this._eventPoint(e)
      this._drag = { x: p.x, y: p.y, moved: false }
    },
    // 拖动过程中按位移增量平移相机并重绘
    onDragMove(e) {
      if (!this._drag) return
      const p = this._eventPoint(e)
      const dx = p.x - this._drag.x
      const dy = p.y - this._drag.y
      if (!this._drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return
      this._drag.moved = true
      this._userMoved = true
      this._drag.x = p.x
      this._drag.y = p.y
      const s = zoomScale(this.cam.zoom)
      this.cam = { ...this.cam, u: this.cam.u - dx / s, v: this.cam.v - dy / s }
      this.scheduleRender()
    },
    // 拖动结束时清理拖动状态并按需重绘
    onDragEnd() {
      // 拖动发生位移时抑制随后的点击事件
      if (this._drag && this._drag.moved) {
        // 拖动结束后的 click 不应选中车辆/站点
        this._suppressClick = true
        setTimeout(() => { this._suppressClick = false }, 120)
      }
      this._drag = null
    },
    // 记录双指触控的初始捏合距离
    onTouchStart(e) {
      this._cacheRect(e)
      // 触点为双指时计算并记录初始捏合距离
      if (e.touches && e.touches.length === 2) {
        const a = e.touches[0]
        const b = e.touches[1]
        this._pinchDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
        this._drag = null
      } else {
        this.onDragStart(e)
      }
    },
    // 双指移动时按捏合距离比例缩放相机
    onTouchMove(e) {
      if (e.cancelable) e.preventDefault()
      // 双指且已有初始捏合距离时计算缩放比例
      if (e.touches && e.touches.length === 2 && this._pinchDist) {
        const a = e.touches[0]
        const b = e.touches[1]
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
        // 缩放比例有效时以触点中心为锚点缩放
        if (d > 0) {
          const mid = this._pointOf({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 })
          this.zoomAt(mid.x, mid.y, Math.log2(d / this._pinchDist))
          this._pinchDist = d
        }
        return
      }
      this.onDragMove(e)
    },
    // 触控结束时清理捏合状态
    onTouchEnd() {
      this._pinchDist = 0
      this.onDragEnd()
    },
    // 滚轮事件按滚动方向缩放相机
    onWheel(e) {
      if (e.cancelable) e.preventDefault()
      this._cacheRect(e)
      const dy = e.deltaY || 0
      if (!dy) return
      const p = this._eventPoint(e)
      this.zoomAt(p.x, p.y, -dy * 0.0018)
    },
    // 点击车辆图标时打开该车详情窗
    onBusTap(bus) {
      if (this._suppressClick) return
      this.selectBus(bus)
    },
    // 点击站点圆点时打开该站详情窗
    onStopTap(s) {
      if (this._suppressClick) return
      const st = (this.stopsByDir[s.dir] || [])[s.idx]
      if (!st) return
      // idx 一并存入，支撑站点详情窗的「上一站 / 下一站」切换（2026-11-30）
      this.selectStop({ name: st.stopName, dir: s.dir, idx: s.idx, lat: parseFloat(st.latitude), lng: parseFloat(st.longitude) })
    },
    // 站名标签（HTML 叠加层）点击：与站点圆点同走站点详情窗
    onStopLabelTap(s) {
      if (this._suppressClick) return
      const st = (this.stopsByDir[s.dir] || [])[s.idx]
      if (!st) return
      this.selectStop({ name: st.stopName, dir: s.dir, idx: s.idx, lat: parseFloat(st.latitude), lng: parseFloat(st.longitude) })
    },
    // 高频交互（拖拽 / 滚轮 / 双指）合并到每帧一次重绘：touchmove/wheel 一秒可触发几十次，
    // 而全市态每次重绘要投影上千条线 + 全部车点，同步逐事件跑会明显掉帧。
    // 用 rAF 把同一帧内的多次请求折叠为一次；离散状态变化仍直接调 renderSchematic。
    scheduleRender() {
      if (this._raf) return
      const raf = (typeof window !== 'undefined' && window.requestAnimationFrame)
        ? (cb) => window.requestAnimationFrame(cb)
        : (cb) => setTimeout(cb, 16)
      this._raf = raf(() => {
        this._raf = null
        this.renderSchematic()
      })
    },
    // 绘制自绘走向图：用相机做 Web Mercator 投影（走向线 + 站点 + 车辆 + 经纬网格）
    renderSchematic() {
      const w = this.canvas.w
      const h = this.canvas.h
      if (!w || !h) return
      // 0) 底图瓦片（随相机平移缩放重算）
      this.renderTiles()
      // 全市态：线网 + 车点 + 自编号；站点与本线车辆全部让位，否则一千多个点压在线路上什么都看不清
      if (this.cityOn) {
        this.renderCityLayer()
        this.drawCanvas()
        return
      }
      const dirs = this.dirFilter === 2 ? [0, 1] : [this.dirFilter]
      // 双方向同屏且几何同向重合时，给 dir1 反向偏移（见 routeSameDirection 注释）
      const sameDir = dirs.length > 1 && this.routeSameDirection()
      const s = zoomScale(this.cam.zoom)
      // 定义经度到自绘画布横坐标的投影函数
      const sx = (lng) => (mercX(lng) - this.cam.u) * s + this.projCenter.x
      // 定义纬度到自绘画布纵坐标的投影函数
      const sy = (lat) => (mercY(lat) - this.cam.v) * s + this.projCenter.y
      // 双方向同屏时两条线各沿行进右侧偏 3.5px（靠右分居），单方向时不偏移
      const trackOff = dirs.length > 1 ? 5 : 0
      // 屏幕坐标下的法向偏移（x 右 y 下，行进右侧 = (-dy, dx)）
      const sideShift = (pts, m) => {
        if (!m || pts.length < 2) return pts
        const n = pts.length
        return pts.map((p, i) => {
          const a = pts[Math.max(0, i - 1)]
          const b = pts[Math.min(n - 1, i + 1)]
          const dx = b.x - a.x
          const dy = b.y - a.y
          const len = Math.hypot(dx, dy) || 1
          return { x: p.x - (dy / len) * m, y: p.y + (dx / len) * m }
        })
      }
      // 定义取某方向站点投影点序列的函数
      const ptsOf = (d) => {
        const hasRoute = this.routeByDir[d] && this.routeByDir[d].length > 1
        const src = hasRoute
          ? this.routeByDir[d].map((p) => ({ lat: p.latitude, lng: p.longitude }))
          : (this.stopsByDir[d] || []).map((st) => ({ lat: parseFloat(st.latitude), lng: parseFloat(st.longitude) }))
        // 走向几何端点常与首末站有数百米偏差（高德只画到路口 / 桥尾，离真实站点尚远），
        // 把首末站真实坐标补到走向两端，保证连线真正接上起终点。
        // 几何端点与任一首尾站都离得很远（改线后资产陈旧 / 点序错乱）时跳过锚定，
        // 否则强接会拉出横跨全线的 V 形长直线（站点圆点正常但线绕远）。
        const stopsArr = this.stopsByDir[d] || []
        // 有路线且站点充足时把首末站锚定到走向两端
        if (hasRoute && stopsArr.length >= 2) {
          // 定义站点经纬度到 {lat,lng} 对象的转换函数
          const toPt = (st) => ({ lat: parseFloat(st.latitude), lng: parseFloat(st.longitude) })
          const first = toPt(stopsArr[0])
          const last = toPt(stopsArr[stopsArr.length - 1])
          const g0 = src[0]
          const gEnd = src[src.length - 1]
          // 定义两点经纬度距离平方的计算函数
          const dist2 = (a, b) => (a.lat - b.lat) ** 2 + (a.lng - b.lng) ** 2
          // 约 2km 的经纬度平方距离阈值（武汉纬度 30.6°：0.02°≈2.2km）
          const MAX_ANCHOR_D2 = 0.0004
          const d0f = dist2(g0, first), d0l = dist2(g0, last)
          const dEf = dist2(gEnd, first), dEl = dist2(gEnd, last)
          // 两端各自就近配对到不同终点时才能锚定（头配首站则尾配尾站，反之亦然）；
          // 只要有一端离所有终点都很远，或两端都挤向同一终点，就放弃锚定。
          const endIsLast = dEl <= dEf
          const nearHead = Math.min(d0f, d0l) <= MAX_ANCHOR_D2
          const nearTail = Math.min(dEf, dEl) <= MAX_ANCHOR_D2
          const headIsFirst = d0f <= d0l
          // 两端就近配对成立时把首末站补到走向两端
          if (nearHead && nearTail && headIsFirst === endIsLast) {
            const head = headIsFirst ? first : last
            const tail = headIsFirst ? last : first
            src.unshift(head)
            src.push(tail)
          }
        }
        const raw = src.filter((p) => !isNaN(p.lat) && !isNaN(p.lng)).map((p) => ({ x: sx(p.lng), y: sy(p.lat) }))
        // 同向重合时 dir1 反向偏移，保证两条线分居两侧都能看见
        const off = (sameDir && d === 1) ? -trackOff : trackOff
        return sideShift(raw, off)
      }

      // 1) 走向线（轨迹点过多时抽样，避免路径字符串过长拖慢渲染）+ 方向箭头
      const routes = []
      const arrows = []
      // 每个方向「实际画出来的」屏幕点序列，供下面站点圆点吸附，保证圆点落在线上
      const routePts = {}
      dirs.forEach((d) => {
        const pts = ptsOf(d)
        if (pts.length < 2) return
        const step = pts.length > 400 ? Math.ceil(pts.length / 400) : 1
        const sampled = step > 1 ? pts.filter((p, i) => i % step === 0).concat([pts[pts.length - 1]]) : pts
        routePts[d] = sampled
        // 未贴路（计算中/失败）时画细虚线 + 半透明：明确告诉用户这是站间直连估算，不是真实走向
        // 贴路后两个方向靠颜色 + 横向偏移区分，不再用虚线（双轨并排比虚线更好读）
        const snapped = !!(this.routeByDir[d] && this.routeByDir[d].length > 1)
        routes.push({
          dir: d,
          color: this.routeStyle(d).svgStroke,
          dash: snapped ? 'none' : '3 6',
          w: snapped ? 6 : 4,
          op: snapped ? 1 : 0.55,
          d: smoothPath(sampled, snapped),
        })
      })
      this.svgRoutes = markRaw(routes)

      // 2) 车辆标签位置先算：车号在圆点上方且彼此错开，站名避让需要用到最终位置
      const usedBusLabel = []
      const busPts = this.shownBuses.map((b) => {
        const x = sx(b.lng)
        const y = sy(b.lat)
        let ly = y
        // 循环上移车辆标签直到不与已有标签重叠
        for (let k = 0; k < 4; k++) {
          if (!usedBusLabel.some((p) => Math.abs(p.x - x) < 46 && Math.abs(p.ly - ly) < 15)) break
          ly -= 15
        }
        usedBusLabel.push({ x, ly })
        return { x, y, ly }
      })

      // 3) 站点与站名（左右交替 + 纵向避让 + 双方向同名去重 + 避开车辆标签）
      const stops = []
      const labels = []
      const usedBoxes = []
      const placedNames = []
      // 窄屏抽稀：整条线在 390px 宽里挤 29 个站名只会全部碰撞丢弃（实测只剩首末站），
      // 改成每隔 stride 个站标一个名，覆盖均匀且能真正显示出来
      const stride = w < 600 ? Math.max(1, Math.ceil(Math.max(...dirs.map((d) => (this.stopsByDir[d] || []).length)) / 10)) : 1
      dirs.forEach((d) => {
        const arr = this.stopsByDir[d] || []
        arr.forEach((st, i) => {
          const lat = parseFloat(st.latitude)
          const lng = parseFloat(st.longitude)
          if (isNaN(lat) || isNaN(lng)) return
          // 站点圆点吸附到本方向实际绘制的走向线（含分轨偏移 / 贴路几何），
          // 消除「站点所在位置与线路走向错开」；距离超限时保留原始投影点
          const rawX = sx(lng)
          const rawY = sy(lat)
          const onRoute = snapToRoute(routePts[d], rawX, rawY)
          const x = onRoute ? onRoute.x : rawX
          const y = onRoute ? onRoute.y : rawY
          const isFirst = i === 0
          const isLast = i === arr.length - 1
          const terminal = isFirst || isLast
          // 起点=绿 / 终点=琥珀，与方向色（青 / 玫红）区分，明确"起""终"
          const END_COLOR = { first: '#22c55e', last: '#f59e0b' }
          const endKind = isFirst ? 'first' : isLast ? 'last' : ''
          const endTag = isFirst ? '起' : isLast ? '终' : ''
          const color = !terminal ? this.routeStyle(d).svgStroke : END_COLOR[endKind]
          stops.push({
            dir: d,
            idx: i,
            name: st.stopName,
            x,
            y,
            terminal,
            endKind,
            endTag,
            color,
          })
          // 放到极小时才隐藏中间站名（如手动缩到全城尺度）。旧版宽屏门槛 13 太高：
          // 长线路自适应全览的 zoom 常落在 12 附近，中间站会被整批隐藏、只剩首末站两个。
          // 站名是否相撞已由下方 usedBoxes 文字框碰撞保证，这里只需挡住极端缩放。
          const zoomGate = w < 600 ? 8.5 : 9.5
          if (!this.showStopLabels || !(terminal || this.cam.zoom >= zoomGate)) return
          if (!terminal && stride > 1 && i % stride !== 0) return
          // 靠边时强制把文字放到画布内侧（先定方向，才能算出文字框做碰撞判定）
          let right = i % 2 === 0
          if (x < 110) right = true
          else if (x > w - 110) right = false
          // 与站点圆点（半径 6.5）留出 4px 间隙
          const lx = right ? x + 11 : x - 11
          const sw = textW((endTag ? endTag + '·' : '') + st.stopName)
          const nx1 = right ? lx : lx - sw
          const box = { x1: nx1, x2: nx1 + sw, y1: y - 6, y2: y + 6 }
          // 压在车辆圆点上就直接不放（首末站不因此丢弃，交由后面与车号文本框避让）
          const onDot = busPts.some(
            (p) => !(box.x2 <= p.x - 10 || p.x + 10 <= box.x1 || box.y2 <= p.y - 10 || p.y + 10 <= box.y1)
          )
          if (!terminal && onDot) return
          // 与已放站名做文字框相交判定（首末站例外，它们必须显示，后面还会上下微移）。
          // 旧版只看同侧 y 差 <17px：东西走向线路相邻站 y 几乎相同、x 相隔很远，
          // 名字根本不重叠却被误删，导致大量中间站只剩圆点没有名字。
          // 加 4px 容差：相邻站名虽不直接重叠但距离极近时也会互相干扰阅读。
          const MARGIN = 4
          const hitBox = usedBoxes.some(
            (bb) => !(box.x2 <= bb.x1 + MARGIN || bb.x2 <= box.x1 + MARGIN || box.y2 <= bb.y1 + MARGIN || bb.y2 <= box.y1 + MARGIN)
          )
          if (!terminal && hitBox) return
          usedBoxes.push(box)
          placedNames.push({ name: st.stopName, x, y })
          labels.push({
            dir: d,
            idx: i,
            name: st.stopName,
            terminal,
            endKind,
            endTag,
            anchor: right ? 'start' : 'end',
            lx,
            ly: y,
          })
        })
      })
      this.svgStops = markRaw(stops)
      this.labelStops = markRaw(labels)

      // 箭头位置：按屏幕像素间距等距放置（放大后自动变密），间隔 70px。
      // 放在站点算好之后：若箭头中心正落在任一站点圆点上就跳过，避免与站点标记重叠。
      const ARROW_SPACING = 70
      // 站点圆点半径（末站实心点约 9px）+ 箭头半宽（约 6px）→ 16px 内视为重叠
      const STOP_AVOID_R2 = 16 * 16
      dirs.forEach((d) => {
        const sampled = routePts[d]
        if (!sampled || sampled.length < 2) return
        let cumDist = 0
        // 沿采样点逐段累计距离以等间距放置箭头
        for (let i = 0; i < sampled.length - 1; i++) {
          const a = sampled[i], b = sampled[i + 1]
          const segLen = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2)
          if (segLen < 1) continue
          // 在路段中点投放，但只在前一个箭头 ≥ ARROW_SPACING px 时才放
          if (cumDist > 0 && cumDist < ARROW_SPACING) { cumDist += segLen; continue }
          const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2
          // 箭头中心压在任一方向站点的圆点上（含对向站点）则跳过本箭头
          const onStop = stops.some((s) => (s.x - midX) ** 2 + (s.y - midY) ** 2 < STOP_AVOID_R2)
          // 箭头落点不在站点上时绘制箭头符号
          if (!onStop) {
            const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
            arrows.push({ x: midX, y: midY, deg, color: this.routeStyle(d).svgStroke })
          }
          cumDist = 0
          // 累加本段后半程到下一个候选点的距离
          cumDist += segLen / 2
        }
      })
      this.routeArrows = markRaw(arrows)

      // 4) 车辆（圆点 + 已算好的车号位置）
      this.svgBuses = markRaw(this.shownBuses.map((b, i) => {
        const p = busPts[i]
        const dirTxt = b.dir === 0 ? '上行' : '下行'
        return {
          key: b.dir + '-' + i,
          dir: b.dir,
          label: `${this.lineName || ''} · ${this.busNoText(b)} · ${dirTxt}`,
          x: p.x,
          y: p.y,
          labelY: p.ly,
          // 靠边时调整标签对齐方式，避免车号被画布裁掉
          edge: p.x < 34 ? 'l' : (p.x > w - 34 ? 'r' : ''),
          color: this.routeStyle(b.dir).bus,
          selected: this.selectedBus === b,
          located: this.locatedBus === b,
          bus: b,
        }
      }))

      // 5) 兜底避让：站名文本框与车号、其他站名重叠时让位（首末站上下微移保留，其余直接丢弃）
      const busBoxes = this.svgBuses.map((b) => {
        if (!b.label) return null
        const bw = textW(b.label)
        const x1 = b.edge === 'l' ? b.x : (b.edge === 'r' ? b.x - bw : b.x - bw / 2)
        // .bus-label 已设 line-height:1，-200% 位移后占据 [labelY-22, labelY-11]
        return { x1, x2: x1 + bw, y1: b.labelY - 23, y2: b.labelY - 10 }
      })
      this.labelStops = markRaw((() => {
        const out = []
        const taken = []
        // 定义计算站点标签包围盒的函数
        const boxOf = (s, ly) => {
          const sw = textW(s.name)
          const x1 = s.anchor === 'start' ? s.lx : s.lx - sw
          return { x1, x2: x1 + sw, y1: ly - 7, y2: ly + 7 }
        }
        // 定义判断标签是否与已有盒子碰撞的函数
        const hitAny = (b, list) =>
          list.some((bb) => bb && !(b.x2 <= bb.x1 || bb.x2 <= b.x1 || b.y2 <= bb.y1 || bb.y2 <= b.y1))
        // 判定标签是否与车辆盒或已占用盒重叠
        const bad = (b) => hitAny(b, busBoxes) || hitAny(b, taken)
        labels.forEach((s) => {
          if (bad(boxOf(s, s.ly))) {
            if (!s.terminal) return
            // 枚举多个纵向偏移尝试为标签寻找不重叠位置
            for (const dy of [-14, 14, -28, 28, -42, 42, -56]) {
              if (!bad(boxOf(s, s.ly + dy))) {
                s.ly += dy
                break
              }
            }
          }
          taken.push(boxOf(s, s.ly))
          out.push(s)
        })
        return out
      })())

      this.gridLines = markRaw(this.buildGrid(s, w, h))
      // 数据算完后统一交给 Canvas 绘制（原 SVG 靠模板 v-for 自动 diff，现在改为立即绘制）
      this.drawCanvas()
    },
    // Canvas 2D 立即绘制：按 SVG 原图层顺序把已算好的数组画到背板。
    // 只读取 renderSchematic/renderCityLayer/renderCityNet 生成的数组，不改任何算法数据。
    drawCanvas() {
      // #ifdef H5
      // 容器 <view id="routeCanvas"> 内动态创建原生 <canvas>（不用 uni-canvas：
      // 它的 hidpi 猴补会在 ctx.__hidpi__ 为真时把坐标再乘 pixelRatio，与自管 DPR 叠加导致错位）
      const host = document.getElementById('routeCanvas')
      if (!host) return
      let cv = host.tagName === 'CANVAS' ? host : (host.querySelector ? host.querySelector('canvas') : null)
      if (!cv) {
        cv = document.createElement('canvas')
        cv.style.cssText = 'display:block;width:100%;height:100%'
        host.appendChild(cv)
      }
      if (!cv.getContext) return
      const ctx = cv.getContext('2d')
      if (!ctx) return
      // 防御：即使原型被 uni 的 hidpi 猴补过，也强制走原生坐标（不走 pixelRatio 额外缩放）
      try { ctx.__hidpi__ = false } catch (e) { /* 忽略 */ }
      const w = this.canvas.w
      const h = this.canvas.h
      if (!w || !h) return
      // 高分屏背板缩放：CSS 尺寸 = w/h，实际像素 = w*dpr，绘制坐标系仍按 CSS 像素
      const dpr = Math.min((window.devicePixelRatio || 1), 2)
      const bw = Math.round(w * dpr)
      const bh = Math.round(h * dpr)
      if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      // ① 经纬网格
      ctx.strokeStyle = 'rgba(148, 163, 255, 0.10)'
      ctx.lineWidth = 1
      this.gridLines.forEach((g) => {
        ctx.beginPath(); ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); ctx.stroke()
      })
      // ② 走向线外发光（固定 18 / 0.12）
      this.svgRoutes.forEach((r) => {
        ctx.globalAlpha = 0.12; ctx.strokeStyle = r.color; ctx.lineWidth = 18
        tracePath(ctx, r.d); ctx.stroke()
      })
      // ③ 走向线主线（dash / w / op）
      this.svgRoutes.forEach((r) => {
        ctx.globalAlpha = r.op; ctx.strokeStyle = r.color; ctx.lineWidth = r.w
        ctx.setLineDash(r.dash && r.dash !== 'none' ? String(r.dash).split(' ').map(Number) : [])
        tracePath(ctx, r.d); ctx.stroke()
      })
      ctx.setLineDash([])
      // ④ 行进方向箭头（白填充 + 方向色描边）
      this.routeArrows.forEach((a) => {
        ctx.save()
        ctx.translate(a.x, a.y)
        ctx.rotate((a.deg * Math.PI) / 180)
        ctx.beginPath(); ctx.moveTo(-6, -5); ctx.lineTo(6, 0); ctx.lineTo(-6, 5); ctx.closePath()
        ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.fill()
        ctx.strokeStyle = a.color; ctx.lineWidth = 1.8; ctx.stroke()
        ctx.restore()
      })
      // ⑤ 站点：首末站实心 + 白环，其余空心环取方向色
      this.svgStops.forEach((s) => {
        const r = s.terminal ? 6 : 4
        ctx.globalAlpha = 1
        ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2)
        ctx.fillStyle = s.terminal ? s.color : '#0b1020'; ctx.fill()
        ctx.strokeStyle = s.terminal ? '#ffffff' : s.color
        ctx.lineWidth = s.terminal ? 2.5 : 2; ctx.stroke()
      })
      // ⑥ 全市线网（始终在车点层之下）
      this.cityNetPaths.forEach((r) => {
        ctx.globalAlpha = r.op; ctx.strokeStyle = r.color; ctx.lineWidth = r.w
        ctx.setLineDash(r.dash && r.dash !== 'none' ? String(r.dash).split(' ').map(Number) : [])
        tracePath(ctx, r.d); ctx.stroke()
      })
      ctx.setLineDash([])
      // ⑦ 实时车辆：光晕 + 白环车点
      this.svgBuses.forEach((b) => {
        ctx.globalAlpha = 0.16; ctx.fillStyle = b.color
        ctx.beginPath(); ctx.arc(b.x, b.y, 15, 0, Math.PI * 2); ctx.fill()
        ctx.globalAlpha = 1
        ctx.beginPath(); ctx.arc(b.x, b.y, b.selected ? 9 : 6.5, 0, Math.PI * 2)
        ctx.fillStyle = b.color; ctx.fill()
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = b.selected ? 3 : 2.2; ctx.stroke()
      })
      // ⑧ 全市车点：聚合团 / 单车
      this.cityDots.forEach((d) => {
        ctx.globalAlpha = 0.18; ctx.fillStyle = d.color
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r + 6, 0, Math.PI * 2); ctx.fill()
        ctx.globalAlpha = 1
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2)
        ctx.fillStyle = d.color; ctx.fill()
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = d.bus ? 1.8 : 2.4; ctx.stroke()
      })
      // ⑨ 定位扩散环（locatedBus）：rAF 动画 1.2s，scale 1→3.4、opacity .95→0
      this._paintLocated(ctx)
      ctx.globalAlpha = 1
      // #endif
    },
    // 定位车辆扩散环：用 rAF 自绘替代原 CSS .bus-pulse 动画（Canvas 无 CSS 动画）
    _paintLocated(ctx) {
      const targets = []
      this.svgBuses.forEach((b) => { if (b.located) targets.push({ x: b.x, y: b.y, color: b.color, r: 9 }) })
      this.cityDots.forEach((d) => { if (d.located) targets.push({ x: d.x, y: d.y, color: d.color, r: d.r }) })
      if (!targets.length) return
      const t0 = this._pulseT0 || (this._pulseT0 = Date.now())
      const p = ((Date.now() - t0) % 1200) / 1200
      const scale = 1 + p * 2.4
      const alpha = 0.95 * (1 - p)
      ctx.globalAlpha = alpha
      targets.forEach((t) => {
        ctx.strokeStyle = t.color; ctx.lineWidth = 2.4
        ctx.beginPath(); ctx.arc(t.x, t.y, t.r * scale, 0, Math.PI * 2); ctx.stroke()
      })
      ctx.globalAlpha = 1
      // 只在有定位环时驱动动画帧，避免常驻 rAF 空转
      if (!this._pulseRaf) {
        const tick = () => {
          this._pulseRaf = null
          if (!this.svgBuses.some((b) => b.located) && !this.cityDots.some((d) => d.located)) { this._pulseT0 = 0; return }
          this.drawCanvas()
          this._pulseRaf = (typeof window !== 'undefined' && window.requestAnimationFrame)
            ? window.requestAnimationFrame(tick) : setTimeout(tick, 50)
        }
        this._pulseRaf = (typeof window !== 'undefined' && window.requestAnimationFrame)
          ? window.requestAnimationFrame(tick) : setTimeout(tick, 50)
      }
    },
    // Canvas 点击命中：按坐标对车点/站点/全市车点做半径反查，复用原有 handler 业务逻辑
    onCanvasClick(e) {
      if (this.useMap) return
      if (this._suppressClick) return
      // 点击源自 HTML 标签层（.stop-label 等自带 @click）时不走 Canvas 反查，避免双触发
      const tgt = e && e.target
      if (tgt && tgt.closest && tgt.closest('.boundless-label-layer')) return
      // 用当前元素的矩形刷新坐标基准，再换算画布内坐标
      this._cacheRect(e)
      const p = this._pointOf(e)
      // 车辆优先（最小命中半径，避免被站点抢）
      const bus = this.svgBuses.find((b) => Math.hypot(b.x - p.x, b.y - p.y) <= 12)
      if (bus) { this.onBusTap(bus.bus); return }
      // 全市车点 / 聚合团
      if (this.cityOn) {
        const dot = this.cityDots.slice().reverse().find((d) => Math.hypot(d.x - p.x, d.y - p.y) <= d.r + 6)
        if (dot) { this.onCityDotTap(dot); return }
      }
      // 站点
      const stop = this.svgStops.find((s) => Math.hypot(s.x - p.x, s.y - p.y) <= 9)
      if (stop) { this.onStopTap(stop) }
    },
    // 经纬网格：间距换算到像素后再取整档，随相机移动。
    // 有底图时不画（底图自带路网背景），免得两层线打架；线路态与全市态共用。
    buildGrid(s, w, h) {
      if (this.showBaseMap) return []
      const uMin = this.cam.u - this.projCenter.x / s
      const uMax = uMin + w / s
      const vMin = this.cam.v - this.projCenter.y / s
      const vMax = vMin + h / s
      const nice = [1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 1e-2, 2e-2, 5e-2, 0.1]
      const step = nice.find((v) => v >= 110 / s) || 0.1
      const grid = []
      for (let u = Math.ceil(uMin / step) * step; u <= uMax && grid.length < 120; u += step) {
        const x = (u - this.cam.u) * s + this.projCenter.x
        grid.push({ key: 'u' + u.toFixed(6), x1: x, y1: 0, x2: x, y2: h })
      }
      for (let v = Math.ceil(vMin / step) * step; v <= vMax && grid.length < 240; v += step) {
        const y = (v - this.cam.v) * s + this.projCenter.y
        grid.push({ key: 'v' + v.toFixed(6), x1: 0, y1: y, x2: w, y2: y })
      }
      return grid
    },
    // 全市图层（自绘模式）：先铺线网走向，再按视野裁剪→像素网格聚合→速度分档画车点，最后补近景自编号。
    // 站名与本线车辆此时清空（它们属于单条线路的作用域）。
    renderCityLayer() {
      const vp = this._cityViewport()
      const w = vp.w
      const h = vp.h
      const s = zoomScale(this.cam.zoom)
      this.svgRoutes = []
      this.routeArrows = []
      this.svgStops = []
      this.labelStops = []
      this.svgBuses = []
      // 线网在下、车点在上
      this.renderCityNet(s, w, h)
      const items = []
      const pad = 40
      // 遍历全市可见车辆逐一绘制圆点
      for (const b of this.cityShown) {
        const x = (mercX(b.lng) - this.cam.u) * s + this.projCenter.x
        const y = (mercY(b.lat) - this.cam.v) * s + this.projCenter.y
        if (x < -pad || y < -pad || x > w + pad || y > h + pad) continue
        items.push({ x, y, b })
      }
      const cell = this.cam.zoom >= CITY_CLUSTER_MIN_ZOOM ? 0 : CITY_CELL_SVG
      this.cityDots = clusterPoints(items, cell).map((c, i) => ({
        key: (c.bus ? 'b' : 'g') + i,
        x: c.x,
        y: c.y,
        // 单车点半径 6（与线路态车辆圆点同量级），聚合团 14 以容纳数字标签
        r: c.bus ? 6 : 14,
        n: c.n,
        color: c.bus ? SPEED_BANDS[c.bus.band].color : getAccent(), // 无车点兜底色跟随主题（canvas/SVG 用色须是真实色值）
        bus: c.bus || null,
        located: !!c.bus && this.locatedBus === c.bus,
      }))
      this.cityTags = this.buildCityTags(this.cityDots)
      this.gridLines = markRaw(this.buildGrid(s, w, h))
    },
    // 原生地图的标记点击（单击 / 双击都可，双击就是连点两次）。
    // ⚠ uni-h5 的 markertap 是自定义事件：normalizeCustomEvent 只返回 { type, timeStamp, target, currentTarget, detail }，
    //   参数全在 e.detail 里——直接读 e.markerId 恒为 undefined，会让"点车图标"完全没反应。
    onMarkerTap(e) {
      const detail = (e && e.detail) || {}
      const raw = detail.markerId != null ? detail.markerId : (e && e.markerId)
      const id = Number(raw)
      if (!Number.isFinite(id)) return
      // 全市态：车点 5 万段、聚合团 6 万段（命中信息在 cityNativeMarkers 里顺手记进 _cityHit）
      if (this.cityOn && id >= CITY_DOT_ID) {
        const hit = this._cityHit && this._cityHit.get(id)
        if (!hit) return
        if (hit.bus) this.selectBus(hit.bus)
        else {
          // 聚合团：以团心为中心放大两档，把团展开成单车
          const base = (this._view && this._view.scale) || this.mapScale || 13
          const scale = clampNum(Math.round(base) + 2, 9, 18)
          this._view = { center: { lat: hit.lat, lng: hit.lng }, scale }
          this.mapCenter = { lat: hit.lat, lng: hit.lng }
          this.mapScale = scale
          this.mapKey++
        }
        return
      }
      // 站点标记：id = 5000 + dir*1000 + 序号
      if (id >= 5000 && id < 10000) {
        const dir = Math.floor((id - 5000) / 1000)
        const idx = (id - 5000) % 1000
        const s = (this.stopsByDir[dir] || [])[idx]
        if (s) this.selectStop({ name: s.stopName, dir, idx, lat: parseFloat(s.latitude), lng: parseFloat(s.longitude) })
        return
      }
      // 车辆标记：id = (dir+2)*10000 + 序号 → 弹出车辆详情窗
      if (id >= 20000) {
        const dir = Math.floor(id / 10000) - 2
        const bus = (this.busesByDir[dir] || [])[id % 10000]
        if (bus) this.selectBus(bus)
      }
    },
    // 选中车辆：弹出详情窗（示意图车辆点与列表项也走这里）
    selectBus(bus) {
      this.selectedStop = null
      this.selectedBus = bus
      this.renderSchematic()
    },
    // 车速榜开关：开启态写本机，控制卡按钮与浮窗 ✕ 共用同一份状态
    toggleRank() {
      this.rankOpen = !this.rankOpen
      this.saveRankOpen()
    },
    // 浮窗右上角 ✕：记下关闭态，下次不常驻复现；位置本身仍保留
    closeRank() {
      this.rankOpen = false
      this.saveRankOpen()
    },
    // 保存车速榜展开状态到本地存储
    saveRankOpen() {
      try { uni.setStorageSync(RANK_OPEN_KEY, this.rankOpen ? 1 : 0) } catch (e) { /* 存储不可用仅本次生效 */ }
    },
    // 车速榜拖动：移动即时更新位置；松手写盘，二次打开恢复到上次位置
    onRankMove(pos, phase) {
      this.rankPos = pos
      if (phase === 'end') writePanelPos(RANK_POS_KEY, pos)
    },
    // 榜单折叠：同步状态并重新量占位（折叠后高度骤变，全览要重排）
    onRankFold(v) {
      this.rankFolded = !!v
      this.$nextTick(() => this.measureUi())
    },
    // 车速榜点行：清掉线路筛选（否则目标车可能被筛掉），弹详情窗并精确居中定位
    onRankPick(bus) {
      if (!bus) return
      // 点车速榜行前先清空线路筛选避免目标被藏
      if (this.cityFilterNo) {
        this.cityFilterNo = ''
        this.cityHitLine = null
      }
      this.selectBus(bus)
      this.focusBus(bus)
    },

    // —— 自编号查车（数据中心第 4 档）：按末尾数字跨公司模糊匹配全市快照，零请求 ——
    // 输入即查：uni-app 的 input 事件在 H5 是 e.target.value、小程序是 e.detail.value
    onOrgInput(e) {
      const v = e && e.detail && e.detail.value != null
        ? e.detail.value
        : (e && e.target && e.target.value != null ? e.target.value : this.orgSearchInput)
      this.orgSearchInput = v
      try { uni.setStorageSync(ORG_INPUT_KEY, this.orgSearchInput) } catch (err) { /* 忽略 */ }
      this.doOrgSearch()
    },
    // 按输入的尾号在全市快照中模糊查找车辆
    doOrgSearch() {
      const raw = String(this.orgSearchInput || '').trim()
      const { digits, buses } = searchBusesByOrgSuffix(raw, this.cityBuses, 2)
      this.orgQueryDigits = digits
      // 查询内容为空时清空结果并提示
      if (!raw) {
        this.orgResults = []
        this.orgSearchMsg = '输入自编号末尾数字，如 2426（后四位）或 426（后三位），跨所有公司匹配'
        return
      }
      // 输入数字不足两位时不发起查询
      if (digits.length < 2) {
        this.orgResults = []
        this.orgSearchMsg = '至少输入 2 位数字（后三位 / 后四位最常用）'
        return
      }
      // 无全市车辆数据时提示先重扫快照
      if (!this.cityBuses.length) {
        this.orgResults = []
        this.orgSearchMsg = '当前没有全市快照，请先在控制卡点「↻ 重扫」'
        return
      }
      // 无匹配车辆时给出未找到提示
      if (!buses.length) {
        this.orgResults = []
        this.orgSearchMsg = `快照（${this.cityBuses.length} 辆）里没有自编号尾号为「${digits}」的车；可试试更短的尾号（如后三位）`
        return
      }
      this.orgSearchMsg = ''
      // 展示用的轻量对象：复用车速榜同一套走向/公司口径
      this.orgResults = buses.map((bus) => {
        const rt = routeOf(bus.no, bus.dir)
        return {
          ...bus,
          routeText: rt.known ? rt.text : (bus.lineName || '走向未知'),
          company: orgCompanyOf(bus),
          stopName: this.nearestOrgStopName(bus),
        }
      })
      // 站点明细按线路异步加载并回填，复制时已就绪（富格式须在手势栈内同步写入，不能等）
      this.fillOrgStopNames(this.orgResults)
    },
    // 异步预取查车结果的站点明细：按线路号去重，in-flight Promise 防止输入即查反复请求。
    // 站点只存 {stopName, lat, lng}，结果行与复制共用 nearestOrgStopName 同步取最近站。
    async fillOrgStopNames(results) {
      if (!results || !results.length) return
      if (!this._orgStopLoading) this._orgStopLoading = {}
      const nos = [...new Set(results.map((b) => String(b.no)).filter(Boolean))]
      await Promise.all(nos.map(async (no) => {
        if (this.orgStopCache[no + '|0'] && this.orgStopCache[no + '|1']) return
        let p = this._orgStopLoading[no]
        // 该线路尚无预取 Promise 时发起站点加载
        if (!p) {
          p = (async () => {
            let row = null
            try { row = await loadLineAsset(no) } catch (e) { row = null }
            // 遍历两个方向加载并缓存站点明细
            for (const d of [0, 1]) {
              const dirRow = row ? assetDir(row, d) : null
              const stops = (dirRow && dirRow.stops) || []
              this.orgStopCache[no + '|' + d] = stops
                .map((s) => ({
                  stopName: s.stopName || '',
                  latitude: parseFloat(s.latitude),
                  longitude: parseFloat(s.longitude),
                }))
                .filter((s) => !isNaN(s.latitude) && !isNaN(s.longitude))
            }
          })()
          this._orgStopLoading[no] = p
        }
        try { await p } finally { delete this._orgStopLoading[no] }
      }))
      // 回填到结果对象（仍用传入的 results，避免查询已切换时污染新结果）
      results.forEach((b) => { b.stopName = this.nearestOrgStopName(b) })
    },
    // 同步：按车辆 GPS 在已缓存的「该线路该方向」站点里找最近站名；无缓存返回空串
    nearestOrgStopName(bus) {
      if (!bus) return ''
      const stops = this.orgStopCache[String(bus.no) + '|' + bus.dir]
      if (!stops || !stops.length || isNaN(bus.lat) || isNaN(bus.lng)) return ''
      let best = '', bestD = Infinity
      // 遍历站点寻找距车辆最近的一站
      for (const s of stops) {
        const d = distance(bus.lat, bus.lng, s.latitude, s.longitude)
        // 距离更近时更新最近站点名称
        if (d < bestD) { bestD = d; best = s.stopName }
      }
      return best
    },
    // 复制查车结果：档位由 CopyPill 的全站设置决定（文字 / Excel / 图片）。
    // 全程同步（站点已由 fillOrgStopNames 预取到缓存），保证图片/Excel 的 ClipboardItem 在手势栈内写入。
    copyOrgResults() {
      // 结果为空时提示无可复制内容
      if (!this.orgResults.length) {
        uni.showToast({ title: '暂无可复制的查车结果', icon: 'none' })
        return
      }
      // 定义方向序号到上行下行文字的转换函数
      const dirName = (d) => (d === 0 ? '上行' : d === 1 ? '下行' : '—')
      const rows = this.orgResults.map((r) => [
        r.no || '',
        r.company || '',
        (r.stopName || this.nearestOrgStopName(r)) || '—',
        this.busNoText(r),
        dirName(r.dir),
      ])
      copyTable({
        title: `自编号查车 尾号 ${this.orgQueryDigits} · 命中 ${this.orgResults.length} 辆 · 快照 ${this.cityBuses.length} 辆`,
        columns: ['线路号', '营运公司', '所处站点', '自编号', '上下行'],
        rows,
        toast: `已复制查车结果 ${rows.length} 辆`,
        imageToast: `已导出查车结果 ${rows.length} 辆图片`,
        excelToast: `已导出查车结果 ${rows.length} 辆 Excel 文件`,
      })
    },
    // 点结果行：详情窗 + 精确定位；为避免筛选把目标藏起来，先清掉线路筛选。
    // 查车已并入数据中心，保留面板开着，方便连续点选多台车
    onOrgHitPick(bus) {
      if (!bus) return
      // 点查车结果行前先清空线路筛选避免目标被藏
      if (this.cityFilterNo) {
        this.cityFilterNo = ''
        this.cityHitLine = null
      }
      this.selectBus(bus)
      this.focusBus(bus)
    },
    // 选中站点：弹出站点详情窗，并异步匹配可换乘线路（两窗互斥，同时只显示一扇）
    selectStop(stop) {
      if (isNaN(stop.lat) || isNaN(stop.lng)) return
      this.selectedBus = null
      this.selectedStop = stop
      this.stopLines = []
      this.stopLinesBusy = true
      this.renderSchematic()
      this.computeStopLines()
    },
    // 站点详情窗「上一站 / 下一站」：只在本线路本方向的站点序列里移动，联动刷新站名 + 换乘线路
    // （换乘线路由 selectStop → computeStopLines 按新站点坐标重新计算，自动同步，不需要额外代码）。
    // idx 缺失（极少数历史入口未传）时禁用切换，不猜测位置。
    gotoAdjacentStop(delta) {
      const cur = this.selectedStop
      if (!cur || !Number.isInteger(cur.idx)) return
      const stops = this.stopsByDir[cur.dir] || []
      const nextIdx = cur.idx + delta
      const st = stops[nextIdx]
      if (!st) return
      this.selectStop({
        name: st.stopName,
        dir: cur.dir,
        idx: nextIdx,
        lat: parseFloat(st.latitude),
        lng: parseFloat(st.longitude),
      })
    },
    // 换乘线路匹配：全市线网里每条营运方向都存了站点坐标串（GCJ-02，与本站同系），
    // 逐方向做 bbox 快速排除 + haversine 精判（80m 内算途经），再用线路库补起讫站与排序
    async computeStopLines() {
      const stop = this.selectedStop
      if (!stop) return
      const net = await loadCityNet()
      // 等待期间用户已关窗 / 换了站点：结果作废
      if (!net || !this.selectedStop || this.selectedStop !== stop) {
        this.stopLinesBusy = false
        return
      }
      const M = 0.0016 // ≈ 纬度 180m 的快速排除带，先把绝大多数方向挡掉再精算
      const seen = new Map()
      // 遍历线网方向统计经过选中站点的线路
      for (const d of net.dirs) {
        if (seen.has(d.no)) continue
        const bb = d.bb
        if (stop.lng < bb[0] - M || stop.lng > bb[2] + M || stop.lat < bb[1] - M || stop.lat > bb[3] + M) continue
        const p = d.p
        // 遍历线网坐标点串判断站点是否途经该线
        for (let i = 0; i + 1 < p.length; i += 2) {
          if (Math.abs(p[i] - stop.lng) > M || Math.abs(p[i + 1] - stop.lat) > M) continue
          if (distance(stop.lat, stop.lng, p[i + 1], p[i]) <= 80) {
            seen.set(d.no, { no: d.no, code: d.code })
            break
          }
        }
      }
      const lib = new Map(allLines().map((l) => [String(l.no), l]))
      const curNo = String(this.lineName || this.lineNo || '')
      const list = []
      seen.forEach((d) => {
        const l = lib.get(String(d.no)) || {}
        // 已停运线路不展示在换乘列表里：无在运车辆，走向也只是历史档案
        if (l.status === '停运') return
        // 所属营运公司徽标：全站统一走 companyOf（永不返回 null），
        // 站点换乘卡里线路号后方就靠它一眼看出是哪家在跑
        const company = companyOf(l)
        // 把 companyOf 的 label 解析成 org-tag 风格需要的 { no, short, isForeign }
        const cLabel = company.label || ''
        const cMatch = cLabel.match(/公交集团·([一二三四五六七八九])营运公司/)
        const cnToArabic = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 }
        let orgTag
        // 公司标签匹配到集团序号时构造 orgTag
        if (cMatch) {
          orgTag = { no: cnToArabic[cMatch[1]] || cMatch[1], short: cMatch[1] + '公司', isForeign: false }
        } else if (company.key === 'CC') {
          orgTag = { no: 'C', short: cLabel, isForeign: true, logo: assetUrl(company.logo) }
        } else if (company.key === 'ML') {
          orgTag = { no: 'M', short: cLabel, isForeign: true, logo: assetUrl(company.logo) }
        } else if (company.key === 'HQ') {
          orgTag = { no: 'H', short: cLabel, isForeign: true, logo: assetUrl(company.logo) }
        } else {
          orgTag = { no: '?', short: cLabel, isForeign: false }
        }
        list.push({
          no: d.no,
          code: d.code,
          start: l.start || '',
          end: l.end || '',
          order: l.order != null ? l.order : 999999,
          cur: String(d.no) === curNo,
          company,
          orgTag,
        })
      })
      list.sort((a, b) => a.order - b.order || (a.cur ? -1 : 1))
      this.stopLines = list
      this.stopLinesBusy = false
    },
    // 从站点窗跳到换乘线路：嵌入态交给宿主换线（同步 lineCode / 记忆），独立态自己换
    openStopLine(t) {
      this.closeSheet()
      if (t.cur) return
      // 嵌入态下打开站点线路时走宿主导航
      if (this.embedded) {
        this.$emit('pick-line', {
          lineCode: t.code || buildLineCode(t.no, 0),
          lineName: t.no,
          direction: 0,
          startStop: '',
          endStop: '',
        })
      } else {
        this.loadByLine(t.no, 0)
      }
    },
    // —— 详情窗：拖动 / 固定 / 关闭 ——
    closeSheet() {
      if (this._suppressSheetClick) return
      this.selectedBus = null
      this.selectedStop = null
      this.renderSchematic()
    },
    // 固定：锁定当前位置（标题栏不再响应拖动），再点一次解锁
    toggleSheetPin() {
      if (this._suppressSheetClick) return
      this.sheetPinned = !this.sheetPinned
      uni.showToast({ title: this.sheetPinned ? '已固定位置，点 📌 可解锁拖动' : '已解锁，可拖动', icon: 'none' })
    },
    // 指针坐标（客户端坐标系；鼠标与触摸事件都兼容）
    _sheetPoint(e) {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e
      if (!t) return null
      const x = t.clientX != null ? t.clientX : t.x
      const y = t.clientY != null ? t.clientY : t.y
      if (x == null || y == null) return null
      return { x, y }
    },
    // 把窗口限制在视口内（留 6px 边距），免得拖出屏幕后找不回来
    clampSheet(x, y, w, h) {
      const vw = (typeof window !== 'undefined' && window.innerWidth) || 375
      const vh = (typeof window !== 'undefined' && window.innerHeight) || 667
      const pad = 6
      return {
        x: clampNum(x, pad, Math.max(pad, vw - w - pad)),
        y: clampNum(y, pad, Math.max(pad, vh - h - pad)),
      }
    },
    // 嵌入态全屏切换：给根节点挂 .fs（position:fixed 铺满视口，逃出 72vh 宿主），
    // 同时锁住页面滚动；容器尺寸变了要重测画布与 UI 占位
    toggleFullscreen() {
      this.isFullscreen = !this.isFullscreen
      // #ifdef H5
      document.body.style.overflow = this.isFullscreen ? 'hidden' : ''
      // #endif
      this.$nextTick(() => {
        this.syncCanvasSize()
        this.measureUi()
        this.clampSheetPos()
      })
    },
    // 视口尺寸变化后重新收进屏幕
    clampSheetPos() {
      if (!this.sheetPos) return
      const el = typeof document !== 'undefined' ? document.querySelector('.boundless-bus-sheet') : null
      const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null
      this.sheetPos = this.clampSheet(this.sheetPos.x, this.sheetPos.y, r ? r.width : 320, r ? r.height : 360)
    },
    // 开始拖动：记住指针相对窗口左上角的偏移，之后按绝对位置移动（窗口不会跳）
    sheetDown(e) {
      if (this.sheetPinned) return
      // 触摸结束后浏览器会补发一个 mousedown，别让它把刚结束的拖动又点亮
      if (e.type === 'mousedown' && Date.now() - (this._lastSheetTouch || 0) < 700) return
      if (e.type === 'touchstart') this._lastSheetTouch = Date.now()
      const el = this._sheetEl || (typeof document !== 'undefined' ? document.querySelector('.boundless-bus-sheet') : null)
      const rect = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null
      const p = this._sheetPoint(e)
      if (!rect || !p) return
      this._sheetEl = el
      this._sheetDrag = { ox: p.x - rect.left, oy: p.y - rect.top, w: rect.width, h: rect.height, x0: p.x, y0: p.y, moved: false }
      this.sheetPos = { x: rect.left, y: rect.top }
      this.sheetDragging = true
      // 鼠标拖动时指针很容易离开标题栏，监听挂到 document 上；触摸事件本身会重定向到起始元素
      if (e.type === 'mousedown' && typeof document !== 'undefined') {
        document.addEventListener('mousemove', this.sheetMove)
        document.addEventListener('mouseup', this.sheetUp)
      }
    },
    // 拖动过程中更新详情窗位置
    sheetMove(e) {
      const d = this._sheetDrag
      if (!d || this.sheetPinned) return
      if (e.cancelable) e.preventDefault()
      const p = this._sheetPoint(e)
      if (!p) return
      if (!d.moved && Math.abs(p.x - d.x0) + Math.abs(p.y - d.y0) < 3) return
      d.moved = true
      this.sheetPos = this.clampSheet(p.x - d.ox, p.y - d.oy, d.w, d.h)
    },
    // 松开鼠标时结束详情窗拖动
    sheetUp() {
      const d = this._sheetDrag
      this._sheetDrag = null
      this.sheetDragging = false
      // 拖动收尾那一下的 click 不该按到 📌 / ✕
      if (d && d.moved) {
        this._suppressSheetClick = true
        setTimeout(() => { this._suppressSheetClick = false }, 120)
        if (this.sheetPos) writePanelPos('bus-sheet', this.sheetPos)
      }
      // 在文档上移除移动与松开监听
      if (typeof document !== 'undefined') {
        document.removeEventListener('mousemove', this.sheetMove)
        document.removeEventListener('mouseup', this.sheetUp)
      }
    },
    // 原生绑定：uni-app H5 对 view 的 mouse 事件绑定不可靠，标题栏拖动直接用 DOM 监听
    bindSheetDrag() {
      this.unbindSheetDrag()
      if (typeof document === 'undefined') return
      const el = document.querySelector('.boundless-bus-sheet')
      const head = el && el.querySelector('.boundless-sheet-head')
      if (!el || !head) return
      this._sheetEl = el
      this._sheetHead = head
      head.style.touchAction = 'none'
      head.addEventListener('mousedown', this.sheetDown)
      // 恢复的位置此刻才有真实 DOM 尺寸，再夹一次确保整个窗口都在视口内
      if (this.sheetPos) this.$nextTick(() => this.clampSheetPos())
    },
    // 解绑详情窗在文档上的拖动监听
    unbindSheetDrag() {
      if (this._sheetHead) this._sheetHead.removeEventListener('mousedown', this.sheetDown)
      this._sheetHead = null
      this._sheetEl = null
      this._sheetDrag = null
      // 存在文档监听时移除移动与松开回调
      if (typeof document !== 'undefined') {
        document.removeEventListener('mousemove', this.sheetMove)
        document.removeEventListener('mouseup', this.sheetUp)
      }
    },
    // —— 鼠标悬停车辆图标 → 浮标显示自编号 ——
    // 原生地图没有能挂到 marker 上的 hover 事件，只能自己把经纬度投影成屏幕像素再判距；
    // 两种模式共用同一套 Web Mercator 正投影（原生用 regionchange 记下的中心/缩放，自绘用相机）。
    _hoverHostEl() {
      if (typeof document === 'undefined') return null
      return document.querySelector(this.useMap ? 'uni-map' : '.boundless-schematic')
    },
    // 将经纬度投影到指定尺寸的画布坐标
    _projectTo(lat, lng, w, h) {
      // 原生模式下按 _view 视野将经纬度投影为屏幕坐标
      if (this.useMap) {
        const v = this._view || {}
        const s = zoomScale(v.scale || this.mapScale || 13)
        const c = v.center || this.mapCenter
        return { x: (mercX(lng) - mercX(c.lng)) * s + w / 2, y: (mercY(lat) - mercY(c.lat)) * s + h / 2 }
      }
      const s = zoomScale(this.cam.zoom)
      return { x: (mercX(lng) - this.cam.u) * s + this.projCenter.x, y: (mercY(lat) - this.cam.v) * s + this.projCenter.y }
    },
    // 在车辆图标上绑定悬停监听
    bindHover() {
      this.unbindHover()
      const host = this._hoverHostEl()
      if (!host) return
      this._hoverHost = host
      host.addEventListener('mousemove', this.onHoverMove)
      host.addEventListener('mouseleave', this.onHoverLeave)
    },
    // 解绑车辆图标的悬停监听
    unbindHover() {
      const host = this._hoverHost
      this._hoverHost = null
      this.hoverTip = null
      if (!host) return
      host.removeEventListener('mousemove', this.onHoverMove)
      host.removeEventListener('mouseleave', this.onHoverLeave)
    },
    // 鼠标离开画布时隐藏悬停浮标
    onHoverLeave() {
      if (this.hoverTip) this.hoverTip = null
    },
    // 鼠标移动时查找最近车辆并显示悬停浮标
    onHoverMove(e) {
      const host = this._hoverHost
      if (!host) return
      // 拖地图时不弹浮标（否则平移路上会一路闪）
      if (this._drag && this._drag.moved) return
      // 全市态下在全市圆点中查找悬停目标
      if (this.cityOn) {
        // 全市态命中池换成快照里的车点；点位密，半径收到 14px，免得鼠标一滑就跳到邻车
        const pool = this.cityShown
        // 候选圆点为空时不显示悬停浮标
        if (!pool.length) {
          if (this.hoverTip) this.hoverTip = null
          return
        }
        const r = host.getBoundingClientRect()
        const px = e.clientX - r.left
        const py = e.clientY - r.top
        let best = 14
        let hit = null
        pool.forEach((b) => {
          const p = this._projectTo(b.lat, b.lng, r.width, r.height)
          const d = Math.hypot(p.x - px, p.y - py)
          // 距离更近时记录当前悬停车辆与投影点
          if (d < best) { best = d; hit = { bus: b, p } }
        })
        // 未命中任何圆点时隐藏悬停浮标
        if (!hit) {
          if (this.hoverTip) this.hoverTip = null
          return
        }
        const lift = this.useMap ? 30 : 20
        const page = (typeof document !== 'undefined' && document.querySelector('.boundless-lmap-page')) || host
        const pr = page.getBoundingClientRect()
        const dirTxt = hit.bus.dir === 0 ? '上行' : '下行'
        const tip = {
          x: Math.round(hit.p.x + r.left - pr.left),
          y: Math.round(hit.p.y + r.top - pr.top - lift),
          no: `${hit.bus.no || ''} · ${this.busNoText(hit.bus)} · ${dirTxt}`,
          line: null,
        }
        const old = this.hoverTip
        if (old && old.no === tip.no && old.line === tip.line && Math.abs(old.x - tip.x) < 1 && Math.abs(old.y - tip.y) < 1) return
        this.hoverTip = tip
        return
      }
      // 本线路无在运车辆时不显示悬停浮标
      if (!this.shownBuses.length) {
        if (this.hoverTip) this.hoverTip = null
        return
      }
      const r = host.getBoundingClientRect()
      const px = e.clientX - r.left
      const py = e.clientY - r.top
      // 命中半径 18px（图标/光晕左右宽约 34px，略带容错好点中）
      let best = 18
      let hit = null
      this.shownBuses.forEach((b) => {
        const p = this._projectTo(b.lat, b.lng, r.width, r.height)
        const d = Math.hypot(p.x - px, p.y - py)
        // 距离更近时记录当前悬停车辆与投影点
        if (d < best) { best = d; hit = { bus: b, p } }
      })
      // 未命中任何车辆时隐藏悬停浮标
      if (!hit) {
        if (this.hoverTip) this.hoverTip = null
        return
      }
      // 浮标落在图标上方：原生 marker 图标底边对着坐标点，自绘圆点以坐标点为圆心
      const lift = this.useMap ? 42 : 20
      const page = (typeof document !== 'undefined' && document.querySelector('.boundless-lmap-page')) || host
      const pr = page.getBoundingClientRect()
      const dirTxt = hit.bus.dir === 0 ? '上行' : '下行'
      const tip = {
        x: Math.round(hit.p.x + r.left - pr.left),
        y: Math.round(hit.p.y + r.top - pr.top - lift),
        no: `${this.lineName || ''} · ${this.busNoText(hit.bus)} · ${dirTxt}`,
        line: null,
      }
      const old = this.hoverTip
      if (old && old.no === tip.no && old.line === tip.line && Math.abs(old.x - tip.x) < 1 && Math.abs(old.y - tip.y) < 1) return
      this.hoverTip = tip
    },
    // 定位后的扩散波（只自绘图有；原生地图靠缩放级别自明）
    flashLocated(bus) {
      this.locatedBus = bus
      // 扩散环动画从本次定位时刻重新计时（Canvas 自绘替代 CSS .bus-pulse）
      this._pulseT0 = 0
      this.renderSchematic()
      if (this._locTimer) clearTimeout(this._locTimer)
      this._locTimer = setTimeout(() => {
        this.locatedBus = null
        this.renderSchematic()
      }, 1600)
    },
    // 挑一个不被详情浮窗 / 控制卡 / 右侧面板遮住的屏幕点（相对地图容器）
    // 不挑的话"定位"会把车放到窗口正后面，放大了也看不见（桌面端实测就是如此）
    freeSpot(w, h, hr) {
      const boxes = []
      // 在文档中测量各浮窗占位以寻找空位
      if (typeof document !== 'undefined') {
        const l0 = (hr && hr.left) || 0
        const t0 = (hr && hr.top) || 0
        ;['.boundless-bus-sheet', '.boundless-ctrl', '.boundless-side-col', '.boundless-float-win'].forEach((sel) => {
          const el = document.querySelector(sel)
          if (!el) return
          const b = el.getBoundingClientRect()
          boxes.push({ l: b.left - l0, t: b.top - t0, r: b.right - l0, b: b.bottom - t0 })
        })
      }
      // 定义判断坐标是否与已有盒子重叠的函数
      const blocked = (x, y) => boxes.some((o) => x > o.l - 30 && x < o.r + 30 && y > o.t - 30 && y < o.b + 30)
      const spots = [
        { x: w / 2, y: h / 2 },
        { x: w / 2, y: h * 0.3 },
        { x: w / 2, y: h * 0.22 },
        { x: w * 0.28, y: h * 0.55 },
        { x: w * 0.72, y: h * 0.55 },
        { x: w / 2, y: h * 0.72 },
      ]
      return spots.find((p) => !blocked(p.x, p.y)) || spots[0]
    },
    // 详情面板内「在地图上定位」：居中 + 放到最大缩放，做到"精确定位到车"
    focusBus(bus) {
      if (!bus) return
      // 原生地图上限一般 18~19；自绘相机上限 18.5（与 fitRoute / zoomAt 的夹取保持一致）
      const ZOOM = this.useMap ? 18 : 18.5
      const host = this._hoverHostEl()
      const hr = host ? host.getBoundingClientRect() : null
      const w = (hr && hr.width) || this.canvas.w
      const h = (hr && hr.height) || this.canvas.h
      // 把车放在可见区域的空处，而不是死板地放正中央（正中往往被详情窗盖住）
      const spot = this.freeSpot(w, h, hr)
      const s = zoomScale(ZOOM)
      const cu = mercX(bus.lng) - (spot.x - w / 2) / s
      const cv = mercY(bus.lat) - (spot.y - h / 2) / s
      const center = { lat: invMercY(cv), lng: invMercX(cu) }
      this.flashLocated(bus)
      // 原生模式下设置地图中心与缩放级别定位车辆
      if (this.useMap) {
        this.mapCenter = center
        this.mapScale = ZOOM
        // 同步"当前视野"，否则下一次自动刷新会把画面还原到定位前的位置
        this._view = { center, scale: ZOOM }
        this.mapKey++
      } else {
        // 自绘图：相机直接对准，投影中心复位到画布中心
        this._userMoved = true
        this.camInited = true
        this.projCenter = { x: w / 2, y: h / 2 }
        this.cam = { u: cu, v: cv, zoom: ZOOM }
        this.renderSchematic()
      }
      this.onHoverLeave()
    },
    // 返回车辆详情窗显示的营运公司文案
    busCompanyText(bus) {
      // 掌上公交车辆归属非集团公司，不做集团自编号推断
      if (bus && bus.fromPalm) return (this.foreignCompany && this.foreignCompany.full) || '掌上公交'
      return orgCompanyOf(bus)
    },
    // 返回车辆详情窗显示的行驶状态文案
    busStateText(bus) {
      return busStateOf(bus, this.stopsByDir[bus.dir], this.routeByDir[bus.dir])
    },
    // 运行状态配色：到站=绿 / 离站=橙 / 行驶=青 / 停靠=琥珀，与详情窗文案同口径。
    // busStateOf 返回「离站」（历史上写成「已离站」比对恒不成立），两种写法都归一到 departed
    busStateCls(bus) {
      const s = busStateOf(bus, this.stopsByDir[bus.dir], this.routeByDir[bus.dir])
      return s === '到站' ? 'boundless-arrived' : s === '离站' || s === '已离站' ? 'boundless-departed' : s === '行驶' ? 'boundless-moving' : 'boundless-stopped'
    },
    /**
     * 计算车辆当前所在站点名。
     *
     * 算法：路线投影 + 累积里程二分定位
     *   1. 将车位投到路线 polyline 上，得到沿线累积距离 cumDist
     *   2. 对每个站点预计算沿线累积距离，构建 [0, d1, d2, ..., dN] 递增数组
     *   3. 二分找到 cumDist 落在哪个段 [i, i+1]
     *   4. 比较车位到 i 站和 i+1 站的欧氏距离，较近者即为所在站点
     *
     * 依赖 this.routeByDir[dir]（路线几何）。无路线时退化为最近站搜索。
     */
    nearStopOf(b) {
      const s = this.nearStop(b)
      return (s && s.stopName) || '未知站点'
    },
    // 车辆所在站点（带坐标缓存：同一渲染帧内模板多处调用不重复做路线投影）
    nearStop(b) {
      const key = `${this.lineNo || ''}|${b && b.dir}|${b && b.lat}|${b && b.lng}|${((this.stopsByDir && this.stopsByDir[b && b.dir]) || []).length}`
      // 取当前实例的缓存表（模块级 WeakMap，不在渲染期往实例挂属性）
      let cache = NEAR_STOP_CACHE.get(this)
      // 首次访问时建表并登记
      if (!cache) {
        // 新建缓存表
        cache = new Map()
        // 与实例绑定
        NEAR_STOP_CACHE.set(this, cache)
      }
      if (cache.has(key)) return cache.get(key)
      const s = this.computeNearStop(b)
      if (cache.size > 800) cache.clear()
      cache.set(key, s)
      return s
    },
    // 按路线投影 / 最近站算法计算车辆所在站点对象（同一方向站点与走向的定位口径）
    computeNearStop(b) {
      const dir = b.dir
      const stops = this.stopsByDir[dir]
      const route = this.routeByDir[dir]
      if (!stops?.length) return null
      const lat = parseFloat(b.lat) || 0
      const lng = parseFloat(b.lng) || 0
      if (isNaN(lat) || isNaN(lng)) return null

      // —— 辅助：route 统一为 [{lat,lng}] ——
      function normRoute(raw) {
        if (!Array.isArray(raw) || raw.length < 2) return null
        const first = raw[0]
        if (Array.isArray(first) && typeof first[0] === 'number') return raw.map(([ll, la]) => ({ lat: la, lng: ll }))
        if (first && typeof first.lat === 'number') return raw
        return null
      }
      const segs = normRoute(route)

      // —— 步骤1：车位投到路线上，得沿线累积距离（复用 cumDistAlongRoute）——
      if (segs) {
        const cumDist = cumDistAlongRoute(segs, lat, lng)
        // 路线存在时按站点累计里程定位车辆所在站段
        if (cumDist !== null) {
          // —— 步骤2：各站的沿线累积里程，二分定位站点段 ——
          const cumStops = [0]
          // 逐段累加相邻站点距离构建站点累计里程数组
          for (let i = 0; i < stops.length - 1; i++) {
            cumStops.push(cumStops[i] + distance(parseFloat(stops[i].latitude), parseFloat(stops[i].longitude), parseFloat(stops[i + 1].latitude), parseFloat(stops[i + 1].longitude)))
          }
          let lo = 0, hi = cumStops.length - 1
          // 二分查找车辆累计距离落在的站点区间索引
          while (lo < hi) { const m = (lo + hi + 1) >> 1; cumStops[m] <= cumDist ? (lo = m) : (hi = m - 1) }
          const i = lo
          if (i >= stops.length - 1) return stops[stops.length - 1]
          // —— 步骤3：比较 haversine 距离，取较近站 ——
          const dPrev = distance(lat, lng, parseFloat(stops[i].latitude), parseFloat(stops[i].longitude))
          const dNext = distance(lat, lng, parseFloat(stops[i + 1].latitude), parseFloat(stops[i + 1].longitude))
          return dNext <= dPrev ? stops[i + 1] : stops[i]
        }
      }

      // —— 无路线几何：退化为 haversine 最近站 ——
      let bestI = -1, bestD = Infinity
      // 遍历站点寻找距离车辆最近的一站
      for (let i = 0; i < stops.length; i++) {
        const s = stops[i]
        const d = distance(lat, lng, parseFloat(s.latitude), parseFloat(s.longitude))
        // 距离更近时更新最近站点索引与距离
        if (d < bestD) { bestD = d; bestI = i }
      }
      if (bestI < 0) return null
      const dCur = bestD
      const dPrev = bestI > 0 ? distance(lat, lng, parseFloat(stops[bestI - 1].latitude), parseFloat(stops[bestI - 1].longitude)) : Infinity
      const dNext = bestI < stops.length - 1 ? distance(lat, lng, parseFloat(stops[bestI + 1].latitude), parseFloat(stops[bestI + 1].longitude)) : Infinity
      return dNext <= dCur && dNext < dPrev ? stops[bestI + 1] : stops[bestI]
    },
    // 车辆所在站点临近的地铁换乘列表（transferInfos，无数据返回空数组）
    nearStopTransfers(b) {
      const s = this.nearStop(b)
      return (s && Array.isArray(s.transferInfos)) ? s.transferInfos : []
    },
    // 车速等级配色：复用全站 SPEED_BANDS（静止灰 / 低速绿 / 中速琥珀 / 高速红）
    speedColor(bus) {
      const band = speedBandOf(Number(bus && bus.gpsSpeed) || 0)
      return (SPEED_BANDS[band] && SPEED_BANDS[band].color) || '#e2e8f0'
    },
    // 车速胶囊样式：主色 + 同色系淡底/描边（按速度档区分，一眼读出速度层级）
    speedStyle(bus) {
      const hex = this.speedColor(bus)
      const m = /^#([0-9a-fA-F]{6})$/.exec(hex)
      if (!m) return { color: hex }
      const n = parseInt(m[1], 16)
      const r = (n >> 16) & 255
      const g = (n >> 8) & 255
      const b = n & 255
      return {
        color: hex,
        background: `rgba(${r}, ${g}, ${b}, 0.14)`,
        borderColor: `rgba(${r}, ${g}, ${b}, 0.38)`,
      }
    },
    // 车速等级文案：用于悬浮提示补充分档说明
    speedBandText(bus) {
      const band = speedBandOf(Number(bus && bus.gpsSpeed) || 0)
      return (SPEED_BANDS[band] && SPEED_BANDS[band].label) || ''
    },
    // 地铁换乘徽标着色：优先使用站点换乘信息里的线路色，非法色值回退统一样式
    metroTagStyle(t) {
      const c = String((t && t.color) || '').trim()
      const hex = /^#?[0-9a-fA-F]{6}$/.test(c) ? (c[0] === '#' ? c : '#' + c) : ''
      return hex ? { color: hex, borderColor: hex + '66', background: hex + '1F' } : null
    },
    // 在线车辆悬浮提示：方向 / 编号 / 营运公司 / 所在站点 / 时间 / 速度 / 状态 / 经纬度

    // 自定义悬浮提示（2026-12-04）：替代 busTip() 的原生 title——拆成结构化字段，
    // 配色跟车辆方向联动（上行青 / 下行玫红 / 环线紫，与 DIR_STYLE/LOOP_STYLE 同源）。
    // 固定挂在触发行右侧（不跟手指针移动），鼠标移开即清空。
    showBusTip(evt, b) {
      const dir = Number(b.dir)
      const loop = this.isLoop || isLoopLine(b.no)
      const coord = b.lat != null && b.lng != null ? `${b.lat}, ${b.lng}` : '经纬度未知'
      this.busTipData = {
        dir, loop,
        dirName: loop ? '环形' : this.dirLabel(dir),
        no: this.busNoText(b),
        orgCompany: this.busCompanyText(b),
        model: this.busModelText(b) || '未知',
        stop: this.nearStopOf(b),
        time: String(b.time || '--').slice(0, 5),
        speed: b.gpsSpeed,
        state: busStateOf(b, this.stopsByDir[dir], this.routeByDir[dir]),
        coord,
      }
      // 用鼠标事件坐标定位（clientX/clientY 是视口坐标，与 position:fixed 同源），
      // 比遍历 DOM 取 getBoundingClientRect 更可靠
      const cx = typeof evt.clientX === 'number' ? evt.clientX : 0
      const cy = typeof evt.clientY === 'number' ? evt.clientY : 0
      this._busTipPos = { top: cy, left: cx + 12 }
    },
    // 隐藏实时车辆行的悬浮提示
    hideBusTip() {
      this.busTipData = null
      this._busTipPos = null
    },
    // 发车时刻表行·悬停提示（由 LinePlan emit 上抛数据，在 LineMap 渲染避免被 .plan-side 困住）
    onShowPlanTip(d) {
      this.planTipData = d
    },
    // 隐藏发车时刻行的悬浮提示
    onHidePlanTip() {
      this.planTipData = null
    },
    // 把徽标数据映射成 LineDb 的公司筛选（org / jtOrg），供双击跳转线路库用
    companyFilterOfBadge(badge) {
      if (!badge) return null
      // 非集团线路：orgBadge 有 key（CC/ML/HQ），直接按 key 筛
      if (badge.foreign || badge.key) {
        const key = badge.key || (this.orgBadge ? this.orgBadge.key : '')
        return key ? { org: key, jtOrg: '全部' } : null
      }
      // 集团下属营运公司：short 如「三公司」，映射到 JT + jtOrg
      if (badge.short) return { org: 'JT', jtOrg: badge.short }
      return null
    },
    // 双击营运公司徽标 → 跳转线路库并按该公司筛选，同时定位到当前线路
    goCompany(badge) {
      const f = this.companyFilterOfBadge(badge)
      if (!f) return
      // 携带当前线路号，让线路库能直接定位到目标线路（而不只是筛选到该公司）
      f.lineNo = this.lineName || this.lineNo || ''
      this.$emit('go-company', f)
    },
    // 返回车辆悬浮提示中展示的内容
    busTip(b) {
      const dir = this.dirLabel(b.dir)
      const state = busStateOf(b, this.stopsByDir[b.dir], this.routeByDir[b.dir])
      const coord = b.lat != null && b.lng != null ? `${b.lat}, ${b.lng}` : '经纬度未知'
      return (
        `${dir} · ${this.busNoText(b)} · ${this.busCompanyText(b)}\n` +
        `车辆型号：${this.busModelText(b) || '未知'}\n` +
        `所在站点：${this.nearStopOf(b)}\n` +
        `${String(b.time || '--').slice(0, 5)} · ${b.gpsSpeed}km/h · ${state}\n` +
        coord
      )
    },
    // 一键复制在线车辆信息（TSV：编号/营运公司/所在站点/时间/速度/状态/经纬度），
    // 列格式与「实时线路」页的复制功能一致；「全部」视角按 上行/下行 分两段输出。
    // 所在站点 = 车辆与该方向站点序列里 haversine 最近的一站（见 nearStopOf）
    copyOnlineBuses() {
      const CN = ['', '第一', '第二', '第三', '第四', '第五', '第六', '第七', '第八', '第九']
      // 定义从自编号首位推断营运公司全称的函数
      const companyOf = (b) => {
        // 掌上公交车辆不属于公交集团
        if (b.fromPalm) return (this.foreignCompany && this.foreignCompany.full) || '掌上公交'
        const d = String(b.orgId || '').charAt(0)
        return d >= '1' && d <= '9' ? `武汉公交集团${CN[Number(d)]}营运公司` : '营运公司未知'
      }
      // 环形线没有上下行：合并成一段「环形」，不按上/下行拆两段
      const dirs = this.isLoop ? [0] : (this.dirFilter === 2 ? [0, 1] : [this.dirFilter])
      const blocks = []
      const allRows = []
      let total = 0
      // 遍历方向分组生成复制用的车辆数据行
      for (const dir of dirs) {
        const buses = this.isLoop
          ? [...(this.busesByDir[0] || []), ...(this.busesByDir[1] || [])]
          : (this.busesByDir[dir] || [])
        if (!buses.length) continue
        const dirName = this.dirLabel(dir)
        const cells = buses.map((b) => [
          this.busNoText(b),
          this.busModelText(b) || '',
          companyOf(b),
          this.nearStopOf(b),
          String(b.time || '--').slice(0, 5),
          `${b.gpsSpeed}km/h`,
          busStateOf(b, this.stopsByDir[dir], this.routeByDir[dir]),
          `${b.lat},${b.lng}`,
        ])
        cells.forEach((c) => allRows.push([dirName, ...c]))
        total += cells.length
        blocks.push(
          `${this.lineName || this.lineNo}（${dirName}） 在线 ${cells.length} 辆\n` +
            '编号\t车辆型号\t营运公司\t所在站点\t时间\t速度\t状态\t经纬度\n' +
            cells.map((c) => c.join('\t')).join('\n')
        )
      }
      // 总量为零时提示当前无在线车辆
      if (!total) {
        uni.showToast({ title: '当前无在线车辆', icon: 'none' })
        return
      }
      copyTable({
        title: `${this.lineName || this.lineNo} 在线车辆（共 ${total} 辆）`,
        columns: ['方向', '编号', '车辆型号', '营运公司', '所在站点', '时间', '速度', '状态', '经纬度'],
        rows: allRows,
        text: blocks.join('\n'), // 文本模式保留原有的上行/下行分段格式
        toast: `已复制 ${total} 辆车信息`,
        imageToast: `已导出 ${total} 辆车信息图片`,
        excelToast: `已导出 ${total} 辆车信息 Excel 文件`,
      })
    },
    // 将 GPS 时间戳格式化为可读时间文案
    formatGpsTime(t) {
      if (!t || t.length !== 14) return '--'
      return `${t.slice(8, 10)}:${t.slice(10, 12)}:${t.slice(12, 14)}`
    },
  },
}
</script>

<style scoped>
.boundless-lmap-page {
  /* 线路号输入卡与实时车辆/发车时刻栏共用同一宽度，避免移动端两栏错位 */
  --boundless-panel-w: 720rpx;
  position: relative;
  width: 100%;
  height: 100%;
  /* 宿主给定高度时铺满宿主（嵌入式 72vh / 独立页满屏），不再写死 100vh 以免溢出宿主 */
  min-height: 100%;
}
/* 嵌入态全屏：fixed 逃出 72vh 宿主铺满视口（宿主链上无 transform/filter 祖先，可安全逃逸） */
.boundless-lmap-page.boundless-fs {
  position: fixed;
  inset: 0;
  z-index: 1200;
  border-radius: 0;
}
/* 全屏切换按钮（仅嵌入态渲染）：右下角玻璃小胶囊，高于面板(20)低于详情窗(30) */
.boundless-fs-btn {
  position: absolute;
  right: 20rpx;
  bottom: 20rpx;
  z-index: 25;
  display: flex;
  align-items: center;
  gap: 8rpx;
  padding: 10rpx 22rpx;
  border-radius: 999rpx;
  color: #e2e8f0;
  background: rgba(10, 14, 24, 0.72);
  border: 2rpx solid rgba(255, 255, 255, 0.14);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  box-shadow: 0 8rpx 24rpx rgba(0, 0, 0, 0.35);
  cursor: pointer;
}
.boundless-fs-btn:active {
  transform: scale(0.96);
}
.boundless-fs-ico {
  font-size: 26rpx;
  line-height: 1;
}
.boundless-fs-txt {
  font-size: 24rpx;
  line-height: 1;
}
.boundless-map {
  width: 100%;
  height: 100%;
}
/* 自绘走向图模式（无地图 Key，全屏 SVG 投影） */
.boundless-schematic {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background:
    radial-gradient(60% 45% at 72% 18%, rgba(var(--boundless-ac-rgb), 0.18), transparent 70%),
    radial-gradient(55% 45% at 18% 82%, rgba(6, 182, 212, 0.14), transparent 70%),
    #070b18;
  cursor: grab;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
}
.boundless-schematic:active {
  cursor: grabbing;
}
/* 仿真站牌面板已撤销，画布不再有站牌层样式 */
/* 底图瓦片层（高德标准图，免 Key）：在 SVG 与站名层之下 */
.boundless-tile-layer {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  pointer-events: none;
  /* 底图只做背景：降饱和、压亮度，让走向线/站名/车辆成为视觉主体 */
  filter: saturate(0.55) brightness(0.72) contrast(0.92);
  /* 瓦片未到位时先给一个地图纸色：放大到 z18 时单张瓦片很大，缺失会是一个巨大的黑块 */
  background: #dfe3e8;
}
.boundless-tile {
  position: absolute;
  display: block;
}
.boundless-tile-shade {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  background: rgba(7, 11, 24, 0.40);
}
/* Canvas 自绘层：CSS 尺寸铺满容器，背板像素由 drawCanvas() 按 DPR 设置（高分屏不模糊） */
.boundless-route-canvas {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  display: block;
}
/* 容器内动态创建的原生 canvas 同样铺满（背板尺寸由 drawCanvas 自控，CSS 只负责显示大小） */
.boundless-route-canvas canvas {
  display: block;
  width: 100%;
  height: 100%;
}
/* 非 H5 端（App 自绘回退）的 SVG 渲染层样式 */
.boundless-route-svg {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  display: block;
}
/* 站名 / 车号叠加层：Canvas 无法用 DOM 承载可交互文本，仍用 HTML 绝对定位叠加 */
.boundless-label-layer {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  pointer-events: none;
}
.boundless-stop-label {
  position: absolute;
  white-space: nowrap;
  font-size: 11px;
  line-height: 1;
  color: rgba(226, 232, 255, 0.7);
  transform: translate(0, -50%);
  text-shadow: 0 0 3px #070b18, 0 0 6px #070b18, 0 0 10px #070b18;
  /* 叠加层整体 pointer-events:none（不挡地图拖拽），仅站名放开可点 → 弹站点详情窗 */
  pointer-events: auto;
  cursor: pointer;
}
/* uni-text 自带 white-space，需显式覆盖否则站名会折行 */
.boundless-stop-label uni-text,
.boundless-stop-label text,
.boundless-bus-label uni-text,
.boundless-bus-label text {
  white-space: nowrap;
}
.boundless-stop-label.boundless-left {
  transform: translate(-100%, -50%);
}
.boundless-stop-label.boundless-terminal {
  color: #f8fafc;
  font-weight: 700;
}
/* 地图站名前缀：起(绿) / 终(琥珀)，与站点圆点同语义 */
.boundless-stop-label .boundless-lb-end {
  font-weight: 800;
}
.boundless-stop-label.boundless-end-first .boundless-lb-end {
  color: #22c55e;
}
.boundless-stop-label.boundless-end-last .boundless-lb-end {
  color: #f59e0b;
}
.boundless-bus-label {
  position: absolute;
  white-space: nowrap;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  transform: translate(-50%, -200%);
  text-shadow: 0 0 3px #070b18, 0 0 6px #070b18, 0 0 10px #070b18;
}
.boundless-bus-label.boundless-edge-l {
  transform: translate(0, -200%);
}
.boundless-bus-label.boundless-edge-r {
  transform: translate(-100%, -200%);
}
/* 鼠标悬停车辆图标的浮标：内容与编号标签模式联动（单行完整格式），离开即消失（不常驻、不拦截鼠标） */
.boundless-bus-hover {
  position: absolute;
  z-index: 26;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8rpx 18rpx;
  border-radius: 999rpx;
  background: rgba(11, 16, 32, 0.92);
  border: 2rpx solid rgba(148, 163, 255, 0.5);
  box-shadow: 0 10rpx 28rpx rgba(0, 0, 0, 0.55);
  white-space: nowrap;
  /* 锚点在图标上方：水平居中 + 整个浮标上移到底边 */
  transform: translate(-50%, -100%);
  pointer-events: none;
}
.boundless-bh-no {
  font-size: 24rpx;
  font-weight: 800;
  line-height: 1;
  color: #a5f3fc;
  letter-spacing: 1rpx;
}
/* 定位成功后的扩散环（自绘走向图） */
.boundless-bus-pulse {
  transform-box: fill-box;
  transform-origin: center;
  animation: busPulse 1.2s ease-out 1;
}
@keyframes busPulse {
  0% { transform: scale(1); opacity: 0.95; }
  100% { transform: scale(3.4); opacity: 0; }
}
.boundless-canvas-empty {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16rpx;
  pointer-events: none;
}
.boundless-empty-big {
  font-size: 72rpx;
  opacity: 0.5;
}
.boundless-empty-txt {
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.45);
}
.boundless-schematic-legend {
  position: absolute;
  left: 24rpx;
  /* 与底部导航栏底端齐平：桌面端图例在左、导航栏居中，x 方向不重叠，
     不需要也不应该抬高（抬高会让图例底边悬在导航栏上方，视觉上很突兀）。
     窄屏本图例 display:none，无需避让通栏底栏。 */
  bottom: 24rpx;
  display: flex;
  align-items: center;
  gap: 28rpx;
  padding: 10rpx 24rpx;
  border-radius: 999rpx;
  background: rgba(11, 16, 32, 0.62);
  border: 2rpx solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.68);
  z-index: 9;
}
.boundless-legend-item {
  display: flex;
  align-items: center;
}
.boundless-dot {
  width: 14rpx;
  height: 14rpx;
  border-radius: 50%;
  margin-right: 8rpx;
  display: inline-block;
}
/* 站点：空心环；与自绘走向图里的站点圆点一致 */
.boundless-dot.boundless-stop {
  background: #0b1020;
  border: 3rpx solid #cbd5e1;
  box-sizing: border-box;
}
/* 走向线色卡：与 DIR_STYLE.svgStroke 一一对应（上行青蓝 / 下行玫红） */
.boundless-ln {
  width: 26rpx;
  height: 6rpx;
  border-radius: 16rpx;
  margin-right: 8rpx;
  display: inline-block;
}
.boundless-ln.boundless-up { background: #22d3ee; }
.boundless-ln.boundless-down { background: #fb7185; }
.boundless-ln.boundless-loop { background: #a78bfa; }
/* 窄屏：底部让位给车辆横栏，隐藏图例（颜色说明已写进控制卡提示） */
@media (max-width: 720px) {
  .boundless-schematic-legend {
    display: none;
  }
}
/* 左上角控制卡：整块是一张玻璃卡片，紧凑贴合内容高度 */
.boundless-ctrl {
  position: absolute;
  top: 12rpx;
  left: 12rpx;
  width: var(--boundless-panel-w);
  max-width: calc(100vw - 24rpx);
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 4rpx;
  box-sizing: border-box;
  background: rgba(11, 16, 32, 0.82);
  backdrop-filter: blur(28px) saturate(160%);
  -webkit-backdrop-filter: blur(28px) saturate(160%);
  border: 2rpx solid rgba(255, 255, 255, 0.14);
  border-radius: 28rpx;
  box-shadow: 0 10rpx 28rpx rgba(0, 0, 0, 0.42), inset 0 1rpx 0 rgba(255, 255, 255, 0.08);
  /* 高于 .side-col(20)/.city-data-dock(23) 之外的常规右侧栏：中等宽度下两张卡会被
     rpx 换算撑到接近全宽而重叠，控制卡内的模式切换 / 搜索必须始终可点。
     仍低于 .side-col.menu-open(28) 与 .bottom-bar(24)，刷新下拉的命中规则不受影响。 */
  z-index: 22;
}
/* 仅用于宿主顶栏与主体内容的分隔 */
.boundless-ctrl-div {
  height: 1rpx;
  margin: 4rpx 0;
  background: rgba(255, 255, 255, 0.07);
}
/* 搜索行：透明背景（背景由宿主 .ctrl 统一提供） */
.boundless-ctrl-search {
  display: flex;
  align-items: center;
  gap: 6rpx;
}
.boundless-ctrl-icon {
  flex-shrink: 0;
  font-size: 22rpx;
  opacity: 0.75;
}
/* 自定义导航后的返回按钮 */
.boundless-ctrl-back {
  flex-shrink: 0;
  width: 44rpx;
  height: 44rpx;
  line-height: 44rpx;
  text-align: center;
  border-radius: 26rpx;
  font-size: 32rpx;
  color: rgba(255, 255, 255, 0.8);
  background: rgba(255, 255, 255, 0.07);
  cursor: pointer;
  transition: background 0.18s, color 0.18s;
}
.boundless-ctrl-back:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.16);
}
.boundless-ctrl-input {
  flex: 1;
  min-width: 0;
  height: 36rpx;
  font-size: 22rpx;
  color: #fff;
  background: transparent;
  border: none;
}
.boundless-ctrl-ph {
  color: rgba(255, 255, 255, 0.38);
}
.boundless-ctrl-go {
  flex-shrink: 0;
  height: 36rpx;
  line-height: 36rpx;
  padding: 0 16rpx;
  font-size: 22rpx;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
  border-radius: 24rpx;
  cursor: pointer;
  transition: filter 0.18s;
}
.boundless-ctrl-go:active {
  filter: brightness(1.12);
}
/* 营运公司胶囊：中性玻璃底 + 金色文字圆角胶囊（集团文字胶囊 / 非集团 Logo+文字胶囊），
   与标题、按钮同行呈现；双击可跳转线路库定位到该公司 */
.boundless-org-tag {
  flex: 0 0 auto;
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
/* 胶囊内公司短名：金色（集团）/ 中性白（非集团），过长省略号截断 */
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
/* 非集团线路的公司徽标：左侧放公司自己的 SVG 标（自带配色），文字走中性白不抢色 */
.boundless-org-tag.boundless-foreign {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.18);
}
.boundless-org-logo {
  width: 28rpx;
  height: 28rpx;
  border-radius: 50%;
  margin-right: 8rpx;
  flex-shrink: 0;
}
.boundless-org-tag.boundless-foreign .boundless-org-name {
  color: rgba(255, 255, 255, 0.9);
  font-weight: 700;
}
/* 右侧栏：一张列容器把「实时车辆」与「发车时刻表」两张独立卡片上下排好。
   高度交给内容（不写 bottom），否则卡下方的空白条会盖住地图、吃掉拖拽手势 */
.boundless-side-col {
  position: absolute;
  top: 24rpx;
  right: 24rpx;
  width: var(--boundless-panel-w);
  max-height: calc(100vh - 48rpx);
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  /* 低于车辆详情窗（30），高于普通地图控件 */
  z-index: 20;
}
/* 手机端两卡合一的分档：PC 不渲染这张条，布局与以前完全一致 */
.boundless-sheet-tabs { display: none; }
/* 实时车辆面板（毛玻璃，右侧栏的第一块）
   不写 overflow: hidden —— 刷新间隔下拉是绝对定位挂在卡内的，一剪裁就被卡底截断；
   高度由 max-height 顶住，列内溢出全部交给 .bus-list 自己滚 */
.boundless-panel {
  position: relative;
  flex: 0 1 auto;
  min-height: 0;
  max-height: 52vh;
  display: flex;
  flex-direction: column;
  background: rgba(11, 16, 32, 0.72);
  backdrop-filter: blur(28px) saturate(160%);
  -webkit-backdrop-filter: blur(28px) saturate(160%);
  border: 2rpx solid rgba(255, 255, 255, 0.16);
  border-radius: 36rpx;
  padding: 28rpx;
  box-sizing: border-box;
  box-shadow: 0 16rpx 48rpx rgba(0, 0, 0, 0.4);
}
  /* 窄屏（手机）整列回落为底部横栏：时刻表卡仍在车辆面板下方，两块一起贴底。
   bottom 由净间隙 42rpx + 实测底栏高度（--boundless-whbis-bar-h）构成：底栏重构成两行后
   固定 132rpx 已不够，曾出现面板压住/被压在底栏下；改成实测叠加后任何视口都精确让位。 */
@media (max-width: 720px) {
  /* 输入卡与实时车辆/发车时刻栏强制同宽同边距：
     不用 width:auto（不同机型 rpx 换算下会与右侧栏差十几像素），直接显式同宽 */
  .boundless-ctrl {
    left: 20rpx;
    right: auto;
    width: calc(100vw - 40rpx);
    max-width: calc(100vw - 40rpx);
    box-sizing: border-box;
  }
  .boundless-side-col {
    top: auto;
    left: 20rpx;
    right: auto;
    bottom: calc(42rpx + var(--boundless-whbis-bar-h, 90rpx));
    width: calc(100vw - 40rpx);
    max-width: calc(100vw - 40rpx);
    max-height: 52vh;
    z-index: 18;
    box-sizing: border-box;
  }
  /* 窄屏必须显式重声明：媒体查询里 .side-col 的 z-index:18 会覆盖上面的 .menu-open(28) */
  .boundless-side-col.boundless-menu-open {
    z-index: 28;
  }
  /* 手机端：两张卡合成一张「车辆工作台」。顶部分档常驻，列表互斥显示，
     原本两卡各占 34vh + 28vh 的空间现在整卡只占 52vh，地图看得见更多。 */
  /* 分档与卡片贴成一张整卡：取消 side-col 的 gap / 卡片上内边距，
     否则视觉上会出现一条明显的深色空带（用户截图里那条空白） */
  .boundless-side-col { gap: 0; }
  .boundless-sheet-tabs {
    position: relative;
    flex: 0 0 auto;
    display: flex;
gap: 8rpx;
  padding: 24rpx 16rpx 10rpx;
  border-radius: 34rpx 34rpx 0 0;
  background: rgba(11, 16, 32, 0.94);
  border: 2rpx solid rgba(255, 255, 255, 0.16);
    border-bottom: none;
  }
  .boundless-sheet-tabs::before {
    content: '';
    position: absolute;
    top: 8rpx;
    left: 50%;
    transform: translateX(-50%);
    width: 68rpx;
    height: 6rpx;
    border-radius: 999rpx;
    background: rgba(255, 255, 255, 0.28);
  }
  .boundless-st-tab {
    flex: 1;
    height: 60rpx;
    line-height: 60rpx;
    text-align: center;
    border-radius: 999rpx;
    font-size: 23rpx;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.58);
    background: rgba(255, 255, 255, 0.06);
    cursor: pointer;
  }
  .boundless-st-tab.boundless-on {
    color: #fff;
    background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
    box-shadow: 0 6rpx 18rpx rgba(var(--boundless-ac-rgb), 0.4);
  }
  /* 数量做成独立徽标：刷新后数字跳动一眼可见，不和标签文字糊在一起 */
  .boundless-st-n {
    display: inline-block;
    min-width: 34rpx;
    height: 34rpx;
    line-height: 34rpx;
    margin-left: 4rpx;
    padding: 0 8rpx;
    box-sizing: border-box;
    border-radius: 999rpx;
    font-size: 20rpx;
    font-variant-numeric: tabular-nums;
    background: rgba(255, 255, 255, 0.14);
  }
  .boundless-st-tab.boundless-on .boundless-st-n { background: rgba(255, 255, 255, 0.3); }
  .boundless-side-col .boundless-panel,
  .boundless-side-col .boundless-plan-side {
    max-height: none;
flex: 1 1 auto;
  padding: 16rpx 20rpx 20rpx;
  border-radius: 0 0 34rpx 34rpx;
  border: 2rpx solid rgba(255, 255, 255, 0.16);
  border-top: none;
  }
  .boundless-side-col:not(.boundless-plan-on) .boundless-plan-side,
  .boundless-side-col.boundless-plan-on .boundless-panel { display: none; }
  /* 手机端：标题栏保持单行不换行，标题文字隐藏（分档栏已显示名称）。
     公司徽标胶囊与按钮同行呈现：徽标靠左、按钮靠右 */
  .boundless-side-col .boundless-panel-header {
    justify-content: space-between;
    align-items: center;
    flex-flow: row nowrap;
    min-height: 48rpx;
    margin-bottom: 4rpx;
    gap: 8rpx;
  }
  .boundless-side-col .boundless-panel-title { display: none; }
  /* 手机端公司徽标胶囊：字号缩小，紧凑排列 */
  .boundless-side-col .boundless-org-tag { height: 36rpx; padding: 0 12rpx; }
  .boundless-side-col .boundless-org-logo { width: 24rpx; height: 24rpx; margin-right: 6rpx; }
  .boundless-side-col .boundless-org-name { font-size: 22rpx; }
  /* 分档栏已有的顶部发光条与卡片连成一体，不再额外画分隔线 */
  .boundless-side-col.boundless-plan-on .boundless-plan-side { border-top: none; }
  /* 底部工具条的 z-index 已在基础规则里统一定为 24（高于本断点内 side-col 的 18），
     不再需要在此单独覆盖——重复定义曾因源码顺序导致互相覆盖，是上次移动端按钮点不到的根因 */
  /* ---- 移动端字号统一放大（1rpx≈0.5px，原 18~22rpx 在手机上仅 9~11px 偏小） ---- */
  .boundless-st-n { font-size: 24rpx; }
  .boundless-side-col .boundless-bus-org { font-size: 38rpx; }
  .boundless-bus-model { font-size: 24rpx; }
  .boundless-tool-label { font-size: 26rpx; }
  .boundless-bus-stop { font-size: 24rpx; }
  .boundless-bus-state { font-size: 21rpx; }
  .boundless-bus-metro { font-size: 21rpx; height: 32rpx; }
  .boundless-metro-ico { width: 23rpx; height: 23rpx; }
  .boundless-bus-metro-more { font-size: 20rpx; }
  .boundless-bus-kmh { font-size: 36rpx; }
  .boundless-bus-unit { font-size: 21rpx; }
  .boundless-bus-time { font-size: 22rpx; }
  .boundless-bus-dir { font-size: 24rpx; }
  .boundless-bus-group-count { font-size: 24rpx; }
  .boundless-lh-k { font-size: 22rpx; }
  .boundless-lh-v { font-size: 29rpx; }
  .boundless-empty { font-size: 28rpx; }
  .boundless-org-no { font-size: 28rpx; }
  .boundless-org-name { font-size: 22rpx; }
  /* 标题栏操作区：刷新/导出/折叠 三键紧凑排列，与发车时刻面板移动端一致 */
  .boundless-panel-actions { gap: 6rpx; }
  .boundless-side-col .boundless-tool-badge { padding: 0 14rpx; height: 38rpx; }
  .boundless-side-col .boundless-tb-txt { font-size: 24rpx; }
}
/* 标题栏：单行锁定不换行。标题文字左置并吃掉剩余空间（flex:1），
   右侧胶囊按钮组固定宽度 flex-shrink:0，任何情况下都不被挤到下一行 */
.boundless-panel-header {
  flex-shrink: 0;
  display: flex;
  flex-flow: row nowrap;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 10rpx;
  overflow: hidden;
}
.boundless-panel-title {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 30rpx;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.96);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
}
/* 操作按钮区：胶囊按钮组固定宽度、右对齐，窄屏下也不换行 */
.boundless-panel-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8rpx;
  margin-left: auto;
  flex-flow: row nowrap;
}
.boundless-pli-companies {
  display: none;
}
.boundless-panel.boundless-collapsed .boundless-panel-header { margin-bottom: 0; }
/* 工具条：标题栏下方独立一行 —— 按钮组靠左、刷新状态靠右，等间距对齐 */
.boundless-panel.boundless-collapsed .boundless-panel-tools {
  margin-bottom: 0;
}
/* 刷新状态提示：小圆点 + 文案，固定宽度靠右（不再 flex:1 拉伸），自动刷新时圆点亮青绿 */
/* 折叠时隐藏刷新状态提示 */
.boundless-panel.boundless-collapsed .boundless-pt-hint {
  display: none;
}
.boundless-pt-hint.boundless-auto {
  color: rgba(103, 232, 249, 0.85);
}
.boundless-pt-hint.boundless-auto .boundless-pt-dot {
  background: #67e8f9;
  box-shadow: 0 0 10rpx rgba(103, 232, 249, 0.85);
}
.boundless-panel-folded-tip {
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
/* 折叠按钮：与刷新/导出同款胶囊（▾ 字形居中），与按钮组视觉统一 */
.boundless-collapse-btn {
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
.boundless-collapse-btn:hover {
  background: rgba(var(--boundless-ac-rgb), 0.3);
}
.boundless-collapse-btn.boundless-folded {
  transform: rotate(-90deg);
}
.boundless-panel-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
/* 面板内部工具行：刷新/导出胶囊按钮组从标题栏移入，独立一行靠右对齐，与标题栏按钮同规格 */
.boundless-panel-tools-row {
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
/* 刷新/导出徽章：合并为同一个金色玻璃胶囊（与 LinePlan 发车时刻面板 .plan-tools-row 同款），按钮之间用金色细线分隔 */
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
/* 徽章内图标/文字：与公司徽标文字同色金色，字距略微拉开，观感更精致 */
.boundless-tb-ico {
  font-size: 20rpx;
  line-height: 1;
  color: #fde68a;
}
.boundless-tb-ico.boundless-spin {
  animation: rp-spin 0.9s linear infinite;
}
.boundless-tb-txt {
  font-size: 20rpx;
  font-weight: 700;
  color: #fde68a;
  letter-spacing: 0.5rpx;
}
/* 公司徽标胶囊横条：面板内独立一行，单行不换行，超出时横向滚动（滚动条隐藏），胶囊不被压缩；
   内容未超宽时居中展示 */
.boundless-org-row {
  flex-shrink: 0;
  display: flex;
  flex-flow: row nowrap;
  align-items: center;
  justify-content: safe center;
  gap: 10rpx;
  margin-bottom: 10rpx;
  overflow-x: auto;
  white-space: nowrap;
  scrollbar-width: none;
}
.boundless-org-row::-webkit-scrollbar {
  display: none;
}
.boundless-org-row .boundless-org-tag {
  flex: 0 0 auto;
}
/* 整体胶囊外壳：营运公司徽标 + 刷新/导出 + 首末班合并为一张玻璃胶囊（统一背景/边框/圆角），
   上段为公司徽标与工具按钮，下段为首末班，两段以金色细线分隔，不再是各自悬浮的独立胶囊；
   叠加顶部高光 + 外部柔光阴影，增强玻璃质感的层次 */
.boundless-panel-cap {
  flex-shrink: 0;
  margin-bottom: 10rpx;
  border-radius: 20rpx;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.06);
  border: 1rpx solid rgba(251, 191, 36, 0.32);
  box-sizing: border-box;
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.09), 0 6rpx 18rpx rgba(0, 0, 0, 0.22),
    0 0 0 1rpx rgba(251, 191, 36, 0.05);
}
/* 上段：公司徽标 + 刷新/导出，本身不再带背景/边框，由外壳统一承载 */
.boundless-panel-top-row {
  flex-shrink: 0;
  display: flex;
  flex-flow: row nowrap;
  align-items: stretch;
  height: 40rpx;
  box-sizing: border-box;
}
/* 下段：首末班嵌入外壳底部，去掉自身圆角/底色/外边距，上方加金色细线分隔（分隔线加深，分段更清晰） */
.boundless-panel-cap .boundless-line-hours {
  margin-bottom: 0;
  border-radius: 0;
  background: transparent;
  border-top: 1rpx solid rgba(251, 191, 36, 0.4);
}
.boundless-panel-top-row .boundless-org-row {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  margin-bottom: 0;
  padding: 0 16rpx;
  gap: 0;
  /* 水平居中（内容超宽时 safe 回退为起始对齐，仍可横向滚动）；垂直方向与胶囊同高居中 */
  justify-content: safe center;
  align-items: center;
}
.boundless-panel-top-row .boundless-org-row .boundless-org-tag {
  height: auto;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: 0;
  transition: opacity 0.18s;
}
.boundless-panel-top-row .boundless-org-row .boundless-org-tag:hover {
  background: transparent;
  border-color: transparent;
  opacity: 0.8;
}
/* 胶囊内的集团分公司序号圆牌：缩小到与 40rpx 胶囊相称的尺寸，保住金色圆形徽标的识别度 */
.boundless-panel-top-row .boundless-org-row .boundless-org-no {
  width: 28rpx;
  height: 28rpx;
  margin-right: 8rpx;
  font-size: 19rpx;
  box-shadow: 0 2rpx 6rpx rgba(251, 191, 36, 0.45), inset 0 1rpx 0 rgba(255, 255, 255, 0.6);
}
.boundless-panel-top-row .boundless-org-row .boundless-org-tag + .boundless-org-tag {
  margin-left: 10rpx;
  padding-left: 10rpx;
  border-left: 1rpx solid rgba(251, 191, 36, 0.4);
}
.boundless-panel-top-row .boundless-panel-tools-row {
  flex: 0 0 auto;
  height: 100%;
  margin-left: 0;
  margin-bottom: 0;
  background: transparent;
  border: none;
  border-radius: 0;
}
/* 仅当左侧确有公司徽标行时才加分隔线，避免徽标缺失时胶囊左边出现多余竖线 */
.boundless-org-row + .boundless-panel-tools-row {
  border-left: 1rpx solid rgba(251, 191, 36, 0.4);
}
/* ── 空态卡片：与发车时刻面板 .plan-empty / .plan-empty.all 同规格，
   图标徽章 + 文案居中，铺满整卡（flex:1），毛玻璃卡壳 ── */
.boundless-plan-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  padding: 20rpx 0 16rpx;
}
.boundless-plan-empty.boundless-all {
  flex: 1 1 auto;
  min-height: 200rpx;
  margin: 4rpx 0 8rpx;
  border-radius: 24rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 1rpx solid rgba(255, 255, 255, 0.08);
}
.boundless-empty-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 84rpx;
  height: 84rpx;
  border-radius: 50%;
  background: rgba(var(--boundless-ac-rgb), 0.12);
  border: 2rpx solid rgba(var(--boundless-ac-rgb), 0.32);
}
.boundless-plan-empty.boundless-all .boundless-empty-badge {
  width: 104rpx;
  height: 104rpx;
}
.boundless-empty-icon {
  font-size: 40rpx;
  line-height: 1;
}
.boundless-plan-empty.boundless-all .boundless-empty-icon {
  font-size: 52rpx;
}
.boundless-empty-text {
  color: rgba(255, 255, 255, 0.55);
  font-size: 26rpx;
}
/* 发车时刻表：独立一张卡挂在车辆面板下方（与 .panel 同款玻璃卡壳与字号），
   卡壳在这里、标题行与列表在 LinePlan 里，高度超额时由列表自己滚 */
.boundless-plan-side {
  position: relative;
  flex: 0 1 auto;
  min-height: 0;
  /* 上下行两组同屏 + 动辄几十班，给到 46vh；再长由列表自己滚 */
  max-height: 46vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
  background: rgba(11, 16, 32, 0.72);
  backdrop-filter: blur(28px) saturate(160%);
  -webkit-backdrop-filter: blur(28px) saturate(160%);
  border: 2rpx solid rgba(255, 255, 255, 0.16);
  border-radius: 36rpx;
  padding: 28rpx;
  box-shadow: 0 16rpx 48rpx rgba(0, 0, 0, 0.4);
}
/* 车辆卡折起来时，把腾出的高度整块让给时刻卡（同列相邻兄弟，纯 CSS 就能接上） */
.boundless-panel.boundless-collapsed + .boundless-plan-side {
  max-height: 66vh;
}
/* 工具条按钮组：刷新 / 导出 两个同规格独立胶囊 —— PC 端等宽铺开（各占一半、等间距对齐），
   右侧留给刷新状态；窄屏下整行平分、状态隐藏 */
/* 单个工具按钮：统一高度 / 圆角 / 玻璃底，等宽（flex:1）撑满按钮组；点击有轻微缩放反馈 */
.boundless-refresh-btn.boundless-busy {
  opacity: 0.6;
}
.boundless-rp-ico.boundless-spin {
  animation: rp-spin 0.9s linear infinite;
}
@keyframes rp-spin {
  to {
    transform: rotate(360deg);
  }
}
/* 导出按钮：与刷新按钮完全同规格（不再内嵌 CopyPill 的嵌套壳，避免内层 flex 居中失效导致文字偏左）。
   图标与文字由 .tool-btn 的 justify-content: center 统一居中，规格与 .refresh-btn 一致 */
.boundless-export-btn.boundless-disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.boundless-bus-list {
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  /* 自己当滚动容器（与 LinePlan 的 .plan-body 同一套路）：
     overscroll-behavior: contain 防止滚到尽头后惯性带动外层地图页 */
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}
/* 窄屏（手机）：两卡已合并为一张工作台，高度由 .side-col 统一卡住，
   这里不再各自限高（旧规则会把合并后的卡压成半截） */
@media (max-width: 720px) {
  .boundless-panel.boundless-collapsed {
    max-height: none;
  }
}
/* 旧的 .bus-item 竖排规则（2026-11-30 版）已移除：与本轮「左身份 / 右车速」两列式卡片冲突，
   同选择器后者会覆盖新的 flex-direction:row，导致车速掉到下一行、卡片被撑高。 */

/* ── 实时车辆行·自定义悬浮提示（2026-12-04）──────────────────────────
   替代原生 title（浏览器系统绘制，CSS 无法改色），改为跟方向色联动的自绘提示框。
   fixed 定位（视口坐标，JS 已经用 getBoundingClientRect 量好），不跟随页面滚动条重排。
   配色复用全站「方向色」语言：上行青蓝 / 下行玫红 / 环线紫，与方向徽标、走向线同一套色。
   视觉复用 .bus-sheet 的深色玻璃底 + 方向色顶缘发光条 + 圆角面板风格。 */
.boundless-bus-tip {
  position: fixed;
  z-index: 70;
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
/* 方向色顶缘发光条，与 .bus-sheet.dir-0/1/loop::before 同源 */
.boundless-bus-tip::before {
  content: '';
  position: absolute;
  top: 0; left: 24rpx; right: 24rpx;
  height: 4rpx;
  border-radius: 0 0 12rpx 12rpx;
  pointer-events: none;
}
.boundless-bus-tip.boundless-d0::before { background: linear-gradient(90deg, rgba(34, 211, 238, 0.1), rgba(34, 211, 238, 0.9) 30%, rgba(6, 182, 212, 0.9) 70%, rgba(34, 211, 238, 0.1)); box-shadow: 0 0 12rpx rgba(34, 211, 238, 0.4); }
.boundless-bus-tip.boundless-d1::before { background: linear-gradient(90deg, rgba(251, 113, 133, 0.1), rgba(251, 113, 133, 0.9) 30%, rgba(244, 63, 94, 0.9) 70%, rgba(251, 113, 133, 0.1)); box-shadow: 0 0 12rpx rgba(251, 113, 133, 0.4); }
.boundless-bus-tip.boundless-loop::before { background: linear-gradient(90deg, rgba(167, 139, 250, 0.1), rgba(167, 139, 250, 0.9) 30%, rgba(139, 92, 246, 0.9) 70%, rgba(167, 139, 250, 0.1)); box-shadow: 0 0 12rpx rgba(167, 139, 250, 0.4); }
.boundless-bus-tip.boundless-d0 { border-color: rgba(34,211,238,0.35); }
.boundless-bus-tip.boundless-d1 { border-color: rgba(251,113,133,0.35); }
.boundless-bus-tip.boundless-loop { border-color: rgba(167,139,250,0.35); }
.boundless-bt-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding-bottom: 10rpx;
  margin-bottom: 10rpx;
  border-bottom: 1rpx solid rgba(255, 255, 255, 0.08);
}
.boundless-bt-dir {
  flex: 0 0 auto;
  font-size: 20rpx;
  font-weight: 700;
  padding: 2rpx 12rpx;
  border-radius: 999rpx;
}
.boundless-bus-tip.boundless-d0 .boundless-bt-dir { color: #0E7490; background: rgba(34,211,238,0.9); }
.boundless-bus-tip.boundless-d1 .boundless-bt-dir { color: #BE185D; background: rgba(251,113,133,0.9); }
.boundless-bus-tip.boundless-loop .boundless-bt-dir { color: #6D28D9; background: rgba(167,139,250,0.9); }
.boundless-bt-no {
  flex: 0 0 auto;
  font-size: 24rpx;
  font-weight: 800;
  color: #fff;
}
.boundless-bt-org {
  flex: 1;
  min-width: 0;
  text-align: right;
  font-size: 19rpx;
  color: rgba(255, 255, 255, 0.5);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-bt-row {
  display: flex;
  align-items: baseline;
  gap: 10rpx;
  padding: 4rpx 0;
  font-size: 21rpx;
}
.boundless-bt-k {
  flex: 0 0 auto;
  width: 110rpx;
  color: rgba(255, 255, 255, 0.4);
}
.boundless-bt-v {
  flex: 1;
  min-width: 0;
  color: rgba(255, 255, 255, 0.86);
}
.boundless-bt-coord {
  font-variant-numeric: tabular-nums;
  font-size: 19rpx;
}
/* 发车时刻表行·悬停提示：与 .bus-tip 同构，复用 .bus-sheet 的深色玻璃底 + 方向色顶缘 + 圆角面板风格。
   渲染在 .side-col 外避免被 overflow:hidden 困住。 */
.boundless-plan-tip {
  position: fixed;
  z-index: 70;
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
.boundless-plan-tip::before {
  content: '';
  position: absolute;
  top: 0; left: 24rpx; right: 24rpx;
  height: 4rpx;
  border-radius: 0 0 12rpx 12rpx;
  pointer-events: none;
}
.boundless-plan-tip.boundless-d0::before { background: linear-gradient(90deg, rgba(34, 211, 238, 0.1), rgba(34, 211, 238, 0.9) 30%, rgba(6, 182, 212, 0.9) 70%, rgba(34, 211, 238, 0.1)); box-shadow: 0 0 12rpx rgba(34, 211, 238, 0.4); }
.boundless-plan-tip.boundless-d1::before { background: linear-gradient(90deg, rgba(251, 113, 133, 0.1), rgba(251, 113, 133, 0.9) 30%, rgba(244, 63, 94, 0.9) 70%, rgba(251, 113, 133, 0.1)); box-shadow: 0 0 12rpx rgba(251, 113, 133, 0.4); }
.boundless-plan-tip.boundless-loop::before { background: linear-gradient(90deg, rgba(167, 139, 250, 0.1), rgba(167, 139, 250, 0.9) 30%, rgba(139, 92, 246, 0.9) 70%, rgba(167, 139, 250, 0.1)); box-shadow: 0 0 12rpx rgba(167, 139, 250, 0.4); }
.boundless-plan-tip.boundless-d0 { border-color: rgba(34,211,238,0.35); }
.boundless-plan-tip.boundless-d1 { border-color: rgba(251,113,133,0.35); }
.boundless-plan-tip.boundless-loop { border-color: rgba(167,139,250,0.35); }
.boundless-pt-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding-bottom: 10rpx;
  margin-bottom: 10rpx;
  border-bottom: 1rpx solid rgba(255, 255, 255, 0.08);
}
.boundless-pt-dir {
  flex: 0 0 auto;
  font-size: 20rpx;
  font-weight: 700;
  padding: 2rpx 12rpx;
  border-radius: 999rpx;
}
.boundless-plan-tip.boundless-d0 .boundless-pt-dir { color: #0E7490; background: rgba(34,211,238,0.9); }
.boundless-plan-tip.boundless-d1 .boundless-pt-dir { color: #BE185D; background: rgba(251,113,133,0.9); }
.boundless-plan-tip.boundless-loop .boundless-pt-dir { color: #6D28D9; background: rgba(167,139,250,0.9); }
.boundless-pt-no {
  flex: 0 0 auto;
  font-size: 24rpx;
  font-weight: 800;
  color: #fff;
}
.boundless-pt-org {
  flex: 1;
  min-width: 0;
  text-align: right;
  font-size: 19rpx;
  color: rgba(255, 255, 255, 0.5);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-pt-row {
  display: flex;
  align-items: baseline;
  gap: 10rpx;
  padding: 4rpx 0;
  font-size: 21rpx;
}
.boundless-pt-k {
  flex: 0 0 auto;
  width: 110rpx;
  color: rgba(255, 255, 255, 0.4);
}
.boundless-pt-v {
  flex: 1;
  min-width: 0;
  color: rgba(255, 255, 255, 0.86);
}
.boundless-pt-coord {
  font-variant-numeric: tabular-nums;
  font-size: 19rpx;
}
.boundless-line-hours {
  flex-shrink: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  margin-bottom: 12rpx;
  border-radius: 12rpx;
  background: rgba(255, 255, 255, 0.03);
  overflow: hidden;
}
.boundless-lh-item {
  min-width: 0;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 10rpx;
  padding: 12rpx 10rpx;
}
.boundless-lh-item + .boundless-lh-item { border-left: 1rpx solid rgba(255, 255, 255, 0.06); }
.boundless-lh-k { font-size: 18rpx; font-weight: 500; color: rgba(255, 255, 255, 0.42); }
.boundless-lh-v {
  font-size: 26rpx;
  font-weight: 700;
  line-height: 1;
  color: rgba(255, 255, 255, 0.88);
  font-variant-numeric: tabular-nums;
}
.boundless-lh-item.boundless-open .boundless-lh-v { color: #86efac; }
.boundless-lh-item.boundless-close .boundless-lh-v { color: #fcd34d; }
/* 分组方向色变量：驱动卡片左侧方向色竖条，与方向徽标同色 */
.boundless-bus-group.boundless-d0 { --boundless-dir-rgb: 34, 211, 238; }
.boundless-bus-group.boundless-d1 { --boundless-dir-rgb: 251, 113, 133; }
.boundless-bus-group.boundless-loop { --boundless-dir-rgb: 167, 139, 250; }
/* 车辆卡片：低噪声信息卡，左侧方向色描边保留辨识 */
.boundless-bus-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 14rpx 14rpx 14rpx 16rpx;
  margin-top: 10rpx;
  border-radius: 16rpx;
  background: rgba(255, 255, 255, 0.035);
  border: 1rpx solid rgba(255, 255, 255, 0.06);
  border-left: 4rpx solid rgba(var(--boundless-dir-rgb, 34, 211, 238), 0.72);
  box-sizing: border-box;
  cursor: pointer;
  transition: background 0.18s, border-color 0.18s;
}
.boundless-bus-item:hover {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.1);
  border-left-color: rgba(var(--boundless-dir-rgb, 34, 211, 238), 0.95);
}
.boundless-bus-left {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}
.boundless-bus-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4rpx;
  min-width: 0;
}
.boundless-bus-org {
  min-width: 0;
  font-size: 32rpx;
  line-height: 1.15;
  font-weight: 800;
  color: #f4fdff;
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.boundless-bus-model {
  max-width: 100%;
  font-size: 20rpx;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.5);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.boundless-bus-loc {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
}
.boundless-bus-state {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  padding: 2rpx 8rpx;
  border-radius: 999rpx;
  font-size: 18rpx;
  line-height: 1.4;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.72);
}
.boundless-bus-state::before {
  content: '';
  width: 8rpx;
  height: 8rpx;
  border-radius: 50%;
  background: currentColor;
  flex: 0 0 auto;
}
.boundless-bus-state.boundless-arrived { color: #6ee7b7; background: rgba(16, 185, 129, 0.16); border-color: rgba(16, 185, 129, 0.35); }
/* 已离站：车辆明显离开上一站（>500m），但 GPS 速度尚未恢复，区别于「停靠」*/
.boundless-bus-state.boundless-departed { color: #fb923c; background: rgba(249, 115, 22, 0.15); border-color: rgba(249, 115, 22, 0.35); }
.boundless-bus-state.boundless-moving { color: #67e8f9; background: rgba(6, 182, 212, 0.16); border-color: rgba(6, 182, 212, 0.35); }
.boundless-bus-state.boundless-stopped { color: #fcd34d; background: rgba(245, 158, 11, 0.14); border-color: rgba(245, 158, 11, 0.35); }
/* 站点名 + 临近地铁：同一行文本次序，剩余宽度自适应省略 */
.boundless-bus-place {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6rpx;
}
.boundless-bus-stop {
  flex: 0 1 auto;
  min-width: 0;
  font-size: 21rpx;
  color: rgba(255, 255, 255, 0.68);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 地铁徽标：专用地铁图标（mask 着色当前线路色）+ 线路号 */
.boundless-bus-metro {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4rpx;
  height: 30rpx;
  padding: 0 8rpx 0 6rpx;
  border-radius: 9rpx;
  box-sizing: border-box;
  font-size: 18rpx;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.2rpx;
  color: #cbd5e1;
  background: rgba(148, 163, 184, 0.14);
  border: 1rpx solid rgba(148, 163, 184, 0.32);
  white-space: nowrap;
}
.boundless-metro-ico {
  flex: 0 0 auto;
  width: 22rpx;
  height: 22rpx;
  background-color: currentColor;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23000' d='M18 11V6c0-1.11-.89-2-2-2H8c-1.11 0-2 .89-2 2v5c0 1.1.9 2 2 2h1v2H4v2h16v-2h-5v-2h1c1.1 0 2-.9 2-2M8 6h8v4H8V6m1 9c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1m6 0c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z'/%3E%3C/svg%3E") center / contain no-repeat;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23000' d='M18 11V6c0-1.11-.89-2-2-2H8c-1.11 0-2 .89-2 2v5c0 1.1.9 2 2 2h1v2H4v2h16v-2h-5v-2h1c1.1 0 2-.9 2-2M8 6h8v4H8V6m1 9c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1m6 0c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z'/%3E%3C/svg%3E") center / contain no-repeat;
}
.boundless-metro-no {
  line-height: 1;
}
.boundless-bus-metro-more {
  flex: 0 0 auto;
  font-size: 17rpx;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.48);
}
.boundless-bus-right {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  gap: 6rpx;
  min-width: 96rpx;
}
/* 车速胶囊：按速度档着色（GPS 车速 + km/h 单位），卡片右列主数据 */
.boundless-bus-speed {
  display: inline-flex;
  align-items: baseline;
  gap: 4rpx;
  padding: 6rpx 10rpx;
  border-radius: 10rpx;
  background: rgba(103, 232, 249, 0.1);
  color: #67e8f9;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.boundless-bus-kmh { font-size: 30rpx; line-height: 1; font-weight: 800; }
.boundless-bus-unit { font-size: 17rpx; font-weight: 600; color: inherit; opacity: 0.72; }
.boundless-bus-time {
  font-size: 18rpx;
  color: rgba(255, 255, 255, 0.4);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
/* 站点详情窗内「所在站点」：站名可换行，地铁徽标紧跟其后 */
.boundless-sg-stop-rich {
  flex-wrap: wrap;
  align-items: center;
  row-gap: 6rpx;
  white-space: normal;
}
.boundless-sg-stop-name {
  min-width: 0;
  word-break: break-all;
}
/* 走向尚未贴路（计算中/失败）的提示，避免把站间直连当成真实走向 */
.boundless-view-alert {
  align-self: flex-start;
  font-size: 17rpx;
  line-height: 1.3;
  color: rgba(251, 191, 36, 0.85);
  padding: 3rpx 12rpx;
  border-radius: 14rpx;
  background: rgba(251, 191, 36, 0.08);
  margin-top: 2rpx;
}
/* 车辆列表项的方向徽标（上行 / 下行，宽度随文字自适应） */
.boundless-bus-dir {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38rpx;
  padding: 0 12rpx;
  border-radius: 14rpx;
  font-size: 22rpx;
  font-weight: 800;
  letter-spacing: 0.3rpx;
  margin-left: 12rpx;
  vertical-align: middle;
}
.boundless-bus-dir.boundless-d0 {
  color: #67e8f9;
  background: rgba(6, 182, 212, 0.18);
  border: 2rpx solid rgba(34, 211, 238, 0.45);
}
.boundless-bus-dir.boundless-d1 {
  color: #fda4af;
  background: rgba(225, 29, 72, 0.18);
  border: 2rpx solid rgba(251, 113, 133, 0.45);
}
.boundless-bus-dir.boundless-loop {
  color: #ddd6fe;
  background: rgba(139, 92, 246, 0.18);
  border: 2rpx solid rgba(167, 139, 250, 0.45);
}
/* 车辆分组头：方向徽标 + 辆数（参考发车时刻的分组方式，行内不再重复方向） */
.boundless-bus-group-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 12rpx 0 4rpx;
}
.boundless-bus-group-head .boundless-bus-dir { margin-left: 0; }
.boundless-bus-group-count {
  flex: 0 0 auto;
  font-size: 20rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.46);
  white-space: nowrap;
}
.boundless-bus-group-rule {
  flex: 1;
  min-width: 16rpx;
  height: 1rpx;
  background: linear-gradient(90deg, rgba(var(--boundless-dir-rgb, 34, 211, 238), 0.45), rgba(255, 255, 255, 0));
}
/* 车辆详情窗：可拖动浮窗（默认居中贴底；拖动过后改用 left/top 绝对定位） */
.boundless-bus-sheet {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  /* 与所有贴底面板统一让位底部快捷栏；拖动过后走 sheetPos 绝对定位不受影响 */
  bottom: calc(72rpx + var(--boundless-whbis-bar-h, 88rpx));
  width: 880rpx;
  max-width: calc(100vw - 20rpx);
  z-index: 30;
  background: rgba(11, 16, 32, 0.86);
  backdrop-filter: blur(30px) saturate(180%);
  -webkit-backdrop-filter: blur(30px) saturate(180%);
  border: 2rpx solid rgba(255, 255, 255, 0.16);
  border-radius: 36rpx;
  padding: 0 24rpx 24rpx;
  box-sizing: border-box;
  box-shadow: 0 24rpx 64rpx rgba(0, 0, 0, 0.5), inset 0 1rpx 0 rgba(255, 255, 255, 0.18);
  /* 位置由 JS 直接给 left/top：不能加 transition，否则拖动跟手有延迟 */
  overflow: hidden;
}

/* ── 底部暗花纹理（2026-12-04）────────────────────────────────────────
   所有悬浮面板（含导航/控制卡）统一加一层 45° 细斜纹，极低透明度走主题色
   rgba(var(--boundless-ac-rgb))，不写死颜色，跟随用户切换主题色；用 mask-image 做
   「底部实、向上渐隐」，不侵入文字可读区；pointer-events:none 不挡点击；
   z-index:0 贴在面板自身背景之上、内容之下（面板内容默认层叠顺序已足够高）。
   伪元素自带与父级一致的底部圆角，不依赖父级 overflow:hidden（.panel/.ctrl
   原本就没设，.dc-panel 明确注释过不能设——避免为了花纹改动这些既有行为）。
   不补 position:relative——四个选择器本身已是 absolute/fixed/relative，
   足够作为 ::after 的定位上下文，强行统一成 relative 会破坏 .ctrl(absolute)
   / .bus-sheet(fixed) 原有的定位方式。 */
.boundless-panel::after, .boundless-plan-side::after, .boundless-bus-sheet::after {
  content: '';
  position: absolute;
  left: 0; right: 0; bottom: 0;
  height: 45%;
  z-index: -1;
  pointer-events: none;
  background: repeating-linear-gradient(45deg,
    rgba(var(--boundless-ac-rgb), 0.05) 0px, rgba(var(--boundless-ac-rgb), 0.05) 1px,
    transparent 1px, transparent 9px);
  mask-image: linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0));
  -webkit-mask-image: linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0));
}
.boundless-panel::after, .boundless-plan-side::after, .boundless-bus-sheet::after { border-radius: 0 0 36rpx 36rpx; }
/* .ctrl 内容比上面三个密实得多（没有大片留白），纹理矮一档（22%），避免叠在按钮文字上 */
.boundless-ctrl::after {
  content: '';
  position: absolute;
  left: 0; right: 0; bottom: 0;
  height: 22%;
  z-index: -1;
  pointer-events: none;
  background: repeating-linear-gradient(45deg,
    rgba(var(--boundless-ac-rgb), 0.05) 0px, rgba(var(--boundless-ac-rgb), 0.05) 1px,
    transparent 1px, transparent 9px);
  mask-image: linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0));
  -webkit-mask-image: linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0));
  border-radius: 0 0 22rpx 22rpx;
}
/* 顶缘方向光线：方向色渐变细线贴窗顶，与走向图配色同源（上行青 / 下行玫红 / 环线紫）。
   站点窗（stop-sheet）不挂方向类，::before 不渲染 */
.boundless-bus-sheet.boundless-dir-0::before,
.boundless-bus-sheet.boundless-dir-1::before,
.boundless-bus-sheet.boundless-dir-loop::before {
  content: '';
  position: absolute;
  top: 0;
  left: 24rpx;
  right: 24rpx;
  height: 4rpx;
  border-radius: 0 0 12rpx 12rpx;
  pointer-events: none;
}
.boundless-bus-sheet.boundless-dir-0::before { background: linear-gradient(90deg, rgba(34, 211, 238, 0.1), rgba(34, 211, 238, 0.9) 30%, rgba(6, 182, 212, 0.9) 70%, rgba(34, 211, 238, 0.1)); box-shadow: 0 0 12rpx rgba(34, 211, 238, 0.4); }
.boundless-bus-sheet.boundless-dir-1::before { background: linear-gradient(90deg, rgba(251, 113, 133, 0.1), rgba(251, 113, 133, 0.9) 30%, rgba(244, 63, 94, 0.9) 70%, rgba(251, 113, 133, 0.1)); box-shadow: 0 0 12rpx rgba(251, 113, 133, 0.4); }
.boundless-bus-sheet.boundless-dir-loop::before { background: linear-gradient(90deg, rgba(167, 139, 250, 0.1), rgba(167, 139, 250, 0.9) 30%, rgba(139, 92, 246, 0.9) 70%, rgba(167, 139, 250, 0.1)); box-shadow: 0 0 12rpx rgba(167, 139, 250, 0.4); }
/* 标题栏就是拖动手柄：按住任意空白处即可移动窗口 */
.boundless-sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8rpx;
  padding: 22rpx 0 18rpx;
  margin-bottom: 4rpx;
  border-bottom: 2rpx solid rgba(255, 255, 255, 0.1);
  cursor: move;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
}
/* 拖动中：提升阴影，视觉上"拿起来了" */
.boundless-bus-sheet.boundless-dragging {
  box-shadow: 0 32rpx 84rpx rgba(0, 0, 0, 0.62), 0 0 0 2rpx rgba(103, 232, 249, 0.35);
}
/* 已固定：标题栏不可拖，边框变成紫色提示"锁定中" */
.boundless-bus-sheet.boundless-pinned {
  border-color: rgba(var(--boundless-ac-rgb), 0.55);
}
.boundless-bus-sheet.boundless-pinned .boundless-sheet-head {
  cursor: default;
}
/* ── 车辆详情窗 / 实时悬浮提示 / 发车时刻悬停提示：统一深色玻璃面板 + 方向色顶缘 ── */
.boundless-bus-sheet,
.boundless-bus-tip,
.boundless-plan-tip {
  background: rgba(11, 16, 32, 0.86);
  backdrop-filter: blur(30px) saturate(180%);
  -webkit-backdrop-filter: blur(30px) saturate(180%);
  border: 2rpx solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 24rpx 64rpx rgba(0, 0, 0, 0.5), inset 0 1rpx 0 rgba(255, 255, 255, 0.18);
}
.boundless-bus-sheet::before,
.boundless-bus-tip::before,
.boundless-plan-tip::before {
  content: '';
  position: absolute;
  top: 0;
  left: 24rpx;
  right: 24rpx;
  height: 4rpx;
  border-radius: 0 0 12rpx 12rpx;
  pointer-events: none;
}
.boundless-bus-sheet.boundless-dir-0::before,
.boundless-bus-tip.boundless-d0::before,
.boundless-plan-tip.boundless-d0::before { background: linear-gradient(90deg, rgba(34, 211, 238, 0.1), rgba(34, 211, 238, 0.9) 30%, rgba(6, 182, 212, 0.9) 70%, rgba(34, 211, 238, 0.1)); box-shadow: 0 0 12rpx rgba(34, 211, 238, 0.4); }
.boundless-bus-sheet.boundless-dir-1::before,
.boundless-bus-tip.boundless-d1::before,
.boundless-plan-tip.boundless-d1::before { background: linear-gradient(90deg, rgba(251, 113, 133, 0.1), rgba(251, 113, 133, 0.9) 30%, rgba(244, 63, 94, 0.9) 70%, rgba(251, 113, 133, 0.1)); box-shadow: 0 0 12rpx rgba(251, 113, 133, 0.4); }
.boundless-bus-sheet.boundless-dir-loop::before,
.boundless-bus-tip.boundless-loop::before,
.boundless-plan-tip.boundless-loop::before { background: linear-gradient(90deg, rgba(167, 139, 250, 0.1), rgba(167, 139, 250, 0.9) 30%, rgba(139, 92, 246, 0.9) 70%, rgba(167, 139, 250, 0.1)); box-shadow: 0 0 12rpx rgba(167, 139, 250, 0.4); }
.boundless-sheet-title {
  display: flex;
  align-items: center;
  gap: 14rpx;
  flex: 1;
  min-width: 0;
}
/* 拖动把柄：一个竖排点阵，暗示"这里可以拖" */
.boundless-sheet-grip {
  font-size: 24rpx;
  line-height: 1;
  letter-spacing: -2rpx;
  color: rgba(255, 255, 255, 0.3);
}
.boundless-sheet-actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
}
.boundless-sheet-pin,
.boundless-sheet-close {
  width: 72rpx;
  height: 72rpx;
  line-height: 72rpx;
  text-align: center;
  border-radius: 50%;
  font-size: 28rpx;
  color: rgba(255, 255, 255, 0.66);
  background: rgba(255, 255, 255, 0.08);
  border: 2rpx solid transparent;
  cursor: pointer;
}
.boundless-sheet-pin:active,
.boundless-sheet-close:active {
  transform: scale(0.92);
}
.boundless-sheet-pin.boundless-on {
  color: var(--boundless-ac-text);
  background: rgba(var(--boundless-ac-rgb), 0.3);
  border-color: rgba(var(--boundless-ac-rgb), 0.65);
}
/* 站点详情窗：换乘线路改两列卡片网格，10 条左右一屏可见，超出才滚动 */
.boundless-st-list {
  margin-top: 16rpx;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12rpx;
  align-content: start;
  max-height: 540rpx;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 2rpx 8rpx 6rpx 2rpx;
}
.boundless-st-list::-webkit-scrollbar {
  width: 6rpx;
}
.boundless-st-list::-webkit-scrollbar-thumb {
  border-radius: 18rpx;
  background: linear-gradient(180deg, rgba(var(--boundless-ac-rgb), 0.6), rgba(139, 92, 246, 0.5));
}
/* 换乘卡：带内高光的玻璃质感 + 细亮边，整张卡有"抬起来"的层次。
   左侧一条色带随方向色，hover/当前态点亮，静止时低调不抢戏。 */
.boundless-st-chip {
  position: relative;
  min-width: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 14rpx 14rpx 16rpx 18rpx;
  border: 2rpx solid rgba(255, 255, 255, 0.1);
  border-radius: 30rpx;
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.075), rgba(255, 255, 255, 0.025));
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.08), 0 6rpx 18rpx rgba(0, 0, 0, 0.18);
  cursor: pointer;
  overflow: hidden;
  transition: background 0.22s, border-color 0.22s, box-shadow 0.22s, transform 0.15s;
}
/* 左侧方向色带 */
.boundless-st-chip::before {
  content: '';
  position: absolute;
  left: 0;
  top: 16rpx;
  bottom: 16rpx;
  width: 5rpx;
  border-radius: 0 12rpx 12rpx 0;
  background: linear-gradient(180deg, rgba(var(--boundless-ac-rgb), 0.9), rgba(139, 92, 246, 0.7));
  opacity: 0.45;
  transition: opacity 0.22s;
}
.boundless-st-chip:hover {
  background: linear-gradient(145deg, rgba(var(--boundless-ac-rgb), 0.18), rgba(var(--boundless-ac-rgb), 0.06));
  border-color: rgba(var(--boundless-ac-rgb), 0.55);
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.14), 0 10rpx 26rpx rgba(var(--boundless-ac-rgb), 0.18);
  transform: translateY(-3rpx);
}
.boundless-st-chip:hover::before {
  opacity: 1;
}
.boundless-st-chip:active {
  opacity: 0.82;
  transform: translateY(0) scale(0.985);
}
/* 当前线路：琥珀色温 + 暖光晕 + 左侧亮色带，从换乘清单里一眼挑出 */
.boundless-st-chip.boundless-cur {
  border-color: rgba(252, 211, 77, 0.62);
  background: linear-gradient(145deg, rgba(252, 211, 77, 0.2), rgba(251, 191, 36, 0.07));
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.18), 0 8rpx 26rpx rgba(251, 191, 36, 0.25),
    0 0 0 1rpx rgba(252, 211, 77, 0.12);
}
.boundless-st-chip.boundless-cur::before {
  background: linear-gradient(180deg, #fde68a, #f59e0b);
  opacity: 1;
  width: 6rpx;
}
.boundless-st-chip.boundless-cur:hover {
  background: linear-gradient(145deg, rgba(252, 211, 77, 0.28), rgba(251, 191, 36, 0.1));
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.2), 0 12rpx 30rpx rgba(251, 191, 36, 0.32);
}
.boundless-st-top {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
}
/* 线路号徽章：立体公交站牌质感（顶部高光 + 底部阴影），等宽数字；
   当前线路换成琥珀金牌 */
.boundless-st-no {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 2rpx 14rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: center;
  white-space: nowrap;
  border-radius: 22rpx;
  background: linear-gradient(160deg, rgba(var(--boundless-ac-rgb), 0.96), rgba(var(--boundless-ac-rgb), 0.72));
  color: #ffffff;
  font-size: 26rpx;
  font-weight: 800;
  line-height: 40rpx;
  letter-spacing: 0.5rpx;
  font-variant-numeric: tabular-nums;
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.32), 0 4rpx 10rpx rgba(var(--boundless-ac-rgb), 0.3);
  text-shadow: 0 1rpx 2rpx rgba(0, 0, 0, 0.25);
}
.boundless-st-chip.boundless-cur .boundless-st-no {
  background: linear-gradient(160deg, #fde68a, #f59e0b);
  color: #3a2703;
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.6), 0 4rpx 12rpx rgba(245, 158, 11, 0.45);
  text-shadow: none;
}
/* 换乘卡里线路号后方的所属公司徽标：统一走 .org-tag（金色圆圈+公司名），
  非集团线加 .foreign（白边+logo）。全名在 title 里 */
/* 第二行：乘客最关心的「开往哪」——单独成标签 + 高亮目的地，字号加大提亮；
   超长终点站名以省略号截断，保证两列卡片网格等高整齐 */
.boundless-st-end {
  min-width: 0;
  width: 100%;
  display: flex;
  align-items: baseline;
  gap: 6rpx;
}
.boundless-st-to {
  flex: 0 0 auto;
  font-size: 18rpx;
  line-height: 26rpx;
  color: rgba(255, 255, 255, 0.45);
}
.boundless-st-dest {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 22rpx;
  line-height: 30rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.92);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-st-chip.boundless-cur .boundless-st-dest {
  color: #fde68a;
}
/* "当前"胶囊：琥珀实心小标，和线路金牌呼应 */
.boundless-st-cur {
  flex: 0 0 auto;
  margin-left: auto;
  font-size: 18rpx;
  line-height: 1;
  color: #3a2703;
  font-weight: 800;
  letter-spacing: 1rpx;
  padding: 6rpx 12rpx;
  border-radius: 999rpx;
  background: linear-gradient(135deg, #fde68a, #f59e0b);
  box-shadow: 0 3rpx 8rpx rgba(245, 158, 11, 0.35);
}
/* 切换箭头：圆形幽灵按钮，hover 时点亮成方向色 */
.boundless-st-go {
  flex: 0 0 auto;
  margin-left: auto;
  width: 40rpx;
  height: 40rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-size: 24rpx;
  line-height: 1;
  color: rgba(255, 255, 255, 0.38);
  background: rgba(255, 255, 255, 0.06);
  border: 2rpx solid rgba(255, 255, 255, 0.1);
  transition: color 0.2s, background 0.2s, border-color 0.2s, transform 0.2s;
}
.boundless-st-chip:hover .boundless-st-go {
  color: #ffffff;
  background: rgba(var(--boundless-ac-rgb), 0.85);
  border-color: rgba(var(--boundless-ac-rgb), 0.9);
  transform: translate(2rpx, -2rpx);
}
.boundless-st-none {
  grid-column: 1 / -1;
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.5);
  padding: 20rpx 8rpx;
  text-align: center;
  border-radius: 26rpx;
  background: rgba(255, 255, 255, 0.03);
  border: 2rpx dashed rgba(255, 255, 255, 0.1);
}
.boundless-sheet-line {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 36rpx;
  font-weight: 800;
  color: #fff;
  white-space: nowrap;
  letter-spacing: 0.5rpx;
  text-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.3);
}
.boundless-sheet-dir {
  flex: 0 0 auto;
  font-size: 20rpx;
  font-weight: 800;
  letter-spacing: 1rpx;
  border-radius: 999rpx;
  padding: 6rpx 22rpx;
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.25);
}
.boundless-sheet-dir.boundless-d0 {
  color: #ecfeff;
  background: linear-gradient(135deg, rgba(6, 182, 212, 0.4), rgba(34, 211, 238, 0.24));
  border: 2rpx solid rgba(34, 211, 238, 0.65);
  box-shadow: 0 4rpx 12rpx rgba(6, 182, 212, 0.28), inset 0 1rpx 0 rgba(255, 255, 255, 0.25);
}
.boundless-sheet-dir.boundless-d1 {
  color: #fff1f2;
  background: linear-gradient(135deg, rgba(225, 29, 72, 0.4), rgba(251, 113, 133, 0.24));
  border: 2rpx solid rgba(251, 113, 133, 0.65);
  box-shadow: 0 4rpx 12rpx rgba(225, 29, 72, 0.28), inset 0 1rpx 0 rgba(255, 255, 255, 0.25);
}
.boundless-sheet-dir.boundless-loop {
  color: #f5f3ff;
  background: linear-gradient(135deg, rgba(139, 92, 246, 0.4), rgba(167, 139, 250, 0.24));
  border: 2rpx solid rgba(167, 139, 250, 0.65);
  box-shadow: 0 4rpx 12rpx rgba(139, 92, 246, 0.28), inset 0 1rpx 0 rgba(255, 255, 255, 0.25);
}
/* 元数据行：左侧线路归属胶囊 + 右侧换乘条数胶囊，分列两端、各自成标 */
/* 站点详情窗的元信息行：左标签 + 右值，与车辆窗旧版同构 */
.boundless-sheet-sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  min-width: 0;
  padding: 14rpx 0;
  border-bottom: 2rpx solid rgba(255, 255, 255, 0.06);
}
.boundless-ss-tag {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 20rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.6);
  white-space: nowrap;
  padding: 6rpx 16rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.06);
  border: 2rpx solid rgba(255, 255, 255, 0.08);
}
.boundless-ss-org {
  flex: 0 0 auto;
  text-align: right;
  font-size: 20rpx;
  font-weight: 700;
  color: var(--boundless-ac-text, #a5f3fc);
  white-space: nowrap;
  padding: 6rpx 16rpx;
  border-radius: 999rpx;
  background: rgba(var(--boundless-ac-rgb), 0.14);
  border: 2rpx solid rgba(var(--boundless-ac-rgb), 0.32);
}
/* —— 车辆窗身份网格 / 遥测主带样式见下方 sheet-route ~ sheet-grid 区块 —— */

/* 当前走向：连线行程条（起绿点 — 虚线 — 终琥珀点），替代干巴巴的箭头 */
/* 重新设计（2026-11-30）：走向信息从「一行文字夹箭头」改为「两端站名 + 中间连接线」的
   路线卡片结构——起终点各自带小标签（起点站/终点站）+ 大号站名，参照身份网格的
   「标签上/值下」层次感；中间一条方向色渐变连接线 + 车辆图标，代替单薄的 → 箭头。
   信息内容不变（仍只是起点站名 + 终点站名），纯视觉结构升级。 */
.boundless-sheet-route {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 20rpx 0 16rpx;
  border-bottom: 1rpx solid rgba(255, 255, 255, 0.06);
}
/* 两端站名区块：起点左对齐、终点右对齐，各占一半弹性空间 */
.boundless-sr-end-block {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}
.boundless-sr-end-end {
  align-items: flex-end;
  text-align: right;
}
.boundless-sr-k {
  font-size: 18rpx;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.4);
  letter-spacing: 0.5rpx;
}
.boundless-sr-v-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
}
.boundless-sr-end-end .boundless-sr-v-row {
  flex-direction: row-reverse;
}
.boundless-sr-v {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 26rpx;
  font-weight: 800;
  color: #ffffff;
  letter-spacing: 0.3rpx;
}
/* 起讫站圆点：起绿 / 终琥珀，比徽标更轻量 */
.boundless-sr-dot {
  flex: 0 0 auto;
  width: 14rpx;
  height: 14rpx;
  border-radius: 50%;
}
.boundless-sr-start { background: #22c55e; box-shadow: 0 0 0 4rpx rgba(34, 197, 94, 0.28); }
.boundless-sr-end { background: #f59e0b; box-shadow: 0 0 0 4rpx rgba(245, 158, 11, 0.28); }
/* 中间连接线：方向色渐变条 + 居中的车辆图标，视觉上串起两端站名，取代原来单薄的箭头 */
.boundless-sr-link {
  flex: 0 0 auto;
  width: 64rpx;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}
.boundless-sr-link-line {
  position: absolute;
  left: 0;
  right: 0;
  height: 3rpx;
  border-radius: 3rpx;
  background: linear-gradient(90deg, rgba(34, 211, 238, 0.15), rgba(34, 211, 238, 0.85), rgba(34, 211, 238, 0.15));
}
.boundless-dir-1 .boundless-sr-link-line { background: linear-gradient(90deg, rgba(251, 113, 133, 0.15), rgba(251, 113, 133, 0.85), rgba(251, 113, 133, 0.15)); }
.boundless-dir-loop .boundless-sr-link-line { background: linear-gradient(90deg, rgba(167, 139, 250, 0.15), rgba(167, 139, 250, 0.85), rgba(167, 139, 250, 0.15)); }
.boundless-sr-link-ico {
  position: relative;
  z-index: 1;
  font-size: 20rpx;
  line-height: 24rpx;
  width: 24rpx;
  height: 24rpx;
  text-align: center;
  border-radius: 50%;
  background: rgba(34, 211, 238, 0.9);
  box-shadow: 0 0 0 4rpx rgba(11, 16, 32, 0.86);
}
.boundless-dir-1 .boundless-sr-link-ico { background: rgba(251, 113, 133, 0.9); }
.boundless-dir-loop .boundless-sr-link-ico { background: rgba(167, 139, 250, 0.9); }
/* —— 遥测主带：车速大数字 + 分档刻度尺 ｜ 呼吸状态灯 —— */
.boundless-sheet-tele {
  display: flex;
  align-items: stretch;
  gap: 20rpx;
  padding: 18rpx 0 16rpx;
  border-bottom: 1rpx solid rgba(255, 255, 255, 0.06);
}
.boundless-stx-speed {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}
.boundless-stx-num-row {
  display: flex;
  align-items: baseline;
  gap: 8rpx;
  white-space: nowrap;
  overflow: hidden;
}
/* 车速大数字：遥测主带的主视觉，分档色 + 等宽数字，视觉权重远高于其它指标 */
.boundless-stx-num {
  font-size: 60rpx;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -1rpx;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 2rpx 14rpx rgba(0, 0, 0, 0.35);
}
.boundless-stx-unit {
  font-size: 20rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.45);
}
/* 四段速度刻度尺：与车速榜 SPEED_BANDS 同一套分档色，当前档位点亮 + 发光 */
.boundless-stx-scale {
  display: flex;
  gap: 6rpx;
  max-width: 320rpx;
}
.boundless-stx-seg {
  flex: 1 1 0;
  height: 8rpx;
  border-radius: 4rpx;
  background: rgba(255, 255, 255, 0.1);
  transition: background 0.25s, box-shadow 0.25s;
}
.boundless-stx-seg.boundless-on {
  background: var(--boundless-band);
  box-shadow: 0 0 8rpx 0 var(--boundless-band);
}
/* 档位标签：静止 / 低速 / 中速 / 快速，压暗不抢主数字 */
.boundless-stx-band-label {
  font-size: 18rpx;
  line-height: 1;
  color: rgba(255, 255, 255, 0.42);
  letter-spacing: 1rpx;
}
.boundless-stx-div {
  flex: 0 0 auto;
  width: 1rpx;
  background: rgba(255, 255, 255, 0.08);
  margin: 4rpx 0;
}
/* 状态块：呼吸灯 + 状态大字，垂直居中与车速带对齐 */
.boundless-stx-state {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding-right: 4rpx;
}
/* 窄屏（H5 桌面 rpx 按 375 基准，≤480px 视口）遥测主带允许换行：车速带占满一行，
   状态块另起一行靠左，分隔竖线隐藏 */
@media (max-width: 480px) {
  .boundless-sheet-tele {
    flex-wrap: wrap;
    gap: 14rpx 0;
  }
  .boundless-stx-div {
    display: none;
  }
  .boundless-stx-state {
    flex: 1 1 100%;
    padding-left: 4rpx;
  }
  .boundless-stx-scale {
    max-width: none;
  }
  /* 最窄手机屏下，站点导航条的左右按钮只留箭头，给中间的方向/换乘摘要多留空间。
     用 !important：此前这里的 padding 曾因源码顺序被下方同名顶层规则覆盖而未生效
     （与本次 .bottom-bar 的 z-index 是同一类媒体查询被顶层规则顺序覆盖的问题），
     这里直接提升优先级，不再依赖源码先后顺序这种容易踩坑的隐式判断。 */
  .boundless-sn-btn { padding: 0 12rpx !important; }
  .boundless-sn-label { display: none; }
  .boundless-sn-arrow { font-size: 24rpx; }
  .boundless-ss-org { padding: 6rpx 10rpx; font-size: 18rpx; }
}
.boundless-stx-lamp-wrap {
  position: relative;
  width: 22rpx;
  height: 22rpx;
}
/* 呼吸状态灯：外圈涟漪扩散 + 内芯常亮，颜色随运行状态 */
.boundless-stx-lamp {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: var(--boundless-lamp);
  box-shadow: 0 0 10rpx 1rpx var(--boundless-lamp);
}
.boundless-stx-lamp::after {
  content: '';
  position: absolute;
  inset: -8rpx;
  border-radius: 50%;
  border: 2rpx solid var(--boundless-lamp);
  opacity: 0.55;
  animation: lampPulse 2.2s ease-out infinite;
}
@keyframes lampPulse {
  0% { transform: scale(0.55); opacity: 0.55; }
  70% { transform: scale(1.35); opacity: 0; }
  100% { transform: scale(1.35); opacity: 0; }
}
.boundless-stx-state-txt {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}
.boundless-stx-state-v {
  font-size: 30rpx;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 1rpx;
}
.boundless-stx-state-k {
  font-size: 18rpx;
  line-height: 1;
  color: rgba(255, 255, 255, 0.4);
}
/* 身份档案网格：自编号（含车型副行）+ GPS 时间 + 坐标，分隔线规整 */
.boundless-sheet-grid {
  display: flex;
  flex-wrap: wrap;
}
/* 身份网格改用显式角色类：格子数量从 3 变 5（自编号/车型/所在站点/GPS时间/坐标）后，
   跨行通栏格子会打乱 nth-child(odd/even) 的奇偶规律，不再依赖位置推导——
   每个半宽格子按「本行第几个」显式标记 .sg-col-a（行首，不加左边线）/ .sg-col-b（第二个，加左边线），
   每个格子一律顶部加细线分隔（首格去掉），所见即所得，不靠选择器猜位置 */
.boundless-sg-cell {
  box-sizing: border-box;
  width: 50%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 18rpx 20rpx;
  border-top: 1rpx solid rgba(255, 255, 255, 0.06);
}
.boundless-sg-cell:first-child {
  border-top: none;
}
.boundless-sg-col-b {
  padding-left: 24rpx;
  border-left: 1rpx solid rgba(255, 255, 255, 0.06);
}
/* 通栏格子（所在站点 / 坐标）：独占整行，不加左边线 */
.boundless-sg-cell-wide {
  width: 100%;
  padding-left: 0 !important;
  border-left: none !important;
}
/* 坐标（通栏）：等宽数字 + 6 位小数，单行展示；与其它指标同一套网格排版 */
/* 坐标挪到半宽格子（原通栏）后，20+ 位数字在窄屏可能放不下：允许换行而不是像其它 .sg-v 那样裁切省略，
   否则会看不到完整经纬度；字号也比半宽格里的其它数值小一档 */
.boundless-sg-coord {
  display: block;
  font-size: 19rpx;
  font-weight: 600;
  color: #eef1ff;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.3rpx;
  white-space: normal;
  overflow: visible;
  word-break: break-all;
  line-height: 1.3;
}
/* 自编号：身份网格里的主值，加提亮与字距，配车型副行 */
.boundless-sg-no {
  font-size: 30rpx;
  font-weight: 800;
  color: #ffffff;
  letter-spacing: 1rpx;
  font-variant-numeric: tabular-nums;
}
/* 车型副行：小字压淡，挂在自编号下方，不再单独占一格 */
/* 车型现在是独立格子的「值」（原先是自编号格里的灰色副行），改成与其它 .sg-v 同等显眼的白色粗体；
   车型名可能较长，仍允许换行，不强制单行裁切 */
.boundless-sg-model {
  font-size: 24rpx;
  font-weight: 700;
  line-height: 1.3;
  color: #eef1ff;
  white-space: normal;
  overflow: visible;
  word-break: break-all;
}
/* 所在站点：通栏格子，站名可能较长，允许换行不裁切，与 📍 图标同一行起排 */
.boundless-sg-stop {
  display: block;
  font-size: 24rpx;
  font-weight: 700;
  color: #eef1ff;
  white-space: normal;
  overflow: visible;
  word-break: break-all;
  line-height: 1.4;
}
/* GPS 时间：等宽数字，与坐标同字号层级 */
.boundless-sg-time {
  font-size: 24rpx;
  font-weight: 700;
  color: #eef1ff;
  font-variant-numeric: tabular-nums;
}
.boundless-sg-k {
  font-size: 19rpx;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.4);
  white-space: nowrap;
  letter-spacing: 0.5rpx;
}
.boundless-sg-v {
  display: inline-flex;
  align-items: baseline;
  gap: 2rpx;
  min-width: 0;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
}
.boundless-sheet-btns {
  display: flex;
  gap: 20rpx;
  margin-top: 24rpx;
}
.boundless-sheet-btn {
  flex: 1;
  text-align: center;
  font-size: 26rpx;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.8);
  background: rgba(255, 255, 255, 0.08);
  border: 2rpx solid rgba(255, 255, 255, 0.14);
  border-radius: 999rpx;
  padding: 18rpx 0;
  cursor: pointer;
}
.boundless-sheet-btn:active {
  transform: scale(0.97);
}
.boundless-sheet-nav {
  display: flex;
  align-items: stretch;
  gap: 10rpx;
  padding: 10rpx 0 12rpx;
  border-bottom: 1rpx solid rgba(255, 255, 255, 0.06);
}
/* 中间段复用 .sheet-sub 原有的方向点 + 换乘摘要排版，但去掉自己的竖向 padding 与下边线
   （边线统一收到父级 .sheet-nav 上，避免两条分隔线挤在一起） */
.boundless-sn-mid {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0 !important;
  border-bottom: none !important;
}
/* 左右导航键：箭头 + 文字同一行横排的小胶囊，宽度随内容自适应（不再固定死宽度），
   比满宽文字胶囊更轻量、更像常见的左右翻页控件 */
.boundless-sn-btn {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 0 16rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.05);
  border: 1rpx solid rgba(255, 255, 255, 0.1);
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.16s, border-color 0.16s;
}
.boundless-sn-arrow { font-size: 24rpx; font-weight: 700; line-height: 1; color: #eef1ff; }
.boundless-sn-label { font-size: 20rpx; font-weight: 600; letter-spacing: 0.5rpx; color: rgba(255, 255, 255, 0.72); white-space: nowrap; }
.boundless-sn-btn:hover { background: rgba(var(--boundless-ac-rgb), 0.16); border-color: rgba(var(--boundless-ac-rgb), 0.45); }
.boundless-sn-btn:hover .boundless-sn-arrow, .boundless-sn-btn:hover .boundless-sn-label { color: #fff; }
.boundless-sn-btn:active { transform: scale(0.94); }
/* 已到首/末站：禁用态，弱化显示，鼠标变为不可点 */
.boundless-sn-btn.boundless-dis {
  opacity: 0.3;
  cursor: not-allowed;
  pointer-events: none;
}
.boundless-sheet-btn.boundless-primary {
  color: #fff;
  background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
  border: none;
}
/* 全市详情窗的"打开这条线路"：主行动用靛蓝青渐变（与定位键的次操作拉开） */
.boundless-sheet-btn.boundless-go {
  color: #fff;
  background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
  border: none;
}
/* —— 全市实时分布 —— */
/* 统计行：卡片内的一行小字，不自带背景/描边（控制卡是"整卡包裹"，子块再套壳就退回碎片感） */
/* —— 全市实时分布 —— */
.boundless-ctrl-city {
  display: flex;
  flex-direction: column;
  gap: 3rpx;
  padding: 5rpx 10rpx;
  border-radius: 24rpx;
  background: rgba(255, 255, 255, 0.03);
}
/* 指标组：数字重、标签轻，靠字号与透明度分层；格子之间一条极淡竖线断开，不各自套背景 */
.boundless-cc-figs {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  row-gap: 4rpx;
}
.boundless-cc-fig {
  display: flex;
  align-items: baseline;
  padding: 0 10rpx;
}
.boundless-cc-fig:first-child {
  padding-left: 4rpx;
}
.boundless-cc-fig + .boundless-cc-fig {
  border-left: 2rpx solid rgba(255, 255, 255, 0.07);
}
.boundless-f-num {
  font-size: 32rpx;
  font-weight: 800;
  line-height: 1.05;
  color: #fff;
  letter-spacing: -0.6rpx;
  font-variant-numeric: tabular-nums;
}
/* 分母（已完成/总方向）：同一个数字的后半段，压小压淡到不抢主体 */
.boundless-f-sub {
  font-size: 18rpx;
  font-weight: 600;
  line-height: 1;
  color: rgba(255, 255, 255, 0.36);
  font-variant-numeric: tabular-nums;
}
.boundless-f-lab {
  margin-left: 6rpx;
  font-size: 18rpx;
  line-height: 1;
  color: rgba(255, 255, 255, 0.5);
  white-space: nowrap;
}
/* 已筛选徽标：琥珀色表示"现在看到的是子集"，✕ 就在它里面，不必去按钮行找；
   芯片整体可点（打开该线路），hover 微亮提示 */
.boundless-cc-chip {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  margin-left: 10rpx;
  padding: 3rpx 12rpx;
  border-radius: 999rpx;
  background: rgba(245, 158, 11, 0.14);
  border: 2rpx solid rgba(251, 191, 36, 0.4);
  cursor: pointer;
  transition: background 0.2s;
}
.boundless-cc-chip:hover {
  background: rgba(252, 211, 77, 0.22);
}
.boundless-chip-txt {
  font-size: 18rpx;
  font-weight: 700;
  line-height: 1.2;
  color: #fcd34d;
  white-space: nowrap;
}
.boundless-chip-x {
  font-size: 18rpx;
  line-height: 1.2;
  color: rgba(252, 211, 77, 0.7);
  cursor: pointer;
}
/* 元信息：时间戳 + 线网规模，整行小字且允许自然换行 */
.boundless-cc-meta {
  display: flex;
  flex-wrap: wrap;
  padding: 0 4rpx;
}
.boundless-cm-item {
  font-size: 17rpx;
  line-height: 1.4;
  color: rgba(255, 255, 255, 0.44);
}
/* 快照过期 / 本轮中止：单独一行琥珀色，与上面的灰色元信息拉开优先级 */
.boundless-cc-warn {
  padding: 0 4rpx;
  font-size: 17rpx;
  line-height: 1.3;
  color: #fbbf24;
}
/* 扫描进度条：扫描中才出现，走满后由统计文本接手 */
.boundless-cc-bar {
  height: 4rpx;
  border-radius: 2rpx;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.1);
}
.boundless-cc-bar-in {
  height: 100%;
  border-radius: 3rpx;
  background: linear-gradient(90deg, var(--boundless-ac), var(--boundless-ac-2));
  transition: width 0.25s ease-out;
}
/* 服务端快照一次性读取：用左右滑动的不定长条表示"读取中"（没有逐方向百分比） */
.boundless-cc-bar-busy .boundless-cc-bar-in {
  width: 40% !important;
  animation: cc-busy-slide 1.1s ease-in-out infinite;
}
@keyframes cc-busy-slide {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(350%); }
}
/* 全市数据操作行（已合并至底部栏，此处仅兼容旧引用） */
/* ── 地图内部模式切换（第 5 点）：控制卡内的一组双档按钮 ── */
.boundless-mode-switch {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  margin: 4rpx 0 2rpx;
}
.boundless-ms-cap {
  font-size: 19rpx;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: rgba(255, 255, 255, 0.45);
}
.boundless-ms-track {
  display: flex;
  gap: 8rpx;
  padding: 6rpx;
  border-radius: 32rpx;
  background: rgba(255, 255, 255, 0.05);
  border: 1rpx solid rgba(255, 255, 255, 0.09);
}
.boundless-ms-btn {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2rpx;
  padding: 10rpx 14rpx;
  box-sizing: border-box;
  border-radius: 26rpx;
  border: 2rpx solid transparent;
  background: rgba(255, 255, 255, 0.04);
  cursor: pointer;
  transition: background 0.18s, border-color 0.18s, transform 0.12s;
}
.boundless-ms-btn:hover { background: rgba(255, 255, 255, 0.11); }
.boundless-ms-btn:active { transform: scale(0.98); }
.boundless-ms-btn.boundless-on {
  border-color: rgba(var(--boundless-ac-rgb), 0.65);
  background: linear-gradient(135deg, rgba(var(--boundless-ac-rgb), 0.32), rgba(var(--boundless-ac-rgb), 0.12));
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.16);
}
.boundless-ms-ico { font-size: 30rpx; line-height: 1; }
.boundless-ms-txt { font-size: 24rpx; font-weight: 800; color: rgba(255, 255, 255, 0.78); white-space: nowrap; }
.boundless-ms-btn.boundless-on .boundless-ms-txt { color: #fff; }
.boundless-ms-sub { font-size: 18rpx; color: rgba(255, 255, 255, 0.4); white-space: nowrap; }
.boundless-ms-btn.boundless-on .boundless-ms-sub { color: var(--boundless-ac-text); }

/* ── 数据中心集成区（第 4 点）：全市视图内的一块常驻数据区 ── */
.boundless-city-data-dock {
  position: absolute;
  /* 宽屏（>960px）控制卡只占左侧 360px，右侧空间独立，从顶部即可放下整块数据区。
     --boundless-whbis-float-top 是给「浮窗排到控制卡下沿」算的偏移，集成区块不该套用，
     否则中等宽度下会把高度压到只剩 150px。 */
  top: 24rpx;
  right: 24rpx;
  width: 760rpx;
  max-width: calc(100vw - 48rpx);
  /* 给一个确定高度：SpeedRank 根节点是 flex 列、.dc-body 自己滚动，
     没有确定高度时内容会把容器撑破并盖住底栏 */
  height: calc(100% - 24rpx - 190rpx);
  max-height: calc(100vh - 24rpx - 190rpx);
  /* 低于 .ctrl(22)：即便窄/中宽度下两块区域重叠，模式切换按钮也始终可点，
     用户能随时从「全市线网」切回「线路走向」 */
  z-index: 21;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
/* 卡片初始填满 dock；用户手动拖过高度后 inline height 覆盖 100%，
   不做 max-height 限制，保证「高度可随意拖动」不被容器卡住 */
.boundless-city-data-dock :deep(.boundless-rank-card.boundless-dc-panel) {
  flex: 0 0 auto;
  height: 100%;
}
/* #ifdef H5 */
/* 721~960px：rpx 按视口宽度换算会把控制卡撑到接近全宽，数据区必须排到它下沿 */
@media (min-width: 721px) and (max-width: 960px) {
  .boundless-city-data-dock {
    top: var(--boundless-whbis-float-top, 24rpx);
    height: calc(100% - var(--boundless-whbis-float-top, 24rpx) - 150rpx);
    max-height: none;
  }
  /* 模式切换紧凑化：把控制卡高度压下来，给下方数据区多留空间 */
  .boundless-ms-btn { padding: 6rpx 10rpx; }
  .boundless-ms-ico { font-size: 24rpx; }
  .boundless-ms-txt { font-size: 21rpx; }
  .boundless-ms-sub { display: none; }
  .boundless-ms-track { padding: 4rpx; }
  .boundless-mode-switch { gap: 4rpx; }
}
/* #endif */

/* ── 底部快捷操作栏：按功能语义分组，每组带组名 ── */
.boundless-bottom-bar {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  bottom: 12rpx;
  /* 必须始终盖过 side-col(20)/数据中心 dock(21) 等可展开的常规面板，
     否则移动端窄屏下面板一展开就会把按钮盖住、点击被吞 */
  z-index: 24;
  display: flex;
  align-items: stretch;
  gap: 0;
  /* 手机端按钮横向排列会超出屏幕；限宽后靠 overflow-x:auto 横向滑动 */
  max-width: calc(100vw - 24rpx);
  padding: 8rpx 10rpx;
  border-radius: 36rpx;
  background: rgba(11, 16, 32, 0.86);
  backdrop-filter: blur(20px) saturate(160%);
  -webkit-backdrop-filter: blur(20px) saturate(160%);
  border: 1rpx solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 8rpx 24rpx rgba(0, 0, 0, 0.42);
  overflow-x: auto;
}
/* 每组：组名在上、按钮行在下；组间用竖线 + 间距分隔 */
.boundless-bb-group {
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: 4rpx;
  flex-shrink: 0;
  padding: 0 12rpx;
  border-left: 1rpx solid rgba(255, 255, 255, 0.1);
}
.boundless-bb-group:first-child { border-left: none; }
.boundless-bb-cap {
  font-size: 18rpx;
  line-height: 1.2;
  font-weight: 700;
  letter-spacing: 0.04em;
  white-space: nowrap;
  color: rgba(255, 255, 255, 0.42);
}
/* 各组用不同语义色标注组名，让「哪一组管什么」一眼可分 */
.boundless-bb-g-scan .boundless-bb-cap { color: #67E8F9; }
.boundless-bb-g-view .boundless-bb-cap { color: #A5B4FC; }
.boundless-bb-g-dir  .boundless-bb-cap { color: #FDA4AF; }
.boundless-bb-g-line .boundless-bb-cap { color: #FCD34D; }
.boundless-bb-g-city .boundless-bb-cap { color: var(--boundless-ac-text); }
.boundless-bb-rows { display: flex; align-items: center; gap: 2rpx; }
.boundless-bb-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 88rpx;
  height: 68rpx;
  padding: 4rpx 10rpx;
  box-sizing: border-box;
  border-radius: 30rpx;
  cursor: pointer;
  transition: background 0.16s, color 0.16s, transform 0.12s;
  flex-shrink: 0;
}
.boundless-bb-item:hover { background: rgba(255, 255, 255, 0.1); }
.boundless-bb-item:active { transform: scale(0.97); }
.boundless-bb-item.boundless-on { background: rgba(var(--boundless-ac-rgb), 0.28); }
.boundless-bb-item.boundless-on .boundless-bb-label { color: var(--boundless-ac-text); }
.boundless-bb-ico {
  font-size: 32rpx;
  line-height: 1;
  margin-bottom: 3rpx;
  color: rgba(255, 255, 255, 0.72);
}
.boundless-bb-ico.boundless-up   { color: #22D3EE; }
.boundless-bb-ico.boundless-down { color: #FB7185; }
.boundless-bb-ico.boundless-all  { color: #A78BFA; }
.boundless-bb-ico.boundless-spin { animation: rp-spin 0.9s linear infinite; }
.boundless-bb-label {
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.68);
  white-space: nowrap;
  letter-spacing: 0;
}
/* 线路视图 / 数据中心：主入口用强调色描边胶囊，与普通工具键拉开层级 */
.boundless-bb-stops, .boundless-bb-bus, .boundless-bb-rank {
  min-width: 104rpx;
  padding: 4rpx 12rpx;
  background: rgba(var(--boundless-ac-rgb), 0.16);
  border: 2rpx solid rgba(var(--boundless-ac-rgb), 0.4);
}
.boundless-bb-stops .boundless-bb-label, .boundless-bb-bus .boundless-bb-label, .boundless-bb-rank .boundless-bb-label { font-size: 19rpx; }
.boundless-bb-stops.boundless-on, .boundless-bb-bus.boundless-on, .boundless-bb-rank.boundless-on { background: var(--boundless-ac); border-color: var(--boundless-ac); }
.boundless-bb-stops.boundless-on .boundless-bb-ico, .boundless-bb-stops.boundless-on .boundless-bb-label,
.boundless-bb-bus.boundless-on .boundless-bb-ico, .boundless-bb-bus.boundless-on .boundless-bb-label,
.boundless-bb-rank.boundless-on .boundless-bb-ico, .boundless-bb-rank.boundless-on .boundless-bb-label { color: #fff; }
/* 兼容旧引用（.bb-sep / .bb-group-stops 已从模板移除） */
/* #ifdef H5 */
@media (max-width: 720px) {
  /* 页面底部改由 APP 标签栏占据，地图快捷栏整体上移到它上面 */
  .boundless-bottom-bar {
    padding: 6rpx 8rpx;
    border-radius: 32rpx;
    bottom: calc(12rpx + var(--boundless-whbis-tab-h, 0px));
  }
  /* 单行工具条：去掉组名、图标与文字并排，整条高度压到 ~44px。
     各组仍全部保留，靠横向滚动到达；不再让两层栏吃掉有限的手机屏幕。 */
  .boundless-bb-group { flex-direction: row; align-items: center; padding: 0 10rpx; gap: 0; }
  .boundless-bb-cap { display: none; }
  .boundless-bb-rows { gap: 4rpx; }
  .boundless-bb-item {
    flex-direction: row;
    min-width: 0;
    height: 60rpx;
    padding: 0 12rpx;
    border-radius: 999rpx;
    gap: 6rpx;
  }
  .boundless-bb-ico { font-size: 26rpx; margin-bottom: 0; }
  .boundless-bb-label { font-size: 20rpx; }
  .boundless-bb-stops, .boundless-bb-bus, .boundless-bb-rank { min-width: 0; padding: 0 14rpx; }
  .boundless-ms-cap { font-size: 17rpx; }
  .boundless-ms-btn { padding: 8rpx 10rpx; }
  .boundless-ms-txt { font-size: 21rpx; }
  .boundless-ms-sub { font-size: 16rpx; }
  .boundless-city-data-dock {
    /* 手机端数据中心升级为整页：覆盖控制卡与地图，只给底部标签栏让位。
       rankDockStyle 的 inline left/top 用 !important 盖掉，拖动记忆不影响手机布局。 */
    left: 0 !important;
    right: 0 !important;
    top: 0 !important;
    bottom: var(--boundless-whbis-tab-h, 0px);
    width: 100vw;
    max-width: none;
    height: auto;
    max-height: none;
    z-index: 30;
    padding: calc(var(--boundless-whbis-float-top, 24rpx) + 8rpx) 12rpx 12rpx;
    box-sizing: border-box;
    background: rgba(11, 16, 32, 0.98);
  }
}
/* #endif */
/* 数据操作键尺寸 */
/* 自动跟随已开启：用靛蓝而不是上行的青，避免与方向色抢语义 */
.boundless-cc-btn.boundless-on {
  color: var(--boundless-ac-text);
  background: rgba(var(--boundless-ac-rgb), 0.22);
  border-color: rgba(var(--boundless-ac-rgb), 0.55);
}
/* 自编号查车已并入「数据中心」第 4 档：不再有独立浮窗 / 拖动 / 上下错开，
   .os-* 仅作为档内内容样式；高度由 SpeedRank 的 .rank-org 约束，列表自行滚动 */
/* 面板本体为 flex 列：这里必须 flex:1 + min-height:0，否则结果列表撑破上限 */
.boundless-os-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 20rpx 24rpx 24rpx;
}
.boundless-os-input-row {
  display: flex;
  gap: 12rpx;
}
.boundless-os-input {
  flex: 1;
  min-width: 0;
  height: 72rpx;
  padding: 0 28rpx;
  box-sizing: border-box;
  border-radius: 999rpx;
  font-size: 23rpx;
  color: #fff;
  background: rgba(255, 255, 255, 0.045);
  border: 2rpx solid rgba(255, 255, 255, 0.08);
  transition: border-color 0.18s, box-shadow 0.18s, background 0.18s;
}
.boundless-os-input:focus { border-color: rgba(var(--boundless-ac-rgb), 0.5); box-shadow: 0 0 0 4rpx rgba(var(--boundless-ac-rgb), 0.14); background: rgba(255, 255, 255, 0.07); }
.boundless-os-go {
  flex: 0 0 auto;
  min-width: 120rpx;
  height: 72rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999rpx;
  font-size: 23rpx;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
  box-shadow: 0 4rpx 14rpx rgba(var(--boundless-ac-rgb), 0.3), inset 0 1rpx 0 rgba(255, 255, 255, 0.25);
  cursor: pointer;
  transition: box-shadow 0.18s, transform 0.12s;
}
.boundless-os-go:hover { box-shadow: 0 6rpx 20rpx rgba(var(--boundless-ac-rgb), 0.45); }
.boundless-os-go:active { transform: scale(0.97); }
/* 查车提示：一行胶囊式信息条，图标 + 短句（可截断）+ 右侧快照徽章，避免长句溢出 */
.boundless-os-tip {
  margin-top: 14rpx;
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.03);
  border: 1rpx solid rgba(255, 255, 255, 0.05);
  min-width: 0;
}
.boundless-os-tip-ico {
  flex: 0 0 auto;
  font-size: 20rpx;
}
.boundless-os-tip-txt {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 19rpx;
  color: rgba(255, 255, 255, 0.4);
}
.boundless-os-tip-badge {
  flex: 0 0 auto;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  font-size: 17rpx;
  font-weight: 600;
  color: var(--boundless-ac-hi);
  background: rgba(var(--boundless-ac-rgb), 0.12);
  border: 1rpx solid rgba(var(--boundless-ac-rgb), 0.25);
}
/* 结果计数条：命中数 + 当前尾号一眼可见 */
.boundless-os-count {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-top: 16rpx;
  padding: 0 4rpx 10rpx;
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.6);
}
.boundless-os-count-info {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
  white-space: nowrap;
}
.boundless-os-count-n { font-size: 26rpx; font-weight: 800; color: var(--boundless-ac-hi); }
.boundless-os-count-key {
  padding: 4rpx 16rpx;
  border-radius: 999rpx;
  font-size: 18rpx;
  font-weight: 600;
  color: #fcd34d;
  background: rgba(252, 211, 77, 0.1);
  border: 1rpx solid rgba(252, 211, 77, 0.15);
}
/* 结果列表：占满面板剩余高度并内部滚动（与车速榜 .rank-list 同口径），
   不再固定 520rpx——面板自己有 max-height:58vh，列表跟着收缩 scrolling。 */
.boundless-os-list {
  flex: 1 1 auto;
  min-height: 0;
  height: auto;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}
.boundless-os-row {
  padding: 16rpx 20rpx;
  margin-bottom: 10rpx;
  border-radius: 26rpx;
  background: rgba(255, 255, 255, 0.035);
  border: 2rpx solid rgba(255, 255, 255, 0.06);
  box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.04);
  cursor: pointer;
  transition: background 0.16s, border-color 0.16s, box-shadow 0.16s;
}
.boundless-os-row:hover { background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.1); border-color: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.3); box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.06); }
.boundless-os-row:active { transform: scale(0.985); }
.boundless-osr-top {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
}
.boundless-osr-no { font-size: 25rpx; font-weight: 800; color: #fff; white-space: nowrap; }
.boundless-osr-dir { padding: 3rpx 12rpx; border-radius: 999rpx; font-size: 18rpx; font-weight: 600; }
.boundless-osr-dir.boundless-d0 { color: #67e8f9; background: rgba(6, 182, 212, 0.16); }
.boundless-osr-dir.boundless-d1 { color: #fda4af; background: rgba(225, 29, 72, 0.16); }
.boundless-osr-org { font-size: 20rpx; font-weight: 700; color: #fcd34d; white-space: nowrap; }
.boundless-osr-locate { margin-left: auto; font-size: 18rpx; color: var(--boundless-ac-hi); font-weight: 600; white-space: nowrap; padding: 4rpx 14rpx; border-radius: 999rpx; background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.1); }
.boundless-osr-sub {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 8rpx;
  min-width: 0;
}
.boundless-osr-route {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.62);
}
.boundless-osr-speed { flex: 0 0 auto; font-size: 22rpx; color: rgba(255, 255, 255, 0.5); font-variant-numeric: tabular-nums; }
.boundless-osr-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-top: 7rpx;
  font-size: 17rpx;
}
.boundless-osr-company {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: rgba(255, 255, 255, 0.34);
}
.boundless-osr-stop {
  flex: 0 0 auto;
  max-width: 55%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: rgba(255, 255, 255, 0.46);
}
.boundless-os-miss {
  margin-top: 18rpx;
  padding: 16rpx 20rpx;
  border-radius: 20rpx;
  background: rgba(255, 196, 128, 0.06);
  border: 2rpx solid rgba(255, 196, 128, 0.16);
  font-size: 20rpx;
  line-height: 1.6;
  color: rgba(255, 196, 128, 0.8);
  word-break: break-all;
  overflow-wrap: break-word;
}
/* 车速图例：贴左下角，与线路态的走向图例互斥（同样进 fitRect 的可绘制区计算） */
.boundless-city-legend {
  position: absolute;
  left: 24rpx;
  /* 与导航栏底端齐平（桌面底栏居中，图例在左，x 方向不重叠）。
     窄屏底栏通栏会压住图例（z-index 9 < 24），在移动端媒体查询里再叠加 --boundless-whbis-bar-h。 */
  bottom: 24rpx;
  z-index: 9;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 14rpx 20rpx;
  border-radius: 32rpx;
  background: rgba(11, 16, 32, 0.68);
  border: 2rpx solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.7);
}
.boundless-cl-head {
  font-size: 20rpx;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.5);
}
.boundless-cl-item {
  display: flex;
  align-items: center;
}
.boundless-cl-dot {
  width: 14rpx;
  height: 14rpx;
  border-radius: 50%;
  margin-right: 10rpx;
  border: 2rpx solid rgba(255, 255, 255, 0.85);
  box-sizing: border-box;
  display: inline-block;
}
/* 线网走向色卡：与 DIR_STYLE.svgStroke 同色（青蓝上行 / 玫红下行） */
.boundless-cl-line {
  width: 22rpx;
  height: 4rpx;
  border-radius: 2rpx;
  margin-right: 10rpx;
  display: inline-block;
}
.boundless-cl-line.boundless-up { background: #22d3ee; }
.boundless-cl-line.boundless-down { background: #fb7185; }
.boundless-cl-tip {
  margin-top: 4rpx;
  font-size: 18rpx;
  color: rgba(255, 255, 255, 0.4);
}
/* 聚合团里的车辆数（自绘模式的 HTML 文字层，与 stop-label 同一坐标系） */
.boundless-city-count {
  position: absolute;
  transform: translate(-50%, -50%);
  pointer-events: none;
  font-size: 20rpx;
  font-weight: 800;
  line-height: 1;
  color: #fff;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.75);
}
/* 全市近景的自编号标签：深色贴片 + 车速档文字色（与车点同一套语义）；
   位置以标签中心为锚，与 buildCityTags 里的碰撞盒（y±6px）一致 */
.boundless-city-tag {
  position: absolute;
  transform: translate(-50%, -50%);
  pointer-events: none;
  padding: 2rpx 10rpx;
  border-radius: 999rpx;
  font-size: 18rpx;
  font-weight: 700;
  line-height: 1.5;
  white-space: nowrap;
  background: rgba(11, 16, 32, 0.74);
  border: 2rpx solid rgba(255, 255, 255, 0.16);
  font-variant-numeric: tabular-nums;
}
/* 当前详情窗里那辆车的自编号加重，避免在几十个标签里找不到 */
.boundless-city-tag.boundless-sel {
  background: rgba(var(--boundless-ac-rgb), 0.9);
  border-color: rgba(255, 255, 255, 0.85);
  color: #fff !important;
}
.boundless-city-tag uni-text,
.boundless-city-tag text {
  white-space: nowrap;
}
/* 悬停浮标第二行：所属线路（全市态才有） */
.boundless-bh-line {
  margin-left: 12rpx;
  font-size: 20rpx;
  line-height: 1;
  color: rgba(255, 255, 255, 0.6);
  white-space: nowrap;
}
/* 窄屏：图例收到两列并降低字体，免得占掉半个画面 */
@media (max-width: 720px) {
  .boundless-city-legend {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: 6rpx 18rpx;
    max-width: calc(100vw - 48rpx);
    /* 仅窄屏底栏通栏时抬高：让开底部快捷栏，否则图例（z=9）被整块压住 */
    bottom: calc(24rpx + var(--boundless-whbis-bar-h, 0px));
  }
  .boundless-cl-tip {
    display: none;
  }
}

/* —— 站点换乘窗：与车辆详情窗统一风格（方向发光条 / 方向色元信息 / 分区细线 / 卡片化） —— */
.boundless-stop-sheet .boundless-sheet-sub { padding: 14rpx 0 12rpx; border-bottom: 1rpx solid rgba(255, 255, 255, 0.06); }
.boundless-stop-sheet .boundless-ss-tag { display: inline-flex; align-items: center; gap: 10rpx; background: transparent; border: none; padding: 0; color: #eef1ff; font-size: 22rpx; }
.boundless-stop-sheet .boundless-ss-tag-t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.boundless-ss-dot { flex: 0 0 auto; width: 18rpx; height: 18rpx; border-radius: 50%; background: #22d3ee; box-shadow: 0 0 0 3rpx rgba(34, 211, 238, 0.22); }
.boundless-stop-sheet.boundless-dir-1 .boundless-ss-dot { background: #fb7185; box-shadow: 0 0 0 3rpx rgba(251, 113, 133, 0.22); }
.boundless-stop-sheet.boundless-dir-loop .boundless-ss-dot { background: #a78bfa; box-shadow: 0 0 0 3rpx rgba(167, 139, 250, 0.22); }
.boundless-stop-sheet.boundless-dir-0 .boundless-ss-org { color: #a5f3fc; background: rgba(34, 211, 238, 0.12); border-color: rgba(34, 211, 238, 0.4); }
.boundless-stop-sheet.boundless-dir-1 .boundless-ss-org { color: #fecdd3; background: rgba(251, 113, 133, 0.12); border-color: rgba(251, 113, 133, 0.4); }
.boundless-stop-sheet.boundless-dir-loop .boundless-ss-org { color: #ddd6fe; background: rgba(167, 139, 250, 0.12); border-color: rgba(167, 139, 250, 0.4); }
.boundless-stop-sheet .boundless-st-chip { border-radius: 32rpx; border-color: rgba(255, 255, 255, 0.08); background: rgba(255, 255, 255, 0.035); box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.06); }
.boundless-stop-sheet .boundless-st-chip::before { display: none; }
.boundless-stop-sheet .boundless-st-to { font-size: 19rpx; font-weight: 500; color: rgba(255, 255, 255, 0.4); letter-spacing: 0.5rpx; }
.boundless-stop-sheet .boundless-st-dest { font-size: 24rpx; font-weight: 700; color: #ffffff; }
.boundless-stop-sheet .boundless-st-chip.boundless-cur { border-color: rgba(252, 211, 77, 0.55); background: linear-gradient(145deg, rgba(252, 211, 77, 0.14), rgba(251, 191, 36, 0.04)); }

/* —— 统一面板风格：实时车辆 / 发车时刻 低噪声深色面板，控制卡保留原识别性 —— */
.boundless-panel,
.boundless-plan-side,
.boundless-ctrl { background: rgba(13, 18, 34, 0.9); border: 1rpx solid rgba(255, 255, 255, 0.1); box-shadow: 0 20rpx 56rpx rgba(0, 0, 0, 0.42); backdrop-filter: blur(24px) saturate(140%); -webkit-backdrop-filter: blur(24px) saturate(140%); }
.boundless-panel, .boundless-plan-side { border-radius: 28rpx; }
.boundless-ctrl::before { content: ''; position: absolute; top: 0; left: 24rpx; right: 24rpx; height: 4rpx; border-radius: 0 0 12rpx 12rpx; pointer-events: none; z-index: 1; background: linear-gradient(90deg, rgba(var(--boundless-ac-rgb), 0.1), rgba(var(--boundless-ac-rgb), 0.9) 30%, rgba(var(--boundless-ac-rgb), 0.9) 70%, rgba(var(--boundless-ac-rgb), 0.1)); box-shadow: 0 0 12rpx rgba(var(--boundless-ac-rgb), 0.4); }
.boundless-panel-title { font-size: 30rpx; font-weight: 800; color: rgba(255,255,255,0.96); line-height: 1.2; white-space: nowrap; }

/* 自编号查车（数据中心第 4 档）：档内控件沿用全站胶囊 / 玻璃口径 */

/* 顶部控制卡：内边距加大、圆角与面板一致，内部两行由 LineSearch 自排 */
.boundless-ctrl { padding: 16rpx 16rpx 14rpx; border-radius: 34rpx; }


/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .boundless-fs-ico { font-size: 35rpx !important; }
  .boundless-fs-txt { font-size: 33rpx !important; }
  .boundless-bh-no { font-size: 33rpx !important; }
  .boundless-empty-txt { font-size: 33rpx !important; }
  .boundless-schematic-legend { font-size: 31rpx !important; }
  .boundless-ctrl-icon { font-size: 31rpx !important; }
  .boundless-ctrl-input { font-size: 31rpx !important; }
  .boundless-ctrl-go { font-size: 31rpx !important; }
  .boundless-org-no { font-size: 33rpx !important; }
  .boundless-org-name { font-size: 27rpx !important; }
  .boundless-st-tab { font-size: 32rpx !important; }
  .boundless-st-n { font-size: 29rpx !important; }
  .boundless-bus-model { font-size: 27rpx !important; }
  .boundless-tool-label { font-size: 31rpx !important; }
  .boundless-bus-stop { font-size: 30rpx !important; }
  .boundless-bus-state { font-size: 26rpx !important; }
  .boundless-bus-metro { font-size: 25rpx !important; height: 36rpx !important; }
  .boundless-metro-ico { width: 26rpx !important; height: 26rpx !important; }
  .boundless-bus-metro-more { font-size: 24rpx !important; }
  .boundless-bus-kmh { font-size: 38rpx !important; }
  .boundless-bus-unit { font-size: 24rpx !important; }
  .boundless-bus-time { font-size: 27rpx !important; }
  .boundless-bus-dir { font-size: 29rpx !important; }
  .boundless-bus-group-count { font-size: 29rpx !important; }
  .boundless-lh-k { font-size: 27rpx !important; }
  .boundless-lh-v { font-size: 33rpx !important; }
  .boundless-empty { font-size: 35rpx !important; }
  .boundless-pt-hint { font-size: 29rpx !important; }
  .boundless-pft-badge { width: 112rpx !important; height: 112rpx !important; }
  .boundless-pft-icon { font-size: 56rpx !important; }
  .boundless-pft-text { font-size: 33rpx !important; }
  .boundless-rp-ico { font-size: 35rpx !important; }
  .boundless-bt-dir { font-size: 29rpx !important; }
  .boundless-bt-no { font-size: 33rpx !important; }
  .boundless-bt-org { font-size: 28rpx !important; }
  .boundless-bt-row { font-size: 30rpx !important; }
  .boundless-bt-coord { font-size: 28rpx !important; }
  .boundless-pt-dir { font-size: 29rpx !important; }
  .boundless-pt-no { font-size: 33rpx !important; }
  .boundless-pt-org { font-size: 28rpx !important; }
  .boundless-pt-row { font-size: 30rpx !important; }
  .boundless-pt-coord { font-size: 28rpx !important; }
  .boundless-view-alert { font-size: 26rpx !important; }
  .boundless-sheet-grip { font-size: 33rpx !important; }
  .boundless-sheet-pin, .boundless-sheet-close { font-size: 38rpx !important; }
  .boundless-st-no { font-size: 35rpx !important; }
  .boundless-st-to { font-size: 27rpx !important; }
  .boundless-st-dest { font-size: 31rpx !important; }
  .boundless-st-cur { font-size: 27rpx !important; }
  .boundless-st-go { font-size: 33rpx !important; }
  .boundless-st-none { font-size: 31rpx !important; }
  .boundless-sheet-dir { font-size: 29rpx !important; }
  .boundless-ss-tag { font-size: 29rpx !important; }
  .boundless-ss-org { font-size: 27rpx !important; }
  .boundless-sr-k { font-size: 27rpx !important; }
  .boundless-sr-v { font-size: 35rpx !important; }
  .boundless-sr-link-ico { font-size: 29rpx !important; }
  .boundless-stx-unit { font-size: 29rpx !important; }
  .boundless-stx-band-label { font-size: 27rpx !important; }
  .boundless-sn-arrow { font-size: 33rpx !important; }
  .boundless-stx-state-k { font-size: 27rpx !important; }
  .boundless-sg-coord { font-size: 28rpx !important; }
  .boundless-sg-model { font-size: 33rpx !important; }
  .boundless-sg-stop { font-size: 33rpx !important; }
  .boundless-sg-time { font-size: 33rpx !important; }
  .boundless-sg-k { font-size: 28rpx !important; }
  .boundless-sheet-btn { font-size: 35rpx !important; }
  .boundless-sn-label { font-size: 29rpx !important; }
  .boundless-f-sub { font-size: 27rpx !important; }
  .boundless-f-lab { font-size: 27rpx !important; }
  .boundless-chip-txt { font-size: 27rpx !important; }
  .boundless-chip-x { font-size: 27rpx !important; }
  .boundless-cm-item { font-size: 26rpx !important; }
  .boundless-cc-warn { font-size: 26rpx !important; }
  .boundless-ms-cap { font-size: 26rpx !important; }
  .boundless-ms-txt { font-size: 30rpx !important; }
  .boundless-ms-sub { font-size: 25rpx !important; }
  .boundless-ms-ico { font-size: 33rpx !important; }
  .boundless-bb-cap { font-size: 27rpx !important; }
  .boundless-bb-label { font-size: 29rpx !important; }
  .boundless-bb-stops .boundless-bb-label, .boundless-bb-bus .boundless-bb-label, .boundless-bb-rank .boundless-bb-label { font-size: 28rpx !important; }
  .boundless-bb-ico { font-size: 35rpx !important; }
  .boundless-cc-btn { font-size: 28rpx !important; }
  .boundless-os-input { font-size: 32rpx !important; }
  .boundless-os-go { font-size: 32rpx !important; }
  .boundless-os-tip-txt { font-size: 27rpx !important; }
  .boundless-os-tip-badge { font-size: 25rpx !important; }
  .boundless-os-tip-ico { font-size: 28rpx !important; }
  .boundless-os-count { font-size: 29rpx !important; }
  .boundless-os-count-n { font-size: 35rpx !important; }
  .boundless-os-count-key { font-size: 27rpx !important; }
  .boundless-osr-no { font-size: 34rpx !important; }
  .boundless-osr-dir { font-size: 27rpx !important; }
  .boundless-osr-org { font-size: 29rpx !important; }
  .boundless-osr-locate { font-size: 27rpx !important; }
  .boundless-osr-route { font-size: 31rpx !important; }
  .boundless-osr-speed { font-size: 31rpx !important; }
  .boundless-osr-foot { font-size: 26rpx !important; }
  .boundless-os-miss { font-size: 29rpx !important; }
  .boundless-city-legend { font-size: 29rpx !important; }
  .boundless-cl-head { font-size: 29rpx !important; }
  .boundless-cl-tip { font-size: 27rpx !important; }
  .boundless-city-count { font-size: 29rpx !important; }
  .boundless-city-tag { font-size: 27rpx !important; }
  .boundless-bh-line { font-size: 29rpx !important; }
  .boundless-stop-sheet .boundless-ss-tag { font-size: 31rpx !important; }
  .boundless-stop-sheet .boundless-st-to { font-size: 28rpx !important; }
  .boundless-stop-sheet .boundless-st-dest { font-size: 33rpx !important; }
  .boundless-tool-badge { padding: 0 14rpx; }
  .boundless-tb-ico { font-size: 24rpx !important; }
  .boundless-tb-txt { font-size: 27rpx !important; }
  .boundless-empty-text { font-size: 33rpx !important; }
  .boundless-empty-badge { width: 96rpx !important; height: 96rpx !important; }
  .boundless-plan-empty.boundless-all .boundless-empty-badge { width: 116rpx !important; height: 116rpx !important; }
  .boundless-empty-icon { font-size: 44rpx !important; }
  .boundless-plan-empty.boundless-all .boundless-empty-icon { font-size: 56rpx !important; }
  /* 控制卡胶囊内的分公司圆牌：胶囊本体只有 40rpx 高，覆盖上面的全局字号强升，否则文字会溢出圆牌 */
  .boundless-panel-top-row .boundless-org-row .boundless-org-no { width: 32rpx !important; height: 32rpx !important; font-size: 19rpx !important; }
  .boundless-panel-top-row .boundless-org-row .boundless-org-name { font-size: 24rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>