import { Fragment } from 'react'
import type { Page } from '@shared/types'
import type { AlertPill } from '@/data/workAlerts'
import { Icon } from './primitives'

export type PageTab = { id: Page; label: string; hint: string; group?: number; count?: number | null; badge?: number; pill?: AlertPill | null; icon?: string; accent?: string; accentBg?: string }

const TONE = { ok: { bg: 'var(--ok-bg)', fg: 'var(--ok)' }, wait: { bg: 'var(--wait-bg)', fg: 'var(--wait-tx)' } } as const

export function PageTabs({ title, icon, tabs, active, onSelect }: { title: string; icon: string; tabs: PageTab[]; active: Page; onSelect: (p: Page) => void }) {
  return (
    <nav
      aria-label={title}
      className="drag"
      style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 20px', borderBottom: '1px solid var(--line)', background: 'var(--panel)' }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>
        <Icon name={icon} size={17} color="var(--tx3)" />
        {title}
      </span>
      <div className="no-drag" role="tablist" style={{ display: 'flex', alignItems: 'center', gap: 2, padding: 2, background: 'var(--hover)', borderRadius: 9, overflowX: 'auto', minWidth: 0 }}>
        {tabs.map((t, i) => {
          const on = t.id === active
          const tone = t.pill ? TONE[t.pill.tone] : null
          return (
            <Fragment key={t.id}>
              {i > 0 && tabs[i - 1]?.group !== t.group && <span aria-hidden style={{ width: 1, height: 14, background: 'var(--line)', margin: '0 4px', flexShrink: 0 }} />}
              <button
                role="tab"
                aria-selected={on}
                title={t.hint}
                onClick={() => onSelect(t.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  height: 24,
                  padding: '0 9px',
                  borderRadius: 7,
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                  fontSize: 12,
                  fontWeight: on ? 500 : 400,
                  color: on ? 'var(--tx)' : 'var(--tx2)',
                  ...(on ? { background: 'var(--panel)', boxShadow: '0 0 0 1px var(--line)' } : {})
                }}
              >
                {t.icon && <Icon name={t.icon} size={15} color={t.accent ?? 'var(--tx3)'} />}
                {t.label}
                {t.count != null &&
                  (t.accent && t.accentBg ? (
                    <span style={{ minWidth: 16, height: 16, padding: '0 5px', boxSizing: 'border-box', borderRadius: 8, background: t.accentBg, color: t.accent, fontSize: 10.5, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{t.count}</span>
                  ) : (
                    <span style={{ fontSize: 11, color: 'var(--tx3)', fontWeight: 400 }}>{t.count}</span>
                  ))}
                {!!t.badge && (
                  <span
                    title={`${t.badge} pull request${t.badge === 1 ? '' : 's'} waiting for your review`}
                    aria-label={`${t.badge} waiting for your review`}
                    style={{ height: 16, padding: '0 6px 0 4px', boxSizing: 'border-box', borderRadius: 8, background: 'var(--run-bg)', color: 'var(--run)', fontSize: 10.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}
                  >
                    <Icon name="rate_review" size={11} weight={600} />
                    {t.badge} to review
                  </span>
                )}
                {t.pill && tone && (
                  <span title={t.pill.title} style={{ height: 16, padding: '0 6px 0 4px', borderRadius: 8, background: tone.bg, color: tone.fg, fontSize: 10.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}>
                    <Icon name={t.pill.tone === 'ok' ? 'videocam' : 'schedule'} size={11} weight={600} />
                    {t.pill.text}
                  </span>
                )}
              </button>
            </Fragment>
          )
        })}
      </div>
    </nav>
  )
}
