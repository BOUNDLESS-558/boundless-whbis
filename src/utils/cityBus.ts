// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// cityBus.ts — 全市公交实时数据核心（全市扫描/快照/服务端快照/车辆查找/聚类）
//   数据流：sweepCity 逐方向拉取 → saveSnapshot 存储 → loadSnapshot 读取
//   服务端快照由 city-snapshot.yml 定时写入 Neon，loadServerSnapshot 读取
// ─────────────────────────────────────────────────────────────
// 导入：统一协议请求入口（detail-data 动作）
import { boundlessFetch } from "./api";
// 导入：busId MD5 字典反查，用于把 busId 还原成自编号
import { decryptBusId, ensureOrgIds } from "./busId";
// 导入：到站/离站事件判定（全站唯一权威口径）
import { annotateArrival } from "./busArrival";
// 导入：MD5 摘要，用于按自编号反查车辆
import { md5 } from "./md5";
// 导入：自编号解析/格式化（含车型字母处理）
import { parseBusNo, formatBusNo } from "./busNumber";
// 导入：线路库全量索引
import { allLines } from "./lineIndex";
// 导入：静态资源基址拼接（适配 h5.router.base）
import { assetUrl } from "./asset";
// 导入：全局配置（城市码 / 车辆营运接口地址）
import { APP_CONFIG } from "../config";
// 包围盒宽高比（max/min），无效盒返回 1
function bboxAspectRatio(bb) {
  // 非四元数组或已标记无效（含 Infinity）直接返回 1
  if (!bb || bb.length !== 4 || bb[0] === Infinity)
    // 默认比例
    return 1;
  // 经度跨度
  const w = bb[2] - bb[0];
  // 纬度跨度
  const h = bb[3] - bb[1];
  // 跨度为非正说明盒无效
  if (w <= 0 || h <= 0)
    // 默认比例
    return 1;
  // 长边比短边
  return Math.max(w, h) / Math.min(w, h);
}
// storage 键：全市快照缓存
const CACHE_KEY = "whbis:city-snapshot:v1";
// storage 键：「全市数据需手动刷新」提示标记
const WARN_KEY = "whbis:city-warned";
// 基础网络（network.json 原始归一化结果），不含外部线路
let BASE_NET = null;
// 对外暴露的合并网络（基础 + 外部线路）
let NET = null;
// 基础网络加载中的 Promise（并发去重）
let NET_PROMISE = null;
// 外部线路网络原始数据
let FOREIGN_BODY = null;
// 外部线路网络加载中的 Promise（并发去重）
let FOREIGN_PROMISE = null;
// 获取当前已加载的全市网络数据（含外部线路合并结果），未加载返回 null
function cityNet() {
  // 直接返回缓存
  return NET;
}
// 加载外部线路网络 JSON（network-foreign.json），缓存 Promise 避免重复请求
function loadForeignNet() {
  // 已发起过请求则复用同一 Promise
  if (FOREIGN_PROMISE)
    // 返回进行中/已完成的结果
    return FOREIGN_PROMISE;
  // 首次加载：创建 Promise 并发起请求
  FOREIGN_PROMISE = new Promise((resolve) => {
    // 走 uni.request 以兼容各端
    uni.request({
      // 静态资源地址（自动适配基址）
      url: assetUrl("/static/net/network-foreign.json"),
      // GET 请求
      method: "GET",
      // 超时 20 秒
      timeout: 2e4,
      // 成功回调
      success: (res) => {
        // 仅 200 取响应体
        const body = res && res.statusCode === 200 ? res.data : null;
        // 字符串形态尝试解析，对象形态直接使用
        FOREIGN_BODY = body && typeof body === "string" ? safeJson(body) : body;
        // 返回解析结果
        resolve(FOREIGN_BODY);
      },
      // 失败统一返回 null（不阻断主流程）
      fail: () => resolve(null)
    });
  });
  // 返回 Promise
  return FOREIGN_PROMISE;
}
// 将外部线路网络合并到全市基础网络（dirs 数组 + byNo Map + 计数更新）
function mergeForeignNet(base, foreign) {
  // 外部网络缺失或无有效线路则原样返回基础网络
  if (!foreign || !Array.isArray(foreign.lines) || !foreign.lines.length)
    // 无需合并
    return base;
  // 复制方向数组（避免改动基础网络）
  const dirs = base.dirs.slice();
  // 复制线路号索引表
  const byNo = new Map(base.byNo);
  // 逐条合并外部线路
  for (const l of foreign.lines) {
    // 该线路的聚合条目
    const entry = { no: l.no, code: l.code, dirs: [] };
    // 逐方向处理
    for (const d of l.dirs || []) {
      // 原始坐标数组（扁平 [lng, lat, lng, lat, ...]）
      const raw = d.p;
      // 坐标不足两点则跳过该方向
      if (!Array.isArray(raw) || raw.length < 4)
        // 下一个方向
        continue;
      // 包围盒经度最小
      let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
      // 过滤后的坐标数组
      const p = [];
      // 两两读取经纬度
      for (let i = 0; i + 1 < raw.length; i += 2) {
        // 当前点经度/纬度
        const ln = Number(raw[i]), la = Number(raw[i + 1]);
        // 超出中国境内合理范围的点视为脏数据丢弃
        if (!(ln > 73 && ln < 135) || !(la > 24 && la < 54))
          // 跳过该点
          continue;
        // 保留有效点
        p.push(ln, la);
        // 维护经度下界
        if (ln < minLng)
          // 更新最小经度
          minLng = ln;
        // 维护经度上界
        if (ln > maxLng)
          // 更新最大经度
          maxLng = ln;
        // 维护纬度下界
        if (la < minLat)
          // 更新最小纬度
          minLat = la;
        // 维护纬度上界
        if (la > maxLat)
          // 更新最大纬度
          maxLat = la;
      }
      // 过滤后不足两点则放弃该方向
      if (p.length < 4)
        // 下一个方向
        continue;
      // 方向条目：线路号/编码/方向/坐标/点数/包围盒
      const dd = { no: l.no, code: l.code, dir: Number(d.d) || 0, p, n: p.length / 2, bb: [minLng, minLat, maxLng, maxLat] };
      // 挂到线路条目
      entry.dirs.push(dd);
      // 挂到全局方向数组
      dirs.push(dd);
    }
    // 该线路至少有一个有效方向才登记
    if (entry.dirs.length) {
      // 站点数取各方向最大点数
      entry.stops = entry.dirs.reduce((m, x) => Math.max(m, x.n), 0);
      // 按线路号登记到索引表
      byNo.set(String(l.no), entry);
    }
  }
  // 返回合并后的新网络对象（不改动原对象）
  return { ...base, dirs, byNo, count: byNo.size, dirCount: dirs.length };
}
// 用已加载的外部网络重建 NET（合并结果），未加载外部网络时先异步加载
async function rebuildNet() {
  // 基础网络还没加载则无事可做
  if (!BASE_NET)
    // 直接返回
    return;
  // 外部网络尚未加载则先加载
  if (!FOREIGN_BODY)
    // 等待加载完成
    await loadForeignNet();
  // 合并并更新对外网络
  NET = mergeForeignNet(BASE_NET, FOREIGN_BODY);
}
// 加载全市基础网络（network.json）：缓存 NET/PROMISE，成功后自动合并外部网络
function loadCityNet() {
  // 已加载直接返回
  if (NET)
    // 包装成已完成的 Promise
    return Promise.resolve(NET);
  // 正在加载则复用同一 Promise
  if (NET_PROMISE)
    // 返回进行中的 Promise
    return NET_PROMISE;
  // 首次加载
  NET_PROMISE = new Promise((resolve) => {
    // 走 uni.request 以兼容各端
    uni.request({
      // 静态资源地址（自动适配基址）
      url: assetUrl("/static/net/network.json"),
      // GET 请求
      method: "GET",
      // 超时 30 秒（数据较大）
      timeout: 3e4,
      // 成功回调（需要等待外部网络合并，故为 async）
      success: async (res) => {
        // 仅 200 取响应体
        const body = res && res.statusCode === 200 ? res.data : null;
        // 字符串形态先解析，再归一化为网络结构
        const net = normalizeNet(body && typeof body === "string" ? safeJson(body) : body);
        // 归一化失败（无有效线路）
        if (!net) {
          // 清空 Promise 以便下次重试
          NET_PROMISE = null;
          // 返回 null 表示加载失败
          resolve(null);
          // 结束回调
          return;
        }
        // 记录基础网络
        BASE_NET = net;
        // 先对外暴露基础网络（外部线路合并前也可用）
        NET = net;
        // 合并外部线路
        await rebuildNet();
        // 返回最终合并网络
        resolve(NET);
      },
      // 失败回调
      fail: () => {
        // 清空 Promise 以便下次重试
        NET_PROMISE = null;
        // 返回 null 表示加载失败
        resolve(null);
      }
    });
  });
  // 返回加载 Promise
  return NET_PROMISE;
}
// 安全 JSON.parse，异常返回 null
function safeJson(s) {
  // 解析可能抛错（脏数据）
  try {
    // 尝试解析
    return JSON.parse(s);
  } catch (e) {
    // 解析失败返回 null
    return null;
  }
}
// 网络数据归一化：解析线路/方向坐标，按 8km 跳点切分走向片段，计算包围盒与站点数
const NET_JUMP_MAX_M = 8e3;
function normalizeNet(body) {
  // 无线路数据则归一化失败
  if (!body || !Array.isArray(body.lines) || !body.lines.length)
    // 返回 null
    return null;
  // 地球半径（米）
  const R = 6371e3, rad = (d) => d * Math.PI / 180;
  // Haversine 距离（米）：两点经纬度间大圆距离
  const gapMeters = (lng1, lat1, lng2, lat2) => {
    // 纬度差弧度
    const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
    // Haversine 中间量
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    // 中心角 → 弧长
    return R * 2 * Math.asin(Math.sqrt(a));
  };
  // 全量方向数组
  const dirs = [];
  // 线路号索引表
  const byNo = /* @__PURE__ */ new Map();
  // 逐线路处理
  for (const l of body.lines) {
    // 该线路的聚合条目
    const entry = { no: l.no, code: l.code, dirs: [] };
    // 逐方向处理
    for (const d of l.dirs || []) {
      // 原始坐标数组（扁平 [lng, lat, ...]）
      const raw = d.p;
      // 坐标不足两点则跳过
      if (!Array.isArray(raw) || raw.length < 4)
        // 下一个方向
        continue;
      // 过滤后的坐标数组
      const p = [];
      // 包围盒经度最小
      let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
      // 两两读取经纬度
      for (let i = 0; i + 1 < raw.length; i += 2) {
        // 当前点经度/纬度
        const ln = Number(raw[i]), la = Number(raw[i + 1]);
        // 超出中国境内合理范围的点视为脏数据丢弃
        if (!(ln > 73 && ln < 135) || !(la > 24 && la < 54))
          // 跳过该点
          continue;
        // 保留有效点
        p.push(ln, la);
        // 维护经度下界
        if (ln < minLng)
          // 更新最小经度
          minLng = ln;
        // 维护经度上界
        if (ln > maxLng)
          // 更新最大经度
          maxLng = ln;
        // 维护纬度下界
        if (la < minLat)
          // 更新最小纬度
          minLat = la;
        // 维护纬度上界
        if (la > maxLat)
          // 更新最大纬度
          maxLat = la;
      }
      // 过滤后不足两点则放弃该方向
      if (p.length < 4)
        // 下一个方向
        continue;
      // 方向条目：线路号/编码/方向/坐标/点数/包围盒
      const dd = { no: l.no, code: l.code, dir: Number(d.d) || 0, p, n: p.length / 2, bb: [minLng, minLat, maxLng, maxLat] };
      // 连续片段索引区间集合 [from, to]
      const ranges = [];
      // 当前片段起点索引
      let start = 0;
      // 总点数
      const nPts = p.length / 2;
      // 是否检测到跳点（走向数据断裂）
      let hadJump = false;
      // 仅两点且两点距离超阈值 → 疑似错线
      const suspect2pt = nPts === 2 && gapMeters(p[0], p[1], p[2], p[3]) > NET_JUMP_MAX_M;
      // 从第 2 个点开始扫描相邻点间距
      for (let i = 2; i < p.length; i += 2) {
        // 相邻两点距离超阈值视为断裂
        if (gapMeters(p[i - 2], p[i - 1], p[i], p[i + 1]) > NET_JUMP_MAX_M) {
          // 标记出现跳点
          hadJump = true;
          // 上一片段的终点索引
          const end = i / 2 - 1;
          // 片段至少含两点才收录
          if (end - start >= 1)
            // 收录该片段
            ranges.push([start, end]);
          // 新片段从当前点开始
          start = i / 2;
        }
      }
      // 收尾：最后一段至少含两点才收录
      if (nPts - 1 - start >= 1)
        // 收录尾段
        ranges.push([start, nPts - 1]);
      // 有跳点且没有任何有效片段：整条标记疑似并整体保留
      if (hadJump && !ranges.length) {
        // 标记疑似错线
        dd.suspect = true;
        // 整条作为一个片段
        dd.parts = [[0, nPts - 1]];
      } else if (suspect2pt) {
        // 两点超距同样标记疑似错线
        dd.suspect = true;
        // 整条作为一个片段
        dd.parts = [[0, nPts - 1]];
      } else
        // 正常情况：有片段用片段，否则整条一段
        dd.parts = ranges.length ? ranges : [[0, nPts - 1]];
      // 多片段时按片段重算包围盒（剔除断裂产生的离群段）
      if (ranges.length > 1) {
        // 新包围盒边界初值
        let nLng = Infinity, sLng = -Infinity, nLat = Infinity, sLat = -Infinity;
        // 遍历每个片段
        for (const [from, to] of ranges) {
          // 遍历片段内每个点
          for (let i = from; i <= to; i++) {
            // 取点经纬度
            const ln = p[i * 2], la = p[i * 2 + 1];
            // 维护经度下界
            if (ln < nLng)
              // 更新
              nLng = ln;
            // 维护经度上界
            if (ln > sLng)
              // 更新
              sLng = ln;
            // 维护纬度下界
            if (la < nLat)
              // 更新
              nLat = la;
            // 维护纬度上界
            if (la > sLat)
              // 更新
              sLat = la;
          }
        }
        // 边界有效才覆盖原包围盒
        if (isFinite(nLng))
          // 写入重算后的包围盒
          dd.bb = [nLng, nLat, sLng, sLat];
      }
      // 挂到线路条目
      entry.dirs.push(dd);
      // 挂到全局方向数组
      dirs.push(dd);
    }
    // 该线路至少有一个有效方向才登记
    if (entry.dirs.length) {
      // 站点数取各方向最大点数
      entry.stops = entry.dirs.reduce((m, x) => Math.max(m, x.n), 0);
      // 按线路号登记到索引表
      byNo.set(String(l.no), entry);
    }
  }
  // 完全没有有效方向则归一化失败
  if (!dirs.length)
    // 返回 null
    return null;
  // 返回归一化后的网络结构
  return {
    // 数据更新时间
    updated: body.updated || "",
    // 全局包围盒
    bbox: body.bbox || null,
    // 线路条数
    count: byNo.size,
    // 方向条数
    dirCount: dirs.length,
    // 站点点位数总计
    stopCount: dirs.reduce((s, d) => s + d.n, 0),
    // 方向明细
    dirs,
    // 线路号索引
    byNo
  };
}
// 全市网络按线路号/编码模糊搜索（精确匹配优先，按数字序排序），限 limit 条
function netSearchLines(keyword, limit = 30) {
  // 网络未加载则无结果
  if (!NET)
    // 空数组
    return [];
  // 关键词归一（trim + 小写）
  const q = String(keyword == null ? "" : keyword).trim().toLowerCase();
  // 空关键词直接返回
  if (!q)
    // 空数组
    return [];
  // 命中集合
  const out = [];
  // 遍历线路索引
  NET.byNo.forEach((l) => {
    // 线路号包含关键词 或 编码与关键词完全相等
    if (String(l.no).toLowerCase().includes(q) || String(l.code).toLowerCase() === q)
      // 收录该线路
      out.push(l);
  });
  // 排序：精确命中优先 → 数字序 → 字符串序
  out.sort((a, b) => (a.no.toLowerCase() === q ? -1 : 0) - (b.no.toLowerCase() === q ? -1 : 0) || Number(a.no) - Number(b.no) || String(a.no).localeCompare(String(b.no)));
  // 截取前 limit 条
  return out.slice(0, limit);
}
// 包围盒与矩形区域是否相交（用于地图视野过滤）
function bboxIntersects(bb, rect) {
  // 四边均需重叠才算相交
  return bb && bb[2] >= rect.minLng && bb[0] <= rect.maxLng && bb[3] >= rect.minLat && bb[1] <= rect.maxLat;
}
// 快照新鲜期：90 秒内视为实时
const CITY_FRESH_MS = 90 * 1e3;
// 快照过期期：超过 15 分钟不再使用
const CITY_STALE_MS = 15 * 60 * 1e3;
// 全市扫描默认并发数
const CITY_CONCURRENCY = 8;
// 车速分档定义：档位键/展示文案/颜色/上界
const SPEED_BANDS = [
  // 静止（< 0.5 km/h）
  { key: "idle", label: "\u9759\u6B62", color: "#94A3B8", max: 0.5 },
  // 低速（< 20 km/h）
  { key: "slow", label: "<20", color: "#4ADE80", max: 20 },
  // 中速（20~40 km/h）
  { key: "mid", label: "20-40", color: "#F59E0B", max: 40 },
  // 高速（> 40 km/h）
  { key: "fast", label: ">40", color: "#EF4444", max: Infinity }
];
// 车速分档索引（idle/slow/mid/fast），用于地图颜色与状态判定
function speedBandOf(v) {
  // 速度归一为非负数
  const s = Math.max(0, Number(v) || 0);
  // 逐档比较上界
  for (let i = 0; i < SPEED_BANDS.length; i++)
    // 小于当前档上界即落在该档
    if (s < SPEED_BANDS[i].max)
      // 返回档位索引
      return i;
  // 超出所有上界则归入最后一档
  return SPEED_BANDS.length - 1;
}
// GPS 时间戳（14 位 yyyyMMddHHmmss）→ HH:MM:SS，非法返回 "--"
const fmtGps = (t) => {
  // 转字符串便于长度判断
  const s = String(t || "");
  // 仅 14 位时间戳可截取时分秒，否则给占位
  return s.length === 14 ? `${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}` : "--";
};
// 全市方向列表（city-code + 线路号 + code + 方向），缓存复用，停运线跳过
let DIRS = null;
function cityDirections() {
  // 已构建则复用缓存
  if (DIRS)
    // 返回缓存
    return DIRS;
  // 城市编码（线路 ID 前缀）
  const city = APP_CONFIG.cityCode;
  // 输出方向数组
  const out = [];
  // 遍历线路库全量
  for (const l of allLines()) {
    // 停运或无站点的线路跳过
    if (l.status === "\u505C\u8FD0" || !l.stops)
      // 下一条线路
      continue;
    // 线路编码（缺省用线路号）
    const code = l.code || l.no;
    // 方向数组（缺省按 0 单方向）
    const dirs = l.dirs && l.dirs.length ? l.dirs : [0];
    // 逐方向生成条目
    for (const d of dirs)
      // 拼出 {城市-编码-方向} 的 lineId
      out.push({ id: `${city}-${code}-${d}`, no: l.no, code, dir: d, name: l.name });
  }
  // 写入缓存
  DIRS = out;
  // 返回方向数组
  return out;
}
// 全市扫描成本（方向总数），用于刷新预算提示
function citySweepCost() {
  // 方向总数即请求次数
  return cityDirections().length;
}
// 全市扫描主入口：并发拉取所有方向实时数据 → 聚合车辆 → 存快照 → 返回 snap（含 partial 标记）
async function sweepCity(opts = {}) {
  // 并发数（至少 1）
  const concurrency = Math.max(1, opts.concurrency || CITY_CONCURRENCY);
  // 进度回调（可选）
  const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
  // 取消令牌（可选）
  const token = opts.token || null;
  // 待扫描的全部方向
  const dirs = cityDirections();
  // 扫描开始时间戳
  const t0 = Date.now();
  // 聚合到的车辆列表
  const buses = [];
  // 已收录的车辆去重集合（busId）
  const seen = /* @__PURE__ */ new Set();
  // 命中的线路号集合
  const lines = /* @__PURE__ */ new Set();
  // 下一个待领取的任务索引
  let next = 0;
  // 已完成方向数
  let done = 0;
  // 失败方向数
  let failed = 0;
  // 启动若干并发 worker（不超过方向总数）
  const workers = Array.from({ length: Math.min(concurrency, dirs.length) }, async () => {
    // 循环领取任务直到取完或被取消
    while (true) {
      // 已请求取消则立即退出
      if (token && token.cancelled)
        // 结束该 worker
        return;
      // 原子领取一个任务索引
      const i = next++;
      // 索引越界说明任务已领完
      if (i >= dirs.length)
        // 结束该 worker
        return;
      // 当前方向
      const d = dirs[i];
      // 单个方向失败不影响整体
      try {
        // 拉该方向实时车辆
        const res = await boundlessFetch('detail-data', { lineId: d.id });
        // 请求失败则抛出进入 catch
        if (!res.ok) throw new Error(res.error);
        // 车辆列表并标注到站/离站事件
        const list = annotateArrival(res.data && res.data.lineBusDtoList || [], d.no, d.dir);
        // 逐车聚合
        list.forEach((b) => {
          // 车辆唯一标识（优先 busId，回退 busNo）
          const busId = b.busId || b.busNo;
          // 无标识或已收录则跳过
          if (!busId || seen.has(busId))
            // 下一辆
            return;
          // 纬度（字符串转数字）
          const lat = parseFloat(b.latitude);
          // 经度（字符串转数字）
          const lng = parseFloat(b.longitude);
          // 坐标非法则跳过
          if (isNaN(lat) || isNaN(lng))
            // 下一辆
            return;
          // 登记去重
          seen.add(busId);
          // 登记命中线路
          lines.add(d.no);
          // 推入聚合结果
          buses.push({
            // 车辆 MD5 标识
            busId,
            // 自编号（MD5 字典还原；字典未就绪时为空，稍后由 refreshOrgIds 补）
            orgId: decryptBusId(busId) || "",
            // 线路号
            no: d.no,
            // 线路编码
            code: d.code,
            // 方向
            dir: d.dir,
            // 线路名
            lineName: d.name,
            // 纬度
            lat,
            // 经度
            lng,
            // speed 用于分档；gpsSpeed 保留接口原值，让详情窗/状态判定与线路态共用同一套字段
            speed: parseFloat(b.gpsSpeed) || 0,
            // 接口原始速度值
            gpsSpeed: b.gpsSpeed,
            // 是否在站（快照状态）
            arrived: b.arrived,
            // 到站/离站事件标注
            arrivalEvent: b.arrivalEvent,
            // 原始 GPS 时间戳
            gpsTime: b.gpsTime,
            // 格式化后的时分秒
            time: fmtGps(b.gpsTime),
            // 车速分档索引
            band: speedBandOf(b.gpsSpeed)
          });
        });
      } catch (e) {
        // 计一次失败
        failed++;
      }
      // 计一次完成
      done++;
      // 每 25 个或全部完成时上报进度
      if (onProgress && (done % 25 === 0 || done === dirs.length)) {
        // 回调进度快照
        onProgress({ done, total: dirs.length, buses: buses.length, failed });
      }
    }
  });
  // 等待所有 worker 结束
  await Promise.all(workers);
  // 自编号解码：乱码/缺失的反复刷新重试，直到拿到真实自编号
  await ensureOrgIds(buses);
  // 是否被取消
  const cancelled = !!(token && token.cancelled);
  // 组装快照对象
  const snap = {
    // 扫描开始时间（作为快照时间戳）
    at: t0,
    // 本轮耗时（毫秒）
    ms: Date.now() - t0,
    // 方向总数
    total: dirs.length,
    // 已完成数
    done,
    // 失败数
    failed,
    // 命中线路数
    lines: lines.size,
    // 车辆总数
    count: buses.length,
    // 车辆明细
    buses,
    // 部分结果（被取消或有失败方向）：仍写缓存（有总比没有强，旧快照会覆盖），
    // 但保留 partial 标记让 UI 提示「本轮不完整」
    partial: cancelled || done < dirs.length || failed > 0
  };
  // 写入本地快照缓存
  saveSnapshot(snap);
  // 返回快照
  return snap;
}
// 单线路车辆拉取（按线路号匹配所有方向，逐方向 fetchRealTime），无匹配返回 noMark
async function fetchLineVehicles(lineNo) {
  // 原始入参（去首尾空格）
  const raw = String(lineNo == null ? "" : lineNo).trim();
  // 归一化：去空格、去尾部「路」、转大写，便于宽松比较
  const norm = (v) => String(v == null ? "" : v).trim().replace(/路$/, "").toUpperCase();
  // 归一后的查询目标
  const want = norm(raw);
  // 空查询直接返回
  if (!want)
    // 无结果
    return null;
  // 在所有方向里筛出线路号/线路名/编码段匹配的
  const dirs = cityDirections().filter((d) => {
    // 编码形如 {城市}-{线路号}-{方向}，取中间段
    const codeSeg = String(d.code || "").split("-")[1];
    // 三个候选字段任一归一后与目标相等即命中
    return [d.no, d.name, codeSeg].some((v) => norm(v) === want);
  });
  // 无匹配方向则返回 noMatch 标记
  if (!dirs.length)
    // 明确告知调用方查无此线
    return { at: Date.now(), buses: [], total: 0, failed: 0, lineNo: raw, noMatch: true };
  // 聚合车辆
  const buses = [];
  // 去重集合
  const seen = /* @__PURE__ */ new Set();
  // 失败方向数
  let failed = 0;
  // 所有方向并发拉取
  await Promise.all(dirs.map(async (d) => {
    // 单方向失败不影响其他方向
    try {
      // 拉该方向实时车辆
      const res = await boundlessFetch('detail-data', { lineId: d.id });
      // 失败则抛出
      if (!res.ok) throw new Error(res.error);
      // 车辆列表并标注到站/离站事件
      const list = annotateArrival(res.data && res.data.lineBusDtoList || [], d.no, d.dir);
      // 逐车聚合
      list.forEach((b) => {
        // 车辆唯一标识
        const busId = b.busId || b.busNo;
        // 无标识或重复则跳过
        if (!busId || seen.has(busId))
          // 下一辆
          return;
        // 纬度
        const lat = parseFloat(b.latitude);
        // 经度
        const lng = parseFloat(b.longitude);
        // 坐标非法则跳过
        if (isNaN(lat) || isNaN(lng))
          // 下一辆
          return;
        // 登记去重
        seen.add(busId);
        // 推入结果
        buses.push({
          // 车辆 MD5 标识
          busId,
          // 自编号（字典未就绪时为空）
          orgId: decryptBusId(busId) || "",
          // 线路号
          no: d.no,
          // 线路编码
          code: d.code,
          // 方向
          dir: d.dir,
          // 线路名
          lineName: d.name,
          // 纬度
          lat,
          // 经度
          lng,
          // 数值化速度
          speed: parseFloat(b.gpsSpeed) || 0,
          // 接口原始速度
          gpsSpeed: b.gpsSpeed,
          // 在站状态
          arrived: b.arrived,
          // 到站/离站事件
          arrivalEvent: b.arrivalEvent,
          // 原始 GPS 时间戳
          gpsTime: b.gpsTime,
          // 格式化时间
          time: fmtGps(b.gpsTime),
          // 车速分档
          band: speedBandOf(b.gpsSpeed)
        });
      });
    } catch (e) {
      // 计一次失败
      failed++;
    }
  }));
  // 返回单线查询结果
  return { at: Date.now(), buses, total: dirs.length, failed, lineNo: raw };
}
// 读取全市快照（超 maxAge 视为过期返回 null），离线兜底
function loadSnapshot(maxAge = CITY_STALE_MS) {
  // 存储读取可能抛错
  try {
    // 读取快照缓存
    const s = uni.getStorageSync(CACHE_KEY);
    // 结构不完整（缺时间戳或无车辆）视为无效
    if (!s || !s.at || !Array.isArray(s.buses) || !s.buses.length)
      // 无快照
      return null;
    // 超过有效期则视为过期
    return Date.now() - s.at > maxAge ? null : s;
  } catch (e) {
    // 读取异常返回 null
    return null;
  }
}
// 读取最新快照（不校验新鲜度），用于无网络时展示
function loadLastSnapshot() {
  // 存储读取可能抛错
  try {
    // 读取快照缓存
    const s = uni.getStorageSync(CACHE_KEY);
    // 结构有效才返回
    return s && s.at && Array.isArray(s.buses) ? s : null;
  } catch (e) {
    // 读取异常返回 null
    return null;
  }
}
// 存储全市快照到 uni storage
function saveSnapshot(snap) {
  // 写入可能抛错（配额/权限）
  try {
    // 同步写入快照
    uni.setStorageSync(CACHE_KEY, snap);
  } catch (e) {
    // 写入失败静默忽略
  }
}
// 从服务端读取全市快照（Vercel Serverless + Neon，由 city-snapshot.yml 每 30 分钟写入）。
// 进入全市视图时默认只读这份快照；本地 localStorage 仅作离线兜底。返回 null 表示服务端暂无快照。
// 用户手动点「刷新快照」时不走这里，而是由 LineMap 调用 sweepCity() 在本机逐方向拉取。
// 从 Vercel Serverless 读取全市快照（Neon 定时写入），失败抛异常由调方处理
async function loadServerSnapshot() {
  // 接口基址（去尾斜杠）
  const base = String(APP_CONFIG.vehicleOpsApi || "").replace(/\/+$/, "");
  // 未配置接口地址则无服务端快照
  if (!base) return null;
  // 拼接查询地址（view 选快照 + 时间戳防缓存）
  const url = base + "?view=city-snapshot&t=" + Date.now();
  // 响应对象
  let res;
  // 网络请求可能失败
  try {
    // 禁用缓存发起请求
    res = await fetch(url, { cache: "no-store" });
  } catch (e) {
    // 记录网络/CORS 失败原因
    console.warn("[cityBus] 快照请求失败（网络/CORS）：", e.message);
    // 交给调用方处理
    throw e;
  }
  // HTTP 非 2xx 视为失败
  if (!res.ok) {
    // 记录状态码
    console.warn("[cityBus] 快照 HTTP " + res.status);
    // 抛出以进入降级逻辑
    throw new Error("HTTP " + res.status);
  }
  // 解析响应体
  const snap = await res.json();
  // 输出调试信息（空标记/车辆数/时间戳）
  console.log("[cityBus] 快照响应:", { empty: snap.empty, count: snap.count, buses: (snap.buses || []).length, at: snap.at, serverUpdatedAt: snap.serverUpdatedAt });
  // 空快照或无车辆视为暂无数据
  if (!snap || snap.empty || !Array.isArray(snap.buses) || !snap.buses.length) return null;
  // 返回服务端快照
  return snap;
}
// 快照年龄（ms），无 at 返回 Infinity
function snapshotAge(snap) {
  // 有时间戳才计算年龄，否则视为无限旧
  return snap && snap.at ? Date.now() - snap.at : Infinity;
}
// 按自编号查找车辆：优先 MD5(busId) 匹配 → orgId 精确 → 线路号解析 → 格式化号匹配
function findBusByOrgId(orgId, buses) {
  // 查询串（去首尾空格）
  let q = String(orgId == null ? "" : orgId).trim();
  // 空查询或无候选车辆则直接返回
  if (!q || !Array.isArray(buses) || !buses.length)
    // 无结果
    return null;
  // 先按 MD5(自编号) 反推 busId
  const hash = md5(q);
  // 优先 busId 匹配，其次 orgId 直接相等
  let hit = buses.find((b) => b.busId === hash) || buses.find((b) => b.orgId === q);
  // 命中即返回
  if (hit)
    // 返回车辆
    return hit;
  // 解析出纯数字自编号（去掉车型字母）
  const plain = parseBusNo(q);
  // 解析结果与原文不同才值得再试
  if (plain && plain !== q) {
    // 纯数字的 MD5
    const plainHash = md5(plain);
    // 同样先 busId 后 orgId
    hit = buses.find((b) => b.busId === plainHash) || buses.find((b) => b.orgId === plain);
  }
  // 命中即返回
  if (hit)
    // 返回车辆
    return hit;
  // 兜底：把车辆自编号格式化后与查询串大写比较
  const upper = q.toUpperCase();
  // 格式化匹配（兼容用户输入带/不带车型字母）
  hit = buses.find((b) => b.orgId && formatBusNo(b.orgId).toUpperCase() === upper);
  // 返回命中或 null
  return hit || null;
}
// 按自编号后缀数字搜索车辆（如输入 "585" 匹配 orgId 末尾为 585 的车），按线路号/方向/自编号排序
function searchBusesByOrgSuffix(input, buses, minLen = 2) {
  // 原始输入（去首尾空格）
  const raw = String(input == null ? "" : input).trim();
  // 提取末尾连续数字
  const m = raw.match(/(\d+)\s*$/);
  // 数字串（无匹配则为空）
  const digits = m ? m[1] : "";
  // 数字太短或无候选车辆则返回空结果
  if (digits.length < minLen || !Array.isArray(buses) || !buses.length) {
    // 带回解析出的数字便于 UI 提示
    return { digits, buses: [] };
  }
  // 筛出自编号以该数字结尾的车辆
  const matched = buses.filter((b) => b && b.orgId && String(b.orgId).endsWith(digits));
  // 排序：线路号 → 方向 → 自编号
  matched.sort((a, b) => {
    // 先按线路号数字序比较
    const c = String(a.no || "").localeCompare(String(b.no || ""), "zh", { numeric: true });
    // 线路号不同则已定序
    if (c)
      // 返回比较结果
      return c;
    // 同线路再按方向升序
    if (a.dir !== b.dir)
      // 方向差即顺序
      return (a.dir || 0) - (b.dir || 0);
    // 最后按自编号字典序
    return String(a.orgId).localeCompare(String(b.orgId));
  });
  // 返回数字串与命中车辆
  return { digits, buses: matched };
}
// 为缺失 orgId 的车辆从 busId MD5 字典反查补全，返回是否发生变更
function refreshOrgIds(buses) {
  // 是否补全过任何车辆
  let changed = false;
  // 遍历所有车辆
  (buses || []).forEach((b) => {
    // 已有自编号则跳过
    if (b.orgId)
      // 下一辆
      return;
    // 从 MD5 字典反查自编号
    const o = decryptBusId(b.busId);
    // 反查成功才写回
    if (o) {
      // 写入自编号
      b.orgId = o;
      // 标记发生变更
      changed = true;
    }
  });
  // 返回是否有变更
  return changed;
}
// 是否已提示过「全市数据需手动刷新」（storage 标记，异常时返回 true 避免反复提示）
function cityWarned() {
  // 存储读取可能抛错
  try {
    // 标记存在即为已提示
    return !!uni.getStorageSync(WARN_KEY);
  } catch (e) {
    // 读取异常时按已提示处理，避免反复弹窗
    return true;
  }
}
// 标记已提示过「全市数据需手动刷新」
function markCityWarned() {
  // 写入可能抛错
  try {
    // 写入提示标记
    uni.setStorageSync(WARN_KEY, 1);
  } catch (e) {
    // 写入失败静默忽略
  }
}
// 地图点聚类：按像素网格聚合，同格点取重心，单点保留 bus 引用，多点 bus=null
function clusterPoints(items, cellPx) {
  // 网格边长非法或点数不足 2 时无需聚类
  if (!(cellPx > 0) || items.length < 2) {
    // 原样返回单点结果（每点自成一簇）
    return items.map((it) => ({ x: it.x, y: it.y, n: 1, bus: it.b }));
  }
  // 网格键 → 聚合桶
  const cells = /* @__PURE__ */ new Map();
  // 逐点归入网格
  for (const it of items) {
    // 网格坐标拼成键
    const key = Math.floor(it.x / cellPx) + ":" + Math.floor(it.y / cellPx);
    // 取已有桶
    const c = cells.get(key);
    // 桶已存在则累加
    if (c) {
      // 计数 +1
      c.n++;
      // 累加 x 用于求重心
      c.sx += it.x;
      // 累加 y 用于求重心
      c.sy += it.y;
    } else {
      // 新建桶，记录首点坐标与车辆引用
      cells.set(key, { n: 1, sx: it.x, sy: it.y, bus: it.b });
    }
  }
  // 输出簇数组
  const out = [];
  // 逐桶生成簇
  cells.forEach((c) => {
    // 重心坐标 + 计数；仅单点簇保留车辆引用
    out.push({ x: c.sx / c.n, y: c.sy / c.n, n: c.n, bus: c.n === 1 ? c.bus : null });
  });
  // 返回簇数组
  return out;
}
// 默认导出：全市数据核心能力的聚合对象
var stdin_default = {
  // 全市方向列表
  cityDirections,
  // 扫描成本（方向数）
  citySweepCost,
  // 全市扫描
  sweepCity,
  // 读取快照（带过期校验）
  loadSnapshot,
  // 读取最新快照
  loadLastSnapshot,
  // 写入快照
  saveSnapshot,
  // 读取服务端快照
  loadServerSnapshot,
  // 快照年龄
  snapshotAge,
  // 按自编号查找车辆
  findBusByOrgId,
  // 按自编号后缀搜索
  searchBusesByOrgSuffix,
  // 补全缺失自编号
  refreshOrgIds,
  // 地图点聚类
  clusterPoints,
  // 车速分档
  speedBandOf,
  // 车速分档定义
  SPEED_BANDS,
  // 包围盒宽高比
  bboxAspectRatio,
  // 当前网络
  cityNet,
  // 加载全市网络
  loadCityNet,
  // 网络线路搜索
  netSearchLines,
  // 包围盒相交判定
  bboxIntersects
};
// 具名导出块
export {
  // 全市扫描默认并发数
  CITY_CONCURRENCY,
  // 快照新鲜期
  CITY_FRESH_MS,
  // 快照过期期
  CITY_STALE_MS,
  // 车速分档定义
  SPEED_BANDS,
  // 包围盒宽高比
  bboxAspectRatio,
  // 包围盒相交判定
  bboxIntersects,
  // 全市方向列表
  cityDirections,
  // 当前网络
  cityNet,
  // 扫描成本
  citySweepCost,
  // 是否已提示刷新
  cityWarned,
  // 地图点聚类
  clusterPoints,
  // 默认导出（对象聚合）
  stdin_default as default,
  // 单线路车辆拉取
  fetchLineVehicles,
  // 按自编号查找车辆
  findBusByOrgId,
  // 加载全市网络
  loadCityNet,
  // 读取最新快照
  loadLastSnapshot,
  // 读取服务端快照
  loadServerSnapshot,
  // 读取快照（带过期校验）
  loadSnapshot,
  // 标记已提示刷新
  markCityWarned,
  // 网络线路搜索
  netSearchLines,
  // 补全缺失自编号
  refreshOrgIds,
  // 写入快照
  saveSnapshot,
  // 按自编号后缀搜索
  searchBusesByOrgSuffix,
  // 快照年龄
  snapshotAge,
  // 车速分档
  speedBandOf,
  // 全市扫描
  sweepCity
};

