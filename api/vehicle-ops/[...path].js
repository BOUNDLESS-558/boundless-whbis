/**
 * Vercel catch-all 路由：把 /api/vehicle-ops/health、/api/vehicle-ops/trigger
 * 等子路径转发给主 handler（api/vehicle-ops.js）。
 *
 * Vercel 文件系统路由只把 api/vehicle-ops.js 映射到 /api/vehicle-ops 单路径，
 * 子路径需要本文件兜底；主 handler 从 req.url 解析子路径（见 subMatch）。
 */
export { default } from '../vehicle-ops.js'
