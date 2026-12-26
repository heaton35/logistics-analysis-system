<div align="center">

# 物流运营分析系统 · Logistics Operations Analysis System

**纯前端、零后端的物流业务测算与可视化分析工作台**

**A pure front-end, zero-backend workbench for logistics cost modeling & visual analytics**

[![Website](https://img.shields.io/badge/官网-simplewaycreative.com-7c3aed)](https://www.simplewaycreative.com)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-18-61DAFB)](https://react.dev/)

[English](#english) · [中文](#中文)

</div>

---

<a id="中文"></a>

## 🇨🇳 中文

### 项目简介

一个面向大宗物流/运输业务的测算分析工具：**无需后端、无需数据库、无需账号**，打开浏览器即可完成成本测算、能源方案对比、方案库管理与结果导出。数据全部保存在本机浏览器 localStorage，可从任意静态托管一键部署。

### 展示要点

- 🧮 **四类测算场景**：长途利润测算、LNG 对比、短驳利润测算、纯电短驳对比
- ⚡ **多能源口径**：氢能 / LNG / 柴油 / 纯电，能耗、单价、通行费减免均可配置
- 📊 **可视化分析**：ECharts 成本结构、KPI 明细、多方案横向对比
- 🗂️ **方案库管理**：多业务并存、模板一键导入、JSON 导入导出跨设备迁移
- 🗺️ **路线与地图**：高德 JS API 路线规划（Key 由用户在「系统设置」自行配置）
- 📄 **Excel 导出**：测算结果与明细一键导出（ExcelJS）
- 📱 **响应式**：桌面与移动端均可操作

### 技术栈

React 18 + TypeScript + Vite 5 · TDesign React · ECharts 6 · Tailwind CSS 3 · ExcelJS · react-router-dom v7

线上版本 v2.15.0，部署于 Cloudflare Pages（push `main` 自动构建）。

### 快速开始

```bash
npm install       # Node.js ≥ 20
npm run dev       # http://localhost:5173
npm run build     # 产物 dist/，纯静态，任意静态托管可用
```

> 内置示例方案均为**虚构演示数据**，不对应任何真实企业、线路或报价。

### 上游来源与致谢 / Upstream Credits

本项目遵守「标注上游来源」原则：

| 上游 | 许可 | 说明 |
| --- | --- | --- |
| CodeBuddy Web Agent 模板类脚手架 | MIT | 早期开发脚手架，其后端/Electron 残留已在开源前完全移除，当前系统为纯前端实现 |
| [React](https://github.com/facebook/react) | MIT | UI 框架 |
| [TDesign React](https://github.com/Tencent/tdesign-react) | MIT | 组件库 |
| [Apache ECharts](https://github.com/apache/echarts) | Apache-2.0 | 图表可视化 |
| [Vite](https://github.com/vitejs/vite) | MIT | 构建工具 |
| [ExcelJS](https://github.com/exceljs/exceljs) | MIT | Excel 导出 |
| [高德地图 JS API](https://lbs.amap.com/) | 服务条款 | 路线规划能力（用户自备 Key） |

### 许可与商业化

本项目采用 **AGPL-3.0-or-later**：你可以自由使用、修改和分发，但**衍生作品以及通过网络提供服务时必须同样以 AGPL 开源**，这与上游开源社区的惯例一致。

如需闭源商用（私有化部署、定制二次开发且不公开源码），可获取**商业授权**，详见 [COMMERCIAL-LICENSE.md](COMMERCIAL-LICENSE.md)。

### 作者与官网

**杰哥AI散修（[@heaton35](https://github.com/heaton35)）** · 独立 AI 应用开发者 · SIMPLEWAY 曦微
👉 **[www.simplewaycreative.com](https://www.simplewaycreative.com)** — 更多作品与项目案例；定制合作可邮件至 [280147440@qq.com](mailto:280147440@qq.com)

---

© 2026 SIMPLEWAY 曦微 · [陕ICP备19021088号](https://beian.miit.gov.cn/) · 代码按 AGPL-3.0-or-later 授权（商业授权另行协商）

---

<a id="english"></a>

## 🇬🇧 English

A pure front-end SPA for logistics cost modeling and visual analytics — **no backend, no database, no accounts**. All data stays in the browser's localStorage; deploy anywhere static hosting is available.

**Highlights**: four modeling scenarios (long-haul profit, LNG comparison, shuttle profit, EV shuttle comparison) · hydrogen/LNG/diesel/electric energy models · ECharts cost-structure & multi-scenario comparison · scenario library with JSON import/export · Amap route planning (bring your own key) · Excel export · responsive UI.

```bash
npm install       # Node.js >= 20
npm run dev       # http://localhost:5173
npm run build     # static output in dist/
```

> All built-in presets are **fictional demo data** and do not correspond to any real company, route, or pricing.

**License**: AGPL-3.0-or-later — derivative works and network-served versions must likewise be open-sourced under AGPL, consistent with upstream community practice. For closed-source commercial use, see [COMMERCIAL-LICENSE.md](COMMERCIAL-LICENSE.md).

**Author**: 杰哥AI散修 ([@heaton35](https://github.com/heaton35)) · Independent AI App Developer · SIMPLEWAY
👉 **[www.simplewaycreative.com](https://www.simplewaycreative.com)** · [280147440@qq.com](mailto:280147440@qq.com)
