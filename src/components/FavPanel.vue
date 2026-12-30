<template>
  <!-- 线路收藏夹：最多 10 条。点一条直达实时公交查询；每条可单独移除。 -->
  <view class="boundless-fav-panel" :class="{ 'boundless-is-plain': plain }">
    <!-- 概览条：plain 形态（FloatWin 内）标题由窗体给，这里只留统计与进度 -->
    <view class="boundless-fp-hero">
      <view class="boundless-fp-hero-ico">★</view>
      <view class="boundless-fp-hero-txt">
        <text class="boundless-fp-title" v-if="!plain">线路收藏夹</text>
        <text class="boundless-fp-sub">{{ subText }}</text>
      </view>
      <view class="boundless-fp-count">
        <text class="boundless-fp-count-n">{{ list.length }}</text>
        <text class="boundless-fp-count-d">/ {{ max }}</text>
      </view>
    </view>

    <!-- 容量进度：一眼看出还能收几条 -->
    <view class="boundless-fp-bar"><view class="boundless-fp-bar-in" :style="{ width: progress }"></view></view>

    <view class="boundless-fp-tools">
      <text class="boundless-fp-hint">点一条直达实时公交</text>
      <view class="boundless-fp-clear" v-if="list.length" @click="clear">清空</view>
    </view>

    <view class="boundless-fp-list" v-if="list.length">
      <view class="boundless-fp-item" v-for="(it, i) in list" :key="it.no" @click="pick(it)">
        <view class="boundless-fp-stripe" :style="{ background: colorOf(it) }"></view>
        <view class="boundless-fp-logo">
          <image v-if="logoOf(it)" class="boundless-fp-logo-img" :src="logoOf(it)" mode="aspectFit" />
          <text v-else class="boundless-fp-logo-t" :style="{ color: colorOf(it) }">{{ shortOf(it) }}</text>
        </view>
        <view class="boundless-fp-body">
          <view class="boundless-fp-no-row">
            <text class="boundless-fp-no">{{ it.no }}</text>
            <text class="boundless-fp-org" v-if="orgOf(it)">{{ orgOf(it) }}</text>
          </view>
          <view class="boundless-fp-route">
            <view class="boundless-fp-route-line">
              <text class="boundless-fp-route-dot boundless-start"></text>
              <text class="boundless-fp-route-txt">{{ it.start || '起点未知' }}</text>
            </view>
            <view class="boundless-fp-route-line">
              <text class="boundless-fp-route-dot boundless-end"></text>
              <text class="boundless-fp-route-txt">{{ it.end || '终点未知' }}</text>
            </view>
          </view>
        </view>
        <view class="boundless-fp-rm" title="移除收藏" @click.stop="remove(it)">✕</view>
      </view>
    </view>

    <!-- 空态：光环 + 入口引导，不再是一行干巴巴的提示 -->
    <view class="boundless-fp-empty" v-else>
      <view class="boundless-fp-empty-glow"><text class="boundless-fp-empty-ico">☆</text></view>
      <text class="boundless-fp-empty-t">还没有收藏线路</text>
      <text class="boundless-fp-empty-s">把常坐的线路收进来，下次一点就能查询实时公交</text>
      <view class="boundless-fp-where-row">
        <view class="boundless-fp-where"><text class="boundless-fp-where-i">⌕</text>搜索联想</view>
        <view class="boundless-fp-where"><text class="boundless-fp-where-i">◉</text>实时公交</view>
        <view class="boundless-fp-where"><text class="boundless-fp-where-i">▤</text>线路库</view>
      </view>
      <text class="boundless-fp-empty-tip">点线路旁的 ☆ 即可加入</text>
    </view>
  </view>
</template>

<script>
import { getFavorites, removeFavorite, clearFavorites, onFavoritesChange, toPick, FAV_MAX } from "../utils/favorites.ts"
import { companyOf } from "../utils/companies.ts"
import { assetUrl } from "../utils/asset.ts"

export default {
  name: 'FavPanel',
  emits: ['pick'],
  // plain：并入宿主窗体内（标题由宿主给），此时不重复渲染「线路收藏夹」标题
  props: { plain: { type: Boolean, default: false } },
  // 初始化收藏列表、容量上限与订阅清理函数
  data() {
    return { list: [], max: FAV_MAX, off: null }
  },
  computed: {
    // 计算收藏容量进度百分比字符串
    progress() {
      return (this.max ? Math.min(100, (this.list.length / this.max) * 100) : 0) + '%'
    },
    // 生成收藏概览副标题，按是否有收藏显示不同文案
    subText() {
      return this.list.length ? `已收藏 ${this.list.length} 条常用线路` : '把常坐的线路放在手边'
    },
  },
  // 组件创建时同步收藏列表并订阅收藏变化
  created() {
    this.sync()
    this.off = onFavoritesChange(() => this.sync())
  },
  // Vue3 卸载前退订收藏变化监听
  beforeUnmount() { if (this.off) this.off() },
  // Vue2 销毁后退订收藏变化监听
  destroyed() { if (this.off) this.off() },
  methods: {
    // 从本地存储重新读取收藏列表并刷新视图
    sync() { this.list = getFavorites() },
    // 获取收藏线路对应营运公司的 logo 资源地址
    logoOf(it) {
      return assetUrl(companyOf(it).logo)
    },
    // 获取收藏线路对应营运公司的主题色
    colorOf(it) {
      return companyOf(it).color
    },
    // 获取公司简称前两字作为文字 logo
    shortOf(it) {
      return companyOf(it).label.slice(0, 2)
    },
    // 获取收藏线路对应营运公司的完整名称
    orgOf(it) {
      return companyOf(it).label
    },
    // 按线路号移除单条收藏并弹出提示
    remove(it) {
      this.list = removeFavorite(it.no)
      uni.showToast({ title: `已移除 ${it.no}`, icon: 'none' })
    },
    // 清空整个收藏夹并弹出提示
    clear() {
      this.list = clearFavorites()
      uni.showToast({ title: '收藏夹已清空', icon: 'none' })
    },
    // 点击收藏项时向父组件抛出线路查询事件
    pick(it) {
      this.$emit('pick', toPick(it))
    },
  },
}
</script>

<style scoped>
/* 收藏夹：概览条 + 容量进度 + 卡片列表 / 空态光环。
   非 plain（落地页）自带卡壳；plain（FloatWin 内）沿用窗体卡壳，只留内边距，避免套娃。 */
.boundless-fav-panel { padding: 26rpx 28rpx 28rpx; }
.boundless-fav-panel:not(.boundless-is-plain) {
  background: rgba(11, 16, 32, 0.88);
  border: 2rpx solid rgba(255, 255, 255, 0.12);
  border-radius: 32rpx;
  box-shadow: 0 18rpx 48rpx rgba(0, 0, 0, 0.32), inset 0 1rpx 0 rgba(255, 255, 255, 0.14);
}

/* 底部暗花纹理（2026-12-04）：只在非 is-plain（自己持有外壳）时画 */
.boundless-fav-panel:not(.boundless-is-plain) { position: relative; }
.boundless-fav-panel:not(.boundless-is-plain)::after {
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
  border-radius: 0 0 32rpx 32rpx;
}

/* ── 概览条 ── */
.boundless-fp-hero { display: flex; align-items: center; gap: 18rpx; }
.boundless-fp-hero-ico {
  flex: 0 0 auto; width: 68rpx; height: 68rpx; border-radius: 26rpx;
  display: flex; align-items: center; justify-content: center;
  font-size: 34rpx; color: #fff;
  background: linear-gradient(135deg, rgba(var(--boundless-ac-rgb), 0.95), rgba(var(--boundless-ac-rgb), 0.42));
  box-shadow: 0 8rpx 22rpx rgba(var(--boundless-ac-rgb), 0.26);
}
.boundless-fp-hero-txt { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.boundless-fp-title { font-size: 30rpx; font-weight: 700; color: #f1f5f9; letter-spacing: 1rpx; }
.boundless-fp-sub { font-size: 21rpx; color: rgba(255, 255, 255, 0.46); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.boundless-fp-count {
  flex: 0 0 auto; display: flex; align-items: baseline; gap: 4rpx;
  padding: 8rpx 18rpx; border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.06);
  border: 2rpx solid rgba(255, 255, 255, 0.1);
}
.boundless-fp-count-n { font-size: 32rpx; font-weight: 800; color: var(--boundless-ac-text, #67e8f9); line-height: 1; }
.boundless-fp-count-d { font-size: 20rpx; color: rgba(255, 255, 255, 0.42); }

/* ── 容量进度 ── */
.boundless-fp-bar {
  height: 6rpx; margin: 20rpx 0 16rpx; border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.08); overflow: hidden;
}
.boundless-fp-bar-in {
  height: 100%; border-radius: 999rpx;
  background: linear-gradient(90deg, rgba(var(--boundless-ac-rgb), 0.55), var(--boundless-ac, #67e8f9));
  transition: width 0.3s ease;
}

/* ── 工具行 ── */
.boundless-fp-tools { display: flex; align-items: center; gap: 12rpx; margin-bottom: 20rpx; }
.boundless-fp-hint { flex: 1 1 auto; min-width: 0; font-size: 21rpx; color: rgba(255, 255, 255, 0.4); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.boundless-fp-clear {
  flex: 0 0 auto; font-size: 21rpx; color: #fda4af;
  padding: 6rpx 18rpx; border-radius: 999rpx;
  background: rgba(244, 63, 94, 0.1);
  border: 2rpx solid rgba(244, 63, 94, 0.22);
  cursor: pointer;
}
.boundless-fp-clear:active { transform: scale(0.94); }

/* ── 收藏列表 ── */
.boundless-fp-list { display: flex; flex-direction: column; gap: 12rpx; }
.boundless-fp-item {
  position: relative; overflow: hidden;
  display: flex; align-items: center; gap: 14rpx;
  padding: 18rpx 18rpx 18rpx 22rpx; border-radius: 24rpx;
  background: rgba(255, 255, 255, 0.045);
  border: 2rpx solid rgba(255, 255, 255, 0.08);
  cursor: pointer;
  transition: background 0.18s, border-color 0.18s, transform 0.18s;
}
.boundless-fp-item:hover {
  background: rgba(255, 255, 255, 0.075);
  border-color: rgba(var(--boundless-ac-rgb), 0.4);
  transform: translateY(-2rpx);
}
.boundless-fp-stripe { position: absolute; left: 0; top: 0; bottom: 0; width: 6rpx; opacity: 0.85; }
.boundless-fp-logo {
  flex: 0 0 auto; width: 54rpx; height: 54rpx; border-radius: 20rpx;
  display: flex; align-items: center; justify-content: center;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: inset 0 0 0 2rpx rgba(0, 0, 0, 0.06);
}
.boundless-fp-logo-img { width: 44rpx; height: 44rpx; }
.boundless-fp-logo-t { font-size: 20rpx; font-weight: 800; }
.boundless-fp-body { flex: 1 1 auto; min-width: 0; }
.boundless-fp-no-row { display: flex; align-items: center; gap: 12rpx; }
.boundless-fp-no { font-size: 30rpx; font-weight: 700; color: #e2e8f0; }
.boundless-fp-org {
  font-size: 19rpx; color: rgba(255, 255, 255, 0.52);
  padding: 2rpx 10rpx; border-radius: 999rpx; background: rgba(255, 255, 255, 0.07);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
/* 起讫点分行：各自独占一行，长站名不再被单行省略号截断 */
.boundless-fp-route { display: flex; flex-direction: column; gap: 6rpx; margin-top: 10rpx; }
.boundless-fp-route-line { display: flex; align-items: center; gap: 10rpx; min-width: 0; }
.boundless-fp-route-dot {
  flex: 0 0 auto; width: 12rpx; height: 12rpx; border-radius: 50%;
  box-shadow: 0 0 0 3rpx rgba(255, 255, 255, 0.06);
}
.boundless-fp-route-dot.boundless-start { background: var(--boundless-ac, #67e8f9); }
.boundless-fp-route-dot.boundless-end { background: #f43f5e; }
.boundless-fp-route-txt {
  flex: 1 1 auto; min-width: 0; font-size: 22rpx; color: rgba(255, 255, 255, 0.72);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.boundless-fp-rm {
  flex: 0 0 auto; width: 44rpx; height: 44rpx; line-height: 44rpx; text-align: center;
  font-size: 22rpx; border-radius: 50%; color: rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.05); cursor: pointer;
}
.boundless-fp-rm:hover { color: #fda4af; background: rgba(244, 63, 94, 0.16); }

/* ── 空态 ── */
.boundless-fp-empty { display: flex; flex-direction: column; align-items: center; padding: 48rpx 0 36rpx; }
.boundless-fp-empty-glow {
  width: 148rpx; height: 148rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: radial-gradient(circle, rgba(var(--boundless-ac-rgb), 0.18) 0%, rgba(var(--boundless-ac-rgb), 0.04) 60%, transparent 72%);
  border: 2rpx solid rgba(var(--boundless-ac-rgb), 0.16);
  margin-bottom: 26rpx;
}
.boundless-fp-empty-ico { font-size: 68rpx; line-height: 1; color: rgba(var(--boundless-ac-rgb), 0.55); }
.boundless-fp-empty-t { font-size: 30rpx; font-weight: 700; color: rgba(255, 255, 255, 0.86); }
.boundless-fp-empty-s { font-size: 22rpx; color: rgba(255, 255, 255, 0.44); margin-top: 10rpx; text-align: center; line-height: 1.6; }
.boundless-fp-where-row { display: flex; flex-wrap: wrap; justify-content: center; gap: 12rpx; margin-top: 28rpx; }
.boundless-fp-where {
  display: flex; align-items: center; gap: 8rpx;
  font-size: 21rpx; color: rgba(255, 255, 255, 0.62);
  padding: 10rpx 20rpx; border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.05);
  border: 2rpx solid rgba(255, 255, 255, 0.09);
}
.boundless-fp-where-i { font-size: 22rpx; color: var(--boundless-ac-text, #67e8f9); }
.boundless-fp-empty-tip { font-size: 20rpx; color: rgba(255, 255, 255, 0.3); margin-top: 22rpx; }

/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .boundless-fp-sub { font-size: 30rpx !important; }
  .boundless-fp-count-d { font-size: 29rpx !important; }
  .boundless-fp-hint { font-size: 30rpx !important; }
  .boundless-fp-clear { font-size: 30rpx !important; }
  .boundless-fp-logo-t { font-size: 29rpx !important; }
  .boundless-fp-org { font-size: 28rpx !important; }
  .boundless-fp-route-txt { font-size: 31rpx !important; }
  .boundless-fp-rm { font-size: 31rpx !important; }
  .boundless-fp-empty-s { font-size: 31rpx !important; }
  .boundless-fp-where { font-size: 30rpx !important; }
  .boundless-fp-where-i { font-size: 31rpx !important; }
  .boundless-fp-empty-tip { font-size: 29rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
