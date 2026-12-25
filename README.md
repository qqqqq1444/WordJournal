# 单词手账 · WordJournal

[![License: MIT](https://img.shields.io/badge/license-MIT-E07A5F.svg)](LICENSE)
[![Python 3.14](https://img.shields.io/badge/python-3.14-3D405B.svg)](backend/requirements.txt)
[![Node 20+](https://img.shields.io/badge/node-20%2B-81B29A.svg)](frontend/package.json)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-E07A5F.svg)](CONTRIBUTING.md)

> 拍一张生活里的照片，看看画面里是什么，把单词收进一本温暖的手账本。

**WordJournal（单词手账）** 是一个本地优先的轻量 Web 应用：上传一张照片，由**本地 CLIP ViT-B/32 零样本模型**在 **400 个日常常用词**中匹配最可能的单词——只显示置信度 **> 1%** 的最多 5 个候选，Top-1 不超过 1% 时明确显示「无法确定」，不硬猜；同时用 **U²-Netp** 把画面主体抠成透明底白边贴纸。点击候选词可以翻开词卡、听浏览器发音，并把**贴纸图和单词一起**收藏进手账本；手账本默认把收藏排成可导出的**拼贴手账页**（每页 4 条、三套纸张模板、点击贴纸看词卡、一键导出 1500×2100 PNG），可开「自由排版」拖动贴纸、用「添加文字」写便签，排版与文字都会进入导出图片；手账卡片还能拖动互换位置，顺序立即保存在本机，刷新或重开都不变。三张内置示例场景图仍会返回 8 个演示单词贴纸，方便零配置体验完整交互。

- 无需 GPU、无需 PyTorch、无需任何识别 API Key；
- 模型随仓库提供：CLIP 视觉权重约 63.6MB（MIT）+ 预计算文本向量约 0.8MB + U²-Netp 约 4.57MB（Apache-2.0），全部在本地 CPU 推理；图片、手账与缓存留在本机 `backend/data/`；
- 手账风界面：奶油纸白、暖橘与鼠尾草绿，白边贴纸、柔和投影、错峰弹入，只动画 `transform` / `opacity`；
- 拼贴手账页：手账抽屉默认展示竖版拼贴页（3 套纸张模板按页轮换），点击贴纸打开词卡，开「自由排版」可拖动贴纸并保存坐标，「添加文字」可写便签，点「导出图片」把排版与文字一起在浏览器本地生成 1500×2100 PNG；可随时切到「卡片」视图做拖动排序；
- 手账排序：桌面按住卡片拖动 / 触屏拖握把 / 键盘方向键交换卡片位置，`POST /api/journal/swap` 原子互换 `journal.sort_order`，乐观更新失败自动回滚。

![真实照片分类：主体贴纸、候选词与置信度](docs/screenshots/desktop-11-classify.png)

---

## 目录

- [亮点一览](#亮点一览)
- [两种识别结果：真实照片 vs 示例场景](#两种识别结果真实照片-vs-示例场景)
- [技术栈](#技术栈)
- [快速开始](#快速开始)
- [模型与词表](#模型与词表)
- [使用说明](#使用说明)
- [本地识别与可选远程模型](#本地识别与可选远程模型)
- [架构与数据流](#架构与数据流)
- [测试与 CI](#测试与-ci)
- [性能实测](#性能实测)
- [5 张图片的分类实测](#5-张图片的分类实测)
- [截图](#截图)
- [已知边界与后续方向](#已知边界与后续方向)
- [贡献与安全](#贡献与安全)
- [许可与第三方资源](#许可与第三方资源)

---

## 亮点一览

| 维度 | 已实现 |
| --- | --- |
| **手账风视觉** | 奶油纸白 `#FDF8F2` / 米杏 `#F7EFE6` / 暖橘 `#E07A5F` / 鼠尾草绿 `#81B29A` / 奶黄 `#F2CC8F` / 深灰棕 `#3D405B`；CSS 渐变 + 内联 SVG 噪点纸张纹理，不加载大图；系统字体零下载（中文圆体 / 思源黑体栈 + 英文 Georgia 衬线）；不使用默认蓝色按钮或原生 `alert` / `confirm` |
| **本地零样本分类** | 默认 `local-clip`：CLIP ViT-B/32 视觉编码器（q4 ONNX）+ 400×512 预计算文本向量；图像向量与 400 个常用词做余弦相似度 ×100 后 softmax。只展示置信度 > 阈值（默认 `0.01`）的最多 5 个候选；Top-1 ≤ 阈值标记 `uncertain`，前端显示「无法确定」并仅给出最可能类别参考；不返回伪造的检测框 |
| **主体抠图贴纸** | U²-Netp 显著性分割（ONNX，CPU）：透明底、白边、最长边 512 的 RGBA WebP 主体贴纸，按图片 SHA-256 存到 `WJ_DATA_DIR/stickers/{sha}.webp`，URL `/media/stickers/{sha}.webp` 享 `immutable` 长缓存；找不到明显主体时回退整图圆角贴纸；分割失败不阻断识别 |
| **带图手账** | 收藏分类词或候选词时，贴纸 URL 写入 `journal.image_url`；手账卡片、词卡、分类面板与贴纸画布都显示带图贴纸；3 张示例场景图用 bbox 裁剪图 `crop_url` 作为 `image_url`；旧手账无图时保留 `WordIcon` 图标兜底 |
| **示例场景** | 仅 3 张内置图（书桌一角 / 午后咖啡馆 / 公园散步）命中 Mock，返回 8 个演示单词贴纸与 bbox，并标注「示例场景 / 演示数据」；其他任何图片都不会走 Mock 固定词 |
| **贴纸组件** | 白色厚边、多层柔和阴影、±3° 随机微旋转、胶带与邮票角标；悬停上浮回正、点击回弹；60–90ms 错峰弹入（示例场景） |
| **词卡** | 大号衬线单词 + 手绘波浪下划线、音标胶囊、词性、中文释义、例句、**浏览器本地发音 + 声波动效**、四套贴纸配色、贴纸图预览、收藏按钮 |
| **手账本抽屉** | 桌面底部常驻栏 + 向上滑出抽屉（高 `min(740px, 86vh)`）；顶部可在「手账页 / 卡片」视图间切换（选择写入 `localStorage`）；搜索、合集筛选、每页 12 条偏移游标分页、加载更多、删除与**撤销**；移动端底部导航 + 上滑面板 |
| **拼贴手账页** | 手账默认视图：按当前收藏顺序每页最多 4 条自动拼贴，奶黄 `Word Notes` / 鼠尾草绿 `Daily Words` / 浅粉 `Little Things` 三套纸张模板按页轮换；每页含英文标题条、手绘波浪线、和纸胶带、页码徽章、日期范围、合集标签与页脚；1–4 条单词各有 photo / cutout / quote / hero 拼贴摆位；**点击贴纸打开词卡**（音标、释义、例句、发音、配色、收藏态） |
| **自由排版与文字便签** | 每页工具栏「自由排版 / 完成排版」切换编辑态：原生 Pointer Events 拖动单词贴纸（按缩放比换算逻辑坐标、限制在画布内、虚线框提示、松手拦截误点），坐标经 `PATCH /api/journal/{id}` 写入 `pos_x` / `pos_y` / `rotation`，失败自动回滚；「添加文字」插入可拖动、可点击编辑、可删除的奶黄便签，按页存到 `localStorage['wj_journal_page_texts_v1']`，刷新后仍在；不新增后端接口或表结构 |
| **PNG 导出** | 每页上方独立「手账页 01 / 02」工具栏与「导出图片」按钮：按需动态加载 `html-to-image`，等待贴纸图加载完成后在浏览器本地把 600×840 逻辑画布渲染为 2.5x（1500×2100）PNG，下载 `wordjournal-page-01.png`；导出时自动临时退出编辑模式，隐藏虚线框 / 文本域 / 删除按钮，只保留贴纸、文字便签与纸张装饰，完成后恢复编辑态；不经过服务端；导出中禁用按钮并显示「正在导出…」，成功 Toast「已导出第 N 页 PNG」，失败可重试 |
| **拖动排序** | 卡片可拖动互换位置并立即持久化：桌面按住整卡移动 >6px，触屏拖左上角握把（不与面板滚动冲突），键盘聚焦握把后方向键与前 / 后一张已加载卡片交换；原位置半透明占位、浮动卡片跟随、目标暖橘描边、松手弹簧交换、Toast「已与「xxx」交换位置」；搜索 / 合集筛选下可交换可见卡片；撤销删除恢复到最前；失败自动回滚 |
| **状态兜底** | 空状态、压缩 / 识别态、扫描线 + 骨架屏、失败态、「无法确定」态，全部有手绘 SVG / CSS 插画兜底 |
| **图片压缩** | 上传前 Canvas 压到长边 ≤1280px、WebP（不支持则 JPEG）0.85；显示压缩前后体积与耗时 |
| **识别缓存** | `SHA-256` 精确命中（不解码直接返回）+ 自实现 64 位 `dHash` 感知去重（最近 200 条，汉明距离 ≤2）；缓存命中时恢复 `label` / `predictions` / `uncertain` / `sticker_url`，并按当前阈值重新过滤候选、重算不确定态 |
| **识别降级** | 统一 `VisionProvider` 接口；模型缺失或推理异常返回 `words: []`、`predictions: []`、`sticker_url: ""`、`fallback: true`（不写识别缓存），界面显示手绘失败态，不伪造结果；贴纸服务异常只记 `sticker_error` 事件，不回退演示词、不阻断分类 |
| **词库与统计** | 400 个日常常用词（`words.json` 144 + `coco_words.json` 44 + `common_words.json` 212），全部有音标 / 中文释义 / 词性 / 例句 / 分类；启动加载为内存字典 + SQLite FTS5 前缀搜索；统计全部后端 SQL 聚合 + 索引 |
| **响应式** | 桌面左右分栏（左上传 / 原图 · 右贴纸画布或分类面板）；移动端单列 + 底部导航 + 悬浮上传按钮 + 触屏长按菜单 |

---

## 两种识别结果：真实照片 vs 示例场景

| 输入 | 顶部标记 | 画布内容 | 识别来源 |
| --- | --- | --- | --- |
| 3 张内置示例场景图（书桌一角 / 午后咖啡馆 / 公园散步） | 示例场景 · 演示数据 · 识别到 8 个单词 | 8 个单词贴纸，悬停可在原图定位 bbox，可长按 / 右键打开菜单；`crop_url` 为按 bbox 裁剪的实拍小图，收藏时作为 `image_url` | Mock 演示数据 |
| 其他任意照片（Top-1 > 1%） | 本地识别 · 置信度 xx% | **主体贴纸预览** + **图片里是什么（候选词 · 置信度 > 1%）**：1–5 个候选 + 中文释义 + 置信度条；点击候选打开带贴纸的词卡并收藏 | `local-clip`（CLIP ViT-B/32 零样本，400 常用词） |
| 低置信度照片（Top-1 ≤ 1%，如模糊、纯色、抽象纹理） | 本地识别 · 无法确定 | 手绘插画 +「无法确定」+ 最可能的类别（供参考，未达阈值）；不展示候选、不硬猜；接口仍返回 `sticker_url` 与 Top-1 的 400 词元数据 | `local-clip` |

> 说明：CLIP 零样本是 400 词闭集分类，只回答「整张图最像词表里的哪个词」，不做检测定位；主体贴纸由 U²-Netp 显著性抠图独立完成，所以贴纸不一定与候选词语义一一对应。示例场景的 8 词贴纸属于演示数据，不随真实照片返回。

---

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | React 19 · TypeScript 7 · Vite 8 · Tailwind CSS 4 · Framer Motion 15 · TanStack Query 5 · TanStack Virtual 3 · Zustand 5 · lucide-react · html-to-image 2.3（按需加载） |
| 后端 | Python 3.14 · FastAPI 0.168 · Uvicorn · SQLite（WAL + FTS5）· aiosqlite · Pillow · numpy · httpx · onnxruntime 1.32（CPU） |
| 本地模型 | CLIP ViT-B/32 视觉编码器（`Xenova/clip-vit-base-patch32` 的 `onnx/vision_model_q4.onnx`，MIT）+ 离线生成的 400×512 文本向量；U²-Netp 显著性分割（`nfa04/u2netp-onnx`，Apache-2.0） |
| 发音 | 浏览器 Web Speech API（零延迟、零费用；记录已播放词） |
| 测试 | pytest 17 项 API 测试 · oxlint + `tsc -b` + Vite 构建 · Playwright-core（本机 Edge，不下载浏览器）46 项 E2E 断言 + 26 张截图 |

> 未引入 Konva / Recharts：贴纸用 DOM + Framer Motion 已足够顺滑，7 天柱状图用 CSS 柱条实现，首屏更轻。

---

## 快速开始

### 环境要求

- 操作系统：Windows 10 / 11（提供一键 `.bat` 脚本），macOS / Linux 可用手动命令
- Python **3.14**（实测 3.14.8；一键脚本使用 `py -3.14`）
- Node.js **20+**（实测 26，CI 使用 24）
- 浏览器：推荐 Edge / Chrome（浏览器发音需要；E2E 使用本机 Edge）

### 方式一：Windows 一键脚本

```powershell
git clone https://github.com/qqqqq1444/WordJournal.git WordJournal
cd WordJournal
```

双击 **`run.bat`**（或在终端运行 `.\run.bat`）：

1. 首次运行自动创建 `backend\.venv` 并从清华 PyPI 镜像安装后端依赖；
2. 若 `frontend\dist\index.html` 不存在则自动 `npm install` 并构建前端；
3. 启动 FastAPI（`http://127.0.0.1:8010`），健康检查通过后自动打开浏览器。

强制重新构建前端：`run.bat rebuild`。端口 8010 已被占用时脚本只会打开浏览器，不会重复启动。模型与词表已随仓库提供，无需额外下载。

### 方式二：手动启动

**Windows PowerShell**

```powershell
# 1) 后端虚拟环境与依赖（首次）
py -3.14 -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

# 2) 前端依赖与构建（首次）
cd frontend
npm install
npm run build
cd ..

# 3) 启动（FastAPI 同时托管 frontend/dist 与 /api、/media）
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8010
```

**macOS / Linux**

```bash
python3.14 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
(cd frontend && npm install && npm run build)
(cd backend && .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8010)
```

打开 <http://127.0.0.1:8010> 即可使用，无需单独启动前端开发服务器。数据默认保存在 `backend/data/`（`wordjournal.db`、`images/`、`thumbs/`、`stickers/`，已被 `.gitignore` 忽略），删除该目录即可重置。

### 开发模式（热更新）

- Windows：双击 **`dev.bat`**，同时启动后端 `127.0.0.1:8010`（`--reload`）与 Vite `http://localhost:5173`（已代理 `/api`、`/media`）。
- 手动：

```powershell
# 终端 1
cd backend; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8010 --reload
# 终端 2
cd frontend; npm run dev
```

---

## 模型与词表

### 模型文件（已随仓库提供）

| 文件 | 大小 | 说明 |
| --- | ---: | --- |
| `backend/models/clip_vision_q4.onnx` | 63,642,858 B（约 63.6MB） | CLIP ViT-B/32 视觉编码器（q4 量化 ONNX）；输入 `pixel_values` `[N,3,224,224]` float32，输出 `image_embeds` `[N,512]` |
| `backend/models/clip_text_embeddings.npy` | 819,328 B（约 0.8MB） | 400×512 float32 文本向量矩阵（L2 归一化），由 `tools/build_clip_embeddings.py` 离线生成 |
| `backend/models/clip_vocab.json` | 6,412 B | 400 词顺序、模板 `a photo of a {}.`、缩放系数 `100`、来源版本与文本模型指纹 |
| `backend/models/u2netp.onnx` | 4,574,861 B（约 4.57MB） | U²-Netp 显著性分割 ONNX；输入 `input.1` `[1,3,320,320]` float32，输出 7 个侧输出，取融合输出 `d0` 作为主体蒙版 |
| `backend/seed/common_words.json` | 212 个扩展词 | 与 `words.json`（144）和 `coco_words.json`（44）合并为 **400 个唯一常用词**，全部含音标 / 中文释义 / 词性 / 例句 / 分类 |

含模型、种子、词表、测试图与 26 张截图的工作树约 **82 MB**（不含 `.git`、`node_modules`、`.venv`、`data`、`dist`）。

SHA-256：

```text
0769eb1d2f6f68927bbfa6e5330df4c4c3c112f89cd43eae28baafa9e6bd34b4  backend/models/clip_vision_q4.onnx
620d5841f82c5ae098bfbf4edf411649c22d29a2aea3a34f9202933a6e137eeb  backend/models/clip_text_embeddings.npy
ff7c0ef2a35fb1844dcb677d89f8dbb7fb1682704784550e8c591576d75d6af4  backend/models/clip_vocab.json
309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8  backend/models/u2netp.onnx
```

- **CLIP 视觉权重**：`Xenova/clip-vit-base-patch32`（MIT，固定版本 `6b7c523703ae26e39be4b03774966f8571c7f523`）的 `onnx/vision_model_q4.onnx`，仅重命名为 `clip_vision_q4.onnx`，未修改权重。
- **文本向量**：不属于上游现成文件，而是本项目用同一仓库的分词器与 `onnx/text_model_quantized.onnx` 离线算出的派生数据（模板 `a photo of a {}.`，L2 归一化）。分词器、文本模型与生成脚本只用于离线生成，**不随仓库分发，运行时也不需要**；可复现脚本为 `tools/build_clip_embeddings.py`。
- **U²-Netp**：`nfa04/u2netp-onnx`（Apache-2.0，固定版本 `8e72726f035efc3d1918c96b020d536f2b69ba0c`）的 `u2netp.onnx`，未修改权重。
- 来源、版本、SHA-256 与许可全文见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

### 如果模型文件缺失

正常情况下克隆仓库即包含全部模型与文本向量，无需联网下载。若视觉权重或 U²-Netp 被误删，可从固定版本地址重新获取：

```powershell
# 国内镜像（推荐，huggingface.co 直连不稳定时使用）
Invoke-WebRequest -Uri "https://hf-mirror.com/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523/onnx/vision_model_q4.onnx" -OutFile "backend/models/clip_vision_q4.onnx"
Invoke-WebRequest -Uri "https://hf-mirror.com/nfa04/u2netp-onnx/resolve/8e72726f035efc3d1918c96b020d536f2b69ba0c/u2netp.onnx" -OutFile "backend/models/u2netp.onnx"

# 校验
(Get-FileHash backend\models\clip_vision_q4.onnx -Algorithm SHA256).Hash
(Get-FileHash backend\models\u2netp.onnx -Algorithm SHA256).Hash
```

```bash
# macOS / Linux
curl -L -o backend/models/clip_vision_q4.onnx \
  "https://hf-mirror.com/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523/onnx/vision_model_q4.onnx"
curl -L -o backend/models/u2netp.onnx \
  "https://hf-mirror.com/nfa04/u2netp-onnx/resolve/8e72726f035efc3d1918c96b020d536f2b69ba0c/u2netp.onnx"
shasum -a 256 backend/models/clip_vision_q4.onnx backend/models/u2netp.onnx
```

`clip_text_embeddings.npy` 与 `clip_vocab.json` 是项目自建 400 词的派生数据，没有上游直链；如被误删，请从仓库恢复（`git checkout -- backend/models`）或按 `tools/build_clip_embeddings.py --assets-dir <含 vocab.json / merges.txt / text_model_quantized.onnx 的目录>` 重新生成。模型缺失或推理异常时，`/api/recognize` 会返回 `fallback: true` 的空结果（不写入缓存），界面显示「识别服务暂时不可用」，不会回退成演示词。

### 环境变量

复制 `backend/.env.example` 为 `backend/.env` 后按需修改（`backend/.env` 已被忽略，不会提交）：

```powershell
cd backend
Copy-Item .env.example .env
```

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `WJ_PROVIDER` | `auto` | `auto` / `local` / `remote` / `mock`；`auto` 优先已配置的远程模型，否则使用本地 `local-clip` |
| `WJ_CLIP_MODEL` | `backend/models/clip_vision_q4.onnx` | CLIP 视觉 ONNX 权重路径 |
| `WJ_CLIP_EMBEDDINGS` | `backend/models/clip_text_embeddings.npy` | 400×512 文本向量路径 |
| `WJ_CLIP_VOCAB` | `backend/models/clip_vocab.json` | 词表顺序与元数据路径 |
| `WJ_U2NET_MODEL` | `backend/models/u2netp.onnx` | U²-Netp 主体抠图权重路径 |
| `WJ_CLASSIFY_THRESHOLD` | `0.01` | Top-1 ≤ 此值判定 `uncertain`；候选只展示严格大于此值的最多 5 个（缓存恢复同样适用） |
| `WJ_DATA_DIR` | `backend/data` | 覆盖数据目录（测试与 E2E 用它隔离数据） |
| `WJ_DHASH_MAX_DISTANCE` | `2` | dHash 近似去重的最大汉明距离 |
| `VISION_BASE_URL` / `VISION_API_KEY` / `VISION_MODEL` / `VISION_TIMEOUT` | 空 / 空 / 空 / `8` | 可选：OpenAI 兼容的远程视觉模型 |

> 模型路径变量如填相对路径，按启动进程的工作目录解析；默认值由程序按 `backend/models/` 绝对路径定位，无需配置。

### 可选：接入远程视觉模型

填齐 `VISION_BASE_URL`、`VISION_API_KEY`、`VISION_MODEL` 后，`auto` 会优先使用远程 Provider，`/api/health` 的 `vision_configured` 变为 `true`。远程请求要求模型返回 JSON：`{"words":[{word,ipa,meaning,pos,example,category,confidence,bbox}]}`。远程调用失败时返回 `fallback: true` 的空结果，不会伪造固定词。

> 远程适配代码保留为可选路径，本仓库未包含任何 Key，也未做真实远程联调。

---

## 使用说明

1. **放入照片**：拖拽、点击「选择图片」或「拍一张」；也可以直接点示例场景「书桌一角 / 午后咖啡馆 / 公园散步」体验演示贴纸。
2. **压缩与识别**：图片先在浏览器压缩到长边 ≤1280px 再上传；画布显示扫描线与骨架屏。
3. **查看结果**：
   - **真实照片（Top-1 > 1%）**：右侧顶部展示 U²-Netp 抠出的**主体贴纸**，下方「图片里是什么（候选词 · 置信度 > 1%）」只列出置信度大于 1% 的最多 5 个候选（英文词 + 中文释义 + 置信度条，Top-1 带皇冠标记）；点击候选打开带贴纸的词卡。
   - **低置信度（Top-1 ≤ 1%）**：显示手绘插画 +「无法确定」和「最可能的类别（供参考，未达阈值）」，不列出候选、不硬猜；此项仅作参考，界面不提供候选词卡入口（后端仍保留 Top-1 的 400 词元数据与 `sticker_url`，可通过 API 收藏）。
   - **示例场景**：8 张贴纸按 70ms 错峰弹入，**悬停贴纸**可在左侧原图上用暖橘框定位；同一张图再次上传命中缓存。
4. **词卡**：点击贴纸或分类候选翻开词卡 → 听发音（声波随朗读跳动）→ 切换贴纸配色 → 收藏到手账本。分类词条直接取 400 常用词库的音标、词性、中文释义与例句；有贴纸图时词卡顶部显示带图贴纸。
5. **快捷收藏**：**长按（触屏）或右键（桌面）**贴纸打开自定义菜单：查看词卡 / 收藏 / 换配色 / 打开手账。在贴纸、分类候选与右键菜单中收藏时，会把该词对应的贴纸图（分类词为 `sticker_url` / `crop_url`，示例场景为裁剪图）作为 `image_url` 一并写入。
6. **手账本**：桌面点击底部「展开手账本」或切换到 `统计`；移动端用底部导航「手账 / 统计」。手账本默认打开**拼贴手账页**视图：
   - **自动拼贴**：按当前收藏顺序每页最多 4 条，三套纸张模板按页轮换（奶黄 `Word Notes` / 鼠尾草绿 `Daily Words` / 浅粉 `Little Things`）；页面包含英文标题条、手绘波浪线、和纸胶带、页码徽章、日期范围、合集标签与页脚，以及 1–4 个单词的专属拼贴摆位（实拍白边卡 / 剪贴便签 / 横线摘记卡 / 白框主卡）；有图记录显示带图贴纸，旧的无图记录保留 `WordIcon` 图标兜底。
   - **点击贴纸看单词**：点击拼贴页上的任意贴纸打开词卡，可听发音、看音标 / 释义 / 例句、切换配色或查看收藏状态（与贴纸画布、卡片视图共用同一词卡）。
   - **自由排版**：点「自由排版」进入编辑态（贴纸出现暖橘虚线框），按住单词贴纸拖动即可摆放；松手后坐标保存到后端（Toast「贴纸位置已保存」），刷新或重开仍保持，保存失败会自动还原。再点「完成排版」回到浏览态。
   - **添加文字**：点「添加文字」插入奶黄文字便签，编辑态下点击文字即可修改内容、右上角可删除，便签也能拖动；文字按页保存在本机 `localStorage`，刷新后仍在。
   - **导出图片**：每页上方有「手账页 01 / 02」与「导出图片」按钮；点击后在浏览器本地把该页（含自由排版后的贴纸位置与文字便签）渲染为 1500×2100 PNG 并下载为 `wordjournal-page-01.png`，成功提示「已导出第 1 页 PNG」；导出时会临时隐藏编辑框，导出图中只保留手账画面，导出中按钮显示「正在导出…」，失败提示「导出图片失败，请稍后重试」。
   - **卡片视图**：点击抽屉顶部「卡片」切回原有卡片网格，可搜索单词、笔记、合集，按合集筛选，偏移游标分页加载更多，删除并撤销；视图选择保存在本机 `localStorage`。更多条目时拼贴页底部可「加载更多」，新加载的条目会续排成后续手账页。
7. **拖动交换位置（卡片视图）**：工具栏提示「拖动卡片交换位置」。
   - **桌面端**：按住卡片移动到另一张已加载卡片上（位移超过 6px 才进入拖动），原位置变为半透明占位，浮动卡片跟随指针，目标卡片暖橘描边；松手即互换位置，Toast 提示「已与「xxx」交换位置」，Esc 或窗口失焦可取消，按 `prefers-reduced-motion` 关闭弹簧动效。
   - **触屏端**：从卡片左上角握把开始拖动，面板仍可正常上下滚动；握把聚焦后可用 `←` / `↑` 与 `→` / `↓` 和前一张 / 后一张已加载卡片交换，并保持握把焦点。
   - **边界**：只交换当前页面已加载的卡片（搜索或合集筛选下可交换当前可见卡片）；普通点击卡片仍打开词卡，拖动结束不会误开词卡，删除按钮不触发拖动；交换请求失败时卡片顺序自动回滚并提示「交换失败，请重试」；刷新或重开手账后顺序保持，撤销删除的条目回到最前。拼贴手账页按同一收藏顺序自动分页，交换后切回「手账页」即可看到更新。
8. **移动端**：扫描完成后自动滚动到画布；右下角悬浮按钮可随时上传新照片。

> 首次收藏默认进入「默认」合集；后端接口已支持笔记 / 合集 / 图片 / 位置更新，界面编辑入口留待后续版本。

---

## 本地识别与可选远程模型

默认使用 **本地 CLIP ViT-B/32 零样本分类 + U²-Netp 主体抠图贴纸**，不调用任何大模型 API、不消耗 token：

- **模型**：`clip_vision_q4.onnx`（约 63.6MB）+ `clip_text_embeddings.npy`（约 0.8MB）+ `u2netp.onnx`（约 4.57MB）；运行时依赖仅 `onnxruntime==1.32.0`（CPU，无需 PyTorch）。
- **词表**：400 个日常常用词（144 核心词 + 44 补充物体词 + 212 扩展日常词），每个词都有英文、音标、中文释义、词性、例句与分类。不再返回 `alp`、`bell cote`、`window screen` 等冷门类名；旧库中被历史手账引用的词（如线上已有的 `reflex camera`）会保留以免破坏旧记录（因此旧库 `/api/health` 的 `words` 可能为 401，新库为 400）。
- **预处理**：RGB → 最短边 224（BICUBIC）→ 中心裁 224 → `/255` → CLIP mean `[0.48145466, 0.4578275, 0.40821073]` / std `[0.26862954, 0.26130258, 0.27577711]` → NCHW float32。
- **相似度**：视觉编码器输出 512 维向量并 L2 归一化，与 L2 归一化的 400×512 文本矩阵做 `100 × T @ img`，再对 400 类 softmax。模型只取未过滤 Top-5 候选，由编排层统一按当前阈值过滤。
- **返回值**：`/api/recognize` 返回 `label`（Top-1 英文词）、`predictions`（只含置信度 > 阈值的候选，降序、最多 5 个，每项含 `id` / `label` / `cn` / `confidence` / `crop_url`）、`uncertain`、`sticker_url`；`words` 只含 Top-1 一项，`bbox` 固定为整图 `[0,0,1,1]`，`words[0].crop_url`、`predictions[].crop_url` 与 `sticker_url` 相同。
- **阈值与显示规则**：Top-1 ≤ `WJ_CLASSIFY_THRESHOLD`（默认 `0.01`）时 `uncertain: true`，`predictions` 为空（即使 Top-1 刚好等于 0.01 也不算确定）；Top-1 > 阈值但基础上没有更多候选超过阈值时只保留 Top-1。前端再做一次 `> 0.01` 且最多 5 个的双保险过滤，显示「无法确定」时不展示候选。
- **主体贴纸**：`backend/app/services/stickers.py` 将图缩到 320×320 送入 U²-Netp，取融合输出 `d0` 归一化；若输出动态范围过小、前景覆盖率 < 2% 或 > 94%、或主体框过小，则判定没有明显主体，回退为整图圆角贴纸；否则按主体外包框外扩 5% 裁剪、平滑 alpha 并生成贴合形状的白色描边，输出最长边 512 的 RGBA WebP。纯色 / 低对比度图回退整图圆角贴纸。
- **贴纸文件与 URL**：按原图 SHA-256 幂等写入 `WJ_DATA_DIR/stickers/{sha}.webp`，URL 为 `/media/stickers/{sha}.webp`，与 `/media/images`、`/media/thumbs` 一样返回 `Cache-Control: public, max-age=31536000, immutable`；前端再用 CSS 做投影与轻微旋转。
- **词库补全**：400 个分类词已在种子词库中，分类结果直接取词库元数据，不再按需 upsert 冷门标签；仅远程非分类识别的新词仍会按需 upsert，保证词卡与手账能显示中文释义。
- **缓存**：结果连同 `label` / `predictions` / `uncertain` / `crop_url` 一起落库；同图（SHA-256）或近似图（dHash）再次上传直接返回缓存，并按**当前**阈值重新过滤候选与 `uncertain`，旧贴纸文件仍在时自动恢复 `sticker_url`。
- **降级**：CLIP 模型缺失 / 推理异常 → `words: []`、`predictions: []`、`sticker_url: ""`、`uncertain: false`、`fallback: true`，不写识别缓存，界面显示失败态；U²-Netp 失败只记录 `sticker_error`，分类结果仍返回（`sticker_url` 为空）。
- **旧库迁移**：启动时为 `journal` 表自动补 `image_url` 列（默认空字符串）与 `sort_order` 列（按 `id` 回填，保持原 `id DESC` 顺序）并建立 `idx_journal_sort(sort_order DESC, id DESC)` 索引；删除旧版 `local-classify` 非示例场景识别缓存；清理不再使用的 ImageNet 冷门词条（仍被手账引用的保留）。

---

## 架构与数据流

```text
WordJournal/
├─ run.bat / dev.bat / test.bat / e2e.bat     Windows 一键启动 / 开发 / 测试 / E2E
├─ backend/
│  ├─ app/
│  │  ├─ main.py              FastAPI 入口、GZip、缓存头、统一错误、静态托管（含 /media/stickers）
│  │  ├─ config.py            路径、上传限制、Provider 与模型配置（支持 backend/.env）
│  │  ├─ db.py                SQLite 建表、词库、识别缓存、手账（含 image_url / sort_order、偏移分页、原子交换）、聚合统计、旧库迁移
│  │  ├─ schemas.py           Pydantic 出入参（含 URL 校验）
│  │  ├─ providers/           base.py · clip_classify.py · mock.py · openai_vision.py
│  │  ├─ services/            hashing.py(SHA-256+dHash) · images.py(压缩/裁剪/缩略图) · stickers.py(U²-Netp 贴纸) · recognition.py(编排)
│  │  └─ routers/             recognize.py · journal.py · stats.py
│  ├─ models/                 clip_vision_q4.onnx（约 63.6MB）· clip_text_embeddings.npy · clip_vocab.json · u2netp.onnx（约 4.57MB）
│  ├─ seed/                   words.json（144 词）· coco_words.json（44 词）· common_words.json（212 词）· demo_scenes.json · demo/*.jpg
│  ├─ tests/                  conftest.py · test_api.py（pytest 17 项）· fixtures/bus.jpg（Pexels 授权）
│  ├─ requirements.txt / .env.example / pytest.ini
│  └─ data/                   运行时生成：wordjournal.db · images/（原图）· thumbs/（缩略图）· stickers/（透明贴纸，已忽略）
├─ frontend/
│  ├─ src/
│  │  ├─ App.tsx              上传/压缩/识别编排、移动端导航、错误横幅
│  │  ├─ components/          Header · Doodles(手绘 SVG) · WordIcon · ui/(Sticker, ContextMenu, Toast, Button)
│  │  ├─ features/            upload/UploadPanel · recognize/StickerBoard · word/WordCard+Waveform · journal/JournalDrawer+JournalPages(拼贴手账页/PNG 导出) · stats/StatsPanel
│  │  ├─ lib/                 api · types · image(Canvas 压缩) · tts · hooks · icons · stickerTheme · utils
│  │  ├─ store/useAppStore.ts Zustand 状态
│  │  └─ index.css            Tailwind 4 主题令牌 + 纸张纹理 + 关键帧
│  ├─ scripts/e2e.mjs         Playwright E2E（46 项断言 + 截图）
│  └─ README.md
├─ tools/                     build_clip_embeddings.py（离线生成文本向量）· gen_demo.py · gen_icon.py · run_e2e.py
├─ assets/                    icon.ico · icon.png
├─ docs/screenshots/          桌面 17 张 + 移动 9 张实测截图（由 e2e 生成，含导出的 1500×2100 PNG）
├─ licenses/                  Apache-2.0.txt（U²-Netp）· CLIP-MIT.txt（CLIP）
├─ .github/                   workflows/ci.yml · ISSUE_TEMPLATE/ · PULL_REQUEST_TEMPLATE.md
├─ CHANGELOG.md · CONTRIBUTING.md · SECURITY.md · THIRD_PARTY_NOTICES.md · LICENSE
└─ README.md
```

### 识别链路

```text
上传压缩图
  ├─ 1. SHA-256 精确命中 → 不解码，直接返回缓存（毫秒级；按当前阈值重算候选与 uncertain）
  ├─ 2. Pillow 解码（线程池）→ 压缩到长边 1280 WebP + 缩略图 + 计算 dHash
  │     └─ 最近 200 条 dHash 比对，汉明距离 ≤2 → 命中缓存（同上按当前阈值恢复）
  ├─ 3. 内置示例图匹配（仅 desk / cafe / park）→ Mock 返回 8 个演示词条与 bbox，标记 demo
  ├─ 4. 其他图片：本地 CLIP ViT-B/32 零样本（线程池 CPU 推理）
  │     └─ 预处理 RGB→最短边 224（BICUBIC）→中心裁 224→/255→CLIP 归一化
  │     └─ 视觉向量（512，L2）→ 100 × 文本矩阵(400×512) @ 图像向量 → softmax(400)
  │     └─ 未过滤 Top-5 → 按 WJ_CLASSIFY_THRESHOLD（默认 0.01）过滤：只留 > 阈值的最多 5 个
  │     └─ Top-1 ≤ 阈值或无候选 → uncertain=true；前端「无法确定」+ 参考类别
  │     └─ U²-Netp 主体抠图 → 透明底白边贴纸（无主体回退整图圆角贴纸）→ /media/stickers/{sha}.webp
  │     └─ 模型缺失/推理异常 → 返回空结果 + fallback（sticker_url=""），不写识别缓存
  └─ 5. 词条补全：分类词取 400 词库元数据（中文/音标/例句/分类，不写库）
        → 贴纸 URL 回填 sticker_url / words[0].crop_url / predictions[].crop_url
        → 落库 recognitions + 图片 / 缩略图 / 贴纸（immutable 长缓存）
  事件：scan / cache_hit / save / delete / provider_error / sticker_error → 统计聚合
```

### SQLite 表与索引

| 表 | 作用 | 关键索引 |
| --- | --- | --- |
| `words` + `words_fts` | 400 个常用种子词（新库；旧库另保留被手账引用的旧词）；FTS5 前缀搜索；启动加载内存字典 | `word UNIQUE`、FTS5 |
| `recognitions` | 每张已识别图片：哈希、dHash、图片 / 缩略图路径、结果 JSON（含候选与贴纸地址）、命中次数 | `image_hash UNIQUE`、`idx_recognitions_dhash`、`id DESC` |
| `journal` | 手账贴纸：单词、`image_url` 贴纸图、笔记、合集、配色、旋转、位置、`sort_order` 展示顺序、时间 | `idx_journal_sort(sort_order DESC, id DESC)`、`word`、`collection` |
| `events` | 扫描 / 缓存命中 / 收藏 / 删除 / Provider 错误 / 贴纸错误 | `(kind, created_at)` |

统计（`GET /api/stats`）全部由后端聚合查询完成：扫描数、命中数、命中率、收藏数、去重单词、今日收藏、最近 7 天按天分组、常收藏词 Top5、合集计数；不在前端全量遍历。

### 接口速览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 服务 / Provider（`local-clip`）/ 模型（`clip-vision-q4.onnx`）/ 词库数量（新库 400）/ 远程是否已配置 |
| GET | `/api/demos` · `/api/demo/{name}` | 示例场景列表与图片 |
| POST | `/api/recognize` | 上传图片（multipart `file`）→ 缓存 / CLIP 分类 / 贴纸 / 示例 / 降级；返回 `sticker_url`、`predictions[].crop_url` 等 |
| GET | `/api/words/search?q=` · `/api/words/{word}` | 词库查询（FTS5） |
| GET | `/api/journal?cursor=&limit=&q=&collection=` | 手账偏移游标分页与筛选（`cursor` 为偏移量，`next_cursor = offset + limit`），按 `sort_order DESC, id DESC` 排序，条目含 `image_url` 与 `sort_order` |
| GET | `/api/journal/words` | 已收藏词集合（标记「已收藏」） |
| POST | `/api/journal/swap` | 交换两张手账卡片位置：body `{"a_id", "b_id"}`，单条 `UPDATE` 原子互换 `sort_order` 并更新 `updated_at`；任一不存在返回 404 `journal_not_found`，同一 id 幂等返回单条；响应 `{items: [...]}` |
| POST / PATCH / DELETE | `/api/journal` · `/api/journal/{id}` | 手账增改删（新增取 `MAX(sort_order)+1`，删除后前端可撤销并恢复到最前；`PATCH` 不开放 `sort_order`）；`image_url` 仅接受空或本站 `/media/` 下相对路径，外链 / 脚本 / 目录穿越返回 422 |
| GET | `/api/stats` | 聚合统计 |
| GET | `/media/images/*` · `/media/thumbs/*` · `/media/stickers/*` | 哈希命名图片与贴纸，`Cache-Control: immutable` |

统一错误格式：`{"error": {"code": "...", "message": "..."}}`。`/api/recognize` 返回字段见 `backend/app/schemas.py` 的 `RecognizeOut`。

---

## 测试与 CI

| 命令 | 内容 |
| --- | --- |
| `test.bat` | 后端 pytest（17 项）+ 前端 oxlint + `tsc -b` + `vite build` |
| `e2e.bat` | 启动独立测试服务（8011 + 临时数据目录）→ Playwright E2E 46 项断言 → 生成 26 张截图 → 自动清理 |
| `tools\build_clip_embeddings.py` | （维护者）离线重新生成 400 词文本向量与 `clip_vocab.json`，需要未入库的文本模型与分词器 |
| `tools\gen_demo.py` | 重新生成 3 张示例场景图（`backend\seed\demo\*.jpg`） |
| `tools\gen_icon.py` | 重新生成应用图标 |

- E2E 需要本机 Edge 与 `frontend/node_modules/playwright-core`（随 `npm install` 安装），不下载浏览器；它使用 `WJ_DATA_DIR` 指向的临时目录，不影响正式 `backend/data`。
- pytest 通过 `backend/tests/conftest.py` 为每个测试会话设置临时 `WJ_DATA_DIR`，同样不污染 `backend/data`。

非 Windows 环境的等价命令：

```bash
(cd backend && .venv/bin/python -m pytest -q)
(cd frontend && npm run lint && npm run build)
```

### GitHub Actions CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) 在 push 到 `main`、Pull Request 和手动触发时运行两个任务：

- **Backend (pytest)**：Ubuntu + Python 3.14，安装 `backend/requirements.txt` 后运行 `python -m pytest -q`；
- **Frontend (lint + build)**：Ubuntu + Node 24，`npm ci` 后运行 `npm run lint` 与 `npm run build`。

### 本机自动化结果

```text
backend pytest：17 passed（健康检查 / 400 词种子完整性 / 示例场景 Mock 与精确缓存 /
                dHash 近似去重 / 非法图片与未知词 / 手账分页搜索改删 / 带图收藏与 URL 校验 /
                统计聚合 / 手账交换与偏移游标分页 / 旧库补列回填 sort_order /
                CLIP 分类候选与贴纸 / 不确定态仍可收藏 / 分类收藏写入贴纸 /
                阈值过滤与缓存重算 / Provider 失败返回空结果 / 纯色图回退整图贴纸 / 媒体缓存头）
frontend：oxlint 0 warning；tsc -b + vite build 通过
E2E（Edge headless）：46/46 通过，0 条 console/page error
  desktop（34 项）：8 张贴纸渲染 / 悬停原图定位 / 词卡 / 词卡收藏 / 右键菜单 / 收藏 5 张 /
                    已收藏菜单态 / 手账共 5 条 / 拼贴手账页 2 页 5 张贴纸（标题与页码渲染） /
                    拼贴贴纸图加载 / 点击拼贴贴纸打开词卡 /
                    自由排版拖动后坐标落库且不误开词卡 / 添加并编辑文字便签 /
                    导出 PNG（文件名、PNG 签名、
                    1500×2100、体积 > 100KB）/ 切换卡片视图保留拖动提示 / 手账初始顺序 /
                    拖动中 ghost + 半透明占位 + 目标暖橘高亮 / 松手交换并经 API 落库 /
                    刷新后顺序保持 / 键盘方向键交换并保持握把焦点 / 交换失败乐观回滚 /
                    删除按钮不触发拖动 / 交换后点击仍打开词卡 / 统计渲染 / 失败态插画 /
                    分类候选 + 主体贴纸渲染 / 带贴纸的分类词卡 / 分类词带图收藏 /
                    收藏数变为 6 / 低置信度「无法确定」且无候选无预览 /
                    手账共 6 条含 bus 贴纸卡片与图片加载 / 分类收藏贴纸出现在拼贴页 /
                    无 console/page error
  mobile（12 项）：识别后画布可见 / 长按菜单 / 底部词卡 / 分类候选与主体贴纸渲染 /
                   手账 6 条 / 拼贴手账页 2 页 6 张贴纸 / 手账贴纸图加载 /
                   点击拼贴贴纸打开底部词卡 / 真实触屏拖握把交换且不误开词卡 /
                   刷新后顺序保持 / 统计渲染 / 无 console/page error
```

---

## 性能实测

| 项目 | 实测结果（本机 CPU） |
| --- | --- |
| 生产构建 | JS 主包 **573.24 KB**（gzip **180.47 KB**）+ 导出按需 chunk **289.64 KB**（gzip **92.65 KB**，仅点击「导出图片」时加载）· CSS **70.18 KB**（gzip **12.57 KB**） |
| 本地首屏（Edge headless，localhost） | 首次 DOMContentLoaded **286 ms**，load **287 ms**，资源传输约 **344 KB**；热缓存复测 **135–145 ms** / 约 **180 KB** |
| 客户端压缩 | 3000×2250（336 KB JPEG）→ 1280×960 WebP，**缩小 93%**；示例场景从选图到贴纸完成约 **1.2 s** |
| 本地 CLIP + 贴纸（CPU） | 预热后单张端到端 **约 0.6–1.1 s**（含上传 / 解码 / 重编码 / CLIP 推理 / U²-Netp 抠图 / 落库，详见下表）；首次请求含加载模型会话约 **1.3 s** |
| 贴纸生成（CPU） | U²-Netp 预热后单张约 **0.23–0.41 s**；首次调用含会话初始化约 **1.1 s**（在端到端耗时之内） |
| 缓存命中 | 同图再次上传：服务端 **2 ms**，含 HTTP 往返 **约 8 ms** |
| 双栏 / 移动端 | 1440×900 与 390×844@2x 全流程检查与截图通过（含桌面与触屏拖动交换） |
| 测试 | pytest **17/17**；E2E **46/46**（拼贴手账页 / 词卡 / PNG 导出 1500×2100）；oxlint 0 warning；`tsc -b` 通过 |

对应的工程手段：

- **客户端**：Canvas 压缩后再上传；`createImageBitmap` + OffscreenCanvas / Canvas；`AbortController` 15s 超时与新请求抢占；TanStack Query 缓存与失效；手账每页 12 条 + 偏移游标分页；搜索 250ms 防抖；手账拖动用原生 Pointer Events + 乐观交换，失败回滚、成功后只标脏其它查询不重置分页；拼贴页 PNG 导出按需 `import('html-to-image')`，只加载点击导出时才需要的 chunk；图片 `loading="lazy"`；动画只使用 `transform` / `opacity`；`prefers-reduced-motion` 降级。
- **服务端**：精确哈希快速路径；dHash 只比对最近 200 条；Pillow、CLIP 与 U²-Netp 推理放线程池；贴纸按 SHA 幂等落盘；SQLite WAL + 索引（手账按 `sort_order DESC, id DESC` 索引与单条 `UPDATE` 原子交换）；统计聚合查询；静态资源 GZip + 哈希资源 immutable 长缓存；`index.html` no-cache；上传大小限制与 Pillow 校验、重新编码去 EXIF。
- **模型**：CLIP 视觉 q4 ONNX 63.6MB + 预计算文本向量 0.8MB + U²-Netp 4.57MB，无 PyTorch / GPU 依赖；会话常驻内存，词向量矩阵与分词器不参与在线推理。

---

## 5 张图片的分类实测

在干净种子库（400 词，默认阈值 `WJ_CLASSIFY_THRESHOLD=0.01`）的本地服务上，预热后依次向 `POST /api/recognize` 上传 5 张首次出现的图片（上传前经浏览器同等压缩逻辑处理），结果如下：

| 图片 | 像素 / 上传体积 | Top-1（中文） | 置信度 | 判定 | 端到端（服务端 / 含 HTTP） | >1% 候选（置信度） |
| --- | --- | --- | ---: | --- | --- | --- |
| `bus.jpg`（Pexels #32533339，测试夹具） | 1000×562 / 132 KB | `bus` 公交车 | 70.7% | 确定 | 886 ms / 892 ms | bus 70.7% · subway 地铁 4.0% · taxi 出租车 3.1% · van 面包车 1.6% · ambulance 救护车 1.2% |
| `dog.jpg`（Pexels #27908929，仅实测） | 1000×1500 / 208 KB | `dog` 狗 | 31.4% | 确定 | 1105 ms / 1128 ms | dog 31.4% · frisbee 飞盘 16.1% · hot dog 热狗 2.6% · badminton 羽毛球 1.8% · skateboard 滑板 1.8% |
| `latte.jpg`（Pexels #10955991，仅实测） | 1000×1333 / 83 KB | `cappuccino` 卡布奇诺 | 29.3% | 确定 | 1062 ms / 1067 ms | cappuccino 29.3% · latte 拿铁 25.2% · coffee 咖啡 13.7% · cup 杯子 4.7% · espresso 意式浓缩咖啡 3.4% |
| `waves.jpg`（代码生成抽象波浪图） | 640×480 / 18 KB | `light bulb` 灯泡 | 7.9% | 确定 | 594 ms / 599 ms | light bulb 灯泡 7.9% · rainbow 彩虹 5.6% · projector 投影仪 3.8% · screen 屏幕 3.5% · lamp 台灯 2.5% |
| `noise.jpg`（代码生成随机噪声，seed=11） | 900×700 / 471 KB | `screen` 屏幕 | 4.6% | 确定 | 1029 ms / 1039 ms | screen 屏幕 4.6% · computer 电脑 4.1% · robot 机器人 4.0% · television 电视 2.6% · popcorn 爆米花 2.5% |

- 5 张图片都生成了贴纸（`sticker_url` 非空，主体贴纸或整图贴纸回退，15.7–118.5 KB）；`bus.jpg` 的输出为 `/media/stickers/f5ebe7c13c68436282b7def9b2ed66efbea4cab3aef560c500c91336a1cc66d8.webp`（32,650 B，透明底主体 + 白边，最长边 512）。
- 同一张 `bus.jpg` 再次上传：`cached: true`，服务端 **2 ms**，含 HTTP 往返 **7.8 ms**，5 个候选、`uncertain` 与 `sticker_url` 保持一致。
- `dog.jpg` / `latte.jpg` 来自 Pexels（Pexels License，作者分别为 Camilo Ospina、Lisa Fotios），仅作实测记录，**未随仓库分发**；`bus.jpg` 是仓库内唯一第三方测试照片，来源与许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 零样本 softmax 概率不是校准过的准确率：阈值降到 0.01 后 Top-5 更常完整展示（如 `bus` 同时给出 `subway` / `ambulance`，`waves` 给出 `rainbow` / `projector`），这些弱候选仅供参考；小于等于 1% 的低置信度图片仍不硬猜，前端显示「无法确定」并只保留 Top-1 参考。
- 置信度随图片内容、缩放与压缩略有波动，以上为本机单次实测值；前端展示时 1% 及以上四舍五入到整数百分比，低于 1% 保留一位小数（如 0.9%）。

---

## 截图

全部 26 张截图位于 `docs/screenshots/`，由 `e2e.bat` 在 1440×900 桌面端与 390×844@2x 移动端自动生成；其中 `desktop-15/16/17-journal-*.png` 为本次新增的拼贴手账页交互、卡片视图与**实际导出的 1500×2100 PNG 原文件**。

### 真实照片分类

| 确定：主体贴纸 + 候选词 | 低置信度：无法确定 |
| --- | --- |
| ![分类与贴纸](docs/screenshots/desktop-11-classify.png) 公交车照片 → `bus` 73%，U²-Netp 主体贴纸 + 置信度 > 1% 的 5 个候选词（含 `subway` / `taxi` / `van` / `ambulance`），可点开带图词卡并收藏 | ![无法确定](docs/screenshots/desktop-12-uncertain.png) 纯暗色图 → 置信度 0.9% ≤ 1%，显示「无法确定」与参考类别，不展示候选 |

### 示例场景与手账交互（桌面端）

| 桌面端 | |
| --- | --- |
| ![空状态](docs/screenshots/desktop-01-empty.png) 空状态：上传引导 + 手绘相机 + 示例场景 | ![扫描态](docs/screenshots/desktop-02-scanning.png) 识别中：扫描线 + 骨架屏 |
| ![贴纸画布](docs/screenshots/desktop-03-stickers.png) 贴纸画布：错峰弹入 + 胶带 / 邮票 | ![悬停定位](docs/screenshots/desktop-04-hover-bbox.png) 悬停贴纸 → 原图 bbox 定位 |
| ![词卡](docs/screenshots/desktop-05-wordcard.png) 词卡：大号衬线 + 音标 + 发音声波 + 配色 + 贴纸图 | ![右键菜单](docs/screenshots/desktop-06-context-menu.png) 右键 / 长按自定义菜单 |
| ![手账页](docs/screenshots/desktop-07-journal.png) 手账本抽屉（默认拼贴手账页）：Word Notes 模板 / 标题条 / 和纸胶带 / 拼贴贴纸 / 导出按钮 | ![统计](docs/screenshots/desktop-08-stats.png) 统计：缓存命中率 / 7 天扫描 / Top 词 / 本地 CLIP 来源 |
| ![失败态](docs/screenshots/desktop-09-error.png) 失败态：手绘插画 + 排查指引 | ![大图压缩](docs/screenshots/desktop-10-upload-compressed.png) 3000×2250 大图压缩到 1280×960 |
| ![拖动中](docs/screenshots/desktop-13-journal-drag.png) 拖动中：原位置半透明占位、浮动卡片跟随、目标卡片暖橘描边 | ![交换后](docs/screenshots/desktop-14-journal-swapped.png) 松手交换并落库：刷新后顺序保持（glasses 与 plant 互换） |

### 拼贴手账页与 PNG 导出

| 实际导出的手账页 PNG | 点击拼贴贴纸看词卡 |
| --- | --- |
| ![导出的手账页 PNG](docs/screenshots/desktop-17-journal-export.png) `wordjournal-page-01.png`：600×840 逻辑画布 @2.5x → **1500×2100 PNG**，含标题条、和纸胶带、4 个单词拼贴与页脚 | ![拼贴贴纸词卡](docs/screenshots/desktop-15-journal-wordcard.png) 点击拼贴页贴纸打开词卡：音标 / 发音 / 配色 / 收藏态 |

切回「卡片」视图后，拖动 / 键盘方向键 / 删除 / 撤销 / 搜索 / 合集 / 分页能力保持不变：

![卡片视图](docs/screenshots/desktop-16-journal-cards.png)

### 移动端 390×844

| | | |
| --- | --- | --- |
| ![移动空态](docs/screenshots/mobile-01-empty.png) 空状态 | ![移动贴纸](docs/screenshots/mobile-02-stickers.png) 识别后自动定位画布 | ![长按菜单](docs/screenshots/mobile-03-longpress-menu.png) 触屏长按菜单 |
| ![移动词卡](docs/screenshots/mobile-04-wordcard.png) 底部词卡 | ![移动手账](docs/screenshots/mobile-05-journal.png) 手账面板（默认拼贴手账页）：标题条 / 胶带 / 带图贴纸 / 导出按钮 | ![移动统计](docs/screenshots/mobile-06-stats.png) 统计面板 |
| ![移动分类](docs/screenshots/mobile-07-classify.png) 真实照片分类：主体贴纸 + 候选词（含缓存命中提示） | ![移动拖动](docs/screenshots/mobile-08-journal-drag.png) 触屏拖握把交换：半透明占位 + 目标高亮 | ![移动交换后](docs/screenshots/mobile-09-journal-swapped.png) 刷新后顺序保持（plant 与 bus 互换） |

---

## 已知边界与后续方向

- **本地模型是 CLIP 零样本 400 词闭集分类**：只回答整张图「最像 400 词里的哪个」，不定位物体位置、不返回多个物体的 bbox；主体贴纸由 U²-Netp 显著性抠图独立生成，不是按候选词做语义分割。画面复杂、主体太小、或物体不在 400 词表内时，Top-1 往往只有几个百分点甚至不足 1%；未超过默认 1% 阈值时前端显示「无法确定」。
- **400 词表覆盖日常物品 / 食物 / 动物 / 交通 / 自然 / 文具等常见词**：不再有 ImageNet 冷门类名；词表外的专有名词、罕见物品目前无法被识别为确定结果。扩展词表需要同步修改三份种子并离线重新生成文本向量。
- **贴纸不保证语义对应**：多主体或背景复杂时，U²-Netp 可能抠出最显著区域，或回退为整图圆角贴纸；纯色图会稳定回退整图圆角贴纸。
- **示例场景是演示数据**：只有 `desk / cafe / park` 三张内置图由 Mock 返回 8 个演示词条并标注「示例场景」；其他照片一律走真实识别，不会返回固定演示词。
- **词图边界**：本轮不引入 Fluent Emoji 等卡通词图；有贴纸图的分类词 / 示例词显示实拍或抠图贴纸，无图旧手账继续用内置 `WordIcon` 图标兜底。
- **远程 Provider 未联调**：OpenAI 兼容适配代码保留为可选，本仓库未配置 Key，未做真实远程调用。
- **HEIC 不支持**：上传前请转换为 JPG / PNG / WebP；后端只接受 Pillow 可解码的图片。
- **发音依赖浏览器声音列表**：无英文语音包或禁用 `speechSynthesis` 的环境可能无声，按钮会给出提示。
- **拼贴手账页与导出边界**：手账页按当前收藏顺序自动分页（每页最多 4 条、3 套纸张模板按页轮换、1–4 条各有默认拼贴摆位），可用「自由排版」拖动贴纸并保存坐标，但暂不支持为单页换模板、旋转 / 缩放单个贴纸、编辑英文标题或手写字体；文字便签存在浏览器 `localStorage`，换浏览器或清理站点数据不会同步；导出 PNG 由浏览器 `html-to-image` 本地渲染为 1500×2100 位图，贴纸图仅限同源 `/media/` 路径，无图旧条目会以 `WordIcon` 图标导出；暂不导出 Markdown / PDF。
- **手账笔记 / 合集 / 摆位**：卡片视图已支持在已加载卡片之间拖动交换位置并持久化顺序（桌面整卡 / 触屏握把 / 方向键），拼贴页按同一顺序自动分页；拼贴页的贴纸坐标落在后端 `pos_x` / `pos_y`，文字便签落在浏览器本机；暂不支持多选批量移动、跨页拖动贴纸，以及跨筛选或未加载分页的卡片交换。界面目前默认收藏到「默认」合集并展示已有笔记，笔记 / 合集编辑入口留待后续版本。
- **单用户本地应用**：无登录、无云同步，默认只监听 `127.0.0.1:8010`，请勿直接暴露到公网；所有数据在 `backend/data`，删除该目录即可重置。
- **浏览器回归范围**：在 Edge / Chromium 上完成截图与 E2E；Firefox / Safari 未做完整回归（PNG 导出依赖 `html-to-image` 的 SVG `foreignObject` → Canvas 链路，换浏览器前请先实测）。
- **下一版候选**：扩展词表与提示词模板集成、多物体检测 / 实例分割（选用宽松许可小模型）、远程 Provider 联调、TTS 缓存、手账导出 Markdown / PDF、自定义拼贴模板（标题 / 字体 / 贴纸位置）、合集与笔记编辑、贴纸旋转缩放与跨页拖动、文字便签跨设备同步。

---

## 贡献与安全

欢迎任何形式的贡献：修 Bug、补文档、扩充常用词表、改进手绘插画或提出新的识别思路。

- 参与前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)（开发环境、代码约定、素材许可要求、提交与 PR 流程）；
- 安全问题请不要公开提 Issue，按 [SECURITY.md](SECURITY.md) 私密报告；
- 变更记录见 [CHANGELOG.md](CHANGELOG.md)；
- 提交 PR 时请使用仓库的 Pull Request 模板；Issue 模板见 [`.github/ISSUE_TEMPLATE/`](.github/ISSUE_TEMPLATE/)。

### GitHub 公共仓库与共同编辑

仓库地址：**https://github.com/qqqqq1444/WordJournal.git**（本地 `origin` 已配置好，`main` 跟踪 `origin/main`）。

1. **公开可下载**：在仓库页面 `Settings → General → Danger Zone → Change visibility → Make public`，任何人即可 `git clone` 下载、Star 或 Fork；公开前请先确认 `git status` 中没有密钥、`.env` 或 `backend/data/` 等本地数据（详见 [AGENTS.md](AGENTS.md)）。
2. **多人共同编辑**：`Settings → Collaborators → Add people` 把协作者加进来并授予 **Write** 权限，对方即可 `git clone` → 新建分支 → `git push` → 在 GitHub 上开 PR 合并；本仓库已备好 PR / Issue 模板与 [CONTRIBUTING.md](CONTRIBUTING.md)。
3. **实时协同**：不想各自提交时，可用 **GitHub Codespaces + Live Share** 共享同一份代码和终端实时编辑，完整步骤与纪律见 [COLLABORATION.md](COLLABORATION.md) 与 [AGENTS.md](AGENTS.md)。
4. **推送本地改动**：`git add -A` → `git commit -m "..."` → `git push origin main`；提交前跑 `test.bat`（后端 pytest + 前端 lint / build）与 `e2e.bat`（E2E 46 项断言）。

---

## 许可与第三方资源

- **本项目代码与文档**以 [MIT License](LICENSE) 发布，版权归 WordJournal contributors 所有。
- **CLIP 视觉权重与派生文本向量**（`clip_vision_q4.onnx`、`clip_text_embeddings.npy`、`clip_vocab.json`）来自 `Xenova/clip-vit-base-patch32` / 上游 `openai/clip-vit-base-patch32`，遵循 **MIT**，全文见 [licenses/CLIP-MIT.txt](licenses/CLIP-MIT.txt)。
- **U²-Netp 主体抠图权重**（`u2netp.onnx`）来自 `nfa04/u2netp-onnx`，遵循 **Apache-2.0**，全文见 [licenses/Apache-2.0.txt](licenses/Apache-2.0.txt)。
- **测试照片** `backend/tests/fixtures/bus.jpg` 来自 Pexels（作者 Ahnaf Piash，Pexels License）；其余测试图由代码在运行时生成。
- **示例场景图与图标**由 `tools/gen_demo.py`、`tools/gen_icon.py` 本地绘制；400 词种子由项目整理编写；界面图标来自 `lucide-react`（ISC）；字体全部为系统字体，不下载网络字体、不加载外链大图。
- **浏览器端 PNG 导出**使用 [html-to-image](https://github.com/bubkoo/html-to-image)（MIT，Copyright (c) 2017-2026 W.Y.，仅在点击「导出图片」时动态加载），渲染在浏览器本地完成，不上传服务端。
- 完整的来源、版本、SHA-256、修改说明与已移除旧资源见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

如果这个项目对你有帮助，欢迎点一个 Star，或者把它改成更适合你学习方式的单词手账。
