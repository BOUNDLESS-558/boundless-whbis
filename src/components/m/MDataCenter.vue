<template>
  <view class="boundless-mdc">
    <view class="boundless-m-appbar">
      <view class="boundless-m-appbar-btn" @click="$emit('close')">
        <MIcon name="back" :size="24" />
      </view>
      <view class="boundless-m-appbar-title">数据中心</view>
      <view class="boundless-m-appbar-btn" :class="{ 'boundless-spin': busy }" @click="load">
        <MIcon name="refresh" :size="20" />
      </view>
    </view>
    <view class="boundless-mdc-body" ref="scrollEl">
      <SpeedRank
        :buses="buses"
        :meta="meta"
        :busy="busy"
        resize-key="rank-card"
        resize-axis="y"
        @pick="onPick"
        @close="$emit('close')"
      >
        <!-- 自编号查车：沿用全站目录里的尾部匹配逻辑 -->
        <template #org>
          <view class="boundless-mdc-org">
            <view class="boundless-mdc-org-row">
              <input
                class="boundless-m-input boundless-mdc-org-input"
                v-model="orgInput"
                type="text"
                placeholder="输入自编号尾号，如 2426 / 426"
                placeholder-class="boundless-mdc-ph"
                confirm-type="search"
              />
              <view class="boundless-m-btn boundless-m-btn--primary boundless-mdc-org-go" @click="doOrgSearch">查车</view>
            </view>
            <view class="boundless-mdc-org-tip">快照 {{ buses.length }} 辆 · 跨线路匹配</view>
            <view class="boundless-mdc-org-count" v-if="orgSearched">找到 {{ orgResults.length }} 辆</view>
            <view class="boundless-mdc-org-item" v-for="b in orgResults" :key="b.busId || (b.no + b.orgId)" @click="openLine(b)">
              <text class="boundless-m-badge">{{ b.no }}</text>
              <view class="boundless-mdc-org-main">
                <view class="boundless-mdc-org-l1">
                  <text>{{ b.orgId || '编号还原中' }}</text>
                  <text class="boundless-mdc-org-dir">{{ b.dir === 1 ? '下行' : '上行' }}</text>
                </view>
                <view class="boundless-mdc-org-l2">{{ b.routeText || '' }} · {{ b.speed != null ? b.speed : '—' }} km/h</view>
              </view>
              <MIcon name="chevron" :size="18" />
            </view>
            <view class="boundless-m-empty" v-if="orgSearched && !orgResults.length">没有匹配的车辆</view>
          </view>
        </template>
      </SpeedRank>
    </view>
  </view>
</template>

<script>
import MIcon from './MIcon.vue'
import SpeedRank from '../SpeedRank.vue'
import { loadServerSnapshot, loadLastSnapshot, saveSnapshot, refreshOrgIds, searchBusesByOrgSuffix } from '../../utils/cityBus.ts'
import { bindScrollMemo, elOf } from '../../utils/mobile/scrollMemo.ts'

export default {
  name: 'MDataCenter',
  components: { MIcon, SpeedRank },
  emits: ['close', 'pick-line'],
  // 快照数据与查车输入
  data() {
    return {
      buses: [],
      meta: null,
      busy: false,
      orgInput: '',
      orgQuery: '',
      orgSearched: false,
    }
  },
  computed: {
    // 自编号尾号匹配结果
    orgResults() {
      if (!this.orgQuery) return []
      try {
        return searchBusesByOrgSuffix(this.orgQuery, this.buses, 2) || []
      } catch (e) {
        return []
      }
    },
  },
  // 挂载时加载快照，并恢复上次滚动位置
  mounted() {
    this.load()
    this.$nextTick(() => {
      this._offScroll = bindScrollMemo(elOf(this.$refs.scrollEl), 'whbis:scroll-data')
    })
  },
  // 卸载时解绑滚动监听
  beforeUnmount() {
    if (this._offScroll) { this._offScroll(); this._offScroll = null }
  },
  methods: {
    // 加载全市快照（先用本地缓存，再取服务端最新）
    async load() {
      this.busy = true
      try {
        const last = loadLastSnapshot()
        if (last && last.buses) this.apply(last)
        try {
          const snap = await loadServerSnapshot()
          if (snap) {
            saveSnapshot(snap)
            this.apply(snap)
          }
        } catch (e) {
          // 服务端不可用时保留缓存数据
        }
      } finally {
        this.busy = false
      }
    },
    // 应用快照
    apply(snap) {
      const buses = Array.isArray(snap.buses) ? snap.buses.map((b) => ({ ...b })) : []
      refreshOrgIds(buses)
      this.buses = buses
      this.meta = { at: snap.at, ms: snap.ms, count: snap.count || buses.length }
    },
    // 执行自编号尾号查询
    doOrgSearch() {
      this.orgQuery = String(this.orgInput || '').trim()
      this.orgSearched = true
    },
    // 点榜单 / 查车结果：按车辆所属线路跳转
    openLine(b) {
      if (!b || !b.no) return
      this.$emit('pick-line', b.no, Number(b.dir || 0))
    },
    // 车速榜点行
    onPick(bus) {
      this.openLine(bus)
    },
  },
}
</script>

<style scoped>
.boundless-mdc {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--boundless-m-bg, #070b18);
  color: var(--boundless-m-text, #eef1ff);
}
.boundless-m-appbar {
  background: rgba(9, 13, 26, 0.96);
}
.boundless-mdc-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 8px 10px calc(20px + env(safe-area-inset-bottom, 0px));
}
/* 把桌面端高度记忆的浮窗卡片压平成流式整页 */
.boundless-mdc-body :deep(.boundless-rank-card.boundless-dc-panel) {
  height: auto !important;
  max-height: none !important;
  border: none !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  background: transparent !important;
  padding: 0 !important;
}
.boundless-mdc-body :deep(.boundless-dc-head) {
  display: none;
}
.boundless-mdc-org {
  padding: 4px 0 12px;
}
.boundless-mdc-org-row {
  display: flex;
  gap: 8px;
}
.boundless-mdc-org-input {
  flex: 1;
  min-width: 0;
}
.boundless-mdc-ph {
  color: rgba(232, 236, 255, 0.38);
}
.boundless-mdc-org-go {
  flex: 0 0 auto;
  height: 46px;
}
.boundless-mdc-org-tip {
  margin: 8px 2px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mdc-org-count {
  margin: 6px 2px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.55);
}
.boundless-mdc-org-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 8px 10px;
  margin-bottom: 6px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mdc-org-main {
  flex: 1;
  min-width: 0;
}
.boundless-mdc-org-l1 {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
  color: #eef1ff;
}
.boundless-mdc-org-dir {
  font-size: 11px;
  font-weight: 500;
  color: rgba(232, 236, 255, 0.5);
}
.boundless-mdc-org-l2 {
  margin-top: 2px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
