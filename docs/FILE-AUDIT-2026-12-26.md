# 文件审计报告：可删除与可合并的文件/脚本

> 审计日期：2026-12-26
> 状态：**已执行完成**
> 审计范围：全仓库（排除 `node_modules/`、`.git/`、`android-app/**/build/`、`dist/`、`.idea/`）
> 审计方法：文件内容对比 + 引用关系搜索（CI workflow / package.json / auto-collect.mjs / README.md）

---

## 一、空文件（直接删除，无功能损失）

| 文件 | 大小 | 说明 |
|---|---|---|
| `scripts/fix-bynum.cjs` | 0 字节 | 空文件。真正的实现是 `scripts/tools/fix-bynum.cjs`（1974 字节），根目录这个是移动后遗留的空壳 |
| `scripts/verify-reqable-mcp.js` | 0 字节 | 空文件。与本项目无关（reqable MCP 校验工具），无任何代码引用 |

---

## 二、Buspedia 多公司采集器重复（7 个脚本 → 合并为 1 个）

以下 7 个脚本功能完全相同：从 `buspedia.top` 采集多公司车辆数据，输出到同一个文件 `.cache/buspedia-data/multi-company-data.json`，使用相同的 9 家公司配置和相同的登录态文件。

| 脚本 | 大小 | 行数 | 方法 |
|---|---|---|---|
| `scripts/scan/buspedia-download.mjs` | 7,558 B | 256 | HTTP API + 纯文本解析 |
| `scripts/scan/buspedia-fetch.mjs` | 8,417 B | ~280 | 纯 HTTP API |
| `scripts/scan/scan-buspedia-api.mjs` | 5,841 B | 191 | API 方式 |
| `scripts/scan/scan-multi-cars.mjs` | 9,545 B | 290 | 多公司采集 |
| `scripts/scan/scan-multi-company.mjs` | 6,350 B | 186 | 多公司采集 |
| `scripts/scan/multi-company-grab.mjs` | 7,505 B | 228 | 浏览器自动化 |
| `scripts/scan/scan-buspedia-learn.mjs` | 7,259 B | 221 | Playwright + 登录缓存 |

**共同特征**：
- 公司列表完全相同（9 家：zek3io / sovfeb / djf9pt / u63422 / mdyzuv / mu2a1 / caicheng / xinzhou / yaokang）
- 输出路径完全相同（`.cache/buspedia-data/multi-company-data.json`）
- 登录态文件完全相同（`.cache/state/buspedia-state.json`）
- **均未被 CI workflow、package.json、auto-collect.mjs 引用**

**合并方案**：保留 `scripts/scan/scan-buspedia-fleet.mjs`（13,513 B，313 行）作为唯一入口——它是当前唯一被 AGENTS.md 记录且实际产出 `bus-number-map.json` 的采集器。其余 7 个删除。

---

## 三、车辆编号采集器重复（2 个脚本，保留 1 个）

| 脚本 | 大小 | 行数 | 方法 |
|---|---|---|---|
| `scripts/scan/scan-busnumber.mjs` | 23,564 B | 560 | Playwright + Edge 浏览器渲染 |
| `scripts/scan/scan-busnumber-api.mjs` | 6,109 B | 182 | API 直接调用（基于缓存登录态） |

两者目标相同：从 buspedia 采集完整自编号 → `bus-number-map.json`。API 版本更轻量、更稳定。浏览器版本是早期原型。

**建议**：保留 `scan-busnumber-api.mjs`（更新、更轻量），删除 `scan-busnumber.mjs`。如果 API 版本覆盖不全，可保留浏览器版本作为 fallback，但需在文档中说明两种模式的切换方式。

---

## 四、掌上公交采集器（3 个脚本，合并为 1 个）

| 脚本 | 大小 | 说明 |
|---|---|---|
| `scripts/scan/scan-palm-all.mjs` | 15,187 B | 主采集器：CMD=102/103/104，全量采集 |
| `scripts/scan/scan-palm-browser.mjs` | 4,159 B | 浏览器控制台 snippet（非独立 Node 脚本） |
| `scripts/scan/scan-palm-foreign.mjs` | 5,330 B | 非集团线路专用采集 |

`scan-palm-browser.mjs` 是浏览器粘贴脚本（注释写「打开控制台粘贴本文件内容并执行」），不是标准 Node 脚本。`scan-palm-foreign.mjs` 是 `scan-palm-all.mjs` 的子集。

**建议**：保留 `scan-palm-all.mjs` 作为唯一入口，删除 `scan-palm-browser.mjs` 和 `scan-palm-foreign.mjs`。

---

## 五、清理脚本重复（2 个脚本 → 合并为 1 个）

| 脚本 | 大小 | 说明 |
|---|---|---|
| `scripts/tools/cleanup-old-batchs.mjs` | 3,025 B | 通用清理 |
| `scripts/tools/cleanup-old-batchs-only-jt.mjs` | 2,284 B | 仅 JT 的清理 |

功能重叠，JT-only 版本是通用版本的子集。

**建议**：合并为一个脚本，通过命令行参数控制是否仅清理 JT。

---

## 六、其他孤立/过时脚本

| 脚本 | 大小 | 说明 | 建议 |
|---|---|---|---|
| `scripts/scan/fetch-buspedia-api.mjs` | 2,536 B | 调试脚本：测试 API 端点（注释写「尝试测试 API 端点」） | 删除 |
| `scripts/scan/extract-from-browser.js` | 973 B | 浏览器 bookmarklet 片段（`.js` 扩展名混在 `.mjs` 中） | 删除 |
| `scripts/scan/parse-snapshot.mjs` | 1,306 B | 可能是一次性脚本 | 检查后确认是否删除 |
| `scripts/tools/analyze-batch.mjs` | 1,707 B | 可能是一次性脚本 | 检查后确认是否删除 |
| `scripts/tools/cleanup-908-nodes.mjs` | 1,801 B | 可能是一次性脚本（清理 908 节点） | 检查后确认是否删除 |

---

## 七、需要迁移的文档文件

| 文件 | 当前位置 | 迁往 | 理由 |
|---|---|---|---|
| `deploy/CLOUDFLARE-CRON.md` | `deploy/` | `docs/CLOUDFLARE-CRON.md` | 部署目录只放部署配置（`.js`/`.toml`） |
| `reports/palm-xz-ml-ops.md` | `reports/` | `docs/palm-xz-ml-ops.md` | 报告目录只放数据报告（`.json`） |

---

## 八、摘要

| 类别 | 数量 | 动作 |
|---|---|---|
| 空文件 | 2 | 直接删除 |
| Buspedia 重复采集器 | 7 → 1 | 合并，删除 6 个 |
| 车辆编号重复采集器 | 2 → 1 | 合并，删除 1 个（或保留作 fallback） |
| 掌上公交重复采集器 | 3 → 1 | 合并，删除 2 个 |
| 清理脚本重复 | 2 → 1 | 合并，删除 1 个 |
| 孤立/过时脚本 | 5 | 检查后删除 |
| 文档文件迁移 | 2 | 移至 `docs/` |
| **总计可删除** | **~17 个文件** | |
| **总计可合并** | **4 组** | |

---

## 九、建议的执行顺序

1. 先删除空文件（零风险）
2. 再删除孤立/过时脚本（确认无引用后）
3. 合并 Buspedia 采集器（保留 `scan-buspedia-fleet.mjs`）
4. 合并掌上公交采集器（保留 `scan-palm-all.mjs`）
5. 合并清理脚本
6. 迁移文档文件
7. 更新 README.md / AGENTS.md 中对已删除脚本的引用