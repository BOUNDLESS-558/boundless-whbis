// @ts-nocheck — 纯 JS 语义（无类型标注）：与现有 utils 保持一致
// ─────────────────────────────────────────────────────────────
// mobile/stopLines.ts — 站点可换乘公交线路匹配
//   与桌面端 LineMap.computeStopLines 同一口径：全市线网坐标里逐方向
//   做包围盒快速排除 + 80m 距离精判，再用线路库补起讫站与运营公司。
// ─────────────────────────────────────────────────────────────
import { loadCityNet } from "../cityBus.ts"
import { allLines } from "../lineIndex.ts"
import { companyOf } from "../companies.ts"
import { assetUrl } from "../asset.ts"
import { distance } from "../geo.ts"

// 查指定站点（经纬度）有哪些其它公交线路途经；curNo 为当前线路号（标记 cur）
export async function fetchStopTransferLines(lat, lng, curNo) {
  const out = []
  const la = Number(lat)
  const ln = Number(lng)
  if (!isFinite(la) || !isFinite(ln)) return out
  let net = null
  try {
    net = await loadCityNet()
  } catch (e) {
    net = null
  }
  if (!net || !Array.isArray(net.dirs)) return out
  // ≈ 180m 的快速排除带，先把绝大多数方向挡掉再精算
  const M = 0.0016
  const seen = new Map()
  for (const d of net.dirs) {
    if (seen.has(d.no)) continue
    const bb = d.bb
    if (!bb || ln < bb[0] - M || ln > bb[2] + M || la < bb[1] - M || la > bb[3] + M) continue
    const p = d.p
    for (let i = 0; i + 1 < p.length; i += 2) {
      if (Math.abs(p[i] - ln) > M || Math.abs(p[i + 1] - la) > M) continue
      if (distance(la, ln, p[i + 1], p[i]) <= 80) {
        seen.set(d.no, { no: d.no, code: d.code })
        break
      }
    }
  }
  const lib = new Map(allLines().map((l) => [String(l.no), l]))
  const cur = String(curNo || "").trim()
  seen.forEach((d) => {
    const l = lib.get(String(d.no)) || {}
    // 已停运线路不展示：无在运车辆，走向也只是历史档案
    if (l.status === "停运") return
    let org = ""
    let orgTag = null
    try {
      const company = companyOf(l)
      org = company && company.label ? String(company.label) : ""
      // 与 PC 端换乘卡一致：集团解析成「金色圆圈序号 + 简称」，非集团给 logo + 公司名
      const cMatch = org.match(/公交集团[·・]?([一二三四五六七八九])营运公司/)
      const cnToArabic = { "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 }
      if (cMatch) {
        orgTag = { no: cnToArabic[cMatch[1]], short: cMatch[1] + "公司", isForeign: false, logo: "" }
      } else if (company && company.key !== "JT") {
        orgTag = {
          no: "?",
          short: org,
          isForeign: true,
          logo: company.logo ? assetUrl(company.logo) : "",
        }
      }
    } catch (e) {
      org = ""
    }
    out.push({
      no: d.no,
      code: d.code,
      start: l.start || "",
      end: l.end || "",
      order: l.order != null ? l.order : 999999,
      cur: String(d.no) === cur,
      org,
      orgTag,
    })
  })
  out.sort((a, b) => a.order - b.order || (a.cur ? -1 : 1))
  return out
}
