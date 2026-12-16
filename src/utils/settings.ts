// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// settings.ts — 全局设置（主题/强调色/刷新/复制模式/字体/签名牌/AMAP 配置）
//   ACCENT_PRESETS 为 200+ 档强调色调色板，函数部分提供读写与应用
// ─────────────────────────────────────────────────────────────
import { normAccount, getSessionDays, setSessionDays } from "./auth";
const SKIN_KEY = "whbis:skin";
const ACCENT_KEY = "whbis:accent";
const REFRESH_KEY = "whbis:refresh-default";
const PROFILE_KEY = "whbis:profile";
const COPY_MODE_KEY = "whbis:copy-mode";
const SKIN_OPTS = [
  { key: "dark", label: "\u9ED1\u8272" }
];
const REFRESH_DEFAULT_OPTS = [0, 15, 20, 30];
const REFRESH_OPTS = [
  { sec: 0, label: "\u624B\u52A8\u5237\u65B0", tip: "\u70B9 \u21BB \u624D\u62C9\u53D6" },
  { sec: 15, label: "15 \u79D2", tip: "\u6700\u7075\u654F" },
  { sec: 20, label: "20 \u79D2", tip: "\u8F83\u7075\u654F" },
  { sec: 30, label: "30 \u79D2", tip: "\u7701\u6D41\u91CF" }
];
const DEFAULT_ACCENT = "#6366f1";
const ACCENT_PRESETS = [
  // ── 核心 6 档 ──────────────────────────────────────────
  { key: "indigo", hex: "#6366f1", label: "\u975B\u84DD" },
  { key: "purple", hex: "#a855f7", label: "\u7D2B\u7F57\u5170" },
  { key: "magenta", hex: "#ec4899", label: "\u6D0B\u7EA2" },
  { key: "green", hex: "#10b981", label: "\u7FE0\u7EFF" },
  { key: "orange", hex: "#f97316", label: "\u6D3B\u529B\u6A59" },
  { key: "blue", hex: "#3b82f6", label: "\u5929\u84DD" },
  // ── 强调高对比 6 档 ─────────────────────────────────────
  { key: "red", hex: "#ef4444", label: "\u6B63\u7EA2" },
  { key: "teal", hex: "#14b8a6", label: "\u9752\u7EFF" },
  { key: "violet", hex: "#8b5cf6", label: "\u6DF1\u7D2B" },
  { key: "sky", hex: "#0ea5e9", label: "\u6E5B\u84DD" },
  { key: "lime", hex: "#84cc16", label: "\u8367\u5149\u7EFF" },
  { key: "rose", hex: "#fb7185", label: "\u73AB\u7470\u7C89" },
  // ── 暖色 + 中性补充 3 档 ─────────────────────────────────
  { key: "amber", hex: "#f59e0b", label: "\u7425\u73C0" },
  { key: "coral", hex: "#f97092", label: "\u73CA\u745A\u7EA2" },
  { key: "slate", hex: "#64748b", label: "\u77F3\u677F\u7070" },
  // ── 粉红/薰衣草/金盏/深青系 9 档 ───────────────────────────
  { key: "pink", hex: "#ec4899", label: "\u7C89\u7EA2" },
  { key: "lavender", hex: "#a78bfa", label: "\u85B0\u8863\u8349" },
  { key: "marigold", hex: "#fbbf24", label: "\u91D1\u76CF" },
  { key: "deep-cyan", hex: "#0891b2", label: "\u6DF1\u9752" },
  { key: "seafoam", hex: "#a7f3d0", label: "\u6D77\u6CAB\u7EFF" },
  { key: "pale-pink", hex: "#fce7f3", label: "\u6D45\u7C89" },
  { key: "soft-lavender", hex: "#c4b5fd", label: "\u67D4\u85B0\u8863" },
  { key: "peach", hex: "#fed7aa", label: "\u871C\u6843" },
  { key: "warm-yellow", hex: "#fef08a", label: "\u6696\u9EC4" },
  // ── 绿/橄榄/石绿 9 档 ────────────────────────────────────
  { key: "stone-green", hex: "#5b8c6f", label: "\u77F3\u7EFF" },
  { key: "olive", hex: "#84a98c", label: "\u6A44\u6984\u7EFF" },
  { key: "tomato", hex: "#ff6b6b", label: "\u756A\u8304\u7EA2" },
  { key: "mint", hex: "#34d399", label: "\u8584\u8377\u7EFF" },
  { key: "turquoise", hex: "#22c55e", label: "\u677E\u77F3\u84DD" },
  { key: "muted-green", hex: "#6b8e6b", label: "\u7070\u7EFF" },
  { key: "sea-green", hex: "#1abc9c", label: "\u6D77\u7EFF" },
  { key: "forest", hex: "#2d5a27", label: "\u68EE\u6797\u7EFF" },
  { key: "emerald", hex: "#059669", label: "\u7FE1\u7FE0\u7EFF" },
  // ── 橙/红/棕 10 档 ───────────────────────────────────────
  { key: "rust-orange", hex: "#c0583a", label: "\u94C1\u9508\u6A59" },
  { key: "zinc-light", hex: "#94a3b8", label: "\u77F3\u7070" },
  { key: "warm-gray", hex: "#78716c", label: "\u6696\u7070" },
  { key: "cool-gray", hex: "#6b7280", label: "\u51B7\u7070" },
  { key: "smoke", hex: "#4b5563", label: "\u70DF\u7070" },
  { key: "charcoal", hex: "#374151", label: "\u70AD\u7070" },
  { key: "truffle", hex: "#6f4e37", label: "\u677E\u9732\u68D5" },
  { key: "wisteria", hex: "#9f7aea", label: "\u7D2B\u85E4" },
  { key: "berry", hex: "#9d174d", label: "\u6D46\u679C\u7EA2" },
  { key: "chocolate", hex: "#5c3a21", label: "\u5DE7\u514B\u529B" },
  // ── 深蓝/海军/钴 8 档 ────────────────────────────────────
  { key: "sea-blue", hex: "#0ea6a8", label: "\u6D77\u84DD" },
  { key: "pine", hex: "#2d5a4c", label: "\u677E\u7EFF" },
  { key: "crimson", hex: "#dc2626", label: "\u7329\u7EA2" },
  { key: "brick-red", hex: "#9a3434", label: "\u7816\u7EA2" },
  { key: "cobalt", hex: "#1e40af", label: "\u94B4\u84DD" },
  { key: "sky-teal", hex: "#0d9488", label: "\u5929\u9752\u7EFF" },
  { key: "warm-apricot", hex: "#fb923c", label: "\u6696\u674F" },
  { key: "silver-gray", hex: "#9ca3af", label: "\u94F6\u7070" },
  // ── 续增 39 档：淡彩/深色调/大地/蓝绿全谱 ───────────────
  { key: "navy-blue", hex: "#1e3a8a", label: "\u6D77\u519B\u84DD" },
  { key: "ivory", hex: "#e5e7eb", label: "\u8C61\u7259\u767D" },
  { key: "midnight", hex: "#1e3a5f", label: "\u6DF1\u591C\u84DD" },
  { key: "indigo-deep", hex: "#4338ca", label: "\u6DF1\u975B\u84DD" },
  { key: "warm-brown", hex: "#78350f", label: "\u6696\u68D5" },
  { key: "deep-magenta", hex: "#be185d", label: "\u6DF1\u6D0B\u7EA2" },
  { key: "honey-gold", hex: "#d97706", label: "\u871C\u91D1" },
  { key: "periwinkle", hex: "#a3bffa", label: "\u957F\u6625\u82B1" },
  { key: "celadon", hex: "#ace1a5", label: "\u74F7\u9752\u7EFF" },
  { key: "mustard", hex: "#ca8a04", label: "\u82A5\u672B\u9EC4" },
  { key: "sand", hex: "#d4a574", label: "\u6C99\u8272" },
  { key: "khaki", hex: "#a8a29e", label: "\u5361\u5176" },
  { key: "taupe", hex: "#8b7355", label: "\u7070\u8910" },
  { key: "sage", hex: "#9caf88", label: "\u9F20\u5C3E\u8349\u7EFF" },
  { key: "teal-dark", hex: "#0f766e", label: "\u6DF1\u9752\u8272" },
  { key: "cyan-deep", hex: "#0e7490", label: "\u6DF1\u9752" },
  { key: "cerulean", hex: "#007ba7", label: "\u851A\u84DD\u8272" },
  { key: "azure", hex: "#007fff", label: "\u82CD\u84DD\u5B57" },
  { key: "powder-blue", hex: "#b0e0e6", label: "\u7C89\u84DD" },
  { key: "light-sky", hex: "#87ceeb", label: "\u5929\u9752" },
  { key: "cornflower", hex: "#6495ed", label: "\u77E2\u8F66\u83CA\u84DD" },
  { key: "royal-blue", hex: "#4169e1", label: "\u7687\u5BB6\u84DD" },
  { key: "slate-blue", hex: "#6a5acd", label: "\u77F3\u677F\u84DD" },
  { key: "lavender-blush", hex: "#fff0f5", label: "\u85B0\u8863\u8349\u7C89" },
  { key: "misty-rose", hex: "#ffe4e1", label: "\u8537\u8587\u96FE" },
  { key: "blush", hex: "#ffc0cb", label: "\u80ED\u8102\u7C89" },
  { key: "salmon", hex: "#fa8072", label: "\u9C91\u9C7C\u7EA2" },
  { key: "dark-orchid", hex: "#9932cc", label: "\u6697\u7D2B\u5170" },
  { key: "orchid", hex: "#da70d6", label: "\u5170\u82B1\u7D2B" },
  { key: "plum", hex: "#8e4585", label: "\u6885\u5B50\u7EA2" },
  { key: "thistle", hex: "#d8bfd8", label: "\u84DF\u8349\u7D2B" },
  { key: "mauve", hex: "#e0b0ff", label: "\u6DE1\u7D2B\u7EA2" },
  { key: "steel-blue", hex: "#4682b4", label: "\u94A2\u84DD" },
  { key: "cadet-blue", hex: "#5f9ea0", label: "\u519B\u6821\u84DD" },
  { key: "aquamarine", hex: "#7fffd4", label: "\u6D77\u84DD\u5B9D\u77F3" },
  // ── 柔和淡彩 20 档 ──────────────────────────────
  { key: "baby-pink", hex: "#fce4ec", label: "\u5A74\u513F\u7C89" },
  { key: "pale-lavender", hex: "#ede7f6", label: "\u6DE1\u85B0\u8863" },
  { key: "pale-mint", hex: "#e8f5e9", label: "\u6DE1\u8584\u8377" },
  { key: "pale-sky", hex: "#e1f5fe", label: "\u6DE1\u5929\u84DD" },
  { key: "pale-lemon", hex: "#fff9c4", label: "\u6DE1\u67E0\u6AAC" },
  { key: "pale-peach", hex: "#fff3e0", label: "\u6DE1\u871C\u6843" },
  { key: "pale-blush", hex: "#fce4ec", label: "\u6DE1\u816E\u7EA2" },
  { key: "pale-lilac", hex: "#f3e5f5", label: "\u6DE1\u4E01\u9999" },
  { key: "pale-aqua", hex: "#e0f7fa", label: "\u6DE1\u6C34\u84DD" },
  { key: "pale-lime", hex: "#f1f8e9", label: "\u6DE1\u9178\u6A59" },
  { key: "pale-rose", hex: "#fce4ec", label: "\u6DE1\u73AB\u7470" },
  { key: "pale-salmon", hex: "#fff0eb", label: "\u6DE1\u9C91\u9C7C" },
  { key: "pale-coral", hex: "#ffe8e0", label: "\u6DE1\u73CA\u745A" },
  { key: "pale-gold", hex: "#fff8e1", label: "\u6DE1\u91D1" },
  { key: "pale-sage", hex: "#f1f8e9", label: "\u6DE1\u9F20\u5C3E\u8349" },
  { key: "pale-sky-blue", hex: "#e3f2fd", label: "\u6DE1\u5929\u9752" },
  { key: "pale-plum", hex: "#f3e5f5", label: "\u6DE1\u6885\u5B50" },
  { key: "pale-champagne", hex: "#fef9e7", label: "\u6DE1\u9999\u69DF" },
  { key: "pale-rosewood", hex: "#fbe9e7", label: "\u6DE1\u7EA2\u6728" },
  { key: "pale-seafoam", hex: "#e8f5e9", label: "\u6DE1\u6D77\u6CAB" },
  // ── 明亮霓虹 15 档 ──────────────────────────────
  { key: "neon-pink", hex: "#ff1493", label: "\u9713\u8679\u7C89" },
  { key: "neon-green", hex: "#39ff14", label: "\u9713\u8679\u7EFF" },
  { key: "neon-cyan", hex: "#00ffff", label: "\u9713\u8679\u9752" },
  { key: "neon-orange", hex: "#ff6600", label: "\u9713\u8679\u6A59" },
  { key: "neon-purple", hex: "#bf00ff", label: "\u9713\u8679\u7D2B" },
  { key: "neon-yellow", hex: "#ffff00", label: "\u9713\u8679\u9EC4" },
  { key: "neon-red", hex: "#ff003c", label: "\u9713\u8679\u7EA2" },
  { key: "neon-blue", hex: "#0066ff", label: "\u9713\u8679\u84DD" },
  { key: "neon-magenta", hex: "#ff00ff", label: "\u9713\u8679\u6D0B\u7EA2" },
  { key: "neon-lime", hex: "#ccff00", label: "\u9713\u8679\u9178\u6A59" },
  { key: "neon-turquoise", hex: "#00ffcc", label: "\u9713\u8679\u677E\u77F3" },
  { key: "neon-salmon", hex: "#ff8c69", label: "\u9713\u8679\u9C91\u9C7C" },
  { key: "neon-gold", hex: "#ffd700", label: "\u9713\u8679\u91D1" },
  { key: "neon-teal", hex: "#00ff9f", label: "\u9713\u8679\u9752\u7EFF" },
  { key: "neon-indigo", hex: "#4b0082", label: "\u9713\u8679\u975B\u84DD" },
  // ── 深色大地 15 档 ──────────────────────────────
  { key: "deep-brown", hex: "#3e2723", label: "\u6DF1\u68D5" },
  { key: "deep-tan", hex: "#5d4037", label: "\u6DF1\u8910" },
  { key: "deep-umber", hex: "#4e342e", label: "\u6DF1\u8D6D" },
  { key: "deep-copper", hex: "#6d4c41", label: "\u6DF1\u94DC" },
  { key: "deep-burgundy", hex: "#4a0e0e", label: "\u6DF1\u9152\u7EA2" },
  { key: "deep-maroon", hex: "#4a148c", label: "\u6DF1\u6817\u8272" },
  { key: "deep-olive", hex: "#33691e", label: "\u6DF1\u6A44\u6984" },
  { key: "deep-teal", hex: "#004d40", label: "\u6DF1\u9752\u7EFF" },
  { key: "deep-navy", hex: "#0a1929", label: "\u6DF1\u6D77\u519B" },
  { key: "deep-charcoal", hex: "#1a1a1a", label: "\u6DF1\u70AD" },
  { key: "deep-slate", hex: "#263238", label: "\u6DF1\u77F3\u677F" },
  { key: "deep-plum", hex: "#2d1b3e", label: "\u6DF1\u6885\u5B50" },
  { key: "deep-rust", hex: "#4a2c17", label: "\u6DF1\u94C1\u9508" },
  { key: "deep-sienna", hex: "#3b1f0b", label: "\u6DF1\u8D6D\u77F3" },
  { key: "deep-espresso", hex: "#1b0f0a", label: "\u6DF1\u5496\u5561" },
  // ── 暖色陶土 10 档 ──────────────────────────────
  { key: "terracotta", hex: "#c75b39", label: "\u9676\u571F\u7EA2" },
  { key: "burnt-sienna", hex: "#e97451", label: "\u7126\u8D6D" },
  { key: "raw-sienna", hex: "#c19a6b", label: "\u751F\u8D6D" },
  { key: "sandy-brown", hex: "#f4a460", label: "\u6C99\u68D5" },
  { key: "peru", hex: "#cd853f", label: "\u79D8\u9C81\u68D5" },
  { key: "chocolate-deep", hex: "#4e2f1c", label: "\u6DF1\u5DE7\u514B\u529B" },
  { key: "cocoa", hex: "#d2691e", label: "\u53EF\u53EF\u68D5" },
  { key: "chestnut", hex: "#8b4513", label: "\u6817\u8272" },
  { key: "auburn", hex: "#6b3a2a", label: "\u7EA2\u68D5" },
  { key: "russet", hex: "#80461b", label: "\u6817\u8910" },
  // ── 冷色石板 10 档 ──────────────────────────────
  { key: "blue-slate", hex: "#607d8b", label: "\u84DD\u77F3\u677F" },
  { key: "steel", hex: "#455a64", label: "\u94A2\u7070" },
  { key: "graphite", hex: "#37474f", label: "\u77F3\u58A8" },
  { key: "asphalt", hex: "#263238", label: "\u67CF\u6CB9" },
  { key: "slate-cyan", hex: "#546e7a", label: "\u77F3\u677F\u9752" },
  { key: "slateblue2", hex: "#37474f", label: "\u77F3\u677F\u84DD2" },
  { key: "slate-green", hex: "#455a64", label: "\u77F3\u677F\u7EFF" },
  { key: "slate-gray", hex: "#607d8b", label: "\u77F3\u677F\u7070" },
  { key: "blue-gray", hex: "#78909c", label: "\u84DD\u7070" },
  { key: "warm-slate", hex: "#546e7a", label: "\u6696\u77F3\u677F" },
  // ── 浆果/酒红 10 档 ─────────────────────────────
  { key: "wine", hex: "#722f37", label: "\u9152\u7EA2" },
  { key: "grape", hex: "#6c3483", label: "\u8461\u8404\u7D2B" },
  { key: "plum-deep", hex: "#4a0e4e", label: "\u6DF1\u6885\u5B50" },
  { key: "mulberry", hex: "#6b0f4a", label: "\u6851\u845A" },
  { key: "blackberry", hex: "#1a0a2e", label: "\u9ED1\u8393" },
  { key: "elderberry", hex: "#3d1c5e", label: "\u63A5\u9AA8\u6728" },
  { key: "acai", hex: "#4a1c5c", label: "\u963F\u8428\u4F0A" },
  { key: "cranberry", hex: "#8b0a2e", label: "\u8513\u8D8A\u8393" },
  { key: "raspberry", hex: "#a0245a", label: "\u8986\u76C6\u5B50" },
  { key: "blackcurrant", hex: "#2d1b4e", label: "\u9ED1\u918B\u6817" },
  // ── 深林绿 10 档 ────────────────────────────────
  { key: "forest-deep", hex: "#1b4332", label: "\u6DF1\u6797\u7EFF" },
  { key: "pine-deep", hex: "#1b3a2d", label: "\u6DF1\u677E\u7EFF" },
  { key: "moss", hex: "#4a7c59", label: "\u82D4\u85D3\u7EFF" },
  { key: "fern", hex: "#3d5a3e", label: "\u8568\u7EFF" },
  { key: "jungle", hex: "#0a3d0a", label: "\u4E1B\u6797\u7EFF" },
  { key: "palm", hex: "#1e5631", label: "\u68D5\u6988\u7EFF" },
  { key: "willow", hex: "#3a6b35", label: "\u67F3\u7EFF" },
  { key: "holly", hex: "#1a3c1a", label: "\u51AC\u9752\u7EFF" },
  { key: "ivy", hex: "#2d5a27", label: "\u5E38\u6625\u85E4" },
  { key: "cedar", hex: "#3e2723", label: "\u96EA\u677E\u7EFF" },
  // ── 天空/青色 15 档 ──────────────────────────────
  { key: "sky-light", hex: "#87ceeb", label: "\u6D45\u5929\u84DD" },
  { key: "sky-mid", hex: "#5dade2", label: "\u4E2D\u5929\u7A7A" },
  { key: "sky-deep", hex: "#2e86c1", label: "\u6DF1\u5929\u7A7A" },
  { key: "cyan-bright", hex: "#00e5ff", label: "\u4EAE\u9752" },
  { key: "cyan-deep2", hex: "#006064", label: "\u6DF1\u9752" },
  { key: "aqua", hex: "#00ced1", label: "\u9752\u7EFF" },
  { key: "turquoise-light", hex: "#48d1cc", label: "\u6D45\u677E\u77F3" },
  { key: "teal-light", hex: "#26c6da", label: "\u6D45\u9752\u7EFF" },
  { key: "cerulean-light", hex: "#0288d1", label: "\u6D45\u851A\u84DD" },
  { key: "sapphire", hex: "#0f52ba", label: "\u84DD\u5B9D\u77F3" },
  { key: "dodger", hex: "#1e90ff", label: "\u9053\u5947\u84DD" },
  { key: "cornflower-deep", hex: "#4169e1", label: "\u6DF1\u77E2\u8F66\u83CA" },
  { key: "medium-blue", hex: "#0000cd", label: "\u4E2D\u84DD" },
  { key: "royal-light", hex: "#4361ee", label: "\u6D45\u7687\u5BB6\u84DD" },
  { key: "indigo-light", hex: "#5c6bc0", label: "\u6D45\u975B\u84DD" },
  // ── 珊瑚/蜜桃 10 档 ─────────────────────────────
  { key: "coral-light", hex: "#ff7f50", label: "\u6D45\u73CA\u745A" },
  { key: "coral-deep", hex: "#ff4757", label: "\u6DF1\u73CA\u745A" },
  { key: "salmon-light", hex: "#fa8072", label: "\u6D45\u9C91\u9C7C" },
  { key: "apricot", hex: "#fbceb1", label: "\u674F\u8272" },
  { key: "melon", hex: "#fdcb6e", label: "\u751C\u74DC" },
  { key: "tangerine", hex: "#ff9f43", label: "\u6A58\u5B50" },
  { key: "persimmon", hex: "#e67e22", label: "\u67FF\u5B50" },
  { key: "papaya", hex: "#ff6348", label: "\u6728\u74DC" },
  { key: "guava", hex: "#e74c3c", label: "\u756A\u77F3\u69B4\u7EA2" },
  { key: "watermelon", hex: "#fd79a8", label: "\u897F\u74DC\u7EA2" },
  // ── 奶油/象牙 10 档 ─────────────────────────────
  { key: "cream", hex: "#fffdd0", label: "\u5976\u6CB9" },
  { key: "ivory-light", hex: "#fffff0", label: "\u6D45\u8C61\u7259" },
  { key: "beige", hex: "#f5f5dc", label: "\u7C73\u8272" },
  { key: "linen", hex: "#faf0e6", label: "\u4E9A\u9EBB" },
  { key: "antique", hex: "#faebd7", label: "\u53E4\u8463\u767D" },
  { key: "navajo", hex: "#ffdead", label: "\u7EB3\u74E6\u970D\u767D" },
  { key: "blanched", hex: "#ffebcd", label: "\u6F02\u767D" },
  { key: "wheat", hex: "#f5deb3", label: "\u5C0F\u9EA6" },
  { key: "cornsilk", hex: "#fff8dc", label: "\u7389\u7C73\u4E1D" },
  { key: "lemon-chiffon", hex: "#fffacd", label: "\u67E0\u6AAC\u7EF8" },
  // ── 薰衣草/紫罗兰 15 档 ────────────────────────
  { key: "lavender-light", hex: "#b8a9c9", label: "\u6D45\u85B0\u8863" },
  { key: "lavender-deep", hex: "#9b59b6", label: "\u6DF1\u85B0\u8863" },
  { key: "orchid-light", hex: "#da70d6", label: "\u6D45\u5170\u82B1" },
  { key: "orchid-deep", hex: "#9932cc", label: "\u6DF1\u5170\u82B1" },
  { key: "violet-light", hex: "#8a2be2", label: "\u6D45\u7D2B\u7F57\u5170" },
  { key: "violet-deep", hex: "#4b0082", label: "\u6DF1\u7D2B\u7F57\u5170" },
  { key: "iris", hex: "#5b2c6f", label: "\u9E22\u5C3E\u7D2B" },
  { key: "wisteria-deep", hex: "#6c3483", label: "\u6DF1\u7D2B\u85E4" },
  { key: "amethyst", hex: "#9966cc", label: "\u7D2B\u6C34\u6676" },
  { key: "grape-light", hex: "#c39bd3", label: "\u6D45\u8461\u8404" },
  { key: "lavender-blush2", hex: "#f8e8ff", label: "\u85B0\u8863\u8349\u988A" },
  { key: "mauve-light", hex: "#e8d0f0", label: "\u6D45\u6DE1\u7D2B" },
  { key: "thistle-light", hex: "#d8bfd8", label: "\u6D45\u84DF\u8349" },
  { key: "plum-light", hex: "#d8b0d0", label: "\u6D45\u6885\u5B50" },
  { key: "magenta-light", hex: "#f0a0c0", label: "\u6D45\u6D0B\u7EA2" },
  // ── 薄荷/海沫 10 档 ─────────────────────────────
  { key: "mint-light", hex: "#b2f5ea", label: "\u6D45\u8584\u8377" },
  { key: "mint-dark", hex: "#0d9488", label: "\u6DF1\u8584\u8377" },
  { key: "seafoam-light", hex: "#a7f3d0", label: "\u6D45\u6D77\u6CAB" },
  { key: "tea-green", hex: "#d0f0c0", label: "\u8336\u7EFF" },
  { key: "pistachio", hex: "#93c572", label: "\u5F00\u5FC3\u679C" },
  { key: "kiwi", hex: "#8bc34a", label: "\u7315\u7334\u6843\u7EFF" },
  { key: "honeydew", hex: "#f0fff0", label: "\u871C\u74DC\u7EFF" },
  { key: "light-green", hex: "#90ee90", label: "\u6D45\u7EFF" },
  { key: "pale-green", hex: "#98fb98", label: "\u82CD\u767D\u7EFF" },
  { key: "spring-green", hex: "#00ff7f", label: "\u6625\u7EFF" },
  // ── 金色/琥珀 10 档 ─────────────────────────────
  { key: "gold-light", hex: "#ffd700", label: "\u6D45\u91D1" },
  { key: "gold-deep", hex: "#b8860b", label: "\u6DF1\u91D1" },
  { key: "amber-light2", hex: "#ffbf00", label: "\u6D45\u7425\u73C0" },
  { key: "amber-deep", hex: "#ff8c00", label: "\u6DF1\u7425\u73C0" },
  { key: "honey", hex: "#ffd700", label: "\u8702\u871C\u91D1" },
  { key: "saffron", hex: "#f4a460", label: "\u85CF\u7EA2\u82B1" },
  { key: "mustard-light", hex: "#ffdb58", label: "\u6D45\u82A5\u672B" },
  { key: "topaz", hex: "#ffc87c", label: "\u9EC4\u7389" },
  { key: "citrine", hex: "#e4d00a", label: "\u9EC4\u6676" },
  // ── 玫瑰/粉色 10 档 ─────────────────────────────
  { key: "rose-light", hex: "#ffb6c1", label: "\u6D45\u73AB\u7470" },
  { key: "rose-deep", hex: "#c2185b", label: "\u6DF1\u73AB\u7470" },
  { key: "pink-light", hex: "#ffc0cb", label: "\u6D45\u7C89\u7EA2" },
  { key: "pink-deep", hex: "#c71585", label: "\u6DF1\u7C89\u7EA2" },
  { key: "fuchsia", hex: "#ff00ff", label: "\u54C1\u7EA2" },
  { key: "hot-pink", hex: "#ff69b4", label: "\u70ED\u7C89" },
  { key: "deep-pink", hex: "#ff1493", label: "\u6DF1\u7C89" },
  { key: "blush-light", hex: "#ffe4e1", label: "\u6D45\u816E\u7EA2" },
  { key: "salmon-light2", hex: "#fa8072", label: "\u6D45\u9C91\u9C7C" },
  { key: "coral-light2", hex: "#ff7f50", label: "\u6D45\u73CA\u745A" },
  // ── 深红/猩红 10 档 ─────────────────────────────
  { key: "crimson-light", hex: "#dc143c", label: "\u6D45\u7329\u7EA2" },
  { key: "scarlet", hex: "#ff2400", label: "\u7329\u7EA2" },
  { key: "cherry", hex: "#de3163", label: "\u6A31\u6843\u7EA2" },
  { key: "ruby", hex: "#9b111e", label: "\u7EA2\u5B9D\u77F3" },
  { key: "garnet", hex: "#733635", label: "\u77F3\u69B4\u77F3" },
  { key: "cardinal", hex: "#c41e3a", label: "\u67A2\u673A\u7EA2" },
  { key: "vermillion", hex: "#e34234", label: "\u6731\u7EA2" },
  { key: "cinnabar", hex: "#e34234", label: "\u6731\u7802" },
  { key: "tomato-deep", hex: "#ff6347", label: "\u6DF1\u756A\u8304" },
  { key: "red-orange", hex: "#ff4500", label: "\u7EA2\u6A59" },
  // ── 橄榄/深绿 10 档 ─────────────────────────────
  { key: "olive-dark", hex: "#556b2f", label: "\u6DF1\u6A44\u6984" },
  { key: "olive-drab", hex: "#6b8e23", label: "\u6A44\u6984\u8910" },
  { key: "forest-green", hex: "#228b22", label: "\u68EE\u6797\u7EFF" },
  { key: "hunter-green", hex: "#355e3b", label: "\u730E\u4EBA\u7EFF" },
  { key: "emerald-dark", hex: "#046307", label: "\u6DF1\u7FE1\u7FE0" },
  { key: "jade", hex: "#00a86b", label: "\u7FE1\u7FE0" },
  { key: "teal-dark2", hex: "#004d40", label: "\u6DF1\u9752\u7EFF" },
  { key: "cyan-dark", hex: "#008b8b", label: "\u6DF1\u9752" },
  { key: "sea-green-deep", hex: "#2e8b57", label: "\u6DF1\u6D77\u7EFF" },
  { key: "medium-sea", hex: "#3cb371", label: "\u4E2D\u6D77\u7EFF" },
  // ── 深海军/钴蓝 10 档 ───────────────────────────
  { key: "navy-deep", hex: "#000080", label: "\u6DF1\u6D77\u519B" },
  { key: "midnight-blue", hex: "#191970", label: "\u5348\u591C\u84DD" },
  { key: "sapphire-deep", hex: "#0f2b5b", label: "\u6DF1\u84DD\u5B9D" },
  { key: "indigo-deep2", hex: "#2e0854", label: "\u6DF1\u975B\u84DD" },
  { key: "royal-blue-deep", hex: "#1a237e", label: "\u6DF1\u7687\u5BB6\u84DD" },
  { key: "cobalt-deep", hex: "#0047ab", label: "\u6DF1\u94B4\u84DD" },
  { key: "steel-blue-deep", hex: "#4682b4", label: "\u6DF1\u94A2\u84DD" },
  { key: "slate-blue-deep", hex: "#483d8b", label: "\u6DF1\u77F3\u677F\u84DD" },
  { key: "dark-slate", hex: "#483d8b", label: "\u6DF1\u77F3\u677F" },
  { key: "deep-indigo", hex: "#1a1a6e", label: "\u6DF1\u975B\u84DD" },
  // ── 钢铁/工业 10 档 ─────────────────────────────
  { key: "iron", hex: "#696969", label: "\u94C1\u7070" },
  { key: "titanium", hex: "#545454", label: "\u949B\u7070" },
  { key: "chrome", hex: "#a9a9a9", label: "\u94EC\u7070" },
  { key: "brushed", hex: "#8a8a8a", label: "\u62C9\u4E1D" },
  { key: "gunmetal", hex: "#2c3539", label: "\u67AA\u91D1\u5C5E" },
  { key: "obsidian", hex: "#1c1c1c", label: "\u9ED1\u66DC\u77F3" },
  { key: "onyx", hex: "#353839", label: "\u9ED1\u739B\u7459" },
  { key: "granite", hex: "#676767", label: "\u82B1\u5C97\u5CA9" },
  { key: "concrete", hex: "#9ca3af", label: "\u6DF7\u51DD\u571F" },
  { key: "stone", hex: "#b0b0b0", label: "\u77F3\u7070" },
  // ── 暖灰/棕灰 10 档 ─────────────────────────────
  { key: "taupe-light", hex: "#8b7d6b", label: "\u6D45\u8910\u7070" },
  { key: "taupe-deep", hex: "#483c32", label: "\u6DF1\u8910\u7070" },
  { key: "warm-gray-light", hex: "#a09a94", label: "\u6D45\u6696\u7070" },
  { key: "warm-gray-deep", hex: "#5c534a", label: "\u6DF1\u6696\u7070" },
  { key: "beige-dark", hex: "#d2b48c", label: "\u6DF1\u7C73\u8272" },
  { key: "sand-light", hex: "#c2b280", label: "\u6D45\u6C99\u8272" },
  { key: "sand-deep", hex: "#8b7355", label: "\u6DF1\u6C99\u8272" },
  { key: "khaki-dark", hex: "#8b7d6b", label: "\u6DF1\u5361\u5176" },
  { key: "espresso-light", hex: "#6f4e37", label: "\u6D45\u5496\u5561" },
  { key: "mocha", hex: "#6f4e37", label: "\u6469\u5361" },
  // ── 亮黄/柠檬 10 档 ─────────────────────────────
  { key: "lemon", hex: "#fff44f", label: "\u67E0\u6AAC\u9EC4" },
  { key: "golden-yellow", hex: "#ffd700", label: "\u91D1\u9EC4" },
  { key: "sunflower", hex: "#ffda03", label: "\u5411\u65E5\u8475" },
  { key: "canary", hex: "#ffef00", label: "\u91D1\u4E1D\u96C0" },
  { key: "banana", hex: "#ffe135", label: "\u9999\u8549\u9EC4" },
  { key: "maize", hex: "#fbce01", label: "\u7389\u7C73\u9EC4" },
  { key: "marigold-light", hex: "#ffc300", label: "\u6D45\u91D1\u76CF" },
  { key: "yellow-green", hex: "#9acd32", label: "\u9EC4\u7EFF" },
  { key: "chartreuse", hex: "#7fff00", label: "\u9EC4\u7EFF\u8272" },
  // ── 橙/铜 10 档 ─────────────────────────────────
  { key: "copper", hex: "#b87333", label: "\u94DC\u8272" },
  { key: "bronze", hex: "#cd7f32", label: "\u9752\u94DC" },
  { key: "brass", hex: "#b5a642", label: "\u9EC4\u94DC" },
  { key: "rust-light", hex: "#b7410e", label: "\u6D45\u94C1\u9508" },
  { key: "rust-mid", hex: "#8b4513", label: "\u4E2D\u94C1\u9508" },
  { key: "cinnamon", hex: "#d2691e", label: "\u8089\u6842" },
  { key: "caramel", hex: "#af6f47", label: "\u7126\u7CD6" },
  { key: "burnt-orange", hex: "#cc5500", label: "\u7126\u6A59" },
  { key: "amber-orange", hex: "#ff8c00", label: "\u7425\u73C0\u6A59" },
  { key: "tangerine-deep", hex: "#ff8c42", label: "\u6DF1\u6A58\u5B50" },
  // ── 青/蓝绿 10 档 ───────────────────────────────
  { key: "teal-aqua", hex: "#008080", label: "\u9752\u7EFF" },
  { key: "aqua-deep", hex: "#008b8b", label: "\u6DF1\u9752\u7EFF" },
  { key: "turquoise-deep", hex: "#40e0d0", label: "\u6DF1\u677E\u77F3" },
  { key: "cyan-deep3", hex: "#008b8b", label: "\u6DF1\u9752" },
  { key: "seafoam-deep", hex: "#2e8b8b", label: "\u6DF1\u6D77\u6CAB" },
  { key: "mint-deep", hex: "#00695c", label: "\u6DF1\u8584\u8377" },
  { key: "jade-deep", hex: "#00695c", label: "\u6DF1\u7FE1\u7FE0" },
  { key: "cyan-dark2", hex: "#006064", label: "\u6DF1\u9752" },
  { key: "teal-dark3", hex: "#004d40", label: "\u6DF1\u9752\u7EFF" },
  { key: "aqua-light", hex: "#e0f7fa", label: "\u6D45\u9752\u7EFF" },
  // ── 梅子/紫 10 档 ───────────────────────────────
  { key: "plum-deep2", hex: "#4a0e4e", label: "\u6DF1\u6885\u5B50" },
  { key: "violet-deep2", hex: "#4b0082", label: "\u6DF1\u7D2B\u7F57\u5170" },
  { key: "indigo-deep3", hex: "#2e0854", label: "\u6DF1\u975B\u84DD" },
  { key: "purple-deep", hex: "#4a0e4e", label: "\u6DF1\u7D2B" },
  { key: "magenta-deep", hex: "#8b008b", label: "\u6DF1\u6D0B\u7EA2" },
  { key: "rosewood", hex: "#65000b", label: "\u7EA2\u6728" },
  { key: "wine-deep", hex: "#5c0a1a", label: "\u6DF1\u9152\u7EA2" },
  { key: "berry-deep", hex: "#6b0f4a", label: "\u6DF1\u6D46\u679C" },
  { key: "orchid-deep2", hex: "#6a0dad", label: "\u6DF1\u5170\u82B1" },
  { key: "lavender-deep2", hex: "#7b2d8e", label: "\u6DF1\u85B0\u8863" },
  // ── 珊瑚/桃 10 档 ───────────────────────────────
  { key: "coral-peach", hex: "#ff8a65", label: "\u6D45\u73CA\u745A\u6843" },
  { key: "salmon-deep", hex: "#e85d4a", label: "\u6DF1\u9C91\u9C7C" },
  { key: "peach-deep", hex: "#ff9a76", label: "\u6DF1\u871C\u6843" },
  { key: "apricot-deep", hex: "#e8a050", label: "\u6DF1\u674F\u8272" },
  { key: "tangerine-deep2", hex: "#e87c3f", label: "\u6DF1\u6A58\u5B50" },
  { key: "persimmon-deep", hex: "#c0392b", label: "\u6DF1\u67FF\u5B50" },
  { key: "papaya-deep", hex: "#e67e22", label: "\u6DF1\u6728\u74DC" },
  { key: "guava-deep", hex: "#c0392b", label: "\u6DF1\u756A\u77F3\u69B4" },
  { key: "watermelon-deep", hex: "#e74c3c", label: "\u6DF1\u897F\u74DC\u7EA2" },
  { key: "cranberry-deep", hex: "#8b0a2e", label: "\u6DF1\u8513\u8D8A\u8393" },
  // ── 棕褐色调 10 档 ─────────────────────────────
  { key: "brown", hex: "#a52a2a", label: "\u68D5\u8272" },
  { key: "saddle", hex: "#8b4513", label: "\u9A6C\u978D\u68D5" },
  { key: "sienna", hex: "#a0522d", label: "\u8D6D\u77F3" },
  { key: "chocolate-brown", hex: "#d2691e", label: "\u5DE7\u514B\u529B\u68D5" },
  { key: "peru-brown", hex: "#cd853f", label: "\u79D8\u9C81\u68D5" },
  { key: "burlywood", hex: "#deb887", label: "\u6D45\u68D5" },
  { key: "tan", hex: "#d2b48c", label: "\u68D5\u8910" },
  { key: "roan", hex: "#8d6e63", label: "\u9E7F\u68D5" },
  { key: "coffe", hex: "#6f4e37", label: "\u5496\u5561\u68D5" },
  { key: "espresso", hex: "#4a2c17", label: "\u6D53\u7F29\u68D5" },
  // ── 橄榄/深绿 10 档 ─────────────────────────────
  { key: "olive-drab2", hex: "#6b8e23", label: "\u6A44\u6984\u8910" },
  { key: "forest-green2", hex: "#228b22", label: "\u68EE\u6797\u7EFF" },
  { key: "hunter-green2", hex: "#355e3b", label: "\u730E\u4EBA\u7EFF" },
  { key: "emerald-dark2", hex: "#046307", label: "\u6DF1\u7FE1\u7FE0" },
  { key: "jade2", hex: "#00a86b", label: "\u7FE1\u7FE0" },
  { key: "teal-dark4", hex: "#004d40", label: "\u6DF1\u9752\u7EFF" },
  { key: "cyan-dark3", hex: "#008b8b", label: "\u6DF1\u9752" },
  { key: "sea-green-deep2", hex: "#2e8b57", label: "\u6DF1\u6D77\u7EFF" },
  { key: "medium-sea2", hex: "#3cb371", label: "\u4E2D\u6D77\u7EFF" },
  { key: "lime-green", hex: "#32cd32", label: "\u77F3\u7070\u7EFF" },
  // ── 深海军/钴蓝 10 档 ───────────────────────────
  { key: "navy-deep2", hex: "#000080", label: "\u6DF1\u6D77\u519B" },
  { key: "midnight-blue2", hex: "#191970", label: "\u5348\u591C\u84DD" },
  { key: "sapphire-deep2", hex: "#0f2b5b", label: "\u6DF1\u84DD\u5B9D" },
  { key: "indigo-deep4", hex: "#2e0854", label: "\u6DF1\u975B\u84DD" },
  { key: "royal-blue-deep2", hex: "#1a237e", label: "\u6DF1\u7687\u5BB6\u84DD" },
  { key: "cobalt-deep2", hex: "#0047ab", label: "\u6DF1\u94B4\u84DD" },
  { key: "steel-blue-deep2", hex: "#4682b4", label: "\u6DF1\u94A2\u84DD" },
  { key: "slate-blue-deep2", hex: "#483d8b", label: "\u6DF1\u77F3\u677F\u84DD" },
  { key: "dark-slate2", hex: "#483d8b", label: "\u6DF1\u77F3\u677F" },
  { key: "deep-indigo2", hex: "#1a1a6e", label: "\u6DF1\u975B\u84DD" },
  // ── 钢铁/工业 10 档 ─────────────────────────────
  { key: "iron2", hex: "#696969", label: "\u94C1\u7070" },
  { key: "titanium2", hex: "#545454", label: "\u949B\u7070" },
  { key: "chrome2", hex: "#a9a9a9", label: "\u94EC\u7070" },
  { key: "brushed2", hex: "#8a8a8a", label: "\u62C9\u4E1D" },
  { key: "gunmetal2", hex: "#2c3539", label: "\u67AA\u91D1\u5C5E" },
  { key: "obsidian2", hex: "#1c1c1c", label: "\u9ED1\u66DC\u77F3" },
  { key: "onyx2", hex: "#353839", label: "\u9ED1\u739B\u7459" },
  { key: "granite2", hex: "#676767", label: "\u82B1\u5C97\u5CA9" },
  { key: "concrete2", hex: "#9ca3af", label: "\u6DF7\u51DD\u571F" },
  { key: "stone2", hex: "#b0b0b0", label: "\u77F3\u7070" },
  // ── 暖灰/棕灰 10 档 ─────────────────────────────
  { key: "taupe-light2", hex: "#8b7d6b", label: "\u6D45\u8910\u7070" },
  { key: "taupe-deep2", hex: "#483c32", label: "\u6DF1\u8910\u7070" },
  { key: "warm-gray-light2", hex: "#a09a94", label: "\u6D45\u6696\u7070" },
  { key: "warm-gray-deep2", hex: "#5c534a", label: "\u6DF1\u6696\u7070" },
  { key: "beige-dark2", hex: "#d2b48c", label: "\u6DF1\u7C73\u8272" },
  { key: "sand-light2", hex: "#c2b280", label: "\u6D45\u6C99\u8272" },
  { key: "sand-deep2", hex: "#8b7355", label: "\u6DF1\u6C99\u8272" },
  { key: "khaki-dark2", hex: "#8b7d6b", label: "\u6DF1\u5361\u5176" },
  { key: "espresso-light2", hex: "#6f4e37", label: "\u6D45\u5496\u5561" },
  { key: "mocha2", hex: "#6f4e37", label: "\u6469\u5361" },
  // ── 亮黄/柠檬 10 档 ─────────────────────────────
  { key: "lemon2", hex: "#fff44f", label: "\u67E0\u6AAC\u9EC4" },
  { key: "golden-yellow2", hex: "#ffd700", label: "\u91D1\u9EC4" },
  { key: "canary2", hex: "#ffef00", label: "\u91D1\u4E1D\u96C0" },
  { key: "banana2", hex: "#ffe135", label: "\u9999\u8549\u9EC4" },
  { key: "maize2", hex: "#fbce01", label: "\u7389\u7C73\u9EC4" },
  { key: "amber-light3", hex: "#ffc107", label: "\u6D45\u7425\u73C0" },
  { key: "marigold-light2", hex: "#ffc300", label: "\u6D45\u91D1\u76CF" },
  { key: "yellow-green2", hex: "#9acd32", label: "\u9EC4\u7EFF" },
  { key: "chartreuse2", hex: "#7fff00", label: "\u9EC4\u7EFF\u8272" },
  // ── 橙/铜 10 档 ─────────────────────────────────
  { key: "rust-light2", hex: "#b7410e", label: "\u6D45\u94C1\u9508" },
  { key: "rust-mid2", hex: "#8b4513", label: "\u4E2D\u94C1\u9508" },
  { key: "cinnamon2", hex: "#d2691e", label: "\u8089\u6842" },
  { key: "burnt-orange2", hex: "#cc5500", label: "\u7126\u6A59" },
  { key: "amber-orange2", hex: "#ff8c00", label: "\u7425\u73C0\u6A59" },
  { key: "tangerine-deep3", hex: "#ff8c42", label: "\u6DF1\u6A58\u5B50" },
  // ── 青/蓝绿 10 档 ───────────────────────────────
  { key: "teal-aqua2", hex: "#008080", label: "\u9752\u7EFF" },
  { key: "aqua-deep2", hex: "#008b8b", label: "\u6DF1\u9752\u7EFF" },
  { key: "turquoise-deep2", hex: "#40e0d0", label: "\u6DF1\u677E\u77F3" },
  { key: "cyan-deep4", hex: "#008b8b", label: "\u6DF1\u9752" },
  { key: "seafoam-deep2", hex: "#2e8b8b", label: "\u6DF1\u6D77\u6CAB" },
  { key: "mint-deep2", hex: "#00695c", label: "\u6DF1\u8584\u8377" },
  { key: "jade-deep2", hex: "#00695c", label: "\u6DF1\u7FE1\u7FE0" },
  { key: "cyan-dark4", hex: "#006064", label: "\u6DF1\u9752" },
  { key: "teal-dark5", hex: "#004d40", label: "\u6DF1\u9752\u7EFF" },
  { key: "aqua-light2", hex: "#e0f7fa", label: "\u6D45\u9752\u7EFF" },
  // ── 梅子/紫 10 档 ───────────────────────────────
  { key: "plum-deep3", hex: "#4a0e4e", label: "\u6DF1\u6885\u5B50" },
  { key: "violet-deep3", hex: "#4b0082", label: "\u6DF1\u7D2B\u7F57\u5170" },
  { key: "indigo-deep5", hex: "#2e0854", label: "\u6DF1\u975B\u84DD" },
  { key: "purple-deep2", hex: "#4a0e4e", label: "\u6DF1\u7D2B" },
  { key: "magenta-deep2", hex: "#8b008b", label: "\u6DF1\u6D0B\u7EA2" },
  { key: "rosewood2", hex: "#65000b", label: "\u7EA2\u6728" },
  { key: "wine-deep2", hex: "#5c0a1a", label: "\u6DF1\u9152\u7EA2" },
  { key: "berry-deep2", hex: "#6b0f4a", label: "\u6DF1\u6D46\u679C" },
  { key: "orchid-deep3", hex: "#6a0dad", label: "\u6DF1\u5170\u82B1" },
  { key: "lavender-deep3", hex: "#7b2d8e", label: "\u6DF1\u85B0\u8863" },
  // ── 珊瑚/桃 10 档 ───────────────────────────────
  { key: "coral-light3", hex: "#ff8a65", label: "\u6D45\u73CA\u745A" },
  { key: "salmon-deep2", hex: "#e85d4a", label: "\u6DF1\u9C91\u9C7C" },
  { key: "peach-deep2", hex: "#ff9a76", label: "\u6DF1\u871C\u6843" },
  { key: "apricot-deep2", hex: "#e8a050", label: "\u6DF1\u674F\u8272" },
  { key: "tangerine-deep4", hex: "#e87c3f", label: "\u6DF1\u6A58\u5B50" },
  { key: "persimmon-deep2", hex: "#c0392b", label: "\u6DF1\u67FF\u5B50" },
  { key: "papaya-deep2", hex: "#e67e22", label: "\u6DF1\u6728\u74DC" },
  { key: "guava-deep2", hex: "#c0392b", label: "\u6DF1\u756A\u77F3\u69B4" },
  { key: "watermelon-deep2", hex: "#e74c3c", label: "\u6DF1\u897F\u74DC\u7EA2" },
  { key: "cranberry-deep2", hex: "#8b0a2e", label: "\u6DF1\u8513\u8D8A\u8393" },
  // ── 大地/沙 10 档 ───────────────────────────────
  { key: "sandstone", hex: "#c2b280", label: "\u7802\u5CA9" },
  { key: "clay", hex: "#b5651d", label: "\u9ECF\u571F" },
  { key: "ochre", hex: "#cc7722", label: "\u8D6D\u77F3" },
  { key: "umber2", hex: "#483c32", label: "\u8D6D\u571F" },
  { key: "raw-umber", hex: "#826644", label: "\u751F\u8D6D\u571F" },
  { key: "desert", hex: "#c19a6b", label: "\u6C99\u6F20" },
  { key: "dune", hex: "#c2b280", label: "\u6C99\u4E18" },
  { key: "driftwood", hex: "#8b7d6b", label: "\u6F02\u6D41\u6728" },
  { key: "weathered", hex: "#a09a94", label: "\u98CE\u5316" },
  { key: "dust", hex: "#b0a090", label: "\u5C18\u571F" },
  // ── 灰调 10 档 ──────────────────────────────────
  { key: "warm-gray2", hex: "#969696", label: "\u6696\u7070" },
  { key: "cool-gray2", hex: "#7a7a7a", label: "\u51B7\u7070" },
  { key: "slate-gray2", hex: "#708090", label: "\u77F3\u677F\u7070" },
  { key: "charcoal2", hex: "#36454f", label: "\u70AD\u7070" },
  { key: "ash", hex: "#b2beb5", label: "\u7070\u70EC" },
  { key: "fog", hex: "#c8c8c8", label: "\u96FE\u7070" },
  { key: "smoke2", hex: "#5a5a5a", label: "\u70DF\u7070" },
  { key: "mist", hex: "#d3d3d3", label: "\u8584\u96FE" },
  { key: "cloud", hex: "#e8e8e8", label: "\u4E91\u767D" },
  { key: "pearl", hex: "#f0e6e6", label: "\u73CD\u73E0" },
  // ── 粉彩 10 档 ──────────────────────────────────
  { key: "baby-blue", hex: "#89cff0", label: "\u5A74\u513F\u84DD" },
  { key: "baby-green", hex: "#8fbc8f", label: "\u5A74\u513F\u7EFF" },
  { key: "baby-yellow", hex: "#fffacd", label: "\u5A74\u513F\u9EC4" },
  { key: "baby-purple", hex: "#d8bfd8", label: "\u5A74\u513F\u7D2B" },
  { key: "pastel-pink", hex: "#ffd1dc", label: "\u7C89\u5F69\u7C89" },
  { key: "pastel-blue", hex: "#b0e0e6", label: "\u7C89\u5F69\u84DD" },
  { key: "pastel-green", hex: "#98fb98", label: "\u7C89\u5F69\u7EFF" },
  { key: "pastel-yellow", hex: "#ffffcc", label: "\u7C89\u5F69\u9EC4" },
  { key: "pastel-lavender", hex: "#e6e6fa", label: "\u7C89\u5F69\u85B0" },
  { key: "pastel-peach", hex: "#ffdab9", label: "\u7C89\u5F69\u6843" },
  // ── 金属色 10 档 ────────────────────────────────
  { key: "gold", hex: "#ffd700", label: "\u91D1\u8272" },
  { key: "silver", hex: "#c0c0c0", label: "\u94F6\u8272" },
  { key: "bronze2", hex: "#cd7f32", label: "\u9752\u94DC" },
  { key: "copper2", hex: "#b87333", label: "\u94DC\u8272" },
  { key: "brass2", hex: "#b5a642", label: "\u9EC4\u94DC" },
  { key: "steel2", hex: "#b0b0b0", label: "\u94A2\u8272" },
  { key: "nickel", hex: "#a2a2a2", label: "\u954D\u8272" },
  { key: "tin", hex: "#b0a090", label: "\u9521\u8272" },
  { key: "aluminum", hex: "#c0c0c0", label: "\u94DD\u8272" },
  // ── 花卉/自然 10 档 ─────────────────────────────
  { key: "rose-red", hex: "#ff007f", label: "\u73AB\u7470" },
  { key: "lilac", hex: "#c8a2c8", label: "\u4E01\u9999" },
  { key: "iris2", hex: "#5b2c6f", label: "\u9E22\u5C3E" },
  { key: "sunflower2", hex: "#ffda03", label: "\u5411\u65E5\u8475" },
  { key: "daisy", hex: "#fff8dc", label: "\u96CF\u83CA" },
  { key: "tulip", hex: "#ff6347", label: "\u90C1\u91D1\u9999" },
  { key: "orchid2", hex: "#da70d6", label: "\u5170\u82B1" },
  { key: "lotus", hex: "#f8c8dc", label: "\u83B2\u82B1" },
  { key: "jasmine", hex: "#f5f5dc", label: "\u8309\u8389" },
  { key: "violet2", hex: "#8a2be2", label: "\u7D2B\u7F57\u5170" },
  // ── 食物色调 10 档 ──────────────────────────────
  { key: "caramel2", hex: "#af6f47", label: "\u7126\u7CD6" },
  { key: "honey2", hex: "#ffd700", label: "\u8702\u871C" },
  { key: "maple", hex: "#bf4a00", label: "\u67AB\u7CD6" },
  { key: "toffee", hex: "#d2691e", label: "\u592A\u5983" },
  { key: "butterscotch", hex: "#f0a050", label: "\u5976\u6CB9\u7CD6" },
  { key: "vanilla", hex: "#f3e5ab", label: "\u9999\u8349" },
  { key: "chocolate2", hex: "#4e2f1c", label: "\u5DE7\u514B\u529B" },
  { key: "cocoa2", hex: "#d2691e", label: "\u53EF\u53EF" },
  { key: "coffee2", hex: "#6f4e37", label: "\u5496\u5561" },
  { key: "tea2", hex: "#d0f0c0", label: "\u8336" },
  // ── 节日/季节 10 档 ─────────────────────────────
  { key: "christmas-red", hex: "#c41e3a", label: "\u5723\u8BDE\u7EA2" },
  { key: "christmas-green", hex: "#0a5c0a", label: "\u5723\u8BDE\u7EFF" },
  { key: "halloween", hex: "#ff6600", label: "\u4E07\u5723\u6A59" },
  { key: "thanksgiving", hex: "#c47a2a", label: "\u611F\u6069\u68D5" },
  { key: "valentine", hex: "#c71585", label: "\u60C5\u4EBA\u8282\u7C89" },
  { key: "easter", hex: "#f0c0c0", label: "\u590D\u6D3B\u8282\u7C89" },
  { key: "summer", hex: "#ffd700", label: "\u590F\u65E5\u91D1" },
  { key: "autumn", hex: "#c47a2a", label: "\u79CB\u68D5" },
  { key: "winter", hex: "#b0c4de", label: "\u51AC\u84DD" },
  { key: "spring", hex: "#90ee90", label: "\u6625\u7EFF" },
  // ── 补充 10 档 ──────────────────────────────────
  { key: "coral2", hex: "#ff7f50", label: "\u73CA\u745A" },
  { key: "salmon2", hex: "#fa8072", label: "\u9C91\u9C7C" },
  { key: "peach2", hex: "#ffdab9", label: "\u871C\u6843" },
  { key: "apricot2", hex: "#fbceb1", label: "\u674F\u8272" },
  { key: "gold2", hex: "#ffd700", label: "\u91D1\u8272" },
  { key: "silver2", hex: "#c0c0c0", label: "\u94F6\u8272" },
  { key: "bronze3", hex: "#cd7f32", label: "\u9752\u94DC" },
  { key: "copper3", hex: "#b87333", label: "\u94DC\u8272" },
  { key: "rose2", hex: "#ff007f", label: "\u73AB\u7470" },
  { key: "lilac2", hex: "#c8a2c8", label: "\u4E01\u9999" },
  // ── 2026-11-30 批量扩充：系统化色轮生成，覆盖全色相 x 3 档饱和度 x 3 档明度 ──
  // -- 红系 --
  { key: "red-deep-muted", hex: "#b13333", label: "\u6DF1\u7070\u7EA2" },
  { key: "red-mid-muted", hex: "#ce5858", label: "\u7070\u7EA2" },
  { key: "red-light-muted", hex: "#da8080", label: "\u6D45\u7070\u7EA2" },
  { key: "red-deep-reg", hex: "#c32222", label: "\u6DF1\u7EA2" },
  { key: "red-light-reg", hex: "#e67474", label: "\u6D45\u7EA2" },
  { key: "red-deep-vivid", hex: "#d41111", label: "\u6DF1\u8273\u7EA2" },
  { key: "red-light-vivid", hex: "#f26868", label: "\u6D45\u8273\u7EA2" },
  { key: "red-deep-muted-2", hex: "#b14833", label: "\u6DF1\u7070\u7EA2\xB72" },
  { key: "red-mid-muted-2", hex: "#ce6c58", label: "\u7070\u7EA2\xB72" },
  { key: "red-light-muted-2", hex: "#da8f80", label: "\u6D45\u7070\u7EA2\xB72" },
  { key: "red-deep-reg-2", hex: "#c33d22", label: "\u6DF1\u7EA2\xB72" },
  { key: "red-mid-reg", hex: "#de6148", label: "\u7EA2" },
  { key: "red-light-reg-2", hex: "#e68774", label: "\u6D45\u7EA2\xB72" },
  { key: "red-deep-vivid-2", hex: "#d43111", label: "\u6DF1\u8273\u7EA2\xB72" },
  { key: "red-mid-vivid", hex: "#ee5738", label: "\u8273\u7EA2" },
  { key: "red-light-vivid-2", hex: "#f27f68", label: "\u6D45\u8273\u7EA2\xB72" },
  // -- 橘红系 --
  { key: "redorange-deep-muted", hex: "#b15d33", label: "\u6DF1\u7070\u6A58\u7EA2" },
  { key: "redorange-mid-muted", hex: "#ce8058", label: "\u7070\u6A58\u7EA2" },
  { key: "redorange-light-muted", hex: "#da9e80", label: "\u6D45\u7070\u6A58\u7EA2" },
  { key: "redorange-deep-reg", hex: "#c35722", label: "\u6DF1\u6A58\u7EA2" },
  { key: "redorange-mid-reg", hex: "#de7a48", label: "\u6A58\u7EA2" },
  { key: "redorange-light-reg", hex: "#e69a74", label: "\u6D45\u6A58\u7EA2" },
  { key: "redorange-deep-vivid", hex: "#d45211", label: "\u6DF1\u8273\u6A58\u7EA2" },
  { key: "redorange-mid-vivid", hex: "#ee7538", label: "\u8273\u6A58\u7EA2" },
  { key: "redorange-light-vivid", hex: "#f29668", label: "\u6D45\u8273\u6A58\u7EA2" },
  { key: "redorange-deep-muted-2", hex: "#b17233", label: "\u6DF1\u7070\u6A58\u7EA2\xB72" },
  { key: "redorange-mid-muted-2", hex: "#ce9358", label: "\u7070\u6A58\u7EA2\xB72" },
  { key: "redorange-light-muted-2", hex: "#daad80", label: "\u6D45\u7070\u6A58\u7EA2\xB72" },
  { key: "redorange-deep-reg-2", hex: "#c37222", label: "\u6DF1\u6A58\u7EA2\xB72" },
  { key: "redorange-mid-reg-2", hex: "#de9348", label: "\u6A58\u7EA2\xB72" },
  { key: "redorange-light-reg-2", hex: "#e6ad74", label: "\u6D45\u6A58\u7EA2\xB72" },
  { key: "redorange-deep-vivid-2", hex: "#d47211", label: "\u6DF1\u8273\u6A58\u7EA2\xB72" },
  { key: "redorange-mid-vivid-2", hex: "#ee9338", label: "\u8273\u6A58\u7EA2\xB72" },
  { key: "redorange-light-vivid-2", hex: "#f2ad68", label: "\u6D45\u8273\u6A58\u7EA2\xB72" },
  // -- 橙系 --
  { key: "orange-deep-muted", hex: "#b18733", label: "\u6DF1\u7070\u6A59" },
  { key: "orange-mid-muted", hex: "#cea758", label: "\u7070\u6A59" },
  { key: "orange-light-muted", hex: "#dabc80", label: "\u6D45\u7070\u6A59" },
  { key: "orange-deep-reg", hex: "#c38d22", label: "\u6DF1\u6A59" },
  { key: "orange-mid-reg", hex: "#deac48", label: "\u6A59" },
  { key: "orange-light-reg", hex: "#e6c074", label: "\u6D45\u6A59" },
  { key: "orange-deep-vivid", hex: "#d49311", label: "\u6DF1\u8273\u6A59" },
  { key: "orange-mid-vivid", hex: "#eeb238", label: "\u8273\u6A59" },
  { key: "orange-light-vivid", hex: "#f2c468", label: "\u6D45\u8273\u6A59" },
  // -- 金橙系 --
  { key: "goldorange-deep-muted", hex: "#b19c33", label: "\u6DF1\u7070\u91D1\u6A59" },
  { key: "goldorange-mid-muted", hex: "#cebb58", label: "\u7070\u91D1\u6A59" },
  { key: "goldorange-light-muted", hex: "#dacb80", label: "\u6D45\u7070\u91D1\u6A59" },
  { key: "goldorange-deep-reg", hex: "#c3a822", label: "\u6DF1\u91D1\u6A59" },
  { key: "goldorange-mid-reg", hex: "#dec548", label: "\u91D1\u6A59" },
  { key: "goldorange-light-reg", hex: "#e6d374", label: "\u6D45\u91D1\u6A59" },
  { key: "goldorange-deep-vivid", hex: "#d4b311", label: "\u6DF1\u8273\u91D1\u6A59" },
  { key: "goldorange-mid-vivid", hex: "#eed038", label: "\u8273\u91D1\u6A59" },
  { key: "goldorange-light-vivid", hex: "#f2db68", label: "\u6D45\u8273\u91D1\u6A59" },
  { key: "goldorange-deep-muted-2", hex: "#b1b133", label: "\u6DF1\u7070\u91D1\u6A59\xB72" },
  { key: "goldorange-mid-muted-2", hex: "#cece58", label: "\u7070\u91D1\u6A59\xB72" },
  { key: "goldorange-light-muted-2", hex: "#dada80", label: "\u6D45\u7070\u91D1\u6A59\xB72" },
  { key: "goldorange-deep-reg-2", hex: "#c3c322", label: "\u6DF1\u91D1\u6A59\xB72" },
  { key: "goldorange-mid-reg-2", hex: "#dede48", label: "\u91D1\u6A59\xB72" },
  { key: "goldorange-light-reg-2", hex: "#e6e674", label: "\u6D45\u91D1\u6A59\xB72" },
  { key: "goldorange-deep-vivid-2", hex: "#d4d411", label: "\u6DF1\u8273\u91D1\u6A59\xB72" },
  { key: "goldorange-mid-vivid-2", hex: "#eeee38", label: "\u8273\u91D1\u6A59\xB72" },
  { key: "goldorange-light-vivid-2", hex: "#f2f268", label: "\u6D45\u8273\u91D1\u6A59\xB72" },
  // -- 黄系 --
  { key: "yellow-deep-muted", hex: "#9cb133", label: "\u6DF1\u7070\u9EC4" },
  { key: "yellow-mid-muted", hex: "#bbce58", label: "\u7070\u9EC4" },
  { key: "yellow-light-muted", hex: "#cbda80", label: "\u6D45\u7070\u9EC4" },
  { key: "yellow-deep-reg", hex: "#a8c322", label: "\u6DF1\u9EC4" },
  { key: "yellow-mid-reg", hex: "#c5de48", label: "\u9EC4" },
  { key: "yellow-light-reg", hex: "#d3e674", label: "\u6D45\u9EC4" },
  { key: "yellow-deep-vivid", hex: "#b3d411", label: "\u6DF1\u8273\u9EC4" },
  { key: "yellow-mid-vivid", hex: "#d0ee38", label: "\u8273\u9EC4" },
  { key: "yellow-light-vivid", hex: "#dbf268", label: "\u6D45\u8273\u9EC4" },
  // -- 黄绿系 --
  { key: "yellowgreen-deep-muted", hex: "#87b133", label: "\u6DF1\u7070\u9EC4\u7EFF" },
  { key: "yellowgreen-mid-muted", hex: "#a7ce58", label: "\u7070\u9EC4\u7EFF" },
  { key: "yellowgreen-light-muted", hex: "#bcda80", label: "\u6D45\u7070\u9EC4\u7EFF" },
  { key: "yellowgreen-deep-reg", hex: "#8dc322", label: "\u6DF1\u9EC4\u7EFF" },
  { key: "yellowgreen-mid-reg", hex: "#acde48", label: "\u9EC4\u7EFF" },
  { key: "yellowgreen-light-reg", hex: "#c0e674", label: "\u6D45\u9EC4\u7EFF" },
  { key: "yellowgreen-deep-vivid", hex: "#93d411", label: "\u6DF1\u8273\u9EC4\u7EFF" },
  { key: "yellowgreen-mid-vivid", hex: "#b2ee38", label: "\u8273\u9EC4\u7EFF" },
  { key: "yellowgreen-light-vivid", hex: "#c4f268", label: "\u6D45\u8273\u9EC4\u7EFF" },
  { key: "yellowgreen-deep-muted-2", hex: "#72b133", label: "\u6DF1\u7070\u9EC4\u7EFF\xB72" },
  { key: "yellowgreen-mid-muted-2", hex: "#93ce58", label: "\u7070\u9EC4\u7EFF\xB72" },
  { key: "yellowgreen-light-muted-2", hex: "#adda80", label: "\u6D45\u7070\u9EC4\u7EFF\xB72" },
  { key: "yellowgreen-deep-reg-2", hex: "#72c322", label: "\u6DF1\u9EC4\u7EFF\xB72" },
  { key: "yellowgreen-mid-reg-2", hex: "#93de48", label: "\u9EC4\u7EFF\xB72" },
  { key: "yellowgreen-light-reg-2", hex: "#ade674", label: "\u6D45\u9EC4\u7EFF\xB72" },
  { key: "yellowgreen-deep-vivid-2", hex: "#72d411", label: "\u6DF1\u8273\u9EC4\u7EFF\xB72" },
  { key: "yellowgreen-mid-vivid-2", hex: "#93ee38", label: "\u8273\u9EC4\u7EFF\xB72" },
  { key: "yellowgreen-light-vivid-2", hex: "#adf268", label: "\u6D45\u8273\u9EC4\u7EFF\xB72" },
  // -- 草绿系 --
  { key: "grassgreen-deep-muted", hex: "#5db133", label: "\u6DF1\u7070\u8349\u7EFF" },
  { key: "grassgreen-mid-muted", hex: "#80ce58", label: "\u7070\u8349\u7EFF" },
  { key: "grassgreen-light-muted", hex: "#9eda80", label: "\u6D45\u7070\u8349\u7EFF" },
  { key: "grassgreen-deep-reg", hex: "#57c322", label: "\u6DF1\u8349\u7EFF" },
  { key: "grassgreen-mid-reg", hex: "#7ade48", label: "\u8349\u7EFF" },
  { key: "grassgreen-light-reg", hex: "#9ae674", label: "\u6D45\u8349\u7EFF" },
  { key: "grassgreen-deep-vivid", hex: "#52d411", label: "\u6DF1\u8273\u8349\u7EFF" },
  { key: "grassgreen-mid-vivid", hex: "#75ee38", label: "\u8273\u8349\u7EFF" },
  { key: "grassgreen-light-vivid", hex: "#96f268", label: "\u6D45\u8273\u8349\u7EFF" },
  { key: "grassgreen-deep-muted-2", hex: "#48b133", label: "\u6DF1\u7070\u8349\u7EFF\xB72" },
  { key: "grassgreen-mid-muted-2", hex: "#6cce58", label: "\u7070\u8349\u7EFF\xB72" },
  { key: "grassgreen-light-muted-2", hex: "#8fda80", label: "\u6D45\u7070\u8349\u7EFF\xB72" },
  { key: "grassgreen-deep-reg-2", hex: "#3dc322", label: "\u6DF1\u8349\u7EFF\xB72" },
  { key: "grassgreen-mid-reg-2", hex: "#61de48", label: "\u8349\u7EFF\xB72" },
  { key: "grassgreen-light-reg-2", hex: "#87e674", label: "\u6D45\u8349\u7EFF\xB72" },
  { key: "grassgreen-deep-vivid-2", hex: "#31d411", label: "\u6DF1\u8273\u8349\u7EFF\xB72" },
  { key: "grassgreen-mid-vivid-2", hex: "#57ee38", label: "\u8273\u8349\u7EFF\xB72" },
  { key: "grassgreen-light-vivid-2", hex: "#7ff268", label: "\u6D45\u8273\u8349\u7EFF\xB72" },
  // -- 绿系 --
  { key: "green-deep-muted", hex: "#33b133", label: "\u6DF1\u7070\u7EFF" },
  { key: "green-mid-muted", hex: "#58ce58", label: "\u7070\u7EFF" },
  { key: "green-light-muted", hex: "#80da80", label: "\u6D45\u7070\u7EFF" },
  { key: "green-deep-reg", hex: "#22c322", label: "\u6DF1\u7EFF" },
  { key: "green-mid-reg", hex: "#48de48", label: "\u7EFF" },
  { key: "green-light-reg", hex: "#74e674", label: "\u6D45\u7EFF" },
  { key: "green-deep-vivid", hex: "#11d411", label: "\u6DF1\u8273\u7EFF" },
  { key: "green-mid-vivid", hex: "#38ee38", label: "\u8273\u7EFF" },
  { key: "green-light-vivid", hex: "#68f268", label: "\u6D45\u8273\u7EFF" },
  { key: "green-deep-muted-2", hex: "#33b148", label: "\u6DF1\u7070\u7EFF\xB72" },
  { key: "green-mid-muted-2", hex: "#58ce6c", label: "\u7070\u7EFF\xB72" },
  { key: "green-light-muted-2", hex: "#80da8f", label: "\u6D45\u7070\u7EFF\xB72" },
  { key: "green-deep-reg-2", hex: "#22c33d", label: "\u6DF1\u7EFF\xB72" },
  { key: "green-mid-reg-2", hex: "#48de61", label: "\u7EFF\xB72" },
  { key: "green-light-reg-2", hex: "#74e687", label: "\u6D45\u7EFF\xB72" },
  { key: "green-deep-vivid-2", hex: "#11d431", label: "\u6DF1\u8273\u7EFF\xB72" },
  { key: "green-mid-vivid-2", hex: "#38ee57", label: "\u8273\u7EFF\xB72" },
  { key: "green-light-vivid-2", hex: "#68f27f", label: "\u6D45\u8273\u7EFF\xB72" },
  { key: "green-deep-muted-3", hex: "#33b15d", label: "\u6DF1\u7070\u7EFF\xB73" },
  { key: "green-mid-muted-3", hex: "#58ce80", label: "\u7070\u7EFF\xB73" },
  { key: "green-light-muted-3", hex: "#80da9e", label: "\u6D45\u7070\u7EFF\xB73" },
  { key: "green-deep-reg-3", hex: "#22c357", label: "\u6DF1\u7EFF\xB73" },
  { key: "green-mid-reg-3", hex: "#48de7a", label: "\u7EFF\xB73" },
  { key: "green-light-reg-3", hex: "#74e69a", label: "\u6D45\u7EFF\xB73" },
  { key: "green-deep-vivid-3", hex: "#11d452", label: "\u6DF1\u8273\u7EFF\xB73" },
  { key: "green-mid-vivid-3", hex: "#38ee75", label: "\u8273\u7EFF\xB73" },
  { key: "green-light-vivid-3", hex: "#68f296", label: "\u6D45\u8273\u7EFF\xB73" },
  // -- 翠绿系 --
  { key: "emerald-deep-muted", hex: "#33b172", label: "\u6DF1\u7070\u7FE0\u7EFF" },
  { key: "emerald-mid-muted", hex: "#58ce93", label: "\u7070\u7FE0\u7EFF" },
  { key: "emerald-light-muted", hex: "#80daad", label: "\u6D45\u7070\u7FE0\u7EFF" },
  { key: "emerald-deep-reg", hex: "#22c372", label: "\u6DF1\u7FE0\u7EFF" },
  { key: "emerald-mid-reg", hex: "#48de93", label: "\u7FE0\u7EFF" },
  { key: "emerald-light-reg", hex: "#74e6ad", label: "\u6D45\u7FE0\u7EFF" },
  { key: "emerald-deep-vivid", hex: "#11d472", label: "\u6DF1\u8273\u7FE0\u7EFF" },
  { key: "emerald-mid-vivid", hex: "#38ee93", label: "\u8273\u7FE0\u7EFF" },
  { key: "emerald-light-vivid", hex: "#68f2ad", label: "\u6D45\u8273\u7FE0\u7EFF" },
  { key: "emerald-deep-muted-2", hex: "#33b187", label: "\u6DF1\u7070\u7FE0\u7EFF\xB72" },
  { key: "emerald-mid-muted-2", hex: "#58cea7", label: "\u7070\u7FE0\u7EFF\xB72" },
  { key: "emerald-light-muted-2", hex: "#80dabc", label: "\u6D45\u7070\u7FE0\u7EFF\xB72" },
  { key: "emerald-deep-reg-2", hex: "#22c38d", label: "\u6DF1\u7FE0\u7EFF\xB72" },
  { key: "emerald-mid-reg-2", hex: "#48deac", label: "\u7FE0\u7EFF\xB72" },
  { key: "emerald-light-reg-2", hex: "#74e6c0", label: "\u6D45\u7FE0\u7EFF\xB72" },
  { key: "emerald-deep-vivid-2", hex: "#11d493", label: "\u6DF1\u8273\u7FE0\u7EFF\xB72" },
  { key: "emerald-mid-vivid-2", hex: "#38eeb2", label: "\u8273\u7FE0\u7EFF\xB72" },
  { key: "emerald-light-vivid-2", hex: "#68f2c4", label: "\u6D45\u8273\u7FE0\u7EFF\xB72" },
  // -- 青绿系 --
  { key: "cyangreen-deep-muted", hex: "#33b19c", label: "\u6DF1\u7070\u9752\u7EFF" },
  { key: "cyangreen-mid-muted", hex: "#58cebb", label: "\u7070\u9752\u7EFF" },
  { key: "cyangreen-light-muted", hex: "#80dacb", label: "\u6D45\u7070\u9752\u7EFF" },
  { key: "cyangreen-deep-reg", hex: "#22c3a8", label: "\u6DF1\u9752\u7EFF" },
  { key: "cyangreen-mid-reg", hex: "#48dec5", label: "\u9752\u7EFF" },
  { key: "cyangreen-light-reg", hex: "#74e6d3", label: "\u6D45\u9752\u7EFF" },
  { key: "cyangreen-deep-vivid", hex: "#11d4b3", label: "\u6DF1\u8273\u9752\u7EFF" },
  { key: "cyangreen-mid-vivid", hex: "#38eed0", label: "\u8273\u9752\u7EFF" },
  { key: "cyangreen-light-vivid", hex: "#68f2db", label: "\u6D45\u8273\u9752\u7EFF" },
  { key: "cyangreen-deep-muted-2", hex: "#33b1b1", label: "\u6DF1\u7070\u9752\u7EFF\xB72" },
  { key: "cyangreen-mid-muted-2", hex: "#58cece", label: "\u7070\u9752\u7EFF\xB72" },
  { key: "cyangreen-light-muted-2", hex: "#80dada", label: "\u6D45\u7070\u9752\u7EFF\xB72" },
  { key: "cyangreen-mid-reg-2", hex: "#48dede", label: "\u9752\u7EFF\xB72" },
  { key: "cyangreen-light-reg-2", hex: "#74e6e6", label: "\u6D45\u9752\u7EFF\xB72" },
  { key: "cyangreen-mid-vivid-2", hex: "#38eeee", label: "\u8273\u9752\u7EFF\xB72" },
  { key: "cyangreen-light-vivid-2", hex: "#68f2f2", label: "\u6D45\u8273\u9752\u7EFF\xB72" },
  // -- 青系 --
  { key: "cyan-deep-muted", hex: "#339cb1", label: "\u6DF1\u7070\u9752" },
  { key: "cyan-mid-muted", hex: "#58bbce", label: "\u7070\u9752" },
  { key: "cyan-light-muted", hex: "#80cbda", label: "\u6D45\u7070\u9752" },
  { key: "cyan-mid-reg", hex: "#48c5de", label: "\u9752" },
  { key: "cyan-light-reg", hex: "#74d3e6", label: "\u6D45\u9752" },
  { key: "cyan-mid-vivid", hex: "#38d0ee", label: "\u8273\u9752" },
  { key: "cyan-light-vivid", hex: "#68dbf2", label: "\u6D45\u8273\u9752" },
  { key: "cyan-deep-muted-2", hex: "#3387b1", label: "\u6DF1\u7070\u9752\xB72" },
  { key: "cyan-mid-muted-2", hex: "#58a7ce", label: "\u7070\u9752\xB72" },
  { key: "cyan-light-muted-2", hex: "#80bcda", label: "\u6D45\u7070\u9752\xB72" },
  { key: "cyan-deep-reg", hex: "#228dc3", label: "\u6DF1\u9752" },
  { key: "cyan-mid-reg-2", hex: "#48acde", label: "\u9752\xB72" },
  { key: "cyan-light-reg-2", hex: "#74c0e6", label: "\u6D45\u9752\xB72" },
  { key: "cyan-mid-vivid-2", hex: "#38b2ee", label: "\u8273\u9752\xB72" },
  { key: "cyan-light-vivid-2", hex: "#68c4f2", label: "\u6D45\u8273\u9752\xB72" },
  // -- 天蓝系 --
  { key: "skyblue-deep-muted", hex: "#3372b1", label: "\u6DF1\u7070\u5929\u84DD" },
  { key: "skyblue-mid-muted", hex: "#5893ce", label: "\u7070\u5929\u84DD" },
  { key: "skyblue-light-muted", hex: "#80adda", label: "\u6D45\u7070\u5929\u84DD" },
  { key: "skyblue-deep-reg", hex: "#2272c3", label: "\u6DF1\u5929\u84DD" },
  { key: "skyblue-mid-reg", hex: "#4893de", label: "\u5929\u84DD" },
  { key: "skyblue-light-reg", hex: "#74ade6", label: "\u6D45\u5929\u84DD" },
  { key: "skyblue-deep-vivid", hex: "#1172d4", label: "\u6DF1\u8273\u5929\u84DD" },
  { key: "skyblue-mid-vivid", hex: "#3893ee", label: "\u8273\u5929\u84DD" },
  { key: "skyblue-light-vivid", hex: "#68adf2", label: "\u6D45\u8273\u5929\u84DD" },
  { key: "skyblue-deep-muted-2", hex: "#335db1", label: "\u6DF1\u7070\u5929\u84DD\xB72" },
  { key: "skyblue-mid-muted-2", hex: "#5880ce", label: "\u7070\u5929\u84DD\xB72" },
  { key: "skyblue-light-muted-2", hex: "#809eda", label: "\u6D45\u7070\u5929\u84DD\xB72" },
  { key: "skyblue-deep-reg-2", hex: "#2257c3", label: "\u6DF1\u5929\u84DD\xB72" },
  { key: "skyblue-mid-reg-2", hex: "#487ade", label: "\u5929\u84DD\xB72" },
  { key: "skyblue-light-reg-2", hex: "#749ae6", label: "\u6D45\u5929\u84DD\xB72" },
  { key: "skyblue-deep-vivid-2", hex: "#1152d4", label: "\u6DF1\u8273\u5929\u84DD\xB72" },
  { key: "skyblue-mid-vivid-2", hex: "#3875ee", label: "\u8273\u5929\u84DD\xB72" },
  { key: "skyblue-light-vivid-2", hex: "#6896f2", label: "\u6D45\u8273\u5929\u84DD\xB72" },
  // -- 蓝系 --
  { key: "blue-deep-muted", hex: "#3348b1", label: "\u6DF1\u7070\u84DD" },
  { key: "blue-mid-muted", hex: "#586cce", label: "\u7070\u84DD" },
  { key: "blue-light-muted", hex: "#808fda", label: "\u6D45\u7070\u84DD" },
  { key: "blue-deep-reg", hex: "#223dc3", label: "\u6DF1\u84DD" },
  { key: "blue-mid-reg", hex: "#4861de", label: "\u84DD" },
  { key: "blue-light-reg", hex: "#7487e6", label: "\u6D45\u84DD" },
  { key: "blue-deep-vivid", hex: "#1131d4", label: "\u6DF1\u8273\u84DD" },
  { key: "blue-mid-vivid", hex: "#3857ee", label: "\u8273\u84DD" },
  { key: "blue-light-vivid", hex: "#687ff2", label: "\u6D45\u8273\u84DD" },
  { key: "blue-deep-muted-2", hex: "#3333b1", label: "\u6DF1\u7070\u84DD\xB72" },
  { key: "blue-mid-muted-2", hex: "#5858ce", label: "\u7070\u84DD\xB72" },
  { key: "blue-light-muted-2", hex: "#8080da", label: "\u6D45\u7070\u84DD\xB72" },
  { key: "blue-deep-reg-2", hex: "#2222c3", label: "\u6DF1\u84DD\xB72" },
  { key: "blue-mid-reg-2", hex: "#4848de", label: "\u84DD\xB72" },
  { key: "blue-light-reg-2", hex: "#7474e6", label: "\u6D45\u84DD\xB72" },
  { key: "blue-deep-vivid-2", hex: "#1111d4", label: "\u6DF1\u8273\u84DD\xB72" },
  { key: "blue-mid-vivid-2", hex: "#3838ee", label: "\u8273\u84DD\xB72" },
  { key: "blue-light-vivid-2", hex: "#6868f2", label: "\u6D45\u8273\u84DD\xB72" },
  // -- 蓝紫系 --
  { key: "blueviolet-deep-muted", hex: "#4833b1", label: "\u6DF1\u7070\u84DD\u7D2B" },
  { key: "blueviolet-mid-muted", hex: "#6c58ce", label: "\u7070\u84DD\u7D2B" },
  { key: "blueviolet-light-muted", hex: "#8f80da", label: "\u6D45\u7070\u84DD\u7D2B" },
  { key: "blueviolet-deep-reg", hex: "#3d22c3", label: "\u6DF1\u84DD\u7D2B" },
  { key: "blueviolet-mid-reg", hex: "#6148de", label: "\u84DD\u7D2B" },
  { key: "blueviolet-light-reg", hex: "#8774e6", label: "\u6D45\u84DD\u7D2B" },
  { key: "blueviolet-deep-vivid", hex: "#3111d4", label: "\u6DF1\u8273\u84DD\u7D2B" },
  { key: "blueviolet-mid-vivid", hex: "#5738ee", label: "\u8273\u84DD\u7D2B" },
  { key: "blueviolet-light-vivid", hex: "#7f68f2", label: "\u6D45\u8273\u84DD\u7D2B" },
  { key: "blueviolet-deep-muted-2", hex: "#5d33b1", label: "\u6DF1\u7070\u84DD\u7D2B\xB72" },
  { key: "blueviolet-mid-muted-2", hex: "#8058ce", label: "\u7070\u84DD\u7D2B\xB72" },
  { key: "blueviolet-light-muted-2", hex: "#9e80da", label: "\u6D45\u7070\u84DD\u7D2B\xB72" },
  { key: "blueviolet-deep-reg-2", hex: "#5722c3", label: "\u6DF1\u84DD\u7D2B\xB72" },
  { key: "blueviolet-mid-reg-2", hex: "#7a48de", label: "\u84DD\u7D2B\xB72" },
  { key: "blueviolet-light-reg-2", hex: "#9a74e6", label: "\u6D45\u84DD\u7D2B\xB72" },
  { key: "blueviolet-deep-vivid-2", hex: "#5211d4", label: "\u6DF1\u8273\u84DD\u7D2B\xB72" },
  { key: "blueviolet-mid-vivid-2", hex: "#7538ee", label: "\u8273\u84DD\u7D2B\xB72" },
  { key: "blueviolet-light-vivid-2", hex: "#9668f2", label: "\u6D45\u8273\u84DD\u7D2B\xB72" },
  // -- 紫系 --
  { key: "violet-deep-muted", hex: "#7233b1", label: "\u6DF1\u7070\u7D2B" },
  { key: "violet-mid-muted", hex: "#9358ce", label: "\u7070\u7D2B" },
  { key: "violet-light-muted", hex: "#ad80da", label: "\u6D45\u7070\u7D2B" },
  { key: "violet-deep-reg", hex: "#7222c3", label: "\u6DF1\u7D2B" },
  { key: "violet-mid-reg", hex: "#9348de", label: "\u7D2B" },
  { key: "violet-light-reg", hex: "#ad74e6", label: "\u6D45\u7D2B" },
  { key: "violet-deep-vivid", hex: "#7211d4", label: "\u6DF1\u8273\u7D2B" },
  { key: "violet-mid-vivid", hex: "#9338ee", label: "\u8273\u7D2B" },
  { key: "violet-light-vivid", hex: "#ad68f2", label: "\u6D45\u8273\u7D2B" },
  { key: "violet-deep-muted-2", hex: "#8733b1", label: "\u6DF1\u7070\u7D2B\xB72" },
  { key: "violet-mid-muted-2", hex: "#a758ce", label: "\u7070\u7D2B\xB72" },
  { key: "violet-light-muted-2", hex: "#bc80da", label: "\u6D45\u7070\u7D2B\xB72" },
  { key: "violet-deep-reg-2", hex: "#8d22c3", label: "\u6DF1\u7D2B\xB72" },
  { key: "violet-mid-reg-2", hex: "#ac48de", label: "\u7D2B\xB72" },
  { key: "violet-light-reg-2", hex: "#c074e6", label: "\u6D45\u7D2B\xB72" },
  { key: "violet-deep-vivid-2", hex: "#9311d4", label: "\u6DF1\u8273\u7D2B\xB72" },
  { key: "violet-mid-vivid-2", hex: "#b238ee", label: "\u8273\u7D2B\xB72" },
  { key: "violet-light-vivid-2", hex: "#c468f2", label: "\u6D45\u8273\u7D2B\xB72" },
  // -- 紫红系 --
  { key: "violetred-deep-muted", hex: "#9c33b1", label: "\u6DF1\u7070\u7D2B\u7EA2" },
  { key: "violetred-mid-muted", hex: "#bb58ce", label: "\u7070\u7D2B\u7EA2" },
  { key: "violetred-light-muted", hex: "#cb80da", label: "\u6D45\u7070\u7D2B\u7EA2" },
  { key: "violetred-deep-reg", hex: "#a822c3", label: "\u6DF1\u7D2B\u7EA2" },
  { key: "violetred-mid-reg", hex: "#c548de", label: "\u7D2B\u7EA2" },
  { key: "violetred-light-reg", hex: "#d374e6", label: "\u6D45\u7D2B\u7EA2" },
  { key: "violetred-deep-vivid", hex: "#b311d4", label: "\u6DF1\u8273\u7D2B\u7EA2" },
  { key: "violetred-mid-vivid", hex: "#d038ee", label: "\u8273\u7D2B\u7EA2" },
  { key: "violetred-light-vivid", hex: "#db68f2", label: "\u6D45\u8273\u7D2B\u7EA2" },
  { key: "violetred-deep-muted-2", hex: "#b133b1", label: "\u6DF1\u7070\u7D2B\u7EA2\xB72" },
  { key: "violetred-mid-muted-2", hex: "#ce58ce", label: "\u7070\u7D2B\u7EA2\xB72" },
  { key: "violetred-light-muted-2", hex: "#da80da", label: "\u6D45\u7070\u7D2B\u7EA2\xB72" },
  { key: "violetred-deep-reg-2", hex: "#c322c3", label: "\u6DF1\u7D2B\u7EA2\xB72" },
  { key: "violetred-mid-reg-2", hex: "#de48de", label: "\u7D2B\u7EA2\xB72" },
  { key: "violetred-light-reg-2", hex: "#e674e6", label: "\u6D45\u7D2B\u7EA2\xB72" },
  { key: "violetred-deep-vivid-2", hex: "#d411d4", label: "\u6DF1\u8273\u7D2B\u7EA2\xB72" },
  { key: "violetred-mid-vivid-2", hex: "#ee38ee", label: "\u8273\u7D2B\u7EA2\xB72" },
  { key: "violetred-light-vivid-2", hex: "#f268f2", label: "\u6D45\u8273\u7D2B\u7EA2\xB72" },
  // -- 品红系 --
  { key: "magenta-deep-muted", hex: "#b1339c", label: "\u6DF1\u7070\u54C1\u7EA2" },
  { key: "magenta-mid-muted", hex: "#ce58bb", label: "\u7070\u54C1\u7EA2" },
  { key: "magenta-light-muted", hex: "#da80cb", label: "\u6D45\u7070\u54C1\u7EA2" },
  { key: "magenta-deep-reg", hex: "#c322a8", label: "\u6DF1\u54C1\u7EA2" },
  { key: "magenta-mid-reg", hex: "#de48c5", label: "\u54C1\u7EA2" },
  { key: "magenta-light-reg", hex: "#e674d3", label: "\u6D45\u54C1\u7EA2" },
  { key: "magenta-deep-vivid", hex: "#d411b3", label: "\u6DF1\u8273\u54C1\u7EA2" },
  { key: "magenta-mid-vivid", hex: "#ee38d0", label: "\u8273\u54C1\u7EA2" },
  { key: "magenta-light-vivid", hex: "#f268db", label: "\u6D45\u8273\u54C1\u7EA2" },
  { key: "magenta-deep-muted-2", hex: "#b13387", label: "\u6DF1\u7070\u54C1\u7EA2\xB72" },
  { key: "magenta-mid-muted-2", hex: "#ce58a7", label: "\u7070\u54C1\u7EA2\xB72" },
  { key: "magenta-light-muted-2", hex: "#da80bc", label: "\u6D45\u7070\u54C1\u7EA2\xB72" },
  { key: "magenta-deep-reg-2", hex: "#c3228d", label: "\u6DF1\u54C1\u7EA2\xB72" },
  { key: "magenta-mid-reg-2", hex: "#de48ac", label: "\u54C1\u7EA2\xB72" },
  { key: "magenta-light-reg-2", hex: "#e674c0", label: "\u6D45\u54C1\u7EA2\xB72" },
  { key: "magenta-deep-vivid-2", hex: "#d41193", label: "\u6DF1\u8273\u54C1\u7EA2\xB72" },
  { key: "magenta-mid-vivid-2", hex: "#ee38b2", label: "\u8273\u54C1\u7EA2\xB72" },
  { key: "magenta-light-vivid-2", hex: "#f268c4", label: "\u6D45\u8273\u54C1\u7EA2\xB72" },
  // -- 玫红系 --
  { key: "pink-deep-muted", hex: "#b13372", label: "\u6DF1\u7070\u73AB\u7EA2" },
  { key: "pink-mid-muted", hex: "#ce5893", label: "\u7070\u73AB\u7EA2" },
  { key: "pink-light-muted", hex: "#da80ad", label: "\u6D45\u7070\u73AB\u7EA2" },
  { key: "pink-deep-reg", hex: "#c32272", label: "\u6DF1\u73AB\u7EA2" },
  { key: "pink-mid-reg", hex: "#de4893", label: "\u73AB\u7EA2" },
  { key: "pink-light-reg", hex: "#e674ad", label: "\u6D45\u73AB\u7EA2" },
  { key: "pink-deep-vivid", hex: "#d41172", label: "\u6DF1\u8273\u73AB\u7EA2" },
  { key: "pink-mid-vivid", hex: "#ee3893", label: "\u8273\u73AB\u7EA2" },
  { key: "pink-light-vivid", hex: "#f268ad", label: "\u6D45\u8273\u73AB\u7EA2" },
  { key: "pink-deep-muted-2", hex: "#b1335d", label: "\u6DF1\u7070\u73AB\u7EA2\xB72" },
  { key: "pink-mid-muted-2", hex: "#ce5880", label: "\u7070\u73AB\u7EA2\xB72" },
  { key: "pink-light-muted-2", hex: "#da809e", label: "\u6D45\u7070\u73AB\u7EA2\xB72" },
  { key: "pink-deep-reg-2", hex: "#c32257", label: "\u6DF1\u73AB\u7EA2\xB72" },
  { key: "pink-light-reg-2", hex: "#e6749a", label: "\u6D45\u73AB\u7EA2\xB72" },
  { key: "pink-deep-vivid-2", hex: "#d41152", label: "\u6DF1\u8273\u73AB\u7EA2\xB72" },
  { key: "pink-light-vivid-2", hex: "#f26896", label: "\u6D45\u8273\u73AB\u7EA2\xB72" },
  // -- 红系 --
  { key: "red-deep-muted-3", hex: "#b13348", label: "\u6DF1\u7070\u7EA2\xB73" },
  { key: "red-mid-muted-3", hex: "#ce586c", label: "\u7070\u7EA2\xB73" },
  { key: "red-light-muted-3", hex: "#da808f", label: "\u6D45\u7070\u7EA2\xB73" },
  { key: "red-deep-reg-3", hex: "#c3223d", label: "\u6DF1\u7EA2\xB73" },
  { key: "red-light-reg-3", hex: "#e67487", label: "\u6D45\u7EA2\xB73" },
  { key: "red-deep-vivid-3", hex: "#d41131", label: "\u6DF1\u8273\u7EA2\xB73" },
  { key: "red-light-vivid-3", hex: "#f2687f", label: "\u6D45\u8273\u7EA2\xB73" }
];
(function fillAccentTo1500() {
  const TARGET = 1500;
  const hslHex = (h, s, l) => {
    s /= 100;
    l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    const to = (x) => Math.round(x * 255).toString(16).padStart(2, "0");
    return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
  };
  const autoCat = (h, s, l) => {
    if (l <= 32)
      return "dark";
    if (s <= 18)
      return l >= 80 ? "gray" : "warmgray";
    if (l >= 86)
      return "pastel";
    if (s >= 90 && l >= 55)
      return "neon";
    if (h < 15 || h >= 345)
      return l < 50 ? "crimson" : "red";
    if (h < 45)
      return s < 55 ? "earth" : l < 50 ? "brown" : "orange";
    if (h < 70)
      return l < 55 ? "gold" : "yellow";
    if (h < 160) {
      if (l < 45)
        return "forest";
      if (s < 55)
        return "olive";
      return h < 100 ? "green" : "mint";
    }
    if (h < 200)
      return l < 50 ? "teal" : "sky";
    if (h < 250)
      return l < 45 ? "navy" : "blue";
    if (h < 290)
      return s < 50 ? "plum" : "lavender";
    return l < 50 ? "berry" : "rose";
  };
  const seenHex = new Set(ACCENT_PRESETS.map((p) => p.hex.toLowerCase()));
  let i = 0;
  const LIGHTS = [92, 88, 82, 76, 70, 64, 58, 52, 46, 40, 34, 28];
  const SATS = [98, 88, 78, 68, 60, 50, 42, 32];
  outer:
    for (let round = 0; round < 24; round++) {
      for (const l of LIGHTS) {
        for (const s of SATS) {
          for (let hue = 0; hue < 360; hue += 15) {
            if (ACCENT_PRESETS.length >= TARGET)
              break outer;
            const h = (hue + round * 7) % 360;
            const hex = hslHex(h, s, l);
            if (seenHex.has(hex))
              continue;
            seenHex.add(hex);
            i++;
            ACCENT_PRESETS.push({
              key: `x${String(i).padStart(3, "0")}`,
              hex,
              label: `\u6269\u5C55 ${String(i).padStart(3, "0")}`,
              cat: autoCat(h, s, l)
            });
          }
        }
      }
    }
})();
// 颜色值标准化：补 # 前缀、展开 3 位简写，合法返回 #rrggbb 否则 null
function normHex(v) {
  let s = String(v == null ? "" : v).trim().toLowerCase();
  if (s.charAt(0) !== "#")
    s = "#" + s;
  if (/^#[0-9a-f]{3}$/.test(s))
    s = "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
  return /^#[0-9a-f]{6}$/.test(s) ? s : null;
}
// #rrggbb → [r, g, b] 三元组
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
// RGB → HSL（h: 0-360, s: 0-100, l: 0-100）
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0;
  let s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r)
      h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g)
      h = (b - r) / d + 2;
    else
      h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s * 100, l * 100];
}
// HSL → #rrggbb（h: 0-360, s/l: 0-100），自动归一化 hue
function hslToHex(h, s, l) {
  h = (h % 360 + 360) % 360;
  s /= 100;
  l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(h / 60 % 2 - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const to = (v) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return "#" + to(r) + to(g) + to(b);
}
// 从强调色派生 CSS 变量色阶（ac/hi/deep/text/ac2 + rgb 字符串），默认色直接返回预设
function accentScale(hex) {
  const base = normHex(hex) || DEFAULT_ACCENT;
  if (base === DEFAULT_ACCENT) {
    return {
      ac: "#6366f1",
      hi: "#818cf8",
      deep: "#4f46e5",
      text: "#c7d2fe",
      ac2: "#06b6d4",
      rgb: "99, 102, 241",
      rgb2: "6, 182, 212"
    };
  }
  const [h, s, l] = rgbToHsl(...hexToRgb(base));
  const cl = (v, lo, hi2) => Math.max(lo, Math.min(hi2, v));
  const h2 = (h + 308) % 360;
  return {
    ac: base,
    hi: hslToHex(h, s, cl(l + 8, 60, 92)),
    deep: hslToHex(h, cl(s - 4, 30, 100), cl(l - 12, 28, 60)),
    text: hslToHex(h, s, cl(l + 21, 70, 90)),
    ac2: hslToHex(h2, s, cl(l, 35, 70)),
    rgb: hexToRgb(base).join(", "),
    rgb2: hexToRgb(hslToHex(h2, s, cl(l, 35, 70))).join(", ")
  };
}
// 读取当前强调色（storage 无值返回 DEFAULT_ACCENT）
function getAccent() {
  return normHex(readRaw(ACCENT_KEY, DEFAULT_ACCENT)) || DEFAULT_ACCENT;
}
// 应用强调色到 document.documentElement CSS 变量（--ac/--ac-hi/--ac-deep/...）
function applyAccent(hex) {
  try {
    const sc = accentScale(hex);
    const st = document.documentElement.style;
    st.setProperty("--ac", sc.ac);
    st.setProperty("--ac-hi", sc.hi);
    st.setProperty("--ac-deep", sc.deep);
    st.setProperty("--ac-text", sc.text);
    st.setProperty("--ac-2", sc.ac2);
    st.setProperty("--ac-rgb", sc.rgb);
    st.setProperty("--ac2-rgb", sc.rgb2);
  } catch (e) {
  }
}
// 设置强调色（存储 + 应用），返回实际生效色
function setAccent(hex) {
  const n = normHex(hex);
  if (n) {
    writeRaw(ACCENT_KEY, n);
    applyAccent(n);
  }
  return getAccent();
}
// 预览强调色（仅应用不存储），用于色板面板悬停预览
function previewAccent(hex) {
  applyAccent(hex);
}
// 当前强调色的 rgba() 字符串
function accentRgba(alpha) {
  const [r, g, b] = hexToRgb(getAccent());
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
// 读取 uni storage 原始值，空/异常返回 fallback
function readRaw(key, fallback) {
  try {
    const v = uni.getStorageSync(key);
    return v === "" || v == null ? fallback : v;
  } catch (e) {
    return fallback;
  }
}
// 写入 uni storage 原始值（异常静默）
function writeRaw(key, v) {
  try {
    uni.setStorageSync(key, v);
  } catch (e) {
  }
}
// 读取主题（仅 dark），非法值回退 dark
function getSkin() {
  const v = readRaw(SKIN_KEY, "dark");
  return SKIN_OPTS.some((o) => o.key === v) ? v : "dark";
}
// 解析后主题（当前等同 getSkin，保留供未来系统主题扩展）
function resolvedSkin() {
  return getSkin();
}
// 应用主题到 document.documentElement.dataset.skin
function applySkin() {
  try {
    document.documentElement.dataset.skin = "dark";
  } catch (e) {
  }
}
// 监听系统主题变化（预留，当前主题仅 dark）
function watchSystemSkin() {
}
// 设置主题（当前仅写死 dark），返回生效值
function setSkin(skin) {
  writeRaw(SKIN_KEY, "dark");
  applySkin();
  return getSkin();
}
const _refreshListeners = /* @__PURE__ */ new Set();
const LEGACY_REFRESH_KEYS = ["whbis:line-refresh-sec", "whbis:map-refresh-sec"];
// 刷新间隔标准化：仅允许 0/15/20/30 秒，非法回退 15
function normalizeRefreshSec(sec) {
  const v = Number(sec);
  return REFRESH_DEFAULT_OPTS.includes(v) ? v : 15;
}
// 读取刷新间隔：优先新键，其次旧键迁移，最后默认 15 秒
function getRefreshSec() {
  const raw = readRaw(REFRESH_KEY, "");
  if (raw !== "" && raw != null)
    return normalizeRefreshSec(raw);
  for (const key of LEGACY_REFRESH_KEYS) {
    const old = readRaw(key, "");
    if (old !== "" && old != null) {
      const v = normalizeRefreshSec(old);
      writeRaw(REFRESH_KEY, v);
      return v;
    }
  }
  return 15;
}
// 设置刷新间隔（同时写新旧键），通知所有监听器，返回生效值
function setRefreshSec(sec) {
  const v = normalizeRefreshSec(sec);
  writeRaw(REFRESH_KEY, v);
  LEGACY_REFRESH_KEYS.forEach((key) => writeRaw(key, v));
  _refreshListeners.forEach((cb) => {
    try {
      cb(v);
    } catch (e) {
    }
  });
  return v;
}
// 监听刷新间隔变化，返回取消订阅函数
function onRefreshSecChange(cb) {
  if (typeof cb !== "function")
    return () => {
    };
  _refreshListeners.add(cb);
  return () => _refreshListeners.delete(cb);
}
const getRefreshDefault = getRefreshSec;
const setRefreshDefault = setRefreshSec;
const COPY_MODE_OPTS = [
  { key: "text", label: "\u590D\u5236\u4E3A\u7EAF\u6587\u672C", short: "\u6587\u672C", note: "TSV \u8868\u683C\uFF0C\u53EF\u7C98\u8FDB Excel" },
  { key: "excel", label: "\u5BFC\u51FA\u4E3A Excel \u6587\u4EF6", short: "Excel", note: "\u4E0B\u8F7D .xlsx \u6587\u4EF6\uFF0CExcel / WPS \u53EF\u76F4\u63A5\u6253\u5F00" },
  { key: "image", label: "\u5BFC\u51FA\u4E3A\u56FE\u7247\u6587\u4EF6", short: "\u56FE\u7247", note: "\u4E0B\u8F7D .png \u56FE\u7247\uFF0C\u5E26\u751F\u6210\u65F6\u95F4\uFF0C\u624B\u673A\u540C\u6837\u53EF\u7528" }
];
// 复制模式标准化：仅允许 text/excel/image，非法回退 text
function normalizeCopyMode(v) {
  return COPY_MODE_OPTS.some((o) => o.key === v) ? v : "text";
}
// 读取复制模式（默认 text）
function getCopyMode() {
  return normalizeCopyMode(readRaw(COPY_MODE_KEY, "text"));
}
const _copyListeners = /* @__PURE__ */ new Set();
// 设置复制模式，通知所有监听器，返回生效值
function setCopyMode(key) {
  const v = normalizeCopyMode(key);
  writeRaw(COPY_MODE_KEY, v);
  _copyListeners.forEach((cb) => {
    try {
      cb(v);
    } catch (e) {
    }
  });
  return v;
}
// 监听复制模式变化，返回取消订阅函数
function onCopyModeChange(cb) {
  if (typeof cb !== "function")
    return () => {
    };
  _copyListeners.add(cb);
  return () => _copyListeners.delete(cb);
}
// 读取用户个人资料（显示名等），异常返回 {}
function readProfile() {
  let v;
  try {
    v = uni.getStorageSync(PROFILE_KEY);
  } catch (e) {
    return {};
  }
  if (!v)
    return {};
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch (e) {
      return {};
    }
  }
  return v && typeof v === "object" ? v : {};
}
// 获取账号显示名（未设置返回空字符串）
function getDisplayName(account) {
  const row = readProfile()[normAccount(account)];
  return row && row.name || "";
}
// 设置账号显示名（≤16 字符，空值删除 name 字段），返回实际生效名
function setDisplayName(account, name) {
  const n = String(name == null ? "" : name).trim().slice(0, 16);
  const k = normAccount(account);
  if (!k)
    return "";
  const p = readProfile();
  if (n)
    p[k] = { ...p[k] || {}, name: n };
  else if (p[k]) {
    delete p[k].name;
    if (!Object.keys(p[k]).length)
      delete p[k];
  }
  writeRaw(PROFILE_KEY, p);
  return n;
}
const FONT_KEY = "whbis:ui-font";
const DEFAULT_FONT = "system";
const BASE_FONT_STACK = "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'HarmonyOS Sans SC', 'Source Han Sans CN', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FS5 = "https://cdn.jsdelivr.net/npm/@fontsource/";
const LGW = "https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/";
const LGW_LITE = "https://cdn.jsdelivr.net/npm/lxgw-wenkai-lite-webfont@1.6.0/";
const LGW_SCREEN = "https://cdn.jsdelivr.net/npm/lxgw-wenkai-screen-webfont@1.6.0/";
const MISANS = "https://cdn.jsdelivr.net/npm/misans@5.0.0/lib/Normal/";
const HARMONY = "https://cdn.jsdelivr.net/npm/harmonyos-sans-sc-webfont-splitted@1.1.0/dist/";
const CNFS = "https://cdn.jsdelivr.net/npm/";
const FONT_OPTS = [
  { key: "system", label: "\u7CFB\u7EDF\u9ED8\u8BA4", note: "\u8DDF\u968F\u7CFB\u7EDF \xB7 \u96F6\u52A0\u8F7D", family: "", css: [] },
  {
    key: "wenkai",
    label: "\u971E\u9E5C\u6587\u6977",
    note: "\u6977\u4F53 \xB7 \u6E29\u6DA6\u6613\u8BFB",
    family: "'LXGW WenKai'",
    css: [LGW + "lxgwwenkai-regular.css", LGW + "lxgwwenkai-bold.css"]
  },
  {
    key: "wenkai-screen",
    label: "\u971E\u9E5C\u6587\u6977\xB7\u5C4F\u663E",
    note: "\u52A0\u7C97\u4F18\u5316 \xB7 \u66F4\u9002\u5408\u5C4F\u5E55",
    family: "'LXGW WenKai Screen'",
    css: [LGW_SCREEN + "lxgwwenkaiscreen.css", LGW_SCREEN + "lxgwwenkaiscreenr.css"]
  },
  {
    key: "wenkai-lite",
    label: "\u971E\u9E5C\u6587\u6977\xB7\u7CBE\u7B80",
    note: "\u8F7B\u91CF\u7248 \xB7 \u52A0\u8F7D\u66F4\u5FEB",
    family: "'LXGW WenKai Lite'",
    css: [LGW_LITE + "lxgwwenkailite-regular.css", LGW_LITE + "lxgwwenkailite-bold.css"]
  },
  {
    key: "noto-sans",
    label: "\u601D\u6E90\u9ED1\u4F53",
    note: "\u73B0\u4EE3\u9ED1\u4F53 \xB7 \u7AEF\u6B63",
    family: "'Noto Sans SC'",
    css: [FS5 + "noto-sans-sc@5.1.0/400.css", FS5 + "noto-sans-sc@5.1.0/500.css", FS5 + "noto-sans-sc@5.1.0/700.css"]
  },
  {
    key: "noto-serif",
    label: "\u601D\u6E90\u5B8B\u4F53",
    note: "\u886C\u7EBF\u5B8B\u4F53 \xB7 \u6587\u827A",
    family: "'Noto Serif SC'",
    css: [FS5 + "noto-serif-sc@5.1.0/400.css", FS5 + "noto-serif-sc@5.1.0/700.css"]
  },
  {
    key: "misans",
    label: "MiSans \u5C0F\u7C73",
    note: "\u73B0\u4EE3\u9ED1\u4F53 \xB7 \u5927\u6C14",
    family: "'MiSans'",
    css: [MISANS + "MiSans-Regular.min.css", MISANS + "MiSans-Medium.min.css", MISANS + "MiSans-Bold.min.css"]
  },
  {
    key: "harmony",
    label: "\u9E3F\u8499\u9ED1\u4F53",
    note: "HarmonyOS \xB7 \u79D1\u6280\u611F",
    family: "'HarmonyOS Sans SC'",
    css: [HARMONY + "Regular.css", HARMONY + "Medium.css", HARMONY + "Bold.css"]
  },
  {
    key: "neo-xihei",
    label: "\u971E\u9E5C\u65B0\u6670\u9ED1",
    note: "\u5C4F\u5E55\u9ED1\u4F53 \xB7 \u6E05\u6670\u5927\u6C14",
    family: "'LXGW Neo XiHei'",
    css: [CNFS + "cn-fontsource-lxgw-neo-xi-hei-regular@1.0.1/font.css"]
  },
  {
    key: "xiaowei",
    label: "\u7AD9\u9177\u5C0F\u8587\u4F53",
    note: "\u590D\u53E4\u5B8B\u4F53 \xB7 \u79C0\u6C14",
    family: "'ZCOOL XiaoWei'",
    css: [FS5 + "zcool-xiaowei@5.1.0/400.css"]
  },
  {
    key: "qingke",
    label: "\u7AD9\u9177\u5E86\u79D1\u9EC4\u6CB9\u4F53",
    note: "\u5706\u6DA6\u7C97\u4F53 \xB7 \u6807\u9898\u611F",
    family: "'ZCOOL QingKe HuangYou'",
    css: [FS5 + "zcool-qingke-huangyou@5.1.0/400.css"]
  },
  {
    key: "kuaile",
    label: "\u7AD9\u9177\u5FEB\u4E50\u4F53",
    note: "\u5706\u6DA6\u624B\u5199 \xB7 \u6D3B\u6CFC",
    family: "'ZCOOL KuaiLe'",
    css: [FS5 + "zcool-kuaile@5.1.0/400.css"]
  },
  {
    key: "mashan",
    label: "\u9A6C\u5584\u653F\u6977\u4E66",
    note: "\u6BDB\u7B14\u6977\u4E66 \xB7 \u98D8\u9038",
    family: "'Ma Shan Zheng'",
    css: [FS5 + "ma-shan-zheng@5.1.0/400.css"]
  },
  {
    key: "longcang",
    label: "\u9F99\u85CF\u4F53",
    note: "\u884C\u4E66\u624B\u5199 \xB7 \u6D12\u8131",
    family: "'Long Cang'",
    css: [FS5 + "long-cang@5.1.0/400.css"]
  },
  {
    key: "zhimang",
    label: "\u5FD7\u83BD\u884C\u4E66",
    note: "\u884C\u8349 \xB7 \u6D12\u8131\u5954\u653E",
    family: "'Zhi Mang Xing'",
    css: [FS5 + "zhi-mang-xing@5.1.0/400.css"]
  },
  {
    key: "liujian",
    label: "\u67F3\u5EFA\u6BDB\u8349",
    note: "\u8349\u4E66 \xB7 \u5199\u610F",
    family: "'Liu Jian Mao Cao'",
    css: [FS5 + "liu-jian-mao-cao@5.1.0/400.css"]
  },
  {
    key: "smiley",
    label: "\u5F97\u610F\u9ED1",
    note: "\u6F6E\u6D41\u6807\u9898 \xB7 \u52A8\u611F",
    family: "'Smiley Sans Oblique'",
    css: [CNFS + "cn-fontsource-smiley-sans-oblique-regular@1.0.1/font.css"]
  },
  {
    key: "dingtalk",
    label: "\u9489\u9489\u8FDB\u6B65\u4F53",
    note: "\u6807\u9898\u611F \xB7 \u73B0\u4EE3",
    family: "'DingTalk JinBuTi'",
    css: [CNFS + "cn-fontsource-ding-talk-jin-bu-ti-regular@1.0.3/font.css"]
  },
  {
    key: "noto-sans-hinted",
    label: "\u601D\u6E90\u67D4\u9ED1",
    note: "\u67D4\u6DA6\u9ED1\u4F53 \xB7 \u8212\u9002\u6613\u8BFB",
    family: "'Noto Sans SC Hinted'",
    css: [FS5 + "noto-sans-sc-hinted@5.2.0/400.css", FS5 + "noto-sans-sc-hinted@5.2.0/700.css"]
  },
  {
    key: "lobster-two",
    label: "\u6D1B\u65AF\u7279\u4F53",
    note: "\u590D\u53E4\u624B\u5199\u6807\u9898 \xB7 \u9192\u76EE",
    family: "'Lobster Two'",
    css: [FS5 + "lobster-two@5.1.0/400.css"]
  },
  // 新增 11 档：现代宋体、行书、标题体 + 英文手写/装饰体
  {
    key: "noto-serif-lacuna",
    label: "\u601D\u6E90\u4EFF\u5B8B",
    note: "\u5178\u96C5\u5B8B\u4F53 \xB7 \u5370\u5237\u54C1\u8D28\u611F",
    family: "'Noto Serif SC'",
    css: [FS5 + "noto-serif-sc@5.1.0/400.css", FS5 + "noto-serif-sc@5.1.0/700.css"]
  },
  {
    key: "zcool-jingnv",
    label: "\u7AD9\u9177\u9759\u5973\u4F53",
    note: "\u79C0\u6C14\u624B\u5199 \xB7 \u8F7B\u76C8",
    family: "'ZCOOL JingNiTi'",
    css: [FS5 + "zcool-jing-ni-ti@5.1.0/400.css"]
  },
  {
    key: "zcool-wenyi",
    label: "\u7AD9\u9177\u6587\u827A\u4F53",
    note: "\u6E05\u65B0\u624B\u5199 \xB7 \u6587\u827A\u8303",
    family: "'ZCOOL WenYiTi'",
    css: [FS5 + "zcool-wen-yi-ti@5.1.0/400.css"]
  },
  {
    key: "zcool-gaoduanhei",
    label: "\u7AD9\u9177\u9AD8\u7AEF\u9ED1",
    note: "\u7C97\u72B7\u6807\u9898 \xB7 \u529B\u91CF\u611F",
    family: "'ZCOOL GaoDuanHei'",
    css: [FS5 + "zcool-gao-duan-hei@5.1.0/400.css"]
  },
  {
    key: "zcool-wenyihei",
    label: "\u7AD9\u9177\u6587\u827A\u9ED1",
    note: "\u5706\u6DA6\u9ED1\u4F53 \xB7 \u4EB2\u5207",
    family: "'ZCOOL WenYiHei'",
    css: [FS5 + "zcool-wen-yi-hei@5.1.0/400.css"]
  },
  {
    key: "chen-changqing",
    label: "\u9648\u7545\u60C5\u4F53",
    note: "\u624B\u5199\u884C\u6977 \xB7 \u98D8\u9038",
    family: "'Chen Chang Qing Ti'",
    css: [FS5 + "chen-chang-qing-ti@5.1.0/400.css"]
  },
  {
    key: "caomengyingti",
    label: "\u8349\u840C\u8424\u4F53",
    note: "\u53EF\u7231\u624B\u5199 \xB7 \u4FCF\u76AE",
    family: "'Caomeng Yingti'",
    css: [FS5 + "caomeng-ying-ti@1.0.0/font.css"]
  },
  {
    key: "amatic",
    label: "Amatic SC",
    note: "\u7EC6\u7626\u624B\u5199\u82F1\u6587 \xB7 \u6807\u9898",
    family: "'Amatic SC'",
    css: [FS5 + "amatic-sc@5.3.0/400.css", FS5 + "amatic-sc@5.3.0/700.css"]
  },
  {
    key: "caveat",
    label: "Caveat",
    note: "\u7F8E\u5F0F\u624B\u5199\u82F1\u6587 \xB7 \u81EA\u7136",
    family: "'Caveat'",
    css: [FS5 + "caveat@5.3.0/400.css", FS5 + "caveat@5.3.0/700.css"]
  },
  {
    key: "pacifico",
    label: "Pacifico",
    note: "\u6D41\u7545\u82F1\u6587\u624B\u5199 \xB7 \u7ECF\u5178",
    family: "'Pacifico'",
    css: [FS5 + "pacifico@4.0.0/400.css"]
  },
  // 续增 10 档：圆体 / 英文无衬线 / 等宽 / 英文草书 / 中文圆润
  {
    key: "zcool-round",
    label: "\u7AD9\u9177\u5FEB\u4E50\u9ED1",
    note: "\u5706\u6DA6\u53EF\u7231 \xB7 \u4EB2\u5207\u6807\u9898",
    family: "'ZCOOL KuaiLe Hei'",
    css: [FS5 + "zcool-kuaile-hei@1.0.0/400.css"]
  },
  {
    key: "noto-sans-rounded",
    label: "\u601D\u6E90\u5706\u4F53",
    note: "\u67D4\u548C\u5706\u4F53 \xB7 \u53CB\u597D",
    family: "'Noto Sans SC Rounded'",
    css: [FS5 + "noto-sans-sc-rounded@1.0.0/400.css", FS5 + "noto-sans-sc-rounded@1.0.0/700.css"]
  },
  {
    key: "fira-code",
    label: "Fira Code",
    note: "\u7B49\u5BBD\u7F16\u7A0B \xB7 \u8FDE\u5B57\u53CB\u597D",
    family: "'Fira Code'",
    css: [FS5 + "fira-code@7.3.0/400.css", FS5 + "fira-code@7.3.0/500.css", FS5 + "fira-code@7.3.0/700.css"]
  },
  {
    key: "doto-mono",
    label: "Doto Mono",
    note: "\u51E0\u4F55\u7B49\u5BBD \xB7 \u79D1\u6280\u611F",
    family: "'Doto Mono'",
    css: [FS5 + "doto-mono@1.0.0/400.css", FS5 + "doto-mono@1.0.0/700.css"]
  },
  {
    key: "roboto-slab",
    label: "Roboto Slab",
    note: "\u7A33\u91CD\u886C\u7EBF\u82F1\u6587 \xB7 \u6807\u9898",
    family: "'Roboto Slab'",
    css: [FS5 + "roboto-slab@5.3.0/400.css", FS5 + "roboto-slab@5.3.0/700.css"]
  },
  {
    key: "playfair",
    label: "Playfair Display",
    note: "\u65F6\u5C1A\u886C\u7EBF\u82F1\u6587 \xB7 \u4F18\u96C5",
    family: "'Playfair Display'",
    css: [FS5 + "playfair-display@5.3.0/400.css", FS5 + "playfair-display@5.3.0/700.css"]
  },
  {
    key: "lobster",
    label: "Lobster",
    note: "\u7F8E\u5F0F\u590D\u53E4\u82F1\u6587 \xB7 \u9192\u76EE",
    family: "'Lobster'",
    css: [FS5 + "lobster@4.0.0/400.css"]
  },
  {
    key: "great-vibes",
    label: "Great Vibes",
    note: "\u534E\u4E3D\u82F1\u6587\u82B1\u4F53 \xB7 \u6D6A\u6F2B",
    family: "'Great Vibes'",
    css: [FS5 + "great-vibes@4.0.0/400.css"]
  },
  {
    key: "ma-shan-zheng-cursive",
    label: "\u9A6C\u5584\u653F\u884C\u6977",
    note: "\u6BDB\u7B14\u884C\u6977 \xB7 \u98D8\u9038\u7075\u52A8",
    family: "'Ma Shan Zheng'",
    css: [FS5 + "ma-shan-zheng@5.1.0/400.css"]
  },
  {
    key: "noto-serif-cafeteria",
    label: "\u601D\u6E90\u5B8B\u4F53\xB7\u9910\u5DFE",
    note: "\u5178\u96C5\u5B8B\u4F53 \xB7 \u6587\u827A\u6742\u5FD7\u98CE",
    family: "'Noto Serif JP'",
    css: [FS5 + "noto-serif-jp@5.1.0/400.css", FS5 + "noto-serif-jp@5.1.0/700.css"]
  },
  // 续增 12 档：几何无衬线 / 现代衬线 / 英文手写艺术 / 装饰粗体 / 斜体衬线
  {
    key: "rubik",
    label: "Rubik",
    note: "\u51E0\u4F55\u65E0\u886C\u7EBF\u82F1\u6587 \xB7 \u73B0\u4EE3\u6E05\u723D",
    family: "'Rubik'",
    css: [FS5 + "rubik@5.3.0/400.css", FS5 + "rubik@5.3.0/500.css", FS5 + "rubik@5.3.0/700.css"]
  },
  {
    key: "merriweather",
    label: "Merriweather",
    note: "\u539A\u91CD\u886C\u7EBF\u82F1\u6587 \xB7 \u957F\u6587\u8212\u9002",
    family: "'Merriweather'",
    css: [FS5 + "merriweather@4.0.0/400.css", FS5 + "merriweather@4.0.0/700.css"]
  },
  {
    key: "montserrat",
    label: "Montserrat",
    note: "\u90FD\u5E02\u65E0\u886C\u7EBF\u82F1\u6587 \xB7 \u767E\u642D",
    family: "'Montserrat'",
    css: [FS5 + "montserrat@5.3.0/400.css", FS5 + "montserrat@5.3.0/500.css", FS5 + "montserrat@5.3.0/700.css"]
  },
  {
    key: "lato",
    label: "Lato",
    note: "\u7A33\u91CD\u65E0\u886C\u7EBF\u82F1\u6587 \xB7 \u4E13\u4E1A\u611F",
    family: "'Lato'",
    css: [FS5 + "lato@3.0.0/400.css", FS5 + "lato@3.0.0/700.css"]
  },
  {
    key: "bebas-neue",
    label: "Bebas Neue",
    note: "\u8D85\u7C97\u4F53\u5927\u5199\u82F1\u6587 \xB7 \u6D77\u62A5\u611F",
    family: "'Bebas Neue'",
    css: [FS5 + "bebas-neue@1.0.0/400.css"]
  },
  {
    key: "raleway",
    label: "Raleway",
    note: "\u4F18\u96C5\u7EA4\u7EC6\u82F1\u6587 \xB7 \u65F6\u5C1A",
    family: "'Raleway'",
    css: [FS5 + "raleway@5.3.0/300.css", FS5 + "raleway@5.3.0/400.css", FS5 + "raleway@5.3.0/700.css"]
  },
  {
    key: "oswald",
    label: "Oswald",
    note: "\u538B\u7F29\u65E0\u886C\u7EBF\u82F1\u6587 \xB7 \u65B0\u95FB\u6807\u9898",
    family: "'Oswald'",
    css: [FS5 + "oswald@5.3.0/400.css", FS5 + "oswald@5.3.0/700.css"]
  },
  {
    key: "dancing-script",
    label: "Dancing Script",
    note: "\u6D41\u7545\u82F1\u6587\u8349\u4E66 \xB7 \u6D6A\u6F2B",
    family: "'Dancing Script'",
    css: [FS5 + "dancing-script@4.0.0/400.css"]
  },
  {
    key: "indie-flower",
    label: "Indie Flower",
    note: "\u968F\u6027\u82F1\u6587\u624B\u5199 \xB7 \u8F7B\u677E",
    family: "'Indie Flower'",
    css: [FS5 + "indie-flower@1.0.0/400.css"]
  },
  {
    key: "permanent-marker",
    label: "Permanent Marker",
    note: "\u9A6C\u514B\u7B14\u82F1\u6587 \xB7 \u6D82\u9E26\u611F",
    family: "'Permanent Marker'",
    css: [FS5 + "permanent-marker@1.0.0/400.css"]
  },
  {
    key: "special-elite",
    label: "Special Elite",
    note: "\u590D\u53E4\u6253\u5B57\u673A\u82F1\u6587 \xB7 \u6000\u65E7",
    family: "'Special Elite'",
    css: [FS5 + "special-elite@1.0.0/400.css"]
  },
  {
    key: "pt-sans",
    label: "PT Sans",
    note: "\u4FC4\u5F0F\u65E0\u886C\u7EBF\u82F1\u6587 \xB7 \u7AEF\u5E84",
    family: "'PT Sans'",
    css: [FS5 + "pt-sans@8.400/css.css"]
  },
  {
    key: "pt-serif",
    label: "PT Serif",
    note: "\u4FC4\u5F0F\u886C\u7EBF\u82F1\u6587 \xB7 \u7ECF\u5178",
    family: "'PT Serif'",
    css: [FS5 + "pt-serif@8.400/css.css"]
  },
  // ── 饱满圆融新增 22 档 ──────────────────────────
  {
    key: "nunito",
    label: "Nunito",
    note: "\u51E0\u4F55\u5706\u4F53 \xB7 \u67D4\u548C\u9971\u6EE1",
    family: "'Nunito'",
    css: [FS5 + "nunito@5.3.0/400.css", FS5 + "nunito@5.3.0/700.css"]
  },
  {
    key: "nunito-sans",
    label: "Nunito Sans",
    note: "\u5706\u6DA6\u65E0\u886C\u7EBF \xB7 \u73B0\u4EE3\u6E05\u723D",
    family: "'Nunito Sans'",
    css: [FS5 + "nunito-sans@5.3.0/400.css", FS5 + "nunito-sans@5.3.0/700.css"]
  },
  {
    key: "quicksand",
    label: "Quicksand",
    note: "\u5706\u6DA6\u65E0\u886C\u7EBF \xB7 \u67D4\u548C\u53CB\u597D",
    family: "'Quicksand'",
    css: [FS5 + "quicksand@5.3.0/400.css", FS5 + "quicksand@5.3.0/700.css"]
  },
  {
    key: "varela-round",
    label: "Varela Round",
    note: "\u6781\u7B80\u5706\u4F53 \xB7 \u5E72\u51C0\u5229\u843D",
    family: "'Varela Round'",
    css: [FS5 + "varela-round@4.0.0/400.css"]
  },
  {
    key: "comfortaa",
    label: "Comfortaa",
    note: "\u51E0\u4F55\u5706\u4F53 \xB7 \u6E29\u6696\u8212\u9002",
    family: "'Comfortaa'",
    css: [FS5 + "comfortaa@5.3.0/400.css", FS5 + "comfortaa@5.3.0/700.css"]
  },
  {
    key: "baloo-2",
    label: "Baloo 2",
    note: "\u5706\u6DA6\u7C97\u4F53 \xB7 \u6807\u9898\u611F\u5F3A",
    family: "'Baloo 2'",
    css: [FS5 + "baloo-2@5.3.0/400.css", FS5 + "baloo-2@5.3.0/700.css"]
  },
  {
    key: "fredoka-one",
    label: "Fredoka One",
    note: "\u5706\u6DA6\u7C97\u4F53 \xB7 \u6D3B\u6CFC\u9192\u76EE",
    family: "'Fredoka One'",
    css: [FS5 + "fredoka-one@5.3.0/400.css"]
  },
  {
    key: "bubblegum-sans",
    label: "Bubblegum Sans",
    note: "\u5706\u6DA6\u8F6F\u4F53 \xB7 \u4EB2\u5207\u53EF\u7231",
    family: "'Bubblegum Sans'",
    css: [FS5 + "bubblegum-sans@4.0.0/400.css"]
  },
  {
    key: "chewy",
    label: "Chewy",
    note: "\u539A\u5B9E\u5706\u4F53 \xB7 \u9971\u6EE1\u6709\u529B",
    family: "'Chewy'",
    css: [FS5 + "chewy@4.0.0/400.css"]
  },
  {
    key: "chakra-petch",
    label: "Chakra Petch",
    note: "\u51E0\u4F55\u5706\u89D2 \xB7 \u79D1\u6280\u611F",
    family: "'Chakra Petch'",
    css: [FS5 + "chakra-petch@5.3.0/400.css", FS5 + "chakra-petch@5.3.0/700.css"]
  },
  {
    key: "hind",
    label: "Hind",
    note: "\u5706\u6DA6\u65E0\u886C\u7EBF \xB7 \u73B0\u4EE3\u5E73\u8861",
    family: "'Hind'",
    css: [FS5 + "hind@5.3.0/400.css", FS5 + "hind@5.3.0/700.css"]
  },
  {
    key: "mada",
    label: "Mada",
    note: "\u51E0\u4F55\u5706\u4F53 \xB7 \u7B80\u6D01\u6709\u529B",
    family: "'Mada'",
    css: [FS5 + "mada@5.3.0/400.css", FS5 + "mada@5.3.0/700.css"]
  },
  {
    key: "tajawal",
    label: "Tajawal",
    note: "\u51E0\u4F55\u5706\u4F53 \xB7 \u4F18\u96C5\u7AEF\u5E84",
    family: "'Tajawal'",
    css: [FS5 + "tajawal@5.3.0/400.css", FS5 + "tajawal@5.3.0/700.css"]
  },
  {
    key: "almarai",
    label: "Almarai",
    note: "\u5706\u6DA6\u65E0\u886C\u7EBF \xB7 \u6E29\u548C\u8212\u9002",
    family: "'Almarai'",
    css: [FS5 + "almarai@5.3.0/400.css", FS5 + "almarai@5.3.0/700.css"]
  },
  {
    key: "boogaloo",
    label: "Boogaloo",
    note: "\u5706\u6DA6\u624B\u5199 \xB7 \u8F7B\u677E\u6709\u8DA3",
    family: "'Boogaloo'",
    css: [FS5 + "boogaloo@5.3.0/400.css"]
  },
  {
    key: "bungee",
    label: "Bungee",
    note: "\u5706\u6DA6\u7C97\u4F53 \xB7 \u539A\u91CD\u6709\u529B",
    family: "'Bungee'",
    css: [FS5 + "bungee@5.3.0/400.css"]
  },
  {
    key: "passion-one",
    label: "Passion One",
    note: "\u5706\u6DA6\u7C97\u4F53 \xB7 \u9192\u76EE\u6709\u529B",
    family: "'Passion One'",
    css: [FS5 + "passion-one@5.3.0/400.css", FS5 + "passion-one@5.3.0/700.css"]
  },
  {
    key: "cabin-sketch",
    label: "Cabin Sketch",
    note: "\u5706\u6DA6\u8349\u56FE \xB7 \u6709\u4E2A\u6027",
    family: "'Cabin Sketch'",
    css: [FS5 + "cabin-sketch@5.3.0/400.css", FS5 + "cabin-sketch@5.3.0/700.css"]
  },
  {
    key: "patrick-hand",
    label: "Patrick Hand",
    note: "\u5706\u6DA6\u624B\u5199 \xB7 \u67D4\u548C\u6613\u8BFB",
    family: "'Patrick Hand'",
    css: [FS5 + "patrick-hand@5.3.0/400.css"]
  },
  {
    key: "jua",
    label: "Jua",
    note: "\u97E9\u6587\u5706\u4F53 \xB7 \u9971\u6EE1\u67D4\u548C",
    family: "'Jua'",
    css: [FS5 + "jua@4.0.0/400.css"]
  },
  {
    key: "single-day",
    label: "Single Day",
    note: "\u97E9\u6587\u5706\u4F53 \xB7 \u7B80\u6D01\u9971\u6EE1",
    family: "'Single Day'",
    css: [FS5 + "single-day@5.3.1/400.css"]
  },
  {
    key: "do-hyeon",
    label: "Do Hyeon",
    note: "\u97E9\u6587\u5706\u4F53 \xB7 \u73B0\u4EE3\u6709\u529B",
    family: "'Do Hyeon'",
    css: [FS5 + "do-hyeon@4.0.0/400.css"]
  },
  // ── 圆体扩充（2026-11-24）──
  // 中文圆体：cn-fontsource 分片的免费商用圆体，字形圆润、适合屏幕正文与标题
  {
    key: "cn-round-youshe",
    label: "\u4F18\u8BBE\u5706\u4F53",
    note: "\u4E2D\u6587\u5706\u4F53 \xB7 \u73B0\u4EE3\u5706\u6DA6",
    family: "'Youshe Round'",
    css: [CNFS + "cn-fontsource-youshe-round-tianti@1.0.1/font.css"]
  },
  {
    key: "cn-round-alimama",
    label: "\u963F\u91CC\u5988\u5988\u65B9\u5706",
    note: "\u4E2D\u6587\u5706\u4F53 \xB7 \u51E0\u4F55\u65B9\u6B63",
    family: "'Alimama FangYuanTi VF'",
    css: [CNFS + "cn-fontsource-alimama-fangyuan-ti-vf@1.0.1/font.css"]
  },
  {
    key: "cn-round-hanzi",
    label: "\u6C49\u5B57\u5706\u4F53",
    note: "\u4E2D\u6587\u5706\u4F53 \xB7 \u6E29\u6DA6\u9971\u6EE1",
    family: "'Hanzi Round SC'",
    css: [CNFS + "cn-fontsource-hanzi-round-sc@1.0.1/font.css"]
  },
  {
    key: "cn-round-zcool",
    label: "\u7AD9\u9177\u5706\u4F53",
    note: "\u4E2D\u6587\u5706\u4F53 \xB7 \u5706\u6DA6\u6D3B\u6CFC",
    family: "'ZCOOL KuaiLe'",
    css: [FS5 + "zcool-kuaile@5.1.0/400.css"]
  },
  // 英文圆体：fontsource 几何/柔和圆体，补足多语言混排场景
  {
    key: "en-round-quicksand",
    label: "Quicksand",
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u8F7B\u76C8\u51E0\u4F55",
    family: "'Quicksand'",
    css: [FS5 + "quicksand@5.2.0/400.css", FS5 + "quicksand@5.2.0/700.css"]
  },
  {
    key: "en-round-nunito-sans",
    label: "Nunito Sans",
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u6613\u8BFB\u6B63\u6587",
    family: "'Nunito Sans'",
    css: [FS5 + "nunito-sans@5.1.0/400.css", FS5 + "nunito-sans@5.1.0/700.css"]
  },
  {
    key: "en-round-muli",
    label: "Muli",
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u7B80\u6D01\u5706\u6DA6",
    family: "'Muli'",
    css: [FS5 + "muli@4.0.0/400.css", FS5 + "muli@4.0.0/700.css"]
  },
  {
    key: "en-round-sniglet",
    label: "Sniglet",
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u5706\u6DA6\u53EF\u7231",
    family: "'Sniglet'",
    css: [FS5 + "sniglet@4.0.0/400.css"]
  },
  {
    key: "en-round-baloo",
    label: "Baloo 2",
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u9971\u6EE1\u53CB\u597D",
    family: "'Baloo 2'",
    css: [FS5 + "baloo-2@5.1.0/400.css", FS5 + "baloo-2@5.1.0/700.css"]
  },
  {
    key: "en-round-hind",
    label: "Hind",
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u67D4\u548C\u73B0\u4EE3",
    family: "'Hind'",
    css: [FS5 + "hind@5.1.0/400.css", FS5 + "hind@5.1.0/700.css"]
  },
  // ── 字体扩充（2026-11-27）：英文几何 / 衬线 / 等宽 / 展示 + 中文标题体 ──
  // 英文无衬线（几何 / 人文）
  { key: "en-outfit", label: "Outfit", note: "\u51E0\u4F55\u65E0\u886C\u7EBF \xB7 \u73B0\u4EE3\u6E05\u723D", family: "'Outfit'", css: [FS5 + "outfit@5.2.0/400.css", FS5 + "outfit@5.2.0/700.css"] },
  { key: "en-urbanist", label: "Urbanist", note: "\u51E0\u4F55\u65E0\u886C\u7EBF \xB7 \u90FD\u5E02\u611F", family: "'Urbanist'", css: [FS5 + "urbanist@5.2.0/400.css", FS5 + "urbanist@5.2.0/700.css"] },
  { key: "en-manrope", label: "Manrope", note: "\u4EBA\u6587\u65E0\u886C\u7EBF \xB7 \u5747\u8861\u6613\u8BFB", family: "'Manrope'", css: [FS5 + "manrope@5.2.0/400.css", FS5 + "manrope@5.2.0/700.css"] },
  { key: "en-dm-sans", label: "DM Sans", note: "\u51E0\u4F55\u65E0\u886C\u7EBF \xB7 \u7B80\u6D01", family: "'DM Sans'", css: [FS5 + "dm-sans@5.2.0/400.css", FS5 + "dm-sans@5.2.0/700.css"] },
  { key: "en-plus-jakarta", label: "Plus Jakarta Sans", note: "\u51E0\u4F55\u65E0\u886C\u7EBF \xB7 \u5706\u6DA6\u7CBE\u81F4", family: "'Plus Jakarta Sans'", css: [FS5 + "plus-jakarta-sans@5.2.0/400.css", FS5 + "plus-jakarta-sans@5.2.0/700.css"] },
  // 英文衬线
  { key: "en-lora", label: "Lora", note: "\u886C\u7EBF \xB7 \u4F18\u96C5\u9605\u8BFB", family: "'Lora'", css: [FS5 + "lora@5.2.0/400.css", FS5 + "lora@5.2.0/700.css"] },
  { key: "en-merriweather", label: "Merriweather", note: "\u886C\u7EBF \xB7 \u5C4F\u5E55\u6613\u8BFB", family: "'Merriweather'", css: [FS5 + "merriweather@5.2.0/400.css", FS5 + "merriweather@5.2.0/700.css"] },
  { key: "en-source-serif", label: "Source Serif 4", note: "\u886C\u7EBF \xB7 \u73B0\u4EE3\u7F16\u8F91\u98CE", family: "'Source Serif 4'", css: [FS5 + "source-serif-4@5.2.0/400.css", FS5 + "source-serif-4@5.2.0/700.css"] },
  // 英文等宽
  { key: "en-jetbrains", label: "JetBrains Mono", note: "\u7B49\u5BBD \xB7 \u7F16\u7A0B\u98CE", family: "'JetBrains Mono'", css: [FS5 + "jetbrains-mono@5.2.0/400.css", FS5 + "jetbrains-mono@5.2.0/700.css"] },
  { key: "en-ibm-plex", label: "IBM Plex Mono", note: "\u7B49\u5BBD \xB7 \u5DE5\u6574\u6E05\u6670", family: "'IBM Plex Mono'", css: [FS5 + "ibm-plex-mono@5.2.0/400.css", FS5 + "ibm-plex-mono@5.2.0/700.css"] },
  { key: "en-source-code", label: "Source Code Pro", note: "\u7B49\u5BBD \xB7 \u7ECF\u5178", family: "'Source Code Pro'", css: [FS5 + "source-code-pro@5.2.0/400.css", FS5 + "source-code-pro@5.2.0/700.css"] },
  // 英文展示 / 手写
  { key: "en-fredoka", label: "Fredoka", note: "\u5706\u6DA6\u5C55\u793A \xB7 \u6D3B\u6CFC", family: "'Fredoka'", css: [FS5 + "fredoka@5.2.0/400.css", FS5 + "fredoka@5.2.0/700.css"] },
  { key: "en-righteous", label: "Righteous", note: "\u5C55\u793A\u7C97\u4F53 \xB7 \u590D\u53E4\u672A\u6765", family: "'Righteous'", css: [FS5 + "righteous@5.1.0/400.css"] },
  { key: "en-bungee-shade", label: "Bungee Shade", note: "\u5C55\u793A \xB7 \u8857\u5934\u98CE", family: "'Bungee Shade'", css: [FS5 + "bungee-shade@5.2.0/400.css"] },
  // 中文标题 / 特色（cn-fontsource 分片）
  { key: "cn-title-zcool", label: "\u7AD9\u9177\u5FEB\u4E50\u4F53", note: "\u4E2D\u6587\u6807\u9898 \xB7 \u5706\u6DA6\u6D3B\u6CFC", family: "'ZCOOL KuaiLe'", css: [FS5 + "zcool-kuaile@5.1.0/400.css"] },
  { key: "cn-title-ma-shan", label: "\u9A6C\u5584\u653F\u6BDB\u7B14", note: "\u4E2D\u6587\u4E66\u6CD5 \xB7 \u5927\u6C14", family: "'Ma Shan Zheng'", css: [FS5 + "ma-shan-zheng@5.1.0/400.css"] },
  { key: "cn-title-zhi-mang", label: "\u5FD7\u83BD\u884C\u4E66", note: "\u4E2D\u6587\u884C\u4E66 \xB7 \u6D12\u8131", family: "'Zhi Mang Xing'", css: [FS5 + "zhi-mang-xing@5.1.0/400.css"] },
  { key: "cn-title-liu-jian", label: "\u5218\u5EFA\u6BDB\u6977", note: "\u4E2D\u6587\u6977\u4E66 \xB7 \u53E4\u6734", family: "'Liu Jian Mao Cao'", css: [FS5 + "liu-jian-mao-cao@5.1.0/400.css"] },
  { key: "cn-title-long-cang", label: "\u9F99\u85CF\u4F53", note: "\u4E2D\u6587\u6807\u9898 \xB7 \u7C97\u72B7", family: "'Long Cang'", css: [FS5 + "long-cang@5.1.0/400.css"] },
  // 日文（免费商用，丰富多语言场景）
  { key: "jp-noto-sans", label: "Noto Sans JP", note: "\u65E5\u6587\u9ED1\u4F53 \xB7 \u6E05\u6670", family: "'Noto Sans JP'", css: [FS5 + "noto-sans-jp@5.1.0/400.css", FS5 + "noto-sans-jp@5.1.0/700.css"] },
  { key: "jp-noto-serif", label: "Noto Serif JP", note: "\u65E5\u6587\u886C\u7EBF \xB7 \u5178\u96C5", family: "'Noto Serif JP'", css: [FS5 + "noto-serif-jp@5.1.0/400.css", FS5 + "noto-serif-jp@5.1.0/700.css"] },
  // ==== FONT_EXPAND_300_MARK：300 档真实开源字体 ====
  { key: "abel", label: "Abel", note: "sans-en · 开源字体", cat: "sans-en", family: "Abel", css: [FS5 + "abel/400.css"] },
  { key: "acme", label: "Acme", note: "sans-en · 开源字体", cat: "sans-en", family: "Acme", css: [FS5 + "acme/400.css"] },
  { key: "adamina", label: "Adamina", note: "sans-en · 开源字体", cat: "sans-en", family: "Adamina", css: [FS5 + "adamina/400.css"] },
  { key: "amiko", label: "Amiko", note: "sans-en · 开源字体", cat: "sans-en", family: "Amiko", css: [FS5 + "amiko/400.css"] },
  { key: "architects-daughter", label: "Architects Daughter", note: "sans-en · 开源字体", cat: "sans-en", family: "Architects Daughter", css: [FS5 + "architects-daughter/400.css"] },
  { key: "assistant", label: "Assistant", note: "sans-en · 开源字体", cat: "sans-en", family: "Assistant", css: [FS5 + "assistant/400.css"] },
  { key: "barlow-semi-condensed", label: "Barlow Semi Condensed", note: "sans-en · 开源字体", cat: "sans-en", family: "Barlow Semi Condensed", css: [FS5 + "barlow-semi-condensed/400.css"] },
  { key: "bitter", label: "Bitter", note: "serif-en · 开源字体", cat: "serif-en", family: "Bitter", css: [FS5 + "bitter/400.css"] },
  { key: "cabin", label: "Cabin", note: "sans-en · 开源字体", cat: "sans-en", family: "Cabin", css: [FS5 + "cabin/400.css"] },
  { key: "calligraffitti", label: "Calligraffitti", note: "sans-en · 开源字体", cat: "sans-en", family: "Calligraffitti", css: [FS5 + "calligraffitti/400.css"] },
  { key: "cantarell", label: "Cantarell", note: "sans-en · 开源字体", cat: "sans-en", family: "Cantarell", css: [FS5 + "cantarell/400.css"] },
  { key: "cardo", label: "Cardo", note: "serif-en · 开源字体", cat: "serif-en", family: "Cardo", css: [FS5 + "cardo/400.css"] },
  { key: "carmelit", label: "Carmelit", note: "sans-en · 开源字体", cat: "sans-en", family: "Carmelit", css: [FS5 + "carmelit/400.css"] },
  { key: "cedarville-cursive", label: "Cedarville Cursive", note: "cursive · 开源字体", cat: "cursive", family: "Cedarville Cursive", css: [FS5 + "cedarville-cursive/400.css"] },
  { key: "changa-one", label: "Changa One", note: "rounded · 开源字体", cat: "rounded", family: "Changa One", css: [FS5 + "changa-one/400.css"] },
  { key: "chivo-mono", label: "Chivo Mono", note: "mono · 开源字体", cat: "mono", family: "Chivo Mono", css: [FS5 + "chivo-mono/400.css"] },
  { key: "coda", label: "Coda", note: "sans-en · 开源字体", cat: "sans-en", family: "Coda", css: [FS5 + "coda/400.css"] },
  { key: "contrail-one", label: "Contrail One", note: "sans-en · 开源字体", cat: "sans-en", family: "Contrail One", css: [FS5 + "contrail-one/400.css"] },
  { key: "cormorant", label: "Cormorant", note: "sans-en · 开源字体", cat: "sans-en", family: "Cormorant", css: [FS5 + "cormorant/400.css"] },
  { key: "cousine", label: "Cousine", note: "sans-en · 开源字体", cat: "sans-en", family: "Cousine", css: [FS5 + "cousine/400.css"] },
  { key: "dekko", label: "Dekko", note: "sans-en · 开源字体", cat: "sans-en", family: "Dekko", css: [FS5 + "dekko/400.css"] },
  { key: "dosis", label: "Dosis", note: "sans-en · 开源字体", cat: "sans-en", family: "Dosis", css: [FS5 + "dosis/400.css"] },
  { key: "eater", label: "Eater", note: "sans-en · 开源字体", cat: "sans-en", family: "Eater", css: [FS5 + "eater/400.css"] },
  { key: "electrolize", label: "Electrolize", note: "sans-en · 开源字体", cat: "sans-en", family: "Electrolize", css: [FS5 + "electrolize/400.css"] },
  { key: "esteban", label: "Esteban", note: "sans-en · 开源字体", cat: "sans-en", family: "Esteban", css: [FS5 + "esteban/400.css"] },
  { key: "farsight", label: "Farsight", note: "sans-en · 开源字体", cat: "sans-en", family: "Farsight", css: [FS5 + "farsight/400.css"] },
  { key: "faustina", label: "Faustina", note: "sans-en · 开源字体", cat: "sans-en", family: "Faustina", css: [FS5 + "faustina/400.css"] },
  { key: "federo", label: "Federo", note: "sans-en · 开源字体", cat: "sans-en", family: "Federo", css: [FS5 + "federo/400.css"] },
  { key: "fira-sans-condensed", label: "Fira Sans Condensed", note: "sans-en · 开源字体", cat: "sans-en", family: "Fira Sans Condensed", css: [FS5 + "fira-sans-condensed/400.css"] },
  { key: "fjalla-one", label: "Fjalla One", note: "display · 开源字体", cat: "display", family: "Fjalla One", css: [FS5 + "fjalla-one/400.css"] },
  { key: "francois-one", label: "Francois One", note: "sans-en · 开源字体", cat: "sans-en", family: "Francois One", css: [FS5 + "francois-one/400.css"] },
  { key: "frank-ruhl-libre", label: "Frank Ruhl Libre", note: "sans-en · 开源字体", cat: "sans-en", family: "Frank Ruhl Libre", css: [FS5 + "frank-ruhl-libre/400.css"] },
  { key: "fresca", label: "Fresca", note: "sans-en · 开源字体", cat: "sans-en", family: "Fresca", css: [FS5 + "fresca/400.css"] },
  { key: "gilda-display", label: "Gilda Display", note: "serif-en · 开源字体", cat: "serif-en", family: "Gilda Display", css: [FS5 + "gilda-display/400.css"] },
  { key: "gochi-hand", label: "Gochi Hand", note: "cursive · 开源字体", cat: "cursive", family: "Gochi Hand", css: [FS5 + "gochi-hand/400.css"] },
  { key: "grand-hotel", label: "Grand Hotel", note: "sans-en · 开源字体", cat: "sans-en", family: "Grand Hotel", css: [FS5 + "grand-hotel/400.css"] },
  { key: "grape-nuts", label: "Grape Nuts", note: "sans-en · 开源字体", cat: "sans-en", family: "Grape Nuts", css: [FS5 + "grape-nuts/400.css"] },
  { key: "gudea", label: "Gudea", note: "sans-en · 开源字体", cat: "sans-en", family: "Gudea", css: [FS5 + "gudea/400.css"] },
  { key: "hanken-grotesk", label: "Hanken Grotesk", note: "sans-en · 开源字体", cat: "sans-en", family: "Hanken Grotesk", css: [FS5 + "hanken-grotesk/400.css"] },
  { key: "harmonium", label: "Harmonium", note: "sans-en · 开源字体", cat: "sans-en", family: "Harmonium", css: [FS5 + "harmonium/400.css"] },
  { key: "heebo", label: "Heebo", note: "sans-en · 开源字体", cat: "sans-en", family: "Heebo", css: [FS5 + "heebo/400.css"] },
  { key: "hind-siliguri", label: "Hind Siliguri", note: "rounded · 开源字体", cat: "rounded", family: "Hind Siliguri", css: [FS5 + "hind-siliguri/400.css"] },
  { key: "im-fell-english", label: "Im Fell English", note: "sans-en · 开源字体", cat: "sans-en", family: "Im Fell English", css: [FS5 + "im-fell-english/400.css"] },
  { key: "inconsolata", label: "Inconsolata", note: "sans-en · 开源字体", cat: "sans-en", family: "Inconsolata", css: [FS5 + "inconsolata/400.css"] },
  { key: "indie-flowe", label: "Indie Flowe", note: "cursive · 开源字体", cat: "cursive", family: "Indie Flowe", css: [FS5 + "indie-flowe/400.css"] },
  { key: "irish-grover", label: "Irish Grover", note: "sans-en · 开源字体", cat: "sans-en", family: "Irish Grover", css: [FS5 + "irish-grover/400.css"] },
  { key: "josefin-sans", label: "Josefin Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Josefin Sans", css: [FS5 + "josefin-sans/400.css"] },
  { key: "josefin-slab", label: "Josefin Slab", note: "sans-en · 开源字体", cat: "sans-en", family: "Josefin Slab", css: [FS5 + "josefin-slab/400.css"] },
  { key: "kalam", label: "Kalam", note: "cursive · 开源字体", cat: "cursive", family: "Kalam", css: [FS5 + "kalam/400.css"] },
  { key: "kaushan-script", label: "Kaushan Script", note: "cursive · 开源字体", cat: "cursive", family: "Kaushan Script", css: [FS5 + "kaushan-script/400.css"] },
  { key: "khand", label: "Khand", note: "cursive · 开源字体", cat: "cursive", family: "Khand", css: [FS5 + "khand/400.css"] },
  { key: "klee-one", label: "Klee One", note: "cursive · 开源字体", cat: "cursive", family: "Klee One", css: [FS5 + "klee-one/400.css"] },
  { key: "kumbh-sans", label: "Kumbh Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Kumbh Sans", css: [FS5 + "kumbh-sans/400.css"] },
  { key: "laila", label: "Laila", note: "sans-en · 开源字体", cat: "sans-en", family: "Laila", css: [FS5 + "laila/400.css"] },
  { key: "lemon", label: "Lemon", note: "sans-en · 开源字体", cat: "sans-en", family: "Lemon", css: [FS5 + "lemon/400.css"] },
  { key: "libre-baskerville", label: "Libre Baskerville", note: "serif-en · 开源字体", cat: "serif-en", family: "Libre Baskerville", css: [FS5 + "libre-baskerville/400.css"] },
  { key: "libre-franklin", label: "Libre Franklin", note: "sans-en · 开源字体", cat: "sans-en", family: "Libre Franklin", css: [FS5 + "libre-franklin/400.css"] },
  { key: "limelight", label: "Limelight", note: "sans-en · 开源字体", cat: "sans-en", family: "Limelight", css: [FS5 + "limelight/400.css"] },
  { key: "lugrasimo", label: "Lugrasimo", note: "sans-en · 开源字体", cat: "sans-en", family: "Lugrasimo", css: [FS5 + "lugrasimo/400.css"] },
  { key: "macondo", label: "Macondo", note: "sans-en · 开源字体", cat: "sans-en", family: "Macondo", css: [FS5 + "macondo/400.css"] },
  { key: "magra", label: "Magra", note: "sans-en · 开源字体", cat: "sans-en", family: "Magra", css: [FS5 + "magra/400.css"] },
  { key: "mako", label: "Mako", note: "sans-en · 开源字体", cat: "sans-en", family: "Mako", css: [FS5 + "mako/400.css"] },
  { key: "mali", label: "Mali", note: "sans-en · 开源字体", cat: "sans-en", family: "Mali", css: [FS5 + "mali/400.css"] },
  { key: "marcellus", label: "Marcellus", note: "sans-en · 开源字体", cat: "sans-en", family: "Marcellus", css: [FS5 + "marcellus/400.css"] },
  { key: "merriweather-sans", label: "Merriweather Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Merriweather Sans", css: [FS5 + "merriweather-sans/400.css"] },
  { key: "molengo", label: "Molengo", note: "sans-en · 开源字体", cat: "sans-en", family: "Molengo", css: [FS5 + "molengo/400.css"] },
  { key: "montserrat-alternates", label: "Montserrat Alternates", note: "sans-en · 开源字体", cat: "sans-en", family: "Montserrat Alternates", css: [FS5 + "montserrat-alternates/400.css"] },
  { key: "m-plus-rounded-1c", label: "M Plus Rounded 1c", note: "rounded · 开源字体", cat: "rounded", family: "M Plus Rounded 1c", css: [FS5 + "m-plus-rounded-1c/400.css"] },
  { key: "mukta", label: "Mukta", note: "rounded · 开源字体", cat: "rounded", family: "Mukta", css: [FS5 + "mukta/400.css"] },
  { key: "nanum-gothic-coding", label: "Nanum Gothic Coding", note: "jp · 开源字体", cat: "jp", family: "Nanum Gothic Coding", css: [FS5 + "nanum-gothic-coding/400.css"] },
  { key: "neuton", label: "Neuton", note: "sans-en · 开源字体", cat: "sans-en", family: "Neuton", css: [FS5 + "neuton/400.css"] },
  { key: "news-cycle", label: "News Cycle", note: "sans-en · 开源字体", cat: "sans-en", family: "News Cycle", css: [FS5 + "news-cycle/400.css"] },
  { key: "noto-sans-tc", label: "Noto Sans Tc", note: "sans-en · 开源字体", cat: "sans-en", family: "Noto Sans Tc", css: [FS5 + "noto-sans-tc/400.css"] },
  { key: "noto-sans-hk", label: "Noto Sans Hk", note: "sans-en · 开源字体", cat: "sans-en", family: "Noto Sans Hk", css: [FS5 + "noto-sans-hk/400.css"] },
  { key: "noto-serif-tc", label: "Noto Serif Tc", note: "serif-en · 开源字体", cat: "serif-en", family: "Noto Serif Tc", css: [FS5 + "noto-serif-tc/400.css"] },
  { key: "numans", label: "Numans", note: "sans-en · 开源字体", cat: "sans-en", family: "Numans", css: [FS5 + "numans/400.css"] },
  { key: "odibee-sans", label: "Odibee Sans", note: "display · 开源字体", cat: "display", family: "Odibee Sans", css: [FS5 + "odibee-sans/400.css"] },
  { key: "open-sans-condensed", label: "Open Sans Condensed", note: "sans-en · 开源字体", cat: "sans-en", family: "Open Sans Condensed", css: [FS5 + "open-sans-condensed/400.css"] },
  { key: "orbitron", label: "Orbitron", note: "display · 开源字体", cat: "display", family: "Orbitron", css: [FS5 + "orbitron/400.css"] },
  { key: "overpass", label: "Overpass", note: "sans-en · 开源字体", cat: "sans-en", family: "Overpass", css: [FS5 + "overpass/400.css"] },
  { key: "oxygen", label: "Oxygen", note: "sans-en · 开源字体", cat: "sans-en", family: "Oxygen", css: [FS5 + "oxygen/400.css"] },
  { key: "padauk", label: "Padauk", note: "sans-en · 开源字体", cat: "sans-en", family: "Padauk", css: [FS5 + "padauk/400.css"] },
  { key: "palanquin", label: "Palanquin", note: "sans-en · 开源字体", cat: "sans-en", family: "Palanquin", css: [FS5 + "palanquin/400.css"] },
  { key: "parisienne", label: "Parisienne", note: "cursive · 开源字体", cat: "cursive", family: "Parisienne", css: [FS5 + "parisienne/400.css"] },
  { key: "paytone-one", label: "Paytone One", note: "display · 开源字体", cat: "display", family: "Paytone One", css: [FS5 + "paytone-one/400.css"] },
  { key: "pt-sans-caption", label: "Pt Sans Caption", note: "sans-en · 开源字体", cat: "sans-en", family: "Pt Sans Caption", css: [FS5 + "pt-sans-caption/400.css"] },
  { key: "pt-sans-narrow", label: "Pt Sans Narrow", note: "sans-en · 开源字体", cat: "sans-en", family: "Pt Sans Narrow", css: [FS5 + "pt-sans-narrow/400.css"] },
  { key: "pt-serif-caption", label: "Pt Serif Caption", note: "serif-en · 开源字体", cat: "serif-en", family: "Pt Serif Caption", css: [FS5 + "pt-serif-caption/400.css"] },
  { key: "questrial", label: "Questrial", note: "sans-en · 开源字体", cat: "sans-en", family: "Questrial", css: [FS5 + "questrial/400.css"] },
  { key: "raleway-dots", label: "Raleway Dots", note: "sans-en · 开源字体", cat: "sans-en", family: "Raleway Dots", css: [FS5 + "raleway-dots/400.css"] },
  { key: "recursive", label: "Recursive", note: "cursive · 开源字体", cat: "cursive", family: "Recursive", css: [FS5 + "recursive/400.css"] },
  { key: "red-hat-mono", label: "Red Hat Mono", note: "mono · 开源字体", cat: "mono", family: "Red Hat Mono", css: [FS5 + "red-hat-mono/400.css"] },
  { key: "reem-kufi", label: "Reem Kufi", note: "sans-en · 开源字体", cat: "sans-en", family: "Reem Kufi", css: [FS5 + "reem-kufi/400.css"] },
  { key: "roboto-condensed", label: "Roboto Condensed", note: "sans-en · 开源字体", cat: "sans-en", family: "Roboto Condensed", css: [FS5 + "roboto-condensed/400.css"] },
  { key: "roboto-flex", label: "Roboto Flex", note: "sans-en · 开源字体", cat: "sans-en", family: "Roboto Flex", css: [FS5 + "roboto-flex/400.css"] },
  { key: "rokkitt", label: "Rokkitt", note: "sans-en · 开源字体", cat: "sans-en", family: "Rokkitt", css: [FS5 + "rokkitt/400.css"] },
  { key: "rubik-mono-one", label: "Rubik Mono One", note: "mono · 开源字体", cat: "mono", family: "Rubik Mono One", css: [FS5 + "rubik-mono-one/400.css"] },
  { key: "ruda", label: "Ruda", note: "sans-en · 开源字体", cat: "sans-en", family: "Ruda", css: [FS5 + "ruda/400.css"] },
  { key: "ruluko", label: "Ruluko", note: "sans-en · 开源字体", cat: "sans-en", family: "Ruluko", css: [FS5 + "ruluko/400.css"] },
  { key: "russo-one", label: "Russo One", note: "display · 开源字体", cat: "display", family: "Russo One", css: [FS5 + "russo-one/400.css"] },
  { key: "sacramento", label: "Sacramento", note: "cursive · 开源字体", cat: "cursive", family: "Sacramento", css: [FS5 + "sacramento/400.css"] },
  { key: "saira", label: "Saira", note: "sans-en · 开源字体", cat: "sans-en", family: "Saira", css: [FS5 + "saira/400.css"] },
  { key: "salsa", label: "Salsa", note: "cursive · 开源字体", cat: "cursive", family: "Salsa", css: [FS5 + "salsa/400.css"] },
  { key: "sarina", label: "Sarina", note: "sans-en · 开源字体", cat: "sans-en", family: "Sarina", css: [FS5 + "sarina/400.css"] },
  { key: "sawarabi-gothic", label: "Sawarabi Gothic", note: "sans-en · 开源字体", cat: "sans-en", family: "Sawarabi Gothic", css: [FS5 + "sawarabi-gothic/400.css"] },
  { key: "scada", label: "Scada", note: "sans-en · 开源字体", cat: "sans-en", family: "Scada", css: [FS5 + "scada/400.css"] },
  { key: "signika", label: "Signika", note: "sans-en · 开源字体", cat: "sans-en", family: "Signika", css: [FS5 + "signika/400.css"] },
  { key: "silkscreen", label: "Silkscreen", note: "sans-en · 开源字体", cat: "sans-en", family: "Silkscreen", css: [FS5 + "silkscreen/400.css"] },
  { key: "simonetta", label: "Simonetta", note: "sans-en · 开源字体", cat: "sans-en", family: "Simonetta", css: [FS5 + "simonetta/400.css"] },
  { key: "sniglet", label: "Sniglet", note: "sans-en · 开源字体", cat: "sans-en", family: "Sniglet", css: [FS5 + "sniglet/400.css"] },
  { key: "solway", label: "Solway", note: "sans-en · 开源字体", cat: "sans-en", family: "Solway", css: [FS5 + "solway/400.css"] },
  { key: "space-grotesk", label: "Space Grotesk", note: "sans-en · 开源字体", cat: "sans-en", family: "Space Grotesk", css: [FS5 + "space-grotesk/400.css"] },
  { key: "space-mono", label: "Space Mono", note: "mono · 开源字体", cat: "mono", family: "Space Mono", css: [FS5 + "space-mono/400.css"] },
  { key: "spectral", label: "Spectral", note: "serif-en · 开源字体", cat: "serif-en", family: "Spectral", css: [FS5 + "spectral/400.css"] },
  { key: "spicy-rice", label: "Spicy Rice", note: "sans-en · 开源字体", cat: "sans-en", family: "Spicy Rice", css: [FS5 + "spicy-rice/400.css"] },
  { key: "squad-one", label: "Squad One", note: "display · 开源字体", cat: "display", family: "Squad One", css: [FS5 + "squad-one/400.css"] },
  { key: "stadler", label: "Stadler", note: "sans-en · 开源字体", cat: "sans-en", family: "Stadler", css: [FS5 + "stadler/400.css"] },
  { key: "sukar", label: "Sukar", note: "sans-en · 开源字体", cat: "sans-en", family: "Sukar", css: [FS5 + "sukar/400.css"] },
  { key: "sumatra", label: "Sumatra", note: "sans-en · 开源字体", cat: "sans-en", family: "Sumatra", css: [FS5 + "sumatra/400.css"] },
  { key: "supermercado-one", label: "Supermercado One", note: "display · 开源字体", cat: "display", family: "Supermercado One", css: [FS5 + "supermercado-one/400.css"] },
  { key: "syne", label: "Syne", note: "sans-en · 开源字体", cat: "sans-en", family: "Syne", css: [FS5 + "syne/400.css"] },
  { key: "tangerine", label: "Tangerine", note: "cursive · 开源字体", cat: "cursive", family: "Tangerine", css: [FS5 + "tangerine/400.css"] },
  { key: "taprom", label: "Taprom", note: "sans-en · 开源字体", cat: "sans-en", family: "Taprom", css: [FS5 + "taprom/400.css"] },
  { key: "telex", label: "Telex", note: "sans-en · 开源字体", cat: "sans-en", family: "Telex", css: [FS5 + "telex/400.css"] },
  { key: "tenali-ramakrishna", label: "Tenali Ramakrishna", note: "sans-en · 开源字体", cat: "sans-en", family: "Tenali Ramakrishna", css: [FS5 + "tenali-ramakrishna/400.css"] },
  { key: "texturina", label: "Texturina", note: "sans-en · 开源字体", cat: "sans-en", family: "Texturina", css: [FS5 + "texturina/400.css"] },
  { key: "thasadith", label: "Thasadith", note: "sans-en · 开源字体", cat: "sans-en", family: "Thasadith", css: [FS5 + "thasadith/400.css"] },
  { key: "the-girl-next-door", label: "The Girl Next Door", note: "sans-en · 开源字体", cat: "sans-en", family: "The Girl Next Door", css: [FS5 + "the-girl-next-door/400.css"] },
  { key: "tibco", label: "Tibco", note: "sans-en · 开源字体", cat: "sans-en", family: "Tibco", css: [FS5 + "tibco/400.css"] },
  { key: "timmana", label: "Timmana", note: "sans-en · 开源字体", cat: "sans-en", family: "Timmana", css: [FS5 + "timmana/400.css"] },
  { key: "tinos", label: "Tinos", note: "sans-en · 开源字体", cat: "sans-en", family: "Tinos", css: [FS5 + "tinos/400.css"] },
  { key: "titan-one", label: "Titan One", note: "display · 开源字体", cat: "display", family: "Titan One", css: [FS5 + "titan-one/400.css"] },
  { key: "trade-winds", label: "Trade Winds", note: "sans-en · 开源字体", cat: "sans-en", family: "Trade Winds", css: [FS5 + "trade-winds/400.css"] },
  { key: "trirong", label: "Trirong", note: "sans-en · 开源字体", cat: "sans-en", family: "Trirong", css: [FS5 + "trirong/400.css"] },
  { key: "trocchi", label: "Trocchi", note: "sans-en · 开源字体", cat: "sans-en", family: "Trocchi", css: [FS5 + "trocchi/400.css"] },
  { key: "ubuntu-condensed", label: "Ubuntu Condensed", note: "sans-en · 开源字体", cat: "sans-en", family: "Ubuntu Condensed", css: [FS5 + "ubuntu-condensed/400.css"] },
  { key: "ubuntu-mono", label: "Ubuntu Mono", note: "mono · 开源字体", cat: "mono", family: "Ubuntu Mono", css: [FS5 + "ubuntu-mono/400.css"] },
  { key: "unica-one", label: "Unica One", note: "sans-en · 开源字体", cat: "sans-en", family: "Unica One", css: [FS5 + "unica-one/400.css"] },
  { key: "urbanist", label: "Urbanist", note: "sans-en · 开源字体", cat: "sans-en", family: "Urbanist", css: [FS5 + "urbanist/400.css"] },
  { key: "varela", label: "Varela", note: "rounded · 开源字体", cat: "rounded", family: "Varela", css: [FS5 + "varela/400.css"] },
  { key: "vast-shadow", label: "Vast Shadow", note: "sans-en · 开源字体", cat: "sans-en", family: "Vast Shadow", css: [FS5 + "vast-shadow/400.css"] },
  { key: "vollkorn", label: "Vollkorn", note: "serif-en · 开源字体", cat: "serif-en", family: "Vollkorn", css: [FS5 + "vollkorn/400.css"] },
  { key: "voyage", label: "Voyage", note: "sans-en · 开源字体", cat: "sans-en", family: "Voyage", css: [FS5 + "voyage/400.css"] },
  { key: "wallpoet", label: "Wallpoet", note: "display · 开源字体", cat: "display", family: "Wallpoet", css: [FS5 + "wallpoet/400.css"] },
  { key: "waterfall", label: "Waterfall", note: "sans-en · 开源字体", cat: "sans-en", family: "Waterfall", css: [FS5 + "waterfall/400.css"] },
  { key: "wendal", label: "Wendal", note: "sans-en · 开源字体", cat: "sans-en", family: "Wendal", css: [FS5 + "wendal/400.css"] },
  { key: "windsong", label: "Windsong", note: "sans-en · 开源字体", cat: "sans-en", family: "Windsong", css: [FS5 + "windsong/400.css"] },
  { key: "xanh-mono", label: "Xanh Mono", note: "mono · 开源字体", cat: "mono", family: "Xanh Mono", css: [FS5 + "xanh-mono/400.css"] },
  { key: "yeseva-one", label: "Yeseva One", note: "sans-en · 开源字体", cat: "sans-en", family: "Yeseva One", css: [FS5 + "yeseva-one/400.css"] },
  { key: "zcool-xiaowei", label: "Zcool Xiaowei", note: "sans-en · 开源字体", cat: "sans-en", family: "Zcool Xiaowei", css: [FS5 + "zcool-xiaowei/400.css"] },
  { key: "zen-antique", label: "Zen Antique", note: "jp · 开源字体", cat: "jp", family: "Zen Antique", css: [FS5 + "zen-antique/400.css"] },
  { key: "zen-kaku-gothic-new", label: "Zen Kaku Gothic New", note: "jp · 开源字体", cat: "jp", family: "Zen Kaku Gothic New", css: [FS5 + "zen-kaku-gothic-new/400.css"] },
  { key: "zen-maru-gothic", label: "Zen Maru Gothic", note: "jp · 开源字体", cat: "jp", family: "Zen Maru Gothic", css: [FS5 + "zen-maru-gothic/400.css"] },
  { key: "zen-old-mincho", label: "Zen Old Mincho", note: "jp · 开源字体", cat: "jp", family: "Zen Old Mincho", css: [FS5 + "zen-old-mincho/400.css"] },
  { key: "zilla-slab", label: "Zilla Slab", note: "sans-en · 开源字体", cat: "sans-en", family: "Zilla Slab", css: [FS5 + "zilla-slab/400.css"] },
  { key: "aldrich", label: "Aldrich", note: "sans-en · 开源字体", cat: "sans-en", family: "Aldrich", css: [FS5 + "aldrich/400.css"] },
  { key: "amatic-sc", label: "Amatic Sc", note: "cursive · 开源字体", cat: "cursive", family: "Amatic Sc", css: [FS5 + "amatic-sc/400.css"] },
  { key: "anton", label: "Anton", note: "display · 开源字体", cat: "display", family: "Anton", css: [FS5 + "anton/400.css"] },
  { key: "archivo-black", label: "Archivo Black", note: "display · 开源字体", cat: "display", family: "Archivo Black", css: [FS5 + "archivo-black/400.css"] },
  { key: "arvo", label: "Arvo", note: "sans-en · 开源字体", cat: "sans-en", family: "Arvo", css: [FS5 + "arvo/400.css"] },
  { key: "courier-prime", label: "Courier Prime", note: "sans-en · 开源字体", cat: "sans-en", family: "Courier Prime", css: [FS5 + "courier-prime/400.css"] },
  { key: "crimson-pro", label: "Crimson Pro", note: "serif-en · 开源字体", cat: "serif-en", family: "Crimson Pro", css: [FS5 + "crimson-pro/400.css"] },
  { key: "droid-sans-mono", label: "Droid Sans Mono", note: "mono · 开源字体", cat: "mono", family: "Droid Sans Mono", css: [FS5 + "droid-sans-mono/400.css"] },
  { key: "exo-2", label: "Exo 2", note: "sans-en · 开源字体", cat: "sans-en", family: "Exo 2", css: [FS5 + "exo-2/400.css"] },
  { key: "fraunces", label: "Fraunces", note: "serif-en · 开源字体", cat: "serif-en", family: "Fraunces", css: [FS5 + "fraunces/400.css"] },
  { key: "gowun-batang", label: "Gowun Batang", note: "jp · 开源字体", cat: "jp", family: "Gowun Batang", css: [FS5 + "gowun-batang/400.css"] },
  { key: "ibm-plex-mono", label: "Ibm Plex Mono", note: "mono · 开源字体", cat: "mono", family: "Ibm Plex Mono", css: [FS5 + "ibm-plex-mono/400.css"] },
  { key: "ibm-plex-sans", label: "Ibm Plex Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Ibm Plex Sans", css: [FS5 + "ibm-plex-sans/400.css"] },
  { key: "jetbrains-mono", label: "Jetbrains Mono", note: "mono · 开源字体", cat: "mono", family: "Jetbrains Mono", css: [FS5 + "jetbrains-mono/400.css"] },
  { key: "lilita-one", label: "Lilita One", note: "display · 开源字体", cat: "display", family: "Lilita One", css: [FS5 + "lilita-one/400.css"] },
  { key: "nanum-myeongjo", label: "Nanum Myeongjo", note: "jp · 开源字体", cat: "jp", family: "Nanum Myeongjo", css: [FS5 + "nanum-myeongjo/400.css"] },
  { key: "open-sans", label: "Open Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Open Sans", css: [FS5 + "open-sans/400.css"] },
  { key: "overpass-mono", label: "Overpass Mono", note: "mono · 开源字体", cat: "mono", family: "Overpass Mono", css: [FS5 + "overpass-mono/400.css"] },
  { key: "playfair-display", label: "Playfair Display", note: "display · 开源字体", cat: "display", family: "Playfair Display", css: [FS5 + "playfair-display/400.css"] },
  { key: "pt-mono", label: "Pt Mono", note: "mono · 开源字体", cat: "mono", family: "Pt Mono", css: [FS5 + "pt-mono/400.css"] },
  { key: "roboto-mono", label: "Roboto Mono", note: "mono · 开源字体", cat: "mono", family: "Roboto Mono", css: [FS5 + "roboto-mono/400.css"] },
  { key: "source-sans-3", label: "Source Sans 3", note: "sans-en · 开源字体", cat: "sans-en", family: "Source Sans 3", css: [FS5 + "source-sans-3/400.css"] },
  { key: "source-serif-4", label: "Source Serif 4", note: "serif-en · 开源字体", cat: "serif-en", family: "Source Serif 4", css: [FS5 + "source-serif-4/400.css"] },
  { key: "titillium-web", label: "Titillium Web", note: "sans-en · 开源字体", cat: "sans-en", family: "Titillium Web", css: [FS5 + "titillium-web/400.css"] },
  { key: "ubuntu", label: "Ubuntu", note: "sans-en · 开源字体", cat: "sans-en", family: "Ubuntu", css: [FS5 + "ubuntu/400.css"] },
  { key: "zcool-kuaile", label: "Zcool Kuaile", note: "sans-en · 开源字体", cat: "sans-en", family: "Zcool Kuaile", css: [FS5 + "zcool-kuaile/400.css"] },
  { key: "inter", label: "Inter", note: "sans-en · 开源字体", cat: "sans-en", family: "Inter", css: [FS5 + "inter/400.css"] },
  { key: "work-sans", label: "Work Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Work Sans", css: [FS5 + "work-sans/400.css"] },
  { key: "mulish", label: "Mulish", note: "sans-en · 开源字体", cat: "sans-en", family: "Mulish", css: [FS5 + "mulish/400.css"] },
  { key: "karla", label: "Karla", note: "sans-en · 开源字体", cat: "sans-en", family: "Karla", css: [FS5 + "karla/400.css"] },
  { key: "fira-sans", label: "Fira Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Fira Sans", css: [FS5 + "fira-sans/400.css"] },
  { key: "archivo", label: "Archivo", note: "sans-en · 开源字体", cat: "sans-en", family: "Archivo", css: [FS5 + "archivo/400.css"] },
  { key: "catamaran", label: "Catamaran", note: "sans-en · 开源字体", cat: "sans-en", family: "Catamaran", css: [FS5 + "catamaran/400.css"] },
  { key: "chivo", label: "Chivo", note: "sans-en · 开源字体", cat: "sans-en", family: "Chivo", css: [FS5 + "chivo/400.css"] },
  { key: "epilogue", label: "Epilogue", note: "sans-en · 开源字体", cat: "sans-en", family: "Epilogue", css: [FS5 + "epilogue/400.css"] },
  { key: "lexend", label: "Lexend", note: "sans-en · 开源字体", cat: "sans-en", family: "Lexend", css: [FS5 + "lexend/400.css"] },
  { key: "figtree", label: "Figtree", note: "sans-en · 开源字体", cat: "sans-en", family: "Figtree", css: [FS5 + "figtree/400.css"] },
  { key: "public-sans", label: "Public Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Public Sans", css: [FS5 + "public-sans/400.css"] },
  { key: "red-hat-text", label: "Red Hat Text", note: "sans-en · 开源字体", cat: "sans-en", family: "Red Hat Text", css: [FS5 + "red-hat-text/400.css"] },
];
// 读取当前 UI 字体 key（非法值回退 system）
function getFont() {
  const v = readRaw(FONT_KEY, DEFAULT_FONT);
  return FONT_OPTS.some((o) => o.key === v) ? v : DEFAULT_FONT;
}
// 字体 key → font-family 字符串（含 BASE_FONT_STACK 兜底）
function getFontFamily(key) {
  const opt = FONT_OPTS.find((o) => o.key === (key || getFont())) || FONT_OPTS[0];
  return opt.family ? `${opt.family}, ${BASE_FONT_STACK}` : BASE_FONT_STACK;
}
// 注入字体 CSS <link>（按 cssKey 去重，避免重复加载）
function injectCss(url) {
  const ID = "whbis-font-css";
  const host = document.getElementById(ID) || (() => {
    const h = document.createElement("div");
    h.id = ID;
    h.style.display = "none";
    document.head.appendChild(h);
    return h;
  })();
  if (host.querySelector(`link[data-h="${cssKey(url)}"]`))
    return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = url;
  link.dataset.h = cssKey(url);
  host.appendChild(link);
}
// URL → 短哈希 key（用于 <link data-h> 去重）
function cssKey(url) {
  let h = 0;
  for (let i = 0; i < url.length; i++)
    h = h * 31 + url.charCodeAt(i) >>> 0;
  return "f" + h.toString(36);
}
// 应用字体：注入 CSS + 设置 --app-font 变量
function applyFont(key) {
  try {
    const opt = FONT_OPTS.find((o) => o.key === (key || getFont())) || FONT_OPTS[0];
    opt.css.forEach(injectCss);
    document.documentElement.style.setProperty("--app-font", getFontFamily(key));
  } catch (e) {
  }
}
// 设置字体（存储 + 应用），仅合法 key 生效，返回实际字体
function setFont(key) {
  if (FONT_OPTS.some((o) => o.key === key)) {
    writeRaw(FONT_KEY, key);
    applyFont(key);
  }
  return getFont();
}
// 预载字体 CSS：默认首屏 20 档 + 当前档，避免 300 档全量注入过多 <link>
function ensureFontPreviews(opts) {
  // 300 档全量预载会注入 600+ 个 <link>；改为只预载传入档位或首屏 20 档 + 当前档。
  try {
    const list = Array.isArray(opts) && opts.length ? opts : FONT_OPTS.slice(0, 20);
    const cur = FONT_OPTS.find((o) => o.key === getFont());
    if (cur && !list.some((o) => o.key === cur.key)) list.push(cur);
    list.forEach((o) => o.css.forEach(injectCss));
  } catch (e) {
  }
}
// 模拟站牌开关读取（布尔语义兼容 true/"true"/1/"1"）
const SIGNBOARD_KEY = "whbis:sim-signboard";
function getSimSignboard() {
  const v = readRaw(SIGNBOARD_KEY, false);
  return v === true || v === "true" || v === 1 || v === "1";
}
function setSimSignboard(on) {
  writeRaw(SIGNBOARD_KEY, !!on);
  return getSimSignboard();
}
// 最少站点数模式开关（布尔语义同上）
const MIN_MODE_KEY = "whbis:min-stops-mode";
function getMinStopsMode() {
  const v = readRaw(MIN_MODE_KEY, false);
  return v === true || v === "true" || v === 1 || v === "1";
}
function setMinStopsMode(on) {
  writeRaw(MIN_MODE_KEY, !!on);
  return getMinStopsMode();
}
// 高德 Key 读写（存储为逗号分隔的 key,secret 字符串）
const AMAP_KEY_KEY = "whbis:amap-key";
function getAmapKey() {
  return String(readRaw(AMAP_KEY_KEY, "") || "").trim();
}
function setAmapKey(key) {
  const v = String(key == null ? "" : key).trim();
  writeRaw(AMAP_KEY_KEY, v);
  return v;
}
// 高德 key/secret 对：按逗号拆分存储值
function getAmapKeyPair() {
  const v = getAmapKey();
  const parts = String(v).split(/[,，]/);
  return {
    key: (parts[0] || "").trim(),
    secret: (parts.slice(1).join(",") || "").trim()
  };
}
function setAmapKeyPair(key, secret) {
  const k = String(key == null ? "" : key).trim();
  const s = String(secret == null ? "" : secret).trim();
  return setAmapKey(s ? `${k},${s}` : k);
}
// 高德配额用量：按天计数，今天日期为 key
const AMAP_USAGE_KEY = "whbis:amap-usage";
function todayStr() {
  const d = /* @__PURE__ */ new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function getAmapUsageToday() {
  let v = null;
  try {
    v = uni.getStorageSync(AMAP_USAGE_KEY);
    if (typeof v === "string")
      v = JSON.parse(v);
  } catch (e) {
    v = null;
  }
  if (!v || typeof v !== "object" || v.date !== todayStr())
    return 0;
  const n = Number(v.count);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function bumpAmapUsage() {
  const n = getAmapUsageToday() + 1;
  writeRaw(AMAP_USAGE_KEY, { date: todayStr(), count: n });
  return n;
}
// 高德 Web 端 Cookie（免 Key 方案的会话 Cookie，留空回退到仓库 Secrets）
const AMAP_WEB_COOKIE_KEY = "whbis:amap-web-cookie";
function getAmapWebCookie() {
  return String(readRaw(AMAP_WEB_COOKIE_KEY, "") || "").trim();
}
function setAmapWebCookie(cookie) {
  const v = String(cookie == null ? "" : cookie).trim();
  writeRaw(AMAP_WEB_COOKIE_KEY, v);
  return v;
}
// 构建 AMAP_WEB_COOKIE 的 JSON 配置文本（含安全提示注释）
function buildAmapCookieConfig(cookie) {
  return JSON.stringify({
    cookie: String(cookie == null ? "" : cookie).trim(),
    note: "\u514D Key \u65B9\u6848\u7684\u9AD8\u5FB7\u7F51\u9875\u4F1A\u8BDD Cookie\u3002Actions \u8BFB\u53D6\u6B64\u6587\u4EF6\u7684 cookie \u5B57\u6BB5\u6CE8\u5165 AMAP_WEB_COOKIE\uFF1B\u7559\u7A7A\u5219\u56DE\u9000\u5230\u4ED3\u5E93 Secrets\u3002\u8BF7\u52FF\u63D0\u4EA4\u4ED6\u4EBA Cookie\u3002"
  }, null, 2);
}
export {
  ACCENT_PRESETS,
  BASE_FONT_STACK,
  COPY_MODE_OPTS,
  DEFAULT_ACCENT,
  DEFAULT_FONT,
  FONT_OPTS,
  REFRESH_DEFAULT_OPTS,
  REFRESH_OPTS,
  SKIN_OPTS,
  accentRgba,
  accentScale,
  applyAccent,
  applyFont,
  applySkin,
  buildAmapCookieConfig,
  bumpAmapUsage,
  ensureFontPreviews,
  getAccent,
  getAmapKey,
  getAmapKeyPair,
  getAmapUsageToday,
  getAmapWebCookie,
  getCopyMode,
  getDisplayName,
  getFont,
  getFontFamily,
  getMinStopsMode,
  getRefreshDefault,
  getRefreshSec,
  getSessionDays,
  getSimSignboard,
  getSkin,
  onCopyModeChange,
  onRefreshSecChange,
  previewAccent,
  resolvedSkin,
  setAccent,
  setAmapKey,
  setAmapKeyPair,
  setAmapWebCookie,
  setCopyMode,
  setDisplayName,
  setFont,
  setMinStopsMode,
  setRefreshDefault,
  setRefreshSec,
  setSessionDays,
  setSimSignboard,
  setSkin,
  watchSystemSkin
};
