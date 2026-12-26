# 可合并脚本候选报告

扫描根目录：`D:\Development\Workspaces\boundless-whbis`
参与分析的文件数：96（跳过依赖/构建产物目录和空文件、超小文件）
相似度阈值：Jaccard >= 0.3

## 一、内容高度相似的文件组（优先合并候选）

（没有超过阈值的相似文件组）
## 二、文件名同族（同一功能的不同变体，人工确认是否合并）

- 族 `auth`：`api/auth.ts`、`src/utils/auth.ts`
- 族 `scan-routes`：`scripts/scan/scan-routes-amap.mjs`、`scripts/scan/scan-routes.mjs`
- 族 `speedrank`：`src/components/SpeedRank.vue`、`src/utils/speedRank.ts`

## 三、被多个脚本共用的辅助模块（保留，不要当重复文件合并）

- `src/utils/asset.ts` ← 被 13 处引用：`src/App.vue`、`src/components/DataPanel.vue`、`src/components/FavPanel.vue`、`src/components/LineDb.vue`、`src/components/LineMap.vue`、`src/components/LineSearch.vue`、`src/components/LineStops.vue`、`src/components/OpsArchive.vue`、`src/pages/login/login.vue`、`src/utils/busId.ts`、`src/utils/busNumber.ts`、`src/utils/cityBus.ts`、`src/utils/lineAsset.ts`
- `src/config.js` ← 被 12 处引用：`src/components/DataPanel.vue`、`src/components/LineDb.vue`、`src/components/LineMap.vue`、`src/components/LinePlan.vue`、`src/components/LineSearch.vue`、`src/components/LineStops.vue`、`src/pages/map/map.vue`、`src/utils/api.ts`、`src/utils/auth.ts`、`src/utils/cityBus.ts`、`src/utils/favorites.ts`、`src/utils/palmBus.ts`
- `src/utils/busNumber.ts` ← 被 8 处引用：`src/App.vue`、`src/components/DataPanel.vue`、`src/components/LineMap.vue`、`src/components/LinePlan.vue`、`src/components/LineStops.vue`、`src/components/OpsArchive.vue`、`src/components/SpeedRank.vue`、`src/utils/cityBus.ts`
- `src/utils/companies.ts` ← 被 8 处引用：`src/components/DataPanel.vue`、`src/components/FavPanel.vue`、`src/components/LineDb.vue`、`src/components/LineMap.vue`、`src/components/LineSearch.vue`、`src/components/LineStops.vue`、`src/utils/lineAsset.ts`、`src/utils/lineIndex.ts`
- `scripts/lib/_loadRouteClean.mjs` ← 被 7 处引用：`scripts/build/build-foreign-assets.mjs`、`scripts/build/build-manifest.mjs`、`scripts/build/build-net-from-assets.mjs`、`scripts/scan/scan-routes-amap.mjs`、`scripts/scan/scan-routes.mjs`、`scripts/test/test-route-clean.mjs`、`scripts/validate/validate-cross.mjs`
- `scripts/probes/probe-auth.mjs` ← 被 7 处引用：`scripts/probes/probe-auth.mjs`、`scripts/probes/probe-copy-menu.mjs`、`scripts/probes/probe-ctrl-row.mjs`、`scripts/probes/probe-hover-focus.mjs`、`scripts/probes/probe-lib.mjs`、`scripts/probes/probe-line-suggest.mjs`、`scripts/probes/probe-refresh.mjs`
- `src/utils/settings.ts` ← 被 7 处引用：`src/App.vue`、`src/components/CopyPill.vue`、`src/components/LineMap.vue`、`src/components/LinePlan.vue`、`src/components/LineStops.vue`、`src/pages/map/map.vue`、`src/utils/clipboard.ts`
- `src/utils/clipboard.ts` ← 被 7 处引用：`src/components/DataPanel.vue`、`src/components/LineDb.vue`、`src/components/LineMap.vue`、`src/components/LinePlan.vue`、`src/components/LineStops.vue`、`src/components/OpsArchive.vue`、`src/components/SpeedRank.vue`
- `src/utils/lineIndex.ts` ← 被 7 处引用：`src/components/LineDb.vue`、`src/components/LineMap.vue`、`src/components/LinePlan.vue`、`src/components/LineSearch.vue`、`src/components/LineStops.vue`、`src/utils/cityBus.ts`、`src/utils/speedRank.ts`
- `src/utils/auth.ts` ← 被 6 处引用：`api/auth.ts`、`scripts/probes/probe-auth.mjs`、`src/pages/login/login.vue`、`src/pages/map/map.vue`、`src/utils/avatar.ts`、`src/utils/settings.ts`
- `src/components/CopyPill.vue` ← 被 6 处引用：`src/components/DataPanel.vue`、`src/components/LineDb.vue`、`src/components/LineMap.vue`、`src/components/LineStops.vue`、`src/components/OpsArchive.vue`、`src/components/SpeedRank.vue`
- `src/utils/api.ts` ← 被 5 处引用：`src/App.vue`、`src/components/LineMap.vue`、`src/components/LinePlan.vue`、`src/components/LineStops.vue`、`src/utils/cityBus.ts`
- `src/utils/md5.ts` ← 被 4 处引用：`scripts/scan/scan-org-live.mjs`、`src/utils/auth.ts`、`src/utils/cityBus.ts`、`src/utils/palmBus.ts`
- `src/components/FavStar.vue` ← 被 4 处引用：`src/components/LineDb.vue`、`src/components/LineMap.vue`、`src/components/LineSearch.vue`、`src/components/LineStops.vue`
- `src/utils/busBrand.ts` ← 被 4 处引用：`src/components/LineMap.vue`、`src/components/LinePlan.vue`、`src/components/LineStops.vue`、`src/components/SpeedRank.vue`
- `scripts/probes/probe-lib.mjs` ← 被 3 处引用：`scripts/probes/probe-label-overlap.mjs`、`scripts/probes/probe-lib.mjs`、`scripts/probes/probe-line-colors.mjs`
- `src/utils/cityBus.ts` ← 被 3 处引用：`src/components/DataPanel.vue`、`src/components/LineMap.vue`、`src/components/SpeedRank.vue`
- `src/utils/panelResize.ts` ← 被 3 处引用：`src/components/FloatWin.vue`、`src/components/LineMap.vue`、`src/components/SpeedRank.vue`
- `src/utils/panelPos.ts` ← 被 3 处引用：`src/components/FloatWin.vue`、`src/components/LineMap.vue`、`src/components/SpeedRank.vue`
- `src/utils/dropdown.ts` ← 被 3 处引用：`src/components/LineDb.vue`、`src/components/LineSearch.vue`、`src/pages/map/map.vue`
- `src/utils/geo.ts` ← 被 3 处引用：`src/components/LineMap.vue`、`src/components/LineStops.vue`、`src/components/SpeedRank.vue`
- `src/utils/busArrival.ts` ← 被 3 处引用：`src/components/LineMap.vue`、`src/components/LineStops.vue`、`src/utils/cityBus.ts`
- `src/utils/routeClean.ts` ← 被 3 处引用：`src/components/LineMap.vue`、`src/components/LineStops.vue`、`src/utils/lineAsset.ts`
- `src/utils/lineAsset.ts` ← 被 3 处引用：`src/components/LineMap.vue`、`src/components/LineStops.vue`、`src/components/SpeedRank.vue`
- `src/utils/speedRank.ts` ← 被 3 处引用：`src/components/LineMap.vue`、`src/components/LinePlan.vue`、`src/components/SpeedRank.vue`
- `src/utils/busId.ts` ← 被 3 处引用：`src/utils/api.ts`、`src/utils/cityBus.ts`、`src/utils/palmBus.ts`
- `scripts/lib/_validate.mjs` ← 被 2 处引用：`scripts/scan/scan-routes-amap.mjs`、`scripts/validate/validate-routes.mjs`
- `src/utils/pagination.ts` ← 被 2 处引用：`src/components/DataPanel.vue`、`src/components/LineDb.vue`
- `src/utils/favorites.ts` ← 被 2 处引用：`src/components/FavPanel.vue`、`src/components/FavStar.vue`
- `src/utils/palmBus.ts` ← 被 2 处引用：`src/components/LineMap.vue`、`src/components/LineStops.vue`
- `src/static/lines/foreign-lines.json` ← 被 2 处引用：`src/utils/lineAsset.ts`、`src/utils/lineIndex.ts`

## 四、全部参与分析的脚本文件

- `api/auth.ts` ｜ 191 行
- `api/vehicle-ops.ts` ｜ 1361 行
- `deploy/cloudflare-cron-worker.js` ｜ 322 行
- `deploy/cloudflare-worker.js` ｜ 158 行
- `scripts/auto-collect.mjs` ｜ 511 行
- `scripts/build/build-foreign-assets.mjs` ｜ 182 行
- `scripts/build/build-foreign-net.mjs` ｜ 135 行
- `scripts/build/build-manifest.mjs` ｜ 172 行
- `scripts/build/build-net-from-assets.mjs` ｜ 176 行
- `scripts/build/sync-android-assets.mjs` ｜ 162 行
- `scripts/lib/_geo.mjs` ｜ 155 行
- `scripts/lib/_validate.mjs` ｜ 195 行
- `scripts/probes/probe-auth.mjs` ｜ 58 行
- `scripts/probes/probe-copy-menu.mjs` ｜ 310 行
- `scripts/probes/probe-ctrl-row.mjs` ｜ 408 行
- `scripts/probes/probe-hover-focus.mjs` ｜ 273 行
- `scripts/probes/probe-label-overlap.mjs` ｜ 86 行
- `scripts/probes/probe-lib.mjs` ｜ 125 行
- `scripts/probes/probe-line-colors.mjs` ｜ 97 行
- `scripts/probes/probe-line-suggest.mjs` ｜ 330 行
- `scripts/probes/probe-refresh.mjs` ｜ 488 行
- `scripts/scan/learn-bus-ids.mjs` ｜ 313 行
- `scripts/scan/scan-amap-ids.mjs` ｜ 518 行
- `scripts/scan/scan-busnumber-api.mjs` ｜ 183 行
- `scripts/scan/scan-buspedia-fleet.mjs` ｜ 314 行
- `scripts/scan/scan-city-snapshot.mjs` ｜ 356 行
- `scripts/scan/scan-foreign.mjs` ｜ 592 行
- `scripts/scan/scan-lines.mjs` ｜ 833 行
- `scripts/scan/scan-org-live.mjs` ｜ 318 行
- `scripts/scan/scan-palm-all.mjs` ｜ 348 行
- `scripts/scan/scan-poi-newbus.mjs` ｜ 542 行
- `scripts/scan/scan-routes-amap.mjs` ｜ 1179 行
- `scripts/scan/scan-routes.mjs` ｜ 1171 行
- `scripts/scan/scan-vehicle-ops.mjs` ｜ 665 行
- `scripts/test/test-busid.mjs` ｜ 120 行
- `scripts/test/test-md5.mjs` ｜ 115 行
- `scripts/test/test-route-clean.mjs` ｜ 190 行
- `scripts/test/test-vehicle-ops-write.mjs` ｜ 425 行
- `scripts/tools/analyze-merge-candidates.mjs` ｜ 187 行
- `scripts/tools/archive-vehicle-ops.mjs` ｜ 262 行
- `scripts/tools/cleanup-old-batchs.mjs` ｜ 99 行
- `scripts/tools/compare-js-ts.mjs` ｜ 98 行
- `scripts/tools/fix-bynum.cjs` ｜ 59 行
- `scripts/tools/generate-brands.mjs` ｜ 186 行
- `scripts/tools/generate-busid-dict.mjs` ｜ 379 行
- `scripts/tools/set-h5-base.mjs` ｜ 39 行
- `scripts/validate/validate-cross.mjs` ｜ 198 行
- `scripts/validate/validate-routes.mjs` ｜ 197 行
- `src/App.vue` ｜ 102 行
- `src/components/CopyPill.vue` ｜ 124 行
- `src/components/DataPanel.vue` ｜ 1709 行
- `src/components/FavPanel.vue` ｜ 302 行
- `src/components/FavStar.vue` ｜ 96 行
- `src/components/FloatWin.vue` ｜ 558 行
- `src/components/LineDb.vue` ｜ 1153 行
- `src/components/LineMap.vue` ｜ 8680 行
- `src/components/LinePlan.vue` ｜ 1162 行
- `src/components/LineSearch.vue` ｜ 903 行
- `src/components/LineStops.vue` ｜ 1323 行
- `src/components/OpsArchive.vue` ｜ 418 行
- `src/components/Signboard.vue` ｜ 235 行
- `src/components/SpeedRank.vue` ｜ 1091 行
- `src/config.js` ｜ 68 行
- `src/main.js` ｜ 22 行
- `src/pages/login/login.vue` ｜ 435 行
- `src/pages/map/map.vue` ｜ 2105 行
- `src/utils/api.ts` ｜ 249 行
- `src/utils/asset.ts` ｜ 32 行
- `src/utils/auth.ts` ｜ 689 行
- `src/utils/avatar.ts` ｜ 194 行
- `src/utils/busArrival.ts` ｜ 96 行
- `src/utils/busBrand.ts` ｜ 72 行
- `src/utils/busDir.ts` ｜ 161 行
- `src/utils/busId.ts` ｜ 150 行
- `src/utils/busNumber.ts` ｜ 235 行
- `src/utils/cityBus.ts` ｜ 1109 行
- `src/utils/clipboard.ts` ｜ 766 行
- `src/utils/companies.ts` ｜ 354 行
- `src/utils/dropdown.ts` ｜ 227 行
- `src/utils/favorites.ts` ｜ 192 行
- `src/utils/geo.ts` ｜ 190 行
- `src/utils/kdtree.ts` ｜ 233 行
- `src/utils/lineAsset.ts` ｜ 152 行
- `src/utils/lineIndex.ts` ｜ 335 行
- `src/utils/md5.ts` ｜ 317 行
- `src/utils/osrm.ts` ｜ 428 行
- `src/utils/pagination.ts` ｜ 103 行
- `src/utils/palmBus.ts` ｜ 347 行
- `src/utils/panelPos.ts` ｜ 269 行
- `src/utils/panelResize.ts` ｜ 421 行
- `src/utils/routeClean.ts` ｜ 603 行
- `src/utils/settings-presets.ts` ｜ 3552 行
- `src/utils/settings.ts` ｜ 955 行
- `src/utils/speedRank.ts` ｜ 310 行
- `src/utils/xlsx.ts` ｜ 323 行
- `vite.config.js` ｜ 81 行
