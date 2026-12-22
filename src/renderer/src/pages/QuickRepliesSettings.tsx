import { useState } from 'react'
import { Icon } from '@/components/primitives'
import { DEFAULT_REPLIES, MAX_MESSAGE, MAX_REPLIES, MAX_TITLE, loadReplies, saveReplies, type QuickReply } from '@/data/quickReplies'

const field = { border: '1px solid var(--line)', borderRadius: 7, background: 'var(--panel)', color: 'var(--tx)', fontSize: 13, padding: '0 10px' } as const

export function QuickRepliesSettings() {
  const [items, setItems] = useState<QuickReply[]>(loadReplies)
  const [open, setOpen] = useState<number | null>(null)
  const update = (next: QuickReply[]) => {
    setItems(next)
    saveReplies(next)
  }
  const edit = (i: number, patch: Partial<QuickReply>) => update(items.map((r, n) => (n === i ? { ...r, ...patch } : r)))
  const move = (i: number, by: number) => {
    const j = i + by
    if (j < 0 || j >= items.length) return
    const next = [...items]
    const [moved] = next.splice(i, 1)
    if (moved) next.splice(j, 0, moved)
    update(next)
    setOpen(j)
  }
  const remove = (i: number) => {
    update(items.filter((_, n) => n !== i))
    setOpen(null)
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {items.length === 0 && <div style={{ fontSize: 13, color: 'var(--tx3)' }}>No quick replies yet. The quick reply button in the message box stays empty until you add one. Picking one puts its message in the box, you send it yourself.</div>}
      {items.map((r, i) => {
        const on = open === i
        return (
          <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 10, overflow: 'hidden' }}>
            <button
              onClick={() => setOpen(on ? null : i)}
              aria-expanded={on}
              style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '10px 12px', textAlign: 'left', cursor: 'pointer' }}
            >
              <Icon name={on ? 'expand_more' : 'chevron_right'} size={18} color="var(--tx3)" />
              <span style={{ fontSize: 13, fontWeight: 500, flexShrink: 0, color: r.title.trim() ? 'var(--tx)' : 'var(--tx3)' }}>{r.title.trim() || 'Untitled'}</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.message.split('\n')[0]}</span>
            </button>
            {on && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '4px 12px 12px', borderTop: '1px solid var(--line-soft)' }}>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 8 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--tx3)' }}>
                    Title (shown in the list)
                    <input autoFocus={!r.title && !r.message} value={r.title} maxLength={MAX_TITLE} onChange={(e) => edit(i, { title: e.target.value })} placeholder="Go on" style={{ ...field, height: 32 }} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--tx3)' }}>
                    Message (put in the message box when you pick it)
                    <textarea value={r.message} maxLength={MAX_MESSAGE} rows={4} onChange={(e) => edit(i, { message: e.target.value })} placeholder="Continue with the plan." style={{ ...field, padding: '8px 10px', resize: 'vertical', font: '13px/1.5 Geist,sans-serif' }} />
                  </label>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 8 }}>
                  <button aria-label="Move up" title="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="menu-item" style={{ display: 'flex', padding: 4, borderRadius: 6, opacity: i === 0 ? 0.3 : 1, cursor: 'pointer' }}>
                    <Icon name="arrow_upward" size={16} color="var(--tx3)" />
                  </button>
                  <button aria-label="Move down" title="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)} className="menu-item" style={{ display: 'flex', padding: 4, borderRadius: 6, opacity: i === items.length - 1 ? 0.3 : 1, cursor: 'pointer' }}>
                    <Icon name="arrow_downward" size={16} color="var(--tx3)" />
                  </button>
                  <button aria-label="Delete" title="Delete" onClick={() => remove(i)} className="menu-item" style={{ display: 'flex', padding: 4, borderRadius: 6, cursor: 'pointer' }}>
                    <Icon name="delete" size={16} color="var(--err)" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      })}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button
          disabled={items.length >= MAX_REPLIES}
          onClick={() => {
            setItems([...items, { title: '', message: '' }])
            setOpen(items.length)
          }}
          style={{ height: 30, padding: '0 12px', borderRadius: 7, border: '1px solid var(--line)', fontSize: 12.5, fontWeight: 500, cursor: 'pointer', opacity: items.length >= MAX_REPLIES ? 0.5 : 1 }}
        >
          Add quick reply
        </button>
        <button
          onClick={() => {
            update(DEFAULT_REPLIES)
            setOpen(null)
          }}
          style={{ fontSize: 12.5, color: 'var(--tx3)', cursor: 'pointer' }}
        >
          Reset to defaults
        </button>
        <span style={{ fontSize: 12, color: 'var(--tx3)' }}>
          {items.filter((r) => r.message.trim()).length} of {MAX_REPLIES} · saved as you type, empty ones are skipped
        </span>
      </div>
    </div>
  )
}
