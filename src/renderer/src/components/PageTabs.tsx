import { Fragment, type CSSProperties } from 'react'
import { Icon } from './primitives'
import type { Page } from '@shared/types'
import type { AlertPill } from '@/data/workAlerts'

export type PageTab = { id: Page; label: string; hint: string; group?: number; count?: number | null; badge?: number; pill?: AlertPill | null; icon?: string; hue?: number }

const TONE = { ok: { fg: 'var(--ok)' }, wait: { fg: 'var(--wait-tx)' } } as const

export function PageTabs({ title, tabs, active, onSelect }: { title: string; tabs: PageTab[]; active: Page; onSelect: (p: Page) => void }) {
  return (
    <nav
      aria-label={title}
      className="drag"
      style={{ flexShrink: 0, display: 'flex', alignItems: 'center', height: 44, padding: '0 28px', borderBottom: '1px solid var(--line)', background: 'var(--panel)' }}
    >
      <div className="no-drag tabs" role="tablist">
        {tabs.map((t, i) => {
          const on = t.id === active
          const tone = t.pill ? TONE[t.pill.tone] : null
          return (
            <Fragment key={t.id}>
              {i > 0 && tabs[i - 1]?.group !== t.group && <span aria-hidden className="tabs-div" />}
              <button
                role="tab"
                aria-selected={on}
                onClick={() => onSelect(t.id)}
                className={t.hue == null ? 'tabs-btn' : 'tabs-btn tinted'}
                style={t.hue == null ? undefined : ({ '--h': t.hue } as CSSProperties)}
              >
                {t.icon && <span className="tab-icon"><Icon name={t.icon} size={16} /></span>}
                {t.label}
                {t.badge ? (
                  <span title={`${t.badge} pull request${t.badge === 1 ? '' : 's'} waiting for your review`} className="seg-n alert">
                    {t.badge} to review
                  </span>
                ) : (
                  t.count != null && <span className="seg-n">{t.count}</span>
                )}
                {t.pill && tone && (
                  <span title={t.pill.title} style={{ fontSize: 12, fontWeight: 600, color: tone.fg }}>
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
