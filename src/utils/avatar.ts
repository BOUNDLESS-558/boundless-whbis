// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// avatar.ts — 用户头像管理（data URL 存储 + canvas 裁剪压缩）
//   存储键：whbis:avatar:<normAccount>；仅 H5 端支持文件选择器
// ─────────────────────────────────────────────────────────────
import { normAccount } from "./auth";
const AVATAR_SIDE = 256;
const MAX_ORIGIN = 5 * 1024 * 1024;
const OK_TYPES = ["image/png", "image/jpeg", "image/webp"];
const keyOf = (account) => "whbis:avatar:" + normAccount(account);
// 读取账号头像 data URL，无头像或异常返回空字符串
function getAvatar(account) {
  try {
    const v = uni.getStorageSync(keyOf(account));
    return typeof v === "string" && v.startsWith("data:image") ? v : "";
  } catch (e) {
    return "";
  }
}
// 写入头像 data URL，返回是否成功
function setAvatar(account, dataUrl) {
  try {
    uni.setStorageSync(keyOf(account), dataUrl);
    return true;
  } catch (e) {
    return false;
  }
}
// 删除账号头像
function removeAvatar(account) {
  try {
    uni.removeStorageSync(keyOf(account));
  } catch (e) {
  }
}
// H5 端弹出文件选择器选头像：校验类型/大小 → canvas 裁剪压缩 → 存储并返回 data URL
function pickAvatar(account) {
  return new Promise((resolve) => {
    uni.showToast({ title: "\u5934\u50CF\u66F4\u6362\u76EE\u524D\u652F\u6301\u7F51\u9875\u7AEF", icon: "none" });
    resolve("");
    let input = null;
    try {
      input = document.createElement("input");
      input.type = "file";
      input.accept = "image/png,image/jpeg,image/webp";
      input.style.display = "none";
      document.body.appendChild(input);
      input.addEventListener("change", async () => {
        const file = input.files && input.files[0];
        input.remove();
        if (!file)
          return resolve("");
        if (!OK_TYPES.includes(file.type)) {
          uni.showToast({ title: "\u4EC5\u652F\u6301 PNG / JPG / JPEG \u56FE\u7247", icon: "none" });
          return resolve("");
        }
        if (file.size > MAX_ORIGIN) {
          uni.showToast({ title: "\u56FE\u7247\u592A\u5927\uFF08\u8D85 5MB\uFF09\uFF0C\u8BF7\u6362\u4E00\u5F20", icon: "none" });
          return resolve("");
        }
        try {
          const url = await compressToAvatar(file);
          setAvatar(account, url);
          resolve(url);
        } catch (e) {
          uni.showToast({ title: "\u56FE\u7247\u8BFB\u53D6\u5931\u8D25\uFF0C\u8BF7\u6362\u4E00\u5F20\u8BD5\u8BD5", icon: "none" });
          resolve("");
        }
      });
      input.click();
    } catch (e) {
      if (input && input.remove)
        input.remove();
      uni.showToast({ title: "\u65E0\u6CD5\u6253\u5F00\u56FE\u7247\u9009\u62E9\u5668", icon: "none" });
      resolve("");
    }
  });
}
// 将选中图片裁剪为正方形并压缩为 data URL（PNG/JPEG，quality 0.85，边长 ≤256）
function compressToAvatar(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (!w || !h)
          return reject(new Error("empty image"));
        const side = Math.min(w, h, AVATAR_SIDE);
        const sx = (w - Math.min(w, h)) / 2;
        const sy = (h - Math.min(w, h)) / 2;
        const canvas = document.createElement("canvas");
        canvas.width = side;
        canvas.height = side;
        const ctx = canvas.getContext("2d");
        if (!ctx)
          return reject(new Error("no context"));
        ctx.drawImage(img, sx, sy, Math.min(w, h), Math.min(w, h), 0, 0, side, side);
        const type = file.type === "image/png" ? "image/png" : "image/jpeg";
        resolve(canvas.toDataURL(type, 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
export {
  getAvatar,
  pickAvatar,
  removeAvatar,
  setAvatar
};
