// 临时校验脚本：统计 LineMap.vue 脚本区哪些 import 符号未被使用（仅用于核对死代码，不改源码）
const fs = require("fs");
const f = process.argv[2] || "src/components/LineMap.vue";
const s = fs.readFileSync(f, "utf8");
const tplEnd = s.indexOf("</script>") + 9;
const script = s.slice(s.indexOf("<script") + 8, tplEnd);
const imports = [...script.matchAll(/import\s*\{([^}]+)\}\s*from/g)]
  .flatMap((m) => m[1].split(",").map((x) => x.trim().split(/\s+as\s+/).pop()))
  .filter(Boolean);
// 剔除 import 语句后的脚本体，避免把 import 本身算作“使用”
const body = script.replace(/import[^;]+;/g, "");
const unused = [];
for (const n of imports) {
  const re = new RegExp("(?<![\\w.\"'])" + n.replace(/[$]/g, "\\$") + "(?![\\w])");
  if (!re.test(body)) unused.push(n);
}
console.log("import 数", imports.length);
console.log("脚本区内未使用的 import:", unused.length ? unused.join(", ") : "(无)");
