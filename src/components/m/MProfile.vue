<template>
  <view class="boundless-mprof">
    <!-- 主页面 -->
    <block v-if="!sub">
      <view class="boundless-mprof-scroll">
        <view class="boundless-mprof-topbar">
          <view class="boundless-m-appbar-btn" @click="$emit('close')">
            <MIcon name="back" :size="24" />
          </view>
          <view class="boundless-mprof-topbar-title">我的</view>
        </view>
        <!-- 个人资料卡 -->
        <view class="boundless-mprof-hero">
          <view class="boundless-mprof-avatar" @click="onChangeAvatar">
            <image v-if="avatar" class="boundless-mprof-avatar-img" :src="avatar" mode="aspectFill" />
            <text v-else class="boundless-mprof-avatar-txt">{{ avatarLetter }}</text>
          </view>
          <view class="boundless-mprof-hero-main">
            <view class="boundless-mprof-name-row">
              <input
                class="boundless-mprof-name-input"
                v-model="dispName"
                type="text"
                maxlength="16"
                placeholder="设置用户名"
                placeholder-class="boundless-mprof-ph"
                @confirm="saveName"
              />
              <view class="boundless-mprof-name-save" @click="saveName">保存</view>
            </view>
            <view class="boundless-mprof-account">账号 {{ account }} · 不可修改</view>
          </view>
        </view>
        <view class="boundless-mprof-avatar-ops" v-if="avatar">
          <view class="boundless-m-btn boundless-m-btn--sm" @click="onResetAvatar">恢复默认头像</view>
        </view>

        <!-- 设置分组 -->
        <view class="boundless-mprof-group-title">账号与安全</view>
        <view class="boundless-m-card">
          <view class="boundless-m-row" @click="openSub('security')">
            <view class="boundless-m-row-ico"><MIcon name="user" :size="19" /></view>
            <view class="boundless-m-row-main">
              <view class="boundless-m-row-title">登录与密码</view>
              <view class="boundless-m-row-sub">{{ sessionLabel }} · {{ pwdCustom ? '自定义密码' : '预置口令' }}</view>
            </view>
            <MIcon name="chevron" :size="18" />
          </view>
        </view>

        <view class="boundless-mprof-group-title">偏好设置</view>
        <view class="boundless-m-card">
          <view class="boundless-m-row" @click="openSub('refresh')">
            <view class="boundless-m-row-ico"><MIcon name="refresh" :size="19" /></view>
            <view class="boundless-m-row-main">
              <view class="boundless-m-row-title">刷新间隔</view>
              <view class="boundless-m-row-sub">{{ refreshDefault === 0 ? '手动刷新' : refreshDefault + ' 秒' }}</view>
            </view>
            <MIcon name="chevron" :size="18" />
          </view>
          <view class="boundless-m-row" @click="openSub('copy')">
            <view class="boundless-m-row-ico"><MIcon name="export" :size="19" /></view>
            <view class="boundless-m-row-main">
              <view class="boundless-m-row-title">导出方式</view>
              <view class="boundless-m-row-sub">{{ copyLabel }}</view>
            </view>
            <MIcon name="chevron" :size="18" />
          </view>
          <view class="boundless-m-row" @click="openSub('accent')">
            <view class="boundless-m-row-ico"><MIcon name="star" :size="19" /></view>
            <view class="boundless-m-row-main">
              <view class="boundless-m-row-title">主题色</view>
              <view class="boundless-m-row-sub">{{ accentLabel }}</view>
            </view>
            <MIcon name="chevron" :size="18" />
          </view>
          <view class="boundless-m-row" @click="openSub('font')">
            <view class="boundless-m-row-ico"><MIcon name="list" :size="19" /></view>
            <view class="boundless-m-row-main">
              <view class="boundless-m-row-title">界面字体</view>
              <view class="boundless-m-row-sub">{{ fontLabel }}</view>
            </view>
            <MIcon name="chevron" :size="18" />
          </view>
        </view>

        <view class="boundless-mprof-danger">
          <view class="boundless-m-prof-danger-tip">注销后本机账号保留，下次可重新登录</view>
          <view class="boundless-m-btn boundless-m-btn--danger boundless-m-btn--block" v-if="!confirmOut" @click="confirmOut = true">注销登录</view>
          <view class="boundless-mprof-confirm" v-else>
            <view class="boundless-m-btn boundless-m-btn--block" @click="confirmOut = false">取消</view>
            <view class="boundless-m-btn boundless-m-btn--danger boundless-m-btn--block" @click="$emit('logout')">确认注销</view>
          </view>
        </view>
      </view>
    </block>

    <!-- 子页：二级设置页 -->
    <block v-else>
      <view class="boundless-m-appbar boundless-mprof-subbar">
        <view class="boundless-m-appbar-btn" @click="sub = ''">
          <MIcon name="back" :size="24" />
        </view>
        <view class="boundless-m-appbar-title">{{ subTitle }}</view>
      </view>
      <view class="boundless-mprof-scroll">
        <!-- 登录与安全 -->
        <block v-if="sub === 'security'">
          <view class="boundless-mprof-group-title">登录有效期</view>
          <view class="boundless-m-card boundless-mprof-pad">
            <view class="boundless-m-seg">
              <view
                class="boundless-m-seg-item"
                v-for="o in sessionOpts"
                :key="o.days"
                :class="{ 'boundless-is-on': sessionDays === o.days }"
                @click="onSessionDays(o.days)"
              >{{ o.label }}</view>
            </view>
            <view class="boundless-mprof-tip">{{ sessionExpText }}</view>
          </view>

          <view class="boundless-mprof-group-title">登录密码</view>
          <view class="boundless-m-card boundless-mprof-pad">
            <view class="boundless-mprof-tip boundless-mprof-tip--top">{{ pwdCustom ? '已设置自定义密码，可修改或恢复预置口令' : '当前为预置口令，可设置自己的密码（仅存本机哈希）' }}</view>
            <view class="boundless-mprof-field">
              <input class="boundless-m-input boundless-mprof-input" v-model="pwdNew" :password="!pwdShow" type="text" placeholder="新密码（6~32 位）" placeholder-class="boundless-mprof-ph" />
              <view class="boundless-mprof-eye" @click="pwdShow = !pwdShow"><MIcon :name="pwdShow ? 'eye' : 'eye-off'" :size="20" /></view>
            </view>
            <view class="boundless-mprof-field">
              <input class="boundless-m-input boundless-mprof-input" v-model="pwdConfirm" :password="!pwdShow" type="text" placeholder="确认新密码" placeholder-class="boundless-mprof-ph" @confirm="onChangePwd" />
            </view>
            <view class="boundless-mprof-btns">
              <view class="boundless-m-btn boundless-m-btn--ghost" v-if="pwdCustom" @click="onResetPwd">恢复默认口令</view>
              <view class="boundless-m-btn boundless-m-btn--primary" @click="onChangePwd">修改密码</view>
            </view>
          </view>
        </block>

        <!-- 刷新间隔 -->
        <block v-else-if="sub === 'refresh'">
          <view class="boundless-mprof-group-title">刷新间隔（全站统一）</view>
          <view class="boundless-m-card boundless-mprof-pad">
            <view class="boundless-m-seg">
              <view
                class="boundless-m-seg-item"
                v-for="s in refreshOpts"
                :key="s"
                :class="{ 'boundless-is-on': refreshDefault === s }"
                @click="onRefresh(s)"
              >{{ s === 0 ? '手动' : s + ' 秒' }}</view>
            </view>
            <view class="boundless-mprof-tip">实时车辆、地图页刷新按钮共用此设置，改动即时同步。</view>
          </view>
        </block>

        <!-- 导出方式 -->
        <block v-else-if="sub === 'copy'">
          <view class="boundless-mprof-group-title">导出方式（全站统一）</view>
          <view class="boundless-m-card boundless-mprof-pad">
            <view class="boundless-m-seg">
              <view
                class="boundless-m-seg-item"
                v-for="o in copyModeOpts"
                :key="o.key"
                :class="{ 'boundless-is-on': copyMode === o.key }"
                @click="onCopy(o.key)"
              >{{ o.short }}</view>
            </view>
            <view class="boundless-mprof-tip">全站所有导出按钮共用此方式，按钮上的角标显示当前方式。</view>
          </view>
        </block>

        <!-- 主题色 -->
        <block v-else-if="sub === 'accent'">
          <view class="boundless-mprof-group-title">主题色（{{ accentPage + 1 }} / {{ accentPageCount }} 页）</view>
          <view class="boundless-m-card boundless-mprof-pad">
            <view class="boundless-mprof-dots">
              <view
                class="boundless-mprof-dot"
                v-for="p in accentPageList"
                :key="p.hex"
                :class="{ 'boundless-is-on': accent === p.hex }"
                :style="{ background: p.hex }"
                :title="p.label"
                @click="onAccent(p.hex)"
              ></view>
            </view>
            <view class="boundless-mprof-pager">
              <view class="boundless-m-btn boundless-m-btn--sm" :class="{ 'boundless-is-disabled': accentPage <= 0 }" @click="accentPage = Math.max(0, accentPage - 1)">上一页</view>
              <text class="boundless-mprof-pager-info">{{ accentPage + 1 }} / {{ accentPageCount }}</text>
              <view class="boundless-m-btn boundless-m-btn--sm" :class="{ 'boundless-is-disabled': accentPage >= accentPageCount - 1 }" @click="accentPage = Math.min(accentPageCount - 1, accentPage + 1)">下一页</view>
            </view>
            <view class="boundless-mprof-tip">主题色作用于按钮、页签、选中态等强调元素，本机记忆。</view>
          </view>
        </block>

        <!-- 界面字体 -->
        <block v-else-if="sub === 'font'">
          <view class="boundless-mprof-group-title">界面字体（{{ fontPage + 1 }} / {{ fontPageCount }} 页）</view>
          <view class="boundless-m-card boundless-mprof-pad">
            <view class="boundless-mprof-fonts">
              <view
                class="boundless-mprof-font"
                v-for="o in fontPageList"
                :key="o.key"
                :class="{ 'boundless-is-on': uiFont === o.key }"
                @click="onFont(o.key)"
              >
                <text class="boundless-mprof-font-name" :style="{ fontFamily: o.family ? o.family + ', sans-serif' : 'inherit' }">{{ o.label }}</text>
                <text class="boundless-mprof-font-note">{{ o.note }}</text>
              </view>
            </view>
            <view class="boundless-mprof-pager">
              <view class="boundless-m-btn boundless-m-btn--sm" :class="{ 'boundless-is-disabled': fontPage <= 0 }" @click="fontPage = Math.max(0, fontPage - 1)">上一页</view>
              <text class="boundless-mprof-pager-info">{{ fontPage + 1 }} / {{ fontPageCount }}</text>
              <view class="boundless-m-btn boundless-m-btn--sm" :class="{ 'boundless-is-disabled': fontPage >= fontPageCount - 1 }" @click="fontPage = Math.min(fontPageCount - 1, fontPage + 1)">下一页</view>
            </view>
            <view class="boundless-mprof-tip">开源可商用字体按需加载，失败自动回退系统字体。</view>
          </view>
        </block>
      </view>
    </block>
  </view>
</template>

<script>
import MIcon from './MIcon.vue'
import {
  REFRESH_DEFAULT_OPTS,
  COPY_MODE_OPTS,
  ACCENT_PRESETS,
  FONT_OPTS,
  getAccent,
  setAccent,
  getRefreshSec,
  setRefreshSec,
  getCopyMode,
  setCopyMode,
  getFont,
  setFont,
  ensureFontPreviews,
  getDisplayName,
  setDisplayName,
  getSessionDays,
  setSessionDays,
} from '../../utils/settings.ts'
import { currentAccount, getSessionInfo, hasCustomPass, changePassword, resetPassword } from '../../utils/auth.ts'
import { getAvatar, removeAvatar, pickAvatar } from '../../utils/avatar.ts'
import { bindScrollMemo, elOf } from '../../utils/mobile/scrollMemo.ts'

// 登录有效期可选档位
const SESSION_OPTS = [
  { days: 7, label: '7 天' },
  { days: 15, label: '15 天' },
  { days: 30, label: '30 天' },
  { days: 0, label: '永不过期' },
]

export default {
  name: 'MProfile',
  components: { MIcon },
  emits: ['logout', 'close'],
  // 资料、设置与子页状态
  data() {
    return {
      account: '',
      dispName: '',
      avatar: '',
      sub: '',
      confirmOut: false,
      // 安全
      sessionOpts: SESSION_OPTS,
      sessionDays: 30,
      sessionExpText: '',
      pwdCustom: false,
      pwdNew: '',
      pwdConfirm: '',
      pwdShow: false,
      // 偏好
      refreshOpts: REFRESH_DEFAULT_OPTS,
      refreshDefault: 15,
      copyModeOpts: COPY_MODE_OPTS,
      copyMode: 'text',
      accent: '#6366f1',
      accentPresets: ACCENT_PRESETS,
      accentPage: 0,
      fontOpts: FONT_OPTS,
      fontPage: 0,
      uiFont: 'system',
    }
  },
  computed: {
    // 头像首字母
    avatarLetter() {
      return (this.dispName || this.account || '·').trim().charAt(0).toUpperCase()
    },
    // 子页标题
    subTitle() {
      const map = { security: '登录与密码', refresh: '刷新间隔', copy: '导出方式', accent: '主题色', font: '界面字体' }
      return map[this.sub] || ''
    },
    // 有效期摘要
    sessionLabel() {
      const o = this.sessionOpts.find((x) => x.days === this.sessionDays)
      return o ? o.label : this.sessionDays + ' 天'
    },
    // 导出方式摘要
    copyLabel() {
      const o = this.copyModeOpts.find((x) => x.key === this.copyMode)
      return o ? o.label : '文本'
    },
    // 主题色摘要
    accentLabel() {
      const o = this.accentPresets.find((p) => p.hex === this.accent)
      return o ? o.label : this.accent
    },
    // 字体摘要
    fontLabel() {
      const o = this.fontOpts.find((f) => f.key === this.uiFont)
      return o ? o.label : '系统默认'
    },
    // 主题色总页数
    accentPageCount() {
      return Math.ceil(this.accentPresets.length / 36) || 1
    },
    // 当前页主题色
    accentPageList() {
      return this.accentPresets.slice(this.accentPage * 36, this.accentPage * 36 + 36)
    },
    // 字体总页数
    fontPageCount() {
      return Math.ceil(this.fontOpts.length / 20) || 1
    },
    // 当前页字体
    fontPageList() {
      return this.fontOpts.slice(this.fontPage * 20, this.fontPage * 20 + 20)
    },
  },
  watch: {
    // 字体翻页后预载当前页字体预览
    fontPage() {
      this.$nextTick(() => this.preloadFonts())
    },
    // 进入字面子页时预载第一页字体
    sub(v) {
      if (v === 'font') this.$nextTick(() => this.preloadFonts())
    },
  },
  // 挂载时读取账号资料与全部设置，并恢复滚动位置
  mounted() {
    this.loadAll()
    this.$nextTick(() => this.bindScroll())
  },
  // 卸载时解绑滚动监听
  beforeUnmount() {
    this.unbindScroll()
  },
  watch: {
    // 进入 / 退出子页时重新绑定各自的滚动位置
    sub() {
      this.$nextTick(() => this.bindScroll())
    },
  },
  methods: {
    // 读取账号资料与设置当前值
    loadAll() {
      this.account = currentAccount() || ''
      this.dispName = getDisplayName(this.account) || ''
      this.avatar = getAvatar(this.account) || ''
      this.sessionDays = getSessionDays()
      this.refreshSessionText()
      this.pwdCustom = hasCustomPass(this.account)
      this.refreshDefault = getRefreshSec()
      this.copyMode = getCopyMode()
      this.accent = getAccent()
      this.uiFont = getFont()
    },
    // 打开子页
    openSub(key) {
      this.sub = key
    },
    // 预载当前页字体
    preloadFonts() {
      try { ensureFontPreviews(this.fontPageList) } catch (e) { /* 预载失败不影响使用 */ }
    },
    // 更换头像
    onChangeAvatar() {
      pickAvatar(this.account).then((url) => {
        if (!url) return
        this.avatar = url
        uni.showToast({ title: '头像已更新', icon: 'none' })
      })
    },
    // 恢复默认头像
    onResetAvatar() {
      removeAvatar(this.account)
      this.avatar = ''
      this.loadAll()
      uni.showToast({ title: '已恢复默认头像', icon: 'none' })
    },
    // 保存用户名
    saveName() {
      const n = setDisplayName(this.account, this.dispName)
      this.dispName = n
      uni.showToast({ title: n ? '用户名已保存' : '已清空，显示账号名', icon: 'none' })
    },
    // 登录有效期：立即生效并刷新到期文案
    onSessionDays(days) {
      this.sessionDays = setSessionDays(days)
      this.refreshSessionText()
      uni.showToast({ title: days > 0 ? `登录有效期：${days} 天` : '登录有效期：永不过期', icon: 'none' })
    },
    // 刷新会话到期文案
    refreshSessionText() {
      const info = getSessionInfo()
      if (!info) { this.sessionExpText = '会话已失效'; return }
      if (!info.expiresAt) { this.sessionExpText = '已登录 · 永不过期'; return }
      const d = new Date(info.expiresAt)
      const pad = (x) => String(x).padStart(2, '0')
      this.sessionExpText = `已登录 · ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} 到期`
    },
    // 修改密码
    async onChangePwd() {
      if (!this.pwdNew || !this.pwdConfirm) {
        uni.showToast({ title: '请填写新密码', icon: 'none' })
        return
      }
      if (this.pwdNew !== this.pwdConfirm) {
        uni.showToast({ title: '两次输入的新密码不一致', icon: 'none' })
        return
      }
      const r = await changePassword(this.account, this.pwdNew)
      if (!r.ok) {
        uni.showToast({ title: r.error || '修改失败', icon: 'none' })
        return
      }
      this.pwdNew = ''
      this.pwdConfirm = ''
      this.pwdCustom = true
      uni.showToast({ title: r.source === 'db' ? '密码已修改并同步到数据库' : '密码已修改（本机）', icon: 'success' })
    },
    // 恢复默认口令
    async onResetPwd() {
      const r = await resetPassword(this.account)
      if (!r.ok) {
        uni.showToast({ title: r.error || '恢复失败', icon: 'none' })
        return
      }
      this.pwdNew = ''
      this.pwdConfirm = ''
      this.pwdCustom = false
      uni.showToast({ title: r.source === 'db' ? '已恢复默认口令（数据库）' : '已恢复默认口令（本机）', icon: 'success' })
    },
    // 设置刷新间隔
    onRefresh(sec) {
      this.refreshDefault = setRefreshSec(sec)
      uni.showToast({ title: sec > 0 ? `刷新间隔：每 ${sec} 秒` : '刷新间隔：手动', icon: 'none' })
    },
    // 设置导出方式
    onCopy(key) {
      this.copyMode = setCopyMode(key)
      const o = this.copyModeOpts.find((x) => x.key === key)
      uni.showToast({ title: `导出方式：${o ? o.label : key}`, icon: 'none' })
    },
    // 设置主题色
    onAccent(hex) {
      this.accent = setAccent(hex)
    },
    // 设置界面字体
    onFont(key) {
      this.uiFont = setFont(key)
      uni.showToast({ title: `字体已切换：${this.fontLabel}`, icon: 'none' })
    },
  },
}
</script>

<style scoped>
.boundless-mprof {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding-top: calc(env(safe-area-inset-top, 0px) + 12px);
}
.boundless-mprof-subbar {
  height: 48px !important;
  padding-top: 0 !important;
  margin-top: calc(env(safe-area-inset-top, 0px) * -1);
}
.boundless-mprof-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 0 16px calc(56px + env(safe-area-inset-bottom, 0px) + 20px);
}
.boundless-m-prof .boundless-m-appbar {
  position: relative;
}
.boundless-mprof-topbar {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 0 -10px 4px;
}
.boundless-mprof-topbar-title {
  font-size: 18px;
  font-weight: 800;
  color: #eef1ff;
}
.boundless-mprof-hero {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 8px 2px 6px;
}
.boundless-mprof-avatar {
  flex: 0 0 auto;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: linear-gradient(135deg, rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.5), rgba(6, 182, 212, 0.4));
  border: 2px solid rgba(255, 255, 255, 0.2);
}
.boundless-mprof-avatar-img {
  width: 100%;
  height: 100%;
}
.boundless-mprof-avatar-txt {
  font-size: 26px;
  font-weight: 800;
  color: #eef1ff;
}
.boundless-mprof-hero-main {
  flex: 1;
  min-width: 0;
}
.boundless-mprof-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.boundless-mprof-name-input {
  flex: 1;
  min-width: 0;
  height: 40px;
  padding: 0 12px;
  border-radius: 10px;
  font-size: 16px;
  font-weight: 600;
  color: #eef1ff;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.boundless-mprof-ph {
  color: rgba(232, 236, 255, 0.35);
  font-weight: 400;
}
.boundless-mprof-name-save {
  flex: 0 0 auto;
  height: 40px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: #fff;
  background: linear-gradient(135deg, var(--boundless-ac, #6366f1), var(--boundless-ac-hi, #818cf8));
}
.boundless-mprof-account {
  margin-top: 6px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mprof-avatar-ops {
  display: flex;
  padding: 0 2px 8px;
}
.boundless-mprof-group-title {
  margin: 18px 4px 8px;
  font-size: 12px;
  font-weight: 600;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mprof-pad {
  padding: 14px;
}
.boundless-mprof-tip {
  margin-top: 10px;
  font-size: 12px;
  line-height: 1.6;
  color: rgba(232, 236, 255, 0.42);
}
.boundless-mprof-tip--top {
  margin-top: 0;
  margin-bottom: 10px;
}
.boundless-mprof-field {
  position: relative;
  display: flex;
  align-items: center;
  margin-top: 10px;
}
.boundless-mprof-input {
  flex: 1;
  padding-right: 44px;
}
.boundless-mprof-eye {
  position: absolute;
  right: 4px;
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(232, 236, 255, 0.6);
}
.boundless-mprof-btns {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}
.boundless-mprof-btns .boundless-m-btn {
  flex: 1;
}
.boundless-mprof-danger {
  margin-top: 24px;
  padding: 14px;
  border-radius: 16px;
  background: rgba(244, 63, 94, 0.06);
  border: 1px solid rgba(244, 63, 94, 0.18);
}
.boundless-m-prof-danger-tip {
  margin-bottom: 10px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.42);
}
.boundless-mprof-confirm {
  display: flex;
  gap: 8px;
}
.boundless-mprof-dots {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.boundless-mprof-dot {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.22);
}
.boundless-mprof-dot.boundless-is-on {
  border-color: #fff;
  box-shadow: 0 0 0 3px rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.5);
}
.boundless-mprof-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 14px;
}
.boundless-mprof-pager-info {
  font-size: 12px;
  color: rgba(232, 236, 255, 0.5);
}
.boundless-mprof-fonts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.boundless-mprof-font {
  padding: 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid transparent;
}
.boundless-mprof-font.boundless-is-on {
  background: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.16);
  border-color: rgba(var(--boundless-ac-rgb, 99, 102, 241), 0.55);
}
.boundless-mprof-font-name {
  display: block;
  font-size: 15px;
  color: #eef1ff;
}
.boundless-mprof-font-note {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  color: rgba(232, 236, 255, 0.45);
}
</style>

