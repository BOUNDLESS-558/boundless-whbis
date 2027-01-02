# AGENTS.md — 武汉公交信息实时查询（WuhanBus）

> 本文件是项目的协作、开发与验证规则真源。开始任何工作前先读完本文件，再按「代码地图」定位模块。

> **★ 强制声明（2026-12-30）**：本文件中的每一项规则、约定、流程与要求，**全部为强制（MUST）**，不存在「建议」「可选」语义；任何一条未落实都视为违规，必须立刻纠正。后续新增条目同样默认强制，标题统一标注「（★ 强制）」。

## 目录

1. [项目概览](#1-项目概览)
2. [分支与协作规范](#2-分支与协作规范)
3. [交付与提交规范](#3-交付与提交规范)
   - [3.2 提交前过时文件检索与清理](#32-提交前过时文件检索与清理)
   - [3.5 UI 分支同步 CI 采集数据](#35-ui-分支同步-ci-采集数据)
   - [3.6 CI 数据文件合并冲突处理](#36-ci-数据文件合并冲突处理)
4. [本地开发与验证](#4-本地开发与验证)
5. [开发规范](#5-开发规范)
6. [架构要点](#6-架构要点)
7. [代码地图](#7-代码地图)
8. [已知约束与坑](#8-已知约束与坑)
9. [目录结构与 TS 迁移](#9-目录结构与-ts-迁移)
10. [更新日志](#10-更新日志)

---

## 1. 项目概览（★ 强制）

**uni-app + Vue 3 + Vite 5** 跨端应用：H5（Web）
- 覆盖全线营运主体：公交集团（JT）、蔡城（CC·C 线）、木兰（ML·P 线）、汉奇（HQ）、新洲（XZ·Z 线）、协力（XL·P 线）、尧康（YK·4308）、江夏（JC·J2xx/J3xx）、盛世通（SS）
- 功能：线路检索、站点查询、实时车辆追踪、走向图、时刻表、全市线网与营运数据
- H5 部署在 Vercel（`https://boundless-whbis.vercel.app/`），`main` push 自动构建

**速查（必记）**
- 没被用户明确要求提交 → **不得** `git add` / `commit` / `push`
- 默认调试地址 → `http://localhost:3337/boundless-whbis/`（不是线上 Vercel）
- UI 相关改动 → 只在 `ui` 分支，且必须保留 PC Web 既有功能
- 所有 CSS 变量 / 常量 → 统一 `--boundless-` 前缀（见 5.13；uni 内置 `--status-bar-height` / `--window-top` 除外）
- Capy 下 → **不安装 Git**，优先 `.bat` / PowerShell / Node 等命令方式
- 改代码前 → 先写实现计划

---

## 2. 分支与协作规范（★ 强制）

### 2.1 分支模型（★ 强制）

远端 `origin = BOUNDLESS-558/boundless-whbis`
- `main`：稳定主干
- `BETA`：开发分支（所有新功能在此开发，验证后合并入 `main`）
- `ui`：**UI 专用分支（★ 强制规范，2026-12-30 重建）**
  - **所有界面（UI）相关的功能修改、样式调整、交互更新，一律只在 `ui` 分支上进行、在该分支验证**；不得直接在 `main` / `BETA` 上改 UI。
  - **UI 分支上的任何改动都必须完整保留 PC Web 端既有功能**（桌面端布局、浮窗、面板、数据能力与交互均不得删除或削弱），移动端重构只作用于窄屏（`@media (max-width: 720px)`）分支。
  - 验证通过后再按「交付约定」合并 `ui` → `BETA` → `main`（仍须用户明确要求提交才执行）。
- **GitHub Pages 已关闭，pages 分支已删除**

### 2.2 多线程 / 多模型并行协作（★ 明确允许）（★ 强制）

- **允许多个 Capy 线程和不同模型同时处理本项目，按功能 / 模块分工并行开发。**
- 每个线程开始前先确认自己负责的文件 / 模块范围，只修改本线程范围内的文件，避免与其他线程互相覆盖。
- 需要改动共享文件（`AGENTS.md` / `README.md` / `package.json` / 公共 `utils` 等）时，先拉取最新内容，改动保持最小，合并时按「交付约定」同步 `main` / `BETA` / `ui` 最新状态。
- 并行线程之间不互相等待或阻塞，各自完成本地验证（单测 / 探针）后再合并；提交与推送仍按「交付约定」，等用户明确要求后执行。

### 2.3 Capy 环境约定（★ 强制）

- **在 Capy 下处理本项目时，不要要求或安装 Git（含 Git for Windows / Git Bash）。**
- 需要执行命令、构建、测试、脚本或文件操作时，**优先使用系统已有的批处理（`.bat` / `.cmd`）、PowerShell、Node 等命令方式**实现所需功能，不依赖 Git Bash。
- 仓库的 Git 操作（提交、推送、分支同步等）仅在用户明确要求且本机已有 Git 时执行，不得为了使用 Capy 而额外安装 Git。

---

## 3. 交付与提交规范（★ 强制）

### 3.1 总原则（最高优先级）（★ 强制）

- **用户没有明确要求提交之前，一律不得执行 `git commit` / `git push` / `git add`（含 `git add -A`）等任何提交或推送动作。**
- 改完代码后默认只做本地改动与本地验证，把结果留在工作区，**等用户明确说出「提交」「推送」「commit」「push」「发布」「上线」等指令**后再按下述流程执行。
- 用户说「改一下」「修复」「移除」「加上」等只表达改动意图时，**不等于**授权提交；不得自行推断为可提交。
- 即使旧约定写着「每次改完自动执行、不再询问」，也以本节为准：自动执行的前提是**用户已明确要求提交**。
- **「提交」的完整语义 = 分支同步 + 推送提交**：本项目中说的「提交」不是单指 `git commit` 一次本地提交，而是指一整套分支同步动作——先 `git fetch origin` 拉取远端最新状态，再 `git merge origin/main` 把 CI 自动采集的资产更新合入本地，然后 `git add -A` + `git commit` 生成合并提交，最后 `git push origin main` 和 `git push origin BETA` 把两个分支都推到远端，确保 `git rev-parse origin/main == origin/BETA`。用户说「提交」时，按此完整流程执行，不得只做本地 commit 就算完成。

### 3.2 提交前过时文件检索与清理（★ 强制）

> **任何 `git commit` / `git push` 动作之前，必须先执行本步骤。未执行即提交视为违规。**

1. **检索已过时 / 无效的文件并删除**，不得带病提交。检索范围：全仓库（排除 `node_modules/`、`.git/`、`dist/`、`android-app/**/build/`）。
   - **过时文档**：`docs/` 下状态为「已完成」「已执行」「已废弃」的报告/计划（如 `FILE-AUDIT-*.md`、`ARCHITECTURE-RESTRUCTURE.md`）、一次性数据分析报告（数据已入库则删）。
   - **过时路径引用**：grep 全仓库有无引用已删除/已迁移的路径（如 `android-app/`、`pages/` 分支、`reports/`、根目录 `plan/`）。
   - **空文件 / 孤立脚本**：`scripts/` 下 0 字节文件、被 CI / package.json / 其他脚本零引用的死代码。
   - **`.gitignore` 陈旧条目**：指向已不存在的路径的忽略规则（如根目录 `plan/` 已迁入 `docs/plan/` 却未同步更新）。
   - **临时产物**：`.log`、`.tmp-*`、`%TEMP%/edge-xxx-prof/`、探针脚本、截图缓存。
2. **确认 `git status` 中不含上述过时文件**后方可继续提交流程。
3. 本步骤与 3.3 提交流程为串联关系：先执行本节检索清理，再进入 3.3。

### 3.3 提交流程（仅在用户明确要求提交后执行）（★ 强制）

1. **同步 README.md**
   - 在 `README.md` 的「更新日志」顶部新增当天日期条目（已有就合并），写明本次改动要点。
   - **不要新建或维护单独的更新日志文件（如 CHANGELOG.md）**，所有更新日志统一写在 `README.md` 中。
   - README 与代码冲突时**以代码为准**，但 README 不能落后。

2. **提交并推送两分支**
   ```bash
   git fetch origin
   git merge origin/main          # 如有资产冲突：git checkout --ours -- <file>
   git add -A
   git commit -m "feat: 描述"
   git push origin main
   git push origin BETA
   ```
   - `main` 和 `BETA` 最终必须同步（`git rev-parse origin/main == origin/BETA`）。
   - **远端有更新时先拉取再提交**：commit 前必须先 `git fetch origin` 并 `git merge origin/main`，把 CI 自动采集的资产更新合入本地，否则 push 会被 reject（`fetch first`）。

3. **推送前处理 CI 采集分叉**
   ```bash
   git fetch origin
   git merge origin/main
   # 如有资产文件冲突：git checkout --ours -- <file>
   git add -A
   git commit -m "Merge origin/main: 自动采集更新"
   git push origin main
   git push origin BETA
   ```

4. **收尾验证**
   - 检查 `git status` 工作区干净。
   - 清理临时探针、`%TEMP%/edge-xxx-prof` 目录。

**部署**：Vercel 监听 `main` push 自动触发构建（见 `vercel.json`），**无需手动部署**。

### 3.4 网络受限时的分支同步（git 通道不可达）（★ 强制）

若 `github.com:443` 不可达（报错 `schannel: failed to receive handshake` / `Connection timed out` / `TLS connect error`），但 `api.github.com` 可访问：

1. **先确认要同步的提交已经在远端某个分支上**（例如 `BETA` 已 push 成功）。API 只能引用远端已存在的对象，不能上传本地新对象。
2. 用 API 读取远端引用与 `main` 最新提交：
   - `GET /repos/{owner}/{repo}/git/ref/heads/main`
   - `GET /repos/{owner}/{repo}/commits/{sha}`（确认最新提交是「数据: 自动采集更新 … [skip ci]」这类可被本地版本覆盖的采集提交）
3. 创建合并提交（文件树保持本地版本，父提交为远端 main + 本地 HEAD）：
   - `POST /repos/{owner}/{repo}/git/commits`
   - body：`{ "message": "Merge remote-tracking branch 'origin/main' into BETA", "tree": "<本地 git rev-parse HEAD^{tree}>", "parents": ["<远端 main sha>", "<本地 HEAD sha>"] }`
4. 快进两个分支引用：
   - `PATCH /repos/{owner}/{repo}/git/refs/heads/main`，body `{ "sha": "<合并提交>", "force": false }`
   - `PATCH /repos/{owner}/{repo}/git/refs/heads/BETA`，同样 body
5. 核对 `main` 与 `BETA` 指向同一个 sha。

**凭据**：token 可用 `git credential fill`（输入 `protocol=https`、`host=github.com`）从系统凭据管理器读取，**绝不打印、绝不写入仓库**。
**限制**：该方式只适合「提交已在远端、只是分支引用落后」的场景；若本地有新提交，仍需先恢复 git 通道（或改用 blob/tree API 逐文件上传，成本高）。
**副作用**：更新 `main` 引用等同一次 push，会照常触发 Actions 与 Vercel 部署。

### 3.5 UI 分支同步 CI 采集数据（★ 强制）

> **适用场景**：`origin/main` 有新的 CI 自动采集数据更新（「数据: 自动采集更新 … [skip ci]」），但 `origin/ui` 未同步。由于所有界面改动必须在 `ui` 分支进行（§2.1），CI 数据需先合入 `ui`，再随 `ui` → `BETA` → `main` 传播。

**流程**（按顺序执行）：

1. **拉取远端**：`git fetch origin`。
2. **检查 `origin/ui` 状态**：
   - `git log --oneline origin/ui -1` 与本地 `ui` 比对。
   - 若 `origin/ui` 与本地 `ui` 同 commit → 无需处理 `origin/ui` 冲突，直接进入步骤 3。
   - 若 `origin/ui` 有新 commit 且涉及 CI 数据文件冲突 → 按 §3.6 处理。
3. **在 `ui` 分支上合入 `origin/main`**：
   - `git checkout ui`
   - `git merge origin/main`
   - 若为快进（`origin/main` 是当前 `ui` 的后代）→ 无冲突，直接完成。
   - 若非快进且有 CI 数据文件冲突 → 按 §3.6 处理。
4. **推送 `ui`**：`git push origin ui`。
5. **快进 `BETA` 和 `main`**：
   - `git checkout BETA && git merge --ff-only <ui-commit-sha>`
   - `git checkout main && git merge --ff-only <ui-commit-sha>`
   - `<ui-commit-sha>` 为 `ui` 分支当前 HEAD（`git rev-parse ui`）。
6. **推送 `BETA` 和 `main`**：`git push origin BETA && git push origin main`。
7. **验证一致性**：`git rev-parse origin/ui origin/BETA origin/main` 三个 sha 必须相同。

**注意**：若 `BETA` 或 `main` 有非 CI 数据的独立提交（不在 `ui` 分支上），不能直接快进，需按 §3.3 标准流程处理。

### 3.6 CI 数据文件合并冲突处理（★ 强制）

> **适用场景**：CI 自动采集流程提交的数据资产与本地改动产生合并冲突，需按文件类型决定取舍策略。

**冲突文件分类与策略**：

| 文件类型 | 路径模式 | 策略 | 理由 |
|---|---|---|---|
| CI 采集数据 | `src/static/lines/*/*.json` | `--theirs` | 远端为最新采集版本，本地不应保留过时数据 |
| CI 采集数据 | `src/static/data/bus-id-dict.json` | `--theirs` | 远端包含最新学习结果 |
| CI 采集数据 | `src/static/net/network-foreign.json` | `--theirs` | 远端为最新采集版本 |
| CI 采集数据 | `reports/*.json` | `--theirs` | 远端为最新采集版本 |
| CI 采集数据 | `scripts/.stops-sig.json` | `--theirs` | 远端为最新站点签名基线 |
| 代码 / 配置 | `src/**/*.ts`、`src/**/*.vue`、`api/*.ts` | `--ours` | 本地手工修复优先 |
| 配置 | `package.json`、`vercel.json`、`.gitignore` | `--ours` | 本地配置优先 |
| 文档 | `README.md`、`AGENTS.md`、`docs/**` | 手动合并 | 以代码为准，README 不能落后 |

**操作命令**：

```bash
# CI 数据文件取远端最新版本
git checkout --theirs \
  src/static/lines/*/*.json \
  src/static/data/bus-id-dict.json \
  src/static/net/network-foreign.json \
  reports/*.json \
  scripts/.stops-sig.json

# 代码 / 配置文件保留本地版本
git checkout --ours \
  src/**/*.ts \
  src/**/*.vue \
  api/*.ts \
  package.json \
  vercel.json \
  .gitignore

git add -A
```

**例外处理**：若本地对 CI 数据文件有重要手工修复（如路线清洗 `snapped=false`、站点校正），`--theirs` 会丢弃这些修复。此时应：
1. 先取远端版本（`git checkout --theirs`）。
2. 在远端版本上重新应用手工修复。
3. 确认无误后 `git add`。

**验证**：冲突解决后，确认 `git status` 无未解决冲突，且 CI 数据文件内容与 `origin/main` 一致。

---

## 4. 本地开发与验证（★ 强制）

### 4.1 快捷命令（★ 强制）

```bash
npm install
npm run dev:h5        # http://localhost:3337/boundless-whbis/，H5 开发模式
npm run build:h5      # → dist/build/h5（本地构建验证；生产部署由 Vercel 自动完成）
npm run test:md5      # MD5 单测
npm run test:busid    # 车辆编号还原
npm run test:routeclean # 站点序列清洗回归
npm run test:ops      # 营运信息写库回归
```

> **注意**：日常验证**不要主动构建**，除非用户明确要求出包或使用探针时。用 `dev:h5` + 单测即可。

### 4.2 调试地址默认约定（★ 强制）

- 用户没有明确指定「线上」「生产」「正式站」「Vercel」等环境时，**一律默认指本地开发服务 `http://localhost:3337/boundless-whbis/`**（`npm run dev:h5`）。
- 预览、验证、对比界面效果、描述页面现状时，都以本地 3337 为准，**不得默认指向** `https://boundless-whbis.vercel.app/`。
- 只有用户明确说出线上地址或线上环境时，才使用 Vercel 线上站点。

### 4.3 浏览器自动化测试（CDP 探针，★ 强制）

- **所有需要浏览器验证的功能改动，都必须编写或运行 CDP 探针进行自动化测试。**
- 探针位于 `scripts/probes/`，通过 Node.js 无头 Edge CDP 连接本地开发服务器（`http://localhost:3337/boundless-whbis/`）执行。
- 共享基础设施由 `probe-lib.mjs` 提供，包括 `launchBrowser`、`awaitCDP`、`createCDP`、`setupPage`、`shot` 等工具。
- 登录态可通过 `probe-auth.mjs` 注入；探针 **不产出任何文件**，只用日志输出验证结果。
- 典型用法示例：`node scripts/probes/probe-xxx.mjs`（端口、地址在探针中固定）。
- **提交前必须运行对应的探针**，确保线上状态与预期一致；运行失败需修复代码或探针。
- 浏览器安装位置固定为 `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`，Windows 环境默认安装。

---

## 5. 开发规范（★ 强制）

### 5.1 先制定实现计划，再进行代码修改（★ 强制）

- **实现任何新功能 / 改动之前，必须先制定实现计划，计划明确后再动代码。**
- 计划须至少写明：① 功能目标与改动范围；② 受影响的文件 / 模块清单；③ 技术方案（关键结构、函数、数据流变化）；④ 验证方式（`dev:h5` 本地验证 + 相关 `npm run test:*` 回归）；⑤ 风险点（含 PC / 移动端双端兼容，见 5.3）。
- 计划以简明形式向用户呈现；简单修复（单点 bug、文案 / 注释微调）可简化为一两句话的方案说明，但「先计划、后动手」的步骤不可省略。
- 用户在指令中已给出明确实现步骤时，直接按用户步骤执行，无需再另行制定计划。
- 计划阶段不得修改任何代码文件；提交时机仍按「交付约定」执行。

### 5.2 代码注释率 100%（★ 强制）

- **全仓库源码的注释率必须达到 100%**：范围含 `src/utils/*.js|*.ts`、`src/components/*.vue`、`src/pages/**`、`src/App.vue`、`src/config.js`、`src/main.js`、`vite.config.js`、`api/*.ts`、`deploy/*.js`、`scripts/**/*.mjs`。
- **粒度分两类**：
  - **`.vue` 组件采用函数级注释**：在每个函数（methods / computed / watch / 生命周期钩子 / 组件内普通函数）定义前加一条中文注释，描述该函数的实现功能。`<template>` 与 `<style>` 区块不做逐行注释（保持现状）。
  - **其余源码（`.js` / `.ts` / `.mjs`）采用严格逐行**：每一行代码前都要有一条中文注释，覆盖 import、变量声明、分支、循环、函数定义、每个对象属性行、每个数组元素行、return、export 等。已有注释行、空行不重复加。
- **只加注释，不改代码**：绝不改动任何变量名、缩进、字符串字面量、逻辑；注释与代码冲突时**以代码为准**。
- **编码安全**：注释必须写入合法 UTF-8；历史上 `f52a2791` 曾把注释里的全角标点截断成 `?` 产生非法字节（`E3 80 3F` 等），编辑器回退 GBK 解码会让整片中文乱码。收尾必须跑 `.tmp-utf8-scan.cjs`（或 `TextDecoder('utf-8',{fatal:true})`）确认全仓库非法 UTF-8 = 0。
- **等价性校验**：每改完一个文件，用 esbuild `transformSync(src,{loader:'ts'|'js',minify:true,legalComments:'none'})` 分别压缩 `git show HEAD:<file>` 原文与当前文件后逐字节比对，必须 `IDENTICAL` 才算完成。`.js` / `.mjs` 必须用 `js` loader（用 `ts` 会误报）。
- **新增工具模块优先写 `.ts`**（见 5.5），注释同样按本条逐行补齐。

### 5.3 双端兼容性（PC + 移动端）（★ 强制）

- **以后设计开发的新功能，必须同步考虑 PC 端和移动端的双端兼容性。**
- 必须保证 PC 端功能能在移动端完整呈现且操作流畅。
- **移动端屏幕有限**：涉及布局 / 面板 / 浮窗的功能，开发前先评估移动端是否塞得下，必要时做响应式适配或折叠 / 抽屉化处理。
- 窄屏判定：`@media (max-width: 720px)`。

### 5.4 皮肤（★ 强制）

- **仅保留黑色皮肤（默认），移除白色皮肤和「跟随系统」选项。**
- `src/utils/settings.js` 的 `SKIN_OPTS` 仅含 `{ key: 'dark', label: '黑色' }`
- `resolvedSkin()` / `applySkin()` / `watchSystemSkin()` / `setSkin()` 均简化为仅深色逻辑。

### 5.5 TS / JS 混用规范（★ 强制）

- **新增工具模块优先写 `.ts`**（`// @ts-nocheck` 兜底，保留纯 JS 语义）。
- **Vue 单文件组件仍用 `<script>`（无 TS）**，因为 uni-app 工具链对 TS 组件支持有限。
- 现有模块（`src/utils/*.js`）在逐步迁移至 `.ts`（`src/utils/*.ts`）。
- 代码兼容性：`.ts` 文件中写纯 JS 语义，`// @ts-nocheck` 允许裸奔。

### 5.6 界面与面板规范（★ 强制）

- **视图体系**：顶层分段 `NAV_KEYS = ['map','db','fav']`（`VIEW_KEYS` 另含 `city/stops/board/simboard` 仅作 URL 兼容，落到地图底座并展开对应面板 / 模式）。
- **实时地图与全市公交已合并**：`mapMode: 'line'|'city'` 是唯一判据。
- **数据中心（`SpeedRank.vue` 承载，2026-12-04 起为全市视图内集成区）**：
  - 仅全市模式可见并就地集成：`LineMap.vue` 的 `v-if="cityOn && rankOpen"`，`.city-data-dock` 定位。
  - 底栏五组按语义分组：🔄 数据刷新 / 🎯 地图视野 / 🧭 车辆方向 / 🚏 线路面板 / 📊 全市数据。
- **线路内容面板（2026-12-04 起为单张实时线路浮窗）**：
  - 现在只有一张浮窗（`map.vue` 内一个 `FloatWin`）。
  - 🚏 **实时线路**（`stopsOpen`）：`LineStops` 组件，窗头 toggle 按钮切换「完整 / 竖版」。
  - 底栏「线路面板」组只有一个「实时线路」按钮（2027-01-02 起合并）：点一次同时开合实时线路浮窗与右侧栏（实时车辆 + 发车时刻，`busPanelsOpen`），再点一次全关；由 `LineMap.toggleLinePanels()` 统一处理。
  - 仿真站牌已撤销：站牌风格走向通过实时线路窗头的「📷 走向图」导出呈现。
  - 左侧隐藏按钮（右上角已有 ✕ 时底部不再放「关闭」按钮）。
- **移动端响应式**：
  - `LineSearch.vue`：≤720px 时视图分段凹槽横向滚动。
  - `FloatWin` 的 `resizeAxis` 默认 `'both'`，拖动后写入 localStorage。
  - 刷新下拉移动端层级：窄屏 `.side-col` 基础 z-index 18，低于 `.rm-mask` 19；展开期给 `.side-col` + `.refresh-wrap` 加 `menu-open` 并把 z-index 提到 28/30。
- **面板折叠（PC 端专用）**：
  - PC 端实时车辆面板（`.panel`）与发车时刻面板（`.plan-side`）各自在标题行右侧提供 **▾ 折叠按钮**（`.panel-fold-btn` / `.plan-fold-btn`）。
  - 单击只收起该面板的内容区（`.panel-body` / `.plan-body`），**标题栏与工具栏保持可见**。
  - 移动端由 CSS 隐藏 PC 折叠按钮，改用面板标题行内的 **📥 收起按钮**（`.panel-hide-btn`）收起**整张侧栏**（`panelCollapsed` → `.side-folded`）。
  - **底栏不再提供面板显示 / 隐藏按钮**。
- **手机端 APP 化导航**：
  - ≤720px 出现底部四档导航 `app-tabs`：🗺 地图 / 📚 线路库 / ⭐ 收藏 / 👤 我的。
  - 复用已有的 `view` / `accountShow` 状态与 `switchView` / `onAccount` 方法。
  - PC 端 `app-tabs { display: none }`，保持原有顶部分段 + 浮窗布局不变。
- **面板定位与折叠（`src/utils/panel.ts`，合并自 `panelPos.js` + `panelResize.js`）**：
  - `readPanelPos(key)` / `writePanelPos(key, pos)`：存视口绝对坐标 `{x, y}`，键前缀 `whbis:panel-pos:v1:`。
  - **只在真的拖动过才写入**；默认居中 / 贴底态不落盘。
  - `bindFloatDrag(handle, panel, onDrag)`：只按标题栏 grip 拖，面板本体不拖动；`fd-nodrag` 排除内部按钮。

### 5.7 高德采集：SSR 为主、linename 为辅助（★ 强制）

- **主方案 = SSR**（`scan-poi-newbus.mjs`，`ditu.amap.com/ssr/api`，免 Web 服务 Key、仅需 Cookie）
  - `--overwrite` 覆盖 `route + stops`，是最终落盘权威数据源。
  - 覆盖时写 `source: 'amap'` + `row.amap.primary = 'newbus'`。
  - 站点 `stopId` 是高德 POI id（`poiid2`）而非 BV 前缀。
- **辅助方案 = linename**（`scan-routes-amap.mjs`，需 `AMAP_KEY`）
  - `auto-collect.mjs` 用 `--retry-unmatched`（不带 `--force`），只补台账未完成 / SSR 未命中的线路。
  - 不再全量覆盖 SSR 数据。
- **判据兼容**：`scan-routes-amap.mjs` 的 `isAmapStops()` 已认 `primary === 'newbus'` 为已转换，避免误采。
- **限流**：`--batch-size` 默认 3（每 3 条线暂停 3×DELAY）；`queryAmap()` 内 3 次重试 + 退避。

### 5.8 采集频率（★ 强制）

- **地图站点数据**：Actions 每 12 小时一次（cron `0 */12 * * *`）。
- **全市车辆快照**：Actions **每 30 分钟一次**（`city-snapshot.yml`，由 Cloudflare Worker 编排器经 `workflow_dispatch` 触发，2026-12-14 起）
  - 全库线路×方向拉 `detailData`（并发 6 + 25ms 延迟防限流），保留【全量】车辆（含静止 / 低速）的经纬度。
  - 直写 Neon `city_snapshot` 单行表（不 git commit）；前端全市视图默认只读这份快照，不再逐方向拉取 1535 次；点「刷新快照」时例外，由本机 `sweepCity()` 逐方向重扫。
  - 触发链路：CF Worker Cron `*/5` → `minute%30===0` 时触发 `city-snapshot.yml`；GitHub schedule `*/30` 仅作兜底（高峰延迟 3~4 小时，不可靠）。
  - **GITHUB_TOKEN 自 2026-12-14 03:20 UTC 失效**，需重新生成 PAT（Actions: Read and write）并 `wrangler secret put GITHUB_TOKEN`。
- **车辆营运数据**：Actions **每 5 分钟一次**（Cloudflare Worker Cron 经 `workflow_dispatch` API 触发）
  - 由于是即时触发而非 GitHub 自带 schedule，单轮采集约 70~80s。
  - 3 分钟间隔彻底避免堆积 / 取消（1 分钟间隔实测约 26% 轮次 cancelled）。
  - Worker 另有「运行中不重复触发」保护。
  - 全库线路×方向拉 `detailData`（并发 16），**直写 Neon 数据库**（不 git commit）。
  - 过滤低于 `OPS_MIN_SPEED`（默认 40km/h）的车辆，按自编号聚合超速 / 发车 / 调配档案。

### 5.9 免 Key Cookie（每人用自己的高德账号）（★ 强制）

- 前端：`src/pages/map/map.vue` 设置面板「免 Key Cookie」分区。
- 桥梁：`scripts/amap-cookie.json`（cookie 字段），CI 优先读该文件注入 `AMAP_WEB_COOKIE`，留空则回退 Secrets。
- 分区键：`ACCT_SECTION_KEYS` 已把「线路走向 map」与「免 Key Cookie cookie」合并为单一 `amap` 分区。

### 5.10 临时文件清理（★ 强制）

- **功能实现 / 验证完成后，必须清理本次产生的全部临时文件**：临时脚本、测试探针、`.log`、`.tmp-*`、截图缓存、`%TEMP%/edge-xxx-prof` 目录等，不得留在仓库或工作区。
- 浏览器探针一律不写文件，只用日志输出；确需临时文件时放到系统临时目录，结束后立即删除。
- 提交前确认 `git status` 中不包含任何临时文件（见 3.3 收尾验证）。

### 5.11 编写 API 时使用 Context7（★ 强制）

- **编写或修改接口 / SDK / 第三方库调用（`api/**`、`src/utils/api.ts` 及其他 API 封装）前，必须先用 Context7 查询目标库的最新官方文档 / API 参考。**
- 按 Context7 返回的文档核对方法签名、参数、返回值与版本要求后再落代码；不得凭记忆猜测 API。
- 涉及依赖升级或废弃 API 时，同样先用 Context7 确认兼容性；无法使用 Context7 时须说明原因并改查官方文档。

### 5.12 多次返工时的 `/pua` 技能（★ 强制）

- **同一功能多次实现仍无法让用户满意（超过 5 次），或用户明确要求时，必须调用 `/pua` 技能包**，重新梳理问题与方案后再继续，不得机械重复尝试。
- 调用前先在回复中说明触发条件（已尝试次数或用户明确要求），调用后按该技能流程执行。

### 5.13 CSS 变量 / 常量命名（★ 强制）

- **所有 CSS 自定义属性（CSS 变量 / 设计令牌常量）必须带 `--boundless-` 前缀**，不得出现裸名变量（如 `--ac`、`--m-bg`、`--sheet-peek`、`--panel-w`）。
- 覆盖范围（改名必须同一处同步，缺一即断样式）：
  - `<style>` 区块里的变量定义与 `var(--boundless-xxx)` 引用；
  - 模板内联样式 `:style="{ '--boundless-xxx': ... }"` 与 JS 里的 `el.style.setProperty('--boundless-xxx', ...)` / `getPropertyValue`；
  - `src/utils/settings.ts` 的主题色 / 字体变量族（`applyAccent` / `applyFont`）；
  - `index.html` 内联脚本写入的 `--boundless-app-bg-image`。
- 命名示例：`--ac` → `--boundless-ac`，`--ac-rgb` → `--boundless-ac-rgb`，`--ac-2` → `--boundless-ac-2`，`--app-font` → `--boundless-app-font`，`--app-bg-image` → `--boundless-app-bg-image`，`--m-*` → `--boundless-m-*`，`--sheet-peek` → `--boundless-sheet-peek`，`--whbis-*` → `--boundless-whbis-*`。
- **例外（不得改名）**：uni-app 运行时注入的内置变量 `--status-bar-height`、`--window-top`，以及 CSS 原生函数 `env(safe-area-inset-*)`。
- 新增变量时直接写 `--boundless-` 前缀；类名同理沿用 `boundless-` 前缀（与 5.6 的类名隔离约定一致）。

---

### 5.16 文档同步与过时描述清理（★ 强制）

- **任何改动合入前（本地提交前）必须同步更新文档**：`README.md`（功能特性 / 技术栈 / 项目结构 / 更新日志）、`AGENTS.md` 的代码地图与相关规范，必须与当前代码一致。
- **移除已过时的技术描述与功能描述**：一旦某个模块 / 客户端 / 工具 / 分支 / 功能被删除或合并（例如已移除的原生 Android 客户端、已合并的 utils 模块），必须立刻从 README、AGENTS.md 的正文里删掉对应描述、徽章、架构图节点、目录树行、构建命令与表格行，**不要**只在更新日志里补一句就算完成。
- 判断标准：文档里出现的路径、命令、模块名、平台说明，都要能在仓库里找到对应实现；找不到的一律删除或改写。
- 历史更新日志条目可以保留（属于历史记录），但正文（项目简介 / 功能特性 / 技术栈 / 架构 / 快速开始 / 项目结构 / 代码地图）不得保留已不存在的技术或功能。

---

## 6. 架构要点（★ 强制）

### 6.1 页面与视图（★ 强制）

- **页面只有 `login` 和 `map` 两个**（`/pages/login/login`、`/pages/map/map`）。
- `map` 页靠 URL query `view` 切档：
  - `NAV_KEYS = ['map','db','fav']`（地图 / 线路库 / 收藏）为顶部分段。
  - `VIEW_KEYS` 另含 `city/stops/board/simboard` 仅作旧 URL 兼容（落到地图底座并展开对应面板 / 模式）。

### 6.2 地图与走向图（★ 强制）

- **地图双模式（判据 `useNativeMap()`）**：统一自绘走向图（Canvas 2D / SVG），无需地图 Key。
- 官方轨迹由 `routeMatchesStops()` 校验（平均偏离 <900m 且 >1.5km 站点占比 <25%）。
- **走向图底座**：
  - **底图**：`.tile-layer` 用 `<image>` 拼高德标准瓦片（免 Key、GCJ-02、256px），叠 `.tile-shade` 暗蒙版。
  - **走向**：静态资产优先（`src/static/lines/**`，`utils/lineAsset.js` 懒加载，不进 bundle）。
  - 清洗规则 `utils/routeClean.ts` 唯一真源，回归 `npm run test:routeclean`。
- **方向配色**（全站唯一真源 `LineMap.vue` 的 `DIR_STYLE`）：
  - 上行青蓝 `#06B6D4`/`#22D3EE`，下行玫红 `#F43F5E`/`#FB7185`（色盲友好），环线紫罗兰。
  - 上下行同屏必须分轨（SVG 投影各偏 3.5px，原生 `offsetPolyline()` 各偏 14m）。
  - ⚠️ `#06b6d4` 已被征用为上行色，别当普通信息色。

### 6.3 接口协议（三条铁律）（★ 强制）

后端 `https://customized.wuhanbus.com/gps-resapi/wechat/bus`，完整文档见 **`docs/武汉公交实时API接口文档.md`**。

1. 必须 `POST + application/json`，GET 不支持。
2. **`openId` 必须放请求头**；放 query / body 返回 `90001`。值不校验——`src/config.js` 任意非空字符串即可。
3. `/line` 传 `lineCode`，`/detailPlanTime`、`/detailData` 传 `lineId`（用错报 `3014`）。格式 `{cityCode}-{线路号}-{方向0|1}`，由 `buildLineCode()` 生成。

- **响应判据**：`payload.success === true && payload.msg.code === '20000'`（`api.js` 的 `post()`）。
- **方向怪癖**：响应 `direction` 与请求方向**相反**，一律以请求编码 / `stopDetailList` 顺序为准。
- **到站 / 离站判定**：`/detailData.arrived` 是快照状态（`'1'` 在站 / `'0'` 行驶）而非事件，统一走 `src/utils/busArrival.js` 的 `annotateArrival()`。

### 6.4 请求 base 三段切换（★ 强制）

- H5 dev：`/api` 代理（vite）。
- H5 prod：`APP_CONFIG.apiPrimary`（Vercel 同域转发 `/bus-api/*`）→ `APP_CONFIG.apiProxy`（Cloudflare Worker 反代）→ `DIRECT_BASE`（直连）。
- App：直连 `DIRECT_BASE`。

### 6.5 车辆编号还原（★ 强制）

`busId.ts`：`busId = MD5(自编号)`，直接加载预生成的静态字典 `src/static/data/bus-id-dict.json`（~18.6K 条真实编号）。
- 异步加载字典（`uni.request`），加载期间 `decryptBusId()` 返回 null，页面用 `onBusIdReady(cb)` 二次刷新。
- 预置 7 个超现实编号的已知 ID 作为快路径（即使在字典未就绪时也能返回）。
- 生成脚本 `scripts/tools/generate-busid-dict.mjs` 基于 `src/static/data/bus-number-map.json` 同步生成静态字典。
- 8 位掌上公交编号并非 MD5 前缀截断，由 `scripts/scan/learn-bus-ids.mjs` 通过位置配对学习并回写 `bus-id-dict.json`（`daily-collect.yml` 自动执行）。

### 6.6 本地账号（`auth.js`）（★ 强制）

- 预置账号制，默认口令 = `genPass(账号)`（确定性 md5 派生，不落地）。
- 用户改密只把 `hashPass(账号, 新密码)` 写进 `whbis:pass-override`。
- **登录 / 校验一律走 `verifyPass()`**。
- H5 生产环境账号 / 会话走 Vercel Serverless + Neon（`api/auth.js`）。

### 6.7 数据库（Vercel Serverless + Neon）（★ 强制）

- `api/vehicle-ops.js`：GET 读 / POST 写（`x-api-key` 鉴权）。
- `api/init.sql`：建表留档（首次请求自动 `CREATE TABLE IF NOT EXISTS`）。
- 采集本地缓存写入 `.cache/vehicle-ops/`（`profile.json` + `YYYY-MM-DD/HHMM.json`，已 gitignore，不放进 `src/static` 以免被打进 dist）。
- **`src/static/vehicle-ops/archive/` 为月度归档（入库静态文件，前端只读）**。

---

## 7. 代码地图（★ 强制）

> 本节是全仓库的**符号级索引**，替代「读一遍整个项目」的开销。新增 / 重构模块后同步更新本节。
> 行数为文件总行数（含注释与空行），随代码演进会变化，以实测为准。

### 7.1 页面（`src/pages/`，共 2 个）（★ 强制）

| 页面 | 行数 | 核心职责 |
|---|---|---|
| `login.vue` | ~434 | 登录 / 注册 / 改密，`verifyPass()` 统一鉴权，H5 生产走 Vercel Serverless + Neon |
| `map.vue` | ~2104 | 地图主页面：顶部分段（地图 / 线路库 / 收藏）、底栏五组语义控制、全市视图、浮窗管理、设置面板 |

**map.vue 的关键状态 / 方法**：
- 状态：`view`（当前档位）、`mapMode`（`line\|city`）、`stopsOpen`（实时线路浮窗）、`rankOpen`（数据中心）、`searchText`、`settingsShow`
- 方法：`switchView(k)`、`onSearchChange()`、`onGoCompany()`、`onBusIdReady(cb)`、`bindFloatDrag` 绑定
- 顶部分段 `NAV_KEYS = ['map','db','fav']`；`VIEW_KEYS` 另含 `city/stops/board/simboard` 作旧 URL 兼容

### 7.2 组件（`src/components/`，共 13 个）（★ 强制）

| 组件 | 行数 | props | emits | 职责 |
|---|---|---|---|---|
| `LineMap.vue` | ~8680 | `mapMode`、`cityOn`、`rankOpen`、`searchText`、`fontScale`、`theme` 等 | `suggest-change`、`go-line`、`go-company` | 地图画布主组件：自绘 / 原生双模式、走向投影、车辆实时刷新、全市线网、方向配色、数据中心集成区 |
| `LineStops.vue` | ~1323 | `line`、`dir`、`stops`、`vehicles`、`org`、`fontScale` | `export-screenshot` | 实时线路面板内容：站点序列 / 在线车辆 / 营运信息，完整 + 竖版双布局 |
| `LinePlan.vue` | ~1161 | `line`、`dir`、`plan`、`fontScale` | `go-line`、`export-screenshot` | 发车时刻面板：方向分组、折叠、行悬停提示 |
| `LineSearch.vue` | ~902 | `modelValue`、`fontScale`、`theme` | `suggest-change`、`enter` | 顶部线路搜索胶囊 + 联想下拉 |
| `LineDb.vue` | ~1152 | `fontScale`、`theme`、`companyFilter` | `go-line` | 线路库：全量列表、公司归并筛选、翻页、详情弹层 |
| `SpeedRank.vue` | ~1090 | `cityOn`、`fontScale`、`theme` | — | 数据中心：车速榜（单车榜 / 线路榜）+ 营运明细表格 + 月度归档 + 自编号查车 |
| `DataPanel.vue` | ~1708 | `fontScale`、`theme`、`focusBusNo` | — | 营运明细表格（并入 SpeedRank 第一档，`.rk-ops-sep` 分区） |
| `OpsArchive.vue` | ~417 | `fontScale`、`theme` | — | 月度归档视图 |
| `FloatWin.vue` | ~557 | `title`、`resizable`、`storageKey`、`defaultPos`、`defaultSize` | `close` | 通用悬浮窗：标题栏拖动 / 📌 固定 / ✕ 关闭 / 尺寸记忆 |
| `CopyPill.vue` | ~123 | `data`、`title` | — | 统一复制按钮（文本 / Excel / 图片三档，右半下拉切换） |
| `FavStar.vue` | ~95 | `line`、`fontScale` | `toggle` | 收藏星标（挂设置窗分区） |
| `FavPanel.vue` | ~301 | `fontScale`、`theme` | `go-line` | 收藏夹面板（挂设置窗分区） |
| `Signboard.vue` | ~234 | `line`、`dir`、`stops`、`fontScale` | — | 仿真站牌组件（保留供「📷 走向图」导出复用） |

> `App.vue` 不计入上述 13 个：它是根组件（含皮肤应用、设置窗、底部 app-tabs），约 200 行。

### 7.3 工具模块（`src/utils/`，共 22 个 `.ts`）（★ 强制）

| 模块 | 导出的关键函数 / 常量 | 职责 |
|---|---|---|
| `api.ts` | `post()`、`setBase()`、`getBase()`、`fetchLine()`、`fetchPlanTime()`、`fetchRealTime()`、`boundlessFetch()`、`decryptBusId()`、`decryptBusIds()`、`warmUp()`、`onBusIdReady()`、`isBusIdReady()`、`palmRequest()`、`palmFetchRealtime()`、`palmLineNameOf()`、`palmGroupLineName()`、`palmFetchRealtimeFallback()` | 上游武汉公交实时接口封装 + 掌上公交实时车辆与线路查询（合并自 `palmBus.ts`） |
| `busId.ts` | `decryptBusId()`、`decryptBusIds()`、`onBusIdReady()`、`isBusIdReady()`、`warmUp()` | 车辆 MD5 编号还原（字典 + 7 个超现实编号快路径 + 8 位前缀索引） |
| `busNumber.ts` | `formatBusNo()`、`getAllVehicles()`、`getBusModel()`、`getBrand()`、`getBrandInfo()`、`getBrandGroup()`、`getBrandOptions()`、`getBrandDistribution()`、`parseBusNo()`、`onBusNumberReady()`、`isBusNumberReady()`、`warmUpBusNumber()` | 车牌号 / 自编号 ↔ 线路号映射 + 车型品牌映射（合并自 `busBrand.ts`） |
| `busArrival.ts` | `annotateArrival()` | 到站 / 离站事件判定（全站唯一权威口径，基于官方 `arrived` 字段） |
| `geo.ts` | `haversine()`、`nearestStop()`、`distance()`、`formatDistance()`、`gcj02ToWgs84()`、`wgs84ToGcj02()`、`matchBusesToStops()`、`build()`、`nearest()`、`nearby()`、`heading()`、`projectOnPolyline()`、`estimateDirection()` | 坐标工具（Haversine / GCJ-WGS 互转 / 车辆站点匹配）+ KD-Tree 空间索引 + 车辆方向估算（合并自 `kdtree.ts`、`busDir.ts`） |
| `osrm.ts` | `osrmRoute()`、`toGcj()`、`toWgs()` | 免 Key OSRM 贴路 + WGS-84/GCJ-02 互转 |
| `routeClean.ts` | `cleanStops()`、`CLEAN_RULES` | 站点序列清洗规则唯一真源 |
| `lineIndex.ts` | `LINE_INDEX`、`searchLines()` | 线路库索引（`lines.json` import 进 bundle） |
| `lineAsset.ts` | `loadLineAsset()`、`getLineAsset()` | 线路静态资产懒加载（内存缓存 + Promise 去重，404 回退原链路） |
| `cityBus.ts` | `loadServerSnapshot()`、`sweepCity()` | 全市车辆快照：读服务端 Neon 快照（`city-snapshot.yml` 每 30 分钟写），旧函数保留作工具 / 兼容 |
| `companies.ts` | `COMPANIES`、`companyOf()`、`companyKeyOfNo()`、`orgInfo()`、`isForeign()`、`foreignShardOf()`、`COMPANY_LIST`、`CN_COMPANY` | 公司字典唯一真源（9 家营运主体，含 buspedia 车队 id）；`companyOf()` 永不返回 null |
| `speedRank.ts` | `rankByLine()`、`fetchLineVehicles()` | 车速榜计算（与前端车辆列表匹配口径一致） |
| `settings.ts` | `SETTINGS`、`loadSettings()`、`saveSettings()`、`resolvedSkin()`、`applySkin()` | 全局设置中心（皮肤 / 刷新间隔 / 主题色 / 字体 / 高德 Key 对 / Cookie） |
| `auth.ts` | `verifyPass()`、`hashPass()`、`genPass()`、`checkPassOverride()` | 本地账号（预置 + `whbis:pass-override`） |
| `favorites.ts` | `loadFav()`、`saveFav()`、`toggleFav()`、`isFav()` | 收藏夹（上限 10 条） |
| `clipboard.ts` | `copyTable()`、`buildXlsx()`、`buildXlsxBytes()` | 统一复制出口（文本 / Excel / 图片）+ Excel 生成（自实现 ZIP / CRC32 / OpenXML，合并自 `xlsx.ts`） |
| `dropdown.ts` | `attachDropdown()` | 就地下拉全局互斥唯一仲裁器 |
| `panel.ts` | `bindFloatDrag()`、`clampPanelPos()`、`clearPanelPos()`、`createResizable()`、`readPanelPos()`、`readSideFold()`、`saveSideFold()`、`writePanelPos()` | 浮动面板位置持久化 + 拖拽绑定 + 尺寸缩放 + 侧边栏折叠（合并自 `panelPos.ts`、`panelResize.ts`） |
| `asset.ts` | `assetUrl()` | 资产基址拼接（适配 `h5.router.base`） |
| `pagination.ts` | `paginate()`、`usePagination()` | 分页逻辑 |
| `routeMatchesStops.ts` | `routeMatchesStops()` | 官方轨迹校验（平均偏离 <900m 且 >1.5km 站点占比 <25% 才采信） |
| `lineColor.ts` | `lineColor()`、`DIR_STYLE` | 方向配色唯一真源（上行青蓝 / 下行玫红 / 环线紫罗兰） |

### 7.4 静态资产（`src/static/`）（★ 强制）

```
src/static/
├── lines/              # 线路资产分片（按公司+编号，运行时按需加载）
│   ├── jt/             # 公交集团（JTNN.json 等）
│   ├── cc/ ml/ hq/ xz/ xl/ yk/ jc/ ss/  # 非集团分片（8 桶 FNV-1a 哈希）
│   └── index.json      # 全量线路索引（含走向/站点/车辆）
├── data/
│   ├── lines.json      # 线路库索引（import 进 bundle，不分片）
│   ├── bus-id-dict.json # 车辆编号 MD5 字典
│   └── bus-number-map.json # 自编号完整映射（含车型字母）
├── vehicle-ops/
│   └── archive/        # 月度归档（入库静态文件，前端只读）
├── img/brand/          # 公司徽标（logo.png / logo-cc.svg / logo-ml.svg / ...）
└── img/...             # 其他图片资源
```

### 7.5 接口层、部署层与 CI（★ 强制）

**接口层（`api/`，全部 `.ts`）**

| 文件 | 职责 |
|---|---|
| `auth.ts` | Vercel Serverless：登录 / 注册 / 改密，Neon 存哈希，`verifyPass()` 统一鉴权 |
| `vehicle-ops.ts` | Vercel Serverless：GET 读 / POST 写营运档案（`x-api-key` 鉴权），首次请求自动建表 |
| `init.sql` | 建表留档（`users` / `speed_records` / `bus_profiles` / `city_snapshot` 等） |

**部署层（`deploy/`）**

| 文件 | 职责 |
|---|---|
| `cloudflare-cron-worker.js` | Cloudflare Worker：Cron 触发器（每 5 分钟 vehicle-ops / 每 30 分钟 city-snapshot），经 `workflow_dispatch` API 触发 GitHub Actions，含「运行中不重复触发」保护 |
| `cloudflare-worker.js` | Cloudflare Worker：反向代理 `/bus-api/*` → 上游 `customized.wuhanbus.com` |
| `wrangler.toml` | Worker 配置（name / routes / cron） |

**CI 工作流（`.github/workflows/`，共 4 个）**

| workflow | 触发 | 作用 |
|---|---|---|
| `daily-collect.yml` | 每 12 小时（`0 */12 * * *`）+ 周日全量重枚举（`23 4 * * 0`）+ push main + 手动 dispatch | 采集线路 / 站点 / 走向，提交数据资产到 `origin/main`，Vercel 随后自动重建部署 |
| `city-snapshot.yml` | CF Worker Cron 每 30 分钟经 `workflow_dispatch` + 手动 dispatch + `workflow_run`（daily-collect 完成后兜底） | 全库线路×方向拉 `detailData`（并发 6 + 25ms），保留全量车辆经纬度，直写 Neon `city_snapshot` 单行表；前端全市视图只读此快照 |
| `vehicle-ops.yml` | CF Worker Cron 每 5 分钟经 `workflow_dispatch`（GitHub schedule 每 12 小时兜底） | 全库线路×方向拉 `detailData`（并发 16），过滤低于 `OPS_MIN_SPEED`（默认 40km/h）的车辆，按自编号聚合营运档案直写 Neon |
| `vehicle-ops-archive.yml` | 每月 28-31 日 UTC 15:50（北京 23:50） | 归档上月按日明细 + 超速事件 + 累计档案到 `src/static/vehicle-ops/archive/YYYY-MM.json` + `index.json`，前端只读静态文件 |

- **所有采集 / 归档 commit 都带 `[skip ci]`**，避免数据 push main 反触发 daily-collect 全量采集循环。
- **推送前处理 CI 采集分叉**：每次 push main 前必须 `git fetch origin` 并 `git merge origin/main`；图面冲突保留本地手工修复版本（`git checkout --ours -- <file>`）；README.md / 代码文件一般无冲突。
- `daily-collect.yml` 的 `auto-collect.mjs` 第 8.6 步会执行 `scripts/scan/learn-bus-ids.mjs`，学习结果写入 `src/static/data/bus-id-dict.json` 并随数据一起提交。

**脚本目录（`scripts/`，按职责分 7 个子目录）**

| 子目录 | 作用 | 代表脚本 |
|---|---|---|
| `scan/` | 采集器 | `scan-poi-newbus.mjs`（SSR 主方案）、`scan-routes-amap.mjs`（linename 辅助）、`scan-buspedia-fleet.mjs`（车队 / 自编号）、`scan-routes.mjs` |
| `build/` | 资产构建 | `build-manifest.mjs`、`build-mapbase.mjs` |
| `validate/` | 校验审计 | `validate-geometry.mjs`、`cross-check.mjs` |
| `test/` | 单测 | `test-md5.mjs`、`test-busid.mjs`、`test-routeclean.mjs`、`test-ops.mjs` |
| `probes/` | 页面回归探针（CDP） | `probe-map.mjs`、`probe-line.mjs` |
| `tools/` | 运维 / 一次性 | `archive-vehicle-ops.mjs`、`generate-busid-dict.mjs`、`set-h5-base.mjs` |
| `lib/` | 共享模块 | `route-clean-rules.ts`、`geometry.ts`、`geometry-validate.ts` |

> 根目录 `auto-collect.mjs`（CI 编排器，workflow 直接调用）、`amap-cookie.json`（免 Key Cookie 桥梁）、`.stops-sig.json`（站点签名基线）原位保留。

---

## 8. 已知约束与坑（★ 强制）

- **横向滚动容器**：内容行会被默认 `display:flex` 压到容器宽，内容裁切而非滚动——`.route-strip` 内层 `.strip-inner` 用 `display:inline-flex + min-width:100%` 做 shrink-to-fit。
- **H5 的 rpx 在宽屏（>960px）按 375 基准换算**（1rpx = 0.5px），不是窗口宽 / 750。
- **无属性的 `<template>` 标签在 H5 编译为 HTML `<template>` 元素（`display:none`）**：会把其内子元素的 `getBoundingClientRect()` 压成 0×0。模板里不要用无属性的 `<template>` 包裹内容；需要条件分组用 `<template v-if>` / `<template v-else>`。
- **uni-h5 事件**：`markertap` 参数在 `e.detail` 里（`e.markerId` 恒 undefined）；marker 绝不能传 `title`（会建隐藏 callout 每点冒白框），站名用 `label`；折线 `color` 只吃十六进制，callout `bgColor` 反过来只认 `rgba()`。
- **中文源文件 UTF-8**；PowerShell `Get-Content` / `Select-String` 输出控制台会乱码，读文件用编辑器工具。
- **`lines.json` 不要合并线路站点明细分片**：`jt/JTNN.json` 等是运行时按需 HTTP 加载（`lineAsset.js`），合并会把几万条站点明细塞进首屏 bundle。
- **探针一律不写文件**：vite file watcher 会 watch 整个项目，探针写 `.log` 抛 `EBUSY` 并直接杀掉 dev server。
- **页面 readiness 用轮询别固定 `sleep`**（vite 按需编译，首次进页慢）。
- **同一 hash 路由内 `Page.navigate` 不重建页面**（`useMap` / `onLoad` 不重跑）。换存储 / 换模式必须 `about:blank` → 目标页，或 `location.reload()`。

---

## 9. 目录结构与 TS 迁移（★ 强制）

```
boundless-whbis/
├── package.json               # npm 命令
├── scripts/                   # 脚本根目录（按职责分子目录）
│   ├── scan/                  # 采集器：线路/站点/走向/全市快照/营运档案
│   ├── build/                 # 资产构建：manifest、线网底图
│   ├── validate/              # 校验审计：几何贴合、交叉验证
│   ├── test/                  # 单测：md5 / busid / routeclean / 写库回归
│   ├── probes/                # 页面回归探针（CDP）
│   ├── tools/                 # 运维/一次性：归档、字典生成、base 设置、JS-TS 比对
│   ├── lib/                   # 共享模块：清洗规则载入、几何、几何校验
│   ├── auto-collect.mjs       # CI 编排器（保持根目录，workflow 直接调用）
│   ├── amap-cookie.json       # 免 Key Cookie 桥梁（CI 读取）
│   └── .stops-sig.json        # 站点签名基线（跨轮次增量，入库）
├── api/                       # Vercel Serverless（vehicle-ops / auth）+ init.sql (ALL .ts)
├── deploy/                    # Cloudflare Worker 反向代理 + Cron 调度
├── .github/workflows/         # daily-collect / city-snapshot / vehicle-ops / vehicle-ops-archive
├── reports/                   # 采集来源报告（osrm-lines.json 等，随提交入库）
├── src/
│   ├── pages/                 # 登录页 / 地图页（.vue）
│   ├── components/            # 地图、线路、站点、车速榜、数据面板等（.vue）
│   ├── utils/                 # 接口、编号还原、geo、缓存、收藏等（TS 迁移中：*.ts）
│   └── static/                # 线路资产（jt/cc/ml/hq 分片）、线网、映射表、图片
├── src/static/vehicle-ops/    # 仅 archive/ 月度归档入库；本地采集缓存已移至 .cache/vehicle-ops/
├── README.md
├── AGENTS.md                  # 本文档
├── docs/                      # 项目文档（TODO + 上游接口文档）
│   ├── TODO.md                # 待办清单
│   └── 武汉公交实时API接口文档.md  # 上游接口完整文档
```

**TS 迁移进度（截至 2026-12-11）**
- ✅ `api/` 下全部 `.ts`（`auth.ts`, `vehicle-ops.ts`），旧 `.js` 已移除
- ✅ `src/utils/` 下全部模块为 `.ts`（`// @ts-nocheck` 兜底，保留纯 JS 语义）
- ✅ Vue 单文件组件（`src/App.vue` + `src/components/*.vue`）导入路径全部切到 `.ts`
- ✅ `scripts/` 下脚本的 import 路径已切到 `.ts`（`src/utils/*.ts`）
- ⚠️ `src/utils/*.js` 保留（部分脚本以源码方式 readFileSync 读取，逐步迁移中）
- ⚠️ Vue 单文件组件仍用 `<script>`（无 TS），因 uni-app 对 TS 组件支持有限
- ✅ 构建 `npm run build:h5` 验证通过

---

### 5.14 移动端 UI 规范（`ui` 分支 · 强制）

> 适用于 `src/components/m/*`、`src/styles/mobile.css` 等移动端壳的全部界面；PC 端既有设计口径优先，移动端必须与之一致。

1. **毛玻璃**：卡片 / 浮层 / 搜索条统一用半透明底 `rgba(255,255,255,0.06)` + `backdrop-filter: blur(18px) saturate(160%)` + `inset 0 1px 0 rgba(255,255,255,0.1)` 顶部高光 + 外阴影；可直接挂公共类 `.boundless-m-glass` / `.boundless-m-card`。
2. **主题色光圈**：每个区块（首页「常用线路」「功能」、线路库 / 收藏夹 / 数据中心 / 搜索列表 / 登录卡等）里的可点选项卡，四周必须有一圈跟随主题色的光圈：
   - `border: 1px solid rgba(var(--boundless-ac-rgb), 0.42)`
   - `box-shadow: 0 0 0 1px rgba(var(--boundless-ac-rgb), 0.26), 0 0 20px rgba(var(--boundless-ac-rgb), 0.3)`
   - 切换主题色（设置里的主题色 / `--boundless-ac-*` 变量）时光圈必须同步变色，不得写死颜色。
3. **字体跟随主题色**：卡片主标题 / 线路号 / 区块小标题等强调文字用 `var(--boundless-ac-text, #c7d2fe)`，与 PC 端强调色口径一致；正文仍用 `--boundless-m-text`。
4. **CSS 变量命名**：一律 `--boundless-` 前缀（`--boundless-ac-rgb`、`--boundless-ac-text`、`--boundless-m-*`）。
5. **不加页脚水印**：首页底部不再显示「数据来自武汉公交实时接口 · 仅供出行参考」这类文字。
6. **PC 端功能对等**：PC 端有的能力（高德底图瓦片、站名 / 车标签 / 朝向 / 选中高亮、全市线网底图、运营公司徽标、指标行、复制站点 / 车辆明细、收藏星标、车辆排序、时刻表已上线 / 待发、站点换乘公交线路）移动端必须对齐，不得缺失。

---

### 5.15 组件样式复用（★ 强制）

- **PC 端已有的组件，移动端必须复用同一套结构 / 类名 / 图标 / 配色，不得另造样式。**
- 运营公司徽标是首个受约束项：移动端必须使用与 PC `LineStops` / `LineMap` 相同的 `.boundless-org-tag` 胶囊 — 金色背景渐变，内部是 `.boundless-org-no`（金色圆形序号牌，1–9）或 `.boundless-org-logo`（非集团线路的公司 logo，配合 `.boundless-foreign` 白底变体），公司简称用 `.boundless-org-name`（金色，非集团走中性白）。
- 对应样式已集中在 `src/styles/mobile.css`（全局，px 单位）；新增徽标 / 标签 / 图标时，先把 PC 端那份样式与结构搬过来，再用同名类渲染，禁止自造形状、颜色与字号。
- 其余对照项：街站徽标、地铁换乘标签、方向徽标（`.boundless-m-badge` 与 PC 方向色同源）、收藏星标（`FavStar`）、按钮和分段控件的配色都要与 PC 一致。

---

## 10. 更新日志（★ 强制）

> 按日期倒序。更早的历史见 git log；更细的变更同步写在 `README.md` 的「更新日志」。

### 2026-12-30
- **移动端界面完全重构（独立 App 壳，`ui` 分支）**：≤720px（或 `?mobile=1`）时 `map.vue` / `login.vue` 改挂独立移动端组件树，桌面组件与 PC 端布局完全不动。新增 `src/components/m/`（`MobileApp` / `MTabBar` / `MSheet` / `MIcon` / `MHome` / `MMap` / `MLinePanel` / `MSearch` / `MLibrary` / `MFavorites` / `MProfile` / `MDataCenter` / `MLogin`）、`src/styles/mobile.css`（px 设计令牌，44px 触控）、`src/utils/mobile/lineData.ts`（复用既有 api/lineAsset/routeClean 的线路数据装配）。导航改为底部四 Tab + 底部抽屉 + 全屏二级页，淘汰移动端桌面浮窗与 `MOBILE-FONT-BOOST` 补丁；新增 UI 分支强制规范（所有 UI 改动只在 `ui` 分支，且必须保留 PC Web 全部功能）。
- **移除开班前 / 收班后不显示待发车辆的限制**：清理 `LinePlan.vue` 和 `LineMap.vue` 中所有 `isOffService` 相关模板规则与 CSS，任何时段都显示待发车辆；新增 `AGENTS.md` 浏览器测试规范（CDP 探针机制）。
- **`scripts/` 按职责细分目录 + 项目文档归入 `docs/`**：`scripts/` 平铺 33 个脚本拆为 `scan/`（采集器）、`build/`（资产构建）、`validate/`（校验审计）、`test/`（单测）、`probes/`（页面探针）、`tools/`（运维工具）、`lib/`（共享模块）。脚本内 `ROOT` 推导改 `'..','..'`、`../src/utils/*.ts` 改 `../../src/utils/*.ts`、共享模块改 `../lib/*`；`auto-collect.mjs` 留在 `scripts/` 根（CI 直接调用），`amap-cookie.json` / `.stops-sig.json` 原位保留。同步 `package.json`、`vercel.json`、3 个 workflow（含 `hashFiles` 缓存键）、README / AGENTS / API 文档。根目录 `TODO.md`、`武汉公交实时API接口文档.md` 移入 `docs/`，根目录仅留 README 与 AGENTS。顺带修复 `npm run test:ops`（TS 迁移后 `api/vehicle-ops.js` 已不存在、空 `buses` 与按日表 `speed_count` 语义已变，11 项断言更新后全 PASS）。

### 2026-12-11
- **界面字体扩充至 300 档 + 按页预载**：`settings.js` / `settings.ts` 的 `FONT_OPTS` 从 106 档扩到 300 档（新增 194 档均为真实开源字体包名，走 `@fontsource` CDN 无版本路径 `/400.css`，加载失败回退系统字体）。新增档带 `cat` 标签，`map.vue` 的 `filteredFontOpts` 按标签归入原分类；每页 20 档共 15 页。`ensureFontPreviews(opts)` 改为按页预载（原全量 300 档会注入 600+ `<link>` 拖慢首屏），翻页 / 切分类由 `fontPage` / `fontCat` watcher 传当前页可见档位预载。主题色本就有 1500 档（`fillAccentTo1500` 自动生成），保持不变。
- **移动端字号全局大幅提升（PC 端不变）**：对全部 15 个 Vue 组件 `<style>` 末尾追加统一 `@media (max-width: 720px)` 覆盖块（`MOBILE-FONT-BOOST-20261211` 标记，共 419 条规则），把 ≤28rpx 小字按 +9rpx 提升档映射（18→27、20→29、22→31、24→33、26→35、28→38rpx 等），用 `!important` 覆盖基础规则与既有媒体查询；目标值取 `max(放大值, 源码已有最大值)` 避免误降。浏览器实测 390×844 视口 `.bus-hash` 9→14px、`.org-no` 12→17px、`.seg-tab` ~16.6px，布局未溢出；1440 宽屏字号回落原值，PC 端零影响。

### 2026-12-07
- **面板折叠功能（PC 端专用）**：实时车辆与发车时刻面板各自提供 ▾ 折叠按钮，只收起内容区，标题栏保持可见；移动端改为 📥 收起按钮收起整张侧栏。
- **手机端 APP 化底部导航**：≤720px 出现底部四档（地图 / 线路库 / 收藏 / 我的），复用已有状态与方法；PC 端隐藏，保持原有顶部分段 + 浮窗布局。
- **全局面板定位与折叠规范**：`panelPos.js` 新增 `readSideFold` / `saveSideFold`（键 `whbis:side-fold`），`bindFloatDrag` 仅按标题栏 grip 拖，`fd-nodrag` 排除按钮。
- **TS 迁移收尾**：`src/utils/` 下核心工具模块几乎全部迁移至 `.ts`，`api/` 下全部 `.ts`，保留纯 JS 语义（`// @ts-nocheck`）。

### 2026-12-04
- **双击营运公司徽标定位线路库**：`LineMap` / `LinePlan` 的 `.org-tag` 支持双击；`LineDb.vue` 新增 `companyFilter` prop 带 `immediate` watcher 一次性消费；`map.vue` 的 `onGoCompany` 无选中线路时先切地图再提示。
- **地图 / 全市视图合并**：合并为「实时地图」主视图，控制卡内双档按钮切换（`mapMode` 本机记忆）。
- **数据中心 UI 重写并集成进全市视图**：改为全市模式内的常驻数据区（概览条 + 档位胶囊卡 + 分组控制行 + 卡片化榜单 + 分区标题）。
- **底栏按语义分组**：五组按模式互斥显示，「📊 数据中心」入口只在全市组出现。
- **实时线路 / 仿真站牌面板调整**：仿真站牌独立浮窗撤销，站牌风格走向通过实时线路窗头的「📷 走向图」导出呈现。
- **底图瓦片与走向图 SVG 尺寸归零修复**：移除 `.schematic` 内无属性 `<template>` 包裹。
- **悬停提示重构**：车辆行 `.bus-tip` 与时刻表行 `.plan-tip` 改为自绘结构化提示（替代原生 `title`），定位改用 `clientX/clientY`。

### 2026-12-01
- **数据面板全面升级**：原「车速榜」与「营运明细」合并为统一面板，筛选快捷档常驻、表格直接嵌入车速榜标签，月度归档独立保留；面板加宽适配多列表格，窄屏自动适配。
- **数据面板支持自由缩放**：底部拖拽手柄可改高（仅高度，宽度固定），尺寸记忆在 localStorage，双击手柄复位。
- **移动端刷新间隔选项修复**：展开下拉后选项可正常点击选中，窄屏下拉改为向上展开避免被遮罩拦截。

### 2026-11-30
- 数据面板整合：单车档案并入按日列表，详情展开可查看完整档案。
- 官方计划发车时间接入：车辆列表与详情头部展示计划发车时刻。
- 车辆调配记录完善：跨轮次调配历史不再被覆盖，列表新增调配次数徽标。
- 采集链路修复：直连上游解决 Cloudflare 限速导致的数据空写问题；采集调度升级为编排器模式，支持健康对账与自动重试。
- 到站 / 离站判定优化：统一以官方 `arrived` 字段为权威判据（跨轮跃变）。
- 车辆营运采集间隔调整为 5 分钟（Cloudflare Worker Cron 触发）。
- 地铁换乘标识改为 M 徽章；走向图主线加粗，双轨更清晰。

### 2026-11-27
- 悬浮面板 UI 全站统一：深色玻璃底、顶部发光条、大号标题、圆形图标按钮、胶囊输入框。
- 顶部控制卡重设计：分段页签与账号胶囊同轨，查询键嵌入搜索胶囊，窄屏响应式塌缩。
- 线路详情弹层与数据面板 UI 统一，按钮统一「Emoji + 文字」风格。
- 车辆详情窗重设计：新增遥测主带（车速分档数字 + 速度刻度尺 + 呼吸状态灯），走向行简化为起讫点行程。

### 2026-11-26
- 数据面板新增按日记录与历史回填，支持年 / 月 / 日 / 公司 / 线路筛选、记录时间列、车速配色、公司徽标、分页与导出。
- 导出功能支持真实 Excel / 图片文件（手机可用）。
- 账号存储改为数据库 + 本地兜底。
- 移动端三栏对齐、浮窗避让输入卡、线网由站点资产生成。
- 线路库翻页修复。

### 2026-11-24
- 数据面板接入云端数据库（Neon），静态数据兜底。
- 网站部署平台由 GitHub Pages 迁至 Vercel。
- 新增 15 分钟车辆营运采集与数据面板（后调整为 5 分钟）。
- 高德采集主辅方案调整（SSR 为主、linename 为辅）；免 Key Cookie 改为每人使用自己的账号。
- 实时线路并入地图（默认不弹出），移动端响应式适配；皮肤仅保留黑色。

### 2026-11-23
- 底部栏合并视图工具、新增「重扫」统一分发。
- 车速榜支持输入线路号单线查询，失败回退保留上次结果；查无此线给明确提示。
- 高德 KEY 拆双输入框（Web 端 JS API Key + 安全密钥）；采集日志标注站点来源。
- 修复 646 路走向。

### 2026-11-09
- 高德 Key 明文移除，改环境变量 / 密钥注入。
- 新增蔡城 / 木兰 / 汉奇非集团线路统一纳入。

### 2026-11-08 及更早
- 公交站牌仿真图与交互增强；统一滚动条风格。
- 修复面板尺寸记忆持久化。
- 高德网页端站点采集器、POI 采集对齐、自动采集流水线（每日 / 每 12 小时）、断点续跑与备用链路。
- 线路收藏、多档复制、本地账号制、自编号补全与映射修复。

