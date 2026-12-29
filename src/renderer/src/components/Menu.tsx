import { useRef, useState, type CSSProperties } from 'react'
import { useDismiss } from '@/data/useDismiss'
import { Icon } from './primitives'

export const POPOVER: CSSProperties = {
  background: 'var(--panel)',
  border: '1px solid var(--line)',
  borderRadius: 9,
  boxShadow: 'var(--pop)',
  padding: 5
}

export function SelectChip({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (v: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useDismiss(open, ref, () => setOpen(false))

  const current = options.find((o) => o.value === value)?.label ?? value
  const set = value !== ''

  return (
    <div ref={ref} style={{ position: 'relative', alignSelf: 'center' }}>
      <button
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label}: ${current}`}
        onClick={() => setOpen((v) => !v)}
        className="mac-btn"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          height: 24,
          maxWidth: 220,
          padding: '0 4px 0 9px',
          borderRadius: 6,
          fontSize: 12.5,
          color: 'var(--tx)'
        }}
      >
        {set && <span style={{ color: 'var(--tx3)' }}>{label}:</span>}
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{current}</span>
        <Icon name="unfold_more" size={15} color="var(--tx2)" />
      </button>
      {open && (
        <div role="menu" style={{ ...POPOVER, position: 'absolute', top: 'calc(100% + 4px)', right: 0, minWidth: 180, maxHeight: 320, overflow: 'auto', zIndex: 20 }}>
          {options.map((o) => (
            <button
              key={o.value}
              role="menuitemradio"
              aria-checked={o.value === value}
              className="menu-item"
              onClick={() => {
                onChange(o.value)
                setOpen(false)
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                width: '100%',
                height: 24,
                padding: '0 8px',
                borderRadius: 5,
                fontSize: 12.5,
                textAlign: 'left',
                color: 'var(--tx)'
              }}
            >
              <span style={{ width: 15, display: 'flex', flexShrink: 0 }}>{o.value === value && <Icon name="check" size={15} color="var(--tx)" />}</span>
              <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
