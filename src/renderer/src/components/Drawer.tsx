import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './primitives'

export function Drawer({ title, subtitle, badge, onClose, children, footer, width = 460 }: { title: string; subtitle?: ReactNode; badge?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      previous?.focus?.()
    }
  }, [onClose])
  return (
    <div role="presentation" className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()} style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', zIndex: 40, display: 'flex', justifyContent: 'flex-end' }}>
      <aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        style={{ width: `min(${width}px, 92vw)`, height: '100%', background: 'var(--panel)', borderLeft: '1px solid var(--line)', boxShadow: 'var(--pop)', display: 'flex', flexDirection: 'column', outline: 'none' }}
      >
        <header style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '20px 22px 14px', borderBottom: '1px solid var(--line)' }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
              {badge}
            </div>
            {subtitle && <div style={{ fontSize: 12.5, color: 'var(--tx3)' }}>{subtitle}</div>}
          </div>
          <button aria-label="Close" onClick={onClose} style={{ display: 'flex', padding: 4, borderRadius: 6, cursor: 'pointer' }} className="menu-item">
            <Icon name="close" size={18} color="var(--tx2)" />
          </button>
        </header>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 20 }}>{children}</div>
        {footer && <footer style={{ padding: '12px 22px', borderTop: '1px solid var(--line)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>{footer}</footer>}
      </aside>
    </div>
  )
}
