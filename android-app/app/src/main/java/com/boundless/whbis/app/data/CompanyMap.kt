package com.boundless.whbis.app.data

// 公司全字典（缩写/名称/配色/Logo/编号前缀）
data class CompanyInfo(
    val abbr: String,
    val name: String,
    val color: String,
    val logo: String
)

val COMPANIES: Map<String, CompanyInfo> = mapOf(
    "JT" to CompanyInfo("JT", "公交集团", "#6366f1", "/static/img/brand/logo.png"),
    "CC" to CompanyInfo("CC", "蔡城公交", "#f59e0b", "/static/img/brand/logo-cc.svg"),
    "ML" to CompanyInfo("ML", "木兰公交", "#10b981", "/static/img/brand/logo-ml.svg"),
    "HQ" to CompanyInfo("HQ", "汉奇智慧出行", "#a855f7", "/static/img/brand/logo-hq.svg"),
    "XZ" to CompanyInfo("XZ", "新洲公交", "#0ea5e9", "/static/img/brand/logo-xz.svg"),
    "XL" to CompanyInfo("XL", "协力公交", "#84cc16", "/static/img/brand/logo-xl.svg"),
    "YK" to CompanyInfo("YK", "尧康公交", "#14b8a6", "/static/img/brand/logo-yk.svg"),
    "JC" to CompanyInfo("JC", "江夏公交", "#f97316", "/static/img/brand/logo-jc.svg"),
    "SS" to CompanyInfo("SS", "盛世通运输", "#64748b", "/static/img/brand/logo-ss.svg")
)

// 按线路号推断公司 key（P 前缀默认 ML）
fun companyKeyOfNo(no: String): String {
    val s = no.trim().uppercase()
    if (s.isEmpty()) return "JT"
    return when {
        s.length > 1 && s[0] == 'C' && s[1].isDigit() -> "CC"
        s.length > 1 && s[0] == 'Z' && s[1].isDigit() -> "XZ"
        s.length > 1 && s[0] == 'P' && s[1].isDigit() -> "ML"
        s.length > 2 && s[0] == 'H' && s[1] == 'Q' && s.substring(2).all { it.isDigit() } -> "HQ"
        s.contains("汉奇") && s.substringAfter("汉奇").all { it.isDigit() } -> "HQ"
        s.startsWith("4308") -> "YK"
        s.length == 4 && s[0] == 'J' && s.substring(1).all { it.isDigit() } -> "JC"
        else -> "JT"
    }
}

// FNV-1a 32 位哈希（mod 64）
fun fnv1aHash(s: String): Long {
    var h = 2166136261L
    for (c in s) {
        h = h xor c.code.toLong()
        h = (h * 16777619L) and 0xFFFFFFFFL
    }
    return h
}

// 集团线路分片：JT + 两位数字（00~63）
fun shardOf(no: String): String {
    val s = no.trim()
    val h = fnv1aHash(s)
    return "JT" + String.format("%02d", (h % 64).toInt())
}

// 非集团线路分片：大写缩写 + 两位数字（01~08）
fun foreignShardOf(no: String, abbr: String): String {
    val s = no.trim()
    val h = fnv1aHash(s)
    return abbr + String.format("%02d", (h % 8 + 1).toInt())
}

// 线路归属：先查台账，再号段推断
fun resolveCompanyKey(lineNo: String): String {
    val s = lineNo.trim().uppercase()
    return companyKeyOfNo(s)
}
