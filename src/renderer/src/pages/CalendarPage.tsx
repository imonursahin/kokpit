import { Fragment, useEffect, useState } from 'react'
import type { CalendarEvent, CalendarRange } from '@shared/integrations'
import { calendarRange } from '@shared/calendarRange'
import { Icon, PrimaryButton } from '@/components/primitives'
import { errorText } from '@/data/useIntegrations'

const DAY_MS = 86_400_000

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

function startOf(e: CalendarEvent): Date {
  return e.allDay ? new Date(`${e.start}T00:00:00`) : new Date(e.start)
}

export function groupByDay(events: CalendarEvent[]): { day: Date; events: CalendarEvent[] }[] {
  const out = new Map<string, { day: Date; events: CalendarEvent[] }>()
  for (const e of events) {
    const s = startOf(e)
    const day = new Date(s.getFullYear(), s.getMonth(), s.getDate())
    const k = dayKey(day)
    if (!out.has(k)) out.set(k, { day, events: [] })
    out.get(k)?.events.push(e)
  }
  return [...out.values()]
    .sort((a, b) => a.day.getTime() - b.day.getTime())
    .map((g) => ({ ...g, events: g.events.sort((a, b) => Number(b.allDay) - Number(a.allDay) || startOf(a).getTime() - startOf(b).getTime()) }))
}

export function todayFirst<T extends { day: Date }>(groups: T[], nowMs: number): T[] {
  const today = dayKey(new Date(nowMs))
  return [...groups.filter((g) => dayKey(g.day) === today), ...groups.filter((g) => dayKey(g.day) !== today)]
}

export function withEmptyDays(groups: { day: Date; events: CalendarEvent[] }[], range: CalendarRange, offset: number, nowMs: number): { day: Date; events: CalendarEvent[] }[] {
  if (range === 'day') return groups
  const { from } = calendarRange(range, new Date(nowMs), offset)
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i)
    return groups.find((g) => dayKey(g.day) === dayKey(day)) ?? { day, events: [] }
  })
}

export function nextMeeting(events: CalendarEvent[], nowMs: number): CalendarEvent | undefined {
  return events
    .filter((e) => !e.allDay && e.response !== 'declined' && Date.parse(e.end) > nowMs)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0]
}

export function nowLineIndex(events: CalendarEvent[], nowMs: number): number {
  if (!events.some((e) => !e.allDay)) return -1
  const i = events.findIndex((e) => !e.allDay && Date.parse(e.start) > nowMs)
  return i === -1 ? events.length : i
}

export function nowInEvent(events: CalendarEvent[], nowMs: number): { index: number; fraction: number } | null {
  let hit: { index: number; fraction: number } | null = null
  events.forEach((e, index) => {
    if (e.allDay) return
    const start = Date.parse(e.start)
    const end = Date.parse(e.end)
    if (!(end > start) || nowMs < start || nowMs >= end) return
    if (!hit || start >= Date.parse(events[hit.index]!.start)) hit = { index, fraction: (nowMs - start) / (end - start) }
  })
  return hit
}

export function whenLabel(e: CalendarEvent, nowMs: number): { text: string; tone: 'now' | 'soon' | 'past' | '' } {
  if (e.allDay) return { text: '', tone: '' }
  const start = Date.parse(e.start)
  const end = Date.parse(e.end)
  if (nowMs >= end) return { text: '', tone: 'past' }
  if (nowMs >= start) return { text: 'Now', tone: 'now' }
  const min = Math.ceil((start - nowMs) / 60_000)
  if (min <= 60) return { text: `in ${min} min`, tone: 'soon' }
  return { text: '', tone: '' }
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function duration(e: CalendarEvent): string {
  const min = Math.round((Date.parse(e.end) - Date.parse(e.start)) / 60_000)
  if (!Number.isFinite(min) || min <= 0) return ''
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`
}

function dayTitle(day: Date, nowMs: number): string {
  const today = new Date(nowMs)
  const diff = Math.round((day.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / DAY_MS)
  const date = day.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })
  return diff === 0 ? `Today · ${date}` : diff === 1 ? `Tomorrow · ${date}` : diff === -1 ? `Yesterday · ${date}` : date
}

const RESPONSE_LABEL: Record<CalendarEvent['response'], string> = { accepted: '', declined: 'Declined', tentative: 'Maybe', needsAction: 'Not answered' }

function barColor(e: CalendarEvent, tone: string): string {
  if (e.response === 'declined' || tone === 'past') return 'transparent'
  if (tone === 'now') return 'var(--ok)'
  if (e.response === 'needsAction') return 'var(--wait-tx)'
  return 'var(--line)'
}

function rangeTitle(range: CalendarRange, offset: number, nowMs: number): string {
  const { from, to } = calendarRange(range, new Date(nowMs), offset)
  if (range === 'day') return dayTitle(from, nowMs)
  const last = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1)
  const fmt = (d: Date) => d.toLocaleDateString([], { day: 'numeric', month: 'short' })
  return `${fmt(from)} – ${fmt(last)}`
}

function UpNext({ e, nowMs }: { e: CalendarEvent; nowMs: number }) {
  const live = nowMs >= Date.parse(e.start)
  const min = Math.max(0, Math.ceil(((live ? Date.parse(e.end) : Date.parse(e.start)) - nowMs) / 60_000))
  const left = min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, margin: '0 28px 14px', padding: '12px 16px', border: '1px solid var(--line)', borderRadius: 12, background: live ? 'var(--ok-bg)' : 'var(--bg)' }}>
      <span style={{ fontSize: 11.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', color: live ? 'var(--ok)' : 'var(--tx3)' }}>{live ? 'Now' : 'Up next'}</span>
      <span className="selectable" style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {e.title}
      </span>
      <span style={{ fontSize: 12.5, color: 'var(--tx2)', whiteSpace: 'nowrap' }}>
        {time(e.start)}–{time(e.end)} · {live ? `${left} left` : `in ${left}`}
      </span>
      {e.meetUrl && (
        <PrimaryButton onClick={() => window.open(e.meetUrl, '_blank')} style={{ height: 28, borderRadius: 7, fontSize: 12.5 }}>
          Join
        </PrimaryButton>
      )}
    </div>
  )
}

function NowLine({ nowMs }: { nowMs: number }) {
  return (
    <div aria-label="Current time" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 28px', height: 14 }}>
      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--err)', fontVariantNumeric: 'tabular-nums' }}>{time(new Date(nowMs).toISOString())}</span>
      <span style={{ flex: 1, height: 1, background: 'var(--err)' }} />
    </div>
  )
}

function EventRow({ e, nowMs, nowFraction }: { e: CalendarEvent; nowMs: number; nowFraction?: number }) {
  const when = whenLabel(e, nowMs)
  const dim = when.tone === 'past' || e.response === 'declined'
  const open = (url: string) => window.open(url, '_blank')
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '120px 1fr auto',
        alignItems: 'center',
        columnGap: 16,
        position: nowFraction === undefined ? undefined : 'relative',
        padding: '10px 28px',
        borderBottom: '1px solid var(--line-soft)',
        background: when.tone === 'now' ? 'var(--ok-bg)' : undefined,
        boxShadow: `inset 3px 0 0 ${barColor(e, when.tone)}`,
        opacity: dim ? 0.55 : 1
      }}
    >
      {nowFraction !== undefined && (
        <span aria-label="Current time" style={{ position: 'absolute', left: 0, right: 0, top: `${nowFraction * 100}%`, height: 1, background: 'var(--err)', pointerEvents: 'none' }}>
          <span style={{ position: 'absolute', left: 0, top: -3, width: 7, height: 7, borderRadius: '50%', background: 'var(--err)' }} />
        </span>
      )}
      <span style={{ font: "500 12.5px/1.4 'Geist Mono',monospace", color: 'var(--tx2)' }}>
        {e.allDay ? 'All day' : `${time(e.start)}–${time(e.end)}`}
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span
            className="selectable"
            style={{ fontSize: 13.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: e.response === 'declined' ? 'line-through' : undefined }}
          >
            {e.title}
          </span>
          {when.text && <span style={{ fontSize: 12, fontWeight: 500, color: when.tone === 'now' ? 'var(--ok)' : 'var(--wait-tx)', flexShrink: 0 }}>{when.text}</span>}
        </span>
        <span style={{ fontSize: 12, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {[!e.allDay && duration(e), e.location].filter(Boolean).join(' · ')}
          {e.response !== 'accepted' && (
            <span style={{ color: e.response === 'needsAction' ? 'var(--wait-tx)' : undefined }}>
              {!e.allDay || e.location ? ' · ' : ''}
              {RESPONSE_LABEL[e.response]}
            </span>
          )}
        </span>
      </span>
      <span style={{ display: 'flex', gap: 8 }}>
        {e.meetUrl && !dim && (
          <PrimaryButton onClick={() => open(e.meetUrl)} style={{ height: 28, borderRadius: 7, fontSize: 12.5 }}>
            Join
          </PrimaryButton>
        )}
        {e.url && (
          <button
            aria-label="Open in Google Calendar"
            title="Open in Google Calendar"
            className="menu-item"
            onClick={() => open(e.url)}
            style={{ display: 'flex', alignItems: 'center', height: 28, padding: '0 8px', borderRadius: 7, border: '1px solid var(--line)', cursor: 'pointer' }}
          >
            <Icon name="open_in_new" size={15} color="var(--tx2)" />
          </button>
        )}
      </span>
    </div>
  )
}

export function CalendarPage({ onConnect }: { onConnect: () => void }) {
  const api = window.kokpit
  const [range, setRange] = useState<CalendarRange>('day')
  const [offset, setOffset] = useState(0)
  const [events, setEvents] = useState<CalendarEvent[] | null>(null)
  const [error, setError] = useState('')
  const [connected, setConnected] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => {
    if (!api) return
    let alive = true
    setEvents(null)
    setError('')
    const load = () =>
      Promise.all([api.integrations.status(), api.integrations.calendarEvents(range, offset)])
        .then(([list, evs]) => {
          if (!alive) return
          setConnected(list.some((c) => c.id === 'google' && c.status !== 'disconnected'))
          setEvents(evs)
          setError('')
        })
        .catch((e: unknown) => alive && setError(errorText(e)))
    void load()
    const t = window.setInterval(() => document.visibilityState === 'visible' && void load(), 60_000)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [api, range, offset, attempt])

  const grouped = events ? withEmptyDays(groupByDay(events), range, offset, now) : []
  const groups = range === 'week' && offset === 0 ? todayFirst(grouped, now) : grouped
  const upNext = offset === 0 && events ? nextMeeting(events, now) : undefined
  const isToday = (day: Date) => dayKey(day) === dayKey(new Date(now))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('[aria-modal],[role="dialog"],[role="menu"]')) return
      if (e.key === 'ArrowLeft') setOffset((o) => o - 1)
      else if (e.key === 'ArrowRight') setOffset((o) => o + 1)
      else if (e.key.toLowerCase() === 't') setOffset(0)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const tab = (id: CalendarRange, label: string) => (
    <button
      key={id}
      onClick={() => {
        setRange(id)
        setOffset(0)
      }}
      aria-pressed={range === id}
      style={{
        height: 28,
        padding: '0 12px',
        borderRadius: 7,
        fontSize: 12.5,
        fontWeight: 500,
        border: '1px solid var(--line)',
        background: range === id ? 'var(--hover)' : 'transparent',
        color: range === id ? 'var(--tx)' : 'var(--tx2)',
        cursor: 'pointer'
      }}
    >
      {label}
    </button>
  )

  return (
    <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--panel)' }}>
      <div className="drag" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '22px 28px 4px' }}>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-.01em' }}>Calendar</h1>
        <span style={{ flex: 1 }} />
        {tab('day', 'Day')}
        {tab('week', 'Week')}
        <button
          aria-label="Refresh"
          className="menu-item"
          onClick={() => setAttempt((a) => a + 1)}
          style={{ display: 'flex', alignItems: 'center', height: 28, padding: '0 8px', borderRadius: 7, border: '1px solid var(--line)', cursor: 'pointer' }}
        >
          <Icon name="refresh" size={17} color="var(--tx2)" />
        </button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 28px 12px' }}>
        <button aria-label="Previous" className="menu-item" onClick={() => setOffset((o) => o - 1)} style={{ display: 'flex', alignItems: 'center', height: 28, padding: '0 6px', borderRadius: 7, border: '1px solid var(--line)', cursor: 'pointer' }}>
          <Icon name="chevron_left" size={18} color="var(--tx2)" />
        </button>
        <button aria-label="Next" className="menu-item" onClick={() => setOffset((o) => o + 1)} style={{ display: 'flex', alignItems: 'center', height: 28, padding: '0 6px', borderRadius: 7, border: '1px solid var(--line)', cursor: 'pointer' }}>
          <Icon name="chevron_right" size={18} color="var(--tx2)" />
        </button>
        <button
          onClick={() => setOffset(0)}
          disabled={offset === 0}
          style={{ height: 28, padding: '0 12px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, border: '1px solid var(--line)', color: offset === 0 ? 'var(--tx3)' : 'var(--tx)', cursor: offset === 0 ? 'default' : 'pointer' }}
        >
          Today
        </button>
        <span style={{ fontSize: 14, fontWeight: 600, marginLeft: 6 }}>{rangeTitle(range, offset, now)}</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: 'var(--tx3)' }}>← → to move · T for today</span>
      </div>
      {upNext && <UpNext e={upNext} nowMs={now} />}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', paddingBottom: 24, borderTop: '1px solid var(--line)' }}>
        {!connected ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '80px 0', textAlign: 'center' }}>
            <div style={{ fontSize: 16, fontWeight: 600 }}>Google Calendar is not connected</div>
            <div style={{ fontSize: 13, color: 'var(--tx2)', maxWidth: 380 }}>Connect it to see your meetings here and get a reminder before each one starts.</div>
            <PrimaryButton onClick={onConnect}>Connect Google Calendar</PrimaryButton>
          </div>
        ) : error ? (
          <div className="selectable" style={{ padding: '18px 28px', fontSize: 12.5, color: 'var(--err)' }}>
            {error}
          </div>
        ) : events === null ? (
          <div style={{ padding: '18px 28px', fontSize: 13, color: 'var(--tx3)' }}>Loading…</div>
        ) : !groups.length ? (
          <div style={{ padding: '18px 28px', fontSize: 13, color: 'var(--tx3)' }}>{offset === 0 ? 'No meetings today.' : 'No meetings this day.'}</div>
        ) : (
          groups.map((g, i) => (
            <section
              key={g.day.toISOString()}
              style={
                range === 'week' && i === 0 && dayKey(g.day) === dayKey(new Date(now))
                  ? { position: 'sticky', top: 0, zIndex: 1, background: 'var(--bg)', borderBottom: '1px solid var(--line)' }
                  : undefined
              }
            >
              <div style={{ padding: '14px 28px 6px', fontSize: 12, fontWeight: 600, color: isToday(g.day) ? 'var(--tx)' : 'var(--tx2)' }}>{dayTitle(g.day, now)}</div>
              {!g.events.length && <div style={{ padding: '4px 28px 10px', fontSize: 12.5, color: 'var(--tx3)' }}>No meetings</div>}
              {(() => {
                const inside = isToday(g.day) ? nowInEvent(g.events, now) : null
                const between = isToday(g.day) && !inside ? nowLineIndex(g.events, now) : -1
                return (
                  <>
                    {g.events.map((e, idx) => (
                      <Fragment key={`${e.id}:${e.start}`}>
                        {idx === between && <NowLine nowMs={now} />}
                        <EventRow e={e} nowMs={now} nowFraction={inside?.index === idx ? inside.fraction : undefined} />
                      </Fragment>
                    ))}
                    {between === g.events.length && <NowLine nowMs={now} />}
                  </>
                )
              })()}
            </section>
          ))
        )}
      </div>
    </main>
  )
}
