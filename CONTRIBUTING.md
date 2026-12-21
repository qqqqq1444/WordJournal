# 贡献指南

感谢你愿意改进「单词手账」！无论是修 Bug、补文档、优化词典种子、改手绘插画，还是提出新的本地识别思路，都欢迎提交 Issue 或 Pull Request。

## 开始之前

- 提交 Issue 前请先搜索是否已有相同问题。
- 安全漏洞请不要公开提交 Issue，按 [SECURITY.md](SECURITY.md) 私下报告。
- 参与贡献即表示你同意自己的代码以 [MIT License](LICENSE) 授权。

## 本地开发环境

- Python **3.14**（实测 3.14.8）与 `backend/.venv`
- Node.js **20+**（实测 26，CI 使用 24）
- Windows 10/11 可直接使用根目录脚本；macOS / Linux 请用下方手动命令

```powershell
# 后端依赖
py -3.14 -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

# 前端依赖与构建
cd frontend
npm install
npm run build
cd ..

# 启动（FastAPI 同时托管 frontend/dist）
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8010 --reload
```

macOS / Linux 对应命令：

```bash
python3.14 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
(cd frontend && npm install && npm run build)
(cd backend && .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8010 --reload)
```

## 测试

提交 PR 前请至少运行：

```powershell
test.bat          # 后端 pytest + 前端 oxlint + tsc/vite build
e2e.bat           # 可选但推荐：Playwright E2E（21 项断言 + 19 张桌面/移动截图），需要本机 Edge
```

非 Windows 环境等价命令：

```bash
(cd backend && .venv/bin/python -m pytest -q)
(cd frontend && npm run lint && npm run build)
```

后端测试使用独立临时数据目录（见 `backend/tests/conftest.py`），不会污染 `backend/data`。

## 代码约定

### 后端

- 保持 `providers/`（模型适配）→ `services/`（识别/图像/哈希）→ `routers/`（HTTP）的分层，不把推理逻辑写进路由。
- 所有真实图片识别默认走本地 Provider；不要把远程识别 API 设为默认，也不要在模型缺失或失败时回退成固定演示词。
- 置信度低于阈值必须返回 `uncertain: true`，由前端展示「无法确定」，不要为了“看起来准确”而降低默认阈值或硬猜。
- 分类结果不裁剪贴纸、不返回伪造 bbox；改动缓存逻辑时保证 `label` / `predictions` / `uncertain` 命中缓存后能正确恢复。
- 更新 API 字段时同步修改 `schemas.py`、`frontend/src/lib/types.ts`、`README.md` 与测试。

### 前端

- 坚持手账风设计约束：奶油纸白 `#FDF8F2`、米白 `#F7EFE6`、暖橘 `#E07A5F`、鼠尾草绿 `#81B29A`、奶黄 `#F2CC8F`、深灰棕 `#3D405B`；贴纸白边 + 柔和阴影 + 轻微旋转；圆角 ≥ 16px。
- 动画只使用 `transform` / `opacity`，支持 `prefers-reduced-motion`；不引入默认蓝色按钮或浏览器原生 `alert` / `confirm`。
- 加载态、空态、失败态都要有手绘插画或手绘元素兜底。
- 上传前保持 Canvas 压缩（长边 ≤1280，WebP/JPEG 0.85）与 `AbortController` 取消/抢占逻辑。
- 新增界面文案保持中文，英文类名仅在没有中文释义时回退展示。

### 模型与素材

- 不要提交 `node_modules/`、`.venv/`、`frontend/dist/`、`backend/data/`、`.env` 或日志。
- 新增或替换模型、图片、字体等第三方素材时，必须在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 写明来源、作者、许可证与是否修改，并确认许可允许再分发。
- 不要把 AGPL / 非商用限制的模型或素材混入仓库。
- 模型文件若超过 50MB 请先开 Issue 讨论（当前 MobileNetV3 权重约 21.9MB，可直接入库）。

### 提交与 PR

- 一个 PR 尽量只做一件事；提交信息建议使用 `feat:` / `fix:` / `docs:` / `test:` / `chore:` 前缀。
- UI 改动请附上桌面端与移动端截图（可先用 `e2e.bat` 生成到 `docs/screenshots/`）。
- 在 PR 描述中说明改动动机、验证命令与结果；涉及识别结果的改动请附上至少 2 张图片的 Top-5 输出对比。

## 词汇种子与标签

- `backend/seed/words.json`（144 个常用词）和 `backend/seed/coco_words.json`（44 个补充物体词）是手账词卡的数据源，修改时保持 `word / ipa / meaning / pos / example / category` 字段完整。
- `backend/models/imagenet_labels.json` 的 `id2label` / `label_en` / `cn` 索引必须与权重 `id2label` 严格对应，禁止按数组下标直接套用其他顺序的标签表；修改中文释义时请人工校对，并在 `THIRD_PARTY_NOTICES.md` 说明来源。

再次感谢你的贡献！
