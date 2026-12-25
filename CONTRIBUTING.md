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
test.bat          # 后端 pytest 17 项 + 前端 oxlint + tsc/vite build
e2e.bat           # 可选但推荐：Playwright E2E（49 项断言 + 27 张桌面/移动截图），需要本机 Edge
```

非 Windows 环境等价命令：

```bash
(cd backend && .venv/bin/python -m pytest -q)
(cd frontend && npm run lint && npm run build)
```

后端测试使用独立临时数据目录（见 `backend/tests/conftest.py`），不会污染 `backend/data`。

## 代码约定

### 后端

- 保持 `providers/`（模型适配）→ `services/`（识别/图像/贴纸/哈希）→ `routers/`（HTTP）的分层，不把推理逻辑写进路由。
- 所有真实图片识别默认走本地 Provider（`local-clip`）；不要把远程识别 API 设为默认，也不要在模型缺失或失败时回退成固定演示词。
- 分类结果只展示置信度严格大于 `WJ_CLASSIFY_THRESHOLD`（默认 `0.01`）的候选，最多 5 个；Top-1 小于等于阈值必须返回 `uncertain: true`，由前端展示「无法确定」，不要为了“看起来准确”而降低默认阈值或硬猜。
- 零样本分类不返回伪造的检测框（`bbox` 固定为整图 `[0,0,1,1]`）；分类结果通过 U²-Netp 生成主体贴纸（失败或无主体时回退整图圆角贴纸），并将贴纸 URL 同步写入 `sticker_url`、`words[0].crop_url` 与每个候选的 `crop_url`；手账 `image_url` 只允许空或本站 `/media/` 下的相对路径。
- 改动缓存逻辑时保证 `label` / `predictions` / `uncertain` / `sticker_url` 命中缓存后能正确恢复；缓存恢复时按当前阈值重新过滤候选并重算 `uncertain`，旧的 `local-classify` 非示例缓存不迁移。
- 手账展示顺序由 `journal.sort_order` 决定（`ORDER BY sort_order DESC, id DESC`）：新收藏取 `MAX(sort_order)+1`，`PATCH /api/journal/{id}` 不开放 `sort_order`，只通过 `POST /api/journal/swap` 原子交换；手账分页使用偏移量游标（`cursor` 为 offset，`next_cursor = offset + limit`），改动排序或分页逻辑时同步更新分页、交换与旧库迁移测试。
- 更新 API 字段时同步修改 `schemas.py`、`frontend/src/lib/types.ts`、`README.md` 与测试。

### 前端

- 坚持手账风设计约束：奶油纸白 `#FDF8F2`、米白 `#F7EFE6`、暖橘 `#E07A5F`、鼠尾草绿 `#81B29A`、奶黄 `#F2CC8F`、深灰棕 `#3D405B`；贴纸白边 + 柔和阴影 + 轻微旋转；圆角 ≥ 16px。
- 动画只使用 `transform` / `opacity`，支持 `prefers-reduced-motion`；不引入默认蓝色按钮或浏览器原生 `alert` / `confirm`。
- 加载态、空态、失败态都要有手绘插画或手绘元素兜底。
- 上传前保持 Canvas 压缩（长边 ≤1280，WebP/JPEG 0.85）与 `AbortController` 取消/抢占逻辑。
- 新增界面文案保持中文，英文类名仅在没有中文释义时回退展示。
- 分类判定的依据是 `sticker_url` 或非空 `predictions`（且 `!demo && !fallback`），不能只看 `predictions.length > 0`——低置信度不确定态的候选会被阈值过滤为空，但仍会生成贴纸。
- 手账卡片拖动使用原生 Pointer Events（不引入拖拽依赖）：桌面端整卡按住移动超过 6px 开始拖动，触屏端只从左上角握把开始；只交换当前已加载的卡片，乐观更新失败必须回滚并提示；拖动结束不误开词卡；动效只使用 `transform` / `opacity` 并尊重 `prefers-reduced-motion`。
- 手账编辑（`features/journal/JournalEditor.tsx`）与长图导出：收藏只进卡池，勾选后才进入预览画布，不要在点收藏时自动生成长图；画布条目是 `card` / `text` 两类有序 `EditorEntry`，顺序与文字块存 `localStorage['wj_journal_editor_v1']`，卡片备注复用 `PATCH /api/journal/{id}` 的 `note`，不要新增后端接口或表结构；导出按需动态加载 `html-to-image`，**只捕获 `[data-editor-export]` 这个纯视觉画布节点**（工具栏、勾选按钮、箭头 / 删除控件与文本域都要排除，导出时临时切为静态文本），导出前等待贴纸图加载；「预览并导出长图」必须生成可预览的图片后再提供下载 / 打印；新增断言要保证「未选中的卡片不进入导出图」，并同步登记 `THIRD_PARTY_NOTICES.md`。

### 模型与素材

- 不要提交 `node_modules/`、`.venv/`、`frontend/dist/`、`backend/data/`、`.env` 或日志。
- 新增或替换模型、图片、字体等第三方素材时，必须在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 写明来源、作者、许可证与是否修改，并确认许可允许再分发。
- 不要把 AGPL / GPL / 非商用限制的模型或素材混入仓库。
- 模型文件若超过 50MB 请先开 Issue 讨论（当前随仓库提供的 CLIP 视觉权重 `clip_vision_q4.onnx` 约 63.6MB，U²-Netp 约 4.57MB，均已在 v0.2.0 许可审查后入库）。

### 提交与 PR

- 一个 PR 尽量只做一件事；提交信息建议使用 `feat:` / `fix:` / `docs:` / `test:` / `chore:` 前缀。
- UI 改动请附上桌面端与移动端截图（可先用 `e2e.bat` 生成到 `docs/screenshots/`）。
- 在 PR 描述中说明改动动机、验证命令与结果；涉及识别结果的改动请附上至少 2 张图片的 Top-5 输出对比。

## 词汇种子与标签

- `backend/seed/words.json`（144 个核心词）、`backend/seed/coco_words.json`（44 个补充物体词）与 `backend/seed/common_words.json`（212 个扩展日常词）合并为 400 个唯一常用词，是手账词卡与 CLIP 零样本词表的数据源；修改时保持 `word / ipa / meaning / pos / example / category` 字段完整，合并后不重复。
- `backend/models/clip_vocab.json` 的 `words` 顺序必须与 `backend/models/clip_text_embeddings.npy` 的行顺序严格一致，中文释义从 `words` 种子读取；改动词表后需运行 `tools/build_clip_embeddings.py` 重新生成文本向量（需要离线文本模型与分词器，未随仓库分发，详见 `THIRD_PARTY_NOTICES.md`），并同步更新测试中的词数断言。

再次感谢你的贡献！
