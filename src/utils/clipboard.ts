// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// clipboard.ts — 表格/图片/Excel 导出与复制（canvas 渲染 + Blob 下载 + uni 粘贴板）
//   copyTable 为统一入口，按 copyMode 走文本/Excel/图片三条路径
// ─────────────────────────────────────────────────────────────
// 导入：读取全局复制模式与字体族设置
import { getCopyMode, getFontFamily } from "./settings";
// 导入：Excel（xlsx）构建器，Blob 与字节数组两种形态
import { buildXlsx, buildXlsxBytes } from "./xlsx";
// 表格数据 → TSV 文本（标题行 + 表头 + 数据行，空行过滤）
function tableToText({ title = "", columns = [], rows = [] } = {}) {
  // 表头行：有列定义才拼接（制表符分隔），否则空串
  const head = columns.length ? columns.join("	") : "";
  // 以标题、表头、各数据行组成数组，过滤空串后用换行拼接
  return [title, head, ...rows.map((r) => r.join("	"))].filter((x) => x !== "").join("\n");
}
// 当前时间戳字符串 YYYY-MM-DD HH:MM:SS（默认 now，可传入 Date）
function stampText(now = /* @__PURE__ */ new Date()) {
  // 两位补零小工具（月/日/时/分/秒共用）
  const p = (n) => String(n).padStart(2, "0");
  // 按「年-月-日 时:分:秒」模板输出
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
}
// HTML 转义（& < > " '），用于拼接 innerHTML 时防注入
function escHtml(v) {
  // null/undefined 归一为空串，再依次替换五个特殊字符
  return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
// 文本像素宽度估算：CJK 字符计 1，其他计 0.55，乘字号
function textWidth(s, fontSize) {
  // 累计宽度倍数（单位：字号）
  let n = 0;
  // 逐字符遍历（null/undefined 归一为空串）
  for (const ch of String(s == null ? "" : s))
    // CJK 全角区段记 1，其余记 0.55
    n += /[\u2e80-\uffef]/.test(ch) ? 1 : 0.55;
  // 宽度倍数 × 字号 = 估算像素宽
  return n * fontSize;
}
// 表格数据 → PNG Blob（canvas 绘制，含标题/表头/斑马纹/时间戳，超限截断）
function renderTablePng({ title, columns, rows }) {
  // 正文字号
  const FONT = 14;
  // 当前设置里的字体族
  const FONT_FAMILY = getFontFamily();
  // 四周内边距
  const PAD = 18;
  // 数据行行高
  const LINE_H = 26;
  // 表头行高
  const HEAD_H = 30;
  // 标题区高度（无标题则为 0）
  const TITLE_H = title ? 38 : 0;
  // 页脚（时间戳）区高度
  const FOOT_H = 26;
  // 页脚文案：生成时间
  const STAMP = "\u751F\u6210\u65F6\u95F4\uFF1A" + stampText();
  // 画布最大高度，超出则截断数据行
  const MAX_H = 6e3;
  // 逐列计算列宽：表头与各单元格文本宽 + 内边距，夹在 64~560 之间
  const colWidths = (columns.length ? columns : [""]).map((c, i) => {
    // 初始宽度 = 表头文本宽 + 左右各 10
    let w = textWidth(c, FONT) + 20;
    // 与每一行的该列文本宽取最大值
    for (const r of rows)
      // 记录更宽者
      w = Math.max(w, textWidth(r[i], FONT) + 20);
    // 下限 64、上限 560，防止过窄或过宽
    return Math.max(64, Math.min(560, w));
  });
  // 在最大高度内最多能容纳的数据行数
  const capRows = Math.min(rows.length, Math.floor((MAX_H - TITLE_H - HEAD_H - FOOT_H - PAD * 2 - 30) / LINE_H));
  // 是否需要显示截断提示
  const truncated = rows.length > capRows;
  // 实际参与绘制的行
  const shown = rows.slice(0, capRows);
  // 画布宽度：各列宽之和 + 左右内边距，最多 2400
  const W = Math.min(2400, colWidths.reduce((a, b) => a + b, 0) + PAD * 2);
  // 画布高度：标题 + 表头 + 数据行 + 截断提示 + 页脚 + 内边距
  const H = TITLE_H + HEAD_H + shown.length * LINE_H + (truncated ? 30 : 0) + FOOT_H + PAD * 2;
  // 创建离屏 canvas
  const canvas = document.createElement("canvas");
  // 设置画布宽
  canvas.width = W;
  // 设置画布高
  canvas.height = H;
  // 取 2D 绘制上下文
  const ctx = canvas.getContext("2d");
  // 拿不到上下文（环境不支持 canvas）直接放弃
  if (!ctx)
    // 返回 null 由调用方降级
    return null;
  // 底色填白
  ctx.fillStyle = "#ffffff";
  // 铺满整个画布
  ctx.fillRect(0, 0, W, H);
  // 默认正文字体
  ctx.font = `500 ${FONT}px ${FONT_FAMILY}`;
  // 文本垂直居中基线
  ctx.textBaseline = "middle";
  // 当前绘制纵坐标游标
  let y = PAD;
  // 有标题才画标题区
  if (title) {
    // 标题字色（近黑）
    ctx.fillStyle = "#111827";
    // 标题字号比正文大 3px、字重 600
    ctx.font = `600 ${FONT + 3}px ${FONT_FAMILY}`;
    // 绘制标题文本
    ctx.fillText(title, PAD, y + TITLE_H / 2);
    // 游标下移到标题区之后
    y += TITLE_H;
    // 恢复正文字体
    ctx.font = `500 ${FONT}px ${FONT_FAMILY}`;
  }
  // 表头背景色
  ctx.fillStyle = "#eef2f7";
  // 画表头底块
  ctx.fillRect(PAD, y, W - PAD * 2, HEAD_H);
  // 列绘制横坐标游标
  let x = PAD;
  // 逐列绘制表头
  columns.forEach((c, i) => {
    // 表头文字色
    ctx.fillStyle = "#334155";
    // 绘制表头文本，限宽防止溢出到邻列
    ctx.fillText(String(c), x + 8, y + HEAD_H / 2, colWidths[i] - 16);
    // 游标右移到下一列
    x += colWidths[i];
  });
  // 游标下移到表头之后
  y += HEAD_H;
  // 逐行绘制数据
  shown.forEach((r, ri) => {
    // 奇数行画斑马纹
    if (ri % 2 === 1) {
      // 斑马纹底色
      ctx.fillStyle = "#f8fafc";
      // 铺满整行
      ctx.fillRect(PAD, y, W - PAD * 2, LINE_H);
    }
    // 每行重置横坐标游标
    x = PAD;
    // 逐列绘制单元格
    columns.forEach((_c, i) => {
      // 单元格文字色
      ctx.fillStyle = "#111827";
      // 绘制单元格文本（null 归一为空串，限宽防溢出）
      ctx.fillText(String(r[i] == null ? "" : r[i]), x + 8, y + LINE_H / 2, colWidths[i] - 16);
      // 游标右移一列
      x += colWidths[i];
    });
    // 行分割线颜色
    ctx.strokeStyle = "#e5e7eb";
    // 开始一条新路径
    ctx.beginPath();
    // 移到行底部左端
    ctx.moveTo(PAD, y + LINE_H);
    // 画到行底部右端
    ctx.lineTo(W - PAD, y + LINE_H);
    // 描边
    ctx.stroke();
    // 游标下移一行
    y += LINE_H;
  });
  // 被截断时补一行提示
  if (truncated) {
    // 提示文字色
    ctx.fillStyle = "#64748b";
    // 提示总行数与截断说明
    ctx.fillText(`\u5171 ${rows.length} \u884C\uFF0C\u56FE\u7247\u4EC5\u663E\u793A\u524D ${capRows} \u884C\uFF1B\u5B8C\u6574\u6570\u636E\u8BF7\u5207\u6362\u300C\u590D\u5236\u4E3A\u6587\u672C / Excel\u300D`, PAD, y + 16);
    // 游标下移提示区
    y += 30;
  }
  // 页脚分割线颜色
  ctx.strokeStyle = "#e5e7eb";
  // 开始路径
  ctx.beginPath();
  // 移到页脚线上方
  ctx.moveTo(PAD, y + 4);
  // 画到右端
  ctx.lineTo(W - PAD, y + 4);
  // 描边
  ctx.stroke();
  // 页脚文字色
  ctx.fillStyle = "#64748b";
  // 页脚字号比正文小 2px、字重 400
  ctx.font = `400 ${FONT - 2}px ${FONT_FAMILY}`;
  // 绘制生成时间戳
  ctx.fillText(STAMP, PAD, y + FOOT_H / 2 + 7, W - PAD * 2);
  // 导出 data URL 并取逗号后的 base64 部分
  const b64 = String(canvas.toDataURL("image/png")).split(",")[1] || "";
  // 没有 base64 说明导出失败
  if (!b64)
    // 返回 null 降级
    return null;
  // base64 解码为二进制字符串
  const bin = atob(b64);
  // 分配等长字节数组
  const bytes = new Uint8Array(bin.length);
  // 逐字节拷贝
  for (let i = 0; i < bin.length; i++)
    // 取字符编码写入字节数组
    bytes[i] = bin.charCodeAt(i);
  // 组装成 PNG Blob 返回
  return new Blob([bytes], { type: "image/png" });
}
// 线路信息 → data URL PNG（红色路线牌样式，含起终点/票价/站点列表）
function renderRoutePng(p) {
  // 解构线路信息，各项给默认值避免 undefined
  const {
    // 线路号（如 703）
    lineNo = "",
    // 线路全名
    lineName = "",
    // 起点站名
    startStop = "",
    // 终点站名
    endStop = "",
    // 首班小时
    earlyHour = "",
    // 末班小时
    lastHour = "",
    // 票价
    price = "",
    // 站点列数组（每项含 stopName / hasSubway）
    cols = []
  } = p || {};
  // 没有站点列则无法绘制
  if (!cols || !cols.length)
    // 返回 null 由调用方降级
    return null;
  // 字体栈（中文优先）
  const FONT = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  // 站点列数
  const n = cols.length;
  // 左侧红色路线牌宽度
  const RED_W = 150;
  // 每个站点列宽度
  const COL_W = 30;
  // 右侧票价栏宽度
  const FARE_W = 66;
  // 站点顶部图标（地铁徽章）区高度
  const ICON_H = 30;
  // 站名竖排单字行高
  const CHAR_LH = 21;
  // 底部留白
  const PAD_BOTTOM = 12;
  // 各站名拆成字符数组，便于竖排绘制
  const names = cols.map((c) => Array.from(String(c.stopName || "\u7AD9")));
  // 最长站名的字数（至少 1）
  const maxLen = Math.max(1, ...names.map((a) => a.length));
  // 画布高度：图标区 + 最长站名竖排高度 + 留白，最低 152
  const H = Math.max(ICON_H + maxLen * CHAR_LH + PAD_BOTTOM, 152);
  // 画布宽度：路线牌 + 站点列 + 票价栏
  const W = RED_W + n * COL_W + FARE_W;
  // 创建离屏 canvas
  const canvas = document.createElement("canvas");
  // 设置画布宽
  canvas.width = W;
  // 设置画布高
  canvas.height = H;
  // 取 2D 上下文
  const ctx = canvas.getContext("2d");
  // 无上下文则放弃绘制
  if (!ctx)
    // 返回 null 降级
    return null;
  // 四角圆角矩形路径工具
  const roundRect = (x, y, w, h, r) => {
    // 开始新路径
    ctx.beginPath();
    // 移到左上角圆角起点
    ctx.moveTo(x + r, y);
    // 右上圆角
    ctx.arcTo(x + w, y, x + w, y + h, r);
    // 右下圆角
    ctx.arcTo(x + w, y + h, x, y + h, r);
    // 左下圆角
    ctx.arcTo(x, y + h, x, y, r);
    // 左上圆角并闭合
    ctx.arcTo(x, y, x + w, y, r);
    // 闭合路径
    ctx.closePath();
  };
  // 仅左侧两角圆角的矩形路径工具（右侧与站点区相接）
  const roundRectLeft = (x, y, w, h, r) => {
    // 开始新路径
    ctx.beginPath();
    // 移到上边圆角起点
    ctx.moveTo(x + r, y);
    // 画上边到右端
    ctx.lineTo(x + w, y);
    // 画右边到底部
    ctx.lineTo(x + w, y + h);
    // 画底边到左端圆角处
    ctx.lineTo(x + r, y + h);
    // 左下圆角
    ctx.arcTo(x, y + h, x, y, r);
    // 画左边到上方圆角处
    ctx.lineTo(x, y + r);
    // 左上圆角
    ctx.arcTo(x, y, x + r, y, r);
    // 闭合路径
    ctx.closePath();
  };
  // 白底
  ctx.fillStyle = "#ffffff";
  // 铺满画布
  ctx.fillRect(0, 0, W, H);
  // 保存绘制状态（供后续裁剪与恢复）
  ctx.save();
  // 按左侧圆角矩形裁剪出路线牌区域
  roundRectLeft(0, 0, RED_W, H, 4);
  // 应用裁剪
  ctx.clip();
  // 纵向红色渐变
  const rg = ctx.createLinearGradient(0, 0, 0, H);
  // 渐变起点：亮红
  rg.addColorStop(0, "#e53935");
  // 渐变终点：深红
  rg.addColorStop(1, "#b71c1c");
  // 用渐变作为填充样式
  ctx.fillStyle = rg;
  // 铺满路线牌区
  ctx.fillRect(0, 0, RED_W, H);
  // 「开往 + 终点」完整文案
  const fullDest = "\u5F00\u5F80 " + (endStop || "\u7EC8\u70B9");
  // 文本左对齐
  ctx.textAlign = "left";
  // 基线为字母底
  ctx.textBaseline = "alphabetic";
  // 小号字体
  ctx.font = `500 11px ${FONT}`;
  // 白色半透明字色
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  // 当前显示的终点文案（过长时截断）
  let dest = fullDest;
  // 超宽则逐字裁掉末尾
  while (dest.length > 3 && ctx.measureText(dest).width > RED_W - 16)
    // 去掉最后一个字符
    dest = dest.slice(0, -1);
  // 绘制终点文案（被截断时补省略号）
  ctx.fillText(dest + (dest.length < fullDest.length ? "\u2026" : ""), 8, 17);
  // 路线牌主标题：线路号（去尾部「路」），缺失时用破折号
  const bigNo = String(lineNo || lineName || "").replace(/路$/, "") || "\u2014";
  // 线路号区上边界
  const midTop = 26;
  // 线路号区下边界（留出底部起讫与首末班）
  const midBot = H - 40;
  // 初始字号由可用高度决定，夹在 22~64 之间
  let fs = Math.min(64, Math.max(22, midBot - midTop));
  // 应用初始字号
  ctx.font = `800 ${fs}px ${FONT}`;
  // 仍超宽就逐步缩小字号
  while (fs > 20 && ctx.measureText(bigNo).width > RED_W - 24) {
    // 每次减 2px
    fs -= 2;
    // 重新应用缩小后的字体
    ctx.font = `800 ${fs}px ${FONT}`;
  }
  // 水平居中
  ctx.textAlign = "center";
  // 垂直居中
  ctx.textBaseline = "middle";
  // 白色字
  ctx.fillStyle = "#ffffff";
  // 绘制线路号
  ctx.fillText(bigNo, RED_W / 2, (midTop + midBot) / 2);
  // 起点站完整文案
  const fullStart = startStop || "\u8D77\u70B9\u7AD9";
  // 恢复左对齐
  ctx.textAlign = "left";
  // 恢复字母底基线
  ctx.textBaseline = "alphabetic";
  // 小号字体
  ctx.font = `500 10px ${FONT}`;
  // 半透明白字
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  // 当前显示的起点文案
  let ss = fullStart;
  // 超宽则逐字裁掉末尾
  while (ss.length > 2 && ctx.measureText(ss).width > RED_W - 16)
    // 去掉最后一个字符
    ss = ss.slice(0, -1);
  // 绘制起点站（被截断时补省略号）
  ctx.fillText(ss + (ss.length < fullStart.length ? "\u2026" : ""), 8, H - 20);
  // 绘制首末班时间
  ctx.fillText(`${earlyHour || "--"}-${lastHour || "--"}`, 8, H - 8);
  // 结束裁剪状态，恢复原绘制状态
  ctx.restore();
  // 站点区水平居中
  ctx.textAlign = "center";
  // 垂直居中
  ctx.textBaseline = "middle";
  // 逐站绘制
  cols.forEach((stop, i) => {
    // 该站列中心横坐标
    const cx = RED_W + i * COL_W + COL_W / 2;
    // 有地铁换乘则画 M 徽章
    if (stop.hasSubway) {
      // 徽章底色（地铁蓝）
      ctx.fillStyle = "#1a73e8";
      // 徽章圆角矩形路径
      roundRect(cx - 8, 6, 16, 16, 3);
      // 填充徽章
      ctx.fill();
      // 徽章文字白色
      ctx.fillStyle = "#ffffff";
      // 徽章字体
      ctx.font = `700 11px ${FONT}`;
      // 绘制 M 字
      ctx.fillText("M", cx, 15);
    }
    // 站名字色
    ctx.fillStyle = "#1f1f1f";
    // 站名字体
    ctx.font = `500 15px ${FONT}`;
    // 该站名的字符数组
    const chars = names[i];
    // 逐字竖排
    for (let j = 0; j < chars.length; j++) {
      // 绘制单个字符
      ctx.fillText(chars[j], cx, ICON_H + j * CHAR_LH + CHAR_LH / 2);
    }
  });
  // 票价栏底色
  ctx.fillStyle = "#f6faff";
  // 铺满右侧票价栏
  ctx.fillRect(W - FARE_W, 0, FARE_W, H);
  // 分割线颜色
  ctx.strokeStyle = "#d3e0ef";
  // 线宽 1px
  ctx.lineWidth = 1;
  // 开始路径
  ctx.beginPath();
  // 移到分割线顶端（+0.5 对齐像素）
  ctx.moveTo(W - FARE_W + 0.5, 0);
  // 画到分割线底端
  ctx.lineTo(W - FARE_W + 0.5, H);
  // 描边
  ctx.stroke();
  // 票价区水平居中
  ctx.textAlign = "center";
  // 垂直居中
  ctx.textBaseline = "middle";
  // 说明文字色
  ctx.fillStyle = "#5b6b7f";
  // 说明文字体
  ctx.font = `500 10px ${FONT}`;
  // 绘制「票价」标题
  ctx.fillText("\u7968\u4EF7", W - FARE_W / 2, 12);
  // 有票价才画金额
  if (price) {
    // 金额字色（红）
    ctx.fillStyle = "#c62828";
    // 金额字体
    ctx.font = `800 16px ${FONT}`;
    // 绘制 ¥ 金额
    ctx.fillText(`\xA5${price}`, W - FARE_W / 2, 32);
  }
  // 外框线颜色
  ctx.strokeStyle = "#c9d3dd";
  // 外框线宽 2px
  ctx.lineWidth = 2;
  // 外框圆角矩形路径（内缩 1px 防裁边）
  roundRect(1, 1, W - 2, H - 2, 6);
  // 描边外框
  ctx.stroke();
  // 导出 data URL 并取 base64 部分
  const b64 = String(canvas.toDataURL("image/png")).split(",")[1] || "";
  // 失败则放弃
  if (!b64)
    // 返回 null 降级
    return null;
  // 拼成 data URL 返回
  return "data:image/png;base64," + b64;
}
// 表格数据 → 完整 HTML 文档（含 inline 样式与 mso-number-format，Excel 友好）
function renderTableHtml({ title = "", columns = [], rows = [] }) {
  // 没有列或没有数据则返回空串
  if (!columns.length || !rows.length)
    // 空结果
    return "";
  // 列数（用于 colspan）
  const n = columns.length;
  // Excel 文本格式，避免长数字被转成科学计数法
  const TEXT_FMT = "mso-number-format:'\\@';";
  // 单元格生成器：统一边框/内边距/文本格式，内容做 HTML 转义
  const cell = (tag, v, extra = "") => `<${tag} style="border:1px solid #cbd5e1;padding:4px 8px;${TEXT_FMT}${extra}">${escHtml(v)}</${tag}>`;
  // 标题行（有标题才生成，跨全部列）
  const titleRow = title ? `<tr><th colspan="${n}" style="border:1px solid #cbd5e1;padding:8px;background:#ffffff;color:#111827;font-size:15px;font-weight:700;text-align:left;${TEXT_FMT}">${escHtml(title)}</th></tr>` : "";
  // 生成时间行（跨全部列）
  const stampRow = `<tr><td colspan="${n}" style="border:1px solid #cbd5e1;padding:4px 8px;background:#ffffff;color:#64748b;font-size:11px;${TEXT_FMT}">${escHtml("\u751F\u6210\u65F6\u95F4\uFF1A" + stampText())}</td></tr>`;
  // 表头行
  const head = `<tr>${columns.map((c) => cell("th", c, "background:#eef2f7;color:#334155;font-weight:600;text-align:center;white-space:nowrap;")).join("")}</tr>`;
  // 数据行（奇数行加浅底斑马纹）
  const body = rows.map(
    // 逐行拼 tr，逐列拼 td
    (r, i) => `<tr>${columns.map((_c, j) => cell("td", r[j], i % 2 === 1 ? "background:#f8fafc;" : "")).join("")}</tr>`
  ).join("");
  // 拼出完整 HTML 文档并返回
  return `<html><head><meta charset="utf-8"></head><body><table style="border-collapse:collapse;font-family:'Microsoft YaHei',Arial,sans-serif;font-size:12px;">${titleRow}${stampRow}${head}${body}</table></body></html>`;
}
// 是否支持 ClipboardItem.write() 富文本写入（需 secureContext + navigator.clipboard）
function canWriteRich() {
  // 能力检测，任何异常都视为不支持
  try {
    // 需要安全上下文、clipboard.write 与 ClipboardItem 三者齐备
    return typeof window !== "undefined" && window.isSecureContext && !!navigator.clipboard && typeof navigator.clipboard.write === "function" && typeof window.ClipboardItem === "function";
  } catch (e) {
    // 检测过程抛错按不支持处理
    return false;
  }
  // 兜底返回值（理论上不可达）
  return false;
}
// 复制文本到剪贴板（uni.setClipboardData），成功/失败均 resolve boolean
function writeText(text, toast) {
  // 包装成 Promise，只 resolve 布尔不 reject
  return new Promise((resolve) => {
    // 调用 uni 剪贴板接口
    uni.setClipboardData({
      // 待复制文本
      data: text,
      // 成功回调
      success: () => {
        // 提示（可自定义文案）
        uni.showToast({ title: toast || "\u5DF2\u590D\u5236\u6587\u672C", icon: "none" });
        // 返回成功
        resolve(true);
      },
      // 失败回调
      fail: () => {
        // 失败提示
        uni.showToast({ title: "\u590D\u5236\u5931\u8D25", icon: "none" });
        // 返回失败
        resolve(false);
      }
    });
  });
}
// 是否支持 Blob 下载（H5 端能力检测）
function canDownload() {
  // document/Blob/URL.createObjectURL 齐备才支持
  return typeof document !== "undefined" && typeof Blob !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function";
}
// 触发 Blob 下载（创建临时 a 标签 click，1500ms 后释放 URL）
function downloadBlob(blob, filename) {
  // 生成临时对象 URL
  const url = URL.createObjectURL(blob);
  // 创建临时 a 标签
  const a = document.createElement("a");
  // 指向对象 URL
  a.href = url;
  // 指定下载文件名
  a.download = filename;
  // body 存在才挂载（部分环境无 body）
  if (document.body)
    // 挂到 body 上才能触发 click
    document.body.appendChild(a);
  // 触发下载
  a.click();
  // 支持 remove 则立即摘除节点
  if (a.remove)
    // 移除临时节点
    a.remove();
  // 1.5 秒后释放对象 URL，避免内存泄漏
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
// Blob → Uint8Array（优先 arrayBuffer，回退 FileReader）
function blobToBytes(blob) {
  // 现代环境直接用 arrayBuffer
  if (blob.arrayBuffer)
    // 转成 Uint8Array
    return blob.arrayBuffer().then((b) => new Uint8Array(b));
  // 老环境用 FileReader 兜底
  return new Promise((resolve, reject) => {
    // 创建读取器
    const fr = new FileReader();
    // 读取完成回调
    fr.onload = () => resolve(new Uint8Array(fr.result));
    // 读取失败回调
    fr.onerror = reject;
    // 以 ArrayBuffer 形式读取
    fr.readAsArrayBuffer(blob);
  });
}
// Uint8Array → base64 字符串（无依赖，兼容大数组）
function bytesToBase64(bytes) {
  // base64 字母表
  const CH = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  // 输出缓冲
  let out = "";
  // 每次处理 3 字节
  for (let i = 0; i < bytes.length; i += 3) {
    // 取出三字节（越界为 undefined）
    const b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
    // 第 1 个 base64 字符：b0 高 6 位
    out += CH[b0 >> 2];
    // 第 2 个字符：b0 低 2 位 + b1 高 4 位
    out += CH[(b0 & 3) << 4 | (b1 || 0) >> 4];
    // 第 3 个字符：b1 低 4 位 + b2 高 2 位，缺字节补 =
    out += b1 === void 0 ? "=" : CH[(b1 & 15) << 2 | (b2 || 0) >> 6];
    // 第 4 个字符：b2 低 6 位，缺字节补 =
    out += b2 === void 0 ? "=" : CH[b2 & 63];
  }
  // 返回 base64 字符串
  return out;
}
// 非 H5 端兜底：写入 USER_DATA_PATH 后图片存相册 / 文档打开选择器
function saveAppFile(bytes, filename, isImage) {
  // 整体 try 兜住环境不支持的情况
  try {
    // 沙箱内目标文件路径
    const filePath = `${uni.env.USER_DATA_PATH}/${filename}`;
    // 写入文件（base64 编码）
    uni.getFileSystemManager().writeFile({
      // 目标路径
      filePath,
      // base64 字符串数据
      data: bytesToBase64(bytes),
      // 编码声明
      encoding: "base64",
      // 写入成功回调
      success() {
        // 图片走存相册
        if (isImage) {
          // 保存到系统相册并提示
          uni.saveImageToPhotosAlbum({ filePath, success: () => uni.showToast({ title: "\u5DF2\u4FDD\u5B58\u5230\u76F8\u518C", icon: "none" }) });
        } else {
          // 文档走系统打开/分享菜单
          uni.openDocument({ filePath, showMenu: true });
        }
      },
      // 写入失败回调
      fail() {
        // 失败提示
        uni.showToast({ title: "\u6587\u4EF6\u5199\u5165\u5931\u8D25", icon: "none" });
      }
    });
  } catch (e) {
    // 环境不支持文件系统时提示
    uni.showToast({ title: "\u5F53\u524D\u73AF\u5883\u4E0D\u652F\u6301\u6587\u4EF6\u5BFC\u51FA", icon: "none" });
  }
}
// 文件交付统一入口：H5 走 Blob 下载，非 H5 走 saveAppFile 兜底
async function deliverFile(blob, filename, bytes, isImage, customToast) {
  // H5 下载能力可用则直接下载
  if (canDownload()) {
    // 触发 Blob 下载
    downloadBlob(blob, filename);
    // 按类型给成功提示
    uni.showToast({ title: customToast || (isImage ? "\u5DF2\u5BFC\u51FA\u56FE\u7247" : "\u5DF2\u5BFC\u51FA Excel \u6587\u4EF6"), icon: "none" });
    // 交付成功
    return true;
  }
  // 非 H5：优先用调用方已算好的字节，否则现转
  const data = bytes || await blobToBytes(blob);
  // 写入本地文件并交由系统保存/打开
  saveAppFile(data, filename, isImage);
  // 视为已交付
  return true;
}
// 生成安全文件名：标题清洗 + 时间戳，避免特殊字符与重名
function exportFilename(title, ext) {
  // 标题剔除非法字符并截断 40 字
  const safe = String(title || "\u5BFC\u51FA\u6570\u636E").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40);
  // 拼接「标题_时间戳.扩展名」
  return `${safe}_${stampText().replace(/[-: ]/g, "")}.${ext}`;
}
// 表格复制/导出统一入口：按 copyMode 走 text / excel / png 三条路径，失败降级文本
async function copyTable(p) {
  // 解构入参，各项给默认值
  const {
    // 标题（用于文案/文件名/图片标题）
    title = "",
    // 表头列名
    columns = [],
    // 数据行
    rows = [],
    // 调用方预生成的纯文本（优先于自动拼接）
    text = "",
    // 文本复制成功提示
    toast = "",
    // 图片导出成功提示
    imageToast = "",
    // Excel 导出成功提示
    excelToast = ""
  } = p || {};
  // 既无数据行也无文本则无内容可复制
  if (!rows.length && !text) {
    // 提示暂无内容
    uni.showToast({ title: "\u6682\u65E0\u53EF\u590D\u5236\u5185\u5BB9", icon: "none" });
    // 返回失败
    return false;
  }
  // 纯文本：优先用入参，否则由表格拼 TSV
  const plain = text || tableToText({ title, columns, rows });
  // 读取当前复制模式设置
  const mode = getCopyMode();
  // 文本模式：直接写剪贴板
  if (mode === "text")
    // 返回写入结果
    return writeText(plain, toast);
  // Excel 模式
  if (mode === "excel") {
    // 生成失败要降级，整体 try
    try {
      // 先算 xlsx 字节（App 端落盘用）
      const bytes = buildXlsxBytes({ title, columns, rows });
      // 没有结构化数据说明无法生成 Excel
      if (!bytes)
        // 抛出以进入降级分支
        throw new Error("no structured table");
      // 再生成 Blob（H5 下载用）
      const blob = buildXlsx({ title, columns, rows });
      // 交付文件并返回结果
      return await deliverFile(blob, exportFilename(title, "xlsx"), bytes, false, excelToast);
    } catch (e) {
      // 导出失败提示
      uni.showToast({ title: "Excel \u5BFC\u51FA\u5931\u8D25\uFF0C\u5DF2\u590D\u5236\u6587\u672C", icon: "none" });
      // 降级为复制文本
      return writeText(plain, "");
    }
  }
  // 其余情况按图片模式处理
  try {
    // 渲染表格 PNG
    const blob = renderTablePng({ title, columns, rows });
    // 无 canvas 能力则无法出图
    if (!blob)
      // 抛出以进入降级分支
      throw new Error("canvas unavailable");
    // 交付图片文件并返回结果
    return await deliverFile(blob, exportFilename(title, "png"), null, true, imageToast);
  } catch (e) {
    // 出图失败提示
    uni.showToast({ title: "\u56FE\u7247\u5BFC\u51FA\u5931\u8D25\uFF0C\u5DF2\u590D\u5236\u6587\u672C", icon: "none" });
    // 降级为复制文本
    return writeText(plain, "");
  }
}
// 纯文本复制快捷方法（直接调用 writeText）
function copyPlain(text, toast) {
  // 透传到 writeText
  return writeText(text, toast);
}
// 默认导出：统一入口与常用渲染工具的聚合对象
var stdin_default = { copyTable, copyPlain, tableToText, renderTableHtml, renderRoutePng };
// 具名导出块
export {
  // 纯文本复制
  copyPlain,
  // 表格复制/导出统一入口
  copyTable,
  // 默认导出（对象聚合）
  stdin_default as default,
  // 线路牌图片渲染
  renderRoutePng,
  // 表格 HTML 渲染
  renderTableHtml,
  // 表格 TSV 文本渲染
  tableToText
};
