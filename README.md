<div align="center">

<img src="src/static/img/brand/logo.png" alt="WuhanBus" width="112" />

# 武汉公交信息实时查询（WuhanBus）

面向武汉市民的跨平台实时公交信息查询应用

![Vue](https://img.shields.io/badge/Vue-3.x-42b883?logo=vuedotjs&logoColor=white)
![uni-app](https://img.shields.io/badge/uni--app-3.x-2B9939)
![Vite](https://img.shields.io/badge/Vite-5.x-646CFF?logo=vite&logoColor=white)
![Kotlin](https://img.shields.io/badge/Kotlin-Compose-7F52FF?logo=kotlin&logoColor=white)
![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?logo=vercel&logoColor=white)

**在线体验**：<https://boundless-whbis.vercel.app/>　|　**代码仓库**：[BOUNDLESS-558/boundless-whbis](https://github.com/BOUNDLESS-558/boundless-whbis)

</div>

---

## 目录

- [项目简介](#项目简介)
- [功能特性](#功能特性)
- [技术栈](#技术栈)
- [系统架构](#系统架构)
- [快速开始](#快速开始)
- [测试与质量保障](#测试与质量保障)
- [项目结构](#项目结构)
- [核心设计](#核心设计)
- [数据采集与 CI](#数据采集与-ci)
- [部署](#部署)
- [环境变量与密钥](#环境变量与密钥)
- [开发规范](#开发规范)
- [文档](#文档)
- [更新日志](#更新日志)
- [声明](#声明)

## 项目简介

WuhanBus 是一款面向武汉市民的跨平台公交信息查询应用。项目聚合武汉公交集团及多家区域营运主体的线路、站点、走向与实时车辆数据，提供线路检索、站点查询、实时车辆追踪、走向图绘制、发车时刻查询、全市线网与营运数据面板等一站式服务。

项目由 Web（H5）与原生 Android 客户端两部分组成，并配套完整的数据采集、存储、调度与自动发布流水线：

- **H5**：基于 uni-app + Vue 3 + Vite 5，适配 PC 与移动端；
- **原生 Android**：基于 Kotlin + Jetpack Compose，位于 `android-app/`；
- **服务端**：Vercel Serverless Functions + Neon PostgreSQL，配合 Cloudflare Worker 进行反向代理与定时编排；
- **数据采集**：GitHub Actions 定时采集高德地图、武汉公交实时接口、buspedia 与掌上公交数据。

覆盖的营运主体包括：公交集团（JT）、蔡城公交（CC，C 线）、木兰公交（ML，P 线）、汉奇公交（HQ）、新洲公交（XZ，Z 线）、协力公交（XL，P 线）、尧康公交（YK，4308）、江夏公交（JC，J2xx/J3xx）、盛世通公交（SS）。

## 功能特性

| 模块 | 说明 |
| --- | --- |
| 实时地图 | 自绘双轨走向图（上行青蓝 / 下行玫红 / 环线紫罗兰，色盲友好）+ 实时车辆定位 + 悬停提示 + 车辆详情浮窗（遥测主带、调配记录）；原生高德地图在 App 端配置 Key 后启用 |
| 全市线网 | 与实时地图共用同一画布（`mapMode` 双档切换）；数据来自服务端每 30 分钟刷新的全市车辆快照，不占用客户端 API 配额；内嵌营运数据中心 |
| 线路库与搜索 | 全量线路检索与联想、营运主体归并筛选、分页与详情弹层；双击公司徽标可反向定位筛选 |
| 实时线路面板 | 站点序列、在线车辆、营运信息、完整 / 竖版双布局切换，支持走向图导出（SVG / PNG） |
| 发车时刻 | 计划发车时间按方向分组展示，支持方向过滤与结果悬停提示；提供未开班 / 已收班状态提示 |
| 数据中心 | 车速榜（单车榜 / 线路榜）、营运明细（超速 / 调配记录）、月度归档、自编号查车；支持文本 / Excel / 图片三种导出 |
| 收藏夹 | 最多收藏 10 条线路，本机持久化 |
| 多数据源 | 高德地图（默认）与掌上公交实时数据源切换，自适应解析与归一化 |
| 账号与设置 | 本地账号 + 云端账号；刷新间隔、导出方式、主题色、界面字体等设置 |
| 跨端体验 | PC 浮窗与移动端 APP 化底部导航；原生 Android 客户端按公司分片按需加载线路资产 |

## 技术栈

| 层级 | 技术 |
| --- | --- |
| Web / H5 | uni-app 3、Vue 3、Vite 5、Canvas 2D / SVG |
| 原生 Android | Kotlin、Jetpack Compose、Material 3、Navigation Compose、Retrofit、Koin、DataStore |
| Serverless | Vercel Functions（TypeScript）、Neon PostgreSQL |
| 边缘计算与调度 | Cloudflare Workers（反向代理 + Cron 编排） |
| 自动化 | GitHub Actions（线路采集、全市快照、营运档案、月度归档） |
| 外部数据源 | 武汉公交实时接口、高德地图（网页 SSR / Web 服务 / 标准瓦片）、OSRM、buspedia、掌上公交 |

## 系统架构

```mermaid
flowchart LR
    subgraph Clients["客户端"]
        H5["H5 / Web<br/>uni-app + Vue 3"]
        Android["原生 Android<br/>Kotlin + Compose"]
    end

    subgraph Vercel["Vercel"]
        Web["静态站点<br/>dist/build/h5"]
        Functions["Serverless Functions<br/>/api/auth · /api/vehicle-ops"]
        Rewrite["同域转发<br/>/bus-api/*"]
    end

    Upstream[("武汉公交实时接口")]
    CFProxy["Cloudflare Worker<br/>备用 API 反代"]
    Neon[("Neon PostgreSQL")]

    H5 --> Web
    H5 --> Functions
    H5 --> Rewrite
    H5 -.-> CFProxy
    Android --> Upstream
    Rewrite --> Upstream
    CFProxy --> Upstream
    Functions --> Neon

    subgraph CI["数据管道"]
        Cron["Cloudflare Worker Cron<br/>5 min / 30 min"]
        GHA["GitHub Actions"]
        Scanner["采集脚本<br/>scripts/scan/*"]
    end

    Cron -->|workflow_dispatch| GHA
    GHA --> Scanner
    Scanner --> Upstream
    Scanner -->|写入快照 / 营运档案| Functions
    Scanner -->|提交数据资产| Repo[("GitHub main")]
    Repo -->|自动构建| Vercel
```

## 快速开始

### 环境要求

- Node.js 20 及以上
- npm（仓库以 `package-lock.json` 为准）
- 构建原生 Android 客户端需要 JDK 17 与 Android SDK 34

### 本地开发

```bash
npm install
npm run dev:h5
```

访问 <http://localhost:3337/boundless-whbis/>。开发端口默认 **3337**，可通过 Vite 参数覆盖。

开发服务器已在 `vite.config.js` 中配置以下代理：

| 前缀 | 目标 | 用途 |
| --- | --- | --- |
| `/api` | 武汉公交上游接口 | 规避浏览器跨域限制 |
| `/palm-api` | 掌上公交接口 | 补齐微信小程序 Referer 与 UA |
| `/api/vehicle-ops` | 线上 Vercel 同名接口 | 本地全市快照只读 |
| `/static` | 线上静态资源 | 本地复用线上资产 |

### 构建

```bash
npm run build:h5          # → dist/build/h5
npm run build:app:assets  # 从 src/static/ 同步 Android 数据资产（生成物不入库）
npm run build:app:gradle  # 原生 Android Gradle 构建（assembleDebug）
npm run build:app         # 资产同步 + 原生构建（推荐）
npm run build:app:hbx     # uni-app HBuilderX 云打包（→ dist/build/app）
```

H5 生产部署由 Vercel 在 `main` 推送后自动完成，本地构建仅用于验证产物。

### 原生 Android 客户端

Android 数据资产以 `src/static/` 为唯一来源，通过脚本同步生成（不再手工拷贝）：

```bash
npm run build:app:assets    # src/static → android-app/app/src/main/assets/
npm run build:app:gradle    # 原生 Gradle 构建（Windows: gradlew.bat assembleDebug）
npm run build:app           # 资产同步 + 原生构建
```

APK 输出位于 `android-app/app/build/outputs/apk/debug/`。应用包名为 `com.boundless.whbis.app`，最低支持 Android 8.0（API 26），目标 API 34。线路资产位于 `android-app/app/src/main/assets/lines/`，按公司分片动态加载。资产目录为生成物，已在 `.gitignore` 中排除，请勿手工修改。

## 测试与质量保障

| 命令 | 说明 |
| --- | --- |
| `npm run test:md5` | MD5 单测（RFC 1321 向量 + 实测） |
| `npm run test:busid` | 车辆编号还原回归（全量字典约 400ms，30s 超时） |
| `npm run test:routeclean` | 站点序列清洗回归（离线读取 `network.json`，不发请求、不写文件） |
| `npm run test:ops` | 营运信息写库回归 |

> 修改 `md5.ts` / `busId.ts` 后必须运行前两项；修改走向清洗规则后必须运行 `test:routeclean`。
> 请勿为 `package.json` 添加 `"type": "module"`，否则会破坏 uni-app 工具链。

### 页面回归探针（CDP）

先启动 `npm run dev:h5`。部分探针内置默认地址 `http://localhost:3337/boundless-whbis/`，可通过 `PROBE_BASE` 环境变量覆盖；地址必须带子路径（`manifest.json` 的 `h5.router.base`），写成 `/` 会 404。

| 脚本 | 作用 |
| --- | --- |
| `scripts/probes/probe-label-overlap.mjs "<url>" 30 [--mobile]` | 检查站名 / 车号 / 圆点两两重叠 |
| `scripts/probes/probe-line-colors.mjs 337` | 校验实时线路视图的方向配色 |
| `scripts/probes/probe-hover-focus.mjs` | 校验悬停浮标与「在地图上定位」落点；修改布局后必跑 |
| `scripts/probes/probe-ctrl-row.mjs 337` | 校验左上控制卡版式（1440 / 390 / 360 / 320）；修改 `.ctrl` 内版式后必跑 |
| `scripts/probes/probe-refresh.mjs 337 [PROBE_MOBILE=1]` | 校验刷新控件结构、下拉命中与请求节奏 |
| `scripts/probes/probe-line-suggest.mjs` | 校验地图页线路号联想、排序、白名单；修改 `lineIndex.ts` 或搜索区后必跑 |

探针不产出任何文件；临时排查脚本命名为 `scripts/probes/probe-*.tmp.mjs` 并在用后删除。切勿在探针输出或仓库中写入密钥、Cookie 或 token。

## 项目结构

```text
boundless-whbis/
├── src/                          # H5 前端（uni-app + Vue 3）
│   ├── pages/                    # login / map 两个页面
│   ├── components/               # LineMap、LineStops、LinePlan、SpeedRank 等 13 个组件
│   ├── utils/                    # 26 个 .ts 工具模块
│   └── static/                   # 线路分片、线网、编号字典、月度归档、图片资源
├── android-app/                  # 原生 Android 客户端（Kotlin + Jetpack Compose）
│   └── app/src/main/assets/      # 生成物：由 npm run build:app:assets 从 src/static 同步
├── api/                          # Vercel Serverless Functions（auth / vehicle-ops）+ init.sql
├── deploy/                       # Cloudflare Worker（反代 + Cron 编排）配置
├── scripts/
│   ├── auto-collect.mjs          # CI 采集编排器
│   ├── scan/                     # 线路 / 站点 / 走向 / 快照 / 营运档案采集器
│   ├── build/                    # 资产构建（manifest、线网底图、Android 资产同步）
│   ├── validate/                 # 几何校验与交叉验证
│   ├── test/                     # 单元测试
│   ├── probes/                   # 页面回归探针（CDP）
│   ├── tools/                    # 运维与一次性工具
│   └── lib/                      # 脚本共享模块
├── .github/workflows/            # 定时采集、快照、营运档案与月度归档工作流
├── docs/                         # 接口文档、TODO、Cloudflare 调度文档、运营分析报告
├── reports/                      # 采集来源报告
├── AGENTS.md                     # 开发规约与符号级代码地图
├── vercel.json                   # Vercel 构建配置与 API 重写
└── README.md
```

## 核心设计

### 页面与视图

- 应用只有 `login` 与 `map` 两个页面（`/pages/login/login`、`/pages/map/map`）。
- `map` 页通过 URL 查询参数 `view` 切换视图：`NAV_KEYS = ['map', 'db', 'fav']` 对应地图 / 线路库 / 收藏三个顶部分段；`VIEW_KEYS` 另含 `city / stops / board`，仅用于旧 URL 兼容。
- 实时地图与全市线网合并为同一视图，以 `mapMode: 'line' | 'city'`（存储键 `whbis:map-mode`）作为唯一判据；`?view=city` 等价映射到全市模式，`?view=map` 强制线路模式。

### 上游接口协议

后端基址：`https://customized.wuhanbus.com/gps-resapi/wechat/bus`，完整字段与示例见 [`docs/武汉公交实时API接口文档.md`](docs/武汉公交实时API接口文档.md)。

1. 必须使用 `POST + application/json`，不支持 GET。
2. `openId` 必须放在请求头；放在 query 或 body 会返回 `90001`。服务端不校验其值，`src/config.js` 中任意非空字符串即可。
3. `/line` 传 `lineCode`，`/detailPlanTime`、`/detailData` 传 `lineId`（用错会报 `3014`）。格式为 `{cityCode}-{线路号}-{方向 0|1}`，由 `buildLineCode()` 生成。

响应成功判据为 `payload.success === true && payload.msg.code === '20000'`（见 `api.ts` 的 `post()`）。后端存在一个怪癖：响应中的 `direction` 与请求方向相反，一律以请求编码与 `stopDetailList` 顺序为准。

请求基址按环境分三段切换：

- **H5 开发**：`/api` 代理；
- **H5 生产**：主线路 `/bus-api`（Vercel 同域转发），失败、429 或 5xx 时自动切换备用线路 Cloudflare Worker（`deploy/cloudflare-worker.js`）；
- **App**：直连上游。

### 到站 / 离站判定

`/detailData.arrived` 是快照状态（`'1'` 在站、`'0'` 行驶）而非事件。项目统一通过 `src/utils/busArrival.ts` 的 `annotateArrival()`，按「线路 + 方向 + 车辆 ID」跨轮比较：`0→1` 记为 `arrive`，`1→0` 记为 `depart`，并包含 GPS 时间乱序保护。`LineMap`、`LineStops`、`SpeedRank`、悬浮提示与复制文本均以 `arrivalEvent` 为权威。

### 地图与走向图

- **渲染模式**：以 `useNativeMap()` 为判据。App 端内置高德 Key（`manifest.json` 的 `sdkConfigs.maps.amap.key`）时使用原生地图；H5 端 Key 留空，统一自绘走向图。
- **底图**：`.tile-layer` 使用 `<image>` 拼接高德标准瓦片（免 Key、GCJ-02、256px），叠加 `.tile-shade` 暗色蒙版。
- **走向**：优先使用静态资产（`src/static/lines/**`，由 `lineAsset.ts` 懒加载，不进入首屏 bundle）；无资产时由 `osrm.ts` 调用 OSRM 将站点序列吸附到道路（WGS-84 与 GCJ-02 互转）。接口坐标已是 GCJ-02，`wgs84ToGcj02()` 仅用于确实持有 WGS-84 坐标的场景。
- **清洗规则**：`routeClean.ts` 是运行时与生成器共用的唯一真源，对应回归命令 `npm run test:routeclean`。
- **未贴路兜底**：站点间绘制直连细虚线并附带 `routeAlert` 提示。
- **方向配色**：`DIR_STYLE` 为全站唯一真源——上行青蓝 `#06B6D4` / `#22D3EE`，下行玫红 `#F43F5E` / `#FB7185`，环线紫罗兰；上下行同屏时分轨绘制（SVG 各偏 3.5px，原生折线各偏 14m）。`#06b6d4` 已被征用为上行色，不可用作普通信息色。
- **高德 JS API Key 的用途边界**：不会把 H5 切换为原生地图。若本机曾保存 Key（`whbis:amap-key`），自绘走向图会尝试通过 JS API 2.0 的 `AMap.LineSearch` 拉取官方公交轨迹替换 OSRM 贴路；官方轨迹需通过 `routeMatchesStops()` 校验（平均偏离 < 900m 且远离站点 > 1.5km 的占比 < 25%）才会采纳，否则回退静态资产 / OSRM。

### 多营运主体与数据源

- 营运主体字典在 `src/utils/companies.ts`：包含缩写、名称、Logo、配色、号段正则与分片名，`companyOf()` 永不返回 null。
- 非集团线路由高德采集（`scripts/scan/scan-foreign.mjs`）。高德只提供静态站点 / polyline / 首末班 / 票价，无实时车辆，因此非集团线路默认 `realtime: false`，无实时车辆时界面标注「静态数据」。
- 支持在「账号与设置 → 数据源」中切换 **高德地图** 与 **掌上公交**。掌上公交数据由 `src/utils/mygolbs.ts` 封装（CMD 102 / 103 / 104 / 114 / 206，SIGN 由内置纯 JS MD5 计算），响应在 `api.ts` 中归一化为统一结构。
- 不提供「显示其它公交公司」开关：非集团线路恒定并入检索池、全市线网、线路库与实时视图。

### 线路库与联想

后端仅支持按 `lineCode` 查询单条线路，没有线路列表接口。线路库通过枚举探测生成：`scripts/scan/scan-lines.mjs` → `src/static/lines/lines.json`，由 `lineIndex.ts` 直接 import 进 bundle，联想零请求。

- 判据是 `lineName` 有值，而不是站点非空。
- `lineCode` 不等于线路号：JSON 的 `no` 是归一后的真实线路号（用于展示与联想），`code` 是内部 lineCode（用于查询）。
- 前缀白名单为 `电 / BRT / K / D`。
- 联想检索池与全量库分离：`suggestLines` / `countMatches` 使用 `SEARCH_INDEX`。
- 线路库筛选按营运主体归并：提供「全部 / 公交集团 / 蔡城公交 / 木兰公交 / 汉奇公交……」，集团下属分公司与号段作为选中「公交集团」后的二级筛选。

### 车辆编号还原

- `busId.ts`：上游车辆 ID 为 `MD5(自编号)`，通过静态字典 `src/static/data/bus-id-dict.json` 反查自编号，同时支持掌上公交 8 位 MD5 前缀输入。
- 字典异步加载，加载期间 `decryptBusId()` 返回 null，页面通过 `onBusIdReady(cb)` 进行二次刷新。
- 字典由 `scripts/tools/generate-busid-dict.mjs` 生成；8 位前缀映射由 `scripts/scan/learn-bus-ids.mjs` 通过坐标配对自动学习并回写，已接入 `daily-collect`。

### 账号与数据存储

- 预置账号制，默认口令由 `genPass(账号)` 确定性派生，不落地存储。
- 用户修改密码时仅将 `hashPass(账号, 新密码)` 写入 `whbis:pass-override`，不保存明文。
- 登录与校验统一走 `verifyPass()`。H5 生产环境账号与会话通过 Vercel Serverless + Neon（`api/auth.ts`，`POST /api/auth`）持久化；本地开发环境回退预置逻辑。

### 数据库

- `api/vehicle-ops.ts`：GET 读取、POST 写入（`x-api-key` 鉴权）、DELETE 清理；按日明细保留 `VEHICLE_OPS_KEEP_DAYS`（默认 31）天，累计档案不清除。
- `api/init.sql`：表结构留档；接口首次请求时会自动 `CREATE TABLE IF NOT EXISTS`。
- `api/` 下文件均为 `.ts`（`auth.ts`、`vehicle-ops.ts`）加 `init.sql`，没有 `.js` 副本。
- 采集本地缓存写入 `.cache/vehicle-ops/`（`profile.json` + `YYYY-MM-DD/HHMM.json`，已 gitignore）；`src/static/vehicle-ops/archive/` 存放入库的月度归档，前端只读。

## 数据采集与 CI

### GitHub Actions

| Workflow | 触发 | 作用 |
| --- | --- | --- |
| `daily-collect.yml` | 每 12 小时（`0 */12 * * *`）、周日全量重枚举（`23 4 * * 0`）、push main | 采集线路 / 站点 / 走向，提交数据资产到 `origin/main`，触发 Vercel 自动重建 |
| `city-snapshot.yml` | Cloudflare Worker Cron 每 30 分钟经 `workflow_dispatch` 触发；GitHub schedule 兜底；手动 dispatch | 全库线路 × 方向拉取 `detailData`（并发 6 + 25ms），保留全量车辆经纬度，直写 Neon `city_snapshot` 单行表 |
| `vehicle-ops.yml` | Cloudflare Worker Cron 每 5 分钟经 `workflow_dispatch` 触发；GitHub schedule 兜底 | 全库线路 × 方向拉取 `detailData`（并发 16），过滤低于 `OPS_MIN_SPEED`（默认 40 km/h）的车辆，按自编号聚合营运档案直写 Neon |
| `vehicle-ops-archive.yml` | 每月 28–31 日 UTC 15:50（北京时间 23:50） | 归档上月按日明细、超速事件与累计档案到 `src/static/vehicle-ops/archive/YYYY-MM.json` 与 `index.json` |

所有采集 / 归档提交均带有 `[skip ci]`，避免数据提交反向触发 `daily-collect` 形成循环。

> GitHub 自带的 `schedule` 在高峰期可能延迟数小时并丢失任务，因此 `city-snapshot` 与 `vehicle-ops` 的主触发链路为 Cloudflare Worker Cron 调用 `workflow_dispatch`。编排器依赖 Worker Secret `GITHUB_TOKEN`（Fine-grained PAT，具备 Actions 读写权限），恢复与排障步骤见 [`docs/CLOUDFLARE-CRON.md`](docs/CLOUDFLARE-CRON.md)。

**推送前处理 CI 采集分叉**：先 `git fetch origin`；若 `origin/main` 有新的自动采集提交，先 `git merge origin/main`。数据资产冲突一律保留本地手工修复版本（`git checkout --ours -- <file>` 后 `git add`），再推送。

### 高德采集（SSR 为主、linename 为辅）

- **主方案：SSR**（`scripts/scan/scan-poi-newbus.mjs`，`ditu.amap.com/ssr/api`，免 Web 服务 Key、仅需 Cookie）。`--overwrite` 覆盖 `route + stops`，是最终落盘的权威数据源；覆盖时写入 `source: 'amap'` 与 `row.amap.primary = 'newbus'`，站点 `stopId` 为高德 POI ID。
- **辅助方案：linename**（`scripts/scan/scan-routes-amap.mjs`，需要 `AMAP_KEY`）。`auto-collect.mjs` 以 `--retry-unmatched` 只补充台账未完成 / SSR 未命中的线路，不再全量覆盖 SSR 数据。
- **前置依赖**：SSR 需要资产中已有 `amap.id`，由 `scripts/scan/scan-amap-ids.mjs`（需要 Key + Cookie）回填。执行顺序为：① id 回填 → ② SSR 主方案 → ③ 主链路辅助 → ④ 站点补齐。
- **限流**：`--batch-size` 默认 3（每 3 条线路暂停 3 × DELAY）；`queryAmap()` 内置 3 次重试与退避。

### 其他公交公司

- 蔡城 `C*`、木兰 `P*` 走高德 `/v3/bus/linename?keywords=`；汉奇线路号为中文前缀，必须先通过 `/v3/assistant/inputtips?datatype=busline` 获取 POI ID，再经 `/v3/bus/lineid?id=` 获取完整站点与走向。
- 分片命名统一为「公司缩写大写 + 两位数字」：集团使用 `jt/JTNN.json`（64 桶哈希），非集团使用 `cc/CCNN`、`ml/MLNN`、`hq/HQNN`、`xz/XZNN` 等，由 `utils/companies.ts` 的 `foreignShardOf()` 与 `utils/routeClean.ts` 的 `shardOf()` 定位。高德站点原 `BV...` ID 落盘时改写为 `${abbr}B${序号}`，原值保存在 `originId`。
- 非集团线网的构建：
  - 高德来源：`scripts/scan/scan-foreign.mjs`（`npm run scan:foreign`）→ `scripts/build/build-foreign-net.mjs` → `src/static/net/network-foreign.json`（单独文件，不并入 `network.json`）。
  - 掌上公交补充台账：`foreign-lines.json` 记录仅掌上公交可查的补充线路，包含集团补充线与非集团线路；实时车辆改走掌上公交。
  - 数据规模示例：`lines.json` 1333 条、`foreign-lines.json` 263 条、`network-foreign.json` 318 条（随采集动态更新）。

### 采集调度

- 前端进入「全市线网」时默认只读取服务端快照；用户点击「刷新快照」时由本机 `sweepCity()` 对全库线路 × 方向并发重扫。
- `city-snapshot.yml` 与 `vehicle-ops.yml` 分工明确：前者保存全量车辆瞬时位置（不过滤），后者按自编号聚合营运档案并过滤低速车辆。
- 采集脚本读取本地缓存与状态文件，状态目录为 `.cache/state/`（已 gitignore）。

## 部署

### H5（Vercel）

- `main` 分支推送后自动触发构建部署；`vercel.json` 的构建命令为 `node scripts/tools/set-h5-base.mjs / && npm run build:h5`，输出目录为 `dist/build/h5`。
- `vercel.json` 将 `/bus-api/*` 重写到武汉公交上游接口，解决生产环境跨域问题。
- `api/` 下的 Serverless Functions 自动部署为 `/api/auth` 与 `/api/vehicle-ops`。
- 部署后首次访问接口会自动建表；也可在 Neon 控制台手动执行 `api/init.sql`。

### Cloudflare Workers

| 文件 | 作用 |
| --- | --- |
| `deploy/cloudflare-worker.js` | 反向代理 `/bus-api/*` 至上游接口，作为 Vercel 主线路失败时的备用线路 |
| `deploy/cloudflare-cron-worker.js` | Cron 编排器：每 5 分钟触发 `vehicle-ops.yml`，每 30 分钟触发 `city-snapshot.yml` |
| `deploy/wrangler.toml` | Worker 配置（名称、路由、Cron） |
| `docs/CLOUDFLARE-CRON.md` | 部署、排障与令牌恢复说明 |

### 原生 Android

- 应用包名 `com.boundless.whbis.app`，使用 Kotlin + Jetpack Compose，无需高德 SDK（自绘走向图）。
- 线路资产已拷贝至 `android-app/app/src/main/assets/lines/`，由 `CompanyMap.kt` 与 `LineRepositoryImpl.kt` 按公司分片（JT / CC / ML / HQ / XZ / XL / YK / JC / SS）动态加载。
- 使用 `assembleDebug` 构建调试包；原生地图暂未启用，走向图由 Canvas 自绘。

### 本地验证建议

- 日常验证不要主动执行完整构建，使用 `npm run dev:h5` 配合单元测试与探针即可。
- 修改 `vite.config.js` 中端口后，请同步更新文档与探针默认地址（当前默认端口为 3337）。

## 环境变量与密钥

| 变量 | 位置 | 说明 |
| --- | --- | --- |
| `DATABASE_URL` | Vercel（Neon 集成注入） | `api/auth.ts`、`api/vehicle-ops.ts` 的数据库连接 |
| `VEHICLE_OPS_TOKEN` | Vercel 环境变量 + GitHub Secrets | 写库鉴权（`x-api-key`） |
| `VEHICLE_OPS_API` | GitHub Secrets / Cloudflare Worker | 采集脚本写库接口地址 |
| `VEHICLE_OPS_KEEP_DAYS` | Vercel（可选） | 按日营运明细保留天数，默认 31 |
| `GITHUB_TOKEN` | Cloudflare Worker Secret | 编排器调用 GitHub `workflow_dispatch` |
| `AMAP_KEY` / `AMAP_SECRET` | GitHub Secrets | 高德 Web 服务采集 |
| `AMAP_WEB_COOKIE` | GitHub Secrets | 高德网页 SSR 采集 |
| `PALM_BUS_SIGN` | GitHub Secrets（可选） | 掌上公交签名，用于非集团线路实时车辆 |
| `SCAN_BASE` | Workflow 环境变量 | 采集脚本使用的上游基址 |
| `OPS_MIN_SPEED` / `OPS_SPEED_LIMIT` | Workflow 环境变量 | 营运采集速度过滤阈值（默认 40 km/h）与超速阈值（默认 60 km/h） |
| `OPS_CONCURRENCY` / `OPS_DELAY` | Workflow 环境变量 | 采集并发与请求间隔 |

前端运行配置位于 `src/config.js` 与 `src/manifest.json`（`openId`、`cityCode`、`apiPrimary`、`apiProxy`、高德地图 Key 等）。用户自填的高德 Key / 安全密钥只保存在浏览器 `localStorage`（`whbis:amap-key`），不进入源码与版本库。

## 开发规范

完整规范见 [`AGENTS.md`](AGENTS.md)，以下是需要牢记的要点：

- **开发前先制定实现计划**：改动范围、受影响文件、技术方案、验证方式与风险点，计划明确后再修改代码。
- **PC / 移动端双端兼容**：新功能必须兼容 `@media (max-width: 720px)` 的窄屏布局；移动端放不下时做响应式、折叠或抽屉化处理。
- **皮肤**：仅保留黑色皮肤；`SKIN_OPTS` 仅含 `{ key: 'dark', label: '黑色' }`。
- **注释规范**：`.vue` 组件按函数级中文注释，`.js` / `.ts` / `.mjs` 按严格逐行中文注释，注释率为 100%。
- **TS / JS 规范**：`src/utils/` 下的工具模块统一为 `.ts`（`// @ts-nocheck`，保留纯 JS 语义）；Vue 单文件组件仍使用 `<script>`；新增工具模块优先写 `.ts`。
- **分支约定**：`main` 为稳定主干，`BETA` 为开发分支，`ui` 为 UI 改进专用分支；合并后保持同步。
- **提交约定**：仅在用户明确要求时执行提交与推送；提交前先 `git fetch origin && git merge origin/main` 处理 CI 采集分叉。
- **文档同步**：变更记录写入本 README 的「更新日志」章节（顶部新增当天日期条目，已有则合并），并保持 README 与代码一致。

### 已知约束与开发提示

- **横向滚动容器**：`.route-strip` 内层 `.strip-inner` 需使用 `display: inline-flex + min-width: 100%` 实现 shrink-to-fit，否则默认 `display: flex` 会压缩内容。
- **H5 的 rpx 换算**：宽屏（> 960px）按 375 基准换算，1rpx = 0.5px，而非窗口宽度 / 750。
- **无属性的 `<template>` 标签**：H5 会编译为 `display: none` 的真正 `<template>` 元素，导致子元素 `getBoundingClientRect()` 为 0×0；需要条件分组时请使用 `<template v-if>` / `<template v-else>`。
- **uni-h5 事件**：`markertap` 参数位于 `e.detail`；marker 不要传 `title`（会创建隐藏 callout），站名使用 `label`；折线 `color` 只接受十六进制，callout `bgColor` 只接受 `rgba()`。
- **源文件编码**：中文源文件统一使用 UTF-8。
- **`lines.json` 不合并站点分片**：`jt/JTNN.json` 等按需 HTTP 加载，合并会把数万条站点明细塞入首屏 bundle。
- **探针不写文件**：Vite 会 watch 整个项目，探针写日志可能触发 `EBUSY` 并终止 dev server。
- **页面 readiness 使用轮询**：Vite 按需编译，首次进入页面较慢，不要使用固定 `sleep`。
- **同一 hash 路由内 `Page.navigate` 不会重建页面**：切换存储或模式时必须先 `about:blank` 再访问目标页，或调用 `location.reload()`。

## 文档

| 文档 | 内容 |
| --- | --- |
| [`docs/武汉公交实时API接口文档.md`](docs/武汉公交实时API接口文档.md) | 上游接口完整协议、字段说明与采集方法 |
| [`docs/TODO.md`](docs/TODO.md) | 待实现 / 进行中的计划 |
| [`docs/CLOUDFLARE-CRON.md`](docs/CLOUDFLARE-CRON.md) | Cloudflare Worker 编排器与调度说明 |
| [`AGENTS.md`](AGENTS.md) | 开发规约、交付约定与符号级代码地图 |

## 更新日志

> 按日期倒序。更早、更细的逐条历史见 `git log`。

### 2026-12-30
- **导入与导出整理**：`geo.ts` 末尾补 `fetchRoadRoute` / `haversine` / `perpDistToSegment` / `routeQualityScore` 统一导出块；`lineIndex.ts` 导入语句重排归组（`assetUrl` / `shardOf` / `companyKeyOfNo` / `foreignShardOf` 集中放置）。
- **工具模块重构：OSRM 贴路并入 geo.ts**：`osrm.ts` 的 `osrmRoute()` / `toGcj()` / `toWgs()` 迁入 `geo.ts`，`osrm.ts` 仅保留薄壳；`lineAsset.ts` 简化 153 行，`lineIndex.ts` 重构 810 行；新增 `src/utils/mobile/index.ts` 桶文件统一移动端工具导出；移动端 `lineData.ts` / `stopLines.ts` / `cityNet.ts` 相应简化。
- **移动端页面栈持久化**：`MobileApp.vue` 新增页面栈记忆（`MOBILE_STACK_KEY`），刷新后仍停留在原页面而非回退到首页；`openScreen`/`closeScreen`/`openMap`/`onPickLine` 均联动持久化；新增 `scrollMemo.ts` 记录各页滚动位置。
- **车辆编号解码增强**：`busId.ts` 新增 `isGoodBusNo()` 编号质量校验 + `decryptBusIdRetry()` 重试解码（最多 4 次，递增延迟 250~1000ms，自动重载静态字典），解决弱网下首次解码返回空/异常值的问题。
- **新增提交前过时文件检索强制规则（AGENTS.md §3.2）**：任何 `git commit`/`git push` 之前必须检索并删除过时文档（`docs/` 下已完成/已废弃报告）、过时路径引用、空文件/孤立脚本、`.gitignore` 陈旧条目、临时产物，未执行即提交视为违规。
- **文档清理**：`docs/` 删除 3 个过时文件（`ARCHITECTURE-RESTRUCTURE.md` — Android 集成计划已废弃、`FILE-AUDIT-2026-12-26.md` — 审计已完成、`palm-xz-ml-ops.md` — 一次性数据分析已入库）；根目录 `plan/` 迁入 `docs/plan/`，只保留 `master-plan.md`，`.gitignore` 同步更新。
- **移除开班前/收班后不显示待发车辆的限制**：清理 `LinePlan.vue` 和 `LineMap.vue` 中所有 `isOffService` 相关模板规则与 CSS，任何时段都显示待发车辆；新增 `AGENTS.md` 浏览器测试规范（CDP 探针机制）。

### 2026-12-26
- **探针脚本重构**：新增 `scripts/probes/probe-lib.mjs` 提取无头 Edge 启动 / CDP 连接 / 页面初始化 / 登录态注入等共享样板（`launchBrowser`、`awaitCDP`、`createCDP`、`setupPage`、`shot`），`probe-line-colors.mjs`（171→110 行）与 `probe-label-overlap.mjs`（158→97 行）改为 import 复用，消除 122 行重复代码。重跑 `analyze-merge-candidates.mjs` 相似组从 1 降至 0。
- **新增脚本合并候选分析器**：`scripts/tools/analyze-merge-candidates.mjs` 扫描项目内 95 个脚本，基于 Jaccard 相似度（阈值 0.3）检测内容高度相似的文件组，输出 `merge-candidates-report.md`，含相似组、文件名同族、共享模块引用统计。
- **架构重构：Android 资产统一与目录整理**：新增 `scripts/build/sync-android-assets.mjs`，以 `src/static/` 为唯一数据源增量同步 Android 数据资产到 `android-app/app/src/main/assets/`（生成物加入 `.gitignore`），新增 `npm run build:app:assets`。整合三条 Android 构建路径：`build:app:hbx`（uni-app 云打包）、`build:app:gradle`（Gradle 构建）、`build:app`（资产同步 + Gradle 构建）。目录整理：`deploy/CLOUDFLARE-CRON.md` 与 `reports/palm-xz-ml-ops.md` 移入 `docs/`，`scripts/fix-bynum.cjs` 移入 `scripts/tools/`，删除与项目无关的 `scripts/verify-reqable-mcp.js`。
- **文档与开发体验**：重构 `README.md` 为专业化结构（项目简介 / 功能特性 / 技术栈 / 系统架构 / 快速开始 / 测试 / 项目结构 / 核心设计 / 数据采集与 CI / 部署 / 环境变量 / 开发规范 / 文档）；更新日志统一收归 README.md「更新日志」章节；默认开发端口由 `5173` 调整为 `3337`（`vite.config.js`、4 个探针默认地址、`AGENTS.md` 同步更新）。
- **Android 线路资产按需加载**：完成 Android 端线路资产分片懒加载实现，移除 `JT00.json` 单独文件限制，支持分片异步加载。新增 `CompanyMap.kt` 公司归属与分片映射，更新 `LineRepositoryImpl.kt` 按公司库（JT/CC/ML/HQ/XZ/XL/YK/JC/SS）和哈希分片动态读取 JSON 资产。全量分散资产约 118 个 JSON 文件（~19.9 MB）已拷贝至 `android-app/app/src/main/assets/lines/`，支持全线路实时追踪与走向渲染。APK 构建通过 `assembleDebug`，原生地图未启用但 Canvas 自绘走向图已完全就绪。
- **`src/utils/` 工具模块合并（29 → 22 文件）**：5 组合并全部完成——`xlsx.ts`→`clipboard.ts`（322 行，Excel 生成内联）、`busBrand.ts`→`busNumber.ts`（71 行，车型品牌映射内联）、`kdtree.ts`+`busDir.ts`→`geo.ts`（392 行，KD-Tree + 方向估算内联，去重 `R` 常量）、`panelPos.ts`+`panelResize.ts`→新建 `panel.ts`（688 行，`STORE_PREFIX` 拆为 `POS_STORE_PREFIX`/`SIZE_STORE_PREFIX`，`clamp` 保留一份）、`palmBus.ts`→`api.ts`（346 行，去重 `isH5`）。更新 9 处组件导入（`LineMap.vue` / `LinePlan.vue` / `LineStops.vue` / `SpeedRank.vue` / `FloatWin.vue`），同步 `AGENTS.md` 工具模块表与 `merge-candidates-report.md`。`clipboard.ts` / `busNumber.ts` / `geo.ts` / `panel.ts` 通过 esbuild bundle 验证。

### 2026-12-23
- **车辆编号解码与自动学习**：`busId.ts` 增加 8 位 MD5 前缀索引。实测掌上公交的 8 位编号并不是自编号 MD5 的截断（同一辆车官方 `2F9FB60D` vs 掌上 `35C165C1`），因此新增「位置配对」解码：官方 32 位车辆与掌上公交 8 位车辆按同一时刻坐标匹配，反推 8 位编号对应的自编号并写回 `bus-id-dict.json`。新增 `scripts/scan/learn-bus-ids.mjs` 并接入 `daily-collect`（`auto-collect.mjs`），随数据资产自动提交；本地已有映射直接使用不再校验，CI 每轮最多 300 个任务并按日轮转覆盖全库。`bus-id-dict.json` 已重建为 44,218 条。337 路实测配对出 `35C165C1→32379`、`F5E7AD9F→32195`，独立请求复核一致。
- **buspedia 多公司车队数据采集**：新增 `scripts/scan/scan-buspedia-fleet.mjs`（BDO1 响应解密 + 浏览器请求头 + 本地缓存），从 buspedia 采集 8 家营运主体的车型 / 车辆 / 自编号并合并进 `src/static/data/bus-number-map.json`：30,609 个完整编号、136 个车型、21,686 个系统编号键。集团只取 2017 年起的新增数据（原有更早条目保留），其它公司取全部年份（最早 2008 年）；汉奇 buspedia 未收录。登录态 / 账号 / 公司目录 / 车型缓存全部写入 `.cache/`（已 gitignore）。同步移除被取代的 `buspedia-scrape-new.py`、`scan-buspedia-data.py`。
- **掌上公交多营运主体接入（协力 / 尧康 / 江夏 / 盛世通）**：`companies.ts` 新增 `XL`（协力公交）、`YK`（尧康公交）、`JC`（江夏公交）、`SS`（盛世通公交）四个主体与专属 Logo。P 前缀由木兰 / 协力共用，公司归属改为「台账 `companyKey` / 公司名」优先：`J8/J9` 仍归集团，`J201~J323` 归江夏。`LineDb` 公司筛选补齐「新洲 / 协力 / 尧康 / 江夏 / 盛世通」。
- **集团 J 线补全**：线路枚举白名单新增 `J / Y / V / 夜行`（`P170` 单列例外），补入 J1~J11（含 J3/J6 内外环）、Y3xx、V1~V3、夜行 5 条、电5 内外环、H73~H104、P170、D 系等 37 条；官方接口实测不服务江夏 J2xx/J3xx。
- **仅掌上公交可查的集团补充线（26 条）**：定制微公交、区间线、专线、摆渡车等，走补充台账（`foreign-lines.json`）但归集团，资产仍写 `jt/JTNN.json`；新增 `palmName` 字段保存掌上公交原始线路名，避免给「专线 / 摆渡车」乱补「路」。
- **面板支持**：`lineAsset` 按台账解析公司分片（P 线不再一律去 `ml/`）；`LineStops` 非集团 / 补充线实时车辆改走掌上公交；`LinePlan` 对掌上公交源显示「不提供计划发车时刻」空态而非报错。
- **数据规模**：`lines.json` 1333 条、`foreign-lines.json` 263 条（JT 26 / XZ 36 / ML 115 / XL 24 / JC 32 / HQ 15 / CC 10 / SS 4 / YK 1）、`network-foreign.json` 318 条。掌上公交目录 826 条中 775 条已覆盖，剩余为地铁 / 轮渡 / 有轨电车 / 校车 / 机场巴士 / 铁路环线及周边城市线路。

### 2026-12-19（续2 — 数据管道打通 + 数据源分区提升）
- **数据源设置提升为独立分区**：将"数据源"选项从「偏好设置」的子标签中移除，提升为设置面板的**独立顶级分区**（与"登录有效期""偏好设置""高德数据源"并列），默认展开。`ACCT_SECTION_KEYS` 新增 `'source'`，`ACCT_SECTIONS_DEFAULT` 新增 `source: true`，`acctSecSummary` 新增 `source` 摘要（显示当前选中的数据源名）。打开"账号与设置"即可直接看到"数据源"分区，无需先展开"偏好设置"再横向滚动找子标签。
- **掌上公交数据管道接入 `boundlessFetch`**：`api.ts` 的 `boundlessFetch` 新增 `forceSource` 可选参数（`'amap'`/`'mygolbs'`），默认读 `getMapSource()` 全局开关，切到掌上公交时自动路由到 `boundlessFetchMygolbs()` 分支。新增 `parseLineCode()`（拆 `cityCode-lineNo-direction`）、`toMygolbsDirection()`（App 0/1 → 掌上公交 1/2）、`normalizeLineInfo()`（CMD=103 站点列表 → `{ stopDetailList }`）、`normalizeRealTime()`（CMD=104 `list[]`+`speedlist[]` → `{ lineBusDtoList }`，`busNumber`→`busId`/`busNo`、`bus_lat`/`bus_lng`→`latitude`/`longitude`、`statusType`→`arrived`、`_recTime`→`gpsTime`）。全市扫描 `sweepCity`（`cityBus.ts:576`）显式传 `{ forceSource: 'amap' }`，确保掌上公交下全城视图仍走高德数据。`busId.ts` 的 `decryptBusId()` 扩展支持 8 位 MD5 前缀输入（掌上公交 `busNumber` 为自编号 MD5 前 8 位大写），懒构建前缀索引 `prefixIdx`（8 位大写前缀 → 自编号），与 32 位完整 MD5 路径并存。`mygolbs.ts` 的 gzip 解压从 `await import('zlib')`（Node 专有，浏览器端静默 fallback）改为 `DecompressionStream('gzip')` + `Response.pipeThrough`，浏览器/Node 双兼容。构建 `npm run build:h5` 通过，`test:md5` / `test:busid` / `test:routeclean` 全 PASS。

### 2026-12-19（续）
- **新增地图数据源切换（高德地图 ↔ 掌上公交）**：在「账号与设置 → 偏好设置」新增「数据源」子标签，提供 `高德地图`（默认）/ `掌上公交` 两档切换。`settings.ts` 新增 `MAP_SOURCE_KEY` / `MAP_SOURCE_OPTS` / `getMapSource()` / `setMapSource()` / `onMapSourceChange()`，与现有设置模块风格一致（存储键 `whbis:map-source`，本机记忆，切换即时生效）。`config.js` 的 `APP_CONFIG.mygolbs` 录入掌上公交 API 端点、签名密钥 `zsgjwxapi01`、腾讯地图 Key `6GUBZ-WOJKX-J7H46-7WVQI-E7A66-UTB4X`、瓦片端点与版本。新增 `src/utils/mygolbs.ts` 封装 CMD=102/103/104/114/206 业务入口，复用 `src/utils/md5.ts` 的纯 JS MD5（RFC 1321 兼容，已通过 `test:md5` 验证）计算 SIGN。`LineMap.vue` 的 `renderTiles()` 根据 `mapSource` prop 切换瓦片 URL（高德 `webrd*.is.autonavi.com` ↔ 腾讯 `map.qq.com/tile`，坐标系统一 Web Mercator，瓦片编号兼容），新增 `mapSource` watcher 切换时清签名重建瓦片层。`map.vue` 通过 `mapSource` prop 传入 LineMap，订阅 `onMapSourceChange` 反向同步面板选中态。车辆编号走内置 `busId.ts` 字典（MD5→自编号反查），切换后无需额外配置。构建 `npm run build:h5` 通过，`test:md5` / `test:busid` / `test:routeclean` 全 PASS。

### 2026-12-19
- **月度归档顶部控制条重设计**：`OpsArchive.vue` 把孤悬在胶囊外的「归档月份」文字改成一枚静态标签芯片 `oa-label-chip`，混入月份胶囊流（同圆角、同细边、同底色，只是不可点），与月份胶囊、导出按钮共用一套控件语汇；月份胶囊内新增配车数徽章；选中月摘要（起止日期 / 配车数 / 记录数）从胶囊 `title` 抽成下行常驻文字，一眼看清数据量；无归档月份时胶囊流自然留空，只余标签芯片 + 置灰导出，不再另写一行冗余提示。统计条、筛选区、表格区各自包进圆角玻璃壳，去掉统计条的上下横线。浏览器实测归档面板层次统一、控件对齐。
- **数据中心 UI 整体重设计 + 月度归档空态改进**：`DataPanel.vue` 把营运明细从多个独立半透明框堆叠改为**统一工作台卡片** `.dp-body`（一张卡容纳全部内容，内部细分隔线分区）：头部两行（标题 + 导出/同步胶囊 / 模式切换 + 已记录状态）；筛选区 `.dw-filters` 保留快捷档/详细筛选/关键词三行结构但去掉独立框；空态改为精致引导卡 `.dw-empty`（图标徽章 + 标题 + 说明 + 清除筛选/同步数据按钮）。`OpsArchive.vue` 无归档空态改为结构化卡片（图标徽章 + 标题「还没有月度归档」+ 说明「归档会在每月月末自动生成」+ 提示卡「需要立即生成？可到仓库的 Settings → Actions 手动触发归档任务」），不再是一行突兀文字。浏览器实测双档均渲染正常、层次清晰。
- **数据中心营运明细控制区重排（结构感）**：`DataPanel.vue` 把原本平铺的控件重构为「视图状态条 → 筛选卡片 → 列表」三段——顶部工具栏加背景圆角成为独立状态条（模式切换 + 已记录统计 + 导出/同步）；新增带标题的 `.dp-filter-card`，内部按「快速筛选 / 详细筛选 / 关键词」三行组织，每行标签在上、控件在下（窄屏下标签放左侧会挤扁胶囊并让搜索框换行），快捷档胶囊平分整行、详细筛选胶囊组 + 重置、搜索框占满宽度。浏览器实测筛选卡片结构清晰、胶囊完整显示、无换行溢出。
- **数据中心筛选行胶囊化**：`DataPanel.vue` 把营运明细的「筛选 全部数据 ▾」与「↺ 重置」从横贯整行的长条 + 分离按钮改为同一胶囊壳内的紧凑胶囊组（`.dp-filter-seg`，与 `.dp-quick` 同构），筛选键按内容自适应宽度、展开时高亮，重置键在组内；移动端字号覆盖保留。浏览器实测胶囊组宽 218px（旧版长条 346px），与全站胶囊语言统一。
- **发车时刻面板空态铺满修复**：`LinePlan.vue` 折叠态提示 `.plan-folded-tip` 补 `flex:1 1 auto`（与实时车辆面板 `.panel-folded-tip` 同规格）；展开态关键修复是 `.plan-body` 改 `display:flex + flex-direction:column`——此前它是 `block`，内部 `.plan-empty.all` / `.off-service-tip` 的 `flex:1` 不生效，空态只按 `min-height:200rpx` 显示，高卡片下方留大片空白；同时给 `.off-service-tip` 补 `flex:1 1 auto`。浏览器实测移动端：卡片被撑到 52vh 时 `.plan-body` 345px，强制注入空态卡片高度同为 345px，完全铺满无空白。
- **线路收藏夹信息可读性改进**：`FavPanel.vue` 把线路卡片的起讫站从单行「起点 → 终点」（窄屏易被省略号截断）改为**上下两行分行展示**，前面分别加青色起点点 / 玫红终点点，长站名完整可读；去掉低价值序号 `01/02/03` 以让出横向空间；工具行提示精简为「点一条直达实时公交」；同步清理 `.fp-idx`/`fp-go` 旧样式与 `idxOf` 死方法，移动端字号覆盖改作用到 `.fp-route-txt`。浏览器实测 PC（1100×900）与移动端（390×844）起讫站均完整显示、无溢出。
- **移除线路收藏夹底部提示**：`FavPanel.vue` 删除收藏列表底部「高德数据源线路仅提供静态站点与走向，不含实时车辆」提示块（`.fp-foot` / `.fp-foot-i` 模板与对应样式，含移动端字号覆盖），收藏夹面板底部不再显示该说明。
- **实时车辆面板工具条布局重排**：`LineMap.vue` 把原先无缝拼在同一胶囊壳里的「刷新 / 导出」拆成两个独立同规格胶囊；`tool-btn` 统一 58rpx 高 / 999rpx 圆角 / 玻璃底描边并 `flex:1` 等宽铺开，`tool-group` 等间距对齐；导出按钮为与刷新完全同构的独立 `.tool-btn`（📤 + 导出，直接调用 `copyOnlineBuses`、悬停提示当前导出档位，空列表置灰并 toast），不再内嵌 `CopyPill`，避免嵌套壳导致文字偏左；右侧刷新状态改为固定宽度的 `pt-hint` 带状态点（自动刷新中亮青绿、手动灰）；窄屏 ≤720px 两按钮平分整行（68rpx 高）。
- **修复 Canvas 自绘层错位 / 车辆站点点不中（DPR 双重缩放）**：H5 不再使用 uni 的 `<canvas>` 组件（`uni-h5` 的 hidpi 默认开启，会全局猴补 `CanvasRenderingContext2D` 方法在 `ctx.__hidpi__` 为真时把绘制坐标再乘 `pixelRatio`，与自管的 `setTransform(dpr)` 叠加成双重缩放 → 线上元素按 pixelRatio 放大偏移、与底图/HTML 标签错位，真实点击落点与命中判定坐标不一致导致车辆/站点点不中）。改为普通 `<view id="routeCanvas">` 容器 + `drawCanvas()` 动态创建原生 `<canvas>`，自管背板尺寸（`round(w*dpr)`，dpr≤2）与 `setTransform`，并防御性设置 `ctx.__hidpi__ = false`；CSS 增加 `.route-canvas canvas` 铺满规则。实测站点圆点像素与数据坐标精确对齐（`hidpi:false`），点击命中恢复正常。
- **车型图标重复修复 + 品牌名单「武汉」→「武汉客车」**：`LineMap.vue` 车辆详情窗（`sg-model`）与 `LineStops.vue` 实时线路车辆行去掉硬编码前缀 `🚌 `（`busModel()` 已自带），不再出现「🚌 🚌 南京金龙 | NJL6859EVG」；`src/static/data/bus-brand-map.json` 中 7 条 WH 型号的品牌「武汉」统一改为「武汉客车」，并在 `scripts/tools/generate-brands.mjs` 的 `inferBrand` 补 `WH` 前缀 →「武汉客车」规则，避免重新生成回退。
- **自绘走向图渲染层 SVG → Canvas 2D（H5）**：`LineMap.vue` 自绘分支（无地图 Key 的 H5 走向图）把原 `<svg>` 模板（网格/走向线/箭头/站点/车辆/全市线网/全市车点的 `v-for` 节点）替换为 `<canvas class="route-canvas">`，新增 `drawCanvas()` 在 `renderSchematic()`（含全市态与 `cycleCityNetMode`）算完数据后统一按原图层顺序绘制；新增 `tracePath()` 解析 `M/L/C/Z` 路径喂 Canvas；DPR 背板缩放（≤2）保证高分屏清晰；点击命中改为 `onCanvasClick` 按坐标反查（车辆→全市车点/聚合团→站点，复用原 `onBusTap/onCityDotTap/onStopTap`，并避开 HTML 标签层双触发）；定位扩散环改 rAF 自绘（`_paintLocated`，替代 CSS `.bus-pulse`，`flashLocated` 重置计时，cleanup 取消 `_pulseRaf`）；非 H5 端用 `#ifndef H5` 保留原 SVG 模板与点击绑定（双端兼容，App 自绘回退不受影响）。算法层（投影/贴路/骨架/聚合/数据数组）零改动。构建通过，浏览器实测 Canvas 正常绘制（线路/站点/车辆/全市线网）、站点/车辆点击命中与拖动滚轮缩放均正常。
- **实时车辆面板增加「未开班 / 已收班」空态提示**：`LineMap.vue` 新增 `isOffService` computed（对齐 `LinePlan.vue` 口径，数据源用 `lineHours.early/last`，加 `isFinite` 与 `!isForeignLine` 守卫）；在线车辆为空且出营时优先显示「当前线路未开班/已收班，暂无在线车辆信息。」居中提示，与发车时刻面板同规格，否则保留原「没有在线车辆」。新增 `.off-service-tip/.ost-*` 样式。
- **导出/刷新按钮简化为单段**：`CopyPill.vue` 与 `LinePlan.vue` 去掉导出按钮的「·文本/Excel/图片」角标，改为纯「📤 导出」单段按钮（当前方式仍经 `title` 提示，导出行为由设置面板全局真源决定）。`LineMap.vue` / `LineStops.vue`（完整+竖版）的刷新控件去掉右半间隔档位与下拉菜单，改为单段「↻ 刷新」按钮，间隔由「账号与设置 → 刷新间隔」全局配置；保留 `refreshSec` 跟随与自动刷新定时器，清理 dropdown 仲裁与死样式。
- **账号与设置面板 UI 重构（胶囊化 + 同类聚合）**：把「刷新间隔 / 导出方式 / 主题色 / 界面字体」四个平铺分区收进单个「偏好设置」分区，内部用 `ac-cat-chip` 子标签切换（刷新/导出/主题色/字体），分区数由 7 减至 4；折叠摘要 `acctSecSummary.pref` 显示「当前子项 · 当前值」，子标签 `prefTab` 本机记忆。头像操作（更换/恢复默认）改为 `acct-seg` 胶囊行；高德 Cookie/KEY 操作按钮统一为 `acct-seg` 胶囊行（primary 用 --ac）；两处 `amap-note` 精简为单行要点 + 「查看详情」折叠。保留全部折叠总控与 `acctSec` 本机记忆，不改任何设置真源。
- **全站导出按钮统一样式 + 新增导出方式设置项**：`CopyPill.vue` 由两段式（左执行 + 右档位下拉）改为单段按钮，外观套用 `LinePlan.vue` 的 `.plan-export` 规格（42rpx 胶囊 / 三态），按钮内加当前方式小角标（取 `settings.ts` 真源 `short`，订阅 `onCopyModeChange` 实时刷新）；移除档位下拉与 `dropdown` 仲裁注册。`map.vue`「账号与设置」窗新增「导出方式」分区（`acctSec` 折叠记忆 + `acctSecSummary` 摘要），复用 `COPY_MODE_OPTS` 三档切换，全局真源仍为 `whbis:copy-mode`。`LinePlan.vue` 的 `.plan-export` 同步加角标；`LineMap.vue` / `LineStops.vue` 针对 CopyPill 的覆写样式按单段结构调整。
- **修复 GitHub Actions 加载 .ts 失败**：`scan-vehicle-ops.mjs` / `scan-city-snapshot.mjs` / `test-md5.mjs` 中静态 `import ... from '../../src/utils/md5.ts'`（及 `busArrival.ts`）在 Node 20 下触发 `ERR_UNKNOWN_FILE_EXTENSION`。改为沿用 `scan-foreign.mjs` 的 data URL 动态 import（`readFileSync` → base64 → `await import('data:text/javascript;base64,...')`），保持导出名不变；`package.json` 未加 `type:module`。`npm run test:md5` 全 PASS，三脚本 `node --check` 通过。
- **实时车辆面板工具条折叠 + 移动端状态提示修复**：`tool-group` 与自动刷新状态点改为 `v-if="!panelCollapsed"`，折叠时整排工具随状态提示一起隐藏（`.panel.collapsed .pt-hint` 兜底 CSS）；删除旧移动端 `.side-col .pt-hint { display: none }` 与其字号覆盖（该规则把展开态的自动刷新状态点一刀切关掉，与本轮设计冲突），移动端折叠态仍由面板折叠规则统一隐藏（导出按钮后续改为独立 `.tool-btn`，见上方工具条重排条）。构建通过，`test:md5`/`test:busid`/`test:routeclean`/`test:ops` 全 PASS，全仓库非法 UTF-8 = 0。

### 2026-12-16（续）
- **发车时刻面板显示逻辑优化**：新增 `busInfo` prop 与 `isOffService` 计算属性，判断当前是否处于营运时间外（未开班 / 已收班）。若不在营运时间内，不显示上行下行的待发车计划，改为居中显示「当前线路未开班，暂无待发车辆信息。」或「当前线路已收班，暂无待发车辆信息。」；`LineMap.vue` 通过 `lineHours` 计算属性传递首发/末班时间，已集成。
- **实时线路面板公司徽标位置调整**：`LineStops.vue` 将营运公司徽标从窗头起讫站行右侧（`.hd-orgs`）移至竖版模式方向按钮后（`.min-orgs`），双击徽标可定位到线路库；CSS 类名同步从 `.dir-orgs` 改为 `.min-orgs`，移动端网格列从 `auto 1fr` 改为 `auto auto 1fr` 为徽标让位
- **实时线路面板公司徽标位置调整**：`LineStops.vue` 将营运公司徽标从窗头起讫站行右侧（`.hd-orgs`）移至竖版模式方向按钮后（`.min-orgs`），双击徽标可定位到线路库；CSS 类名同步从 `.dir-orgs` 改为 `.min-orgs`，移动端网格列从 `auto 1fr` 改为 `auto auto 1fr` 为徽标让位
- **线路库公司定位关闭实时面板**：`map.vue` 的 `onGoCompany` 在切到线路库前先关闭实时线路面板（`stopsOpen = false`），避免被浮窗遮挡

### 2026-12-16
- **车辆品牌信息显示（集成到面板与导出）**：新增 `src/utils/busBrand.ts` 加载 `src/static/data/bus-brand-map.json`，提供品牌查询函数。在 **实时车辆面板**（`LineMap.vue`）、**发车时刻面板**（`LinePlan.vue`）、**实时线路面板**（`LineStops.vue`）、**数据面板**（`SpeedRank.vue`）中显示车辆品牌，格式统一为 `🚌 品牌 | 型号`（如 `🚌 中车 | SGD6120LGEV3`）。导出功能（文本/Excel/图片）自动包含品牌信息，复制表格时品牌与型号一并输出。

### 2026-12-16 (UI 面板重构)
- **实时车辆 / 发车时刻两卡 UI 重构统一**：`LineMap.vue` 车辆条目从「上下两行分离」改为左右两列一体卡（左列自编号 + 🚌 车型 / 状态徽标 + 📍 所在站点 + 地铁徽标，右列车速胶囊 + GPS 时间），方向色左侧竖描边 + 圆角渐变卡面；`LinePlan.vue` 班次行同步同款卡片（左自编号 + 🚌 车型，右发车时间胶囊 + 状态徽标）。两卡分组头统一带方向色横线尾缀（上行青蓝 / 下行玫红 / 环线紫），删除重复的方向汇总胶囊。
- **车速按档着色**：复用 `cityBus.ts` 的 `SPEED_BANDS` / `speedBandOf`，`speedStyle()` 返回当前档位主色 + 同色淡底描边（静止灰 / 低速绿 / 20-40 琥珀 / >40 红），车速一眼分级。
- **临近地铁专用图标**：所在站点 `transferInfos` 有换乘时显示地铁徽标——SVG mask 绘制的地铁车头图标 + 线路号，线路色由 `metroTagStyle(t)` 按 `color` 着色；实时车辆列表与车辆详情窗「所在站点」共用；缓存 `nearStop()`（按线路+方向+坐标+站点数）避免一帧多次投影。
- **线路开班 / 收班时间**：`LineMap.vue` 新增 `lineBaseByDir`（来自线路资产 `base.earlyHour`/`lastHour`，缺失回退 `lineIndex` 的 `early`/`last`），实时车辆面板顶部展示 🌅 开班 / 🌇 收班信息条（发车时刻面板不加）。
- **移动端同步**：两卡在 ≤720px 合并为单卡分档切换，新增类名全部补进 `MOBILE-FONT-BOOST-20261211`；390×844 与 1440×900 双端截图验证无溢出。

### 2026-12-16 (Emoji 更新)
- **统一全仓库 Emoji 语义**：修正部分图标以贴合语境，避免重复与歧义：
  - `LineMap.vue`：线网图标 `🕷` → `🕸`（蜘蛛 → 网）
  - `DataPanel.vue`：线路筛选标签 `🚌` → `🛣`，狂飙选手档位 `⚡` → `🔥`
  - `LineStops.vue`：环形线 `◆ 环形` → `⭕ 环形`，方向 `▲/▼` → `⬆️/⬇️`，极简模式环形 `🔄 环形` → `⭕ 环形`
  - `LinePlan.vue`：方向 `↑/↓` → `⬆️/⬇️`
  - `DataPanel.vue`：方向排序 `↑/↓` → `⬆️/⬇️`
  - 验证：构建通过，单测全 PASS

### 2026-12-16
- **重设计「实时车辆」列表条目 UI**：`LineMap.vue` 原条目把自编号 / 车型 / 所在站点 / MD5 哈希堆在左栏、状态与速度与时间堆在右栏，信息分裂杂乱。改为双层紧凑卡片：上行左「自编号 + 车型」、右「大号车速 + 小号单位」；下行把到离站状态徽标与 📍 所在站点合并为同一视觉组（左），GPS 更新时间弱化到右下角；列表条目隐藏 MD5 哈希（仍保留在悬浮提示/详情中）；新增卡片描边、渐变底与悬停主题色高亮，并同步调整 PC/移动端两套字号。
- **修复实时车辆自编号全部显示「未知」**：`bus-id-dict.json` 生成脚本只遍历了 `bus-number-map.json` 的 `byFull`（含字母的完整编号如 `125G2019`），遗漏了 `byNum` 的系统编号键（如 `3030`）；而上游 `/detailData` 的 `busId = MD5(orgBusId)` 原像正是纯数字 `orgBusId`（如 `2d95666e2649fcfc6e3af75e09f5adb9 = MD5("3030")`），导致实时车辆（含地图车辆/实时线路面板/全市快照）反查全部落空，仅发车时刻因接口直带明文 `orgBusId` 正常。现生成脚本同时纳入 `byNum` 全部 17,529 条系统编号，字典从 18,621 条扩至 36,143 条；`test-busid.mjs` 新增 `2d95666e2649fcfc6e3af75e09f5adb9 → 3030` 回归用例，测试全 PASS；`busId.ts` 的字典地址追加 `?v=2` 避免浏览器沿用旧缓存。
- **新增 `ui` 分支（UI 改进专用）**：从 `BETA` 分出，专用于 UI 部分改进，完成后合并入 `BETA` → `main`。同步更新 AGENTS.md / README.md 分支约定与更新日志。
- **项目文档归入 `docs/`**：根目录 `TODO.md`、`武汉公交实时API接口文档.md` 移入 `docs/`，根目录只保留 `README.md` 与 `AGENTS.md` 两份规约。README / AGENTS 的接口文档引用与目录树同步更新；`docs/CLOUDFLARE-CRON.md` 属部署目录自带说明，保持原位。
- **`scripts/` 按职责细分目录**：33 个脚本从平铺根目录拆为 `scan/`（10 个采集器）、`build/`（3 个资产构建）、`validate/`（2 个校验审计）、`test/`（4 个单测）、`probes/`（8 个页面探针）、`tools/`（4 个运维工具）、`lib/`（3 个共享模块：`_loadRouteClean` / `_geo` / `_validate`）。`auto-collect.mjs` 仍留在 `scripts/` 根（CI workflow 直接调用），`amap-cookie.json` 与 `.stops-sig.json` 原位不动（用户明确保留：前者 CI 读取、后者入库做跨轮次增量基线）。
- **路径依赖全量同步**：脚本内部 `ROOT` 推导由 `'..'` 改为 `'..', '..'`（多下沉一层）、`../src/utils/*.ts` 相对 import 改为 `../../src/utils/*.ts`、`_loadRouteClean`/`_geo`/`_validate` 改为 `../lib/*`；`auto-collect.mjs` 的 16 处子进程路径、`package.json` 19 条 npm script、`vercel.json` 的 `buildCommand`、三个 workflow（`city-snapshot` / `vehicle-ops` / `vehicle-ops-archive`，含 `hashFiles` 缓存键）、README / AGENTS / API 文档全部同步。
- **顺带修复 `npm run test:ops` 长期失效**（TS 迁移遗留，非本次搬迁引入）：① 测试脚本仍在复制 `api/vehicle-ops.js`，该文件已随 TS 迁移删除，改为复制 `api/vehicle-ops.ts` 并以 `.mjs` 扩展名落到临时目录加载（`package.json` 无 `type: module`，`.ts` 会被当 CJS 报错）；② 文案与断言过期——空 `buses` 现在只做过期清理（2 条 DELETE）而非零 SQL，按日表 `speed_count` 已由取最大值改为累加；改为按 `INSERT INTO vehicle_ops` 过滤写入语句并更新断言，11 项全 PASS。
- **仓库杂物清理与运行时状态文件归位**：① `src/utils/settings.ts` 拆分：两张静态选项表（`ACCENT_PRESETS` 约 87 KB、`FONT_OPTS` 约 68 KB）移至新文件 `src/utils/settings-presets.ts`，`settings.ts` 从 228 KB / 4487 行降到 30 KB / 955 行并 import 后原样 re-export（导出值逐项比对：50 个导出键全等，`ACCENT_PRESETS` 1500 档、`FONT_OPTS` 300 档）。② 删除与 `package-lock.json` 重复的 `bun.lock`（workflows 全用 npm），删除文件名拼错且内容重叠的 `src/shime-uni.d.ts`（保留根 `shims-uni.d.ts`）。③ `scripts/.amap-progress.json` / `.changed-lines.txt` / `.busnumber-runtime.json` / `.buspedia-state.json` 统一迁到 `.cache/state/`（改 `scan-routes` / `scan-routes-amap` / `scan-busnumber-api` / `validate-cross` / `validate-routes` / `auto-collect` 的默认路径，`.gitignore` 去重，文档同步），本地已有状态文件已迁移；`auto-collect.mjs` 的 `DATA_PATHS` 不再把 `.cache/state/` 下状态文件列进 `git add`。
- **`src/static` 资产归类**：`img/` 拆为 `img/brand/`（`logo.png`、`logo-cc/hq/ml.svg`、`background.jpg` 共 5 个品牌图）与 `img/map/`（`bus-live-0/1`、`bus-city-0..3`、`bus-city-cluster`、`stop-dot-0/1`、`stop-end-0/1` 共 11 个地图标注图标），删除 3 个全仓库无引用的旧图（`logo-jt.svg`、`bus-live.png`、`stop-dot.png`）；同步更新 `index.html`、`src/manifest.json`、`src/App.vue`、`src/utils/companies.ts`、`LineMap.vue`、`DataPanel.vue`、`LineSearch.vue`、`login.vue` 共 8 个文件的路径引用。`scripts/scan/scan-vehicle-ops.mjs` 的本地输出 `OUT_DIR` 从 `src/static/vehicle-ops` 改为 `.cache/vehicle-ops`（`profile.json` + 日期分片，已 gitignore，不再被 uni-app 原样拷入 `dist`），现有本地缓存已迁移到 `.cache/vehicle-ops/`；`src/static/vehicle-ops/archive/` 月度归档保持原地不动。
- **全仓库代码注释补全 + 100% 注释规范写入 AGENTS.md**：在 `AGENTS.md`「开发规范」新增第 0 条强制规范——全仓库源码注释率 100%，粒度分两类：`.vue` 组件按**函数级注释**（methods/computed/watch/生命周期/普通函数各一条中文注释说明实现功能，template/style 不动），`.js/.ts/.mjs` 按**严格逐行注释**；附编码安全（合法 UTF-8）与 esbuild minify 等价性校验（必须 `IDENTICAL`）要求。本次据此补全全部源码：26 个 `src/utils/*.ts`、2 个 `api/*.ts`、2 个 `deploy/*.js`、33 个 `scripts/*.mjs`、`src/config.js`/`main.js`/`vite.config.js`、16 个 `.vue`（含 `LineMap.vue` 230 个函数、`DataPanel.vue` 77、`map.vue` 51 等，合计约 567 个函数注释）。全部改动为「只插入注释行」，逐文件用 esbuild 压缩原文与改后比对确认 `IDENTICAL`（Vue 另校验 template/style 逐字未变），代码零改动。**顺带修复历史 mojibake**：`scripts/probes/probe-auth.mjs`(12 行)、`test-md5.mjs`(4 行) 的注释在 `f52a2791` TS 迁移时被截断成非法 UTF-8 字节（编辑器回退 GBK 则整片乱码），已从干净的 `b1ad816b` 原文逐行还原；全仓库 234 个文本文件非法 UTF-8 归零。
- **车辆编号还原改用静态字典（大幅提升加载性能）**：基于已有 `src/static/data/bus-number-map.json`（约 18,614 条真实完整编号），生成静态 CMD5 反查字典 `src/static/data/bus-id-dict.json`，前端直接异步加载（~20kb），不再枚举 0~200000 慢速构建。`busId.ts` 改为 `loadStaticDict()` 路径，预置的 7 个已知 ID 仍保留作为超现实编号的快路径；构建耗时从 ~400ms 降至网络拉取 ~100ms，页面渲染无损。生成脚本 `scripts/tools/generate-busid-dict.mjs` 已入库，后续定期重新生成即可。
- **修复发车时刻同车多班次被误合并**：`/detailPlanTime` 返回的是发车班次计划，同一辆车（如 2219）可排多个不同时刻的班次（11:10、11:15），但 `LinePlan.vue` 的 `planKey` 此前只取 `busId`（车辆 MD5），因 `||` 短路丢掉 `planStartTime`，导致同车多班拿到同一个 key——Vue 列表重复 key、环形线去重误删一班、已发标记连带误伤。`planKey` 改为 `busId/自编号 + 发车时刻` 组合，三处统一复用（列表 `:key`、环形线去重、`departedIds`）。数据本身正常，非上游 BUG。
- **新增 boundless/api 统一 API 协议入口并完成前端全量集成**：把武汉公交实时 API 的四个接口（`/line` 线路及站点、`/detailData` 在线车辆实时 GPS、`/detailPlanTime` 计划发车班次、`/station` 站点实时信息）统一为 `boundlessFetch(action, body)` 入口，kebab-case action（`line` / `detail-data` / `detail-plan-time` / `station`）映射到上游路径，响应归一化为 `{ ok, data|error, source, at }`。底层复用现有 `post()` 的三段 base 切换与退避冷却。已完成全量前端集成：`LineMap.vue`（2 处）、`LineStops.vue`（2 处）、`LinePlan.vue`（1 处）、`cityBus.ts`（2 处）、`cityBus.js`（2 处）共 9 个调用点全部切到 `boundlessFetch`，保留原有 try/catch 错误流（`!res.ok` 时 `throw new Error(res.error)`）。现有 `fetchLine` / `fetchRealTime` / `fetchPlanTime` 保留定义供向后兼容。无 Worker、无配置项、无部署步骤。
- **为全部 `src/utils/*.ts` 工具模块补全中文注释**：AGENTS.md 记录 TS 迁移过程中 28 个工具模块的中文注释被丢失（`.js`→`.ts` 时只迁移代码、注释未同步），导致代码可读性大幅下降。本次按正常模式（模块头 + 函数级注释，非严格逐行）为 26 个 `.ts` 文件补回注释共 340 行：`api.ts`、`asset.ts`、`auth.ts`(38)、`avatar.ts`(9)、`busArrival.ts`、`busDir.ts`、`busId.ts`、`busNumber.ts`(12)、`cityBus.ts`(32)、`clipboard.ts`(22)、`companies.ts`、`dropdown.ts`、`favorites.ts`(13)、`geo.ts`、`kdtree.ts`(13)、`lineAsset.ts`(8)、`lineIndex.ts`(15)、`md5.ts`(9)、`osrm.ts`(16)、`pagination.ts`(8)、`panelPos.ts`(11)、`panelResize.ts`(11)、`routeClean.ts`(18)、`settings.ts`(46)、`speedRank.ts`(7)、`xlsx.ts`(11)。所有编辑均为 `//` 行注释的 surgical insert，`git diff` 验证 340 insertions / 0 deletions / 0 code-line 修改，无逻辑、命名、缩进、字符串变更。
- **修复数据中心筛选：静态兜底下公司选项缺失 + 年月筛选无效**：`DataPanel.vue` 的 `tryStatic()`（本地 dev / API 失败回退静态 `profile.json` 的路径）此前调 `rebuildOptions(allDays, [], [])` 给公司 / 线路传空数组，导致筛选下拉只有「全部公司 / 全部线路」；同时静态行经 `normalize(b)` 拿到的是空 `date`，而 `localFiltered` 用 `r.date.slice(0,4)` / `slice(5,7)` 比对年月，`'' !== '2026'` 把行全过滤掉——所以「只有选全部年 / 全部月才有数据，其余年月无效」。修复：从 `localAll` 的实际行提取 `companies` / `lines` 传给 `rebuildOptions`；给每条静态行补 `date = 最新采集日`（`days` 末位，回退 `updated` 前 10 位），使静态档案能在其对应年月下被筛到。生产 API 模式（`getDaily` 的 `EXTRACT(YEAR/MONTH)`）本就正确，实测 `year=2026`→5018、`month=12`→3764、`month=11`→1254 条，未改动。
- **数据中心筛选区 UI：年 / 月拆分为带标签的独立子行**：`DataPanel.vue` 筛选面板原先把「全部年 / 2026 / 全部月 / 01月…12月」混排在同一 `.dp-chips`，视觉上一坨分不清年月。改为两行 `.dp-date-row`，各带「年份 / 月份」标签（`.dp-date-lbl`）+ 独立 chips 容器；补移动端字号覆盖（标签 27rpx / chip 29rpx）。双端实测：390 宽屏与 1309 宽屏下标签与 chip 顶部对齐、间距正常无重叠；本地静态档案选中 2026 / 11月有 20 行、12月 0 行 + 空态，验证筛选真实生效。
- **删除 `src/utils` 下全部 23 个同名 `.js` 副本（`.js`→`.ts` 收尾，构建性能与体积双降）**：此前 24 个工具模块各有 `.js` + `.ts` 两套副本，Vite 默认 `resolve.extensions` 里 `.js` 排在 `.ts` 前，构建时 `.ts` 的 bare import 实际解析到 `.js` 副本（`src/utils/api.js` 缺 `boundlessFetch` 曾直接导致 `build:h5` 报错），且两套是独立模块实例、状态不共享。第一轮（2026-12-16）逐文件比对（剥离 uni 条件编译 + 注释后函数体逐字符）确认语义一致后删除 21 个 `.js`：`api`、`asset`、`auth`、`avatar`、`busArrival`、`busDir`、`busNumber`、`cityBus`、`clipboard`、`dropdown`、`favorites`、`geo`、`kdtree`、`lineAsset`、`lineIndex`、`md5`、`osrm`、`pagination`、`panelPos`、`panelResize`、`speedRank`、`xlsx`。第二轮把剩下 2 个也一并删除（`companies.js`、`routeClean.js`）：`scripts/scan/scan-foreign.mjs` 与 `scripts/_loadRouteClean.mjs` 此前用 `fs.readFileSync + data: URL` 按源码文本载入它们（`package.json` 无 `type: module`，Node 把 `.ts` 当 CJS 会报 `Cannot use import statement outside a module`），现已改为读 `.ts`；对比脚本 `scripts/tools/compare-js-ts.mjs` 确认两者语义等价（`IDENTICAL`）。同步改动：`src/pages/{login,map}.vue`、`scripts/{probe-auth,scan-city-snapshot,scan-org-live,scan-vehicle-ops,test-md5}.mjs` 的导入路径切到 `.ts`；`vehicle-ops.yml` / `city-snapshot.yml` 的 `hashFiles('src/utils/md5.js')` 缓存键改为 `md5.ts`；`README.md` / `AGENTS.md` / `武汉公交实时API接口文档.md` / `scripts/build/build-net-from-assets.mjs` 的引用改为 `.ts`。`npm run build:h5` 通过，`test:md5` / `test:busid` / `test:routeclean` 全 PASS，离线脚本 `data: URL` 载入 `.ts` 验证通过。
### 2026-12-16（UI 圆角优化）
- **全组件 border-radius 提升**：在 `ui` 分支上对 14 个组件/页面做圆角优化，统一提升视觉圆润感。改动仅涉及 `border-radius` 属性值，无逻辑变更：
  - `FloatWin.vue`、`LineStops.vue`、`LinePlan.vue`、`LineSearch.vue`、`LineDb.vue`、`DataPanel.vue`、`SpeedRank.vue`、`map.vue`、`CopyPill.vue`（此前已完成）
  - `LineMap.vue`：补充收尾 30 处遗漏值（`.ctrl` / `.ctrl-back` / `.ctrl-go` / `.fn-logo` / `.rm-mask` / `.rm-item` / `.bus-state` / `.bus-dir` / `.st-chip` / `.ms-track` / `.ms-btn` / `.bottom-bar` / `.bb-item` / `.cc-btn` / `.os-input` / `.os-go` / `.os-row` / `.osr-dir` / `.os-miss` / `.city-legend` 等）
  - `FavPanel.vue`：面板 28→32、底部纹理 0 0 28→32、头像 20→26、列表项 18→24、logo 14→20
  - `FavStar.vue`：按钮 12→18
  - `Signboard.vue`：面板 10→16
  - `login.vue`：字段 20→26、按钮 22→28、图标 9→16
  - 有意保留：`999rpx`（胶囊形）/ `50%`（圆形）/ `border-radius: 0`（全屏或结构分隔）/ 2-4rpx（细线、进度条、色带，半高即最大圆角）
  - 校验：esbuild minify 等价性逐文件比对 JS script 块全部 `IDENTICAL`，代码零改动

### 2026-12-14
- **刷新 README（修正过时引用）**：①`api/` 下 `auth.js` / `vehicle-ops.js` 改为 `.ts`（实际只有 `auth.ts` / `vehicle-ops.ts` + `init.sql`，无 `.js` 副本）；②`src/utils/` 核心工具表统一改用 `.ts`（组件侧真值），并加注「两个页面仍 import `.js`、两份是独立模块实例、状态不跨份共享」的已知坑；③CI 节新增 `GITHUB_TOKEN` 失效告警（2026-12-14 03:20 UTC 起，CF Worker 编排停摆，恢复步骤见 `docs/CLOUDFLARE-CRON.md`）。其余内容与代码现状一致，未改动。
- **修复数据中心两层折叠异常**：①**榜单设置折叠**：此前只收起三组控件，车速榜列表与营运明细仍留在下方，看起来「有一部分内容没被折叠进去」。按用户最终确认的口径——两层折叠**互不隶属**：榜单设置折叠收起榜单维度 / 线路号 / 榜单容量三组控件**以及车速榜列表**（榜单选行区），摘要行常驻；营运明细是独立一层，只受自己标题条的折叠开关控制，不受榜单设置影响。②**营运明细折叠**：分区容器此前是 `display:flex; align-items:center`（row），导致明细表格被挤到标题条右侧同排、折叠后残留半截高度；改为 `flex-direction:column + align-items:stretch`，标题行在上、明细表在下，整条标题栏可点击折叠，表格区 `@click.stop` 避免误触，折叠态收紧留白并去掉底部分割线。③**两层标题字号统一**：截图反馈「榜单设置 / 营运明细」两大一小——根因是 `.rk-ops-sep.dc-section text` 一刀切规则（含移动端 `30rpx !important`）把摘要文字也顶成标题字号。删掉该规则，改由 `.dc-ctl-*` / `.dc-sec-*` 各自控字号：标题 20rpx、摘要 18rpx、箭头 20rpx（移动端 24/22/24rpx），两行完全一致。④**导出按钮移入榜单设置的展开内容**：`CopyPill` 从标题栏 `.dc-head-ops` → `.dc-ctl-head` → 最终放进展开区 `.dc-controls` 末尾的 `.dc-ctl-export-row`（右对齐，「导出当前榜单」轻提示），点胶囊不触发榜单设置折叠；标题栏保留 ▾ 折叠按钮与 ✕ 关闭按钮。⑤**两层标题 UI 彻底统一**：此前榜单设置是无强调条的白底细边框胶囊、营运明细是琥珀底带左侧强调竖条，两行观感不同。现在 `.dc-ctl-head` 与 `.rk-ops-sep` 共用同一套视觉（左侧 4rpx 强调竖条 + `rgba(var(--ac-rgb),0.08)` 底 + 顶/底细边 + 16rpx 圆角 + 同款 margin/padding），内容元素也统一改用共享的 `.dc-sec-ico/.dc-sec-title/.dc-sec-sum/.dc-sec-arrow`（标题 20/24rpx、摘要 18/22rpx、箭头旋转定位），移动端窄屏两行同款收紧；折叠态同样收紧留白去底边。⑥**移除营运明细标题行的摘要文字**：标题「营运明细 · 按日 / 按车辆」后面的「按日 · 加载中 / 已记录 N 次」多余，已删除对应 `<text class="dc-sec-sum">` 与 `opsSummary` computed；折叠箭头改由 `margin-left:auto` 统一靠右（榜单设置行摘要保留不受影响）。⑦**两层标题设计统一**：删掉只作用于营运明细的 `.dc-sec-head:hover{color:#fff}`（造成 hover 与静态态两行颜色不一致）；两行标题/图标强制同一近白色 `#e8edf5 !important`、摘要与箭头同一 `rgba(232,237,245,0.55) !important`，不依赖 `var(--ac-text)` 或父级继承（强调色变量在主题色切换时会被改写）。⑧**尺寸/字重统一**：截图反馈「一大一小、一粗一细」——摘要从 18rpx/常规字重改为与标题完全相同的 20rpx/800（移动端同为 24rpx），层级只靠透明度区分（标题 1.0 / 摘要 0.5）；图标固定 30rpx 宽居中，两行图标与文字起点对齐。验证：SFC 模板/脚本语法校验通过。
- **全市线网「刷新快照」改回本机逐方向重扫**：进入全市线网仍默认只读服务端快照（每 30 分钟由 `city-snapshot.yml` 写入 Neon，零请求成本）；点底栏「🔄 刷新快照」时不再重新 GET 服务端快照，而是由本机调用 `cityBus.ts` 的 `sweepCity()` 对全库线路×方向并发（12）拉取 `/detailData`，进度以百分比显示在控制卡指标格与进度条上。本机全扫失败或一辆未拉到时自动回退服务端快照；切出全市视图会取消剩余方向（已拉到的部分按 `sweepCity` 既有语义存档）。同时去掉强制刷新前清空本地缓存再 sleep 500ms 的旧逻辑（避免服务器失败时连离线兜底都没了）。- **全市线网默认从服务器拉取数据**：重构 `runCity` 方法，统一为从服务器调用 `loadServerSnapshot` 并清除本地缓存，不再兜底本地缓存。用户点击刷新按钮时同样行为，确保获取最新快照。提示语从「本地快照」改为「全市快照」以区分来源。验证：H5 构建通过、`node --check` 通过。
- **数据中心新增两层独立折叠（面板折叠之外）**：用户反馈「折叠」没按预期生效——原以为榜单维度/榜单容量/营运明细可以各自收起。修复：在保留整面板折叠（标题栏 ▾）的基础上，新增两层可独立收起的区域。①**榜单设置**（榜单维度 + 线路号 + 榜单容量）：控制行上方加一条常驻摘要头「🎛 榜单设置 · 单车榜 · 前 10 名」，右侧箭头点击折叠/展开，折叠后只留这一行并显示当前选择摘要（线路榜会附线路号），随时可再展开；键 `whbis:rank-ctl-folded` 本机记忆。②**营运明细**：分区标题条「📋 营运明细 · 按日 / 按车辆」整条改为可点击折叠头，右侧箭头常驻，折叠后只留标题条并显示当前档位与已记录次数摘要（读 `DataPanel.filteredCount` / `mode`），随时可再展开；键 `whbis:rank-ops-folded` 本机记忆。两层折叠均通过 `$emit('fold')` 通知父组件重排占位，与整面板折叠互不干扰。样式对齐全站玻璃风（`rgba(255,255,255,0.04)` 底 + `1px solid rgba(255,255,255,0.08)` 边 + 强调色箭头旋转），窄屏留白收紧、字号走 MOBILE-FONT-BOOST 档位。验证：H5 构建通过、`node --check` 通过。
- **数据中心营运明细全面重设计**：`DataPanel.vue` 按日模式从「堆叠控件+拥挤表格」改造为「分层工具栏+呼吸感表格」。①快捷筛选三档（全部/仅超速/仅调配）从散落 chip 收进同一胶囊容器（`inline-flex + border-radius:999rpx`），视觉上是一组互斥切换而非三枚独立按钮；提示文字右移脱离按钮组。②筛选条与筛选面板统一为胶囊+细边视觉语言（`rgba(255,255,255,0.04)` 底 + `1px solid rgba(255,255,255,0.08)` 边），不再用蓝灰色 `rgba(120,160,220,…)` 与全站玻璃风脱节。③表格行内距 12→16rpx、列间距 12→14rpx，公司徽标列宽 132→140rpx、线路号 100→108rpx、自编号 176→184rpx、车速 132→140rpx，给每列更多呼吸空间；表头 padding 同步对齐。④分页器、详情展开区、空态、排序胶囊条全部统一为「白底 4% + 细边」玻璃风。⑤`SpeedRank.vue` 分区标题条 margin-top 8→20rpx，与上方车速榜拉开明确距离，加底部分割线。移动端字号 boost 同步微调（+1rpx 档位），PC 端零影响。
- **数据中心 UI 对齐修复**：`SpeedRank.vue`（车速榜）控制行的 `align-items: flex-end` 改为 `center`，分组标签字号 19→21rpx、透明度 0.4→0.55，标签与胶囊控件垂直居中对齐；榜单行 `dc-line-unit` 的 `margin-left: -4rpx` 负边距改为 `+2rpx`，消除「337路」数字与「路」字错位；车速色条 `dc-band` 高度 34→42rpx，与 42rpx 车速数字等高，`dc-speed-wrap` 改为 `align-items:center` + `gap:8rpx`，色条/数字/单位/漂移徽标 Baseline 对齐。`DataPanel.vue`（营运明细）：搜索工具栏的 `flex-direction:column` 全局规则曾污染主工具栏（模式分段+统计+导出被竖排堆叠），改为 scoped `.dp-toolbar-search` 选择器，主工具栏恢复 `row + space-between` 横排；真表头 `.dp-head` 与数据行 `.dp-item-head` 的 padding 统一为 `12rpx 8rpx`（原 10 vs 14 错位）；`.dp-cell` 基础规则加 `display:inline-flex; align-items:center`，消除 `<view>` 与 `<text>` 混用导致的格子垂直不对齐。PC 端与移动端均验证通过。
- **全市线网扫描改由服务端后台执行（移除前端定时器）**：原本每位用户进入「全市线网」要各自逐方向拉取 1535 次 `/detailData`（约 1 分钟），且有 ⏱️ 自动跟随（5/15/30 分钟，默认关）——请求量随在线用户数放大、页面关掉就停。现改为服务端后台统一扫描：新增 `scripts/scan/scan-city-snapshot.mjs`（遍历全库方向、保留全量车辆含低速的经纬度，并发 6 + 25ms 防限流，直写 Neon `city_snapshot` 单行表，写库失败非零退出）+ `.github/workflows/city-snapshot.yml`（cron `*/30 * * * *`，直连上游）；`api/vehicle-ops.ts` / `init.sql` 加 `?view=city-snapshot` GET 读 / POST 写（x-api-key 鉴权）。前端 `LineMap.vue` 移除 ⏱️ 定时器、扫描代价弹窗和 `sweepCity` 逐方向扫描，`runCity()` 改为读服务端快照（本地 localStorage 仅离线兜底）；`cityBus.ts` 新增 `loadServerSnapshot()`。与每 5 分钟的营运档案采集（`vehicle-ops.yml`，按自编号聚合、过滤低速、不含经纬度）分工明确、互不影响。验证：H5 构建通过、脚本 Node 20 语法/导入检查通过、`test:md5`/`test:busid`/`test:routeclean` 全 PASS。
- **city-snapshot 改由 Cloudflare Worker 编排触发（GitHub schedule 延迟 3~4 小时不可用）**：最初设计让 city-snapshot 走 GitHub 自带 schedule（`*/30`），不依赖当时已失效的 CF Worker GITHUB_TOKEN。但实测该仓库 GitHub cron 延迟 3~4 小时（vehicle-ops 的 `0 */12` schedule 实际在 03:20/03:57 才触发），30 分钟快照完全不可用；且 CF Worker 的 5 分钟主链路自 03:20 UTC 起也已停摆 4+ 小时。修复：`deploy/cloudflare-cron-worker.js` 从单 workflow 编排扩为**双 workflow 编排**——每 5 分钟触发 `vehicle-ops.yml`（不变），每 30 分钟（`minute%30===0`）触发 `city-snapshot.yml`（新增 `orchestrateCity()`，仅防堆积+dispatch，无需健康对账）；新增 `/trigger-city` 手动探针端点；`wrangler.toml` 与 `docs/CLOUDFLARE-CRON.md` 同步更新。**GITHUB_TOKEN 需用户重新生成 PAT（Actions: Read and write）并 `wrangler secret put GITHUB_TOKEN`**，否则两个 workflow 都不会触发。
- **精简 scripts/ 脚本（42→32）**：删除 10 个已被取代 / 一次性的脚本——过时方案 `backfill-vehicle-ops`（历史回填已完成、数据迁库）、`daemon-vehicle-ops`（常驻轮询被 Cloudflare Worker Cron 取代）、`scan-org`（buspedia 停更，已被 `scan-org-live` 实时反推取代）；一次性诊断探针 `probe-nearest` / `probe-osrm-legs` / `probe-osrm-visual` / `probe-roadfit`（OSRM 几何调试）、`probe-actions` / `probe-citynet` / `probe-map-diag`（临时、README 未收录）。同步删除 `package.json` 的 `scan:org`、`backfill:ops`、`backfill:ops:dry`、`daemon:ops` 四条命令，并清理 README 探针表中对应的 4 行及写文件例外说明。保留 7 个有回归价值的 UI 探针、`validate-routes` 审计工具及全部生产 / 测试 / 共享模块。
- **修复 GitHub Actions 采集连续失败（TS 迁移遗留）**：`vehicle-ops.yml` 从 12-08 起连续 7 次 failure，根因是 `f52a2791`（TS 迁移收尾）把 `scripts/scan/scan-vehicle-ops.mjs` 的中文字符串写成 mojibake、其中引号被截断造成**语法错误**（Node 无法加载，step 6「采集全车营运信息」直接崩），并把 `import { md5 } from '../src/utils/md5.js'` 改成 Actions 的 Node 20 不支持的 `.ts`。修复：`scan-vehicle-ops.mjs` / `scan-org-live.mjs` 用 `f52a2791^` 干净版本恢复（中文正常 + import 回 `.js`）；`test-busid.mjs` / `test-md5.mjs` / `probe-auth.mjs` 的 `.ts` import 一并回 `.js`，并修复 `test-busid.mjs` 同批引入的 mojibake 语法错误。验证：全部 `.mjs` 脚本 `node --check` 通过，`npx node@20 --check` 全通过、Node 20 真实 import 依赖链成功（md5/账号正常）；`test:md5`、`test:busid` 全 PASS。注：CF Worker 的 5 分钟主触发自 12-01 停摆（需在 Cloudflare 后台查 cron/token），本次只修脚本侧。
- **PC 端数据中心面板改为整条标题栏可拖动**：此前面板只有一个约 16×19px 的小 `⣿` 拖柄，用户按直觉拖动标题栏文字区完全无效，视觉上像「固定在打开位置」。现在 `SpeedRank.vue` 把拖动 handle 从 `.rk-grip` 换成整条 `.dc-head`（右侧导出/折叠/关闭区 `.dc-head-ops` 标 `fd-nodrag` 排除），`bindFloatDrag`（`panelPos.ts`/`panelPos.js` 同步）在拖动收尾补一次捕获阶段 click 拦截，避免「拖完顺手把面板折叠了」。**移动端不受影响**：`bindFloatDrag` 在 `max-width:720px` 直接忽略拖动（沿用 FloatWin 策略），不写脏位置、不破坏全页布局。顺带修正 `LineMap.vue` 的 `rankPos` 夹取尺寸（720×460 → 380×600，按 dock 实际宽度），解决宽屏下拖到右侧的面板 reload 后被从 x=848 拽回 x=714 的位置跳变。浏览器实测：1440 宽屏拖标题文字区即移动、拖后不折叠、reload 位置保持；390 宽屏面板仍全页铺满、拖动被忽略、无脏位置写入。

### 2026-12-11
- **界面字体扩充至 300 档 + 按页预载**：`settings.js` / `settings.ts` 的 `FONT_OPTS` 从 106 档扩到 **300 档**（新增 194 档均为真实开源字体包名，走 `@fontsource` CDN 无版本路径 `/400.css`，加载失败自动回退系统字体）。新增档带 `cat` 标签，`map.vue` 的 `filteredFontOpts` 按标签自动归入原分类（系统/手写/宋体/黑体/衬线英文/无衬线英文/等宽/标题/圆融/日文）；每页 20 档共 15 页。`ensureFontPreviews(opts)` 改为**按页预载**（原 300 档全量预载会注入 600+ `<link>` 拖慢首屏），翻页 / 切分类时由 `map.vue` 的 `fontPage`/`fontCat` watcher 传当前页可见档位预载，切档 `applyFont()` 仍单独注入所需 CSS。**主题色本就有 1500 档**（`fillAccentTo1500` 自动生成），已满足并超过 300 档需求，保持不变。浏览器实测：模块导入返回 300/300 唯一 key、194 带分类，编译无报错。
- **移动端字号全局大幅提升（PC 端不变）**：对全部 15 个 Vue 组件 `<style>` 末尾追加统一 `@media (max-width: 720px)` 覆盖块（`MOBILE-FONT-BOOST-20261211` 标记，共 419 条规则），把 ≤28rpx 的小字按 +9rpx 提升档映射（18→27、20→29、22→31、24→33、26→35、28→38rpx 等），用 `!important` 覆盖基础规则与既有媒体查询；目标值取 `max(放大值，源码已有最大值)`，避免误降。覆盖全站：地图控制卡、实时车辆 / 发车时刻、实时线路、线路库、数据中心（车速榜 / 营运明细 / 归档）、收藏、账号设置、高德 Cookie 配置、登录页、仿真站牌、复制按钮等。浏览器实测 390×844 视口下 `.bus-hash` 9→14px、`.org-no` 12→17px、`.seg-tab` ~16.6px，布局未溢出；1440 宽屏字号回落原值，PC 端零影响。

### 2026-12-07
- **实时线路车辆悬停 UI 统一**：横版 `.bchip` 与竖版 `.min-bus-chip` 的原生 `title` 提示改为自绘 `.bus-tip`，与实时车辆（待发车辆）面板同款（方向色徽标 + 编号 + 营运公司，车型 / 所在站点 / 状态 / 坐标逐行对齐）。提示框渲染在组件根节点、用鼠标视口坐标 `clientX/clientY` + `position:fixed` 定位并做右侧/底部边界翻转，避免被浮窗毛玻璃包含块「锁在左上角」。
- **面板顶栏身份组双端定型**：线路号徽章 + 营运公司徽标收进 `.panel-header` / `.plan-head` 内的 `.panel-identity` / `.plan-identity`（`v-if="lineName"` 条件渲染）。手机端（≤720px）标题隐藏、身份组与收藏 / 折叠同排（`nowrap` + `order:0; flex:1 1 auto`），工具栏紧随其下；PC 端通过 `flex-wrap:wrap` + `order:2; flex:0 0 100%` 让身份组独占标题下方整行（恢复改造前视觉，不再挤压标题行）。
- **移动端字号统一放大**：车辆面板与发车时刻卡的辅助文字（18~22rpx 仅 9~11px）统一提到 22~38rpx——自编号 34→38rpx、线路号徽标 22→26rpx、公司圆标 24→28rpx 等（PC 端字号不变）；修复移动端字号规则源码顺序靠后被基础规则覆盖的问题（`.side-col` 前缀提升优先级）。
- **手机端 APP 化重构（仅 ≤720px，PC 布局不变）**：新增底部四档导航（地图 / 线路库 / 收藏 / 我的），选中档用顶部强调色指示条 + 渐变图标胶囊；`FloatWin` 在手机上默认变底部抽屉（拖动把柄、标题精简、避让地图工具条），传 `page-mode` 的线路库 / 收藏 / 账号三窗与全市数据中心改为整页；顶部控制卡收起重复的视图分段与账号胶囊。旧链接 `?view=map|db|fav|city|stops|board|simboard` 全部等价兼容。
- **地图工具条单行化**：手机端 `.bottom-bar` 去掉组名、图标与文字并排、横向滚动，高度由 ~50px 压到 ~39px；`--whbis-bar-h` 实测值包含底部标签栏，地图可绘区与所有贴底面板统一避让。
- **实时车辆 / 发车时刻合并工作台**：手机端 `.side-col` 顶部增加「🚌 实时车辆 / 🕐 发车时刻」分档，两卡互斥显示、共用一张卡壳与把柄，整卡高度 52vh（原两卡 34vh+28vh）；PC 端仍保持原来的两张独立卡。
- **面板折叠功能**：PC 端实时车辆面板和发车时刻面板各自提供「▾」折叠按钮，只收起内容区，标题栏和工具栏保持可见；移动端改为「📥」收起按钮收起整个侧栏。底栏不再提供显示/隐藏按钮。
- **TS 迁移收尾**：`src/utils/` 下 28 个工具模块全部迁移为 `.ts`（`// @ts-nocheck` 兜底，保留纯 JS 语义），`api/` 下 `auth.ts` / `vehicle-ops.ts` 同步上线；12 个 Vue 组件与 `src/App.vue` 的导入路径统一从 `.js` 切到 `.ts`。构建 `npm run build:h5` 验证通过。

### 2026-12-04
- **双击营运公司徽标定位线路库**：`LineMap` / `LinePlan` 的 `.org-tag` 支持双击；`LineDb.vue` 新增 `companyFilter` prop 带 `immediate` watcher 一次性消费；`map.vue` 的 `onGoCompany` 无选中线路时先切地图再提示。
- **地图 / 全市视图合并**：合并为「实时地图」主视图，控制卡内「🛣 线路走向 / 🌐 全市线网」双档按钮切换（`mapMode` 本机记忆），渲染内核零改动。
- **数据中心 UI 重写并集成进全市视图**：改为全市模式内的常驻数据区（概览条 + 档位胶囊卡 + 分组控制行 + 卡片化榜单 + 分区标题），车速榜（含营运明细）、月度归档、自编号查车、导出、筛选、折叠、高度缩放全部保留。
- **底栏按语义分组**：「🔄 数据刷新 / 🎯 地图视野 / 🧭 车辆方向 / 🚏 线路面板 / 📊 全市数据」五组，当前模式只显示对应分组。
- **实时线路 / 仿真站牌面板调整**：仿真站牌独立浮窗撤销，站牌风格走向通过实时线路窗头的「📷 走向图」导出呈现；「完整 / 竖版」两按钮合并为单个 toggle。
- **底图瓦片与走向图 SVG 尺寸归零修复**：移除 `.schematic` 内无属性 `<template>` 包裹（H5 编译为 `display:none` 元素导致三层尺寸 0×0）。
- **发车时刻表跟随方向按钮**：`LinePlan` 新增 `dirFilter` prop（2=双向同屏 / 0=仅上行 / 1=仅下行）。
- **悬停提示重构**：车辆行 `.bus-tip` 与时刻表行 `.plan-tip` 改为自绘结构化提示（替代原生 `title`），定位改用 `clientX/clientY`。

### 2026-12-01
- **数据面板全面升级**：原「车速榜」与「营运明细」合并为统一面板，筛选快捷档常驻、表格直接嵌入车速榜标签，月度归档独立保留；面板加宽适配多列表格，窄屏自动适配。
- **数据面板支持自由缩放**：底部拖拽手柄可改高（仅高度，宽度固定），尺寸记忆在 localStorage，双击手柄复位。
- **移动端刷新间隔选项修复**：展开下拉后选项可正常点击选中，窄屏下拉改为向上展开避免被遮罩拦截。

### 2026-11-30
- 数据面板整合：单车档案并入按日列表，详情展开可查看完整档案；线路筛选扩展至全量线路库。
- 官方计划发车时间接入：车辆列表与详情头部展示计划发车时刻。
- 车辆调配记录完善：跨轮次调配历史不再被覆盖，列表新增调配次数徽标。
- 采集链路修复：直连上游解决 Cloudflare 限速导致的数据空写问题；采集调度升级为编排器模式，支持健康对账与自动重试。
- 到站 / 离站判定优化：统一以官方 `arrived` 字段为权威判据（跨轮跃变），地图、站牌、车速榜、悬浮提示与复制文本全部同步。
- 车辆营运采集间隔调整为 5 分钟（Cloudflare Worker Cron 触发）。
- 地铁换乘标识改为 M 徽章；走向图主线加粗，双轨更清晰。

### 2026-11-27
- 悬浮面板 UI 全站统一：深色玻璃底、顶部发光条、大号标题、圆形图标按钮、胶囊输入框。
- 顶部控制卡重设计：分段页签与账号胶囊同轨，查询键嵌入搜索胶囊，窄屏响应式塌缩。
- 线路详情弹层与数据面板 UI 统一，按钮统一「Emoji + 文字」风格；线路编号徽标主题色化。
- 车辆详情窗重设计：新增遥测主带（车速分档数字 + 速度刻度尺 + 呼吸状态灯），走向行简化为起讫点行程。
- 地图渲染性能优化，大数组跳过 Vue 深度响应式代理。

### 2026-11-26
- 数据面板新增按日记录与历史回填，支持年 / 月 / 日 / 公司 / 线路筛选、记录时间列、车速配色、公司徽标、分页与导出。
- 导出功能支持真实 Excel / 图片文件（手机可用）。
- 账号存储改为数据库 + 本地兜底。
- 移动端三栏对齐、浮窗避让输入卡、线网由站点资产生成；线路库翻页修复。

### 2026-11-24
- 数据面板接入云端数据库（Neon），静态数据兜底。
- 网站部署平台由 GitHub Pages 迁至 Vercel。
- 新增 15 分钟车辆营运采集与数据面板（后调整为 5 分钟）。
- 高德采集主辅方案调整（SSR 为主、linename 为辅）；免 Key Cookie 改为每人使用自己的账号。
- 实时线路并入地图（默认不弹出），移动端响应式适配；皮肤仅保留黑色。

### 2026-11-23
- 底部栏合并视图工具、新增「重扫」统一分发；全市线网视觉分层优化。
- 车速榜支持输入线路号单线查询，失败回退保留上次结果；查无此线给明确提示。
- 高德 KEY 拆双输入框（Web 端 JS API Key + 安全密钥）；采集日志标注站点来源；修复 646 路走向。

### 2026-11-09
- 高德 Key 明文移除，改环境变量 / 密钥注入；新增蔡城 / 木兰 / 汉奇非集团线路统一纳入。

### 2026-11-08 及更早
- 公交站牌仿真图与交互增强；统一滚动条风格；修复面板尺寸记忆持久化。
- 高德网页端站点采集器、POI 采集对齐、自动采集流水线（每日 / 每 12 小时）、断点续跑与备用链路。
- 线路收藏、多档复制、本地账号制、自编号补全与映射修复。

---

## 声明

本项目为技术学习与交流项目，与武汉公交集团及相关营运企业无隶属关系。应用数据来自公开的实时查询接口及高德地图、buspedia、掌上公交等第三方服务，仅供参考，请以官方发布信息为准。
