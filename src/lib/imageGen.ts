/**
 * Tạo ảnh minh hoạ cho slide qua `/api/image` (server giữ key Xkiro).
 *
 * Server trả data URL; ảnh được thu nhỏ về tối đa 1280px và nén JPEG trước khi
 * lưu vào deck — PNG 1024² của model nặng ~1,2 MB, JPEG cùng cỡ ~150 KB nên
 * localStorage không bị đầy sau vài ảnh.
 */
import { apiFetch } from '@/lib/apiFetch'
import { reportQuota } from '@/lib/llm'

const MAX_EDGE = 1280
const JPEG_QUALITY = 0.85

export interface GeneratedImage {
  dataUrl: string
  model?: string
}

export type ImageOrientation = 'portrait' | 'landscape' | 'square'

/** Prompt tiếng Việt bám nội dung slide; model không vẽ chữ trong ảnh. */
export function buildImagePrompt(
  title?: string,
  bullets?: string[],
  orientation: ImageOrientation = 'portrait',
  /** màu nhấn của theme (hex) để ảnh ăn với bảng màu slide */
  accent?: string,
): string {
  const points = (bullets ?? [])
    .map((bullet) => bullet.trim())
    .filter(Boolean)
    .slice(0, 3)
  const topic = [title?.trim(), ...points].filter(Boolean).join('; ')
  const layout =
    orientation === 'portrait'
      ? 'bố cục dọc, chủ thể ở giữa'
      : orientation === 'square'
        ? 'bố cục vuông, một chủ thể ở giữa trên nền đơn giản (sẽ được cắt tròn)'
        : 'bố cục ngang'
  const palette = accent ? `, tông màu chủ đạo ${accent}` : ''
  return (
    `Minh hoạ giáo dục chuyên nghiệp cho slide: ${topic || 'bài học'}. ` +
    `Phong cách editorial hiện đại, hình khối rõ, tương phản vừa mạnh, màu theo bài giảng${palette}, ` +
    `một chủ thể chính dễ nhận biết, có khoảng trống thoáng, ${layout}, không có chữ, ` +
    // câu tiếng Anh để server không nối thêm lời dặn "chữ trong ảnh viết tiếng Việt" (làm model tưởng được viết chữ)
    `không watermark, không logo, không bố cục trống. No text, no letters, no words anywhere in the image.`
  )
}

/** Chế độ Chuyên nghiệp: ảnh chụp thật theo mô tả của AI (không minh hoạ vector, không chữ). */
export function buildPhotoPrompt(description: string): string {
  return (
    `${description.trim().replace(/[.\s]+$/, '')}. Authentic editorial photograph, natural light, realistic colour, fine detail, ` +
    'clear single subject with open space for overlaid text. No text, no letters, no watermark, no logo, no illustration, no cartoon.'
  )
}

/** Vẽ lại ảnh của slide đã có: bài Chuyên nghiệp dùng ảnh chụp, bài thường dùng tranh minh hoạ. */
export function buildRedrawPrompt(
  pro: boolean | undefined,
  title?: string,
  bullets: string[] = [],
  orientation?: ImageOrientation,
  accent?: string,
): string {
  if (!pro) return buildImagePrompt(title, bullets, orientation, accent)
  const topic = [title, ...bullets.slice(0, 3)].map((text) => text?.trim()).filter(Boolean).join('; ')
  return buildPhotoPrompt(topic || 'A school lesson')
}

/** Thu nhỏ + nén; lỗi canvas thì giữ nguyên ảnh gốc. */
async function shrink(dataUrl: string): Promise<string> {
  const image = new Image()
  image.src = dataUrl
  await image.decode()
  const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) return dataUrl
  // JPEG không có alpha — tô trắng để ảnh không bị nền đen.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', JPEG_QUALITY)
}

export async function generateSlideImage(prompt: string, pro?: boolean): Promise<GeneratedImage> {
  const res = await apiFetch('/api/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, ...(pro ? { pro: true } : {}) }),
  })
  const body = (await res.json().catch(() => ({}))) as { dataUrl?: string; model?: string; error?: string; quota?: unknown }
  reportQuota(body.quota)
  if (!res.ok) throw new Error(body.error ?? `Tạo ảnh thất bại (${res.status})`)
  const dataUrl = body.dataUrl ?? ''
  if (!dataUrl.startsWith('data:image/')) throw new Error('Máy chủ không trả về ảnh hợp lệ')
  try {
    return { dataUrl: await shrink(dataUrl), model: body.model }
  } catch {
    return { dataUrl, model: body.model }
  }
}

/** Layout được nâng cấp bằng ảnh AI sau khi slide đã hiện (bìa luôn có; layout ảnh nếu có chỗ). */
export const IMAGE_LAYOUTS = ['title', 'image-left', 'image-right', 'image-full', 'stat-image']

const MAX_PARALLEL_IMAGES = 2
let running = 0
const waiting: Array<() => void> = []

/**
 * Chạy tác vụ tạo ảnh với tối đa 2 ảnh song song — mỗi ảnh 45–90 giây nên deck 10
 * slide không được bắn cùng lúc nhiều lời gọi vào provider.
 */
export async function queueImage<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL_IMAGES) await new Promise<void>((resolve) => waiting.push(resolve))
  running++
  try {
    return await task()
  } finally {
    running--
    waiting.shift()?.()
  }
}

export interface ProPhoto {
  dataUrl: string
  /** dòng ghi nguồn ảnh */
  credit: string
}

/** Chế độ Chuyên nghiệp: vẽ ảnh AI theo mô tả. Trả null khi không có mô tả. */
export async function loadProPhoto(description: string | undefined): Promise<ProPhoto | null> {
  if (!description?.trim()) return null
  const prompt = buildPhotoPrompt(description)
  // Lỗi thoáng qua thì thử lại; vẫn hỏng (thường do nhà cung cấp từ chối cảnh có người) thì vẽ bản không người để bìa không trống.
  const safe = buildPhotoPrompt(`Atmospheric scene with no people, evoking: ${description.trim().slice(0, 140)}`)
  const generated = await queueImage(() =>
    generateSlideImage(prompt, true).catch(() => generateSlideImage(prompt, true)).catch(() => generateSlideImage(safe, true)),
  )
  return { dataUrl: generated.dataUrl, credit: 'Ảnh minh hoạ do AI tạo' }
}
