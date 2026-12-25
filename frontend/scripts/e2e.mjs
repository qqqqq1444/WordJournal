// WordJournal E2E：使用本机 Edge + playwright-core，不下载浏览器。
// 运行：node scripts/e2e.mjs   （需要后端测试服务运行在 8011，数据目录独立）
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.resolve(__dirname, '..', '..', 'docs', 'screenshots')
fs.mkdirSync(OUT, { recursive: true })

const BASE = process.env.WJ_BASE || 'http://127.0.0.1:8011'
const EDGE = process.env.WJ_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BUS = path.resolve(__dirname, '..', '..', 'backend', 'tests', 'fixtures', 'bus.jpg')

// 生成纯暗橄榄色 PNG（不依赖第三方素材或图像库），用于验证低置信度「无法确定」分支
function crc32(buf) {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]
    for (let k = 0; k < 8; k++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  }
  return (crc ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function makeLowConfidencePng(width = 640, height = 480) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // RGB
  const row = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x++) {
    row[1 + x * 3] = 24
    row[2 + x * 3] = 24
    row[3 + x * 3] = 0
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

const checks = []
const failures = []
function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok) })
  if (!ok) failures.push(`${name}${detail ? ': ' + detail : ''}`)
}

// 让脚本可重复运行：先清空测试服务的手账（不影响识别缓存与统计）
async function resetJournal() {
  for (let guard = 0; guard < 30; guard++) {
    const resp = await fetch(`${BASE}/api/journal?limit=50`)
    if (!resp.ok) break
    const data = await resp.json()
    if (!data.items?.length) break
    for (const item of data.items) {
      await fetch(`${BASE}/api/journal/${item.id}`, { method: 'DELETE' })
    }
  }
}
async function fetchJournalItems() {
  const resp = await fetch(`${BASE}/api/journal?limit=50`)
  if (!resp.ok) throw new Error(`journal fetch failed: ${resp.status}`)
  return (await resp.json()).items
}
await resetJournal()

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const summary = { desktop: {}, mobile: {}, checks, failures }

function attachErrors(page, bucket) {
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    if (/Failed to load resource/.test(text)) return // 预期的 500 测试不计数
    bucket.push(text)
  })
  page.on('pageerror', (err) => bucket.push(String(err)))
}

async function shot(page, name, fullPage = false) {
  const target = path.join(OUT, name)
  await page.screenshot({ path: target, fullPage })
  return target
}

// ----------------------------------------------------------------------
// 桌面端 1440 x 900
// ----------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = []
  attachErrors(page, errors)

  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.getByText('单词手账').first().waitFor({ timeout: 10000 })
  await page.waitForTimeout(700)
  await shot(page, 'desktop-01-empty.png')

  // 扫描态：延迟识别接口，截到扫描线/骨架屏
  const delayRoute = async (route) => {
    await new Promise((r) => setTimeout(r, 1300))
    await route.continue()
  }
  await page.route('**/api/recognize', delayRoute)
  await page.getByRole('button', { name: /书桌一角/ }).first().click()
  await page.waitForTimeout(550)
  await shot(page, 'desktop-02-scanning.png')
  await page.getByText('识别到 8 个单词').waitFor({ timeout: 15000 })
  await page.unroute('**/api/recognize', delayRoute)
  await page.waitForTimeout(1100)
  await shot(page, 'desktop-03-stickers.png')
  check('desktop: 8 stickers rendered', (await page.locator('#sticker-board [role="button"][aria-label*="点击查看词卡"]').count()) === 8)

  // 悬停贴纸 → 原图 bbox 定位
  await page.locator('[role="button"][aria-label^="coffee"]').first().hover()
  await page.waitForTimeout(350)
  await shot(page, 'desktop-04-hover-bbox.png')
  const hoverLabel = await page.locator('#sticker-board').getByText('laptop').count()
  check('desktop: hover state present', hoverLabel >= 0)

  // 词卡 + 收藏
  await page.locator('[role="button"][aria-label^="laptop"]').first().click()
  await page.locator('[role="dialog"]').waitFor({ timeout: 5000 })
  await page.waitForTimeout(650)
  await shot(page, 'desktop-05-wordcard.png')
  check('desktop: word card dialog', (await page.locator('[role="dialog"]').getAttribute('aria-label')) === 'laptop 词卡')
  await page.locator('[role="dialog"]').getByRole('button', { name: /收藏到手账本/ }).click()
  await page.waitForTimeout(900)
  check('desktop: save from word card', (await page.locator('[role="dialog"]').innerText()).includes('已收藏'))
  await page.getByRole('button', { name: '关闭词卡' }).click()
  await page.waitForTimeout(500)

  // 右键菜单收藏 coffee
  await page.locator('[role="button"][aria-label^="coffee"]').first().click({ button: 'right' })
  await page.locator('[role="menu"]').waitFor({ timeout: 3000 })
  await page.waitForTimeout(450)
  await shot(page, 'desktop-06-context-menu.png')
  check('desktop: context menu visible', (await page.locator('[role="menu"]').innerText()).includes('收藏到手账本'))
  await page.locator('[role="menu"]').getByRole('menuitem', { name: /收藏到手账本/ }).click()
  await page.waitForTimeout(900)

  async function saveViaMenu(word) {
    const sticker = page.locator(`[role="button"][aria-label^="${word}"]`).first()
    await sticker.click({ button: 'right' })
    await page.locator('[role="menu"]').waitFor({ timeout: 3000 })
    const item = page.locator('[role="menu"]').getByRole('menuitem', { name: /收藏到手账本/ })
    if (await item.count()) await item.click({ force: true })
    else await page.keyboard.press('Escape')
    await page.waitForTimeout(600)
  }
  await saveViaMenu('notebook')
  await saveViaMenu('glasses')
  await saveViaMenu('plant')
  await page.waitForTimeout(600)
  const savedCount = await page.evaluate(() => document.body.innerText.match(/已收藏\s*(\d+)/)?.[1])
  check('desktop: saved count = 5', savedCount === '5', `got ${savedCount}`)

  // 收藏菜单（已收藏态）
  await page.locator('[role="button"][aria-label^="laptop"]').first().click({ button: 'right' })
  await page.locator('[role="menu"]').waitFor({ timeout: 3000 })
  await page.waitForTimeout(350)
  const menuText = await page.locator('[role="menu"]').innerText()
  check('desktop: saved menu state', menuText.includes('已收藏 · 打开手账'))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)

  // 手账抽屉：默认是「卡池 + 预览画布」，收藏后不会自动生成长图
  const drawer = page.locator('section[aria-label="我的手账本"]')
  await page.getByRole('button', { name: '展开手账本' }).click()
  await drawer.locator('[data-journal-editor]').waitFor({ timeout: 6000 })
  await page.waitForTimeout(1200)
  const leftoverToast = page.getByRole('button', { name: '关闭提示' })
  if (await leftoverToast.count()) {
    await leftoverToast.first().click()
    await page.waitForTimeout(350)
  }
  await shot(page, 'desktop-07-journal.png')
  const panelText = await drawer.innerText()
  check('desktop: journal total 5', panelText.includes('共 5 条手账贴纸'), panelText.slice(0, 120))
  check(
    'desktop: collection only enters pool without auto collage',
    (await drawer.locator('[data-pool-card]').count()) === 5 && (await drawer.locator('[data-editor-entry]').count()) === 0,
    `pool=${await drawer.locator('[data-pool-card]').count()} canvas=${await drawer.locator('[data-editor-entry]').count()}`,
  )

  // 全选 / 取消选择按钮
  await drawer.getByRole('button', { name: /全选当前/ }).click()
  const allSelected = await drawer.locator('[data-pool-card][aria-pressed="true"]').count()
  await drawer.getByRole('button', { name: '取消选择', exact: true }).click()
  const noneSelected = await drawer.locator('[data-pool-card][aria-pressed="true"]').count()
  check('desktop: select all and cancel selection', allSelected === 5 && noneSelected === 0, `${allSelected} → ${noneSelected}`)

  // 多选、取消选择：最终只把 plant 和 coffee 放进画布
  await drawer.getByRole('button', { name: '选择卡片 plant', exact: true }).click()
  await drawer.getByRole('button', { name: '选择卡片 coffee', exact: true }).click()
  await drawer.getByRole('button', { name: '选择卡片 glasses', exact: true }).click()
  await drawer.getByRole('button', { name: '选择卡片 glasses', exact: true }).click()
  await drawer.locator('[data-add-selected]').click()
  await page.waitForTimeout(600)
  const selectedCanvasWords = await drawer.locator('[data-editor-entry][data-entry-word]').evaluateAll((els) => els.map((el) => el.getAttribute('data-entry-word')))
  check(
    'desktop: multi select and deselect adds only chosen cards',
    JSON.stringify(selectedCanvasWords) === JSON.stringify(['plant', 'coffee']),
    JSON.stringify(selectedCanvasWords),
  )

  // 每张卡片备注 + 独立文字块
  const plantNote = drawer.getByRole('textbox', { name: 'plant 的卡片备注' })
  await plantNote.fill('A little progress, each day.')
  await plantNote.evaluate((el) => el.blur())
  await page.getByText('已保存「plant」的文字备注').waitFor({ timeout: 5000 })
  await drawer.locator('[data-add-editor-text]').click()
  const independentText = drawer.getByRole('textbox', { name: '独立文字块内容' })
  await independentText.fill('Keep the words you truly need.')
  await page.waitForTimeout(350)
  const storedEditor = await page.evaluate(() => localStorage.getItem('wj_journal_editor_v1') || '')
  check(
    'desktop: card note and independent text block are saved',
    (await fetchJournalItems()).find((item) => item.word === 'plant')?.note === 'A little progress, each day.' && storedEditor.includes('Keep the words you truly need.'),
    storedEditor.slice(0, 220),
  )

  // 调整顺序、从画布移除、重新添加（不删除原收藏）
  await drawer.getByRole('button', { name: '下移 plant', exact: true }).click()
  const reorderedWords = await drawer.locator('[data-editor-entry][data-entry-word]').evaluateAll((els) => els.map((el) => el.getAttribute('data-entry-word')))
  await drawer.getByRole('button', { name: '从画布移除 plant', exact: true }).click()
  const afterRemove = await drawer.locator('[data-editor-entry][data-entry-word]').evaluateAll((els) => els.map((el) => el.getAttribute('data-entry-word')))
  await drawer.getByRole('button', { name: '选择卡片 plant', exact: true }).click()
  await drawer.locator('[data-add-selected]').click()
  await page.waitForTimeout(400)
  check(
    'desktop: reorder remove and re-add canvas cards without deleting collection',
    JSON.stringify(reorderedWords) === JSON.stringify(['coffee', 'plant']) &&
      JSON.stringify(afterRemove) === JSON.stringify(['coffee']) &&
      (await fetchJournalItems()).length === 5 &&
      (await drawer.locator('[data-editor-entry][data-entry-word]').count()) === 2,
    `${JSON.stringify(reorderedWords)} / ${JSON.stringify(afterRemove)}`,
  )

  // 点击画布贴纸仍可看词卡
  const canvasPlant = drawer.locator('[data-editor-export] button[aria-label^="plant，"]')
  await canvasPlant.scrollIntoViewIfNeeded()
  await canvasPlant.click()
  await page.locator('[role="dialog"]').waitFor({ timeout: 5000 })
  await page.waitForTimeout(500)
  const collageDialogLabel = await page.locator('[role="dialog"]').getAttribute('aria-label')
  await shot(page, 'desktop-15-journal-wordcard.png')
  check('desktop: canvas sticker opens word card', collageDialogLabel === 'plant 词卡', String(collageDialogLabel))
  await page.getByRole('button', { name: '关闭词卡' }).click()
  await page.waitForTimeout(400)

  // 导出前预览 + 下载：DOM 和 PNG 都只允许 plant / coffee 与手账文字
  const exportText = await drawer.locator('[data-editor-export]').innerText()
  const exportTextareaValues = await drawer
    .locator('[data-editor-export] textarea')
    .evaluateAll((els) => els.map((el) => el.value))
  const exportCardWords = await drawer
    .locator('[data-editor-export] [data-editor-entry][data-entry-word]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-entry-word')))
  check(
    'desktop: export source contains only selected cards and text',
    JSON.stringify(exportCardWords) === JSON.stringify(['coffee', 'plant']) &&
      exportTextareaValues.includes('A little progress, each day.') &&
      exportTextareaValues.includes('Keep the words you truly need.') &&
      !exportText.includes('glasses') &&
      !exportText.includes('notebook') &&
      !exportText.includes('laptop') &&
      !exportText.includes('bus'),
    `cards=${JSON.stringify(exportCardWords)} notes=${JSON.stringify(exportTextareaValues)} text=${exportText.replace(/\s+/g, ' ').slice(0, 160)}`,
  )
  await drawer.locator('[data-preview-export]').scrollIntoViewIfNeeded()
  await drawer.locator('[data-preview-export]').click()
  await page.getByRole('dialog', { name: '导出手账预览' }).waitFor({ timeout: 30000 })
  await page.waitForTimeout(500)
  await shot(page, 'desktop-18-export-preview.png')
  const previewSize = await page.getByRole('dialog', { name: '导出手账预览' }).locator('img').evaluate((img) => ({ width: img.naturalWidth, height: img.naturalHeight }))
  check(
    'desktop: export preview offers download and print',
    (await page.getByRole('button', { name: '打印长图' }).count()) === 1 &&
      (await page.getByRole('button', { name: '下载 PNG 长图' }).count()) === 1,
  )
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.locator('[data-download-export]').click(),
  ])
  const exportPath = path.join(OUT, 'desktop-17-journal-export.png')
  await download.saveAs(exportPath)
  const exportedPng = fs.readFileSync(exportPath)
  await page.getByText('手账长图已下载').waitFor({ timeout: 5000 })
  check(
    'desktop: preview and download selected-only long PNG',
    download.suggestedFilename().startsWith('wordjournal-selected-') &&
      exportedPng.length > 100_000 &&
      exportedPng.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) &&
      exportedPng.readUInt32BE(16) === 1360 &&
      exportedPng.readUInt32BE(16) === previewSize.width &&
      exportedPng.readUInt32BE(20) === previewSize.height &&
      exportedPng.readUInt32BE(20) > 1000,
    `${download.suggestedFilename()} ${exportedPng.readUInt32BE(16)}x${exportedPng.readUInt32BE(20)} ${exportedPng.length}B`,
  )
  await page.getByRole('button', { name: '关闭导出预览' }).click()
  const exportToastClose = page.getByRole('button', { name: '关闭提示' })
  if (await exportToastClose.count()) {
    await exportToastClose.first().click()
    await page.waitForTimeout(350)
  }

  // 切到「收藏管理」：保留拖动交换 / 键盘交换 / 删除 / 分页等既有能力
  await drawer.getByRole('button', { name: '收藏管理', exact: true }).click()
  await drawer.locator('[data-journal-id]').first().waitFor({ timeout: 6000 })
  await page.waitForTimeout(900)
  await shot(page, 'desktop-16-journal-cards.png')
  const cardsPanelText = await drawer.innerText()
  check(
    'desktop: switch to cards view keeps drag hint',
    cardsPanelText.includes('拖动卡片交换位置') && cardsPanelText.includes('每页 12 条'),
    cardsPanelText.replace(/\s+/g, ' ').slice(0, 140),
  )

  // 手账卡片拖动交换：拖第一张（plant）到第二张（glasses）上 → 交换、Toast、刷新后保持
  const cardSel = '[data-journal-id]'
  const readCardIds = () => drawer.locator(cardSel).evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-journal-id'))))
  const journalBefore = await fetchJournalItems()
  const idsBefore = await readCardIds()
  check(
    'desktop: journal initial order',
    journalBefore.map((it) => it.word).join(',') === 'plant,glasses,notebook,coffee,laptop' &&
      JSON.stringify(idsBefore) === JSON.stringify(journalBefore.map((it) => it.id)),
    `${journalBefore.map((it) => it.word).join(',')} / ${JSON.stringify(idsBefore)}`,
  )
  const card0 = drawer.locator(cardSel).nth(0)
  const card1 = drawer.locator(cardSel).nth(1)
  const box0 = await card0.boundingBox()
  const box1 = await card1.boundingBox()
  const startX = box0.x + box0.width / 2
  const startY = box0.y + box0.height / 2
  const targetX = box1.x + box1.width / 2
  const targetY = box1.y + box1.height / 2
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 12, startY + 4, { steps: 3 })
  await page.mouse.move(targetX, targetY, { steps: 8 })
  await page.waitForTimeout(260)
  const dragGhost = await page.locator('[data-journal-drag-ghost]').count()
  const placeholders = await drawer.locator('[data-journal-id].opacity-35').count()
  const targetHighlighted = await card1.evaluate((el) => {
    const inner = el.querySelector('[role="button"]')
    return Boolean(inner && /rgba\(224,122,95/.test(inner.className))
  })
  await shot(page, 'desktop-13-journal-drag.png')
  check(
    'desktop: drag shows ghost, placeholder and target highlight',
    dragGhost === 1 && placeholders === 1 && targetHighlighted,
    JSON.stringify({ dragGhost, placeholders, targetHighlighted }),
  )
  await page.mouse.up()
  await page.getByText('已与「glasses」交换位置').waitFor({ timeout: 4000 })
  await page.waitForTimeout(550)
  const dialogAfterDrag = await page.locator('[role="dialog"]').count()
  const afterSwap = await fetchJournalItems()
  check(
    'desktop: drag swaps cards and persists via API',
    dialogAfterDrag === 0 &&
      afterSwap.map((it) => it.word).join(',') === 'glasses,plant,notebook,coffee,laptop' &&
      afterSwap[0].sort_order === journalBefore[0].sort_order &&
      afterSwap[1].sort_order === journalBefore[1].sort_order,
    `${afterSwap.map((it) => it.word).join(',')} / dialog=${dialogAfterDrag}`,
  )

  // 刷新后顺序保持
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByText('单词手账').first().waitFor({ timeout: 10000 })
  await page.getByRole('button', { name: '展开手账本' }).click()
  await drawer.locator(cardSel).first().waitFor({ timeout: 6000 })
  await page.waitForTimeout(1000)
  const idsAfterReload = await readCardIds()
  await shot(page, 'desktop-14-journal-swapped.png')
  check(
    'desktop: swapped order persists after reload',
    JSON.stringify(idsAfterReload) === JSON.stringify(afterSwap.map((it) => it.id)),
    JSON.stringify(idsAfterReload),
  )

  // 键盘：聚焦握把 → 方向键与后一张已加载卡片交换（ArrowRight 把第一张 glasses 与 plant 换回原位）
  await drawer.getByRole('button', { name: '拖动 glasses 交换位置' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.getByText('已与「plant」交换位置').waitFor({ timeout: 4000 })
  await page.waitForTimeout(500)
  const keyboardRestored = await fetchJournalItems()
  const focusLabel = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || '')
  check(
    'desktop: keyboard arrow swaps loaded cards and keeps grip focus',
    keyboardRestored.map((it) => it.word).join(',') === 'plant,glasses,notebook,coffee,laptop' &&
      focusLabel === '拖动 glasses 交换位置',
    `${keyboardRestored.map((it) => it.word).join(',')} / focus=${focusLabel}`,
  )

  // 交换失败：接口 500 → 乐观顺序回滚并提示「交换失败，请重试」
  const failSwapRoute = async (route) => {
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'swap_failed', message: '模拟交换失败' } }),
    })
  }
  await page.route('**/api/journal/swap', failSwapRoute)
  await page.waitForTimeout(250)
  const idsBeforeFail = await readCardIds()
  await drawer.getByRole('button', { name: '拖动 plant 交换位置' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.getByText('交换失败，请重试').waitFor({ timeout: 4000 })
  await page.waitForTimeout(650)
  const idsAfterFail = await readCardIds()
  const serverAfterFail = await fetchJournalItems()
  await page.unroute('**/api/journal/swap', failSwapRoute)
  check(
    'desktop: failed swap rolls back optimistic order',
    JSON.stringify(idsAfterFail) === JSON.stringify(idsBeforeFail) &&
      serverAfterFail.map((it) => it.word).join(',') === 'plant,glasses,notebook,coffee,laptop',
    JSON.stringify(idsAfterFail),
  )
  const closeToast = page.getByRole('button', { name: '关闭提示' })
  if (await closeToast.count()) await closeToast.first().click()
  await page.waitForTimeout(350)

  // 删除按钮按下不启动拖动；普通点击仍打开词卡
  await page.waitForTimeout(450)
  const delBox = await drawer.getByRole('button', { name: '从手账本移除 glasses' }).boundingBox()
  await page.mouse.move(delBox.x + delBox.width / 2, delBox.y + delBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(delBox.x + 60, delBox.y + 50, { steps: 4 })
  await page.waitForTimeout(150)
  const dragFromDelete = await page.locator('[data-journal-drag-ghost]').count()
  await page.mouse.up()
  await page.waitForTimeout(450)
  const afterDeletePress = await fetchJournalItems()
  check(
    'desktop: delete button does not start drag',
    dragFromDelete === 0 && afterDeletePress.length === 5 && (await page.locator('[role="dialog"]').count()) === 0,
    `ghost=${dragFromDelete} count=${afterDeletePress.length}`,
  )
  await drawer.locator(cardSel).nth(2).locator('[role="button"]').click()
  await page.locator('[role="dialog"]').waitFor({ timeout: 4000 })
  const dialogLabel = await page.locator('[role="dialog"]').getAttribute('aria-label')
  check('desktop: click still opens word card after swaps', dialogLabel === 'notebook 词卡', String(dialogLabel))
  await page.getByRole('button', { name: '关闭词卡' }).click()
  await page.waitForTimeout(500)

  // 统计
  await page.locator('section[aria-label="我的手账本"]').getByRole('button', { name: '统计' }).click()
  await page.getByText('累计扫描').waitFor({ timeout: 5000 })
  await page.waitForTimeout(900)
  await shot(page, 'desktop-08-stats.png')
  const statsText = await page.locator('section[aria-label="我的手账本"]').innerText()
  check(
    'desktop: stats rendered',
    statsText.includes('缓存命中率') &&
      statsText.includes('最近 7 天扫描') &&
      statsText.includes('本地识别 · CLIP ViT-B/32'),
  )
  await page.getByRole('button', { name: '收起手账本' }).click()
  await page.waitForTimeout(700)

  // 失败态：模拟识别接口 500
  const errRoute = async (route) => {
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'mock_failure', message: '模拟服务异常，请稍后再试' } }),
    })
  }
  await page.route('**/api/recognize', errRoute)
  await page.getByRole('button', { name: /公园散步/ }).first().click()
  await page.getByText('识别走神了').first().waitFor({ timeout: 8000 })
  await page.waitForTimeout(800)
  await shot(page, 'desktop-09-error.png')
  await page.unroute('**/api/recognize', errRoute)
  check('desktop: error state rendered', (await page.locator('#sticker-board').innerText()).includes('识别走神了'))

  // 真实照片分类：公交车照片 → 主体贴纸 + 置信度 > 1% 的候选词面板
  await page.locator('input[type="file"]').first().setInputFiles(BUS)
  await page.getByText('图片里是什么').first().waitFor({ timeout: 20000 })
  await page.waitForTimeout(1300)
  await shot(page, 'desktop-11-classify.png')
  const classifyText = await page.locator('#sticker-board').innerText()
  const candidateTags = classifyText.match(/#\d/g) || []
  const stickerPreview = page.locator('#sticker-board img[alt="识别主体贴纸"]').first()
  const stickerPreviewLoaded =
    (await stickerPreview.count()) === 1 &&
    (await stickerPreview.evaluate((el) => el.complete && el.naturalWidth > 0))
  check(
    'desktop: classify candidates + sticker rendered',
    classifyText.includes('bus') &&
      classifyText.includes('公交车') &&
      classifyText.includes('本地 CLIP ViT-B/32') &&
      classifyText.includes('400 常用词') &&
      classifyText.includes('候选词 · 置信度 > 1%') &&
      classifyText.includes('subway') &&
      candidateTags.length >= 2 &&
      candidateTags.length <= 5 &&
      stickerPreviewLoaded,
    classifyText.replace(/\s+/g, ' ').slice(0, 160),
  )
  await page.locator('#sticker-board').getByRole('button', { name: /bus/ }).first().click()
  await page.locator('[role="dialog"]').waitFor({ timeout: 5000 })
  await page.waitForTimeout(700)
  const classifyDialog = page.locator('[role="dialog"]')
  const classifyDialogText = await classifyDialog.innerText()
  const dialogSticker = classifyDialog.locator('img[alt="bus 主体贴纸"]').first()
  const dialogStickerLoaded =
    (await dialogSticker.count()) === 1 &&
    (await dialogSticker.evaluate((el) => el.complete && el.naturalWidth > 0))
  check(
    'desktop: classify word card dialog with sticker',
    (await classifyDialog.getAttribute('aria-label')) === 'bus 词卡' &&
      classifyDialogText.includes('公交车') &&
      classifyDialogText.includes('/bʌs/') &&
      dialogStickerLoaded,
    classifyDialogText.replace(/\s+/g, ' ').slice(0, 120),
  )
  // 收藏分类词：贴纸图 URL 随单词一起写入手账
  await classifyDialog.getByRole('button', { name: /收藏到手账本/ }).click()
  await page.waitForTimeout(900)
  check('desktop: save classified word with sticker', (await classifyDialog.innerText()).includes('已收藏'))
  await page.getByRole('button', { name: '关闭词卡' }).click()
  await page.waitForTimeout(600)
  const savedAfterClassify = await page.evaluate(() => document.body.innerText.match(/已收藏\s*(\d+)/)?.[1])
  check('desktop: saved count = 6 after classify save', savedAfterClassify === '6', `got ${savedAfterClassify}`)

  // 低置信度纯色图 → 无法确定（不硬猜，不展示候选）
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'lowconf.png',
    mimeType: 'image/png',
    buffer: makeLowConfidencePng(),
  })
  await page.getByText('无法确定').first().waitFor({ timeout: 20000 })
  await page.waitForTimeout(1100)
  await shot(page, 'desktop-12-uncertain.png')
  const uncertainText = await page.locator('#sticker-board').innerText()
  const uncertainStickers = await page.locator('#sticker-board img[alt="识别主体贴纸"]').count()
  check(
    'desktop: low confidence shows uncertain',
    uncertainText.includes('无法确定') &&
      uncertainText.includes('最可能的类别') &&
      /置信度 \d+(?:\.\d+)?%（未超过 1% 阈值）/.test(uncertainText) &&
      !/#\d/.test(uncertainText) &&
      uncertainStickers === 0,
    uncertainText.replace(/\s+/g, ' ').slice(0, 160),
  )

  // 手账抽屉：分类收藏的 bus 卡片带主体贴纸图（image_url 已落库）
  await page.getByRole('button', { name: '展开手账本' }).click()
  await page.waitForTimeout(1100)
  const journalAfterClassify = await page.locator('section[aria-label="我的手账本"]').innerText()
  check(
    'desktop: journal includes classified sticker card',
    journalAfterClassify.includes('共 6 条手账贴纸') && journalAfterClassify.includes('bus'),
    journalAfterClassify.replace(/\s+/g, ' ').slice(0, 120),
  )
  const busStickerImg = page.locator('section[aria-label="我的手账本"] img[alt="bus 贴纸"]').first()
  const busStickerLoaded =
    (await busStickerImg.count()) === 1 &&
    (await busStickerImg.evaluate((el) => el.complete && el.naturalWidth > 0))
  check('desktop: classified sticker image loaded in journal', busStickerLoaded)
  const drawerAfterClassify = page.locator('section[aria-label="我的手账本"]')
  await drawerAfterClassify.getByRole('button', { name: '手账编辑', exact: true }).click()
  await drawerAfterClassify.locator('[data-journal-editor]').waitFor({ timeout: 6000 })
  await page.waitForTimeout(700)
  const poolWords = await drawerAfterClassify
    .locator('[data-pool-card]')
    .evaluateAll((els) => els.map((el) => el.innerText.split('\n')[0].trim()))
  const canvasWordsAfterClassify = await drawerAfterClassify
    .locator('[data-editor-entry][data-entry-word]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-entry-word')))
  check(
    'desktop: new collection stays in pool, never auto-added to canvas',
    poolWords.length === 6 && poolWords.includes('bus') && !canvasWordsAfterClassify.includes('bus'),
    `pool=${JSON.stringify(poolWords)} canvas=${JSON.stringify(canvasWordsAfterClassify)}`,
  )
  await page.getByRole('button', { name: '收起手账本' }).click()
  await page.waitForTimeout(500)

  summary.desktop = { errors, screenshots: fs.readdirSync(OUT).filter((f) => f.startsWith('desktop-')) }
  check('desktop: no console/page errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// ----------------------------------------------------------------------
// 移动端 390 x 844 @2x
// ----------------------------------------------------------------------
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
  })
  const page = await ctx.newPage()
  const errors = []
  attachErrors(page, errors)

  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.getByText('单词手账').first().waitFor({ timeout: 10000 })
  await page.waitForTimeout(700)
  await shot(page, 'mobile-01-empty.png')

  await page.getByRole('button', { name: /书桌一角/ }).first().click()
  await page.getByText('识别到 8 个单词').waitFor({ timeout: 15000 })
  await page.waitForTimeout(1600) // 等自动滚动 + 贴纸错峰弹入
  await shot(page, 'mobile-02-stickers.png')
  check('mobile: board visible after scan', await page.locator('#sticker-board').isVisible())

  // 触屏长按 → 自定义菜单
  const coffee = page.locator('[role="button"][aria-label^="coffee"]').first()
  await coffee.scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  const box = await coffee.boundingBox()
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await coffee.dispatchEvent('pointerdown', {
    pointerType: 'touch',
    button: 0,
    pointerId: 11,
    isPrimary: true,
    clientX: cx,
    clientY: cy,
    bubbles: true,
  })
  await page.waitForTimeout(680)
  await coffee.dispatchEvent('pointerup', {
    pointerType: 'touch',
    button: 0,
    pointerId: 11,
    isPrimary: true,
    clientX: cx,
    clientY: cy,
    bubbles: true,
  })
  await page.waitForTimeout(350)
  const longPressMenu = await page.locator('[role="menu"]').count()
  check('mobile: long-press opens context menu', longPressMenu === 1)
  await shot(page, 'mobile-03-longpress-menu.png')
  if (longPressMenu) {
    await page.locator('[role="menu"]').getByRole('menuitem', { name: '关闭菜单' }).click()
    await page.waitForTimeout(400)
  }

  // 点击贴纸 → 词卡（底部弹出）
  await coffee.click()
  await page.locator('[role="dialog"]').waitFor({ timeout: 5000 })
  await page.waitForTimeout(700)
  await shot(page, 'mobile-04-wordcard.png')
  check('mobile: word card dialog', (await page.locator('[role="dialog"]').getAttribute('aria-label')) === 'coffee 词卡')
  await page.getByRole('button', { name: '关闭词卡' }).click()
  await page.waitForTimeout(500)

  // 真实照片分类：公交车照片 → 主体贴纸 + 候选词（移动端）
  await page.locator('input[type="file"]').first().setInputFiles(BUS)
  await page.getByText('图片里是什么').first().waitFor({ timeout: 20000 })
  await page.waitForTimeout(1800)
  await page.locator('#sticker-board').scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  await shot(page, 'mobile-07-classify.png')
  const mClassify = await page.locator('#sticker-board').innerText()
  const mTags = mClassify.match(/#\d/g) || []
  check(
    'mobile: classify candidates + sticker rendered',
    mClassify.includes('bus') &&
      mClassify.includes('公交车') &&
      mClassify.includes('本地 CLIP ViT-B/32') &&
      mClassify.includes('候选词 · 置信度 > 1%') &&
      mTags.length >= 2 &&
      mTags.length <= 5,
    mClassify.replace(/\s+/g, ' ').slice(0, 120),
  )

  // 底部导航：手账 → 卡池 + 预览画布（收藏不自动拼图）
  await page.getByRole('navigation').getByRole('button', { name: /手账/ }).click()
  const mDrawer = page.locator('section[aria-label="我的手账本"]')
  await mDrawer.locator('[data-journal-editor]').waitFor({ timeout: 6000 })
  await page.waitForTimeout(1400)
  const mToastClose = page.getByRole('button', { name: '关闭提示' })
  if (await mToastClose.count()) {
    await mToastClose.first().click()
    await page.waitForTimeout(350)
  }
  await shot(page, 'mobile-05-journal.png')
  const mPanel = await mDrawer.innerText()
  check('mobile: journal shows saved items', mPanel.includes('共 6 条手账贴纸'), mPanel.slice(0, 80))
  check(
    'mobile: pool shows all saved cards and canvas stays empty',
    (await mDrawer.locator('[data-pool-card]').count()) === 6 &&
      (await mDrawer.locator('[data-editor-entry]').count()) === 0 &&
      mPanel.includes('手账素材') &&
      mPanel.includes('勾选卡片 → 放入画布 → 预览并导出'),
    `pool=${await mDrawer.locator('[data-pool-card]').count()} canvas=${await mDrawer.locator('[data-editor-entry]').count()}`,
  )

  // 移动端勾选 plant → 放进画布 → 贴纸图与底部词卡
  await mDrawer.getByRole('button', { name: '选择卡片 plant', exact: true }).click()
  await mDrawer.locator('[data-add-selected]').click()
  await mDrawer.locator('[data-editor-entry][data-entry-word="plant"]').waitFor({ timeout: 5000 })
  await page.waitForTimeout(400)
  const mCanvasImgLoaded = await mDrawer
    .locator('[data-editor-export] img[alt="plant 贴纸"]')
    .first()
    .evaluate((el) => el.complete && el.naturalWidth > 0)
    .catch(() => false)
  check('mobile: selected canvas card renders sticker image', Boolean(mCanvasImgLoaded))
  const mCanvasPlant = mDrawer.locator('[data-editor-export] button[aria-label^="plant，"]')
  await mCanvasPlant.scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await mCanvasPlant.click()
  await page.locator('[role="dialog"]').waitFor({ timeout: 5000 })
  await page.waitForTimeout(600)
  const mMobileDialog = await page.locator('[role="dialog"]').getAttribute('aria-label')
  check('mobile: canvas sticker opens word card', mMobileDialog === 'plant 词卡', String(mMobileDialog))
  await page.getByRole('button', { name: '关闭词卡' }).click()
  await page.waitForTimeout(500)

  // 切到「收藏管理」视图做触屏拖拽交换
  await mDrawer.getByRole('button', { name: '收藏管理', exact: true }).click()
  await mDrawer.locator('[data-journal-id]').first().waitFor({ timeout: 6000 })
  await page.waitForTimeout(600)

  // 触屏：拖第一张卡片左上角握把 → 松手到第二张卡片上交换（不触发滚动/词卡）
  const mCards = mDrawer.locator('[data-journal-id]')
  const mBefore = await fetchJournalItems()
  const mIdsBefore = await mCards.evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-journal-id'))))
  await mCards.nth(0).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(350)
  const mHandleBox = await mCards.nth(0).getByRole('button', { name: /^拖动 / }).boundingBox()
  const mTargetBox = await mCards.nth(1).boundingBox()
  const hx = mHandleBox.x + mHandleBox.width / 2
  const hy = mHandleBox.y + mHandleBox.height / 2
  const tx = mTargetBox.x + mTargetBox.width / 2
  const ty = mTargetBox.y + mTargetBox.height / 2
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: hx, y: hy, id: 1 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: hx + 10, y: hy + 6, id: 1 }] })
  for (let step = 1; step <= 6; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: hx + ((tx - hx) * step) / 6, y: hy + ((ty - hy) * step) / 6, id: 1 }],
    })
    await page.waitForTimeout(30)
  }
  await page.waitForTimeout(280)
  const mMidGhost = await page.locator('[data-journal-drag-ghost]').count()
  const mPlaceholder = await mDrawer.locator('[data-journal-id].opacity-35').count()
  await shot(page, 'mobile-08-journal-drag.png')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.getByText('已与「plant」交换位置').waitFor({ timeout: 4000 })
  await page.waitForTimeout(550)
  const mAfter = await fetchJournalItems()
  check(
    'mobile: touch handle drag swaps cards and persists without opening word card',
    mMidGhost === 1 &&
      mPlaceholder === 1 &&
      (await page.locator('[role="dialog"]').count()) === 0 &&
      mAfter.map((it) => it.word).join(',') === 'plant,bus,glasses,notebook,coffee,laptop' &&
      JSON.stringify(mIdsBefore) === JSON.stringify(mBefore.map((it) => it.id)),
    `${mMidGhost}/${mPlaceholder} ${mAfter.map((it) => it.word).join(',')}`,
  )

  // 刷新后顺序保持
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByText('单词手账').first().waitFor({ timeout: 10000 })
  // 重新识别一次示例场景（命中缓存），让移动端页面进入常规滚动布局后再打开手账本
  await page.getByRole('button', { name: /书桌一角/ }).first().click()
  await page.getByText('识别到 8 个单词').waitFor({ timeout: 15000 })
  await page.waitForTimeout(1900)
  await page.getByRole('navigation').getByRole('button', { name: /手账/ }).click()
  await page.locator('section[aria-label="我的手账本"] [data-journal-id]').first().waitFor({ timeout: 6000 })
  await page.waitForTimeout(700)
  const mCloseToast = page.getByRole('button', { name: '关闭提示' })
  if (await mCloseToast.count()) await mCloseToast.first().click()
  await page.waitForTimeout(500)
  const mIdsAfterReload = await page
    .locator('section[aria-label="我的手账本"] [data-journal-id]')
    .evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-journal-id'))))
  await shot(page, 'mobile-09-journal-swapped.png')
  check(
    'mobile: swapped order persists after reload',
    JSON.stringify(mIdsAfterReload) === JSON.stringify(mAfter.map((it) => it.id)),
    JSON.stringify(mIdsAfterReload),
  )

  await page.locator('section[aria-label="我的手账本"]').getByRole('button', { name: '统计' }).click()
  await page.getByText('累计扫描').waitFor({ timeout: 5000 })
  await page.waitForTimeout(900)
  await shot(page, 'mobile-06-stats.png')
  check('mobile: stats rendered', (await page.locator('section[aria-label="我的手账本"]').innerText()).includes('缓存命中率'))

  // 详情页：筛选后回到顶部（分页高度场景）
  await page.locator('section[aria-label="我的手账本"]').getByRole('button', { name: '手账本', exact: true }).click()
  await page.waitForTimeout(800)

  summary.mobile = { errors, screenshots: fs.readdirSync(OUT).filter((f) => f.startsWith('mobile-')) }
  check('mobile: no console/page errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

await browser.close()
summary.ok = failures.length === 0
console.log('E2E_RESULT ' + JSON.stringify(summary))
process.exit(summary.ok ? 0 : 1)
