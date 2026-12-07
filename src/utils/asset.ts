// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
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
