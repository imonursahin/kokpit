import { useEffect, useState, type ClipboardEvent } from 'react'
import { IMAGE_TYPES, type ImageInput } from '@shared/runner'
import { Icon } from './primitives'
import { onSessionMoved } from '@/data/drafts'

type Pasted = ImageInput & { id: string; url: string }

const MAX_IMAGES = 10

export function withImageMarkers(text: string, count: number): string {
  const markers = Array.from({ length: count }, (_, i) => `[Image #${i + 1}]`).join(' ')
  return [markers, text].filter(Boolean).join(' ')
}

// Phone photos are several MB, and Claude reads images at about 1568 px on the long side anyway.
const MAX_EDGE = 1568
async function shrink(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  if (scale === 1 && file.size < 1_500_000 && (IMAGE_TYPES as readonly string[]).includes(file.type)) return file
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  // PNG keeps its transparency; everything else becomes a JPEG.
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), type, 0.85))
}

// Not crypto.randomUUID: the phone page is served over plain HTTP, where browsers leave it out.
let seq = 0
const kept = new Map<string, Pasted[]>()
onSessionMoved((from, to) => {
  const imgs = kept.get(from)
  if (imgs?.length && !kept.get(to)?.length) kept.set(to, imgs)
  kept.delete(from)
})

export function usePastedImages(key?: string) {
  const [images, setImages] = useState<Pasted[]>(() => (key ? (kept.get(key) ?? []) : []))
  useEffect(() => {
    if (!key) return
    if (images.length) kept.set(key, images)
    else kept.delete(key)
  }, [key, images])

  const add = (files: Blob[]) => {
    for (const file of files.filter((f) => (IMAGE_TYPES as readonly string[]).includes(f.type))) {
      const reader = new FileReader()
      reader.onload = () => {
        const url = String(reader.result)
        const data = url.slice(url.indexOf(',') + 1)
        setImages((cur) =>
          cur.length >= MAX_IMAGES ? cur : [...cur, { id: String(++seq), mediaType: file.type as ImageInput['mediaType'], data, url }]
        )
      }
      reader.readAsDataURL(file)
    }
  }

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...e.clipboardData.files].filter((f) => (IMAGE_TYPES as readonly string[]).includes(f.type))
    if (!files.length) return
    e.preventDefault()
    void addPicked(files)
  }

  /** Images picked from the device (the phone's photo library or camera), made smaller first. */
  const addPicked = async (files: File[]) => add(await Promise.all(files.map(shrink)))

  const payload = (): ImageInput[] => images.map(({ mediaType, data }) => ({ mediaType, data }))

  const tray = images.length ? (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '10px 14px 0' }}>
      {images.map((img, i) => (
        <span key={img.id} style={{ position: 'relative', display: 'flex' }}>
          <img
            src={img.url}
            alt={`Image #${i + 1}`}
            style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }}
          />
          <button
            aria-label={`Remove image ${i + 1}`}
            onClick={() => setImages((cur) => cur.filter((x) => x.id !== img.id))}
            style={{
              position: 'absolute',
              top: -6,
              right: -6,
              width: 18,
              height: 18,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--tx)',
              cursor: 'pointer'
            }}
          >
            <Icon name="close" size={12} color="var(--panel)" />
          </button>
        </span>
      ))}
    </div>
  ) : null

  return { count: images.length, onPaste, addPicked, payload, clear: () => setImages([]), restore: setImages, snapshot: () => images, tray }
}
