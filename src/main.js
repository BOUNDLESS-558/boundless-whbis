// 导入 Vue 的 SSR 应用工厂函数（多行 import 起）
import {
	// createSSRApp 工厂（import 内部，不单独注释）
	createSSRApp
// 多行 import 结束（from vue）
} from "vue";
// 导入根组件 App
import App from "./App.vue";

// 创建并导出应用实例（uni-app H5 入口约定）
export function createApp() {
	// 用根组件 App 创建 SSR 应用实例
	const app = createSSRApp(App);
	// 返回 uni-app 约定的应用容器对象
	return {
		// 暴露 app 实例供 uni-app 挂载
		app,
	// 返回对象结束
	};
// createApp 函数体结束
}
