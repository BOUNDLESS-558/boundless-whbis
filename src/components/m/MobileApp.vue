<template>
  <view class="boundless-m-app">
    <!-- 首页：卡片式入口（无底部 TabBar） -->
    <view class="boundless-m-tabpage" v-if="!top">
      <MStart
        :line="line"
        @open-search="openScreen('search')"
        @open-map="openMap"
        @open-page="openScreen"
        @open-profile="openScreen('me')"
        @pick-fav="onPickFav"
      />
    </view>

    <!-- 二级页栈：一次只渲染栈顶 -->
    <view class="boundless-m-tabpage" v-else>
      <MHome
        v-if="top.name === 'map'"
        :line="line"
        @back="closeScreen"
        @pick-line="onPickLine"
        @open-search="openScreen('search')"
        @open-data="openScreen('data')"
        @pick-city-line="onPickCityLine"
      />
      <MSearch
        v-else-if="top.name === 'search'"
        :line="line"
        @pick="onPickLine"
        @close="closeScreen"
      />
      <MLibrary v-else-if="top.name === 'lib'" @pick="onPickLine" @close="closeScreen" />
      <MFavorites v-else-if="top.name === 'fav'" @pick="onPickLine" @close="closeScreen" />
      <MDataCenter v-else-if="top.name === 'data'" @pick-line="onPickCityLine" @close="closeScreen" />
      <MProfile v-else-if="top.name === 'me'" @logout="onLogout" @close="closeScreen" />
    </view>
  </view>
</template>

<script>
import '../../styles/mobile.css'
import MStart from './MStart.vue'
import MHome from './MHome.vue'
import MLibrary from './MLibrary.vue'
import MFavorites from './MFavorites.vue'
import MProfile from './MProfile.vue'
import MSearch from './MSearch.vue'
import MDataCenter from './MDataCenter.vue'
import { buildLineCode } from '../../config.js'
import { logout } from '../../utils/auth.ts'
import { toPick } from '../../utils/favorites.ts'

// 上次查过的线路（与桌面端共用同一个本机存储键，mobile ↔ PC 切换不丢线路）
const HOME_LINE_KEY = 'whbis:home-line'
// 上次停留的页面栈（刷新后仍停在原页面）
const MOBILE_STACK_KEY = 'whbis:mobile-stack'
// 可恢复的页面名
const SCREEN_NAMES = ['map', 'search', 'lib', 'fav', 'data', 'me']

export default {
  name: 'MobileApp',
  components: { MStart, MHome, MLibrary, MFavorites, MProfile, MSearch, MDataCenter },
  // 页面栈与当前选中线路
  data() {
    return {
      // 全屏页面栈：空数组 = 首页；栈顶决定当前渲染的页面
      stack: [],
      // 当前线路：{ lineCode, lineNo, lineName, direction, startStop, endStop }
      line: {
        lineCode: '',
        lineNo: '',
        lineName: '',
        direction: 0,
        startStop: '',
        endStop: '',
      },
    }
  },
  computed: {
    // 栈顶页面
    top() {
      return this.stack.length ? this.stack[this.stack.length - 1] : null
    },
  },
  // 挂载时恢复上次线路（与 PC 端共用记忆）
  mounted() {
    this.restoreHomeLine()
    this.restoreStack()
  },
  methods: {
    // 从本机存储读取上次线路（脏数据静默丢弃）
    restoreHomeLine() {
      try {
        let saved = uni.getStorageSync(HOME_LINE_KEY)
        if (typeof saved === 'string') saved = JSON.parse(saved)
        if (saved && saved.lineCode) {
          const code = String(saved.lineCode)
          this.line = {
            lineCode: code,
            lineNo: String(code).split('-')[1] || saved.lineNo || '',
            lineName: saved.lineName || String(code).split('-')[1] || '',
            direction: Number(saved.direction || 0),
            startStop: saved.startStop || '',
            endStop: saved.endStop || '',
          }
          // 刷新页面后直接回到上次查看的线路地图页，而不是退回首页
          this.stack = [{ name: 'map' }]
        }
      } catch (e) {
        // 存储不可用时保持空线路
      }
    },
    // 把当前线路写回本机存储
    saveHomeLine() {
      try {
        const l = this.line
        if (!l.lineCode) {
          uni.removeStorageSync(HOME_LINE_KEY)
          return
        }
        uni.setStorageSync(HOME_LINE_KEY, {
          lineCode: l.lineCode,
          lineName: l.lineName,
          direction: l.direction,
          startStop: l.startStop,
          endStop: l.endStop,
        })
      } catch (e) {
        // 存储失败不影响本次使用
      }
    },
    // 恢复上次停留的页面栈（刷新后仍停留在原页面）
    restoreStack() {
      try {
        let saved = uni.getStorageSync(MOBILE_STACK_KEY)
        if (typeof saved === 'string') saved = JSON.parse(saved)
        if (Array.isArray(saved)) {
          const list = saved.filter((it) => it && typeof it.name === 'string' && SCREEN_NAMES.includes(it.name))
          if (list.length) this.stack = list.map((it) => ({ name: it.name }))
        }
      } catch (e) { /* 存储不可用则用默认页面 */ }
    },
    // 持久化当前页面栈
    saveStack() {
      try {
        if (!this.stack.length) uni.removeStorageSync(MOBILE_STACK_KEY)
        else uni.setStorageSync(MOBILE_STACK_KEY, this.stack.map((it) => ({ name: it.name })))
      } catch (e) { /* 忽略 */ }
    },
    // 打开二级页（同名不重复压栈）
    openScreen(name) {
      if (!name) return
      if (this.top && this.top.name === name) return
      this.stack.push({ name })
      this.saveStack()
    },
    // 关闭栈顶二级页
    closeScreen() {
      this.stack.pop()
      this.saveStack()
    },
    // 首页“最近线路”入口：有线路直接进地图页，否则进搜索页
    openMap() {
      if (this.line.lineCode) {
        this.stack = [{ name: 'map' }]
        this.saveStack()
      } else {
        this.openScreen('search')
      }
    },
    // 统一选线出口：写入线路、进入地图页并落盘
    onPickLine(p) {
      if (!p) return
      const raw = p.lineCode || buildLineCode(p.lineName || p.lineNo || '', Number(p.direction || 0))
      const code = String(raw)
      const no = code.split('-')[1] || p.lineNo || p.lineName || ''
      this.line = {
        lineCode: code,
        lineNo: no,
        lineName: p.lineName || no,
        direction: Number(p.direction || 0),
        startStop: p.startStop || '',
        endStop: p.endStop || '',
      }
      this.stack = [{ name: 'map' }]
      this.saveHomeLine()
      this.saveStack()
    },
    // 首页常用线路点击
    onPickFav(f) {
      try {
        this.onPickLine(toPick(f))
      } catch (e) {
        // 收藏项脏数据忽略
      }
    },
    // 从全市/数据中心里按车辆所属线路直接打开该线路
    onPickCityLine(no, dir) {
      const name = String(no || '').trim()
      if (!name) return
      this.onPickLine({
        lineCode: buildLineCode(name, Number(dir || 0)),
        lineName: name,
        direction: Number(dir || 0),
      })
    },
    // 注销登录：清本地会话并回到登录页
    onLogout() {
      try {
        logout()
      } catch (e) {
        // 忽略登出异常
      }
      uni.reLaunch({ url: '/pages/login' })
    },
  },
}
</script>

