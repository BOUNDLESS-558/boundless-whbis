// @ts-nocheck — 纯 JS 语义（无类型标注）：Vite 与 CI/Node 20 均可直接 import
// ───────────────────────────────────────────────────────────────
// generate-brands.mjs：从 bus-number-map.json 的车型号自动生成 bus-brand-map.json
// ───────────────────────────────────────────────────────────────
import { readFile, writeFile } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

// 自动推导项目根目录：脚本所在目录的上一级
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const MAP_PATH = join(ROOT, 'src/static/data/bus-number-map.json');
const BRAND_PATH = join(ROOT, 'src/static/data/bus-brand-map.json');

// 车型号 → 品牌名映射规则
// 条件匹配：modelName.startsWith(prefix) 或包含特定词
function inferBrand(modelName) {
  if (!modelName) return '未知';

  const name = String(modelName).trim();

  // 武汉客车（WH 前缀，如 WH6110BEV / WH6851GBEV）
  if (name.startsWith('WH')) {
    return '武汉客车';
  }

  // 金龙（含 XMQ、XML 等前缀）
  if (
    ['XML', 'XMQ', 'XQ', 'XQD', 'XMA', 'XQD',
      'PA', 'PAO', 'PZ', 'KMC'].some(p => name.startsWith(p))
  ) {
    return '金龙';
  }

  // 宇通（ZK、UT、YT 等）
  if (
    ['ZK', 'UT', 'YT', 'ZZK', 'ZL', 'ZC'].some(p => name.startsWith(p))
  ) {
    return '宇通';
  }

  // 比亚迪（BYD 全系列）
  if (name.startsWith('BYD') || name.startsWith('BBYD')) {
    return '比亚迪';
  }

  // 安凯（HFF、AK、GR 前缀）
  if (['HFF', 'AK', 'YBG', 'GR'].some(p => name.startsWith(p))) {
    return '安凯';
  }

  // 舒兰（SGK、SK、SKG、SKC、SLE）
  if (
    ['SGK', 'SK', 'SKG', 'SKC', 'SLE'].some(p => name.startsWith(p))
  ) {
    return '舒兰';
  }

  // 福田（BJ、BJQ、BJB、BD 等）
  if (
    ['BJ', 'BJQ', 'BJB', 'BD', 'BD-', 'BJ1'].some(p => name.startsWith(p))
  ) {
    return '福田';
  }

  // 南京金龙（NJL、NJ、NJZ、NMR、NIX、NAZ）
  if (
    ['NJL', 'NJ', 'NJZ', 'NMR', 'NIX', 'NAZ'].some(p => name.startsWith(p))
  ) {
    return '南京金龙';
  }

  // 大连（DKZ、DLB、DHZ、DHG、DL）
  if (
    ['DKZ', 'DLB', 'DHZ', 'DHG', 'DL'].some(p => name.startsWith(p))
  ) {
    return '大连';
  }

  // 神龙（FD、FDF、FRLG、FDQ）
  if (
    ['FD', 'FDF', 'FRLG', 'FDQ'].some(p => name.startsWith(p))
  ) {
    return '神龙';
  }

  // 小康（KZ、KVT）
  if (['KZ', 'KVT'].some(p => name.startsWith(p))) {
    return '小康';
  }

  // 亚星（PT、PTQ）
  if (['PT', 'PTQ'].some(p => name.startsWith(p))) {
    return '亚星';
  }

  // 雷驰（LDT、LDM）
  if (['LDT', 'LDM', 'LX'].some(p => name.startsWith(p))) {
    return '雷驰';
  }

  // 东风（SUM、SDZ、SZD、DF）
  if (
    ['SUM', 'SDZ', 'SZD', 'DF'].some(p => name.startsWith(p))
  ) {
    return '东风';
  }

  // 湖通（HHT、HK）
  if (['HHT', 'HK'].some(p => name.startsWith(p))) {
    return '湖通';
  }

  // 恒安（HA、HEB）
  if (['HA', 'HEB'].some(p => name.startsWith(p))) {
    return '恒安';
  }

  // 敏特（MC、MCB）
  if (['MC', 'MCB'].some(p => name.startsWith(p))) {
    return '敏特';
  }

  // 依维柯（JYY、JY）
  if (['JYY', 'JY'].some(p => name.startsWith(p))) {
    return '依维柯';
  }

  // 长安（GM、GMV）
  if (['GM', 'GMV'].some(p => name.startsWith(p))) {
    return '长安';
  }

  // 摩能（M、ML、MQ）
  if (['M', 'ML', 'MQ'].some(p => name.startsWith(p))) {
    return '摩能';
  }

  // 凯马（KAZ）
  if (['KAZ'].some(p => name.startsWith(p))) {
    return '凯马';
  }

  // 海格（HS）
  if (['HS'].some(p => name.startsWith(p))) {
    return '海格';
  }

  // 九龙（JW、JWTC、ZC）
  if (['JW', 'JWTC', 'ZC'].some(p => name.startsWith(p))) {
    return '九龙';
  }

  // 未知车型
  return '未知';
}

async function main() {
  // 读取模型映射表
  const rawData = await readFile(MAP_PATH, 'utf-8');
  const { byFull } = JSON.parse(rawData);

  // 收集所有唯一的 model 字符串
  const models = new Set();
  for (const v of Object.values(byFull)) {
    if (v && v.model) models.add(v.model);
  }

  // 生成品牌映射表
  const brandMap = {};
  for (const model of models) {
    brandMap[model] = inferBrand(model);
  }

  // 写入文件
  await writeFile(BRAND_PATH, JSON.stringify(brandMap, null, 2), 'utf-8');

  console.log(`生成 ${models.size} 条车型 - 品牌映射到 ${BRAND_PATH}`);
  console.log(`示例：${JSON.stringify(brandMap, null, 2).slice(0, 500)}...`);
}

main().catch(e => {
  console.error('Error:', e);
  process.exit(1);
});
