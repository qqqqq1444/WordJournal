# 更新日志

本项目的显著变更记录在此文件。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.6.0] - 2026-12-25

手账流程重构为「收藏 → 卡池 → 勾选 → 预览画布 → 只导出选中内容」，收藏不再自动生成长图；原有收藏数据完整保留。

### 新增

- **已收藏卡池**（`frontend/src/features/journal/JournalEditor.tsx`）：手账抽屉默认视图上半部分展示所有已收藏卡片，进入时自动补齐全部分页；支持多选 / 取消选择 / 全选当前 / 取消选择，卡片标注「待加入 / 已在画布」；**点收藏只写入卡池，不生成任何完整长图**，旧收藏原样出现在新卡池里。
- **手账预览画布**：勾选后点「放入预览画布」才加入 680px 逻辑宽的手账长图画布；条目支持 HTML5 拖放排序、上 / 下箭头调序、从画布移除（不删除收藏）与重新添加，点画布贴纸仍可复用 `WordCard`；画布条目顺序与文字保存到 `localStorage['wj_journal_editor_v1']`，刷新后仍在；「清空画布」只清空当前画布。
- **文字备注与独立文字块**：每张卡片自带「WORD NOTE · 单词备注」，失焦通过既有 `PATCH /api/journal/{id}` 写入 `note`；「添加文字 / 空白便签」插入独立奶黄 `NOTE · 手写便签`，可编辑、留空作手写区、拖拽排序、删除，与卡片备注一起随画布导出。
- **只导出选中内容**：「预览并导出长图」按需 `import('html-to-image')`，临时退出编辑态（隐藏箭头 / 删除 / 文本域，把文字渲染为静态文本），只捕获当前画布生成 1360px 宽（680 @2x）、高度自适应的 PNG；弹窗先预览，再「下载 PNG 长图」（`wordjournal-selected-YYYY-MM-DD.png`）或「打印长图」（隐藏 iframe + `@page` 8mm 打印样式），也可「返回继续编辑」。未选中的卡片不会出现在导出图中。

### 变更

- `frontend/src/features/journal/JournalDrawer.tsx`：视图切换由「手账页 / 卡片」改为「手账编辑 / 收藏管理」，默认 `editor`（`localStorage['wj_journal_view']` 旧值 `pages` 会自然回落到 editor）；进入编辑视图自动拉取后续分页，收藏管理视图的拖动排序、删除与撤销能力完整保留。
- 无新增后端接口、表结构或迁移；收藏数据、`note`、`pos_x` / `pos_y` 等字段兼容旧库。旧版拼贴页组件 `JournalPages.tsx` 保留在仓库中但不再作为默认视图挂载。
- 版本号升至 `0.6.0`（`/api/health` 与健康检查测试同步）。

### 测试

- 后端 pytest 17 项通过；前端 oxlint 0 warning，`tsc -b` 与 `vite build` 通过。
- Playwright E2E **49 项断言**通过（桌面 37 项 + 移动 12 项，0 条 console/page error）：新增「收藏只进卡池不自动拼图」「全选与取消选择」「多选与取消只把 plant + coffee 放进画布」「卡片备注与独立文字块保存」「调序 / 移除 / 重新添加且不删除收藏」「导出源只含选中卡片与文字」「导出预览提供下载与打印」「预览并下载 selected-only 长 PNG」「新收藏只留在卡池不自动进画布」，以及移动端「卡池显示全部收藏且画布为空」「选中卡片在画布渲染贴纸图」等；原有分类收藏、交换排序、失败回滚、统计与移动端触屏拖动断言继续通过。
- 截图更新为 27 张（桌面 18 张 + 移动 9 张）：`desktop-07-journal.png` / `mobile-05-journal.png` 改为手账编辑视图，新增 `desktop-18-export-preview.png`；`desktop-17-journal-export.png` 为实际导出的长图原文件，实测只含画布中勾选的 `coffee` / `plant`、卡片备注与独立文字便签，未选中的 `glasses` / `notebook` / `laptop` / `bus` 与编辑控件均未出现。

## [0.5.0] - 2026-12-25

拼贴手账页支持自由拖动排版与添加文字便签，排版会保存并进入导出的 PNG；同时整理为可直接推送到 GitHub 公共仓库的版本。

### 新增

- **自由排版模式**（`frontend/src/features/journal/JournalPages.tsx`）：每页工具栏新增「自由排版 / 完成排版」切换；开启后单词贴纸显示暖橘虚线框，可用鼠标 / 触屏按住拖动，松手后通过既有 `PATCH /api/journal/{id}` 把 `pos_x` / `pos_y` / `rotation` 写入 SQLite，成功 Toast「贴纸位置已保存」，失败自动回滚到原位置并提示「位置保存失败，已恢复原排版」。坐标按 600×840 逻辑画布换算（除以当前缩放比），并限制在画布内；拖动结束短暂拦截 click，不误开词卡。
- **文字便签**：工具栏新增「添加文字」，在手账页插入可拖动的奶黄便签（`NOTE · 今日手账` + 和纸胶带）；编辑模式下点击文字直接改内容、可删除，松手或失焦即写入 `localStorage['wj_journal_page_texts_v1']`（按页码分别保存，每页最多 20 条）；刷新或重开后仍在。文字便签保存在浏览器本机，不改动后端表结构。
- **导出包含排版与文字**：点击「导出图片」时自动临时退出编辑模式，隐藏虚线框、文本域与删除按钮，只渲染纯视觉手账页，导出完成后恢复编辑状态；自由拖动后的贴纸位置与文字便签一并进入 1500×2100 PNG，可直接发朋友圈或保存为电子手账。

### 变更

- 复用既有 `JournalUpdate` 的 `pos_x` / `pos_y` / `rotation` 字段承载自由排版，**无新增后端接口、表结构或迁移**；未拖动过的贴纸仍使用按 1–4 条数量自动分配的固定摆位 `SLOT_LAYOUTS`。
- 手账页工具栏提示随模式切换：浏览态「点击贴纸看单词 · 可自由排版」，编辑态「拖动贴纸和文字 · 点击文字编辑」；卡片视图、识别、词卡、统计与移动端流程保持不变。
- 版本号升至 `0.5.0`（`/api/health` 与健康检查测试同步）。

### 测试

- 后端 pytest 17 项通过；前端 oxlint 0 warning，`tsc -b` 与 `vite build` 通过。
- Playwright E2E **46 项断言**通过（桌面端 34 项 + 移动端 12 项，0 条 console/page error）：新增「自由排版拖动后坐标写入后端且不打开词卡」「添加并编辑文字便签且刷新后仍在」两项断言，测试结束复位坐标以免污染后续移动端拼贴页断言；既有 PNG 导出断言（文件名 / 签名 / 1500×2100 / 体积）继续通过，导出图实测包含新文字便签且无编辑控件。
- 截图仍为 26 张（桌面 17 张 + 移动 9 张），由 `e2e.bat` 随本次改动重新生成。

## [0.4.0] - 2026-12-23

手账本新增默认「拼贴手账页」视图：把收藏的单词自动排成可点击、可导出 PNG 的竖版拼贴页。

### 新增

- **拼贴手账页视图**（`frontend/src/features/journal/JournalPages.tsx`）：按当前收藏顺序每页最多 4 条自动拼贴；三套纸张模板按页轮换（奶黄 `Word Notes` / 鼠尾草绿 `Daily Words` / 浅粉 `Little Things`），每页含英文标题条、手绘波浪线与星星爱心装饰、和纸胶带、页码徽章、日期范围、合集标签与页脚；1–4 条单词各有专属拼贴摆位（photo 白边实拍卡 / cutout 剪贴便签 / quote 横线摘记卡 / hero 白框主卡），单条页附手账摘记卡。
- **点击贴纸看单词**：拼贴页上的贴纸按钮复用既有 `WordCard`（`setSelectedWord`），点击即可听发音、看音标 / 释义 / 例句、切换贴纸配色或查看收藏状态。
- **浏览器本地 PNG 导出**：每页上方独立工具栏显示「手账页 01 / 02」与「导出图片」按钮（位于被捕获的纯视觉页面节点之外）；点击后按需 `import('html-to-image')` 并等待 `<img>` 加载完成，把 600×840 逻辑画布以 2.5x 渲染为 **1500×2100 PNG** 下载为 `wordjournal-page-01.png`；导出中禁用按钮并显示「正在导出…」，成功 Toast「已导出第 N 页 PNG」，失败 Toast「导出图片失败，请稍后重试」。
- **视图切换**：手账抽屉顶部搜索框旁新增「手账页 / 卡片」分段切换（`role="group" aria-label="手账视图"`），默认「手账页」，选择写入 `localStorage['wj_journal_view']`。
- 新前端依赖 `html-to-image@^2.3.2`（MIT，Copyright (c) 2017-2026 W.Y.），已登记至 `THIRD_PARTY_NOTICES.md` 与 `README.md`；导出逻辑仅在点击时动态加载，不拖慢首屏。
- 手账数据完全复用现有 `JournalItem` 字段与接口，无新增后端接口、表结构或迁移。

### 变更

- 手账抽屉桌面端高度由 `min(560px, 78vh)` 调整为 `min(740px, 86vh)`，为竖版拼贴页预览留出空间；移动端仍为 `86vh`。
- 「卡片」视图完整保留既有能力：拖动 / 触屏握把 / 键盘方向键交换位置、删除与撤销、搜索、合集筛选、每页 12 条偏移游标分页与加载更多；拼贴页参与同一收藏顺序，更多条目可在页底「加载更多」续排后续手账页。
- 版本号升至 `0.4.0`（`/api/health` 与健康检查测试同步）。

### 测试

- 后端 pytest 17 项通过；前端 oxlint 0 warning，`tsc -b` 与 `vite build` 通过（构建产物新增按需 chunk `es-*.js`，约 290KB / gzip 93KB）。
- Playwright E2E 44 项断言通过（桌面端 32 项 + 移动端 12 项，0 条 console/page error）：新增拼贴页 2 页 5 张贴纸渲染、贴纸图全部加载、点击贴纸打开 `plant 词卡`、导出 PNG 校验（文件名 `wordjournal-page-01.png`、PNG 签名、1500×2100、体积 > 100KB）、切换卡片视图保留拖动提示、分类收藏 `bus` 贴纸出现在拼贴页，以及移动端拼贴页渲染 / 贴纸图加载 / 点击拼贴贴纸打开底部词卡。
- 截图更新为 26 张（桌面 17 张 + 移动 9 张）：更新 `desktop-07-journal.png` 与 `mobile-05-journal.png` 为拼贴手账页视图，新增 `desktop-15-journal-wordcard.png`、`desktop-16-journal-cards.png` 与 `desktop-17-journal-export.png`（实际导出的 1500×2100 PNG）；手动冒烟覆盖 5–11 条手账的 1 / 2 / 3 / 4 条尾页版式与全部导出组合。

## [0.3.1] - 2026-12-22

默认分类置信度阈值从 `0.1` 降到 `0.01`，让更多候选词可见，同时保留「无法确定」兜底。

### 变更

- `WJ_CLASSIFY_THRESHOLD` 默认值由 `0.1` 改为 `0.01`（`backend/.env.example` 与测试同步）：只展示置信度严格大于 `0.01` 的最多 5 个候选；Top-1 ≤ `0.01` 才标记 `uncertain: true` 并展示「无法确定」；缓存命中仍按当前阈值重新过滤。
- 前端同步双保险过滤阈值 `MIN_CONFIDENCE = 0.01`，分类面板文案更新为「候选词 · 置信度 > 1%」「未超过 1% 阈值」；低于 1% 的置信度保留一位小数（如 `0.9%`），避免与 1% 阈值混淆。
- 低置信度测试夹具改为暗橄榄色纯色图 / 暗色横向微渐变图（Top-1 ≈ 0.0094 / 0.0095 ≤ 0.01）；E2E 验证公交车照片在默认阈值下展示多个候选（含 `subway`），纯暗色图显示「无法确定」且不展示候选；截图更新为 23 张。
- 版本号升至 `0.3.1`。

### 测试

- 后端 pytest 17 项通过；前端 oxlint 0 warning，`tsc -b` 与 `vite build` 通过。
- Playwright E2E 37 项断言通过（桌面端 27 项 + 移动端 10 项，0 条 console/page error），截图 23 张。

## [0.3.0] - 2026-12-22

手账本中的单词卡片支持拖动交换位置，并把顺序持久化到 SQLite。

### 新增

- 手账卡片拖动交换：桌面端按住卡片移动超过 6px 开始拖动，松手落在另一张已加载卡片上即互换位置；触屏端从卡片左上角握把开始拖动，避免与面板滚动冲突；键盘聚焦握把后可用方向键（←/→/↑/↓）与前一张 / 后一张已加载卡片交换，并保持握把焦点。
- 视觉与交互反馈：拖动时原位置显示半透明占位，浮动卡片（portal ghost）跟随指针；目标卡片暖橘描边并轻微上浮高亮；松手后通过 Framer Motion `layout` 弹簧动画完成交换；成功 Toast「已与「xxx」交换位置」；手账工具栏提示「拖动卡片交换位置」；拖动结束后短暂拦截 click，不误开词卡；删除按钮与握把不触发整卡拖动；`prefers-reduced-motion` 下关闭弹簧延迟与浮动旋转。
- 服务端持久化：`journal` 表新增 `sort_order INTEGER NOT NULL DEFAULT 0` 列及索引 `idx_journal_sort(sort_order DESC, id DESC)`；新收藏写入 `MAX(sort_order)+1`（撤销删除恢复的条目回到最前）；旧库启动时自动补列并按 `id` 回填原顺序；手账列表改为 `ORDER BY sort_order DESC, id DESC`。
- 新接口 `POST /api/journal/swap`（body `{"a_id", "b_id"}`）：用单条 `UPDATE ... CASE` 原子互换两条记录的 `sort_order` 并更新 `updated_at`；任一记录不存在返回 404 `journal_not_found`，同一 id 幂等返回单条；响应 `{items: [...]}`；`JournalItemOut` 新增 `sort_order` 字段。

### 变更

- 手账列表分页由 `id` 游标改为偏移量游标：`cursor` 为偏移量（`ge=0`），`next_cursor = offset + limit`，交换顺序后翻页不重复、不遗漏；`JournalUpdate` 不开放 `sort_order`。
- 前端使用原生 Pointer Events（不引入拖拽依赖）+ TanStack Query 乐观交换：支持跨页缓存交换，失败时逆交换回滚并 Toast「交换失败，请重试」；成功后以服务端返回条目回填当前页，其它搜索 / 合集查询仅标脏不立即重取，不重置当前分页与滚动位置；搜索或合集筛选下允许交换当前可见的已加载卡片。
- 版本号升至 `0.3.0`。

### 测试

- 后端 pytest 17 项通过（新增 `test_journal_swap_reorder_and_pagination`、`test_journal_migration_backfills_sort_order`）。
- 前端 oxlint 0 warning，`tsc -b` 与 `vite build` 通过。
- Playwright E2E 37 项断言通过（桌面端 27 项 + 移动端 10 项，0 条 console/page error）：新增桌面端拖动 ghost / 占位 / 目标高亮、松手交换并落库、刷新后保持、键盘方向键交换与焦点保持、失败回滚、删除按钮不触发拖动、交换后点击仍打开词卡，以及移动端真实触屏握把拖动交换与刷新后保持；截图更新为 23 张（桌面 14 + 移动 9，新增 `desktop-13/14-journal-*.png` 与 `mobile-08/09-journal-*.png`）。

## [0.2.0] - 2026-12-22

从 MobileNetV3/ImageNet-1k 闭集分类升级为「CLIP ViT-B/32 零样本 + 400 个日常常用词 + U²-Netp 主体抠图贴纸」。

### 新增

- 本地 CLIP ViT-B/32 零样本分类 Provider `local-clip`（`clip-vision-q4.onnx`，MIT，CPU ONNX Runtime）：视觉编码器 + 400×512 预计算文本向量矩阵，`softmax(100 × 余弦相似度)` 得到 400 个常用词的概率；结果只返回置信度最高 5 个候选，由 `WJ_CLASSIFY_THRESHOLD`（默认 `0.1`）统一过滤与判定 `uncertain`。
- 400 个日常常用词表：原有 188 个内置词（`words.json` 144 + `coco_words.json` 44）+ 新增 `backend/seed/common_words.json` 212 个扩展词，全部带中文释义、音标、词性、例句与分类，启动时并入本地词库；不再出现 `alp`、`bell cote`、`window screen` 等 ImageNet 冷门类名。
- U²-Netp 主体抠图贴纸（`backend/app/services/stickers.py`，Apache-2.0，约 4.57MB）：对真实照片生成透明底、白边 RGBA WebP 主体贴纸，保存到 `WJ_DATA_DIR/stickers/{sha}.webp`，通过 `/media/stickers/*` 提供不可变长缓存；纯色/低对比度/找不到明显主体时回退整图圆角贴纸，分割失败不阻断识别。
- 识别响应新增 `sticker_url` 与 `predictions[].crop_url`；分类主词条 `words[0].crop_url` 同步指向贴纸；低置信度 `uncertain` 时 `predictions` 可为空，但贴纸与 Top-1 参考类别仍保留。
- 手账支持带图贴纸：`journal.image_url` 随单词一起保存贴纸 URL；新增/修改接口仅接受空或本站 `/media/` 相对路径（拒绝外链、脚本与目录穿越）；旧库启动时自动 `ALTER TABLE` 迁移补列，旧记录默认空字符串。手账卡片、词卡、贴纸画布与分类面板均展示带图贴纸；3 张示例场景图收藏时使用各自 bbox 裁剪图 `crop_url` 作为 `image_url`。
- 前端分类面板新增主体贴纸预览、参考类别卡片与「无法确定」说明；手账卡片有图时显示贴纸图，无图时保留 `WordIcon` 图标兜底。
- 新增 `tools/build_clip_embeddings.py`：可复现地离线生成 400 词文本向量与 `clip_vocab.json`（分词器/文本模型不随仓库分发）。
- 新增许可文件 `licenses/CLIP-MIT.txt`，`THIRD_PARTY_NOTICES.md` 补充 CLIP（MIT）与 U²-Netp（Apache-2.0）来源、版本、SHA-256 与修改说明。
- 新增测试：400 词种子完整性、CLIP 分类与阈值过滤、不确定态仍生成贴纸、缓存命中与按当前阈值重新过滤、手账带图收藏与非法 `image_url` 校验、纯色图回退整图贴纸。

### 变更

- 默认本地识别由 `local-classify`（MobileNetV3）切换为 `local-clip`（CLIP ViT-B/32）；`/api/health` 返回 `provider=local-clip`、`model=clip-vision-q4.onnx`、`words=400`，版本号升至 `0.2.0`。
- 候选词展示规则改为「只显示置信度 > `WJ_CLASSIFY_THRESHOLD`（默认 0.1）的候选，最多 5 个」；Top-1 ≤ 阈值时 `uncertain=true` +「无法确定」，并仅以 Top-1 作参考类别；阈值调高/调低后缓存命中的结果会按当前阈值重新计算。
- 分类词条直接使用 400 词库的完整元数据（中文释义、音标、词性、例句、分类），不再按需 upsert 冷门标签；前端词卡可显示音标与例句。
- 旧库迁移：删除非示例场景的旧 `local-classify` 识别缓存（3 张示例场景缓存保留）；清理不再使用的 ImageNet 冷词，但保留仍被旧手账引用的词条（例如线上历史收藏的 `reflex camera`）。
- 前端文案更新为「本地 CLIP ViT-B/32 · 400 常用词」，统计面板识别来源改为 `local-clip` /「本地识别 · CLIP ViT-B/32」。
- E2E 断言与截图更新：真实照片分类改为 `bus` / 公交车 + 贴纸预览 + 带图收藏，手账卡片校验贴纸图加载，低置信度显示「无法确定」且不展示候选。

### 移除

- 移除 MobileNetV3-Large 100 权重 `backend/models/mobilenetv3_large_100.ra_in1k.onnx`（21.9MB）、`imagenet_labels.json`、`mobilenetv3_config.json`、`mobilenetv3_preprocessor.json` 与 `backend/app/providers/local_classify.py`。
- 移除 `THIRD_PARTY_NOTICES.md` 中的 MobileNetV3 与 ImageNet 中文标签章节；仓库同时不含旧 YOLO11n（AGPL-3.0）资产。

### 测试

- 后端 pytest 15 项通过（含 400 词种子完整性、CLIP 分类候选与贴纸、阈值过滤与缓存重算、纯色图回退整图贴纸、手账带图 CRUD 与 URL 校验、Provider 失败降级）。
- 前端 oxlint 0 warning，`tsc -b` 与 `vite build` 通过。
- Playwright E2E 27 项断言通过（桌面端 19 项 + 移动端 8 项，0 条 console/page error），更新 19 张桌面/移动端截图（含分类贴纸预览、带图手账卡片与无法确定态）。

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
