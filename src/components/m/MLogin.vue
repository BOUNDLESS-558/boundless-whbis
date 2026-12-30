<template>
  <view class="boundless-m-app boundless-mlogin">
    <view class="boundless-mlg-inner">
      <view class="boundless-mlg-brand">
        <image class="boundless-mlg-logo" :src="logoUrl" mode="aspectFit" />
        <view class="boundless-mlg-title">武汉公交信息实时查询</view>
        <view class="boundless-mlg-sub">在线营运线路 · 站点 · 实时车辆</view>
      </view>

      <view class="boundless-mlg-card">
        <view class="boundless-mlg-field">
          <MIcon name="user" :size="20" />
          <input
            class="boundless-mlg-input"
            v-model="account"
            type="text"
            placeholder="请输入账号"
            placeholder-class="boundless-mlg-ph"
            confirm-type="next"
          />
        </view>
        <view class="boundless-mlg-field">
          <MIcon name="eye" :size="20" />
          <input
            class="boundless-mlg-input"
            v-model="password"
            :password="!showPass"
            type="text"
            placeholder="请输入密码（6~32 位）"
            placeholder-class="boundless-mlg-ph"
            confirm-type="done"
            @confirm="submit"
          />
          <view class="boundless-mlg-eye" @click="showPass = !showPass">
            <MIcon :name="showPass ? 'eye-off' : 'eye'" :size="20" />
          </view>
        </view>

        <view class="boundless-mlg-remember" @click="toggleRemember">
          <view class="boundless-mlg-check" :class="{ 'boundless-on': remember }">
            <MIcon v-if="remember" name="check" :size="13" />
          </view>
          <text class="boundless-mlg-remember-t">记住我（本地不存明文）</text>
        </view>

        <view class="boundless-m-btn boundless-m-btn--primary boundless-m-btn--block boundless-mlg-btn" :class="{ 'boundless-is-disabled': busy }" @click="submit">
          <MIcon name="arrow" :size="18" />
          <text>{{ busy ? '处理中…' : '登录' }}</text>
        </view>

        <view class="boundless-mlg-foot">
          <text class="boundless-mlg-foot-t" @click="toggleReset">{{ resetOpen ? '返回登录' : '忘记密码？重设密码（无需旧密码）' }}</text>
        </view>

        <view v-if="resetOpen" class="boundless-mlg-reset">
          <view class="boundless-mlg-field">
            <MIcon name="eye" :size="20" />
            <input
              class="boundless-mlg-input"
              v-model="resetNew"
              :password="!showReset"
              type="text"
              placeholder="新密码（6~32 位）"
              placeholder-class="boundless-mlg-ph"
            />
            <view class="boundless-mlg-eye" @click="showReset = !showReset">
              <MIcon :name="showReset ? 'eye-off' : 'eye'" :size="20" />
            </view>
          </view>
          <view class="boundless-mlg-field">
            <MIcon name="eye" :size="20" />
            <input
              class="boundless-mlg-input"
              v-model="resetConfirm"
              :password="!showReset"
              type="text"
              placeholder="确认新密码"
              placeholder-class="boundless-mlg-ph"
            />
          </view>
          <view class="boundless-m-btn boundless-m-btn--primary boundless-m-btn--block boundless-mlg-btn" :class="{ 'boundless-is-disabled': busy }" @click="submitReset">
            <text>重设并登录</text>
          </view>
        </view>
      </view>

      <view class="boundless-mlg-note">账号由管理员预置，密码按规则校验；仅存于本机会话，属使用门槛而非安全机制</view>
    </view>
  </view>
</template>

<script>
import MIcon from './MIcon.vue'
import { assetUrl } from '../../utils/asset.ts'
import { login, isLoggedIn, setPassword, saveRemember, loadRemember, clearRemember } from '../../utils/auth.ts'

// 登录成功后的首页
const HOME = '/pages/map'

export default {
  name: 'MLogin',
  components: { MIcon },
  // 表单与交互状态
  data() {
    return {
      account: '',
      password: '',
      remember: false,
      showPass: false,
      resetOpen: false,
      resetNew: '',
      resetConfirm: '',
      showReset: false,
      busy: false,
    }
  },
  computed: {
    // 品牌 logo 地址（基址感知）
    logoUrl() {
      return assetUrl('/static/img/brand/logo.png')
    },
  },
  // 已登录直接放行；否则回填记住的账号密码
  mounted() {
    if (isLoggedIn()) {
      uni.reLaunch({ url: HOME })
      return
    }
    const r = loadRemember()
    if (r) {
      this.account = r.account
      this.password = r.password
      this.remember = true
    }
  },
  methods: {
    // 切换记住我（关闭时清空账号密码）
    toggleRemember() {
      this.remember = !this.remember
      if (!this.remember) {
        clearRemember()
        this.account = ''
        this.password = ''
      }
    },
    // 提交登录
    async submit() {
      if (this.busy) return
      this.busy = true
      try {
        const r = await login(this.account, this.password)
        if (!r.ok) {
          uni.showToast({ title: r.error || '登录失败', icon: 'none' })
          return
        }
        if (this.remember) saveRemember(this.account, this.password)
        else clearRemember()
        uni.showToast({ title: '欢迎回来', icon: 'success', duration: 800 })
        uni.reLaunch({ url: HOME })
      } finally {
        this.busy = false
      }
    },
    // 展开 / 收起重设密码区域
    toggleReset() {
      this.resetOpen = !this.resetOpen
      if (!this.resetOpen) {
        this.resetNew = ''
        this.resetConfirm = ''
        this.showReset = false
      }
    },
    // 重设密码并自动登录
    async submitReset() {
      if (this.busy) return
      if (!this.account) {
        uni.showToast({ title: '请先输入账号', icon: 'none' })
        return
      }
      if (!this.resetNew || this.resetNew !== this.resetConfirm) {
        uni.showToast({ title: '两次输入的新密码不一致', icon: 'none' })
        return
      }
      const r = setPassword(this.account, this.resetNew)
      if (!r.ok) {
        uni.showToast({ title: r.error || '重设失败', icon: 'none' })
        return
      }
      this.password = this.resetNew
      this.resetOpen = false
      await this.submit()
    },
  },
}
</script>

<style scoped>
.boundless-mlogin {
  justify-content: flex-start;
  background:
    radial-gradient(60% 45% at 72% 12%, rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.3), transparent 70%),
    radial-gradient(55% 40% at 14% 88%, rgba(6, 182, 212, 0.2), transparent 70%),
    #070b18;
}
.boundless-mlg-inner {
  flex: 1;
  overflow-y: auto;
  padding: calc(env(safe-area-inset-top, 0px) + 56px) 20px calc(env(safe-area-inset-bottom, 0px) + 28px);
  display: flex;
  flex-direction: column;
}
.boundless-mlg-brand {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-bottom: 28px;
}
.boundless-mlg-logo {
  width: 68px;
  height: 68px;
  border-radius: 18px;
}
.boundless-mlg-title {
  margin-top: 14px;
  font-size: 21px;
  font-weight: 800;
  color: #eef1ff;
  letter-spacing: 0.5px;
}
.boundless-mlg-sub {
  margin-top: 6px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.5);
}
.boundless-mlg-card {
  padding: 18px 16px;
  border-radius: 20px;
  background: rgba(16, 22, 42, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
}
.boundless-mlg-field {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 50px;
  padding: 0 14px;
  margin-bottom: 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: rgba(232, 236, 255, 0.55);
}
.boundless-mlg-input {
  flex: 1;
  min-width: 0;
  height: 48px;
  font-size: 16px;
  color: #eef1ff;
  background: transparent;
  border: none;
}
.boundless-mlg-ph {
  color: rgba(232, 236, 255, 0.38);
}
.boundless-mlg-eye {
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.boundless-mlg-remember {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 2px 14px;
}
.boundless-mlg-check {
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  color: #06121f;
}
.boundless-mlg-check.boundless-on {
  background: linear-gradient(135deg, #67e8f9, #22d3ee);
  border-color: transparent;
}
.boundless-mlg-remember-t {
  font-size: 12px;
  color: rgba(232, 236, 255, 0.55);
}
.boundless-mlg-btn {
  height: 48px;
  font-size: 16px;
}
.boundless-mlg-foot {
  padding-top: 14px;
  text-align: center;
}
.boundless-mlg-foot-t {
  font-size: 13px;
  color: rgba(232, 236, 255, 0.55);
}
.boundless-mlg-reset {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.boundless-mlg-note {
  margin-top: 18px;
  padding: 0 10px;
  text-align: center;
  font-size: 11px;
  line-height: 1.6;
  color: rgba(232, 236, 255, 0.35);
}
</style>

