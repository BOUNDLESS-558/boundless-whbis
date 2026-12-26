package com.boundless.whbis.app.util

/**
 * 上游接口常量与公共参数。
 * 取值与 src/config.js 的 APP_CONFIG 保持一致，避免两端口径分叉。
 */
object ApiConstants {
    /** 直连基址（原生端无 CORS 限制，无需代理降级） */
    const val BASE_URL = "https://customized.wuhanbus.com/"

    /** 请求头 openId：服务端只检查是否存在，不校验值 */
    const val OPEN_ID = "wx_openid_dev_001"

    /** 城市编码 */
    const val CITY_CODE = "420100"

    /** 小程序 AppId 等客户端标识，服务端可缺省，保留以贴近真实请求 */
    const val XIAOMA_APP_ID = "wxaa1d01cdc96a2c0c"
    const val APP_KEY = "A0CADFE6F3B914A2"
    const val APP_TYPE = 4
    const val CODE_TYPE = 1
    const val CHANNEL_ID = 23000003
    const val APP_SOURCE = 2

    /** 高德标准瓦片（免 Key，GCJ-02，256px），与 LineMap.vue 的 tile 计算同源 */
    const val TILE_URL_TEMPLATE =
        "https://webrd0%d.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=%d&y=%d&z=%d"
}

/** 组装每次请求都要附带的公共业务参数，再叠加业务参数 */
fun apiBody(vararg extra: Pair<String, Any>): Map<String, Any> =
    mapOf(
        "cityCode" to ApiConstants.CITY_CODE,
        "xiaomaAppId" to ApiConstants.XIAOMA_APP_ID,
        "appKey" to ApiConstants.APP_KEY,
        "appType" to ApiConstants.APP_TYPE,
        "codeType" to ApiConstants.CODE_TYPE,
        "channelId" to ApiConstants.CHANNEL_ID,
        "appSource" to ApiConstants.APP_SOURCE
    ) + extra.toMap()

/** lineId 编码：{cityCode}-{线路号}-{方向0|1}，与 config.js 的 buildLineCode 一致 */
fun buildLineCode(lineNo: String, direction: Int = 0): String =
    "${ApiConstants.CITY_CODE}-$lineNo-$direction"

/** 瓦片地址：sub 取 1~4，xyz 为 Web Mercator 瓦片坐标 */
fun tileUrl(x: Int, y: Int, z: Int, sub: Int = 1): String =
    ApiConstants.TILE_URL_TEMPLATE.format(sub, x, y, z)
