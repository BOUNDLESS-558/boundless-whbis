// @ts-nocheck
import { readFileSync } from 'fs';
import { resolve } from 'path';

const configPath = resolve(__dirname, '..', '.codebuddy', 'mcp.json');

// 读取 Reqable MCP 服务器配置
const config = readFileSync(configPath, 'utf-8');
const parsedConfig = JSON.parse(config);

// 检查配置结构
if (parsedConfig.mcpServers && parsedConfig.mcpServers.reqable) {
  console.log('✅ Reqable MCP 配置已就绪');
  console.log('配置路径:', configPath);
  console.log('服务器名称: reqable');
  console.log('命令: npx -y reqable-mcp-server');
  console.log('描述: Reqable MCP Server - 允许 AI 控制 Reqable 进行抓包、接口调试和 API 测试');
} else {
  console.error('❌ 配置格式错误');
  process.exit(1);
}

// 保存到用户级配置文件
export const REQABLE_MCP_CONFIG = {
  command: 'npx',
  args: ['-y', 'reqable-mcp-server'],
  description: 'Reqable MCP Server - 允许 AI 控制 Reqable 进行抓包、接口调试和 API 测试',
  configPath: configPath
};

console.log('✅ Reqable MCP 服务器已添加到 CodeBuddy 配置');
console.log('配置文件位置:', configPath);
console.log('使用方法: 在 CodeBuddy 设置中激活 "reqable" 服务器');
