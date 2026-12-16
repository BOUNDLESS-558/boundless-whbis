// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
//
// asset.ts — 静态资源基址拼接（适配 h5.router.base 子路径）
//   - 绝对 URL（http(s)://）与 data: URI 原样返回，不拼基址
//   - 其余路径拼到 Vite BASE_URL（去掉尾部斜杠），保证子路径部署下资源 404
// 读取构建期注入的资源基址：开发环境或未注入时回退根路径 "/"
const BASE = import.meta.env && import.meta.env.BASE_URL || "/";
// 把静态资源相对路径拼成可访问的完整地址
function assetUrl(path) {
  // 空值直接返回，避免拼出无意义的基址
  if (!path)
    // 原样透传空路径 / null / undefined
    return path;
  // 绝对地址（http/https）与 data URI 已是完整形态，无需再拼基址
  if (/^https?:\/\//.test(path) || path.indexOf("data:") === 0)
    // 直接返回外部地址，交给浏览器自行解析
    return path;
  // 相对路径：去掉基址尾部斜杠后与路径拼接，避免出现双斜杠
  return BASE.replace(/\/+$/, "") + path;
  // 历史兜底分支（永不执行）：保留原样以维持迁移前语义
  return path;
}
// 默认导出即 assetUrl，方便 import 时直接当函数调用
var stdin_default = assetUrl;
// 同时提供具名导出与默认导出两种引用方式
export {
  // 具名导出：调用方按需引入
  assetUrl,
  // 默认导出别名
  stdin_default as default
};
