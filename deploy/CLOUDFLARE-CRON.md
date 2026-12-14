# 采集调度：Cloudflare Worker 编排器 + GitHub schedule 兜底（全免费额度）

## 架构（2026-12-14 更新：双 workflow 编排）

```
                  ┌─ ① GET  /api/vehicle-ops?view=health    对账上一轮是否真写库
CF Worker Cron ───┼─ ② GET  GitHub runs (vehicle-ops)       防堆积（running/queued 则跳过）
每 5 分钟         ├─ ③ POST /api/vehicle-ops?view=trigger  上报本轮触发时间（Vercel 台账）
                  ├─ ④ POST GitHub dispatch → vehicle-ops.yml
                  │         ↓
                  │  Actions 采集 70~80s → POST /api/vehicle-ops → Neon
                  │
                  └─ （minute%30===0 时）⑤ GET  GitHub runs (city-snapshot)  防堆积
                            ⑥ POST GitHub dispatch → city-snapshot.yml
                                      ↓
                                Actions 采集 60~90s → POST /api/vehicle-ops?view=city-snapshot → Neon

GitHub schedule 每 12 小时 ──→ vehicle-ops.yml（最后防线，高峰可能延迟数小时）
GitHub schedule 每 30 分钟 ──→ city-snapshot.yml（最后防线，高峰可能延迟数小时）
```

### 为什么这样设计

- **GitHub `schedule` 不可靠**：高峰延迟 3~12 小时甚至丢任务；API `workflow_dispatch` 即时生效，所以主链路走 CF Worker。schedule 只留作最后防线。
- **写库失败以前是静默的**：`scan-vehicle-ops.mjs` 以前只打印日志不退出非零，Actions 恒 success 但数据没进库。现在写库失败 `process.exitCode = 1`，Actions 真失败。
- **可视化对账**：Vercel 新增 `vehicle_ops_cron` 台账，`GET /api/vehicle-ops?view=health` 返回最近触发时间 vs 最近写入时间、`consecutiveFailures`、`writeBehindMin`。CF Worker 每轮读它，上一轮失败则本轮自动重试。
- **双通道冗余**：CF Worker（每 5/30 分钟）+ GitHub schedule（每 12/30 分钟）。
- **全市快照独立编排**：city-snapshot 每 30 分钟由 CF Worker 触发（`minute%30===0`），与 vehicle-ops 的 5 分钟编排共用同一 Worker、同一 GITHUB_TOKEN，但各自查各自的 runs 防堆积。

### 两个已实测踩过的坑

1. **Vercel 文件系统路由不支持子路径**：`/api/vehicle-ops/health` 返回 404（即使加 rewrite 或 catch-all 函数也不生效）。因此健康 / 触发入口全部走**主路径 + query**：`?view=health`、`?view=trigger`。
2. **`vercel.json` 的 `crons` 字段会让本项目 Vercel 部署直接失败**（GitHub commit status 变 `failure`，生产域名仍跑旧代码）。已移除，兜底改用 GitHub schedule。

### 额度盘点（全部免费）

| 组件 | 免费额度 | 本方案用量 | 结论 |
|---|---|---|---|
| CF Workers 请求 | 10 万/天 | 288 次/天 | 冗余 347 倍 |
| CF Worker 子请求 | 50 个/请求 | 4 个/轮 | 冗余 12 倍 |
| CF Cron Triggers | 5 个 | 1 个 | 冗余 5 倍 |
| Vercel 函数调用 | 100 万/月 | ~288 写 + ~576 对账/上报 | 冗余约 1100 倍 |
| GitHub Actions | 公开仓库无限制 | ~432 分钟/月 | 私有仓库 2000 分钟/月也够 |

### 为什么是 5 分钟

单轮全库采集约 70~80 秒，5 分钟（300 秒）间隔留足余量，彻底避免排队堆积 / 被取消（实测 1 分钟间隔约 26% 轮次 cancelled）；Worker 另有「运行中不重复触发」双保险。缩短间隔只会增加数据库写入，对本就冗余的 CF/Vercel 额度没有意义。

## 一次性配置

### 1. GitHub PAT（当前 token 已失效，需重新生成）

当前 GITHUB_TOKEN 自 **2026-12-14 03:20 UTC** 起失效（vehicle-ops 连续 4+ 小时无新 run，city-snapshot 0 runs）。
重新生成：

1. https://github.com/settings/personal-access-tokens/new
2. Resource owner: `BOUNDLESS-558`
3. Permissions → **Actions: Read and write**（Fine-grained PAT）
4. 复制 token（只显示一次）
5. `cd deploy && wrangler secret put GITHUB_TOKEN` 粘贴新 token
6. 验证：`curl https://whbis-cron.lwu584742.workers.dev/trigger-city` → 应触发 city-snapshot run

> 如果 token 仍无效，检查是否被 IP 限制、是否被回收、或换 classic PAT（repo scope）重试。

### 2. Cloudflare Worker

```bash
npm install -g wrangler
wrangler login
cd deploy
wrangler deploy                          # 部署 Worker（wrangler.toml 的 */5 cron 自动生效）
wrangler secret put GITHUB_TOKEN         # 粘贴上一步的 PAT
wrangler secret put VEHICLE_OPS_API      # https://boundless-whbis.vercel.app/api/vehicle-ops
```

`VEHICLE_OPS_API` 可选：不配则退化为纯触发器（兼容旧行为），配了才启用健康对账 / 触发上报 / 自动重试。**建议配置。**

### 3. Vercel 环境变量（Project Settings → Environment Variables）

| 变量 | 值 | 用途 |
|---|---|---|
| `DATABASE_URL` | Neon 连接串 | 已有 |
| `VEHICLE_OPS_TOKEN` | 写库鉴权 token | 已有 |

`CRON_SECRET` / `GITHUB_TOKEN` 在 Vercel 侧**不再需要**（Vercel Cron 已移除）。

### 4. 初始化数据库表

在 Neon SQL Editor 执行 `api/init.sql`（新增 `city_snapshot` / `vehicle_ops_cron` 表；API 首次请求也会自动建表）。

### 5. 验证

```bash
wrangler tail    # 每 5 分钟一条 "已触发 vehicle-ops workflow" 或 "跳过本轮（防堆积）"
                 # 每 30 分钟一条 "已触发 city-snapshot workflow"
```

手动探针：

```bash
curl https://whbis-cron.lwu584742.workers.dev/health            # 透传 Vercel 健康状态
curl https://whbis-cron.lwu584742.workers.dev/trigger           # 强制触发 vehicle-ops
curl https://whbis-cron.lwu584742.workers.dev/trigger-city      # 强制触发 city-snapshot
curl "https://boundless-whbis.vercel.app/api/vehicle-ops?view=health"        # 直接看健康状态
curl "https://boundless-whbis.vercel.app/api/vehicle-ops?view=city-snapshot" # 直接看快照数据
```

`health` 返回示例：

```json
{
  "ok": true,
  "lastTriggerAt": "2026-11-30T10:00:00.000Z",
  "lastWriteAt": "2026-11-30T10:01:23.000Z",
  "triggerBehindMin": 3,
  "writeBehindMin": 2,
  "rowsTotal": 1535,
  "rowsToday": 1535,
  "consecutiveFailures": 0,
  "checkedAt": "2026-11-30T10:03:00.000Z"
}
```

判据：`lastWriteAt >= lastTriggerAt`（写入必须晚于最近一次触发）；触发距今 <3 分钟时可能仍在采集中（单轮 70~80s），暂不判失败。`ok:false` 说明触发了但没写库，下一轮 CF Worker 会自动重试。

city-snapshot 验证：`GET /api/vehicle-ops?view=city-snapshot` 返回 `empty:false` + `buses` 数组（应 >1000 辆）+ `serverUpdatedAt`。若 `empty:true` 说明还没采集过。

## 与 GitHub Actions 自带 schedule 的关系

`vehicle-ops.yml` 同时有 `schedule: 0 */12 * * *` 和 `workflow_dispatch`。每 12 小时的 schedule 只是最后防线，与 CF Worker 的 5 分钟主链路并存不会堆积：workflow 的 `concurrency.group: vehicle-ops` + `cancel-in-progress: false` 让偶发重叠排队而非取消，CF Worker 也会查 runs 跳过。

## 故障排查

| 现象 | 原因 | 处理 |
|---|---|---|
| `health.ok=false`、`consecutiveFailures` 递增 | Actions 失败（多为写库失败） | 看 Actions 日志；`scan-vehicle-ops.mjs` 现在会非零退出 |
| CF 日志「跳过本轮（防堆积）」连续出现 | 某轮卡住超过 5 分钟 | 查 GitHub runs；一般下一轮自愈 |
| CF 日志「健康对账请求失败」 | `VEHICLE_OPS_API` 未配或 Vercel 冷启动超时 | 不影响触发，补配环境变量即可 |
| `/api/vehicle-ops/health` 返回 404 | Vercel 文件系统路由不支持子路径 | 必须用 `?view=health`（见上文坑 1） |
| Vercel commit status 变 `failure` | `vercel.json` 含 `crons` 字段 | 移除该字段（见上文坑 2） |
| `rowsToday` 为 0 但 `ok=true` | 尚未过北京时间 00:00，或车辆都被 `OPS_MIN_SPEED` 过滤 | 正常，看 `rowsTotal` |
| **两个 workflow 都 0 runs / 数小时无新 run** | **GITHUB_TOKEN 失效**（过期/回收/权限不足） | 重新生成 PAT（Actions: Read and write）→ `wrangler secret put GITHUB_TOKEN` → `/trigger-city` 验证 |
| `city-snapshot` 返回 `empty:true` | 快照尚未采集（token 未修复 / 未手动触发） | 修复 token 后等 30 分钟，或手动 `/trigger-city` |
| `/trigger-city` 返回 `error: 缺少 GITHUB_TOKEN` | Worker 未设置 GITHUB_TOKEN secret | `wrangler secret put GITHUB_TOKEN` |
| `/trigger-city` 返回 GitHub 401/403 | PAT 权限不足或已失效 | 重新生成 PAT，确认 Actions: Read and write |
