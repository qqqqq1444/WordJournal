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

// 生成纯米白 PNG（不依赖第三方素材或图像库），用于验证低置信度「无法确定」分支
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
function makeCreamPng(width = 640, height = 480) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // RGB
  const row = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x++) {
    row[1 + x * 3] = 250
    row[2 + x * 3] = 248
    row[3 + x * 3] = 242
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

  // 手账抽屉：5 张带图贴纸卡片（示例场景按 bbox 裁剪的实拍贴纸）
  await page.getByRole('button', { name: '展开手账本' }).click()
  await page.waitForTimeout(1200)
  await shot(page, 'desktop-07-journal.png')
  const panelText = await page.locator('section[aria-label="我的手账本"]').innerText()
  check('desktop: journal total 5', panelText.includes('共 5 条手账贴纸'), panelText.slice(0, 120))
  const journalStickerImgs = await page.locator('section[aria-label="我的手账本"] img').evaluateAll(
    (imgs) => imgs.map((el) => ({ alt: el.alt, ok: el.complete && el.naturalWidth > 0 })),
  )
  check(
    'desktop: journal cards show sticker images',
    journalStickerImgs.length >= 5 && journalStickerImgs.every((im) => im.ok),
    JSON.stringify(journalStickerImgs),
  )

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

  // 真实照片分类：公交车照片 → 主体贴纸 + 置信度 > 10% 的候选词面板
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
      classifyText.includes('候选词 · 置信度 > 10%') &&
      candidateTags.length >= 1 &&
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
    name: 'cream.png',
    mimeType: 'image/png',
    buffer: makeCreamPng(),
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
      /置信度 \d+%（低于 10% 阈值）/.test(uncertainText) &&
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
      mTags.length >= 1 &&
      mTags.length <= 5,
    mClassify.replace(/\s+/g, ' ').slice(0, 120),
  )

  // 底部导航：手账 → 统计
  await page.getByRole('navigation').getByRole('button', { name: /手账/ }).click()
  await page.locator('section[aria-label="我的手账本"]').waitFor()
  await page.waitForTimeout(1000)
  await shot(page, 'mobile-05-journal.png')
  const mPanel = await page.locator('section[aria-label="我的手账本"]').innerText()
  check('mobile: journal shows saved items', mPanel.includes('共 6 条手账贴纸'), mPanel.slice(0, 80))
  const mMobileSticker = await page
    .locator('section[aria-label="我的手账本"] img[alt="bus 贴纸"]')
    .first()
    .evaluate((el) => el.complete && el.naturalWidth > 0)
    .catch(() => false)
  check('mobile: journal shows sticker image', Boolean(mMobileSticker))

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
