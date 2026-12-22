import { useRef, useState } from 'react'
import { Icon } from './primitives'
import { loadReplies, type QuickReply } from '@/data/quickReplies'
import { useDismiss } from '@/data/useDismiss'

export function QuickReplies({ onPick, onManage, disabled }: { onPick: (text: string) => void; onManage?: () => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const [replies, setReplies] = useState<QuickReply[]>([])
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, ref, () => setOpen(false))

  const toggle = () => {
    if (!open) setReplies(loadReplies())
    setOpen((v) => !v)
  }

  return (
    <div ref={ref} style={{ position: 'relative', display: 'flex' }}>
      <button
        aria-label="Quick replies"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Quick replies"
        disabled={disabled}
        onClick={toggle}
        className={open ? undefined : 'menu-item'}
        style={{ width: 28, height: 28, borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: disabled ? 'default' : 'pointer', background: open ? 'var(--hover)' : undefined, opacity: disabled ? 0.5 : 1 }}
      >
        <Icon name="quickreply" size={18} color="var(--tx2)" />
      </button>
      {open && (
        <div role="menu" style={{ position: 'absolute', left: 0, bottom: 'calc(100% + 8px)', width: 300, maxHeight: 340, overflow: 'auto', zIndex: 40, padding: 4, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, boxShadow: 'var(--pop)', display: 'flex', flexDirection: 'column' }}>
          {replies.length === 0 && <div style={{ padding: '10px 12px', fontSize: 12.5, color: 'var(--tx3)' }}>No quick replies yet.</div>}
          {replies.map((r) => (
            <button
              key={r.title}
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setOpen(false)
                onPick(r.message)
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '8px 10px', borderRadius: 7, textAlign: 'left', cursor: 'pointer' }}
            >
              <span style={{ fontSize: 13, fontWeight: 500 }}>{r.title}</span>
              {r.message !== r.title && (
                <span style={{ fontSize: 12, color: 'var(--tx3)', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{r.message}</span>
              )}
            </button>
          ))}
          {onManage && (
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setOpen(false)
                onManage()
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, padding: '8px 10px', borderTop: '1px solid var(--line-soft)', borderRadius: 7, fontSize: 12.5, color: 'var(--tx2)', cursor: 'pointer' }}
            >
              <Icon name="settings" size={15} color="var(--tx3)" />
              Edit in Settings
            </button>
          )}
        </div>
      )}
    </div>
  )
}
