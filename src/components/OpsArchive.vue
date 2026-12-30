<template>
  <!-- 月度归档：读 src/static/vehicle-ops/archive 下的静态 JSON，回看任意自然月的
       逐车超速 / 最早上线 / 最后下线 / 调配记录，不依赖数据库 31 天保留窗口。 -->
  <view class="boundless-oa-body">
    <!-- ① 顶部控制条：整行一个圆角玻璃壳，内部两行——
         上行：「归档月份」不再是孤悬的文字，而是作为第一枚静态标签芯片
               混入月份胶囊流（同圆角、同细边、同底色），与月份胶囊、导出按钮
               共用一套控件语汇；月份胶囊横向滚动，导出按钮右对齐
               无归档月份时，胶囊流为空，只留标签芯片 + 置灰的导出，不额外写提示
         下行：当前选中月的摘要（起止日期 / 配车数 / 记录数），一眼看清这月有多少数据，
               不用像以前那样悬停在胶囊上看 title 才猜得到 -->
    <view class="boundless-oa-bar">
      <view class="boundless-oa-bar-row1">
        <view class="boundless-oa-label-chip">📅 归档月份</view>
        <scroll-view class="boundless-oa-months" scroll-x>
          <view class="boundless-oa-months-inner">
            <view
              v-for="m in months"
              :key="m.month"
              class="boundless-oa-month"
              :class="{ 'boundless-on': m.month === month }"
              :title="`${m.from} ~ ${m.to} · ${m.vehicles} 车 / ${m.records} 条记录`"
              @click="loadMonth(m.month)"
            >
              <text class="boundless-oa-m-no">{{ m.month }}</text>
              <text class="boundless-oa-m-n">{{ m.vehicles }}</text>
            </view>
          </view>
        </scroll-view>
        <CopyPill label="导出" :disabled="!rows.length" @copy="onCopy" />
      </view>
      <text class="boundless-oa-bar-row2" v-if="monthInfo">{{ monthInfo.text }}</text>
    </view>

    <view class="boundless-oa-stat" v-if="archive">
      <text class="boundless-oa-stat-item">🚌 <b>{{ archive.summary.vehicles }}</b> 辆</text>
      <text class="boundless-oa-stat-item">📆 <b>{{ archive.summary.days }}</b> 天</text>
      <text class="boundless-oa-stat-item boundless-hot">⚡ <b>{{ archive.summary.speedEvents }}</b> 次超速</text>
      <text class="boundless-oa-stat-item">⇄ <b>{{ transferCount }}</b> 次调配</text>
      <text class="boundless-oa-gen">生成于 {{ shortTime(archive.generatedAt) }}</text>
    </view>

    <!-- 大线路配车多：默认给一组快捷筛选，先收敛到线路 / 异常车，再翻列表 -->
    <view class="boundless-oa-filters" v-if="archive">
      <input
        class="boundless-oa-search"
        v-model="keyword"
        type="text"
        placeholder="筛选自编号 / 线路号 / 公司"
        placeholder-class="boundless-oa-ph"
        confirm-type="search"
      />
      <view class="boundless-oa-chips">
        <view class="boundless-oa-chip" :class="{ 'boundless-on': !lineFilter }" @click="lineFilter = ''">全部线路</view>
        <view
          v-for="l in lineOpts"
          :key="l.no"
          class="boundless-oa-chip"
          :class="{ 'boundless-on': lineFilter === l.no }"
          :title="`${l.no} 路 · ${l.count} 辆配车`"
          @click="lineFilter = l.no"
        >{{ l.no }} <small>{{ l.count }}</small></view>
      </view>
      <view class="boundless-oa-quick">
        <view class="boundless-oa-q" :class="{ 'boundless-on': onlySpeed }" @click="onlySpeed = !onlySpeed">⚡ 仅超速车</view>
        <view class="boundless-oa-q" :class="{ 'boundless-on': onlyTransfer }" @click="onlyTransfer = !onlyTransfer">⇄ 仅调配车</view>
        <view class="boundless-oa-q" @click="resetFilters">↺ 重置</view>
      </view>
    </view>

    <!-- 表头与数据行逐列对应；窄屏整表横向滚动，避免把 8 列硬塞进手机 -->
    <scroll-view class="boundless-oa-table" scroll-x v-if="rows.length">
      <view class="boundless-oa-head">
        <text class="boundless-oa-cell boundless-date">日期</text>
        <text class="boundless-oa-cell boundless-line">线路</text>
        <text class="boundless-oa-cell boundless-org">自编号</text>
        <text class="boundless-oa-cell boundless-speed">超速</text>
        <text class="boundless-oa-cell boundless-max">最高车速</text>
        <text class="boundless-oa-cell boundless-time">最早上线</text>
        <text class="boundless-oa-cell boundless-time">最后下线</text>
        <text class="boundless-oa-cell boundless-move">调配记录</text>
      </view>
      <view class="boundless-oa-row" v-for="r in rows" :key="r.key">
        <text class="boundless-oa-cell boundless-date">{{ r.day.date }}</text>
        <text class="boundless-oa-cell boundless-line">{{ r.day.lineNo || r.vehicle.lineNo || '—' }}</text>
        <text class="boundless-oa-cell boundless-org" :title="`${r.vehicle.company || ''} · ${busModel(r.vehicle.orgId) || '车型未知'}`">{{ fmtNo(r.vehicle.orgId) }}</text>
        <text class="boundless-oa-cell boundless-speed" :class="{ 'boundless-hot': r.day.speedCount > 0 }">{{ r.day.speedCount }}</text>
        <text class="boundless-oa-cell boundless-max" :style="{ color: speedColor(r.day.maxSpeed) }">{{ r.day.maxSpeed }}</text>
        <text class="boundless-oa-cell boundless-time">{{ r.day.onlineAt || '—' }}</text>
        <text class="boundless-oa-cell boundless-time">{{ r.day.offlineAt || '—' }}</text>
        <view class="boundless-oa-cell boundless-move">
          <text v-if="!r.day.transfers || !r.day.transfers.length">—</text>
          <text v-else v-for="(t, i) in r.day.transfers" :key="i" class="boundless-oa-transfer" :title="t.at || '时间未知'">从 {{ t.from || '—' }} 车队调至 {{ t.to || '—' }} 车队</text>
        </view>
      </view>
      <view class="boundless-oa-foot">共 {{ rows.length }} 条 · 超速 {{ totalSpeed }} 次 · 调配 {{ shownTransfers }} 次</view>
    </scroll-view>

    <view class="boundless-oa-empty" v-else-if="!loading">
      <block v-if="months.length">
        <view class="boundless-oa-empty-badge"><text class="boundless-oa-empty-ico">🔍</text></view>
        <text class="boundless-oa-empty-title">没有匹配的归档记录</text>
        <text class="boundless-oa-empty-txt">当前筛选条件下暂无数据，试试更换线路或清掉快捷筛选</text>
      </block>
      <block v-else>
        <view class="boundless-oa-empty-badge"><text class="boundless-oa-empty-ico">🗂</text></view>
        <text class="boundless-oa-empty-title">还没有月度归档</text>
        <text class="boundless-oa-empty-txt">归档会在每月月末自动生成，用于回看历史月份的营运记录</text>
        <view class="boundless-oa-empty-tip">
          <text class="boundless-oa-empty-tip-ico">💡</text>
          <text>需要立即生成？可到仓库的 Settings → Actions 手动触发归档任务</text>
        </view>
      </block>
    </view>
    <view class="boundless-oa-empty" v-else>
      <view class="boundless-oa-empty-badge"><text class="boundless-oa-empty-ico">⏳</text></view>
      <text class="boundless-oa-empty-title">正在读取归档数据…</text>
    </view>
  </view>
</template>

<script>
import { assetUrl } from "../utils/asset.ts"
import { copyTable } from "../utils/clipboard.ts"
import { formatBusNo, getBusModel } from "../utils/busNumber.ts"
import CopyPill from './CopyPill.vue'

const INDEX_URL = assetUrl('/static/vehicle-ops/archive/index.json')

export default {
  name: 'OpsArchive',
  components: { CopyPill },
  // 初始化归档页面数据：月份列表、当前归档、筛选条件与加载态
  data() {
    return {
      months: [],
      month: '',
      archive: null,
      loading: false,
      keyword: '',
      lineFilter: '',
      onlySpeed: false,
      onlyTransfer: false,
    }
  },
  computed: {
    // 统计各线路配车数量并按数量降序生成线路筛选选项
    lineOpts() {
      if (!this.archive) return []
      const count = {}
      // 遍历全部车辆，按线路号累计配车数
      for (const v of this.archive.vehicles || []) {
        const no = v.lineNo || (v.lines || [])[0] || '未知'
        count[no] = (count[no] || 0) + 1
      }
      return Object.keys(count)
        .map((no) => ({ no, count: count[no] }))
        .sort((a, b) => b.count - a.count || String(a.no).localeCompare(String(b.no)))
    },
    // 当前选中月的摘要文案：把原本挂在月份胶囊 title 上的「起止日期 / 车数 / 条数」
    // 抽成一行常驻文字，选中哪月就一目了然，不必悬停猜数字
    monthInfo() {
      const m = this.months?.find((x) => x.month === this.month)
      if (!m) return null
      return { text: `${m.from} ~ ${m.to} · ${m.vehicles} 车 · ${m.records} 条记录` }
    },
    // 按线路、关键字、超速与调配条件过滤并生成归档明细行
    rows() {
      if (!this.archive) return []
      const kw = String(this.keyword || '').trim().toLowerCase()
      const out = []
      // 遍历车辆，应用车辆级筛选条件
      for (const v of this.archive.vehicles || []) {
        const lines = [v.lineNo].concat(v.lines || []).filter(Boolean).join(' ')
        if (this.lineFilter && lines.indexOf(this.lineFilter) < 0) continue
        // 按关键字匹配自编号、格式化编号、线路与公司
        if (kw) {
          const hay = `${v.orgId} ${formatBusNo(v.orgId)} ${lines} ${v.company || ''}`.toLowerCase()
          if (hay.indexOf(kw) < 0) continue
        }
        if (this.onlySpeed && !v.speedCount) continue
        if (this.onlyTransfer && !(v.transfers || []).length) continue
        // 遍历车辆每日记录，应用记录级筛选后生成明细行
        for (const d of v.days || []) {
          if (this.onlySpeed && !d.speedCount) continue
          if (this.onlyTransfer && !(d.transfers || []).length) continue
          out.push({
            key: `${v.orgId}|${d.date}`,
            vehicle: v, day: d,
          })
        }
      }
      return out
    },
    // 汇总当前明细行中的超速总次数
    totalSpeed() {
      return this.rows.reduce((n, r) => n + (Number(r.day.speedCount) || 0), 0)
    },
    // 汇总当前明细行中的调配总次数
    shownTransfers() {
      return this.rows.reduce((n, r) => n + ((r.day.transfers || []).length), 0)
    },
    // 汇总整个归档中全部车辆的调配次数
    transferCount() {
      return (this.archive?.vehicles || []).reduce((n, v) => n + ((v.transfers || []).length), 0)
    },
  },
  // 组件挂载时加载归档索引
  mounted() {
    this.loadIndex()
  },
  methods: {
    /** H5 / App 统一走 uni.request，静态文件与页面同源，无 API 配额消耗 */
    getJson(url) {
      return new Promise((resolve, reject) => {
        uni.request({
          url,
          method: 'GET',
          dataType: 'json',
          success: (res) => {
            if (res && res.statusCode === 200 && res.data) resolve(res.data)
            else reject(new Error('HTTP ' + (res && res.statusCode)))
          },
          fail: reject,
        })
      })
    },
    // 异步读取归档月份索引并默认载入首月数据
    async loadIndex() {
      this.loading = true
      try {
        const idx = await this.getJson(INDEX_URL)
        this.months = Array.isArray(idx.months) ? idx.months : []
        if (this.months.length) await this.loadMonth(this.months[0].month)
      } catch (e) {
        this.months = []
        this.archive = null
      } finally {
        this.loading = false
      }
    },
    // 异步读取指定月份的归档数据并更新视图
    async loadMonth(month) {
      if (!month || month === this.month) return
      this.loading = true
      this.month = month
      try {
        const data = await this.getJson(assetUrl(`/static/vehicle-ops/archive/${month}.json`))
        this.archive = data
      } catch (e) {
        this.archive = null
      } finally {
        this.loading = false
      }
    },
    // 一键重置关键字、线路与快捷筛选条件
    resetFilters() {
      this.keyword = ''
      this.lineFilter = ''
      this.onlySpeed = false
      this.onlyTransfer = false
    },
    // 将车辆自编号格式化为展示用编号
    fmtNo(v) { return formatBusNo(v) },
    // 按机构编号查询车辆车型名称，缺失时返回空串
    busModel(v) { return getBusModel(v) || '' },
    // 按车速阈值返回对应的警示颜色
    speedColor(v) {
      const n = Number(v) || 0
      return n >= 70 ? '#fb7185' : n >= 60 ? '#fbbf24' : '#67e8f9'
    },
    // 将生成时间戳截取为简短的日期时间文本
    shortTime(v) {
      const s = String(v || '')
      return s.length >= 16 ? s.slice(0, 16).replace('T', ' ') : s
    },
    // 把当前筛选后的明细整理成表格并复制到剪贴板
    onCopy() {
      const rows = this.rows.map((r) => ({
        date: r.day.date,
        line: r.day.lineNo || r.vehicle.lineNo || '',
        orgId: this.fmtNo(r.vehicle.orgId),
        company: r.vehicle.company || '',
        speedCount: r.day.speedCount,
        maxSpeed: r.day.maxSpeed,
        onlineAt: r.day.onlineAt || '',
        offlineAt: r.day.offlineAt || '',
        transfers: (r.day.transfers || []).map((t) => `从 ${t.from || '—'} 车队调至 ${t.to || '—'} 车队（${t.at || '时间未知'}）`).join('；'),
      }))
      copyTable({ title: `车辆营运月度归档 ${this.month}`, columns: [
        { key: 'date', label: '日期' }, { key: 'line', label: '线路号' },
        { key: 'orgId', label: '自编号' }, { key: 'company', label: '营运公司' },
        { key: 'speedCount', label: '超速次数' }, { key: 'maxSpeed', label: '最高车速(km/h)' },
        { key: 'onlineAt', label: '最早上线（最早一次上线时间）' },
        { key: 'offlineAt', label: '最后下线（最后一次在线时间）' },
        { key: 'transfers', label: '调配记录' },
      ], rows })
    },
  },
}
</script>

<style scoped>
.boundless-oa-body { display: flex; flex-direction: column; gap: 18rpx; min-width: 0; }
/* 顶部控制条：整行一个圆角玻璃壳，内部两行——上行放月份选择器 + 导出，下行放选中月摘要；
   窄屏时两行各自换行，导出按钮居中 */
.boundless-oa-bar { padding: 12rpx 20rpx; border-radius: 20rpx; background: rgba(255,255,255,.045); border: 2rpx solid rgba(255,255,255,.08); }
.boundless-oa-bar-row1 { display: flex; align-items: center; gap: 14rpx; flex-wrap: wrap; }
/* 「归档月份」做成一枚静态标签芯片，混进月份胶囊流里，而不是孤悬在胶囊外面的文字；
   与月份胶囊同圆角、同细边、同底色，只是不可点、无 hover */
.boundless-oa-label-chip { flex-shrink: 0; display: inline-flex; align-items: center; gap: 4rpx;
  padding: 8rpx 20rpx; border-radius: 999rpx; font-size: 22rpx; font-weight: 700;
  color: rgba(255,255,255,.5); background: rgba(255,255,255,.04); border: 2rpx solid rgba(255,255,255,.08); }
.boundless-oa-bar-row1 > .boundless-oa-months { flex: 1 1 260rpx; min-width: 0; }
/* 选中月摘要行：起止日期 + 配车数 + 记录数，常驻可见，替代原来悬停才看的 title */
.boundless-oa-bar-row2 { display: block; font-size: 19rpx; color: rgba(255,255,255,.4); white-space: nowrap; margin-top: 6rpx; }
.boundless-oa-months-inner { display: inline-flex; gap: 8rpx; min-width: 100%; }
.boundless-oa-month { flex-shrink: 0; display: inline-flex; align-items: center; gap: 6rpx; padding: 8rpx 20rpx; border-radius: 999rpx;
  font-size: 22rpx; font-weight: 700; color: rgba(255,255,255,.7); background: rgba(255,255,255,.06); border: 2rpx solid rgba(255,255,255,.1);
  cursor: pointer; transition: background .18s, border-color .18s, box-shadow .18s, color .18s; }
.boundless-oa-month:hover { background: rgba(var(--ac-rgb), .12); border-color: rgba(var(--ac-rgb), .35); }
.boundless-oa-month.boundless-on { color: #fff; background: linear-gradient(135deg, var(--ac), var(--ac-2)); box-shadow: 0 6rpx 18rpx rgba(99,102,241,.35); border-color: transparent; }
/* 月份号 + 配车数徽章：徽章用半透明色块，与胶囊同色系，一眼看出哪月车多 */
.boundless-oa-m-no { flex-shrink: 0; }
.boundless-oa-m-n { font-size: 16rpx; font-weight: 600; padding: 2rpx 8rpx; border-radius: 999rpx; background: rgba(255,255,255,.08); color: rgba(255,255,255,.5); }
.boundless-oa-month.boundless-on .boundless-oa-m-n { background: rgba(255,255,255,.12); color: rgba(255,255,255,.7); }
/* 统计条：与顶部控制条同一玻璃壳语汇（圆角 + 细边 + 浅色底），
   去掉原先上下两条横线，改用内边距把统计项包成一张卡 */
.boundless-oa-stat { display: flex; align-items: center; gap: 20rpx; flex-wrap: wrap; padding: 14rpx 24rpx;
  border-radius: 20rpx; background: rgba(255,255,255,.045); border: 2rpx solid rgba(255,255,255,.08); }
.boundless-oa-stat-item { font-size: 22rpx; color: rgba(255,255,255,.6); }
.boundless-oa-stat-item b { font-size: 28rpx; color: #fff; font-variant-numeric: tabular-nums; }
.boundless-oa-stat-item.boundless-hot b { color: #fbbf24; }
.boundless-oa-gen { margin-left: auto; font-size: 19rpx; color: rgba(255,255,255,.36); }
/* 筛选区：整块包进圆角玻璃壳，三行（搜索 / 线路胶囊 / 快捷档）像一张工作台卡片，
   不再让搜索框与胶囊各自孤零零漂着；行内标签对齐，窄屏换行 */
.boundless-oa-filters { display: flex; flex-direction: column; gap: 12rpx; padding: 16rpx 20rpx;
  border-radius: 24rpx; background: rgba(255,255,255,.04); border: 2rpx solid rgba(255,255,255,.06); }
.boundless-oa-search { width: 100%; box-sizing: border-box; padding: 14rpx 28rpx; border-radius: 999rpx; font-size: 24rpx;
  color: #fff; background: rgba(255,255,255,.045); border: 2rpx solid rgba(255,255,255,.08); outline: none;
  transition: background .18s, border-color .18s, box-shadow .18s; }
.boundless-oa-search:focus { background: rgba(255,255,255,.07); border-color: rgba(var(--ac-rgb), .5); box-shadow: 0 0 0 4rpx rgba(var(--ac-rgb), .14); }
.boundless-oa-ph { color: rgba(255,255,255,.34); }
.boundless-oa-chips { display: flex; gap: 10rpx; flex-wrap: wrap; }
.boundless-oa-chip { padding: 8rpx 20rpx; border-radius: 999rpx; font-size: 21rpx; color: rgba(255,255,255,.66);
  background: rgba(255,255,255,.05); border: 2rpx solid rgba(255,255,255,.1); cursor: pointer;
  transition: background .18s, border-color .18s, color .18s; }
.boundless-oa-chip small { opacity: .6; font-size: 18rpx; }
.boundless-oa-chip:hover { background: rgba(var(--ac-rgb), .12); border-color: rgba(var(--ac-rgb), .35); }
.boundless-oa-chip.boundless-on { color: #fff; background: rgba(99,102,241,.3); border-color: rgba(129,140,248,.7); }
.boundless-oa-quick { display: flex; gap: 12rpx; flex-wrap: wrap; }
.boundless-oa-q { padding: 10rpx 24rpx; border-radius: 999rpx; font-size: 22rpx; cursor: pointer;
  color: rgba(255,255,255,.7); background: rgba(255,255,255,.05); border: 2rpx solid rgba(255,255,255,.12);
  transition: background .18s, border-color .18s, color .18s; }
.boundless-oa-q:hover { background: rgba(var(--ac-rgb), .12); border-color: rgba(var(--ac-rgb), .35); }
.boundless-oa-q.boundless-on { color: #fff; background: linear-gradient(135deg, var(--ac), var(--ac-2)); border-color: transparent; }
/* 表格区：表头与数据行逐列对应；窄屏整表横向滚动，避免把 8 列硬塞进手机 */
.boundless-oa-table { width: 100%; max-height: 46vh; overflow-y: auto; border-radius: 20rpx;
  background: rgba(255,255,255,.03); border: 2rpx solid rgba(255,255,255,.06); }
.boundless-oa-head, .boundless-oa-row { display: inline-flex; align-items: stretch; min-width: 100%; }
.boundless-oa-head { position: sticky; top: 0; z-index: 2; background: rgba(11,16,32,.96); }
.boundless-oa-cell { box-sizing: border-box; padding: 12rpx 10rpx; font-size: 21rpx; color: rgba(255,255,255,.8);
  border-bottom: 1rpx solid rgba(255,255,255,.06); white-space: nowrap; font-variant-numeric: tabular-nums; }
.boundless-oa-head .boundless-oa-cell { font-weight: 800; color: rgba(255,255,255,.5); }
.boundless-oa-cell.boundless-date { width: 150rpx; }
.boundless-oa-cell.boundless-line { width: 110rpx; }
.boundless-oa-cell.boundless-org { width: 170rpx; }
.boundless-oa-cell.boundless-speed { width: 90rpx; text-align: right; }
.boundless-oa-cell.boundless-speed.boundless-hot { color: #fbbf24; font-weight: 800; }
.boundless-oa-cell.boundless-max { width: 120rpx; text-align: right; font-weight: 700; }
.boundless-oa-cell.boundless-time { width: 190rpx; }
.boundless-oa-cell.boundless-move { width: 260rpx; display: flex; flex-direction: column; gap: 4rpx; white-space: normal; }
.boundless-oa-transfer { font-size: 20rpx; line-height: 1.5; color: #c4b5fd; font-weight: 600; }
.boundless-oa-foot { padding: 14rpx 10rpx; font-size: 20rpx; color: rgba(255,255,255,.4); }
.boundless-oa-empty { display: flex; flex-direction: column; align-items: center; gap: 14rpx; padding: 60rpx 20rpx; }
.boundless-oa-empty-badge {
  display: flex; align-items: center; justify-content: center;
  width: 112rpx; height: 112rpx; border-radius: 50%; margin-bottom: 6rpx;
  background: rgba(var(--ac-rgb), 0.12); border: 2rpx solid rgba(var(--ac-rgb), 0.28);
}
.boundless-oa-empty-ico { font-size: 52rpx; line-height: 1; }
.boundless-oa-empty-title { font-size: 28rpx; font-weight: 700; color: rgba(255,255,255,.82); }
.boundless-oa-empty-txt { font-size: 24rpx; color: rgba(255,255,255,.5); text-align: center; line-height: 1.6; max-width: 560rpx; }
.boundless-oa-empty-tip {
  display: flex; align-items: flex-start; gap: 10rpx; margin-top: 10rpx;
  padding: 14rpx 20rpx; border-radius: 18rpx;
  background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.08);
  font-size: 21rpx; color: rgba(255,255,255,.46); line-height: 1.5; text-align: left;
}
.boundless-oa-empty-tip-ico { flex: 0 0 auto; font-size: 24rpx; }
@media (max-width: 720px) {
  .boundless-oa-gen { margin-left: 0; width: 100%; }
  .boundless-oa-cell.boundless-date { width: 140rpx; }
  .boundless-oa-cell.boundless-time { width: 170rpx; }
}


/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .boundless-oa-label-chip { font-size: 31rpx !important; }
  .boundless-oa-month { font-size: 32rpx !important; }
  .boundless-oa-stat-item { font-size: 31rpx !important; }
  .boundless-oa-stat-item b { font-size: 38rpx !important; }
  .boundless-oa-gen { font-size: 28rpx !important; }
  .boundless-oa-search { font-size: 33rpx !important; }
  .boundless-oa-chip { font-size: 30rpx !important; }
  .boundless-oa-chip small { font-size: 27rpx !important; }
  .boundless-oa-q { font-size: 31rpx !important; }
  .boundless-oa-cell { font-size: 30rpx !important; }
  .boundless-oa-transfer { font-size: 29rpx !important; }
  .boundless-oa-foot { font-size: 29rpx !important; }
  .boundless-oa-empty-txt { font-size: 33rpx !important; }
  .boundless-oa-empty-title { font-size: 36rpx !important; }
  .boundless-oa-empty-tip { font-size: 30rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
