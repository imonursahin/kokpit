import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { Step } from './StepRow'

export const SessionIdContext = createContext<string | null>(null)

export type ToolImageRef = { toolUseId: string; index: number }

const MAX_PER_STEP = 20
const cache = new Map<string, string | null>()

export function toolImageRefs(steps: Step[]): ToolImageRef[] {
  return steps.flatMap((st) => {
    const id = st.toolUseId
    if (!id || !st.images || st.images < 1) return []
    return Array.from({ length: Math.min(st.images, MAX_PER_STEP) }, (_, index) => ({ toolUseId: id, index }))
  })
}

function useToolImage(sessionId: string, ref: ToolImageRef, visible: boolean): string | null | undefined {
  const key = `${sessionId}:${ref.toolUseId}:${ref.index}`
  const [url, setUrl] = useState<string | null | undefined>(() => cache.get(key))
  useEffect(() => {
    if (cache.has(key)) {
      setUrl(cache.get(key))
      return
    }
    const api = window.kokpit
    if (!visible || !api) return
    let alive = true
    api
      .toolImage(sessionId, ref.toolUseId, ref.index)
      .then((img) => (img ? `data:${img.mediaType};base64,${img.data}` : null))
      .catch(() => null)
      .then((u) => {
        cache.set(key, u)
        if (alive) setUrl(u)
      })
    return () => {
      alive = false
    }
  }, [key, visible, sessionId, ref.toolUseId, ref.index])
  return url
}

function Thumb({ sessionId, image, onOpen }: { sessionId: string; image: ToolImageRef; onOpen: (url: string) => void }) {
  const box = useRef<HTMLButtonElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el || visible) return
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setVisible(true), { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [visible])
  const url = useToolImage(sessionId, image, visible)
  if (url === null) return null
  return (
    <button
      ref={box}
      onClick={() => url && onOpen(url)}
      aria-label="Open image"
      disabled={!url}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: 140,
        minWidth: 140,
        maxWidth: 320,
        padding: 0,
        borderRadius: 8,
        border: '1px solid var(--line)',
        background: 'var(--hover)',
        overflow: 'hidden',
        cursor: url ? 'zoom-in' : 'default'
      }}
    >
      {url && <img src={url} alt="Image from Claude" style={{ display: 'block', height: '100%', maxWidth: 320, objectFit: 'contain' }} />}
    </button>
  )
}

function Viewer({ url, onClose }: { url: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Image"
      onClick={onClose}
      className="overlay"
      style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 32, background: 'rgba(0,0,0,.6)', cursor: 'zoom-out' }}
    >
      <img src={url} alt="Image from Claude" style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 8, boxShadow: '0 10px 40px rgba(0,0,0,.4)' }} />
    </div>
  )
}

export function ToolImages({ steps }: { steps: Step[] }) {
  const sessionId = useContext(SessionIdContext)
  const [open, setOpen] = useState<string | null>(null)
  const refs = toolImageRefs(steps)
  if (!sessionId || !refs.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {refs.map((r) => (
        <Thumb key={`${r.toolUseId}:${r.index}`} sessionId={sessionId} image={r} onOpen={setOpen} />
      ))}
      {open && <Viewer url={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
