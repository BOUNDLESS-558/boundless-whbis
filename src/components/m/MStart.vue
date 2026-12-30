<template>
  <view class="boundless-mstart">
    <view class="boundless-mstart-bg">
      <view class="boundless-orb boundless-orb-a"></view>
      <view class="boundless-orb boundless-orb-b"></view>
      <view class="boundless-orb boundless-orb-c"></view>
    </view>
    <view class="boundless-mstart-scroll" ref="scrollEl">
      <!-- 顶部品牌 + 头像 -->
      <view class="boundless-mstart-head">
        <view class="boundless-mstart-head-main">
          <view class="boundless-mstart-hello">武汉公交信息实时查询</view>
          <view class="boundless-mstart-sub">实时车辆 · 站点 · 走向 · 时刻</view>
        </view>
        <view class="boundless-mstart-avatar" @click="$emit('open-profile')">
          <image v-if="avatar" class="boundless-mstart-avatar-img" :src="avatar" mode="aspectFill" />
          <text v-else class="boundless-mstart-avatar-txt">{{ avatarLetter }}</text>
        </view>
      </view>

      <!-- 大搜索入口 -->
      <view class="boundless-mstart-search" @click="$emit('open-search')">
        <MIcon name="search" :size="20" />
        <text class="boundless-mstart-search-t">{{ searchText }}</text>
      </view>

      <!-- 最近线路：一键回到实时地图 -->
      <view class="boundless-mstart-recent" v-if="recentName" @click="$emit('open-map')">
        <view class="boundless-mstart-recent-top">
          <text class="boundless-m-badge">{{ recentName }}</text>
          <text class="boundless-mstart-recent-tag">最近查看</text>
          <view class="boundless-mstart-recent-arrow"><MIcon name="chevron" :size="18" /></view>
        </view>
        <view class="boundless-mstart-recent-route">
          <text>{{ line.startStop || '查看线路走向与实时车辆' }}</text>
          <text v-if="line.endStop" class="boundless-mstart-recent-to"> → {{ line.endStop }}</text>
        </view>
        <view class="boundless-mstart-recent-cta">打开实时地图</view>
      </view>

      <!-- 常用线路 -->
      <block v-if="favs.length">
        <view class="boundless-mstart-sec-title">常用线路</view>
        <view class="boundless-mstart-favs">
          <view class="boundless-mstart-fav" v-for="f in favs" :key="f.no" @click="pickFav(f)">
            <text class="boundless-mstart-fav-no">{{ f.no }}</text>
            <text class="boundless-mstart-fav-route">{{ (f.start || '起点未知') + ' → ' + (f.end || '终点未知') }}</text>
          </view>
        </view>
      </block>

      <!-- 功能宫格 -->
      <view class="boundless-mstart-sec-title">功能</view>
      <view class="boundless-mstart-grid">
        <view class="boundless-mstart-tile" @click="$emit('open-page', 'lib')">
          <view class="boundless-mstart-tile-ico boundless-ico-a"><MIcon name="list" :size="24" /></view>
          <view class="boundless-mstart-tile-name">线路库</view>
          <view class="boundless-mstart-tile-sub">全量线路检索</view>
        </view>
        <view class="boundless-mstart-tile" @click="$emit('open-page', 'fav')">
          <view class="boundless-mstart-tile-ico boundless-ico-b"><MIcon name="star" :size="24" /></view>
          <view class="boundless-mstart-tile-name">收藏夹</view>
          <view class="boundless-mstart-tile-sub">最多 10 条</view>
        </view>
        <view class="boundless-mstart-tile" @click="$emit('open-page', 'data')">
          <view class="boundless-mstart-tile-ico boundless-ico-c"><MIcon name="city" :size="24" /></view>
          <view class="boundless-mstart-tile-name">数据中心</view>
          <view class="boundless-mstart-tile-sub">车速榜 · 营运明细</view>
        </view>
        <view class="boundless-mstart-tile" @click="$emit('open-profile')">
          <view class="boundless-mstart-tile-ico boundless-ico-d"><MIcon name="settings" :size="24" /></view>
          <view class="boundless-mstart-tile-name">我的</view>
          <view class="boundless-mstart-tile-sub">账号 · 偏好设置</view>
        </view>
      </view>

    </view>
  </view>
</template>

<script>
import MIcon from './MIcon.vue'
import { getFavorites, onFavoritesChange, toPick } from '../../utils/favorites.ts'
import { getDisplayName } from '../../utils/settings.ts'
import { getAvatar } from '../../utils/avatar.ts'
import { currentAccount } from '../../utils/auth.ts'
import { bindScrollMemo, elOf } from '../../utils/mobile/scrollMemo.ts'

export default {
  name: 'MStart',
  components: { MIcon },
  props: {
    // 最近查看的线路（来自 MobileApp 的本机记忆）
    line: { type: Object, default: () => ({}) },
  },
  emits: ['open-search', 'open-map', 'open-page', 'open-profile', 'pick-fav'],
  // 收藏列表 + 账号资料
  data() {
    return {
      favs: [],
      account: '',
      dispName: '',
      avatar: '',
    }
  },
  computed: {
    // 最近线路展示名
    recentName() {
      const n = String(this.line.lineName || this.line.lineNo || '').trim()
      if (!n) return ''
      return /(内环|外环|内线|外线|路)$/.test(n) ? n : n + '路'
    },
    // 搜索框提示文案
    searchText() {
      return this.recentName ? `搜索线路，如 ${this.recentName.replace(/路$/, '')} / 电1` : '输入线路号搜索，如 337 / 电1'
    },
    // 头像首字母
    avatarLetter() {
      return (this.dispName || this.account || '·').trim().charAt(0).toUpperCase()
    },
  },
  // 挂载：读取收藏与账号资料、订阅收藏变化，并恢复上次滚动位置
  mounted() {
    this.$nextTick(() => {
      this._offScroll = bindScrollMemo(elOf(this.$refs.scrollEl), 'whbis:scroll-start')
    })
    this.reloadFavs()
    this.account = currentAccount() || ''
    this.dispName = getDisplayName(this.account) || ''
    this.avatar = getAvatar(this.account) || ''
    this._offFav = onFavoritesChange((list) => { this.favs = list || [] })
  },
  // 卸载：退订收藏变化，解绑滚动监听
  beforeUnmount() {
    if (this._offFav) { this._offFav(); this._offFav = null }
    if (this._offScroll) { this._offScroll(); this._offScroll = null }
  },
  methods: {
    // 刷新收藏列表
    reloadFavs() {
      try { this.favs = getFavorites() } catch (e) { this.favs = [] }
    },
    // 点常用线路：转为选线对象上抛
    pickFav(f) {
      this.$emit('pick-fav', toPick(f))
    },
  },
}
</script>

<style scoped>
/* 首页：极光背景 + 毛玻璃卡片 + 主题色光圈（与 PC 端光晕设计一致） */
.boundless-mstart {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  background: #070b18;
  color: #eef1ff;
}
.boundless-mstart-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
}
.boundless-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(64px);
  opacity: 0.55;
}
.boundless-orb-a {
  width: 320px;
  height: 320px;
  left: -100px;
  top: -120px;
  background: radial-gradient(circle, rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.9), transparent 70%);
}
.boundless-orb-b {
  width: 260px;
  height: 260px;
  right: -80px;
  top: 30px;
  background: radial-gradient(circle, rgba(6, 182, 212, 0.75), transparent 70%);
}
.boundless-orb-c {
  width: 300px;
  height: 300px;
  left: 20%;
  bottom: -150px;
  background: radial-gradient(circle, rgba(139, 92, 246, 0.6), transparent 70%);
}
.boundless-mstart-scroll {
  position: relative;
  z-index: 1;
  height: 100%;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: calc(env(safe-area-inset-top, 0px) + 22px) 18px calc(env(safe-area-inset-bottom, 0px) + 24px);
  box-sizing: border-box;
}
.boundless-mstart-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 16px 18px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.4);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    0 0 0 1px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.24),
    0 0 24px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.28),
    0 12px 32px rgba(0, 0, 0, 0.32);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
}
.boundless-mstart-head-main {
  flex: 1;
  min-width: 0;
}
.boundless-mstart-hello {
  font-size: 26px;
  font-weight: 800;
  letter-spacing: 0.4px;
  line-height: 1.15;
  background: linear-gradient(120deg, #ffffff 10%, rgba(var(--boundless-ac-rgb, 99, 102, 241), 1) 55%, #67e8f9 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.boundless-mstart-sub {
  margin-top: 6px;
  font-size: 12px;
  color: var(--boundless-ac-text, #c7d2fe);
  opacity: 0.85;
  letter-spacing: 0.2px;
}
.boundless-mstart-avatar {
  flex: 0 0 auto;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.55);
  box-shadow: 0 0 16px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.4);
}
.boundless-mstart-avatar-img {
  width: 100%;
  height: 100%;
}
.boundless-mstart-avatar-txt {
  font-size: 17px;
  font-weight: 800;
  color: var(--boundless-ac-text, #c7d2fe);
}
.boundless-mstart-search {
  margin-top: 16px;
  height: 52px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 18px;
  border-radius: 18px;
  font-size: 15px;
  color: rgba(232, 236, 255, 0.62);
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.42);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.12),
    0 0 0 1px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.24),
    0 0 22px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.26),
    0 10px 28px rgba(0, 0, 0, 0.3);
  backdrop-filter: blur(20px) saturate(170%);
  -webkit-backdrop-filter: blur(20px) saturate(170%);
}
.boundless-mstart-search:active {
  background: rgba(255, 255, 255, 0.11);
}
.boundless-mstart-search-t {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mstart-recent {
  position: relative;
  margin-top: 16px;
  padding: 16px 16px 14px;
  border-radius: 22px;
  background:
    linear-gradient(135deg, rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.34), rgba(6, 182, 212, 0.2)),
    rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.5);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.16),
    0 0 0 1px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.3),
    0 0 30px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.36),
    0 16px 36px rgba(0, 0, 0, 0.34);
  backdrop-filter: blur(20px) saturate(170%);
  -webkit-backdrop-filter: blur(20px) saturate(170%);
  overflow: hidden;
}
.boundless-mstart-recent::after {
  content: '';
  position: absolute;
  right: -40px;
  top: -60px;
  width: 160px;
  height: 160px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.3), transparent 70%);
  pointer-events: none;
}
.boundless-mstart-recent:active {
  transform: scale(0.99);
}
.boundless-mstart-recent-top {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
}
.boundless-mstart-recent-tag {
  flex: 1;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.72);
}
.boundless-mstart-recent-arrow {
  color: rgba(232, 236, 255, 0.78);
}
.boundless-mstart-recent-route {
  position: relative;
  margin-top: 10px;
  font-size: 14px;
  font-weight: 600;
  color: var(--boundless-ac-text, #c7d2fe);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mstart-recent-cta {
  position: relative;
  margin-top: 12px;
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 0 16px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  color: #06121f;
  background: linear-gradient(135deg, #a5f3fc, #22d3ee);
  box-shadow: 0 8px 18px rgba(34, 211, 238, 0.32);
}
.boundless-mstart-sec-title {
  margin: 22px 4px 10px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 1.2px;
  text-transform: uppercase;
  color: var(--boundless-ac-text, #c7d2fe);
  opacity: 0.85;
}
.boundless-mstart-favs {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding-bottom: 2px;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.boundless-mstart-favs::-webkit-scrollbar {
  display: none;
}
.boundless-mstart-fav {
  flex: 0 0 auto;
  width: 156px;
  padding: 12px 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.42);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    0 0 0 1px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.28),
    0 0 20px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.3),
    0 8px 22px rgba(0, 0, 0, 0.26);
  backdrop-filter: blur(16px) saturate(160%);
  -webkit-backdrop-filter: blur(16px) saturate(160%);
}
.boundless-mstart-fav:active {
  background: rgba(255, 255, 255, 0.11);
}
.boundless-mstart-fav-no {
  display: block;
  font-size: 18px;
  font-weight: 800;
  color: var(--boundless-ac-text, #c7d2fe);
}
.boundless-mstart-fav-route {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: rgba(232, 236, 255, 0.5);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mstart-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.boundless-mstart-tile {
  position: relative;
  padding: 16px 14px 15px;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.42);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    0 0 0 1px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.28),
    0 0 22px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.32),
    0 10px 26px rgba(0, 0, 0, 0.3);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
  overflow: hidden;
  transition: transform 0.16s ease, background 0.16s ease;
}
.boundless-mstart-tile:active {
  transform: scale(0.97);
  background: rgba(255, 255, 255, 0.1);
}
.boundless-mstart-tile-ico {
  width: 46px;
  height: 46px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 15px;
  color: var(--boundless-ac-text, #c7d2fe);
  background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.2);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.22),
    0 0 14px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.34),
    0 6px 16px rgba(0, 0, 0, 0.28);
}
.boundless-ico-a {
  background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.22);
  color: var(--boundless-ac-text, #c7d2fe);
}
.boundless-ico-b {
  background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.2);
  color: var(--boundless-ac-text, #c7d2fe);
}
.boundless-ico-c {
  background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.2);
  color: var(--boundless-ac-text, #c7d2fe);
}
.boundless-ico-d {
  background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.2);
  color: var(--boundless-ac-text, #c7d2fe);
}
.boundless-mstart-tile-name {
  margin-top: 12px;
  font-size: 15px;
  font-weight: 700;
  color: var(--boundless-ac-text, #c7d2fe);
}
.boundless-mstart-tile-sub {
  margin-top: 3px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
}
</style>
