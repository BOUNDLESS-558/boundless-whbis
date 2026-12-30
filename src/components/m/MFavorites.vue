<template>
  <view class="boundless-mfav">
    <view class="boundless-mfav-head">
      <view class="boundless-mfav-back" data-tip="返回首页" @click="$emit('close')">
        <MIcon name="back" :size="22" />
      </view>
      <view class="boundless-mfav-title">收藏夹</view>
      <view class="boundless-mfav-count">{{ list.length }} / {{ favMax }}</view>
    </view>
    <!-- 容量进度 + 清空（与 PC 收藏夹一致） -->
    <view class="boundless-mfav-bar"><view class="boundless-mfav-bar-in" :style="{ width: progress }"></view></view>
    <view class="boundless-mfav-tools" v-if="list.length">
      <text class="boundless-mfav-hint">点一条直达实时公交</text>
      <view class="boundless-mfav-clear" data-tip="清空全部收藏线路" @click="clearAll">清空</view>
    </view>
    <view class="boundless-m-page boundless-m-page--tab" ref="scrollEl">
      <view class="boundless-m-empty" v-if="!list.length">
        <MIcon name="star" :size="34" />
        <text>还没有收藏线路</text>
        <text>在线路详情页点右上角星标即可收藏（最多 {{ favMax }} 条）</text>
      </view>
      <view class="boundless-mfav-item" v-for="f in list" :key="f.no" @click="pick(f)">
        <text class="boundless-m-badge">{{ f.no }}</text>
        <view class="boundless-mfav-item-main">
          <view class="boundless-mfav-route">{{ (f.start || '起点未知') + ' → ' + (f.end || '终点未知') }}</view>
          <view class="boundless-mfav-sub">{{ f.org || companyLabel(f) || '公交线路' }}</view>
        </view>
        <view class="boundless-mfav-del" @click.stop="remove(f)">
          <MIcon name="star-fill" :size="20" />
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import MIcon from './MIcon.vue'
import { getFavorites, removeFavorite, toPick, FAV_MAX } from '../../utils/favorites.ts'
import { companyOf } from '../../utils/companies.ts'
import { bindScrollMemo, elOf } from '../../utils/mobile/scrollMemo.ts'

export default {
  name: 'MFavorites',
  components: { MIcon },
  emits: ['pick', 'close'],
  // 收藏列表与上限
  data() {
    return {
      list: [],
      favMax: FAV_MAX,
    }
  },
  computed: {
    // 收藏容量进度（0~100%）
    progress() {
      return Math.min(100, Math.round((this.list.length / (this.favMax || 10)) * 100)) + '%'
    },
  },
  // 挂载时读取收藏并恢复上次滚动位置
  mounted() {
    this.reload()
    this.$nextTick(() => {
      this._offScroll = bindScrollMemo(elOf(this.$refs.scrollEl), 'whbis:scroll-fav')
    })
  },
  // 卸载时解绑滚动监听
  beforeUnmount() {
    if (this._offScroll) { this._offScroll(); this._offScroll = null }
  },
  methods: {
    // 清空全部收藏
    clearAll() {
      const arr = [...this.list]
      arr.forEach((f) => { try { removeFavorite(f.no) } catch (e) { /* 单条失败忽略 */ } })
      this.reload()
      uni.showToast({ title: '已清空收藏夹', icon: 'none' })
    },
    // 刷新收藏列表
    reload() {
      try {
        this.list = getFavorites()
      } catch (e) {
        this.list = []
      }
    },
    // 公司名称（收藏项缺少 org 时按公司 key 兜底）
    companyLabel(f) {
      try {
        return companyOf({ no: f.no, companyKey: f.companyKey }).label
      } catch (e) {
        return ''
      }
    },
    // 点收藏：转成选线对象上抛
    pick(f) {
      this.$emit('pick', toPick(f))
    },
    // 取消收藏
    remove(f) {
      try {
        removeFavorite(f.no)
      } catch (e) {
        // 忽略存储异常
      }
      this.reload()
    },
  },
}
</script>

<style scoped>
.boundless-mfav {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding-top: calc(env(safe-area-inset-top, 0px) + 14px);
}
.boundless-mfav-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 16px 6px 6px;
}
.boundless-mfav-back {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  color: #eef1ff;
}
.boundless-mfav-back:active {
  background: rgba(255, 255, 255, 0.08);
}
.boundless-mfav-title {
  font-size: 22px;
  font-weight: 800;
  color: #eef1ff;
}
.boundless-mfav-count {
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mfav-bar {
  margin: 8px 16px 0;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  overflow: hidden;
}
.boundless-mfav-bar-in {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--boundless-ac, #6366f1), var(--boundless-ac-2, #06b6d4));
  transition: width 0.2s ease;
}
.boundless-mfav-tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 18px 0;
}
.boundless-mfav-hint {
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mfav-clear {
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  color: #fecdd3;
  background: rgba(244, 63, 94, 0.16);
}
.boundless-mfav-item {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 10px 12px;
  margin-bottom: 8px;
  border-radius: 14px;
  background: rgba(18, 24, 44, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.boundless-mfav-item:active {
  background: rgba(255, 255, 255, 0.07);
}
.boundless-mfav-item-main {
  flex: 1;
  min-width: 0;
}
.boundless-mfav-route {
  font-size: 14px;
  font-weight: 600;
  color: #eef1ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mfav-sub {
  margin-top: 3px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.46);
}
.boundless-mfav-del {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  color: #fbbf24;
  background: rgba(255, 255, 255, 0.05);
}
</style>
