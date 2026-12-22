import { weekDelta, weekTotals } from '@/data/spend'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Page, SessionSummary } from '@shared/types'
import type { SessionIndexItem } from '@shared/sessionIndex'
import type { DoctorCheck, PlanUsage, PlanWindow } from '@shared/settings'
import { Icon, PrimaryButton } from '@/components/primitives'
import { SessionRow } from '@/components/SessionRow'
import { DoctorButton } from '@/components/DoctorButton'
import { openAboutSettings, openSettingsSection, useUpdate } from '@/data/useUpdate'

const DAY_MS = 86_400_000
const RECENT_LIMIT = 8
const cleanError = (m: string) => m.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const usd = (n: number) => (n >= 100 ? `$${Math.round(n)}` : `$${n.toFixed(2)}`)

function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

type Day = { start: number; label: string; cost: number }

function lastSevenDays(items: SessionIndexItem[], nowMs: number): Day[] {
  const today = startOfDay(nowMs)
  const days: Day[] = Array.from({ length: 7 }, (_, i) => {
    const start = today - (6 - i) * DAY_MS
    return { start, label: new Date(start).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }), cost: 0 }
  })
  for (const it of items) {
    const t = Date.parse(it.lastAt)
    const day = days.find((d) => t >= d.start && t < d.start + DAY_MS)
    if (day) day.cost += it.costUsd
  }
  return days
}

function Section({ title, count, action, children }: { title: ReactNode; count?: number; action?: ReactNode; children: ReactNode }) {
  return (
    <section style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '16px 28px 8px' }}>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
        {count !== undefined && <span style={{ fontSize: 13, color: 'var(--tx3)' }}>{count}</span>}
        <span style={{ flex: 1 }} />
        {action}
      </div>
      {children}
    </section>
  )
}

type Tab<T extends string> = { id: T; label: string; empty: string }

type ListTab = 'recent' | 'pinned'

const LIST_TABS: Tab<ListTab>[] = [
  { id: 'recent', label: 'Recent', empty: 'No sessions yet.' },
  { id: 'pinned', label: 'Pinned', empty: 'No pinned sessions.' }
]

function storedTab<T extends string>(key: string, tabs: Tab<T>[]): T | null {
  const saved = localStorage.getItem(key)
  return tabs.find((t) => t.id === saved)?.id ?? null
}

function SessionTabs<T extends string>({ tabs, tab, counts, onTab }: { tabs: Tab<T>[]; tab: T; counts: Record<T, number>; onTab: (t: T) => void }) {
  return (
    <span role="tablist" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, padding: 2, background: 'var(--hover)', borderRadius: 8, fontSize: 12.5, fontWeight: 400, color: 'var(--tx2)' }}>
      {tabs.map((t) => {
        const on = tab === t.id
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={on}
            onClick={() => onTab(t.id)}
            style={{
              height: 26,
              padding: '0 10px',
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              ...(on ? { background: 'var(--panel)', boxShadow: '0 0 0 1px var(--line)', fontWeight: 500, color: 'var(--tx)' } : {})
            }}
          >
            {t.label}
            <span style={{ color: 'var(--tx3)', fontWeight: 400 }}>{counts[t.id]}</span>
          </button>
        )
      })}
    </span>
  )
}

function LinkButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ fontSize: 12.5, color: 'var(--tx2)', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
      {children}
      <Icon name="chevron_right" size={16} color="var(--tx3)" />
    </button>
  )
}

const CARD = { border: '1px solid var(--line)', borderRadius: 12, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 } as const

function CardTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
      <span style={{ fontSize: 13, fontWeight: 600 }}>{title}</span>
      {hint && <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{hint}</span>}
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{label}</span>
      <span style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-.02em', fontVariantNumeric: 'tabular-nums' }}>{value}</span>
      {hint && <span style={{ fontSize: 11.5, color: 'var(--tx3)' }}>{hint}</span>}
    </div>
  )
}

function CostChart({ days }: { days: Day[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(...days.map((d) => d.cost), 0.01)
  const h = 64
  const todayIndex = days.length - 1
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div role="list" aria-label="Cost per day, last 7 days" style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: h + 18, position: 'relative' }}>
        {days.map((d, i) => {
          const barH = d.cost > 0 ? Math.max(3, Math.round((d.cost / max) * h)) : 2
          const on = hover === i || (hover === null && i === todayIndex)
          return (
            <div
              key={d.start}
              role="listitem"
              aria-label={`${d.label}: ${usd(d.cost)}`}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 4, cursor: 'default' }}
            >
              <span style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums', color: on ? 'var(--tx)' : 'transparent', fontWeight: 500 }}>{usd(d.cost)}</span>
              <span style={{ width: '100%', maxWidth: 34, height: barH, borderRadius: '4px 4px 2px 2px', background: d.cost > 0 ? 'var(--tx)' : 'var(--line)', opacity: d.cost > 0 ? (on ? 0.9 : 0.35) : 1 }} />
            </div>
          )
        })}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        {days.map((d, i) => (
          <span key={d.start} style={{ flex: 1, textAlign: 'center', fontSize: 11, color: i === todayIndex ? 'var(--tx)' : 'var(--tx3)', fontWeight: i === todayIndex ? 500 : 400 }}>
            {i === todayIndex ? 'Today' : d.label.split(' ')[0]}
          </span>
        ))}
      </div>
    </div>
  )
}

function resetsIn(iso: string, nowMs: number): string {
  const ms = Date.parse(iso) - nowMs
  if (!Number.isFinite(ms)) return ''
  if (ms <= 0) return 'resets now'
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  if (h >= 24) return `resets in ${Math.floor(h / 24)}d ${h % 24}h`
  return h ? `resets in ${h}h ${m}m` : `resets in ${m}m`
}

function LimitBar({ w, nowMs }: { w: PlanWindow; nowMs: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(w.utilization)))
  const color = pct >= 90 ? 'var(--err)' : pct >= 70 ? 'var(--wait-tx)' : 'var(--tx)'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 12.5, color: 'var(--tx2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{w.label}</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color }}>{pct}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={w.label}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        style={{ height: 6, borderRadius: 3, background: 'var(--hover)', overflow: 'hidden' }}
      >
        <div style={{ width: `${pct}%`, height: '100%', borderRadius: 3, background: color, opacity: color === 'var(--tx)' ? 0.85 : 1 }} />
      </div>
      <span title={w.resetsAt ? new Date(w.resetsAt).toLocaleString() : undefined} style={{ fontSize: 11.5, color: 'var(--tx3)' }}>
        {w.resetsAt ? `${resetsIn(w.resetsAt, nowMs)} · ${new Date(w.resetsAt).toLocaleString('en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}
      </span>
    </div>
  )
}

function PlanLimits({ usage, nowMs }: { usage: Load<PlanUsage>; nowMs: number }) {
  const windows = usage.state === 'ready' ? usage.data.windows : []
  const plan = usage.state === 'ready' && usage.data.plan ? `Claude ${usage.data.plan[0]?.toUpperCase()}${usage.data.plan.slice(1)}` : undefined
  return (
    <div style={CARD}>
      <CardTitle title="Plan limits" hint={plan} />
      {usage.state === 'loading' && <span style={{ fontSize: 12.5, color: 'var(--tx3)' }}>Loading…</span>}
      {usage.state === 'error' && <span style={{ fontSize: 12.5, color: 'var(--tx3)' }}>Could not read plan limits: {cleanError(usage.message)}</span>}
      {usage.state === 'ready' && windows.length === 0 && <span style={{ fontSize: 12.5, color: 'var(--tx3)' }}>No limit used yet in the current windows.</span>}
      {windows.map((w) => (
        <LimitBar key={w.id} w={w} nowMs={nowMs} />
      ))}
    </div>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <div style={{ padding: '14px 18px', fontSize: 12.5, color: 'var(--tx3)' }}>{children}</div>
}

type Load<T> = { state: 'loading' } | { state: 'off' } | { state: 'error'; message: string } | { state: 'ready'; data: T }

export function OverviewPage({
  sessions,
  items,
  pinOrder,
  onOpen,
  onAllow,
  onNew,
  onGo
}: {
  sessions: SessionSummary[]
  items: SessionIndexItem[]
  pinOrder: string[]
  onOpen: (id: string) => void
  onAllow: (id: string, askId?: string) => void
  onNew: () => void
  onGo: (page: Page) => void
}) {
  const api = window.kokpit
  const [checks, setChecks] = useState<DoctorCheck[] | null>(null)
  const update = useUpdate()
  const [plan, setPlan] = useState<Load<PlanUsage>>({ state: 'loading' })
  const [nowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!api) return
    let alive = true
    void api.doctor().then((list) => alive && setChecks(list))
    api
      .planUsage()
      .then((data) => alive && setPlan({ state: 'ready', data }))
      .catch((err: Error) => alive && setPlan({ state: 'error', message: err.message }))
    return () => {
      alive = false
    }
  }, [api])

  const [showAll, setShowAll] = useState(false)
  const [listTab, setListTab] = useState<ListTab>(() => storedTab('kokpit.overviewListTab', LIST_TABS) ?? 'recent')
  const pickListTab = (t: ListTab) => {
    localStorage.setItem('kokpit.overviewListTab', t)
    setListTab(t)
    setShowAll(false)
  }
  const lists: Record<ListTab, SessionSummary[]> = {
    recent: sessions,
    pinned: sessions.filter((s) => s.pinned).sort((a, b) => pinOrder.indexOf(a.id) - pinOrder.indexOf(b.id))
  }

  const full = lists[listTab]
  const visible = showAll ? full : full.slice(0, RECENT_LIMIT)
  const hidden = full.length - visible.length

  const shown = useMemo(() => {
    const ids = new Set(sessions.map((s) => s.id))
    return items.filter((i) => ids.has(i.id))
  }, [items, sessions])
  const days = useMemo(() => lastSevenDays(shown, nowMs), [shown, nowMs])
  const today = days[days.length - 1]
  const todayStart = today?.start ?? startOfDay(nowMs)
  const activeToday = shown.filter((i) => Date.parse(i.lastAt) >= todayStart).length
  const week = days.reduce((sum, d) => sum + d.cost, 0)
  const totals = weekTotals(shown, nowMs)
  const delta = weekDelta(totals.current, totals.previous)

  return (
    <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--panel)', overflow: 'auto' }}>
      <div className="drag" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '22px 28px 4px', flexShrink: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-.01em' }}>Overview</h1>
          <span style={{ fontSize: 13, color: 'var(--tx2)' }}>
            {new Date(nowMs).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </span>
        </div>
        <span style={{ flex: 1 }} />
        {update?.hasUpdate && (
          <button
            onClick={() => openAboutSettings(onGo)}
            className="no-drag"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              height: 32,
              padding: '0 12px 0 10px',
              borderRadius: 8,
              background: 'var(--run-bg)',
              border: '1px solid var(--line)',
              fontSize: 13,
              fontWeight: 500,
              color: 'var(--tx)'
            }}
          >
            <Icon name="system_update_alt" size={17} color="var(--run)" />
            Kokpit {update.latest} is available
          </button>
        )}
        <DoctorButton checks={checks} onOpen={() => openSettingsSection('doctor', onGo)} />
        <PrimaryButton icon="add" hint="⌘N" onClick={onNew}>
          New session
        </PrimaryButton>
      </div>


      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 12, padding: '16px 28px 6px', alignItems: 'stretch' }}>
        {!(plan.state === 'ready' && !plan.data.available) && <PlanLimits usage={plan} nowMs={nowMs} />}
        <div style={CARD}>
          <CardTitle title="Spending" hint="by last activity" />
          <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
            <Stat label="Today" value={usd(today?.cost ?? 0)} hint={`${activeToday} session${activeToday === 1 ? '' : 's'} active`} />
            <Stat label="Last 7 days" value={usd(week)} hint={delta?.text} />
          </div>
          <CostChart days={days} />
        </div>
      </div>

      <Section
        title={<SessionTabs tabs={LIST_TABS} tab={listTab} counts={{ recent: lists.recent.length, pinned: lists.pinned.length }} onTab={pickListTab} />}
        action={<LinkButton onClick={() => onGo('sessions')}>All sessions</LinkButton>}
      >
        <div role="tabpanel" style={{ borderTop: '1px solid var(--line)', marginBottom: 28 }}>
          {visible.length ? (
            visible.map((s) => <SessionRow key={s.id} s={s} compact onOpen={() => onOpen(s.id)} onAllow={() => onAllow(s.id, s.askId)} />)
          ) : (
            <Empty>{LIST_TABS.find((t) => t.id === listTab)?.empty}</Empty>
          )}
          {hidden > 0 && (
            <button onClick={() => setShowAll(true)} style={{ width: '100%', padding: '12px 28px', textAlign: 'left', fontSize: 12.5, color: 'var(--tx2)', borderBottom: '1px solid var(--line-soft)', cursor: 'pointer' }}>
              Show {hidden} more
            </button>
          )}
        </div>
      </Section>
    </main>
  )
}
