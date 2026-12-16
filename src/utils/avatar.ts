// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// avatar.ts — 用户头像管理（data URL 存储 + canvas 裁剪压缩）
//   存储键：whbis:avatar:<normAccount>；仅 H5 端支持文件选择器
// ─────────────────────────────────────────────────────────────
// 账号归一（大小写 / 空格 / 别名统一）
import { normAccount } from "./auth";
// 头像输出边长（正方形，像素）
const AVATAR_SIDE = 256;
// 原图体积上限 5MB
const MAX_ORIGIN = 5 * 1024 * 1024;
// 允许的图片 MIME 类型
const OK_TYPES = ["image/png", "image/jpeg", "image/webp"];
// 按账号拼出头像存储键
const keyOf = (account) => "whbis:avatar:" + normAccount(account);
// 读取账号头像 data URL，无头像或异常返回空字符串
function getAvatar(account) {
  // storage 读取可能抛错，需兜底
  try {
    // 取出该账号的头像值
    const v = uni.getStorageSync(keyOf(account));
    // 仅接受 data:image 开头的字符串，其余视为无头像
    return typeof v === "string" && v.startsWith("data:image") ? v : "";
  } catch (e) {
    // 读取异常按无头像处理
    return "";
  }
}
// 写入头像 data URL，返回是否成功
function setAvatar(account, dataUrl) {
  // 写入可能因配额 / 隐私模式失败
  try {
    // 落盘头像 data URL
    uni.setStorageSync(keyOf(account), dataUrl);
    // 写入成功
    return true;
  } catch (e) {
    // 写入失败
    return false;
  }
}
// 删除账号头像
function removeAvatar(account) {
  // 删除失败不影响调用方
  try {
    // 移除该账号的头像键
    uni.removeStorageSync(keyOf(account));
  } catch (e) {
    // 静默忽略删除异常
  }
}
// H5 端弹出文件选择器选头像：校验类型/大小 → canvas 裁剪压缩 → 存储并返回 data URL
function pickAvatar(account) {
  // 包装为 Promise，统一返回 data URL 或空串
  return new Promise((resolve) => {
    // 先提示当前仅网页端支持，避免 App 端误解
    uni.showToast({ title: "\u5934\u50CF\u66F4\u6362\u76EE\u524D\u652F\u6301\u7F51\u9875\u7AEF", icon: "none" });
    // 非 H5 环境直接返回空串结束
    resolve("");
    // 文件输入元素（后续追加到 body 并触发点击）
    let input = null;
    // DOM 操作可能抛错（非浏览器环境）
    try {
      // 动态创建隐藏的文件选择框
      input = document.createElement("input");
      // 指定为文件类型
      input.type = "file";
      // 限定可选图片类型
      input.accept = "image/png,image/jpeg,image/webp";
      // 隐藏元素，不占用页面布局
      input.style.display = "none";
      // 挂到 body 才能触发选择器
      document.body.appendChild(input);
      // 选中文件后处理
      input.addEventListener("change", async () => {
        // 取第一个选中的文件
        const file = input.files && input.files[0];
        // 用后即删，避免残留 DOM
        input.remove();
        // 用户取消选择
        if (!file)
          // 返回空串
          return resolve("");
        // 类型不在白名单
        if (!OK_TYPES.includes(file.type)) {
          // 提示支持的格式
          uni.showToast({ title: "\u4EC5\u652F\u6301 PNG / JPG / JPEG \u56FE\u7247", icon: "none" });
          // 返回空串
          return resolve("");
        }
        // 体积超限
        if (file.size > MAX_ORIGIN) {
          // 提示换一张小图
          uni.showToast({ title: "\u56FE\u7247\u592A\u5927\uFF08\u8D85 5MB\uFF09\uFF0C\u8BF7\u6362\u4E00\u5F20", icon: "none" });
          // 返回空串
          return resolve("");
        }
        // 裁剪压缩可能失败
        try {
          // 转为 256px 正方形并压缩
          const url = await compressToAvatar(file);
          // 落盘到该账号
          setAvatar(account, url);
          // 交付结果
          resolve(url);
        } catch (e) {
          // 解码失败（损坏文件 / 不支持的编码）
          uni.showToast({ title: "\u56FE\u7247\u8BFB\u53D6\u5931\u8D25\uFF0C\u8BF7\u6362\u4E00\u5F20\u8BD5\u8BD5", icon: "none" });
          // 返回空串
          resolve("");
        }
      });
      // 打开系统文件选择器
      input.click();
    } catch (e) {
      // 创建失败时清理可能残留的元素
      if (input && input.remove)
        // 移除元素
        input.remove();
      // 提示无法打开选择器
      uni.showToast({ title: "\u65E0\u6CD5\u6253\u5F00\u56FE\u7247\u9009\u62E9\u5668", icon: "none" });
      // 返回空串
      resolve("");
    }
  });
}
// 将选中图片裁剪为正方形并压缩为 data URL（PNG/JPEG，quality 0.85，边长 ≤256）
function compressToAvatar(file) {
  // 包装为 Promise，成功返回 data URL
  return new Promise((resolve, reject) => {
    // 文件读取器
    const reader = new FileReader();
    // 读取失败直接 reject
    reader.onerror = reject;
    // 读取完成后解码为图片
    reader.onload = () => {
      // 创建离屏图片对象
      const img = new Image();
      // 解码失败直接 reject
      img.onerror = reject;
      // 解码成功后裁切压缩
      img.onload = () => {
        // 原图宽
        const w = img.naturalWidth;
        // 原图高
        const h = img.naturalHeight;
        // 尺寸为 0 说明解码异常
        if (!w || !h)
          // 抛出空图错误
          return reject(new Error("empty image"));
        // 输出边长取「短边」与上限的较小值，避免放大
        const side = Math.min(w, h, AVATAR_SIDE);
        // 居中裁剪的横向起点
        const sx = (w - Math.min(w, h)) / 2;
        // 居中裁剪的纵向起点
        const sy = (h - Math.min(w, h)) / 2;
        // 离屏画布用于缩放
        const canvas = document.createElement("canvas");
        // 画布宽 = 输出边长
        canvas.width = side;
        // 画布高 = 输出边长
        canvas.height = side;
        // 2D 绘图上下文
        const ctx = canvas.getContext("2d");
        // 上下文不可用（极端环境）
        if (!ctx)
          // 抛出无上下文错误
          return reject(new Error("no context"));
        // 居中裁剪短边正方形并缩放绘制到画布
        ctx.drawImage(img, sx, sy, Math.min(w, h), Math.min(w, h), 0, 0, side, side);
        // PNG 保持无损，其余统一转 JPEG 以压体积
        const type = file.type === "image/png" ? "image/png" : "image/jpeg";
        // 导出 data URL（JPEG 质量 0.85）
        resolve(canvas.toDataURL(type, 0.85));
      };
      // 交给图片对象解码
      img.src = reader.result;
    };
    // 以 data URL 形式读取文件内容
    reader.readAsDataURL(file);
  });
}
// 对外导出头像读写 API
export {
  // 读取头像
  getAvatar,
  // 选择并处理头像
  pickAvatar,
  // 删除头像
  removeAvatar,
  // 写入头像
  setAvatar
};
