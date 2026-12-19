# 架构迁移规范：后 uni-app 时代（Vue 3 + Vite + Capacitor）

> **状态**：正式方案 / 执行规范（SOP）
> **分支**：`next/gen-web`（从 `main` 切出，独立演进；`main` / `BETA` 继续现有开发，不受影响）
> **目标**：用可持续、社区活跃的技术栈替代已停止维护的 uni-app，一套代码同时交付 **H5（Web）** 与 **Android App**，并保持 PC / 移动端双端兼容体验。
> **本文件是流程规范**：后续所有迁移工作按本文件规定的阶段、检查点、验收标准执行，不得跳步。

---

## 0. 为什么是这套方案（选型依据与前提）

### 0.1 结论
在**本项目当前约束**下，`Vue 3 + TypeScript + Vite + Capacitor` 是迁移成本最低、收益最明确的方案——它是唯一能"一套代码双端跑、且技术栈完全通用"的路线；Flutter / React Native / Tauri 都要重写 UI，违背资产复用原则。

### 0.2 前提（结论成立的条件）
本结论**仅在本项目满足以下事实时成立**，若前提变化需重新评估：
1. 现有代码是 Vue 3.4 + Vite 5.2 + TypeScript，13 个 `.vue` 组件、28 个 `.ts` 工具模块可复用；
2. 真正交付目标只有 H5 与 Android App，其余十余个小程序/快应用平台包是被动引入、并未使用；
3. H5 端已用 `useNativeMap()` 关闭原生地图，走自绘 Canvas 走向图 + 高德免 Key 瓦片，**不依赖 uni-app 原生地图能力**；
4. 后端（Vercel Serverless + Neon）与采集脚本（`scripts/**`，纯 Node.js）与前端框架无关，可完整保留。

### 0.3 替代方案否决理由
| 方案 | 否决原因 |
|---|---|
| Flutter | UI 需 100% 用 Dart 重写，现有 Vue 组件 / Canvas 走向图 / 工具层全部作废，成本最高；Web 端体验与包体不如原生 Web |
| React Native | UI 需重写为 React，且 Web 端需另起一套（RN Web 体验差），做不到"一套代码双端" |
| Tauri Mobile | 面向桌面优先，移动端生态与成熟度弱于 Capacitor，项目无 Rust 需求 |
| 纯 PWA | 满足不了 Android 应用商店分发与原生能力（相册 / 分享），已被排除 |

### 0.4 Capacitor 是什么
把标准 Web 应用（HTML/CSS/JS）装进一个原生 Android WebView 壳里打包成 APK；通过插件桥接原生能力（剪贴板、文件、分享、相机等）。**H5 与 App 共用同一份构建产物**。由 Ionic 团队维护，社区活跃。

---

## 1. 迁移总原则（强制）

1. **渐进式、可回退**：任何阶段发现问题都能退回上一检查点；禁止"一次性大爆炸重写"。
2. **兼容层优先**：先让旧代码在标准 Web 上原样跑通（§阶段 1），再逐模块下沉替换。
3. **测试门禁**：每个阶段结束必须通过 §3 的验收清单，未通过不得进入下一阶段。
4. **主干隔离**：`next/gen-web` 独立开发，未经明确批准不得合并入 `main` / `BETA`。
5. **提交约定**：遵循 `AGENTS.md`——**未经用户明确要求不得提交 / 推送**。
6. **双端兼容不退化**：现有 `@media (max-width:720px)`、移动端字号提升、APP 化底栏、面板折叠 / 拖动等响应式资产必须原样继承，PC 与移动端体验不得劣化。

---

## 2. 分阶段执行流程（SOP）

### 阶段 0：分支准备 ✅ 已完成
- [x] 从 `main` 切出 `next/gen-web`。
- [x] 建立本规范文档。
- [x] 确认目标平台（Android + H5）、迁移策略（渐进式）、分支名。

**检查点**：分支存在且工作区干净；`main` / `BETA` 无变更。

---

### 阶段 1：搭建标准 Web 骨架 + uni 兼容层
**目标**：让现有 13 个组件 + 28 个工具模块**不改一行代码**就能在标准 Vite 环境跑起来。

**步骤**：
1. 在分支内建立标准 Vite + Vue 3 + TS 工程骨架：`index.html`、`src/main.ts`、`vue-router`、`vite.config.ts`（保留现有代理规则）。
2. 原样复制 `src/utils/`、`src/components/`、`src/pages/`、`src/static/`、`api/`、`scripts/`（先不动内容）。
3. 新建 `src/shims/uni.ts`，用 Web 标准 API 实现 uni 兼容层：
   - `request` → `fetch`（保留三段降级 / 响应判据语义）
   - `getStorageSync` / `setStorageSync` → `localStorage`（值序列化保持一致）
   - `showToast` → 自研深色玻璃 Toast 组件（沿用现有视觉，不用系统白框）
   - `setClipboardData` → `navigator.clipboard` + `document.execCommand` 兜底
   - `reLaunch` / 路由 → `vue-router`
   - `saveImageToPhotosAlbum` → H5 用 `<a download>`，App 用 Capacitor Share/Filesystem（阶段 4 补）
4. 用 `vue-router` 映射两个路由：`/login`、`/map`（含 `?view=`、`?lineCode=` 等 query 兼容）。
5. `#ifdef H5` / `#ifndef H5` 条件编译：暂改为运行时环境判断（Web 环境走 H5 分支）。

**检查点（必须通过）**：
- `npm run dev` 可启动，页面可访问。
- 现有 4 个单测（md5 / busid / routeclean / ops）全 PASS。
- 浏览器手动跑通：登录 → 地图 → 线路检索 → 实时车辆 → 发车时刻 → 收藏。

---

### 阶段 2：逐模块去 uni（工具层优先）
**目标**：把兼容层的使用逐个替换成直接的标准 API，最终删除 `src/shims/uni.ts`。

**顺序（严格按此顺序，每替换一个跑测试）**：
1. `api.ts`（`uni.request` → `fetch` 封装）
2. `settings.ts` / `panelPos.ts` / `panelResize.ts`（storage → localStorage）
3. `clipboard.ts`（clipboard / toast / 图片导出）
4. `lineAsset.ts`（静态 JSON 加载 → `fetch`）
5. 各 `.vue` 组件里的 `uni.showToast` / `uni.getStorageSync` 调用（用 grep 逐一清零）

**检查点**：
- `grep -r "uni\." src/` 结果为空（或仅剩注释）。
- 4 个单测全 PASS；浏览器回归清单（§3）全通过。
- 删除 `src/shims/uni.ts` 后仍能正常构建运行。

---

### 阶段 3：地图与条件编译收尾
**目标**：彻底移除 uni 地图分支，统一为运行时判断。

**步骤**：
1. 移除 `#ifdef H5` / `#ifndef H5` 条件编译块，改为 `isNativeMap()` 运行时判断（默认 false）。
2. H5 与 App 统一走自绘 Canvas 走向图（现有实现已成熟）。
3. 若未来需要 App 原生地图，单独评估 Capacitor 高德插件（属可选增强，不阻塞本方案）。

**检查点**：
- 代码中无 `#ifdef` / `#ifndef` 残留。
- PC / 移动端走向图、车辆点击命中、全市线网均正常。

---

### 阶段 4：Capacitor Android 壳
**目标**：把同一份 Web 构建打包成可安装的 APK。

**步骤**：
1. 安装 `@capacitor/core` / `@capacitor/cli` / `@capacitor/android`；`npx cap init` 配置 appId / appName。
2. `npm run build` 生成 `dist`；`npx cap sync android` 同步到原生工程。
3. `npx cap add android` 生成 Android 项目；配置图标、权限（网络、文件读写）。
4. 用 Android Studio 或 `./gradlew assembleDebug` 出包安装验证。

**检查点**：
- APK 可安装、可启动、首屏正常。
- App 端全链路（同 H5）通过；返回键、状态栏、相册导出 / 分享可用。
- **确认**：若阶段 4 证实 WebView 体验不足，需回到 §0 重新评估——不得强行推进。

---

### 阶段 5：验收与合并
**步骤**：
1. 按 §3 完整验收清单双端逐项打勾。
2. 整理迁移后的 README / AGENTS（更新技术栈、开发命令、部署方式）。
3. 提交 `next/gen-web` 全部改动（**需用户明确要求**）。
4. 用户确认后，合并入 `BETA`（→ `main`），或作为新主干；旧 uni-app 分支归档冻结。

**检查点**：
- 双端验收清单 100% 通过。
- 文档与代码一致。

---

## 3. 验收清单（每阶段与最终必须逐项通过）

### 3.1 自动化测试
- [ ] `npm run test:md5`
- [ ] `npm run test:busid`
- [ ] `npm run test:routeclean`
- [ ] `npm run test:ops`

### 3.2 H5 功能链路
- [ ] 登录（预置账号 / 改密 / 头像 / 会话有效期）
- [ ] 线路检索（搜索联想 / 线路库 / 公司筛选）
- [ ] 实时车辆（刷新 / 详情 / 遥测 / 调配记录 / 导出）
- [ ] 发车时刻（分组 / 折叠 / 导出 / 悬停提示）
- [ ] 收藏夹（增删 / 上限 10 / 双击公司徽标定位）
- [ ] 全市视图（线网 / 快照 / 数据中心 / 车速榜 / 归档）
- [ ] 走向图（Canvas 绘制 / 点击命中 / 📷 导出）

### 3.3 Android（Capacitor）
- [ ] APK 安装 / 启动 / 首屏
- [ ] 同 H5 全链路
- [ ] 返回键 / 状态栏 / 权限
- [ ] 相册导出 / 分享

### 3.4 双端响应式
- [ ] 390×844 移动端：底栏四档导航、面板折叠、字号提升、无溢出
- [ ] 1440×900 PC：顶部分段、浮窗、面板折叠按钮
- [ ] 地图双模式（线路 / 全市）切换

### 3.5 构建与部署
- [ ] Vercel 自动构建 H5
- [ ] Android 出包可安装

---

## 4. 关键约束（迁移中必须遵守）

1. **测试门禁**：阶段未过 §3 不得推进。
2. **提交约定**：未经明确要求不 commit / push（`AGENTS.md`）。
3. **注释率 100%**：新增 `.ts` / `.js` 源码按 `AGENTS.md` 严格逐行中文注释；`.vue` 函数级注释；只加注释不改代码；跑 UTF-8 扫描与 esbuild 等价性校验。
4. **双端兼容**：新功能必须同时考虑 PC 与移动端，`@media (max-width:720px)`。
5. **数据资产**：`src/static/lines/**`、`network.json`、`bus-id-dict.json` 等纯数据文件原样迁移，不重写。
6. **后端不变**：Vercel Serverless + Neon 接口保持原样，Capacitor App 同源请求。

---

## 5. 开放问题（需用户拍板，不阻塞阶段 0-3）

1. **Android 原生地图是否保留**：H5 自绘已够用；若 App 也接受自绘，阶段 4 可完全不接地图插件（推荐）。
2. **是否保留小程序端**：本方案按"仅 Android + H5"设计；若未来要加小程序，Capacitor 不支持，需另评估。
3. **应用商店分发**：是否需要上架（影响签名 / 权限 / 隐私合规配置）。

---

## 6. 当前状态

- 分支：`next/gen-web`（已建立）
- 已完成：阶段 0
- 下一动作：等待用户确认 §5 开放问题 → 进入阶段 1（搭标准 Web 骨架 + uni 兼容层）
