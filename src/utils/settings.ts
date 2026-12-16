// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ─────────────────────────────────────────────────────────────
// settings.ts — 全局设置（主题/强调色/刷新/复制模式/字体/签名牌/AMAP 配置）
//   ACCENT_PRESETS 为 200+ 档强调色调色板，函数部分提供读写与应用
// ─────────────────────────────────────────────────────────────
import { normAccount, getSessionDays, setSessionDays } from "./auth";
// storage 键：主题（仅 dark）
const SKIN_KEY = "whbis:skin";
// storage 键：强调色
const ACCENT_KEY = "whbis:accent";
// storage 键：默认刷新间隔（秒）
const REFRESH_KEY = "whbis:refresh-default";
// storage 键：用户个人资料（显示名等）
const PROFILE_KEY = "whbis:profile";
// storage 键：复制模式（text/excel/image）
const COPY_MODE_KEY = "whbis:copy-mode";
// 主题选项（按规范仅保留黑色皮肤）
const SKIN_OPTS = [
  // 唯一档位：黑色
  { key: "dark", label: "\u9ED1\u8272" }
// 主题选项结束
];
// 刷新间隔合法档位（0 = 手动刷新）
const REFRESH_DEFAULT_OPTS = [0, 15, 20, 30];
// 刷新间隔下拉选项（文案 + 提示）
const REFRESH_OPTS = [
  // 手动刷新档
  { sec: 0, label: "\u624B\u52A8\u5237\u65B0", tip: "\u70B9 \u21BB \u624D\u62C9\u53D6" },
  // 15 秒档
  { sec: 15, label: "15 \u79D2", tip: "\u6700\u7075\u654F" },
  // 20 秒档
  { sec: 20, label: "20 \u79D2", tip: "\u8F83\u7075\u654F" },
  // 30 秒档
  { sec: 30, label: "30 \u79D2", tip: "\u7701\u6D41\u91CF" }
// 下拉选项结束
];
// 默认强调色（靛蓝）
const DEFAULT_ACCENT = "#6366f1";
// 强调色预设色板（精选档位，紧随其后的 IIFE 会自动补足到 1500 档）
const ACCENT_PRESETS = [
  // ── 核心 6 档 ──────────────────────────────────────────
  // 强调色档位：靛蓝（#6366f1）
  { key: "indigo", hex: "#6366f1", label: "\u975B\u84DD" },
  // 强调色档位：紫罗兰（#a855f7）
  { key: "purple", hex: "#a855f7", label: "\u7D2B\u7F57\u5170" },
  // 强调色档位：洋红（#ec4899）
  { key: "magenta", hex: "#ec4899", label: "\u6D0B\u7EA2" },
  // 强调色档位：翠绿（#10b981）
  { key: "green", hex: "#10b981", label: "\u7FE0\u7EFF" },
  // 强调色档位：活力橙（#f97316）
  { key: "orange", hex: "#f97316", label: "\u6D3B\u529B\u6A59" },
  // 强调色档位：天蓝（#3b82f6）
  { key: "blue", hex: "#3b82f6", label: "\u5929\u84DD" },
  // ── 强调高对比 6 档 ─────────────────────────────────────
  // 强调色档位：正红（#ef4444）
  { key: "red", hex: "#ef4444", label: "\u6B63\u7EA2" },
  // 强调色档位：青绿（#14b8a6）
  { key: "teal", hex: "#14b8a6", label: "\u9752\u7EFF" },
  // 强调色档位：深紫（#8b5cf6）
  { key: "violet", hex: "#8b5cf6", label: "\u6DF1\u7D2B" },
  // 强调色档位：湛蓝（#0ea5e9）
  { key: "sky", hex: "#0ea5e9", label: "\u6E5B\u84DD" },
  // 强调色档位：荧光绿（#84cc16）
  { key: "lime", hex: "#84cc16", label: "\u8367\u5149\u7EFF" },
  // 强调色档位：玫瑰粉（#fb7185）
  { key: "rose", hex: "#fb7185", label: "\u73AB\u7470\u7C89" },
  // ── 暖色 + 中性补充 3 档 ─────────────────────────────────
  // 强调色档位：琥珀（#f59e0b）
  { key: "amber", hex: "#f59e0b", label: "\u7425\u73C0" },
  // 强调色档位：珊瑚红（#f97092）
  { key: "coral", hex: "#f97092", label: "\u73CA\u745A\u7EA2" },
  // 强调色档位：石板灰（#64748b）
  { key: "slate", hex: "#64748b", label: "\u77F3\u677F\u7070" },
  // ── 粉红/薰衣草/金盏/深青系 9 档 ───────────────────────────
  // 强调色档位：粉红（#ec4899）
  { key: "pink", hex: "#ec4899", label: "\u7C89\u7EA2" },
  // 强调色档位：薰衣草（#a78bfa）
  { key: "lavender", hex: "#a78bfa", label: "\u85B0\u8863\u8349" },
  // 强调色档位：金盏（#fbbf24）
  { key: "marigold", hex: "#fbbf24", label: "\u91D1\u76CF" },
  // 强调色档位：深青（#0891b2）
  { key: "deep-cyan", hex: "#0891b2", label: "\u6DF1\u9752" },
  // 强调色档位：海沫绿（#a7f3d0）
  { key: "seafoam", hex: "#a7f3d0", label: "\u6D77\u6CAB\u7EFF" },
  // 强调色档位：浅粉（#fce7f3）
  { key: "pale-pink", hex: "#fce7f3", label: "\u6D45\u7C89" },
  // 强调色档位：柔薰衣（#c4b5fd）
  { key: "soft-lavender", hex: "#c4b5fd", label: "\u67D4\u85B0\u8863" },
  // 强调色档位：蜜桃（#fed7aa）
  { key: "peach", hex: "#fed7aa", label: "\u871C\u6843" },
  // 强调色档位：暖黄（#fef08a）
  { key: "warm-yellow", hex: "#fef08a", label: "\u6696\u9EC4" },
  // ── 绿/橄榄/石绿 9 档 ────────────────────────────────────
  // 强调色档位：石绿（#5b8c6f）
  { key: "stone-green", hex: "#5b8c6f", label: "\u77F3\u7EFF" },
  // 强调色档位：橄榄绿（#84a98c）
  { key: "olive", hex: "#84a98c", label: "\u6A44\u6984\u7EFF" },
  // 强调色档位：番茄红（#ff6b6b）
  { key: "tomato", hex: "#ff6b6b", label: "\u756A\u8304\u7EA2" },
  // 强调色档位：薄荷绿（#34d399）
  { key: "mint", hex: "#34d399", label: "\u8584\u8377\u7EFF" },
  // 强调色档位：松石蓝（#22c55e）
  { key: "turquoise", hex: "#22c55e", label: "\u677E\u77F3\u84DD" },
  // 强调色档位：灰绿（#6b8e6b）
  { key: "muted-green", hex: "#6b8e6b", label: "\u7070\u7EFF" },
  // 强调色档位：海绿（#1abc9c）
  { key: "sea-green", hex: "#1abc9c", label: "\u6D77\u7EFF" },
  // 强调色档位：森林绿（#2d5a27）
  { key: "forest", hex: "#2d5a27", label: "\u68EE\u6797\u7EFF" },
  // 强调色档位：翡翠绿（#059669）
  { key: "emerald", hex: "#059669", label: "\u7FE1\u7FE0\u7EFF" },
  // ── 橙/红/棕 10 档 ───────────────────────────────────────
  // 强调色档位：铁锈橙（#c0583a）
  { key: "rust-orange", hex: "#c0583a", label: "\u94C1\u9508\u6A59" },
  // 强调色档位：石灰（#94a3b8）
  { key: "zinc-light", hex: "#94a3b8", label: "\u77F3\u7070" },
  // 强调色档位：暖灰（#78716c）
  { key: "warm-gray", hex: "#78716c", label: "\u6696\u7070" },
  // 强调色档位：冷灰（#6b7280）
  { key: "cool-gray", hex: "#6b7280", label: "\u51B7\u7070" },
  // 强调色档位：烟灰（#4b5563）
  { key: "smoke", hex: "#4b5563", label: "\u70DF\u7070" },
  // 强调色档位：炭灰（#374151）
  { key: "charcoal", hex: "#374151", label: "\u70AD\u7070" },
  // 强调色档位：松露棕（#6f4e37）
  { key: "truffle", hex: "#6f4e37", label: "\u677E\u9732\u68D5" },
  // 强调色档位：紫藤（#9f7aea）
  { key: "wisteria", hex: "#9f7aea", label: "\u7D2B\u85E4" },
  // 强调色档位：浆果红（#9d174d）
  { key: "berry", hex: "#9d174d", label: "\u6D46\u679C\u7EA2" },
  // 强调色档位：巧克力（#5c3a21）
  { key: "chocolate", hex: "#5c3a21", label: "\u5DE7\u514B\u529B" },
  // ── 深蓝/海军/钴 8 档 ────────────────────────────────────
  // 强调色档位：海蓝（#0ea6a8）
  { key: "sea-blue", hex: "#0ea6a8", label: "\u6D77\u84DD" },
  // 强调色档位：松绿（#2d5a4c）
  { key: "pine", hex: "#2d5a4c", label: "\u677E\u7EFF" },
  // 强调色档位：猩红（#dc2626）
  { key: "crimson", hex: "#dc2626", label: "\u7329\u7EA2" },
  // 强调色档位：砖红（#9a3434）
  { key: "brick-red", hex: "#9a3434", label: "\u7816\u7EA2" },
  // 强调色档位：钴蓝（#1e40af）
  { key: "cobalt", hex: "#1e40af", label: "\u94B4\u84DD" },
  // 强调色档位：天青绿（#0d9488）
  { key: "sky-teal", hex: "#0d9488", label: "\u5929\u9752\u7EFF" },
  // 强调色档位：暖杏（#fb923c）
  { key: "warm-apricot", hex: "#fb923c", label: "\u6696\u674F" },
  // 强调色档位：银灰（#9ca3af）
  { key: "silver-gray", hex: "#9ca3af", label: "\u94F6\u7070" },
  // ── 续增 39 档：淡彩/深色调/大地/蓝绿全谱 ───────────────
  // 强调色档位：海军蓝（#1e3a8a）
  { key: "navy-blue", hex: "#1e3a8a", label: "\u6D77\u519B\u84DD" },
  // 强调色档位：象牙白（#e5e7eb）
  { key: "ivory", hex: "#e5e7eb", label: "\u8C61\u7259\u767D" },
  // 强调色档位：深夜蓝（#1e3a5f）
  { key: "midnight", hex: "#1e3a5f", label: "\u6DF1\u591C\u84DD" },
  // 强调色档位：深靛蓝（#4338ca）
  { key: "indigo-deep", hex: "#4338ca", label: "\u6DF1\u975B\u84DD" },
  // 强调色档位：暖棕（#78350f）
  { key: "warm-brown", hex: "#78350f", label: "\u6696\u68D5" },
  // 强调色档位：深洋红（#be185d）
  { key: "deep-magenta", hex: "#be185d", label: "\u6DF1\u6D0B\u7EA2" },
  // 强调色档位：蜜金（#d97706）
  { key: "honey-gold", hex: "#d97706", label: "\u871C\u91D1" },
  // 强调色档位：长春花（#a3bffa）
  { key: "periwinkle", hex: "#a3bffa", label: "\u957F\u6625\u82B1" },
  // 强调色档位：瓷青绿（#ace1a5）
  { key: "celadon", hex: "#ace1a5", label: "\u74F7\u9752\u7EFF" },
  // 强调色档位：芥末黄（#ca8a04）
  { key: "mustard", hex: "#ca8a04", label: "\u82A5\u672B\u9EC4" },
  // 强调色档位：沙色（#d4a574）
  { key: "sand", hex: "#d4a574", label: "\u6C99\u8272" },
  // 强调色档位：卡其（#a8a29e）
  { key: "khaki", hex: "#a8a29e", label: "\u5361\u5176" },
  // 强调色档位：灰褐（#8b7355）
  { key: "taupe", hex: "#8b7355", label: "\u7070\u8910" },
  // 强调色档位：鼠尾草绿（#9caf88）
  { key: "sage", hex: "#9caf88", label: "\u9F20\u5C3E\u8349\u7EFF" },
  // 强调色档位：深青色（#0f766e）
  { key: "teal-dark", hex: "#0f766e", label: "\u6DF1\u9752\u8272" },
  // 强调色档位：深青（#0e7490）
  { key: "cyan-deep", hex: "#0e7490", label: "\u6DF1\u9752" },
  // 强调色档位：蔚蓝色（#007ba7）
  { key: "cerulean", hex: "#007ba7", label: "\u851A\u84DD\u8272" },
  // 强调色档位：苍蓝字（#007fff）
  { key: "azure", hex: "#007fff", label: "\u82CD\u84DD\u5B57" },
  // 强调色档位：粉蓝（#b0e0e6）
  { key: "powder-blue", hex: "#b0e0e6", label: "\u7C89\u84DD" },
  // 强调色档位：天青（#87ceeb）
  { key: "light-sky", hex: "#87ceeb", label: "\u5929\u9752" },
  // 强调色档位：矢车菊蓝（#6495ed）
  { key: "cornflower", hex: "#6495ed", label: "\u77E2\u8F66\u83CA\u84DD" },
  // 强调色档位：皇家蓝（#4169e1）
  { key: "royal-blue", hex: "#4169e1", label: "\u7687\u5BB6\u84DD" },
  // 强调色档位：石板蓝（#6a5acd）
  { key: "slate-blue", hex: "#6a5acd", label: "\u77F3\u677F\u84DD" },
  // 强调色档位：薰衣草粉（#fff0f5）
  { key: "lavender-blush", hex: "#fff0f5", label: "\u85B0\u8863\u8349\u7C89" },
  // 强调色档位：蔷薇雾（#ffe4e1）
  { key: "misty-rose", hex: "#ffe4e1", label: "\u8537\u8587\u96FE" },
  // 强调色档位：胭脂粉（#ffc0cb）
  { key: "blush", hex: "#ffc0cb", label: "\u80ED\u8102\u7C89" },
  // 强调色档位：鲑鱼红（#fa8072）
  { key: "salmon", hex: "#fa8072", label: "\u9C91\u9C7C\u7EA2" },
  // 强调色档位：暗紫兰（#9932cc）
  { key: "dark-orchid", hex: "#9932cc", label: "\u6697\u7D2B\u5170" },
  // 强调色档位：兰花紫（#da70d6）
  { key: "orchid", hex: "#da70d6", label: "\u5170\u82B1\u7D2B" },
  // 强调色档位：梅子红（#8e4585）
  { key: "plum", hex: "#8e4585", label: "\u6885\u5B50\u7EA2" },
  // 强调色档位：蓟草紫（#d8bfd8）
  { key: "thistle", hex: "#d8bfd8", label: "\u84DF\u8349\u7D2B" },
  // 强调色档位：淡紫红（#e0b0ff）
  { key: "mauve", hex: "#e0b0ff", label: "\u6DE1\u7D2B\u7EA2" },
  // 强调色档位：钢蓝（#4682b4）
  { key: "steel-blue", hex: "#4682b4", label: "\u94A2\u84DD" },
  // 强调色档位：军校蓝（#5f9ea0）
  { key: "cadet-blue", hex: "#5f9ea0", label: "\u519B\u6821\u84DD" },
  // 强调色档位：海蓝宝石（#7fffd4）
  { key: "aquamarine", hex: "#7fffd4", label: "\u6D77\u84DD\u5B9D\u77F3" },
  // ── 柔和淡彩 20 档 ──────────────────────────────
  // 强调色档位：婴儿粉（#fce4ec）
  { key: "baby-pink", hex: "#fce4ec", label: "\u5A74\u513F\u7C89" },
  // 强调色档位：淡薰衣（#ede7f6）
  { key: "pale-lavender", hex: "#ede7f6", label: "\u6DE1\u85B0\u8863" },
  // 强调色档位：淡薄荷（#e8f5e9）
  { key: "pale-mint", hex: "#e8f5e9", label: "\u6DE1\u8584\u8377" },
  // 强调色档位：淡天蓝（#e1f5fe）
  { key: "pale-sky", hex: "#e1f5fe", label: "\u6DE1\u5929\u84DD" },
  // 强调色档位：淡柠檬（#fff9c4）
  { key: "pale-lemon", hex: "#fff9c4", label: "\u6DE1\u67E0\u6AAC" },
  // 强调色档位：淡蜜桃（#fff3e0）
  { key: "pale-peach", hex: "#fff3e0", label: "\u6DE1\u871C\u6843" },
  // 强调色档位：淡腮红（#fce4ec）
  { key: "pale-blush", hex: "#fce4ec", label: "\u6DE1\u816E\u7EA2" },
  // 强调色档位：淡丁香（#f3e5f5）
  { key: "pale-lilac", hex: "#f3e5f5", label: "\u6DE1\u4E01\u9999" },
  // 强调色档位：淡水蓝（#e0f7fa）
  { key: "pale-aqua", hex: "#e0f7fa", label: "\u6DE1\u6C34\u84DD" },
  // 强调色档位：淡酸橙（#f1f8e9）
  { key: "pale-lime", hex: "#f1f8e9", label: "\u6DE1\u9178\u6A59" },
  // 强调色档位：淡玫瑰（#fce4ec）
  { key: "pale-rose", hex: "#fce4ec", label: "\u6DE1\u73AB\u7470" },
  // 强调色档位：淡鲑鱼（#fff0eb）
  { key: "pale-salmon", hex: "#fff0eb", label: "\u6DE1\u9C91\u9C7C" },
  // 强调色档位：淡珊瑚（#ffe8e0）
  { key: "pale-coral", hex: "#ffe8e0", label: "\u6DE1\u73CA\u745A" },
  // 强调色档位：淡金（#fff8e1）
  { key: "pale-gold", hex: "#fff8e1", label: "\u6DE1\u91D1" },
  // 强调色档位：淡鼠尾草（#f1f8e9）
  { key: "pale-sage", hex: "#f1f8e9", label: "\u6DE1\u9F20\u5C3E\u8349" },
  // 强调色档位：淡天青（#e3f2fd）
  { key: "pale-sky-blue", hex: "#e3f2fd", label: "\u6DE1\u5929\u9752" },
  // 强调色档位：淡梅子（#f3e5f5）
  { key: "pale-plum", hex: "#f3e5f5", label: "\u6DE1\u6885\u5B50" },
  // 强调色档位：淡香槟（#fef9e7）
  { key: "pale-champagne", hex: "#fef9e7", label: "\u6DE1\u9999\u69DF" },
  // 强调色档位：淡红木（#fbe9e7）
  { key: "pale-rosewood", hex: "#fbe9e7", label: "\u6DE1\u7EA2\u6728" },
  // 强调色档位：淡海沫（#e8f5e9）
  { key: "pale-seafoam", hex: "#e8f5e9", label: "\u6DE1\u6D77\u6CAB" },
  // ── 明亮霓虹 15 档 ──────────────────────────────
  // 强调色档位：霓虹粉（#ff1493）
  { key: "neon-pink", hex: "#ff1493", label: "\u9713\u8679\u7C89" },
  // 强调色档位：霓虹绿（#39ff14）
  { key: "neon-green", hex: "#39ff14", label: "\u9713\u8679\u7EFF" },
  // 强调色档位：霓虹青（#00ffff）
  { key: "neon-cyan", hex: "#00ffff", label: "\u9713\u8679\u9752" },
  // 强调色档位：霓虹橙（#ff6600）
  { key: "neon-orange", hex: "#ff6600", label: "\u9713\u8679\u6A59" },
  // 强调色档位：霓虹紫（#bf00ff）
  { key: "neon-purple", hex: "#bf00ff", label: "\u9713\u8679\u7D2B" },
  // 强调色档位：霓虹黄（#ffff00）
  { key: "neon-yellow", hex: "#ffff00", label: "\u9713\u8679\u9EC4" },
  // 强调色档位：霓虹红（#ff003c）
  { key: "neon-red", hex: "#ff003c", label: "\u9713\u8679\u7EA2" },
  // 强调色档位：霓虹蓝（#0066ff）
  { key: "neon-blue", hex: "#0066ff", label: "\u9713\u8679\u84DD" },
  // 强调色档位：霓虹洋红（#ff00ff）
  { key: "neon-magenta", hex: "#ff00ff", label: "\u9713\u8679\u6D0B\u7EA2" },
  // 强调色档位：霓虹酸橙（#ccff00）
  { key: "neon-lime", hex: "#ccff00", label: "\u9713\u8679\u9178\u6A59" },
  // 强调色档位：霓虹松石（#00ffcc）
  { key: "neon-turquoise", hex: "#00ffcc", label: "\u9713\u8679\u677E\u77F3" },
  // 强调色档位：霓虹鲑鱼（#ff8c69）
  { key: "neon-salmon", hex: "#ff8c69", label: "\u9713\u8679\u9C91\u9C7C" },
  // 强调色档位：霓虹金（#ffd700）
  { key: "neon-gold", hex: "#ffd700", label: "\u9713\u8679\u91D1" },
  // 强调色档位：霓虹青绿（#00ff9f）
  { key: "neon-teal", hex: "#00ff9f", label: "\u9713\u8679\u9752\u7EFF" },
  // 强调色档位：霓虹靛蓝（#4b0082）
  { key: "neon-indigo", hex: "#4b0082", label: "\u9713\u8679\u975B\u84DD" },
  // ── 深色大地 15 档 ──────────────────────────────
  // 强调色档位：深棕（#3e2723）
  { key: "deep-brown", hex: "#3e2723", label: "\u6DF1\u68D5" },
  // 强调色档位：深褐（#5d4037）
  { key: "deep-tan", hex: "#5d4037", label: "\u6DF1\u8910" },
  // 强调色档位：深赭（#4e342e）
  { key: "deep-umber", hex: "#4e342e", label: "\u6DF1\u8D6D" },
  // 强调色档位：深铜（#6d4c41）
  { key: "deep-copper", hex: "#6d4c41", label: "\u6DF1\u94DC" },
  // 强调色档位：深酒红（#4a0e0e）
  { key: "deep-burgundy", hex: "#4a0e0e", label: "\u6DF1\u9152\u7EA2" },
  // 强调色档位：深栗色（#4a148c）
  { key: "deep-maroon", hex: "#4a148c", label: "\u6DF1\u6817\u8272" },
  // 强调色档位：深橄榄（#33691e）
  { key: "deep-olive", hex: "#33691e", label: "\u6DF1\u6A44\u6984" },
  // 强调色档位：深青绿（#004d40）
  { key: "deep-teal", hex: "#004d40", label: "\u6DF1\u9752\u7EFF" },
  // 强调色档位：深海军（#0a1929）
  { key: "deep-navy", hex: "#0a1929", label: "\u6DF1\u6D77\u519B" },
  // 强调色档位：深炭（#1a1a1a）
  { key: "deep-charcoal", hex: "#1a1a1a", label: "\u6DF1\u70AD" },
  // 强调色档位：深石板（#263238）
  { key: "deep-slate", hex: "#263238", label: "\u6DF1\u77F3\u677F" },
  // 强调色档位：深梅子（#2d1b3e）
  { key: "deep-plum", hex: "#2d1b3e", label: "\u6DF1\u6885\u5B50" },
  // 强调色档位：深铁锈（#4a2c17）
  { key: "deep-rust", hex: "#4a2c17", label: "\u6DF1\u94C1\u9508" },
  // 强调色档位：深赭石（#3b1f0b）
  { key: "deep-sienna", hex: "#3b1f0b", label: "\u6DF1\u8D6D\u77F3" },
  // 强调色档位：深咖啡（#1b0f0a）
  { key: "deep-espresso", hex: "#1b0f0a", label: "\u6DF1\u5496\u5561" },
  // ── 暖色陶土 10 档 ──────────────────────────────
  // 强调色档位：陶土红（#c75b39）
  { key: "terracotta", hex: "#c75b39", label: "\u9676\u571F\u7EA2" },
  // 强调色档位：焦赭（#e97451）
  { key: "burnt-sienna", hex: "#e97451", label: "\u7126\u8D6D" },
  // 强调色档位：生赭（#c19a6b）
  { key: "raw-sienna", hex: "#c19a6b", label: "\u751F\u8D6D" },
  // 强调色档位：沙棕（#f4a460）
  { key: "sandy-brown", hex: "#f4a460", label: "\u6C99\u68D5" },
  // 强调色档位：秘鲁棕（#cd853f）
  { key: "peru", hex: "#cd853f", label: "\u79D8\u9C81\u68D5" },
  // 强调色档位：深巧克力（#4e2f1c）
  { key: "chocolate-deep", hex: "#4e2f1c", label: "\u6DF1\u5DE7\u514B\u529B" },
  // 强调色档位：可可棕（#d2691e）
  { key: "cocoa", hex: "#d2691e", label: "\u53EF\u53EF\u68D5" },
  // 强调色档位：栗色（#8b4513）
  { key: "chestnut", hex: "#8b4513", label: "\u6817\u8272" },
  // 强调色档位：红棕（#6b3a2a）
  { key: "auburn", hex: "#6b3a2a", label: "\u7EA2\u68D5" },
  // 强调色档位：栗褐（#80461b）
  { key: "russet", hex: "#80461b", label: "\u6817\u8910" },
  // ── 冷色石板 10 档 ──────────────────────────────
  // 强调色档位：蓝石板（#607d8b）
  { key: "blue-slate", hex: "#607d8b", label: "\u84DD\u77F3\u677F" },
  // 强调色档位：钢灰（#455a64）
  { key: "steel", hex: "#455a64", label: "\u94A2\u7070" },
  // 强调色档位：石墨（#37474f）
  { key: "graphite", hex: "#37474f", label: "\u77F3\u58A8" },
  // 强调色档位：柏油（#263238）
  { key: "asphalt", hex: "#263238", label: "\u67CF\u6CB9" },
  // 强调色档位：石板青（#546e7a）
  { key: "slate-cyan", hex: "#546e7a", label: "\u77F3\u677F\u9752" },
  // 强调色档位：石板蓝2（#37474f）
  { key: "slateblue2", hex: "#37474f", label: "\u77F3\u677F\u84DD2" },
  // 强调色档位：石板绿（#455a64）
  { key: "slate-green", hex: "#455a64", label: "\u77F3\u677F\u7EFF" },
  // 强调色档位：石板灰（#607d8b）
  { key: "slate-gray", hex: "#607d8b", label: "\u77F3\u677F\u7070" },
  // 强调色档位：蓝灰（#78909c）
  { key: "blue-gray", hex: "#78909c", label: "\u84DD\u7070" },
  // 强调色档位：暖石板（#546e7a）
  { key: "warm-slate", hex: "#546e7a", label: "\u6696\u77F3\u677F" },
  // ── 浆果/酒红 10 档 ─────────────────────────────
  // 强调色档位：酒红（#722f37）
  { key: "wine", hex: "#722f37", label: "\u9152\u7EA2" },
  // 强调色档位：葡萄紫（#6c3483）
  { key: "grape", hex: "#6c3483", label: "\u8461\u8404\u7D2B" },
  // 强调色档位：深梅子（#4a0e4e）
  { key: "plum-deep", hex: "#4a0e4e", label: "\u6DF1\u6885\u5B50" },
  // 强调色档位：桑葚（#6b0f4a）
  { key: "mulberry", hex: "#6b0f4a", label: "\u6851\u845A" },
  // 强调色档位：黑莓（#1a0a2e）
  { key: "blackberry", hex: "#1a0a2e", label: "\u9ED1\u8393" },
  // 强调色档位：接骨木（#3d1c5e）
  { key: "elderberry", hex: "#3d1c5e", label: "\u63A5\u9AA8\u6728" },
  // 强调色档位：阿萨伊（#4a1c5c）
  { key: "acai", hex: "#4a1c5c", label: "\u963F\u8428\u4F0A" },
  // 强调色档位：蔓越莓（#8b0a2e）
  { key: "cranberry", hex: "#8b0a2e", label: "\u8513\u8D8A\u8393" },
  // 强调色档位：覆盆子（#a0245a）
  { key: "raspberry", hex: "#a0245a", label: "\u8986\u76C6\u5B50" },
  // 强调色档位：黑醋栗（#2d1b4e）
  { key: "blackcurrant", hex: "#2d1b4e", label: "\u9ED1\u918B\u6817" },
  // ── 深林绿 10 档 ────────────────────────────────
  // 强调色档位：深林绿（#1b4332）
  { key: "forest-deep", hex: "#1b4332", label: "\u6DF1\u6797\u7EFF" },
  // 强调色档位：深松绿（#1b3a2d）
  { key: "pine-deep", hex: "#1b3a2d", label: "\u6DF1\u677E\u7EFF" },
  // 强调色档位：苔藓绿（#4a7c59）
  { key: "moss", hex: "#4a7c59", label: "\u82D4\u85D3\u7EFF" },
  // 强调色档位：蕨绿（#3d5a3e）
  { key: "fern", hex: "#3d5a3e", label: "\u8568\u7EFF" },
  // 强调色档位：丛林绿（#0a3d0a）
  { key: "jungle", hex: "#0a3d0a", label: "\u4E1B\u6797\u7EFF" },
  // 强调色档位：棕榈绿（#1e5631）
  { key: "palm", hex: "#1e5631", label: "\u68D5\u6988\u7EFF" },
  // 强调色档位：柳绿（#3a6b35）
  { key: "willow", hex: "#3a6b35", label: "\u67F3\u7EFF" },
  // 强调色档位：冬青绿（#1a3c1a）
  { key: "holly", hex: "#1a3c1a", label: "\u51AC\u9752\u7EFF" },
  // 强调色档位：常春藤（#2d5a27）
  { key: "ivy", hex: "#2d5a27", label: "\u5E38\u6625\u85E4" },
  // 强调色档位：雪松绿（#3e2723）
  { key: "cedar", hex: "#3e2723", label: "\u96EA\u677E\u7EFF" },
  // ── 天空/青色 15 档 ──────────────────────────────
  // 强调色档位：浅天蓝（#87ceeb）
  { key: "sky-light", hex: "#87ceeb", label: "\u6D45\u5929\u84DD" },
  // 强调色档位：中天空（#5dade2）
  { key: "sky-mid", hex: "#5dade2", label: "\u4E2D\u5929\u7A7A" },
  // 强调色档位：深天空（#2e86c1）
  { key: "sky-deep", hex: "#2e86c1", label: "\u6DF1\u5929\u7A7A" },
  // 强调色档位：亮青（#00e5ff）
  { key: "cyan-bright", hex: "#00e5ff", label: "\u4EAE\u9752" },
  // 强调色档位：深青（#006064）
  { key: "cyan-deep2", hex: "#006064", label: "\u6DF1\u9752" },
  // 强调色档位：青绿（#00ced1）
  { key: "aqua", hex: "#00ced1", label: "\u9752\u7EFF" },
  // 强调色档位：浅松石（#48d1cc）
  { key: "turquoise-light", hex: "#48d1cc", label: "\u6D45\u677E\u77F3" },
  // 强调色档位：浅青绿（#26c6da）
  { key: "teal-light", hex: "#26c6da", label: "\u6D45\u9752\u7EFF" },
  // 强调色档位：浅蔚蓝（#0288d1）
  { key: "cerulean-light", hex: "#0288d1", label: "\u6D45\u851A\u84DD" },
  // 强调色档位：蓝宝石（#0f52ba）
  { key: "sapphire", hex: "#0f52ba", label: "\u84DD\u5B9D\u77F3" },
  // 强调色档位：道奇蓝（#1e90ff）
  { key: "dodger", hex: "#1e90ff", label: "\u9053\u5947\u84DD" },
  // 强调色档位：深矢车菊（#4169e1）
  { key: "cornflower-deep", hex: "#4169e1", label: "\u6DF1\u77E2\u8F66\u83CA" },
  // 强调色档位：中蓝（#0000cd）
  { key: "medium-blue", hex: "#0000cd", label: "\u4E2D\u84DD" },
  // 强调色档位：浅皇家蓝（#4361ee）
  { key: "royal-light", hex: "#4361ee", label: "\u6D45\u7687\u5BB6\u84DD" },
  // 强调色档位：浅靛蓝（#5c6bc0）
  { key: "indigo-light", hex: "#5c6bc0", label: "\u6D45\u975B\u84DD" },
  // ── 珊瑚/蜜桃 10 档 ─────────────────────────────
  // 强调色档位：浅珊瑚（#ff7f50）
  { key: "coral-light", hex: "#ff7f50", label: "\u6D45\u73CA\u745A" },
  // 强调色档位：深珊瑚（#ff4757）
  { key: "coral-deep", hex: "#ff4757", label: "\u6DF1\u73CA\u745A" },
  // 强调色档位：浅鲑鱼（#fa8072）
  { key: "salmon-light", hex: "#fa8072", label: "\u6D45\u9C91\u9C7C" },
  // 强调色档位：杏色（#fbceb1）
  { key: "apricot", hex: "#fbceb1", label: "\u674F\u8272" },
  // 强调色档位：甜瓜（#fdcb6e）
  { key: "melon", hex: "#fdcb6e", label: "\u751C\u74DC" },
  // 强调色档位：橘子（#ff9f43）
  { key: "tangerine", hex: "#ff9f43", label: "\u6A58\u5B50" },
  // 强调色档位：柿子（#e67e22）
  { key: "persimmon", hex: "#e67e22", label: "\u67FF\u5B50" },
  // 强调色档位：木瓜（#ff6348）
  { key: "papaya", hex: "#ff6348", label: "\u6728\u74DC" },
  // 强调色档位：番石榴红（#e74c3c）
  { key: "guava", hex: "#e74c3c", label: "\u756A\u77F3\u69B4\u7EA2" },
  // 强调色档位：西瓜红（#fd79a8）
  { key: "watermelon", hex: "#fd79a8", label: "\u897F\u74DC\u7EA2" },
  // ── 奶油/象牙 10 档 ─────────────────────────────
  // 强调色档位：奶油（#fffdd0）
  { key: "cream", hex: "#fffdd0", label: "\u5976\u6CB9" },
  // 强调色档位：浅象牙（#fffff0）
  { key: "ivory-light", hex: "#fffff0", label: "\u6D45\u8C61\u7259" },
  // 强调色档位：米色（#f5f5dc）
  { key: "beige", hex: "#f5f5dc", label: "\u7C73\u8272" },
  // 强调色档位：亚麻（#faf0e6）
  { key: "linen", hex: "#faf0e6", label: "\u4E9A\u9EBB" },
  // 强调色档位：古董白（#faebd7）
  { key: "antique", hex: "#faebd7", label: "\u53E4\u8463\u767D" },
  // 强调色档位：纳瓦霍白（#ffdead）
  { key: "navajo", hex: "#ffdead", label: "\u7EB3\u74E6\u970D\u767D" },
  // 强调色档位：漂白（#ffebcd）
  { key: "blanched", hex: "#ffebcd", label: "\u6F02\u767D" },
  // 强调色档位：小麦（#f5deb3）
  { key: "wheat", hex: "#f5deb3", label: "\u5C0F\u9EA6" },
  // 强调色档位：玉米丝（#fff8dc）
  { key: "cornsilk", hex: "#fff8dc", label: "\u7389\u7C73\u4E1D" },
  // 强调色档位：柠檬绸（#fffacd）
  { key: "lemon-chiffon", hex: "#fffacd", label: "\u67E0\u6AAC\u7EF8" },
  // ── 薰衣草/紫罗兰 15 档 ────────────────────────
  // 强调色档位：浅薰衣（#b8a9c9）
  { key: "lavender-light", hex: "#b8a9c9", label: "\u6D45\u85B0\u8863" },
  // 强调色档位：深薰衣（#9b59b6）
  { key: "lavender-deep", hex: "#9b59b6", label: "\u6DF1\u85B0\u8863" },
  // 强调色档位：浅兰花（#da70d6）
  { key: "orchid-light", hex: "#da70d6", label: "\u6D45\u5170\u82B1" },
  // 强调色档位：深兰花（#9932cc）
  { key: "orchid-deep", hex: "#9932cc", label: "\u6DF1\u5170\u82B1" },
  // 强调色档位：浅紫罗兰（#8a2be2）
  { key: "violet-light", hex: "#8a2be2", label: "\u6D45\u7D2B\u7F57\u5170" },
  // 强调色档位：深紫罗兰（#4b0082）
  { key: "violet-deep", hex: "#4b0082", label: "\u6DF1\u7D2B\u7F57\u5170" },
  // 强调色档位：鸢尾紫（#5b2c6f）
  { key: "iris", hex: "#5b2c6f", label: "\u9E22\u5C3E\u7D2B" },
  // 强调色档位：深紫藤（#6c3483）
  { key: "wisteria-deep", hex: "#6c3483", label: "\u6DF1\u7D2B\u85E4" },
  // 强调色档位：紫水晶（#9966cc）
  { key: "amethyst", hex: "#9966cc", label: "\u7D2B\u6C34\u6676" },
  // 强调色档位：浅葡萄（#c39bd3）
  { key: "grape-light", hex: "#c39bd3", label: "\u6D45\u8461\u8404" },
  // 强调色档位：薰衣草颊（#f8e8ff）
  { key: "lavender-blush2", hex: "#f8e8ff", label: "\u85B0\u8863\u8349\u988A" },
  // 强调色档位：浅淡紫（#e8d0f0）
  { key: "mauve-light", hex: "#e8d0f0", label: "\u6D45\u6DE1\u7D2B" },
  // 强调色档位：浅蓟草（#d8bfd8）
  { key: "thistle-light", hex: "#d8bfd8", label: "\u6D45\u84DF\u8349" },
  // 强调色档位：浅梅子（#d8b0d0）
  { key: "plum-light", hex: "#d8b0d0", label: "\u6D45\u6885\u5B50" },
  // 强调色档位：浅洋红（#f0a0c0）
  { key: "magenta-light", hex: "#f0a0c0", label: "\u6D45\u6D0B\u7EA2" },
  // ── 薄荷/海沫 10 档 ─────────────────────────────
  // 强调色档位：浅薄荷（#b2f5ea）
  { key: "mint-light", hex: "#b2f5ea", label: "\u6D45\u8584\u8377" },
  // 强调色档位：深薄荷（#0d9488）
  { key: "mint-dark", hex: "#0d9488", label: "\u6DF1\u8584\u8377" },
  // 强调色档位：浅海沫（#a7f3d0）
  { key: "seafoam-light", hex: "#a7f3d0", label: "\u6D45\u6D77\u6CAB" },
  // 强调色档位：茶绿（#d0f0c0）
  { key: "tea-green", hex: "#d0f0c0", label: "\u8336\u7EFF" },
  // 强调色档位：开心果（#93c572）
  { key: "pistachio", hex: "#93c572", label: "\u5F00\u5FC3\u679C" },
  // 强调色档位：猕猴桃绿（#8bc34a）
  { key: "kiwi", hex: "#8bc34a", label: "\u7315\u7334\u6843\u7EFF" },
  // 强调色档位：蜜瓜绿（#f0fff0）
  { key: "honeydew", hex: "#f0fff0", label: "\u871C\u74DC\u7EFF" },
  // 强调色档位：浅绿（#90ee90）
  { key: "light-green", hex: "#90ee90", label: "\u6D45\u7EFF" },
  // 强调色档位：苍白绿（#98fb98）
  { key: "pale-green", hex: "#98fb98", label: "\u82CD\u767D\u7EFF" },
  // 强调色档位：春绿（#00ff7f）
  { key: "spring-green", hex: "#00ff7f", label: "\u6625\u7EFF" },
  // ── 金色/琥珀 10 档 ─────────────────────────────
  // 强调色档位：浅金（#ffd700）
  { key: "gold-light", hex: "#ffd700", label: "\u6D45\u91D1" },
  // 强调色档位：深金（#b8860b）
  { key: "gold-deep", hex: "#b8860b", label: "\u6DF1\u91D1" },
  // 强调色档位：浅琥珀（#ffbf00）
  { key: "amber-light2", hex: "#ffbf00", label: "\u6D45\u7425\u73C0" },
  // 强调色档位：深琥珀（#ff8c00）
  { key: "amber-deep", hex: "#ff8c00", label: "\u6DF1\u7425\u73C0" },
  // 强调色档位：蜂蜜金（#ffd700）
  { key: "honey", hex: "#ffd700", label: "\u8702\u871C\u91D1" },
  // 强调色档位：藏红花（#f4a460）
  { key: "saffron", hex: "#f4a460", label: "\u85CF\u7EA2\u82B1" },
  // 强调色档位：浅芥末（#ffdb58）
  { key: "mustard-light", hex: "#ffdb58", label: "\u6D45\u82A5\u672B" },
  // 强调色档位：黄玉（#ffc87c）
  { key: "topaz", hex: "#ffc87c", label: "\u9EC4\u7389" },
  // 强调色档位：黄晶（#e4d00a）
  { key: "citrine", hex: "#e4d00a", label: "\u9EC4\u6676" },
  // ── 玫瑰/粉色 10 档 ─────────────────────────────
  // 强调色档位：浅玫瑰（#ffb6c1）
  { key: "rose-light", hex: "#ffb6c1", label: "\u6D45\u73AB\u7470" },
  // 强调色档位：深玫瑰（#c2185b）
  { key: "rose-deep", hex: "#c2185b", label: "\u6DF1\u73AB\u7470" },
  // 强调色档位：浅粉红（#ffc0cb）
  { key: "pink-light", hex: "#ffc0cb", label: "\u6D45\u7C89\u7EA2" },
  // 强调色档位：深粉红（#c71585）
  { key: "pink-deep", hex: "#c71585", label: "\u6DF1\u7C89\u7EA2" },
  // 强调色档位：品红（#ff00ff）
  { key: "fuchsia", hex: "#ff00ff", label: "\u54C1\u7EA2" },
  // 强调色档位：热粉（#ff69b4）
  { key: "hot-pink", hex: "#ff69b4", label: "\u70ED\u7C89" },
  // 强调色档位：深粉（#ff1493）
  { key: "deep-pink", hex: "#ff1493", label: "\u6DF1\u7C89" },
  // 强调色档位：浅腮红（#ffe4e1）
  { key: "blush-light", hex: "#ffe4e1", label: "\u6D45\u816E\u7EA2" },
  // 强调色档位：浅鲑鱼（#fa8072）
  { key: "salmon-light2", hex: "#fa8072", label: "\u6D45\u9C91\u9C7C" },
  // 强调色档位：浅珊瑚（#ff7f50）
  { key: "coral-light2", hex: "#ff7f50", label: "\u6D45\u73CA\u745A" },
  // ── 深红/猩红 10 档 ─────────────────────────────
  // 强调色档位：浅猩红（#dc143c）
  { key: "crimson-light", hex: "#dc143c", label: "\u6D45\u7329\u7EA2" },
  // 强调色档位：猩红（#ff2400）
  { key: "scarlet", hex: "#ff2400", label: "\u7329\u7EA2" },
  // 强调色档位：樱桃红（#de3163）
  { key: "cherry", hex: "#de3163", label: "\u6A31\u6843\u7EA2" },
  // 强调色档位：红宝石（#9b111e）
  { key: "ruby", hex: "#9b111e", label: "\u7EA2\u5B9D\u77F3" },
  // 强调色档位：石榴石（#733635）
  { key: "garnet", hex: "#733635", label: "\u77F3\u69B4\u77F3" },
  // 强调色档位：枢机红（#c41e3a）
  { key: "cardinal", hex: "#c41e3a", label: "\u67A2\u673A\u7EA2" },
  // 强调色档位：朱红（#e34234）
  { key: "vermillion", hex: "#e34234", label: "\u6731\u7EA2" },
  // 强调色档位：朱砂（#e34234）
  { key: "cinnabar", hex: "#e34234", label: "\u6731\u7802" },
  // 强调色档位：深番茄（#ff6347）
  { key: "tomato-deep", hex: "#ff6347", label: "\u6DF1\u756A\u8304" },
  // 强调色档位：红橙（#ff4500）
  { key: "red-orange", hex: "#ff4500", label: "\u7EA2\u6A59" },
  // ── 橄榄/深绿 10 档 ─────────────────────────────
  // 强调色档位：深橄榄（#556b2f）
  { key: "olive-dark", hex: "#556b2f", label: "\u6DF1\u6A44\u6984" },
  // 强调色档位：橄榄褐（#6b8e23）
  { key: "olive-drab", hex: "#6b8e23", label: "\u6A44\u6984\u8910" },
  // 强调色档位：森林绿（#228b22）
  { key: "forest-green", hex: "#228b22", label: "\u68EE\u6797\u7EFF" },
  // 强调色档位：猎人绿（#355e3b）
  { key: "hunter-green", hex: "#355e3b", label: "\u730E\u4EBA\u7EFF" },
  // 强调色档位：深翡翠（#046307）
  { key: "emerald-dark", hex: "#046307", label: "\u6DF1\u7FE1\u7FE0" },
  // 强调色档位：翡翠（#00a86b）
  { key: "jade", hex: "#00a86b", label: "\u7FE1\u7FE0" },
  // 强调色档位：深青绿（#004d40）
  { key: "teal-dark2", hex: "#004d40", label: "\u6DF1\u9752\u7EFF" },
  // 强调色档位：深青（#008b8b）
  { key: "cyan-dark", hex: "#008b8b", label: "\u6DF1\u9752" },
  // 强调色档位：深海绿（#2e8b57）
  { key: "sea-green-deep", hex: "#2e8b57", label: "\u6DF1\u6D77\u7EFF" },
  // 强调色档位：中海绿（#3cb371）
  { key: "medium-sea", hex: "#3cb371", label: "\u4E2D\u6D77\u7EFF" },
  // ── 深海军/钴蓝 10 档 ───────────────────────────
  // 强调色档位：深海军（#000080）
  { key: "navy-deep", hex: "#000080", label: "\u6DF1\u6D77\u519B" },
  // 强调色档位：午夜蓝（#191970）
  { key: "midnight-blue", hex: "#191970", label: "\u5348\u591C\u84DD" },
  // 强调色档位：深蓝宝（#0f2b5b）
  { key: "sapphire-deep", hex: "#0f2b5b", label: "\u6DF1\u84DD\u5B9D" },
  // 强调色档位：深靛蓝（#2e0854）
  { key: "indigo-deep2", hex: "#2e0854", label: "\u6DF1\u975B\u84DD" },
  // 强调色档位：深皇家蓝（#1a237e）
  { key: "royal-blue-deep", hex: "#1a237e", label: "\u6DF1\u7687\u5BB6\u84DD" },
  // 强调色档位：深钴蓝（#0047ab）
  { key: "cobalt-deep", hex: "#0047ab", label: "\u6DF1\u94B4\u84DD" },
  // 强调色档位：深钢蓝（#4682b4）
  { key: "steel-blue-deep", hex: "#4682b4", label: "\u6DF1\u94A2\u84DD" },
  // 强调色档位：深石板蓝（#483d8b）
  { key: "slate-blue-deep", hex: "#483d8b", label: "\u6DF1\u77F3\u677F\u84DD" },
  // 强调色档位：深石板（#483d8b）
  { key: "dark-slate", hex: "#483d8b", label: "\u6DF1\u77F3\u677F" },
  // 强调色档位：深靛蓝（#1a1a6e）
  { key: "deep-indigo", hex: "#1a1a6e", label: "\u6DF1\u975B\u84DD" },
  // ── 钢铁/工业 10 档 ─────────────────────────────
  // 强调色档位：铁灰（#696969）
  { key: "iron", hex: "#696969", label: "\u94C1\u7070" },
  // 强调色档位：钛灰（#545454）
  { key: "titanium", hex: "#545454", label: "\u949B\u7070" },
  // 强调色档位：铬灰（#a9a9a9）
  { key: "chrome", hex: "#a9a9a9", label: "\u94EC\u7070" },
  // 强调色档位：拉丝（#8a8a8a）
  { key: "brushed", hex: "#8a8a8a", label: "\u62C9\u4E1D" },
  // 强调色档位：枪金属（#2c3539）
  { key: "gunmetal", hex: "#2c3539", label: "\u67AA\u91D1\u5C5E" },
  // 强调色档位：黑曜石（#1c1c1c）
  { key: "obsidian", hex: "#1c1c1c", label: "\u9ED1\u66DC\u77F3" },
  // 强调色档位：黑玛瑙（#353839）
  { key: "onyx", hex: "#353839", label: "\u9ED1\u739B\u7459" },
  // 强调色档位：花岗岩（#676767）
  { key: "granite", hex: "#676767", label: "\u82B1\u5C97\u5CA9" },
  // 强调色档位：混凝土（#9ca3af）
  { key: "concrete", hex: "#9ca3af", label: "\u6DF7\u51DD\u571F" },
  // 强调色档位：石灰（#b0b0b0）
  { key: "stone", hex: "#b0b0b0", label: "\u77F3\u7070" },
  // ── 暖灰/棕灰 10 档 ─────────────────────────────
  // 强调色档位：浅褐灰（#8b7d6b）
  { key: "taupe-light", hex: "#8b7d6b", label: "\u6D45\u8910\u7070" },
  // 强调色档位：深褐灰（#483c32）
  { key: "taupe-deep", hex: "#483c32", label: "\u6DF1\u8910\u7070" },
  // 强调色档位：浅暖灰（#a09a94）
  { key: "warm-gray-light", hex: "#a09a94", label: "\u6D45\u6696\u7070" },
  // 强调色档位：深暖灰（#5c534a）
  { key: "warm-gray-deep", hex: "#5c534a", label: "\u6DF1\u6696\u7070" },
  // 强调色档位：深米色（#d2b48c）
  { key: "beige-dark", hex: "#d2b48c", label: "\u6DF1\u7C73\u8272" },
  // 强调色档位：浅沙色（#c2b280）
  { key: "sand-light", hex: "#c2b280", label: "\u6D45\u6C99\u8272" },
  // 强调色档位：深沙色（#8b7355）
  { key: "sand-deep", hex: "#8b7355", label: "\u6DF1\u6C99\u8272" },
  // 强调色档位：深卡其（#8b7d6b）
  { key: "khaki-dark", hex: "#8b7d6b", label: "\u6DF1\u5361\u5176" },
  // 强调色档位：浅咖啡（#6f4e37）
  { key: "espresso-light", hex: "#6f4e37", label: "\u6D45\u5496\u5561" },
  // 强调色档位：摩卡（#6f4e37）
  { key: "mocha", hex: "#6f4e37", label: "\u6469\u5361" },
  // ── 亮黄/柠檬 10 档 ─────────────────────────────
  // 强调色档位：柠檬黄（#fff44f）
  { key: "lemon", hex: "#fff44f", label: "\u67E0\u6AAC\u9EC4" },
  // 强调色档位：金黄（#ffd700）
  { key: "golden-yellow", hex: "#ffd700", label: "\u91D1\u9EC4" },
  // 强调色档位：向日葵（#ffda03）
  { key: "sunflower", hex: "#ffda03", label: "\u5411\u65E5\u8475" },
  // 强调色档位：金丝雀（#ffef00）
  { key: "canary", hex: "#ffef00", label: "\u91D1\u4E1D\u96C0" },
  // 强调色档位：香蕉黄（#ffe135）
  { key: "banana", hex: "#ffe135", label: "\u9999\u8549\u9EC4" },
  // 强调色档位：玉米黄（#fbce01）
  { key: "maize", hex: "#fbce01", label: "\u7389\u7C73\u9EC4" },
  // 强调色档位：浅金盏（#ffc300）
  { key: "marigold-light", hex: "#ffc300", label: "\u6D45\u91D1\u76CF" },
  // 强调色档位：黄绿（#9acd32）
  { key: "yellow-green", hex: "#9acd32", label: "\u9EC4\u7EFF" },
  // 强调色档位：黄绿色（#7fff00）
  { key: "chartreuse", hex: "#7fff00", label: "\u9EC4\u7EFF\u8272" },
  // ── 橙/铜 10 档 ─────────────────────────────────
  // 强调色档位：铜色（#b87333）
  { key: "copper", hex: "#b87333", label: "\u94DC\u8272" },
  // 强调色档位：青铜（#cd7f32）
  { key: "bronze", hex: "#cd7f32", label: "\u9752\u94DC" },
  // 强调色档位：黄铜（#b5a642）
  { key: "brass", hex: "#b5a642", label: "\u9EC4\u94DC" },
  // 强调色档位：浅铁锈（#b7410e）
  { key: "rust-light", hex: "#b7410e", label: "\u6D45\u94C1\u9508" },
  // 强调色档位：中铁锈（#8b4513）
  { key: "rust-mid", hex: "#8b4513", label: "\u4E2D\u94C1\u9508" },
  // 强调色档位：肉桂（#d2691e）
  { key: "cinnamon", hex: "#d2691e", label: "\u8089\u6842" },
  // 强调色档位：焦糖（#af6f47）
  { key: "caramel", hex: "#af6f47", label: "\u7126\u7CD6" },
  // 强调色档位：焦橙（#cc5500）
  { key: "burnt-orange", hex: "#cc5500", label: "\u7126\u6A59" },
  // 强调色档位：琥珀橙（#ff8c00）
  { key: "amber-orange", hex: "#ff8c00", label: "\u7425\u73C0\u6A59" },
  // 强调色档位：深橘子（#ff8c42）
  { key: "tangerine-deep", hex: "#ff8c42", label: "\u6DF1\u6A58\u5B50" },
  // ── 青/蓝绿 10 档 ───────────────────────────────
  // 强调色档位：青绿（#008080）
  { key: "teal-aqua", hex: "#008080", label: "\u9752\u7EFF" },
  // 强调色档位：深青绿（#008b8b）
  { key: "aqua-deep", hex: "#008b8b", label: "\u6DF1\u9752\u7EFF" },
  // 强调色档位：深松石（#40e0d0）
  { key: "turquoise-deep", hex: "#40e0d0", label: "\u6DF1\u677E\u77F3" },
  // 强调色档位：深青（#008b8b）
  { key: "cyan-deep3", hex: "#008b8b", label: "\u6DF1\u9752" },
  // 强调色档位：深海沫（#2e8b8b）
  { key: "seafoam-deep", hex: "#2e8b8b", label: "\u6DF1\u6D77\u6CAB" },
  // 强调色档位：深薄荷（#00695c）
  { key: "mint-deep", hex: "#00695c", label: "\u6DF1\u8584\u8377" },
  // 强调色档位：深翡翠（#00695c）
  { key: "jade-deep", hex: "#00695c", label: "\u6DF1\u7FE1\u7FE0" },
  // 强调色档位：深青（#006064）
  { key: "cyan-dark2", hex: "#006064", label: "\u6DF1\u9752" },
  // 强调色档位：深青绿（#004d40）
  { key: "teal-dark3", hex: "#004d40", label: "\u6DF1\u9752\u7EFF" },
  // 强调色档位：浅青绿（#e0f7fa）
  { key: "aqua-light", hex: "#e0f7fa", label: "\u6D45\u9752\u7EFF" },
  // ── 梅子/紫 10 档 ───────────────────────────────
  // 强调色档位：深梅子（#4a0e4e）
  { key: "plum-deep2", hex: "#4a0e4e", label: "\u6DF1\u6885\u5B50" },
  // 强调色档位：深紫罗兰（#4b0082）
  { key: "violet-deep2", hex: "#4b0082", label: "\u6DF1\u7D2B\u7F57\u5170" },
  // 强调色档位：深靛蓝（#2e0854）
  { key: "indigo-deep3", hex: "#2e0854", label: "\u6DF1\u975B\u84DD" },
  // 强调色档位：深紫（#4a0e4e）
  { key: "purple-deep", hex: "#4a0e4e", label: "\u6DF1\u7D2B" },
  // 强调色档位：深洋红（#8b008b）
  { key: "magenta-deep", hex: "#8b008b", label: "\u6DF1\u6D0B\u7EA2" },
  // 强调色档位：红木（#65000b）
  { key: "rosewood", hex: "#65000b", label: "\u7EA2\u6728" },
  // 强调色档位：深酒红（#5c0a1a）
  { key: "wine-deep", hex: "#5c0a1a", label: "\u6DF1\u9152\u7EA2" },
  // 强调色档位：深浆果（#6b0f4a）
  { key: "berry-deep", hex: "#6b0f4a", label: "\u6DF1\u6D46\u679C" },
  // 强调色档位：深兰花（#6a0dad）
  { key: "orchid-deep2", hex: "#6a0dad", label: "\u6DF1\u5170\u82B1" },
  // 强调色档位：深薰衣（#7b2d8e）
  { key: "lavender-deep2", hex: "#7b2d8e", label: "\u6DF1\u85B0\u8863" },
  // ── 珊瑚/桃 10 档 ───────────────────────────────
  // 强调色档位：浅珊瑚桃（#ff8a65）
  { key: "coral-peach", hex: "#ff8a65", label: "\u6D45\u73CA\u745A\u6843" },
  // 强调色档位：深鲑鱼（#e85d4a）
  { key: "salmon-deep", hex: "#e85d4a", label: "\u6DF1\u9C91\u9C7C" },
  // 强调色档位：深蜜桃（#ff9a76）
  { key: "peach-deep", hex: "#ff9a76", label: "\u6DF1\u871C\u6843" },
  // 强调色档位：深杏色（#e8a050）
  { key: "apricot-deep", hex: "#e8a050", label: "\u6DF1\u674F\u8272" },
  // 强调色档位：深橘子（#e87c3f）
  { key: "tangerine-deep2", hex: "#e87c3f", label: "\u6DF1\u6A58\u5B50" },
  // 强调色档位：深柿子（#c0392b）
  { key: "persimmon-deep", hex: "#c0392b", label: "\u6DF1\u67FF\u5B50" },
  // 强调色档位：深木瓜（#e67e22）
  { key: "papaya-deep", hex: "#e67e22", label: "\u6DF1\u6728\u74DC" },
  // 强调色档位：深番石榴（#c0392b）
  { key: "guava-deep", hex: "#c0392b", label: "\u6DF1\u756A\u77F3\u69B4" },
  // 强调色档位：深西瓜红（#e74c3c）
  { key: "watermelon-deep", hex: "#e74c3c", label: "\u6DF1\u897F\u74DC\u7EA2" },
  // 强调色档位：深蔓越莓（#8b0a2e）
  { key: "cranberry-deep", hex: "#8b0a2e", label: "\u6DF1\u8513\u8D8A\u8393" },
  // ── 棕褐色调 10 档 ─────────────────────────────
  // 强调色档位：棕色（#a52a2a）
  { key: "brown", hex: "#a52a2a", label: "\u68D5\u8272" },
  // 强调色档位：马鞍棕（#8b4513）
  { key: "saddle", hex: "#8b4513", label: "\u9A6C\u978D\u68D5" },
  // 强调色档位：赭石（#a0522d）
  { key: "sienna", hex: "#a0522d", label: "\u8D6D\u77F3" },
  // 强调色档位：巧克力棕（#d2691e）
  { key: "chocolate-brown", hex: "#d2691e", label: "\u5DE7\u514B\u529B\u68D5" },
  // 强调色档位：秘鲁棕（#cd853f）
  { key: "peru-brown", hex: "#cd853f", label: "\u79D8\u9C81\u68D5" },
  // 强调色档位：浅棕（#deb887）
  { key: "burlywood", hex: "#deb887", label: "\u6D45\u68D5" },
  // 强调色档位：棕褐（#d2b48c）
  { key: "tan", hex: "#d2b48c", label: "\u68D5\u8910" },
  // 强调色档位：鹿棕（#8d6e63）
  { key: "roan", hex: "#8d6e63", label: "\u9E7F\u68D5" },
  // 强调色档位：咖啡棕（#6f4e37）
  { key: "coffe", hex: "#6f4e37", label: "\u5496\u5561\u68D5" },
  // 强调色档位：浓缩棕（#4a2c17）
  { key: "espresso", hex: "#4a2c17", label: "\u6D53\u7F29\u68D5" },
  // ── 橄榄/深绿 10 档 ─────────────────────────────
  // 强调色档位：橄榄褐（#6b8e23）
  { key: "olive-drab2", hex: "#6b8e23", label: "\u6A44\u6984\u8910" },
  // 强调色档位：森林绿（#228b22）
  { key: "forest-green2", hex: "#228b22", label: "\u68EE\u6797\u7EFF" },
  // 强调色档位：猎人绿（#355e3b）
  { key: "hunter-green2", hex: "#355e3b", label: "\u730E\u4EBA\u7EFF" },
  // 强调色档位：深翡翠（#046307）
  { key: "emerald-dark2", hex: "#046307", label: "\u6DF1\u7FE1\u7FE0" },
  // 强调色档位：翡翠（#00a86b）
  { key: "jade2", hex: "#00a86b", label: "\u7FE1\u7FE0" },
  // 强调色档位：深青绿（#004d40）
  { key: "teal-dark4", hex: "#004d40", label: "\u6DF1\u9752\u7EFF" },
  // 强调色档位：深青（#008b8b）
  { key: "cyan-dark3", hex: "#008b8b", label: "\u6DF1\u9752" },
  // 强调色档位：深海绿（#2e8b57）
  { key: "sea-green-deep2", hex: "#2e8b57", label: "\u6DF1\u6D77\u7EFF" },
  // 强调色档位：中海绿（#3cb371）
  { key: "medium-sea2", hex: "#3cb371", label: "\u4E2D\u6D77\u7EFF" },
  // 强调色档位：石灰绿（#32cd32）
  { key: "lime-green", hex: "#32cd32", label: "\u77F3\u7070\u7EFF" },
  // ── 深海军/钴蓝 10 档 ───────────────────────────
  // 强调色档位：深海军（#000080）
  { key: "navy-deep2", hex: "#000080", label: "\u6DF1\u6D77\u519B" },
  // 强调色档位：午夜蓝（#191970）
  { key: "midnight-blue2", hex: "#191970", label: "\u5348\u591C\u84DD" },
  // 强调色档位：深蓝宝（#0f2b5b）
  { key: "sapphire-deep2", hex: "#0f2b5b", label: "\u6DF1\u84DD\u5B9D" },
  // 强调色档位：深靛蓝（#2e0854）
  { key: "indigo-deep4", hex: "#2e0854", label: "\u6DF1\u975B\u84DD" },
  // 强调色档位：深皇家蓝（#1a237e）
  { key: "royal-blue-deep2", hex: "#1a237e", label: "\u6DF1\u7687\u5BB6\u84DD" },
  // 强调色档位：深钴蓝（#0047ab）
  { key: "cobalt-deep2", hex: "#0047ab", label: "\u6DF1\u94B4\u84DD" },
  // 强调色档位：深钢蓝（#4682b4）
  { key: "steel-blue-deep2", hex: "#4682b4", label: "\u6DF1\u94A2\u84DD" },
  // 强调色档位：深石板蓝（#483d8b）
  { key: "slate-blue-deep2", hex: "#483d8b", label: "\u6DF1\u77F3\u677F\u84DD" },
  // 强调色档位：深石板（#483d8b）
  { key: "dark-slate2", hex: "#483d8b", label: "\u6DF1\u77F3\u677F" },
  // 强调色档位：深靛蓝（#1a1a6e）
  { key: "deep-indigo2", hex: "#1a1a6e", label: "\u6DF1\u975B\u84DD" },
  // ── 钢铁/工业 10 档 ─────────────────────────────
  // 强调色档位：铁灰（#696969）
  { key: "iron2", hex: "#696969", label: "\u94C1\u7070" },
  // 强调色档位：钛灰（#545454）
  { key: "titanium2", hex: "#545454", label: "\u949B\u7070" },
  // 强调色档位：铬灰（#a9a9a9）
  { key: "chrome2", hex: "#a9a9a9", label: "\u94EC\u7070" },
  // 强调色档位：拉丝（#8a8a8a）
  { key: "brushed2", hex: "#8a8a8a", label: "\u62C9\u4E1D" },
  // 强调色档位：枪金属（#2c3539）
  { key: "gunmetal2", hex: "#2c3539", label: "\u67AA\u91D1\u5C5E" },
  // 强调色档位：黑曜石（#1c1c1c）
  { key: "obsidian2", hex: "#1c1c1c", label: "\u9ED1\u66DC\u77F3" },
  // 强调色档位：黑玛瑙（#353839）
  { key: "onyx2", hex: "#353839", label: "\u9ED1\u739B\u7459" },
  // 强调色档位：花岗岩（#676767）
  { key: "granite2", hex: "#676767", label: "\u82B1\u5C97\u5CA9" },
  // 强调色档位：混凝土（#9ca3af）
  { key: "concrete2", hex: "#9ca3af", label: "\u6DF7\u51DD\u571F" },
  // 强调色档位：石灰（#b0b0b0）
  { key: "stone2", hex: "#b0b0b0", label: "\u77F3\u7070" },
  // ── 暖灰/棕灰 10 档 ─────────────────────────────
  // 强调色档位：浅褐灰（#8b7d6b）
  { key: "taupe-light2", hex: "#8b7d6b", label: "\u6D45\u8910\u7070" },
  // 强调色档位：深褐灰（#483c32）
  { key: "taupe-deep2", hex: "#483c32", label: "\u6DF1\u8910\u7070" },
  // 强调色档位：浅暖灰（#a09a94）
  { key: "warm-gray-light2", hex: "#a09a94", label: "\u6D45\u6696\u7070" },
  // 强调色档位：深暖灰（#5c534a）
  { key: "warm-gray-deep2", hex: "#5c534a", label: "\u6DF1\u6696\u7070" },
  // 强调色档位：深米色（#d2b48c）
  { key: "beige-dark2", hex: "#d2b48c", label: "\u6DF1\u7C73\u8272" },
  // 强调色档位：浅沙色（#c2b280）
  { key: "sand-light2", hex: "#c2b280", label: "\u6D45\u6C99\u8272" },
  // 强调色档位：深沙色（#8b7355）
  { key: "sand-deep2", hex: "#8b7355", label: "\u6DF1\u6C99\u8272" },
  // 强调色档位：深卡其（#8b7d6b）
  { key: "khaki-dark2", hex: "#8b7d6b", label: "\u6DF1\u5361\u5176" },
  // 强调色档位：浅咖啡（#6f4e37）
  { key: "espresso-light2", hex: "#6f4e37", label: "\u6D45\u5496\u5561" },
  // 强调色档位：摩卡（#6f4e37）
  { key: "mocha2", hex: "#6f4e37", label: "\u6469\u5361" },
  // ── 亮黄/柠檬 10 档 ─────────────────────────────
  // 强调色档位：柠檬黄（#fff44f）
  { key: "lemon2", hex: "#fff44f", label: "\u67E0\u6AAC\u9EC4" },
  // 强调色档位：金黄（#ffd700）
  { key: "golden-yellow2", hex: "#ffd700", label: "\u91D1\u9EC4" },
  // 强调色档位：金丝雀（#ffef00）
  { key: "canary2", hex: "#ffef00", label: "\u91D1\u4E1D\u96C0" },
  // 强调色档位：香蕉黄（#ffe135）
  { key: "banana2", hex: "#ffe135", label: "\u9999\u8549\u9EC4" },
  // 强调色档位：玉米黄（#fbce01）
  { key: "maize2", hex: "#fbce01", label: "\u7389\u7C73\u9EC4" },
  // 强调色档位：浅琥珀（#ffc107）
  { key: "amber-light3", hex: "#ffc107", label: "\u6D45\u7425\u73C0" },
  // 强调色档位：浅金盏（#ffc300）
  { key: "marigold-light2", hex: "#ffc300", label: "\u6D45\u91D1\u76CF" },
  // 强调色档位：黄绿（#9acd32）
  { key: "yellow-green2", hex: "#9acd32", label: "\u9EC4\u7EFF" },
  // 强调色档位：黄绿色（#7fff00）
  { key: "chartreuse2", hex: "#7fff00", label: "\u9EC4\u7EFF\u8272" },
  // ── 橙/铜 10 档 ─────────────────────────────────
  // 强调色档位：浅铁锈（#b7410e）
  { key: "rust-light2", hex: "#b7410e", label: "\u6D45\u94C1\u9508" },
  // 强调色档位：中铁锈（#8b4513）
  { key: "rust-mid2", hex: "#8b4513", label: "\u4E2D\u94C1\u9508" },
  // 强调色档位：肉桂（#d2691e）
  { key: "cinnamon2", hex: "#d2691e", label: "\u8089\u6842" },
  // 强调色档位：焦橙（#cc5500）
  { key: "burnt-orange2", hex: "#cc5500", label: "\u7126\u6A59" },
  // 强调色档位：琥珀橙（#ff8c00）
  { key: "amber-orange2", hex: "#ff8c00", label: "\u7425\u73C0\u6A59" },
  // 强调色档位：深橘子（#ff8c42）
  { key: "tangerine-deep3", hex: "#ff8c42", label: "\u6DF1\u6A58\u5B50" },
  // ── 青/蓝绿 10 档 ───────────────────────────────
  // 强调色档位：青绿（#008080）
  { key: "teal-aqua2", hex: "#008080", label: "\u9752\u7EFF" },
  // 强调色档位：深青绿（#008b8b）
  { key: "aqua-deep2", hex: "#008b8b", label: "\u6DF1\u9752\u7EFF" },
  // 强调色档位：深松石（#40e0d0）
  { key: "turquoise-deep2", hex: "#40e0d0", label: "\u6DF1\u677E\u77F3" },
  // 强调色档位：深青（#008b8b）
  { key: "cyan-deep4", hex: "#008b8b", label: "\u6DF1\u9752" },
  // 强调色档位：深海沫（#2e8b8b）
  { key: "seafoam-deep2", hex: "#2e8b8b", label: "\u6DF1\u6D77\u6CAB" },
  // 强调色档位：深薄荷（#00695c）
  { key: "mint-deep2", hex: "#00695c", label: "\u6DF1\u8584\u8377" },
  // 强调色档位：深翡翠（#00695c）
  { key: "jade-deep2", hex: "#00695c", label: "\u6DF1\u7FE1\u7FE0" },
  // 强调色档位：深青（#006064）
  { key: "cyan-dark4", hex: "#006064", label: "\u6DF1\u9752" },
  // 强调色档位：深青绿（#004d40）
  { key: "teal-dark5", hex: "#004d40", label: "\u6DF1\u9752\u7EFF" },
  // 强调色档位：浅青绿（#e0f7fa）
  { key: "aqua-light2", hex: "#e0f7fa", label: "\u6D45\u9752\u7EFF" },
  // ── 梅子/紫 10 档 ───────────────────────────────
  // 强调色档位：深梅子（#4a0e4e）
  { key: "plum-deep3", hex: "#4a0e4e", label: "\u6DF1\u6885\u5B50" },
  // 强调色档位：深紫罗兰（#4b0082）
  { key: "violet-deep3", hex: "#4b0082", label: "\u6DF1\u7D2B\u7F57\u5170" },
  // 强调色档位：深靛蓝（#2e0854）
  { key: "indigo-deep5", hex: "#2e0854", label: "\u6DF1\u975B\u84DD" },
  // 强调色档位：深紫（#4a0e4e）
  { key: "purple-deep2", hex: "#4a0e4e", label: "\u6DF1\u7D2B" },
  // 强调色档位：深洋红（#8b008b）
  { key: "magenta-deep2", hex: "#8b008b", label: "\u6DF1\u6D0B\u7EA2" },
  // 强调色档位：红木（#65000b）
  { key: "rosewood2", hex: "#65000b", label: "\u7EA2\u6728" },
  // 强调色档位：深酒红（#5c0a1a）
  { key: "wine-deep2", hex: "#5c0a1a", label: "\u6DF1\u9152\u7EA2" },
  // 强调色档位：深浆果（#6b0f4a）
  { key: "berry-deep2", hex: "#6b0f4a", label: "\u6DF1\u6D46\u679C" },
  // 强调色档位：深兰花（#6a0dad）
  { key: "orchid-deep3", hex: "#6a0dad", label: "\u6DF1\u5170\u82B1" },
  // 强调色档位：深薰衣（#7b2d8e）
  { key: "lavender-deep3", hex: "#7b2d8e", label: "\u6DF1\u85B0\u8863" },
  // ── 珊瑚/桃 10 档 ───────────────────────────────
  // 强调色档位：浅珊瑚（#ff8a65）
  { key: "coral-light3", hex: "#ff8a65", label: "\u6D45\u73CA\u745A" },
  // 强调色档位：深鲑鱼（#e85d4a）
  { key: "salmon-deep2", hex: "#e85d4a", label: "\u6DF1\u9C91\u9C7C" },
  // 强调色档位：深蜜桃（#ff9a76）
  { key: "peach-deep2", hex: "#ff9a76", label: "\u6DF1\u871C\u6843" },
  // 强调色档位：深杏色（#e8a050）
  { key: "apricot-deep2", hex: "#e8a050", label: "\u6DF1\u674F\u8272" },
  // 强调色档位：深橘子（#e87c3f）
  { key: "tangerine-deep4", hex: "#e87c3f", label: "\u6DF1\u6A58\u5B50" },
  // 强调色档位：深柿子（#c0392b）
  { key: "persimmon-deep2", hex: "#c0392b", label: "\u6DF1\u67FF\u5B50" },
  // 强调色档位：深木瓜（#e67e22）
  { key: "papaya-deep2", hex: "#e67e22", label: "\u6DF1\u6728\u74DC" },
  // 强调色档位：深番石榴（#c0392b）
  { key: "guava-deep2", hex: "#c0392b", label: "\u6DF1\u756A\u77F3\u69B4" },
  // 强调色档位：深西瓜红（#e74c3c）
  { key: "watermelon-deep2", hex: "#e74c3c", label: "\u6DF1\u897F\u74DC\u7EA2" },
  // 强调色档位：深蔓越莓（#8b0a2e）
  { key: "cranberry-deep2", hex: "#8b0a2e", label: "\u6DF1\u8513\u8D8A\u8393" },
  // ── 大地/沙 10 档 ───────────────────────────────
  // 强调色档位：砂岩（#c2b280）
  { key: "sandstone", hex: "#c2b280", label: "\u7802\u5CA9" },
  // 强调色档位：黏土（#b5651d）
  { key: "clay", hex: "#b5651d", label: "\u9ECF\u571F" },
  // 强调色档位：赭石（#cc7722）
  { key: "ochre", hex: "#cc7722", label: "\u8D6D\u77F3" },
  // 强调色档位：赭土（#483c32）
  { key: "umber2", hex: "#483c32", label: "\u8D6D\u571F" },
  // 强调色档位：生赭土（#826644）
  { key: "raw-umber", hex: "#826644", label: "\u751F\u8D6D\u571F" },
  // 强调色档位：沙漠（#c19a6b）
  { key: "desert", hex: "#c19a6b", label: "\u6C99\u6F20" },
  // 强调色档位：沙丘（#c2b280）
  { key: "dune", hex: "#c2b280", label: "\u6C99\u4E18" },
  // 强调色档位：漂流木（#8b7d6b）
  { key: "driftwood", hex: "#8b7d6b", label: "\u6F02\u6D41\u6728" },
  // 强调色档位：风化（#a09a94）
  { key: "weathered", hex: "#a09a94", label: "\u98CE\u5316" },
  // 强调色档位：尘土（#b0a090）
  { key: "dust", hex: "#b0a090", label: "\u5C18\u571F" },
  // ── 灰调 10 档 ──────────────────────────────────
  // 强调色档位：暖灰（#969696）
  { key: "warm-gray2", hex: "#969696", label: "\u6696\u7070" },
  // 强调色档位：冷灰（#7a7a7a）
  { key: "cool-gray2", hex: "#7a7a7a", label: "\u51B7\u7070" },
  // 强调色档位：石板灰（#708090）
  { key: "slate-gray2", hex: "#708090", label: "\u77F3\u677F\u7070" },
  // 强调色档位：炭灰（#36454f）
  { key: "charcoal2", hex: "#36454f", label: "\u70AD\u7070" },
  // 强调色档位：灰烬（#b2beb5）
  { key: "ash", hex: "#b2beb5", label: "\u7070\u70EC" },
  // 强调色档位：雾灰（#c8c8c8）
  { key: "fog", hex: "#c8c8c8", label: "\u96FE\u7070" },
  // 强调色档位：烟灰（#5a5a5a）
  { key: "smoke2", hex: "#5a5a5a", label: "\u70DF\u7070" },
  // 强调色档位：薄雾（#d3d3d3）
  { key: "mist", hex: "#d3d3d3", label: "\u8584\u96FE" },
  // 强调色档位：云白（#e8e8e8）
  { key: "cloud", hex: "#e8e8e8", label: "\u4E91\u767D" },
  // 强调色档位：珍珠（#f0e6e6）
  { key: "pearl", hex: "#f0e6e6", label: "\u73CD\u73E0" },
  // ── 粉彩 10 档 ──────────────────────────────────
  // 强调色档位：婴儿蓝（#89cff0）
  { key: "baby-blue", hex: "#89cff0", label: "\u5A74\u513F\u84DD" },
  // 强调色档位：婴儿绿（#8fbc8f）
  { key: "baby-green", hex: "#8fbc8f", label: "\u5A74\u513F\u7EFF" },
  // 强调色档位：婴儿黄（#fffacd）
  { key: "baby-yellow", hex: "#fffacd", label: "\u5A74\u513F\u9EC4" },
  // 强调色档位：婴儿紫（#d8bfd8）
  { key: "baby-purple", hex: "#d8bfd8", label: "\u5A74\u513F\u7D2B" },
  // 强调色档位：粉彩粉（#ffd1dc）
  { key: "pastel-pink", hex: "#ffd1dc", label: "\u7C89\u5F69\u7C89" },
  // 强调色档位：粉彩蓝（#b0e0e6）
  { key: "pastel-blue", hex: "#b0e0e6", label: "\u7C89\u5F69\u84DD" },
  // 强调色档位：粉彩绿（#98fb98）
  { key: "pastel-green", hex: "#98fb98", label: "\u7C89\u5F69\u7EFF" },
  // 强调色档位：粉彩黄（#ffffcc）
  { key: "pastel-yellow", hex: "#ffffcc", label: "\u7C89\u5F69\u9EC4" },
  // 强调色档位：粉彩薰（#e6e6fa）
  { key: "pastel-lavender", hex: "#e6e6fa", label: "\u7C89\u5F69\u85B0" },
  // 强调色档位：粉彩桃（#ffdab9）
  { key: "pastel-peach", hex: "#ffdab9", label: "\u7C89\u5F69\u6843" },
  // ── 金属色 10 档 ────────────────────────────────
  // 强调色档位：金色（#ffd700）
  { key: "gold", hex: "#ffd700", label: "\u91D1\u8272" },
  // 强调色档位：银色（#c0c0c0）
  { key: "silver", hex: "#c0c0c0", label: "\u94F6\u8272" },
  // 强调色档位：青铜（#cd7f32）
  { key: "bronze2", hex: "#cd7f32", label: "\u9752\u94DC" },
  // 强调色档位：铜色（#b87333）
  { key: "copper2", hex: "#b87333", label: "\u94DC\u8272" },
  // 强调色档位：黄铜（#b5a642）
  { key: "brass2", hex: "#b5a642", label: "\u9EC4\u94DC" },
  // 强调色档位：钢色（#b0b0b0）
  { key: "steel2", hex: "#b0b0b0", label: "\u94A2\u8272" },
  // 强调色档位：镍色（#a2a2a2）
  { key: "nickel", hex: "#a2a2a2", label: "\u954D\u8272" },
  // 强调色档位：锡色（#b0a090）
  { key: "tin", hex: "#b0a090", label: "\u9521\u8272" },
  // 强调色档位：铝色（#c0c0c0）
  { key: "aluminum", hex: "#c0c0c0", label: "\u94DD\u8272" },
  // ── 花卉/自然 10 档 ─────────────────────────────
  // 强调色档位：玫瑰（#ff007f）
  { key: "rose-red", hex: "#ff007f", label: "\u73AB\u7470" },
  // 强调色档位：丁香（#c8a2c8）
  { key: "lilac", hex: "#c8a2c8", label: "\u4E01\u9999" },
  // 强调色档位：鸢尾（#5b2c6f）
  { key: "iris2", hex: "#5b2c6f", label: "\u9E22\u5C3E" },
  // 强调色档位：向日葵（#ffda03）
  { key: "sunflower2", hex: "#ffda03", label: "\u5411\u65E5\u8475" },
  // 强调色档位：雏菊（#fff8dc）
  { key: "daisy", hex: "#fff8dc", label: "\u96CF\u83CA" },
  // 强调色档位：郁金香（#ff6347）
  { key: "tulip", hex: "#ff6347", label: "\u90C1\u91D1\u9999" },
  // 强调色档位：兰花（#da70d6）
  { key: "orchid2", hex: "#da70d6", label: "\u5170\u82B1" },
  // 强调色档位：莲花（#f8c8dc）
  { key: "lotus", hex: "#f8c8dc", label: "\u83B2\u82B1" },
  // 强调色档位：茉莉（#f5f5dc）
  { key: "jasmine", hex: "#f5f5dc", label: "\u8309\u8389" },
  // 强调色档位：紫罗兰（#8a2be2）
  { key: "violet2", hex: "#8a2be2", label: "\u7D2B\u7F57\u5170" },
  // ── 食物色调 10 档 ──────────────────────────────
  // 强调色档位：焦糖（#af6f47）
  { key: "caramel2", hex: "#af6f47", label: "\u7126\u7CD6" },
  // 强调色档位：蜂蜜（#ffd700）
  { key: "honey2", hex: "#ffd700", label: "\u8702\u871C" },
  // 强调色档位：枫糖（#bf4a00）
  { key: "maple", hex: "#bf4a00", label: "\u67AB\u7CD6" },
  // 强调色档位：太妃（#d2691e）
  { key: "toffee", hex: "#d2691e", label: "\u592A\u5983" },
  // 强调色档位：奶油糖（#f0a050）
  { key: "butterscotch", hex: "#f0a050", label: "\u5976\u6CB9\u7CD6" },
  // 强调色档位：香草（#f3e5ab）
  { key: "vanilla", hex: "#f3e5ab", label: "\u9999\u8349" },
  // 强调色档位：巧克力（#4e2f1c）
  { key: "chocolate2", hex: "#4e2f1c", label: "\u5DE7\u514B\u529B" },
  // 强调色档位：可可（#d2691e）
  { key: "cocoa2", hex: "#d2691e", label: "\u53EF\u53EF" },
  // 强调色档位：咖啡（#6f4e37）
  { key: "coffee2", hex: "#6f4e37", label: "\u5496\u5561" },
  // 强调色档位：茶（#d0f0c0）
  { key: "tea2", hex: "#d0f0c0", label: "\u8336" },
  // ── 节日/季节 10 档 ─────────────────────────────
  // 强调色档位：圣诞红（#c41e3a）
  { key: "christmas-red", hex: "#c41e3a", label: "\u5723\u8BDE\u7EA2" },
  // 强调色档位：圣诞绿（#0a5c0a）
  { key: "christmas-green", hex: "#0a5c0a", label: "\u5723\u8BDE\u7EFF" },
  // 强调色档位：万圣橙（#ff6600）
  { key: "halloween", hex: "#ff6600", label: "\u4E07\u5723\u6A59" },
  // 强调色档位：感恩棕（#c47a2a）
  { key: "thanksgiving", hex: "#c47a2a", label: "\u611F\u6069\u68D5" },
  // 强调色档位：情人节粉（#c71585）
  { key: "valentine", hex: "#c71585", label: "\u60C5\u4EBA\u8282\u7C89" },
  // 强调色档位：复活节粉（#f0c0c0）
  { key: "easter", hex: "#f0c0c0", label: "\u590D\u6D3B\u8282\u7C89" },
  // 强调色档位：夏日金（#ffd700）
  { key: "summer", hex: "#ffd700", label: "\u590F\u65E5\u91D1" },
  // 强调色档位：秋棕（#c47a2a）
  { key: "autumn", hex: "#c47a2a", label: "\u79CB\u68D5" },
  // 强调色档位：冬蓝（#b0c4de）
  { key: "winter", hex: "#b0c4de", label: "\u51AC\u84DD" },
  // 强调色档位：春绿（#90ee90）
  { key: "spring", hex: "#90ee90", label: "\u6625\u7EFF" },
  // ── 补充 10 档 ──────────────────────────────────
  // 强调色档位：珊瑚（#ff7f50）
  { key: "coral2", hex: "#ff7f50", label: "\u73CA\u745A" },
  // 强调色档位：鲑鱼（#fa8072）
  { key: "salmon2", hex: "#fa8072", label: "\u9C91\u9C7C" },
  // 强调色档位：蜜桃（#ffdab9）
  { key: "peach2", hex: "#ffdab9", label: "\u871C\u6843" },
  // 强调色档位：杏色（#fbceb1）
  { key: "apricot2", hex: "#fbceb1", label: "\u674F\u8272" },
  // 强调色档位：金色（#ffd700）
  { key: "gold2", hex: "#ffd700", label: "\u91D1\u8272" },
  // 强调色档位：银色（#c0c0c0）
  { key: "silver2", hex: "#c0c0c0", label: "\u94F6\u8272" },
  // 强调色档位：青铜（#cd7f32）
  { key: "bronze3", hex: "#cd7f32", label: "\u9752\u94DC" },
  // 强调色档位：铜色（#b87333）
  { key: "copper3", hex: "#b87333", label: "\u94DC\u8272" },
  // 强调色档位：玫瑰（#ff007f）
  { key: "rose2", hex: "#ff007f", label: "\u73AB\u7470" },
  // 强调色档位：丁香（#c8a2c8）
  { key: "lilac2", hex: "#c8a2c8", label: "\u4E01\u9999" },
  // ── 2026-11-30 批量扩充：系统化色轮生成，覆盖全色相 x 3 档饱和度 x 3 档明度 ──
  // -- 红系 --
  // 强调色档位：深灰红（#b13333）
  { key: "red-deep-muted", hex: "#b13333", label: "\u6DF1\u7070\u7EA2" },
  // 强调色档位：灰红（#ce5858）
  { key: "red-mid-muted", hex: "#ce5858", label: "\u7070\u7EA2" },
  // 强调色档位：浅灰红（#da8080）
  { key: "red-light-muted", hex: "#da8080", label: "\u6D45\u7070\u7EA2" },
  // 强调色档位：深红（#c32222）
  { key: "red-deep-reg", hex: "#c32222", label: "\u6DF1\u7EA2" },
  // 强调色档位：浅红（#e67474）
  { key: "red-light-reg", hex: "#e67474", label: "\u6D45\u7EA2" },
  // 强调色档位：深艳红（#d41111）
  { key: "red-deep-vivid", hex: "#d41111", label: "\u6DF1\u8273\u7EA2" },
  // 强调色档位：浅艳红（#f26868）
  { key: "red-light-vivid", hex: "#f26868", label: "\u6D45\u8273\u7EA2" },
  // 强调色档位：深灰红·2（#b14833）
  { key: "red-deep-muted-2", hex: "#b14833", label: "\u6DF1\u7070\u7EA2\xB72" },
  // 强调色档位：灰红·2（#ce6c58）
  { key: "red-mid-muted-2", hex: "#ce6c58", label: "\u7070\u7EA2\xB72" },
  // 强调色档位：浅灰红·2（#da8f80）
  { key: "red-light-muted-2", hex: "#da8f80", label: "\u6D45\u7070\u7EA2\xB72" },
  // 强调色档位：深红·2（#c33d22）
  { key: "red-deep-reg-2", hex: "#c33d22", label: "\u6DF1\u7EA2\xB72" },
  // 强调色档位：红（#de6148）
  { key: "red-mid-reg", hex: "#de6148", label: "\u7EA2" },
  // 强调色档位：浅红·2（#e68774）
  { key: "red-light-reg-2", hex: "#e68774", label: "\u6D45\u7EA2\xB72" },
  // 强调色档位：深艳红·2（#d43111）
  { key: "red-deep-vivid-2", hex: "#d43111", label: "\u6DF1\u8273\u7EA2\xB72" },
  // 强调色档位：艳红（#ee5738）
  { key: "red-mid-vivid", hex: "#ee5738", label: "\u8273\u7EA2" },
  // 强调色档位：浅艳红·2（#f27f68）
  { key: "red-light-vivid-2", hex: "#f27f68", label: "\u6D45\u8273\u7EA2\xB72" },
  // -- 橘红系 --
  // 强调色档位：深灰橘红（#b15d33）
  { key: "redorange-deep-muted", hex: "#b15d33", label: "\u6DF1\u7070\u6A58\u7EA2" },
  // 强调色档位：灰橘红（#ce8058）
  { key: "redorange-mid-muted", hex: "#ce8058", label: "\u7070\u6A58\u7EA2" },
  // 强调色档位：浅灰橘红（#da9e80）
  { key: "redorange-light-muted", hex: "#da9e80", label: "\u6D45\u7070\u6A58\u7EA2" },
  // 强调色档位：深橘红（#c35722）
  { key: "redorange-deep-reg", hex: "#c35722", label: "\u6DF1\u6A58\u7EA2" },
  // 强调色档位：橘红（#de7a48）
  { key: "redorange-mid-reg", hex: "#de7a48", label: "\u6A58\u7EA2" },
  // 强调色档位：浅橘红（#e69a74）
  { key: "redorange-light-reg", hex: "#e69a74", label: "\u6D45\u6A58\u7EA2" },
  // 强调色档位：深艳橘红（#d45211）
  { key: "redorange-deep-vivid", hex: "#d45211", label: "\u6DF1\u8273\u6A58\u7EA2" },
  // 强调色档位：艳橘红（#ee7538）
  { key: "redorange-mid-vivid", hex: "#ee7538", label: "\u8273\u6A58\u7EA2" },
  // 强调色档位：浅艳橘红（#f29668）
  { key: "redorange-light-vivid", hex: "#f29668", label: "\u6D45\u8273\u6A58\u7EA2" },
  // 强调色档位：深灰橘红·2（#b17233）
  { key: "redorange-deep-muted-2", hex: "#b17233", label: "\u6DF1\u7070\u6A58\u7EA2\xB72" },
  // 强调色档位：灰橘红·2（#ce9358）
  { key: "redorange-mid-muted-2", hex: "#ce9358", label: "\u7070\u6A58\u7EA2\xB72" },
  // 强调色档位：浅灰橘红·2（#daad80）
  { key: "redorange-light-muted-2", hex: "#daad80", label: "\u6D45\u7070\u6A58\u7EA2\xB72" },
  // 强调色档位：深橘红·2（#c37222）
  { key: "redorange-deep-reg-2", hex: "#c37222", label: "\u6DF1\u6A58\u7EA2\xB72" },
  // 强调色档位：橘红·2（#de9348）
  { key: "redorange-mid-reg-2", hex: "#de9348", label: "\u6A58\u7EA2\xB72" },
  // 强调色档位：浅橘红·2（#e6ad74）
  { key: "redorange-light-reg-2", hex: "#e6ad74", label: "\u6D45\u6A58\u7EA2\xB72" },
  // 强调色档位：深艳橘红·2（#d47211）
  { key: "redorange-deep-vivid-2", hex: "#d47211", label: "\u6DF1\u8273\u6A58\u7EA2\xB72" },
  // 强调色档位：艳橘红·2（#ee9338）
  { key: "redorange-mid-vivid-2", hex: "#ee9338", label: "\u8273\u6A58\u7EA2\xB72" },
  // 强调色档位：浅艳橘红·2（#f2ad68）
  { key: "redorange-light-vivid-2", hex: "#f2ad68", label: "\u6D45\u8273\u6A58\u7EA2\xB72" },
  // -- 橙系 --
  // 强调色档位：深灰橙（#b18733）
  { key: "orange-deep-muted", hex: "#b18733", label: "\u6DF1\u7070\u6A59" },
  // 强调色档位：灰橙（#cea758）
  { key: "orange-mid-muted", hex: "#cea758", label: "\u7070\u6A59" },
  // 强调色档位：浅灰橙（#dabc80）
  { key: "orange-light-muted", hex: "#dabc80", label: "\u6D45\u7070\u6A59" },
  // 强调色档位：深橙（#c38d22）
  { key: "orange-deep-reg", hex: "#c38d22", label: "\u6DF1\u6A59" },
  // 强调色档位：橙（#deac48）
  { key: "orange-mid-reg", hex: "#deac48", label: "\u6A59" },
  // 强调色档位：浅橙（#e6c074）
  { key: "orange-light-reg", hex: "#e6c074", label: "\u6D45\u6A59" },
  // 强调色档位：深艳橙（#d49311）
  { key: "orange-deep-vivid", hex: "#d49311", label: "\u6DF1\u8273\u6A59" },
  // 强调色档位：艳橙（#eeb238）
  { key: "orange-mid-vivid", hex: "#eeb238", label: "\u8273\u6A59" },
  // 强调色档位：浅艳橙（#f2c468）
  { key: "orange-light-vivid", hex: "#f2c468", label: "\u6D45\u8273\u6A59" },
  // -- 金橙系 --
  // 强调色档位：深灰金橙（#b19c33）
  { key: "goldorange-deep-muted", hex: "#b19c33", label: "\u6DF1\u7070\u91D1\u6A59" },
  // 强调色档位：灰金橙（#cebb58）
  { key: "goldorange-mid-muted", hex: "#cebb58", label: "\u7070\u91D1\u6A59" },
  // 强调色档位：浅灰金橙（#dacb80）
  { key: "goldorange-light-muted", hex: "#dacb80", label: "\u6D45\u7070\u91D1\u6A59" },
  // 强调色档位：深金橙（#c3a822）
  { key: "goldorange-deep-reg", hex: "#c3a822", label: "\u6DF1\u91D1\u6A59" },
  // 强调色档位：金橙（#dec548）
  { key: "goldorange-mid-reg", hex: "#dec548", label: "\u91D1\u6A59" },
  // 强调色档位：浅金橙（#e6d374）
  { key: "goldorange-light-reg", hex: "#e6d374", label: "\u6D45\u91D1\u6A59" },
  // 强调色档位：深艳金橙（#d4b311）
  { key: "goldorange-deep-vivid", hex: "#d4b311", label: "\u6DF1\u8273\u91D1\u6A59" },
  // 强调色档位：艳金橙（#eed038）
  { key: "goldorange-mid-vivid", hex: "#eed038", label: "\u8273\u91D1\u6A59" },
  // 强调色档位：浅艳金橙（#f2db68）
  { key: "goldorange-light-vivid", hex: "#f2db68", label: "\u6D45\u8273\u91D1\u6A59" },
  // 强调色档位：深灰金橙·2（#b1b133）
  { key: "goldorange-deep-muted-2", hex: "#b1b133", label: "\u6DF1\u7070\u91D1\u6A59\xB72" },
  // 强调色档位：灰金橙·2（#cece58）
  { key: "goldorange-mid-muted-2", hex: "#cece58", label: "\u7070\u91D1\u6A59\xB72" },
  // 强调色档位：浅灰金橙·2（#dada80）
  { key: "goldorange-light-muted-2", hex: "#dada80", label: "\u6D45\u7070\u91D1\u6A59\xB72" },
  // 强调色档位：深金橙·2（#c3c322）
  { key: "goldorange-deep-reg-2", hex: "#c3c322", label: "\u6DF1\u91D1\u6A59\xB72" },
  // 强调色档位：金橙·2（#dede48）
  { key: "goldorange-mid-reg-2", hex: "#dede48", label: "\u91D1\u6A59\xB72" },
  // 强调色档位：浅金橙·2（#e6e674）
  { key: "goldorange-light-reg-2", hex: "#e6e674", label: "\u6D45\u91D1\u6A59\xB72" },
  // 强调色档位：深艳金橙·2（#d4d411）
  { key: "goldorange-deep-vivid-2", hex: "#d4d411", label: "\u6DF1\u8273\u91D1\u6A59\xB72" },
  // 强调色档位：艳金橙·2（#eeee38）
  { key: "goldorange-mid-vivid-2", hex: "#eeee38", label: "\u8273\u91D1\u6A59\xB72" },
  // 强调色档位：浅艳金橙·2（#f2f268）
  { key: "goldorange-light-vivid-2", hex: "#f2f268", label: "\u6D45\u8273\u91D1\u6A59\xB72" },
  // -- 黄系 --
  // 强调色档位：深灰黄（#9cb133）
  { key: "yellow-deep-muted", hex: "#9cb133", label: "\u6DF1\u7070\u9EC4" },
  // 强调色档位：灰黄（#bbce58）
  { key: "yellow-mid-muted", hex: "#bbce58", label: "\u7070\u9EC4" },
  // 强调色档位：浅灰黄（#cbda80）
  { key: "yellow-light-muted", hex: "#cbda80", label: "\u6D45\u7070\u9EC4" },
  // 强调色档位：深黄（#a8c322）
  { key: "yellow-deep-reg", hex: "#a8c322", label: "\u6DF1\u9EC4" },
  // 强调色档位：黄（#c5de48）
  { key: "yellow-mid-reg", hex: "#c5de48", label: "\u9EC4" },
  // 强调色档位：浅黄（#d3e674）
  { key: "yellow-light-reg", hex: "#d3e674", label: "\u6D45\u9EC4" },
  // 强调色档位：深艳黄（#b3d411）
  { key: "yellow-deep-vivid", hex: "#b3d411", label: "\u6DF1\u8273\u9EC4" },
  // 强调色档位：艳黄（#d0ee38）
  { key: "yellow-mid-vivid", hex: "#d0ee38", label: "\u8273\u9EC4" },
  // 强调色档位：浅艳黄（#dbf268）
  { key: "yellow-light-vivid", hex: "#dbf268", label: "\u6D45\u8273\u9EC4" },
  // -- 黄绿系 --
  // 强调色档位：深灰黄绿（#87b133）
  { key: "yellowgreen-deep-muted", hex: "#87b133", label: "\u6DF1\u7070\u9EC4\u7EFF" },
  // 强调色档位：灰黄绿（#a7ce58）
  { key: "yellowgreen-mid-muted", hex: "#a7ce58", label: "\u7070\u9EC4\u7EFF" },
  // 强调色档位：浅灰黄绿（#bcda80）
  { key: "yellowgreen-light-muted", hex: "#bcda80", label: "\u6D45\u7070\u9EC4\u7EFF" },
  // 强调色档位：深黄绿（#8dc322）
  { key: "yellowgreen-deep-reg", hex: "#8dc322", label: "\u6DF1\u9EC4\u7EFF" },
  // 强调色档位：黄绿（#acde48）
  { key: "yellowgreen-mid-reg", hex: "#acde48", label: "\u9EC4\u7EFF" },
  // 强调色档位：浅黄绿（#c0e674）
  { key: "yellowgreen-light-reg", hex: "#c0e674", label: "\u6D45\u9EC4\u7EFF" },
  // 强调色档位：深艳黄绿（#93d411）
  { key: "yellowgreen-deep-vivid", hex: "#93d411", label: "\u6DF1\u8273\u9EC4\u7EFF" },
  // 强调色档位：艳黄绿（#b2ee38）
  { key: "yellowgreen-mid-vivid", hex: "#b2ee38", label: "\u8273\u9EC4\u7EFF" },
  // 强调色档位：浅艳黄绿（#c4f268）
  { key: "yellowgreen-light-vivid", hex: "#c4f268", label: "\u6D45\u8273\u9EC4\u7EFF" },
  // 强调色档位：深灰黄绿·2（#72b133）
  { key: "yellowgreen-deep-muted-2", hex: "#72b133", label: "\u6DF1\u7070\u9EC4\u7EFF\xB72" },
  // 强调色档位：灰黄绿·2（#93ce58）
  { key: "yellowgreen-mid-muted-2", hex: "#93ce58", label: "\u7070\u9EC4\u7EFF\xB72" },
  // 强调色档位：浅灰黄绿·2（#adda80）
  { key: "yellowgreen-light-muted-2", hex: "#adda80", label: "\u6D45\u7070\u9EC4\u7EFF\xB72" },
  // 强调色档位：深黄绿·2（#72c322）
  { key: "yellowgreen-deep-reg-2", hex: "#72c322", label: "\u6DF1\u9EC4\u7EFF\xB72" },
  // 强调色档位：黄绿·2（#93de48）
  { key: "yellowgreen-mid-reg-2", hex: "#93de48", label: "\u9EC4\u7EFF\xB72" },
  // 强调色档位：浅黄绿·2（#ade674）
  { key: "yellowgreen-light-reg-2", hex: "#ade674", label: "\u6D45\u9EC4\u7EFF\xB72" },
  // 强调色档位：深艳黄绿·2（#72d411）
  { key: "yellowgreen-deep-vivid-2", hex: "#72d411", label: "\u6DF1\u8273\u9EC4\u7EFF\xB72" },
  // 强调色档位：艳黄绿·2（#93ee38）
  { key: "yellowgreen-mid-vivid-2", hex: "#93ee38", label: "\u8273\u9EC4\u7EFF\xB72" },
  // 强调色档位：浅艳黄绿·2（#adf268）
  { key: "yellowgreen-light-vivid-2", hex: "#adf268", label: "\u6D45\u8273\u9EC4\u7EFF\xB72" },
  // -- 草绿系 --
  // 强调色档位：深灰草绿（#5db133）
  { key: "grassgreen-deep-muted", hex: "#5db133", label: "\u6DF1\u7070\u8349\u7EFF" },
  // 强调色档位：灰草绿（#80ce58）
  { key: "grassgreen-mid-muted", hex: "#80ce58", label: "\u7070\u8349\u7EFF" },
  // 强调色档位：浅灰草绿（#9eda80）
  { key: "grassgreen-light-muted", hex: "#9eda80", label: "\u6D45\u7070\u8349\u7EFF" },
  // 强调色档位：深草绿（#57c322）
  { key: "grassgreen-deep-reg", hex: "#57c322", label: "\u6DF1\u8349\u7EFF" },
  // 强调色档位：草绿（#7ade48）
  { key: "grassgreen-mid-reg", hex: "#7ade48", label: "\u8349\u7EFF" },
  // 强调色档位：浅草绿（#9ae674）
  { key: "grassgreen-light-reg", hex: "#9ae674", label: "\u6D45\u8349\u7EFF" },
  // 强调色档位：深艳草绿（#52d411）
  { key: "grassgreen-deep-vivid", hex: "#52d411", label: "\u6DF1\u8273\u8349\u7EFF" },
  // 强调色档位：艳草绿（#75ee38）
  { key: "grassgreen-mid-vivid", hex: "#75ee38", label: "\u8273\u8349\u7EFF" },
  // 强调色档位：浅艳草绿（#96f268）
  { key: "grassgreen-light-vivid", hex: "#96f268", label: "\u6D45\u8273\u8349\u7EFF" },
  // 强调色档位：深灰草绿·2（#48b133）
  { key: "grassgreen-deep-muted-2", hex: "#48b133", label: "\u6DF1\u7070\u8349\u7EFF\xB72" },
  // 强调色档位：灰草绿·2（#6cce58）
  { key: "grassgreen-mid-muted-2", hex: "#6cce58", label: "\u7070\u8349\u7EFF\xB72" },
  // 强调色档位：浅灰草绿·2（#8fda80）
  { key: "grassgreen-light-muted-2", hex: "#8fda80", label: "\u6D45\u7070\u8349\u7EFF\xB72" },
  // 强调色档位：深草绿·2（#3dc322）
  { key: "grassgreen-deep-reg-2", hex: "#3dc322", label: "\u6DF1\u8349\u7EFF\xB72" },
  // 强调色档位：草绿·2（#61de48）
  { key: "grassgreen-mid-reg-2", hex: "#61de48", label: "\u8349\u7EFF\xB72" },
  // 强调色档位：浅草绿·2（#87e674）
  { key: "grassgreen-light-reg-2", hex: "#87e674", label: "\u6D45\u8349\u7EFF\xB72" },
  // 强调色档位：深艳草绿·2（#31d411）
  { key: "grassgreen-deep-vivid-2", hex: "#31d411", label: "\u6DF1\u8273\u8349\u7EFF\xB72" },
  // 强调色档位：艳草绿·2（#57ee38）
  { key: "grassgreen-mid-vivid-2", hex: "#57ee38", label: "\u8273\u8349\u7EFF\xB72" },
  // 强调色档位：浅艳草绿·2（#7ff268）
  { key: "grassgreen-light-vivid-2", hex: "#7ff268", label: "\u6D45\u8273\u8349\u7EFF\xB72" },
  // -- 绿系 --
  // 强调色档位：深灰绿（#33b133）
  { key: "green-deep-muted", hex: "#33b133", label: "\u6DF1\u7070\u7EFF" },
  // 强调色档位：灰绿（#58ce58）
  { key: "green-mid-muted", hex: "#58ce58", label: "\u7070\u7EFF" },
  // 强调色档位：浅灰绿（#80da80）
  { key: "green-light-muted", hex: "#80da80", label: "\u6D45\u7070\u7EFF" },
  // 强调色档位：深绿（#22c322）
  { key: "green-deep-reg", hex: "#22c322", label: "\u6DF1\u7EFF" },
  // 强调色档位：绿（#48de48）
  { key: "green-mid-reg", hex: "#48de48", label: "\u7EFF" },
  // 强调色档位：浅绿（#74e674）
  { key: "green-light-reg", hex: "#74e674", label: "\u6D45\u7EFF" },
  // 强调色档位：深艳绿（#11d411）
  { key: "green-deep-vivid", hex: "#11d411", label: "\u6DF1\u8273\u7EFF" },
  // 强调色档位：艳绿（#38ee38）
  { key: "green-mid-vivid", hex: "#38ee38", label: "\u8273\u7EFF" },
  // 强调色档位：浅艳绿（#68f268）
  { key: "green-light-vivid", hex: "#68f268", label: "\u6D45\u8273\u7EFF" },
  // 强调色档位：深灰绿·2（#33b148）
  { key: "green-deep-muted-2", hex: "#33b148", label: "\u6DF1\u7070\u7EFF\xB72" },
  // 强调色档位：灰绿·2（#58ce6c）
  { key: "green-mid-muted-2", hex: "#58ce6c", label: "\u7070\u7EFF\xB72" },
  // 强调色档位：浅灰绿·2（#80da8f）
  { key: "green-light-muted-2", hex: "#80da8f", label: "\u6D45\u7070\u7EFF\xB72" },
  // 强调色档位：深绿·2（#22c33d）
  { key: "green-deep-reg-2", hex: "#22c33d", label: "\u6DF1\u7EFF\xB72" },
  // 强调色档位：绿·2（#48de61）
  { key: "green-mid-reg-2", hex: "#48de61", label: "\u7EFF\xB72" },
  // 强调色档位：浅绿·2（#74e687）
  { key: "green-light-reg-2", hex: "#74e687", label: "\u6D45\u7EFF\xB72" },
  // 强调色档位：深艳绿·2（#11d431）
  { key: "green-deep-vivid-2", hex: "#11d431", label: "\u6DF1\u8273\u7EFF\xB72" },
  // 强调色档位：艳绿·2（#38ee57）
  { key: "green-mid-vivid-2", hex: "#38ee57", label: "\u8273\u7EFF\xB72" },
  // 强调色档位：浅艳绿·2（#68f27f）
  { key: "green-light-vivid-2", hex: "#68f27f", label: "\u6D45\u8273\u7EFF\xB72" },
  // 强调色档位：深灰绿·3（#33b15d）
  { key: "green-deep-muted-3", hex: "#33b15d", label: "\u6DF1\u7070\u7EFF\xB73" },
  // 强调色档位：灰绿·3（#58ce80）
  { key: "green-mid-muted-3", hex: "#58ce80", label: "\u7070\u7EFF\xB73" },
  // 强调色档位：浅灰绿·3（#80da9e）
  { key: "green-light-muted-3", hex: "#80da9e", label: "\u6D45\u7070\u7EFF\xB73" },
  // 强调色档位：深绿·3（#22c357）
  { key: "green-deep-reg-3", hex: "#22c357", label: "\u6DF1\u7EFF\xB73" },
  // 强调色档位：绿·3（#48de7a）
  { key: "green-mid-reg-3", hex: "#48de7a", label: "\u7EFF\xB73" },
  // 强调色档位：浅绿·3（#74e69a）
  { key: "green-light-reg-3", hex: "#74e69a", label: "\u6D45\u7EFF\xB73" },
  // 强调色档位：深艳绿·3（#11d452）
  { key: "green-deep-vivid-3", hex: "#11d452", label: "\u6DF1\u8273\u7EFF\xB73" },
  // 强调色档位：艳绿·3（#38ee75）
  { key: "green-mid-vivid-3", hex: "#38ee75", label: "\u8273\u7EFF\xB73" },
  // 强调色档位：浅艳绿·3（#68f296）
  { key: "green-light-vivid-3", hex: "#68f296", label: "\u6D45\u8273\u7EFF\xB73" },
  // -- 翠绿系 --
  // 强调色档位：深灰翠绿（#33b172）
  { key: "emerald-deep-muted", hex: "#33b172", label: "\u6DF1\u7070\u7FE0\u7EFF" },
  // 强调色档位：灰翠绿（#58ce93）
  { key: "emerald-mid-muted", hex: "#58ce93", label: "\u7070\u7FE0\u7EFF" },
  // 强调色档位：浅灰翠绿（#80daad）
  { key: "emerald-light-muted", hex: "#80daad", label: "\u6D45\u7070\u7FE0\u7EFF" },
  // 强调色档位：深翠绿（#22c372）
  { key: "emerald-deep-reg", hex: "#22c372", label: "\u6DF1\u7FE0\u7EFF" },
  // 强调色档位：翠绿（#48de93）
  { key: "emerald-mid-reg", hex: "#48de93", label: "\u7FE0\u7EFF" },
  // 强调色档位：浅翠绿（#74e6ad）
  { key: "emerald-light-reg", hex: "#74e6ad", label: "\u6D45\u7FE0\u7EFF" },
  // 强调色档位：深艳翠绿（#11d472）
  { key: "emerald-deep-vivid", hex: "#11d472", label: "\u6DF1\u8273\u7FE0\u7EFF" },
  // 强调色档位：艳翠绿（#38ee93）
  { key: "emerald-mid-vivid", hex: "#38ee93", label: "\u8273\u7FE0\u7EFF" },
  // 强调色档位：浅艳翠绿（#68f2ad）
  { key: "emerald-light-vivid", hex: "#68f2ad", label: "\u6D45\u8273\u7FE0\u7EFF" },
  // 强调色档位：深灰翠绿·2（#33b187）
  { key: "emerald-deep-muted-2", hex: "#33b187", label: "\u6DF1\u7070\u7FE0\u7EFF\xB72" },
  // 强调色档位：灰翠绿·2（#58cea7）
  { key: "emerald-mid-muted-2", hex: "#58cea7", label: "\u7070\u7FE0\u7EFF\xB72" },
  // 强调色档位：浅灰翠绿·2（#80dabc）
  { key: "emerald-light-muted-2", hex: "#80dabc", label: "\u6D45\u7070\u7FE0\u7EFF\xB72" },
  // 强调色档位：深翠绿·2（#22c38d）
  { key: "emerald-deep-reg-2", hex: "#22c38d", label: "\u6DF1\u7FE0\u7EFF\xB72" },
  // 强调色档位：翠绿·2（#48deac）
  { key: "emerald-mid-reg-2", hex: "#48deac", label: "\u7FE0\u7EFF\xB72" },
  // 强调色档位：浅翠绿·2（#74e6c0）
  { key: "emerald-light-reg-2", hex: "#74e6c0", label: "\u6D45\u7FE0\u7EFF\xB72" },
  // 强调色档位：深艳翠绿·2（#11d493）
  { key: "emerald-deep-vivid-2", hex: "#11d493", label: "\u6DF1\u8273\u7FE0\u7EFF\xB72" },
  // 强调色档位：艳翠绿·2（#38eeb2）
  { key: "emerald-mid-vivid-2", hex: "#38eeb2", label: "\u8273\u7FE0\u7EFF\xB72" },
  // 强调色档位：浅艳翠绿·2（#68f2c4）
  { key: "emerald-light-vivid-2", hex: "#68f2c4", label: "\u6D45\u8273\u7FE0\u7EFF\xB72" },
  // -- 青绿系 --
  // 强调色档位：深灰青绿（#33b19c）
  { key: "cyangreen-deep-muted", hex: "#33b19c", label: "\u6DF1\u7070\u9752\u7EFF" },
  // 强调色档位：灰青绿（#58cebb）
  { key: "cyangreen-mid-muted", hex: "#58cebb", label: "\u7070\u9752\u7EFF" },
  // 强调色档位：浅灰青绿（#80dacb）
  { key: "cyangreen-light-muted", hex: "#80dacb", label: "\u6D45\u7070\u9752\u7EFF" },
  // 强调色档位：深青绿（#22c3a8）
  { key: "cyangreen-deep-reg", hex: "#22c3a8", label: "\u6DF1\u9752\u7EFF" },
  // 强调色档位：青绿（#48dec5）
  { key: "cyangreen-mid-reg", hex: "#48dec5", label: "\u9752\u7EFF" },
  // 强调色档位：浅青绿（#74e6d3）
  { key: "cyangreen-light-reg", hex: "#74e6d3", label: "\u6D45\u9752\u7EFF" },
  // 强调色档位：深艳青绿（#11d4b3）
  { key: "cyangreen-deep-vivid", hex: "#11d4b3", label: "\u6DF1\u8273\u9752\u7EFF" },
  // 强调色档位：艳青绿（#38eed0）
  { key: "cyangreen-mid-vivid", hex: "#38eed0", label: "\u8273\u9752\u7EFF" },
  // 强调色档位：浅艳青绿（#68f2db）
  { key: "cyangreen-light-vivid", hex: "#68f2db", label: "\u6D45\u8273\u9752\u7EFF" },
  // 强调色档位：深灰青绿·2（#33b1b1）
  { key: "cyangreen-deep-muted-2", hex: "#33b1b1", label: "\u6DF1\u7070\u9752\u7EFF\xB72" },
  // 强调色档位：灰青绿·2（#58cece）
  { key: "cyangreen-mid-muted-2", hex: "#58cece", label: "\u7070\u9752\u7EFF\xB72" },
  // 强调色档位：浅灰青绿·2（#80dada）
  { key: "cyangreen-light-muted-2", hex: "#80dada", label: "\u6D45\u7070\u9752\u7EFF\xB72" },
  // 强调色档位：青绿·2（#48dede）
  { key: "cyangreen-mid-reg-2", hex: "#48dede", label: "\u9752\u7EFF\xB72" },
  // 强调色档位：浅青绿·2（#74e6e6）
  { key: "cyangreen-light-reg-2", hex: "#74e6e6", label: "\u6D45\u9752\u7EFF\xB72" },
  // 强调色档位：艳青绿·2（#38eeee）
  { key: "cyangreen-mid-vivid-2", hex: "#38eeee", label: "\u8273\u9752\u7EFF\xB72" },
  // 强调色档位：浅艳青绿·2（#68f2f2）
  { key: "cyangreen-light-vivid-2", hex: "#68f2f2", label: "\u6D45\u8273\u9752\u7EFF\xB72" },
  // -- 青系 --
  // 强调色档位：深灰青（#339cb1）
  { key: "cyan-deep-muted", hex: "#339cb1", label: "\u6DF1\u7070\u9752" },
  // 强调色档位：灰青（#58bbce）
  { key: "cyan-mid-muted", hex: "#58bbce", label: "\u7070\u9752" },
  // 强调色档位：浅灰青（#80cbda）
  { key: "cyan-light-muted", hex: "#80cbda", label: "\u6D45\u7070\u9752" },
  // 强调色档位：青（#48c5de）
  { key: "cyan-mid-reg", hex: "#48c5de", label: "\u9752" },
  // 强调色档位：浅青（#74d3e6）
  { key: "cyan-light-reg", hex: "#74d3e6", label: "\u6D45\u9752" },
  // 强调色档位：艳青（#38d0ee）
  { key: "cyan-mid-vivid", hex: "#38d0ee", label: "\u8273\u9752" },
  // 强调色档位：浅艳青（#68dbf2）
  { key: "cyan-light-vivid", hex: "#68dbf2", label: "\u6D45\u8273\u9752" },
  // 强调色档位：深灰青·2（#3387b1）
  { key: "cyan-deep-muted-2", hex: "#3387b1", label: "\u6DF1\u7070\u9752\xB72" },
  // 强调色档位：灰青·2（#58a7ce）
  { key: "cyan-mid-muted-2", hex: "#58a7ce", label: "\u7070\u9752\xB72" },
  // 强调色档位：浅灰青·2（#80bcda）
  { key: "cyan-light-muted-2", hex: "#80bcda", label: "\u6D45\u7070\u9752\xB72" },
  // 强调色档位：深青（#228dc3）
  { key: "cyan-deep-reg", hex: "#228dc3", label: "\u6DF1\u9752" },
  // 强调色档位：青·2（#48acde）
  { key: "cyan-mid-reg-2", hex: "#48acde", label: "\u9752\xB72" },
  // 强调色档位：浅青·2（#74c0e6）
  { key: "cyan-light-reg-2", hex: "#74c0e6", label: "\u6D45\u9752\xB72" },
  // 强调色档位：艳青·2（#38b2ee）
  { key: "cyan-mid-vivid-2", hex: "#38b2ee", label: "\u8273\u9752\xB72" },
  // 强调色档位：浅艳青·2（#68c4f2）
  { key: "cyan-light-vivid-2", hex: "#68c4f2", label: "\u6D45\u8273\u9752\xB72" },
  // -- 天蓝系 --
  // 强调色档位：深灰天蓝（#3372b1）
  { key: "skyblue-deep-muted", hex: "#3372b1", label: "\u6DF1\u7070\u5929\u84DD" },
  // 强调色档位：灰天蓝（#5893ce）
  { key: "skyblue-mid-muted", hex: "#5893ce", label: "\u7070\u5929\u84DD" },
  // 强调色档位：浅灰天蓝（#80adda）
  { key: "skyblue-light-muted", hex: "#80adda", label: "\u6D45\u7070\u5929\u84DD" },
  // 强调色档位：深天蓝（#2272c3）
  { key: "skyblue-deep-reg", hex: "#2272c3", label: "\u6DF1\u5929\u84DD" },
  // 强调色档位：天蓝（#4893de）
  { key: "skyblue-mid-reg", hex: "#4893de", label: "\u5929\u84DD" },
  // 强调色档位：浅天蓝（#74ade6）
  { key: "skyblue-light-reg", hex: "#74ade6", label: "\u6D45\u5929\u84DD" },
  // 强调色档位：深艳天蓝（#1172d4）
  { key: "skyblue-deep-vivid", hex: "#1172d4", label: "\u6DF1\u8273\u5929\u84DD" },
  // 强调色档位：艳天蓝（#3893ee）
  { key: "skyblue-mid-vivid", hex: "#3893ee", label: "\u8273\u5929\u84DD" },
  // 强调色档位：浅艳天蓝（#68adf2）
  { key: "skyblue-light-vivid", hex: "#68adf2", label: "\u6D45\u8273\u5929\u84DD" },
  // 强调色档位：深灰天蓝·2（#335db1）
  { key: "skyblue-deep-muted-2", hex: "#335db1", label: "\u6DF1\u7070\u5929\u84DD\xB72" },
  // 强调色档位：灰天蓝·2（#5880ce）
  { key: "skyblue-mid-muted-2", hex: "#5880ce", label: "\u7070\u5929\u84DD\xB72" },
  // 强调色档位：浅灰天蓝·2（#809eda）
  { key: "skyblue-light-muted-2", hex: "#809eda", label: "\u6D45\u7070\u5929\u84DD\xB72" },
  // 强调色档位：深天蓝·2（#2257c3）
  { key: "skyblue-deep-reg-2", hex: "#2257c3", label: "\u6DF1\u5929\u84DD\xB72" },
  // 强调色档位：天蓝·2（#487ade）
  { key: "skyblue-mid-reg-2", hex: "#487ade", label: "\u5929\u84DD\xB72" },
  // 强调色档位：浅天蓝·2（#749ae6）
  { key: "skyblue-light-reg-2", hex: "#749ae6", label: "\u6D45\u5929\u84DD\xB72" },
  // 强调色档位：深艳天蓝·2（#1152d4）
  { key: "skyblue-deep-vivid-2", hex: "#1152d4", label: "\u6DF1\u8273\u5929\u84DD\xB72" },
  // 强调色档位：艳天蓝·2（#3875ee）
  { key: "skyblue-mid-vivid-2", hex: "#3875ee", label: "\u8273\u5929\u84DD\xB72" },
  // 强调色档位：浅艳天蓝·2（#6896f2）
  { key: "skyblue-light-vivid-2", hex: "#6896f2", label: "\u6D45\u8273\u5929\u84DD\xB72" },
  // -- 蓝系 --
  // 强调色档位：深灰蓝（#3348b1）
  { key: "blue-deep-muted", hex: "#3348b1", label: "\u6DF1\u7070\u84DD" },
  // 强调色档位：灰蓝（#586cce）
  { key: "blue-mid-muted", hex: "#586cce", label: "\u7070\u84DD" },
  // 强调色档位：浅灰蓝（#808fda）
  { key: "blue-light-muted", hex: "#808fda", label: "\u6D45\u7070\u84DD" },
  // 强调色档位：深蓝（#223dc3）
  { key: "blue-deep-reg", hex: "#223dc3", label: "\u6DF1\u84DD" },
  // 强调色档位：蓝（#4861de）
  { key: "blue-mid-reg", hex: "#4861de", label: "\u84DD" },
  // 强调色档位：浅蓝（#7487e6）
  { key: "blue-light-reg", hex: "#7487e6", label: "\u6D45\u84DD" },
  // 强调色档位：深艳蓝（#1131d4）
  { key: "blue-deep-vivid", hex: "#1131d4", label: "\u6DF1\u8273\u84DD" },
  // 强调色档位：艳蓝（#3857ee）
  { key: "blue-mid-vivid", hex: "#3857ee", label: "\u8273\u84DD" },
  // 强调色档位：浅艳蓝（#687ff2）
  { key: "blue-light-vivid", hex: "#687ff2", label: "\u6D45\u8273\u84DD" },
  // 强调色档位：深灰蓝·2（#3333b1）
  { key: "blue-deep-muted-2", hex: "#3333b1", label: "\u6DF1\u7070\u84DD\xB72" },
  // 强调色档位：灰蓝·2（#5858ce）
  { key: "blue-mid-muted-2", hex: "#5858ce", label: "\u7070\u84DD\xB72" },
  // 强调色档位：浅灰蓝·2（#8080da）
  { key: "blue-light-muted-2", hex: "#8080da", label: "\u6D45\u7070\u84DD\xB72" },
  // 强调色档位：深蓝·2（#2222c3）
  { key: "blue-deep-reg-2", hex: "#2222c3", label: "\u6DF1\u84DD\xB72" },
  // 强调色档位：蓝·2（#4848de）
  { key: "blue-mid-reg-2", hex: "#4848de", label: "\u84DD\xB72" },
  // 强调色档位：浅蓝·2（#7474e6）
  { key: "blue-light-reg-2", hex: "#7474e6", label: "\u6D45\u84DD\xB72" },
  // 强调色档位：深艳蓝·2（#1111d4）
  { key: "blue-deep-vivid-2", hex: "#1111d4", label: "\u6DF1\u8273\u84DD\xB72" },
  // 强调色档位：艳蓝·2（#3838ee）
  { key: "blue-mid-vivid-2", hex: "#3838ee", label: "\u8273\u84DD\xB72" },
  // 强调色档位：浅艳蓝·2（#6868f2）
  { key: "blue-light-vivid-2", hex: "#6868f2", label: "\u6D45\u8273\u84DD\xB72" },
  // -- 蓝紫系 --
  // 强调色档位：深灰蓝紫（#4833b1）
  { key: "blueviolet-deep-muted", hex: "#4833b1", label: "\u6DF1\u7070\u84DD\u7D2B" },
  // 强调色档位：灰蓝紫（#6c58ce）
  { key: "blueviolet-mid-muted", hex: "#6c58ce", label: "\u7070\u84DD\u7D2B" },
  // 强调色档位：浅灰蓝紫（#8f80da）
  { key: "blueviolet-light-muted", hex: "#8f80da", label: "\u6D45\u7070\u84DD\u7D2B" },
  // 强调色档位：深蓝紫（#3d22c3）
  { key: "blueviolet-deep-reg", hex: "#3d22c3", label: "\u6DF1\u84DD\u7D2B" },
  // 强调色档位：蓝紫（#6148de）
  { key: "blueviolet-mid-reg", hex: "#6148de", label: "\u84DD\u7D2B" },
  // 强调色档位：浅蓝紫（#8774e6）
  { key: "blueviolet-light-reg", hex: "#8774e6", label: "\u6D45\u84DD\u7D2B" },
  // 强调色档位：深艳蓝紫（#3111d4）
  { key: "blueviolet-deep-vivid", hex: "#3111d4", label: "\u6DF1\u8273\u84DD\u7D2B" },
  // 强调色档位：艳蓝紫（#5738ee）
  { key: "blueviolet-mid-vivid", hex: "#5738ee", label: "\u8273\u84DD\u7D2B" },
  // 强调色档位：浅艳蓝紫（#7f68f2）
  { key: "blueviolet-light-vivid", hex: "#7f68f2", label: "\u6D45\u8273\u84DD\u7D2B" },
  // 强调色档位：深灰蓝紫·2（#5d33b1）
  { key: "blueviolet-deep-muted-2", hex: "#5d33b1", label: "\u6DF1\u7070\u84DD\u7D2B\xB72" },
  // 强调色档位：灰蓝紫·2（#8058ce）
  { key: "blueviolet-mid-muted-2", hex: "#8058ce", label: "\u7070\u84DD\u7D2B\xB72" },
  // 强调色档位：浅灰蓝紫·2（#9e80da）
  { key: "blueviolet-light-muted-2", hex: "#9e80da", label: "\u6D45\u7070\u84DD\u7D2B\xB72" },
  // 强调色档位：深蓝紫·2（#5722c3）
  { key: "blueviolet-deep-reg-2", hex: "#5722c3", label: "\u6DF1\u84DD\u7D2B\xB72" },
  // 强调色档位：蓝紫·2（#7a48de）
  { key: "blueviolet-mid-reg-2", hex: "#7a48de", label: "\u84DD\u7D2B\xB72" },
  // 强调色档位：浅蓝紫·2（#9a74e6）
  { key: "blueviolet-light-reg-2", hex: "#9a74e6", label: "\u6D45\u84DD\u7D2B\xB72" },
  // 强调色档位：深艳蓝紫·2（#5211d4）
  { key: "blueviolet-deep-vivid-2", hex: "#5211d4", label: "\u6DF1\u8273\u84DD\u7D2B\xB72" },
  // 强调色档位：艳蓝紫·2（#7538ee）
  { key: "blueviolet-mid-vivid-2", hex: "#7538ee", label: "\u8273\u84DD\u7D2B\xB72" },
  // 强调色档位：浅艳蓝紫·2（#9668f2）
  { key: "blueviolet-light-vivid-2", hex: "#9668f2", label: "\u6D45\u8273\u84DD\u7D2B\xB72" },
  // -- 紫系 --
  // 强调色档位：深灰紫（#7233b1）
  { key: "violet-deep-muted", hex: "#7233b1", label: "\u6DF1\u7070\u7D2B" },
  // 强调色档位：灰紫（#9358ce）
  { key: "violet-mid-muted", hex: "#9358ce", label: "\u7070\u7D2B" },
  // 强调色档位：浅灰紫（#ad80da）
  { key: "violet-light-muted", hex: "#ad80da", label: "\u6D45\u7070\u7D2B" },
  // 强调色档位：深紫（#7222c3）
  { key: "violet-deep-reg", hex: "#7222c3", label: "\u6DF1\u7D2B" },
  // 强调色档位：紫（#9348de）
  { key: "violet-mid-reg", hex: "#9348de", label: "\u7D2B" },
  // 强调色档位：浅紫（#ad74e6）
  { key: "violet-light-reg", hex: "#ad74e6", label: "\u6D45\u7D2B" },
  // 强调色档位：深艳紫（#7211d4）
  { key: "violet-deep-vivid", hex: "#7211d4", label: "\u6DF1\u8273\u7D2B" },
  // 强调色档位：艳紫（#9338ee）
  { key: "violet-mid-vivid", hex: "#9338ee", label: "\u8273\u7D2B" },
  // 强调色档位：浅艳紫（#ad68f2）
  { key: "violet-light-vivid", hex: "#ad68f2", label: "\u6D45\u8273\u7D2B" },
  // 强调色档位：深灰紫·2（#8733b1）
  { key: "violet-deep-muted-2", hex: "#8733b1", label: "\u6DF1\u7070\u7D2B\xB72" },
  // 强调色档位：灰紫·2（#a758ce）
  { key: "violet-mid-muted-2", hex: "#a758ce", label: "\u7070\u7D2B\xB72" },
  // 强调色档位：浅灰紫·2（#bc80da）
  { key: "violet-light-muted-2", hex: "#bc80da", label: "\u6D45\u7070\u7D2B\xB72" },
  // 强调色档位：深紫·2（#8d22c3）
  { key: "violet-deep-reg-2", hex: "#8d22c3", label: "\u6DF1\u7D2B\xB72" },
  // 强调色档位：紫·2（#ac48de）
  { key: "violet-mid-reg-2", hex: "#ac48de", label: "\u7D2B\xB72" },
  // 强调色档位：浅紫·2（#c074e6）
  { key: "violet-light-reg-2", hex: "#c074e6", label: "\u6D45\u7D2B\xB72" },
  // 强调色档位：深艳紫·2（#9311d4）
  { key: "violet-deep-vivid-2", hex: "#9311d4", label: "\u6DF1\u8273\u7D2B\xB72" },
  // 强调色档位：艳紫·2（#b238ee）
  { key: "violet-mid-vivid-2", hex: "#b238ee", label: "\u8273\u7D2B\xB72" },
  // 强调色档位：浅艳紫·2（#c468f2）
  { key: "violet-light-vivid-2", hex: "#c468f2", label: "\u6D45\u8273\u7D2B\xB72" },
  // -- 紫红系 --
  // 强调色档位：深灰紫红（#9c33b1）
  { key: "violetred-deep-muted", hex: "#9c33b1", label: "\u6DF1\u7070\u7D2B\u7EA2" },
  // 强调色档位：灰紫红（#bb58ce）
  { key: "violetred-mid-muted", hex: "#bb58ce", label: "\u7070\u7D2B\u7EA2" },
  // 强调色档位：浅灰紫红（#cb80da）
  { key: "violetred-light-muted", hex: "#cb80da", label: "\u6D45\u7070\u7D2B\u7EA2" },
  // 强调色档位：深紫红（#a822c3）
  { key: "violetred-deep-reg", hex: "#a822c3", label: "\u6DF1\u7D2B\u7EA2" },
  // 强调色档位：紫红（#c548de）
  { key: "violetred-mid-reg", hex: "#c548de", label: "\u7D2B\u7EA2" },
  // 强调色档位：浅紫红（#d374e6）
  { key: "violetred-light-reg", hex: "#d374e6", label: "\u6D45\u7D2B\u7EA2" },
  // 强调色档位：深艳紫红（#b311d4）
  { key: "violetred-deep-vivid", hex: "#b311d4", label: "\u6DF1\u8273\u7D2B\u7EA2" },
  // 强调色档位：艳紫红（#d038ee）
  { key: "violetred-mid-vivid", hex: "#d038ee", label: "\u8273\u7D2B\u7EA2" },
  // 强调色档位：浅艳紫红（#db68f2）
  { key: "violetred-light-vivid", hex: "#db68f2", label: "\u6D45\u8273\u7D2B\u7EA2" },
  // 强调色档位：深灰紫红·2（#b133b1）
  { key: "violetred-deep-muted-2", hex: "#b133b1", label: "\u6DF1\u7070\u7D2B\u7EA2\xB72" },
  // 强调色档位：灰紫红·2（#ce58ce）
  { key: "violetred-mid-muted-2", hex: "#ce58ce", label: "\u7070\u7D2B\u7EA2\xB72" },
  // 强调色档位：浅灰紫红·2（#da80da）
  { key: "violetred-light-muted-2", hex: "#da80da", label: "\u6D45\u7070\u7D2B\u7EA2\xB72" },
  // 强调色档位：深紫红·2（#c322c3）
  { key: "violetred-deep-reg-2", hex: "#c322c3", label: "\u6DF1\u7D2B\u7EA2\xB72" },
  // 强调色档位：紫红·2（#de48de）
  { key: "violetred-mid-reg-2", hex: "#de48de", label: "\u7D2B\u7EA2\xB72" },
  // 强调色档位：浅紫红·2（#e674e6）
  { key: "violetred-light-reg-2", hex: "#e674e6", label: "\u6D45\u7D2B\u7EA2\xB72" },
  // 强调色档位：深艳紫红·2（#d411d4）
  { key: "violetred-deep-vivid-2", hex: "#d411d4", label: "\u6DF1\u8273\u7D2B\u7EA2\xB72" },
  // 强调色档位：艳紫红·2（#ee38ee）
  { key: "violetred-mid-vivid-2", hex: "#ee38ee", label: "\u8273\u7D2B\u7EA2\xB72" },
  // 强调色档位：浅艳紫红·2（#f268f2）
  { key: "violetred-light-vivid-2", hex: "#f268f2", label: "\u6D45\u8273\u7D2B\u7EA2\xB72" },
  // -- 品红系 --
  // 强调色档位：深灰品红（#b1339c）
  { key: "magenta-deep-muted", hex: "#b1339c", label: "\u6DF1\u7070\u54C1\u7EA2" },
  // 强调色档位：灰品红（#ce58bb）
  { key: "magenta-mid-muted", hex: "#ce58bb", label: "\u7070\u54C1\u7EA2" },
  // 强调色档位：浅灰品红（#da80cb）
  { key: "magenta-light-muted", hex: "#da80cb", label: "\u6D45\u7070\u54C1\u7EA2" },
  // 强调色档位：深品红（#c322a8）
  { key: "magenta-deep-reg", hex: "#c322a8", label: "\u6DF1\u54C1\u7EA2" },
  // 强调色档位：品红（#de48c5）
  { key: "magenta-mid-reg", hex: "#de48c5", label: "\u54C1\u7EA2" },
  // 强调色档位：浅品红（#e674d3）
  { key: "magenta-light-reg", hex: "#e674d3", label: "\u6D45\u54C1\u7EA2" },
  // 强调色档位：深艳品红（#d411b3）
  { key: "magenta-deep-vivid", hex: "#d411b3", label: "\u6DF1\u8273\u54C1\u7EA2" },
  // 强调色档位：艳品红（#ee38d0）
  { key: "magenta-mid-vivid", hex: "#ee38d0", label: "\u8273\u54C1\u7EA2" },
  // 强调色档位：浅艳品红（#f268db）
  { key: "magenta-light-vivid", hex: "#f268db", label: "\u6D45\u8273\u54C1\u7EA2" },
  // 强调色档位：深灰品红·2（#b13387）
  { key: "magenta-deep-muted-2", hex: "#b13387", label: "\u6DF1\u7070\u54C1\u7EA2\xB72" },
  // 强调色档位：灰品红·2（#ce58a7）
  { key: "magenta-mid-muted-2", hex: "#ce58a7", label: "\u7070\u54C1\u7EA2\xB72" },
  // 强调色档位：浅灰品红·2（#da80bc）
  { key: "magenta-light-muted-2", hex: "#da80bc", label: "\u6D45\u7070\u54C1\u7EA2\xB72" },
  // 强调色档位：深品红·2（#c3228d）
  { key: "magenta-deep-reg-2", hex: "#c3228d", label: "\u6DF1\u54C1\u7EA2\xB72" },
  // 强调色档位：品红·2（#de48ac）
  { key: "magenta-mid-reg-2", hex: "#de48ac", label: "\u54C1\u7EA2\xB72" },
  // 强调色档位：浅品红·2（#e674c0）
  { key: "magenta-light-reg-2", hex: "#e674c0", label: "\u6D45\u54C1\u7EA2\xB72" },
  // 强调色档位：深艳品红·2（#d41193）
  { key: "magenta-deep-vivid-2", hex: "#d41193", label: "\u6DF1\u8273\u54C1\u7EA2\xB72" },
  // 强调色档位：艳品红·2（#ee38b2）
  { key: "magenta-mid-vivid-2", hex: "#ee38b2", label: "\u8273\u54C1\u7EA2\xB72" },
  // 强调色档位：浅艳品红·2（#f268c4）
  { key: "magenta-light-vivid-2", hex: "#f268c4", label: "\u6D45\u8273\u54C1\u7EA2\xB72" },
  // -- 玫红系 --
  // 强调色档位：深灰玫红（#b13372）
  { key: "pink-deep-muted", hex: "#b13372", label: "\u6DF1\u7070\u73AB\u7EA2" },
  // 强调色档位：灰玫红（#ce5893）
  { key: "pink-mid-muted", hex: "#ce5893", label: "\u7070\u73AB\u7EA2" },
  // 强调色档位：浅灰玫红（#da80ad）
  { key: "pink-light-muted", hex: "#da80ad", label: "\u6D45\u7070\u73AB\u7EA2" },
  // 强调色档位：深玫红（#c32272）
  { key: "pink-deep-reg", hex: "#c32272", label: "\u6DF1\u73AB\u7EA2" },
  // 强调色档位：玫红（#de4893）
  { key: "pink-mid-reg", hex: "#de4893", label: "\u73AB\u7EA2" },
  // 强调色档位：浅玫红（#e674ad）
  { key: "pink-light-reg", hex: "#e674ad", label: "\u6D45\u73AB\u7EA2" },
  // 强调色档位：深艳玫红（#d41172）
  { key: "pink-deep-vivid", hex: "#d41172", label: "\u6DF1\u8273\u73AB\u7EA2" },
  // 强调色档位：艳玫红（#ee3893）
  { key: "pink-mid-vivid", hex: "#ee3893", label: "\u8273\u73AB\u7EA2" },
  // 强调色档位：浅艳玫红（#f268ad）
  { key: "pink-light-vivid", hex: "#f268ad", label: "\u6D45\u8273\u73AB\u7EA2" },
  // 强调色档位：深灰玫红·2（#b1335d）
  { key: "pink-deep-muted-2", hex: "#b1335d", label: "\u6DF1\u7070\u73AB\u7EA2\xB72" },
  // 强调色档位：灰玫红·2（#ce5880）
  { key: "pink-mid-muted-2", hex: "#ce5880", label: "\u7070\u73AB\u7EA2\xB72" },
  // 强调色档位：浅灰玫红·2（#da809e）
  { key: "pink-light-muted-2", hex: "#da809e", label: "\u6D45\u7070\u73AB\u7EA2\xB72" },
  // 强调色档位：深玫红·2（#c32257）
  { key: "pink-deep-reg-2", hex: "#c32257", label: "\u6DF1\u73AB\u7EA2\xB72" },
  // 强调色档位：浅玫红·2（#e6749a）
  { key: "pink-light-reg-2", hex: "#e6749a", label: "\u6D45\u73AB\u7EA2\xB72" },
  // 强调色档位：深艳玫红·2（#d41152）
  { key: "pink-deep-vivid-2", hex: "#d41152", label: "\u6DF1\u8273\u73AB\u7EA2\xB72" },
  // 强调色档位：浅艳玫红·2（#f26896）
  { key: "pink-light-vivid-2", hex: "#f26896", label: "\u6D45\u8273\u73AB\u7EA2\xB72" },
  // -- 红系 --
  // 强调色档位：深灰红·3（#b13348）
  { key: "red-deep-muted-3", hex: "#b13348", label: "\u6DF1\u7070\u7EA2\xB73" },
  // 强调色档位：灰红·3（#ce586c）
  { key: "red-mid-muted-3", hex: "#ce586c", label: "\u7070\u7EA2\xB73" },
  // 强调色档位：浅灰红·3（#da808f）
  { key: "red-light-muted-3", hex: "#da808f", label: "\u6D45\u7070\u7EA2\xB73" },
  // 强调色档位：深红·3（#c3223d）
  { key: "red-deep-reg-3", hex: "#c3223d", label: "\u6DF1\u7EA2\xB73" },
  // 强调色档位：浅红·3（#e67487）
  { key: "red-light-reg-3", hex: "#e67487", label: "\u6D45\u7EA2\xB73" },
  // 强调色档位：深艳红·3（#d41131）
  { key: "red-deep-vivid-3", hex: "#d41131", label: "\u6DF1\u8273\u7EA2\xB73" },
  // 强调色档位：浅艳红·3（#f2687f）
  { key: "red-light-vivid-3", hex: "#f2687f", label: "\u6D45\u8273\u7EA2\xB73" }
// 精选色板定义结束
];
// 立即执行：把手写色板自动补足到 1500 档（按明度/饱和度/色相网格生成并去重）
(function fillAccentTo1500() {
  // 目标档位总数
  const TARGET = 1500;
  // HSL→HEX 的轻量实现（供批量生成使用）
  const hslHex = (h, s, l) => {
    // 饱和度归一为 0~1
    s /= 100;
    // 明度归一为 0~1
    l /= 100;
    // 色相折算出所在扇区序号
    const k = (n) => (n + h / 30) % 12;
    // 色度系数
    const a = s * Math.min(l, 1 - l);
    // 单个颜色分量的还原函数
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    // 分量转两位十六进制
    const to = (x) => Math.round(x * 255).toString(16).padStart(2, "0");
    // 拼成 #rrggbb
    return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
  // hslHex 结束
  };
  // 按色相/饱和度/明度自动归类，供色板面板分组筛选
  const autoCat = (h, s, l) => {
    // 明度很低一律归入深色组
    if (l <= 32)
      // 深色组
      return "dark";
    // 近灰色按明度分为灰 / 暖灰
    if (s <= 18)
      // 高明度灰 / 低明度暖灰
      return l >= 80 ? "gray" : "warmgray";
    // 很高明度归入柔和浅色组
    if (l >= 86)
      // 柔和浅色
      return "pastel";
    // 高饱和且偏亮归入荧光组
    if (s >= 90 && l >= 55)
      // 荧光色
      return "neon";
    // 色相落在红色区间
    if (h < 15 || h >= 345)
      // 暗红 / 正红
      return l < 50 ? "crimson" : "red";
    // 橙黄区间
    if (h < 45)
      // 土色 / 棕 / 橙
      return s < 55 ? "earth" : l < 50 ? "brown" : "orange";
    // 黄系区间
    if (h < 70)
      // 金 / 黄
      return l < 55 ? "gold" : "yellow";
    // 绿系区间的起点判断
    if (h < 160) {
      // 暗绿
      if (l < 45)
        // 森林绿
        return "forest";
      // 低饱和绿
      if (s < 55)
        // 橄榄绿
        return "olive";
      // 正绿 / 薄荷
      return h < 100 ? "green" : "mint";
    // 绿系区间结束
    }
    // 青系区间
    if (h < 200)
      // 深青 / 天青
      return l < 50 ? "teal" : "sky";
    // 蓝系区间
    if (h < 250)
      // 藏蓝 / 正蓝
      return l < 45 ? "navy" : "blue";
    // 紫系区间
    if (h < 290)
      // 梅紫 / 薰衣草
      return s < 50 ? "plum" : "lavender";
    // 浆果紫 / 玫瑰
    return l < 50 ? "berry" : "rose";
  // autoCat 结束
  };
  // 已用色值集合（小写），用于去重
  const seenHex = new Set(ACCENT_PRESETS.map((p) => p.hex.toLowerCase()));
  // 自动生成档位的序号计数器
  let i = 0;
  // 明度候选网格（从亮到暗）
  const LIGHTS = [92, 88, 82, 76, 70, 64, 58, 52, 46, 40, 34, 28];
  // 饱和度候选网格（从高到低）
  const SATS = [98, 88, 78, 68, 60, 50, 42, 32];
  // 外层循环标签（达到目标档位即整体跳出）
  outer:
    // 多轮扫描，每轮色相整体错位，尽量覆盖更多色相
    for (let round = 0; round < 24; round++) {
      // 遍历明度候选
      for (const l of LIGHTS) {
        // 遍历饱和度候选
        for (const s of SATS) {
          // 色相按 15° 步进
          for (let hue = 0; hue < 360; hue += 15) {
            // 已够目标档位则停止生成
            if (ACCENT_PRESETS.length >= TARGET)
              // 跳出全部循环
              break outer;
            // 本轮实际色相（按轮次错位 7°）
            const h = (hue + round * 7) % 360;
            // 计算候选色值
            const hex = hslHex(h, s, l);
            // 与已有色值重复则跳过
            if (seenHex.has(hex))
              // 取下一个色相
              continue;
            // 登记已用色值
            seenHex.add(hex);
            // 序号自增
            i++;
            // 追加到色板
            ACCENT_PRESETS.push({
              // 自动生成唯一 key（x001 起）
              key: `x${String(i).padStart(3, "0")}`,
              // 色值
              hex,
              // 展示名（带三位序号）
              label: `\u6269\u5C55 ${String(i).padStart(3, "0")}`,
              // 自动归类
              cat: autoCat(h, s, l)
            // 单档追加结束
            });
          // 色相循环结束
          }
        // 饱和度循环结束
        }
      // 明度循环结束
      }
    // 轮次循环结束
    }
// IIFE 调用结束
})();
// 颜色值标准化：补 # 前缀、展开 3 位简写，合法返回 #rrggbb 否则 null
function normHex(v) {
  // 归一：空值转空串、去空格、转小写
  let s = String(v == null ? "" : v).trim().toLowerCase();
  // 缺少 # 前缀则补上
  if (s.charAt(0) !== "#")
    // 补 # 前缀
    s = "#" + s;
  // 3 位简写色需展开为 6 位
  if (/^#[0-9a-f]{3}$/.test(s))
    // 逐位复制成 #rrggbb
    s = "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
  // 合法 6 位色返回，否则 null
  return /^#[0-9a-f]{6}$/.test(s) ? s : null;
// normHex 函数体结束
}
// #rrggbb → [r, g, b] 三元组
function hexToRgb(hex) {
  // 去掉 # 后按 16 进制解析
  const n = parseInt(hex.slice(1), 16);
  // 分别取红 / 绿 / 蓝分量
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
// hexToRgb 函数体结束
}
// RGB → HSL（h: 0-360, s: 0-100, l: 0-100）
function rgbToHsl(r, g, b) {
  // 红分量归一到 0~1
  r /= 255;
  // 绿分量归一到 0~1
  g /= 255;
  // 蓝分量归一到 0~1
  b /= 255;
  // 最大分量
  const mx = Math.max(r, g, b);
  // 最小分量
  const mn = Math.min(r, g, b);
  // 明度 L
  const l = (mx + mn) / 2;
  // 色相 H 初值
  let h = 0;
  // 饱和度 S 初值
  let s = 0;
  // 三分量不完全相同才计算色相与饱和度
  if (mx !== mn) {
    // 色差
    const d = mx - mn;
    // 饱和度按明度是否过半采用不同公式
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    // 红色为最大分量
    if (mx === r)
      // 色相公式（红为 max）
      h = (g - b) / d + (g < b ? 6 : 0);
    // 绿色为最大分量
    else if (mx === g)
      // 色相公式（绿为 max）
      h = (b - r) / d + 2;
    // 蓝色为最大分量
    else
      // 色相公式（蓝为 max）
      h = (r - g) / d + 4;
    // 0~1 折算为 0~360
    h *= 60;
  // 色相/饱和度计算结束
  }
  // 返回 [h, s%, l%]
  return [h, s * 100, l * 100];
// rgbToHsl 函数体结束
}
// HSL → #rrggbb（h: 0-360, s/l: 0-100），自动归一化 hue
function hslToHex(h, s, l) {
  // 色相先归一化到 0~360
  h = (h % 360 + 360) % 360;
  // 饱和度归一到 0~1
  s /= 100;
  // 明度归一到 0~1
  l /= 100;
  // 色度 C
  const c = (1 - Math.abs(2 * l - 1)) * s;
  // 过渡量 X
  const x = c * (1 - Math.abs(h / 60 % 2 - 1));
  // 偏移量 m
  const m = l - c / 2;
  // 红分量初值
  let r = 0;
  // 绿分量初值
  let g = 0;
  // 蓝分量初值
  let b = 0;
  // 0~60°：红 → 黄
  if (h < 60) {
    // 红取 C
    r = c;
    // 绿取 X
    g = x;
  // 60~120°：黄 → 绿
  } else if (h < 120) {
    // 红取 X
    r = x;
    // 绿取 C
    g = c;
  // 120~180°：绿 → 青
  } else if (h < 180) {
    // 绿取 C
    g = c;
    // 蓝取 X
    b = x;
  // 180~240°：青 → 蓝
  } else if (h < 240) {
    // 绿取 X
    g = x;
    // 蓝取 C
    b = c;
  // 240~300°：蓝 → 洋红
  } else if (h < 300) {
    // 红取 X
    r = x;
    // 蓝取 C
    b = c;
  // 300~360°：洋红 → 红
  } else {
    // 红取 C
    r = c;
    // 蓝取 X
    b = x;
  // 色相扇区判断结束
  }
  // 分量加偏移并转两位十六进制
  const to = (v) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  // 拼成 #rrggbb
  return "#" + to(r) + to(g) + to(b);
// hslToHex 函数体结束
}
// 从强调色派生 CSS 变量色阶（ac/hi/deep/text/ac2 + rgb 字符串），默认色直接返回预设
function accentScale(hex) {
  // 归一色值，非法则用默认色
  const base = normHex(hex) || DEFAULT_ACCENT;
  // 默认色直接返回预设色阶（避免浮点误差偏色）
  if (base === DEFAULT_ACCENT) {
    // 默认色色阶对象
    return {
      // 主色
      ac: "#6366f1",
      // 高亮色
      hi: "#818cf8",
      // 深色
      deep: "#4f46e5",
      // 浅字色
      text: "#c7d2fe",
      // 辅助色 2（装饰用）
      ac2: "#06b6d4",
      // 主色 rgb 分量串
      rgb: "99, 102, 241",
      // 辅助色 rgb 分量串
      rgb2: "6, 182, 212"
    // 默认色阶对象结束
    };
  // 默认色分支结束
  }
  // 取 HSL 分量
  const [h, s, l] = rgbToHsl(...hexToRgb(base));
  // 分量夹取工具（限制上下界）
  const cl = (v, lo, hi2) => Math.max(lo, Math.min(hi2, v));
  // 辅助色 2 的色相偏转 308°
  const h2 = (h + 308) % 360;
  // 派生色阶对象
  return {
    // 主色即基础色
    ac: base,
    // 高亮色：明度 +8，夹在 60~92
    hi: hslToHex(h, s, cl(l + 8, 60, 92)),
    // 深色：饱和度 -4、明度 -12，并限制下界
    deep: hslToHex(h, cl(s - 4, 30, 100), cl(l - 12, 28, 60)),
    // 浅字色：明度 +21，夹在 70~90
    text: hslToHex(h, s, cl(l + 21, 70, 90)),
    // 辅助色 2：按偏转色相生成
    ac2: hslToHex(h2, s, cl(l, 35, 70)),
    // 主色 rgb 串
    rgb: hexToRgb(base).join(", "),
    // 辅助色 2 rgb 串
    rgb2: hexToRgb(hslToHex(h2, s, cl(l, 35, 70))).join(", ")
  // 派生色阶对象结束
  };
// accentScale 函数体结束
}
// 读取当前强调色（storage 无值返回 DEFAULT_ACCENT）
function getAccent() {
  // 归一存储值，非法回退默认色
  return normHex(readRaw(ACCENT_KEY, DEFAULT_ACCENT)) || DEFAULT_ACCENT;
// getAccent 函数体结束
}
// 应用强调色到 document.documentElement CSS 变量（--ac/--ac-hi/--ac-deep/...）
function applyAccent(hex) {
  // 非浏览器环境可能没有 document
  try {
    // 派生色阶
    const sc = accentScale(hex);
    // 根元素内联样式
    const st = document.documentElement.style;
    // 主色变量
    st.setProperty("--ac", sc.ac);
    // 高亮变量
    st.setProperty("--ac-hi", sc.hi);
    // 深色变量
    st.setProperty("--ac-deep", sc.deep);
    // 浅字色变量
    st.setProperty("--ac-text", sc.text);
    // 辅助色变量
    st.setProperty("--ac-2", sc.ac2);
    // 主色 rgb 变量
    st.setProperty("--ac-rgb", sc.rgb);
    // 辅助色 2 rgb 变量
    st.setProperty("--ac2-rgb", sc.rgb2);
  // 忽略非浏览器环境的异常
  } catch (e) {
  // catch 函数体结束
  }
// applyAccent 函数体结束
}
// 设置强调色（存储 + 应用），返回实际生效色
function setAccent(hex) {
  // 归一校验
  const n = normHex(hex);
  // 合法才写入
  if (n) {
    // 存储
    writeRaw(ACCENT_KEY, n);
    // 立即应用
    applyAccent(n);
  // 合法分支结束
  }
  // 返回实际生效色
  return getAccent();
// setAccent 函数体结束
}
// 预览强调色（仅应用不存储），用于色板面板悬停预览
function previewAccent(hex) {
  // 直接应用到 CSS 变量
  applyAccent(hex);
// previewAccent 函数体结束
}
// 当前强调色的 rgba() 字符串
function accentRgba(alpha) {
  // 取当前强调色 RGB
  const [r, g, b] = hexToRgb(getAccent());
  // 拼成 rgba（alpha 由调用方给定）
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
// accentRgba 函数体结束
}
// 读取 uni storage 原始值，空/异常返回 fallback
function readRaw(key, fallback) {
  // 读取可能抛错
  try {
    // 同步读取存储值
    const v = uni.getStorageSync(key);
    // 空串与 null 视为未设置
    return v === "" || v == null ? fallback : v;
  // 读取异常分支
  } catch (e) {
    // 异常时回退默认值
    return fallback;
  // catch 函数体结束
  }
// readRaw 函数体结束
}
// 写入 uni storage 原始值（异常静默）
function writeRaw(key, v) {
  // 写入可能抛错
  try {
    // 同步写入
    uni.setStorageSync(key, v);
  // 写入异常分支
  } catch (e) {
  // 忽略写入失败
  }
// writeRaw 函数体结束
}
// 读取主题（仅 dark），非法值回退 dark
function getSkin() {
  // 取存储值，缺省 dark
  const v = readRaw(SKIN_KEY, "dark");
  // 仅接受合法档位，否则 dark
  return SKIN_OPTS.some((o) => o.key === v) ? v : "dark";
// getSkin 函数体结束
}
// 解析后主题（当前等同 getSkin，保留供未来系统主题扩展）
function resolvedSkin() {
  // 直接复用 getSkin
  return getSkin();
// resolvedSkin 函数体结束
}
// 应用主题到 document.documentElement.dataset.skin
function applySkin() {
  // 非浏览器环境可能没有 document
  try {
    // 按规范固定写 dark
    document.documentElement.dataset.skin = "dark";
  // 异常分支
  } catch (e) {
  // 忽略异常
  }
// applySkin 函数体结束
}
// 监听系统主题变化（预留，当前主题仅 dark）
function watchSystemSkin() {
// watchSystemSkin 函数体结束
}
// 设置主题（当前仅写死 dark），返回生效值
function setSkin(skin) {
  // 落盘固定值
  writeRaw(SKIN_KEY, "dark");
  // 立即应用
  applySkin();
  // 返回生效值
  return getSkin();
// setSkin 函数体结束
}
// 刷新间隔变更监听器集合
const _refreshListeners = /* @__PURE__ */ new Set();
// 旧版刷新间隔键（迁移用）
const LEGACY_REFRESH_KEYS = ["whbis:line-refresh-sec", "whbis:map-refresh-sec"];
// 刷新间隔标准化：仅允许 0/15/20/30 秒，非法回退 15
function normalizeRefreshSec(sec) {
  // 转数字
  const v = Number(sec);
  // 仅接受合法档位，否则 15
  return REFRESH_DEFAULT_OPTS.includes(v) ? v : 15;
// normalizeRefreshSec 函数体结束
}
// 读取刷新间隔：优先新键，其次旧键迁移，最后默认 15 秒
function getRefreshSec() {
  // 先读新键
  const raw = readRaw(REFRESH_KEY, "");
  // 新键有值直接返回
  if (raw !== "" && raw != null)
    // 返回标准化后的值
    return normalizeRefreshSec(raw);
  // 新键为空则尝试从旧键迁移
  for (const key of LEGACY_REFRESH_KEYS) {
    // 读旧键
    const old = readRaw(key, "");
    // 旧键有值则迁移
    if (old !== "" && old != null) {
      // 标准化旧值
      const v = normalizeRefreshSec(old);
      // 写回新键
      writeRaw(REFRESH_KEY, v);
      // 返回迁移结果
      return v;
    // 旧键命中分支结束
    }
  // 旧键循环结束
  }
  // 都没有则默认 15 秒
  return 15;
// getRefreshSec 函数体结束
}
// 设置刷新间隔（同时写新旧键），通知所有监听器，返回生效值
function setRefreshSec(sec) {
  // 标准化入参
  const v = normalizeRefreshSec(sec);
  // 写新键
  writeRaw(REFRESH_KEY, v);
  // 同步写旧键（兼容尚未迁移的读端）
  LEGACY_REFRESH_KEYS.forEach((key) => writeRaw(key, v));
  // 遍历通知监听器
  _refreshListeners.forEach((cb) => {
    // 单个监听器异常不影响其他
    try {
      // 回调新值
      cb(v);
    // 异常分支
    } catch (e) {
    // 忽略异常
    }
  // 监听器循环结束
  });
  // 返回生效值
  return v;
// setRefreshSec 函数体结束
}
// 监听刷新间隔变化，返回取消订阅函数
function onRefreshSecChange(cb) {
  // 非函数直接返回空订阅
  if (typeof cb !== "function")
    // 返回空取消函数
    return () => {
    // 空函数体
    };
  // 登记监听器
  _refreshListeners.add(cb);
  // 返回取消订阅函数
  return () => _refreshListeners.delete(cb);
// onRefreshSecChange 函数体结束
}
// 兼容旧名：默认刷新间隔读取别名
const getRefreshDefault = getRefreshSec;
// 兼容旧名：默认刷新间隔写入别名
const setRefreshDefault = setRefreshSec;
// 复制模式选项
const COPY_MODE_OPTS = [
  // 纯文本
  { key: "text", label: "\u590D\u5236\u4E3A\u7EAF\u6587\u672C", short: "\u6587\u672C", note: "TSV \u8868\u683C\uFF0C\u53EF\u7C98\u8FDB Excel" },
  // Excel 文件
  { key: "excel", label: "\u5BFC\u51FA\u4E3A Excel \u6587\u4EF6", short: "Excel", note: "\u4E0B\u8F7D .xlsx \u6587\u4EF6\uFF0CExcel / WPS \u53EF\u76F4\u63A5\u6253\u5F00" },
  // 图片文件
  { key: "image", label: "\u5BFC\u51FA\u4E3A\u56FE\u7247\u6587\u4EF6", short: "\u56FE\u7247", note: "\u4E0B\u8F7D .png \u56FE\u7247\uFF0C\u5E26\u751F\u6210\u65F6\u95F4\uFF0C\u624B\u673A\u540C\u6837\u53EF\u7528" }
// 复制模式选项结束
];
// 复制模式标准化：仅允许 text/excel/image，非法回退 text
function normalizeCopyMode(v) {
  // normalizeCopyMode 结束
  return COPY_MODE_OPTS.some((o) => o.key === v) ? v : "text";
// normalizeCopyMode 函数体结束
}
// 读取复制模式（默认 text）
function getCopyMode() {
  // getCopyMode 结束
  return normalizeCopyMode(readRaw(COPY_MODE_KEY, "text"));
// getCopyMode 函数体结束
}
// 复制模式变更监听器集合
const _copyListeners = /* @__PURE__ */ new Set();
// 设置复制模式，通知所有监听器，返回生效值
function setCopyMode(key) {
  // 标准化入参
  const v = normalizeCopyMode(key);
  // 落盘
  writeRaw(COPY_MODE_KEY, v);
  // 遍历通知监听器
  _copyListeners.forEach((cb) => {
    // 单个监听器异常不影响其他
    try {
      // 回调新值
      cb(v);
    // 异常分支
    } catch (e) {
    // 忽略异常
    }
  // 监听器循环结束
  });
  // 返回生效值
  return v;
// setCopyMode 函数体结束
}
// 监听复制模式变化，返回取消订阅函数
function onCopyModeChange(cb) {
  // 非函数直接返回空订阅
  if (typeof cb !== "function")
    // 返回空取消函数
    return () => {
    // 空函数体
    };
  // 登记监听器
  _copyListeners.add(cb);
  // 返回取消订阅函数
  return () => _copyListeners.delete(cb);
// onCopyModeChange 函数体结束
}
// 读取用户个人资料（显示名等），异常返回 {}
function readProfile() {
  // 原始存储值
  let v;
  // 读取可能抛错
  try {
    // 同步读取
    v = uni.getStorageSync(PROFILE_KEY);
  // 读取异常分支
  } catch (e) {
    // 异常按空资料处理
    return {};
  // catch 函数体结束
  }
  // 空值处理
  if (!v)
    // 返回空资料
    return {};
  // 字符串形态需要解析
  if (typeof v === "string") {
    // 解析可能抛错
    try {
      // 解析 JSON
      v = JSON.parse(v);
    // 解析失败分支
    } catch (e) {
      // 脏数据按空处理
      return {};
    // 解析 try 函数体结束
    }
  // 字符串分支结束
  }
  // 仅对象有效，其余归一为空对象
  return v && typeof v === "object" ? v : {};
// readProfile 函数体结束
}
// 获取账号显示名（未设置返回空字符串）
function getDisplayName(account) {
  // 按标准化账号取记录
  const row = readProfile()[normAccount(account)];
  // 返回显示名（无则空串）
  return row && row.name || "";
// getDisplayName 函数体结束
}
// 设置账号显示名（≤16 字符，空值删除 name 字段），返回实际生效名
function setDisplayName(account, name) {
  // 去空格并截断 16 字
  const n = String(name == null ? "" : name).trim().slice(0, 16);
  // 标准化账号作为键
  const k = normAccount(account);
  // 空账号直接返回
  if (!k)
    // 返回空串
    return "";
  // 读取现有资料
  const p = readProfile();
  // 有名字则写入
  if (n)
    // 合并该账号原有字段
    p[k] = { ...p[k] || {}, name: n };
  // 名字为空则删除字段
  else if (p[k]) {
    // 删除 name 字段
    delete p[k].name;
    // 该账号已无其他字段
    if (!Object.keys(p[k]).length)
      // 整条记录一并删除
      delete p[k];
  // 删除分支结束
  }
  // 落盘
  writeRaw(PROFILE_KEY, p);
  // 返回生效名
  return n;
// setDisplayName 函数体结束
}
// storage 键：UI 字体 key
const FONT_KEY = "whbis:ui-font";
// 默认字体档位（系统默认）
const DEFAULT_FONT = "system";
// 基础字体栈：所有字体档位最终都回退到这里
const BASE_FONT_STACK = "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'HarmonyOS Sans SC', 'Source Han Sans CN', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
// @fontsource CDN 基址（无版本路径）
const FS5 = "https://cdn.jsdelivr.net/npm/@fontsource/";
// 霞鹜文楷完整版 CDN 基址
const LGW = "https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/";
// 霞鹜文楷精简版 CDN 基址
const LGW_LITE = "https://cdn.jsdelivr.net/npm/lxgw-wenkai-lite-webfont@1.6.0/";
// 霞鹜文楷屏显版 CDN 基址
const LGW_SCREEN = "https://cdn.jsdelivr.net/npm/lxgw-wenkai-screen-webfont@1.6.0/";
// MiSans 字体 CDN 基址
const MISANS = "https://cdn.jsdelivr.net/npm/misans@5.0.0/lib/Normal/";
// HarmonyOS Sans 字体 CDN 基址
const HARMONY = "https://cdn.jsdelivr.net/npm/harmonyos-sans-sc-webfont-splitted@1.1.0/dist/";
// 通用 jsDelivr CDN 基址
const CNFS = "https://cdn.jsdelivr.net/npm/";
// UI 字体档位表（系统默认 + 中文开源字体 + 英文开源字体）
const FONT_OPTS = [
  // 字体档位：系统默认（跟随系统 · 零加载）
  { key: "system", label: "\u7CFB\u7EDF\u9ED8\u8BA4", note: "\u8DDF\u968F\u7CFB\u7EDF \xB7 \u96F6\u52A0\u8F7D", family: "", css: [] },
  // 字体档位条目
  {
    // 字体 key
    key: "wenkai",
    // 展示名
    label: "\u971E\u9E5C\u6587\u6977",
    // 说明文案
    note: "\u6977\u4F53 \xB7 \u6E29\u6DA6\u6613\u8BFB",
    // font-family 名（空串表示纯系统字体）
    family: "'LXGW WenKai'",
    // 需注入的 CSS 地址列表
    css: [LGW + "lxgwwenkai-regular.css", LGW + "lxgwwenkai-bold.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "wenkai-screen",
    // 展示名
    label: "\u971E\u9E5C\u6587\u6977\xB7\u5C4F\u663E",
    // 说明文案
    note: "\u52A0\u7C97\u4F18\u5316 \xB7 \u66F4\u9002\u5408\u5C4F\u5E55",
    // font-family 名（空串表示纯系统字体）
    family: "'LXGW WenKai Screen'",
    // 需注入的 CSS 地址列表
    css: [LGW_SCREEN + "lxgwwenkaiscreen.css", LGW_SCREEN + "lxgwwenkaiscreenr.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "wenkai-lite",
    // 展示名
    label: "\u971E\u9E5C\u6587\u6977\xB7\u7CBE\u7B80",
    // 说明文案
    note: "\u8F7B\u91CF\u7248 \xB7 \u52A0\u8F7D\u66F4\u5FEB",
    // font-family 名（空串表示纯系统字体）
    family: "'LXGW WenKai Lite'",
    // 需注入的 CSS 地址列表
    css: [LGW_LITE + "lxgwwenkailite-regular.css", LGW_LITE + "lxgwwenkailite-bold.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "noto-sans",
    // 展示名
    label: "\u601D\u6E90\u9ED1\u4F53",
    // 说明文案
    note: "\u73B0\u4EE3\u9ED1\u4F53 \xB7 \u7AEF\u6B63",
    // font-family 名（空串表示纯系统字体）
    family: "'Noto Sans SC'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "noto-sans-sc@5.1.0/400.css", FS5 + "noto-sans-sc@5.1.0/500.css", FS5 + "noto-sans-sc@5.1.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "noto-serif",
    // 展示名
    label: "\u601D\u6E90\u5B8B\u4F53",
    // 说明文案
    note: "\u886C\u7EBF\u5B8B\u4F53 \xB7 \u6587\u827A",
    // font-family 名（空串表示纯系统字体）
    family: "'Noto Serif SC'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "noto-serif-sc@5.1.0/400.css", FS5 + "noto-serif-sc@5.1.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "misans",
    // 展示名
    label: "MiSans \u5C0F\u7C73",
    // 说明文案
    note: "\u73B0\u4EE3\u9ED1\u4F53 \xB7 \u5927\u6C14",
    // font-family 名（空串表示纯系统字体）
    family: "'MiSans'",
    // 需注入的 CSS 地址列表
    css: [MISANS + "MiSans-Regular.min.css", MISANS + "MiSans-Medium.min.css", MISANS + "MiSans-Bold.min.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "harmony",
    // 展示名
    label: "\u9E3F\u8499\u9ED1\u4F53",
    // 说明文案
    note: "HarmonyOS \xB7 \u79D1\u6280\u611F",
    // font-family 名（空串表示纯系统字体）
    family: "'HarmonyOS Sans SC'",
    // 需注入的 CSS 地址列表
    css: [HARMONY + "Regular.css", HARMONY + "Medium.css", HARMONY + "Bold.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "neo-xihei",
    // 展示名
    label: "\u971E\u9E5C\u65B0\u6670\u9ED1",
    // 说明文案
    note: "\u5C4F\u5E55\u9ED1\u4F53 \xB7 \u6E05\u6670\u5927\u6C14",
    // font-family 名（空串表示纯系统字体）
    family: "'LXGW Neo XiHei'",
    // 需注入的 CSS 地址列表
    css: [CNFS + "cn-fontsource-lxgw-neo-xi-hei-regular@1.0.1/font.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "xiaowei",
    // 展示名
    label: "\u7AD9\u9177\u5C0F\u8587\u4F53",
    // 说明文案
    note: "\u590D\u53E4\u5B8B\u4F53 \xB7 \u79C0\u6C14",
    // font-family 名（空串表示纯系统字体）
    family: "'ZCOOL XiaoWei'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "zcool-xiaowei@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "qingke",
    // 展示名
    label: "\u7AD9\u9177\u5E86\u79D1\u9EC4\u6CB9\u4F53",
    // 说明文案
    note: "\u5706\u6DA6\u7C97\u4F53 \xB7 \u6807\u9898\u611F",
    // font-family 名（空串表示纯系统字体）
    family: "'ZCOOL QingKe HuangYou'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "zcool-qingke-huangyou@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "kuaile",
    // 展示名
    label: "\u7AD9\u9177\u5FEB\u4E50\u4F53",
    // 说明文案
    note: "\u5706\u6DA6\u624B\u5199 \xB7 \u6D3B\u6CFC",
    // font-family 名（空串表示纯系统字体）
    family: "'ZCOOL KuaiLe'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "zcool-kuaile@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "mashan",
    // 展示名
    label: "\u9A6C\u5584\u653F\u6977\u4E66",
    // 说明文案
    note: "\u6BDB\u7B14\u6977\u4E66 \xB7 \u98D8\u9038",
    // font-family 名（空串表示纯系统字体）
    family: "'Ma Shan Zheng'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "ma-shan-zheng@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "longcang",
    // 展示名
    label: "\u9F99\u85CF\u4F53",
    // 说明文案
    note: "\u884C\u4E66\u624B\u5199 \xB7 \u6D12\u8131",
    // font-family 名（空串表示纯系统字体）
    family: "'Long Cang'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "long-cang@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "zhimang",
    // 展示名
    label: "\u5FD7\u83BD\u884C\u4E66",
    // 说明文案
    note: "\u884C\u8349 \xB7 \u6D12\u8131\u5954\u653E",
    // font-family 名（空串表示纯系统字体）
    family: "'Zhi Mang Xing'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "zhi-mang-xing@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "liujian",
    // 展示名
    label: "\u67F3\u5EFA\u6BDB\u8349",
    // 说明文案
    note: "\u8349\u4E66 \xB7 \u5199\u610F",
    // font-family 名（空串表示纯系统字体）
    family: "'Liu Jian Mao Cao'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "liu-jian-mao-cao@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "smiley",
    // 展示名
    label: "\u5F97\u610F\u9ED1",
    // 说明文案
    note: "\u6F6E\u6D41\u6807\u9898 \xB7 \u52A8\u611F",
    // font-family 名（空串表示纯系统字体）
    family: "'Smiley Sans Oblique'",
    // 需注入的 CSS 地址列表
    css: [CNFS + "cn-fontsource-smiley-sans-oblique-regular@1.0.1/font.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "dingtalk",
    // 展示名
    label: "\u9489\u9489\u8FDB\u6B65\u4F53",
    // 说明文案
    note: "\u6807\u9898\u611F \xB7 \u73B0\u4EE3",
    // font-family 名（空串表示纯系统字体）
    family: "'DingTalk JinBuTi'",
    // 需注入的 CSS 地址列表
    css: [CNFS + "cn-fontsource-ding-talk-jin-bu-ti-regular@1.0.3/font.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "noto-sans-hinted",
    // 展示名
    label: "\u601D\u6E90\u67D4\u9ED1",
    // 说明文案
    note: "\u67D4\u6DA6\u9ED1\u4F53 \xB7 \u8212\u9002\u6613\u8BFB",
    // font-family 名（空串表示纯系统字体）
    family: "'Noto Sans SC Hinted'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "noto-sans-sc-hinted@5.2.0/400.css", FS5 + "noto-sans-sc-hinted@5.2.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "lobster-two",
    // 展示名
    label: "\u6D1B\u65AF\u7279\u4F53",
    // 说明文案
    note: "\u590D\u53E4\u624B\u5199\u6807\u9898 \xB7 \u9192\u76EE",
    // font-family 名（空串表示纯系统字体）
    family: "'Lobster Two'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "lobster-two@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 新增 11 档：现代宋体、行书、标题体 + 英文手写/装饰体
  // 字体档位条目
  {
    // 字体 key
    key: "noto-serif-lacuna",
    // 展示名
    label: "\u601D\u6E90\u4EFF\u5B8B",
    // 说明文案
    note: "\u5178\u96C5\u5B8B\u4F53 \xB7 \u5370\u5237\u54C1\u8D28\u611F",
    // font-family 名（空串表示纯系统字体）
    family: "'Noto Serif SC'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "noto-serif-sc@5.1.0/400.css", FS5 + "noto-serif-sc@5.1.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "zcool-jingnv",
    // 展示名
    label: "\u7AD9\u9177\u9759\u5973\u4F53",
    // 说明文案
    note: "\u79C0\u6C14\u624B\u5199 \xB7 \u8F7B\u76C8",
    // font-family 名（空串表示纯系统字体）
    family: "'ZCOOL JingNiTi'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "zcool-jing-ni-ti@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "zcool-wenyi",
    // 展示名
    label: "\u7AD9\u9177\u6587\u827A\u4F53",
    // 说明文案
    note: "\u6E05\u65B0\u624B\u5199 \xB7 \u6587\u827A\u8303",
    // font-family 名（空串表示纯系统字体）
    family: "'ZCOOL WenYiTi'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "zcool-wen-yi-ti@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "zcool-gaoduanhei",
    // 展示名
    label: "\u7AD9\u9177\u9AD8\u7AEF\u9ED1",
    // 说明文案
    note: "\u7C97\u72B7\u6807\u9898 \xB7 \u529B\u91CF\u611F",
    // font-family 名（空串表示纯系统字体）
    family: "'ZCOOL GaoDuanHei'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "zcool-gao-duan-hei@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "zcool-wenyihei",
    // 展示名
    label: "\u7AD9\u9177\u6587\u827A\u9ED1",
    // 说明文案
    note: "\u5706\u6DA6\u9ED1\u4F53 \xB7 \u4EB2\u5207",
    // font-family 名（空串表示纯系统字体）
    family: "'ZCOOL WenYiHei'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "zcool-wen-yi-hei@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "chen-changqing",
    // 展示名
    label: "\u9648\u7545\u60C5\u4F53",
    // 说明文案
    note: "\u624B\u5199\u884C\u6977 \xB7 \u98D8\u9038",
    // font-family 名（空串表示纯系统字体）
    family: "'Chen Chang Qing Ti'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "chen-chang-qing-ti@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "caomengyingti",
    // 展示名
    label: "\u8349\u840C\u8424\u4F53",
    // 说明文案
    note: "\u53EF\u7231\u624B\u5199 \xB7 \u4FCF\u76AE",
    // font-family 名（空串表示纯系统字体）
    family: "'Caomeng Yingti'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "caomeng-ying-ti@1.0.0/font.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "amatic",
    // 展示名
    label: "Amatic SC",
    // 说明文案
    note: "\u7EC6\u7626\u624B\u5199\u82F1\u6587 \xB7 \u6807\u9898",
    // font-family 名（空串表示纯系统字体）
    family: "'Amatic SC'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "amatic-sc@5.3.0/400.css", FS5 + "amatic-sc@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "caveat",
    // 展示名
    label: "Caveat",
    // 说明文案
    note: "\u7F8E\u5F0F\u624B\u5199\u82F1\u6587 \xB7 \u81EA\u7136",
    // font-family 名（空串表示纯系统字体）
    family: "'Caveat'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "caveat@5.3.0/400.css", FS5 + "caveat@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "pacifico",
    // 展示名
    label: "Pacifico",
    // 说明文案
    note: "\u6D41\u7545\u82F1\u6587\u624B\u5199 \xB7 \u7ECF\u5178",
    // font-family 名（空串表示纯系统字体）
    family: "'Pacifico'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "pacifico@4.0.0/400.css"]
  // 该字体档位结束
  },
  // 续增 10 档：圆体 / 英文无衬线 / 等宽 / 英文草书 / 中文圆润
  // 字体档位条目
  {
    // 字体 key
    key: "zcool-round",
    // 展示名
    label: "\u7AD9\u9177\u5FEB\u4E50\u9ED1",
    // 说明文案
    note: "\u5706\u6DA6\u53EF\u7231 \xB7 \u4EB2\u5207\u6807\u9898",
    // font-family 名（空串表示纯系统字体）
    family: "'ZCOOL KuaiLe Hei'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "zcool-kuaile-hei@1.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "noto-sans-rounded",
    // 展示名
    label: "\u601D\u6E90\u5706\u4F53",
    // 说明文案
    note: "\u67D4\u548C\u5706\u4F53 \xB7 \u53CB\u597D",
    // font-family 名（空串表示纯系统字体）
    family: "'Noto Sans SC Rounded'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "noto-sans-sc-rounded@1.0.0/400.css", FS5 + "noto-sans-sc-rounded@1.0.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "fira-code",
    // 展示名
    label: "Fira Code",
    // 说明文案
    note: "\u7B49\u5BBD\u7F16\u7A0B \xB7 \u8FDE\u5B57\u53CB\u597D",
    // font-family 名（空串表示纯系统字体）
    family: "'Fira Code'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "fira-code@7.3.0/400.css", FS5 + "fira-code@7.3.0/500.css", FS5 + "fira-code@7.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "doto-mono",
    // 展示名
    label: "Doto Mono",
    // 说明文案
    note: "\u51E0\u4F55\u7B49\u5BBD \xB7 \u79D1\u6280\u611F",
    // font-family 名（空串表示纯系统字体）
    family: "'Doto Mono'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "doto-mono@1.0.0/400.css", FS5 + "doto-mono@1.0.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "roboto-slab",
    // 展示名
    label: "Roboto Slab",
    // 说明文案
    note: "\u7A33\u91CD\u886C\u7EBF\u82F1\u6587 \xB7 \u6807\u9898",
    // font-family 名（空串表示纯系统字体）
    family: "'Roboto Slab'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "roboto-slab@5.3.0/400.css", FS5 + "roboto-slab@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "playfair",
    // 展示名
    label: "Playfair Display",
    // 说明文案
    note: "\u65F6\u5C1A\u886C\u7EBF\u82F1\u6587 \xB7 \u4F18\u96C5",
    // font-family 名（空串表示纯系统字体）
    family: "'Playfair Display'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "playfair-display@5.3.0/400.css", FS5 + "playfair-display@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "lobster",
    // 展示名
    label: "Lobster",
    // 说明文案
    note: "\u7F8E\u5F0F\u590D\u53E4\u82F1\u6587 \xB7 \u9192\u76EE",
    // font-family 名（空串表示纯系统字体）
    family: "'Lobster'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "lobster@4.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "great-vibes",
    // 展示名
    label: "Great Vibes",
    // 说明文案
    note: "\u534E\u4E3D\u82F1\u6587\u82B1\u4F53 \xB7 \u6D6A\u6F2B",
    // font-family 名（空串表示纯系统字体）
    family: "'Great Vibes'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "great-vibes@4.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "ma-shan-zheng-cursive",
    // 展示名
    label: "\u9A6C\u5584\u653F\u884C\u6977",
    // 说明文案
    note: "\u6BDB\u7B14\u884C\u6977 \xB7 \u98D8\u9038\u7075\u52A8",
    // font-family 名（空串表示纯系统字体）
    family: "'Ma Shan Zheng'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "ma-shan-zheng@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "noto-serif-cafeteria",
    // 展示名
    label: "\u601D\u6E90\u5B8B\u4F53\xB7\u9910\u5DFE",
    // 说明文案
    note: "\u5178\u96C5\u5B8B\u4F53 \xB7 \u6587\u827A\u6742\u5FD7\u98CE",
    // font-family 名（空串表示纯系统字体）
    family: "'Noto Serif JP'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "noto-serif-jp@5.1.0/400.css", FS5 + "noto-serif-jp@5.1.0/700.css"]
  // 该字体档位结束
  },
  // 续增 12 档：几何无衬线 / 现代衬线 / 英文手写艺术 / 装饰粗体 / 斜体衬线
  // 字体档位条目
  {
    // 字体 key
    key: "rubik",
    // 展示名
    label: "Rubik",
    // 说明文案
    note: "\u51E0\u4F55\u65E0\u886C\u7EBF\u82F1\u6587 \xB7 \u73B0\u4EE3\u6E05\u723D",
    // font-family 名（空串表示纯系统字体）
    family: "'Rubik'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "rubik@5.3.0/400.css", FS5 + "rubik@5.3.0/500.css", FS5 + "rubik@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "merriweather",
    // 展示名
    label: "Merriweather",
    // 说明文案
    note: "\u539A\u91CD\u886C\u7EBF\u82F1\u6587 \xB7 \u957F\u6587\u8212\u9002",
    // font-family 名（空串表示纯系统字体）
    family: "'Merriweather'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "merriweather@4.0.0/400.css", FS5 + "merriweather@4.0.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "montserrat",
    // 展示名
    label: "Montserrat",
    // 说明文案
    note: "\u90FD\u5E02\u65E0\u886C\u7EBF\u82F1\u6587 \xB7 \u767E\u642D",
    // font-family 名（空串表示纯系统字体）
    family: "'Montserrat'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "montserrat@5.3.0/400.css", FS5 + "montserrat@5.3.0/500.css", FS5 + "montserrat@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "lato",
    // 展示名
    label: "Lato",
    // 说明文案
    note: "\u7A33\u91CD\u65E0\u886C\u7EBF\u82F1\u6587 \xB7 \u4E13\u4E1A\u611F",
    // font-family 名（空串表示纯系统字体）
    family: "'Lato'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "lato@3.0.0/400.css", FS5 + "lato@3.0.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "bebas-neue",
    // 展示名
    label: "Bebas Neue",
    // 说明文案
    note: "\u8D85\u7C97\u4F53\u5927\u5199\u82F1\u6587 \xB7 \u6D77\u62A5\u611F",
    // font-family 名（空串表示纯系统字体）
    family: "'Bebas Neue'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "bebas-neue@1.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "raleway",
    // 展示名
    label: "Raleway",
    // 说明文案
    note: "\u4F18\u96C5\u7EA4\u7EC6\u82F1\u6587 \xB7 \u65F6\u5C1A",
    // font-family 名（空串表示纯系统字体）
    family: "'Raleway'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "raleway@5.3.0/300.css", FS5 + "raleway@5.3.0/400.css", FS5 + "raleway@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "oswald",
    // 展示名
    label: "Oswald",
    // 说明文案
    note: "\u538B\u7F29\u65E0\u886C\u7EBF\u82F1\u6587 \xB7 \u65B0\u95FB\u6807\u9898",
    // font-family 名（空串表示纯系统字体）
    family: "'Oswald'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "oswald@5.3.0/400.css", FS5 + "oswald@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "dancing-script",
    // 展示名
    label: "Dancing Script",
    // 说明文案
    note: "\u6D41\u7545\u82F1\u6587\u8349\u4E66 \xB7 \u6D6A\u6F2B",
    // font-family 名（空串表示纯系统字体）
    family: "'Dancing Script'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "dancing-script@4.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "indie-flower",
    // 展示名
    label: "Indie Flower",
    // 说明文案
    note: "\u968F\u6027\u82F1\u6587\u624B\u5199 \xB7 \u8F7B\u677E",
    // font-family 名（空串表示纯系统字体）
    family: "'Indie Flower'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "indie-flower@1.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "permanent-marker",
    // 展示名
    label: "Permanent Marker",
    // 说明文案
    note: "\u9A6C\u514B\u7B14\u82F1\u6587 \xB7 \u6D82\u9E26\u611F",
    // font-family 名（空串表示纯系统字体）
    family: "'Permanent Marker'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "permanent-marker@1.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "special-elite",
    // 展示名
    label: "Special Elite",
    // 说明文案
    note: "\u590D\u53E4\u6253\u5B57\u673A\u82F1\u6587 \xB7 \u6000\u65E7",
    // font-family 名（空串表示纯系统字体）
    family: "'Special Elite'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "special-elite@1.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "pt-sans",
    // 展示名
    label: "PT Sans",
    // 说明文案
    note: "\u4FC4\u5F0F\u65E0\u886C\u7EBF\u82F1\u6587 \xB7 \u7AEF\u5E84",
    // font-family 名（空串表示纯系统字体）
    family: "'PT Sans'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "pt-sans@8.400/css.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "pt-serif",
    // 展示名
    label: "PT Serif",
    // 说明文案
    note: "\u4FC4\u5F0F\u886C\u7EBF\u82F1\u6587 \xB7 \u7ECF\u5178",
    // font-family 名（空串表示纯系统字体）
    family: "'PT Serif'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "pt-serif@8.400/css.css"]
  // 该字体档位结束
  },
  // ── 饱满圆融新增 22 档 ──────────────────────────
  // 字体档位条目
  {
    // 字体 key
    key: "nunito",
    // 展示名
    label: "Nunito",
    // 说明文案
    note: "\u51E0\u4F55\u5706\u4F53 \xB7 \u67D4\u548C\u9971\u6EE1",
    // font-family 名（空串表示纯系统字体）
    family: "'Nunito'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "nunito@5.3.0/400.css", FS5 + "nunito@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "nunito-sans",
    // 展示名
    label: "Nunito Sans",
    // 说明文案
    note: "\u5706\u6DA6\u65E0\u886C\u7EBF \xB7 \u73B0\u4EE3\u6E05\u723D",
    // font-family 名（空串表示纯系统字体）
    family: "'Nunito Sans'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "nunito-sans@5.3.0/400.css", FS5 + "nunito-sans@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "quicksand",
    // 展示名
    label: "Quicksand",
    // 说明文案
    note: "\u5706\u6DA6\u65E0\u886C\u7EBF \xB7 \u67D4\u548C\u53CB\u597D",
    // font-family 名（空串表示纯系统字体）
    family: "'Quicksand'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "quicksand@5.3.0/400.css", FS5 + "quicksand@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "varela-round",
    // 展示名
    label: "Varela Round",
    // 说明文案
    note: "\u6781\u7B80\u5706\u4F53 \xB7 \u5E72\u51C0\u5229\u843D",
    // font-family 名（空串表示纯系统字体）
    family: "'Varela Round'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "varela-round@4.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "comfortaa",
    // 展示名
    label: "Comfortaa",
    // 说明文案
    note: "\u51E0\u4F55\u5706\u4F53 \xB7 \u6E29\u6696\u8212\u9002",
    // font-family 名（空串表示纯系统字体）
    family: "'Comfortaa'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "comfortaa@5.3.0/400.css", FS5 + "comfortaa@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "baloo-2",
    // 展示名
    label: "Baloo 2",
    // 说明文案
    note: "\u5706\u6DA6\u7C97\u4F53 \xB7 \u6807\u9898\u611F\u5F3A",
    // font-family 名（空串表示纯系统字体）
    family: "'Baloo 2'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "baloo-2@5.3.0/400.css", FS5 + "baloo-2@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "fredoka-one",
    // 展示名
    label: "Fredoka One",
    // 说明文案
    note: "\u5706\u6DA6\u7C97\u4F53 \xB7 \u6D3B\u6CFC\u9192\u76EE",
    // font-family 名（空串表示纯系统字体）
    family: "'Fredoka One'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "fredoka-one@5.3.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "bubblegum-sans",
    // 展示名
    label: "Bubblegum Sans",
    // 说明文案
    note: "\u5706\u6DA6\u8F6F\u4F53 \xB7 \u4EB2\u5207\u53EF\u7231",
    // font-family 名（空串表示纯系统字体）
    family: "'Bubblegum Sans'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "bubblegum-sans@4.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "chewy",
    // 展示名
    label: "Chewy",
    // 说明文案
    note: "\u539A\u5B9E\u5706\u4F53 \xB7 \u9971\u6EE1\u6709\u529B",
    // font-family 名（空串表示纯系统字体）
    family: "'Chewy'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "chewy@4.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "chakra-petch",
    // 展示名
    label: "Chakra Petch",
    // 说明文案
    note: "\u51E0\u4F55\u5706\u89D2 \xB7 \u79D1\u6280\u611F",
    // font-family 名（空串表示纯系统字体）
    family: "'Chakra Petch'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "chakra-petch@5.3.0/400.css", FS5 + "chakra-petch@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "hind",
    // 展示名
    label: "Hind",
    // 说明文案
    note: "\u5706\u6DA6\u65E0\u886C\u7EBF \xB7 \u73B0\u4EE3\u5E73\u8861",
    // font-family 名（空串表示纯系统字体）
    family: "'Hind'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "hind@5.3.0/400.css", FS5 + "hind@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "mada",
    // 展示名
    label: "Mada",
    // 说明文案
    note: "\u51E0\u4F55\u5706\u4F53 \xB7 \u7B80\u6D01\u6709\u529B",
    // font-family 名（空串表示纯系统字体）
    family: "'Mada'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "mada@5.3.0/400.css", FS5 + "mada@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "tajawal",
    // 展示名
    label: "Tajawal",
    // 说明文案
    note: "\u51E0\u4F55\u5706\u4F53 \xB7 \u4F18\u96C5\u7AEF\u5E84",
    // font-family 名（空串表示纯系统字体）
    family: "'Tajawal'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "tajawal@5.3.0/400.css", FS5 + "tajawal@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "almarai",
    // 展示名
    label: "Almarai",
    // 说明文案
    note: "\u5706\u6DA6\u65E0\u886C\u7EBF \xB7 \u6E29\u548C\u8212\u9002",
    // font-family 名（空串表示纯系统字体）
    family: "'Almarai'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "almarai@5.3.0/400.css", FS5 + "almarai@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "boogaloo",
    // 展示名
    label: "Boogaloo",
    // 说明文案
    note: "\u5706\u6DA6\u624B\u5199 \xB7 \u8F7B\u677E\u6709\u8DA3",
    // font-family 名（空串表示纯系统字体）
    family: "'Boogaloo'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "boogaloo@5.3.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "bungee",
    // 展示名
    label: "Bungee",
    // 说明文案
    note: "\u5706\u6DA6\u7C97\u4F53 \xB7 \u539A\u91CD\u6709\u529B",
    // font-family 名（空串表示纯系统字体）
    family: "'Bungee'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "bungee@5.3.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "passion-one",
    // 展示名
    label: "Passion One",
    // 说明文案
    note: "\u5706\u6DA6\u7C97\u4F53 \xB7 \u9192\u76EE\u6709\u529B",
    // font-family 名（空串表示纯系统字体）
    family: "'Passion One'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "passion-one@5.3.0/400.css", FS5 + "passion-one@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "cabin-sketch",
    // 展示名
    label: "Cabin Sketch",
    // 说明文案
    note: "\u5706\u6DA6\u8349\u56FE \xB7 \u6709\u4E2A\u6027",
    // font-family 名（空串表示纯系统字体）
    family: "'Cabin Sketch'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "cabin-sketch@5.3.0/400.css", FS5 + "cabin-sketch@5.3.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "patrick-hand",
    // 展示名
    label: "Patrick Hand",
    // 说明文案
    note: "\u5706\u6DA6\u624B\u5199 \xB7 \u67D4\u548C\u6613\u8BFB",
    // font-family 名（空串表示纯系统字体）
    family: "'Patrick Hand'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "patrick-hand@5.3.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "jua",
    // 展示名
    label: "Jua",
    // 说明文案
    note: "\u97E9\u6587\u5706\u4F53 \xB7 \u9971\u6EE1\u67D4\u548C",
    // font-family 名（空串表示纯系统字体）
    family: "'Jua'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "jua@4.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "single-day",
    // 展示名
    label: "Single Day",
    // 说明文案
    note: "\u97E9\u6587\u5706\u4F53 \xB7 \u7B80\u6D01\u9971\u6EE1",
    // font-family 名（空串表示纯系统字体）
    family: "'Single Day'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "single-day@5.3.1/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "do-hyeon",
    // 展示名
    label: "Do Hyeon",
    // 说明文案
    note: "\u97E9\u6587\u5706\u4F53 \xB7 \u73B0\u4EE3\u6709\u529B",
    // font-family 名（空串表示纯系统字体）
    family: "'Do Hyeon'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "do-hyeon@4.0.0/400.css"]
  // 该字体档位结束
  },
  // ── 圆体扩充（2026-11-24）──
  // 中文圆体：cn-fontsource 分片的免费商用圆体，字形圆润、适合屏幕正文与标题
  // 字体档位条目
  {
    // 字体 key
    key: "cn-round-youshe",
    // 展示名
    label: "\u4F18\u8BBE\u5706\u4F53",
    // 说明文案
    note: "\u4E2D\u6587\u5706\u4F53 \xB7 \u73B0\u4EE3\u5706\u6DA6",
    // font-family 名（空串表示纯系统字体）
    family: "'Youshe Round'",
    // 需注入的 CSS 地址列表
    css: [CNFS + "cn-fontsource-youshe-round-tianti@1.0.1/font.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "cn-round-alimama",
    // 展示名
    label: "\u963F\u91CC\u5988\u5988\u65B9\u5706",
    // 说明文案
    note: "\u4E2D\u6587\u5706\u4F53 \xB7 \u51E0\u4F55\u65B9\u6B63",
    // font-family 名（空串表示纯系统字体）
    family: "'Alimama FangYuanTi VF'",
    // 需注入的 CSS 地址列表
    css: [CNFS + "cn-fontsource-alimama-fangyuan-ti-vf@1.0.1/font.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "cn-round-hanzi",
    // 展示名
    label: "\u6C49\u5B57\u5706\u4F53",
    // 说明文案
    note: "\u4E2D\u6587\u5706\u4F53 \xB7 \u6E29\u6DA6\u9971\u6EE1",
    // font-family 名（空串表示纯系统字体）
    family: "'Hanzi Round SC'",
    // 需注入的 CSS 地址列表
    css: [CNFS + "cn-fontsource-hanzi-round-sc@1.0.1/font.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "cn-round-zcool",
    // 展示名
    label: "\u7AD9\u9177\u5706\u4F53",
    // 说明文案
    note: "\u4E2D\u6587\u5706\u4F53 \xB7 \u5706\u6DA6\u6D3B\u6CFC",
    // font-family 名（空串表示纯系统字体）
    family: "'ZCOOL KuaiLe'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "zcool-kuaile@5.1.0/400.css"]
  // 该字体档位结束
  },
  // 英文圆体：fontsource 几何/柔和圆体，补足多语言混排场景
  // 字体档位条目
  {
    // 字体 key
    key: "en-round-quicksand",
    // 展示名
    label: "Quicksand",
    // 说明文案
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u8F7B\u76C8\u51E0\u4F55",
    // font-family 名（空串表示纯系统字体）
    family: "'Quicksand'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "quicksand@5.2.0/400.css", FS5 + "quicksand@5.2.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "en-round-nunito-sans",
    // 展示名
    label: "Nunito Sans",
    // 说明文案
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u6613\u8BFB\u6B63\u6587",
    // font-family 名（空串表示纯系统字体）
    family: "'Nunito Sans'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "nunito-sans@5.1.0/400.css", FS5 + "nunito-sans@5.1.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "en-round-muli",
    // 展示名
    label: "Muli",
    // 说明文案
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u7B80\u6D01\u5706\u6DA6",
    // font-family 名（空串表示纯系统字体）
    family: "'Muli'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "muli@4.0.0/400.css", FS5 + "muli@4.0.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "en-round-sniglet",
    // 展示名
    label: "Sniglet",
    // 说明文案
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u5706\u6DA6\u53EF\u7231",
    // font-family 名（空串表示纯系统字体）
    family: "'Sniglet'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "sniglet@4.0.0/400.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "en-round-baloo",
    // 展示名
    label: "Baloo 2",
    // 说明文案
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u9971\u6EE1\u53CB\u597D",
    // font-family 名（空串表示纯系统字体）
    family: "'Baloo 2'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "baloo-2@5.1.0/400.css", FS5 + "baloo-2@5.1.0/700.css"]
  // 该字体档位结束
  },
  // 字体档位条目
  {
    // 字体 key
    key: "en-round-hind",
    // 展示名
    label: "Hind",
    // 说明文案
    note: "\u82F1\u6587\u5706\u4F53 \xB7 \u67D4\u548C\u73B0\u4EE3",
    // font-family 名（空串表示纯系统字体）
    family: "'Hind'",
    // 需注入的 CSS 地址列表
    css: [FS5 + "hind@5.1.0/400.css", FS5 + "hind@5.1.0/700.css"]
  // 该字体档位结束
  },
  // ── 字体扩充（2026-11-27）：英文几何 / 衬线 / 等宽 / 展示 + 中文标题体 ──
  // 英文无衬线（几何 / 人文）
  // 字体档位：Outfit（几何无衬线 · 现代清爽）
  { key: "en-outfit", label: "Outfit", note: "\u51E0\u4F55\u65E0\u886C\u7EBF \xB7 \u73B0\u4EE3\u6E05\u723D", family: "'Outfit'", css: [FS5 + "outfit@5.2.0/400.css", FS5 + "outfit@5.2.0/700.css"] },
  // 字体档位：Urbanist（几何无衬线 · 都市感）
  { key: "en-urbanist", label: "Urbanist", note: "\u51E0\u4F55\u65E0\u886C\u7EBF \xB7 \u90FD\u5E02\u611F", family: "'Urbanist'", css: [FS5 + "urbanist@5.2.0/400.css", FS5 + "urbanist@5.2.0/700.css"] },
  // 字体档位：Manrope（人文无衬线 · 均衡易读）
  { key: "en-manrope", label: "Manrope", note: "\u4EBA\u6587\u65E0\u886C\u7EBF \xB7 \u5747\u8861\u6613\u8BFB", family: "'Manrope'", css: [FS5 + "manrope@5.2.0/400.css", FS5 + "manrope@5.2.0/700.css"] },
  // 字体档位：DM Sans（几何无衬线 · 简洁）
  { key: "en-dm-sans", label: "DM Sans", note: "\u51E0\u4F55\u65E0\u886C\u7EBF \xB7 \u7B80\u6D01", family: "'DM Sans'", css: [FS5 + "dm-sans@5.2.0/400.css", FS5 + "dm-sans@5.2.0/700.css"] },
  // 字体档位：Plus Jakarta Sans（几何无衬线 · 圆润精致）
  { key: "en-plus-jakarta", label: "Plus Jakarta Sans", note: "\u51E0\u4F55\u65E0\u886C\u7EBF \xB7 \u5706\u6DA6\u7CBE\u81F4", family: "'Plus Jakarta Sans'", css: [FS5 + "plus-jakarta-sans@5.2.0/400.css", FS5 + "plus-jakarta-sans@5.2.0/700.css"] },
  // 英文衬线
  // 字体档位：Lora（衬线 · 优雅阅读）
  { key: "en-lora", label: "Lora", note: "\u886C\u7EBF \xB7 \u4F18\u96C5\u9605\u8BFB", family: "'Lora'", css: [FS5 + "lora@5.2.0/400.css", FS5 + "lora@5.2.0/700.css"] },
  // 字体档位：Merriweather（衬线 · 屏幕易读）
  { key: "en-merriweather", label: "Merriweather", note: "\u886C\u7EBF \xB7 \u5C4F\u5E55\u6613\u8BFB", family: "'Merriweather'", css: [FS5 + "merriweather@5.2.0/400.css", FS5 + "merriweather@5.2.0/700.css"] },
  // 字体档位：Source Serif 4（衬线 · 现代编辑风）
  { key: "en-source-serif", label: "Source Serif 4", note: "\u886C\u7EBF \xB7 \u73B0\u4EE3\u7F16\u8F91\u98CE", family: "'Source Serif 4'", css: [FS5 + "source-serif-4@5.2.0/400.css", FS5 + "source-serif-4@5.2.0/700.css"] },
  // 英文等宽
  // 字体档位：JetBrains Mono（等宽 · 编程风）
  { key: "en-jetbrains", label: "JetBrains Mono", note: "\u7B49\u5BBD \xB7 \u7F16\u7A0B\u98CE", family: "'JetBrains Mono'", css: [FS5 + "jetbrains-mono@5.2.0/400.css", FS5 + "jetbrains-mono@5.2.0/700.css"] },
  // 字体档位：IBM Plex Mono（等宽 · 工整清晰）
  { key: "en-ibm-plex", label: "IBM Plex Mono", note: "\u7B49\u5BBD \xB7 \u5DE5\u6574\u6E05\u6670", family: "'IBM Plex Mono'", css: [FS5 + "ibm-plex-mono@5.2.0/400.css", FS5 + "ibm-plex-mono@5.2.0/700.css"] },
  // 字体档位：Source Code Pro（等宽 · 经典）
  { key: "en-source-code", label: "Source Code Pro", note: "\u7B49\u5BBD \xB7 \u7ECF\u5178", family: "'Source Code Pro'", css: [FS5 + "source-code-pro@5.2.0/400.css", FS5 + "source-code-pro@5.2.0/700.css"] },
  // 英文展示 / 手写
  // 字体档位：Fredoka（圆润展示 · 活泼）
  { key: "en-fredoka", label: "Fredoka", note: "\u5706\u6DA6\u5C55\u793A \xB7 \u6D3B\u6CFC", family: "'Fredoka'", css: [FS5 + "fredoka@5.2.0/400.css", FS5 + "fredoka@5.2.0/700.css"] },
  // 字体档位：Righteous（展示粗体 · 复古未来）
  { key: "en-righteous", label: "Righteous", note: "\u5C55\u793A\u7C97\u4F53 \xB7 \u590D\u53E4\u672A\u6765", family: "'Righteous'", css: [FS5 + "righteous@5.1.0/400.css"] },
  // 字体档位：Bungee Shade（展示 · 街头风）
  { key: "en-bungee-shade", label: "Bungee Shade", note: "\u5C55\u793A \xB7 \u8857\u5934\u98CE", family: "'Bungee Shade'", css: [FS5 + "bungee-shade@5.2.0/400.css"] },
  // 中文标题 / 特色（cn-fontsource 分片）
  // 字体档位：站酷快乐体（中文标题 · 圆润活泼）
  { key: "cn-title-zcool", label: "\u7AD9\u9177\u5FEB\u4E50\u4F53", note: "\u4E2D\u6587\u6807\u9898 \xB7 \u5706\u6DA6\u6D3B\u6CFC", family: "'ZCOOL KuaiLe'", css: [FS5 + "zcool-kuaile@5.1.0/400.css"] },
  // 字体档位：马善政毛笔（中文书法 · 大气）
  { key: "cn-title-ma-shan", label: "\u9A6C\u5584\u653F\u6BDB\u7B14", note: "\u4E2D\u6587\u4E66\u6CD5 \xB7 \u5927\u6C14", family: "'Ma Shan Zheng'", css: [FS5 + "ma-shan-zheng@5.1.0/400.css"] },
  // 字体档位：志莽行书（中文行书 · 洒脱）
  { key: "cn-title-zhi-mang", label: "\u5FD7\u83BD\u884C\u4E66", note: "\u4E2D\u6587\u884C\u4E66 \xB7 \u6D12\u8131", family: "'Zhi Mang Xing'", css: [FS5 + "zhi-mang-xing@5.1.0/400.css"] },
  // 字体档位：刘建毛楷（中文楷书 · 古朴）
  { key: "cn-title-liu-jian", label: "\u5218\u5EFA\u6BDB\u6977", note: "\u4E2D\u6587\u6977\u4E66 \xB7 \u53E4\u6734", family: "'Liu Jian Mao Cao'", css: [FS5 + "liu-jian-mao-cao@5.1.0/400.css"] },
  // 字体档位：龙藏体（中文标题 · 粗犷）
  { key: "cn-title-long-cang", label: "\u9F99\u85CF\u4F53", note: "\u4E2D\u6587\u6807\u9898 \xB7 \u7C97\u72B7", family: "'Long Cang'", css: [FS5 + "long-cang@5.1.0/400.css"] },
  // 日文（免费商用，丰富多语言场景）
  // 字体档位：Noto Sans JP（日文黑体 · 清晰）
  { key: "jp-noto-sans", label: "Noto Sans JP", note: "\u65E5\u6587\u9ED1\u4F53 \xB7 \u6E05\u6670", family: "'Noto Sans JP'", css: [FS5 + "noto-sans-jp@5.1.0/400.css", FS5 + "noto-sans-jp@5.1.0/700.css"] },
  // 字体档位：Noto Serif JP（日文衬线 · 典雅）
  { key: "jp-noto-serif", label: "Noto Serif JP", note: "\u65E5\u6587\u886C\u7EBF \xB7 \u5178\u96C5", family: "'Noto Serif JP'", css: [FS5 + "noto-serif-jp@5.1.0/400.css", FS5 + "noto-serif-jp@5.1.0/700.css"] },
  // ==== FONT_EXPAND_300_MARK：300 档真实开源字体 ====
  // 字体档位：Abel（sans-en · 开源字体）
  { key: "abel", label: "Abel", note: "sans-en · 开源字体", cat: "sans-en", family: "Abel", css: [FS5 + "abel/400.css"] },
  // 字体档位：Acme（sans-en · 开源字体）
  { key: "acme", label: "Acme", note: "sans-en · 开源字体", cat: "sans-en", family: "Acme", css: [FS5 + "acme/400.css"] },
  // 字体档位：Adamina（sans-en · 开源字体）
  { key: "adamina", label: "Adamina", note: "sans-en · 开源字体", cat: "sans-en", family: "Adamina", css: [FS5 + "adamina/400.css"] },
  // 字体档位：Amiko（sans-en · 开源字体）
  { key: "amiko", label: "Amiko", note: "sans-en · 开源字体", cat: "sans-en", family: "Amiko", css: [FS5 + "amiko/400.css"] },
  // 字体档位：Architects Daughter（sans-en · 开源字体）
  { key: "architects-daughter", label: "Architects Daughter", note: "sans-en · 开源字体", cat: "sans-en", family: "Architects Daughter", css: [FS5 + "architects-daughter/400.css"] },
  // 字体档位：Assistant（sans-en · 开源字体）
  { key: "assistant", label: "Assistant", note: "sans-en · 开源字体", cat: "sans-en", family: "Assistant", css: [FS5 + "assistant/400.css"] },
  // 字体档位：Barlow Semi Condensed（sans-en · 开源字体）
  { key: "barlow-semi-condensed", label: "Barlow Semi Condensed", note: "sans-en · 开源字体", cat: "sans-en", family: "Barlow Semi Condensed", css: [FS5 + "barlow-semi-condensed/400.css"] },
  // 字体档位：Bitter（serif-en · 开源字体）
  { key: "bitter", label: "Bitter", note: "serif-en · 开源字体", cat: "serif-en", family: "Bitter", css: [FS5 + "bitter/400.css"] },
  // 字体档位：Cabin（sans-en · 开源字体）
  { key: "cabin", label: "Cabin", note: "sans-en · 开源字体", cat: "sans-en", family: "Cabin", css: [FS5 + "cabin/400.css"] },
  // 字体档位：Calligraffitti（sans-en · 开源字体）
  { key: "calligraffitti", label: "Calligraffitti", note: "sans-en · 开源字体", cat: "sans-en", family: "Calligraffitti", css: [FS5 + "calligraffitti/400.css"] },
  // 字体档位：Cantarell（sans-en · 开源字体）
  { key: "cantarell", label: "Cantarell", note: "sans-en · 开源字体", cat: "sans-en", family: "Cantarell", css: [FS5 + "cantarell/400.css"] },
  // 字体档位：Cardo（serif-en · 开源字体）
  { key: "cardo", label: "Cardo", note: "serif-en · 开源字体", cat: "serif-en", family: "Cardo", css: [FS5 + "cardo/400.css"] },
  // 字体档位：Carmelit（sans-en · 开源字体）
  { key: "carmelit", label: "Carmelit", note: "sans-en · 开源字体", cat: "sans-en", family: "Carmelit", css: [FS5 + "carmelit/400.css"] },
  // 字体档位：Cedarville Cursive（cursive · 开源字体）
  { key: "cedarville-cursive", label: "Cedarville Cursive", note: "cursive · 开源字体", cat: "cursive", family: "Cedarville Cursive", css: [FS5 + "cedarville-cursive/400.css"] },
  // 字体档位：Changa One（rounded · 开源字体）
  { key: "changa-one", label: "Changa One", note: "rounded · 开源字体", cat: "rounded", family: "Changa One", css: [FS5 + "changa-one/400.css"] },
  // 字体档位：Chivo Mono（mono · 开源字体）
  { key: "chivo-mono", label: "Chivo Mono", note: "mono · 开源字体", cat: "mono", family: "Chivo Mono", css: [FS5 + "chivo-mono/400.css"] },
  // 字体档位：Coda（sans-en · 开源字体）
  { key: "coda", label: "Coda", note: "sans-en · 开源字体", cat: "sans-en", family: "Coda", css: [FS5 + "coda/400.css"] },
  // 字体档位：Contrail One（sans-en · 开源字体）
  { key: "contrail-one", label: "Contrail One", note: "sans-en · 开源字体", cat: "sans-en", family: "Contrail One", css: [FS5 + "contrail-one/400.css"] },
  // 字体档位：Cormorant（sans-en · 开源字体）
  { key: "cormorant", label: "Cormorant", note: "sans-en · 开源字体", cat: "sans-en", family: "Cormorant", css: [FS5 + "cormorant/400.css"] },
  // 字体档位：Cousine（sans-en · 开源字体）
  { key: "cousine", label: "Cousine", note: "sans-en · 开源字体", cat: "sans-en", family: "Cousine", css: [FS5 + "cousine/400.css"] },
  // 字体档位：Dekko（sans-en · 开源字体）
  { key: "dekko", label: "Dekko", note: "sans-en · 开源字体", cat: "sans-en", family: "Dekko", css: [FS5 + "dekko/400.css"] },
  // 字体档位：Dosis（sans-en · 开源字体）
  { key: "dosis", label: "Dosis", note: "sans-en · 开源字体", cat: "sans-en", family: "Dosis", css: [FS5 + "dosis/400.css"] },
  // 字体档位：Eater（sans-en · 开源字体）
  { key: "eater", label: "Eater", note: "sans-en · 开源字体", cat: "sans-en", family: "Eater", css: [FS5 + "eater/400.css"] },
  // 字体档位：Electrolize（sans-en · 开源字体）
  { key: "electrolize", label: "Electrolize", note: "sans-en · 开源字体", cat: "sans-en", family: "Electrolize", css: [FS5 + "electrolize/400.css"] },
  // 字体档位：Esteban（sans-en · 开源字体）
  { key: "esteban", label: "Esteban", note: "sans-en · 开源字体", cat: "sans-en", family: "Esteban", css: [FS5 + "esteban/400.css"] },
  // 字体档位：Farsight（sans-en · 开源字体）
  { key: "farsight", label: "Farsight", note: "sans-en · 开源字体", cat: "sans-en", family: "Farsight", css: [FS5 + "farsight/400.css"] },
  // 字体档位：Faustina（sans-en · 开源字体）
  { key: "faustina", label: "Faustina", note: "sans-en · 开源字体", cat: "sans-en", family: "Faustina", css: [FS5 + "faustina/400.css"] },
  // 字体档位：Federo（sans-en · 开源字体）
  { key: "federo", label: "Federo", note: "sans-en · 开源字体", cat: "sans-en", family: "Federo", css: [FS5 + "federo/400.css"] },
  // 字体档位：Fira Sans Condensed（sans-en · 开源字体）
  { key: "fira-sans-condensed", label: "Fira Sans Condensed", note: "sans-en · 开源字体", cat: "sans-en", family: "Fira Sans Condensed", css: [FS5 + "fira-sans-condensed/400.css"] },
  // 字体档位：Fjalla One（display · 开源字体）
  { key: "fjalla-one", label: "Fjalla One", note: "display · 开源字体", cat: "display", family: "Fjalla One", css: [FS5 + "fjalla-one/400.css"] },
  // 字体档位：Francois One（sans-en · 开源字体）
  { key: "francois-one", label: "Francois One", note: "sans-en · 开源字体", cat: "sans-en", family: "Francois One", css: [FS5 + "francois-one/400.css"] },
  // 字体档位：Frank Ruhl Libre（sans-en · 开源字体）
  { key: "frank-ruhl-libre", label: "Frank Ruhl Libre", note: "sans-en · 开源字体", cat: "sans-en", family: "Frank Ruhl Libre", css: [FS5 + "frank-ruhl-libre/400.css"] },
  // 字体档位：Fresca（sans-en · 开源字体）
  { key: "fresca", label: "Fresca", note: "sans-en · 开源字体", cat: "sans-en", family: "Fresca", css: [FS5 + "fresca/400.css"] },
  // 字体档位：Gilda Display（serif-en · 开源字体）
  { key: "gilda-display", label: "Gilda Display", note: "serif-en · 开源字体", cat: "serif-en", family: "Gilda Display", css: [FS5 + "gilda-display/400.css"] },
  // 字体档位：Gochi Hand（cursive · 开源字体）
  { key: "gochi-hand", label: "Gochi Hand", note: "cursive · 开源字体", cat: "cursive", family: "Gochi Hand", css: [FS5 + "gochi-hand/400.css"] },
  // 字体档位：Grand Hotel（sans-en · 开源字体）
  { key: "grand-hotel", label: "Grand Hotel", note: "sans-en · 开源字体", cat: "sans-en", family: "Grand Hotel", css: [FS5 + "grand-hotel/400.css"] },
  // 字体档位：Grape Nuts（sans-en · 开源字体）
  { key: "grape-nuts", label: "Grape Nuts", note: "sans-en · 开源字体", cat: "sans-en", family: "Grape Nuts", css: [FS5 + "grape-nuts/400.css"] },
  // 字体档位：Gudea（sans-en · 开源字体）
  { key: "gudea", label: "Gudea", note: "sans-en · 开源字体", cat: "sans-en", family: "Gudea", css: [FS5 + "gudea/400.css"] },
  // 字体档位：Hanken Grotesk（sans-en · 开源字体）
  { key: "hanken-grotesk", label: "Hanken Grotesk", note: "sans-en · 开源字体", cat: "sans-en", family: "Hanken Grotesk", css: [FS5 + "hanken-grotesk/400.css"] },
  // 字体档位：Harmonium（sans-en · 开源字体）
  { key: "harmonium", label: "Harmonium", note: "sans-en · 开源字体", cat: "sans-en", family: "Harmonium", css: [FS5 + "harmonium/400.css"] },
  // 字体档位：Heebo（sans-en · 开源字体）
  { key: "heebo", label: "Heebo", note: "sans-en · 开源字体", cat: "sans-en", family: "Heebo", css: [FS5 + "heebo/400.css"] },
  // 字体档位：Hind Siliguri（rounded · 开源字体）
  { key: "hind-siliguri", label: "Hind Siliguri", note: "rounded · 开源字体", cat: "rounded", family: "Hind Siliguri", css: [FS5 + "hind-siliguri/400.css"] },
  // 字体档位：Im Fell English（sans-en · 开源字体）
  { key: "im-fell-english", label: "Im Fell English", note: "sans-en · 开源字体", cat: "sans-en", family: "Im Fell English", css: [FS5 + "im-fell-english/400.css"] },
  // 字体档位：Inconsolata（sans-en · 开源字体）
  { key: "inconsolata", label: "Inconsolata", note: "sans-en · 开源字体", cat: "sans-en", family: "Inconsolata", css: [FS5 + "inconsolata/400.css"] },
  // 字体档位：Indie Flowe（cursive · 开源字体）
  { key: "indie-flowe", label: "Indie Flowe", note: "cursive · 开源字体", cat: "cursive", family: "Indie Flowe", css: [FS5 + "indie-flowe/400.css"] },
  // 字体档位：Irish Grover（sans-en · 开源字体）
  { key: "irish-grover", label: "Irish Grover", note: "sans-en · 开源字体", cat: "sans-en", family: "Irish Grover", css: [FS5 + "irish-grover/400.css"] },
  // 字体档位：Josefin Sans（sans-en · 开源字体）
  { key: "josefin-sans", label: "Josefin Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Josefin Sans", css: [FS5 + "josefin-sans/400.css"] },
  // 字体档位：Josefin Slab（sans-en · 开源字体）
  { key: "josefin-slab", label: "Josefin Slab", note: "sans-en · 开源字体", cat: "sans-en", family: "Josefin Slab", css: [FS5 + "josefin-slab/400.css"] },
  // 字体档位：Kalam（cursive · 开源字体）
  { key: "kalam", label: "Kalam", note: "cursive · 开源字体", cat: "cursive", family: "Kalam", css: [FS5 + "kalam/400.css"] },
  // 字体档位：Kaushan Script（cursive · 开源字体）
  { key: "kaushan-script", label: "Kaushan Script", note: "cursive · 开源字体", cat: "cursive", family: "Kaushan Script", css: [FS5 + "kaushan-script/400.css"] },
  // 字体档位：Khand（cursive · 开源字体）
  { key: "khand", label: "Khand", note: "cursive · 开源字体", cat: "cursive", family: "Khand", css: [FS5 + "khand/400.css"] },
  // 字体档位：Klee One（cursive · 开源字体）
  { key: "klee-one", label: "Klee One", note: "cursive · 开源字体", cat: "cursive", family: "Klee One", css: [FS5 + "klee-one/400.css"] },
  // 字体档位：Kumbh Sans（sans-en · 开源字体）
  { key: "kumbh-sans", label: "Kumbh Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Kumbh Sans", css: [FS5 + "kumbh-sans/400.css"] },
  // 字体档位：Laila（sans-en · 开源字体）
  { key: "laila", label: "Laila", note: "sans-en · 开源字体", cat: "sans-en", family: "Laila", css: [FS5 + "laila/400.css"] },
  // 字体档位：Lemon（sans-en · 开源字体）
  { key: "lemon", label: "Lemon", note: "sans-en · 开源字体", cat: "sans-en", family: "Lemon", css: [FS5 + "lemon/400.css"] },
  // 字体档位：Libre Baskerville（serif-en · 开源字体）
  { key: "libre-baskerville", label: "Libre Baskerville", note: "serif-en · 开源字体", cat: "serif-en", family: "Libre Baskerville", css: [FS5 + "libre-baskerville/400.css"] },
  // 字体档位：Libre Franklin（sans-en · 开源字体）
  { key: "libre-franklin", label: "Libre Franklin", note: "sans-en · 开源字体", cat: "sans-en", family: "Libre Franklin", css: [FS5 + "libre-franklin/400.css"] },
  // 字体档位：Limelight（sans-en · 开源字体）
  { key: "limelight", label: "Limelight", note: "sans-en · 开源字体", cat: "sans-en", family: "Limelight", css: [FS5 + "limelight/400.css"] },
  // 字体档位：Lugrasimo（sans-en · 开源字体）
  { key: "lugrasimo", label: "Lugrasimo", note: "sans-en · 开源字体", cat: "sans-en", family: "Lugrasimo", css: [FS5 + "lugrasimo/400.css"] },
  // 字体档位：Macondo（sans-en · 开源字体）
  { key: "macondo", label: "Macondo", note: "sans-en · 开源字体", cat: "sans-en", family: "Macondo", css: [FS5 + "macondo/400.css"] },
  // 字体档位：Magra（sans-en · 开源字体）
  { key: "magra", label: "Magra", note: "sans-en · 开源字体", cat: "sans-en", family: "Magra", css: [FS5 + "magra/400.css"] },
  // 字体档位：Mako（sans-en · 开源字体）
  { key: "mako", label: "Mako", note: "sans-en · 开源字体", cat: "sans-en", family: "Mako", css: [FS5 + "mako/400.css"] },
  // 字体档位：Mali（sans-en · 开源字体）
  { key: "mali", label: "Mali", note: "sans-en · 开源字体", cat: "sans-en", family: "Mali", css: [FS5 + "mali/400.css"] },
  // 字体档位：Marcellus（sans-en · 开源字体）
  { key: "marcellus", label: "Marcellus", note: "sans-en · 开源字体", cat: "sans-en", family: "Marcellus", css: [FS5 + "marcellus/400.css"] },
  // 字体档位：Merriweather Sans（sans-en · 开源字体）
  { key: "merriweather-sans", label: "Merriweather Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Merriweather Sans", css: [FS5 + "merriweather-sans/400.css"] },
  // 字体档位：Molengo（sans-en · 开源字体）
  { key: "molengo", label: "Molengo", note: "sans-en · 开源字体", cat: "sans-en", family: "Molengo", css: [FS5 + "molengo/400.css"] },
  // 字体档位：Montserrat Alternates（sans-en · 开源字体）
  { key: "montserrat-alternates", label: "Montserrat Alternates", note: "sans-en · 开源字体", cat: "sans-en", family: "Montserrat Alternates", css: [FS5 + "montserrat-alternates/400.css"] },
  // 字体档位：M Plus Rounded 1c（rounded · 开源字体）
  { key: "m-plus-rounded-1c", label: "M Plus Rounded 1c", note: "rounded · 开源字体", cat: "rounded", family: "M Plus Rounded 1c", css: [FS5 + "m-plus-rounded-1c/400.css"] },
  // 字体档位：Mukta（rounded · 开源字体）
  { key: "mukta", label: "Mukta", note: "rounded · 开源字体", cat: "rounded", family: "Mukta", css: [FS5 + "mukta/400.css"] },
  // 字体档位：Nanum Gothic Coding（jp · 开源字体）
  { key: "nanum-gothic-coding", label: "Nanum Gothic Coding", note: "jp · 开源字体", cat: "jp", family: "Nanum Gothic Coding", css: [FS5 + "nanum-gothic-coding/400.css"] },
  // 字体档位：Neuton（sans-en · 开源字体）
  { key: "neuton", label: "Neuton", note: "sans-en · 开源字体", cat: "sans-en", family: "Neuton", css: [FS5 + "neuton/400.css"] },
  // 字体档位：News Cycle（sans-en · 开源字体）
  { key: "news-cycle", label: "News Cycle", note: "sans-en · 开源字体", cat: "sans-en", family: "News Cycle", css: [FS5 + "news-cycle/400.css"] },
  // 字体档位：Noto Sans Tc（sans-en · 开源字体）
  { key: "noto-sans-tc", label: "Noto Sans Tc", note: "sans-en · 开源字体", cat: "sans-en", family: "Noto Sans Tc", css: [FS5 + "noto-sans-tc/400.css"] },
  // 字体档位：Noto Sans Hk（sans-en · 开源字体）
  { key: "noto-sans-hk", label: "Noto Sans Hk", note: "sans-en · 开源字体", cat: "sans-en", family: "Noto Sans Hk", css: [FS5 + "noto-sans-hk/400.css"] },
  // 字体档位：Noto Serif Tc（serif-en · 开源字体）
  { key: "noto-serif-tc", label: "Noto Serif Tc", note: "serif-en · 开源字体", cat: "serif-en", family: "Noto Serif Tc", css: [FS5 + "noto-serif-tc/400.css"] },
  // 字体档位：Numans（sans-en · 开源字体）
  { key: "numans", label: "Numans", note: "sans-en · 开源字体", cat: "sans-en", family: "Numans", css: [FS5 + "numans/400.css"] },
  // 字体档位：Odibee Sans（display · 开源字体）
  { key: "odibee-sans", label: "Odibee Sans", note: "display · 开源字体", cat: "display", family: "Odibee Sans", css: [FS5 + "odibee-sans/400.css"] },
  // 字体档位：Open Sans Condensed（sans-en · 开源字体）
  { key: "open-sans-condensed", label: "Open Sans Condensed", note: "sans-en · 开源字体", cat: "sans-en", family: "Open Sans Condensed", css: [FS5 + "open-sans-condensed/400.css"] },
  // 字体档位：Orbitron（display · 开源字体）
  { key: "orbitron", label: "Orbitron", note: "display · 开源字体", cat: "display", family: "Orbitron", css: [FS5 + "orbitron/400.css"] },
  // 字体档位：Overpass（sans-en · 开源字体）
  { key: "overpass", label: "Overpass", note: "sans-en · 开源字体", cat: "sans-en", family: "Overpass", css: [FS5 + "overpass/400.css"] },
  // 字体档位：Oxygen（sans-en · 开源字体）
  { key: "oxygen", label: "Oxygen", note: "sans-en · 开源字体", cat: "sans-en", family: "Oxygen", css: [FS5 + "oxygen/400.css"] },
  // 字体档位：Padauk（sans-en · 开源字体）
  { key: "padauk", label: "Padauk", note: "sans-en · 开源字体", cat: "sans-en", family: "Padauk", css: [FS5 + "padauk/400.css"] },
  // 字体档位：Palanquin（sans-en · 开源字体）
  { key: "palanquin", label: "Palanquin", note: "sans-en · 开源字体", cat: "sans-en", family: "Palanquin", css: [FS5 + "palanquin/400.css"] },
  // 字体档位：Parisienne（cursive · 开源字体）
  { key: "parisienne", label: "Parisienne", note: "cursive · 开源字体", cat: "cursive", family: "Parisienne", css: [FS5 + "parisienne/400.css"] },
  // 字体档位：Paytone One（display · 开源字体）
  { key: "paytone-one", label: "Paytone One", note: "display · 开源字体", cat: "display", family: "Paytone One", css: [FS5 + "paytone-one/400.css"] },
  // 字体档位：Pt Sans Caption（sans-en · 开源字体）
  { key: "pt-sans-caption", label: "Pt Sans Caption", note: "sans-en · 开源字体", cat: "sans-en", family: "Pt Sans Caption", css: [FS5 + "pt-sans-caption/400.css"] },
  // 字体档位：Pt Sans Narrow（sans-en · 开源字体）
  { key: "pt-sans-narrow", label: "Pt Sans Narrow", note: "sans-en · 开源字体", cat: "sans-en", family: "Pt Sans Narrow", css: [FS5 + "pt-sans-narrow/400.css"] },
  // 字体档位：Pt Serif Caption（serif-en · 开源字体）
  { key: "pt-serif-caption", label: "Pt Serif Caption", note: "serif-en · 开源字体", cat: "serif-en", family: "Pt Serif Caption", css: [FS5 + "pt-serif-caption/400.css"] },
  // 字体档位：Questrial（sans-en · 开源字体）
  { key: "questrial", label: "Questrial", note: "sans-en · 开源字体", cat: "sans-en", family: "Questrial", css: [FS5 + "questrial/400.css"] },
  // 字体档位：Raleway Dots（sans-en · 开源字体）
  { key: "raleway-dots", label: "Raleway Dots", note: "sans-en · 开源字体", cat: "sans-en", family: "Raleway Dots", css: [FS5 + "raleway-dots/400.css"] },
  // 字体档位：Recursive（cursive · 开源字体）
  { key: "recursive", label: "Recursive", note: "cursive · 开源字体", cat: "cursive", family: "Recursive", css: [FS5 + "recursive/400.css"] },
  // 字体档位：Red Hat Mono（mono · 开源字体）
  { key: "red-hat-mono", label: "Red Hat Mono", note: "mono · 开源字体", cat: "mono", family: "Red Hat Mono", css: [FS5 + "red-hat-mono/400.css"] },
  // 字体档位：Reem Kufi（sans-en · 开源字体）
  { key: "reem-kufi", label: "Reem Kufi", note: "sans-en · 开源字体", cat: "sans-en", family: "Reem Kufi", css: [FS5 + "reem-kufi/400.css"] },
  // 字体档位：Roboto Condensed（sans-en · 开源字体）
  { key: "roboto-condensed", label: "Roboto Condensed", note: "sans-en · 开源字体", cat: "sans-en", family: "Roboto Condensed", css: [FS5 + "roboto-condensed/400.css"] },
  // 字体档位：Roboto Flex（sans-en · 开源字体）
  { key: "roboto-flex", label: "Roboto Flex", note: "sans-en · 开源字体", cat: "sans-en", family: "Roboto Flex", css: [FS5 + "roboto-flex/400.css"] },
  // 字体档位：Rokkitt（sans-en · 开源字体）
  { key: "rokkitt", label: "Rokkitt", note: "sans-en · 开源字体", cat: "sans-en", family: "Rokkitt", css: [FS5 + "rokkitt/400.css"] },
  // 字体档位：Rubik Mono One（mono · 开源字体）
  { key: "rubik-mono-one", label: "Rubik Mono One", note: "mono · 开源字体", cat: "mono", family: "Rubik Mono One", css: [FS5 + "rubik-mono-one/400.css"] },
  // 字体档位：Ruda（sans-en · 开源字体）
  { key: "ruda", label: "Ruda", note: "sans-en · 开源字体", cat: "sans-en", family: "Ruda", css: [FS5 + "ruda/400.css"] },
  // 字体档位：Ruluko（sans-en · 开源字体）
  { key: "ruluko", label: "Ruluko", note: "sans-en · 开源字体", cat: "sans-en", family: "Ruluko", css: [FS5 + "ruluko/400.css"] },
  // 字体档位：Russo One（display · 开源字体）
  { key: "russo-one", label: "Russo One", note: "display · 开源字体", cat: "display", family: "Russo One", css: [FS5 + "russo-one/400.css"] },
  // 字体档位：Sacramento（cursive · 开源字体）
  { key: "sacramento", label: "Sacramento", note: "cursive · 开源字体", cat: "cursive", family: "Sacramento", css: [FS5 + "sacramento/400.css"] },
  // 字体档位：Saira（sans-en · 开源字体）
  { key: "saira", label: "Saira", note: "sans-en · 开源字体", cat: "sans-en", family: "Saira", css: [FS5 + "saira/400.css"] },
  // 字体档位：Salsa（cursive · 开源字体）
  { key: "salsa", label: "Salsa", note: "cursive · 开源字体", cat: "cursive", family: "Salsa", css: [FS5 + "salsa/400.css"] },
  // 字体档位：Sarina（sans-en · 开源字体）
  { key: "sarina", label: "Sarina", note: "sans-en · 开源字体", cat: "sans-en", family: "Sarina", css: [FS5 + "sarina/400.css"] },
  // 字体档位：Sawarabi Gothic（sans-en · 开源字体）
  { key: "sawarabi-gothic", label: "Sawarabi Gothic", note: "sans-en · 开源字体", cat: "sans-en", family: "Sawarabi Gothic", css: [FS5 + "sawarabi-gothic/400.css"] },
  // 字体档位：Scada（sans-en · 开源字体）
  { key: "scada", label: "Scada", note: "sans-en · 开源字体", cat: "sans-en", family: "Scada", css: [FS5 + "scada/400.css"] },
  // 字体档位：Signika（sans-en · 开源字体）
  { key: "signika", label: "Signika", note: "sans-en · 开源字体", cat: "sans-en", family: "Signika", css: [FS5 + "signika/400.css"] },
  // 字体档位：Silkscreen（sans-en · 开源字体）
  { key: "silkscreen", label: "Silkscreen", note: "sans-en · 开源字体", cat: "sans-en", family: "Silkscreen", css: [FS5 + "silkscreen/400.css"] },
  // 字体档位：Simonetta（sans-en · 开源字体）
  { key: "simonetta", label: "Simonetta", note: "sans-en · 开源字体", cat: "sans-en", family: "Simonetta", css: [FS5 + "simonetta/400.css"] },
  // 字体档位：Sniglet（sans-en · 开源字体）
  { key: "sniglet", label: "Sniglet", note: "sans-en · 开源字体", cat: "sans-en", family: "Sniglet", css: [FS5 + "sniglet/400.css"] },
  // 字体档位：Solway（sans-en · 开源字体）
  { key: "solway", label: "Solway", note: "sans-en · 开源字体", cat: "sans-en", family: "Solway", css: [FS5 + "solway/400.css"] },
  // 字体档位：Space Grotesk（sans-en · 开源字体）
  { key: "space-grotesk", label: "Space Grotesk", note: "sans-en · 开源字体", cat: "sans-en", family: "Space Grotesk", css: [FS5 + "space-grotesk/400.css"] },
  // 字体档位：Space Mono（mono · 开源字体）
  { key: "space-mono", label: "Space Mono", note: "mono · 开源字体", cat: "mono", family: "Space Mono", css: [FS5 + "space-mono/400.css"] },
  // 字体档位：Spectral（serif-en · 开源字体）
  { key: "spectral", label: "Spectral", note: "serif-en · 开源字体", cat: "serif-en", family: "Spectral", css: [FS5 + "spectral/400.css"] },
  // 字体档位：Spicy Rice（sans-en · 开源字体）
  { key: "spicy-rice", label: "Spicy Rice", note: "sans-en · 开源字体", cat: "sans-en", family: "Spicy Rice", css: [FS5 + "spicy-rice/400.css"] },
  // 字体档位：Squad One（display · 开源字体）
  { key: "squad-one", label: "Squad One", note: "display · 开源字体", cat: "display", family: "Squad One", css: [FS5 + "squad-one/400.css"] },
  // 字体档位：Stadler（sans-en · 开源字体）
  { key: "stadler", label: "Stadler", note: "sans-en · 开源字体", cat: "sans-en", family: "Stadler", css: [FS5 + "stadler/400.css"] },
  // 字体档位：Sukar（sans-en · 开源字体）
  { key: "sukar", label: "Sukar", note: "sans-en · 开源字体", cat: "sans-en", family: "Sukar", css: [FS5 + "sukar/400.css"] },
  // 字体档位：Sumatra（sans-en · 开源字体）
  { key: "sumatra", label: "Sumatra", note: "sans-en · 开源字体", cat: "sans-en", family: "Sumatra", css: [FS5 + "sumatra/400.css"] },
  // 字体档位：Supermercado One（display · 开源字体）
  { key: "supermercado-one", label: "Supermercado One", note: "display · 开源字体", cat: "display", family: "Supermercado One", css: [FS5 + "supermercado-one/400.css"] },
  // 字体档位：Syne（sans-en · 开源字体）
  { key: "syne", label: "Syne", note: "sans-en · 开源字体", cat: "sans-en", family: "Syne", css: [FS5 + "syne/400.css"] },
  // 字体档位：Tangerine（cursive · 开源字体）
  { key: "tangerine", label: "Tangerine", note: "cursive · 开源字体", cat: "cursive", family: "Tangerine", css: [FS5 + "tangerine/400.css"] },
  // 字体档位：Taprom（sans-en · 开源字体）
  { key: "taprom", label: "Taprom", note: "sans-en · 开源字体", cat: "sans-en", family: "Taprom", css: [FS5 + "taprom/400.css"] },
  // 字体档位：Telex（sans-en · 开源字体）
  { key: "telex", label: "Telex", note: "sans-en · 开源字体", cat: "sans-en", family: "Telex", css: [FS5 + "telex/400.css"] },
  // 字体档位：Tenali Ramakrishna（sans-en · 开源字体）
  { key: "tenali-ramakrishna", label: "Tenali Ramakrishna", note: "sans-en · 开源字体", cat: "sans-en", family: "Tenali Ramakrishna", css: [FS5 + "tenali-ramakrishna/400.css"] },
  // 字体档位：Texturina（sans-en · 开源字体）
  { key: "texturina", label: "Texturina", note: "sans-en · 开源字体", cat: "sans-en", family: "Texturina", css: [FS5 + "texturina/400.css"] },
  // 字体档位：Thasadith（sans-en · 开源字体）
  { key: "thasadith", label: "Thasadith", note: "sans-en · 开源字体", cat: "sans-en", family: "Thasadith", css: [FS5 + "thasadith/400.css"] },
  // 字体档位：The Girl Next Door（sans-en · 开源字体）
  { key: "the-girl-next-door", label: "The Girl Next Door", note: "sans-en · 开源字体", cat: "sans-en", family: "The Girl Next Door", css: [FS5 + "the-girl-next-door/400.css"] },
  // 字体档位：Tibco（sans-en · 开源字体）
  { key: "tibco", label: "Tibco", note: "sans-en · 开源字体", cat: "sans-en", family: "Tibco", css: [FS5 + "tibco/400.css"] },
  // 字体档位：Timmana（sans-en · 开源字体）
  { key: "timmana", label: "Timmana", note: "sans-en · 开源字体", cat: "sans-en", family: "Timmana", css: [FS5 + "timmana/400.css"] },
  // 字体档位：Tinos（sans-en · 开源字体）
  { key: "tinos", label: "Tinos", note: "sans-en · 开源字体", cat: "sans-en", family: "Tinos", css: [FS5 + "tinos/400.css"] },
  // 字体档位：Titan One（display · 开源字体）
  { key: "titan-one", label: "Titan One", note: "display · 开源字体", cat: "display", family: "Titan One", css: [FS5 + "titan-one/400.css"] },
  // 字体档位：Trade Winds（sans-en · 开源字体）
  { key: "trade-winds", label: "Trade Winds", note: "sans-en · 开源字体", cat: "sans-en", family: "Trade Winds", css: [FS5 + "trade-winds/400.css"] },
  // 字体档位：Trirong（sans-en · 开源字体）
  { key: "trirong", label: "Trirong", note: "sans-en · 开源字体", cat: "sans-en", family: "Trirong", css: [FS5 + "trirong/400.css"] },
  // 字体档位：Trocchi（sans-en · 开源字体）
  { key: "trocchi", label: "Trocchi", note: "sans-en · 开源字体", cat: "sans-en", family: "Trocchi", css: [FS5 + "trocchi/400.css"] },
  // 字体档位：Ubuntu Condensed（sans-en · 开源字体）
  { key: "ubuntu-condensed", label: "Ubuntu Condensed", note: "sans-en · 开源字体", cat: "sans-en", family: "Ubuntu Condensed", css: [FS5 + "ubuntu-condensed/400.css"] },
  // 字体档位：Ubuntu Mono（mono · 开源字体）
  { key: "ubuntu-mono", label: "Ubuntu Mono", note: "mono · 开源字体", cat: "mono", family: "Ubuntu Mono", css: [FS5 + "ubuntu-mono/400.css"] },
  // 字体档位：Unica One（sans-en · 开源字体）
  { key: "unica-one", label: "Unica One", note: "sans-en · 开源字体", cat: "sans-en", family: "Unica One", css: [FS5 + "unica-one/400.css"] },
  // 字体档位：Urbanist（sans-en · 开源字体）
  { key: "urbanist", label: "Urbanist", note: "sans-en · 开源字体", cat: "sans-en", family: "Urbanist", css: [FS5 + "urbanist/400.css"] },
  // 字体档位：Varela（rounded · 开源字体）
  { key: "varela", label: "Varela", note: "rounded · 开源字体", cat: "rounded", family: "Varela", css: [FS5 + "varela/400.css"] },
  // 字体档位：Vast Shadow（sans-en · 开源字体）
  { key: "vast-shadow", label: "Vast Shadow", note: "sans-en · 开源字体", cat: "sans-en", family: "Vast Shadow", css: [FS5 + "vast-shadow/400.css"] },
  // 字体档位：Vollkorn（serif-en · 开源字体）
  { key: "vollkorn", label: "Vollkorn", note: "serif-en · 开源字体", cat: "serif-en", family: "Vollkorn", css: [FS5 + "vollkorn/400.css"] },
  // 字体档位：Voyage（sans-en · 开源字体）
  { key: "voyage", label: "Voyage", note: "sans-en · 开源字体", cat: "sans-en", family: "Voyage", css: [FS5 + "voyage/400.css"] },
  // 字体档位：Wallpoet（display · 开源字体）
  { key: "wallpoet", label: "Wallpoet", note: "display · 开源字体", cat: "display", family: "Wallpoet", css: [FS5 + "wallpoet/400.css"] },
  // 字体档位：Waterfall（sans-en · 开源字体）
  { key: "waterfall", label: "Waterfall", note: "sans-en · 开源字体", cat: "sans-en", family: "Waterfall", css: [FS5 + "waterfall/400.css"] },
  // 字体档位：Wendal（sans-en · 开源字体）
  { key: "wendal", label: "Wendal", note: "sans-en · 开源字体", cat: "sans-en", family: "Wendal", css: [FS5 + "wendal/400.css"] },
  // 字体档位：Windsong（sans-en · 开源字体）
  { key: "windsong", label: "Windsong", note: "sans-en · 开源字体", cat: "sans-en", family: "Windsong", css: [FS5 + "windsong/400.css"] },
  // 字体档位：Xanh Mono（mono · 开源字体）
  { key: "xanh-mono", label: "Xanh Mono", note: "mono · 开源字体", cat: "mono", family: "Xanh Mono", css: [FS5 + "xanh-mono/400.css"] },
  // 字体档位：Yeseva One（sans-en · 开源字体）
  { key: "yeseva-one", label: "Yeseva One", note: "sans-en · 开源字体", cat: "sans-en", family: "Yeseva One", css: [FS5 + "yeseva-one/400.css"] },
  // 字体档位：Zcool Xiaowei（sans-en · 开源字体）
  { key: "zcool-xiaowei", label: "Zcool Xiaowei", note: "sans-en · 开源字体", cat: "sans-en", family: "Zcool Xiaowei", css: [FS5 + "zcool-xiaowei/400.css"] },
  // 字体档位：Zen Antique（jp · 开源字体）
  { key: "zen-antique", label: "Zen Antique", note: "jp · 开源字体", cat: "jp", family: "Zen Antique", css: [FS5 + "zen-antique/400.css"] },
  // 字体档位：Zen Kaku Gothic New（jp · 开源字体）
  { key: "zen-kaku-gothic-new", label: "Zen Kaku Gothic New", note: "jp · 开源字体", cat: "jp", family: "Zen Kaku Gothic New", css: [FS5 + "zen-kaku-gothic-new/400.css"] },
  // 字体档位：Zen Maru Gothic（jp · 开源字体）
  { key: "zen-maru-gothic", label: "Zen Maru Gothic", note: "jp · 开源字体", cat: "jp", family: "Zen Maru Gothic", css: [FS5 + "zen-maru-gothic/400.css"] },
  // 字体档位：Zen Old Mincho（jp · 开源字体）
  { key: "zen-old-mincho", label: "Zen Old Mincho", note: "jp · 开源字体", cat: "jp", family: "Zen Old Mincho", css: [FS5 + "zen-old-mincho/400.css"] },
  // 字体档位：Zilla Slab（sans-en · 开源字体）
  { key: "zilla-slab", label: "Zilla Slab", note: "sans-en · 开源字体", cat: "sans-en", family: "Zilla Slab", css: [FS5 + "zilla-slab/400.css"] },
  // 字体档位：Aldrich（sans-en · 开源字体）
  { key: "aldrich", label: "Aldrich", note: "sans-en · 开源字体", cat: "sans-en", family: "Aldrich", css: [FS5 + "aldrich/400.css"] },
  // 字体档位：Amatic Sc（cursive · 开源字体）
  { key: "amatic-sc", label: "Amatic Sc", note: "cursive · 开源字体", cat: "cursive", family: "Amatic Sc", css: [FS5 + "amatic-sc/400.css"] },
  // 字体档位：Anton（display · 开源字体）
  { key: "anton", label: "Anton", note: "display · 开源字体", cat: "display", family: "Anton", css: [FS5 + "anton/400.css"] },
  // 字体档位：Archivo Black（display · 开源字体）
  { key: "archivo-black", label: "Archivo Black", note: "display · 开源字体", cat: "display", family: "Archivo Black", css: [FS5 + "archivo-black/400.css"] },
  // 字体档位：Arvo（sans-en · 开源字体）
  { key: "arvo", label: "Arvo", note: "sans-en · 开源字体", cat: "sans-en", family: "Arvo", css: [FS5 + "arvo/400.css"] },
  // 字体档位：Courier Prime（sans-en · 开源字体）
  { key: "courier-prime", label: "Courier Prime", note: "sans-en · 开源字体", cat: "sans-en", family: "Courier Prime", css: [FS5 + "courier-prime/400.css"] },
  // 字体档位：Crimson Pro（serif-en · 开源字体）
  { key: "crimson-pro", label: "Crimson Pro", note: "serif-en · 开源字体", cat: "serif-en", family: "Crimson Pro", css: [FS5 + "crimson-pro/400.css"] },
  // 字体档位：Droid Sans Mono（mono · 开源字体）
  { key: "droid-sans-mono", label: "Droid Sans Mono", note: "mono · 开源字体", cat: "mono", family: "Droid Sans Mono", css: [FS5 + "droid-sans-mono/400.css"] },
  // 字体档位：Exo 2（sans-en · 开源字体）
  { key: "exo-2", label: "Exo 2", note: "sans-en · 开源字体", cat: "sans-en", family: "Exo 2", css: [FS5 + "exo-2/400.css"] },
  // 字体档位：Fraunces（serif-en · 开源字体）
  { key: "fraunces", label: "Fraunces", note: "serif-en · 开源字体", cat: "serif-en", family: "Fraunces", css: [FS5 + "fraunces/400.css"] },
  // 字体档位：Gowun Batang（jp · 开源字体）
  { key: "gowun-batang", label: "Gowun Batang", note: "jp · 开源字体", cat: "jp", family: "Gowun Batang", css: [FS5 + "gowun-batang/400.css"] },
  // 字体档位：Ibm Plex Mono（mono · 开源字体）
  { key: "ibm-plex-mono", label: "Ibm Plex Mono", note: "mono · 开源字体", cat: "mono", family: "Ibm Plex Mono", css: [FS5 + "ibm-plex-mono/400.css"] },
  // 字体档位：Ibm Plex Sans（sans-en · 开源字体）
  { key: "ibm-plex-sans", label: "Ibm Plex Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Ibm Plex Sans", css: [FS5 + "ibm-plex-sans/400.css"] },
  // 字体档位：Jetbrains Mono（mono · 开源字体）
  { key: "jetbrains-mono", label: "Jetbrains Mono", note: "mono · 开源字体", cat: "mono", family: "Jetbrains Mono", css: [FS5 + "jetbrains-mono/400.css"] },
  // 字体档位：Lilita One（display · 开源字体）
  { key: "lilita-one", label: "Lilita One", note: "display · 开源字体", cat: "display", family: "Lilita One", css: [FS5 + "lilita-one/400.css"] },
  // 字体档位：Nanum Myeongjo（jp · 开源字体）
  { key: "nanum-myeongjo", label: "Nanum Myeongjo", note: "jp · 开源字体", cat: "jp", family: "Nanum Myeongjo", css: [FS5 + "nanum-myeongjo/400.css"] },
  // 字体档位：Open Sans（sans-en · 开源字体）
  { key: "open-sans", label: "Open Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Open Sans", css: [FS5 + "open-sans/400.css"] },
  // 字体档位：Overpass Mono（mono · 开源字体）
  { key: "overpass-mono", label: "Overpass Mono", note: "mono · 开源字体", cat: "mono", family: "Overpass Mono", css: [FS5 + "overpass-mono/400.css"] },
  // 字体档位：Playfair Display（display · 开源字体）
  { key: "playfair-display", label: "Playfair Display", note: "display · 开源字体", cat: "display", family: "Playfair Display", css: [FS5 + "playfair-display/400.css"] },
  // 字体档位：Pt Mono（mono · 开源字体）
  { key: "pt-mono", label: "Pt Mono", note: "mono · 开源字体", cat: "mono", family: "Pt Mono", css: [FS5 + "pt-mono/400.css"] },
  // 字体档位：Roboto Mono（mono · 开源字体）
  { key: "roboto-mono", label: "Roboto Mono", note: "mono · 开源字体", cat: "mono", family: "Roboto Mono", css: [FS5 + "roboto-mono/400.css"] },
  // 字体档位：Source Sans 3（sans-en · 开源字体）
  { key: "source-sans-3", label: "Source Sans 3", note: "sans-en · 开源字体", cat: "sans-en", family: "Source Sans 3", css: [FS5 + "source-sans-3/400.css"] },
  // 字体档位：Source Serif 4（serif-en · 开源字体）
  { key: "source-serif-4", label: "Source Serif 4", note: "serif-en · 开源字体", cat: "serif-en", family: "Source Serif 4", css: [FS5 + "source-serif-4/400.css"] },
  // 字体档位：Titillium Web（sans-en · 开源字体）
  { key: "titillium-web", label: "Titillium Web", note: "sans-en · 开源字体", cat: "sans-en", family: "Titillium Web", css: [FS5 + "titillium-web/400.css"] },
  // 字体档位：Ubuntu（sans-en · 开源字体）
  { key: "ubuntu", label: "Ubuntu", note: "sans-en · 开源字体", cat: "sans-en", family: "Ubuntu", css: [FS5 + "ubuntu/400.css"] },
  // 字体档位：Zcool Kuaile（sans-en · 开源字体）
  { key: "zcool-kuaile", label: "Zcool Kuaile", note: "sans-en · 开源字体", cat: "sans-en", family: "Zcool Kuaile", css: [FS5 + "zcool-kuaile/400.css"] },
  // 字体档位：Inter（sans-en · 开源字体）
  { key: "inter", label: "Inter", note: "sans-en · 开源字体", cat: "sans-en", family: "Inter", css: [FS5 + "inter/400.css"] },
  // 字体档位：Work Sans（sans-en · 开源字体）
  { key: "work-sans", label: "Work Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Work Sans", css: [FS5 + "work-sans/400.css"] },
  // 字体档位：Mulish（sans-en · 开源字体）
  { key: "mulish", label: "Mulish", note: "sans-en · 开源字体", cat: "sans-en", family: "Mulish", css: [FS5 + "mulish/400.css"] },
  // 字体档位：Karla（sans-en · 开源字体）
  { key: "karla", label: "Karla", note: "sans-en · 开源字体", cat: "sans-en", family: "Karla", css: [FS5 + "karla/400.css"] },
  // 字体档位：Fira Sans（sans-en · 开源字体）
  { key: "fira-sans", label: "Fira Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Fira Sans", css: [FS5 + "fira-sans/400.css"] },
  // 字体档位：Archivo（sans-en · 开源字体）
  { key: "archivo", label: "Archivo", note: "sans-en · 开源字体", cat: "sans-en", family: "Archivo", css: [FS5 + "archivo/400.css"] },
  // 字体档位：Catamaran（sans-en · 开源字体）
  { key: "catamaran", label: "Catamaran", note: "sans-en · 开源字体", cat: "sans-en", family: "Catamaran", css: [FS5 + "catamaran/400.css"] },
  // 字体档位：Chivo（sans-en · 开源字体）
  { key: "chivo", label: "Chivo", note: "sans-en · 开源字体", cat: "sans-en", family: "Chivo", css: [FS5 + "chivo/400.css"] },
  // 字体档位：Epilogue（sans-en · 开源字体）
  { key: "epilogue", label: "Epilogue", note: "sans-en · 开源字体", cat: "sans-en", family: "Epilogue", css: [FS5 + "epilogue/400.css"] },
  // 字体档位：Lexend（sans-en · 开源字体）
  { key: "lexend", label: "Lexend", note: "sans-en · 开源字体", cat: "sans-en", family: "Lexend", css: [FS5 + "lexend/400.css"] },
  // 字体档位：Figtree（sans-en · 开源字体）
  { key: "figtree", label: "Figtree", note: "sans-en · 开源字体", cat: "sans-en", family: "Figtree", css: [FS5 + "figtree/400.css"] },
  // 字体档位：Public Sans（sans-en · 开源字体）
  { key: "public-sans", label: "Public Sans", note: "sans-en · 开源字体", cat: "sans-en", family: "Public Sans", css: [FS5 + "public-sans/400.css"] },
  // 字体档位：Red Hat Text（sans-en · 开源字体）
  { key: "red-hat-text", label: "Red Hat Text", note: "sans-en · 开源字体", cat: "sans-en", family: "Red Hat Text", css: [FS5 + "red-hat-text/400.css"] },
// 字体档位表结束
];
// 读取当前 UI 字体 key（非法值回退 system）
function getFont() {
  // 取存储值（缺省默认字体）
  const v = readRaw(FONT_KEY, DEFAULT_FONT);
  // 合法档位才返回，否则回退默认
  return FONT_OPTS.some((o) => o.key === v) ? v : DEFAULT_FONT;
// getFont 函数体结束
}
// 字体 key → font-family 字符串（含 BASE_FONT_STACK 兜底）
function getFontFamily(key) {
  // 未传 key 时用当前字体，找不到回退第一档
  const opt = FONT_OPTS.find((o) => o.key === (key || getFont())) || FONT_OPTS[0];
  // 有自定义字体族则拼上基础栈兜底
  return opt.family ? `${opt.family}, ${BASE_FONT_STACK}` : BASE_FONT_STACK;
// getFontFamily 函数体结束
}
// 注入字体 CSS <link>（按 cssKey 去重，避免重复加载）
function injectCss(url) {
  // 字体 CSS 容器元素 id
  const ID = "whbis-font-css";
  // 取容器，不存在则惰性创建
  const host = document.getElementById(ID) || (() => {
    // 创建容器元素
    const h = document.createElement("div");
    // 设置容器 id
    h.id = ID;
    // 容器不参与布局
    h.style.display = "none";
    // 挂到 head 上
    document.head.appendChild(h);
    // 返回容器
    return h;
  // 容器惰性创建结束
  })();
  // 同一 URL 已注入过则跳过
  if (host.querySelector(`link[data-h="${cssKey(url)}"]`))
    // 直接返回
    return;
  // 创建 link 元素
  const link = document.createElement("link");
  // 声明为样式表
  link.rel = "stylesheet";
  // 指向字体 CSS 地址
  link.href = url;
  // 记录短哈希，供去重选择器使用
  link.dataset.h = cssKey(url);
  // 插入容器（display:none，不影响渲染但会加载）
  host.appendChild(link);
// injectCss 函数体结束
}
// URL → 短哈希 key（用于 <link data-h> 去重）
function cssKey(url) {
  // 哈希初值
  let h = 0;
  // 逐字符滚动
  for (let i = 0; i < url.length; i++)
    // 31 进制滚动哈希，保持 32 位无符号
    h = h * 31 + url.charCodeAt(i) >>> 0;
  // 36 进制短串，加 f 前缀避免以数字开头
  return "f" + h.toString(36);
// cssKey 函数体结束
}
// 应用字体：注入 CSS + 设置 --app-font 变量
function applyFont(key) {
  // 非浏览器环境可能没有 document
  try {
    // 解析字体档位（找不到回退第一档）
    const opt = FONT_OPTS.find((o) => o.key === (key || getFont())) || FONT_OPTS[0];
    // 注入该档位所需的字体 CSS
    opt.css.forEach(injectCss);
    // 写入全局字体变量
    document.documentElement.style.setProperty("--app-font", getFontFamily(key));
  // 异常分支
  } catch (e) {
  // 忽略异常
  }
// applyFont 函数体结束
}
// 设置字体（存储 + 应用），仅合法 key 生效，返回实际字体
function setFont(key) {
  // 仅合法 key 才落盘并应用
  if (FONT_OPTS.some((o) => o.key === key)) {
    // 落盘
    writeRaw(FONT_KEY, key);
    // 立即应用
    applyFont(key);
  // 合法分支结束
  }
  // 返回实际生效字体
  return getFont();
// setFont 函数体结束
}
// 预载字体 CSS：默认首屏 20 档 + 当前档，避免 300 档全量注入过多 <link>
function ensureFontPreviews(opts) {
  // 300 档全量预载会注入 600+ 个 <link>；改为只预载传入档位或首屏 20 档 + 当前档。
  try {
    // 传了档位就预载传入项，否则只预载首屏 20 档
    const list = Array.isArray(opts) && opts.length ? opts : FONT_OPTS.slice(0, 20);
    // 当前选中档位
    const cur = FONT_OPTS.find((o) => o.key === getFont());
    // 当前档位不在列表里则补上
    if (cur && !list.some((o) => o.key === cur.key)) list.push(cur);
    // 逐档逐条注入 CSS
    list.forEach((o) => o.css.forEach(injectCss));
  // 异常分支
  } catch (e) {
  // 忽略异常
  }
// ensureFontPreviews 函数体结束
}
// 模拟站牌开关读取（布尔语义兼容 true/"true"/1/"1"）
const SIGNBOARD_KEY = "whbis:sim-signboard";
// 读取模拟站牌开关
function getSimSignboard() {
  // 原始存储值
  const v = readRaw(SIGNBOARD_KEY, false);
  // 兼容布尔与字符串 / 数字形态
  return v === true || v === "true" || v === 1 || v === "1";
// getSimSignboard 函数体结束
}
// 设置模拟站牌开关
function setSimSignboard(on) {
  // 归一为布尔后落盘
  writeRaw(SIGNBOARD_KEY, !!on);
  // 返回生效值
  return getSimSignboard();
// setSimSignboard 函数体结束
}
// 最少站点数模式开关（布尔语义同上）
const MIN_MODE_KEY = "whbis:min-stops-mode";
// 读取最少站点数模式
function getMinStopsMode() {
  // 原始存储值
  const v = readRaw(MIN_MODE_KEY, false);
  // 兼容布尔与字符串 / 数字形态
  return v === true || v === "true" || v === 1 || v === "1";
// getMinStopsMode 函数体结束
}
// 设置最少站点数模式
function setMinStopsMode(on) {
  // 归一为布尔后落盘
  writeRaw(MIN_MODE_KEY, !!on);
  // 返回生效值
  return getMinStopsMode();
// setMinStopsMode 函数体结束
}
// 高德 Key 读写（存储为逗号分隔的 key,secret 字符串）
const AMAP_KEY_KEY = "whbis:amap-key";
// 读取高德 Key
function getAmapKey() {
  // 转字符串去空格（无值时为空串）
  return String(readRaw(AMAP_KEY_KEY, "") || "").trim();
// getAmapKey 函数体结束
}
// 设置高德 Key
function setAmapKey(key) {
  // 入参归一为去空格字符串
  const v = String(key == null ? "" : key).trim();
  // 落盘
  writeRaw(AMAP_KEY_KEY, v);
  // 返回生效值
  return v;
// setAmapKey 函数体结束
}
// 高德 key/secret 对：按逗号拆分存储值
function getAmapKeyPair() {
  // 取原始存储串
  const v = getAmapKey();
  // 兼容中英文逗号拆分
  const parts = String(v).split(/[,，]/);
  // 返回拆分结果
  return {
    // 前半段为 Web 端 JS API Key
    key: (parts[0] || "").trim(),
    // 其余部分合并为安全密钥
    secret: (parts.slice(1).join(",") || "").trim()
  // 返回对结束
  };
// getAmapKeyPair 函数体结束
}
// 设置高德 key/secret 对
function setAmapKeyPair(key, secret) {
  // Key 归一
  const k = String(key == null ? "" : key).trim();
  // 密钥归一
  const s = String(secret == null ? "" : secret).trim();
  // 有密钥则拼成 key,secret，否则只存 key
  return setAmapKey(s ? `${k},${s}` : k);
// setAmapKeyPair 函数体结束
}
// 高德配额用量：按天计数，今天日期为 key
const AMAP_USAGE_KEY = "whbis:amap-usage";
// 当前日期字符串
function todayStr() {
  // 取当前时间
  const d = /* @__PURE__ */ new Date();
  // 两位补零工具
  const p = (n) => String(n).padStart(2, "0");
  // 拼成 YYYY-MM-DD
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
// todayStr 函数体结束
}
// 读取今日高德用量
function getAmapUsageToday() {
  // 原始记录
  let v = null;
  // 读取可能抛错
  try {
    // 同步读取
    v = uni.getStorageSync(AMAP_USAGE_KEY);
    // 字符串形态尝试解析
    if (typeof v === "string")
      // 解析 JSON
      v = JSON.parse(v);
  // 读取异常分支
  } catch (e) {
    // 脏数据按无记录处理
    v = null;
  // catch 函数体结束
  }
  // 非当天记录一律视为 0
  if (!v || typeof v !== "object" || v.date !== todayStr())
    // 返回 0
    return 0;
  // 计数值转数字
  const n = Number(v.count);
  // 非法计数归一为 0
  return Number.isFinite(n) && n > 0 ? n : 0;
// getAmapUsageToday 函数体结束
}
// 今日高德用量 +1
function bumpAmapUsage() {
  // 今日计数 +1
  const n = getAmapUsageToday() + 1;
  // 以当天日期为键落盘
  writeRaw(AMAP_USAGE_KEY, { date: todayStr(), count: n });
  // 返回新计数
  return n;
// bumpAmapUsage 函数体结束
}
// 高德 Web 端 Cookie（免 Key 方案的会话 Cookie，留空回退到仓库 Secrets）
const AMAP_WEB_COOKIE_KEY = "whbis:amap-web-cookie";
// 读取高德 Web Cookie
function getAmapWebCookie() {
  // 转为去空格字符串（无值为空串）
  return String(readRaw(AMAP_WEB_COOKIE_KEY, "") || "").trim();
// getAmapWebCookie 函数体结束
}
// 设置高德 Web Cookie
function setAmapWebCookie(cookie) {
  // 入参归一
  const v = String(cookie == null ? "" : cookie).trim();
  // 落盘
  writeRaw(AMAP_WEB_COOKIE_KEY, v);
  // 返回生效值
  return v;
// setAmapWebCookie 函数体结束
}
// 构建 AMAP_WEB_COOKIE 的 JSON 配置文本（含安全提示注释）
function buildAmapCookieConfig(cookie) {
  // 序列化配置对象
  return JSON.stringify({
    // Cookie 值（去首尾空白）
    cookie: String(cookie == null ? "" : cookie).trim(),
    // 使用说明与安全提示
    note: "\u514D Key \u65B9\u6848\u7684\u9AD8\u5FB7\u7F51\u9875\u4F1A\u8BDD Cookie\u3002Actions \u8BFB\u53D6\u6B64\u6587\u4EF6\u7684 cookie \u5B57\u6BB5\u6CE8\u5165 AMAP_WEB_COOKIE\uFF1B\u7559\u7A7A\u5219\u56DE\u9000\u5230\u4ED3\u5E93 Secrets\u3002\u8BF7\u52FF\u63D0\u4EA4\u4ED6\u4EBA Cookie\u3002"
  // 两空格缩进，便于人工编辑
  }, null, 2);
// buildAmapCookieConfig 函数体结束
}
// 具名导出块
export {
  // 强调色预设色板
  ACCENT_PRESETS,
  // 基础字体栈
  BASE_FONT_STACK,
  // 复制模式选项
  COPY_MODE_OPTS,
  // 默认强调色
  DEFAULT_ACCENT,
  // 默认字体档位
  DEFAULT_FONT,
  // 字体档位表
  FONT_OPTS,
  // 刷新间隔合法档位
  REFRESH_DEFAULT_OPTS,
  // 刷新间隔下拉选项
  REFRESH_OPTS,
  // 主题选项
  SKIN_OPTS,
  // 当前强调色的 rgba 字符串
  accentRgba,
  // 从强调色派生 CSS 变量色阶
  accentScale,
  // 应用强调色
  applyAccent,
  // 应用字体
  applyFont,
  // 应用主题
  applySkin,
  // 构建高德 Cookie 配置文本
  buildAmapCookieConfig,
  // 高德配额计数 +1
  bumpAmapUsage,
  // 按页预载字体 CSS
  ensureFontPreviews,
  // 读取强调色
  getAccent,
  // 读取高德 Key
  getAmapKey,
  // 读取高德 key/secret 对
  getAmapKeyPair,
  // 读取今日高德用量
  getAmapUsageToday,
  // 读取高德 Web Cookie
  getAmapWebCookie,
  // 读取复制模式
  getCopyMode,
  // 读取账号显示名
  getDisplayName,
  // 读取字体档位
  getFont,
  // 字体档位转 font-family
  getFontFamily,
  // 读取最少站点数模式
  getMinStopsMode,
  // 读取默认刷新间隔（旧名别名）
  getRefreshDefault,
  // 读取刷新间隔
  getRefreshSec,
  // 读取会话有效期（来自 auth）
  getSessionDays,
  // 读取模拟站牌开关
  getSimSignboard,
  // 读取主题
  getSkin,
  // 订阅复制模式变化
  onCopyModeChange,
  // 订阅刷新间隔变化
  onRefreshSecChange,
  // 预览强调色（不落盘）
  previewAccent,
  // 解析后的主题
  resolvedSkin,
  // 设置强调色
  setAccent,
  // 设置高德 Key
  setAmapKey,
  // 设置高德 key/secret 对
  setAmapKeyPair,
  // 设置高德 Web Cookie
  setAmapWebCookie,
  // 设置复制模式
  setCopyMode,
  // 设置账号显示名
  setDisplayName,
  // 设置字体
  setFont,
  // 设置最少站点数模式
  setMinStopsMode,
  // 设置默认刷新间隔（旧名别名）
  setRefreshDefault,
  // 设置刷新间隔
  setRefreshSec,
  // 设置会话有效期（来自 auth）
  setSessionDays,
  // 设置模拟站牌开关
  setSimSignboard,
  // 设置主题
  setSkin,
  // 监听系统主题（预留）
  watchSystemSkin
// 导出块结束
};
