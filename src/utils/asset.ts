// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// asset.ts — 静态资源基址拼接（适配 h5.router.base 子路径）
//   - 绝对 URL（http(s)://）与 data: URI 原样返回，不拼基址
//   - 其余路径拼到 Vite BASE_URL（去掉尾部斜杠），保证子路径部署下资源 404
const BASE = import.meta.env && import.meta.env.BASE_URL || "/";
function assetUrl(path) {
  if (!path)
    return path;
  if (/^https?:\/\//.test(path) || path.indexOf("data:") === 0)
    return path;
  return BASE.replace(/\/+$/, "") + path;
  return path;
}
var stdin_default = assetUrl;
export {
  assetUrl,
  stdin_default as default
};
