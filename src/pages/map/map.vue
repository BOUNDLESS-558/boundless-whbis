<template>
  <view class="home" :class="{ 'home--map': mapMount }">
    <!-- 未选线路且处于线路库/收藏夹等落地视图时，顶栏是独立玻璃卡；默认实时地图态则由 LineMap 直接铺满 -->
    <view class="home-top" v-if="!mapMount">
      <LineSearch
        :views="views"
        :active-view="activeNav"
        :meta="metaText"
        :line-no-prop="lineName || lineNo"
        :account="dispName || account"
        :avatar="avatar"
        :city-mode="isCityMode"
        @pick="onPickLine"
        @view-change="switchView"
        @account="onAccount"
        @suggest-change="onSuggestChange"
      />
    </view>

    <view class="home-stage" :class="'stage-' + (mapMount ? 'map' : view)">
      <!-- 地图是常驻底座：选了线路（或进入全市公交）就整屏铺满，实时线路 / 线路库都以悬浮窗浮在它上面 -->
      <LineMap
        v-if="mapMount"
        ref="mapC"
        :line-code-prop="lineCode"
        :line-name-prop="lineName"
        :init-direction="direction"
        :city-mode="isCityMode"
        :map-mode="mapMode"
        :view-key="view"
        :stops-open="stopsOpen"
        :hide-panels="suggesting || isOverlayView"
        :embedded="true"
        :fs-enabled="false"
        @pick-line="onPickLine"
        @exit-city="onExitCity"
        @toggle-stops="onToggleStops"
        @mode-change="setMapMode"
        @view-change="switchView"
        @go-company="onGoCompany"
      >
        <!-- 裸形态顶栏：视图分段 + 搜索联想并入地图左上控制卡 .ctrl，不再浮在地图外面 -->
        <template #top>
          <LineSearch
            plain
            :views="views"
            :active-view="activeNav"
            :line-no-prop="lineName || lineNo"
            :account="dispName || account"
            :avatar="avatar"
            :city-mode="isCityMode"
            @pick="onPickLine"
            @view-change="switchView"
            @account="onAccount"
            @suggest-change="onSuggestChange"
          />
        </template>
      </LineMap>

      <!-- 线路内容只有一张独立面板（各自开合、各自记忆尺寸）：
           🚏 实时线路（完整/竖版布局可切换，窗头 toggle 按钮切；仿真站牌已撤销，
           站牌风格走向通过「📷 走向图」导出呈现）。只由底栏「线路面板」组按钮开合；
           未选线路时不可开；搜索联想展开时自动收起（避免遮挡候选列表）。 -->
      <FloatWin
        v-if="stopsOpen && hasLine && !suggesting"
        :title="'实时线路 · ' + displayLineName"
        sub="站点序列 · 在线车辆 · 营运信息"
        :width-rpx="1120"
        max-height="calc(72vh - var(--whbis-bar-h, 0px))"
        resize-key="stops"
        @close="stopsOpen = false"
      >
        <template v-slot:actions>
          <!-- 布局切换：单个 toggle 按钮，点一次竖版、再点一次完整 -->
          <view class="fw-layout-toggle" :class="{ on: minStopsMode }" @click="onToggleLayout(!minStopsMode)" :title="minStopsMode ? '点击切换到横版布局（横向线路带）' : '点击切换到竖版布局（每站一行）'">
            <text class="fw-layout-ico">{{ minStopsMode ? '↑' : '▦' }}</text>
            <text class="fw-layout-txt">{{ minStopsMode ? '竖版' : '横版' }}</text>
          </view>
          <view class="fw-act" @click.stop="onCopyRouteImg" title="导出线路仿真走向图（按当前方向区分上下行）">📷 走向图</view>
        </template>
        <LineStops
          ref="stopsC"
          plain
          :line-no="lineNo"
          :line-name="lineName"
          :direction="direction"
          :start-stop="startStop"
          :end-stop="endStop"
          :min-mode="minStopsMode"
          @set-dir="onSetDir"
          @go-company="onGoCompany"
        />
      </FloatWin>

      <!-- 线路库：同样只在地图里开一扇窗，点一条直达该线路（窗宽留足长线路名 + 起讫站） -->
      <FloatWin
        v-else-if="hasLine && view === 'db'"
        title="线路库"
        sub="本地全量摘要 · 点一条直达"
        :width-rpx="1200"
        max-height="calc(56vh - var(--whbis-bar-h, 0px))"
        resize-key="db"
        page-mode
        @close="view = 'map'"
      >
        <LineDb plain :company-filter="pendingCompanyFilter" @pick="onPickLine" @company-filter-consumed="pendingCompanyFilter = null" />
      </FloatWin>

      <!-- 线路收藏夹：分段导航里排在「线路库」之后的第五档。
           toPick 带 fromFav=true，选线走统一 onPickLine（会自动收回本窗落回地图） -->
      <FloatWin
        v-else-if="hasLine && view === 'fav'"
        title="线路收藏夹"
        sub="常用线路 · 最多 10 条 · 点一条直达"
        :width-rpx="720"
        max-height="calc(68vh - var(--whbis-bar-h, 0px))"
        resize-key="fav"
        page-mode
        @close="view = 'map'"
      >
        <FavPanel plain @pick="onPickLine" />
      </FloatWin>

      <!-- 账号与设置窗：登录身份（头像/用户名）+ 登录有效期 + 全局默认刷新 + 皮肤 + 注销入口。
           注销二次确认在窗内切态完成，不用 uni.showModal（白底系统框与全局玻璃风不符，全市扫描告知也用同款深色玻璃弹窗） -->
      <FloatWin
        v-if="accountShow"
        title="账号与设置"
        sub="本地账号 · 仅存本机"
        :width-rpx="720"
        max-height="calc(68vh - var(--whbis-bar-h, 0px))"
        resize-key="account"
        page-mode
        @close="accountShow = false"
      >
        <view class="acct" v-if="!acctConfirm">
          <!-- 身份区：头像（可换）+ 用户名（可改）+ 账号名（只读） -->
          <view class="acct-id">
            <view class="acct-avatar" :title="avatar ? '点头像更换头像' : '点设置头像'" @click="onChangeAvatar">
              <image v-if="avatar" class="acct-avatar-img" :src="avatar" mode="aspectFill" />
              <text v-else class="acct-avatar-txt">{{ avatarLetter }}</text>
              <view class="acct-avatar-cam">📷</view>
            </view>
            <view class="acct-id-main">
              <view class="acct-name-row">
                <input
                  class="acct-name-input"
                  v-model="setName"
                  type="text"
                  maxlength="16"
                  placeholder="设置用户名"
                  placeholder-class="acct-name-ph"
                  @confirm="saveName"
                />
                <view class="acct-name-save" @click="saveName">保存</view>
              </view>
              <view class="acct-id-sub">账号 {{ account }} · 不可修改</view>
            </view>
          </view>
          <view class="acct-avatar-ops">
            <view class="acct-seg avatar-seg">
              <view class="acct-seg-item" @click="onChangeAvatar">📷 更换头像</view>
              <view class="acct-seg-item" v-if="avatar" @click="onResetAvatar">↩️ 恢复默认</view>
            </view>
            <text class="acct-mini-hint">PNG / JPG / JPEG，自动压缩</text>
          </view>

          <!-- 分区折叠的总控：点标题逐项折叠，这里一键全收 / 全展；展开态本机记忆 -->
          <view class="acct-fold-bar">
            <text class="acct-fold-hint">点击分区标题可折叠 / 展开</text>
            <view class="acct-fold-btn" @click="toggleAllAcctSections">{{ acctAllOpen ? '全部折叠' : '全部展开' }}</view>
          </view>

          <view class="acct-div"></view>

          <!-- 登录有效期 -->
          <view class="acct-sec-head" @click="toggleAcctSection('session')">
            <text class="acct-sec-title">登录有效期</text>
            <text class="acct-sec-sum" v-if="!acctSec.session">{{ acctSecSummary.session }}</text>
            <text class="acct-sec-chev" :class="{ folded: !acctSec.session }">▾</text>
          </view>
          <view v-show="acctSec.session" class="acct-sec-body">
            <view class="acct-seg">
              <view
                class="acct-seg-item"
                v-for="o in sessionOpts"
                :key="o.days"
                :class="{ on: sessionDays === o.days }"
                @click="onSessionDays(o.days)"
              >{{ o.label }}</view>
            </view>
            <view class="acct-row">
              <text class="acct-label">登录状态</text>
              <text class="acct-value ok">{{ sessionExpText }}</text>
            </view>
          </view>

          <view class="acct-div"></view>

          <!-- 登录密码：预置口令可改为本机自定义密码（只存哈希；改密 / 恢复均需验当前密码） -->
          <view class="acct-sec-head" @click="toggleAcctSection('pwd')">
            <text class="acct-sec-title">登录密码</text>
            <text class="acct-sec-sum" v-if="!acctSec.pwd">{{ acctSecSummary.pwd }}</text>
            <text class="acct-sec-chev" :class="{ folded: !acctSec.pwd }">▾</text>
          </view>
          <view v-show="acctSec.pwd" class="acct-sec-body">
            <view class="acct-tip">{{ pwdCustom ? '已设置自定义密码，下次登录用新密码；也可恢复为预置口令' : '当前用预置口令登录，可修改为自己的密码（仅存本机哈希）' }}；无需填写旧密码即可修改</view>
            <!-- 眼睛按钮内嵌输入框右侧：新密码与确认密码共用一个关联开关 -->
            <view class="acct-pwd-field">
              <input class="acct-name-input acct-pwd-input" v-model="pwdNew" :password="!pwdShowNew" type="text" placeholder="新密码（6~32 位）" placeholder-class="acct-name-ph" />
              <view class="acct-eye" :class="{ on: pwdShowNew }" @click="pwdShowNew = !pwdShowNew" v-html="pwdShowNew ? svgEyeOn : svgEyeOff" />
            </view>
            <view class="acct-pwd-field">
              <input class="acct-name-input acct-pwd-input" v-model="pwdConfirm" :password="!pwdShowNew" type="text" placeholder="确认新密码" placeholder-class="acct-name-ph" @confirm="onChangePwd" />
              <view class="acct-eye" :class="{ on: pwdShowNew }" @click="pwdShowNew = !pwdShowNew" v-html="pwdShowNew ? svgEyeOn : svgEyeOff" />
            </view>
            <view class="acct-btns">
              <view class="acct-btn ghost" v-if="pwdCustom" @click="onResetPwd">♻️ 恢复默认口令</view>
              <view class="acct-btn save" @click="onChangePwd">🔑 修改密码</view>
            </view>
          </view>

          <view class="acct-div"></view>

          <!-- 偏好设置：刷新 / 导出 / 主题色 / 字体同类聚合到一个分区，用子标签切换，
               避免四个平铺分区各自带折叠头造成臃肿；折叠摘要显示当前子项值 -->
          <view class="acct-sec-head" @click="toggleAcctSection('pref')">
            <text class="acct-sec-title">偏好设置</text>
            <text class="acct-sec-sum" v-if="!acctSec.pref">{{ acctSecSummary.pref }}</text>
            <text class="acct-sec-chev" :class="{ folded: !acctSec.pref }">▾</text>
          </view>
          <view v-show="acctSec.pref" class="acct-sec-body">
            <!-- 子标签：复用 ac-cat-chip 胶囊样式，选中态用 --ac 强调 -->
            <scroll-view class="ac-cat-scroll" scroll-x>
              <view class="ac-cat-row pref-tab-row">
                <view
                  v-for="t in prefTabs"
                  :key="t.key"
                  class="ac-cat-chip"
                  :class="{ on: prefTab === t.key }"
                  @click="prefTab = t.key"
                >{{ t.label }}</view>
              </view>
            </scroll-view>

            <!-- ① 刷新间隔（全站统一） -->
            <view class="pref-pane" v-if="prefTab === 'refresh'">
              <view class="acct-seg">
                <view
                  class="acct-seg-item"
                  v-for="s in refreshOpts"
                  :key="s"
                  :class="{ on: refreshDefault === s }"
                  @click="onRefreshDefault(s)"
                >{{ s === 0 ? '手动' : s + ' 秒' }}</view>
              </view>
              <view class="acct-tip">实时线路、地图页里的刷新按钮共用此设置；任意一处改动，其余按钮即时同步</view>
            </view>

            <!-- ② 导出方式（全站唯一真源）：所有导出按钮共用，切换后角标与导出行为即时同步 -->
            <view class="pref-pane" v-if="prefTab === 'copy'">
              <view class="acct-seg">
                <view
                  class="acct-seg-item"
                  v-for="o in copyModeOpts"
                  :key="o.key"
                  :class="{ on: copyMode === o.key }"
                  @click="onCopyMode(o.key)"
                >{{ o.short }}</view>
              </view>
              <view class="acct-tip">全站所有导出按钮共用此方式，改完即时生效；按钮上的小角标显示当前方式</view>
            </view>

            <!-- ③ 主题色：预设色板写 --ac CSS 变量族，全站强调元素即时跟随 -->
            <view class="pref-pane" v-if="prefTab === 'accent'">
              <scroll-view class="ac-cat-scroll" scroll-x>
                <view class="ac-cat-row">
                  <view
                    v-for="c in accentCatOptions"
                    :key="c.key"
                    class="ac-cat-chip"
                    :class="{ on: accentCat === c.key }"
                    @click="accentCat = c.key"
                  >{{ c.label }}</view>
                </view>
              </scroll-view>
              <view class="ac-grid">
                <view
                  v-for="p in paginatedAccentPresets"
                  :key="p.hex"
                  class="ac-dot"
                  :class="{ on: accent === p.hex }"
                  :style="{ background: p.hex }"
                  :title="p.label"
                  @click="onAccent(p.hex)"
                ></view>
              </view>
              <view class="ac-pager" v-if="accentPageCount > 1">
                <view class="ac-pager-btn" :class="{ disabled: accentPage === 0 }" @click="accentPage--">‹ 上一页</view>
                <text class="ac-pager-info">{{ accentPage + 1 }} / {{ accentPageCount }}</text>
                <view class="ac-pager-btn" :class="{ disabled: accentPage >= accentPageCount - 1 }" @click="accentPage++">下一页 ›</view>
              </view>
              <view class="acct-tip">主题色作用于查询按钮 / 页签 / 选中态等强调元素，自定义后本机记忆，改完即时生效</view>
            </view>

            <!-- ④ 界面字体：内置 OFL / 厂商免费商用 webfont，unicode-range 分片按需加载 -->
            <view class="pref-pane" v-if="prefTab === 'font'">
              <scroll-view class="ac-cat-scroll" scroll-x>
                <view class="ac-cat-row">
                  <view
                    v-for="c in fontCatOptions"
                    :key="c.key"
                    class="ac-cat-chip"
                    :class="{ on: fontCat === c.key }"
                    @click="fontCat = c.key"
                  >{{ c.label }}</view>
                </view>
              </scroll-view>
              <view class="font-grid">
                <view
                  v-for="o in paginatedFontOpts"
                  :key="o.key"
                  class="font-chip"
                  :class="{ on: uiFont === o.key }"
                  @click="onFont(o.key)"
                >
                  <text class="font-chip-name" :style="{ fontFamily: o.preview }">{{ o.label }}</text>
                  <text class="font-chip-note">{{ o.note }}</text>
                </view>
              </view>
              <view class="ac-pager" v-if="fontPageCount > 1">
                <view class="ac-pager-btn" :class="{ disabled: fontPage === 0 }" @click="fontPage--">‹ 上一页</view>
                <text class="ac-pager-info">{{ fontPage + 1 }} / {{ fontPageCount }}</text>
                <view class="ac-pager-btn" :class="{ disabled: fontPage >= fontPageCount - 1 }" @click="fontPage++">下一页 ›</view>
              </view>
              <view class="acct-tip">开源可商用字体，按需分片加载；改完全站即时生效、本机记忆，加载失败自动回退系统字体</view>
            </view>
          </view>

          <view class="acct-div"></view>

          <!-- 高德数据源：Cookie（SSR 主方案）+ KEY（linename 辅助方案）合并为同一类 -->
          <view class="acct-sec-head" @click="toggleAcctSection('amap')">
            <text class="acct-sec-title">高德数据源</text>
            <text class="acct-sec-sum" v-if="!acctSec.amap">{{ acctSecSummary.amap }}</text>
            <text class="acct-sec-chev" :class="{ folded: !acctSec.amap }">▾</text>
          </view>
          <view v-show="acctSec.amap" class="acct-sec-body">
            <!-- ① 主方案：免 Key Cookie（SSR） -->
            <view class="amap-sub-label">高德网页会话 Cookie <text class="amap-role-main">主方案</text></view>
            <view class="amap-sub-hint">SSR 接口抓站点·走向·换乘，配额独立，每人填自己的账号</view>
            <view class="amap-field-label">Cookie（从浏览器开发者工具复制）</view>
            <view class="amap-input-row">
              <input
                class="amap-input"
                v-model="amapCookieInput"
                type="text"
                :password="!amapCookieShow"
                placeholder="粘贴完整 Cookie 字符串"
                confirm-type="done"
                @confirm="onAmapCookieSave"
              />
              <view class="acct-eye" :class="{ on: amapCookieShow }" @click="amapCookieShow = !amapCookieShow" v-html="amapCookieShow ? svgEyeOn : svgEyeOff" />
            </view>
            <view class="acct-seg amap-btn-row">
              <view class="acct-seg-item primary" @click="onAmapCookieSave">💾 保存</view>
              <view class="acct-seg-item" @click="onAmapCookieCopy">📋 复制配置</view>
              <view class="acct-seg-item" v-if="amapCookie" @click="onAmapCookieClear">🧹 清空</view>
            </view>
            <view class="amap-note">
              <text class="amap-note-brief">采集主方案 · 仅存本机 · 请勿提交他人 Cookie</text>
              <text class="amap-note-toggle" @click="amapNoteOpen = !amapNoteOpen">{{ amapNoteOpen ? '收起详情' : '查看详情 ›' }}</text>
              <text v-if="amapNoteOpen" class="amap-note-detail">浏览器 F12 → Network → 任意 amap.com 请求 → Request Headers → Cookie 整段复制。「复制配置」生成 scripts/amap-cookie.json 内容，粘贴到仓库提交后 Actions 优先读它，留空回退 Secrets。</text>
            </view>

            <view class="acct-div"></view>

            <!-- ② 辅助方案：高德 Web 服务 KEY（linename 补漏） -->
            <view class="amap-sub-label">高德地图 KEY <text class="amap-role-sub">辅助方案</text></view>
            <view class="amap-sub-hint">Cookie 未命中时由官方接口补漏</view>
            <view class="amap-apply">
              <text class="amap-apply-txt">还没有 KEY？前往高德开放平台免费申请（Web端 JS API 类型）</text>
              <text class="amap-apply-link" @click="openAmapApply">立即申请 ›</text>
            </view>
            <view class="amap-field-label">Key（Web端 JS API）</view>
            <view class="amap-input-row">
              <input
                class="amap-input"
                v-model="amapKeyInput"
                type="text"
                :password="!amapKeyShow"
                placeholder="粘贴 Web端(JS API) Key"
                confirm-type="done"
                @confirm="onAmapKeySave"
              />
              <view class="acct-eye" :class="{ on: amapKeyShow }" @click="amapKeyShow = !amapKeyShow" v-html="amapKeyShow ? svgEyeOn : svgEyeOff" />
            </view>
            <view class="amap-field-label">安全密钥（JS API 2.0，选填）</view>
            <view class="amap-input-row">
              <input
                class="amap-input"
                v-model="amapSecretInput"
                type="text"
                :password="!amapSecretShow"
                placeholder="粘贴安全密钥（securityJsCode）"
                confirm-type="done"
                @confirm="onAmapKeySave"
              />
              <view class="acct-eye" :class="{ on: amapSecretShow }" @click="amapSecretShow = !amapSecretShow" v-html="amapSecretShow ? svgEyeOn : svgEyeOff" />
            </view>
            <view class="acct-seg amap-btn-row">
              <view class="acct-seg-item primary" @click="onAmapKeySave">💾 保存 KEY</view>
              <view class="acct-seg-item" v-if="amapKey || amapSecretInput" @click="onAmapKeyClear">🧹 清空</view>
            </view>

            <view class="amap-quota">
              <view class="amap-quota-head">
                <text class="amap-quota-title">今日用量</text>
                <text class="amap-quota-big">{{ amapUsageToday }}<text class="amap-quota-unit"> 次</text></text>
              </view>
              <view class="amap-quota-row">
                <text class="amap-quota-k">高德每日免费额度</text>
                <text class="amap-quota-v dim">以账号类型为准</text>
              </view>
              <text class="amap-quota-link" @click="openAmapQuota">查看实时用量 / 额度明细 ›</text>
            </view>

            <view class="amap-note">
              <text class="amap-note-brief">辅助补漏 · 必须 Web端(JS API) 类型 · 留空则全走 Cookie</text>
              <text class="amap-note-toggle" @click="amapNoteOpen = !amapNoteOpen">{{ amapNoteOpen ? '收起详情' : '查看详情 ›' }}</text>
              <text v-if="amapNoteOpen" class="amap-note-detail">Cookie 未命中的线路由官方 linename 接口补充，3 条一批 + 失败重试 3 次防限流。Web服务/REST Key 会报平台不匹配；JS API 2.0 安全密钥填在上方。KEY 与高德账号绑定，可能按高德规则计费，本机计数仅供参考。</text>
            </view>
          </view>

          <view class="acct-div"></view>

          <view class="acct-tip">注销后回到登录页，本机账号保留，下次可直接登录</view>
          <view class="acct-logout" @click="acctConfirm = true">🚪 注销登录</view>
        </view>
        <view class="acct" v-else>
          <view class="acct-q">确定退出账号「{{ dispName || account }}」吗？</view>
          <view class="acct-btns">
            <view class="acct-btn ghost" @click="acctConfirm = false">↩️ 取消</view>
            <view class="acct-btn main" @click="onLogout">🚪 注销</view>
          </view>
        </view>
      </FloatWin>

      <!-- 未选线路时的整屏内容：线路库 / 线路收藏夹（全市公交视图自己铺满，不走这里） -->
      <view v-if="!mapMount" class="home-scroll">
        <view class="home-inner">
          <FavPanel v-if="view === 'fav'" @pick="onPickLine" />
          <LineDb v-else @pick="onPickLine" />
        </view>
      </view>
    </view>

    <!-- 手机端底部导航（≤720px）：地图 / 线路库 / 收藏 / 我的。
         PC 端由 CSS 隐藏，仍用原来的顶部分段 + 浮窗，布局完全不动。
         这里只复用已有的 view / accountShow 状态与 switchView / onAccount 方法，不引入新的业务逻辑。 -->
    <view class="app-tabs">
      <view class="app-tab" :class="{ on: !accountShow && activeNav === 'map' }" @click="accountShow = false; switchView('map')">
        <text class="at-ico">🗺</text><text class="at-txt">地图</text>
      </view>
      <view class="app-tab" :class="{ on: !accountShow && activeNav === 'db' }" @click="accountShow = false; switchView('db')">
        <text class="at-ico">📚</text><text class="at-txt">线路库</text>
      </view>
      <view class="app-tab" :class="{ on: !accountShow && activeNav === 'fav' }" @click="accountShow = false; switchView('fav')">
        <text class="at-ico">⭐</text><text class="at-txt">收藏</text>
      </view>
      <view class="app-tab" :class="{ on: accountShow }" @click="onAccount">
        <text class="at-ico">👤</text><text class="at-txt">我的</text>
      </view>
    </view>
  </view>
</template>

<script>
import LineMap from '../../components/LineMap.vue'
import LineSearch from '../../components/LineSearch.vue'
import LineStops from '../../components/LineStops.vue'
import LineDb from '../../components/LineDb.vue'
import FloatWin from '../../components/FloatWin.vue'
import { buildLineCode } from '../../config.js'
import { requireLogin, currentAccount, logout, getSessionInfo, hasCustomPass, changePassword, resetPassword } from '../../utils/auth.ts'
import {
  REFRESH_DEFAULT_OPTS,
  ACCENT_PRESETS,
  getAccent,
  setAccent,
  applyAccent,
  getRefreshSec,
  setRefreshSec as saveRefreshSec,
  onRefreshSecChange,
  FONT_OPTS,
  getFont,
  setFont,
  ensureFontPreviews,
  getDisplayName,
  setDisplayName,
  getSessionDays,
  setSessionDays,
  getAmapKey,
  getAmapKeyPair,
  setAmapKeyPair,
  getAmapUsageToday,
  getAmapWebCookie,
  setAmapWebCookie,
  buildAmapCookieConfig,
  COPY_MODE_OPTS,
  getCopyMode,
  setCopyMode,
  onCopyModeChange,
} from '../../utils/settings.ts'
import { getAvatar, removeAvatar, pickAvatar } from '../../utils/avatar.ts'
import { getMinStopsMode, setMinStopsMode } from '../../utils/settings.ts'
import FavPanel from '../../components/FavPanel.vue'
import { closeAllDropdowns } from '../../utils/dropdown.ts'

// 上次查过的线路：下次进来直接落在地图上，省掉「每次都要搜一遍」
const HOME_LINE_KEY = 'whbis:home-line'
// 地图内部模式（线路走向 / 全市线网）：本机记忆，第 5 点的合并视图靠它
const MAP_MODE_KEY = 'whbis:map-mode'
// 顶层视图档位：地图是默认底座，stops / board 是挂在地图上的线路内容视图，
// db / fav 是浮在地图上的窗。city 不再单列顶部档——它降级为「地图」内的第二种模式，
// 仍保留为一个内部 view 值（URL ?view=city 兼容、cityMode prop 判据、enterCity/exitCity 全复用）。
// 原 data 档已移除：数据能力统一收进「全市」模式内的数据中心。
const VIEW_KEYS = ['map', 'city', 'stops', 'board', 'db', 'fav']
    // 顶部导航只暴露 3 档；实时线路（含竖版布局）是地图底座上的唯一浮窗。
    // stops / board 仍留在 VIEW_KEYS 里，只为旧链接 ?view=stops|board 兼容：
    // 落到地图底座并展开实时线路面板（board 等价展开并切竖版布局）。
    // 仿真站牌面板已撤销（2026-12-04），其站牌风格走向通过实时线路窗头的「📷 走向图」导出呈现。
// city 由地图内的模式按钮切换，不占分段位。
const NAV_KEYS = ['map', 'db', 'fav']
// 「账号与设置」各分区的展开态：本机记忆，避免每次开窗都要重新点开
const ACCT_SECTIONS_KEY = 'whbis:acct-sections'
// 偏好类设置（刷新 / 导出 / 主题色 / 字体）聚合进单个 pref 分区，内部用子标签切换，
// 分区数量由 7 个压到 4 个，避免同类全局偏好平铺成四个重复折叠头造成臃肿
const ACCT_SECTION_KEYS = ['session', 'pwd', 'pref', 'amap']
// 默认：身份有效期与偏好组首屏可见，密码表单与高德凭证这类长分区默认收起
const ACCT_SECTIONS_DEFAULT = {
  session: true, pwd: false, pref: true, amap: false,
}
// 偏好聚合分区的内部子标签：复用 ac-cat-chip 样式，一次只显示一个子面板
const PREF_TABS = [
  { key: 'refresh', label: '刷新' },
  { key: 'copy', label: '导出' },
  { key: 'accent', label: '主题色' },
  { key: 'font', label: '字体' },
]
// 偏好子标签的本机记忆键
const PREF_TAB_KEY = 'whbis:pref-tab'

export default {
  name: 'HomePage',
  components: { LineMap, LineSearch, LineStops, LineDb, FloatWin, FavPanel },
  // 初始化页面响应式数据：视图状态、账号资料、主题与字体配置、高德凭证、线路信息及面板开合状态
  data() {
    return {
      // 登录后默认进实时地图（旧版落地页是线路库，现仅在手动点「线路库」标签时才进）
      view: 'map',
      // 登录账号（顶栏账号胶囊展示）与账号窗开关；acctConfirm = 窗内注销二次确认态
      account: '',
      accountShow: false,
      acctConfirm: false,
      // 用户名（展示名，可改）与头像（DataURL，'' = 用默认）；setName 是窗内输入缓冲
      dispName: '',
      avatar: '',
      setName: '',
      // 设置面板：皮肤 / 全局默认刷新 / 登录有效期 / 会话到期文案
      skin: 'dark',
      refreshDefault: 15,
      sessionDays: 30,
      sessionExpText: '',
      // 登录密码修改：窗内输入缓冲 + 是否已自定义 + 明文可见开关（新密码/确认密码关联；无需旧密码）
      pwdNew: '',
      pwdConfirm: '',
      pwdShowNew: false,
      // 眼睛图标：单色描边 SVG，跟随文字色（currentColor）、1em 尺寸，避免彩色 emoji 在暗色面板上突兀
      svgEyeOn: '<svg viewBox="0 0 24 24" width="1em" height="1em" style="display:block" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-6.2 10-6.2S22 12 22 12s-3.5 6.2-10 6.2S2 12 2 12Z"/><circle cx="12" cy="12" r="2.7"/></svg>',
      svgEyeOff: '<svg viewBox="0 0 24 24" width="1em" height="1em" style="display:block" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m4 4 16 16"/><path d="M9.9 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.8 17.8 0 0 1-2.7 3.5M6.3 6.5A16.4 16.4 0 0 0 2 12s3.5 7 10 7a10.6 10.6 0 0 0 4.4-.9"/><path d="M9.9 9.9a2.9 2.9 0 0 0 4.2 4.2"/></svg>',
      pwdCustom: false,
      // 主题色：当前生效 hex（含自定义）与预设色板
      accent: '#6366f1',
      accentPresets: ACCENT_PRESETS,
      refreshOpts: REFRESH_DEFAULT_OPTS,
      // 导出方式（全站唯一真源）：当前档 + 选项列表，任一处切换后所有导出按钮角标同步
      copyMode: getCopyMode(),
      copyModeOpts: COPY_MODE_OPTS,
      // 偏好聚合分区的当前子标签（刷新 / 导出 / 主题色 / 字体），本机记忆
      prefTab: 'refresh',
      prefTabs: PREF_TABS,
      // 高德地图 KEY + 安全密钥：自填后拉官方公交真实轨迹（本机记忆）
      amapKey: '',
      amapKeyInput: '',
      amapSecretInput: '',
      amapKeyShow: false,
      amapSecretShow: false,
      amapUsageToday: 0,
      amapApplyUrl: 'https://console.amap.com/dev/key/app',
      amapQuotaUrl: 'https://console.amap.com/dev/statistic',
      // 免 Key 方案：用户自己的高德网页会话 Cookie（本机记忆 + 可导出仓库配置供 Actions 读取）
      amapCookie: '',
      amapCookieInput: '',
      amapCookieShow: false,
      // 高德两处长说明的展开态：默认收起，点「查看详情」才展开，避免面板臃肿
      amapNoteOpen: false,
      // 线路内容只有一张独立面板（各自开合、各自记忆尺寸）：实时线路（含完整/竖版布局切换）。
      // 由底栏「线路面板」组按钮开合；旧的聚合面板已拆分。
      stopsOpen: false,
      // 双击徽标跳转线路库时携带的公司筛选（null=未触发），由 LineDb 读取后清空
      pendingCompanyFilter: null,
      // 界面字体：当前生效档 + 档位列表（preview = 选项卡预览用的 family 串）
      uiFont: 'system',
      fontOpts: FONT_OPTS.map((o) => ({ ...o, preview: o.family ? o.family + ', sans-serif' : 'inherit' })),
      // 主题色 & 字体分类筛选
      accentCat: 'all',
      fontCat: 'all',
      // 分页
      accentPage: 0,
      fontPage: 0,
      // 实时线路面板的布局模式：false=完整（横向线路带）/ true=竖版（每站一行，原极简站牌）
      // 本机记忆，刷新后恢复；窗头「完整 / 竖版」按钮切换
      minStopsMode: false,
      // 设置分区展开态（本机记忆，见 ACCT_SECTIONS_DEFAULT）
      acctSec: { ...ACCT_SECTIONS_DEFAULT },
      sessionOpts: [
        { days: 7, label: '7 天' },
        { days: 15, label: '15 天' },
        { days: 30, label: '30 天' },
        { days: 0, label: '永不过期' },
      ],
      lineCode: '',
      lineName: '',
      lineNo: '',
      // 实时线路窗（已并入地图视图）的显隐；默认关闭，由底部栏「站点」按钮触发
      stopsWin: false,
      // 搜索联想下拉展开中：隐藏实时线路/车辆面板，避免遮挡候选列表
      suggesting: false,
      direction: 0,
      startStop: '',
      endStop: '',
      // 地图内部的两种模式（第 5 点）：线路走向 / 全市线网共用同一张画布，
      // 由控制卡里的模式按钮切换，不再占顶部视图档位。本机记忆，刷新后回到上次模式。
      mapMode: 'line',
      // 顶部视图分段：只留地图 / 线路库 / 收藏夹三档；实时线路（含竖版布局）是
      // 地图内的唯一浮层面板（底栏「线路面板」组按钮开合），每档带 Emoji + 明确名称 + 说明
      views: [
        { key: 'map', label: '🗺 实时地图', short: '🗺 地图', hint: '线路走向 / 全市线网，视图内一键切换模式' },
        { key: 'db', label: '📚 线路库', short: '📚 线路库', hint: '全量线路检索与筛选' },
        { key: 'fav', label: '⭐ 收藏夹', short: '⭐ 收藏', hint: '常用线路，最多 10 条' },
      ],
    }
  },
  computed: {
    // 地图底座的唯一判据：有没有线路（不要在这里再掺 view）
    hasLine() {
      return !!this.lineNo
    },
    // 全市模式：地图视图内部的第二档，由控制卡的模式按钮切换（不再占顶部视图档位）。
    // 这是 LineMap 的 city-mode / LineSearch 的 city-mode 唯一判据。
    isCityMode() {
      return this.view === 'map' && this.mapMode === 'city'
    },
    // 顶部导航高亮：city 归属「实时地图」档；实时线路（含竖版布局）
    // 是地图底座上的唯一浮窗，不再占分段位，故不参与高亮判定。
    activeNav() {
      return this.view === 'city' ? 'map' : this.view
    },
    // 地图要不要挂载：实时地图是默认底座（即使没选线路也铺地图 + 搜索框）。
    // city 为旧链接兼容；三张线路面板是浮在地图上的浮窗，不改 view、不收窄画布。
    mapMount() {
      return this.view === 'map' || this.view === 'city' || this.hasLine
    },
    // 线路库 / 收藏夹 / 实时线路面板以浮窗盖在地图上时，让出空间：
    // 与搜索联想展开（suggesting）共用 LineMap 的 hide-panels 开关，隐藏右侧面板（双端统一）
    isOverlayView() {
      return this.view === 'db' || this.view === 'fav'
        || this.stopsOpen
    },
    // 实时线路面板开着（且未在搜索联想展开）时为真，供 LineMap 底栏按钮高亮
    lineWinOn() {
      return this.hasLine && this.stopsOpen && !this.suggesting
    },
    // 线路展示名（带「路」单位，环线不追加）：顶栏 meta 与浮窗标题共用
    displayLineName() {
      const nm = String(this.lineName || this.lineNo || '').trim()
      if (!nm) return ''
      return /(内环|外环|内线|外线)$/.test(nm) ? nm : nm + ' 路'
    },
    // 拼接顶栏展示用的线路名称与当前方向文案
    metaText() {
      if (!this.lineNo) return ''
      return `${this.displayLineName} · ${this.direction === 1 ? '下行' : '上行'}`
    },
    // 默认头像：用户名 / 账号名的首字母色块
    avatarLetter() {
      return (this.dispName || this.account || '·').trim().charAt(0).toUpperCase()
    },
    // ── 主题色 / 字体分类筛选 ──────────────────────────────
    accentCatOptions() {
      return [
        { key: 'all', label: '全部' },
        { key: 'core', label: '核心' },
        { key: 'warm', label: '暖色' },
        { key: 'green', label: '绿色' },
        { key: 'blue', label: '蓝色' },
        { key: 'red', label: '红色' },
        { key: 'gray', label: '灰色' },
        { key: 'dark', label: '深暗' },
        { key: 'pastel', label: '淡彩' },
        { key: 'neon', label: '霓虹' },
        { key: 'earth', label: '大地' },
        { key: 'berry', label: '浆果' },
        { key: 'forest', label: '深林' },
        { key: 'sky', label: '天空' },
        { key: 'coral', label: '珊瑚' },
        { key: 'cream', label: '奶油' },
        { key: 'lavender', label: '薰衣' },
        { key: 'mint', label: '薄荷' },
        { key: 'gold', label: '金色' },
        { key: 'rose', label: '玫瑰' },
        { key: 'crimson', label: '深红' },
        { key: 'olive', label: '橄榄' },
        { key: 'navy', label: '海军' },
        { key: 'steel', label: '钢铁' },
        { key: 'warm-gray', label: '暖灰' },
        { key: 'yellow', label: '亮黄' },
        { key: 'orange', label: '橙铜' },
        { key: 'teal', label: '青蓝' },
        { key: 'plum', label: '梅紫' },
        { key: 'brown', label: '棕褐' },
      ]
    },
    // 返回字体分类筛选选项卡列表
    fontCatOptions() {
      return [
        { key: 'all', label: '全部' },
        { key: 'system', label: '系统' },
        { key: 'cursive', label: '手写' },
        { key: 'serif-cn', label: '宋体' },
        { key: 'sans-cn', label: '黑体' },
        { key: 'serif-en', label: '衬线英文' },
        { key: 'sans-en', label: '无衬线英文' },
        { key: 'mono', label: '等宽' },
        { key: 'display', label: '标题' },
        { key: 'rounded', label: '圆融' },
        { key: 'jp', label: '日文' },
      ]
    },
    // 按当前分类筛选主题色预设，合并手工白名单与扩展色带自动归类结果
    filteredAccentPresets() {
      if (this.accentCat === 'all') return this.accentPresets
      const map = {
        core: ['indigo', 'purple', 'magenta', 'green', 'orange', 'blue', 'red', 'teal', 'violet', 'sky', 'lime', 'rose'],
        warm: ['amber', 'coral', 'pink', 'marigold', 'peach', 'warm-yellow', 'tomato', 'rust-orange', 'warm-apricot', 'honey-gold', 'salmon', 'brick-red', 'crimson', 'warm-brown', 'sienna'],
        green: ['green', 'teal', 'mint', 'turquoise', 'seafoam', 'stone-green', 'olive', 'muted-green', 'sea-green', 'forest', 'emerald', 'sage', 'celadon', 'pine', 'emerald'],
        blue: ['blue', 'sky', 'deep-cyan', 'cobalt', 'navy-blue', 'midnight', 'indigo-deep', 'cerulean', 'azure', 'powder-blue', 'light-sky', 'cornflower', 'royal-blue', 'slate-blue', 'steel-blue', 'cadet-blue'],
        red: ['rose', 'berry', 'wisteria', 'orchid', 'plum', 'mauve', 'thistle', 'dark-orchid', 'lavender', 'soft-lavender', 'lavender-blush', 'misty-rose', 'blush', 'periwinkle'],
        gray: ['slate', 'zinc-light', 'warm-gray', 'cool-gray', 'smoke', 'charcoal', 'silver-gray', 'khaki', 'taupe', 'sand'],
        dark: ['charcoal', 'smoke', 'truffle', 'chocolate', 'warm-brown', 'brick-red', 'crimson', 'wine-red', 'deep-magenta', 'navy-blue', 'midnight', 'indigo-deep', 'teal-dark', 'cyan-deep'],
        pastel: ['pale-pink', 'lavender', 'soft-lavender', 'seafoam', 'peach', 'warm-yellow', 'ivory', 'blush', 'salmon', 'mauve', 'thistle', 'periwinkle', 'celadon', 'powder-blue', 'aquamarine', 'misty-rose', 'lavender-blush'],
        neon: ['neon-pink', 'neon-green', 'neon-cyan', 'neon-orange', 'neon-purple', 'neon-yellow', 'neon-red', 'neon-blue', 'neon-magenta', 'neon-lime', 'neon-turquoise', 'neon-salmon', 'neon-gold', 'neon-teal', 'neon-indigo'],
        earth: ['deep-brown', 'deep-tan', 'deep-umber', 'deep-copper', 'deep-burgundy', 'deep-maroon', 'deep-olive', 'deep-teal', 'deep-navy', 'deep-charcoal', 'deep-slate', 'deep-plum', 'deep-rust', 'deep-sienna', 'deep-espresso', 'terracotta', 'burnt-sienna', 'raw-sienna', 'sandy-brown', 'peru', 'chocolate-deep', 'cocoa', 'chestnut', 'auburn', 'russet'],
        berry: ['wine', 'grape', 'plum-deep', 'mulberry', 'blackberry', 'elderberry', 'acai', 'cranberry', 'raspberry', 'blackcurrant'],
        forest: ['forest-deep', 'pine-deep', 'moss', 'fern', 'jungle', 'palm', 'willow', 'holly', 'ivy', 'cedar'],
        sky: ['sky-light', 'sky-mid', 'sky-deep', 'cyan-bright', 'cyan-deep2', 'aqua', 'turquoise-light', 'teal-light', 'cerulean-light', 'sapphire', 'dodger', 'cornflower-deep', 'medium-blue', 'royal-light', 'indigo-light', 'coral-light', 'coral-deep', 'salmon-light', 'apricot', 'melon', 'tangerine', 'persimmon', 'papaya', 'guava', 'watermelon', 'cream', 'ivory-light', 'beige', 'linen', 'antique', 'navajo', 'blanched', 'wheat', 'cornsilk', 'lemon-chiffon', 'lavender-light', 'lavender-deep', 'orchid-light', 'orchid-deep', 'violet-light', 'violet-deep', 'iris', 'wisteria-deep', 'amethyst', 'grape-light', 'lavender-blush2', 'mauve-light', 'thistle-light', 'plum-light', 'magenta-light'],
        coral: ['coral-light', 'coral-deep', 'salmon-light', 'apricot', 'melon', 'tangerine', 'persimmon', 'papaya', 'guava', 'watermelon', 'coral-light2', 'salmon-deep', 'peach-deep', 'apricot-deep', 'tangerine-deep', 'persimmon-deep', 'papaya-deep', 'guava-deep', 'watermelon-deep', 'cranberry-deep'],
        cream: ['cream', 'ivory-light', 'beige', 'linen', 'antique', 'navajo', 'blanched', 'wheat', 'cornsilk', 'lemon-chiffon'],
        lavender: ['lavender-light', 'lavender-deep', 'orchid-light', 'orchid-deep', 'violet-light', 'violet-deep', 'iris', 'wisteria-deep', 'amethyst', 'grape-light', 'lavender-blush2', 'mauve-light', 'thistle-light', 'plum-light', 'magenta-light', 'plum-deep', 'violet-deep2', 'indigo-deep3', 'purple-deep', 'magenta-deep', 'rosewood', 'wine-deep', 'berry-deep', 'orchid-deep2', 'lavender-deep2'],
        mint: ['mint-light', 'mint-dark', 'seafoam-light', 'tea-green', 'pistachio', 'kiwi', 'honeydew', 'light-green', 'pale-green', 'spring-green', 'mint-deep', 'mint-deep2', 'jade-deep', 'mint-deep2', 'jade-deep2', 'seafoam-deep', 'seafoam-deep2', 'teal-aqua', 'aqua-deep', 'turquoise-deep', 'cyan-deep3', 'teal-dark3', 'aqua-light', 'aqua-light2'],
        gold: ['gold-light', 'gold-deep', 'amber-light2', 'amber-deep', 'honey', 'saffron', 'mustard-light', 'marigold-light', 'topaz', 'citrine', 'gold-light2', 'golden-yellow', 'sunflower', 'canary', 'banana', 'maize', 'amber-light3', 'marigold-light2', 'yellow-green', 'chartreuse'],
        rose: ['rose-light', 'rose-deep', 'pink-light', 'pink-deep', 'fuchsia', 'hot-pink', 'deep-pink', 'blush-light', 'salmon-light2', 'coral-light2', 'rose-light2', 'rose-deep2', 'pink-light2', 'pink-deep2', 'fuchsia2', 'hot-pink2', 'deep-pink2', 'blush-light2', 'salmon-light3', 'coral-light3'],
        crimson: ['crimson-light', 'scarlet', 'cherry', 'ruby', 'garnet', 'cardinal', 'vermillion', 'cinnabar', 'tomato-deep', 'red-orange'],
        olive: ['olive-dark', 'olive-drab', 'forest-green', 'hunter-green', 'emerald-dark', 'jade', 'teal-dark2', 'cyan-dark', 'sea-green-deep', 'medium-sea', 'olive-drab2', 'forest-green2', 'hunter-green2', 'emerald-dark2', 'jade2', 'teal-dark4', 'cyan-dark3', 'sea-green-deep2', 'medium-sea2', 'lime-green'],
        navy: ['navy-deep', 'midnight-blue', 'sapphire-deep', 'indigo-deep2', 'royal-blue-deep', 'cobalt-deep', 'steel-blue-deep', 'slate-blue-deep', 'dark-slate', 'deep-indigo', 'navy-deep2', 'midnight-blue2', 'sapphire-deep2', 'indigo-deep4', 'royal-blue-deep2', 'cobalt-deep2', 'steel-blue-deep2', 'slate-blue-deep2', 'dark-slate2', 'deep-indigo2'],
        steel: ['iron', 'titanium', 'chrome', 'brushed', 'gunmetal', 'obsidian', 'onyx', 'granite', 'concrete', 'stone', 'iron2', 'titanium2', 'chrome2', 'brushed2', 'gunmetal2', 'obsidian2', 'onyx2', 'granite2', 'concrete2', 'stone2'],
        warmgray: ['taupe-light', 'taupe-deep', 'warm-gray-light', 'warm-gray-deep', 'beige-dark', 'sand-light', 'sand-deep', 'khaki-dark', 'espresso-light', 'mocha', 'taupe-light2', 'taupe-deep2', 'warm-gray-light2', 'warm-gray-deep2', 'beige-dark2', 'sand-light2', 'sand-deep2', 'khaki-dark2', 'espresso-light2', 'mocha2'],
        yellow: ['lemon', 'golden-yellow', 'sunflower', 'canary', 'banana', 'maize', 'amber-light2', 'marigold-light', 'yellow-green', 'chartreuse', 'lemon2', 'golden-yellow2', 'sunflower2', 'canary2', 'banana2', 'maize2', 'amber-light3', 'marigold-light2', 'yellow-green2', 'chartreuse2'],
        orange: ['copper', 'bronze', 'brass', 'rust-light', 'rust-mid', 'cinnamon', 'caramel', 'burnt-orange', 'amber-orange', 'tangerine-deep', 'copper2', 'bronze2', 'brass2', 'rust-light2', 'rust-mid2', 'cinnamon2', 'caramel2', 'burnt-orange2', 'amber-orange2', 'tangerine-deep3'],
        teal: ['teal-aqua', 'aqua-deep', 'turquoise-deep', 'cyan-deep3', 'seafoam-deep', 'mint-deep', 'jade-deep', 'cyan-dark2', 'teal-dark3', 'aqua-light', 'teal-aqua2', 'aqua-deep2', 'turquoise-deep2', 'cyan-deep4', 'seafoam-deep2', 'mint-deep2', 'jade-deep2', 'cyan-dark4', 'teal-dark5', 'aqua-light2'],
        plum: ['plum-deep2', 'violet-deep2', 'indigo-deep3', 'purple-deep', 'magenta-deep', 'rosewood', 'wine-deep', 'berry-deep', 'orchid-deep2', 'lavender-deep2', 'plum-deep3', 'violet-deep3', 'indigo-deep5', 'purple-deep2', 'magenta-deep2', 'rosewood2', 'wine-deep2', 'berry-deep2', 'orchid-deep3', 'lavender-deep3'],
        brown: ['brown', 'saddle', 'sienna', 'chocolate-brown', 'peru-brown', 'burlywood', 'tan', 'roan', 'coffe', 'espresso', 'sandstone', 'clay', 'ochre', 'umber2', 'raw-umber', 'desert', 'dune', 'driftwood', 'weathered', 'dust'],
      }
      const keys = map[this.accentCat] || []
      // 扩展色带 cat 标签（按 HSL 自动归类），与手工白名单合并过滤，融入各颜色分类
      return this.accentPresets.filter((p) => keys.includes(p.key) || p.cat === this.accentCat)
    },
    // 按当前分类筛选字体档位，合并 key 白名单与带 cat 标签的档位
    filteredFontOpts() {
      if (this.fontCat === 'all') return this.fontOpts
      const map = {
        system: ['system'],
        cursive: ['wenkai', 'wenkai-screen', 'wenkai-lite', 'mashan', 'longcang', 'zhimang', 'liujian', 'caomengyingti', 'chen-changqing', 'ma-shan-zheng-cursive', 'dancing-script', 'indie-flower', 'permanent-marker', 'special-elite', 'great-vibes', 'lobster', 'lobster-two', 'cn-title-ma-shan', 'cn-title-zhi-mang', 'cn-title-liu-jian', 'cn-title-long-cang'],
        'serif-cn': ['noto-serif', 'noto-serif-lacuna', 'noto-serif-cafeteria', 'xiaowei'],
        'sans-cn': ['noto-sans', 'noto-sans-hinted', 'noto-sans-rounded', 'misans', 'harmony', 'neo-xihei', 'zcool-round', 'dingtalk', 'zcool-jingnv', 'zcool-wenyi', 'zcool-gaoduanhei', 'zcool-wenyihei', 'qingke', 'kuaile', 'smiley', 'cn-round-youshe', 'cn-round-alimama', 'cn-round-hanzi', 'cn-round-zcool'],
        'serif-en': ['roboto-slab', 'playfair', 'pt-serif', 'en-lora', 'en-merriweather', 'en-source-serif'],
        'sans-en': ['rubik', 'montserrat', 'lato', 'bebas-neue', 'raleway', 'oswald', 'pt-sans', 'fira-code', 'doto-mono', 'en-round-quicksand', 'en-round-nunito-sans', 'en-round-muli', 'en-round-sniglet', 'en-round-baloo', 'en-round-hind', 'en-outfit', 'en-urbanist', 'en-manrope', 'en-dm-sans', 'en-plus-jakarta'],
        mono: ['fira-code', 'doto-mono', 'special-elite', 'en-jetbrains', 'en-ibm-plex', 'en-source-code'],
        display: ['pacifico', 'amatic', 'caveat', 'great-vibes', 'bebas-neue', 'lobster', 'permanent-marker', 'en-fredoka', 'en-righteous', 'en-bungee-shade', 'cn-title-zcool', 'cn-title-ma-shan', 'cn-title-zhi-mang', 'cn-title-liu-jian', 'cn-title-long-cang'],
        jp: ['jp-noto-sans', 'jp-noto-serif'],
        rounded: ['nunito', 'nunito-sans', 'quicksand', 'varela-round', 'comfortaa', 'baloo-2', 'fredoka-one', 'bubblegum-sans', 'chewy', 'chakra-petch', 'hind', 'mada', 'tajawal', 'almarai', 'boogaloo', 'bungee', 'passion-one', 'cabin-sketch', 'patrick-hand', 'jua', 'single-day', 'do-hyeon'],
      }
      const keys = map[this.fontCat] || []
      // 扩充档位带 cat 标签，按标签自动归入分类（原 106 档仍走 key 白名单）
      return this.fontOpts.filter((o) => keys.includes(o.key) || o.cat === this.fontCat)
    },
    // 按当前页码截取一页主题色预设，每页 36 项
    paginatedAccentPresets() {
      const size = 36
      const start = this.accentPage * size
      return this.filteredAccentPresets.slice(start, start + size)
    },
    // 按当前页码截取一页字体档位，每页 20 项
    paginatedFontOpts() {
      const size = 20
      const start = this.fontPage * size
      return this.filteredFontOpts.slice(start, start + size)
    },
    // 计算主题色筛选结果的总页数，至少保留一页
    accentPageCount() {
      return Math.ceil(this.filteredAccentPresets.length / 36) || 1
    },
    // 计算字体筛选结果的总页数，至少保留一页
    fontPageCount() {
      return Math.ceil(this.filteredFontOpts.length / 20) || 1
    },
    // 折叠态下每个分区显示的「当前值」摘要，收起后仍能一眼看到设置结果
    acctSecSummary() {
      const font = this.fontOpts.find((o) => o.key === this.uiFont)
      const accent = this.accentPresets.find((p) => p.hex === this.accent)
      const days = this.sessionOpts.find((o) => o.days === this.sessionDays)
      // 偏好聚合分区摘要：显示「当前子标签 · 当前值」，折叠后仍能一眼看到正在调哪一项
      const subSum = {
        refresh: this.refreshDefault === 0 ? '手动刷新' : `${this.refreshDefault} 秒`,
        copy: (this.copyModeOpts.find((o) => o.key === this.copyMode) || {}).short || '文本',
        accent: accent ? accent.label : '自定义',
        font: font ? font.label : '系统默认',
      }
      const tab = this.prefTabs.find((t) => t.key === this.prefTab)
      return {
        session: days ? days.label : `${this.sessionDays} 天`,
        pwd: this.pwdCustom ? '自定义密码' : '预置口令',
        pref: `${tab ? tab.label : '偏好'} · ${subSum[this.prefTab] || ''}`,
        // 高德数据源合并分区摘要：Cookie（主）/ KEY（辅）填写状态
        amap: `Cookie ${this.amapCookie ? '已填' : '未填'} · KEY ${this.amapKey ? '已填' : '未填'}`,
      }
    },
    // 是否所有分区都已展开（决定快捷按钮文案与方向）
    acctAllOpen() {
      return ACCT_SECTION_KEYS.every((k) => !!this.acctSec[k])
    },
  },
  // 页面加载时执行登录守卫，恢复主题、Cookie、刷新间隔与线路记忆，并按 URL 参数初始化视图和地图模式
  onLoad(query) {
    // 登录守卫：未登录一律回登录页（pages.json 首页已指向 login，这里兜底深链/回退）
    if (!requireLogin()) return
    this.account = currentAccount()
    // 主题色：页面加载时立即读回并挂载 CSS 变量族，否则 F5 后主题色丢失
    this.accent = getAccent()
    applyAccent(this.accent)
    // 免 Key Cookie：读回本机保存值（输入框与展示态一致）
    this.amapCookie = getAmapWebCookie()
    this.amapCookieInput = this.amapCookie
    // 刷新间隔全站统一：任一控件改动时，反向同步设置面板里的选中态
    this.refreshDefault = getRefreshSec()
    this._offRefresh = onRefreshSecChange((sec) => { this.refreshDefault = sec })
    // 导出方式全站统一：任一处切换后反向同步设置面板里的选中态
    this.copyMode = getCopyMode()
    this._offCopyMode = onCopyModeChange((key) => { this.copyMode = key })
    const q = query || {}
    // URL 带有线路编号时直接应用该线路，否则恢复本机保存的线路记忆
    if (q.lineCode) {
      this.applyPick({
        lineCode: q.lineCode,
        lineName: q.lineName || '',
        direction: Number(q.direction || 0),
        startStop: q.startStop || '',
        endStop: q.endStop || '',
      })
    } else {
      this.restore()
    }
    // 地图内部模式：只有「没有显式指定 URL 档位」时才沿用本机记忆。
    // ?view=map 必须真的落在「线路走向」模式，否则外部链接 / 探针会被上次的 city 记忆带偏。
    const v = q.view
    if (!v || !VIEW_KEYS.includes(v)) {
      try {
        const m = uni.getStorageSync(MAP_MODE_KEY)
        if (m === 'city' || m === 'line') this.mapMode = m
      } catch (e) { /* 存储不可用仅本次生效 */ }
    }
    // ?view=city 是旧链接 / 探针常用入口：全市已降级为地图内的模式，这里做等价映射
    if (v === 'city') { this.view = 'map'; this.mapMode = 'city' }
    else if (v === 'map') { this.view = 'map'; this.mapMode = 'line' }
    // ?view=stops|board：旧链接兼容——落到地图底座并展开对应的线路内容面板，
    // 强制线路走向模式，避免被本机 city 记忆带偏（未选线路时面板不会显示）。
    // board 已并入实时线路（竖版布局），这里等价展开实时线路并切到竖版。
    // simboard（仿真站牌）面板已撤销：旧链接等价展开实时线路并切竖版。
    else if (v === 'stops') { this.stopsOpen = true; this.mapMode = 'line' }
    else if (v === 'board' || v === 'simboard') { this.stopsOpen = true; this.minStopsMode = true; this.mapMode = 'line' }
    else if (v && VIEW_KEYS.includes(v)) this.view = v
    else if (this.hasLine) this.view = 'map'
  },
  // 页面显示时转发 onShow 与重启自动刷新，并补齐账号及身份信息
  onShow() {
    // 组件不触发页面生命周期：自动刷新定时器统一由宿主转发（只在 onLoad 建会叠出多个）
    this.fire(['onShow', 'restartAutoRefresh'])
    // 从登录页回来（守卫重定向后 reLaunch 回本页可能不触发 onLoad）时补账号
    if (!this.account) this.account = currentAccount()
    // 胶囊上的用户名 / 头像要常驻，不止开面板时才加载
    if (this.account) this.syncIdentity()
  },
  // 页面隐藏时向下游转发 onHide 并停止自动刷新
  onHide() {
    this.fire(['onHide', 'stopAutoRefresh'])
  },
  // 页面卸载时注销刷新间隔订阅并转发清理与停止自动刷新事件
  onUnload() {
    // 存在刷新间隔订阅时先调用注销函数并清空引用
    if (this._offRefresh) {
      this._offRefresh()
      this._offRefresh = null
    }
    // 退出时退订导出方式变化，避免内存泄漏
    if (this._offCopyMode) {
      this._offCopyMode()
      this._offCopyMode = null
    }
    this.fire(['cleanup', 'stopAutoRefresh'])
  },
  watch: {
    // 主题色分类变化时把主题色分页重置到第一页
    accentCat() {
      this.accentPage = 0
    },
    // 字体分类变化时把字体分页重置到第一页并预载新页字体
    fontCat() {
      this.fontPage = 0
      this.$nextTick(() => this.preloadVisibleFonts())
    },
    // 字体翻页后预载新一页可见字体的 CSS
    fontPage() {
      this.$nextTick(() => this.preloadVisibleFonts())
    },
    // 偏好子标签切换后落盘本机记忆
    prefTab() {
      try { uni.setStorageSync(PREF_TAB_KEY, this.prefTab) } catch (e) { /* 存储不可用仅本次生效 */ }
    },
  },
  methods: {
    // 分区展开态：本机记忆（只认已知的 key，脏数据自动回退默认值）
    loadAcctSections() {
      let saved = null
      try {
        saved = uni.getStorageSync(ACCT_SECTIONS_KEY)
        if (typeof saved === 'string') saved = JSON.parse(saved)
      } catch (e) { saved = null }
      const next = { ...ACCT_SECTIONS_DEFAULT }
      // 本机记忆为合法对象时逐项覆盖各设置分区的展开态
      if (saved && typeof saved === 'object') {
        ACCT_SECTION_KEYS.forEach((k) => {
          if (typeof saved[k] === 'boolean') next[k] = saved[k]
        })
      }
      this.acctSec = next
    },
    // 把账号面板各分区的展开状态持久化到本机存储
    saveAcctSections() {
      try { uni.setStorageSync(ACCT_SECTIONS_KEY, this.acctSec) } catch (e) { /* 存储不可用仅本次生效 */ }
    },
    // 切换指定设置分区的展开状态并保存
    toggleAcctSection(key) {
      if (!ACCT_SECTION_KEYS.includes(key)) return
      this.acctSec = { ...this.acctSec, [key]: !this.acctSec[key] }
      this.saveAcctSections()
    },
    // 一键折叠 / 展开全部：已全开就全收，否则全展开
    toggleAllAcctSections() {
      const open = !this.acctAllOpen
      const next = {}
      ACCT_SECTION_KEYS.forEach((k) => { next[k] = open })
      this.acctSec = next
      this.saveAcctSections()
    },
    // 依次尝试调用子组件上的这几个方法（有第一个就用第一个）
    fire(names) {
      ;['mapC', 'stopsC'].forEach((key) => {
        const c = this.$refs[key]
        if (!c) return
        // 遍历候选方法名，找到子组件上第一个存在的方法后调用并跳出
        for (const n of names) {
          // 子组件上存在当前名称的函数方法时调用它
          if (typeof c[n] === 'function') {
            c[n]()
            break
          }
        }
      })
    },
    // 选线：lineCode 形如 {cityCode}-{线路号}-{方向}，线路号由它反解
    applyPick(p) {
      const code = p.lineCode || buildLineCode(p.lineName || p.lineNo || '', p.direction || 0)
      const no = String(code).split('-')[1] || p.lineName || ''
      this.lineCode = code
      this.lineNo = no
      this.lineName = p.lineName || no
      this.direction = Number(p.direction || 0)
      this.startStop = p.startStop || ''
      this.endStop = p.endStop || ''
    },
    // 顶栏搜索、线路库与线路库内收藏夹共用的选线出口
    onPickLine(p) {
      // 全市公交态：顶栏搜索是全站唯一的线路号查询入口 → 就地筛选全市视图（面板不再另设查询框）；
      // 带 fromCity 的来自全市内部的「打开线路」出口（车辆详情 / 已筛选芯片），仍走换线
      if (this.view === 'city' && !p.fromCity && !p.fromFav) {
        const c = this.$refs.mapC
        if (c) c.cityFilterByNo(p.lineName || p.lineNo || '')
        return
      }
      const code = p.lineCode || buildLineCode(p.lineName || p.lineNo || '', p.direction || 0)
      // 同线路重复查询：lineCode 不变时 LineMap 的 watch 不会触发，需手动强刷重发请求
      const sameLine = this.mapMount && code === this.lineCode
      this.applyPick(p)
      // 换线路：实时线路（含竖版布局）是地图底座上的唯一浮窗（不占 view 档），选线后留在地图底座，
      // 已开的面板内容随 lineNo 变化自动重拉，无需切换 view。
      this.view = 'map'
      this.writeHomeLine()
      // 重复选中同一线路时手动通知地图按线路重新加载详情
      if (sameLine) {
        const c = this.$refs.mapC
        // 传展示号（H81）避免徽章退回内部码（81）；请求仍用 this.lineNo
        if (c) c.loadByLine(this.lineNo, this.direction, this.lineName)
      }
    },
// 分段切换：地图是主视图（不依赖选线路）；线路库 / 收藏夹任何时候可达。
      // 实时线路是「地图底座上的唯一浮窗」：底栏按钮直接开合，再点当前档 = 收回。
      switchView(key) {
      // 旧链接 / 旧调用里的 city：等价切到地图的全市模式
      if (key === 'city') { this.setMapMode('city'); return }
      // 面板档：地图常驻底座，浮窗开合由 stopsOpen 承担
      if (key === 'stops') {
        // 尚未选择线路时提示用户先选线并中止打开线路面板
        if (!this.hasLine) {
          uni.showToast({ title: '请先选择一条线路', icon: 'none' })
          return
        }
        this.openLinePanel(key)
        return
      }
      if (!NAV_KEYS.includes(key)) return
      // 点击地图档时若已在地图则回到线路走向模式，否则切回地图视图
      if (key === 'map') {
        // 已在地图：再点一次回到「线路走向」模式；从其它档回来则保留上次模式
        if (this.view === 'map') this.setMapMode('line')
        else this.view = 'map'
        return
      }
      // 再次点击当前高亮档时收起浮层回到地图底座
      if (key === this.activeNav) { this.view = 'map'; return }
      this.view = key
    },
// 线路内容面板开合：再点当前档收回（toggle）。
      openLinePanel(key) {
      const field = { stops: 'stopsOpen' }[key]
      if (!field) return
      this[field] = !this[field]
    },
    // 地图内部模式切换（第 5 点）：线路走向 / 全市线网共用一张画布。
    // 模式只属于地图视图，从其它档切模式时一并回到地图底座。
    setMapMode(mode) {
      if (mode !== 'line' && mode !== 'city') return
      this.mapMode = mode
      if (this.view !== 'map') this.view = 'map'
      try { uni.setStorageSync(MAP_MODE_KEY, mode) } catch (e) { /* 存储不可用仅本次生效 */ }
    },
    // 双击营运公司徽标（实时车辆 / 时刻表 / 车辆详情里的公司徽标）：
    // 定位到线路库并应用对应公司筛选。org='JT' 时落到集团二级档 jtOrg（如「三公司」）。
    // 线路库 FloatWin 需 hasLine 才挂载；无选中线路时先切到地图再提示，避免用户迷失。
    onGoCompany(f) {
      if (!f || (!f.org && !f.jtOrg)) return
      this.pendingCompanyFilter = {
        org: f.org || '全部',
        jtOrg: f.jtOrg || '全部',
        // 携带当前线路号，让线路库能直接定位到目标线路（而不只是筛选到该公司）
        lineNo: f.lineNo || ''
      }
      // 无选中线路时先切回地图并提示用户选线，暂不跳转线路库
      if (!this.hasLine) {
        this.view = 'map'
        uni.showToast({ title: '请先选择一条线路', icon: 'none' })
        return
      }
      // 关闭实时线路面板，让线路库面板出来
      this.stopsOpen = false
      this.view = 'db'
    },
    // 底部栏「实时线路」按钮：切到线路内容视图（显式开合，不再随选线自动弹出）
    onToggleStops() {
      if (!this.hasLine) return
      this.switchView('stops')
    },
    // 搜索联想下拉开合：展开时收起实时线路与车辆面板，收起后恢复
    onSuggestChange(open) {
      this.suggesting = !!open
    },
    // 全市扫描被用户拒绝：不再单列视图档，直接退回地图的「线路走向」模式
    onExitCity() {
      if (!this.isCityMode && this.view !== 'city') return
      this.mapMode = 'line'
      this.view = 'map'
      try { uni.setStorageSync(MAP_MODE_KEY, 'line') } catch (e) { /* 忽略 */ }
    },
    // 线路徽标只由线路决定，方向变了不需要重写
    writeHomeLine() {
      try {
        // 无线路编号时移除本机线路记忆并结束写入
        if (!this.lineCode) {
          uni.removeStorageSync(HOME_LINE_KEY)
          return
        }
        uni.setStorageSync(HOME_LINE_KEY, {
          lineCode: this.lineCode,
          lineName: this.lineName,
          direction: this.direction,
          startStop: this.startStop,
          endStop: this.endStop,
        })
      } catch (e) {
        /* 存储不可用就只影响下次记忆的恢复，不打扰用户 */
      }
    },
    // 从本机存储恢复上次线路并回到地图，脏数据与过期格式自动清除
    restore() {
      let saved = null
      try {
        saved = uni.getStorageSync(HOME_LINE_KEY)
      } catch (e) {
        saved = null
      }
      // 无有效线路记忆时停在默认地图视图并返回
      if (!saved || !saved.lineCode) { this.view = 'map'; return }
      // 旧版外部线路记忆（lineCode 形如 hanqi-xxx，现有数据源拉不到数据）：清掉这条过期记忆，
      // 否则每次直接进本页都恢复不了线路；清掉后停在默认实时地图，下次再恢复最近一次有效线路
      if (saved.source === 'hanqi' || String(saved.lineCode).startsWith('hanqi-')) {
        try { uni.removeStorageSync(HOME_LINE_KEY) } catch (e) { /* 存储不可用时保持忽略 */ }
        this.view = 'map'
        return
      }
      try {
        this.applyPick(typeof saved === 'string' ? JSON.parse(saved) : saved)
        this.view = 'map'
      } catch (e) {
        // 记忆损坏（JSON 解析失败等）：清掉，停在默认实时地图，别让异常打断 onLoad
        try { uni.removeStorageSync(HOME_LINE_KEY) } catch (e2) { /* 忽略 */ }
        this.view = 'map'
      }
    },
    // 顶栏账号胶囊：开「账号与设置」窗；会话已失效时胶囊会引导重新登录
    onAccount() {
      closeAllDropdowns()
      this.acctConfirm = false
      this.account = currentAccount()
      // 未登录时重定向到登录页并中止打开账号设置窗
      if (!this.account) {
        uni.redirectTo({ url: '/pages/login/login' })
        return
      }
      this.syncIdentity()
      this.accent = getAccent()
      applyAccent(this.accent) // F5/重启后重新挂载 CSS 变量族，否则主题色不生效
      this.refreshDefault = getRefreshSec()
      const amapPair = getAmapKeyPair()
      this.amapKey = amapPair.key
      this.amapKeyInput = amapPair.key
      this.amapSecretInput = amapPair.secret
      this.amapUsageToday = getAmapUsageToday()
      this.sessionDays = getSessionDays()
      this.uiFont = getFont()
      this.minStopsMode = getMinStopsMode()
      // 偏好聚合分区当前子标签：本机记忆，避免每次开窗都回到「刷新」
      try {
        const savedTab = uni.getStorageSync(PREF_TAB_KEY)
        if (PREF_TABS.some((t) => t.key === savedTab)) this.prefTab = savedTab
      } catch (e) { /* 存储不可用则保持默认 */ }
      this.loadAcctSections()
      // 预载当前页可见档位 CSS：让字体选项卡用真字体渲染当预览（300 档按页加载，避免 600+ 请求）
      this.preloadVisibleFonts()
      this.refreshSessionText()
      // 密码表单每次开窗都清空，并回填「是否已自定义」
      this.pwdNew = ''
      this.pwdConfirm = ''
      this.pwdShowNew = false
      this.pwdCustom = hasCustomPass(this.account)
      this.accountShow = true
    },
    // 用户名 + 头像（胶囊常驻显示，面板打开时也用它回填输入缓冲）
    syncIdentity() {
      this.dispName = getDisplayName(this.account)
      this.avatar = getAvatar(this.account)
      this.setName = this.dispName
    },
    // 更换头像：选图 → 校验/压缩 → 落本地存储 → 胶囊即时换脸（可反复更换，每次覆盖）
    onChangeAvatar() {
      pickAvatar(this.account).then((url) => {
        if (!url) return
        this.avatar = url
        uni.showToast({ title: '头像已更新', icon: 'none' })
      })
    },
    // 恢复默认头像：清掉自定义图
    onResetAvatar() {
      removeAvatar(this.account)
      this.avatar = ''
      uni.showToast({ title: '已恢复默认头像', icon: 'none' })
    },
    // 保存用户名（账号名只读不改）；清空即回退显示账号名
    saveName() {
      const n = setDisplayName(this.account, this.setName)
      this.dispName = n
      this.setName = n
      uni.showToast({ title: n ? '用户名已保存' : '用户名已清空，显示账号名', icon: 'none' })
    },
    // 主题色：写 --ac CSS 变量族挂 <html>，全站强调元素即时跟随；本机持久化
    onAccent(hex) {
      this.accent = setAccent(hex)
    },
    // ── 颜色空间转换（本地副本，避免污染 settings.js 的内部 API）──
    _hexToRgbNorm(hex) {
      const n = parseInt(hex.slice(1), 16)
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    },
    // 将 0 到 255 范围的 RGB 三通道转换为 HSL 色值
    _rgbToHsl(r, g, b) {
      r /= 255; g /= 255; b /= 255
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
      let h = 0, s = 0
      const l = (mx + mn) / 2
      // RGB 三通道不全相等时计算色相与饱和度
      if (mx !== mn) {
        const d = mx - mn
        s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
        if (mx === r) h = (g - b) / d + (g < b ? 6 : 0)
        else if (mx === g) h = (b - r) / d + 2
        else h = (r - g) / d + 4
        h *= 60
      }
      return [h, s * 100, l * 100]
    },
    // 将 HSL 色值转换为十六进制颜色字符串
    _hslToHex(h, s, l) {
      h = ((h % 360) + 360) % 360; s /= 100; l /= 100
      const c = (1 - Math.abs(2 * l - 1)) * s
      const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
      const m = l - c / 2
      let rr = 0, gg = 0, bb = 0
      // 根据色相所在的六分区间计算各颜色通道的中间值
      if (h < 60) { rr = c; gg = x } else if (h < 120) { rr = x; gg = c }
      else if (h < 180) { gg = c; bb = x } else if (h < 240) { gg = x; bb = c }
      else if (h < 300) { rr = x; bb = c } else { rr = c; bb = x }
      // 定义将通道值加亮度偏移后转为两位十六进制字符串的辅助函数
      const t = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')
      return '#' + t(rr) + t(gg) + t(bb)
    },
    // 高德链接：申请 KEY / 查看用量额度（H5 新标签；App 端调系统浏览器）
    openAmapUrl(url) {
      // #ifdef H5
      window.open(url, '_blank', 'noopener,noreferrer')
      // #endif
      // #ifdef APP-PLUS
      plus.runtime.openURL(url)
      // #endif
    },
    // 打开高德 KEY 申请页面，H5 用新标签、App 端调系统浏览器
    openAmapApply() { this.openAmapUrl(this.amapApplyUrl) },
    // 打开高德用量额度查询页面，H5 用新标签、App 端调系统浏览器
    openAmapQuota() { this.openAmapUrl(this.amapQuotaUrl) },
    // 保存高德 KEY：落库后重置地图的轨迹标记并对当前线路重新规划，立即生效
    onAmapKeySave() {
      const key = setAmapKeyPair(this.amapKeyInput, this.amapSecretInput)
      const pair = getAmapKeyPair()
      this.amapKey = pair.key
      this.amapKeyInput = pair.key
      this.amapSecretInput = pair.secret
      const c = this.$refs.mapC
      if (c && typeof c.onAmapKeyChange === 'function') c.onAmapKeyChange()
      uni.showToast({ title: key ? '高德 KEY 已保存' : '已清空，使用免 Key 方案', icon: 'none' })
    },
    // 清空高德 KEY 与安全密钥输入框，并走保存流程落库
    onAmapKeyClear() {
      this.amapKeyInput = ''
      this.amapSecretInput = ''
      this.onAmapKeySave()
    },
    // 免 Key Cookie：仅存本机（前端自己抓取用）；Actions 侧另从仓库 scripts/amap-cookie.json 读取
    onAmapCookieSave() {
      this.amapCookie = setAmapWebCookie(this.amapCookieInput)
      this.amapCookieInput = this.amapCookie
      uni.showToast({ title: this.amapCookie ? 'Cookie 已存本机' : '已清空', icon: 'none' })
    },
    // 清空高德网页 Cookie 输入框，并走保存流程落库
    onAmapCookieClear() {
      this.amapCookieInput = ''
      this.onAmapCookieSave()
    },
    // 复制仓库配置：生成 scripts/amap-cookie.json 的内容，用户粘贴到仓库同名文件后 Actions 即可读取
    onAmapCookieCopy() {
      const cfg = buildAmapCookieConfig(this.amapCookieInput || this.amapCookie)
      uni.setClipboardData({
        data: cfg,
        success: () => uni.showToast({ title: '仓库配置已复制，粘贴到 scripts/amap-cookie.json', icon: 'none' }),
        fail: () => uni.showToast({ title: '复制失败，请手动复制', icon: 'none' }),
      })
    },
// 布局模式切换：此入口保留给设置面板 / 旧调用，落库偏好后切到实时线路面板的布局。
      // 若实时线路面板未开，先打开再切布局；已开则直接切换。
      onMinStopsMode(on) {
        this.minStopsMode = setMinStopsMode(!!on)
        // 已有选中线路时确保实时线路面板打开，以应用新切换的布局模式
        if (this.hasLine) {
          if (!this.stopsOpen) this.stopsOpen = true
        }
        uni.showToast({ title: on ? '已切到竖版布局' : '已切到横版布局', icon: 'none' })
      },
      // 实时线路窗头的布局切换：完整（横向线路带）/ 竖版（每站一行，原极简站牌）
      onToggleLayout(min) {
        this.minStopsMode = setMinStopsMode(!!min)
        uni.showToast({ title: min ? '已切换到竖版布局' : '已切换到横版布局', icon: 'none' })
      },
    // 复制线路走向图（仿真）：按当前方向渲染路线图为 PNG 再写入剪贴板
    onCopyRouteImg() {
      const c = this.$refs.stopsC
      // 实时线路子组件支持导出走向图时调用其复制方法，否则提示不可用
      if (c && typeof c.copyRouteImage === 'function') {
        c.copyRouteImage()
      } else {
        uni.showToast({ title: '走向图不可用', icon: 'none' })
      }
    },
    // 预载当前分页可见字体的 CSS（300 档不全量预载，避免首屏 600+ 个请求）
    preloadVisibleFonts() {
      ensureFontPreviews(this.paginatedFontOpts)
    },
    // 界面字体：写 <html> --app-font 全站即时跟随；本机持久化，启动自动恢复
    onFont(key) {
      this.uiFont = setFont(key)
      const opt = this.fontOpts.find((o) => o.key === key)
      uni.showToast({ title: `字体已切换：${opt ? opt.label : key}`, icon: 'none' })
    },
    // 刷新间隔（全站唯一真源）：写入后由 settings 广播到所有已挂载的刷新控件，
    // 无需再用 $refs 逐个推送；设置面板自身也通过订阅反向跟随其它控件的改动
    onRefreshDefault(sec) {
      this.refreshDefault = saveRefreshSec(sec)
      uni.showToast({ title: sec > 0 ? `刷新间隔：每 ${sec} 秒` : '刷新间隔：手动', icon: 'none' })
    },
    // 导出方式（全站唯一真源）：写入后广播到所有导出按钮，角标与导出行为即时同步
    onCopyMode(key) {
      this.copyMode = setCopyMode(key)
      const opt = this.copyModeOpts.find((o) => o.key === key)
      uni.showToast({ title: `导出方式：${opt ? opt.label : key}`, icon: 'none' })
    },
    // 登录有效期：立即生效（从当下重算当前会话到期时间）
    onSessionDays(days) {
      this.sessionDays = setSessionDays(days)
      this.refreshSessionText()
      uni.showToast({ title: days > 0 ? `登录有效期：${days} 天` : '登录有效期：永不过期', icon: 'none' })
    },
    // 刷新账号面板中显示的登录会话到期文案
    refreshSessionText() {
      const info = getSessionInfo()
      // 会话信息不存在时显示会话已失效并返回
      if (!info) {
        this.sessionExpText = '会话已失效'
        return
      }
      // 会话无到期时间时显示永不过期并返回
      if (!info.expiresAt) {
        this.sessionExpText = '已登录 · 永不过期'
        return
      }
      const d = new Date(info.expiresAt)
      // 定义将数字补零为两位字符串的日期格式化辅助函数
      const pad = (x) => String(x).padStart(2, '0')
      this.sessionExpText = `已登录 · ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} 到期`
    },
    // 修改登录密码：无需旧密码，仅校验两次新密码一致；成功后清空输入并标记已自定义
    async onChangePwd() {
      // 新密码或确认密码为空时提示填写完整并返回
      if (!this.pwdNew || !this.pwdConfirm) {
        uni.showToast({ title: '请填写新密码', icon: 'none' })
        return
      }
      // 两次输入的新密码不一致时提示并返回
      if (this.pwdNew !== this.pwdConfirm) {
        uni.showToast({ title: '两次输入的新密码不一致', icon: 'none' })
        return
      }
      const r = await changePassword(this.account, this.pwdNew)
      // 修改密码请求失败时提示错误信息并返回
      if (!r.ok) {
        uni.showToast({ title: r.error || '修改失败', icon: 'none' })
        return
      }
      this.pwdNew = ''
      this.pwdConfirm = ''
      this.pwdCustom = true
      uni.showToast({ title: r.source === 'db' ? '密码已修改并同步到数据库' : '密码已修改（本机）', icon: 'success' })
    },
    // 恢复默认口令：无需旧密码，直接恢复为预置口令
    async onResetPwd() {
      const r = await resetPassword(this.account)
      // 恢复默认口令请求失败时提示错误信息并返回
      if (!r.ok) {
        uni.showToast({ title: r.error || '恢复失败', icon: 'none' })
        return
      }
      this.pwdNew = ''
      this.pwdConfirm = ''
      this.pwdCustom = false
      uni.showToast({ title: r.source === 'db' ? '已恢复默认口令（数据库）' : '已恢复默认口令（本机）', icon: 'success' })
    },
    // 账号窗内确认注销：清会话回登录页
    onLogout() {
      logout()
      this.account = ''
      this.accountShow = false
      this.acctConfirm = false
      uni.reLaunch({ url: '/pages/login/login' })
    },
    // 窗内切方向 → 反向同步给地图视角（地图那侧的 watch 会跟着换标记集）
    onSetDir(dir) {
      this.direction = Number(dir || 0)
      this.writeHomeLine()
    },
    },
}
</script>

<style>
.home {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100vh;
  box-sizing: border-box;
  overflow: hidden;
  background: #0b1020;
  color: #e2e8f0;
}
/* 独立顶栏卡：与旧首页 .stack 同宽口径（宽屏按 375 基准，1rpx = 0.5px） */
.home-top {
  flex: 0 0 auto;
  width: 100%;
  max-width: 1320rpx;
  margin: 0 auto;
  padding: 24rpx 24rpx 0;
  padding-top: calc(24rpx + var(--status-bar-height, 0px));
  box-sizing: border-box;
}
/* 主视图：地图视图整屏铺满（顶栏长在卡里），其余视图贴住视口底并可自己滚 */
.home-stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
}
.home-scroll {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}
.home-inner {
  width: 100%;
  max-width: 1320rpx;
  margin: 0 auto;
  padding: 24rpx 24rpx 48rpx;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}
/* 地图态：主视图吃掉整屏，不给内边距（LineMap 自己高度 100%） */
.home--map .home-stage {
  padding: 0;
}

/* ── 手机端 APP 化底部导航 ──
   PC 端彻底隐藏（display:none），保持原有顶部分段 + 浮窗布局不变。
   PC 与手机统一定义 --whbis-tab-h：手机端由 CSS 赋实际高度，地图里的快捷栏 /
   浮窗据此避让；PC 端保持 0，线宽计算口径不变。 */
.app-tabs { display: none; }
.home { --whbis-tab-h: 0px; }
/* #ifdef H5 */
@media (max-width: 720px) {
  /* 用 px 定义，LineMap.measureUi 读它来扣可绘区；rpx 读出来会失真。
     挂在 .home 上，浮窗 / 底栏 / 数据中心都是它的后代，统一继承。 */
  .home { --whbis-tab-h: 62px; }
  .home-top { display: none; }
  .home-inner { padding-bottom: calc(48rpx + var(--whbis-tab-h) + env(safe-area-inset-bottom, 0px)); }
  .app-tabs {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    height: calc(var(--whbis-tab-h) + env(safe-area-inset-bottom, 0px));
    padding-bottom: env(safe-area-inset-bottom, 0px);
    box-sizing: border-box;
    display: flex;
    align-items: stretch;
    z-index: 60;
    background: rgba(11, 16, 32, 0.94);
    backdrop-filter: blur(24px) saturate(160%);
    -webkit-backdrop-filter: blur(24px) saturate(160%);
    border-top: 2rpx solid rgba(255, 255, 255, 0.14);
    box-shadow: 0 -10rpx 36rpx rgba(0, 0, 0, 0.45), inset 0 1rpx 0 rgba(255, 255, 255, 0.12);
  }
  .app-tabs::before {
    content: '';
    position: absolute;
    top: 0; left: 18%; right: 18%;
    height: 4rpx;
    border-radius: 0 0 12rpx 12rpx;
    background: linear-gradient(90deg, rgba(var(--ac-rgb), 0.05), rgba(var(--ac-rgb), 0.85) 30%, rgba(var(--ac-rgb), 0.85) 70%, rgba(var(--ac-rgb), 0.05));
    box-shadow: 0 0 12rpx rgba(var(--ac-rgb), 0.35);
  }
  .app-tab {
    position: relative;
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6rpx;
    color: rgba(255, 255, 255, 0.5);
    cursor: pointer;
    transition: color 0.16s, transform 0.12s;
  }
  /* 选中档：顶部一小段强调色指示条，比整块标签染色更像原生 APP 的 tab */
  .app-tab.on::after {
    content: '';
    position: absolute;
    top: 0;
    left: 50%;
    transform: translateX(-50%);
    width: 44rpx;
    height: 4rpx;
    border-radius: 0 0 999rpx 999rpx;
    background: linear-gradient(90deg, var(--ac), var(--ac-2));
    box-shadow: 0 0 10rpx rgba(var(--ac-rgb), 0.6);
  }
  .app-tab.on { color: #fff; }
  .app-tab:active { transform: scale(0.94); }
  .at-ico {
    width: 64rpx;
    height: 46rpx;
line-height: 46rpx;
  text-align: center;
  border-radius: 22rpx;
  font-size: 30rpx;
  background: rgba(255, 255, 255, 0.06);
    filter: grayscale(0.45);
    opacity: 0.72;
    transition: background 0.18s, opacity 0.18s;
  }
  .app-tab.on .at-ico {
    filter: none;
    opacity: 1;
    background: linear-gradient(135deg, var(--ac), var(--ac-2));
    box-shadow: 0 6rpx 18rpx rgba(var(--ac-rgb), 0.45), inset 0 1rpx 0 rgba(255, 255, 255, 0.28);
  }
  .at-txt {
    font-size: 20rpx;
    font-weight: 600;
    letter-spacing: 1rpx;
    line-height: 1;
  }
  .app-tab.on .at-txt { font-weight: 800; }
  /* 发车时刻卡：分档上已写「班次 N」，手机端样式由 LinePlan.vue scoped 自带 */
  .plan-side .plan-tools .copy-pill { margin-left: 4rpx; }
  /* 数据中心整页：SpeedRank 桌面记住的 inline 高度在手机上不再适用 */
  .city-data-dock .rank-card.dc-panel {
    height: 100% !important;
    border: none;
    border-radius: 0;
    box-shadow: none;
  }
}
/* #endif */

/* ── 账号窗（FloatWin 内）：信息行 + 注销键，同款玻璃口径 ── */
.acct {
  padding: 26rpx 28rpx 30rpx;
  box-sizing: border-box;
}
.acct-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  padding: 14rpx 0;
}
.acct-label {
  flex: 0 0 auto;
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.5);
}
.acct-value {
  flex: 1;
  min-width: 0;
  text-align: right;
  font-size: 26rpx;
  font-weight: 700;
  color: #eef1ff;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.acct-value.ok {
  color: #34d399;
}
.acct-tip {
  margin-top: 10rpx;
  font-size: 21rpx;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.38);
}
/* 分页控件：上下页按钮 + 页码指示 */
.ac-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16rpx;
  margin-top: 14rpx;
  padding: 8rpx 0;
}
.ac-pager-btn {
  padding: 6rpx 24rpx;
  border-radius: 22rpx;
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.7);
  background: rgba(255, 255, 255, 0.06);
  border: 1rpx solid rgba(255, 255, 255, 0.1);
  transition: all 0.15s ease;
}
.ac-pager-btn:active {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}
.ac-pager-btn.disabled {
  opacity: 0.3;
  pointer-events: none;
}
.ac-pager-info {
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.5);
  min-width: 60rpx;
  text-align: center;
}
.acct-logout {
  margin-top: 24rpx;
  height: 76rpx;
  line-height: 76rpx;
  text-align: center;
  border-radius: 24rpx;
  font-size: 27rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  color: #fb7185;
  background: rgba(244, 63, 94, 0.12);
  border: 2rpx solid rgba(244, 63, 94, 0.4);
  cursor: pointer;
  transition: background 0.18s, transform 0.15s;
}
.acct-logout:hover {
  background: rgba(244, 63, 94, 0.2);
}
.acct-logout:active {
  transform: scale(0.97);
}
/* ── 身份区：头像（点击更换）+ 用户名输入 + 只读账号名 ── */
/* 身份区：头像 + 用户名 + 账号名，头像作为视觉重心放大到 176rpx */
.acct-id {
  display: flex;
  align-items: center;
  gap: 28rpx;
  padding: 10rpx 0 22rpx;
}
/* 自定义头像：比原 120rpx 明显放大，多层光晕 + 渐变描边，让上传的图成为面板里最抢眼的一块 */
.acct-avatar {
  position: relative;
  flex: 0 0 auto;
  width: 176rpx;
  height: 176rpx;
  border-radius: 50%;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, rgba(var(--ac-rgb), 0.45), rgba(var(--ac2-rgb), 0.32));
  border: 4rpx solid rgba(255, 255, 255, 0.18);
  box-shadow:
    0 0 0 6rpx rgba(var(--ac-rgb), 0.18),
    0 0 0 12rpx rgba(var(--ac-rgb), 0.10),
    0 18rpx 44rpx rgba(0, 0, 0, 0.45),
    inset 0 2rpx 0 rgba(255, 255, 255, 0.28);
  cursor: pointer;
  transition: transform 0.2s ease, filter 0.2s ease, box-shadow 0.2s ease;
}
.acct-avatar:hover {
  transform: scale(1.04);
  filter: brightness(1.08);
  box-shadow:
    0 0 0 6rpx rgba(var(--ac-rgb), 0.28),
    0 0 0 14rpx rgba(var(--ac-rgb), 0.14),
    0 22rpx 52rpx rgba(0, 0, 0, 0.55),
    inset 0 2rpx 0 rgba(255, 255, 255, 0.32);
}
.acct-avatar:active {
  transform: scale(0.97);
}
.acct-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.acct-avatar-txt {
  font-size: 72rpx;
  font-weight: 800;
  color: #eef1ff;
  text-shadow: 0 2rpx 12rpx rgba(0, 0, 0, 0.4);
}
/* 悬浮相机角标：暗示「可点更换」，随头像一起放大 */
.acct-avatar-cam {
  position: absolute;
  right: -4rpx;
  bottom: -4rpx;
  width: 56rpx;
  height: 56rpx;
  line-height: 56rpx;
  text-align: center;
  font-size: 26rpx;
  border-radius: 50%;
  color: #fff;
  background: linear-gradient(135deg, rgba(var(--ac-rgb), 0.98), rgba(var(--ac2-rgb), 0.85));
  border: 4rpx solid rgba(11, 16, 32, 0.92);
  box-shadow: 0 4rpx 14rpx rgba(0, 0, 0, 0.45);
}
.acct-id-main {
  flex: 1;
  min-width: 0;
}
.acct-name-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
}
.acct-name-input {
  flex: 1;
  min-width: 0;
  height: 64rpx;
  padding: 0 20rpx;
  box-sizing: border-box;
  font-size: 27rpx;
  font-weight: 700;
  color: #eef1ff;
  background: rgba(255, 255, 255, 0.06);
  border: 2rpx solid rgba(255, 255, 255, 0.14);
  border-radius: 20rpx;
}
.acct-name-ph {
  color: rgba(255, 255, 255, 0.32);
  font-weight: 400;
}
.acct-name-save {
  flex: 0 0 auto;
  height: 64rpx;
  line-height: 64rpx;
  padding: 0 26rpx;
  border-radius: 20rpx;
  font-size: 24rpx;
  font-weight: 600;
  color: #fff;
  background: linear-gradient(135deg, var(--ac), var(--ac-hi));
  cursor: pointer;
  transition: filter 0.18s, transform 0.15s;
}
.acct-name-save:hover {
  filter: brightness(1.1);
}
.acct-name-save:active {
  transform: scale(0.95);
}
.acct-id-sub {
  margin-top: 12rpx;
  font-size: 22rpx;
  /* 行高放宽 + 底部余量：账号里的下划线（BOUNDLESS_558）画在基线之下，
     默认 normal 行高下会被 overflow: hidden 连同 descender 一起裁掉，看起来像空格 */
  line-height: 1.6;
  padding-bottom: 2rpx;
  color: rgba(255, 255, 255, 0.42);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 头像操作行：更换 / 恢复默认 + 格式提示 */
.acct-avatar-ops {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 0 0 6rpx;
}
.acct-mini-hint {
  flex: 1;
  min-width: 0;
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.36);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 分节分隔线与小节标题 */
.acct-div {
  height: 2rpx;
  margin: 22rpx 0;
  background: rgba(255, 255, 255, 0.08);
}
/* 分区折叠头：标题 + 折叠态下的当前值摘要 + 旋转箭头，整行可点 */
.acct-sec-head {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 14rpx;
  padding: 6rpx 2rpx;
  cursor: pointer;
  user-select: none;
}
.acct-sec-head:active .acct-sec-title {
  color: #fff;
}
.acct-sec-title {
  font-size: 24rpx;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.62);
  transition: color 0.15s;
}
.acct-sec-sum {
  flex: 1;
  min-width: 0;
  text-align: right;
  font-size: 21rpx;
  color: rgba(255, 255, 255, 0.38);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.acct-sec-chev {
  flex: 0 0 auto;
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.42);
  transition: transform 0.18s ease;
}
.acct-sec-chev.folded {
  transform: rotate(-90deg);
}
/* 展开区：轻微淡入 + 下滑，避免生硬闪现 */
.acct-sec-body {
  animation: acct-sec-in 0.18s ease-out;
}
@keyframes acct-sec-in {
  from { opacity: 0; transform: translateY(-6rpx); }
  to { opacity: 1; transform: translateY(0); }
}
/* 一键全收 / 全展 */
.acct-fold-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-top: 16rpx;
}
.acct-fold-hint {
  flex: 1;
  min-width: 0;
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.32);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.acct-fold-btn {
  flex: 0 0 auto;
  padding: 6rpx 16rpx;
  border-radius: 22rpx;
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.72);
  background: rgba(255, 255, 255, 0.06);
  border: 2rpx solid rgba(255, 255, 255, 0.12);
  cursor: pointer;
  transition: background 0.18s, color 0.18s;
}
.acct-fold-btn:hover {
  color: #fff;
  background: rgba(var(--ac-rgb), 0.22);
}
/* 分段选择器（有效期 / 刷新 / 皮肤共用）：凹槽底 + 选中靛蓝胶囊 */
.acct-seg {
  display: flex;
  gap: 0;
  padding: 4rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.05);
  border: 2rpx solid rgba(255, 255, 255, 0.08);
}
.acct-seg-item {
  flex: 1;
  height: 56rpx;
  line-height: 56rpx;
  text-align: center;
  border-radius: 24rpx;
  font-size: 23rpx;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.5);
  cursor: pointer;
  transition: background 0.18s, color 0.18s, box-shadow 0.18s;
  white-space: nowrap;
}
.acct-seg-item:not(:last-child) {
  margin-right: 4rpx;
}
.acct-seg-item:hover {
  color: rgba(255, 255, 255, 0.8);
}
.acct-seg-item.on {
  color: #fff;
  font-weight: 700;
  background: linear-gradient(135deg, var(--ac), var(--ac-hi));
  box-shadow: 0 6rpx 16rpx rgba(var(--ac-rgb), 0.35);
}
/* 头像操作胶囊：更换 / 恢复默认并进一组，去掉散落按钮 */
.avatar-seg .acct-seg-item {
  height: 60rpx;
  line-height: 60rpx;
  font-size: 22rpx;
}
/* 偏好聚合分区：子标签行与单个子面板。子面板用淡入过渡，切换不生硬 */
.pref-tab-row {
  padding-bottom: 8rpx;
}
.pref-pane {
  animation: acct-sec-in 0.18s ease-out;
}
/* 高德 KEY：申请引导 + 输入框 + 操作按钮 + 费用提示 */
.amap-apply {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 14rpx 18rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 2rpx solid rgba(255, 255, 255, 0.08);
}
.amap-apply-txt {
  flex: 1;
  font-size: 21rpx;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.7);
}
.amap-apply-link {
  flex: 0 0 auto;
  font-size: 22rpx;
  font-weight: 700;
  color: var(--ac-hi);
  cursor: pointer;
  white-space: nowrap;
}
.amap-input-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
  margin-top: 14rpx;
  padding: 0 18rpx;
  height: 72rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 2rpx solid rgba(255, 255, 255, 0.08);
}
.amap-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  font-size: 23rpx;
  color: #fff;
}
/* 高德操作按钮：统一复用 acct-seg 胶囊行，primary 项用 --ac 强调（save 为主动作） */
.amap-btn-row {
  margin-top: 16rpx;
}
.amap-btn-row .acct-seg-item.primary {
  flex: 1.3;
  color: #fff;
  font-weight: 700;
  background: linear-gradient(135deg, var(--ac), var(--ac-hi));
  box-shadow: 0 6rpx 16rpx rgba(var(--ac-rgb), 0.3);
}
/* 合并分区内的小标题 / 分隔 */
.amap-sub-label {
  font-size: 23rpx;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.85);
  margin: 6rpx 0 8rpx;
}
/* 主/辅方案角色标签：醒目区分 SSR 主方案与 KEY 辅助方案 */
.amap-role-main, .amap-role-sub {
  display: inline-block;
  font-size: 17rpx;
  font-weight: 500;
  padding: 2rpx 10rpx;
  border-radius: 999rpx;
  margin-left: 10rpx;
  vertical-align: middle;
}
.amap-role-main { color: #fff; background: var(--ac); }
.amap-role-sub { color: rgba(255, 255, 255, 0.65); border: 2rpx solid rgba(255, 255, 255, 0.22); }
/* Key / 安全密钥两个输入框各自的小标题 */
.amap-field-label {
  font-size: 19rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.6);
  margin: 12rpx 0 6rpx;
}
.amap-sub-hint {
  display: block;
  font-size: 20rpx;
  font-weight: 400;
  color: rgba(var(--ac-rgb), 0.95);
  margin-bottom: 14rpx;
}
.amap-sub-div {
  height: 2rpx;
  margin: 28rpx 0 22rpx;
  background: rgba(255, 255, 255, 0.08);
}
/* 每日额度信息卡 */
.amap-quota {
  margin-top: 18rpx;
  padding: 18rpx 20rpx;
  border-radius: 22rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 2rpx solid rgba(255, 255, 255, 0.08);
}
.amap-quota-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12rpx;
}
.amap-quota-title {
  font-size: 21rpx;
  color: rgba(255, 255, 255, 0.5);
  letter-spacing: 1rpx;
}
.amap-quota-big {
  font-size: 40rpx;
  font-weight: 800;
  color: var(--ac-hi);
  line-height: 1;
}
.amap-quota-unit {
  font-size: 20rpx;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.55);
}
.amap-quota-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 6rpx 0;
}
.amap-quota-k {
  font-size: 21rpx;
  color: rgba(255, 255, 255, 0.5);
}
.amap-quota-v {
  font-size: 22rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.7);
}
.amap-quota-v.dim {
  font-size: 20rpx;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.45);
}
.amap-quota-link {
  display: block;
  margin-top: 12rpx;
  padding-top: 10rpx;
  border-top: 2rpx solid rgba(255, 255, 255, 0.06);
  font-size: 20rpx;
  color: var(--ac-hi);
  cursor: pointer;
}
/* 说明卡：默认只显示一行要点 + 「查看详情」折叠入口，避免长文把面板撑得臃肿 */
.amap-note {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6rpx 14rpx;
  margin-top: 16rpx;
  padding: 12rpx 18rpx;
  border-radius: 20rpx;
  background: rgba(255, 196, 128, 0.06);
  border: 2rpx solid rgba(255, 196, 128, 0.14);
  font-size: 20rpx;
  line-height: 1.6;
  color: rgba(255, 196, 128, 0.72);
}
.amap-note-brief {
  flex: 1;
  min-width: 0;
}
.amap-note-toggle {
  flex: 0 0 auto;
  color: var(--ac-hi);
  cursor: pointer;
  font-weight: 600;
}
.amap-note-detail {
  flex: 1 1 100%;
  padding-top: 8rpx;
  border-top: 1rpx solid rgba(255, 196, 128, 0.14);
  color: rgba(255, 196, 128, 0.58);
}
/* 分类标签横向滚动行 */
.ac-cat-scroll {
  width: 100%;
  margin-bottom: 12rpx;
}
.ac-cat-row {
  display: flex;
  gap: 10rpx;
  padding-bottom: 4rpx;
}
.ac-cat-chip {
  flex-shrink: 0;
  padding: 6rpx 20rpx;
  border-radius: 26rpx;
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.55);
  background: rgba(255, 255, 255, 0.06);
  border: 2rpx solid transparent;
  cursor: pointer;
  transition: all 0.15s ease;
}
.ac-cat-chip.on {
  color: #fff;
  background: rgba(var(--ac-rgb), 0.18);
  border-color: rgba(var(--ac-rgb), 0.5);
}

/* 主题色网格：响应式多列 */
.ac-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
}
.ac-dot {
  width: 48rpx;
  height: 48rpx;
  border-radius: 50%;
  border: 3rpx solid rgba(255, 255, 255, 0.22);
  box-sizing: border-box;
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.ac-dot:hover {
  transform: scale(1.15);
}
.ac-dot.on {
  border-color: #ffffff;
  box-shadow: 0 0 0 4rpx rgba(var(--ac-rgb), 0.45);
  transform: scale(1.08);
}

/* 界面字体：两列芯片网格；芯片内的字体名用真字体渲染当预览 */
.font-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
}
.font-chip {
  flex: 1 1 calc(50% - 10rpx);
  min-width: calc(50% - 10rpx);
  box-sizing: border-box;
  padding: 14rpx 18rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.05);
  border: 2rpx solid transparent;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.font-chip:hover {
  background: rgba(255, 255, 255, 0.09);
}
.font-chip.on {
  background: rgba(var(--ac-rgb), 0.16);
  border-color: rgba(var(--ac-rgb), 0.55);
}
.font-chip-name {
  display: block;
  font-size: 28rpx;
  color: #fff;
  line-height: 1.3;
}
.font-chip-note {
  display: block;
  margin-top: 4rpx;
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.45);
}

/* 窗内二次确认态 */
.acct-q {
  padding: 18rpx 0 26rpx;
  font-size: 27rpx;
  line-height: 1.6;
  text-align: center;
  color: #eef1ff;
}
.acct-btns {
  display: flex;
  gap: 20rpx;
}
.acct-btn {
  flex: 1;
  height: 76rpx;
  line-height: 76rpx;
  text-align: center;
  border-radius: 22rpx;
  font-size: 28rpx;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.15s, filter 0.2s;
}
.acct-btn.ghost {
  color: rgba(255, 255, 255, 0.72);
  background: rgba(255, 255, 255, 0.08);
  border: 2rpx solid rgba(255, 255, 255, 0.14);
}
.acct-btn.main {
  color: #fff;
  background: linear-gradient(135deg, #f43f5e, #fb7185);
  box-shadow: 0 10rpx 26rpx rgba(244, 63, 94, 0.35), inset 0 1rpx 0 rgba(255, 255, 255, 0.3);
}
.acct-btn.main:hover {
  filter: brightness(1.08);
}
.acct-btn:active {
  transform: scale(0.96);
}
/* 密码修改：输入行整宽、常规字重；保存用靛蓝（非注销的玫红） */
.acct-pwd-field {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin-top: 14rpx;
}
.acct-pwd-input {
  flex: 1;
  min-width: 0;
  font-weight: 400;
}
/* 眼睛按钮内嵌输入行右侧：单色描边 SVG，半透明常态，点亮表示明文可见 */
.acct-eye {
  flex: 0 0 auto;
  font-size: 32rpx;
  color: #fff;
  opacity: 0.55;
  cursor: pointer;
  transition: opacity 0.15s;
}
.acct-eye.on {
  opacity: 1;
}
.acct-eye:active {
  transform: scale(0.9);
}
.acct-btn.save {
  color: #fff;
  background: linear-gradient(135deg, var(--ac), var(--ac-hi));
  box-shadow: 0 10rpx 26rpx rgba(var(--ac-rgb), 0.35), inset 0 1rpx 0 rgba(255, 255, 255, 0.3);
}
.acct-btn.save:hover {
  filter: brightness(1.08);
}
/* 实时线路窗头的「站牌」切换按钮：与 📌/✕ 等高（56rpx），胶囊描边，激活态用青蓝实心 */
.fw-act {
  height: 56rpx;
  line-height: 56rpx;
  padding: 0 22rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
  font-weight: 700;
  letter-spacing: 0.4rpx;
  color: rgba(255, 255, 255, 0.72);
  background: rgba(255, 255, 255, 0.08);
  border: 2rpx solid rgba(255, 255, 255, 0.14);
  cursor: pointer;
  transition: background 0.18s, color 0.18s, border-color 0.18s, transform 0.12s;
}
.fw-act:hover {
  background: rgba(255, 255, 255, 0.15);
  color: #fff;
}
.fw-act.on {
  color: #06121f;
  background: linear-gradient(135deg, #67e8f9, #22d3ee);
  border-color: transparent;
  box-shadow: 0 6rpx 18rpx rgba(34, 211, 238, 0.4);
}
.fw-act:active {
  transform: scale(0.94);
}
/* 实时线路窗头的布局切换：单个 toggle 按钮，与 .fw-act 同高（56rpx）、同胶囊风格 */
.fw-layout-toggle {
  height: 56rpx;
  line-height: 56rpx;
  padding: 0 20rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
  font-weight: 700;
  letter-spacing: 0.4rpx;
  color: rgba(255, 255, 255, 0.72);
  background: rgba(255, 255, 255, 0.08);
  border: 2rpx solid rgba(255, 255, 255, 0.14);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  transition: background 0.18s, color 0.18s, border-color 0.18s, transform 0.12s;
}
.fw-layout-toggle:hover {
  background: rgba(255, 255, 255, 0.15);
  color: #fff;
}
.fw-layout-toggle:active {
  transform: scale(0.94);
}
.fw-layout-toggle.on {
  color: #06121f;
  background: linear-gradient(135deg, #67e8f9, #22d3ee);
  border-color: transparent;
  box-shadow: 0 6rpx 18rpx rgba(34, 211, 238, 0.4);
}


/* ==== MOBILE-FONT-BOOST-20261211 ==== */
@media (max-width: 720px) {
  .at-txt { font-size: 29rpx !important; }
  .acct-label { font-size: 33rpx !important; }
  .acct-value { font-size: 35rpx !important; }
  .acct-tip { font-size: 30rpx !important; }
  .ac-pager-btn { font-size: 31rpx !important; }
  .ac-pager-info { font-size: 31rpx !important; }
  .acct-logout { font-size: 36rpx !important; }
  .acct-avatar-cam { font-size: 35rpx !important; }
  .acct-name-input { font-size: 36rpx !important; }
  .acct-name-save { font-size: 33rpx !important; }
  .acct-id-sub { font-size: 31rpx !important; }
  .acct-mini-hint { font-size: 29rpx !important; }
  .acct-sec-title { font-size: 33rpx !important; }
  .acct-sec-sum { font-size: 30rpx !important; }
  .acct-sec-chev { font-size: 31rpx !important; }
  .acct-fold-hint { font-size: 29rpx !important; }
  .acct-fold-btn { font-size: 29rpx !important; }
  .acct-seg-item { font-size: 32rpx !important; }
  .amap-apply-txt { font-size: 30rpx !important; }
  .amap-apply-link { font-size: 31rpx !important; }
  .amap-input { font-size: 32rpx !important; }
  .amap-sub-label { font-size: 32rpx !important; }
  .amap-role-main, .amap-role-sub { font-size: 26rpx !important; }
  .amap-field-label { font-size: 28rpx !important; }
  .amap-sub-hint { font-size: 29rpx !important; }
  .amap-quota-title { font-size: 30rpx !important; }
  .amap-quota-unit { font-size: 29rpx !important; }
  .amap-quota-k { font-size: 30rpx !important; }
  .amap-quota-v { font-size: 31rpx !important; }
  .amap-quota-v.dim { font-size: 29rpx !important; }
  .amap-quota-link { font-size: 29rpx !important; }
  .amap-note { font-size: 29rpx !important; }
  .amap-note-brief { font-size: 29rpx !important; }
  .amap-note-toggle { font-size: 29rpx !important; }
  .amap-note-detail { font-size: 28rpx !important; }
  .ac-cat-chip { font-size: 31rpx !important; }
  .font-chip-name { font-size: 38rpx !important; }
  .font-chip-note { font-size: 29rpx !important; }
  .acct-q { font-size: 36rpx !important; }
  .acct-btn { font-size: 38rpx !important; }
  .fw-act { font-size: 31rpx !important; }
  .fw-layout-toggle { font-size: 31rpx !important; }
}
/* ==== /MOBILE-FONT-BOOST-20261211 ==== */
</style>
