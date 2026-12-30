// @ts-nocheck — 纯 JS 语义（无类型标注）：与现有 utils 保持一致
// ─────────────────────────────────────────────────────────────
// mobile/cityNet.ts — 移动端全市线网底图
//   复用 cityBus 的 loadCityNet（全量线路走向），按移动端预算裁剪并预投影，
//   输出可直接喂给 Canvas 的墨卡托折线，避免每帧做经纬度换算。
// ─────────────────────────────────────────────────────────────
import { loadCityNet } from "../cityBus.ts"

// 经度 → 墨卡托归一化 x
function mercX(lng) {
  return (Number(lng) * Math.PI) / 180
}

// 纬度 → 墨卡托归一化 y
function mercY(lat) {
  return Math.log(Math.tan(Math.PI / 4 + (Number(lat) * Math.PI) / 360))
}

// 最多绘制的方向数 / 点数（移动端解码与逐帧批绘的预算）
const MAX_PATHS = 420
const MAX_POINTS = 16000
// 单条方向最多保留的点数
const MAX_PTS_PER_DIR = 48

// 加载并裁剪全市线网；失败返回空路径，调用方按无底图降级
export async function loadMobileCityNet() {
  let net = null
  try {
    net = await loadCityNet()
  } catch (e) {
    net = null
  }
  if (!net || !Array.isArray(net.dirs)) return { paths: [], bbox: null }
  // 站点多的主干线优先（视觉权重高）
  const dirs = net.dirs.filter((d) => d && d.n >= 2).sort((a, b) => b.n - a.n).slice(0, MAX_PATHS)
  const paths = []
  let budget = MAX_POINTS
  for (const d of dirs) {
    if (budget <= 0) break
    // parts 是分段索引对，缺失时整条为一个段
    const parts = Array.isArray(d.parts) && d.parts.length ? d.parts : [[0, d.n - 1]]
    for (const seg of parts) {
      if (!seg) continue
      const from = seg[0]
      const to = seg[1]
      if (to - from < 1 || budget <= 0) continue
      const step = Math.max(1, Math.ceil((to - from + 1) / MAX_PTS_PER_DIR))
      const us = []
      const vs = []
      for (let i = from; i <= to; i += step) {
        const lng = Number(d.p[i * 2])
        const lat = Number(d.p[i * 2 + 1])
        if (!isFinite(lng) || !isFinite(lat)) continue
        us.push(mercX(lng))
        vs.push(mercY(lat))
      }
      if (us.length < 2) continue
      paths.push({ dir: Number(d.dir) ? 1 : 0, u: new Float64Array(us), v: new Float64Array(vs) })
      budget -= us.length
    }
  }
  return { paths, bbox: net.bbox || null }
}
