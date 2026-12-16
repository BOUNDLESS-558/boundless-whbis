// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// md5.ts — 纯 JS MD5 实现（字符串/字节输入，含 md5Reverse 反查小整数）
// ─────────────────────────────────────────────────────────────
// 字符串 → MD5 十六进制（先 UTF-8 编码再计算）
function md5(str) {
  const bytes = utf8ToBytes(str);
  return md5Bytes(bytes);
}
// 字节数组 → MD5 十六进制（标准 MD5 算法：填充+分组+64轮变换）
function md5Bytes(bytes) {
  let a = 1732584193;
  let b = 4023233417;
  let c = 2562383102;
  let d = 271733878;
  const bitLen = bytes.length * 8;
  const padded = bytes.slice();
  padded.push(128);
  while (padded.length % 64 !== 56)
    padded.push(0);
  for (let i = 0; i < 8; i++) {
    padded.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 255);
  }
  for (let off = 0; off < padded.length; off += 64) {
    const M = new Array(16);
    for (let i = 0; i < 16; i++) {
      M[i] = padded[off + i * 4] | padded[off + i * 4 + 1] << 8 | padded[off + i * 4 + 2] << 16 | padded[off + i * 4 + 3] << 24;
    }
    let A = a, B = b, C = c, D = d;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) {
        F = B & C | ~B & D;
        g = i;
      } else if (i < 32) {
        F = D & B | ~D & C;
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = 7 * i % 16;
      }
      const s = S[i];
      const tmp = D;
      D = C;
      C = B;
      B = B + rotl(A + F + K[i] + M[g], s) | 0;
      A = tmp;
    }
    a = a + A | 0;
    b = b + B | 0;
    c = c + C | 0;
    d = d + D | 0;
  }
  return toHex(a) + toHex(b) + toHex(c) + toHex(d);
}
const S = [
  7,
  12,
  17,
  22,
  7,
  12,
  17,
  22,
  7,
  12,
  17,
  22,
  7,
  12,
  17,
  22,
  5,
  9,
  14,
  20,
  5,
  9,
  14,
  20,
  5,
  9,
  14,
  20,
  5,
  9,
  14,
  20,
  4,
  11,
  16,
  23,
  4,
  11,
  16,
  23,
  4,
  11,
  16,
  23,
  4,
  11,
  16,
  23,
  6,
  10,
  15,
  21,
  6,
  10,
  15,
  21,
  6,
  10,
  15,
  21,
  6,
  10,
  15,
  21
];
const K = (() => {
  const k = new Array(64);
  for (let i = 0; i < 64; i++) {
    k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) & 4294967295;
  }
  return k;
})();
// 32 位循环左移
function rotl(x, c) {
  return x << c | x >>> 32 - c;
}
// 32 位整数 → 8 位十六进制（小端序，补零）
function toHex(n) {
  let out = "";
  for (let i = 0; i < 4; i++) {
    const byte = n >>> i * 8 & 255;
    out += byte.toString(16).padStart(2, "0");
  }
  return out;
}
// 字符串 → UTF-8 字节数组（按 Unicode 码点分 1/2/3/4 字节编码）
function utf8ToBytes(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 128) {
      bytes.push(code);
    } else if (code < 2048) {
      bytes.push(192 | code >> 6, 128 | code & 63);
    } else if (code < 65536) {
      bytes.push(224 | code >> 12, 128 | code >> 6 & 63, 128 | code & 63);
    } else {
      bytes.push(240 | code >> 18, 128 | code >> 12 & 63, 128 | code >> 6 & 63, 128 | code & 63);
    }
  }
  return bytes;
}
// MD5 反查：在 1~max 范围内找到其 MD5 等于 hash 的整数（用于密码回溯），找不到返回 null
function md5Reverse(hash, max = 4e4) {
  hash = (hash || "").toLowerCase();
  const ranges = [[0, 100], [1e3, 1e4], [3e3, 33e3], [33e3, max]];
  for (const [lo, hi] of ranges) {
    const start = Math.max(1, lo);
    const end = Math.min(hi, max);
    for (let n = start; n <= end; n++) {
      if (md5(String(n)) === hash)
        return String(n);
    }
  }
  return null;
}
export {
  md5,
  md5Reverse
};
