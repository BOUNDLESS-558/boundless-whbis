<template>
  <!-- 移动端（≤720px）：独立 App 化登录页 -->
  <MLogin v-if="isMobile" />
  <view class="boundless-login" v-else>
    <view class="boundless-login-card">
      <!-- 品牌头：与 LineSearch 主卡同款 logo 底板与渐变标题 -->
      <view class="boundless-lc-head">
        <image class="boundless-lc-logo" :src="logoUrl" mode="aspectFit" />
        <view class="boundless-lc-title">武汉公交信息实时查询</view>
        <view class="boundless-lc-sub">在线营运线路 · 站点 · 实时车辆</view>
      </view>

      <view class="boundless-lc-field">
        <text class="boundless-lc-icon">👤</text>
        <input
          class="boundless-lc-input"
          v-model="account"
          type="text"
          placeholder="请输入账号"
          placeholder-class="boundless-lc-ph"
          confirm-type="next"
        />
      </view>

      <view class="boundless-lc-field">
        <text class="boundless-lc-icon">🔒</text>
        <input
          class="boundless-lc-input"
          v-model="password"
          :password="!showPass"
          placeholder="请输入密码（6~32 位）"
          placeholder-class="boundless-lc-ph"
          confirm-type="done"
          @confirm="submit"
        />
        <view class="boundless-lc-eye" :class="{ 'boundless-on': showPass }" @click="showPass = !showPass" v-html="showPass ? svgEyeOn : svgEyeOff" />
      </view>

      <view class="boundless-lc-remember" @click="toggleRemember">
        <view class="boundless-lc-check" :class="{ 'boundless-on': remember }">
          <text v-if="remember" class="boundless-lc-check-ic">✓</text>
        </view>
        <text class="boundless-lc-remember-t">记住我（下次自动填写账号与密码，本地不存明文）</text>
      </view>

      <view class="boundless-lc-btn" :class="{ 'boundless-busy': busy }" @click="submit">
        {{ busy ? '处理中…' : '登 录' }}
      </view>

      <!-- 忘记密码：免旧密码重设（账号复用上方输入，使用门槛非安全机制） -->
      <view class="boundless-lc-foot">
        <text class="boundless-lc-foot-t" @click="toggleReset">{{ resetOpen ? '返回登录' : '忘记密码？重设密码（无需旧密码）' }}</text>
      </view>
      <view v-if="resetOpen" class="boundless-lc-reset">
        <view class="boundless-lc-field">
          <text class="boundless-lc-icon">🔑</text>
          <input
            class="boundless-lc-input"
            v-model="resetNew"
            :password="!showResetPass"
            type="text"
            placeholder="新密码（6~32 位）"
            placeholder-class="boundless-lc-ph"
          />
          <view class="boundless-lc-eye" :class="{ 'boundless-on': showResetPass }" @click="showResetPass = !showResetPass" v-html="showResetPass ? svgEyeOn : svgEyeOff" />
        </view>
        <view class="boundless-lc-field">
          <text class="boundless-lc-icon">🔑</text>
          <input
            class="boundless-lc-input"
            v-model="resetConfirm"
            :password="!showResetPass"
            type="text"
            placeholder="确认新密码"
            placeholder-class="boundless-lc-ph"
            @confirm="submitReset"
          />
        </view>
        <view class="boundless-lc-btn" :class="{ 'boundless-busy': busy }" @click="submitReset">🔐 重设并登录</view>
      </view>
    </view>

    <!-- 纯前端门槛说明（诚实标注，不装安全机制） -->
    <view class="boundless-lc-note">账号由管理员预置，密码按规则校验；仅存于本机会话，属使用门槛而非安全机制</view>
  </view>
</template>

<script>
import { assetUrl } from '../utils/asset.ts'
import MLogin from '../components/m/MLogin.vue'
import { login, isLoggedIn, setPassword, saveRemember, loadRemember, clearRemember } from '../utils/auth.ts'

const HOME = '/pages/map'

export default {
  name: 'LoginPage',
  components: { MLogin },
  // 初始化登录表单、记住我、免密重设与忙碌态数据
  data() {
    return {
      // 是否移动端（≤720px）：是则渲染 App 化登录页
      isMobile: false,
      account: '',
      password: '',
      remember: false,
      showPass: false,
      // 免旧密码重设：忘记密码时在登录页直接设新密码（账号复用上方输入）
      resetOpen: false,
      resetNew: '',
      resetConfirm: '',
      showResetPass: false,
      // 眼睛图标：单色描边 SVG，跟随文字色（currentColor）、1em 尺寸，避免彩色 emoji 突兀
      svgEyeOn: '<svg viewBox="0 0 24 24" width="1em" height="1em" style="display:block" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-6.2 10-6.2S22 12 22 12s-3.5 6.2-10 6.2S2 12 2 12Z"/><circle cx="12" cy="12" r="2.7"/></svg>',
      svgEyeOff: '<svg viewBox="0 0 24 24" width="1em" height="1em" style="display:block" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m4 4 16 16"/><path d="M9.9 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.8 17.8 0 0 1-2.7 3.5M6.3 6.5A16.4 16.4 0 0 0 2 12s3.5 7 10 7a10.6 10.6 0 0 0 4.4-.9"/><path d="M9.9 9.9a2.9 2.9 0 0 0 4.2 4.2"/></svg>',
      busy: false,
    }
  },
  computed: {
    // 返回品牌 logo 的资源地址
    logoUrl() {
      return assetUrl('/static/img/brand/logo.png')
    },
  },
  // 页面加载时放行已登录用户并回填记住的账号密码
  onLoad(query) {
    // 移动端判定（窄屏进入 App 化登录页）
    this.setupMobile()
    // 已登录还进登录页（回退 / 直接改地址栏）→ 直接放行首页
    if (isLoggedIn()) {
      uni.reLaunch({ url: HOME })
      return
    }
    // 记住我：回填账号与密码（密码经可逆混淆存储，非明文）
    const r = loadRemember()
    // 存在记住的凭据时回填账号、密码并勾选记住我
    if (r) {
      this.account = r.account
      this.password = r.password
      this.remember = true
    }
  },
  onUnload() {
    if (this._mq) {
      if (this._mq.removeEventListener) this._mq.removeEventListener('change', this._onMq)
      else if (this._mq.removeListener) this._mq.removeListener(this._onMq)
      this._mq = null
    }
  },
  methods: {
    setupMobile() {
      // 移动端 UA 判定（浏览器设备模拟 / 真机 / 内置浏览器）
      const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || ''
      const uaMobile = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|OpenHarmony|Windows Phone/i.test(ua)
      // 媒体查询对象（窄屏视口）
      this._mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 720px)') : null
      // 初次判定：移动 UA 或窄屏
      const href = typeof window !== 'undefined' && window.location ? String(window.location.href || '') : ''
      const urlOn = /[?&]mobile=1(?:&|#|$)/.test(href)
      const urlOff = /[?&]mobile=0(?:&|#|$)/.test(href)
      this.isMobile = urlOff ? false : (urlOn || uaMobile || !!(this._mq && this._mq.matches))
      this._onMq = (e) => { this.isMobile = urlOff ? false : (urlOn || uaMobile || !!(e && e.matches)) }
      if (this._mq && this._mq.addEventListener) this._mq.addEventListener('change', this._onMq)
      else if (this._mq && this._mq.addListener) this._mq.addListener(this._onMq)
    },
    // 切换记住我选项，关闭时清空表单与本地存储
    toggleRemember() {
      this.remember = !this.remember
      // 关闭即清空：表单与本地存储一并清掉（需求：关闭后清空记住的账号与密码信息）
      if (!this.remember) {
        clearRemember()
        this.account = ''
        this.password = ''
      }
    },
    // 异步提交登录请求，处理记住我并在成功后跳转
    async submit() {
      if (this.busy) return
      this.busy = true
      try {
        const r = await login(this.account, this.password)
        // 登录失败时提示错误信息并中止流程
        if (!r.ok) {
          uni.showToast({ title: r.error || '登录失败', icon: 'none' })
          return
        }
        // 记住我：开启则保存（可逆混淆），关闭则清除存储
        if (this.remember) saveRemember(this.account, this.password)
        else clearRemember()
        uni.showToast({ title: '欢迎回来', icon: 'success', duration: 800 })
        this.goAfterLogin()
      } finally {
        this.busy = false
      }
    },
    // 切换免旧密码重设面板，收起时清空密码输入
    toggleReset() {
      this.resetOpen = !this.resetOpen
      // 收起重设面板时清空新密码、确认密码与显示态
      if (!this.resetOpen) {
        this.resetNew = ''
        this.resetConfirm = ''
        this.showResetPass = false
      }
    },
    // 异步校验并重设密码，成功后用新密码自动登录
    async submitReset() {
      if (this.busy) return
      // 未填写账号时提示并中止重设
      if (!this.account) {
        uni.showToast({ title: '请先输入账号', icon: 'none' })
        return
      }
      // 新密码为空或两次输入不一致时提示并中止
      if (!this.resetNew || this.resetNew !== this.resetConfirm) {
        uni.showToast({ title: '两次输入的新密码不一致', icon: 'none' })
        return
      }
      const r = setPassword(this.account, this.resetNew)
      // 重设密码失败时提示错误信息并中止
      if (!r.ok) {
        uni.showToast({ title: r.error || '重设失败', icon: 'none' })
        return
      }
      // 重设成功：用新密码直接登录，并同步「记住我」（若开启）
      this.password = this.resetNew
      this.resetOpen = false
      this.resetNew = ''
      this.resetConfirm = ''
      this.showResetPass = false
      await this.submit()
    },
    // 登录成功后按重定向参数跳转到目标页或首页
    goAfterLogin() {
      // H5 带 redirect 时登录后原位恢复；App 端无此参数，直接进首页。
      // 自己从 hash 里取：uni 会把 query 值再编一层，页内 options 里是双重编码，解读不可靠
      // #ifdef H5
      const m = /[?&]redirect=([^&]+)/.exec(window.location.hash || '')
      // 命中重定向参数时解码并跳转到合法的站内页面
      if (m) {
        try {
          // 兼容单层/双层编码（uni 会把 query 值再编一层进入口页 hash）
          let target = decodeURIComponent(m[1])
          if (!/^\/pages\//.test(target)) target = decodeURIComponent(target)
          if (/^\/pages\//.test(target)) {
            uni.reLaunch({ url: target })
            return
          }
        } catch (e) { /* 坏值当没有，落首页 */ }
      }
      // #endif
      uni.reLaunch({ url: HOME })
    },
  },
}
</script>

<style>
/* 页面底：App.vue 的 page 全局背景在这里继续生效，本层只负责居中布局 */
.boundless-login {
  min-height: 100vh;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48rpx;
}
/* 玻璃卡片：与 .mod 主卡同一套毛玻璃口径 */
.boundless-login-card {
  width: 100%;
  max-width: 640rpx;
  box-sizing: border-box;
  padding: 48rpx 40rpx 36rpx;
  border-radius: 32rpx;
  background: rgba(17, 22, 33, 0.86);
  backdrop-filter: blur(30px) saturate(170%);
  -webkit-backdrop-filter: blur(30px) saturate(170%);
  border: 2rpx solid rgba(255, 255, 255, 0.09);
  box-shadow: 0 26rpx 64rpx rgba(0, 0, 0, 0.5), inset 0 1rpx 0 rgba(255, 255, 255, 0.08);
}
/* ---- 品牌头 ---- */
.boundless-lc-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-bottom: 36rpx;
}
.boundless-lc-logo {
  width: 120rpx;
  height: 120rpx;
  padding: 12rpx;
  box-sizing: border-box;
  border-radius: 28rpx;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.06));
  border: 2rpx solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 12rpx 30rpx rgba(0, 0, 0, 0.32), inset 0 1rpx 0 rgba(255, 255, 255, 0.22);
}
.boundless-lc-title {
  margin-top: 22rpx;
  font-size: 40rpx;
  font-weight: 800;
  letter-spacing: 1rpx;
  background: linear-gradient(120deg, #ffffff 0%, #dbe4ff 45%, #a5f3fc 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.boundless-lc-sub {
  margin-top: 10rpx;
  font-size: 22rpx;
  letter-spacing: 1rpx;
  color: rgba(255, 255, 255, 0.45);
}
/* ---- 输入行（凹槽同款） ---- */
.boundless-lc-field {
  margin-top: 24rpx;
  display: flex;
  align-items: center;
  gap: 12rpx;
  height: 84rpx;
  padding: 0 22rpx;
  box-sizing: border-box;
  background: rgba(255, 255, 255, 0.06);
  border: 2rpx solid rgba(255, 255, 255, 0.10);
  border-radius: 26rpx;
  transition: background 0.2s, border-color 0.2s;
}
.boundless-lc-field:focus-within {
  background: rgba(255, 255, 255, 0.09);
  border-color: rgba(34, 211, 238, 0.45);
}
.boundless-lc-icon {
  flex: 0 0 auto;
  font-size: 28rpx;
  opacity: 0.7;
}
.boundless-lc-input {
  flex: 1;
  min-width: 0;
  height: 76rpx;
  line-height: 76rpx;
  font-size: 28rpx;
  color: #fff;
}
.boundless-lc-ph {
  color: rgba(255, 255, 255, 0.35);
}
.boundless-lc-eye {
  flex: 0 0 auto;
  padding: 0 6rpx;
  font-size: 32rpx;
  color: #fff;
  opacity: 0.6;
  cursor: pointer;
  transition: opacity 0.15s;
}
.boundless-lc-eye.boundless-on {
  opacity: 1;
}
/* ---- 主按钮（.search-btn 同款渐变） ---- */
.boundless-lc-btn {
  margin-top: 36rpx;
  height: 88rpx;
  line-height: 88rpx;
  border-radius: 28rpx;
  text-align: center;
  font-size: 30rpx;
  font-weight: 800;
  letter-spacing: 6rpx;
  color: #fff;
  background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
  box-shadow: 0 10rpx 26rpx rgba(79, 110, 247, 0.42), inset 0 1rpx 0 rgba(255, 255, 255, 0.3);
  cursor: pointer;
  transition: transform 0.15s, filter 0.2s;
}
/* ---- 记住我 ---- */
.boundless-lc-remember {
  margin-top: 22rpx;
  display: flex;
  align-items: center;
  gap: 14rpx;
  cursor: pointer;
  user-select: none;
}
.boundless-lc-check {
  flex: 0 0 auto;
  width: 34rpx;
  height: 34rpx;
  box-sizing: border-box;
  border-radius: 16rpx;
  border: 2rpx solid rgba(255, 255, 255, 0.32);
  background: rgba(255, 255, 255, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.18s, border-color 0.18s;
}
.boundless-lc-check.boundless-on {
  background: linear-gradient(135deg, var(--boundless-ac), var(--boundless-ac-2));
  border-color: transparent;
}
.boundless-lc-check-ic {
  font-size: 22rpx;
  line-height: 1;
  color: #fff;
  font-weight: 900;
}
.boundless-lc-remember-t {
  flex: 1;
  min-width: 0;
  font-size: 22rpx;
  line-height: 1.4;
  color: rgba(255, 255, 255, 0.5);
}
.boundless-lc-btn:hover {
  filter: brightness(1.08);
}
.boundless-lc-btn:active {
  transform: scale(0.97);
}
.boundless-lc-btn.boundless-busy {
  filter: brightness(0.7);
  pointer-events: none;
}
/* ---- 免旧密码重设 ---- */
.boundless-lc-reset {
  margin-top: 8rpx;
}
/* ---- 底部切换 ---- */
.boundless-lc-foot {
  margin-top: 26rpx;
  text-align: center;
}
.boundless-lc-foot-t {
  font-size: 23rpx;
  color: rgba(255, 255, 255, 0.45);
  cursor: pointer;
}
.boundless-lc-foot-t:hover {
  color: rgba(165, 243, 252, 0.9);
}
/* ---- 门槛说明 ---- */
.boundless-lc-note {
  margin-top: 28rpx;
  max-width: 640rpx;
  text-align: center;
  font-size: 20rpx;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.3);
}


/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .boundless-lc-sub { font-size: 31rpx !important; }
  .boundless-lc-icon { font-size: 38rpx !important; }
  .boundless-lc-input { font-size: 38rpx !important; }
  .boundless-lc-check-ic { font-size: 31rpx !important; }
  .boundless-lc-remember-t { font-size: 31rpx !important; }
  .boundless-lc-foot-t { font-size: 32rpx !important; }
  .boundless-lc-note { font-size: 29rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>





