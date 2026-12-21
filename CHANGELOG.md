# 更新日志

本项目的显著变更记录在此文件。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.1.0] - 2026-12-21

首个公开开源版本。

### 新增

- 本地 MobileNetV3 ImageNet-1k 图像分类（ONNX Runtime CPU，无需 PyTorch，权重约 21.9MB 随仓库提供），返回 Top-5 类别与置信度。
- 置信度阈值 `WJ_CLASSIFY_THRESHOLD`（默认 0.5）：Top-1 低于阈值时标记 `uncertain`，前端显示「无法确定」并仅给出候选参考，不硬猜。
- 识别结果新增 `label`、`predictions`（`id / label / cn / confidence`）与 `uncertain` 字段，缓存命中时同步恢复。
- 贴纸画布新增 `ClassifyPanel`：Top-5 列表、置信度条、点击打开词卡并收藏；分类结果不裁剪贴纸、不绘制 hover bbox。
- 开源工程文件：MIT `LICENSE`、`THIRD_PARTY_NOTICES.md`、Apache-2.0 许可全文、`CONTRIBUTING.md`、`SECURITY.md`、GitHub Actions CI、Issue/PR 模板、`.gitattributes`、`.editorconfig`。
- 新增基于公开授权的公交车测试照片（Pexels）与运行时生成的抽象图/纯色图/噪声图测试。

### 变更

- 默认 Provider 由 `local-yolo` 切换为 `local-classify`；旧的 YOLO11n 权重（AGPL-3.0）、检测代码与相关配置已移除。
- 中文标签改为参考 Apache-2.0 的 ImageNet 中文标签表，按索引逐项对照权重 `id2label` 并人工校订，1000 类全部有中文释义；修正了此前按英文包含匹配造成的误译（如 `cup` 曾被译为「刺猬」）。
- 真实照片改为分类结果面板；3 张内置示例场景图（书桌、咖啡馆、公园）仍返回 8 个演示词条与贴纸网格（标注为演示数据）。
- 更新 README、`.env.example` 与测试，补充模型下载地址、缓存位置、启动方式与 5 图实测结果。

### 测试

- 后端 pytest 12 项通过（含 Top-5、置信度降序、不确定态、缓存恢复、低置信度词条收藏、纯色图不确定、Provider 失败降级）。
- 前端 oxlint 0 warning，`tsc -b` 与 `vite build` 通过。
- Playwright E2E 21 项断言通过（桌面端 14 项 + 移动端 7 项，覆盖示例场景完整流程与真实照片分类 Top-5 / 无法确定态），0 条 console/page error。
