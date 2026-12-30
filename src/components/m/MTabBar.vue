<template>
  <view class="boundless-m-tabbar">
    <view
      v-for="t in tabs"
      :key="t.key"
      class="boundless-mtb-item"
      :class="{ 'boundless-is-on': tab === t.key }"
      @click="$emit('change', t.key)"
    >
      <view class="boundless-mtb-ico">
        <MIcon :name="t.icon" :size="23" />
      </view>
      <text class="boundless-mtb-label">{{ t.label }}</text>
    </view>
  </view>
</template>

<script>
import MIcon from './MIcon.vue'

export default {
  name: 'MTabBar',
  components: { MIcon },
  // 当前激活 Tab（map / lib / fav / me），由壳组件传入
  props: {
    tab: { type: String, default: 'map' },
  },
  emits: ['change'],
  // 底部四档导航定义
  data() {
    return {
      tabs: [
        { key: 'map', label: '地图', icon: 'map' },
        { key: 'lib', label: '线路', icon: 'list' },
        { key: 'fav', label: '收藏', icon: 'star' },
        { key: 'me', label: '我的', icon: 'user' },
      ],
    }
  },
}
</script>

<style scoped>
.boundless-m-tabbar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
  display: flex;
  align-items: stretch;
  height: calc(56px + env(safe-area-inset-bottom, 0px));
  padding-bottom: env(safe-area-inset-bottom, 0px);
  background: rgba(10, 14, 28, 0.96);
  backdrop-filter: blur(22px) saturate(170%);
  -webkit-backdrop-filter: blur(22px) saturate(170%);
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  box-sizing: border-box;
}
.boundless-mtb-item {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  color: rgba(232, 236, 255, 0.48);
  transition: color 0.16s ease;
}
.boundless-mtb-item.boundless-is-on {
  color: var(--boundless-ac, #818cf8);
}
.boundless-mtb-ico {
  width: 44px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  transition: background 0.16s ease;
}
.boundless-mtb-item.boundless-is-on .boundless-mtb-ico {
  background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.18);
}
.boundless-mtb-label {
  font-size: 11px;
  line-height: 1;
  font-weight: 600;
  letter-spacing: 0.5px;
}
.boundless-mtb-item.boundless-is-on .boundless-mtb-label {
  font-weight: 700;
}
</style>

