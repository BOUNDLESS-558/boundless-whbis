# 架构重构计划：Android 原生 App 集成与目录整理

> 状态：**待执行**
> 日期：2026-12-26
> 适用分支：BETA

## 背景

当前仓库混用了三套完全独立的技术栈：

| 层 | 技术 | 位置 |
|---|---|---|
| Web App | uni-app + Vue 3 + Vite 5 | `src/` |
| Android 原生 App | Kotlin + Jetpack Compose + Gradle | `android-app/` |
| 后端 / 部署 | Vercel Serverless + Neon + Cloudflare Workers | `api/`, `deploy/` |

其中 `android-app/` 是一个**独立的原生 Android 项目**，拥有自己的 Gradle 构建系统、DI 框架（Koin）、数据层、Jetpack Compose UI 层，以及**自己拷贝的一份数据资产**（`assets/lines/` 下 118 个 JSON，~19.9 MB；`assets/data/bus-id-dict.json` ~2.3 MB），与 `src/static/` 完全重复。

这导致：代码重复、数据资产重复、构建孤立、目录混乱。

## 目标

让 `android-app/` 从「仓库里的独立外来物」变成「项目统一架构下的正式成员」，消除数据资产重复、整合构建流程、清理根目录混乱。

## 改动范围

### 阶段 1：消除数据资产重复（根因治理）

Android app 的 `assets/lines/` 和 `assets/data/bus-id-dict.json` 与 `src/static/` 完全重复。当前是手动拷贝的，极易漂移。

**做法**：
- 新建 `scripts/build/sync-android-assets.mjs`：以 `src/static/` 为单一数据源，按 Android app 需要的目录结构生成到 `android-app/app/src/main/assets/`
- 在 `.gitignore` 中排除 `android-app/app/src/main/assets/`（生成物，不入库）
- 新增 npm 脚本 `build:app:assets` 一键同步

**受影响文件**：
- 新建 `scripts/build/sync-android-assets.mjs`
- 修改 `.gitignore`
- 修改 `package.json`（新增脚本）

### 阶段 2：目录结构清理

| 文件 | 当前位置 | 迁往 | 理由 |
|---|---|---|---|
| `deploy/CLOUDFLARE-CRON.md` | `deploy/` | `docs/CLOUDFLARE-CRON.md` | 部署目录只放部署配置 |
| `reports/palm-xz-ml-ops.md` | `reports/` | `docs/palm-xz-ml-ops.md` | 报告目录只放数据报告 |
| `scripts/fix-bynum.cjs` | `scripts/` 根 | `scripts/tools/fix-bynum.cjs` | 工具脚本归入 tools/ |
| `scripts/verify-reqable-mcp.js` | `scripts/` 根 | **删除** | 与本项目无关（reqable MCP 校验） |

**受影响文件**：
- 迁移 2 个 md 文件
- 迁移 1 个 cjs 文件
- 删除 1 个 js 文件
- 检查并更新引用这些文件的脚本

### 阶段 3：构建流程整合

在 `package.json` 中明确三条构建路径：

```json
"build:app:assets": "node scripts/build/sync-android-assets.mjs",
"build:app:gradle": "cd android-app && ./gradlew assembleDebug",
"build:app": "npm run build:app:assets && npm run build:app:gradle"
```

原有的 `build:app`（HBuilderX 云打包）保留，改名 `build:app:hbx` 避免冲突：

```json
"build:app:hbx": "uni build -p app"
```

**受影响文件**：
- 修改 `package.json`

### 阶段 4：文档同步

- `docs/CHANGELOG.md`：新增 2026-12-26 条目，记录本次架构重构
- `AGENTS.md`：更新「快速开始」与「架构要点」，记录 Android 双构建路径
- `README.md`：同步更新

**受影响文件**：
- 修改 `docs/CHANGELOG.md`
- 修改 `AGENTS.md`
- 修改 `README.md`

### 阶段 5：验证

1. `npm run build:h5` — Web 构建不受影响
2. `npm run test:md5` / `test:busid` / `test:routeclean` / `test:ops` — 回归全 PASS
3. `node scripts/build/sync-android-assets.mjs` — 资产同步脚本验证
4. 检查 `.gitignore` 无乱码

## 技术方案

### 资产同步脚本 `scripts/build/sync-android-assets.mjs`

以 `src/static/` 为唯一数据源，按 Android app 需要的目录结构同步：

```
src/static/                          →  android-app/app/src/main/assets/
├── lines/                              ├── lines/
│   ├── jt/JT*.json                     │   ├── jt/JT*.json
│   ├── cc/CC*.json                     │   ├── cc/CC*.json
│   ├── ml/ML*.json                     │   ├── ml/ML*.json
│   ├── hq/HQ*.json                     │   ├── hq/HQ*.json
│   ├── xz/XZ*.json                     │   ├── xz/XZ*.json
│   ├── xl/XL*.json                     │   ├── xl/XL*.json
│   ├── yk/YK*.json                     │   ├── yk/YK*.json
│   ├── jc/JC*.json                     │   ├── jc/JC*.json
│   └── ss/SS*.json                     │   └── ss/SS*.json
├── data/                               ├── data/
│   ├── bus-id-dict.json                │   └── bus-id-dict.json
│   └── bus-number-map.json             │
├── lines.json (根索引)                  ├── lines.json
├── manifest.json                        ├── manifest.json
└── foreign-lines.json                   └── foreign-lines.json
```

关键设计：
- 只读 `src/static/`，写 `android-app/app/src/main/assets/`
- 支持 `--dry-run` 预览差异
- 文件级增量：内容 hash 相同则跳过
- 失败时非零退出码

### `.gitignore` 修复

当前 `.gitignore` 存在编码问题（mojibake），需要：
- 用 UTF-8 重写整个 `.gitignore`
- 保留所有现有忽略规则
- 新增 `android-app/app/src/main/assets/`（生成物不入库）

### Android 双构建路径

| 路径 | 命令 | 适用场景 |
|---|---|---|
| HBuilderX 云打包 | `npm run build:app:hbx` | uni-app 跨端发布 |
| 原生 Gradle 构建 | `npm run build:app:gradle` | 原生 Android 独立构建 |
| 一键全量 | `npm run build:app` | 资产同步 + 原生构建 |

## 验证方式

1. `npm run build:h5` — Web 构建通过
2. `npm run test:md5` / `test:busid` / `test:routeclean` / `test:ops` — 全 PASS
3. `node scripts/build/sync-android-assets.mjs --dry-run` — 输出与现有 assets 完全一致
4. `node scripts/build/sync-android-assets.mjs` — 同步后 Gradle 构建通过
5. `git status` — 工作区干净（除生成的 assets 外）

## 风险点

| 风险 | 等级 | 缓解 |
|---|---|---|
| Android 资产同步后 Gradle 构建失败 | 中 | 先 `--dry-run` 验证输出与现有 assets 一致 |
| 删除 `verify-reqable-mcp.js` 有其他脚本引用 | 低 | 全局 grep 确认无引用 |
| `.gitignore` 修复编码影响已忽略文件 | 低 | 先检查当前被忽略的文件列表 |
| `build:app` 改名影响 CI | 低 | `build:app:hbx` 保留原命令 |

## 执行顺序

1. 阶段 2（目录清理）— 先做，不动业务代码
2. 阶段 1（资产同步）— 依赖阶段 2 的目录结构
3. 阶段 3（构建整合）— 依赖阶段 1
4. 阶段 4（文档同步）— 依赖阶段 1-3
5. 阶段 5（验证）— 最后