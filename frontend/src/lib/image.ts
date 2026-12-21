export interface CompressedImage {
  blob: Blob
  width: number
  height: number
  originalSize: number
  size: number
  type: string
  name: string
}

export const MAX_EDGE = 1280
export const JPEG_QUALITY = 0.85

let webpSupport: boolean | null = null

function supportsWebp(): boolean {
  if (webpSupport !== null) return webpSupport
  try {
    const c = document.createElement('canvas')
    c.width = 1
    c.height = 1
    webpSupport = c.toDataURL('image/webp').startsWith('data:image/webp')
  } catch {
    webpSupport = false
  }
  return webpSupport
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('图片压缩失败，请换一张试试'))),
      type,
      quality,
    )
  })
}

/** 上传前用 Canvas 压缩：长边 ≤1280，WebP（不支持则 JPEG）0.85。 */
export async function compressImage(file: File): Promise<CompressedImage> {
  if (/\.(heic|heif)$/i.test(file.name) || /hei[cf]/i.test(file.type)) {
    throw new Error('暂不支持 HEIC 格式，请先转换为 JPG / PNG / WebP')
  }
  const looksImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name)
  if (!looksImage) throw new Error('请选择一张 JPG / PNG / WebP 图片')
  if (file.size > 25 * 1024 * 1024) throw new Error('图片超过 25MB，请换一张小一点的')

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('图片打不开，可能已损坏，请换一张')
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('当前浏览器不支持图片压缩，请更换浏览器')
  }
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#FDF8F2'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const type = supportsWebp() ? 'image/webp' : 'image/jpeg'
  const blob = await toBlob(canvas, type, JPEG_QUALITY)
  const base = file.name.replace(/\.[^.]+$/, '') || 'photo'
  return {
    blob,
    width,
    height,
    originalSize: file.size,
    size: blob.size,
    type,
    name: `${base}.${type === 'image/webp' ? 'webp' : 'jpg'}`,
  }
}

export async function fetchDemoFile(url: string, name: string): Promise<File> {
  let resp: Response
  try {
    resp = await fetch(url)
  } catch {
    throw new Error('示例图片加载失败，请确认后端已启动')
  }
  if (!resp.ok) throw new Error('示例图片加载失败，请稍后再试')
  const blob = await resp.blob()
  return new File([blob], `${name}.jpg`, { type: blob.type || 'image/jpeg' })
}
