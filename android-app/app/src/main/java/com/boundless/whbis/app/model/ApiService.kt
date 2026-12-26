package com.boundless.whbis.app.model

import com.google.gson.JsonElement
import com.google.gson.annotations.SerializedName
import retrofit2.http.Body
import retrofit2.http.Header
import retrofit2.http.POST

/**
 * 上游接口统一响应壳：判据 success == true 且 msg.code == "20000"，业务数据在 data 里。
 * 与 src/utils/api.ts 的 postOnce() 口径完全一致。
 */
data class ApiEnvelope(
    @SerializedName("success") val success: Boolean = false,
    @SerializedName("msg") val msg: ApiMessage? = null,
    @SerializedName("data") val data: JsonElement? = null
) {
    /** 是否业务成功 */
    val isOk: Boolean get() = success && msg?.code == "20000"

    /** 失败文案 */
    val errorMessage: String get() = msg?.message ?: "请求失败"
}

/** 响应消息体 */
data class ApiMessage(
    @SerializedName("code") val code: String = "",
    @SerializedName("message") val message: String? = null
)

/**
 * 武汉公交实时接口封装。
 * 三条铁律：POST + application/json；openId 必须放请求头；/line 传 lineCode，其余传 lineId。
 */
interface ApiService {

    /** 线路基础信息 */
    @POST("gps-resapi/wechat/bus/line")
    suspend fun line(
        @Header("openId") openId: String,
        @Body body: Map<String, @JvmSuppressWildcards Any>
    ): ApiEnvelope

    /** 计划发车时刻 */
    @POST("gps-resapi/wechat/bus/detailPlanTime")
    suspend fun detailPlanTime(
        @Header("openId") openId: String,
        @Body body: Map<String, @JvmSuppressWildcards Any>
    ): ApiEnvelope

    /** 实时车辆快照 */
    @POST("gps-resapi/wechat/bus/detailData")
    suspend fun detailData(
        @Header("openId") openId: String,
        @Body body: Map<String, @JvmSuppressWildcards Any>
    ): ApiEnvelope
}
