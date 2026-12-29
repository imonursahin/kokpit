import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { BannerTone } from '@/data/banners'
import { Icon } from './primitives'

const TONE: Record<BannerTone, { fg: string; icon: string }> = {
  warn: { fg: 'var(--wait-tx)', icon: 'warning' },
  error: { fg: 'var(--err)', icon: 'error' },
  ok: { fg: 'var(--ok)', icon: 'check_circle' }
}

export function Banner({ tone, children, onDismiss }: { tone: BannerTone; children: ReactNode; onDismiss?: () => void }) {
  const t = TONE[tone]
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="selectable"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 9,
        padding: '7px 10px 7px 11px',
        borderLeft: `2px solid ${t.fg}`,
        background: 'var(--hover)',
        borderRadius: '2px 8px 8px 2px',
        color: 'var(--tx2)',
        fontSize: 12.5,
        lineHeight: 1.5,
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        flexShrink: 0
      }}
    >
      <span style={{ display: 'flex', height: 19, alignItems: 'center', flexShrink: 0 }}>
        <Icon name={t.icon} size={15} color={t.fg} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>{children}</span>
      {onDismiss && (
        <button aria-label="Dismiss" title="Dismiss" onClick={onDismiss} className="menu-item" style={{ display: 'flex', padding: 2, margin: '-1px 0', borderRadius: 5, cursor: 'pointer', flexShrink: 0 }}>
          <Icon name="close" size={14} color="var(--tx3)" />
        </button>
      )}
    </div>
  )
}

export function toastDuration(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return words > 12 ? 5_000 : 3_000
}

export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  const [hover, setHover] = useState(false)
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    if (hover) return
    const t = window.setTimeout(() => done.current(), toastDuration(text))
    return () => window.clearTimeout(t)
  }, [text, hover])
  return (
    <div style={{ position: 'relative', height: 0 }}>
      <div
        role="status"
        aria-live="polite"
        className="toast-in selectable"
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{
          position: 'absolute',
          bottom: 10,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          maxWidth: 'min(560px, 90%)',
          width: 'max-content',
          padding: '7px 8px 7px 11px',
          background: 'var(--panel)',
          border: '1px solid var(--line)',
          borderRadius: 10,
          boxShadow: 'var(--pop)',
          fontSize: 12.5,
          lineHeight: 1.45,
          color: 'var(--tx)'
        }}
      >
        <Icon name="check_circle" size={15} color="var(--ok)" />
        <span style={{ minWidth: 0 }}>{text}</span>
        <button aria-label="Dismiss" title="Dismiss" onClick={onDone} className="menu-item" style={{ display: 'flex', padding: 2, borderRadius: 5, cursor: 'pointer', flexShrink: 0 }}>
          <Icon name="close" size={14} color="var(--tx3)" />
        </button>
      </div>
    </div>
  )
}
