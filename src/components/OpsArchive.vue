<template>
  <!-- 月度归档：读 src/static/vehicle-ops/archive 下的静态 JSON，回看任意自然月的
       逐车超速 / 最早上线 / 最后下线 / 调配记录，不依赖数据库 31 天保留窗口。 -->
  <view class="oa-body">
    <view class="oa-bar">
      <view class="oa-month-wrap">
        <text class="oa-label">📅 归档月份</text>
        <scroll-view class="oa-months" scroll-x>
          <view class="oa-months-inner">
            <view
              v-for="m in months"
              :key="m.month"
              class="oa-month"
              :class="{ on: m.month === month }"
              :title="`${m.from} ~ ${m.to} · ${m.vehicles} 车 / ${m.records} 条记录`"
              @click="loadMonth(m.month)"
            >{{ m.month }}</view>
          </view>
        </scroll-view>
      </view>
      <CopyPill label="导出" :disabled="!rows.length" @copy="onCopy" />
    </view>

    <view class="oa-stat" v-if="archive">
      <text class="oa-stat-item">🚌 <b>{{ archive.summary.vehicles }}</b> 辆</text>
      <text class="oa-stat-item">📆 <b>{{ archive.summary.days }}</b> 天</text>
      <text class="oa-stat-item hot">⚡ <b>{{ archive.summary.speedEvents }}</b> 次超速</text>
      <text class="oa-stat-item">⇄ <b>{{ transferCount }}</b> 次调配</text>
      <text class="oa-gen">生成于 {{ shortTime(archive.generatedAt) }}</text>
    </view>

    <!-- 大线路配车多：默认给一组快捷筛选，先收敛到线路 / 异常车，再翻列表 -->
    <view class="oa-filters" v-if="archive">
      <input
        class="oa-search"
        v-model="keyword"
        type="text"
        placeholder="筛选自编号 / 线路号 / 公司"
        placeholder-class="oa-ph"
        confirm-type="search"
      />
      <view class="oa-chips">
        <view class="oa-chip" :class="{ on: !lineFilter }" @click="lineFilter = ''">全部线路</view>
        <view
          v-for="l in lineOpts"
          :key="l.no"
          class="oa-chip"
          :class="{ on: lineFilter === l.no }"
          :title="`${l.no} 路 · ${l.count} 辆配车`"
          @click="lineFilter = l.no"
        >{{ l.no }} <small>{{ l.count }}</small></view>
      </view>
      <view class="oa-quick">
        <view class="oa-q" :class="{ on: onlySpeed }" @click="onlySpeed = !onlySpeed">⚡ 仅超速车</view>
        <view class="oa-q" :class="{ on: onlyTransfer }" @click="onlyTransfer = !onlyTransfer">⇄ 仅调配车</view>
        <view class="oa-q" @click="resetFilters">↺ 重置</view>
      </view>
    </view>

    <!-- 表头与数据行逐列对应；窄屏整表横向滚动，避免把 8 列硬塞进手机 -->
    <scroll-view class="oa-table" scroll-x v-if="rows.length">
      <view class="oa-head">
        <text class="oa-cell date">日期</text>
        <text class="oa-cell line">线路</text>
        <text class="oa-cell org">自编号</text>
        <text class="oa-cell speed">超速</text>
        <text class="oa-cell max">最高车速</text>
        <text class="oa-cell time">最早上线</text>
        <text class="oa-cell time">最后下线</text>
        <text class="oa-cell move">调配记录</text>
      </view>
      <view class="oa-row" v-for="r in rows" :key="r.key">
        <text class="oa-cell date">{{ r.day.date }}</text>
        <text class="oa-cell line">{{ r.day.lineNo || r.vehicle.lineNo || '—' }}</text>
        <text class="oa-cell org" :title="`${r.vehicle.company || ''} · ${busModel(r.vehicle.orgId) || '车型未知'}`">{{ fmtNo(r.vehicle.orgId) }}</text>
        <text class="oa-cell speed" :class="{ hot: r.day.speedCount > 0 }">{{ r.day.speedCount }}</text>
        <text class="oa-cell max" :style="{ color: speedColor(r.day.maxSpeed) }">{{ r.day.maxSpeed }}</text>
        <text class="oa-cell time">{{ r.day.onlineAt || '—' }}</text>
        <text class="oa-cell time">{{ r.day.offlineAt || '—' }}</text>
        <view class="oa-cell move">
          <text v-if="!r.day.transfers || !r.day.transfers.length">—</text>
          <text v-else v-for="(t, i) in r.day.transfers" :key="i" class="oa-transfer" :title="t.at || '时间未知'">从 {{ t.from || '—' }} 车队调至 {{ t.to || '—' }} 车队</text>
        </view>
      </view>
      <view class="oa-foot">共 {{ rows.length }} 条 · 超速 {{ totalSpeed }} 次 · 调配 {{ shownTransfers }} 次</view>
    </scroll-view>

    <view class="oa-empty" v-else-if="!loading">
      <text class="oa-empty-big">🗂</text>
      <text class="oa-empty-txt">{{ months.length ? '当前筛选下没有归档记录，换个线路或清掉快捷筛选试试' : '还没有月度归档，月末 Actions 会自动生成；也可在 Settings → Actions 手动触发' }}</text>
    </view>
    <view class="oa-empty" v-else>
      <text class="oa-empty-big">⏳</text>
      <text class="oa-empty-txt">正在读取归档数据…</text>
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
.oa-body { display: flex; flex-direction: column; gap: 18rpx; min-width: 0; }
.oa-bar { display: flex; align-items: center; gap: 16rpx; flex-wrap: wrap; }
.oa-month-wrap { flex: 1 1 320rpx; min-width: 0; display: flex; align-items: center; gap: 14rpx; }
.oa-label { flex-shrink: 0; font-size: 22rpx; color: rgba(255,255,255,.62); }
.oa-months { flex: 1; min-width: 0; }
.oa-months-inner { display: inline-flex; gap: 10rpx; min-width: 100%; }
.oa-month { flex-shrink: 0; padding: 10rpx 20rpx; border-radius: 999rpx; font-size: 23rpx; font-weight: 700;
  color: rgba(255,255,255,.7); background: rgba(255,255,255,.06); border: 2rpx solid rgba(255,255,255,.1); cursor: pointer; }
.oa-month.on { color: #fff; background: linear-gradient(135deg, var(--ac), var(--ac-2)); box-shadow: 0 6rpx 18rpx rgba(99,102,241,.35); }
.oa-stat { display: flex; align-items: center; gap: 20rpx; flex-wrap: wrap; padding: 14rpx 0;
  border-top: 1rpx solid rgba(255,255,255,.07); border-bottom: 1rpx solid rgba(255,255,255,.07); }
.oa-stat-item { font-size: 22rpx; color: rgba(255,255,255,.6); }
.oa-stat-item b { font-size: 28rpx; color: #fff; font-variant-numeric: tabular-nums; }
.oa-stat-item.hot b { color: #fbbf24; }
.oa-gen { margin-left: auto; font-size: 19rpx; color: rgba(255,255,255,.36); }
.oa-filters { display: flex; flex-direction: column; gap: 12rpx; }
.oa-search { width: 100%; box-sizing: border-box; padding: 14rpx 22rpx; border-radius: 999rpx; font-size: 24rpx;
  color: #fff; background: rgba(255,255,255,.06); border: 2rpx solid rgba(255,255,255,.12); outline: none; }
.oa-search:focus { border-color: var(--ac); box-shadow: 0 0 0 4rpx rgba(99,102,241,.22); }
.oa-ph { color: rgba(255,255,255,.34); }
.oa-chips { display: flex; gap: 10rpx; flex-wrap: wrap; }
.oa-chip { padding: 8rpx 16rpx; border-radius: 999rpx; font-size: 21rpx; color: rgba(255,255,255,.66);
  background: rgba(255,255,255,.05); border: 2rpx solid rgba(255,255,255,.1); cursor: pointer; }
.oa-chip small { opacity: .6; font-size: 18rpx; }
.oa-chip.on { color: #fff; background: rgba(99,102,241,.3); border-color: rgba(129,140,248,.7); }
.oa-quick { display: flex; gap: 12rpx; flex-wrap: wrap; }
.oa-q { padding: 10rpx 20rpx; border-radius: 999rpx; font-size: 22rpx; cursor: pointer;
  color: rgba(255,255,255,.7); background: rgba(255,255,255,.05); border: 2rpx solid rgba(255,255,255,.12); }
.oa-q.on { color: #fff; background: linear-gradient(135deg, var(--ac), var(--ac-2)); }
.oa-table { width: 100%; max-height: 46vh; overflow-y: auto; }
.oa-head, .oa-row { display: inline-flex; align-items: stretch; min-width: 100%; }
.oa-head { position: sticky; top: 0; z-index: 2; background: rgba(11,16,32,.96); }
.oa-cell { box-sizing: border-box; padding: 12rpx 10rpx; font-size: 21rpx; color: rgba(255,255,255,.8);
  border-bottom: 1rpx solid rgba(255,255,255,.06); white-space: nowrap; font-variant-numeric: tabular-nums; }
.oa-head .oa-cell { font-weight: 800; color: rgba(255,255,255,.5); }
.oa-cell.date { width: 150rpx; }
.oa-cell.line { width: 110rpx; }
.oa-cell.org { width: 170rpx; }
.oa-cell.speed { width: 90rpx; text-align: right; }
.oa-cell.speed.hot { color: #fbbf24; font-weight: 800; }
.oa-cell.max { width: 120rpx; text-align: right; font-weight: 700; }
.oa-cell.time { width: 190rpx; }
.oa-cell.move { width: 260rpx; display: flex; flex-direction: column; gap: 4rpx; white-space: normal; }
.oa-transfer { font-size: 20rpx; line-height: 1.5; color: #c4b5fd; font-weight: 600; }
.oa-foot { padding: 14rpx 10rpx; font-size: 20rpx; color: rgba(255,255,255,.4); }
.oa-empty { display: flex; flex-direction: column; align-items: center; gap: 14rpx; padding: 60rpx 20rpx; }
.oa-empty-big { font-size: 64rpx; }
.oa-empty-txt { font-size: 24rpx; color: rgba(255,255,255,.5); text-align: center; line-height: 1.6; }
@media (max-width: 720px) {
  .oa-gen { margin-left: 0; width: 100%; }
  .oa-cell.date { width: 140rpx; }
  .oa-cell.time { width: 170rpx; }
}


/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .oa-label { font-size: 31rpx !important; }
  .oa-month { font-size: 32rpx !important; }
  .oa-stat-item { font-size: 31rpx !important; }
  .oa-stat-item b { font-size: 38rpx !important; }
  .oa-gen { font-size: 28rpx !important; }
  .oa-search { font-size: 33rpx !important; }
  .oa-chip { font-size: 30rpx !important; }
  .oa-chip small { font-size: 27rpx !important; }
  .oa-q { font-size: 31rpx !important; }
  .oa-cell { font-size: 30rpx !important; }
  .oa-transfer { font-size: 29rpx !important; }
  .oa-foot { font-size: 29rpx !important; }
  .oa-empty-txt { font-size: 33rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
