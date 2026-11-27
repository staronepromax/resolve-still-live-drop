# Resolve Still Live Drop

[![License: MIT](https://img.shields.io/badge/License-MIT-orange.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-blue.svg)](#一键安装)
[![DaVinci Resolve](https://img.shields.io/badge/DaVinci%20Resolve%20Studio-19.0.2%2B%20%2F%2020-red.svg)](#环境要求)

**达芬奇静帧实时拖拽工作流插件（跨平台 macOS & Windows 原生 Workflow Integration）**。  
采用 **Apple Liquid Glass（暗色液态玻璃）** 视觉风格，默认置顶悬浮于 DaVinci Resolve Studio 内部。在 Color 页面抓静帧后，自动通过达芬奇原生色彩管线零偏色导出 JPG、瞬时清理 `.drx`、自动写入剪贴板，并支持直接从网格向外拖拽到微信、飞书、Discord、Finder、Windows 资源管理器、Eagle 或浏览器。

---

## 核心特性

- **零外部依赖**：原生运行在 DaVinci Resolve Studio 内置的 Electron 运行时中，无需安装 Python 或配置环境变量。
- **后台实时抓取 & 零色差导出**：后台 0.8s 持续刷新监听，调用达芬奇原生 `ExportStills` 导出管线（Rec.709 / P3 / RCM / ACES 零色差），自动删除伴生 `.drx`，仅显示打开插件后新抓取的静帧并按**最新优先**排在网格最前。
- **跨平台系统级向外拖拽**：任意网格卡片按住即可直接拖出到系统外部软件，同时默认自动复制图片到系统剪贴板（`Cmd+V` / `Ctrl+V` 直接粘贴）。
- **Apple Liquid Glass 深色 / 浅色双主题 & `still` 悬浮挂起**：默认深邃暗色（适配调色间暗场）并始终置顶悬浮；右下角支持一键切换深色/浅色液态玻璃外观；点击右上角「挂起」缩小为小巧的 `still` 液态玻璃胶囊挂在达芬奇窗口上。
- **框选多选复制 & 右键确认清空**：在网格空白处鼠标框选（或 `Cmd/Ctrl + 点击` / `Cmd/Ctrl + A`）即可多选静帧并自动批量复制为系统文件对象（弹窗提示「已经复制所选内容」），也支持多选直接批量拖出；右键点击可弹出「删除所有」并经二次确认安全清空。
- **自定义缓存目录**：支持在顶部工具栏下方一键更改/恢复默认/打开缓存目录（持久化保存；清空与 3 天过期清理仅作用于插件生成的 `still_*` 文件，不误删其他文件）。

---

## 环境要求

1. **DaVinci Resolve Studio**（19.0.2+ 或 20；免费版不支持第三方 Workflow Integration 插件）。
2. 开启本地脚本权限：`Preferences > System > General > External scripting using` -> 选择 **`Local`** 并重启 Resolve。

---

## 一键安装

下载本仓库 `dist/` 目录中的 [`Resolve-Still-Live-Drop-v1.3.0-Mac-Win.zip`](dist/Resolve-Still-Live-Drop-v1.3.0-Mac-Win.zip) 并**完整解压**：

- **macOS**：双击 `Install_macOS.command`（首次若提示未验证开发者，右键点一次「打开」即可），确认 Touch ID / 系统密码弹窗即完成安装。
- **Windows**：双击 `Install_Windows.bat`，在自动弹出的 UAC 管理员窗口点「是」即完成安装。

> 安装脚本会自动从本机已安装的 DaVinci Resolve 官方 SDK 目录同步对应系统与架构的 `WorkflowIntegration.node`，确保零 ABI 兼容问题。

---

## 使用方法

1. 重启 DaVinci Resolve Studio，打开工程并进入 **Color** 页面。
2. 顶部菜单点击：`Workspace > Workflow Integrations > Resolve Still Live Drop`。
3. 抓取静帧：
   - **macOS**：`Option + Command + G`
   - **Windows**：`Ctrl + Alt + G`
4. 直接按住网格里的静帧拖出，或直接 `Cmd+V` / `Ctrl+V` 粘贴发送。

---

## 关于作者

- **GitHub 仓库**：[https://github.com/staronepromax/resolve-still-live-drop](https://github.com/staronepromax/resolve-still-live-drop)
- **B站主页**：[https://space.bilibili.com/266903728](https://space.bilibili.com/266903728)
- **小红书主页**：[https://xhslink.cn/o/2f60vrvqXfY](https://xhslink.cn/o/2f60vrvqXfY)
- **微信**：`G77712356`

本项目基于 [MIT License](LICENSE) 开源，欢迎 Star、Fork 与反馈建议！
