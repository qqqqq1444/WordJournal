# 第三方资源与许可声明

本项目源代码以 [MIT License](LICENSE) 发布。下列随仓库分发或运行期使用的第三方资源遵循各自许可；它们不改变本项目代码的 MIT 许可。

## 1. 本地 CLIP ViT-B/32 零样本模型（MIT）

| 项目 | 说明 |
| --- | --- |
| 视觉权重 | `backend/models/clip_vision_q4.onnx`（63,642,858 字节，约 63.6MB） |
| SHA-256 | `0769eb1d2f6f68927bbfa6e5330df4c4c3c112f89cd43eae28baafa9e6bd34b4` |
| 文本向量 | `backend/models/clip_text_embeddings.npy`（819,328 字节，400×512 float32，L2 归一化） |
| 文本向量 SHA-256 | `620d5841f82c5ae098bfbf4edf411649c22d29a2aea3a34f9202933a6e137eeb` |
| 词表元数据 | `backend/models/clip_vocab.json`（6,412 字节，400 词顺序、模板、缩放系数与来源记录） |
| 词表元数据 SHA-256 | `ff7c0ef2a35fb1844dcb677d89f8dbb7fb1682704784550e8c591576d75d6af4` |
| 架构 / 上游模型 | CLIP ViT-B/32 视觉编码器（512 维图像向量），上游为 [openai/clip-vit-base-patch32](https://huggingface.co/openai/clip-vit-base-patch32) |
| ONNX 来源 | [Xenova/clip-vit-base-patch32](https://huggingface.co/Xenova/clip-vit-base-patch32)（模型卡标注 **MIT**），固定版本 `6b7c523703ae26e39be4b03774966f8571c7f523` 的 `onnx/vision_model_q4.onnx` |
| 国内镜像 | <https://hf-mirror.com/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523/onnx/vision_model_q4.onnx> |
| 官方地址 | <https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523/onnx/vision_model_q4.onnx> |
| 离线文本编码 | 词向量由 `tools/build_clip_embeddings.py` 离线生成：使用同一模型仓库的 tokenizer（`vocab.json` / `merges.txt`）与 `onnx/text_model_quantized.onnx`，按单一模板 `a photo of a {}.` 编码 400 个英文词并做 L2 归一化；分词器与文本模型仅用于离线生成，**不随仓库分发**，运行时不需要 |
| 本仓库内的处理 | 视觉权重仅重命名为 `clip_vision_q4.onnx`，未修改权重；`clip_text_embeddings.npy` 与 `clip_vocab.json` 为本项目生成的派生数据（词表来自项目自建 400 常用词种子）；预处理参数参考同仓库 `preprocessor_config.json`（224 最短边 / 中心裁 224 / CLIP mean-std） |
| 许可全文 | [licenses/CLIP-MIT.txt](licenses/CLIP-MIT.txt)（OpenAI CLIP MIT 文本，Copyright (c) 2021 OpenAI） |

## 2. U²-Netp 主体抠图模型（Apache-2.0）

| 项目 | 说明 |
| --- | --- |
| 文件 | `backend/models/u2netp.onnx`（4,574,861 字节，约 4.57MB） |
| SHA-256 | `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8` |
| 架构 | U²-Netp 轻量显著性目标检测网络（U²-Net 系列，Qin et al., *U2-Net: Going Deeper with Nested U-Structure for Salient Object Detection*） |
| ONNX 来源 | [nfa04/u2netp-onnx](https://huggingface.co/nfa04/u2netp-onnx)（模型卡标注 **Apache-2.0**），固定版本 `8e72726f035efc3d1918c96b020d536f2b69ba0c` 的 `u2netp.onnx` |
| 国内镜像 | <https://hf-mirror.com/nfa04/u2netp-onnx/resolve/8e72726f035efc3d1918c96b020d536f2b69ba0c/u2netp.onnx> |
| 官方地址 | <https://huggingface.co/nfa04/u2netp-onnx/resolve/8e72726f035efc3d1918c96b020d536f2b69ba0c/u2netp.onnx> |
| 本仓库内的处理 | 未修改权重；由 `backend/app/services/stickers.py` 在本地 CPU 运行，取显著性蒙版生成透明底、白边主体贴纸；找不到明显主体时回退整图圆角贴纸 |
| 许可全文 | [licenses/Apache-2.0.txt](licenses/Apache-2.0.txt) |

## 3. 测试图片（Pexels License）

`backend/tests/fixtures/bus.jpg`：

- 作品：*Toronto Public Transit Bus in Urban Setting*
- 作者：Ahnaf Piash（<https://www.pexels.com/@the-ahnafpiash/>）
- 来源：<https://www.pexels.com/photo/toronto-public-transit-bus-in-urban-setting-32533339/>
- 许可：[Pexels License](https://www.pexels.com/license/)（可免费使用与修改，无需署名；此处仍注明出处）
- 处理：仅下载 `w=1000` 版本，未做其他修改；用作 CLIP 分类与 U²-Netp 主体贴纸的单元测试夹具（当前输出 `bus` / 公交车，置信度约 0.71）。

其余测试图由 `backend/tests/test_api.py` 在运行时用 Pillow 生成，不含第三方素材。

## 4. 应用内示例场景图与图标

- `backend/seed/demo/*.jpg`（书桌一角 / 午后咖啡馆 / 公园散步）由 `tools/gen_demo.py` 使用 Pillow 本地绘制，随项目以 MIT 许可提供；对应 `demo_scenes.json` 中的演示词条与 bbox 坐标为本项目自制数据。
- `assets/icon.png`、`assets/icon.ico`、`frontend/public/favicon.svg` 为项目自制图标（`tools/gen_icon.py`）。界面图标来自 `lucide-react`（ISC License）。

## 5. 运行期依赖（不随仓库分发源码）

**后端**（`backend/requirements.txt`，由 pip 安装）：

| 依赖 | 许可 |
| --- | --- |
| FastAPI | MIT |
| Uvicorn | BSD-3-Clause |
| Pillow | HPND |
| NumPy | BSD-3-Clause |
| python-multipart | Apache-2.0 |
| aiosqlite | MIT |
| httpx | BSD-3-Clause |
| onnxruntime | MIT |
| pytest / pytest-asyncio（测试） | MIT / Apache-2.0 |

**前端**（`frontend/package-lock.json`，由 npm 安装）：React、React DOM、TanStack Query、TanStack Virtual、Zustand、clsx、Framer Motion、Vite、Tailwind CSS、oxlint、Playwright（`playwright-core`）等为 MIT；lucide-react 为 ISC；TypeScript 为 Apache-2.0。其中 `html-to-image`（`^2.3.2`，MIT，Copyright (c) 2017-2026 W.Y.）用于点击「导出图片」时在浏览器本地生成 PNG 手账页，不随仓库分发源码。具体版本与完整依赖树见 lockfile，各包许可证以其仓库为准。

## 6. 已移除的旧资源

- 早期原型（v0.1.0 之前）曾使用 Ultralytics YOLO11n 检测权重与 Ultralytics 示例测试图（AGPL-3.0）；v0.1.0 起已移除相关权重、检测代码和测试图片，当前项目不再包含 AGPL 资产。
- v0.1.0 使用的 MobileNetV3-Large 100（`timm/mobilenetv3_large_100.ra_in1k`，Apache-2.0）ONNX 权重、`imagenet_labels.json`、`mobilenetv3_preprocessor.json`、`mobilenetv3_config.json` 及旧 ImageNet 中文标签映射已在 v0.2.0 全部移除；升级到 CLIP 零样本 + 400 常用词表后，不再包含任何 ImageNet 标签或 MobileNetV3 权重。旧版本缓存中非示例场景的 `local-classify` 识别记录会在启动迁移时清理，旧手账记录保留（`image_url` 默认为空）。
