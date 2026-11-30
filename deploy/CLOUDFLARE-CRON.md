# 采集调度：Cloudflare Worker 编排器 + Vercel 兜底（全免费额度）

## 架构（2026-11-30 重新设计）

```
                  ┌─ ① GET  ?view=health     对账上一轮是否真写库
CF Worker Cron ───┼─ ② GET  GitHub runs      防堆积（running/queued 则跳过）
每 5 分钟         ├─ ③ POST ?view=trigger    上报本轮触发时间（Vercel 台账）
                  └─ ④ POST GitHub dispatch  触发 vehicle-ops.yml
                             ↓
                  Actions 采集 70~80s → POST /api/vehicle-ops → Neon
                             ↓
Vercel Cron 每 12 小时 ──→ GET /api/vehicle-ops（Bearer CRON_SECRET）
                          （校验通过后调 GitHub dispatch）

注：全部走主路径 /api/vehicle-ops + query，不用子路径——Vercel 文件系统路由
对 /api/vehicle-ops/health 这类子路径会返回 404（2026-11-30 实测）。
                          CF 完全挂掉时的最后防线
```

### 为什么这样设计

- **GitHub `schedule` 不可靠**：高峰延迟 3~12 小时甚至丢任务；API `workflow_dispatch` 即时生效。
- **写库失败以前是静默的**：`scan-vehicle-ops.mjs` 以前只打印日志不退出非零，Actions 恒 success 但数据没进库。现在写库失败 `process.exitCode = 1`，Actions 真失败。
- **可视化对账**：Vercel 新增 `vehicle_ops_cron` 台账，`GET /api/vehicle-ops?view=health` 返回最近触发时间 vs 最近写入时间、`consecutiveFailures`、`writeBehindMin`。CF Worker 每轮读它，上一轮失败则本轮自动重试。
- **双通道冗余**：CF Worker 是主力（每 5 分钟）；Vercel Cron 是兜底（每 12 小时，60 次/月，在 Hobby 100 次/月额度内），两者都挂的概率极低。

### 额度盘点（全部免费）

| 组件 | 免费额度 | 本方案用量 | 结论 |
|---|---|---|---|
| CF Workers 请求 | 10 万/天 | 288 次/天 | 冗余 347 倍 |
| CF Worker 子请求 | 50 个/请求 | 4 个/轮 | 冗余 12 倍 |
| CF Cron Triggers | 5 个 | 1 个 | 冗余 5 倍 |
| Vercel 函数调用 | 100 万/月 | ~288 写 + ~576 对账/上报 + 60 兜底 | 冗余约 1100 倍 |
| Vercel Cron Jobs | 100 次/月 | 60 次（每 12 小时） | 冗余 1.7 倍 |
| GitHub Actions | 公开仓库无限制 | ~432 分钟/月 | 私有仓库 2000 分钟/月也够 |

### 为什么是 5 分钟

单轮全库采集约 70~80 秒，5 分钟（300 秒）间隔留足余量，彻底避免排队堆积 / 被取消（实测 1 分钟间隔约 26% 轮次 cancelled）；Worker 另有「运行中不重复触发」双保险。缩短间隔只会增加数据库写入，对本就冗余的 CF/Vercel 额度没有意义。

## 一次性配置

### 1. GitHub PAT

https://github.com/settings/personal-access-tokens/new → Resource owner `BOUNDLESS-558` → Permissions → Actions: **Read and write** → 复制 token（只显示一次）。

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
| `CRON_SECRET` | 任意强随机串（自己生成，如 `openssl rand -hex 32`） | Vercel Cron 兜底鉴权 |
| `GITHUB_TOKEN` | 与 CF Worker 同一个 PAT | Vercel Cron 兜底触发 Actions |

`vercel.json` 已声明 cron：`0 */12 * * *` → `/api/vehicle-ops`。Vercel 在设置 `CRON_SECRET` 后会自动带 `Authorization: Bearer $CRON_SECRET` 请求该路径，函数校验通过后才调 GitHub dispatch（走 GET 主路径 + header 识别，不用 query/subpath）；没配 `CRON_SECRET` 或 `GITHUB_TOKEN` 时兜底等价于普通读库请求，不触发，不影响主链路。

### 4. 初始化数据库表

在 Neon SQL Editor 执行 `api/init.sql`（新增 `vehicle_ops_cron` 表；API 首次请求也会自动建表）。

### 5. 验证

```bash
wrangler tail    # 每 5 分钟一条 "已触发 vehicle-ops workflow" 或 "跳过本轮（防堆积）"
```

手动探针：

```bash
curl https://whbis-cron.<子域>.workers.dev/health                 # 透传 Vercel 健康状态
curl https://whbis-cron.<子域>.workers.dev/trigger                # 强制触发一轮
curl "https://boundless-whbis.vercel.app/api/vehicle-ops?view=health"  # 直接看健康状态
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

## 停用 GitHub Actions 自带 schedule

`vehicle-ops.yml` 只保留 `workflow_dispatch`，不要恢复 `schedule`，否则与 CF Worker 双触发。

## 故障排查

| 现象 | 原因 | 处理 |
|---|---|---|
| `health.ok=false`、`consecutiveFailures` 递增 | Actions 失败（多为写库失败） | 看 Actions 日志；`scan-vehicle-ops.mjs` 现在会非零退出 |
| CF 日志「跳过本轮（防堆积）」连续出现 | 某轮卡住超过 5 分钟 | 查 GitHub runs；一般下一轮自愈 |
| CF 日志「健康对账请求失败」 | `VEHICLE_OPS_API` 未配或 Vercel 冷启动超时 | 不影响触发，补配环境变量即可 |
| Vercel Cron 401 | `CRON_SECRET` 与请求头不一致 | 确认 Vercel 环境变量已设且重新部署 |
| `rowsToday` 为 0 但 `ok=true` | 尚未过北京时间 00:00，或车辆都被 `OPS_MIN_SPEED` 过滤 | 正常，看 `rowsTotal` |
