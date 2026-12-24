import type { ReactNode } from 'react'
import type { BannerTone } from '@/data/banners'
import { Icon } from './primitives'

const TONE: Record<BannerTone, { fg: string; icon: string }> = {
  warn: { fg: 'var(--wait-tx)', icon: 'shield' },
  error: { fg: 'var(--err)', icon: 'error' },
  ok: { fg: 'var(--ok)', icon: 'check_circle' }
}

export function Banner({ tone, children, onDismiss }: { tone: BannerTone; children: ReactNode; onDismiss?: () => void }) {
  const t = TONE[tone]
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="selectable"
      style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 12px', border: `1px solid ${t.fg}`, borderRadius: 10, color: t.fg, fontSize: 12.5, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
    >
      <Icon name={t.icon} size={16} color={t.fg} />
      <span style={{ flex: 1, minWidth: 0 }}>{children}</span>
      {onDismiss && (
        <button aria-label="Dismiss" onClick={onDismiss} style={{ display: 'flex', cursor: 'pointer' }}>
          <Icon name="close" size={16} color={t.fg} />
        </button>
      )}
    </div>
  )
}
