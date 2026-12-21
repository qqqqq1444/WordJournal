# 单词手账 · WordJournal

[![License: MIT](https://img.shields.io/badge/license-MIT-E07A5F.svg)](LICENSE)
[![Python 3.14](https://img.shields.io/badge/python-3.14-3D405B.svg)](backend/requirements.txt)
[![Node 20+](https://img.shields.io/badge/node-20%2B-81B29A.svg)](frontend/package.json)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-E07A5F.svg)](CONTRIBUTING.md)

> 拍一张生活里的照片，看看画面里是什么，把单词收进一本温暖的手账本。

**WordJournal（单词手账）** 是一个本地优先的轻量 Web 应用：上传一张照片，由**本地 MobileNetV3（ImageNet-1k）图像分类模型**给出「图片里是什么」的 Top-5 类别与置信度——置信度太低时明确显示「无法确定」，不硬猜；点击类别可以翻开词卡、听浏览器发音、收藏进手账本。三张内置示例场景图仍会返回 8 个演示单词贴纸，方便零配置体验完整交互。

- 无需 GPU、无需 PyTorch、无需任何识别 API Key；
- 权重约 21.9MB 随仓库提供（Apache-2.0），图片、手账与缓存全部留在本机 `backend/data/`；
- 手账风界面：奶油纸白、暖橘与鼠尾草绿，白边贴纸、柔和投影、错峰弹入，只动画 `transform` / `opacity`。

![真实照片分类：Top-5 类别与置信度](docs/screenshots/desktop-11-classify.png)

---

## 目录

- [亮点一览](#亮点一览)
- [两种识别结果：真实照片 vs 示例场景](#两种识别结果真实照片-vs-示例场景)
- [技术栈](#技术栈)
- [快速开始](#快速开始)
- [模型下载与配置](#模型下载与配置)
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
| **本地图像分类** | 默认 `local-classify`：MobileNetV3-Large 100（ImageNet-1k，1000 类）ONNX，onnxruntime CPU 推理；返回 Top-5 类别（英文类名 + 中文释义）与 Softmax 置信度；Top-1 低于阈值（默认 0.5）标记 `uncertain`，前端显示「无法确定」并只给出候选参考；不裁剪贴纸、不返回伪造 bbox |
| **示例场景** | 仅 3 张内置图（书桌一角 / 午后咖啡馆 / 公园散步）命中 Mock，返回 8 个演示单词贴纸与 bbox，并标注「示例场景 / 演示数据」；其他任何图片都不会走 Mock 固定词 |
| **贴纸组件** | 白色厚边、多层柔和阴影、±3° 随机微旋转、胶带与邮票角标；悬停上浮回正、点击回弹；60–90ms 错峰弹入（示例场景） |
| **词卡** | 大号衬线单词 + 手绘波浪下划线、音标胶囊（分类词条无音标时自动省略）、词性、中文释义、例句、**浏览器本地发音 + 声波动效**、四套贴纸配色、收藏按钮 |
| **手账本抽屉** | 桌面底部常驻栏 + 向上滑出抽屉；搜索、合集筛选、每页 12 条游标分页、加载更多、删除与**撤销**；移动端底部导航 + 上滑面板 |
| **状态兜底** | 空状态、压缩 / 识别态、扫描线 + 骨架屏、失败态、「无法确定」态，全部有手绘 SVG / CSS 插画兜底 |
| **图片压缩** | 上传前 Canvas 压到长边 ≤1280px、WebP（不支持则 JPEG）0.85；显示压缩前后体积与耗时 |
| **识别缓存** | `SHA-256` 精确命中（不解码直接返回）+ 自实现 64 位 `dHash` 感知去重（最近 200 条，汉明距离 ≤2）；缓存命中时完整恢复 Top-5 / `label` / `uncertain`；记录扫描 / 命中事件与命中率 |
| **识别降级** | 统一 `VisionProvider` 接口；模型缺失或推理异常返回 `words: []`、`predictions: []`、`fallback: true`（不写识别缓存），界面显示手绘失败态，不伪造结果 |
| **词库与统计** | 188 个本地词条（144 个常用词 + 44 个补充物体词，含音标 / 释义 / 词性 / 例句 / 分类）；启动加载为内存字典 + SQLite FTS5 前缀搜索；分类标签按需写入词库，保证词卡与手账能显示中文；统计全部后端 SQL 聚合 + 索引 |
| **响应式** | 桌面左右分栏（左上传 / 原图 · 右贴纸画布或分类面板）；移动端单列 + 底部导航 + 悬浮上传按钮 + 触屏长按菜单 |

---

## 两种识别结果：真实照片 vs 示例场景

| 输入 | 顶部标记 | 画布内容 | 识别来源 |
| --- | --- | --- | --- |
| 3 张内置示例场景图（书桌一角 / 午后咖啡馆 / 公园散步） | 示例场景 · 演示数据 · 识别到 8 个单词 | 8 个单词贴纸，悬停可在原图定位 bbox，可长按 / 右键打开菜单 | Mock 演示数据 |
| 其他任意照片（拖拽 / 选择 / 拍照上传） | 本地识别 · 置信度 xx% | **图片里是什么（Top-5）**：5 个类别 + 中文释义 + 置信度条；无贴纸、无 bbox、不裁剪；点击类别打开词卡并可收藏 | `local-classify`（MobileNetV3 ImageNet-1k） |
| 置信度低于阈值的照片（模糊、纯色、抽象纹理等） | 本地识别 · 置信度 xx% | 手绘插画 + 「无法确定」+ 最可能的类别（供参考，未达阈值） | `local-classify` |

> 说明：ImageNet-1k 是闭集图像分类，只回答「整张图最像什么」，不定位物体位置。所以真实照片不再生成贴纸，而是展示 Top-5 列表；示例场景的 8 词贴纸属于演示数据，不随真实照片返回。

---

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | React 19 · TypeScript 7 · Vite 8 · Tailwind CSS 4 · Framer Motion 15 · TanStack Query 5 · TanStack Virtual 3 · Zustand 5 · lucide-react |
| 后端 | Python 3.14 · FastAPI 0.168 · Uvicorn · SQLite（WAL + FTS5）· aiosqlite · Pillow · numpy · httpx · onnxruntime 1.32（CPU） |
| 本地模型 | MobileNetV3-Large 100（`timm/mobilenetv3_large_100.ra_in1k`，ImageNet-1k 预训练，ONNX 导出，Apache-2.0） |
| 发音 | 浏览器 Web Speech API（零延迟、零费用；记录已播放词） |
| 测试 | pytest 12 项 API 测试 · oxlint + `tsc -b` + Vite 构建 · Playwright-core（本机 Edge，不下载浏览器）21 项 E2E 断言 + 19 张截图 |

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
git clone <你的仓库地址> WordJournal
cd WordJournal
```

双击 **`run.bat`**（或在终端运行 `.\run.bat`）：

1. 首次运行自动创建 `backend\.venv` 并从清华 PyPI 镜像安装后端依赖；
2. 若 `frontend\dist\index.html` 不存在则自动 `npm install` 并构建前端；
3. 启动 FastAPI（`http://127.0.0.1:8010`），健康检查通过后自动打开浏览器。

强制重新构建前端：`run.bat rebuild`。端口 8010 已被占用时脚本只会打开浏览器，不会重复启动。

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

打开 <http://127.0.0.1:8010> 即可使用，无需单独启动前端开发服务器。数据默认保存在 `backend/data/`（已被 `.gitignore` 忽略），删除该目录即可重置。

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

## 模型下载与配置

### 模型文件（已随仓库提供）

| 文件 | 说明 |
| --- | --- |
| `backend/models/mobilenetv3_large_100.ra_in1k.onnx` | 权重，21,949,218 字节（约 21.9MB），输入 `pixel_values` float32 `[N,3,224,224]`，输出 `logits [N,1000]` |
| `backend/models/imagenet_labels.json` | 与权重 `id2label` 顺序严格一致的 1000 类标签：`id2label`（原始英文）、`label_en`（短名）、`cn`（中文释义，1000 类全覆盖） |
| `backend/models/mobilenetv3_preprocessor.json` | 预处理配置（shortest edge 256 / center crop 224 / ImageNet mean-std） |
| `backend/models/mobilenetv3_config.json` | 上游模型配置（`timm/mobilenetv3_large_100.ra_in1k` 导出信息） |

权重 SHA-256：

```text
A88A7545CB3FBAFFFEB6F09140D56C88F73CEBF6A892CD80CF8C5CE4F2A0293D
```

### 如果模型文件缺失

正常情况下克隆仓库即包含权重，无需联网下载。若文件被删除或需要重新获取：

```powershell
# 国内镜像（推荐，huggingface.co 直连不稳定时使用）
Invoke-WebRequest -Uri "https://hf-mirror.com/onnx-community/mobilenetv3_large_100.ra_in1k/resolve/main/onnx/model.onnx" -OutFile "backend/models/mobilenetv3_large_100.ra_in1k.onnx"

# 校验
(Get-FileHash backend\models\mobilenetv3_large_100.ra_in1k.onnx -Algorithm SHA256).Hash
```

```bash
# macOS / Linux
curl -L -o backend/models/mobilenetv3_large_100.ra_in1k.onnx \
  "https://hf-mirror.com/onnx-community/mobilenetv3_large_100.ra_in1k/resolve/main/onnx/model.onnx"
shasum -a 256 backend/models/mobilenetv3_large_100.ra_in1k.onnx
```

官方地址（与镜像内容相同）：`https://huggingface.co/onnx-community/mobilenetv3_large_100.ra_in1k/resolve/main/onnx/model.onnx`。

模型缺失或推理异常时，`/api/recognize` 会返回 `fallback: true` 的空结果（不写入缓存），界面显示「识别服务暂时不可用」，不会回退成演示词。来源与许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

### 环境变量

复制 `backend/.env.example` 为 `backend/.env` 后按需修改（`backend/.env` 已被忽略，不会提交）：

```powershell
cd backend
Copy-Item .env.example .env
```

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `WJ_PROVIDER` | `auto` | `auto` / `local` / `remote` / `mock`；`auto` 在未配置远程模型时使用本地 MobileNetV3 |
| `WJ_CLASSIFY_MODEL` | `backend/models/mobilenetv3_large_100.ra_in1k.onnx` | 本地分类 ONNX 权重路径 |
| `WJ_CLASSIFY_LABELS` | `backend/models/imagenet_labels.json` | 标签映射路径 |
| `WJ_CLASSIFY_PREPROC` | `backend/models/mobilenetv3_preprocessor.json` | 预处理配置路径 |
| `WJ_CLASSIFY_THRESHOLD` | `0.5` | Top-1 置信度低于此值视为不确定（「无法确定」） |
| `WJ_DATA_DIR` | `backend/data` | 覆盖数据目录（测试与 E2E 用它隔离数据） |
| `WJ_DHASH_MAX_DISTANCE` | `2` | dHash 近似去重的最大汉明距离 |
| `VISION_BASE_URL` / `VISION_API_KEY` / `VISION_MODEL` / `VISION_TIMEOUT` | 空 / 空 / 空 / `8` | 可选：OpenAI 兼容的远程视觉模型 |

### 可选：接入远程视觉模型

填齐 `VISION_BASE_URL`、`VISION_API_KEY`、`VISION_MODEL` 后，`auto` 会优先使用远程 Provider，`/api/health` 的 `vision_configured` 变为 `true`。远程请求要求模型返回 JSON：`{"words":[{word,ipa,meaning,pos,example,category,confidence,bbox}]}`。远程调用失败时返回 `fallback: true` 的空结果，不会伪造固定词。

> 远程适配代码保留为可选路径，本仓库未包含任何 Key，也未做真实远程联调。

---

## 使用说明

1. **放入照片**：拖拽、点击「选择图片」或「拍一张」；也可以直接点示例场景「书桌一角 / 午后咖啡馆 / 公园散步」体验演示贴纸。
2. **压缩与识别**：图片先在浏览器压缩到长边 ≤1280px 再上传；画布显示扫描线与骨架屏。
3. **查看结果**：
   - **真实照片**：右侧展示「图片里是什么（Top-5）」，每行包含英文类名、中文释义（若有）与置信度条；点击任意类别打开词卡。若 Top-1 低于阈值，显示手绘插画 +「无法确定」和「最可能的类别（供参考，未达阈值）」。
   - **示例场景**：8 张贴纸按 70ms 错峰弹入，**悬停贴纸**可在左侧原图上用暖橘框定位；同一张图再次上传命中缓存。
4. **词卡**：点击贴纸（或分类类别）翻开词卡 → 听发音（声波随朗读跳动）→ 切换贴纸配色 → 收藏到手账本。分类词条没有音标与例句，词卡会自动省略对应区块。
5. **快捷收藏（仅贴纸）**：**长按（触屏）或右键（桌面）**贴纸打开自定义菜单：查看词卡 / 收藏 / 换配色 / 打开手账。
6. **手账本**：桌面点击底部「展开手账本」或切换到 `统计`；移动端用底部导航「手账 / 统计」。支持搜索单词、笔记、合集，按合集筛选，分页加载更多，删除后可撤销。
7. **移动端**：扫描完成后自动滚动到画布；右下角悬浮按钮可随时上传新照片。

> 首次收藏默认进入「默认」合集；后端接口已支持笔记 / 合集 / 位置更新，界面编辑入口留待后续版本。

---

## 本地识别与可选远程模型

默认使用 **本地 MobileNetV3 ImageNet-1k ONNX** 图像分类，不调用任何大模型 API、不消耗 token：

- **模型**：`backend/models/mobilenetv3_large_100.ra_in1k.onnx`（约 21.9MB）；运行时依赖仅 `onnxruntime==1.32.0`（CPU，无需 PyTorch）。
- **返回值**：`/api/recognize` 返回 `label`（Top-1 英文类名）、`predictions`（Top-5 列表，每项含 `id` / `label` / `cn` / `confidence`）与 `uncertain`（是否低于阈值）；`words` 只含 Top-1 一项，`bbox` 固定为整图 `[0,0,1,1]`、`crop_url` 为空。
- **标签**：`imagenet_labels.json` 的索引与权重 `id2label` 严格一致；`label_en` 取英文短名，`cn` 参考 Apache-2.0 的 ImageNet 中文标签表逐项对照并人工校订（1000 类全部有中文，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)）。
- **预处理**：严格按 `mobilenetv3_preprocessor.json`：RGB → shortest edge 256（BICUBIC）→ center crop 224 → `/255` → ImageNet mean `[0.485,0.456,0.406]` / std `[0.229,0.224,0.225]` → NCHW float32。
- **阈值**：Top-1 < `WJ_CLASSIFY_THRESHOLD`（默认 0.5）时 `uncertain: true`，前端展示「无法确定」，不硬猜；Top-5 仍保留供参考。
- **词库补全**：分类标签会 upsert 进 `word_map`（`ipa` / `example` 为空），因此词卡与手账能显示中文释义、支持收藏；内置 188 个词条的种子数据不受影响。
- **缓存**：结果连同 `label` / `predictions` / `uncertain` 一起落库；同图（SHA-256）或近似图（dHash）再次上传直接返回缓存。
- **降级**：模型缺失 / 推理异常 → `words: []`、`predictions: []`、`fallback: true`，不写识别缓存，界面显示失败态。

---

## 架构与数据流

```text
WordJournal/
├─ run.bat / dev.bat / test.bat / e2e.bat     Windows 一键启动 / 开发 / 测试 / E2E
├─ backend/
│  ├─ app/
│  │  ├─ main.py              FastAPI 入口、GZip、缓存头、统一错误、静态托管
│  │  ├─ config.py            路径、上传限制、Provider 配置（支持 backend/.env）
│  │  ├─ db.py                SQLite 建表、词库、识别缓存、手账、聚合统计
│  │  ├─ schemas.py           Pydantic 出入参
│  │  ├─ providers/           base.py · local_classify.py · mock.py · openai_vision.py
│  │  ├─ services/            hashing.py(SHA-256+dHash) · images.py(压缩/裁剪/缩略图) · recognition.py(编排)
│  │  └─ routers/             recognize.py · journal.py · stats.py
│  ├─ models/                 mobilenetv3_large_100.ra_in1k.onnx（约 21.9MB）· imagenet_labels.json · mobilenetv3_preprocessor.json · mobilenetv3_config.json
│  ├─ seed/                   words.json（144 词）· coco_words.json（44 词）· demo_scenes.json · demo/*.jpg
│  ├─ tests/                  conftest.py · test_api.py（pytest 12 项）· fixtures/bus.jpg（Pexels 授权）
│  ├─ requirements.txt / .env.example / pytest.ini
│  └─ data/                   运行时生成：wordjournal.db · images/（原图）· thumbs/（可删除重置，已忽略）
├─ frontend/
│  ├─ src/
│  │  ├─ App.tsx              上传/压缩/识别编排、移动端导航、错误横幅
│  │  ├─ components/          Header · Doodles(手绘 SVG) · WordIcon · ui/(Sticker, ContextMenu, Toast, Button)
│  │  ├─ features/            upload/UploadPanel · recognize/StickerBoard · word/WordCard+Waveform · journal/JournalDrawer · stats/StatsPanel
│  │  ├─ lib/                 api · types · image(Canvas 压缩) · tts · hooks · icons · stickerTheme · utils
│  │  ├─ store/useAppStore.ts Zustand 状态
│  │  └─ index.css            Tailwind 4 主题令牌 + 纸张纹理 + 关键帧
│  ├─ scripts/e2e.mjs         Playwright E2E（21 项断言 + 截图）
│  └─ README.md
├─ tools/                     gen_demo.py（示例图生成）· gen_icon.py（应用图标）· run_e2e.py（E2E 启动器）
├─ assets/                    icon.ico · icon.png
├─ docs/screenshots/          桌面 12 张 + 移动 7 张实测截图（由 e2e 生成）
├─ licenses/Apache-2.0.txt    Apache-2.0 许可全文（模型与标签表）
├─ .github/                   workflows/ci.yml · ISSUE_TEMPLATE/ · PULL_REQUEST_TEMPLATE.md
├─ CHANGELOG.md · CONTRIBUTING.md · SECURITY.md · THIRD_PARTY_NOTICES.md · LICENSE
└─ README.md
```

### 识别链路

```text
上传压缩图
  ├─ 1. SHA-256 精确命中 → 不解码，直接返回缓存（毫秒级）
  ├─ 2. Pillow 解码（线程池）→ 压缩到长边 1280 WebP + 缩略图 + 计算 dHash
  │     └─ 最近 200 条 dHash 比对，汉明距离 ≤2 → 命中缓存
  ├─ 3. 内置示例图匹配（仅 desk / cafe / park）→ Mock 演示词条，标记 demo
  ├─ 4. 其他图片：本地 MobileNetV3 ImageNet-1k ONNX（线程池 CPU 推理）
  │     └─ 预处理 RGB→shortest edge 256（BICUBIC）→center crop 224→/255→ImageNet 归一化
  │     └─ Softmax 取 Top-5，Top-1 低于阈值标记 uncertain
  │     └─ 模型缺失/推理异常 → 返回空结果 + fallback，不写识别缓存
  └─ 5. 词义补全：Top-1 标签 upsert 进词库（ipa / example 为空，便于手账显示中文）
        → 落库 recognitions + 图片/缩略图（immutable 长缓存，不裁剪贴纸）
  事件：scan / cache_hit / save / delete / provider_error → 统计聚合
```

### SQLite 表与索引

| 表 | 作用 | 关键索引 |
| --- | --- | --- |
| `words` + `words_fts` | 188 个种子词条 + 按需写入的分类标签；FTS5 前缀搜索；启动加载内存字典 | `word UNIQUE`、FTS5 |
| `recognitions` | 每张已识别图片：哈希、dHash、图片 / 缩略图路径、结果 JSON、命中次数 | `image_hash UNIQUE`、`idx_recognitions_dhash`、`id DESC` |
| `journal` | 手账贴纸：单词、笔记、合集、配色、旋转、时间 | `id DESC`、`word`、`collection` |
| `events` | 扫描 / 缓存命中 / 收藏 / 删除 / Provider 错误 | `(kind, created_at)` |

统计（`GET /api/stats`）全部由后端聚合查询完成：扫描数、命中数、命中率、收藏数、去重单词、今日收藏、最近 7 天按天分组、常收藏词 Top5、合集计数；不在前端全量遍历。

### 接口速览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 服务 / Provider / 模型 / 词库数量 / 远程是否已配置 |
| GET | `/api/demos` · `/api/demo/{name}` | 示例场景列表与图片 |
| POST | `/api/recognize` | 上传图片（multipart `file`）→ 缓存 / 分类 / 演示 / 降级 |
| GET | `/api/words/search?q=` · `/api/words/{word}` | 词库查询（FTS5） |
| GET | `/api/journal?cursor=&limit=&q=&collection=` | 手账游标分页与筛选 |
| GET | `/api/journal/words` | 已收藏词集合（标记「已收藏」） |
| POST / PATCH / DELETE | `/api/journal` · `/api/journal/{id}` | 手账增改删（删除后前端可撤销） |
| GET | `/api/stats` | 聚合统计 |
| GET | `/media/images/*` · `/media/thumbs/*` | 哈希命名图片，`Cache-Control: immutable` |

统一错误格式：`{"error": {"code": "...", "message": "..."}}`。`/api/recognize` 返回字段见 `backend/app/schemas.py` 的 `RecognizeOut`。

---

## 测试与 CI

| 命令 | 内容 |
| --- | --- |
| `test.bat` | 后端 pytest（12 项）+ 前端 oxlint + `tsc -b` + `vite build` |
| `e2e.bat` | 启动独立测试服务（8011 + 临时数据目录）→ Playwright E2E 21 项断言 → 生成 19 张截图 → 自动清理 |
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
backend pytest：12 passed（健康检查与示例列表 / 词库完整性 / 示例场景 Mock 与精确缓存 /
                dHash 近似去重 / 非法图片与未知词 / 手账分页搜索改删 / 统计聚合 /
                分类 Top-5 与不确定态 / 低置信度可收藏 / Provider 失败返回空结果 /
                纯色图 uncertain / 媒体缓存头）
frontend：oxlint 0 warning；tsc -b + vite build 通过
E2E（Edge headless）：21/21 通过，0 条 console/page error
  desktop（14 项）：8 张贴纸渲染 / 悬停原图定位 / 词卡 / 词卡收藏 / 右键菜单 / 收藏 5 张 /
                    已收藏菜单态 / 手账共 5 条 / 统计渲染 / 失败态插画 /
                    分类 Top-5 渲染 / 分类词卡 / 低置信度「无法确定」/ 无 console/page error
  mobile（7 项）：识别后画布可见 / 长按菜单 / 底部词卡 / 分类 Top-5 渲染 / 手账 5 条 /
                 统计渲染 / 无 console/page error
```

---

## 性能实测

| 项目 | 实测结果（本机 CPU） |
| --- | --- |
| 生产构建 | JS **532.90 KB**（gzip **170.12 KB**）· CSS **53.37 KB**（gzip **10.10 KB**） |
| 本地首屏（Edge headless，localhost） | DOMContentLoaded **353 ms**，load **355 ms**，资源传输约 **341 KB** |
| 客户端压缩 | 3000×2250（336 KB JPEG）→ 1280×960 WebP，**缩小 93%**；示例场景从选图到贴纸完成约 **1.2 s** |
| 本地分类（CPU） | ONNX 纯推理约 **6–12 ms/张**；含上传 / 解码 / 重编码 / 落库的完整 HTTP 端到端见下表（**约 0.2–0.7 s**） |
| 缓存命中 | 同图 / 近似图再次上传：服务端 **约 2 ms**，含 HTTP 往返约 **10 ms** |
| 双栏 / 移动端 | 1440×900 与 390×844@2x 全流程检查与截图通过 |
| 测试 | pytest **12/12**；E2E **21/21**；oxlint 0 warning；`tsc -b` 通过 |

对应的工程手段：

- **客户端**：Canvas 压缩后再上传；`createImageBitmap` + OffscreenCanvas / Canvas；`AbortController` 15s 超时与新请求抢占；TanStack Query 缓存与失效；手账每页 12 条 + 游标分页；搜索 250ms 防抖；图片 `loading="lazy"`；动画只使用 `transform` / `opacity`；`prefers-reduced-motion` 降级。
- **服务端**：精确哈希快速路径；dHash 只比对最近 200 条；Pillow 与 ONNX 推理放线程池；SQLite WAL + 索引；统计聚合查询；静态资源 GZip + 哈希资源 immutable 长缓存；`index.html` no-cache；上传大小限制与 Pillow 校验、重新编码去 EXIF。
- **模型**：MobileNetV3 ONNX 约 21.9MB，无 PyTorch / GPU 依赖；CPU 单次推理毫秒级；标签与预热后会话常驻内存。

---

## 5 张图片的分类实测

在运行中的 `http://127.0.0.1:8010` 上，用干净种子库依次向 `POST /api/recognize` 上传 5 张首次出现的图片（默认阈值 `WJ_CLASSIFY_THRESHOLD=0.5`），结果如下：

| 图片 | 像素 / 体积 | Top-1（中文） | 置信度 | 判定 | 端到端（服务端 / 含 HTTP） | Top-5 其余候选（置信度） |
| --- | --- | --- | --- | --- | --- | --- |
| `bus.jpg`（Pexels #32533339，测试夹具） | 1000×562 / 132 KB | `trolleybus` 无轨电车 | 82.4% | 确定 | 420 ms / 450 ms | passenger car 6.9% · minibus 1.4% · fire engine 0.7% · garbage truck 0.6% |
| `dog.jpg`（Pexels #27908929，仅实测） | 1000×1500 / 208 KB | `golden retriever` 金毛猎犬 | 93.5% | 确定 | 701 ms / 733 ms | Labrador retriever 3.4% · cocker spaniel 0.7% · Afghan hound 0.2% · tennis ball 0.2% |
| `latte.jpg`（Pexels #10955991，仅实测） | 1000×1333 / 83 KB | `espresso` 意式浓缩咖啡 | 87.3% | 确定 | 661 ms / 688 ms | cup 2.8% · coffee mug 2.5% · bagel 0.3% · espresso maker 0.2% |
| `waves.jpg`（代码生成抽象波浪图） | 640×480 / 18 KB | `ladybug` 瓢虫 | 6.8% | **无法确定** | 196 ms / 202 ms | ant 4.3% · vine snake 2.9% · lycaenid 2.7% · lacewing 2.5% |
| `noise.jpg`（代码生成随机噪声，seed=11） | 900×700 / 470 KB | `tennis ball` 网球 | 1.8% | **无法确定** | 596 ms / 628 ms | leatherback turtle 1.8% · golf ball 1.7% · kite 1.6% · vulture 1.4% |

- 同一张 `bus.jpg` 再次上传：`cached: true`，服务端 **2 ms**，含 HTTP 往返 **9.8 ms**。
- `dog.jpg` / `latte.jpg` 来自 Pexels（Pexels License，作者分别为 Camilo Ospina、Lisa Fotios），仅作实测记录，**未随仓库分发**；`bus.jpg` 是仓库内唯一第三方测试照片，来源与许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 置信度随图片内容、缩放与压缩略有波动，以上为本机单次实测值；前端展示时四舍五入到整数百分比。

---

## 截图

全部截图位于 `docs/screenshots/`，由 `e2e.bat` 在 1440×900 桌面端与 390×844@2x 移动端自动生成。

### 真实照片分类

| 确定：Top-5 类别与置信度 | 低置信度：无法确定 |
| --- | --- |
| ![分类 Top-5](docs/screenshots/desktop-11-classify.png) 公交车照片 → `trolleybus` 82%，Top-5 列表可点开词卡 | ![无法确定](docs/screenshots/desktop-12-uncertain.png) 纯色图 → 置信度 1%，显示「无法确定」与候选参考 |

### 示例场景与手账交互（桌面端）

| 桌面端 | |
| --- | --- |
| ![空状态](docs/screenshots/desktop-01-empty.png) 空状态：上传引导 + 手绘相机 + 示例场景 | ![扫描态](docs/screenshots/desktop-02-scanning.png) 识别中：扫描线 + 骨架屏 |
| ![贴纸画布](docs/screenshots/desktop-03-stickers.png) 贴纸画布：错峰弹入 + 胶带 / 邮票 | ![悬停定位](docs/screenshots/desktop-04-hover-bbox.png) 悬停贴纸 → 原图 bbox 定位 |
| ![词卡](docs/screenshots/desktop-05-wordcard.png) 词卡：大号衬线 + 音标 + 发音声波 + 配色 | ![右键菜单](docs/screenshots/desktop-06-context-menu.png) 右键 / 长按自定义菜单 |
| ![手账本](docs/screenshots/desktop-07-journal.png) 手账本抽屉：搜索 / 合集 / 分页 / 撤销 | ![统计](docs/screenshots/desktop-08-stats.png) 统计：缓存命中率 / 7 天扫描 / Top 词 |
| ![失败态](docs/screenshots/desktop-09-error.png) 失败态：手绘插画 + 排查指引 | ![大图压缩](docs/screenshots/desktop-10-upload-compressed.png) 3000×2250 大图压缩到 1280×960 |

### 移动端 390×844

| | | |
| --- | --- | --- |
| ![移动空态](docs/screenshots/mobile-01-empty.png) 空状态 | ![移动贴纸](docs/screenshots/mobile-02-stickers.png) 识别后自动定位画布 | ![长按菜单](docs/screenshots/mobile-03-longpress-menu.png) 触屏长按菜单 |
| ![移动词卡](docs/screenshots/mobile-04-wordcard.png) 底部词卡 | ![移动手账](docs/screenshots/mobile-05-journal.png) 手账面板 | ![移动统计](docs/screenshots/mobile-06-stats.png) 统计面板 |
| ![移动分类](docs/screenshots/mobile-07-classify.png) 真实照片分类 Top-5（含缓存命中提示） | | |

---

## 已知边界与后续方向

- **本地模型是 ImageNet-1k 1000 类闭集分类**：只回答整张图「最像什么」，不定位物体位置、不裁剪贴纸；主体太小、画面复杂或不属于 ImageNet 类别的照片，置信度通常较低，此时前端显示「无法确定」。如果希望得到画面内多个物体的贴纸，需要接入开放词表检测 / 分割模型（见下一版方向）。
- **示例场景是演示数据**：只有 `desk / cafe / park` 三张内置图由 Mock 返回 8 个演示词条并标注「示例场景」；其他照片一律走真实分类，不会返回固定演示词。
- **中文释义**：参考开源标签表人工校订，1000 类均有中文，但仍可能存在个别不够准确或生硬的译名；欢迎提 Issue / PR 一起改进。英文类名始终原样保留，便于对照。
- **远程 Provider 未联调**：OpenAI 兼容适配代码保留为可选，本仓库未配置 Key，未做真实远程调用。
- **HEIC 不支持**：上传前请转换为 JPG / PNG / WebP；后端只接受 Pillow 可解码的图片。
- **发音依赖浏览器声音列表**：无英文语音包或禁用 `speechSynthesis` 的环境可能无声，按钮会给出提示。
- **手账笔记 / 合集 / 拖拽排序**：后端接口已支持笔记、合集与位置更新，界面目前默认收藏到「默认」合集并展示已有笔记；编辑入口与自由拖拽留待后续版本。
- **单用户本地应用**：无登录、无云同步，默认只监听 `127.0.0.1:8010`，请勿直接暴露到公网；所有数据在 `backend/data`，删除该目录即可重置。
- **浏览器回归范围**：在 Edge / Chromium 上完成截图与 E2E；Firefox / Safari 未做完整回归。
- **下一版候选**：开放词表检测 / 分割（选择 Apache-2.0 / MIT 等宽松许可的小模型）、远程 Provider 联调、后端 TTS 缓存、手账导出 PNG / Markdown、合集与笔记编辑、贴纸自由摆位（动态引入 Konva）。

---

## 贡献与安全

欢迎任何形式的贡献：修 Bug、补文档、校对中文标签、改进手绘插画或提出新的识别思路。

- 参与前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)（开发环境、代码约定、素材许可要求、提交与 PR 流程）；
- 安全问题请不要公开提 Issue，按 [SECURITY.md](SECURITY.md) 私密报告；
- 变更记录见 [CHANGELOG.md](CHANGELOG.md)；
- 提交 PR 时请使用仓库的 Pull Request 模板；Issue 模板见 [`.github/ISSUE_TEMPLATE/`](.github/ISSUE_TEMPLATE/)。

---

## 许可与第三方资源

- **本项目代码与文档**以 [MIT License](LICENSE) 发布，版权归 WordJournal contributors 所有。
- **本地分类模型**（`mobilenetv3_large_100.ra_in1k.onnx` 及同源配置）来自 `onnx-community/mobilenetv3_large_100.ra_in1k` / `timm/mobilenetv3_large_100.ra_in1k`，遵循 **Apache-2.0**，全文见 [licenses/Apache-2.0.txt](licenses/Apache-2.0.txt)。
- **中文标签表**参考 Apache-2.0 的 [DWHNicholas/ImageNet_chinese_cls](https://github.com/DWHNicholas/ImageNet_chinese_cls) 并人工校订；ImageNet 数据集本身不随项目分发。
- **测试照片** `backend/tests/fixtures/bus.jpg` 来自 Pexels（作者 Ahnaf Piash，Pexels License）；其余测试图由代码在运行时生成。
- **示例场景图与图标**由 `tools/gen_demo.py`、`tools/gen_icon.py` 本地绘制；界面图标来自 `lucide-react`（ISC）；字体全部为系统字体，不下载网络字体、不加载外链大图。
- 完整的来源、作者、许可与修改说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

如果这个项目对你有帮助，欢迎点一个 Star，或者把它改成更适合你学习方式的单词手账。
