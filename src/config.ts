/**
 * 应用配置文件
 * 统一管理应用名称和其他全局配置
 */

export const APP_CONFIG = {
  /** 应用名称 */
  name: '物流运营分析系统',

  /** 应用名称首字母（用于 Logo） */
  nameInitial: '物',

  /** 应用描述 */
  description: '换氢模式 · 物流项目盈利测算与多能源对比分析',

  /** 版本号 */
  version: '2.15.0',

  /** 构建时间（构建时由 Vite 注入，界面用于判断是否加载到最新部署） */
  buildTime: typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : 'dev',
};

// Vite 在构建时注入的全局常量
declare const __BUILD_TIME__: string;

export default APP_CONFIG;
