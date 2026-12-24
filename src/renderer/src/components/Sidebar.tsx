import { useEffect, useState } from 'react'
import type { Page, SessionSummary } from '@shared/types'
import type { PlanUsage } from '@shared/settings'
import type { LibraryKind } from '@shared/library'
import type { MeetingState } from '@shared/meetings'
import { Icon, Kbd, Spinner } from './primitives'
import { CLOSED_KEY, fiveHourLimit, liveLabel, liveSessions, parseClosed, resetClock } from '@/data/sidebarLive'
import { CONTEXT_KEY, isContextPage, lastContextPage } from '@/data/contextTabs'
import { meetingPill, type AlertPill } from '@/data/workAlerts'
import { WORK_KEY, isWorkPage, lastWorkPage, visibleWorkTabs } from '@/data/workTabs'

type NavItem = {
  id: Page
  icon: string
  label: string
  keyHint: string
  wait?: number
  review?: number
  pill?: AlertPill | null
  count?: string
  warn?: boolean
  iconColor?: string
  title?: string
}

export type SidebarCounts = Record<LibraryKind, number> & {
  waiting: number
  jira: number
  prs: number
  prReviews?: number
  connectionWarning: boolean
  jiraConnected?: boolean
  githubConnected?: boolean
  calendar?: boolean
  plugins?: number | null
  meetings?: number
  meeting?: MeetingState
}

function Row({ item, active, onSelect }: { item: NavItem; active: boolean; onSelect: (p: Page) => void }) {
  return (
    <button
      className="nav-row"
      onClick={() => onSelect(item.id)}
      title={item.title}
      aria-current={active ? 'page' : undefined}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        height: 30,
        padding: '0 8px',
        borderRadius: 7,
        background: active ? 'var(--panel)' : 'transparent',
        boxShadow: active ? '0 0 0 1px var(--line)' : 'none',
        color: active ? 'var(--tx)' : 'var(--tx2)',
        fontWeight: active ? 500 : 400,
        textAlign: 'left',
        width: '100%'
      }}
    >
      <Icon name={item.icon} color={item.iconColor ?? (active ? 'var(--tx)' : 'var(--tx3)')} />
      <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</span>
      {!!item.wait && (
        <span
          style={{
            minWidth: 18,
            height: 18,
            padding: '0 5px',
            boxSizing: 'border-box',
            borderRadius: 9,
            background: 'var(--wait)',
            color: '#1C1B19',
            fontSize: 11,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          {item.wait}
        </span>
      )}
      {item.pill && (
        <span
          title={item.pill.title}
          style={{
            height: 18,
            padding: '0 6px 0 4px',
            boxSizing: 'border-box',
            borderRadius: 9,
            background: item.pill.tone === 'ok' ? 'var(--ok-bg)' : 'var(--wait-bg)',
            color: item.pill.tone === 'ok' ? 'var(--ok)' : 'var(--wait-tx)',
            fontSize: 11,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 3,
            whiteSpace: 'nowrap',
            flexShrink: 0
          }}
        >
          <Icon name={item.pill.tone === 'ok' ? 'videocam' : 'schedule'} size={12} weight={600} />
          {item.pill.text}
        </span>
      )}
      {!!item.review && (
        <span
          title={`${item.review} pull request${item.review === 1 ? '' : 's'} waiting for your review`}
          aria-label={`${item.review} waiting for your review`}
          style={{
            height: 18,
            padding: '0 6px 0 4px',
            boxSizing: 'border-box',
            borderRadius: 9,
            background: 'var(--run-bg)',
            color: 'var(--run)',
            fontSize: 11,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 3,
            whiteSpace: 'nowrap',
            flexShrink: 0
          }}
        >
          <Icon name="rate_review" size={12} weight={600} />
          {item.pill ? item.review : `${item.review} review`}
        </span>
      )}
      {item.warn && <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--wait)' }} />}
      {item.count && <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{item.count}</span>}
    </button>
  )
}

function LiveRow({ s, selected, onOpen, onAllow }: { s: SessionSummary; selected: boolean; onOpen: (id: string) => void; onAllow: (id: string, askId?: string) => void }) {
  const waiting = s.status === 'waiting'
  return (
    <div
      role="button"
      tabIndex={0}
      aria-current={selected ? 'page' : undefined}
      className={selected ? undefined : 'menu-item'}
      title={`${s.title}${s.sub ? ` · ${s.sub}` : ''}`}
      onClick={() => onOpen(s.id)}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onOpen(s.id)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        minHeight: 28,
        padding: '0 6px 0 8px',
        borderRadius: 7,
        cursor: 'pointer',
        color: 'var(--tx2)',
        background: selected ? 'var(--panel)' : undefined,
        boxShadow: selected ? '0 0 0 1px var(--line)' : undefined
      }}
    >
      {waiting ? (
        <span aria-label="Waiting for you" style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--wait)', flexShrink: 0 }} />
      ) : s.status === 'running' ? (
        <Spinner size={10} />
      ) : (
        <span aria-label="Finished, not opened yet" title="Finished, not opened yet" style={{ display: 'flex', flexShrink: 0 }}>
          <Icon name="check_circle" size={13} weight={600} color="var(--ok)" />
        </span>
      )}
      <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 12.5, color: 'var(--tx)', fontWeight: selected ? 500 : undefined }}>{s.title}</span>
      {waiting && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            s.askType === 'question' ? onOpen(s.id) : onAllow(s.id, s.askId)
          }}
          style={{ height: 20, padding: '0 7px', borderRadius: 5, background: 'var(--wait)', color: '#1C1B19', fontSize: 11, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}
        >
          {s.askType === 'question' ? 'Answer' : 'Allow'}
        </button>
      )}
    </div>
  )
}

function LiveBlock({
  sessions,
  openIds,
  onOpen,
  onAllow,
  onAll
}: {
  sessions: SessionSummary[]
  openIds: string[]
  onOpen: (id: string) => void
  onAllow: (id: string, askId?: string) => void
  onAll: () => void
}) {
  const { items, extra } = liveSessions(sessions)
  const [closed, setClosed] = useState<string[]>(() => parseClosed(localStorage.getItem(CLOSED_KEY)))
  const toggle = (label: string) =>
    setClosed((cur) => {
      const next = cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label]
      localStorage.setItem(CLOSED_KEY, JSON.stringify(next))
      return next
    })
  if (!items.length) return null
  const label = liveLabel(items)
  const open = !closed.includes('all')
  return (
    <div style={{ marginBottom: 10, display: 'flex', flexDirection: 'column', gap: 1, minHeight: 0, flexShrink: 1, overflowY: 'auto' }}>
      <button
        onClick={() => toggle('all')}
        aria-expanded={open}
        style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '0 4px 4px 2px', fontSize: 11, fontWeight: 500, color: 'var(--tx3)', textAlign: 'left', width: '100%', cursor: 'pointer' }}
      >
        <Icon name={open ? 'expand_more' : 'chevron_right'} size={15} color="var(--tx3)" />
        {label}
      </button>
      {open && items.map((s) => <LiveRow key={s.id} s={s} selected={openIds.includes(s.id)} onOpen={onOpen} onAllow={onAllow} />)}
      {open && extra > 0 && (
        <button onClick={onAll} style={{ textAlign: 'left', padding: '0 8px', fontSize: 12, color: 'var(--tx3)', cursor: 'pointer' }}>
          +{extra} more
        </button>
      )}
    </div>
  )
}

function LimitMeter({ onOpen }: { onOpen: () => void }) {
  const api = window.kokpit
  const [usage, setUsage] = useState<PlanUsage | null>(null)
  useEffect(() => {
    if (!api) return
    let alive = true
    const load = () =>
      api
        .planUsage()
        .then((u) => alive && setUsage(u))
        .catch(() => undefined)
    void load()
    const t = window.setInterval(load, 5 * 60_000)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [api])
  const l = fiveHourLimit(usage)
  if (!l) return null
  const color = l.tone === 'err' ? 'var(--err)' : l.tone === 'wait' ? 'var(--wait)' : 'var(--tx3)'
  const clock = resetClock(l.resetsAt)
  const reset = clock ? ` · resets at ${clock}` : ''
  return (
    <button
      onClick={onOpen}
      title={`5-hour limit: ${l.pct}% used${reset}`}
      aria-label={`5-hour limit ${l.pct}% used`}
      className="menu-item"
      style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '6px 8px', borderRadius: 7, textAlign: 'left', width: '100%', cursor: 'pointer' }}
    >
      <span style={{ display: 'flex', alignItems: 'baseline', fontSize: 11.5, color: 'var(--tx3)' }}>
        <span style={{ flex: 1 }}>5-hour limit</span>
        <span style={{ fontWeight: 600, color: l.tone === 'ok' ? 'var(--tx2)' : color }}>{l.pct}%</span>
      </span>
      <span style={{ height: 4, borderRadius: 2, background: 'var(--hover)', overflow: 'hidden' }}>
        <span style={{ display: 'block', width: `${l.pct}%`, height: '100%', borderRadius: 2, background: color }} />
      </span>
    </button>
  )
}

function KeepAwake() {
  const api = window.kokpit
  const [on, setOn] = useState(false)
  const [tip, setTip] = useState(false)
  useEffect(() => {
    void api?.keepAwake().then(setOn)
  }, [api])
  if (!api) return null
  return (
    <span style={{ position: 'relative', display: 'flex' }} onMouseEnter={() => setTip(true)} onMouseLeave={() => setTip(false)}>
      <button
        role="switch"
        aria-checked={on}
        aria-label="Keep awake"
        aria-describedby="keep-awake-tip"
        onClick={() => void api.keepAwake(!on).then(setOn)}
        onFocus={() => setTip(true)}
        onBlur={() => setTip(false)}
        className={on ? undefined : 'menu-item'}
        style={{ display: 'flex', borderRadius: 6, padding: 2, background: on ? 'var(--wait-bg)' : undefined }}
      >
        <Icon name="coffee" size={17} color={on ? 'var(--wait-tx)' : 'var(--tx3)'} />
      </button>
      <span
        id="keep-awake-tip"
        role="tooltip"
        style={{
          display: tip ? 'flex' : 'none',
          flexDirection: 'column',
          gap: 4,
          position: 'absolute',
          bottom: 'calc(100% + 8px)',
          left: -8,
          width: 230,
          padding: '9px 11px',
          borderRadius: 8,
          background: 'var(--panel)',
          border: '1px solid var(--line)',
          boxShadow: 'var(--pop)',
          fontSize: 12,
          lineHeight: 1.45,
          color: 'var(--tx2)',
          zIndex: 50,
          pointerEvents: 'none'
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: 'var(--tx)' }}>
          Keep awake
          <span style={{ fontWeight: 500, color: on ? 'var(--wait-tx)' : 'var(--tx3)' }}>{on ? 'On' : 'Off'}</span>
        </span>
        <span>Keeps your {api.platform === 'darwin' ? 'Mac' : 'computer'} awake while Kokpit is open. The screen stays on and the computer won’t sleep, so long sessions keep running.</span>
        <span style={{ color: 'var(--tx3)' }}>Click to turn {on ? 'off' : 'on'}. It turns off when you quit Kokpit.</span>
      </span>
    </span>
  )
}

export function Sidebar({
  active,
  counts,
  sessions,
  onSelect,
  onSearch,
  onNew,
  onOpenSession,
  openSessionIds = [],
  onAllow,
  theme,
  onToggleTheme
}: {
  active: Page
  counts: SidebarCounts
  sessions: SessionSummary[]
  onSelect: (p: Page) => void
  onSearch: () => void
  onNew: () => void
  onOpenSession: (id: string) => void
  openSessionIds?: string[]
  onAllow: (id: string, askId?: string) => void
  theme: 'light' | 'dark' | 'system'
  onToggleTheme: () => void
}) {
  const work: NavItem[] = [
    { id: 'overview', icon: 'space_dashboard', label: 'Overview', keyHint: '' },
    { id: 'sessions', icon: 'forum', label: 'Sessions', keyHint: '⌘1', wait: counts.waiting }
  ]
  const current: Page = active === 'session' ? 'sessions' : active
  const workTabs = visibleWorkTabs(counts)
  const workTarget = lastWorkPage(localStorage.getItem(WORK_KEY), workTabs)
  const meeting = counts.meeting
  const workTitle = [counts.prReviews ? `${counts.prReviews} waiting for your review` : '', meeting?.title ?? '', workTabs.map((t) => t.label).join(', ')].filter(Boolean).join(' · ')
  const workItem: NavItem | null = workTarget
    ? {
        id: workTarget,
        icon: 'work',
        label: 'Workstation',
        keyHint: '',
        pill: meetingPill(meeting),
        review: counts.prReviews,
        title: workTitle
      }
    : null
  const contextItem: NavItem = {
    id: lastContextPage(localStorage.getItem(CONTEXT_KEY)),
    icon: 'tune',
    label: 'Context',
    keyHint: '',
    title: 'CLAUDE.md, Memory, Skills, Agents, Commands, Hooks, MCP servers and Plugins'
  }

  return (
    <aside
      style={{
        width: 212,
        flexShrink: 0,
        height: '100%',
        background: 'var(--side)',
        borderRight: '1px solid var(--line)',
        display: 'flex',
        flexDirection: 'column',
        padding: '0 10px 12px',
        fontSize: 13,
        color: 'var(--tx)'
      }}
    >
      <div
        className="drag"
        style={{ height: 54, flexShrink: 0 }}
      />
      <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
        <button
          onClick={onSearch}
          style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, height: 32, padding: '0 8px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--panel)', color: 'var(--tx3)', textAlign: 'left' }}
        >
          <Icon name="search" size={17} />
          <span style={{ flex: 1 }}>Search</span>
          <Kbd>⌘K</Kbd>
        </button>
        <button
          onClick={onNew}
          title="New session (⌘N)"
          aria-label="New session"
          style={{ flexShrink: 0, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--panel)', cursor: 'pointer' }}
        >
          <Icon name="add" size={18} color="var(--tx2)" />
        </button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        {work.map((it) => (
          <Row key={it.id} item={it} active={current === it.id} onSelect={onSelect} />
        ))}
        {workItem && <Row item={workItem} active={isWorkPage(current)} onSelect={onSelect} />}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 1, marginTop: 1 }}>
        <Row item={contextItem} active={isContextPage(current)} onSelect={onSelect} />
      </div>
      <div style={{ flex: 1 }} />
      <LiveBlock sessions={sessions} openIds={active === 'session' ? openSessionIds : []} onOpen={onOpenSession} onAllow={onAllow} onAll={() => onSelect('sessions')} />
      <LimitMeter onOpen={() => onSelect('overview')} />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          padding: '10px 8px 0',
          marginTop: 8,
          borderTop: '1px solid var(--line)'
        }}
      >
        <svg width="24" height="24" viewBox="100 100 824 824" aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}>
          <defs>
            <linearGradient id="kokpit-logo-bg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2A2A28" />
              <stop offset="1" stopColor="#151514" />
            </linearGradient>
          </defs>
          <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#kokpit-logo-bg)" />
          <rect x="100.5" y="100.5" width="823" height="823" rx="185" fill="none" stroke="#fff" strokeOpacity=".08" strokeWidth="3" />
          <g transform="translate(228.75 228.75) scale(5.665)">
            <circle cx="50" cy="50" r="38" fill="none" stroke="#3A3A37" strokeWidth="9" strokeLinecap="round" strokeDasharray="179 239" transform="rotate(135 50 50)" />
            <circle cx="50" cy="50" r="38" fill="none" stroke="#ECEBE7" strokeWidth="9" strokeLinecap="round" strokeDasharray="112 239" transform="rotate(135 50 50)" />
            <circle cx="50" cy="50" r="9" fill="#E9B257" />
          </g>
        </svg>
        <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, letterSpacing: '-.01em' }}>Kokpit</span>
        <KeepAwake />
        <button
          onClick={onToggleTheme}
          title={`Theme: ${theme} · click to switch`}
          aria-label={`Theme: ${theme}. Switch theme`}
          style={{ display: 'flex', borderRadius: 6, padding: 2 }}
          className="menu-item"
        >
          <Icon name={theme === 'light' ? 'light_mode' : theme === 'dark' ? 'dark_mode' : 'contrast'} size={17} color="var(--tx3)" />
        </button>
        <button
          onClick={() => onSelect('settings')}
          title={counts.connectionWarning ? 'Settings · a connection needs attention (⌘,)' : 'Settings (⌘,)'}
          aria-label={counts.connectionWarning ? 'Settings, a connection needs attention' : 'Settings'}
          aria-current={current === 'settings' ? 'page' : undefined}
          className={current === 'settings' ? undefined : 'menu-item'}
          style={{ position: 'relative', display: 'flex', borderRadius: 6, padding: 2, background: current === 'settings' ? 'var(--sel)' : undefined }}
        >
          <Icon name="settings" size={17} color={current === 'settings' ? 'var(--tx)' : 'var(--tx3)'} />
          {counts.connectionWarning && <span style={{ position: 'absolute', top: 0, right: 0, width: 7, height: 7, borderRadius: '50%', background: 'var(--wait)', boxShadow: '0 0 0 2px var(--side)' }} />}
        </button>
      </div>
    </aside>
  )
}
