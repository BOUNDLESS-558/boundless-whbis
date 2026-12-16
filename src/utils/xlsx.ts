// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// xlsx.ts — 纯 JS XLSX（.xlsx）文件生成（自实现 ZIP + CRC32 + OpenXML，无第三方依赖）
// ─────────────────────────────────────────────────────────────
// 字符串 → Uint8Array（优先 TextEncoder，回退手动 UTF-8 编码含 surrogate pair）
function utf8(str) {
  // 现代环境直接用原生编码器，性能最好
  if (typeof TextEncoder !== "undefined")
    // 返回原生编码结果
    return new TextEncoder().encode(str);
  // 老环境回退：手工逐字符编码
  const out = [];
  // 逐字符处理
  for (let i = 0; i < str.length; i++) {
    // 当前 UTF-16 码元
    let c = str.charCodeAt(i);
    // 1 字节：ASCII
    if (c < 128)
      // 直接写入
      out.push(c);
    else if (c < 2048)
      // 2 字节：110xxxxx 10xxxxxx
      out.push(192 | c >> 6, 128 | c & 63);
    else if (c >= 55296 && c <= 56319 && i + 1 < str.length) {
      // 4 字节：代理对合成完整码点
      const c2 = str.charCodeAt(++i);
      // 合成 Unicode 码点（超出 BMP）
      c = 65536 + (c - 55296 << 10) + (c2 - 56320);
      // 写入 4 字节序列
      out.push(240 | c >> 18, 128 | c >> 12 & 63, 128 | c >> 6 & 63, 128 | c & 63);
    } else
      // 3 字节：1110xxxx 10xxxxxx 10xxxxxx
      out.push(224 | c >> 12, 128 | c >> 6 & 63, 128 | c & 63);
  }
  // 转成紧凑字节数组
  return new Uint8Array(out);
}
// CRC32 查表：256 项，逐字节预计算多项式结果
const CRC_TABLE = (() => {
  // 256 项查表
  const t = new Uint32Array(256);
  // 对每个字节值预计算
  for (let n = 0; n < 256; n++) {
    // 当前字节的 CRC 累积值
    let c = n;
    // 8 轮位移计算
    for (let k = 0; k < 8; k++)
      // 最低位为 1 则异或多项式（0xEDB88320），否则纯右移
      c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    // 写入无符号结果
    t[n] = c >>> 0;
  }
  // 返回查表
  return t;
})();
// CRC32 校验（表驱动法），用于 ZIP 条目完整性
function crc32(bytes) {
  // CRC 初值为全 1
  let c = 4294967295;
  // 逐字节累积
  for (let i = 0; i < bytes.length; i++)
    // 查表异或并右移 8 位
    c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ c >>> 8;
  // 末尾取反并转无符号
  return (c ^ 4294967295) >>> 0;
}
// 构建 ZIP 文件（Uint8Array）：写本地文件头+中央目录+结束标记，无压缩（store 模式）
function zip(files) {
  // 文件名编码器
  const enc = new TextEncoder();
  // 本地文件头集合
  const parts = [];
  // 中央目录项集合
  const central = [];
  // 已写入的字节偏移（中央目录需要记录）
  let offset = 0;
  // 逐个文件写入
  for (const f of files) {
    // 文件名 UTF-8 字节
    const name = enc.encode(f.name);
    // 文件内容字节
    const data = f.data;
    // 内容 CRC32
    const crc = crc32(data);
    // 本地文件头 + 文件名 + 内容的总缓冲（30 字节固定头）
    const local = new Uint8Array(30 + name.length + data.length);
    // 用 DataView 按小端写各字段
    const dv = new DataView(local.buffer);
    // 签名 0x04034b50（本地文件头）
    dv.setUint32(0, 67324752, true);
    // 解压所需版本 2.0
    dv.setUint16(4, 20, true);
    // 通用标志位：bit11 表示文件名为 UTF-8
    dv.setUint16(6, 2048, true);
    // 压缩方法 0 = store（不压缩）
    dv.setUint16(8, 0, true);
    // 最后修改时间（写 0，避免时区差异）
    dv.setUint16(10, 0, true);
    // 最后修改日期（写 0）
    dv.setUint16(12, 0, true);
    // 内容 CRC32
    dv.setUint32(14, crc, true);
    // 压缩后大小（store 模式与原始大小相同）
    dv.setUint32(18, data.length, true);
    // 原始大小
    dv.setUint32(22, data.length, true);
    // 文件名长度
    dv.setUint16(26, name.length, true);
    // 扩展字段长度 0
    dv.setUint16(28, 0, true);
    // 写入文件名
    local.set(name, 30);
    // 写入文件内容
    local.set(data, 30 + name.length);
    // 收集本地文件头
    parts.push(local);
    // 中央目录项缓冲（46 字节固定头）
    const cd = new Uint8Array(46 + name.length);
    // 中央目录的 DataView
    const cv = new DataView(cd.buffer);
    // 签名 0x02014b50（中央目录项）
    cv.setUint32(0, 33639248, true);
    // 创建版本 2.0
    cv.setUint16(4, 20, true);
    // 解压所需版本 2.0
    cv.setUint16(6, 20, true);
    // 通用标志位（UTF-8 文件名）
    cv.setUint16(8, 2048, true);
    // 压缩方法 0（store）
    cv.setUint16(10, 0, true);
    // 修改时间
    cv.setUint16(12, 0, true);
    // 修改日期
    cv.setUint16(14, 0, true);
    // 内容 CRC32
    cv.setUint32(16, crc, true);
    // 压缩后大小
    cv.setUint32(20, data.length, true);
    // 原始大小
    cv.setUint32(24, data.length, true);
    // 文件名长度
    cv.setUint16(28, name.length, true);
    // 扩展字段长度
    cv.setUint16(30, 0, true);
    // 注释长度
    cv.setUint16(32, 0, true);
    // 起始磁盘号
    cv.setUint16(34, 0, true);
    // 内部属性
    cv.setUint16(36, 0, true);
    // 外部属性
    cv.setUint32(38, 0, true);
    // 本地文件头在本文件中的偏移
    cv.setUint32(42, offset, true);
    // 写入文件名
    cd.set(name, 46);
    // 收集中央目录项
    central.push(cd);
    // 累加偏移（本地文件头长度）
    offset += local.length;
  }
  // 中央目录总长度
  const cdSize = central.reduce((s, b) => s + b.length, 0);
  // 结束标记（22 字节固定）
  const end = new Uint8Array(22);
  // 结束标记的 DataView
  const ev = new DataView(end.buffer);
  // 签名 0x06054b50（中央目录结束）
  ev.setUint32(0, 101010256, true);
  // 本磁盘上的中央目录项数
  ev.setUint16(8, central.length, true);
  // 中央目录项总数
  ev.setUint16(10, central.length, true);
  // 中央目录字节大小
  ev.setUint32(12, cdSize, true);
  // 中央目录起始偏移
  ev.setUint32(16, offset, true);
  // 按「本地头 → 中央目录 → 结束标记」顺序拼接
  const all = [...parts, ...central, end];
  // 总字节数
  const total = all.reduce((s, b) => s + b.length, 0);
  // 最终输出缓冲
  const out = new Uint8Array(total);
  // 写入游标
  let at = 0;
  // 逐段拷贝
  for (const b of all) {
    // 写到当前位置
    out.set(b, at);
    // 推进游标
    at += b.length;
  }
  // 返回完整 ZIP 字节
  return out;
}
// XML 转义（& < > " '），用于拼接 Excel XML 时防注入
function esc(v) {
  // 先归一空值为空串，再逐个转义特殊字符（& 必须最先替换）
  return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
// 列索引 → Excel 列名（0→A, 25→Z, 26→AA, ...）
function colName(n) {
  // 结果串（低位字母在前，逐次前置）
  let s = "";
  // 转 1 基编号便于取模
  let i = n + 1;
  // 逐位取 26 进制
  while (i > 0) {
    // 当前位对应的字母偏移
    const m = (i - 1) % 26;
    // 前置拼接到结果
    s = String.fromCharCode(65 + m) + s;
    // 去掉已处理的一位
    i = Math.floor((i - 1) / 26);
  }
  // 返回列名（如 AA）
  return s;
}
// 表格数据 → sheet1.xml（inlineStr 单元格，标题行+表头+数据行）
function sheetXml({ title = "", columns = [], rows = [] }) {
  // XML 行缓冲
  const lines = [];
  // 当前行号（从 1 开始）
  let idx = 1;
  // XML 声明
  lines.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
  // 工作表根节点
  lines.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">');
  // 数据区开始
  lines.push("<sheetData>");
  // 单元格生成器：列名 + 行号定位，inlineStr 类型并保留空白
  const cell = (col, value) => `<c r="${colName(col)}${idx}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
  // 有标题则先写一行标题（跨列合并效果由首格承载）
  if (title) {
    // 标题行
    lines.push(`<row r="${idx}">${cell(0, title)}</row>`);
    // 行号推进
    idx++;
  }
  // 表头行
  lines.push(`<row r="${idx}">${columns.map((c, j) => cell(j, c)).join("")}</row>`);
  // 行号推进
  idx++;
  // 逐行写数据
  for (const r of rows) {
    // 按列顺序取值，缺列补空
    lines.push(`<row r="${idx}">${columns.map((_c, j) => cell(j, r[j])).join("")}</row>`);
    // 行号推进
    idx++;
  }
  // 关闭数据区与工作表
  lines.push("</sheetData></worksheet>");
  // 拼成完整 XML 文本
  return lines.join("");
}
// 表格数据 → .xlsx 文件字节（组装 6 个 XML 部件 + ZIP 封装），无行列数据返回 null
function buildXlsxBytes(p) {
  // 解构参数并给默认值（容错 undefined）
  const { title = "", columns = [], rows = [] } = p || {};
  // 没有列或没有数据时不生成文件
  if (!columns.length || !rows.length)
    // 返回 null 让调用方提示空数据
    return null;
  // 6 个 OpenXML 部件
  const files = [
    {
      // 包内容类型清单
      name: "[Content_Types].xml",
      // 声明 rels / xml 默认类型与三个部件的内容类型
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>')
    },
    {
      // 包级关系：指向 workbook
      name: "_rels/.rels",
      // 声明 officeDocument 关系
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
    },
    {
      // 工作簿定义（含唯一工作表）
      name: "xl/workbook.xml",
      // 工作表名「营运数据」，r:id 关联到 sheet1
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="\u8425\u8FD0\u6570\u636E" sheetId="1" r:id="rId1"/></sheets></workbook>')
    },
    {
      // 工作簿关系：sheet1 + styles
      name: "xl/_rels/workbook.xml.rels",
      // 两条关系分别指向工作表与样式表
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')
    },
    {
      // 样式表：仅一个默认字体与默认单元格格式
      name: "xl/styles.xml",
      // 字体用微软雅黑 11 号，其余保持空默认
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Microsoft YaHei"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>')
    },
    // 工作表内容（标题 + 表头 + 数据行）
    { name: "xl/worksheets/sheet1.xml", data: utf8(sheetXml({ title, columns, rows })) }
  ];
  // 打包为 ZIP 字节
  return zip(files);
}
// 表格数据 → .xlsx Blob（buildXlsxBytes 的 Blob 包装），无数据返回 null
function buildXlsx(p) {
  // 先拿到 ZIP 字节
  const bytes = buildXlsxBytes(p);
  // 有字节则包成 xlsx MIME 的 Blob，否则返回 null
  return bytes ? new Blob([bytes], {
    // Excel 文件的标准 MIME
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  }) : null;
}
// 默认导出聚合对象
var stdin_default = { buildXlsx, buildXlsxBytes };
// 对外导出 xlsx 生成 API
export {
  // 生成 Blob
  buildXlsx,
  // 生成原始字节
  buildXlsxBytes,
  // 默认导出聚合对象
  stdin_default as default
};
