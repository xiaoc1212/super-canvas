# 超级画板 (Super Canvas)

本地优先的自由画布工作区：原生画布文字（`T`）、类似 Fences 的网格吸附与自动避让、自由拖拽布局、分组框、思维导图、手写批注。  
技术栈为 Electron + React + Vite + TypeScript + Tailwind CSS。

👉 **[立即在线体验（GitHub Pages 浏览器预览版）](https://xiaoc1212.github.io/super-canvas/)**

> 在线预览版无需安装，打开即可体验全部核心画布交互，数据保存在你自己的浏览器本地（`localStorage`）。完整桌面版额外支持本机独立数据文件、自动快照备份与网页封面预览抓取。

![超级画板界面预览](docs/preview.png)

## 运行

环境要求：Node.js。首次使用先执行 `npm install`。

| 用途 | 命令 |
|---|---|
| 桌面开发版（日常使用） | 双击 `启动打包盒.bat`，或 `npm run electron:dev` |
| 仅浏览器调试 | `npm run dev`，地址 `http://127.0.0.1:3333` |
| 打包 Windows 便携版 | `npm run electron:build`，输出到 `output/electron-dist/` |

## 提交前检查

```bash
npm test
npm run typecheck
npm run build
```

## 数据安全

- 输入停顿约半秒自动保存，连续输入时最多每 3 秒保存一次，关窗前会再保存一次。
- 每天自动备份一次，保留最近 14 天。入口在左侧栏底部的“备份与恢复”。
- 删除的文件夹和项目进入回收站，保留 30 天，最多 50 项。
- 存档无法读取时停止自动保存，原文件会另存一份，再由你选择备份恢复。
- 网址的标题、预览图和图标只获取一次，存放在数据目录；网站没有预览图时，会用不带登录信息的后台窗口截图。点卡片上的刷新按钮可重新获取。
- 桌面版运行时不要执行 `npm run dev`，脚本检测到后会停止启动。

## 目录

| 路径 | 内容 |
|---|---|
| `App.tsx`、`index.tsx`、`index.css` | 应用入口与全局样式 |
| `boardLayout.ts`、`types.ts`、`constants.ts` | 布局算法、数据类型、常量 |
| `components/` | 界面组件；`canvas/` 为画布引擎，`cards/` 为卡片编辑器，`ui/` 为基础控件 |
| `store/` | 项目数据、画板动作、外部操控桥 |
| `electron/` | 主进程、预加载脚本、图片资产、链接预览 |
| `utils/` | 音效、偏好设置等小工具 |
| `tests/` | 单元测试 |
| `docs/` | 诊断报告与优化记录 |

## 数据与外部操控

- 用户数据保存在 `%APPDATA%\super-canvas\data\`，与程序文件分离。
- 内置 AI 聊天面板已下线。外部工具通过本机接口 `/api/harness/`（`status`、`snapshot`、`actions`）操控画板，
  实际地址记录在上述目录的 `harness-endpoint.json`。
