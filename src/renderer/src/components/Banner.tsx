import type { ReactNode } from 'react'
import type { BannerTone } from '@/data/banners'
import { Icon } from './primitives'

const TONE: Record<BannerTone, { bg: string; fg: string; icon: string }> = {
  warn: { bg: 'var(--wait-bg)', fg: 'var(--wait-tx)', icon: 'shield' },
  error: { bg: 'var(--err-bg)', fg: 'var(--err)', icon: 'error' },
  ok: { bg: 'var(--ok-bg)', fg: 'var(--ok)', icon: 'check_circle' }
}

export function Banner({ tone, children, onDismiss }: { tone: BannerTone; children: ReactNode; onDismiss?: () => void }) {
  const t = TONE[tone]
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="selectable"
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderRadius: 10, background: t.bg, color: t.fg, fontSize: 13.5, lineHeight: 1.45 }}
    >
      <Icon name={t.icon} size={20} color={t.fg} />
      <span style={{ flex: 1, minWidth: 0 }}>{children}</span>
      {onDismiss && (
        <button aria-label="Dismiss" onClick={onDismiss} style={{ display: 'flex', cursor: 'pointer' }}>
          <Icon name="close" size={16} color={t.fg} />
        </button>
      )}
    </div>
  )
}
