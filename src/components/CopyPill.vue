<template>
  <!-- 全站统一的导出胶囊：单段按钮（📤 + 文案 + 当前方式小角标）。
       点击按当前档位立即导出；档位切换入口已移到「账号与设置 → 导出方式」，
       任一处切换后所有胶囊角标同步跟随（全局真源 + onCopyModeChange 订阅）。 -->
  <view class="copy-pill" :class="{ disabled: disabled }" @click="run" :title="runTitle">
    <view class="cp-main">
      <text class="cp-ico">📤</text>
      <text class="cp-label">{{ label }}</text>
      <text class="cp-mode-tag">·{{ cur.short }}</text>
    </view>
  </view>
</template>

<script>
// 导出方式真源：选项、读当前值、订阅全局切换（档位切换入口已移到设置面板）
import { COPY_MODE_OPTS, getCopyMode, onCopyModeChange } from "../utils/settings.ts"

export default {
  name: 'CopyPill',
  props: {
    // 按钮文案（默认「导出」，极简面板可用「线路 / 站点 / 在线」区分导出内容）
    label: { type: String, default: '导出' },
    // 无可复制内容时置灰：点击时给出提示，不触发导出
    disabled: { type: Boolean, default: false },
  },
  // 初始化组件数据：导出档位选项与当前档位
  data() {
    return {
      OPTS: COPY_MODE_OPTS,
      mode: getCopyMode(),
    }
  },
  computed: {
    // 计算当前选中的导出档位配置，找不到时回退到第一项（角标文案取 short）
    cur() {
      return this.OPTS.find((o) => o.key === this.mode) || this.OPTS[0]
    },
    // 生成导出按钮的悬浮提示文案，说明当前方式与切换入口
    runTitle() {
      return this.disabled ? '当前没有可导出的内容' : `按「${this.cur.label}」方式导出（方式可在「账号与设置 → 导出方式」切换）`
    },
  },
  // 组件挂载时订阅全局档位切换，任一处切换后角标实时跟随
  mounted() {
    this._offCopyMode = onCopyModeChange((key) => { this.mode = key })
  },
  // Vue2 销毁前退订全局档位变化，避免内存泄漏
  beforeDestroy() { this.teardown() },
  // Vue 3 命名的等价钩子：两端都写，谁生效都只清理一次
  beforeUnmount() { this.teardown() },
  methods: {
    // 点击按钮时按当前档位触发导出，禁用时给出提示
    run() {
      // 无可导出内容时弹出提示并直接返回
      if (this.disabled) {
        uni.showToast({ title: '当前没有可导出的内容', icon: 'none' })
        return
      }
      this.$emit('copy', this.mode)
    },
    // 退订全局档位变化订阅，避免重复清理
    teardown() {
      // 若已订阅全局档位变化则退订并置空引用
      if (this._offCopyMode) { this._offCopyMode(); this._offCopyMode = null }
    },
  },
}
</script>

<style>
/* 单段导出胶囊：全站统一套用发车时刻面板 .plan-export 的视觉规格。
   去掉原两段式（左执行 + 右档位下拉），档位切换改由「账号与设置 → 导出方式」承担。 */
.copy-pill {
  flex: 0 0 auto;
  height: 42rpx;
  line-height: 42rpx;
  padding: 0 16rpx;
  border-radius: 999rpx;
  font-size: 20rpx;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.72);
  background: rgba(255, 255, 255, 0.05);
  border: 1rpx solid rgba(255, 255, 255, 0.08);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  white-space: nowrap;
  transition: background 0.18s, color 0.18s, border-color 0.18s, transform 0.12s;
}
.copy-pill:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  border-color: rgba(255, 255, 255, 0.16);
}
.copy-pill:active {
  transform: scale(0.95);
}
.copy-pill.disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.cp-main {
  display: flex;
  align-items: center;
  gap: 6rpx;
  width: 100%;
}
.cp-ico {
  font-size: 20rpx;
  line-height: 1;
}
.cp-label {
  font-size: 20rpx;
}
/* 当前导出方式小角标：比主文案更小、透明度更低，内容取真源 short */
.cp-mode-tag {
  font-size: 17rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.45);
  line-height: 1;
}

/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .copy-pill { font-size: 29rpx !important; }
  .cp-ico { font-size: 29rpx !important; }
  .cp-label { font-size: 29rpx !important; }
  .cp-mode-tag { font-size: 25rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
