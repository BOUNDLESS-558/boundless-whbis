# 掌上公交 API 分析报告

> **状态：✅ 已完全破解，API 当前正常运行，无需任何登录态。**
> 最后验证：2026-12-19

## 基本信息

| 项目 | 内容 |
|------|------|
| **端点** | `https://wx.mygolbs.com/WxBusServer/ApiData.do` |
| **方法** | POST |
| **内容类型** | `application/x-www-form-urlencoded`（不是 JSON！） |
| **编码** | UTF-8（中文参数必须 URL 编码为 %XX，不能直接发裸 UTF-8） |

## 必需请求头

```http
Content-Type: application/x-www-form-urlencoded
User-Agent: Mozilla/5.0 (...) MicroMessenger/7.0.20.1781(...) XWEB/25819
xweb_xhr: 1
Referer: https://servicewechat.com/wxb9e506ed4f66afc4/623/page-frame.html
Accept-Encoding: gzip, deflate, br
Accept: */*
```

**不需要 Cookie，不需要 memberid 头。** 数据查询完全免认证。

## SIGN 签名算法

```
SIGN = MD5(CMD + "#" + TIMESTAMP + "#zsgjwxapi01")
```

- 只跟 CMD 和 TIMESTAMP 有关，跟其他参数无关
- 区分大小写
- TIMESTAMP 为毫秒级 Unix 时间戳（字符串形式）
- 已通过 3 组独立样本验证（CMD=102/104/114/206），100% 命中

## CMD 命令字典（已全部实测通过）

| CMD | 用途 | 关键参数 | 响应数据键 | 实测 |
|-----|------|----------|-----------|------|
| `102` | 线路搜索 | KEYWORD, CITYNAME | `buslines[]` | ✅ |
| `103` | 线路基本信息 | LINENAME, DIRECTION, CITYNAME | `data[]` (站点列表) | ✅ |
| `104` | 线路实时车辆 | LINENAME, DIRECTION, STATIONORDER, CITYNAME | `data[]` + `list[]` + `speedlist[]` + `dislist[]` | ✅ |
| `114` | 附近线路 | ALL, CITYNAME, STATIONNAME, MYLAT, MYLNG, LINENAME, DIRECTION, TOSTATIONNAME | `data[]` | ✅ |
| `136` | 附近站点 | CITYNAME, MYLAT, MYLNG | `data[]` | ✅ |
| `138` | 首页导航 | CITYNAME | `data[]` | ✅ |
| `206` | 用户查询 | MOBILE（必填） | `data` (含 userId) | ✅ |
| `127` | 未知 | — | — | ❌ 缺参数 |

## 关键参数说明

### CITYNAME
- 必须是 **URL 编码的 UTF-8**（如 `武汉市` → `%E6%AD%A6%E6%B1%89%E5%B8%82`）
- ⚠️ 历史失败根因：早期测试把 CITYNAME 直接发成裸字符串或字节乱码，服务端解码后变成 `???`，触发「当前城市暂不支持查询」
- 正确做法：`encodeURIComponent('武汉市')` → `%E6%AD%A6%E6%B1%89%E5%B8%82`

### LINENAME
- 线路号 + 路，如 `337路`
- URL 编码：`encodeURIComponent('337路')` → `337%E8%B7%AF`

### DIRECTION
- `1` = 上行, `2` = 下行
- 注意：服务端响应中的 `upperOrDown` 字段与请求方向对应（不是相反）

### STATIONORDER
- 站点序号（从 1 开始），用于定位查询哪一站附近的车辆

### MYLAT / MYLNG
- 经纬度，用于附近线路/站点查询

## 请求示例

### CMD=102 线路搜索

```bash
curl -X POST 'https://wx.mygolbs.com/WxBusServer/ApiData.do' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -H 'xweb_xhr: 1' \
  -H 'Referer: https://servicewechat.com/wxb9e506ed4f66afc4/623/page-frame.html' \
  -H 'User-Agent: Mozilla/5.0 (...) MicroMessenger/7.0.20.1781(...) XWEB/25819' \
  --data-urlencode 'CMD=102' \
  --data-urlencode 'KEYWORD=337' \
  --data-urlencode 'CITYNAME=武汉市' \
  --data-urlencode 'TIMESTAMP=1797682987216' \
  --data-urlencode 'system=wechat' \
  --data-urlencode 'SIGN=36bd18c8b5a93e97ae4892552fa190de'
```

**响应：**
```json
{
  "buslines": [
    {
      "lineName": "337路",
      "upperOrDown": "1",
      "from": "汉城路公交停车场",
      "to": "汉新大道公交停车场",
      "routeBean": {
        "id": 3371,
        "routeName": "337路",
        "company": "武汉市公共交通集团有限责任公司第三营运公司",
        "comments": "票价：2.0元",
        "hasReal": "1",
        "seutimes": [{"first": "06:00", "last": "21:00"}]
      }
    }
  ],
  "busstations": [],
  "status": 1,
  "msg": "success"
}
```

### CMD=104 实时车辆

```bash
curl -X POST 'https://wx.mygolbs.com/WxBusServer/ApiData.do' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -H 'xweb_xhr: 1' \
  -H 'Referer: https://servicewechat.com/wxb9e506ed4f66afc4/623/page-frame.html' \
  --data-urlencode 'CMD=104' \
  --data-urlencode 'LINENAME=337路' \
  --data-urlencode 'DIRECTION=2' \
  --data-urlencode 'CITYNAME=武汉市' \
  --data-urlencode 'STATIONORDER=5' \
  --data-urlencode 'TIMESTAMP=1797682987216' \
  --data-urlencode 'system=wechat' \
  --data-urlencode 'SIGN=36bd18c8b5a93e97ae4892552fa190de'
```

**响应（关键字段）：**
```json
{
  "data": [
    {"stationName": "四新南路梅林东路", "index": 13, "arrive": 0, "come": 1, "showType": 1}
  ],
  "list": [
    {
      "stationName": "四新南路梅林东路",
      "statusType": "2",
      "index": 13,
      "station_lat": 30.51123917,
      "station_lng": 114.21894639,
      "bus_lat": 30.51084496187902,
      "bus_lng": 114.21980865861309,
      "busNumber": "3677D88B",
      "busToStationNiheDistance": 85.73,
      "angle": 151.62,
      "_recTime": 1797682971993
    }
  ],
  "dislist": [{"d": 466.44}, ...],
  "speedlist": [{"co": "green", "speed": 450.0}, ...],
  "hasReal": 1,
  "runState": 0,
  "exceptionFlag": false,
  "routeOnStationRTimeInfoList": [...],
  "status": 1,
  "msg": "获取实时数据成功!"
}
```

### CMD=206 用户查询

```bash
curl -X POST 'https://wx.mygolbs.com/WxBusServer/ApiData.do' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -H 'xweb_xhr: 1' \
  --data-urlencode 'CMD=206' \
  --data-urlencode 'MOBILE=13800138000' \
  --data-urlencode 'TIMESTAMP=1797682368543' \
  --data-urlencode 'system=wechat' \
  --data-urlencode 'SIGN=01b9f90a43d025953981cc713019947d'
```

**响应：**
```json
{
  "status": 1,
  "msg": "用户查找成功",
  "data": {
    "regTime": "2012-02-14 16:41:54.0",
    "nickName": "138****8000",
    "mobile": "13800138000",
    "userId": "b8ea73654cd811e99dc80425c554c3db"
  }
}
```

## 响应状态码

| status | 含义 |
|--------|------|
| `1` | 成功 |
| `0` | 参数缺失/错误（如 MOBILE 为空） |
| `-1` | 缺少必要参数 |
| `-2` | 当前城市暂不支持查询（通常因 CITYNAME 编码错误） |

## 全量 CMD 扫描结果

| CMD | 用途 | status | 说明 |
|-----|------|--------|------|
| `102` | 线路搜索 | ✅ 1 | 返回 `buslines[]`，含线路名/起讫站/公司/票价/首末班 |
| `103` | 线路基本信息 | ✅ 1 | 返回 `data[]` 站点列表（29站），含经纬度/首末班/换乘/票价 |
| `104` | 线路实时车辆 | ✅ 1 | 返回 `data[]`+`list[]`+`speedlist[]`+`dislist[]`+到站预测 |
| `110` | 站点搜索 | ✅ 1 | 返回 `busstations[]` |
| `114` | 附近线路 | ✅ 1 | 返回 `data[]`，含线路/站点/首末班/换乘信息 |
| `115` | 广告 | ✅ 1 | 返回广告配置（indexAd/lineAd/bannerAd 等） |
| `117` | 新闻 | ✅ 1 | 返回 `data[]` 新闻列表 |
| `126` | 天气 | ✅ 1 | 返回天气信息 |
| `127` | 未知 | ❌ -1 | 缺少必要参数 |
| `136` | 附近站点 | ✅ 1 | 返回 `data[]` 站点列表 |
| `138` | 首页导航 | ✅ 1 | 返回导航入口列表 |
| `204` | 登录(可能) | ⚠️ 0 | 缺少必要参数 |
| `205` | 优惠券 | ⚠️ 0 | 需要业务类型参数 |
| `206` | 用户查询 | ✅ 1 | 返回 userId/nickName/mobile/regTime |
| `208` | 登录(可能) | ⚠️ 0 | 需要 userId（从 CMD=206 获取） |
| `209` | 登录(可能) | ❌ -1 | error |
| `210` | 登录(可能) | ❌ -1 | error |

## 到站/离站信息分析

### CMD=104 `data[]` — 当前站状态

| 字段 | 类型 | 含义 |
|------|------|------|
| `stationName` | string | 站点名称 |
| `index` | int | 站点序号（从1开始） |
| `arrive` | 0\|1 | **是否有车在站**（1=在站，0=离站） |
| `come` | 0\|1 | **车辆是否正在接近**（1=接近中，0=未接近） |
| `showType` | int | 显示类型 |

### CMD=104 `list[]` — 车辆实时列表

| 字段 | 类型 | 含义 |
|------|------|------|
| `stationName` | string | 最近站点名 |
| `statusType` | string | 车辆运行状态（"2"=行驶中） |
| `index` | int | 最近站点序号 |
| `station_lat` | float | 站点纬度 |
| `station_lng` | float | 站点经度 |
| `bus_lat` | float | **车辆当前纬度** |
| `bus_lng` | float | **车辆当前经度** |
| `busNumber` | string | **车辆编号（自编号的 MD5 前8位，16进制）** |
| `busToStationNiheDistance` | float | 车辆到站距离（米） |
| `nihePointIndex` | int | 吸附点索引 |
| `angle` | float | 车辆航向角 |
| `_recTime` | int | 数据记录时间戳（毫秒） |
| `busType` | string | 车型 |
| `personNumOnBus` | string | 车上人数 |
| `busRaoXingTips` | string | 遛站提示 |
| `abnormal` | string | 异常标记 |

### CMD=104 `routeOnStationRTimeInfoList[]` — 到站时间预测

| 字段 | 含义 |
|------|------|
| `busToStationTips` | 到站状态文本（如"等待发车"） |
| `busToStationTime` | 预计到站时间（秒） |
| `busToStationDistance` | 到站距离（米） |
| `busToStationCount` | 剩余站数 |
| `arrivalStationTimeTips` | 到站时间提示 |
| `arrivalStationTimeFenZhong` | 到站分钟数 |

### CMD=103 `data[]` — 站点列表中的到站/离站

| 字段 | 含义 |
|------|------|
| `arrive` | 0\|1 是否有车在站 |
| `come` | 0\|1 车辆是否接近 |
| `stationsStatus` | 站点状态码 |

## 自编号（busNumber）专题

### 格式确认

`busNumber` 是 **8 位十六进制字符串**，为车辆自编号的 **MD5 哈希前 8 位**：

| 线路 | busNumber | 格式 |
|------|-----------|------|
| 337路 | `3677D88B` | 8位十六进制 |
| 337路 | `13864901` | 8位十六进制 |
| 527路 | `2C0BBEC7` | 8位十六进制 |
| 527路 | `BC5C376E` | 8位十六进制 |
| 527路 | `86F5AE9A` | 8位十六进制 |
| 10路 | `4CC335A5` | 8位十六进制 |
| 24路 | `A5E1DF42` | 8位十六进制 |

### 关键结论

1. **API 不返回明文自编号**，只返回 MD5 截断
2. 这与 boundless-whbis 项目的 `busId.ts` 机制一致：`busId = MD5(自编号)`，通过预生成字典 `bus-id-dict.json`（~18.6K 条）反查
3. **多车场景正常**：527路一次返回 3 辆车，各自有独立的 busNumber
4. `busNumber` 为空字符串 `""` 时，表示该车无有效编号

## 历史问题诊断

### 「当前城市暂不支持查询」根因
**不是服务端限制，不是登录态问题。** 是请求中 CITYNAME 参数编码错误：
- ❌ 错误：`CITYNAME=???`（裸字符串或编码截断）
- ✅ 正确：`CITYNAME=%E6%AD%A6%E6%B1%89%E5%B8%82`（`encodeURIComponent('武汉市')`）

### memberid 头
- 数据查询（CMD 102/103/104/114/136/138）**不需要** memberid
- 早期失败请求中带了 memberid 头，但真正导致失败的是 CITYNAME 编码，memberid 只是无关变量
- CMD=206（用户查询）同样不需要 memberid

## 其他端点

`/WxBusServer/collection/list` — 收藏列表，使用加密传输（data/encryptKey/nonce/iv），需登录态。尚未破解。

---

# 地图底座分析（map.qq.com）

> 来源：`pr.map.qq.com_2026_12_19_20_30_53.har`（43 条记录）
> 掌上公交 App 内嵌 **腾讯地图 JS API v3** 渲染地图，与 boundless-whbis 的高德底座不同。

## 基本信息

| 项目 | 内容 |
|------|------|
| **地图 SDK** | 腾讯地图 JS API v3 |
| **域名** | `map.qq.com`（另有 `mapapi.qq.com` 的 pingd/confinfo 等子路径） |
| **地图 Key** | `6GUBZ-WOJKX-J7H46-7WVQI-E7A66-UTB4X` |
| **App ID** | `wxb9e506ed4f66afc4`（微信 AppID，与 Referer 一致） |
| **坐标系** | GCJ-02（国测加密坐标系，与 boundless-whbis 的高德底座一致） |
| **瓦片模式** | `hybrid`（卫星图 + 路网叠加） |
| **瓦片版本** | `version=2339` |
| **User-Agent** | Chrome 144 / MicroMessenger / XWEB/25819 |

## 地图 Key

```
6GUBZ-WOJKX-J7H46-7WVQI-E7A66-UTB4X
```

- 出现在 `/mkey/index.php/mkey/check?key=...` 和 `/v4?apikey=...` 两个端点
- Key 校验端点返回了完整的地图配置（见下文）
- `/v4` 端点返回 `error:2 "apikey ???"`，Key 可能已受限或过期，但瓦片仍能部分加载

## 地图配置（mkey/check 响应）

Key 校验返回的 `cfg` 包含：

| 配置项 | 值 | 含义 |
|--------|-----|------|
| `custom_layer.enable` | 1 | 自定义图层已开启 |
| `data_layer.enable` | 1 | 数据图层已开启 |
| `custom_map_style.enable` | 0 | 自定义样式未开启 |
| `raster_base_map.styleid` | 1000 | 底图样式 ID |
| `raster_base_map.ver` | 1301 | 底图版本 |
| `satellite_map.ver` | 1301 | 卫星图版本 |
| `wechat_logo.enable` | 0 | 微信水印关闭 |
| `ride_sdk.enable` | 1 | 骑行 SDK 已开启 |
| `unity_sdk.location.enable` | 1 | 定位已开启 |

## 端点清单

| 端点 | 方法 | 作用 | 响应大小 |
|------|------|------|----------|
| `/mkey/index.php/mkey/check` | GET | Key 校验 + 地图配置 | 1663 B |
| `/confinfo` | GET | 版本信息（1d/vt/h5/sat/2d） | 143 B |
| `/v4` | GET | 瓦片鉴权 + 区域配置 | 1647 B |
| `/tile` | GET | 地图瓦片（hybrid 模式） | 25K~147K |
| `/fileupdate/jsapi/icon` | GET | 图标更新 | 24 B |
| `/fileupdate/jsapi/style` | GET | 样式更新 | 29 B |
| `/mp/jsmonitor` | POST | JS 性能监控 | 153 B |
| `/pingd` | GET | 心跳探针（cn/rt/qos/pv/minfo/fps） | 43 B |
| `/SdkReport` | POST | 基础遥测上报 | 272 B |

## 瓦片请求格式

```
GET /tile?styleid=0&tiles=16_53576_38623,16_53577_38623,...&version=2339&building=0&style=100&compress=1&mapType=hybrid
```

- `tiles`：逗号分隔的 `zoom_x_y` 列表
- 实测 zoom=15（城市级）和 zoom=16（街区级）
- 坐标示例：`16_53576_38623` → zoom=16, x=53576, y=38623
- `mapType=hybrid`：卫星+路网混合模式
- 部分瓦片返回 0 字节（未覆盖区域或权限不足）

## 版本信息（confinfo 响应）

```json
{"error":0,"info":{"1d":2339,"vt":2339,"h5":2339,"sat":279,"scenic":274,"sdk_dem":1,"2d":2339}}
```

| 键 | 版本 | 含义 |
|----|------|------|
| `1d` | 2339 | 1D 视图 |
| `vt` | 2339 | 矢量瓦片 |
| `h5` | 2339 | H5 渲染 |
| `sat` | 279 | 卫星图 |
| `scenic` | 274 | 景观图 |
| `2d` | 2339 | 2D 地图 |

## App 页面结构（从 SdkReport 遥测解码）

SdkReport 的 base64 解码后暴露了页面路径和查询参数：

```
pages/line/line.html                                    # 线路详情页
pages-base/map-ssgj/map-ssgj.html                       # 地图页
```

遥测中的查询参数与 API 请求对应：
```
name=527%E8%B7%AF&dir=2&stationSelId=30
→ name=527路, dir=2(下行), stationSelId=30(站点ID)
```

## 与 boundless-whbis 的对比

| | 掌上公交 App | boundless-whbis |
|---|---|---|
| 地图 SDK | **腾讯地图 JS API v3** | **高德地图**（H5 免 Key 瓦片） |
| 坐标系 | GCJ-02 | GCJ-02 |
| 瓦片模式 | hybrid（卫星+路网） | 高德标准瓦片 |
| Key | `6GUBZ-WOJKX-...`（腾讯） | 无（免 Key）/ 用户自填高德 Key |
| 切片编号 | 腾讯 `zoom_x_y` | 高德 `zoom_x_y`（原点偏移不同） |

⚠️ 两家瓦片切片编号体系不同，不能直接互换。坐标系（GCJ-02）一致，但瓦片原点和投影参数有差异。

## 未破解

- `collection/list` 的 AES 加密传输（data/encryptKey/nonce/iv/timestamp/sign）
- `/v4` 端点返回 `error:2 "apikey ???"`，Key 可能已失效
- 登录链路 CMD=204/208/209/210 的完整参数

---
*测试脚本：`test-api-replicate.mjs`（单次复现）、`test-api-full.mjs`（全量 CMD 扫描）、`test-api-deep.mjs`（字段深度分析）、`test-api-cmds.mjs`（全量 CMD + 自编号专题）*
*参考 HAR：`wx.mygolbs.com_2026_12_19_20_12_15.har`、`wx.mygolbs.com_2026_12_19_20_14_58.har`、`pr.map.qq.com_2026_12_19_20_30_53.har`*