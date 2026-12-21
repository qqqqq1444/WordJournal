# 单词手账 · 前端

React 19 + TypeScript + Vite + Tailwind CSS 4 + Framer Motion。

- 日常启动：在项目根目录运行 `run.bat`（FastAPI 同时托管构建产物）。
- 开发模式：根目录 `dev.bat`（本目录 `npm run dev`，代理 `/api`、`/media` 到 8010）。
- 构建：`npm run build`；检查：`npm run lint`。
- E2E：根目录 `e2e.bat`（需要本机 Edge 与 `playwright-core`）。

完整说明、架构、接口、性能与截图见根目录 [`../README.md`](../README.md)。
