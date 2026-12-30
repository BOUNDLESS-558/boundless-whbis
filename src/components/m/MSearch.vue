<template>
  <view class="boundless-m-search">
    <view class="boundless-m-appbar">
      <view class="boundless-m-appbar-btn" @click="$emit('close')">
        <MIcon name="back" :size="24" />
      </view>
      <view class="boundless-ms-bar">
        <MIcon name="search" :size="18" />
        <input
          class="boundless-ms-input"
          v-model="keyword"
          type="text"
          :focus="true"
          placeholder="输入线路号，如 337 / 电1"
          placeholder-class="boundless-ms-ph"
          confirm-type="search"
          @confirm="doDirect"
          @input="onInput"
        />
        <view class="boundless-ms-clear" v-if="keyword" data-tip="清空关键字" @click="keyword = ''">
          <MIcon name="close" :size="16" />
        </view>
      </view>
    </view>

    <view class="boundless-m-page boundless-ms-page">
      <!-- 未输入：快捷线路 -->
      <block v-if="!kw">
        <view class="boundless-ms-sec-title">快捷线路</view>
        <view class="boundless-ms-quick">
          <view
            class="boundless-m-chip"
            v-for="q in quickLines"
            :key="q"
            @click="pickQuick(q)"
          >{{ q }}</view>
        </view>
        <view class="boundless-ms-tip">
          <MIcon name="info" :size="16" />
          <text>线路库共 {{ lineCount }} 条线路，本地匹配无需等待</text>
        </view>
      </block>

      <!-- 输入中：联想列表 -->
      <block v-else>
        <view class="boundless-ms-cnt" v-if="list.length">找到 {{ total }} 条相关线路</view>
        <view class="boundless-ms-list">
          <view
            class="boundless-ms-item"
            v-for="s in paged"
            :key="s.code || s.no"
            @click="pick(s)"
          >
            <text class="boundless-m-badge" :class="badgeCls(s)">{{ s.no }}</text>
            <view class="boundless-ms-item-main">
              <view class="boundless-ms-item-route">{{ (s.start || '起点未知') + ' → ' + (s.end || '终点未知') }}</view>
              <view class="boundless-ms-item-sub">
                <text>{{ s.stops ? s.stops + ' 站' : '站数未知' }}</text>
                <text class="boundless-ms-dot">·</text>
                <text>{{ statusOf(s).label }}</text>
              </view>
            </view>
            <MIcon name="chevron" :size="18" />
          </view>
        </view>
        <!-- 分页：小屏一页 10 条，避免结果太长看不全 -->
        <view class="boundless-ms-pager" v-if="list.length > pageSize">
          <view class="boundless-m-btn boundless-m-btn--sm" :class="{ 'boundless-is-disabled': page <= 0 }" @click="page > 0 && page--">上一页</view>
          <text class="boundless-ms-pager-info">{{ page + 1 }} / {{ pageCount }}</text>
          <view class="boundless-m-btn boundless-m-btn--sm" :class="{ 'boundless-is-disabled': page >= pageCount - 1 }" @click="page < pageCount - 1 && page++">下一页</view>
        </view>
        <!-- 无联想结果：说明原因并允许直接查询 -->
        <view class="boundless-m-empty" v-if="!list.length">
          <MIcon name="search" :size="30" />
          <text v-if="stoppedHit">「{{ stoppedHit.no }}路」已停运{{ stoppedHit.stopDate ? '（' + stoppedHit.stopDate + ' 起）' : '' }}</text>
          <text v-else>线路库未收录「{{ keyword }}」</text>
          <view class="boundless-m-btn boundless-m-btn--primary boundless-ms-direct" v-if="!stoppedHit" @click="doDirect">
            直接查询 {{ keyword }}
          </view>
        </view>
      </block>
    </view>
  </view>
</template>

<script>
import MIcon from './MIcon.vue'
import { suggestLines, countMatches, normNo, lineStatus, lineCount as getLineCount, findLine, isValidLineNo } from '../../utils/lineIndex.ts'
import { companyOf } from '../../utils/companies.ts'
import { buildLineCode } from '../../config.js'

export default {
  name: 'MSearch',
  components: { MIcon },
  props: {
    // 当前线路（仅用于提示，不参与联想）
    line: { type: Object, default: null },
  },
  emits: ['pick', 'close'],
  // 输入关键字与快捷线路
  data() {
    return {
      keyword: '',
      // 每页条数与当前页
      pageSize: 10,
      page: 0,
      quickLines: ['337', '59', '588', '538', '706', '901', '718', '792'],
    }
  },
  computed: {
    // 归一化后的输入
    kw() {
      return normNo(this.keyword)
    },
    // 线路库总条数
    lineCount() {
      return getLineCount()
    },
    // 本地联想结果（最多 30 条）
    list() {
      if (!this.kw) return []
      return suggestLines(this.keyword, 30)
    },
    // 匹配总数
    total() {
      return this.kw ? countMatches(this.keyword) : 0
    },
    // 总页数
    pageCount() {
      return Math.max(1, Math.ceil(this.list.length / this.pageSize))
    },
    // 当前页结果
    paged() {
      const start = this.page * this.pageSize
      return this.list.slice(start, start + this.pageSize)
    },
    // 精确命中停运线路（提示原因，不允许查询）
    stoppedHit() {
      if (!this.kw) return null
      const l = findLine(this.keyword)
      return l && l.status === '停运' ? l : null
    },
  },
  watch: {
    // 关键字变化时回到第一页
    keyword() {
      this.page = 0
    },
  },
  methods: {
    // 输入事件（保留钩子，便于后续防抖扩展）
    onInput() {},
    // 线路运行状态
    statusOf(s) {
      return lineStatus(s)
    },
    // 线路徽标方向色（当前无方向信息，统一用中性强调色）
    badgeCls() {
      return 'boundless-m-badge--plain'
    },
    // 点选联想项：上抛选线对象
    pick(s) {
      const no = s.code || s.no
      this.$emit('pick', {
        lineCode: buildLineCode(no, 0),
        lineName: s.no || no,
        direction: 0,
        startStop: s.start || '',
        endStop: s.end || '',
      })
    },
    // 点快捷线路
    pickQuick(no) {
      this.keyword = no
      this.doDirect()
    },
    // 直接查询当前输入（优先命中线路库归一编码）
    doDirect() {
      const raw = String(this.keyword || '').trim()
      if (!raw) {
        uni.showToast({ title: '请输入线路号', icon: 'none' })
        return
      }
      if (this.stoppedHit) {
        uni.showToast({ title: `「${this.stoppedHit.no}路」已停运`, icon: 'none' })
        return
      }
      if (!isValidLineNo(raw)) {
        uni.showToast({ title: '线路号格式不正确', icon: 'none' })
        return
      }
      const hit = findLine(raw)
      const no = hit ? (hit.code || hit.no) : raw
      this.$emit('pick', {
        lineCode: buildLineCode(no, 0),
        lineName: hit ? hit.no : raw,
        direction: 0,
        startStop: hit ? hit.start || '' : '',
        endStop: hit ? hit.end || '' : '',
      })
    },
    // 未使用的公司取用（保留给后续扩展副标题）
    orgOf(s) {
      return companyOf(s)
    },
  },
}
</script>

<style scoped>
.boundless-m-search {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--boundless-m-bg, #070b18);
  color: var(--boundless-m-text, #eef1ff);
}
.boundless-ms-bar {
  flex: 1;
  min-width: 0;
  height: 40px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: rgba(232, 236, 255, 0.6);
}
.boundless-ms-input {
  flex: 1;
  min-width: 0;
  height: 38px;
  font-size: 16px;
  color: #eef1ff;
  background: transparent;
  border: none;
}
.boundless-ms-ph {
  color: rgba(232, 236, 255, 0.4);
}
.boundless-ms-clear {
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.1);
}
.boundless-ms-page {
  padding-top: 14px;
}
.boundless-ms-sec-title {
  margin: 4px 2px 10px;
  font-size: 13px;
  font-weight: 600;
  color: rgba(232, 236, 255, 0.55);
}
.boundless-ms-quick {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.boundless-ms-tip {
  margin-top: 20px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.4);
}
.boundless-ms-cnt {
  margin: 0 2px 8px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-ms-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 12px 0 6px;
}
.boundless-ms-pager-info {
  font-size: 12px;
  color: rgba(232, 236, 255, 0.55);
  font-variant-numeric: tabular-nums;
}
.boundless-ms-list {
  border-radius: 16px;
  background: rgba(18, 24, 44, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.1);
  overflow: hidden;
}
.boundless-ms-item {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 60px;
  padding: 10px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  color: rgba(232, 236, 255, 0.5);
}
.boundless-ms-item:last-child {
  border-bottom: none;
}
.boundless-ms-item:active {
  background: rgba(255, 255, 255, 0.05);
}
.boundless-ms-item-main {
  flex: 1;
  min-width: 0;
}
.boundless-ms-item-route {
  font-size: 14px;
  font-weight: 600;
  color: #eef1ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.boundless-ms-item-sub {
  margin-top: 2px;
  font-size: 12px;
  color: rgba(232, 236, 255, 0.45);
}
.boundless-ms-dot {
  margin: 0 4px;
}
.boundless-ms-direct {
  margin-top: 8px;
}
</style>

