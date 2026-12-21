# 第三方资源与许可声明

本项目源代码以 [MIT License](LICENSE) 发布。下列随仓库分发或运行期使用的第三方资源遵循各自许可；它们不改变本项目代码的 MIT 许可。

## 1. 本地图像分类模型（Apache-2.0）

| 项目 | 说明 |
| --- | --- |
| 文件 | `backend/models/mobilenetv3_large_100.ra_in1k.onnx`（21,949,218 字节） |
| SHA-256 | `A88A7545CB3FBAFFFEB6F09140D56C88F73CEBF6A892CD80CF8C5CE4F2A0293D` |
| 架构 / 数据集 | MobileNetV3-Large 100（`mobilenetv3_large_100.ra_in1k`，timm），ImageNet-1k 预训练，1000 类 |
| 上游模型 | [timm/mobilenetv3_large_100.ra_in1k](https://huggingface.co/timm/mobilenetv3_large_100.ra_in1k)（模型卡标注 **Apache-2.0**） |
| ONNX 导出 | [onnx-community/mobilenetv3_large_100.ra_in1k](https://huggingface.co/onnx-community/mobilenetv3_large_100.ra_in1k) 的 `onnx/model.onnx`（ONNX Community 导出，许可继承自上游模型） |
| 国内镜像 | <https://hf-mirror.com/onnx-community/mobilenetv3_large_100.ra_in1k/resolve/main/onnx/model.onnx> |
| 本仓库内的处理 | 仅重命名文件以便识别，未修改权重；`mobilenetv3_config.json` 与 `mobilenetv3_preprocessor.json` 来自同一模型仓库 |
| 许可全文 | [licenses/Apache-2.0.txt](licenses/Apache-2.0.txt) |

## 2. ImageNet 标签与中文释义（Apache-2.0）

- `backend/models/imagenet_labels.json` 中的 1000 个英文类名及顺序来自模型配置 `id2label`（Apache-2.0）；`label_en` 为去掉同义词后的英文短名（如 `tench, Tinca tinca` → `tench`）。
- 中文释义参考 [DWHNicholas/ImageNet_chinese_cls](https://github.com/DWHNicholas/ImageNet_chinese_cls) 的 `label_cn.txt`（该仓库以 **Apache-2.0** 发布），按 1000 类索引逐项对照权重 `id2label` 写入 `cn` 字段，并人工修订了其中的繁体字、明显误译与生硬直译（如 `cup` → 茶杯、`washer` → 洗衣机、`passenger car` → 客车车厢）。本项目与该上游无关联，也不代表其立场。
- 许可全文：[licenses/Apache-2.0.txt](licenses/Apache-2.0.txt)。
- ImageNet 数据集本身不随本项目分发；类名与中文释义仅作学习辅助。

## 3. 测试图片（Pexels License）

`backend/tests/fixtures/bus.jpg`：

- 作品：*Toronto Public Transit Bus in Urban Setting*
- 作者：Ahnaf Piash（<https://www.pexels.com/@the-ahnafpiash/>）
- 来源：<https://www.pexels.com/photo/toronto-public-transit-bus-in-urban-setting-32533339/>
- 许可：[Pexels License](https://www.pexels.com/license/)（可免费使用与修改，无需署名；此处仍注明出处）
- 处理：仅下载 `w=1000` 版本，未做其他修改；用作分类单元测试夹具。

其余测试图由 `backend/tests/test_api.py` 在运行时用 Pillow 生成，不含第三方素材。

## 4. 应用内示例场景图与图标

- `backend/seed/demo/*.jpg`（书桌一角 / 午后咖啡馆 / 公园散步）由 `tools/gen_demo.py` 使用 Pillow 本地绘制，随项目以 MIT 许可提供。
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

**前端**（`frontend/package-lock.json`，由 npm 安装）：React、React DOM、TanStack Query、TanStack Virtual、Zustand、clsx、Framer Motion、Vite、Tailwind CSS、oxlint、Playwright（`playwright-core`）等为 MIT；lucide-react 为 ISC；TypeScript 为 Apache-2.0。具体版本与完整依赖树见 lockfile，各包许可证以其仓库为准。

## 6. 已移除的旧资源

早期原型曾使用 Ultralytics YOLO11n 检测权重与 Ultralytics 示例测试图（AGPL-3.0）。当前版本已切换为 MobileNetV3 图像分类，相关权重、检测代码和测试图片均已从仓库移除，项目不再包含 AGPL 资产。
