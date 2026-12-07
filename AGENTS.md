# AGENTS.md — 武汉公交信息实时查询（WuhanBus）

uni-app（Vue 3 + Vite 5）跨端应用：H5 网页版 + Android App，查询武汉公交线路、站点、时刻表、实时车辆。
远端 `origin` = `BOUNDLESS-558/boundless-whbis`，分支：`main`（源码主干）、`BETA`（开发分支）。**GitHub Pages 已关闭、`pages` 分支已删除**；H5 主站部署在 Vercel（`https://boundless-whbis.vercel.app/`），`main` push 自动构建部署。

## 交付约定（★ 用户明确要求，每次改完自动执行，不要再问）

每次完成功能改动后，**主动**做完整交付，不等用户逐条要求：
1. **同步 `README.md`**：在「更新日志」顶部新增当天日期条目（当天已有就合并），写明本次改动要点。README 与代码冲突时以代码为准，但 README 不能落后。
2. **提交并推送两分支**：`main` 提交 → 合并到 `BETA` → `git push origin main` 和 `git push origin BETA`。**不再需要手动部署**：Vercel 监听 `main` push 自动构建部署（配置见 `vercel.json`）。
3. **推送前处理 CI 采集分叉**：`git fetch origin`，若 `origin/main` 有新的「数据: 自动采集更新」提交，先 `git merge origin/main`；资产文件冲突一律保留本地手工修复版本（用 `git checkout --ours -- <file>` 后 `git add`），再推送。`README.md` / 代码文件一般无冲突。
4. **收尾验证**：`main`/`BETA` 的 `git rev-parse` 与 `origin/<branch>` 一致、工作区干净；临时探针 / `%TEMP%` 下的 Edge profile 全部清理。

**部署（Vercel）**：`vercel.json` 指定构建命令 `node scripts/set-h5-base.mjs / && npm run build:h5`、产物 `dist/build/h5`。`main` push 自动触发部署；`set-h5-base.mjs` 把 `manifest.json` 的 `h5.router.base` 切为 `/`（根域），无需服务端重写（hash 路由）。GitHub Pages 已关闭。

**GitHub Actions 自动采集**：`.github/workflows/daily-collect.yml`（标题「自动采集+自动发布」）每 12 小时跑 `scripts/auto-collect.mjs`：采集 → 提交数据到 `origin/main`（Vercel 随之自动重建部署）。所以远端 `main` 会持续有新提交，推送前必须 merge。workflow 只认默认分支（main）上的文件；`schedule`/`workflow_dispatch` 依赖它。

## ★ 开发规范（2026-11-24 起，用户明确要求，后续不再反复强调）

### 1. 双端兼容性（PC + 移动端）
- **以后设计开发的新功能，必须同步考虑 PC 端和移动端的双端兼容性。**
- 必须保证 PC 端功能能在移动端完整呈现且操作流畅。
- 移动端屏幕有限，需在有限空间内完整呈现系统功能；涉及布局/面板/浮窗的功能，开发前先评估移动端是否塞得下，必要时做响应式适配或折叠/抽屉化处理。

### 2. 皮肤
- **仅保留黑色皮肤（默认），移除白色皮肤和「跟随系统」选项。**
- `src/utils/settings.js` 的 `SKIN_OPTS` 仅含 `{ key: 'dark', label: '黑色' }`；`resolvedSkin()` / `applySkin()` / `watchSystemSkin()` / `setSkin()` 均简化为仅深色逻辑。
- `src/App.vue` 中 `html[data-skin='light']` 相关 CSS 块全部移除。

### 3. 高德采集：SSR 为主、linename 为辅助（2026-11-24 反转）
- **主方案 = SSR**（`scan-poi-newbus.mjs`，`ditu.amap.com/ssr/api`，免 Web 服务 Key、仅需 Cookie）：`--overwrite` 覆盖 `route + stops`，是最终落盘权威数据源。覆盖时写 `source:'amap'` + `row.amap.primary='newbus'`，站点 stopId 是高德 POI id（poiid2）而非 BV 前缀。
- **辅助方案 = linename**（`scan-routes-amap.mjs`，需 AMAP_KEY）：`auto-collect.mjs` 用 `--retry-unmatched`（不带 `--force`），只补台账未完成/SSR 未命中的线路，不再全量覆盖 SSR 数据。
- **判据兼容**：`scan-routes-amap.mjs` 的 `isAmapStops()` 已认 `primary==='newbus'` 为已转换（不再只看 BV 前缀），避免 `--backfill-stops` 误把 SSR 站点当集团站重采；linename 重采时清掉 `primary` 标记防失真。
- 前置：SSR 需要资产里有 `amap.id`，由「POI id 回填」步骤（`scan-amap-ids.mjs`，需 Key+Cookie）写入；执行顺序为 ① id 回填 → ② SSR 主方案 → ③ 主链路辅助 → ④ 站点补齐。
- **限流**：`--batch-size` 默认 3（每 3 条线暂停 3×DELAY）；`queryAmap()` 内 3 次重试 + 退避，防 QPS 过密导致「查无此线」误判。

### 4. 采集频率
- 地图站点数据采集 Actions 的触发时间：**每 12 小时一次**（cron `0 */12 * * *`）。
- 车辆营运信息采集（`.github/workflows/vehicle-ops.yml`）：**每 5 分钟一次**（2026-11-30 由 4 分钟调整：评估确认 Cloudflare 免费版每日请求数与子请求数额度均有冗余、出站流量本身不计费，此次调整单纯为降低数据库写入频率），由 **Cloudflare Worker Cron** 准时调 GitHub Actions `workflow_dispatch` API 触发（见 `deploy/CLOUDFLARE-CRON.md`）——GitHub 自带 schedule 高峰延迟数小时且丢任务，已停用。API 触发即时启动（不走 schedule 队列）。单轮采集约 70~80s，3 分钟间隔彻底避免堆积/取消（1 分钟间隔实测约 26% 轮次 cancelled）；Worker 另有「运行中不重复触发」保护。全库线路×方向拉 `detailData`（OPS_CONCURRENCY=16），**直写 Neon 数据库**（不 git commit 静态 JSON），`src/static/vehicle-ops/` 已 gitignore。采集脚本过滤低于 `OPS_MIN_SPEED`（默认 40km/h）的车辆，避免无效数据。
- 搜索联想下拉展开时（`LineSearch` 上抛 `suggest-change`）宿主自动隐藏「实时线路」浮窗与 `LineMap` 右侧栏（`hide-panels` prop），搜索完毕恢复，避免遮挡候选列表。

### 5. 数据中心（`SpeedRank.vue` 承载，2026-12-04 起为全市视图内集成区）
- **视图体系（2026-12-04 重构，务必按新规则）**：顶层分段 `NAV_KEYS = ['map','db','fav']`（`VIEW_KEYS` 另含 `city`/`stops`/`board` 仅作 URL 兼容）。`实时地图` 与 `全市公交` **已合并为同一视图**：`map.vue` 的 `mapMode: 'line'|'city'`（键 `whbis:map-mode`）是唯一判据，`isCityMode` 计算后传给 `LineMap` 的 `:city-mode`；控制卡 `.mode-switch` 两档按钮 `$emit('mode-change')`。`?view=city` 等价映射到「地图 + 全市模式」，`?view=map` 强制线路模式（显式 URL 不被本机记忆带偏）。别再给顶部分段加回独立的 `city` 档。
- **实时线路 / 极简站牌是地图底座上的浮层面板（2026-12-04 迁移完成）**：不再占顶部分段，`stops` / `board` 两个 `view` 值只作为「地图 + 面板开合」的状态（`mapMount` 恒真、地图常驻）。入口是底栏「🚏 实时线路 / 📋 极简站牌」按钮（`LineMap` 的 `bb-stops`/`bb-board` → `$emit('view-change')` → `switchView` 面板档分支）与 `LineSearch` 分段之外的一切既有入口；窗头 `#actions` 提供「完整线路 / 极简站牌」互切，并保留「🪧 站牌设计」(`onSimSignboard`) 与「📷 走向图」(`onCopyRouteImg` → `copyRouteImage()`）。`?view=stops|board` 旧链接落到地图并展开对应面板（强制线路模式）。`onMinStopsMode()` 保留为兼容入口。仿真站牌 `Signboard.vue`、自绘走向图、PNG 走向图导出三套实现互不相同，别混为一谈。
- **数据中心仅全市模式可见并就地集成**：`LineMap.vue` 的 `v-if="cityOn && rankOpen"` 外层 `.city-data-dock` 承担定位，`SpeedRank` 根节点 `.rank-card.dc-panel` 已是 `position:relative` 的流式布局（不再是贴右上浮窗）。位置记忆键已从 `rank-card` 换成 `city-data-dock`（旧浮窗坐标会把集成区拉离布局位）；高度缩放仍走 `resize-key="rank-card"` / `resize-axis="y"`，`_setupResize()` 定义在 `SpeedRank.vue` 的 methods 里（2026-12-04 补齐，之前只有调用会报错）。
- **底栏按语义分组**：`.bb-group` 为「组名 `.bb-cap` + 按钮行 `.bb-rows`」的纵向结构，五组按模式互斥显示：🔄 数据刷新 / 🎯 地图视野 / 🧭 车辆方向（线路）/ 🚏 线路面板（线路）/ 📊 全市数据（全市）。「📊 数据中心」入口**只在全市组**，别再加回线路组。层叠顺序：`.bottom-bar`(24) > `.ctrl`(22) > `.city-data-dock`(21) > `.side-col`(20)，但 `.side-col.menu-open`(28) 必须最高，改 z-index 时别破坏刷新下拉命中。
- **底部栏避让（2026-12-04）**：底栏两行结构实高随视口变（桌面 ~57px / 手机 ~72px），`measureUi()` 量 `.bottom-bar` 后写全局 CSS 变量 `--whbis-bar-h`（文档根，非组件根——FloatWin 是 map 页兄弟节点）并同步 `barReserve` 供 `fitRect()` 扣可绘区。**只在真正重叠时叠加变量，别一律抬高**：桌面底栏居中、图例在左（x 不重叠），`.schematic-legend` / `.city-legend` 保持 `bottom:24rpx` 与底栏底端齐平（抬高反而让图例底边悬空、很突兀）；仅 ≤720px 底栏通栏时 `.city-legend` 叠加变量（z=9 低于底栏 24，不让位会被整块压住）。`.bus-sheet`（拖动后走 `sheetPos` 不受影响）、`FloatWin`（`map.vue` 各窗 `max-height` 同步扣减，否则上移后顶到控制卡）、移动端 `.side-col` 仍叠加变量。新增贴底面板先按视口判断是否真重叠，再决定避让。
- **功能不丢失**：三档为 🏁 车速榜（`SpeedRank` 原逻辑 + 下方直接并入 `DataPanel.vue` 的营运明细表格，用 `.rk-ops-sep` 分区）/ 🗂 月度归档（`OpsArchive.vue`）/ 🔍 自编号查车（UI 由 `LineMap.vue` 的 `#org` 具名插槽提供，状态与匹配逻辑依赖 `cityBuses` 仍留在 LineMap）。档位持久化 `whbis:data-panel-tab`（旧值 `ops` 自动回落 `live`）。UI 重写只动 template/style，script 的业务逻辑不要改。
- `DataPanel.vue` 展示每车：营运公司 / 线路号 / 自编号 / 记录时间 / 最高车速 / 超速次数（徽标）/ 展开详情（上线时间 / 下线时间 / 调配记录）。数据源优先级：`/api/vehicle-ops`（Vercel Serverless + Neon）→ 静态 `src/static/vehicle-ops/profile.json`（本机备份）。**静态路径必须以 `/` 开头**（`assetUrl()` 拼 `BASE_URL` 去尾斜杠，缺前导 `/` 会拼成 `/boundless-whbisstatic/...` 404）。
- **大线路配车多**：按日视图顶部有「全部 / ⚡ 仅超速 / ⇄ 仅调配」快捷档，`queryParams()` 映射到 API 的 `speedOnly` / `transferOnly`（服务端下推），静态兜底在 `localFiltered()` 里同等过滤；再看年/月/日/公司/线路筛选与关键词。
- **表头与列对齐（2026-11-26）**：概览行是 flex-wrap 的 `.dp-cell` 序列，表头 `.dp-head` 必须与之**逐列对应**，复用同一套 `.dp-cell` 宽度 class 与窄屏规则，否则换行后列名对不上内容。别把排序胶囊栏冒充表头。当前 `COLUMNS` 顺序：营运公司 / 线路号 / 自编号 / 记录时间 / 最高车速 / 今日超速 / 展开箭头；`key` 同时是排序键，点列头调 `onSort()`。
- **上线 / 下线字段命名**：统一叫「上线时间」「下线时间」，分别取 `onlineAt`（最早一次上线时刻）与 `offlineAt`（最后一次在线时刻）；展开详情与导出列名用全称「上线时间（最早一次上线时间）」「下线时间（最后一次在线时间）」。
- **月度归档**：`/api/vehicle-ops?view=archive&month=YYYY-MM` 按自然月取按日明细 + 超速事件 + 累计档案；`scripts/archive-vehicle-ops.mjs`（`npm run archive:ops`）写 `src/static/vehicle-ops/archive/YYYY-MM.json` + `index.json`（该子目录在 `.gitignore` 中显式例外，需入库）。`.github/workflows/vehicle-ops-archive.yml` 每月 28-31 日 UTC 15:50（北京 23:50）触发，脚本 `--check-last-day` 按北京时间判定最后一天；手动 Run workflow 可传 `month` 补档。前端只读静态文件，不请求数据库。
- 数据库：`api/vehicle-ops.js`（GET 读 / POST 写，`x-api-key` 鉴权）、`api/init.sql`（建表）；按日明细保留 `VEHICLE_OPS_KEEP_DAYS`（默认 31 天），归档在清理前完成。`DATABASE_URL` 由 Vercel 注入，写库环境变量 `VEHICLE_OPS_API` / `VEHICLE_OPS_TOKEN` 存 GitHub Secrets。
- **CI 套娃防护**：所有采集 / 归档 commit 都带 `[skip ci]`，避免数据 push main 反触发 daily-collect 全量采集循环。

### 6. 免 Key Cookie（每人用自己的高德账号）
- 前端：`src/pages/map/map.vue` 设置面板「免 Key Cookie」分区；`settings.js` 的 `getAmapWebCookie`/`setAmapWebCookie` 存 localStorage；`buildAmapCookieConfig` 生成仓库配置文本。
- 桥梁：`scripts/amap-cookie.json`（cookie 字段），用户填入自己的 Cookie 提交后，Actions `daily-collect.yml`「加载用户免 Key Cookie」步骤优先读该文件注入 `AMAP_WEB_COOKIE`，留空则回退 Secrets。
- 分区键：`ACCT_SECTION_KEYS` 已把「线路走向 map」与「免 Key Cookie cookie」合并为单一 `amap` 分区（标题「高德数据源」，Cookie 主 / KEY 辅）。此前 `map` 曾漏登记导致折叠失效，已一并修复。

### 7. 线路内容面板（2026-12-04 起为单张实时线路浮窗，含完整/竖版布局切换）
- 历史：曾把「实时线路面板」并入地图视图，用 `stopsWin` 开关 + 底栏「🚏 站点」按钮显式开合；后来又拆成 `stops` / `board` 两个顶层视图档；再后来把实时线路/极简站牌/仿真站牌合成一张聚合面板（窗头互切按钮 + `simSignboard` 画布开关）。**这些都已过期**——
- **现在只有一张浮窗**（`map.vue` 内一个 `FloatWin`，带自己的 `resize-key` / 标题 / 内容 / ✕）：
  - 🚏 **实时线路**（`stopsOpen`）：`LineStops` 组件，窗头单个 toggle 按钮切换「完整 / 竖版」布局——完整态走横向线路带 + 车辆浮层，竖版态走每站一行 + 车辆自编号（原极简站牌已并入）。含站点序列 / 在线车辆 / 营运信息 / 📷 走向图导出。
  - ~~🪧 仿真站牌~~（已撤销）：原 `Signboard` 独立浮窗全量移除，站牌风格走向通过实时线路窗头的「📷 走向图」导出呈现。
- 底栏「线路面板」组只剩「实时线路」一个按钮（+ 同组的「实时车辆」），经 `switchView('stops')` → `openLinePanel()` 开合，再点当前档收回。未选线路时不可开；搜索联想展开时自动收起。`#actions` 窗头只保留布局 toggle +「📷 走向图」内容操作，不再提供任何面板间互切入口。
- 布局切换：`minStopsMode`（本机记忆 `whbis:min-stops-mode`）经 `setMinStopsMode()` 写入，窗头 `onToggleLayout(min)` 与设置面板 `onMinStopsMode(on)` 两条入口都会落库并立即反映到 `LineStops` 的 `:min-mode` prop。`board` 视图键仍留在 `VIEW_KEYS` 里，只为旧链接 `?view=board` 兼容——等价展开实时线路并自动切到竖版布局；`?view=simboard` 同样等价处理。
- `stops` / `board` 仍留在 `VIEW_KEYS` 里，只为旧链接兼容；它们**不再占顶部分段**（`NAV_KEYS` 只有 map/db/fav）。`stopsWin`、`simSignboard` 数据字段与 `LineMap` 画布内嵌站牌层已移除。`boardOpen` / `boardC` / `bb-board` / `simboardOpen` / `simboardDir` / `bb-simboard` / `signboardLine` / `signboardGroups` / `.fw-dir-seg` / `.fw-dir-btn` / `.simboard-host` 全量清理；`Signboard` 组件 import 与 components 注册一并移除（组件文件保留供「走向图」导出复用）。
- 站点序列、在线车辆、营运信息、竖版布局、走向图导出等功能完整保留，无缺失。

### 8. 移动端响应式
- `src/components/LineSearch.vue`：≤720px 时视图分段凹槽横向滚动（`seg-groove` overflow-x auto）、`seg-tab` 不压缩、隐藏 `vr-meta`、缩小 padding；PC 端不受影响。
- `FloatWin` 已有 `max-width: calc(100vw - 40rpx)`，`.ctrl` 已有 `max-width: calc(100vw - 24rpx)`，小屏不会溢出。
- **面板尺寸固定能力（所有面板统一）**：`FloatWin` 的 `resizeAxis` 默认 `'both'`（右下角手柄调宽+高，`heightProp:'height'` 固定高度），拖动后写入 localStorage、刷新内容不改变面板尺寸。LineMap 内 `.panel`（实时车辆）/ `.plan-side`（发车时刻）同样用 `heightProp:'height'` + `clip:true`。`panelResize.js` 的 `refit()` 只放大不收缩，尊重用户设定。新增面板应沿用这套机制（传 `resize-key` 即可）。
- **刷新下拉的移动端层级（2026-12-01 修复）**：窄屏 `.side-col` 基础 z-index 为 18，低于全屏 `.rm-mask`(19)，展开间隔菜单后点选项只会命中遮罩。展开期给 `.side-col` + `.refresh-wrap` 加 `menu-open` 并把 z-index 提到 28/30（媒体查询内要**重声明** `.side-col.menu-open`，否则被基础规则覆盖）。`LineStops` 同族问题用 `.mod-ctrl.menu-open` z-index 31 解决，窄屏下拉改向上展开。别用程序化 `.click()` 判定这类问题，要用 `elementFromPoint` 做命中测试。
**部署不依赖本地构建**：推 `main` 即触发 Vercel 构建部署；本地 `build:h5` 只用于验证产物能否编译。

日常验证**不要主动构建**：`build:h5` / `build:app` 只在交付或用户明确要求出包时执行，日常验证用 `dev:h5` + 探针/单测（用户原话：「没有必要每次都构建一下生成的产物」）。

提交前注意：`src/config.js` 的 openId 是占位值、`apiProxy`（Cloudflare Worker 地址）不涉密，可入库；用户自填的高德 KEY/安全密钥只存浏览器 localStorage（`whbis:amap-key`），不入源码。

## 其它公交公司 / 数据源（2026-11-09 起）

武汉公交不止公交集团，还有**蔡城（C 线）/ 木兰（P 线）/ 汉奇**等独立营运主体。用户明确要求**统一通过高德获取**（旧「汉奇智慧出行」小程序接口要签名、401，已弃用）。

- `scripts/scan-foreign.mjs`（`npm run scan:foreign`）→ `src/static/lines/foreign-lines.json` + `cc/CCB01.json` / `ml/MLB01.json` / `hq/HQB01.json`（站点 + 走向分片）。
  - **两条高德链路**（配额池独立）：蔡城 `C*` / 木兰 `P*` 走 `/v3/bus/linename?keywords=`；汉奇线路号是中文前缀（`汉奇K6路`、`汉奇12路`、`汉奇22号线`、`汉奇定制公交1~4号线`、`汉奇景景有约巴士`），必须 `/v3/assistant/inputtips?datatype=busline` 拿 POI id → `/v3/bus/lineid?id=` 取完整站点/走向。`linename` 报 10044 时可用 `--hanqi-only` 走独立配额。
  - 采集器「只补强不降级」：先读回已有摘要/分片再合并，本次零命中不写盘。
  - 分片命名：集团 `jt/bNN.json`（64 桶哈希），非集团 `cc/CCB*`、`ml/MLB*`、`hq/HQB*`，由 `utils/companies.js` 的 `foreignShardOf()` 与 `utils/lineAsset.js` 的 `shardName()` 定位。高德站点原 `BV...` id 落盘改写为 `${abbr}B${序号}`，原值存 `originId`。
  - 高德只给静态站点 / polyline / 首末班 / 票价，**无实时车辆**。非集团线路 `realtime:false`，`loadLive()` 跳过 `/detailData`，UI 标注「静态数据」。
  - 汉奇 8 条已实测采集完成；曾误判「高德不收录汉奇」是因关键词写成「汉奇1」且正则只认字母数字，已修正。
- `scripts/build-foreign-net.mjs` → `src/static/net/network-foreign.json`，单独文件，不并进 `network.json`（`scan:net` 重跑不覆盖）。
- `utils/companies.js` 是公司字典唯一真源（缩写 / Logo / 颜色 / 号段正则 / 分片名）。`companyOf(line)` 是公司判定与徽标的统一出口，**永不返回 null**（集团线即使 `org` 缺失也返回集团徽标）。
- **不设「其它公交公司」开关**（用户明确要求）：非集团线路恒定并入检索池、全市线网、线路库、搜索联想、实时视图。历史键 `whbis:show-foreign` 已移除。
- **线路库筛选按营运主体归并**：公司行只有 `全部 / 公交集团 / 蔡城公交 / 木兰公交 / 汉奇公交`。集团下属各营运公司、`org` 未收录的历史线、`数字/电/BRT/K/D` 等号段全归「公交集团」；号段细分是选中「公交集团」后的二级行。`companyOf(line).label` 对集团一律「公交集团」，分公司全名在 `.full`。**`lineIndex.orgOf()` 已删除，别再引入**。
- 复制方式（`whbis:copy-mode`，默认 text）：所有复制按钮统一走 `utils/clipboard.js` 的 `copyTable({title, columns, rows, text})`，不要直接调 `uni.setClipboardData`。档位不在设置面板，由 `CopyPill.vue` 右半下拉提供，切换经 `onCopyModeChange` 全站广播。新复制入口直接用 `<CopyPill label="…" @copy="fn" />`。
- 就地下拉全局互斥：`utils/dropdown.js` 是唯一仲裁器，经 `attachDropdown(vm, stateKey, prefix)` 接入（CopyPill / 刷新间隔 / 搜索联想），开关走 `vm._dd.open()/close()/toggle()`，卸载 `dispose()`。模态弹窗（账号窗 / 线路库详情）不注册，打开时调 `closeAllDropdowns()`。回归探针 `probe-copy-menu.mjs`。
- 收藏夹：`utils/favorites.js`（`whbis:fav-lines:v1`，上限 10 条）+ `FavStar.vue` + `FavPanel.vue`（挂设置窗分区）。

## 命令（已实测）

```bash
npm run dev:h5       # http://localhost:5173/boundless-whbis/，自带 /api 跨域代理
npm run build:h5     # → dist/build/h5
npm run build:app    # → dist/build/app（之后必须 HBuilderX 云打包）
npm run test:md5     # MD5 单测（RFC 1321 向量 + 实测）
npm run test:busid   # 车辆编号还原（全量建字典约 400ms，30s 超时）
npm run test:routeclean # 站点序列清洗回归（离线读 network.json，不发请求/不写文件）
npm run scan:lines   # 枚举探测线路网，合并写入 lines.json（生成器，会写文件）
npm run scan:org     # buspedia.top 采集 org 写 lines.json
npm run scan:routes:stops # 只拉站点→清洗→落 lines/（不调 OSRM，快）
npm run scan:routes  # 补算 OSRM 贴路几何（免 Key，慢，可断点续跑）
npm run scan:foreign # 高德采集非集团线路，需 AMAP_KEY
npm run build:foreign-net # 由非集团资产生成 network-foreign.json
npm run build:h5       # 本地构建验证（部署由 Vercel 自动完成）
```

- 三个测试都是 `node scripts/*.mjs`，失败退出码非 0，可当 CI。改 `md5.js` / `busId.js` 必跑；改走向清洗规则必跑 `test:routeclean`。
- `MODULE_TYPELESS_PACKAGE_JSON` 警告无害。**别给 package.json 加 `"type":"module"`**，会破坏 uni-app 工具链。
- Vercel 部署配置见 `vercel.json`（buildCommand / outputDirectory / rewrites）；H5 根域 base 由 `scripts/set-h5-base.mjs /` 在构建时切换，不改动仓库里的 `manifest.json`（保持 `/boundless-whbis/` 以兼容历史）。

### 地图回归探针（先 `npm run dev:h5`，端口可能顺延 5174/5175）

端口不确定用 `PROBE_BASE` 传真实地址。默认 base `http://localhost:5173/boundless-whbis/`——**必须带子路径**（`manifest.json` 的 `h5.router.base`），写 `/` 会 404。

**探针不产出任何文件**：不截图、不写日志；要断言就 `Runtime.evaluate` 取量测值打控制台。临时排查用的 CDP 脚本命名 `scripts/probe-*.tmp.mjs`，**用完即删**；`%TEMP%/edge-*-prof` profile 目录异常中断会残留，定期清。合法写文件例外：`probe-osrm-visual.mjs` 导出 `.openchamber/geom-*.json` 给 `probe-roadfit.mjs`（用完即删）、数据生成器落盘数据资产。
**同理：绝不把密钥、Cookie、token 写进探针输出或仓库。**

| 命令 | 作用 |
| --- | --- |
| `probe-osrm-visual.mjs 337 40 [--mobile]` | 清缓存→等吸附→导出走向几何。`FOCUS="站A\|站B"` 拉近段 |
| `probe-roadfit.mjs .openchamber/geom-337.json 80` | 贴路体检：中位数 0~2m、P90 ≤5m、unmatched 0 点 |
| `probe-nearest.mjs 337 0` | 坏段诊断：每端点最近 3 条路 + 两两规划，识别吸到高架/对向车道 |
| `probe-label-overlap.mjs "<url>" 30 [--mobile]` | 站名/车号/圆点两两重叠，四类全空才算过 |
| `probe-line-colors.mjs 337` | 实时线路视图方向配色，读 `.seg`/圆点/页签计算样式 |
| `probe-hover-focus.mjs` | 悬停浮标 + 「在地图上定位」落点；**改布局后必跑** |
| `probe-ctrl-row.mjs 337` | 左上控制卡版式：整卡包裹 / 四块左缘对齐 / 单行方向行 / tab 居中 / 徽标紧邻线路号，跑 1440·390·360·320。**改 `.ctrl` 内版式后必跑** |
| `probe-refresh.mjs 337 [PROBE_MOBILE=1]` | 刷新控件体检：结构 / 下拉真实命中（`elementFromPoint`）/ 选档写入 / 请求节奏；移动端会先点底栏「实时车辆」露出胶囊，再验向上展开与存储 |
| `probe-osrm-legs.mjs 337 0` | 逐段垂距明细，调 OSRM 阈值时用 |
| `probe-line-suggest.mjs` | 地图页线路号联想：面板定位/排序/命中总数/白名单（J1、G73 必须"未收录"）。**改 `lineIndex.js` 或搜索区后必跑** |

## 线路库与线路号联想

后端只有「按 lineCode 查单条」的 `/line`，**无线路列表接口**，线路库靠枚举探测生成：`scripts/scan-lines.mjs` → `src/static/lines/lines.json`（`utils/lineIndex.js` 直接 import，构建期进 bundle，联想 0 请求）。**只补强不降级**，别改成整文件覆盖；不想联网时用 `node scripts/scan-lines.mjs --normalize-only --merge`。

- **判据是 `lineName` 有值**，不是站点非空（2/3/5/11/19 路有 lineName 但站点为空，按站点判会漏 14 条）。反向复核用另一方向补站数/起讫站。
- **`lineCode` ≠ 线路号**：后端 lineCode 是内部编码（`1001`=电1、`2001`=J1、`81`=H81）。JSON 的 `no` = 归一后的真实线路号（展示/联想），`code` = lineCode（查询）。别混用，否则 J/H 线会以数字混进库。
- **前缀白名单只有 `电 / BRT / K / D`**，传其它字母报错退出；落盘前剔除 H/J 前缀及测试线路。分批扫描带 `--merge`。
- 已知数据缺口：73 条无站数、10 条无起讫站，UI 兜底显示「站数未知 / 起点未知」，不是 bug。
- `org` 字段由 `scripts/scan-org.mjs` 从 buspedia.top SSR 数据按 `no` 匹配写入（只补强不降级，`--force` 才覆盖），并由 `scan-org-live.mjs` 从在线车辆自编号首位反推补全（CI 每轮累积）。覆盖不全属正常，剩余是小众 D/K 线。
- **联想检索池与全量库分离**：`suggestLines`/`countMatches` 走 `SEARCH_INDEX`（武汉公交全量），`allLines()` 也只回武汉公交。`LineSearch` 命中上抛 `{lineCode, lineName, direction, startStop, endStop}`，宿主 `applyPick` 换线。
- **线路库筛选按公司归并**见上文「其它公交公司」；不要恢复按分公司/号段做一级公司分类。

## 接口协议（三条铁律）

后端 `https://customized.wuhanbus.com/gps-resapi/wechat/bus`，完整文档见根目录 **`武汉公交实时API接口文档.md`**（文件名不含「信息查询」）。

1. 必须 `POST + application/json`，GET 不支持。
2. **`openId` 必须放请求头**；放 query/body 返回 `90001`。值不校验——`config.js` 任意非空字符串即可。
3. `/line` 传 `lineCode`，`/detailPlanTime`、`/detailData` 传 `lineId`（用错报 `3014`）。格式 `{cityCode}-{线路号}-{方向0|1}`，由 `buildLineCode()` 生成。

响应判据 `payload.success === true && payload.msg.code === '20000'`（`api.js` 的 `post()`）。后端怪癖：响应 `direction` 与请求方向**相反**，一律以请求编码 / `stopDetailList` 顺序为准。

- **`/detailData.arrived` 是快照状态、不是事件**（`'1'` 到站 / `'0'` 行驶）。到站 / 离站判定统一走 `src/utils/busArrival.js` 的 `annotateArrival()`：按「线路 + 方向 + 车辆ID」跨轮比较，`0→1` 标 `arrive`、`1→0` 标 `depart`，带 GPS 时间乱序保护；首帧或官方字段缺失时才用 `LineMap` 的 500m 位移阈值兜底。**别把 `arrived==='1'` 直接当成任意中间站到站**——接口文档与代码注释对该字段语义有分歧（中间站停靠 vs 本班次已到终点），但两种解释下 `1→0` 都代表该状态结束，因此跃变是可靠判据。`LineMap` / `LineStops` / `SpeedRank` / 悬浮提示 / 复制文本全部以 `arrivalEvent` 为权威，新增车辆状态展示必须复用同一口径。

## 架构要点

- **页面只有 `login` 和 `map` 两个**（`/pages/login/login`、`/pages/map/map`）。旧 `index`/`line`/`settings` 页已删除，别再引用。`map` 页靠 URL query `view` 切档位：当前 `NAV_KEYS = ['map','db','fav']`（地图 / 线路库 / 收藏），`VIEW_KEYS` 另含 `city`/`stops`/`board`/`simboard` 仅用于旧 URL 兼容（落到地图底座并展开对应的线路内容面板）；全市公交降级为地图内部模式，实时线路 / 极简站牌 / 仿真站牌降级为地图底座上的三张独立浮窗，详见第 5、7 节。`data` 档已移除。改跳转要同步改对端 `onLoad`。
- **请求 base 三段切换**（`api.js`）：H5 dev → `/api` 代理；H5 prod → `APP_CONFIG.apiProxy`（Cloudflare Worker 反代，`deploy/cloudflare-worker.js`，上游 `OPTIONS` 无 CORS 头）；App → 直连。
- **`busId.js`**：`busId = MD5(自编号)`，枚举 0~200000 建反查字典。分片异步（每片 8000 + `setTimeout`）防卡 UI；**就绪前 `decryptBusId()` 返回 null**，页面必须用 `onBusIdReady(cb)` 二次刷新。终止条件必须 `end >= DICT_MAX`，写 `n <= DICT_MAX` 会在 `n == DICT_MAX` 死循环。
- **`geo.js`**：Haversine + 车辆最近站点。⚠️ 接口坐标**已是 GCJ-02**，直接上高德；`wgs84ToGcj02()` 只用于确实持有 WGS-84 的场景，误用整体偏数百米。
- **`asset.js`**：`assetUrl()` 用 `import.meta.env.BASE_URL` 拼前缀，适配 `h5.router.base = /boundless-whbis/`（hash 路由）。marker icon / `<image>` / CSS 背景等不经构建期改写的引用必须走它。
- **本地账号（`auth.js`）**：预置账号制，默认口令 = `genPass(账号)`（确定性 md5 派生，不落地）。用户改密只把 `hashPass(账号,新密码)` 写进 `whbis:pass-override`（`normAccount` 小写主键），仍不存明文。**登录/校验一律走 `verifyPass()`**，别在别处直接比 `genPass`。改密/恢复默认要先验当前密码（`changePassword`/`resetPassword`）。这是「使用门槛」非安全机制。

### 地图双模式与高德 KEY（判据是 `useNativeMap()`）

两套视觉完全不同的渲染：「自绘走向图」（青蓝/玫红双轨 + 白心站点 + 白底站名贴片）与「原生 `<map>`」（高德底图 + 原生 marker/polyline）。**唯一判据 `config.js` 的 `useNativeMap()`**：
- **App 端**：Key 随安装包内置（`manifest.json` 的 `sdkConfigs.maps.amap.key`），`APP_CONFIG.mapKey` 非空 → 原生地图。
- **H5 端**：`APP_CONFIG.mapKey` 留空（现状）→ `useNativeMap()` 恒假 → 一律自绘走向图。
- ⚠ 不要恢复「三档渲染开关」（`map_render_mode` 已删），页面里别自己拼 `hasMapKey()` / `APP_CONFIG.mapKey` 变体。

**用户自填高德 KEY 的用途边界**（2026-11-23）：**不会**把 H5 切成原生地图；只让**自绘走向图**通过 JS API 2.0 的 `AMap.LineSearch` 拉官方公交轨迹替换 OSRM 贴路。设置面板「账号与设置 → 高德地图 KEY」有**两个独立输入框**：`Key（Web端 JS API）` + `安全密钥（JS API 2.0，选填）`，各自显隐眼睛；`settings.js` 的 `getAmapKeyPair()`/`setAmapKeyPair()` 成对读写，存储 `whbis:amap-key` = `key,secret`（兼容旧单框格式）。关键坑：
- **Key 必须是「Web端(JS API)」类型**；Web服务 / REST Key 用在 JS API 会返回 `USERKEY_PLAT_NOMATCH`（infocode 10009）且被 SDK 静默吞掉——`fetchOfficialLines` 的 LineSearch 失败回调要弹明确提示，别静默。JS API 2.0 配了安全密钥时经 `window._AMapSecurityConfig` 传入（用户用英文逗号两框填，UI 已拆开）。
- **换 KEY 必须重新注入 SDK**：`loadAmapJsApi()` 只复用 `window.__whbisAmapKey === 当前 key` 的实例；换 KEY 要清掉旧 `window.AMap` 和 `_AMapSecurityConfig` 再注入，否则新 KEY 被旧实例吞掉、永远不生效。`onAmapKeyChange()` 由设置面板保存后经 `this.$refs.mapC.onAmapKeyChange()` 调用，重置 `amapOfficial` 后按当前线路重规划。
- 官方轨迹由 `routeMatchesStops` 校验（平均偏离 <900m 且远离站点 >1.5km 占比 <25%）才采纳，不吻合就丢弃回退资产/OSRM（防 K524 类同名错线）。这是保护机制，不是 KEY 失效。
- 采集脚本用的 `AMAP_KEY` / `AMAP_SECRET` / `AMAP_WEB_COOKIE` 是**服务端 Web 服务 Key**（环境变量、CI secrets，不入仓库），与上面对话框的 Web端 JS API Key **不是一回事**，别混用。

走向图底座：
- **底图**：`.tile-layer` 用 `<image>` 拼高德标准瓦片（`webrd0{1-4}.is.autonavi.com/appmaptile?...style=8`，免 Key、GCJ-02、256px），`zt=floor(zoom)` + `scale=2^(zoom-zt)` 定位，叠 `.tile-shade` 暗蒙版。`.tile-layer` 需浅底色，否则 z18 下未加载瓦片一大块黑。
- **走向**：静态资产优先（见下），无资产时 `utils/osrm.js` 调 OSRM（WGS-84，需与 GCJ-02 互转）吸附站点序列。
  - 逐段质检用**最大垂距**，不要用「规划距离/直线距离」ratio——站前掉头 ratio 11 只偏 76m 却真实，吸到高架 ratio 17 已跑 3km 外。
  - 四级修复：贴走廊 → 加 1/3、2/3 途经点 → **换端点吸附候选**（`/nearest?number=3`）→ 站间直线。第三级是实测关键：坏段根因是站点被吸到高架层/对向车道；吸附点离站 >60m 不认，用 `distance >= straight*0.8` 剔除「跳过」而非「绕开」。
  - 已实测**无效、不要重试**：`exclude=motorway`、`alternatives=3`、foot/walking profile、FOSSGIS；以及免 Key 拿高德官方轨迹的三条野路子（iframe 嵌入 / 直拉 amap.com 接口 / OSM relation，代码注释有记录）。对应临时探针已删。
- 走向未贴路时画站间直连（细虚线 + `routeAlert`）。**判断截图前先确认吸附完成**（无 alert），别把初屏当结果。
- **线路静态资产优先（A+B 混合）**：`src/static/lines/**`（集团 `jt/bNN.json` 64 桶 + 非集团 `cc/ml/hq` 分片），每条线路双方向含 `base`/清洗后 `stops`/`route`（展平 GCJ-02）/`snapped`/`source`/`algo`。`source`：`'amap'` 高德官方轨迹（A，优）；`'osrm'` 驾车近似（B，兜底）。`utils/lineAsset.js` 懒加载（内存缓存 + Promise 去重，不进 bundle/localStorage），命中即不发 `/line`，`assetSnapped` 为真连 OSRM 也不请求；404 回退原链路。
  - **A（`scripts/scan-routes-amap.mjs`）**：`/v3/bus/linename?extensions=all` 一次返回 `polyline` + `busstops`。Key 仅本地采集（环境变量 `AMAP_KEY`，不入库）。返回即 GCJ-02 直接落盘。按号拉全方向、起讫站名匹配方向，**只写 `source:'amap'` 行**。默认 `--delay 1100`，小样本先 `--only 337,909,273`。
  - **B（`scripts/scan-routes.mjs`）**：**只算非 amap 方向、永不覆盖 amap 行**（哪怕 `--force`）。算法版本 `VERSION` 行内记 `algo`，版本不符重算。只用免 Key OSRM，串行 + `--osrm-delay`，支持断点续跑。
  - **清洗规则 `utils/routeClean.js` 唯一真源**：运行时与两生成器共用（生成器经 `scripts/_loadRouteClean.mjs` 用 data: URL 载入，因无 `type:module`）。规则：过滤 `0/0`/越界、按 `stopNo` 排序、相邻 <5m 去重、剔孤立离群点/折返簇/端点错点/**整段坐标重复**（`dropDuplicateRuns`，修 909 型「两套站名塞两遍→巨大矩形」，只认正序、相隔 ≥5 站、连续 ≥3 点重合，环线逆序不误删）。B 额外 `stripLoops`（保护真环线）+ 收紧 leg 质检（驾车 ≤ 直线*2.2+350，坏段过半退站点连线）。回归 `npm run test:routeclean`。**别放宽规则追「长跳变段数」**——292 路 20.9km 跨区、只有 2 站 D 线属真实/残缺数据，删了误伤。
  - `fitRoute()` 包围盒**包含贴路几何**，否则绕行段被裁掉。

### 全市公交视图（`LineMap.vue`）

- **集成区常驻**：数据中心 `SpeedRank.vue` 默认打开（只有点 ✕ 显式存 0 才隐藏），自编号查车是它的第 3 档；**只在全市模式 (`cityOn`) 渲染**，见第 5 节。开关、折叠、输入、档位、尺寸、位置全 localStorage，二次进入/重载恢复到上次状态。
- **仍可拖动 / 缩放**：`utils/panelPos.js` 的 `bindFloatDrag(handle, panel, onDrag)` 只绑标题栏 grip（`.rk-grip`，`fd-nodrag` 排除按钮），`clampPanelPos()` 夹进视口；位置由外层 `.city-data-dock` 的 `rankDockStyle` 承担，键 `whbis:panel-pos:v1:city-data-dock`（旧键 `rank-card` 已弃用，那是浮窗时代的坐标）。高度缩放走 `utils/panelResize.js` 的 `createResizable`（键 `rank-card`，`axis:'y'`），`SpeedRank._setupResize()` 挂载、卸载 `destroy()`。
- **车速榜两种模式**：`单车榜`（全局快照按车速降序）/ `线路榜`（输入线路号 → `fetchLineVehicles()` 只请求该线路各方向 `/detailData`，1~2 个请求，**不触发全网 1500+ 扫描**，列出该线路在运车辆按车速降序）。模式/档位/线路号持久化（`whbis:rank-mode`/`rank-limit`/`rank-line-no`）。
  - **线路号精确归一**：输入 `337`/`337路`/code 内嵌号只匹配 337，**不误命 D337/K337**（早期用「末尾连续数字」匹配会误命，已改精确比对）；`cityBus.js` 的 `fetchLineVehicles()` 与 `speedRank.js` 的 `rankByLine()` 两侧的匹配口径必须一致。
  - **请求失败 ≠ 没车**：`fetchLineVehicles()` 返回 `failed` 计数；`onLineInput()` 若「全部方向失败且一辆车都没拿到」判定请求失败——**保留上次成功结果**、弹「单线查询失败，保留上次结果，请重试」，绝不把好数据替换成「无在运车辆」。只有请求真成功返回 0 辆才显示无车；首次就没成功过则回退全市快照过滤。上游超时/断连偶发，这个护栏防误判。
  - 输入中只记本机 + 让旧结果失效（`onLineTyping`），**不逐字发请求**；点「查询」或回车才发。标题显示「单线查询」时刻（`lineStampText`），非全市快照时刻。
- **查无此线**：`stopsLoaded` 标记区分「仍在加载」「已加载完但无数据」「未输入」。不存在的线路显示「未查询到『线路号』路的线路走向，请检查线路号」，**不要永久卡在「正在加载线路走向…」**。切线路时 `applyHostLine()`/`loadByLine()` 重置标记，`loadAllStops()` 结束时置 true。
- **卡顿优化**：拖拽/滚轮/双指的高频重绘经 `scheduleRender()` 用 `requestAnimationFrame` 合并（每帧最多一次全量投影）；`renderCityNet()` 上万点 SVG 拼接用 `Math.round(v*10)/10` 替代 `toFixed(1)`；卸载取消待执行帧。别改回逐事件同步 `renderSchematic()`。
- **查车档布局**：`.rank-org` 给插槽内容 56vh 可视高度，结果列表 `.os-list` 内部滚动；不再有 `stacked` / `.with-rank` 两窗上下错开。
- 全市车辆快照 90 秒新鲜期（`whbis:city-snapshot:v1`），一轮扫描 1500+ 请求、并发 8；无全市后端接口，只能枚举线路库逐方向 `/detailData`。线网底图是静态资产（`network.json` + `network-foreign.json`），不占 API 配额。

### 方向配色（全站唯一真源 `src/components/LineMap.vue` 的 `DIR_STYLE`）

上行青蓝 `#06B6D4`/`#22D3EE`，下行玫红 `#F43F5E`/`#FB7185`（色盲友好）；环线紫罗兰。⚠️ `DIR_STYLE` 在 `LineMap.vue`（不是已删除的 `map.vue`/`line.vue`），别再找错文件。
- 上下行同屏**必须分轨**：SVG 投影各偏 3.5px，原生 `offsetPolyline()` 各偏 14m。
- 原生折线层序：白色外描边（9）→ 方向色主线（5）；**下行不加虚线**（与青蓝主线打架）。
- 原生视野由 `fitNativeView()` 自适应：`fitRoute()` 只算自绘 `cam`，不写 `mapScale`/`mapCenter` 会让原生 `<map>` 永远停在 scale 13（「走向不好看」头号原因）。scale 按包围盒反算并同步 `_view`。
- 站点图标四张（`stop-dot-{0,1}.png` 11→13px 白心环、`stop-end-{0,1}.png` 19px 实心）由 `scripts/make-stop-dot.ps1` 生成；车辆图标 `scripts/make-bus-icons.ps1` 生成 `bus-live-{0,1}.png`。站名用 `label`（白底贴片 + `labelText`），显式 `borderColor` 透明否则 uni-h5 描一圈边。车辆圆点提亮一档（`#67E8F9`/`#FDA4AF`）+ 白描边。`.ttag` 地铁标签用紫色避开上行青蓝。

### 地图页的 uni-h5 陷阱（踩过且无人报错）

- **`markertap` 参数在 `e.detail` 里**：`normalizeCustomEvent()` 只给 `{type,timeStamp,target,currentTarget,detail}`，没有扁平 `markerId`；`e.markerId` 恒 undefined→「点车没反应」。`regionchange` 同理。
- **marker 绝不能传 `title`**：uni-h5 用 `title` 建隐藏 callout，click 监听又 `callout.visible = !visible`→每点一次冒白框。站名用 `label`；不挂 `callout`。
- 折线 `color` 只吃十六进制（`hexToRgba` 不认 `rgba()`），callout `bgColor` 反过来只认 `rgba()`。H5 的 `arrowLine` 是空属性（仅 App/小程序生效）。

### 地图页交互

- **车辆详情是可拖动浮窗**（`.bus-sheet`，非底部弹层）：无遮罩、标题栏拖动、`📌` 固定、`✕` 关闭。`sheetPos` px 绝对坐标，`clampSheet()` 夹视口，`window.resize` 重夹；鼠标拖用原生监听（`.sheet-head` mousedown，move/up 挂 `document`），`cleanup()` 解绑；拖动结束 120ms 内 `_suppressSheetClick` 屏蔽按钮误触。
- **悬停自编号**：marker 无 hover 事件，自做命中——`mousemove` 挂容器，`_projectTo()` 按 Web Mercator 投像素，<18px 命中；原生用 `_view`、自绘用 `cam/projCenter`，两边都要实现。
- **`focusBus()` 真定位**：原生同时写 `mapCenter`/`mapScale`/`_view`，否则下一轮 silent 刷新拽回。定位点不能死写屏幕中心（浮窗盖住），`freeSpot()` 跳过与 `.bus-sheet`/`.ctrl`/`.panel` 相交位置再反算中心。
- **自动刷新**（0/15/20/30 秒，`whbis:map-refresh-sec`）：`restartAutoRefresh()` 建定时器，`onShow` 拉起、`onHide`+`onUnload` 停；只在 `onLoad` 建会叠多个。silent 刷新（`loadLive(true)`）不关浮窗、不改中心。刷新 `mapKey++` 重建 `<map>` 前用 `_view` 还原视野。
- **左上控制卡「整卡包裹」**：`.ctrl` 本身就是玻璃卡（`padding:12rpx`+`border-radius:26rpx`+背景/描边/阴影），内部搜索行→`.ctrl-div`→主操作行→方向行→视图工具行。视图工具栏在最底部、方向行下方；**子块不要再自带背景/描边/阴影**（否则退回碎片感）；卡片内不放操作说明文字（已按用户要求删，别加回）。`.ctrl-dir` 单行 `nowrap`，线路号 `margin-left:auto` 靠右、徽标紧随（`.ctrl-org` 可压缩出省略号）。「切换方向」`cycleDirView` 是 `.dir-swap` 小方键紧贴三个 tab 右侧，着色 `'d'+dirFilter`。改版式后跑 `probe-ctrl-row.mjs`。
- 站名标签：窄屏（canvas <600px）按 `stride` 抽稀到约 10 个、zoom 门槛 10.5，首末站恒显示、碰撞上下微移。

### 面板自由缩放（`utils/panelResize.js`，仅 H5/桌面）

所有浮层可拖改宽/高并记忆，双击手柄复位。纯 DOM 辅助 `createResizable(el, opts)`（不依赖 Vue 响应式）：挂 `.rs-grip` 手柄（`edge: right|left|bottom|corner`），Pointer Events 写 `el.style`，松手落库。

### 双击营运公司徽标 → 线路库定位（2026-12-04）
- `LineMap.vue` / `LinePlan.vue` 的 `.org-tag` 绑定 `@dblclick="goCompany(badge)"`，非集团线路徽标 `foreign=true` 走 `org` 键，集团下属走 `{org:'JT', jtOrg:'三公司'}`。
- `LineDb.vue` 新增 `companyFilter` prop（`{org, jtOrg}`），带 `immediate` watcher 消费后立即由宿主清空 `pendingCompanyFilter`；`org()` watcher 内通过 `_locateJt` 标记放行双击定位时紧跟着设置的 `jtOrg`，防止被异步重置冲掉。
- `map.vue` 的 `onGoCompany(f)`：设 `pendingCompanyFilter` 后 `view='db'`（无线路时先切地图再提示，避免线路库 FloatWin 不挂载）；线路库 FloatWin 的 `LineDb` 挂载时 `immediate` watcher 一次性消费 prop。
- **修复**（同 commit）：`LineDb.vue` 原有 props 后和 computed 后各一个 `watch: {` 块，JS 重复键后者覆盖前者，导致 `companyFilter` watcher 从未注册；已合并为唯一 watch 块。
- 接线：`.ctrl`（`key:'ctrl'`，右边手柄只改宽、高度固定）、`.side-col`（`key:'side'`，左手柄只改宽）、`.panel`/`.plan-side`（`maxHeight`）在 `LineMap.setupPanelResize()` 挂；`FloatWin` 靠 `resize-key` prop（stops/db/account）自身 `mounted` 挂，默认 `resize-axis='x'`（只改宽）。
- `.ctrl`/`.side-col` 缩放后必须回调 `measureUi()`，否则 `fitRect()` 不避让。`setupPanelResize()` 用 `el.__rs` 幂等，在 `measureUi` 末尾补挂（覆盖 `v-if` 重建），销毁函数进 `this._resizers`，`cleanup()` 里 `destroy`。
- 键 `whbis:panel-size:v1:<key>` 存 `{w,h}`；`FloatWin` 记忆值经 `rsW/rsH` 回流 `winStyle`，否则位置重渲染会用 `widthPx` 刷回。
- 手柄用 JS 内联样式（DOM 新建节点拿不到 scoped `data-v-*`）。仅 H5（App 无 `document` 直接 noop）；窄屏（≤720px）不接管，用面板自带响应式塌缩。

## 写探针的坑（`scripts/probe-*.mjs` / 临时 `probe-*.tmp.mjs`）

CDP 驱动 Edge headless 真实浏览器实测，`node scripts/probe-xxx.mjs` 直跑，**先 `npm run dev:h5`**。
- **一律不写文件**（截图/日志都算）：vite file watcher 会 watch 整个项目，探针写 `.log` 抛 `EBUSY` 并**直接杀掉 dev server**（表现为刚还 200、下一秒连不上）。要断言用 `Runtime.evaluate` 取量测值打控制台。
- **页面 readiness 用轮询**别固定 `sleep`（vite 按需编译，首次进页慢）。写 `waitFor(expr)` 直到 `!!window.uni && 目标元素` 成立。
- **同一 hash 路由内 `Page.navigate` 不重建页面**（`useMap`/`onLoad` 不重跑）。换存储/换模式必须 `about:blank` → 目标页，或 `location.reload()`。
- 页面实例沿 `__vueParentComponent` / `__vue_app__._instance.subTree` 找；**Vue reactive proxy 不能 by value 序列化**（直接 return 得 `{}`），逐字段取。
- **uni H5 存储值被包过**：`localStorage` 里是 `{"type":"number","data":15}`；`getStorageSync` 键不存在返回**空字符串**，`Number('')===0` 会把「没设过」误判成 0（而 0 是合法值）——业务代码先排除空值再比白名单。
- Edge 启动参数参考 `scripts/probe-ctrl-row.mjs`（`--headless=new --remote-debugging-port=<PORT> --user-data-dir=%TEMP%/edge-xxx-prof`）；CDP 连接后 `Page.enable`/`Runtime.enable`/`Network.enable`。登录态用 `seedLogin({send, BASE, sleep})`（`probe-auth.mjs`）。
- 验证 KEY / 网络类功能时，`Network.requestWillBeSent` + `Network.getResponseBody` 抓真实请求/响应；模拟失败用 `Network.emulateNetworkConditions({offline:true,...})`。**别把请求里的真实 KEY / 密钥 / Cookie 打进日志或仓库**。

## uni-app H5 渲染坑

- 横向滚动容器内内容行会被默认 `display:flex` 压到容器宽，**内容裁切而非滚动**：`.route-strip` 内层 `.strip-inner` 用 `display:inline-flex + min-width:100%` 做 shrink-to-fit，改线路带布局别删这两行。
- H5 的 rpx 在宽屏（>960px）按 **375 基准**换算（1rpx = 0.5px），不是窗口宽/750。桌面面板约 280px，别拿桌面宽反推 rpx。
- 右侧车辆面板约 280px：`.panel-tools` 独占一行；`.refresh-menu` 在 ≤720px 须 `top:auto; bottom:calc(100% + 14rpx)` 向上展开，否则被视口底边裁掉。
- 深色主题，全局背景/导航 `#0b1020`（`pages.json`），卡片毛玻璃 + 靛蓝/青渐变。各页 `<style>` 各自定义，无统一样式文件。⚠ `#06b6d4` 已被征用为上行色，别当普通信息色。
- **无属性的 `<template>` 标签在 H5 编译为 HTML `<template>` 元素（`display:none`）**：会把其内所有子元素的 `getBoundingClientRect()` 压成 0×0，导致底图瓦片层、走向 SVG、标签层全部不可见。模板里不要用无属性的 `<template>` 包裹内容；需要条件分组时用 `<template v-if>` / `<template v-else>`（有指令时 uni-app 编译为 fragment，不产生 DOM 节点）。

## 其他约定

- 详情页 / 实时线路视图刷新控件与地图页同款（`↻ | 间隔 ▾`），默认 15 秒，持久化 `whbis:line-refresh-sec`，与地图页 `whbis:map-refresh-sec` **各自独立**。定时器 `restartAutoRefresh()` 重建、`onShow` 起/onHide+onUnload 停，切自动立刻补拉一次。
- 营运公司徽标由在线车辆 orgId 首位推断（1→一公司），实时线路优先用时刻表 `orgBusId` 明文，缺失才回退实时车辆（MD5 还原）。`.dir-cur` 必须 `flex:0 1 auto + min-width:0`（`.dc-no` 配 `overflow:hidden; text-overflow:ellipsis`），否则长线路名把徽标顶出定宽控制卡。
- 方向徽标文字写全「上行 / 下行」，别缩成「上 / 下」。
- 中文源文件 UTF-8；PowerShell `Get-Content`/`Select-String` 输出控制台会乱码，读文件用编辑器工具，别把乱码当文件损坏。
- `README.md` 已与实际同步；若仍有出入，**以代码为准**，但要按「交付约定」把 README 补上。

## 采集 / CI 补充（2026-11-23）

- **Actions 站点来源日志**：`scripts/auto-collect.mjs` 每轮采集收尾调用 `writeStationSourceReport()`，逐条、分组、对齐打印全部线路：营运公司 / 线路号 / 「正在使用高德地图站点数据信息」或「无高德站点数据，正在使用 OSRM 兜底」/ 信息存储文件名；抬头强调「每次执行 Actions 都重新获取全部线路站点信息」。站点粒度按方向判定（`dirs[k].source`），任一方向 `source='osrm'` 即兜底。同时导出 `reports/osrm-lines.json`（`rule` 字段写判据、`total` + `lines[]`），随 `reports` 提交。排查走向偏差先查日志与清单。
- **646 路修复经验**：曾多次返修，根因是静态资产只有 24/25 站、丢了「官堤路公交场站」；用 `AMAP_KEY` 走 `inputtips → lineid` 重采到 36/35 站。**修线路走向先看资产站数/首末站与 polyline 端点是否吻合**，别只调 OSRM 参数。
- **高德全量重拉**：`auto-collect.mjs` 每轮用 `scan-routes-amap.mjs --force` 对全部线路、全部方向重新拉取高德官方轨迹与站点数据（跳过进度台账，确保站点信息与上游一致）；`--backfill-stops` 补齐「source 已是 amap 但站点还是集团 MD5 站号」的半成品（不限量，一轮扫完）。采集器都「只补强不降级」，CI 每 12 小时累积。高德免 Key 采集新增 `--batch-size 3` 限流：每 3 条线后暂停 3×DELAY，避免 QPS 过密导致 `/line` 返回「未找到」。


## ★ 悬浮面板 UI 风格规范（2026-11-27 起，用户明确喜欢，所有面板统一遵守）

基准实现：`LineMap.vue` 的车辆详情窗 `.bus-sheet`；通用悬浮窗 `FloatWin.vue`、站点换乘窗 `.stop-sheet` 已对齐。新增 / 改造面板一律照此执行：

1. **深色玻璃底**：`rgba(11,16,32,0.86~0.94)` + 2rpx `rgba(255,255,255,0.16)` 描边 + 32rpx 圆角 + 大投影与顶部 inset 高光。`FloatWin` 根节点禁止 `transform/filter/backdrop-filter`（会成为内部 fixed 弹层的包含块）。
2. **顶部发光条**：`::before` 4rpx 渐变条（两端渐隐），颜色表达方向：上行青蓝 `#22d3ee`、下行玫红 `#fb7185`、环线紫 `#a78bfa`；无方向的面板用主题强调色 `--ac-rgb`。
3. **标题栏**：⣿ 拖动手柄（弱化白）+ 34~36rpx 800 字重白色标题 + 胶囊徽标（方向 / 营运公司）；右侧 📌 固定、✕ 关闭为 **56rpx 圆形纯图标按钮**，固定态描边变强调色。整条标题栏可拖动，不加遮罩。
4. **分区**：区块之间用 1rpx `rgba(255,255,255,0.06)` 细线分隔，不用卡片套卡片；信息采用「标签上（19rpx、40% 白）/ 值下（大号白色粗体、等宽数字）」。
5. **起讫走向**：`● 起站 → 终站 ●` 紧挨连成一句（起点绿 `#22c55e`、终点琥珀 `#f59e0b`，箭头取方向色），**禁止**中间用虚线 / 留白把首末站拉开；长站名各自截断 + title 显示全名。
6. **主视觉数字**：关键数值（车速、状态）大字 + 语义色（车速分档色 / 运行状态色），配呼吸灯或分档刻度。
7. **当前项高亮**：琥珀渐变 `#fde68a → #f59e0b`；可点卡片 hover 时描边与底色取强调色，按下 `scale(0.97~0.985)`。
8. **主按钮**：全宽胶囊，`linear-gradient(135deg, var(--ac), var(--ac-2))`，Emoji + 文字。
9. **已覆盖面板**：车辆详情、站点换乘、FloatWin 系（线路库 / 收藏夹 / 站点列表）、实时车辆 `.panel`、发车时刻 `.plan-side`、左上控制卡 `.ctrl`、线路搜索 `LineSearch .mod`、线路库头卡 `LineDb .db-mod`、车速榜 `SpeedRank .rank-card`、自编号查车 `.org-search`、线路详情弹层 `LineDb .db-pop`、数据面板 `DataPanel`（内部控件）。输入框 / 分段 / 查询按钮用胶囊圆角，聚焦时强调色描边 + 4rpx 光晕。
10. **顶部控制卡**：页签轨道 + 账号胶囊（圆形头像底）同一行；「查询」键嵌在搜索胶囊右端内部（不单独成块），有输入时显示 ✕ 清空。
11. **按钮一律「Emoji + 文字」**（如 📍 定位、🔍 查询、💾 保存、🧹 清空、🚪 注销）；纯图标按钮仅限标题栏 📌 / ✕ 与折叠 ▾、行尾 › 导航箭头。**右上角已有 ✕ 时底部不再放「关闭」按钮**，避免冗余。
12. **线路编号徽标**：线路库列表 `.db-no` 与详情 `.db-pop-no` 已用主题色渐变 `var(--ac)→var(--ac-2)`；其余面板（车速榜、站点列表、收藏夹、发车时刻、实时线路等）的线路号徽标待统一，新代码一律用主题色，不写死固定颜色。
13. 只有黑色皮肤；同时满足 PC 与移动端（窄屏自动换行 / 截断，不溢出）。
14. 每次处理实现完毕功能之后，自动清理生成的临时文件（图片/文本/脚本等）。