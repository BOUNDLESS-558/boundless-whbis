<template>
  <!-- 数据面板：按日营运档案。优先读 Vercel 按日表 API，失败回退静态 profile.json -->
  <view class="boundless-dp-body">
    <!-- 顶部工具栏：左 模式分段切换 + 在线统计；右 导出 / 同步（窄屏自动换行） -->
    <view class="boundless-dp-toolbar">
      <view class="boundless-dp-tb-left">
        <view class="boundless-dp-mode">
          <view class="boundless-dp-mode-tab" :class="{ 'boundless-on': mode === 'day' }" @click="switchMode('day')">📅 按日</view>
          <view class="boundless-dp-mode-tab" :class="{ 'boundless-on': mode === 'vehicle' }" @click="switchMode('vehicle')">🚌 按车辆</view>
        </view>
        <view class="boundless-dp-stat" :title="'当前筛选条件下的已记录车辆次数 · 数据时次 ' + stampTime">
          <view class="boundless-dp-stat-badge">
            <text class="boundless-dp-stat-dot"></text>
            <text class="boundless-dp-stat-lbl">已记录</text>
            <text class="boundless-dp-stat-num">{{ filteredCount }}</text>
            <text class="boundless-dp-stat-unit">次</text>
          </view>
          <text class="boundless-dp-stamp">更新于 {{ stampTime }}</text>
        </view>
      </view>
      <view class="boundless-dp-ops">
        <CopyPill label="导出" :disabled="!filteredCount" @copy="onCopy" />
        <view class="boundless-dp-sync" :class="{ 'boundless-busy': loading }" :title="loading ? '同步中' : '同步最新数据'" @click="onSync">
          <text class="boundless-dp-sync-ico">↻</text>
          <text>{{ loading ? '同步中' : '同步' }}</text>
        </view>
      </view>
    </view>

    <!-- 车辆档案模式：输完整自编号（如 122F3123）查该车的跨日超速/调配轨迹 -->
    <view class="boundless-dp-vehicle" v-if="mode === 'vehicle'">
      <view class="boundless-dv-search" v-if="!vehicleProfile">
        <input
          class="boundless-dp-search"
          v-model="vehicleQuery"
          type="text"
          placeholder="筛选自编号 / 公司 / 线路号"
          placeholder-class="boundless-dp-search-ph"
          confirm-type="search"
          />
          <view class="boundless-dv-btn" @click="loadVehicle">📍 定位</view>
      </view>
      <!-- 车辆选择列表：不知道自编号时可从列表挑选，输入关键词按编号/公司/线路过滤 -->
      <view class="boundless-dv-list-wrap" v-if="!vehicleProfile && !vehicleLoading">
        <view class="boundless-dv-list-head">
          <text>车辆分组：公司 › 线路 › 车辆（{{ filteredVehicles.length }} / {{ vehicleList.length }}）</text>
          <view class="boundless-dv-list-ops">
            <view class="boundless-dv-op-btn" @click="toggleAllGroups" title="展开或收起全部分组">
              <text class="boundless-dv-op-ico">{{ allGroupsOpen ? '⊟' : '⊞' }}</text>
              <text class="boundless-dv-op-txt">{{ allGroupsOpen ? '收起' : '展开' }}</text>
            </view>
            <view class="boundless-dv-op-btn" v-if="vehicleList.length" @click="refreshVehicleList" title="重新加载车辆列表">
              <text class="boundless-dv-op-ico" :class="{ 'boundless-spin': vehicleListLoading }">↻</text>
              <text class="boundless-dv-op-txt">刷新</text>
            </view>
          </view>
        </view>
        <scroll-view class="boundless-dv-pick-list" scroll-y v-if="vehicleList.length">
          <!-- 第一级：营运公司 -->
          <view class="boundless-dv-grp" v-for="c in vehicleGroups" :key="c.company">
            <view class="boundless-dv-grp-head" @click="toggleCompany(c.company)">
              <text class="boundless-dv-grp-arrow">{{ expandedCompanies[c.company] ? '▾' : '▸' }}</text>
              <image class="boundless-dv-grp-logo" :src="groupLogo" mode="aspectFit" />
              <text class="boundless-dv-grp-name">{{ c.short }}</text>
              <text class="boundless-dv-grp-count">{{ c.fleets.length }} 条线路 · {{ c.count }} 辆</text>
            </view>
            <block v-if="expandedCompanies[c.company]">
              <!-- 第二级：车队（线路号） -->
              <view class="boundless-dv-grp boundless-dv-grp-l2" v-for="f in c.fleets" :key="f.key">
                <view class="boundless-dv-grp-head" @click="toggleFleet(f.key)">
                  <text class="boundless-dv-grp-arrow">{{ expandedFleets[f.key] ? '▾' : '▸' }}</text>
                  <text class="boundless-dv-grp-name">🚏 {{ f.line }}</text>
                  <text class="boundless-dv-grp-count">{{ f.count }} 辆</text>
                </view>
                <!-- 第三级：车辆 -->
                <block v-if="expandedFleets[f.key]">
                  <view class="boundless-dv-pick" v-for="v in f.buses" :key="v.orgId"
                    :title="`${v.full || fmtNo(v.orgId)} · ${v.model || busModel(v.orgId) || '车型未知'} · ${f.line}路 · ${c.short}（点击查看该车档案）`"
                    @click="pickVehicle(v)"
                  >
                    <view class="boundless-dv-pick-left">
                      <text class="boundless-dv-pick-no">{{ v.full || fmtNo(v.orgId) }}</text>
                      <text class="boundless-dv-pick-model">{{ v.model || busModel(v.orgId) || '车型未知' }}<text v-if="v.planTime" class="boundless-dv-pick-plan"> · 发车 {{ planClock(v.planTime) }}</text></text>
                    </view>
                    <text v-if="v.newCount" class="boundless-dv-new-badge" :title="`已回填 ${v.newCount} 项（线路/最高车速/超速/发车）`">{{ v.newCount }}</text>
                    <text v-if="v.transferCount" class="boundless-dv-transfer-badge" :title="`检测到 ${v.transferCount} 次线路调配`">⇄ {{ v.transferCount }}</text>
                    <text class="boundless-dv-pick-arrow">›</text>
                  </view>
                </block>
              </view>
            </block>
          </view>
        </scroll-view>
        <view class="boundless-dv-empty" v-else>
          <text class="boundless-dp-empty-big">🚌</text>
          <text class="boundless-dp-empty-txt">{{ vehicleListLoading ? '正在加载车辆列表…' : '暂无车辆数据，请点「同步」后重试' }}</text>
        </view>
      </view>
      <view class="boundless-dv-loading" v-if="vehicleLoading">正在查询车辆档案…</view>
      <block v-if="vehicleProfile">
        <view class="boundless-dv-head">
          <view class="boundless-dv-back" @click="closeProfile" title="返回上一视图">
            <text class="boundless-dv-back-ico">←</text>
            <text>{{ profileFrom === 'day' ? '返回按日' : '车辆列表' }}</text>
            <text v-if="profileNewCount" class="boundless-dv-new-badge" :title="`有 ${profileNewCount} 项新采集信息`">{{ profileNewCount }}</text>
          </view>
          <view class="boundless-dv-title">{{ fmtNo(vehicleProfile.orgId) }}</view>
          <text class="boundless-dv-meta">{{ vehicleProfile.company || '营运公司未知' }} · {{ busModel(vehicleProfile.orgId) || '车型未知' }}</text>
          <view class="boundless-dv-tags">
            <text v-if="vehicleProfile.lineNo" class="boundless-dv-line-tag">当前配属 {{ vehicleProfile.lineNo }} 路</text>
            <text v-if="vehicleProfile.planTime" class="boundless-dv-plan-tag" :title="`官方计划发车时间 ${vehicleProfile.planTime}`">🕐 计划发车 {{ planClock(vehicleProfile.planTime) }}</text>
          </view>
          <view class="boundless-dv-stats">
            <text>历史最高 {{ vehicleProfile.maxSpeed }} km/h</text>
            <text>累计超速 {{ vehicleProfile.totalSpeedCount }} 次</text>
            <text>累计发车 {{ vehicleProfile.totalDepartures }} 次</text>
            <text v-if="vehicleProfile.transferCount" class="boundless-dv-stat-transfer">⇄ 调配 {{ vehicleProfile.transferCount }} 次</text>
          </view>
          <view class="boundless-dv-transfer-log" v-if="profileTransfers.length">
            <view class="boundless-dv-tl-title">⇄ 调配记录</view>
            <view class="boundless-dv-tl-row" v-for="(t, i) in profileTransfers" :key="i">
              <text class="boundless-dv-tl-date">{{ t.at || '时间未知' }}</text>
              <text class="boundless-dv-tl-desc">从 <text class="boundless-dv-tl-from">{{ t.from || '—' }}</text> 车队 调至 <text class="boundless-dv-tl-to">{{ t.to || '—' }}</text> 车队</text>
            </view>
          </view>
        </view>
        <view class="boundless-dv-empty" v-if="!vehicleProfile.days.length">
          <text class="boundless-dp-empty-big">📡</text>
          <text class="boundless-dp-empty-txt">该车已登记配属，暂无营运明细</text>
          <text class="boundless-dv-empty-sub">车辆上线并产生有效车速采样后，这里会自动记录每日档案</text>
        </view>
        <scroll-view class="boundless-dv-timeline" scroll-y v-else>
          <view class="boundless-dv-day" v-for="(d, i) in vehicleProfile.days" :key="d.date + '-' + i"
            @click="d.speedEvents && d.speedEvents.length ? toggleSpeedEvents(d.date) : null"
            :class="{ 'boundless-dv-day-expandable': d.speedEvents && d.speedEvents.length }">
            <!-- 行1：日期 + 线路徽标 + 在线时段 -->
            <view class="boundless-dv-dh-row1">
              <text class="boundless-dv-date2">{{ d.date ? d.date.slice(5) : '—' }}</text>
              <text class="boundless-dv-line-badge">{{ d.lineNo || (d.lines && d.lines[0]) || '—' }} 路</text>
              <text v-if="d.dir === 0" class="boundless-dv-dir-badge boundless-dv-dir-up">上行</text>
              <text v-else-if="d.dir === 1" class="boundless-dv-dir-badge boundless-dv-dir-dn">下行</text>
              <text class="boundless-dv-online-range">{{ d.onlineAt ? d.onlineAt.slice(11) : '' }}{{ d.onlineAt && d.offlineAt && d.onlineAt !== d.offlineAt ? ' – ' + d.offlineAt.slice(11) : '' }}</text>
            </view>
            <!-- 行2：三个数据徽标 -->
            <view class="boundless-dv-dh-row2">
              <view class="boundless-dv-stat-badge boundless-dv-sb-speed" :style="{ borderColor: speedColor(d.maxSpeed) + '55', color: speedColor(d.maxSpeed) }">
                <text class="boundless-dv-sb-val">{{ d.maxSpeed }}</text>
                <text class="boundless-dv-sb-unit">km/h</text>
              </view>
              <view class="boundless-dv-stat-badge" :class="d.speedCount > 0 ? 'boundless-dv-sb-hot' : 'boundless-dv-sb-zero'">
                <text class="boundless-dv-sb-ico">⚡</text>
                <text class="boundless-dv-sb-val">{{ d.speedCount }}</text>
                <text class="boundless-dv-sb-unit">超速</text>
                <text v-if="d.speedEvents && d.speedEvents.length" class="boundless-dv-sb-caret">{{ expandedSpeedDates[d.date] ? '▴' : '▾' }}</text>
              </view>
              <view class="boundless-dv-stat-badge boundless-dv-sb-samples">
                <text class="boundless-dv-sb-val">{{ d.samples }}</text>
                <text class="boundless-dv-sb-unit">样本</text>
              </view>
              <view v-if="d.transfers && d.transfers.length" class="boundless-dv-stat-badge boundless-dv-sb-transfer">
                <text class="boundless-dv-sb-ico">⇄</text>
                <text class="boundless-dv-sb-val">{{ d.transfers.length }}</text>
                <text class="boundless-dv-sb-unit">调配</text>
              </view>
            </view>
            <!-- 调配详情（文字行） -->
            <view class="boundless-dv-transfer" v-if="d.transfers && d.transfers.length">
              <text class="boundless-dv-tk">调配</text>
              <text class="boundless-dv-tv">{{ (d.transfers || []).map(t => '从 ' + (t.from || '—') + ' 车队调至 ' + (t.to || '—') + ' 车队').join('；') }}</text>
            </view>
            <view class="boundless-dv-transfer" v-else-if="i < vehicleProfile.days.length - 1 && d.lineNo && vehicleProfile.days[i+1].lineNo && d.lineNo !== vehicleProfile.days[i+1].lineNo">
              <text class="boundless-dv-tk">调配</text>
              <text class="boundless-dv-tv">从 {{ vehicleProfile.days[i+1].lineNo }} 车队调至 {{ d.lineNo }} 车队</text>
            </view>
            <!-- 超速明细展开列表（点整卡片展开，有超速才渲染） -->
            <view class="boundless-dv-se-list" v-if="d.speedEvents && d.speedEvents.length && expandedSpeedDates[d.date]">
              <view class="boundless-dv-se-row" v-for="(ev, ei) in d.speedEvents" :key="ei">
                <text class="boundless-dv-se-time">{{ ev.at ? ev.at.slice(5) : '—' }}</text>
                <text class="boundless-dv-se-speed" :style="{ color: speedColor(ev.speed) }">{{ ev.speed }} <text class="boundless-dv-se-unit">km/h</text></text>
                <text v-if="ev.lineNo" class="boundless-dv-se-line-badge">{{ ev.lineNo }} 路</text>
              </view>
            </view>
          </view>
        </scroll-view>
      </block>
    </view>

    <!-- 按日模式：原有筛选 + 列表 -->
    <block v-if="mode === 'day'">
    <!-- 筛选条：常驻一行，点击整条展开/折叠；窄屏默认折叠，让数据先露出来 -->
    <view class="boundless-dp-filter-bar">
      <view class="boundless-dp-filter-toggle" @click="filtersOpen = !filtersOpen">
        <text class="boundless-dp-ft-ico">🔍</text>
        <text class="boundless-dp-ft-label">筛选</text>
        <text class="boundless-dp-ft-sum">{{ filterSummary }}</text>
        <text class="boundless-dp-ft-arrow">{{ filtersOpen ? '▴' : '▾' }}</text>
      </view>
      <view class="boundless-dp-filter-reset" :class="{ 'boundless-off': !hasFilter }" @click="resetFilters">↺ 重置</view>
    </view>

    <!-- 快捷筛选：大线路配车多，默认就能先收敛到异常车（超速 / 调配），
         服务端与静态兜底两条链路都支持，避免把上千辆车一次性铺在面板里 -->
    <view class="boundless-dp-quick">
      <view class="boundless-dp-q" :class="{ 'boundless-on': quick === 'all' }" @click="setQuick('all')">全部</view>
      <view class="boundless-dp-q" :class="{ 'boundless-on': quick === 'speed' }" @click="setQuick('speed')">⚡ 仅超速</view>
      <view class="boundless-dp-q" :class="{ 'boundless-on': quick === 'transfer' }" @click="setQuick('transfer')">⇄ 仅调配</view>
      <text class="boundless-dp-q-hint">配车多的线路建议先按线路筛选，再用快捷档收敛</text>
    </view>

    <!-- 筛选面板：四组可独立折叠，收起时表头显示当前值 -->
    <view class="boundless-dp-filter-panel" v-if="filtersOpen">
      <view class="boundless-dp-fgroup">
        <view class="boundless-dp-fg-head" @click="toggleGroup('date')">
          <text>📅 年 / 月</text>
          <text class="boundless-dp-fg-val">{{ dateSummary }}</text>
          <text class="boundless-dp-fg-arrow">{{ openGroups.date ? '▴' : '▾' }}</text>
        </view>
        <view class="boundless-dp-fg-body" v-if="openGroups.date">
          <view class="boundless-dp-date-row">
            <text class="boundless-dp-date-lbl">年份</text>
            <view class="boundless-dp-chips">
              <view v-for="y in yearOpts" :key="'y' + y" class="boundless-dp-chip" :class="{ 'boundless-on': fy === y }" @click="pickYear(y)">{{ y === '全部' ? '全部年' : y }}</view>
            </view>
          </view>
          <view class="boundless-dp-date-row">
            <text class="boundless-dp-date-lbl">月份</text>
            <view class="boundless-dp-chips">
              <view v-for="m in monthOpts" :key="'m' + m" class="boundless-dp-chip" :class="{ 'boundless-on': fm === m }" @click="pickMonth(m)">{{ m === '全部' ? '全部月' : m + '月' }}</view>
            </view>
          </view>
        </view>
      </view>

      <view class="boundless-dp-fgroup">
        <view class="boundless-dp-fg-head" @click="toggleGroup('day')">
          <text>🗓 具体日</text>
          <text class="boundless-dp-fg-val">{{ fd === ALL ? '全部日' : fd }}</text>
          <text class="boundless-dp-fg-arrow">{{ openGroups.day ? '▴' : '▾' }}</text>
        </view>
        <view class="boundless-dp-fg-body" v-if="openGroups.day">
          <view class="boundless-dp-chips">
            <view v-for="d in dayOpts" :key="'d' + d" class="boundless-dp-chip" :class="{ 'boundless-on': fd === d }" @click="pickDay(d)">{{ d === '全部' ? '全部日' : d }}</view>
          </view>
        </view>
      </view>

      <view class="boundless-dp-fgroup">
        <view class="boundless-dp-fg-head" @click="toggleGroup('company')">
          <text>🏢 营运公司</text>
          <text class="boundless-dp-fg-val">{{ fc === ALL ? '全部公司' : shortCompany(fc) }}</text>
          <text class="boundless-dp-fg-arrow">{{ openGroups.company ? '▴' : '▾' }}</text>
        </view>
        <view class="boundless-dp-fg-body" v-if="openGroups.company">
          <view class="boundless-dp-chips">
            <view v-for="c in companyOpts" :key="'c' + c" class="boundless-dp-chip" :class="{ 'boundless-on': fc === c }" :title="c" @click="pickCompany(c)">{{ c === '全部' ? '全部公司' : shortCompany(c) }}</view>
          </view>
        </view>
      </view>

      <view class="boundless-dp-fgroup">
        <view class="boundless-dp-fg-head" @click="toggleGroup('line')">
          <text>🛣 线路</text>
          <text class="boundless-dp-fg-val">{{ fl === ALL ? '全部线路' : fl + ' 路' }}</text>
          <text class="boundless-dp-fg-arrow">{{ openGroups.line ? '▴' : '▾' }}</text>
        </view>
        <view class="boundless-dp-fg-body" v-if="openGroups.line">
          <view class="boundless-dp-chips">
            <view v-for="l in lineOpts" :key="'l' + l" class="boundless-dp-chip" :class="{ 'boundless-on': fl === l }" @click="pickLine(l)">{{ l === '全部' ? '全部线路' : l }}</view>
          </view>
        </view>
      </view>
    </view>

    <!-- 搜索 -->
    <view class="boundless-dp-toolbar boundless-dp-toolbar-search">
      <input
        class="boundless-dp-search"
        v-model="keyword"
        type="text"
        placeholder="筛选自编号 / 线路号 / 公司"
        placeholder-class="boundless-dp-search-ph"
        confirm-type="search"
      />
    </view>

    <!-- 移动端排序胶囊：窄屏下 .dp-head 真表头隐藏（卡片流里不再是对齐的列），
         排序功能挪到这一条胶囊条，复用同一份 COLUMNS 定义与 onSort 方法，PC 端隐藏 -->
    <scroll-view class="boundless-dp-sort-bar" scroll-x v-if="rows.length">
      <view
        v-for="c in columns"
        :key="'sort-' + c.key"
        class="boundless-dp-sort-chip"
        :class="{ 'boundless-on': sortKey === c.key }"
        @click="onSort(c.key)"
      >{{ c.label }}<text v-if="sortKey === c.key" class="boundless-dp-sort-arrow">{{ desc ? '↓' : '↑' }}</text></view>
    </scroll-view>

    <!-- 真表头：列与 .dp-item-head 的格子一一对应（含首列营运公司徽标），点列头排序。
         原先的排序胶囊栏容易被人看成表头、却比数据行少一列，导致「线路号位置显示营运公司」的错位观感。 -->
    <view class="boundless-dp-head" v-if="rows.length">
      <view
        v-for="c in columns"
        :key="c.key"
        class="boundless-dp-cell"
        :class="c.cls"
        :title="c.title || c.label"
        @click="onSort(c.key)"
      >{{ c.label }}<text v-if="sortKey === c.key" class="boundless-dp-sort-arrow">{{ desc ? '↓' : '↑' }}</text></view>
      <view class="boundless-dp-cell boundless-arrow"></view>
    </view>

    <view class="boundless-dp-empty" v-if="!rows.length">
      <text class="boundless-dp-empty-big">📂</text>
      <text class="boundless-dp-empty-txt">暂无符合条件的营运数据。可点「🔄 同步」读取最新数据。</text>
    </view>

    <!-- 数据行：一行概览 + 点按展开详情，PC / 移动端同一套结构，靠 flex-wrap 自适应 -->
    <scroll-view class="boundless-dp-list" scroll-y v-else>
      <view class="boundless-dp-item" v-for="r in rows" :key="rowKey(r)">
        <view class="boundless-dp-item-head" @click="toggleRow(r)">
          <view class="boundless-dp-cell boundless-company boundless-dp-org">
            <view class="boundless-org-tag" :class="{ 'boundless-foreign': rowBadges[rowKey(r)].foreign }" :title="rowBadges[rowKey(r)].label">
              <image v-if="rowBadges[rowKey(r)].foreign" class="boundless-org-logo" :src="rowBadges[rowKey(r)].logo" mode="aspectFit" />
              <text v-else class="boundless-org-no">{{ rowBadges[rowKey(r)].no }}</text>
              <text class="boundless-org-name">{{ rowBadges[rowKey(r)].short }}</text>
            </view>
          </view>
          <text class="boundless-dp-cell boundless-line" :title="'历史线路：' + (r.lines || []).join(' / ')">{{ r.lineNo || (r.lines || [])[0] || '—' }}</text>
          <text class="boundless-dp-cell boundless-org" :title="`${fmtNo(r.orgId)} · ${busModel(r.orgId) || '车型未知'}`">{{ fmtNo(r.orgId) }}</text>
          <text class="boundless-dp-cell boundless-record">{{ recordText(r) }}</text>
          <text class="boundless-dp-cell boundless-speed" :style="{ color: speedColor(r.maxSpeed) }">{{ r.maxSpeed }}<text class="boundless-dp-unit">km/h</text></text>
          <view class="boundless-dp-cell boundless-over">
            <view class="boundless-dp-cell-over-row">
              <text class="boundless-dp-badge" :style="speedStyle(r.maxSpeed)">⚡ {{ r.speedCount }}</text>
              <text class="boundless-dp-driver-tag" :style="tierStyle(r)">{{ tierOf(r).emoji }} {{ tierOf(r).label }}</text>
            </view>
          </view>
          <text class="boundless-dp-cell boundless-arrow">{{ expanded[rowKey(r)] ? '▴' : '▾' }}</text>
        </view>
        <view class="boundless-dp-item-detail" v-if="expanded[rowKey(r)]">
          <view
            class="boundless-dp-dcell"
            v-for="(c, i) in detailCells(r)"
            :key="i"
            :class="{ 'boundless-full': c.full }"
          >
            <text class="boundless-dp-dk">{{ c.k }}</text>
            <text class="boundless-dp-dv" :class="c.cls" :style="c.color ? { color: c.color } : null">{{ c.v }}</text>
          </view>
          <!-- 单车档案入口：按日行 → 该车跨日轨迹，无需切到「按车辆」再输编号 -->
          <view class="boundless-dp-open-profile" @click="openProfileFromRow(r)" title="查看该车跨日档案 / 调配记录 / 计划发车">
            <text>🚌 查看 {{ fmtNo(r.orgId) }} 完整档案</text>
            <text class="boundless-dp-open-arrow">›</text>
          </view>
        </view>
      </view>
    </scroll-view>

    <!-- 分页：上行统计/每页/跳页，下行翻页按钮+可横滑页码 -->
    <view class="boundless-dp-pager" v-if="pageCount > 1">
      <view class="boundless-dp-pg-top">
        <text class="boundless-dp-pg-info">共 {{ filteredCount }} 条 · 第 {{ page }} / {{ pageCount }} 页</text>
        <view class="boundless-dp-pg-size">
          <text>每页</text>
          <view v-for="n in pageSizeOpts" :key="n" class="boundless-dp-pg-size-opt" :class="{ 'boundless-on': pageSize === n }" @click="setSize(n)">{{ n }}</view>
        </view>
        <view class="boundless-dp-pg-jump">跳至<input class="boundless-dp-pg-jump-input" type="number" v-model="jumpPage" @confirm="doJump" />页</view>
      </view>
      <view class="boundless-dp-pg-nav">
        <view class="boundless-dp-pg-arrow" :class="{ 'boundless-dis': page <= 1 }" @click="gotoPage(page - 1)">‹ 上一页</view>
        <scroll-view class="boundless-dp-pg-nums" scroll-x>
          <view class="boundless-dp-pg-nums-inner">
            <view v-for="(p, i) in pageList" :key="i" class="boundless-dp-pg-num" :class="{ 'boundless-on': p === page, 'boundless-gap': p === '…' }" @click="gotoPage(p)">{{ p }}</view>
          </view>
        </scroll-view>
        <view class="boundless-dp-pg-arrow" :class="{ 'boundless-dis': page >= pageCount }" @click="gotoPage(page + 1)">下一页 ›</view>
      </view>
    </view>

    </block>

  </view>
</template>

<script>
import { copyTable } from "../utils/clipboard.ts"
import { formatBusNo, getBusModel, getAllVehicles, parseBusNo, onBusNumberReady } from "../utils/busNumber.ts"
import { APP_CONFIG } from '../config.js'
import { assetUrl } from "../utils/asset.ts"
import { SPEED_BANDS, speedBandOf } from "../utils/cityBus.ts"
import { companyOf } from "../utils/companies.ts"
import { PAGE_SIZE_OPTS, getPageSize, setPageSize, pageCount as calcPageCount, pageList as calcPageList, clampPage } from "../utils/pagination.ts"
import CopyPill from './CopyPill.vue'

// 必须以 / 开头：assetUrl() 用 BASE_URL 去尾部斜杠后直接拼接，缺前导 / 会拼成
// /boundless-whbisstatic/...（子路径部署下 404，静态兜底永远失效）
const PROFILE_URL = '/static/vehicle-ops/profile.json'
const ALL = '全部'

const CN_ORG = ['', '第一', '第二', '第三', '第四', '第五', '第六', '第七', '第八', '第九']
// 超速次数档位标签：与实时车辆面板的分档色独立，按「累计超速次数」评价驾驶风格
const DRIVER_TIERS = [
  { max: 0, label: '守规标兵', emoji: '😌', color: '#7f8aa3' },
  { max: 2, label: '偶尔飘一下', emoji: '🙂', color: '#38bdf8' },
  { max: 5, label: '有点上头', emoji: '😏', color: '#60a5fa' },
  { max: 10, label: '风驰电掣', emoji: '😎', color: '#a78bfa' },
  { max: 20, label: '秋名山车神', emoji: '🔥', color: '#fb923c' },
  { max: 49, label: '狂飙选手', emoji: '🔥', color: '#f87171' },
  { max: Infinity, label: '暴躁车神', emoji: '😱', color: '#ef4444' },
]
// 按累计超速次数匹配驾驶风格档位，返回标签、表情与颜色
function driverTierOf(n) {
  const v = Math.max(0, Number(n) || 0)
  return DRIVER_TIERS.find((t) => v <= t.max) || DRIVER_TIERS[DRIVER_TIERS.length - 1]
}

// 表头列 = 数据行概览格，顺序 / 样式类必须与 .dp-item-head 内的 .dp-cell 完全一致，
// 否则窄屏 flex-wrap 换行后会出现「列名对不上内容」的错位（原先排序胶囊被误认成表头）。
const COLUMNS = [
  { key: 'company', label: '营运公司', cls: 'boundless-company', title: '按徽标上的公司序号排序（一=1，二=2…）' },
  { key: 'lineNo', label: '线路号', cls: 'boundless-line', title: '按线路数字排序；纯字母线路按 A-Z 排序' },
  { key: 'orgId', label: '自编号', cls: 'boundless-org', title: '先按首位公司数字，再忽略 N/D/F 后的数字排序' },
  { key: 'recordedAt', label: '记录时间', cls: 'boundless-record' },
  { key: 'maxSpeed', label: '最高车速', cls: 'boundless-speed' },
  { key: 'speedCount', label: '今日超速', cls: 'boundless-over', title: '当天被抓到超速的累计次数' },
]

// 将接口或静态原始行规范化为统一字段，按需保留日期与记录时间
function normalize(r, daily = false) {
  return {
    orgId: r.orgId, lineNo: r.lineNo, company: r.company,
    maxSpeed: Number(r.maxSpeed) || 0, speedCount: Number(r.speedCount) || 0,
    onlineAt: r.onlineAt || '', offlineAt: r.offlineAt || '',
    departures: Number(r.departures) || 0, transfers: r.transfers || [], lines: r.lines || [],
    samples: Number(r.samples) || 0,
    date: daily ? (r.date || '') : '', recordedAt: daily ? (r.recordedAt || '') : '',
  }
}

export default {
  name: 'DataPanel',
  components: { CopyPill },
  // 初始化组件响应式数据，包括筛选、分页、车辆档案与分组状态
  data() {
    return {
      all: [],          // API：当前页；静态：全部
      localAll: [],     // 静态兜底的全量行
      apiMode: false,
      mode: 'day',     // 'day' 按日排名 / 'vehicle' 单车跨日档案
      vehicleQuery: '',
      profileFrom: '',  // 'day' = 从按日行进入档案，返回时回按日列表
      vehicleList: [],
      vehicleListLoading: false,
      // 三级分组展开状态（key: 公司名 / 公司名|线路号）
      expandedCompanies: {},
      expandedFleets: {},
      vehicleProfile: null,
      vehicleLoading: false,
      mapVersion: 0,   // 自编号映射就绪版本号，驱动 fmtNo/busModel 重渲染
      lineIndex: null, // 线路号 → { start, end }（集团 + 非集团全量线路，懒加载）
      allLineNos: [],  // 全量线路号（供筛选下拉，含无采样车的线路）
      stamp: '',
      speedLimit: 60,
      loading: false,
      keyword: '',
      fy: ALL, fm: ALL, fd: ALL, fc: ALL, fl: ALL,
      // 快捷档：全量 / 仅超速 / 仅调配（大线路配车多时先收敛）
      quick: 'all',
      yearOpts: [ALL], monthOpts: [ALL, '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'],
      dayOpts: [ALL], companyOpts: [ALL], lineOpts: [ALL], allDays: [],
      sortKey: 'maxSpeed', desc: true, columns: COLUMNS,
      total: 0, page: 1, pageSize: getPageSize(), pageSizeOpts: PAGE_SIZE_OPTS,
      // 折叠态
      filtersOpen: false,
      openGroups: { date: true, day: false, company: false, line: false },
      expanded: {},
      jumpPage: '',
      _bulk: false,
    }
  },
  computed: {
    // 档案里明确回填的字段数：公司 / 车型 / 最高车速 / 超速 / 发车 / 线路
    profileNewCount() {
      const p = this.vehicleProfile
      if (!p) return 0
      let n = 0
      if (p.company) n++
      if (this.busModel(p.orgId)) n++
      if (Number(p.maxSpeed) > 0) n++
      if (Number(p.totalSpeedCount) > 0) n++
      if (Number(p.totalDepartures) > 0) n++
      if ((p.days || []).length) n++
      return n
    },
    // 调配记录：优先用累计表完整历史（含配属变更检测），否则汇总各日，按 from|to|at 去重、时间倒序
    profileTransfers() {
      const p = this.vehicleProfile
      if (!p) return []
      const src = Array.isArray(p.transfers) && p.transfers.length
        ? p.transfers
        : (p.days || []).flatMap((d) => d.transfers || [])
      const seen = new Set()
      const out = []
      // 遍历调配记录，按起止车队与时间去重后汇总
      for (const t of src) {
        const k = `${t.from}|${t.to}|${t.at}`
        if (seen.has(k)) continue
        seen.add(k)
        out.push(t)
      }
      return out.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
    },
    // 根据模式返回当前页数据行：接口模式直接排序，静态模式先本地过滤再分页
    rows() {
      if (this.apiMode) return this.sortRows(this.all)
      return this.sortRows(this.localFiltered).slice((this.page - 1) * this.pageSize, this.page * this.pageSize)
    },
    // 按日期、公司、线路、快捷档与关键词过滤静态全量数据
    localFiltered() {
      const kw = this.keyword.trim().toLowerCase()
      return this.localAll.filter((r) => {
        if (this.fd !== ALL && r.date !== this.fd) return false
        if (this.fd === ALL && this.fy !== ALL && String(r.date).slice(0, 4) !== this.fy) return false
        if (this.fd === ALL && this.fm !== ALL && String(r.date).slice(5, 7) !== this.fm) return false
        if (this.fc !== ALL && r.company !== this.fc) return false
        if (this.fl !== ALL && r.lineNo !== this.fl && !(r.lines || []).includes(this.fl)) return false
        if (this.quick === 'speed' && !(Number(r.speedCount) > 0)) return false
        if (this.quick === 'transfer' && !(r.transfers || []).length) return false
        if (!kw) return true
        return String(r.orgId).includes(kw) || String(r.lineNo || '').includes(kw) ||
          (r.lines || []).some((l) => String(l).includes(kw)) || String(r.company || '').toLowerCase().includes(kw)
      })
    },
    // 返回当前筛选结果总数，接口模式直接取服务端返回的总数
    filteredCount() { return this.apiMode ? this.total : this.localFiltered.length },
    // 车辆列表按输入过滤：完整编号 / 纯数字 / 公司 / 线路
    groupLogo() { return assetUrl('/static/img/brand/logo.png') },
    // 按输入关键词过滤车辆清单，匹配自编号、车型、公司或线路
    filteredVehicles() {
      const kw = String(this.vehicleQuery || '').trim().toLowerCase()
      if (!kw) return this.vehicleList
      return this.vehicleList.filter((v) => {
        return String(v.orgId).includes(kw)
          || String(v.full || this.fmtNo(v.orgId)).toLowerCase().includes(kw)
          || String(v.model || '').toLowerCase().includes(kw)
          || String(v.company || '').toLowerCase().includes(kw)
          || String(v.lineNo || '').includes(kw)
      })
    },
    // 全部分组是否展开（驱动「展开/收起」按钮文案与图标）
    allGroupsOpen() {
      const groups = this.vehicleGroups
      if (!groups.length) return false
      return groups.every((c) => this.expandedCompanies[c.company])
    },
    // 三级分组：营运公司 → 车队（线路号）→ 车辆。基于过滤后的列表生成，搜索时自动收窄。
    vehicleGroups() {
      const groups = []
      const byCompany = new Map()
      // 遍历车辆清单，按营运公司与线路构建三级分组
      for (const v of this.filteredVehicles) {
        // 用统一短名作分组 key，避免「第一营运公司」/「有限责任公司一营运公司」拆成两组
        const short = this.shortCompany(v.company)
        const company = short
        let c = byCompany.get(company)
        // 公司分组不存在时新建并加入结果，便于后续车辆归入
        if (!c) {
          c = { company, short, companyNo: Number(v.companyNo) || 99, count: 0, fleets: [], keys: [] }
          byCompany.set(company, c)
          groups.push(c)
        }
        c.count++
        const line = String(v.lineNo || '').trim() || '未分配线路'
        if (!c._fm) c._fm = new Map()
        let f = c._fm.get(line)
        // 线路车队分组不存在时创建并挂到对应公司下
        if (!f) {
          f = { line, key: company + '|' + line, count: 0, buses: [] }
          c._fm.set(line, f)
          c.fleets.push(f)
        }
        f.count++
        f.buses.push(v)
      }
      // 公司按序号（1~9）排序，避免中文拼音把「第一公司」排到最后；车队按线路号自然排序
      groups.sort((a, b) => (a.companyNo - b.companyNo) || a.short.localeCompare(b.short, 'zh'))
      // 遍历公司分组，对车队按线路号排序并生成展开键
      for (const c of groups) {
        c.fleets.sort((a, b) => a.line.localeCompare(b.line, 'zh', { numeric: true }))
        c.keys = c.fleets.map((f) => c.company + '|' + f.line)
      }
      return groups
    },
    // 数据时次：统一中文格式「2026年11月27日 08:29:58 · 649 辆」，避免英文 Date.toString()
    stampTime() {
      if (!this.stamp) return '尚未同步'
      const d = new Date(this.stamp)
      if (isNaN(d.getTime())) return String(this.stamp)
      // 按北京时间显示（UTC+8），与采集端时刻口径一致
      const bj = new Date(d.getTime() + 8 * 3600 * 1000)
      // 定义两位补零函数，用于格式化北京时间的时分秒
      const p = (n) => String(n).padStart(2, '0')
      return `${bj.getUTCFullYear()}年${p(bj.getUTCMonth() + 1)}月${p(bj.getUTCDate())}日 ${p(bj.getUTCHours())}:${p(bj.getUTCMinutes())}:${p(bj.getUTCSeconds())}`
    },
    // 组合数据时次与记录条数，生成面板底部的时次文案
    stampText() {
      return `${this.stampTime} · 已记录 ${this.filteredCount} 次`
    },
    // 根据筛选总数和每页条数计算总页数
    pageCount() { return calcPageCount(this.filteredCount, this.pageSize) },
    // 根据总页数与当前页生成分页按钮的页码列表
    pageList() { return calcPageList(this.pageCount, this.page) },
    // 判断是否启用了任一筛选条件或搜索关键词
    hasFilter() {
      return this.fy !== ALL || this.fm !== ALL || this.fd !== ALL || this.fc !== ALL || this.fl !== ALL || !!this.keyword
    },
    // 生成日期筛选摘要，按年、月或全部日期展示
    dateSummary() {
      if (this.fy !== ALL && this.fm !== ALL) return this.fy + '年' + Number(this.fm) + '月'
      if (this.fy !== ALL) return this.fy + '年'
      if (this.fm !== ALL) return Number(this.fm) + '月'
      return '全部日期'
    },
    // 生成当前筛选条件摘要文案，依次展示日期、公司与线路
    filterSummary() {
      const bits = []
      if (this.fd !== ALL) bits.push(this.fd)
      else {
        if (this.fy !== ALL) bits.push(this.fy + '年')
        if (this.fm !== ALL) bits.push(Number(this.fm) + '月')
      }
      if (this.fc !== ALL) bits.push(this.shortCompany(this.fc))
      if (this.fl !== ALL) bits.push(this.fl + '路')
      return bits.length ? bits.join(' · ') : '全部数据'
    },
    // 当前页每行的公司徽标（与实时车辆面板同款：圆形序号 + 短名 / 非集团用公司自己的标）
    rowBadges() {
      const m = {}
      // 遍历当前页数据行，为每行生成对应的公司徽标信息
      for (const r of this.rows) {
        const no = this.companyNoOf(r)
        // 集团一至九公司使用统一序号徽标，其他公司使用自有徽标
        if (no >= 1 && no <= 9) {
          m[this.rowKey(r)] = { no, short: CN_ORG[no].replace(/^第/, '') + '公司', label: `武汉公交集团${CN_ORG[no]}营运公司`, foreign: false, logo: '' }
        } else {
          const c = companyOf({ no: r.lineNo, company: r.company })
          m[this.rowKey(r)] = { no: '', short: c.label, label: c.full, foreign: c.key !== 'JT', logo: assetUrl(c.logo) }
        }
      }
      return m
    },
  },
  watch: {
    // 关键词变化时回到第一页，并在接口模式下重新加载数据
    keyword() { if (this._bulk) return; this.page = 1; if (this.apiMode) this.load() },
    // 年份变化时重建日期选项、回到第一页并重新加载
    fy() { if (this._bulk) return; this.rebuildDayOpts(); this.page = 1; this.load() },
    // 月份变化时重建日期选项、回到第一页并重新加载
    fm() { if (this._bulk) return; this.rebuildDayOpts(); this.page = 1; this.load() },
    // 日期变化时回到第一页并重新加载数据
    fd() { if (this._bulk) return; this.page = 1; this.load() },
    // 公司变化时回到第一页并重新加载数据
    fc() { if (this._bulk) return; this.page = 1; this.load() },
    // 线路变化时回到第一页并重新加载数据
    fl() { if (this._bulk) return; this.page = 1; this.load() },
    // 快捷档变化时回到第一页并重新加载数据
    quick() { if (this._bulk) return; this.page = 1; this.load() },
    // 接口模式下页码变化时重新拉取对应页的数据
    page() { if (this.apiMode) this.load() },
    // 每页条数变化时回到第一页并重新加载数据
    pageSize() { this.page = 1; if (this.apiMode) this.load() },
  },
  // 组件挂载后加载数据，并监听编号映射与线路索引就绪
  mounted() {
    this.load()
    // 自编号映射加载完成后刷新车型显示（映射表懒加载，首次可能晚于面板挂载）
    onBusNumberReady(() => { this.mapVersion++ })
    this.loadLineIndex()
  },
  methods: {
    // 模式切换：按日 ↔ 按车辆（各自保留查询状态）
    switchMode(m) {
      if (this.mode === m) return
      this.mode = m
      this.profileFrom = ''
      // 进入车辆模式：自动加载车辆列表供选择（用户可能不知道自编号）
      if (m === 'vehicle' && !this.vehicleList.length) this.refreshVehicleList()
    },
    // 加载车辆清单（view=vehicles），供用户点选
    async refreshVehicleList() {
      this.vehicleListLoading = true
      try {
        // 第一步：从 buspedia 映射表取 2017 年及以后的车辆（约 7500 台，无论当前是否在运）
        let all = getAllVehicles().filter((v) => Number(v.batch || 0) >= 17)
        // 映射表尚未就绪时等待其加载完成后再重新取车辆清单
        if (!all.length) {
          // 映射表懒加载中：等就绪后再取一次
          await new Promise((resolve) => onBusNumberReady(resolve))
          all = getAllVehicles().filter((v) => Number(v.batch || 0) >= 17)
        }
        const CN = ['', '第一', '第二', '第三', '第四', '第五', '第六', '第七', '第八', '第九']
        const byId = new Map()
        // 遍历映射表车辆，按自编号建立车辆清单条目
        for (const v of all) {
          const no = Number(v.company)
          byId.set(v.orgId, {
            orgId: v.orgId,
            full: v.full,
            companyNo: no,
            company: no >= 1 && no <= 9 ? `武汉市公共交通集团${CN[no]}营运公司` : (no ? `第${no}营运公司` : '未知公司'),
            model: v.model || '',
            batch: v.batch || 0,
            lineNo: '', speedCount: 0, departures: 0, maxSpeed: 0, transferCount: 0, planTime: '',
          })
        }
        // 第二步：API 在运数据作为补充（线路 / 超速 / 发车），按 orgId 合并
        const api = APP_CONFIG.vehicleOpsApi
        // 配置了运营接口时，用实时在运数据补充车辆清单
        if (api) {
          try {
            const res = await fetch(`${api}?view=vehicles`, { cache: 'no-store' })
            // 接口请求成功时解析响应并合并车辆运营信息
            if (res.ok) {
              const j = await res.json()
              for (const op of (Array.isArray(j.vehicles) ? j.vehicles : [])) {
                const id = String(op.orgId || '')
                const base = byId.get(id)
                // 映射表已有该车时更新其线路、超速与发车等字段
                if (base) {
                  base.lineNo = op.lineNo || ''
                  base.speedCount = Number(op.speedCount) || 0
                  base.departures = Number(op.departures) || 0
                  base.maxSpeed = Number(op.maxSpeed) || 0
                  base.transferCount = Number(op.transferCount) || 0
                  base.planTime = op.planTime || ''
                } else {
                  // 映射表未收录的在运车也加入（避免遗漏）；批次未知按 99 归到末尾
                  // 公司名统一用标准格式，避免与映射表的车分成两个「第X公司」组
                  const c = Number(String(id).charAt(0)) || 0
                  const stdCompany = c >= 1 && c <= 9
                    ? `武汉市公共交通集团${CN[c]}营运公司`
                    : (op.company || '未知公司')
                  byId.set(id, {
                    orgId: id, full: this.fmtNo(id), companyNo: c,
                    company: stdCompany,
                    model: '', batch: 99,
                    lineNo: op.lineNo || '', speedCount: Number(op.speedCount) || 0,
                    departures: Number(op.departures) || 0, maxSpeed: Number(op.maxSpeed) || 0,
                    transferCount: Number(op.transferCount) || 0, planTime: op.planTime || '',
                  })
                }
              }
            }
          } catch (e) { console.warn('[DataPanel] 运营数据合并失败，仅显示映射表清单', e) }
        }
        // 预计算「已回填信息」数量：线路 / 最高车速 / 超速 / 发车，用于列表徽标
        for (const v of byId.values()) {
          v.newCount = (v.lineNo ? 1 : 0) + (Number(v.maxSpeed) > 0 ? 1 : 0)
            + (Number(v.speedCount) > 0 ? 1 : 0) + (Number(v.departures) > 0 ? 1 : 0)
        }
        // 冻结：上万条只读记录不做深度响应式代理，避免展开/折叠时卡顿
        this.vehicleList = Object.freeze(Array.from(byId.values()).map((v) => Object.freeze(v)))
      } catch (e) {
        console.warn('[DataPanel] 车辆列表加载失败', e)
        uni.showToast({ title: '车辆列表加载失败', icon: 'none' })
      } finally {
        this.vehicleListLoading = false
      }
    },
    // 按日行 → 单车档案：记住来路，返回时直接回到按日列表
    openProfileFromRow(r) {
      this.profileFrom = 'day'
      this.pickVehicle({ orgId: r.orgId })
    },
    // 从档案返回：按日入口回按日模式，车辆清单入口留在车辆模式
    closeProfile() {
      this.vehicleProfile = null
      // 从按日行进入车辆档案时，关闭档案后返回按日模式
      if (this.profileFrom === 'day') {
        this.profileFrom = ''
        this.mode = 'day'
      }
    },
    // 点列表项查档案
    pickVehicle(v) {
      this.vehicleQuery = this.fmtNo(v.orgId)
      this.loadVehicle(v.orgId)
    },
    // 三级分组展开/折叠
    toggleCompany(name) {
      this.$set ? this.$set(this.expandedCompanies, name, !this.expandedCompanies[name])
        : (this.expandedCompanies[name] = !this.expandedCompanies[name])
    },
    // 切换指定车队分组的展开与折叠状态
    toggleFleet(key) {
      this.$set ? this.$set(this.expandedFleets, key, !this.expandedFleets[key])
        : (this.expandedFleets[key] = !this.expandedFleets[key])
    },
    // 切换指定日期超速事件列表的展开与折叠状态
    toggleSpeedEvents(date) {
      this.$set ? this.$set(this.expandedSpeedDates, date, !this.expandedSpeedDates[date])
        : (this.expandedSpeedDates[date] = !this.expandedSpeedDates[date])
    },
    // 一键展开/收起全部分组
    toggleAllGroups() {
      // 性能：只展开公司级（线路级按需点开），一次性整体替换对象，避免逐 key 触发响应式与上千行同时渲染
      if (this._toggleLock) return
      this._toggleLock = true
      setTimeout(() => { this._toggleLock = false }, 250)
      const next = !this.allGroupsOpen
      const m = {}
      if (next) for (const c of this.vehicleGroups) m[c.company] = true
      this.expandedFleets = {}
      this.expandedCompanies = m
    },
    // 车辆档案查询：完整自编号 → 纯数字 orgId → API view=vehicle；也可直接传 orgId
    async loadVehicle(directOrgId) {
      const q = directOrgId || String(this.vehicleQuery || '').trim()
      // 查询内容为空时提示用户选择或输入自编号并中止
      if (!q) { uni.showToast({ title: '请选择或输入自编号', icon: 'none' }); return }
      const orgId = directOrgId || parseBusNo(q)
      if (!/^\d+$/.test(String(orgId))) { uni.showToast({ title: '自编号格式不正确', icon: 'none' }); return }
      this.vehicleLoading = true
      this.vehicleProfile = null
      try {
        const api = APP_CONFIG.vehicleOpsApi
        if (!api) throw new Error('未配置 API')
        const res = await fetch(`${api}?view=vehicle&orgId=${encodeURIComponent(orgId)}`, { cache: 'no-store' })
        if (!res.ok) throw new Error('HTTP ' + res.status)
        const p = await res.json()
        this.vehicleProfile = { ...p, orgId: p.orgId || orgId, days: Array.isArray(p.days) ? p.days : [] }
      } catch (e) {
        // 未捕获过营运数据的车辆（库中无记录 / 接口暂不可用）统一展示空档案，不当作错误
        console.warn('[DataPanel] 车辆档案暂无数据', e)
        this.vehicleProfile = { orgId, company: '', maxSpeed: 0, totalSpeedCount: 0, totalDepartures: 0, days: [] }
      } finally {
        this.vehicleLoading = false
      }
    },
    // 将纯数字自编号格式化为完整编号，依赖映射版本号触发刷新
    fmtNo(v) { void this.mapVersion; return formatBusNo(v) },
    // 按自编号查询车辆型号，依赖映射版本号触发刷新
    busModel(v) { void this.mapVersion; return getBusModel(v) },
    // 官方 planTime 为「yyyy-MM-dd HH:mm:ss」，面板只取 HH:mm；已经是 HH:mm 则原样返回
    planClock(t) {
      const s = String(t || '')
      return s.length >= 16 ? s.slice(11, 16) : s
    },
    // 公司短名统一为「武汉公交集团第X公司」，兼容两种原始数据格式：
    //   映射表：武汉市公共交通集团第一营运公司
    //   API：   武汉市公共交通集团有限责任公司三营运公司
    shortCompany(c) {
      const s = String(c || '')
      if (s.includes('蔡城')) return '蔡城客运'
      if (s.includes('木兰')) return '木兰客运'
      if (s.includes('汉奇')) return '汉奇客运'
      let m = s.match(/第([一二三四五六七八九])营运公司/)
      if (!m) m = s.match(/有限责任公司([一二三四五六七八九])营运公司/)
      if (m) return `武汉公交集团第${m[1]}公司`
      return s || '未知公司'
    },
    // 公司序号：与徽标上的数字同源，排序与展示必须一致
    companyNoOf(r) {
      const s = String((r && r.company) || '')
      const cn = s.match(/第([一二三四五六七八九])营运公司/) || s.match(/有限责任公司([一二三四五六七八九])营运公司/)
      if (cn) return '一二三四五六七八九'.indexOf(cn[1]) + 1
      const ar = s.match(/第([1-9])营运公司/)
      if (ar) return Number(ar[1])
      const d = String((r && r.orgId) || '').charAt(0)
      if (/[1-9]/.test(d)) return Number(d)
      return 99 // 非集团公司统一排最后，按名称排
    },
    // 自编号排序键：首位的公司数字优先，忽略 N/D/F，再比剩余数字
    orgSortKey(v) {
      const s = String(v || '')
      const d = s.charAt(0)
      const c = /[1-9]/.test(d) ? Number(d) : 99
      const rest = (/[1-9]/.test(d) ? s.slice(1) : s).replace(/[NDF]/gi, '')
      const nums = rest.match(/\d+/g)
      return { c, n: nums ? Number(nums.join('')) : 0, text: s }
    },
    // 线路排序键：含数字按数字比，纯字母线路按 A-Z 比
    lineSortKey(v) {
      const s = String(v || '')
      const nums = s.match(/\d+/g)
      return { hasNum: !!nums, n: nums ? Number(nums.join('')) : 0, text: s }
    },
    // 截取时间字符串的月日时分部分，用于紧凑展示
    shortTime(t) { return String(t || '—').slice(5) },
    // 拼接日期与记录时间，生成单行记录文案
    recordText(r) { return r.date ? `${r.date} ${r.recordedAt || ''}`.trim() : (r.recordedAt || '—') },
    // 车辆调配逻辑：同一台车（自编号 orgId 不变）在不同记录时间点出现在不同线路上，
    // 即视为发生调配。transfers 由采集端按「线路变化」生成：{from, to, at}。
    // 线路起终点索引：只取 start/end 两个字段，冻结避免响应式开销
    async loadLineIndex() {
      try {
        // 集团 + 非集团全量线路：筛选下拉必须列出所有线路号，不能只列「有采样车」的线路
        const files = ['/static/lines/lines.json', '/static/lines/foreign-lines.json']
        const lists = await Promise.all(files.map(async (f) => {
          try {
            const r = await fetch(assetUrl(f))
            return r.ok ? (await r.json()).lines || [] : []
          } catch (e) { return [] }
        }))
        const idx = {}
        // 遍历集团与非集团线路列表，逐条写入起终点索引
        for (const list of lists) {
          // 遍历单个线路列表条目，按线路号保存起终点信息
          for (const l of list) {
            if (l && l.no) idx[String(l.no)] = { start: l.start || '', end: l.end || '' }
          }
        }
        this.lineIndex = Object.freeze(idx)
        this.allLineNos = Object.freeze(Object.keys(idx))
        // 全量线路补全筛选项（API 的 lines 仅含按日表有采样的线路）
        const merged = [...new Set([...(this.lineOpts || []), ...this.allLineNos])]
        if (merged.length !== this.lineOpts.length) this.lineOpts = merged
      } catch (e) {
        console.warn('[DataPanel] 线路索引加载失败', e)
      }
    },
    // 营运方向：0 = 上行（起点→终点），1 = 下行（终点→起点）；未采到返回 ''
    dirText(r) {
      const d = r && r.dir
      if (d === 0 || d === '0') return '⬆️ 上行'
      if (d === 1 || d === '1') return '⬇️ 下行'
      return ''
    },
    // 根据营运方向返回对应的样式类名
    dirCls(r) {
      const d = r && r.dir
      if (d === 0 || d === '0') return 'boundless-d0'
      if (d === 1 || d === '1') return 'boundless-d1'
      return 'boundless-unknown'
    },
    // 线路走向：按方向排列起终点；方向未知时显示「起点 ⇄ 终点」
    routeText(r) {
      const no = String((r && (r.lineNo || (r.lines || [])[0])) || '')
      const l = no && this.lineIndex && this.lineIndex[no]
      if (!l || (!l.start && !l.end)) return ''
      const d = r.dir
      if (d === 1 || d === '1') return `${l.end || '—'} → ${l.start || '—'}`
      if (d === 0 || d === '0') return `${l.start || '—'} → ${l.end || '—'}`
      return `${l.start || '—'} ⇄ ${l.end || '—'}`
    },
    // 将车辆调配记录拼接为可读的多行说明文案
    transferText(r) {
      const list = Array.isArray(r.transfers) ? r.transfers : []
      if (!list.length) return '无调配'
      return list.map((t) => `从 ${t.from || '—'} 车队调至 ${t.to || '—'} 车队（${t.at || '时间未知'}）`).join('\n')
    },
    // 详情只渲染有内容的项：空值不再显示「—」占位置。
    // 半宽字段两两成对（记录/型号 + 方向/超速），通栏字段（走向/调配）独占一行，避免出现空半格。
    detailCells(r) {
      const out = []
      const record = this.recordText(r)
      if (record && record !== '—') out.push({ k: '记录时间', v: record })
      if (r.planTime) out.push({ k: '计划发车', v: this.planClock(r.planTime), cls: 'boundless-dp-plan' })
      const model = this.busModel(r.orgId)
      if (model) out.push({ k: '车辆型号', v: model })
      out.push({ k: '营运方向', v: this.dirText(r) || '待采集', cls: 'boundless-dp-dir ' + this.dirCls(r) })
      const t = this.tierOf(r)
      out.push({ k: '超速情况', v: `${r.speedCount} 次 · ${t.emoji} ${t.label}`, color: t.color })
      const route = this.routeText(r)
      if (route) out.push({ k: '线路走向', v: route, full: true })
      out.push({ k: '车辆调配', v: this.transferText(r), full: true })
      return out
    },
    // 按车速档位返回对应的主题颜色
    speedColor(v) { return SPEED_BANDS[speedBandOf(v)].color },
    // 根据是否超速生成车速标签的文字色与背景色样式
    speedStyle(v) {
      const c = this.speedColor(v)
      return { color: v > this.speedLimit ? '#fff' : c, background: v > this.speedLimit ? c : 'rgba(120,160,220,0.12)' }
    },
    // 按数据行的超速次数匹配驾驶风格档位
    tierOf(r) { return driverTierOf(r.speedCount) },
    // 按驾驶风格档位生成边框与背景色样式
    tierStyle(r) {
      const t = this.tierOf(r)
      return { color: t.color, borderColor: t.color + '66', background: t.color + '1f' }
    },

    // 折叠交互
    toggleGroup(k) { this.openGroups = { ...this.openGroups, [k]: !this.openGroups[k] } },
    // 按日期与自编号生成数据行的唯一标识键
    rowKey(r) { return (r.date || '') + '|' + r.orgId },
    // 切换指定数据行的展开与折叠状态
    toggleRow(r) {
      const k = this.rowKey(r)
      this.expanded = { ...this.expanded, [k]: !this.expanded[k] }
    },
    // 仅在合法档位范围内切换快捷筛选条件
    setQuick(q) {
      if (q !== 'all' && q !== 'speed' && q !== 'transfer') return
      this.quick = q
    },
    // 批量重置所有筛选条件与页码，并重新加载数据
    resetFilters() {
      this._bulk = true
      this.fy = this.fm = this.fd = this.fc = this.fl = ALL
      this.quick = 'all'
      this.keyword = ''
      this._bulk = false
      this.page = 1
      this.rebuildDayOpts()
      this.load()
    },

    // 将当前筛选条件拼装为接口查询参数对象
    queryParams(extra = {}) {
      const q = {
        view: 'daily', page: this.page, pageSize: this.pageSize,
        keyword: this.keyword.trim(),
        ...extra,
      }
      if (this.fd !== ALL) q.date = this.fd
      else {
        if (this.fy !== ALL) q.year = this.fy
        if (this.fm !== ALL) q.month = this.fm
      }
      if (this.fc !== ALL) q.company = this.fc
      if (this.fl !== ALL) q.line = this.fl
      if (this.quick === 'speed') q.speedOnly = '1'
      if (this.quick === 'transfer') q.transferOnly = '1'
      return q
    },
    // load() 返回这次是否真的拿到了数据（API 或静态兜底任一成功即算成功），供 onSync 判断；
    // tryStatic 是最后一级兜底，不向外抛异常——本机没有这份静态备份、线上环境更是必然没有
    // （README 已写明 profile.json 只是本机备份，不入库不部署），这是正常场景，不该报「失败」。
    async load() {
      const api = APP_CONFIG.vehicleOpsApi
      // 定义静态档案兜底加载函数，读取失败时返回假而不抛异常
      const tryStatic = async () => {
        this.apiMode = false
        try {
          const r = await fetch(assetUrl(PROFILE_URL), { cache: 'no-store' })
          if (!r.ok) throw new Error('HTTP ' + r.status)
          const j = await r.json()
          // 静态 profile.json 是「每车一条」的累计档案，没有按日明细。统一挂到最新采集日，
          // 否则 normalize() 给静态行的 date 是空串，任何具体年/月/日过滤都会把行全清空——
          // 这正是「只有全部年/全部月才有数据，其余年月无效」的根因。
          const days = Array.isArray(j.days) ? j.days : []
          const latestDay = days.length ? days[days.length - 1] : String(j.updated || '').slice(0, 10)
          this.localAll = Object.values(j.buses || {}).map((b) => {
            const row = normalize(b)
            row.date = latestDay
            return row
          })
          this.stamp = j.updated || ''
          this.speedLimit = j.speedLimit || 60
          this.allDays = days
          // 静态档案没有服务端下发的 companies/lines 列表，从实际行里提取，
          // 否则筛选下拉只剩「全部公司 / 全部线路」，缺其他公司选项。
          const companies = [...new Set(this.localAll.map((x) => x.company).filter(Boolean))]
          const lines = [...new Set(this.localAll.reduce((acc, x) => acc.concat([x.lineNo], x.lines || []), []).filter(Boolean))]
          this.rebuildOptions(this.allDays, companies, lines)
          return true
        } catch (e) {
          console.warn('[DataPanel] 静态读取失败', e)
          return false
        }
      }
      if (!api) return tryStatic()
      const q = this.queryParams()
      const qs = Object.keys(q).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(q[k])}`).join('&')
      try {
        const r = await fetch(`${api}?${qs}`, { cache: 'no-store' })
        if (!r.ok) throw new Error('HTTP ' + r.status)
        const j = await r.json()
        if (!Array.isArray(j.rows)) return tryStatic()
        this.apiMode = true
        this.all = j.rows.map((r2) => normalize(r2, true))
        this.total = Number(j.total) || this.all.length
        this.stamp = j.updated || ''
        this.allDays = j.days || []
        this.rebuildOptions(this.allDays, j.companies || [], j.lines || [])
        return true
      } catch (e) {
        console.warn('[DataPanel] API 读取失败，回退静态资产', e)
        return await tryStatic()
      }
    },
    // 根据返回数据重建年、公司与线路筛选项，并刷新日期选项
    rebuildOptions(days, companies, lines) {
      const years = [...new Set(days.map((d) => String(d).slice(0, 4)))].sort().reverse()
      this.yearOpts = [ALL, ...years]
      this.companyOpts = [ALL, ...companies.slice().sort((a, b) => {
        const na = this.companyNoOf({ company: a }), nb = this.companyNoOf({ company: b })
        return (na - nb) || String(a).localeCompare(String(b), 'zh')
      })]
      // 下拉必须列全量线路（含没有采样车、从未出现在按日表的线路），
      // 否则「没超速的线路」连线路号都看不到，无法筛选。
      const allLines = [...new Set([...lines, ...this.allLineNos])]
      this.lineOpts = [ALL, ...allLines.slice().sort((a, b) => {
        const ka = this.lineSortKey(a), kb = this.lineSortKey(b)
        if (ka.hasNum !== kb.hasNum) return ka.hasNum ? -1 : 1
        return (ka.hasNum && kb.hasNum ? (ka.n - kb.n) : ka.text.localeCompare(kb.text, 'en', { sensitivity: 'base' })) || ka.text.localeCompare(kb.text)
      })]
      this.rebuildDayOpts()
    },
    // 按年月筛选重建日期选项，并校正已失效的当前筛选值
    rebuildDayOpts() {
      let list = this.allDays
      if (this.fy !== ALL) list = list.filter((d) => String(d).startsWith(this.fy + '-'))
      if (this.fm !== ALL) list = list.filter((d) => String(d).slice(5, 7) === this.fm)
      this.dayOpts = [ALL, ...list]
      if (!this.dayOpts.includes(this.fd)) this.fd = ALL
      if (!this.companyOpts.includes(this.fc)) this.fc = ALL
      if (!this.lineOpts.includes(this.fl)) this.fl = ALL
    },
    // 选择年份并清除具体日期
    pickYear(v) { this.fy = v; this.fd = ALL },
    // 选择月份并清除具体日期
    pickMonth(v) { this.fm = v; this.fd = ALL },
    // 选择具体日期
    pickDay(v) { this.fd = v },
    // 选择营运公司
    pickCompany(v) { this.fc = v },
    // 选择线路
    pickLine(v) { this.fl = v },
    // 手动同步数据，并提示同步成功或保留上次数据
    async onSync() {
      this.loading = true
      try {
        const ok = await this.load()
        uni.showToast({
          title: ok ? '🔄 已同步' : '暂无可用数据源，已保留上次数据',
          icon: 'none',
        })
      } catch (e) {
        console.warn('[DataPanel] 同步时发生意外错误', e)
        uni.showToast({ title: '同步失败，已保留上次数据', icon: 'none' })
      } finally {
        this.loading = false
      }
    },
    // 点击表头时切换排序字段，或切换升序与降序
    onSort(key) {
      if (this.sortKey === key) this.desc = !this.desc
      else { this.sortKey = key; this.desc = true }
    },
    // 按当前排序字段对数据行排序，公司与线路等字段使用专用规则
    sortRows(list) {
      const key = this.sortKey
      const dir = this.desc ? -1 : 1
      return [...list].sort((a, b) => {
        const av = a[key] || '', bv = b[key] || ''
        // 按公司序号排序，外部公司统一排在最后
        if (key === 'company') {
          // 公司序号和徽标数字同源；无序号（外部公司）排最后
          const na = this.companyNoOf(a), nb = this.companyNoOf(b)
          return ((na - nb) || String(av).localeCompare(String(bv), 'zh')) * dir
        }
        // 按线路号排序，数字线路优先并按数值比较，纯字母按字母序
        if (key === 'lineNo') {
          const ka = this.lineSortKey(av), kb = this.lineSortKey(bv)
          // 数字线路优先；都含数字按数值排；纯字母线路按 A-Z / Z-A
          if (ka.hasNum !== kb.hasNum) return ka.hasNum ? -1 : 1
          if (ka.hasNum && kb.hasNum && ka.n !== kb.n) return (ka.n - kb.n) * dir
          return ka.text.localeCompare(kb.text, 'en', { sensitivity: 'base' }) * dir
        }
        // 按自编号排序，先比首位公司数字，再忽略字母比数值
        if (key === 'orgId') {
          const ka = this.orgSortKey(av), kb = this.orgSortKey(bv)
          return ((ka.c - kb.c) || (ka.n - kb.n) || ka.text.localeCompare(kb.text)) * dir
        }
        if (key === 'recordedAt') return String((a.date || '') + av).localeCompare(String((b.date || '') + bv)) * dir
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir
        return String(av).localeCompare(String(bv)) * dir
      })
    },
    // 将一行数据转换为导出表格所需的列数组
    exportRows(r) {
      return [
        r.company || '', r.lineNo || (r.lines || [])[0] || '', this.fmtNo(r.orgId),
        this.busModel(r.orgId) || '', this.recordText(r), String(r.maxSpeed),
        String(r.speedCount), this.transferText(r).replace(/\n/g, '; '),
      ]
    },
    // 复制当前筛选结果为表格，接口模式下先尝试拉取全量数据
    async onCopy() {
      const columns = ['所属营运公司', '营运线路号', '自编号', '车辆型号', '记录时间', '最高车速', '超速次数', '车辆调配记录']
      let list = []
      // 接口模式下先请求全量数据，再用于导出
      if (this.apiMode) {
        const q = this.queryParams({ all: '1' })
        delete q.page; delete q.pageSize
        const qs = Object.keys(q).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(q[k])}`).join('&')
        try {
          const res = await fetch(`${APP_CONFIG.vehicleOpsApi}?${qs}`, { cache: 'no-store' })
          const j = await res.json()
          list = (j.rows || []).map((r) => normalize(r, true))
        } catch (e) { console.warn('[DataPanel] 导出全量失败，回退当前页', e) }
      }
      if (!list.length) list = this.apiMode ? this.all : this.localFiltered
      const rows = this.sortRows(list).map((r) => this.exportRows(r))
      const scope = this.fd !== ALL ? this.fd : (this.fc !== ALL ? this.fc : (this.fl !== ALL ? this.fl + ' 路' : '全部数据'))
      copyTable({ title: `武汉公交营运数据 ${scope} ${this.stampText}`, columns, rows })
    },
    // 跳转到指定页，并将页码夹到有效范围内
    gotoPage(p) {
      const target = clampPage(p, this.pageCount)
      if (target === this.page) return
      this.page = target
      this.jumpPage = ''
    },
    // 读取跳转输入框中的页码并执行跳转
    doJump() {
      const n = Number(this.jumpPage)
      if (!n) return
      this.gotoPage(n)
    },
    // 切换每页条数并回到第一页
    setSize(n) { this.pageSize = setPageSize(n); this.page = 1 },
  },
}
</script>

<style scoped>
.boundless-dp-body { width: 100%; color: #e8edf6; }
/* 顶部 */
.boundless-dp-stat { display: flex; align-items: center; gap: 14rpx; min-width: 0; flex-wrap: wrap; }
.boundless-dp-stat-badge { display: inline-flex; align-items: center; gap: 8rpx; padding: 6rpx 16rpx; border-radius: 999rpx; background: rgba(34, 197, 94, 0.12); border: 1px solid rgba(34, 197, 94, 0.45); flex-shrink: 0; }
.boundless-dp-stat-dot { width: 12rpx; height: 12rpx; border-radius: 50%; background: #22c55e; box-shadow: 0 0 8rpx #22c55e; animation: dp-pulse 1.6s ease-in-out infinite; }
@keyframes dp-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
.boundless-dp-stat-lbl { font-size: 20rpx; color: #86efac; }
.boundless-dp-stat-num { font-size: 30rpx; font-weight: 700; color: #4ade80; line-height: 1; }
.boundless-dp-stat-unit { font-size: 20rpx; color: #86efac; }
.boundless-dp-stamp { font-size: 19rpx; color: #9aa6bd; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.boundless-dp-ops { display: flex; align-items: center; gap: 12rpx; flex: 0 0 auto; }
/* 模式切换：统一工具栏——左 模式+统计，右 导出+同步；底边细线保留但调浅，避免压数据 */
.boundless-dp-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10rpx 16rpx; padding: 6rpx 0 12rpx; }
.boundless-dp-tb-left { display: flex; align-items: center; flex-wrap: wrap; gap: 12rpx 18rpx; min-width: 0; }
.boundless-dp-mode { display: inline-flex; padding: 3rpx; border-radius: 999rpx; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); }
.boundless-dp-mode-tab { padding: 8rpx 22rpx; border-radius: 999rpx; color: #9aa6bd; font-size: 21rpx; cursor: pointer; white-space: nowrap; transition: background .15s, color .15s; }
.boundless-dp-mode-tab:hover { color: #e8edf6; }
.boundless-dp-mode-tab.boundless-on { background: var(--ac); color: #fff; box-shadow: 0 2rpx 8rpx rgba(0,0,0,0.3); }
.boundless-dp-sync { display: inline-flex; align-items: center; gap: 6rpx; height: 48rpx; padding: 0 18rpx; border-radius: 999rpx; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); color: #e8edf6; font-size: 20rpx; cursor: pointer; white-space: nowrap; box-sizing: border-box; transition: background .15s, border-color .15s; }
.boundless-dp-sync:hover { background: rgba(120,160,220,0.2); border-color: rgba(120,160,220,0.4); }
.boundless-dp-sync-ico { font-size: 24rpx; line-height: 1; }
.boundless-dp-sync.boundless-busy { opacity: .7; pointer-events: none; }
.boundless-dp-sync.boundless-busy .boundless-dp-sync-ico { animation: dv-spin 0.9s linear infinite; }
/* 车辆档案模式 */
.boundless-dp-vehicle { padding-bottom: 8rpx; }
.boundless-dv-search { display: flex; align-items: center; gap: 12rpx; }
.boundless-dv-search .boundless-dp-search { flex: 1 1 auto; }
.boundless-dv-btn { flex: 0 0 auto; padding: 0 30rpx; height: 68rpx; line-height: 68rpx; border-radius: 18rpx; background: var(--ac); color: #fff; font-size: 22rpx; cursor: pointer; }
.boundless-dv-empty, .boundless-dv-loading { display: flex; flex-direction: column; align-items: center; padding: 50rpx 24rpx; color: #9aa6bd; font-size: 22rpx; }
.boundless-dv-empty-sub { margin-top: 10rpx; font-size: 19rpx; color: #6b7891; }
/* 车辆选择列表 */
.boundless-dv-list-wrap { padding-top: 4rpx; }
.boundless-dv-list-head { display: flex; justify-content: space-between; align-items: center; font-size: 20rpx; color: #9aa6bd; padding: 8rpx 0 14rpx; font-weight: 500; }
.boundless-dv-pick-list { max-height: 46vh; overflow-y: auto; }
/* 三级分组头 */
.boundless-dv-grp { border-bottom: 1rpx solid rgba(255,255,255,0.05); }
.boundless-dv-grp-l2 { padding-left: 24rpx; }
.boundless-dv-grp-head { display: flex; align-items: center; gap: 10rpx; padding: 14rpx 12rpx; background: rgba(255,255,255,0.03); cursor: pointer; transition: background .15s; }
.boundless-dv-grp-l2 .boundless-dv-grp-head { background: rgba(255,255,255,0.015); }
.boundless-dv-grp-arrow { flex: 0 0 auto; color: var(--ac-hi); font-size: 20rpx; width: 24rpx; }
.boundless-dv-grp-logo { width: 34rpx; height: 34rpx; margin-right: 10rpx; flex-shrink: 0; border-radius: 50%; box-shadow: 0 2rpx 8rpx rgba(0,0,0,0.3); }
.boundless-dv-grp-name { flex: 0 1 auto; min-width: 0; font-size: 23rpx; font-weight: 700; color: #e8edf6; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.boundless-dv-grp-count { flex: 0 0 auto; margin-left: auto; font-size: 19rpx; color: #9aa6bd; font-weight: 500; }
.boundless-dv-list-ops { display: flex; gap: 10rpx; }
.boundless-dv-list-ops .boundless-dv-op-btn { padding: 8rpx 16rpx; }
/* 展开/收起、刷新：胶囊按钮（图标 + 文案），与全站玻璃风一致 */
.boundless-dv-op-btn { display: inline-flex; align-items: center; gap: 6rpx; padding: 8rpx 18rpx; border-radius: 999rpx; background: rgba(255,255,255,0.05); border: 1rpx solid rgba(255,255,255,0.08); cursor: pointer; transition: background 0.16s, border-color 0.16s; }
.boundless-dv-op-btn:hover { background: rgba(var(--ac-rgb), 0.16); border-color: rgba(var(--ac-rgb), 0.45); }
.boundless-dv-op-ico { font-size: 22rpx; color: var(--ac-hi); line-height: 1; }
.boundless-dv-op-txt { font-size: 20rpx; color: rgba(255,255,255,0.82); white-space: nowrap; font-weight: 500; }
.boundless-dv-op-ico.boundless-spin { display: inline-block; animation: dv-spin 1s linear infinite; }
@keyframes dv-spin { to { transform: rotate(360deg); } }
.boundless-dv-pick { display: flex; align-items: center; gap: 12rpx; padding: 14rpx 12rpx 14rpx 48rpx; border-bottom: 1rpx solid rgba(255,255,255,0.04); cursor: pointer; transition: background .15s; }
.boundless-dv-pick:hover { background: rgba(255,255,255,0.03); }
.boundless-dv-pick-left { flex: 0 0 auto; display: flex; flex-direction: column; gap: 4rpx; }
.boundless-dv-pick-no { font-size: 25rpx; font-weight: 700; color: var(--ac-hi); letter-spacing: 0.5rpx; }
.boundless-dv-pick-model { font-size: 21rpx; color: #9aa6bd; font-weight: 500; }
.boundless-dv-pick-right { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; align-items: flex-end; }
.boundless-dv-pick-line { font-size: 21rpx; color: rgba(255,255,255,0.8); font-weight: 500; }
.boundless-dv-pick-company { font-size: 20rpx; color: #9aa6bd; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.boundless-dv-pick-arrow { flex: 0 0 auto; font-size: 27rpx; color: #9aa6bd; font-weight: 600; }
.boundless-dv-head { padding: 18rpx 0 14rpx; border-bottom: 1rpx solid rgba(255,255,255,0.08); }
.boundless-dv-back { display: inline-flex; align-items: center; gap: 8rpx; padding: 8rpx 16rpx; margin-bottom: 14rpx; border-radius: 999rpx; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); color: #c4cddd; font-size: 20rpx; cursor: pointer; transition: background .15s, border-color .15s; }
.boundless-dv-back:hover { background: rgba(var(--ac-rgb), 0.12); border-color: rgba(var(--ac-rgb), 0.35); }
.boundless-dv-back-ico { font-size: 25rpx; line-height: 1; color: var(--ac-hi); }
.boundless-dv-new-badge { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; min-width: 28rpx; height: 28rpx; padding: 0 7rpx; border-radius: 999rpx; background: #22c55e; color: #04140a; font-size: 18rpx; font-weight: 800; line-height: 1; box-shadow: 0 2rpx 6rpx rgba(34,197,94,0.35); }
.boundless-dv-transfer-badge { flex: 0 0 auto; display: inline-flex; align-items: center; padding: 0 10rpx; height: 28rpx; border-radius: 999rpx; background: rgba(168,85,247,0.14); border: 1rpx solid rgba(168,85,247,0.3); color: #d8b4fe; font-size: 18rpx; font-weight: 700; line-height: 1; white-space: nowrap; }
.boundless-dv-stat-transfer { color: #d8b4fe; font-weight: 700; }
.boundless-dv-transfer-log { margin-top: 16rpx; padding: 14rpx 18rpx; border-radius: 14rpx; background: rgba(168,85,247,0.06); border: 1px solid rgba(168,85,247,0.15); }
.boundless-dv-tl-title { font-size: 20rpx; font-weight: 700; color: #d8b4fe; margin-bottom: 10rpx; }
/* 调配写成完整句子，避免只给两个孤立徽标看不出「从哪调去哪」 */
.boundless-dv-tl-row { display: flex; align-items: baseline; gap: 14rpx; flex-wrap: wrap; padding: 10rpx 0;
  border-top: 1rpx solid rgba(168,85,247,0.1); }
.boundless-dv-tl-date { flex: 0 0 auto; color: #9aa6bd; font-size: 18rpx; font-variant-numeric: tabular-nums; }
.boundless-dv-tl-desc { flex: 1 1 320rpx; min-width: 0; font-size: 21rpx; font-weight: 600; color: rgba(255,255,255,0.82); line-height: 1.55; }
.boundless-dv-tl-from { color: #c4b5fd; font-weight: 800; }
.boundless-dv-tl-to { color: #67e8f9; font-weight: 800; }
.boundless-dv-title { font-size: 34rpx; font-weight: 800; color: var(--ac-hi); letter-spacing: 1rpx; }
.boundless-dv-meta { display: block; font-size: 21rpx; color: #9aa6bd; margin-top: 8rpx; font-weight: 500; }
.boundless-dv-tags { display: flex; flex-wrap: wrap; gap: 8rpx; margin-top: 10rpx; }
.boundless-dv-line-tag { display: inline-block; padding: 5rpx 16rpx; border-radius: 999rpx; background: rgba(var(--ac-rgb), 0.14); color: var(--ac-hi); font-size: 19rpx; font-weight: 600; }
.boundless-dv-plan-tag { display: inline-block; padding: 5rpx 16rpx; border-radius: 999rpx; background: rgba(251,191,36,0.12); border: 1rpx solid rgba(251,191,36,0.28); color: #fcd34d; font-size: 19rpx; font-weight: 600; }
.boundless-dv-pick-plan { color: #fcd34d; font-size: 19rpx; font-weight: 600; }
.boundless-dv-stats { display: flex; flex-wrap: wrap; gap: 10rpx 22rpx; margin-top: 14rpx; font-size: 20rpx; color: rgba(255,255,255,0.78); font-weight: 500; }
.boundless-dv-timeline { max-height: 46vh; overflow-y: auto; margin-top: 12rpx; padding: 0 2rpx; }
/* ── 每日卡片（重设计 2026-11-30）────────────────────────── */
.boundless-dv-day {
  margin-bottom: 12rpx;
  padding: 16rpx 18rpx 14rpx;
  border-radius: 20rpx;
  background: rgba(255,255,255,0.03);
  border: 1rpx solid rgba(255,255,255,0.06);
  transition: background 0.15s;
}
.boundless-dv-day-expandable { cursor: pointer; }
.boundless-dv-day-expandable:active { background: rgba(120, 160, 220, 0.14); }
/* 行1：日期 + 线路徽标 + 在线时段 */
.boundless-dv-dh-row1 { display: flex; align-items: center; gap: 10rpx; margin-bottom: 14rpx; }
.boundless-dv-date2 { font-size: 27rpx; font-weight: 800; color: #e8edf6; letter-spacing: 0.5rpx;
  font-variant-numeric: tabular-nums; flex-shrink: 0; }
.boundless-dv-line-badge { flex-shrink: 0; height: 36rpx; line-height: 36rpx; padding: 0 16rpx;
  border-radius: 999rpx; font-size: 22rpx; font-weight: 700;
  background: linear-gradient(135deg, var(--ac), var(--ac-2, var(--ac)));
  color: #0b1020; box-shadow: 0 2rpx 8rpx rgba(var(--ac-rgb), 0.3); }
.boundless-dv-dir-badge { flex-shrink: 0; height: 32rpx; line-height: 32rpx; padding: 0 12rpx;
  border-radius: 20rpx; font-size: 19rpx; font-weight: 700; letter-spacing: 0.5rpx; }
.boundless-dv-dir-up  { background: rgba(34,211,238,0.18); color: #22d3ee; }
.boundless-dv-dir-dn  { background: rgba(244,63,94,0.18);  color: #f43f5e; }
.boundless-dv-online-range { margin-left: auto; font-size: 21rpx; color: rgba(255,255,255,0.38);
  font-variant-numeric: tabular-nums; white-space: nowrap; flex-shrink: 0; font-weight: 500; }
/* 行2：数据徽标组 */
.boundless-dv-dh-row2 { display: flex; align-items: center; gap: 10rpx; flex-wrap: wrap; }
.boundless-dv-stat-badge { display: inline-flex; align-items: center; gap: 5rpx;
  height: 44rpx; padding: 0 16rpx; border-radius: 999rpx;
  font-size: 22rpx; border: 1rpx solid transparent; background: rgba(255,255,255,0.04); transition: background .15s; }
.boundless-dv-sb-val  { font-weight: 800; font-variant-numeric: tabular-nums; font-size: 22rpx; }
.boundless-dv-sb-unit { font-size: 18rpx; font-weight: 400; opacity: 0.7; }
.boundless-dv-sb-ico  { font-size: 21rpx; }
.boundless-dv-sb-caret { font-size: 17rpx; opacity: 0.6; margin-left: 2rpx; }
/* 最高速徽标：边框颜色由 speedColor 动态注入，背景跟随 */
.boundless-dv-sb-speed { background: rgba(255,255,255,0.04); border-color: rgba(255,255,255,0.08); }
/* 超速徽标：有超速=红，无超速=暗 */
.boundless-dv-sb-hot  { background: rgba(239,68,68,0.12); border-color: rgba(239,68,68,0.25);
  color: #ef4444; }
.boundless-dv-sb-zero { background: rgba(255,255,255,0.03); color: rgba(255,255,255,0.3); }
/* 样本数徽标 */
.boundless-dv-sb-samples { background: rgba(255,255,255,0.03); color: rgba(255,255,255,0.4); border-color: rgba(255,255,255,0.06); }
/* 调配徽标 */
.boundless-dv-sb-transfer { background: rgba(167,139,250,0.12); border-color: rgba(167,139,250,0.22);
  color: #a78bfa; }
/* 旧 dv-day-head / dv-date / dv-line / dv-speed / dv-count 保留兼容（其他地方若引用不报错） */
.boundless-dv-day-head { display: flex; align-items: center; gap: 12rpx; flex-wrap: wrap; font-size: 21rpx; }
.boundless-dv-date { font-weight: 700; color: #e8edf6; }
.boundless-dv-line { color: rgba(var(--ac-rgb), 0.9); }
.boundless-dv-speed { margin-left: auto; }
.boundless-dv-count { color: #9aa6bd; font-weight: 500; }
.boundless-dv-count.boundless-hot { color: #ef4444; font-weight: 700; }
.boundless-dv-transfer { display: flex; gap: 10rpx; margin-top: 12rpx; font-size: 20rpx; color: #c4b5fd; line-height: 1.5; padding: 8rpx 12rpx; border-radius: 14rpx; background: rgba(168,85,247,0.06); }
/* ── 超速事件明细（重设计 2026-11-30）──────────────────── */
.boundless-dv-se-list { margin-top: 14rpx; border-top: 1rpx solid rgba(239,68,68,0.12);
  padding-top: 12rpx; }
.boundless-dv-se-row { display: flex; align-items: center; gap: 14rpx; padding: 8rpx 0; }
.boundless-dv-se-row:not(:last-child) { border-bottom: 1rpx solid rgba(255,255,255,0.04); }
/* 时间：MM-DD HH:MM，等宽 */
.boundless-dv-se-time { flex-shrink: 0; min-width: 120rpx; font-size: 23rpx;
  font-variant-numeric: tabular-nums; color: rgba(255,255,255,0.65); font-weight: 500; }
/* 速度：大号，颜色动态 */
.boundless-dv-se-speed { flex-shrink: 0; font-size: 27rpx; font-weight: 800;
  font-variant-numeric: tabular-nums; }
.boundless-dv-se-unit { font-size: 18rpx; font-weight: 400; opacity: 0.7; }
/* 线路徽标（小型） */
.boundless-dv-se-line-badge { flex-shrink: 0; height: 30rpx; line-height: 30rpx; padding: 0 12rpx;
  border-radius: 999rpx; font-size: 19rpx; font-weight: 700;
  background: linear-gradient(135deg, var(--ac), var(--ac-2, var(--ac)));
  color: #0b1020; box-shadow: 0 2rpx 6rpx rgba(var(--ac-rgb), 0.3); }
.boundless-dv-tk { flex: 0 0 auto; padding: 3rpx 12rpx; border-radius: 14rpx; background: rgba(120,160,220,0.1); color: rgba(255,255,255,0.7); font-size: 19rpx; font-weight: 600; }
.boundless-dv-tv { min-width: 0; font-size: 20rpx; }
.boundless-dp-mini { padding: 8rpx 18rpx; border-radius: 999rpx; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); color: #e8edf6; font-size: 20rpx; cursor: pointer; white-space: nowrap; transition: background .15s, border-color .15s; }

/* 筛选条 */
/* 快捷筛选：胶囊分段控制——把「全部/仅超速/仅调配」三档收进同一胶囊容器，
   视觉上是一组互斥切换，而不是三枚散落的 chip，避免在筛选面板与搜索框之间悬空漂着 */
.boundless-dp-quick { display: inline-flex; padding: 4rpx; border-radius: 999rpx; gap: 4rpx;
  margin-bottom: 14rpx; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); }
.boundless-dp-q { padding: 9rpx 22rpx; border-radius: 999rpx; font-size: 21rpx; font-weight: 600;
  color: rgba(255,255,255,.6); background: transparent; border: none; cursor: pointer;
  transition: background .15s, color .15s, box-shadow .15s; white-space: nowrap; }
.boundless-dp-q.boundless-on { color: #fff; background: linear-gradient(135deg, var(--ac), var(--ac-2));
  box-shadow: 0 4rpx 12rpx rgba(var(--ac-rgb), .35); }
.boundless-dp-q-hint { font-size: 18rpx; color: rgba(255,255,255,.34); margin-left: 14rpx; align-self: center; }
/* 筛选条：折叠面板的入口条——与快捷筛选胶囊同视觉语言（胶囊+细边），避免悬在中间像另一个控件 */
.boundless-dp-filter-bar { display: flex; align-items: center; gap: 10rpx; margin-bottom: 12rpx; }
.boundless-dp-filter-toggle { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 10rpx; padding: 11rpx 16rpx; border-radius: 999rpx; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); cursor: pointer; transition: background .15s, border-color .15s; }
.boundless-dp-filter-toggle:hover { background: rgba(255,255,255,0.07); border-color: rgba(255,255,255,0.14); }
.boundless-dp-ft-ico { font-size: 21rpx; }
.boundless-dp-ft-label { font-size: 21rpx; font-weight: 700; flex: 0 0 auto; color: rgba(255,255,255,0.8); }
.boundless-dp-ft-sum { flex: 1 1 auto; min-width: 0; font-size: 19rpx; color: #9aa6bd; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.boundless-dp-ft-arrow { font-size: 18rpx; color: #9aa6bd; flex: 0 0 auto; }
.boundless-dp-filter-reset { flex: 0 0 auto; padding: 11rpx 16rpx; border-radius: 999rpx; background: rgba(var(--ac-rgb), 0.14); color: var(--ac-hi); font-size: 20rpx; cursor: pointer; white-space: nowrap; border: 1px solid rgba(var(--ac-rgb), 0.25); transition: background .15s; }
.boundless-dp-filter-reset.boundless-off { opacity: 0.4; }

/* 筛选面板：四组折叠——收起时只露摘要行，展开时逐组平铺，不与上方快捷档/搜索框抢视觉焦点 */
.boundless-dp-filter-panel { display: flex; flex-direction: column; gap: 6rpx; margin-bottom: 14rpx; }
.boundless-dp-fgroup { border-radius: 20rpx; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); overflow: hidden; }
.boundless-dp-fg-head { display: flex; align-items: center; gap: 10rpx; padding: 11rpx 16rpx; font-size: 20rpx; cursor: pointer; transition: background .15s; }
.boundless-dp-fg-head:hover { background: rgba(255,255,255,0.05); }
.boundless-dp-fg-val { flex: 1 1 auto; min-width: 0; text-align: right; font-size: 18rpx; color: #9aa6bd; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.boundless-dp-fg-arrow { flex: 0 0 auto; font-size: 18rpx; color: #9aa6bd; }
.boundless-dp-fg-body { padding: 10rpx 16rpx 14rpx; }
.boundless-dp-chips { display: flex; flex-wrap: wrap; gap: 8rpx; max-height: 220rpx; overflow-y: auto; }
.boundless-dp-chip { padding: 7rpx 16rpx; border-radius: 999rpx; background: rgba(255,255,255,0.05); font-size: 20rpx; color: #9aa6bd; cursor: pointer; white-space: nowrap; border: 1px solid transparent; transition: background .15s, color .15s, border-color .15s; }
.boundless-dp-chip.boundless-on { background: var(--ac, #6366f1); color: #fff; border-color: transparent; }
/* 年 / 月拆成两行独立带标签的子行：避免「全部年·2026·全部月·01月…」混排成一坨看不清 */
.boundless-dp-date-row { display: flex; align-items: flex-start; gap: 12rpx; margin-bottom: 10rpx; }
.boundless-dp-date-row:last-child { margin-bottom: 0; }
.boundless-dp-date-lbl { flex: 0 0 52rpx; font-size: 19rpx; line-height: 38rpx; color: rgba(255,255,255,0.45); font-weight: 600; }
.boundless-dp-date-row .boundless-dp-chips { flex: 1 1 auto; min-width: 0; max-height: none; }

/* 搜索：独立竖排布局，不污染上方主工具栏的横排 space-between */
.boundless-dp-toolbar-search { display: flex; flex-direction: column; gap: 10rpx; margin-bottom: 12rpx; }
.boundless-dp-search { width: 100%; box-sizing: border-box; height: 64rpx; line-height: 64rpx; padding: 0 22rpx; border-radius: 999rpx; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); color: #e8edf6; font-size: 23rpx; transition: border-color .18s, box-shadow .18s, background .18s; }
.boundless-dp-search-ph { color: rgba(232, 237, 246, 0.45); font-size: 24rpx; line-height: 68rpx; }
.boundless-dp-sort-arrow { margin-left: 6rpx; }

/* 数据行：一行概览 + 点按展开详情。
   重设计 2026-12-14：行内距从 12rpx 提到 18rpx、列间距 12→14rpx，让每行有足够呼吸感；
   公司徽标与自编号之间加 4rpx 间隔，避免「一公司D1305」粘在一起像乱码 */
.boundless-dp-list { max-height: 42vh; overflow-y: auto; }
.boundless-dp-item { border-bottom: 1rpx solid rgba(255,255,255,0.05); }
.boundless-dp-item-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8rpx 14rpx; padding: 16rpx 14rpx; cursor: pointer; }
.boundless-dp-cell { font-size: 22rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: inline-flex; align-items: center; }
.boundless-dp-cell.boundless-company { flex: 0 0 140rpx; }
.boundless-dp-cell.boundless-line { flex: 0 0 108rpx; font-weight: 700; }
.boundless-dp-cell.boundless-org { flex: 0 0 184rpx; }
.boundless-dp-cell.boundless-record { flex: 1 1 220rpx; font-size: 19rpx; color: #9aa6bd; }
.boundless-dp-cell.boundless-speed { flex: 0 0 140rpx; font-weight: 700; }
.boundless-dp-cell.boundless-over { flex: 0 0 260rpx; display: flex; align-items: center; gap: 8rpx; }
.boundless-dp-cell-over-row { display: flex; align-items: center; gap: 8rpx; flex-wrap: wrap; }
.boundless-dp-cell.boundless-arrow { flex: 0 0 32rpx; text-align: center; color: #9aa6bd; font-size: 22rpx; }
/* 真表头：与 .dp-item-head 完全相同的 flex 布局 + 同一套 .dp-cell 宽度与窄屏 order，
   保证换行后表头列仍与数据格逐列对齐。内距与数据行同步放大，避免头重脚轻 */
.boundless-dp-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8rpx 14rpx; padding: 14rpx 14rpx; border-bottom: 1rpx solid rgba(255,255,255,0.08); background: rgba(255,255,255,0.025); }
.boundless-dp-head .boundless-dp-cell { font-size: 20rpx; color: #9aa6bd; cursor: pointer; letter-spacing: 0.5rpx; }
.boundless-dp-org { display: flex; align-items: center; gap: 8rpx; }
/* 营运公司徽标：与实时车辆面板同款（金色圆形序号 + 短名 / 非集团用公司自己的标） */
.boundless-org-tag { display: inline-flex; align-items: center; max-width: 100%; min-width: 0; background: linear-gradient(135deg, rgba(251,191,36,0.3), rgba(251,191,36,0.08)); border: 2.5rpx solid rgba(251,191,36,0.6); border-radius: 999rpx; padding: 4rpx 6rpx 4rpx 4rpx; white-space: nowrap; box-shadow: inset 0 1rpx 0 rgba(255,255,255,0.2), 0 3rpx 10rpx rgba(251,191,36,0.18), 0 0 12rpx rgba(251,191,36,0.08); transition: transform 0.12s, box-shadow 0.2s; }
.boundless-org-tag:hover { transform: scale(1.06); box-shadow: inset 0 1rpx 0 rgba(255,255,255,0.2), 0 3rpx 14rpx rgba(251,191,36,0.26), 0 0 18rpx rgba(251,191,36,0.18); }
.boundless-org-no { display: inline-flex; align-items: center; justify-content: center; width: 36rpx; height: 36rpx; border-radius: 50%; font-size: 24rpx; font-weight: 800; color: #1a1205; background: linear-gradient(135deg, #fde68a, #fbbf24 45%, #f59e0b); box-shadow: 0 4rpx 12rpx rgba(251,191,36,0.5), inset 0 1rpx 0 rgba(255,255,255,0.6); margin-right: 10rpx; flex-shrink: 0; }
.boundless-org-name { font-size: 18rpx; line-height: 1; font-weight: 700; color: #fde68a; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-shadow: 0 1rpx 2rpx rgba(0,0,0,0.3); }
.boundless-org-tag.boundless-foreign { background: rgba(255,255,255,0.07); border-color: rgba(255,255,255,0.18); }
.boundless-org-logo { width: 36rpx; height: 36rpx; border-radius: 50%; margin-right: 10rpx; flex-shrink: 0; }
.boundless-org-tag.boundless-foreign .boundless-org-name { color: rgba(255,255,255,0.9); }
.boundless-dp-unit { font-size: 18rpx; color: #7f8aa3; margin-left: 4rpx; font-weight: 400; }
.boundless-dp-badge { display: inline-block; min-width: 36rpx; padding: 2rpx 10rpx; border-radius: 999rpx; text-align: center; font-size: 20rpx; font-weight: 700; }
.boundless-dp-driver-tag { display: inline-block; padding: 3rpx 10rpx; border-radius: 14rpx; border: 1rpx solid; font-size: 18rpx; white-space: nowrap; font-weight: 600; }
.boundless-dp-item-detail { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10rpx; padding: 16rpx 16rpx 20rpx; margin: 0 10rpx 10rpx; border-radius: 0 0 20rpx 20rpx; background: rgba(255,255,255,0.025); border-top: 1rpx dashed rgba(255,255,255,0.08); }
.boundless-dp-open-profile { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 10rpx; margin-top: 6rpx; padding: 14rpx 20rpx; border-radius: 18rpx; background: rgba(var(--ac-rgb), 0.12); border: 1rpx solid rgba(var(--ac-rgb), 0.25); color: var(--ac-hi); font-size: 21rpx; font-weight: 700; cursor: pointer; }
.boundless-dp-open-profile:hover { background: rgba(var(--ac-rgb), 0.22); }
.boundless-dp-open-arrow { font-size: 28rpx; line-height: 1; font-weight: 700; }
.boundless-dp-plan { color: #fcd34d; font-weight: 600; }
.boundless-dp-dcell { display: flex; flex-direction: column; gap: 6rpx; padding: 14rpx 16rpx; border-radius: 18rpx; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); min-width: 0; }
.boundless-dp-dcell.boundless-full { grid-column: 1 / -1; }
.boundless-dp-dk { color: #8592ab; font-size: 19rpx; letter-spacing: 1rpx; font-weight: 500; }
.boundless-dp-dv { color: #e8edf6; font-size: 23rpx; font-weight: 600; line-height: 1.45; word-break: break-all; }
.boundless-dp-dcell:not(.boundless-full) .boundless-dp-dv { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.boundless-dp-dir { display: inline-flex; align-items: center; justify-content: center; align-self: flex-start; height: 34rpx; padding: 0 14rpx; border-radius: 14rpx; font-size: 20rpx; line-height: 1; font-weight: 600; }
.boundless-dp-dir.boundless-d0 { color: #67e8f9; background: rgba(6,182,212,0.18); border: 2rpx solid rgba(34,211,238,0.45); }
.boundless-dp-dir.boundless-d1 { color: #fda4af; background: rgba(225,29,72,0.18); border: 2rpx solid rgba(251,113,133,0.45); }
.boundless-dp-dir.boundless-unknown { color: #9aa6bd; background: rgba(120,160,220,0.08); border: 2rpx solid rgba(120,160,220,0.2); }
.boundless-dp-empty { display: flex; flex-direction: column; align-items: center; padding: 70rpx 32rpx; text-align: center; }
.boundless-dp-empty-big { font-size: 72rpx; opacity: 0.45; }
.boundless-dp-empty-txt { font-size: 25rpx; color: #9aa6bd; margin-top: 18rpx; font-weight: 500; }

/* 分页：两行 */
.boundless-dp-pager { display: flex; flex-direction: column; gap: 10rpx; margin-top: 16rpx; padding: 14rpx 16rpx; border-radius: 20rpx; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); }
.boundless-dp-pg-top { display: flex; align-items: center; flex-wrap: wrap; gap: 12rpx; padding-top: 4rpx; }
.boundless-dp-pg-info { flex: 1 1 200rpx; font-size: 21rpx; color: #c4cddd; white-space: nowrap; font-weight: 500; }
.boundless-dp-pg-size { display: flex; align-items: center; gap: 6rpx; font-size: 19rpx; color: #9aa6bd; }
.boundless-dp-pg-size-opt { padding: 6rpx 14rpx; border-radius: 999rpx; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); cursor: pointer; font-size: 19rpx; transition: background .15s, border-color .15s; }
.boundless-dp-pg-size-opt.boundless-on { background: var(--ac, #6366f1); color: #fff; }
.boundless-dp-pg-jump { display: flex; align-items: center; gap: 6rpx; font-size: 19rpx; color: #9aa6bd; }
.boundless-dp-pg-jump-input { width: 68rpx; height: 44rpx; line-height: 44rpx; text-align: center; border-radius: 14rpx; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); color: #e8edf6; font-size: 19rpx; }
.boundless-dp-pg-nav { display: flex; align-items: center; gap: 10rpx; padding-top: 4rpx; }
.boundless-dp-pg-arrow { flex: 0 0 auto; padding: 10rpx 16rpx; border-radius: 999rpx; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); font-size: 20rpx; color: #e8edf6; cursor: pointer; white-space: nowrap; transition: background .15s, border-color .15s; }
.boundless-dp-pg-arrow.boundless-dis { opacity: 0.35; pointer-events: none; }
.boundless-dp-pg-nums { flex: 1 1 auto; min-width: 0; white-space: nowrap; }
.boundless-dp-pg-nums-inner { display: inline-flex; gap: 6rpx; }
.boundless-dp-pg-num { display: inline-block; min-width: 44rpx; padding: 8rpx 10rpx; text-align: center; border-radius: 16rpx; background: rgba(255,255,255,0.04); border: 1px solid transparent; font-size: 20rpx; cursor: pointer; transition: background .15s, border-color .15s; }
.boundless-dp-pg-num.boundless-on { background: var(--ac, #6366f1); color: #fff; }
.boundless-dp-pg-num.boundless-gap { background: transparent; color: #7f8aa3; }

/* 窄屏（移动端）：数据行从「横向表格换行堆叠」改为卡片流（2026-11-30）。
   不改 HTML 结构，只在这个断点内重排 .dp-item/.dp-item-head/.dp-cell，复用现有点击展开逻辑；
   每个 .dp-cell 变成「标签上 / 值下」的小方格，与车辆详情面板（LineMap.vue .sheet-grid）同一视觉语言 */
@media (max-width: 720px) {
  .boundless-dp-item-detail { grid-template-columns: 1fr; }
  .boundless-dp-pg-jump { display: none; }
  .boundless-dp-pg-arrow { padding: 10rpx 10rpx; font-size: 19rpx; }
  .boundless-dp-pg-num { min-width: 40rpx; padding: 8rpx; }

  /* 真表头在卡片流里没有对齐意义（卡片不再是等宽列），隐藏；排序改到上方新增的 .dp-sort-bar 胶囊条 */
  .boundless-dp-head { display: none; }
  .boundless-dp-sort-bar { display: flex; }

  /* 每一行变成一张独立卡片：圆角玻璃底，卡片之间留出间距，不再是贴边的表格行 */
  .boundless-dp-list { padding: 4rpx 2rpx 16rpx; }
  .boundless-dp-item {
    margin-bottom: 14rpx;
    border: 1rpx solid rgba(255, 255, 255, 0.08);
    border-radius: 26rpx;
    background: rgba(255, 255, 255, 0.035);
    box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.06);
    overflow: hidden;
  }
  .boundless-dp-item:last-child { margin-bottom: 0; }

  /* 卡片头：公司徽标 + 线路号 + 箭头常驻顶部一行；自编号/记录时间/车速/超速改成下方 2 列网格 */
  .boundless-dp-item-head {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10rpx 14rpx;
    padding: 16rpx 16rpx 14rpx;
  }
  .boundless-dp-cell { font-size: 24rpx; white-space: normal; }
  /* 顶部整行：公司徽标（左）+ 线路号（右）在第一行，各占一半；箭头在卡片流里不需要单独提示
     （点击整张卡片即可展开/收起），直接隐藏，不参与 grid 排布，避免与 order 规则产生歧义 */
  .boundless-dp-cell.boundless-company { grid-column: 1 / 2; grid-row: 1; flex: none; display: flex; align-items: center; gap: 10rpx; }
  .boundless-dp-cell.boundless-line { grid-column: 2 / 3; grid-row: 1; flex: none; text-align: right; font-size: 26rpx; }
  .boundless-dp-cell.boundless-arrow { display: none; }
  /* 每个数据格补上标签，不再是裸数字——卡片流里失去了表头对照，必须自带标签才看得懂。
     org/record/speed 三个是「标签在上、值在下」的竖排小格；over（超速次数+等级）内容本身
     是一行横排的两个徽标，标签单独占一行放在上面，分开写避免 flex-direction 互相覆盖打架 */
  .boundless-dp-cell.boundless-org,
  .boundless-dp-cell.boundless-record,
  .boundless-dp-cell.boundless-speed,
  .boundless-dp-cell.boundless-over {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 4rpx;
    padding: 10rpx 12rpx;
    border-radius: 20rpx;
    background: rgba(255, 255, 255, 0.03);
    overflow: visible;
    text-overflow: unset;
  }
  .boundless-dp-cell.boundless-org { grid-column: 1 / 2; grid-row: 2; }
  .boundless-dp-cell.boundless-record { grid-column: 2 / 3; grid-row: 2; font-size: 21rpx; white-space: normal; word-break: break-all; line-height: 1.3; }
  .boundless-dp-cell.boundless-speed { grid-column: 1 / 2; grid-row: 3; }
  .boundless-dp-cell.boundless-over { grid-column: 2 / 3; grid-row: 3; gap: 6rpx; }
  .boundless-dp-cell.boundless-org::before { content: '自编号'; font-size: 18rpx; font-weight: 500; color: rgba(255, 255, 255, 0.4); }
  .boundless-dp-cell.boundless-record::before { content: '记录时间'; font-size: 18rpx; font-weight: 500; color: rgba(255, 255, 255, 0.4); }
  .boundless-dp-cell.boundless-speed::before { content: '最高车速'; font-size: 18rpx; font-weight: 500; color: rgba(255, 255, 255, 0.4); }
  .boundless-dp-cell.boundless-over::before { content: '超速 / 等级'; font-size: 18rpx; font-weight: 500; color: rgba(255, 255, 255, 0.4); }
  .boundless-dp-cell-over-row { display: flex; align-items: center; gap: 8rpx; flex-wrap: wrap; }
  /* 展开详情的小卡片也紧贴手机宽度，字号与上面的格子对齐 */
  .boundless-dp-item-detail { margin: 0 16rpx 14rpx; }
}

/* 移动端排序胶囊条：PC 端隐藏（表头本身可点排序），窄屏断点内显示（见上方 @media 规则） */
.boundless-dp-sort-bar { display: none; white-space: nowrap; margin-bottom: 12rpx; }
.boundless-dp-sort-chip {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  margin-right: 8rpx;
  padding: 8rpx 20rpx;
  border-radius: 999rpx;
  font-size: 21rpx;
  color: rgba(255, 255, 255, 0.6);
  background: rgba(255, 255, 255, 0.04);
  border: 1rpx solid rgba(255, 255, 255, 0.08);
  transition: background .15s, color .15s, border-color .15s;
}
.boundless-dp-sort-chip.boundless-on { color: #fff; font-weight: 700; background: linear-gradient(135deg, var(--ac), var(--ac-2)); border-color: transparent; }
.boundless-dp-sort-chip .boundless-dp-sort-arrow { margin-left: 4rpx; }

/* —— 数据面板：统一悬浮面板 UI 风格（AGENTS.md）· 胶囊分段 / 胶囊输入 / 渐变主按钮 / 细线分区 / 玻璃小卡 —— */
.boundless-dp-toolbar { border-bottom: 1rpx solid rgba(255, 255, 255, 0.05); padding-bottom: 12rpx; margin-bottom: 14rpx; }
.boundless-dp-mode { display: inline-flex; gap: 4rpx; padding: 5rpx; border-radius: 999rpx; background: rgba(255, 255, 255, 0.045); border: 1rpx solid rgba(255, 255, 255, 0.08); }
.boundless-dp-mode-tab { border-radius: 999rpx; padding: 10rpx 24rpx; font-size: 22rpx; font-weight: 600; color: rgba(255, 255, 255, 0.58); background: transparent; cursor: pointer; transition: color 0.18s, background 0.18s, box-shadow 0.18s; }
.boundless-dp-mode-tab:hover { color: #fff; background: rgba(255, 255, 255, 0.07); }
.boundless-dp-mode-tab.boundless-on { color: #fff; font-weight: 800; background: linear-gradient(135deg, var(--ac), var(--ac-2)); box-shadow: 0 6rpx 18rpx rgba(var(--ac-rgb), 0.4), inset 0 1rpx 0 rgba(255, 255, 255, 0.3); }
.boundless-dp-sync { border-radius: 999rpx; background: rgba(255, 255, 255, 0.06); border: 1rpx solid rgba(255, 255, 255, 0.12); }
.boundless-dp-sync:hover { background: rgba(var(--ac-rgb), 0.16); border-color: rgba(var(--ac-rgb), 0.45); }
.boundless-dp-search { border-radius: 999rpx; padding: 0 28rpx; background: rgba(255, 255, 255, 0.045); border: 1rpx solid rgba(255, 255, 255, 0.08); transition: border-color 0.18s, box-shadow 0.18s, background 0.18s; }
.boundless-dp-search:focus { background: rgba(255,255,255,0.07); border-color: rgba(var(--ac-rgb), 0.5); box-shadow: 0 0 0 4rpx rgba(var(--ac-rgb), 0.14); }
.boundless-dv-btn { border-radius: 999rpx; font-weight: 700; background: linear-gradient(135deg, var(--ac), var(--ac-2)); box-shadow: 0 4rpx 14rpx rgba(var(--ac-rgb), 0.3), inset 0 1rpx 0 rgba(255, 255, 255, 0.25); }
.boundless-dv-btn:active, .boundless-dp-sync:active, .boundless-dp-mode-tab:active, .boundless-dp-chip:active { transform: scale(0.97); }
.boundless-dp-chip { border: 1rpx solid rgba(255, 255, 255, 0.08); background: rgba(255, 255, 255, 0.045); color: rgba(255, 255, 255, 0.62); transition: background 0.18s, color 0.18s; }
.boundless-dp-chip:hover { color: #fff; background: rgba(255, 255, 255, 0.09); }
.boundless-dp-chip.boundless-on { font-weight: 700; background: linear-gradient(135deg, var(--ac), var(--ac-2)); border-color: transparent; box-shadow: 0 4rpx 12rpx rgba(var(--ac-rgb), 0.35); }
.boundless-dv-grp { border-bottom-color: rgba(255, 255, 255, 0.06); }
.boundless-dv-grp-head { border-radius: 22rpx; margin: 6rpx 0; background: rgba(255, 255, 255, 0.035); }
.boundless-dv-grp-l2 .boundless-dv-grp-head { background: rgba(255, 255, 255, 0.02); }
.boundless-dv-grp-head:hover { background: rgba(var(--ac-rgb), 0.1); }
.boundless-dv-pick { border-radius: 20rpx; border-bottom-color: rgba(255, 255, 255, 0.05); transition: background 0.15s; }
.boundless-dv-pick:hover { background: rgba(var(--ac-rgb), 0.12); }
.boundless-dv-pick-no { font-weight: 800; color: #fff; font-variant-numeric: tabular-nums; }
.boundless-dv-head { border-bottom: 1rpx solid rgba(255, 255, 255, 0.06); }
.boundless-dv-back { background: rgba(255, 255, 255, 0.06); border-color: rgba(255, 255, 255, 0.12); }
.boundless-dv-back:hover { background: rgba(var(--ac-rgb), 0.16); border-color: rgba(var(--ac-rgb), 0.45); }
.boundless-dp-head { border-radius: 20rpx; border-bottom: none; background: rgba(255, 255, 255, 0.03); }
.boundless-dp-head .boundless-dp-cell { font-weight: 500; color: rgba(255,255,255,0.45); letter-spacing: 0.5rpx; }
.boundless-dp-item { border-bottom: 1rpx solid rgba(255,255,255,0.05); }
.boundless-dp-item-head { border-radius: 20rpx; }
.boundless-dp-item-head:hover { background: rgba(255,255,255,0.04); }
.boundless-dp-item-head:hover { background: rgba(var(--ac-rgb), 0.1); }
.boundless-dp-item-detail { border-radius: 20rpx; margin: 4rpx 8rpx 12rpx; background: rgba(255, 255, 255, 0.035); border: 1rpx solid rgba(255, 255, 255, 0.08); box-shadow: inset 0 1rpx 0 rgba(255, 255, 255, 0.06); }
.boundless-dp-pg-size-opt, .boundless-dp-pg-num, .boundless-dp-pg-arrow, .boundless-dp-pg-jump-input { border-radius: 999rpx; background: rgba(255, 255, 255, 0.05); border: 1rpx solid rgba(255, 255, 255, 0.08); }
.boundless-dp-pg-num.boundless-gap { border-color: transparent; background: transparent; }
.boundless-dp-pg-size-opt.boundless-on, .boundless-dp-pg-num.boundless-on { font-weight: 700; color: #fff; background: linear-gradient(135deg, var(--ac), var(--ac-2)); border-color: transparent; box-shadow: 0 4rpx 12rpx rgba(var(--ac-rgb), 0.35); }
.boundless-dp-pg-arrow:hover, .boundless-dp-pg-num:hover { background: rgba(var(--ac-rgb), 0.16); }


/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .boundless-dp-stat-lbl { font-size: 29rpx !important; }
  .boundless-dp-stat-unit { font-size: 29rpx !important; }
  .boundless-dp-stamp { font-size: 28rpx !important; }
  .boundless-dp-mode-tab { font-size: 31rpx !important; }
  .boundless-dp-sync { font-size: 30rpx !important; }
  .boundless-dp-sync-ico { font-size: 33rpx !important; }
  .boundless-dv-btn { font-size: 32rpx !important; }
  .boundless-dv-empty, .boundless-dv-loading { font-size: 32rpx !important; }
  .boundless-dv-empty-sub { font-size: 28rpx !important; }
  .boundless-dv-list-head { font-size: 28rpx !important; }
  .boundless-dv-grp-arrow { font-size: 29rpx !important; }
  .boundless-dv-grp-name { font-size: 31rpx !important; }
  .boundless-dv-grp-count { font-size: 27rpx !important; }
  .boundless-dv-op-ico { font-size: 31rpx !important; }
  .boundless-dv-op-txt { font-size: 28rpx !important; }
  .boundless-dv-pick-no { font-size: 33rpx !important; }
  .boundless-dv-pick-model { font-size: 29rpx !important; }
  .boundless-dv-pick-line { font-size: 29rpx !important; }
  .boundless-dv-pick-company { font-size: 29rpx !important; }
  .boundless-dv-pick-arrow { font-size: 35rpx !important; }
  .boundless-dv-back { font-size: 28rpx !important; }
  .boundless-dv-back-ico { font-size: 33rpx !important; }
  .boundless-dv-new-badge { font-size: 27rpx !important; }
  .boundless-dv-transfer-badge { font-size: 27rpx !important; }
  .boundless-dv-tl-title { font-size: 28rpx !important; }
  .boundless-dv-tl-date { font-size: 27rpx !important; }
  .boundless-dv-tl-desc { font-size: 30rpx !important; }
  .boundless-dv-meta { font-size: 29rpx !important; }
  .boundless-dv-line-tag { font-size: 27rpx !important; }
  .boundless-dv-plan-tag { font-size: 27rpx !important; }
  .boundless-dv-pick-plan { font-size: 27rpx !important; }
  .boundless-dv-stats { font-size: 28rpx !important; }
  .boundless-dv-date2 { font-size: 35rpx !important; }
  .boundless-dv-line-badge { font-size: 31rpx !important; }
  .boundless-dv-dir-badge { font-size: 28rpx !important; }
  .boundless-dv-online-range { font-size: 29rpx !important; }
  .boundless-dv-stat-badge { font-size: 31rpx !important; }
  .boundless-dv-sb-unit { font-size: 27rpx !important; }
  .boundless-dv-sb-ico { font-size: 29rpx !important; }
  .boundless-dv-sb-caret { font-size: 25rpx !important; }
  .boundless-dv-day-head { font-size: 29rpx !important; }
  .boundless-dv-transfer { font-size: 29rpx !important; }
  .boundless-dv-se-time { font-size: 31rpx !important; }
  .boundless-dv-se-speed { font-size: 35rpx !important; }
  .boundless-dv-se-unit { font-size: 27rpx !important; }
  .boundless-dv-se-line-badge { font-size: 28rpx !important; }
  .boundless-dp-mini { font-size: 30rpx !important; }
  .boundless-dp-q { font-size: 30rpx !important; }
  .boundless-dp-q-hint { font-size: 27rpx !important; }
  .boundless-dp-ft-ico { font-size: 31rpx !important; }
  .boundless-dp-ft-label { font-size: 31rpx !important; }
  .boundless-dp-ft-sum { font-size: 28rpx !important; }
  .boundless-dp-ft-arrow { font-size: 29rpx !important; }
  .boundless-dp-filter-reset { font-size: 29rpx !important; }
  .boundless-dp-fg-head { font-size: 30rpx !important; }
  .boundless-dp-fg-val { font-size: 28rpx !important; }
  .boundless-dp-fg-arrow { font-size: 27rpx !important; }
  .boundless-dp-chip { font-size: 29rpx !important; }
  .boundless-dp-date-lbl { font-size: 27rpx !important; line-height: 52rpx; flex-basis: 62rpx; }
  .boundless-dp-search { font-size: 33rpx !important; }
  .boundless-dp-search-ph { font-size: 33rpx !important; }
  .boundless-dp-cell { font-size: 31rpx !important; }
  .boundless-dp-cell.boundless-record { font-size: 28rpx !important; }
  .boundless-dp-cell.boundless-arrow { font-size: 30rpx !important; }
  .boundless-dp-head .boundless-dp-cell { font-size: 29rpx !important; }
  .boundless-org-no { font-size: 33rpx !important; }
  .boundless-org-name { font-size: 27rpx !important; }
  .boundless-dp-unit { font-size: 27rpx !important; }
  .boundless-dp-badge { font-size: 29rpx !important; }
  .boundless-dp-driver-tag { font-size: 27rpx !important; }
  .boundless-dp-open-profile { font-size: 30rpx !important; }
  .boundless-dp-open-arrow { font-size: 36rpx !important; }
  .boundless-dp-dk { font-size: 28rpx !important; }
  .boundless-dp-dv { font-size: 32rpx !important; }
  .boundless-dp-dir { font-size: 30rpx !important; }
  .boundless-dp-empty-txt { font-size: 34rpx !important; }
  .boundless-dp-pg-info { font-size: 30rpx !important; }
  .boundless-dp-pg-size { font-size: 29rpx !important; }
  .boundless-dp-pg-jump { font-size: 29rpx !important; }
  .boundless-dp-pg-jump-input { font-size: 28rpx !important; }
  .boundless-dp-pg-arrow { font-size: 29rpx !important; }
  .boundless-dp-pg-num { font-size: 30rpx !important; }
  .boundless-dp-cell.boundless-line { font-size: 36rpx !important; }
  .boundless-dp-cell.boundless-org::before { font-size: 27rpx !important; }
  .boundless-dp-cell.boundless-record::before { font-size: 27rpx !important; }
  .boundless-dp-cell.boundless-speed::before { font-size: 27rpx !important; }
  .boundless-dp-cell.boundless-over::before { font-size: 27rpx !important; }
  .boundless-dp-sort-chip { font-size: 30rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
