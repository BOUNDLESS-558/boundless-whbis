<template>
  <view class="boundless-mlib">
    <view class="boundless-mlib-head">
      <view class="boundless-mlib-back" data-tip="返回首页" @click="$emit('close')">
        <MIcon name="back" :size="22" />
      </view>
      <view class="boundless-mlib-head-main">
        <view class="boundless-mlib-title">线路库</view>
        <view class="boundless-mlib-sub">全市 {{ totalCount }} 条 · 集团 / 蔡城 / 木兰 / 汉奇等</view>
      </view>
    </view>

    <view class="boundless-mlib-hero">
      <view class="boundless-mlib-search">
        <MIcon name="search" :size="18" />
        <input
          class="boundless-mlib-input"
          v-model="keyword"
          type="text"
          placeholder="搜索线路号 / 首末站"
          placeholder-class="boundless-mlib-ph"
          confirm-type="search"
        />
        <view class="boundless-mlib-clear" v-if="keyword" data-tip="清空关键字" @click="keyword = ''">
          <MIcon name="close" :size="16" />
        </view>
      </view>
      <view class="boundless-mlib-stats">
        <view class="boundless-mlib-stat" :class="{ 'boundless-on': status === 'live' }" @click="status = status === 'live' ? 'all' : 'live'">
          <text class="boundless-mlib-stat-n boundless-is-run">{{ stats.live }}</text>
          <text class="boundless-mlib-stat-l">营运中</text>
        </view>
        <view class="boundless-mlib-stat" :class="{ 'boundless-on': status === 'end' }" @click="status = status === 'end' ? 'all' : 'end'">
          <text class="boundless-mlib-stat-n boundless-is-idle">{{ stats.end }}</text>
          <text class="boundless-mlib-stat-l">已收班</text>
        </view>
        <view class="boundless-mlib-stat" :class="{ 'boundless-on': status === 'off' }" @click="status = status === 'off' ? 'all' : 'off'">
          <text class="boundless-mlib-stat-n boundless-is-stop">{{ stats.off }}</text>
          <text class="boundless-mlib-stat-l">已停运</text>
        </view>
      </view>
    </view>

    <view class="boundless-mlib-filters">
      <view class="boundless-mlib-frow">
        <text class="boundless-mlib-fl">主体</text>
        <view class="boundless-mlib-fchips">
          <view class="boundless-m-chip" :class="{ 'boundless-is-on': company === 'all' }" @click="setCompany('all')">全部</view>
          <view
            class="boundless-m-chip"
            v-for="c in companies"
            :key="c.abbr"
            :class="{ 'boundless-is-on': company === c.abbr }"
            @click="setCompany(c.abbr)"
          >{{ c.short }}</view>
        </view>
      </view>
      <view class="boundless-mlib-frow" v-if="company === 'JT'">
        <text class="boundless-mlib-fl">号段</text>
        <view class="boundless-mlib-fchips">
          <view
            class="boundless-m-chip"
            v-for="p in prefixOpts"
            :key="p"
            :class="{ 'boundless-is-on': prefix === p }"
            @click="prefix = p"
          >{{ p === 'all' ? '全部' : p }}</view>
        </view>
      </view>
      <view class="boundless-mlib-frow" v-if="company === 'JT'">
        <text class="boundless-mlib-fl">公司</text>
        <view class="boundless-mlib-fchips">
          <view
            class="boundless-m-chip"
            v-for="o in jtOrgOpts"
            :key="o.key"
            :class="{ 'boundless-is-on': jtOrg === o.key }"
            @click="jtOrg = o.key"
          >{{ o.label }}</view>
        </view>
      </view>
      <view class="boundless-mlib-frow">
        <text class="boundless-mlib-fl">状态</text>
        <view class="boundless-mlib-fchips">
          <view class="boundless-m-chip" :class="{ 'boundless-is-on': status === 'all' }" @click="status = 'all'">全部</view>
          <view class="boundless-m-chip" :class="{ 'boundless-is-on': status === 'live' }" @click="status = 'live'">营运中</view>
          <view class="boundless-m-chip" :class="{ 'boundless-is-on': status === 'end' }" @click="status = 'end'">已收班</view>
          <view class="boundless-m-chip" :class="{ 'boundless-is-on': status === 'off' }" @click="status = 'off'">已停运</view>
        </view>
      </view>
      <view class="boundless-mlib-frow">
        <text class="boundless-mlib-fl">排序</text>
        <view class="boundless-mlib-fchips">
          <view class="boundless-m-chip" :class="{ 'boundless-is-on': sort === 'default' }" @click="sort = 'default'">默认</view>
          <view class="boundless-m-chip" :class="{ 'boundless-is-on': sort === 'no' }" @click="sort = 'no'">按线路号</view>
        </view>
      </view>
    </view>

    <view class="boundless-mlib-list" ref="listEl">
      <view class="boundless-mlib-empty" v-if="!list.length">
        <MIcon name="list" :size="30" />
        <text>没有找到匹配的线路</text>
      </view>
      <view class="boundless-mlib-item" v-for="l in shown" :key="l.code || l.no" @click="pick(l)">
        <text class="boundless-m-badge">{{ l.no }}</text>
        <view class="boundless-mlib-item-main">
          <view class="boundless-mlib-route">{{ (l.start || '起点未知') + ' → ' + (l.end || '终点未知') }}</view>
          <view class="boundless-mlib-sub">
            <text>{{ companyLabel(l) }}</text>
            <text v-if="l.stops" class="boundless-mlib-sep">·</text>
            <text v-if="l.stops">{{ l.stops }} 站</text>
          </view>
        </view>
        <text class="boundless-mlib-status" :class="statusCls(l)">{{ statusLabel(l) }}</text>
      </view>
      <view class="boundless-mlib-pager" v-if="list.length > pageSize">
        <view class="boundless-m-btn boundless-m-btn--sm" :class="{ 'boundless-is-disabled': page <= 0 }" @click="page > 0 && page--">上一页</view>
        <text class="boundless-mlib-pager-info">{{ page + 1 }} / {{ pageCount }}</text>
        <view class="boundless-m-btn boundless-m-btn--sm" :class="{ 'boundless-is-disabled': page >= pageCount - 1 }" @click="page < pageCount - 1 && page++">下一页</view>
      </view>
      <view class="boundless-mlib-end" v-else-if="list.length">共 {{ list.length }} 条 · 已全部显示</view>
    </view>
  </view>
</template>

<script>
import MIcon from './MIcon.vue'
import { allLines, suggestLines, lineStatus, linePrefix } from '../../utils/lineIndex.ts'
import { companyOf, COMPANY_LIST, orgInfo } from '../../utils/companies.ts'
import { buildLineCode } from '../../config.js'
import { bindScrollMemo, elOf } from '../../utils/mobile/scrollMemo.ts'

// 每页条数（移动端一次渲染太多会卡）
const PAGE_SIZE = 40

export default {
  name: 'MLibrary',
  components: { MIcon },
  emits: ['pick', 'close'],
  // 搜索关键字、公司筛选与分页
  data() {
    return {
      keyword: '',
      company: 'all',
      // 三态筛选：all / live / end / off
      status: 'all',
      // 排序：default 线路库默认序 / no 按线路号
      sort: 'default',
      // 公交集团号段细分：all / 数字 / 电 / BRT / K / D / C / P / YX / 汉奇
      prefix: 'all',
      // 公交集团内部营运公司细分（一公司…九公司 + 未收录）
      jtOrg: 'all',
      page: 0,
      // 每页条数（模板可见）
      pageSize: PAGE_SIZE,
      // 更多筛选面板展开态
      more: false,
      companies: COMPANY_LIST,
    }
  },
  // 挂载时恢复上次浏览的页码与滚动位置
  mounted() {
    try {
      const saved = uni.getStorageSync('whbis:mobile-lib-page')
      const p = Number(saved || 0)
      if (isFinite(p) && p > 0) this.page = p
    } catch (e) { /* 忽略 */ }
    this.$nextTick(() => {
      this._offScroll = bindScrollMemo(elOf(this.$refs.listEl), 'whbis:scroll-lib')
    })
  },
  // 卸载时解绑滚动监听
  beforeUnmount() {
    if (this._offScroll) { this._offScroll(); this._offScroll = null }
  },
  computed: {
    // 线路库总条数
    totalCount() {
      return allLines().length
    },
    // 先按关键字检索（空则取全量），再按公司筛选
    list() {
      const kw = String(this.keyword || '').trim()
      let arr = kw ? suggestLines(kw, 2000) : allLines()
      if (this.company !== 'all') {
        arr = arr.filter((l) => companyOf(l).key === this.company)
      }
      if (this.status !== 'all') {
        arr = arr.filter((l) => lineStatus(l).key === this.status)
      }
      if (this.company === 'JT' && this.prefix !== 'all') {
        arr = arr.filter((l) => linePrefix(l.no) === this.prefix)
      }
      if (this.company === 'JT' && this.jtOrg !== 'all') {
        arr = arr.filter((l) => {
          const info = orgInfo(l)
          const sub = (info && info.label) ? info.label : '未收录'
          return sub === this.jtOrg
        })
      }
      if (this.sort === 'no') {
        arr = [...arr].sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.no).localeCompare(String(b.no), 'zh-CN'))
      }
      return arr
    },
    // 集团内部营运公司选项（与 PC LineDb.jtOrgOpts 同口径）
    jtOrgOpts() {
      const cnt = {}
      allLines().forEach((l) => {
        if (companyOf(l).key !== 'JT') return
        const info = orgInfo(l)
        const k = (info && info.label) ? info.label : '未收录'
        cnt[k] = (cnt[k] || 0) + 1
      })
      const order = ['一公司', '二公司', '三公司', '四公司', '五公司', '六公司', '七公司', '八公司', '九公司']
      const sorted = Object.keys(cnt).sort((a, b) => {
        const ia = order.indexOf(a), ib = order.indexOf(b)
        if (ia >= 0 && ib >= 0) return ia - ib
        if (ia >= 0) return -1
        if (ib >= 0) return 1
        return a.localeCompare(b, 'zh-CN')
      })
      return [
        { key: 'all', label: '全部公司', count: null },
        ...sorted.map((k) => ({ key: k, label: k, count: cnt[k] })),
      ]
    },
    // 公交集团号段选项（按当前公司筛选结果统计）
    prefixOpts() {
      const set = new Set()
      allLines().forEach((l) => { if (companyOf(l).key === 'JT') set.add(linePrefix(l.no)) })
      return ['all', ...set]
    },
    // 三态统计（与 PC 线路数据库同口径；lineStatus 的 key 为 live / end / off）
    stats() {
      const out = { live: 0, end: 0, off: 0 }
      const kw = String(this.keyword || '').trim()
      let arr = kw ? suggestLines(kw, 2000) : allLines()
      if (this.company !== 'all') arr = arr.filter((l) => companyOf(l).key === this.company)
      arr.forEach((l) => {
        const k = lineStatus(l).key
        if (k === 'live') out.live++
        else if (k === 'off') out.off++
        else out.end++
      })
      return out
    },
    // 总页数
    pageCount() {
      return Math.max(1, Math.ceil(this.list.length / this.pageSize))
    },
    // 当前页展示的切片（页码超出范围时自动回退到最后一页）
    shown() {
      const maxPage = Math.max(0, this.pageCount - 1)
      const cur = Math.min(this.page, maxPage)
      const start = cur * this.pageSize
      return this.list.slice(start, start + this.pageSize)
    },
  },
  watch: {
    // 页码变化时写到本机（刷新后回到同一页）
    page(v) {
      try { uni.setStorageSync('whbis:mobile-lib-page', String(v || 0)) } catch (e) { /* 忽略 */ }
    },
    // 关键字 / 公司 / 状态 / 号段 / 营运公司筛选变化时回到第一页
    keyword() { this.page = 0 },
    company() { this.page = 0; this.prefix = 'all'; this.jtOrg = 'all' },
    status() { this.page = 0 },
    prefix() { this.page = 0 },
    jtOrg() { this.page = 0 },
    sort() { this.page = 0 },
  },
  methods: {
    // 切换公司筛选
    setCompany(key) {
      this.company = key
    },
    // 线路所属公司名称
    companyLabel(l) {
      return companyOf(l).label || '其它公交'
    },
    // 运行状态文案
    statusLabel(l) {
      return lineStatus(l).label
    },
    // 运行状态配色
    statusCls(l) {
      const k = lineStatus(l).key
      return k === 'live' ? 'boundless-is-run' : k === 'off' ? 'boundless-is-stop' : 'boundless-is-idle'
    },
    // 点线路：上抛统一选线对象
    pick(l) {
      const no = l.code || l.no
      this.$emit('pick', {
        lineCode: buildLineCode(no, 0),
        lineName: l.no || no,
        direction: 0,
        startStop: l.start || '',
        endStop: l.end || '',
      })
    },
  },
}
</script>

<style scoped>
.boundless-mlib {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding-top: calc(env(safe-area-inset-top, 0px) + 14px);
}
.boundless-mlib-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 16px 0 6px;
}
.boundless-mlib-back {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  color: #eef1ff;
}
.boundless-mlib-back:active {
  background: rgba(255, 255, 255, 0.08);
}
.boundless-mlib-title {
  font-size: 22px;
  font-weight: 800;
  color: #eef1ff;
}
.boundless-mlib-count {
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mlib-stats {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 10px 16px 0;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.boundless-mlib-stat {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.boundless-mlib-stat-n {
  font-size: 18px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.boundless-mlib-stat-l {
  font-size: 11px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mlib-search {
  margin: 10px 16px 0;
  height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: rgba(232, 236, 255, 0.55);
}
.boundless-mlib-input {
  flex: 1;
  min-width: 0;
  height: 42px;
  font-size: 16px;
  color: #eef1ff;
  background: transparent;
  border: none;
}
.boundless-mlib-ph {
  color: rgba(232, 236, 255, 0.38);
}
.boundless-mlib-clear {
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.1);
}
.boundless-mlib-chips {
  padding: 10px 16px 6px;
}
.boundless-mlib-list {
  padding-top: 8px;
}
.boundless-mlib-empty {
  padding: 48px 0;
  text-align: center;
  font-size: 13px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-mlib-item {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 10px 12px;
  margin-bottom: 8px;
  border-radius: 14px;
  background: rgba(18, 24, 44, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: rgba(232, 236, 255, 0.4);
}
.boundless-mlib-item:active {
  background: rgba(255, 255, 255, 0.07);
}
.boundless-mlib-item-main {
  flex: 1;
  min-width: 0;
}
.boundless-mlib-route {
  font-size: 14px;
  font-weight: 600;
  color: #eef1ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mlib-sub {
  margin-top: 3px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.46);
}
.boundless-mlib-sep {
  margin: 0 4px;
}
.boundless-is-run {
  color: #34d399;
}
.boundless-is-stop {
  color: #fb7185;
}
.boundless-is-idle {
  color: #fbbf24;
}
.boundless-mlib-more {
  margin: 12px 0 6px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  font-size: 13px;
  color: #eef1ff;
  background: rgba(255, 255, 255, 0.06);
}
.boundless-mlib-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 14px 0 4px;
}
.boundless-mlib-pager-info {
  font-size: 12px;
  color: rgba(232, 236, 255, 0.55);
  font-variant-numeric: tabular-nums;
}
.boundless-mlib-end {
  padding: 16px 0;
  text-align: center;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.35);
}

/* 新布局：头部 / 玻璃 hero / 折叠筛选 / 状态胶囊 */
.boundless-mlib-head-main {
  flex: 1;
  min-width: 0;
}
.boundless-mlib-sub {
  margin-top: 2px;
  font-size: 11px;
  color: rgba(232, 236, 255, 0.45);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-mlib-hero {
  margin: 10px 16px 0;
  padding: 12px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(var(--boundless-ac-rgb), 0.4);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 0 0 1px rgba(var(--boundless-ac-rgb), 0.22), 0 0 22px rgba(var(--boundless-ac-rgb), 0.24), 0 10px 26px rgba(0, 0, 0, 0.3);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
}
.boundless-mlib-hero .boundless-mlib-search {
  margin: 0;
}
.boundless-mlib-hero .boundless-mlib-stats {
  margin: 10px 0 0;
  padding: 0;
  border: none;
  background: transparent;
  box-shadow: none;
}
.boundless-mlib-stat {
  padding: 6px 0;
  border-radius: 12px;
  transition: background 0.15s ease;
}
.boundless-mlib-stat.boundless-on {
  background: rgba(var(--boundless-ac-rgb), 0.18);
}
.boundless-mlib-more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin: 10px auto 0;
  padding: 6px 14px;
  width: fit-content;
  border-radius: 999px;
  font-size: 12px;
  color: var(--boundless-ac-text, #c7d2fe);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(var(--boundless-ac-rgb), 0.3);
}
.boundless-mlib-filter-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  padding: 0 16px;
}
.boundless-mlib-fl {
  flex: 0 0 auto;
  width: 28px;
  font-size: 11px;
  color: rgba(232, 236, 255, 0.4);
}
.boundless-mlib-filter-row .boundless-mlib-chips {
  flex: 1;
  min-width: 0;
  margin: 0;
  padding: 0;
}
.boundless-mlib-status {
  flex: 0 0 auto;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 18px;
  background: rgba(255, 255, 255, 0.06);
  color: rgba(232, 236, 255, 0.6);
}
.boundless-mlib-status.boundless-is-run {
  color: #6ee7b7;
  background: rgba(52, 211, 153, 0.16);
}
.boundless-mlib-status.boundless-is-stop {
  color: #fca5a5;
  background: rgba(248, 113, 113, 0.16);
}
.boundless-mlib-item {
  cursor: pointer;
}

.boundless-mlib-filters {
  margin: 10px 16px 0;
  padding: 10px 12px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.09);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.boundless-mlib-frow {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.boundless-mlib-fl {
  flex: 0 0 auto;
  width: 32px;
  padding-top: 6px;
  font-size: 11px;
  color: rgba(232, 236, 255, 0.42);
}
.boundless-mlib-fchips {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.boundless-mlib-fchips .boundless-m-chip {
  height: 26px;
  line-height: 26px;
  padding: 0 10px;
  font-size: 12px;
}
.boundless-mlib-list {
  padding-top: 10px;
}

/* 列表项去掉卡片描边，改为轻分隔行；线路号与文字跟随主题色 */
.boundless-mlib-list .boundless-mlib-item {
  background: transparent !important;
  border: none !important;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07) !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  padding: 12px 4px !important;
  margin: 0 !important;
}
.boundless-mlib-list .boundless-mlib-item:active {
  background: rgba(255, 255, 255, 0.05) !important;
}
.boundless-mlib-item .boundless-m-badge {
  background: rgba(var(--boundless-ac-rgb), 0.18) !important;
  color: var(--boundless-ac-text, #c7d2fe) !important;
  border: 1px solid rgba(var(--boundless-ac-rgb), 0.35) !important;
  box-shadow: none !important;
}
.boundless-mlib-route {
  color: var(--boundless-ac-text, #c7d2fe) !important;
}
.boundless-mlib-sub {
  color: rgba(232, 236, 255, 0.45) !important;
}

/* 列表区域可独立滚动，筛选区固定在上方 */
.boundless-mlib {
  height: 100%;
  overflow: hidden;
}
.boundless-mlib-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 10px 16px calc(env(safe-area-inset-bottom, 0px) + 24px);
}
</style>

