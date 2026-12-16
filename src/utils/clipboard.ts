// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// clipboard.ts — 表格/图片/Excel 导出与复制（canvas 渲染 + Blob 下载 + uni 粘贴板）
//   copyTable 为统一入口，按 copyMode 走文本/Excel/图片三条路径
// ─────────────────────────────────────────────────────────────
import { getCopyMode, getFontFamily } from "./settings";
import { buildXlsx, buildXlsxBytes } from "./xlsx";
// 表格数据 → TSV 文本（标题行 + 表头 + 数据行，空行过滤）
function tableToText({ title = "", columns = [], rows = [] } = {}) {
  const head = columns.length ? columns.join("	") : "";
  return [title, head, ...rows.map((r) => r.join("	"))].filter((x) => x !== "").join("\n");
}
// 当前时间戳字符串 YYYY-MM-DD HH:MM:SS（默认 now，可传入 Date）
function stampText(now = /* @__PURE__ */ new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
}
// HTML 转义（& < > " '），用于拼接 innerHTML 时防注入
function escHtml(v) {
  return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
// 文本像素宽度估算：CJK 字符计 1，其他计 0.55，乘字号
function textWidth(s, fontSize) {
  let n = 0;
  for (const ch of String(s == null ? "" : s))
    n += /[\u2e80-\uffef]/.test(ch) ? 1 : 0.55;
  return n * fontSize;
}
// 表格数据 → PNG Blob（canvas 绘制，含标题/表头/斑马纹/时间戳，超限截断）
function renderTablePng({ title, columns, rows }) {
  const FONT = 14;
  const FONT_FAMILY = getFontFamily();
  const PAD = 18;
  const LINE_H = 26;
  const HEAD_H = 30;
  const TITLE_H = title ? 38 : 0;
  const FOOT_H = 26;
  const STAMP = "\u751F\u6210\u65F6\u95F4\uFF1A" + stampText();
  const MAX_H = 6e3;
  const colWidths = (columns.length ? columns : [""]).map((c, i) => {
    let w = textWidth(c, FONT) + 20;
    for (const r of rows)
      w = Math.max(w, textWidth(r[i], FONT) + 20);
    return Math.max(64, Math.min(560, w));
  });
  const capRows = Math.min(rows.length, Math.floor((MAX_H - TITLE_H - HEAD_H - FOOT_H - PAD * 2 - 30) / LINE_H));
  const truncated = rows.length > capRows;
  const shown = rows.slice(0, capRows);
  const W = Math.min(2400, colWidths.reduce((a, b) => a + b, 0) + PAD * 2);
  const H = TITLE_H + HEAD_H + shown.length * LINE_H + (truncated ? 30 : 0) + FOOT_H + PAD * 2;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx)
    return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.font = `500 ${FONT}px ${FONT_FAMILY}`;
  ctx.textBaseline = "middle";
  let y = PAD;
  if (title) {
    ctx.fillStyle = "#111827";
    ctx.font = `600 ${FONT + 3}px ${FONT_FAMILY}`;
    ctx.fillText(title, PAD, y + TITLE_H / 2);
    y += TITLE_H;
    ctx.font = `500 ${FONT}px ${FONT_FAMILY}`;
  }
  ctx.fillStyle = "#eef2f7";
  ctx.fillRect(PAD, y, W - PAD * 2, HEAD_H);
  let x = PAD;
  columns.forEach((c, i) => {
    ctx.fillStyle = "#334155";
    ctx.fillText(String(c), x + 8, y + HEAD_H / 2, colWidths[i] - 16);
    x += colWidths[i];
  });
  y += HEAD_H;
  shown.forEach((r, ri) => {
    if (ri % 2 === 1) {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(PAD, y, W - PAD * 2, LINE_H);
    }
    x = PAD;
    columns.forEach((_c, i) => {
      ctx.fillStyle = "#111827";
      ctx.fillText(String(r[i] == null ? "" : r[i]), x + 8, y + LINE_H / 2, colWidths[i] - 16);
      x += colWidths[i];
    });
    ctx.strokeStyle = "#e5e7eb";
    ctx.beginPath();
    ctx.moveTo(PAD, y + LINE_H);
    ctx.lineTo(W - PAD, y + LINE_H);
    ctx.stroke();
    y += LINE_H;
  });
  if (truncated) {
    ctx.fillStyle = "#64748b";
    ctx.fillText(`\u5171 ${rows.length} \u884C\uFF0C\u56FE\u7247\u4EC5\u663E\u793A\u524D ${capRows} \u884C\uFF1B\u5B8C\u6574\u6570\u636E\u8BF7\u5207\u6362\u300C\u590D\u5236\u4E3A\u6587\u672C / Excel\u300D`, PAD, y + 16);
    y += 30;
  }
  ctx.strokeStyle = "#e5e7eb";
  ctx.beginPath();
  ctx.moveTo(PAD, y + 4);
  ctx.lineTo(W - PAD, y + 4);
  ctx.stroke();
  ctx.fillStyle = "#64748b";
  ctx.font = `400 ${FONT - 2}px ${FONT_FAMILY}`;
  ctx.fillText(STAMP, PAD, y + FOOT_H / 2 + 7, W - PAD * 2);
  const b64 = String(canvas.toDataURL("image/png")).split(",")[1] || "";
  if (!b64)
    return null;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++)
    bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "image/png" });
}
// 线路信息 → data URL PNG（红色路线牌样式，含起终点/票价/站点列表）
function renderRoutePng(p) {
  const {
    lineNo = "",
    lineName = "",
    startStop = "",
    endStop = "",
    earlyHour = "",
    lastHour = "",
    price = "",
    cols = []
  } = p || {};
  if (!cols || !cols.length)
    return null;
  const FONT = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  const n = cols.length;
  const RED_W = 150;
  const COL_W = 30;
  const FARE_W = 66;
  const ICON_H = 30;
  const CHAR_LH = 21;
  const PAD_BOTTOM = 12;
  const names = cols.map((c) => Array.from(String(c.stopName || "\u7AD9")));
  const maxLen = Math.max(1, ...names.map((a) => a.length));
  const H = Math.max(ICON_H + maxLen * CHAR_LH + PAD_BOTTOM, 152);
  const W = RED_W + n * COL_W + FARE_W;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx)
    return null;
  const roundRect = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  const roundRectLeft = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  };
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  roundRectLeft(0, 0, RED_W, H, 4);
  ctx.clip();
  const rg = ctx.createLinearGradient(0, 0, 0, H);
  rg.addColorStop(0, "#e53935");
  rg.addColorStop(1, "#b71c1c");
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, RED_W, H);
  const fullDest = "\u5F00\u5F80 " + (endStop || "\u7EC8\u70B9");
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = `500 11px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  let dest = fullDest;
  while (dest.length > 3 && ctx.measureText(dest).width > RED_W - 16)
    dest = dest.slice(0, -1);
  ctx.fillText(dest + (dest.length < fullDest.length ? "\u2026" : ""), 8, 17);
  const bigNo = String(lineNo || lineName || "").replace(/路$/, "") || "\u2014";
  const midTop = 26;
  const midBot = H - 40;
  let fs = Math.min(64, Math.max(22, midBot - midTop));
  ctx.font = `800 ${fs}px ${FONT}`;
  while (fs > 20 && ctx.measureText(bigNo).width > RED_W - 24) {
    fs -= 2;
    ctx.font = `800 ${fs}px ${FONT}`;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(bigNo, RED_W / 2, (midTop + midBot) / 2);
  const fullStart = startStop || "\u8D77\u70B9\u7AD9";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = `500 10px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  let ss = fullStart;
  while (ss.length > 2 && ctx.measureText(ss).width > RED_W - 16)
    ss = ss.slice(0, -1);
  ctx.fillText(ss + (ss.length < fullStart.length ? "\u2026" : ""), 8, H - 20);
  ctx.fillText(`${earlyHour || "--"}-${lastHour || "--"}`, 8, H - 8);
  ctx.restore();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  cols.forEach((stop, i) => {
    const cx = RED_W + i * COL_W + COL_W / 2;
    if (stop.hasSubway) {
      ctx.fillStyle = "#1a73e8";
      roundRect(cx - 8, 6, 16, 16, 3);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 11px ${FONT}`;
      ctx.fillText("M", cx, 15);
    }
    ctx.fillStyle = "#1f1f1f";
    ctx.font = `500 15px ${FONT}`;
    const chars = names[i];
    for (let j = 0; j < chars.length; j++) {
      ctx.fillText(chars[j], cx, ICON_H + j * CHAR_LH + CHAR_LH / 2);
    }
  });
  ctx.fillStyle = "#f6faff";
  ctx.fillRect(W - FARE_W, 0, FARE_W, H);
  ctx.strokeStyle = "#d3e0ef";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(W - FARE_W + 0.5, 0);
  ctx.lineTo(W - FARE_W + 0.5, H);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#5b6b7f";
  ctx.font = `500 10px ${FONT}`;
  ctx.fillText("\u7968\u4EF7", W - FARE_W / 2, 12);
  if (price) {
    ctx.fillStyle = "#c62828";
    ctx.font = `800 16px ${FONT}`;
    ctx.fillText(`\xA5${price}`, W - FARE_W / 2, 32);
  }
  ctx.strokeStyle = "#c9d3dd";
  ctx.lineWidth = 2;
  roundRect(1, 1, W - 2, H - 2, 6);
  ctx.stroke();
  const b64 = String(canvas.toDataURL("image/png")).split(",")[1] || "";
  if (!b64)
    return null;
  return "data:image/png;base64," + b64;
}
// 表格数据 → 完整 HTML 文档（含 inline 样式与 mso-number-format，Excel 友好）
function renderTableHtml({ title = "", columns = [], rows = [] }) {
  if (!columns.length || !rows.length)
    return "";
  const n = columns.length;
  const TEXT_FMT = "mso-number-format:'\\@';";
  const cell = (tag, v, extra = "") => `<${tag} style="border:1px solid #cbd5e1;padding:4px 8px;${TEXT_FMT}${extra}">${escHtml(v)}</${tag}>`;
  const titleRow = title ? `<tr><th colspan="${n}" style="border:1px solid #cbd5e1;padding:8px;background:#ffffff;color:#111827;font-size:15px;font-weight:700;text-align:left;${TEXT_FMT}">${escHtml(title)}</th></tr>` : "";
  const stampRow = `<tr><td colspan="${n}" style="border:1px solid #cbd5e1;padding:4px 8px;background:#ffffff;color:#64748b;font-size:11px;${TEXT_FMT}">${escHtml("\u751F\u6210\u65F6\u95F4\uFF1A" + stampText())}</td></tr>`;
  const head = `<tr>${columns.map((c) => cell("th", c, "background:#eef2f7;color:#334155;font-weight:600;text-align:center;white-space:nowrap;")).join("")}</tr>`;
  const body = rows.map(
    (r, i) => `<tr>${columns.map((_c, j) => cell("td", r[j], i % 2 === 1 ? "background:#f8fafc;" : "")).join("")}</tr>`
  ).join("");
  return `<html><head><meta charset="utf-8"></head><body><table style="border-collapse:collapse;font-family:'Microsoft YaHei',Arial,sans-serif;font-size:12px;">${titleRow}${stampRow}${head}${body}</table></body></html>`;
}
// 是否支持 ClipboardItem.write() 富文本写入（需 secureContext + navigator.clipboard）
function canWriteRich() {
  try {
    return typeof window !== "undefined" && window.isSecureContext && !!navigator.clipboard && typeof navigator.clipboard.write === "function" && typeof window.ClipboardItem === "function";
  } catch (e) {
    return false;
  }
  return false;
}
// 复制文本到剪贴板（uni.setClipboardData），成功/失败均 resolve boolean
function writeText(text, toast) {
  return new Promise((resolve) => {
    uni.setClipboardData({
      data: text,
      success: () => {
        uni.showToast({ title: toast || "\u5DF2\u590D\u5236\u6587\u672C", icon: "none" });
        resolve(true);
      },
      fail: () => {
        uni.showToast({ title: "\u590D\u5236\u5931\u8D25", icon: "none" });
        resolve(false);
      }
    });
  });
}
// 是否支持 Blob 下载（H5 端能力检测）
function canDownload() {
  return typeof document !== "undefined" && typeof Blob !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function";
}
// 触发 Blob 下载（创建临时 a 标签 click，1500ms 后释放 URL）
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  if (document.body)
    document.body.appendChild(a);
  a.click();
  if (a.remove)
    a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
// Blob → Uint8Array（优先 arrayBuffer，回退 FileReader）
function blobToBytes(blob) {
  if (blob.arrayBuffer)
    return blob.arrayBuffer().then((b) => new Uint8Array(b));
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(new Uint8Array(fr.result));
    fr.onerror = reject;
    fr.readAsArrayBuffer(blob);
  });
}
// Uint8Array → base64 字符串（无依赖，兼容大数组）
function bytesToBase64(bytes) {
  const CH = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
    out += CH[b0 >> 2];
    out += CH[(b0 & 3) << 4 | (b1 || 0) >> 4];
    out += b1 === void 0 ? "=" : CH[(b1 & 15) << 2 | (b2 || 0) >> 6];
    out += b2 === void 0 ? "=" : CH[b2 & 63];
  }
  return out;
}
// 非 H5 端兜底：写入 USER_DATA_PATH 后图片存相册 / 文档打开选择器
function saveAppFile(bytes, filename, isImage) {
  try {
    const filePath = `${uni.env.USER_DATA_PATH}/${filename}`;
    uni.getFileSystemManager().writeFile({
      filePath,
      data: bytesToBase64(bytes),
      encoding: "base64",
      success() {
        if (isImage) {
          uni.saveImageToPhotosAlbum({ filePath, success: () => uni.showToast({ title: "\u5DF2\u4FDD\u5B58\u5230\u76F8\u518C", icon: "none" }) });
        } else {
          uni.openDocument({ filePath, showMenu: true });
        }
      },
      fail() {
        uni.showToast({ title: "\u6587\u4EF6\u5199\u5165\u5931\u8D25", icon: "none" });
      }
    });
  } catch (e) {
    uni.showToast({ title: "\u5F53\u524D\u73AF\u5883\u4E0D\u652F\u6301\u6587\u4EF6\u5BFC\u51FA", icon: "none" });
  }
}
// 文件交付统一入口：H5 走 Blob 下载，非 H5 走 saveAppFile 兜底
async function deliverFile(blob, filename, bytes, isImage, customToast) {
  if (canDownload()) {
    downloadBlob(blob, filename);
    uni.showToast({ title: customToast || (isImage ? "\u5DF2\u5BFC\u51FA\u56FE\u7247" : "\u5DF2\u5BFC\u51FA Excel \u6587\u4EF6"), icon: "none" });
    return true;
  }
  const data = bytes || await blobToBytes(blob);
  saveAppFile(data, filename, isImage);
  return true;
}
// 生成安全文件名：标题清洗 + 时间戳，避免特殊字符与重名
function exportFilename(title, ext) {
  const safe = String(title || "\u5BFC\u51FA\u6570\u636E").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40);
  return `${safe}_${stampText().replace(/[-: ]/g, "")}.${ext}`;
}
// 表格复制/导出统一入口：按 copyMode 走 text / excel / png 三条路径，失败降级文本
async function copyTable(p) {
  const {
    title = "",
    columns = [],
    rows = [],
    text = "",
    toast = "",
    imageToast = "",
    excelToast = ""
  } = p || {};
  if (!rows.length && !text) {
    uni.showToast({ title: "\u6682\u65E0\u53EF\u590D\u5236\u5185\u5BB9", icon: "none" });
    return false;
  }
  const plain = text || tableToText({ title, columns, rows });
  const mode = getCopyMode();
  if (mode === "text")
    return writeText(plain, toast);
  if (mode === "excel") {
    try {
      const bytes = buildXlsxBytes({ title, columns, rows });
      if (!bytes)
        throw new Error("no structured table");
      const blob = buildXlsx({ title, columns, rows });
      return await deliverFile(blob, exportFilename(title, "xlsx"), bytes, false, excelToast);
    } catch (e) {
      uni.showToast({ title: "Excel \u5BFC\u51FA\u5931\u8D25\uFF0C\u5DF2\u590D\u5236\u6587\u672C", icon: "none" });
      return writeText(plain, "");
    }
  }
  try {
    const blob = renderTablePng({ title, columns, rows });
    if (!blob)
      throw new Error("canvas unavailable");
    return await deliverFile(blob, exportFilename(title, "png"), null, true, imageToast);
  } catch (e) {
    uni.showToast({ title: "\u56FE\u7247\u5BFC\u51FA\u5931\u8D25\uFF0C\u5DF2\u590D\u5236\u6587\u672C", icon: "none" });
    return writeText(plain, "");
  }
}
// 纯文本复制快捷方法（直接调用 writeText）
function copyPlain(text, toast) {
  return writeText(text, toast);
}
var stdin_default = { copyTable, copyPlain, tableToText, renderTableHtml, renderRoutePng };
export {
  copyPlain,
  copyTable,
  stdin_default as default,
  renderRoutePng,
  renderTableHtml,
  tableToText
};
