package com.boundless.whbis.app.data

/**
 * 营运公司字典 + 分片映射（对齐 src/utils/companies.ts 与 src/utils/routeClean.ts）。
 * 分片路径必须与 H5 端 shardOf / foreignShardOf 完全一致，否则 assets 里的走向分片查不到。
 */

data class CompanyInfo(
    val abbr: String,
    val short: String,
    val name: String,
    val color: String
)

val COMPANIES: Map<String, CompanyInfo> = linkedMapOf(
    "JT" to CompanyInfo("JT", "公交集团", "武汉公交集团", "#6366F1"),
    "CC" to CompanyInfo("CC", "蔡城公交", "蔡城公交", "#F59E0B"),
    "ML" to CompanyInfo("ML", "木兰公交", "木兰公交", "#10B981"),
    "HQ" to CompanyInfo("HQ", "汉奇公交", "汉奇智慧出行", "#A855F7"),
    "XZ" to CompanyInfo("XZ", "新洲公交", "新洲公交", "#0EA5E9"),
    "XL" to CompanyInfo("XL", "协力公交", "协力公交", "#84CC16"),
    "YK" to CompanyInfo("YK", "尧康公交", "尧康公交", "#14B8A6"),
    "JC" to CompanyInfo("JC", "江夏公交", "江夏公交", "#F97316"),
    "SS" to CompanyInfo("SS", "盛世通公交", "盛世通运输", "#64748B")
)

/** 筛选器展示顺序 */
val COMPANY_KEYS: List<String> = COMPANIES.keys.toList()

/** 公司全名关键词 → 公司 key（org 字段才是 P 线 / 盛世通等号段重叠线路的权威判据） */
private val ORG_KEYWORDS: List<Pair<String, List<String>>> = listOf(
    "SS" to listOf("盛世通"),
    "CC" to listOf("蔡城", "蔡甸"),
    "ML" to listOf("木兰", "黄陂"),
    "HQ" to listOf("汉奇"),
    "XZ" to listOf("新洲"),
    "XL" to listOf("协力"),
    "YK" to listOf("尧康"),
    "JC" to listOf("江夏")
)

/**
 * 按线路号号段推断公司 key（只区分号段独占的公司，其余归 JT；与 H5 companyKeyOfNo 同口径）。
 * 走向分片路径以此为准 —— 已对全部 1333 条索引 × 资产文件逐一核对 100% 命中。
 */
fun companyKeyOfNo(no: String): String {
    val s = no.trim().uppercase()
    if (s.isEmpty()) return "JT"
    return when {
        s.startsWith("汉奇") || s.startsWith("HQ") -> "HQ"
        s.length > 1 && s[0] == 'C' && s[1].isDigit() -> "CC"
        s.length > 1 && s[0] == 'P' && s[1].isDigit() -> "ML"
        s.length > 1 && s[0] == 'Z' && s[1].isDigit() -> "XZ"
        s.startsWith("4308") -> "YK"
        s.length == 4 && s[0] == 'J' && s.substring(1).all { it.isDigit() } -> "JC"
        else -> "JT"
    }
}

/** 按公司全名（org）识别公司 key，识别不了返回 null */
fun companyKeyOfOrg(org: String): String? {
    val s = org.trim()
    if (s.isEmpty()) return null
    for ((key, kws) in ORG_KEYWORDS) {
        if (kws.any { s.contains(it) }) return key
    }
    return null
}

/** 线路归属：号段能确定非集团时以号段为准（与资产分片一致），否则看公司全名 */
fun companyKeyOfLine(no: String, org: String): String {
    val byNo = companyKeyOfNo(no)
    if (byNo != "JT") return byNo
    return companyKeyOfOrg(org) ?: "JT"
}

/** FNV-1a 32 位哈希（与 H5 端 Math.imul 版本结果一致） */
fun fnv1aHash(s: String): Long {
    var h = 2166136261L
    for (c in s) {
        h = h xor c.code.toLong()
        h = (h * 16777619L) and 0xFFFFFFFFL
    }
    return h
}

/** 集团线路分片：JT + 两位数字（00~63） */
fun shardOf(no: String): String {
    val s = no.trim()
    return "JT" + String.format("%02d", (fnv1aHash(s) % 64).toInt())
}

/** 非集团线路分片：大写缩写 + 两位数字（01~08） */
fun foreignShardOf(no: String, abbr: String): String {
    val s = no.trim()
    return abbr + String.format("%02d", (fnv1aHash(s) % 8 + 1).toInt())
}

/** 线路号自然排序："2" < "10" < "215路区间" < "703" */
fun naturalCompare(a: String, b: String): Int {
    var i = 0
    var j = 0
    while (i < a.length && j < b.length) {
        val ca = a[i]
        val cb = b[j]
        if (ca.isDigit() && cb.isDigit()) {
            var si = i
            while (si < a.length && a[si].isDigit()) si++
            var sj = j
            while (sj < b.length && b[sj].isDigit()) sj++
            val na = a.substring(i, si).trimStart('0')
            val nb = b.substring(j, sj).trimStart('0')
            if (na.length != nb.length) return na.length - nb.length
            val c = na.compareTo(nb)
            if (c != 0) return c
            i = si
            j = sj
        } else {
            val c = ca.uppercaseChar().compareTo(cb.uppercaseChar())
            if (c != 0) return c
            i++
            j++
        }
    }
    return (a.length - i) - (b.length - j)
}

/** 线路列表自然排序比较器 */
val LINE_NATURAL_ORDER: Comparator<Line> = Comparator { a, b -> naturalCompare(a.no, b.no) }