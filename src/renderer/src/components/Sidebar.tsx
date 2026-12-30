import { useEffect, useRef, useState } from 'react'
import type { Page, SessionSummary } from '@shared/types'
import type { PlanUsage } from '@shared/settings'
import type { LibraryKind } from '@shared/library'
import type { MeetingState } from '@shared/meetings'
import { Icon } from './primitives'
import { SCHEDULED_BG, ScheduleChip } from './ScheduleChip'
import { fiveHourLimit, resetClock, sidebarList } from '@/data/sidebarLive'
import { plainSummary, shortActivity } from '@/data/plainSummary'
import { useDismiss } from '@/data/useDismiss'
import { StatusMark, statusLabel } from './StatusMark'
import { POPOVER } from './Menu'
import { CONTEXT_KEY, isContextPage, lastContextPage } from '@/data/contextTabs'
import { meetingPill, type AlertPill } from '@/data/workAlerts'
import { WORK_KEY, isWorkPage, lastWorkPage, visibleWorkTabs } from '@/data/workTabs'

type NavItem = {
  id: Page
  icon: string
  label: string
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
  scheduleUnread?: number
  connectionWarning: boolean
  jiraConnected?: boolean
  githubConnected?: boolean
  calendar?: boolean
  plugins?: number | null
  meetings?: number
  meeting?: MeetingState
}

function RailButton({ item, active, onSelect }: { item: NavItem; active: boolean; onSelect: (p: Page) => void }) {
  const badge = item.wait ? String(item.wait) : item.review ? String(item.review) : ''
  return (
    <button
      onClick={() => onSelect(item.id)}
      data-tip={item.label}
      aria-label={item.label}
      aria-current={active ? 'page' : undefined}
      className={active ? 'rail-btn rail-tip on' : 'rail-btn rail-tip'}
      style={{ position: 'relative', width: 40, height: 40, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
    >
      <Icon name={item.icon} size={21} weight={active ? 500 : 400} color={active ? 'var(--tx)' : 'var(--tx3)'} />
      {badge && (
        <span
          style={{
            position: 'absolute',
            top: 3,
            right: 2,
            minWidth: 16,
            height: 16,
            padding: '0 4px',
            boxSizing: 'border-box',
            borderRadius: 8,
            background: item.wait ? 'var(--wait)' : 'var(--run)',
            color: item.wait ? '#1C1B19' : '#fff',
            fontSize: 10,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 0 0 2px var(--rail)'
          }}
        >
          {badge}
        </span>
      )}
      {!badge && item.pill && <span style={{ position: 'absolute', top: 6, right: 6, width: 8, height: 8, borderRadius: '50%', background: item.pill.tone === 'ok' ? 'var(--ok)' : 'var(--wait)', boxShadow: '0 0 0 2px var(--rail)' }} />}
    </button>
  )
}
function RenameField({ title, onDone }: { title: string; onDone: (title: string | null) => void }) {
  const [value, setValue] = useState(title)
  const finish = (save: boolean) => onDone(save && value.trim() && value.trim() !== title ? value.trim() : null)
  return (
    <input
      autoFocus
      aria-label="Session name"
      value={value}
      maxLength={120}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') finish(true)
        if (e.key === 'Escape') finish(false)
      }}
      style={{ flex: 1, minWidth: 0, height: 20, padding: '0 4px', margin: '0 -4px', border: '1px solid var(--line)', borderRadius: 4, background: 'var(--panel)', color: 'var(--tx)', font: 'inherit', fontSize: 13, fontWeight: 500, outline: 'none' }}
    />
  )
}

function SessionItem({
  s,
  selected,
  renaming,
  onOpen,
  onAllow,
  onMenu,
  onRenamed
}: {
  s: SessionSummary
  selected: boolean
  renaming: boolean
  onOpen: (id: string) => void
  onAllow: (id: string, askId?: string) => void
  onMenu: (id: string, x: number, y: number) => void
  onRenamed: (title: string | null) => void
}) {
  const waiting = s.status === 'waiting'
  const sub = s.status === 'running' ? shortActivity(s.sub) : plainSummary(s.sub)
  const running = s.status === 'running'
  const bold = s.unread || waiting || running
  const state = statusLabel(s)
  return (
    <div
      role="button"
      tabIndex={0}
      aria-current={selected ? 'page' : undefined}
      className={selected ? undefined : 'menu-item'}
      title={`${s.title}${s.sub ? `\n${plainSummary(s.sub)}` : ''}`}
      onClick={() => !renaming && onOpen(s.id)}
      onContextMenu={(e) => {
        e.preventDefault()
        onMenu(s.id, e.clientX, e.clientY)
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onOpen(s.id)}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        padding: '9px 12px 9px 8px',
        boxShadow: s.scheduled ? 'inset 2px 0 0 var(--run)' : undefined,
        borderBottom: '1px solid var(--line-soft)',
        cursor: 'pointer',
        background: selected ? 'var(--sel-side)' : s.scheduled ? SCHEDULED_BG : undefined
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <span style={{ width: 10, display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
          <StatusMark s={s} />
        </span>
        {renaming ? (
          <RenameField title={s.title} onDone={onRenamed} />
        ) : (
          <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 13, color: bold || selected ? 'var(--tx)' : 'var(--tx2)', fontWeight: bold ? 600 : 500 }}>{s.title}</span>
        )}
        <span style={{ flexShrink: 0, fontSize: 11, fontWeight: state ? 600 : 400, color: state ? state.color : 'var(--tx3)', fontVariantNumeric: 'tabular-nums' }}>{state ? state.text : shortTime(s.time)}</span>
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, paddingLeft: 18 }}>
        {s.scheduled && <ScheduleChip name={s.scheduled} />}
        <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 12, color: 'var(--tx3)' }}>
          {sub || (waiting ? 'Waiting for you' : '')}
        </span>
        {waiting && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              s.askType === 'question' ? onOpen(s.id) : onAllow(s.id, s.askId)
            }}
            style={{ height: 20, padding: '0 8px', borderRadius: 5, background: 'var(--wait)', color: '#1C1B19', fontSize: 11, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}
          >
            {s.askType === 'question' ? 'Answer' : 'Allow'}
          </button>
        )}
      </span>
    </div>
  )
}

function shortTime(t: string): string {
  return t.replace(/\s*ago$/, '').replace(/^Yesterday$/, '1d')
}

export type SessionActions = {
  onPin?: (id: string) => void
  onArchive?: (id: string) => void
  onMarkRead?: (ids: string[]) => void
  onRename?: (id: string, title: string) => Promise<void>
}

function SessionMenu({ s, x, y, actions, onRename, onClose }: { s: SessionSummary; x: number; y: number; actions: SessionActions; onRename: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(true, ref, onClose)
  const item = (label: string, icon: string, run: () => void) => (
    <button
      role="menuitem"
      className="menu-item"
      onClick={() => {
        onClose()
        run()
      }}
      style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', height: 28, padding: '0 8px', borderRadius: 5, fontSize: 12.5, textAlign: 'left', color: 'var(--tx)', cursor: 'pointer' }}
    >
      <Icon name={icon} size={16} color="var(--tx3)" />
      {label}
    </button>
  )
  return (
    <div ref={ref} role="menu" aria-label={s.title} style={{ ...POPOVER, position: 'fixed', left: Math.min(x, window.innerWidth - 200), top: Math.min(y, window.innerHeight - 160), width: 184, zIndex: 120 }}>
      {actions.onRename && item('Rename', 'edit', onRename)}
      {actions.onPin && item(s.pinned ? 'Unpin' : 'Pin to top', 'keep', () => actions.onPin?.(s.id))}
      {actions.onMarkRead && s.unread && item('Mark as read', 'mark_email_read', () => actions.onMarkRead?.([s.id]))}
      {actions.onArchive && item('Archive', 'archive', () => actions.onArchive?.(s.id))}
    </div>
  )
}

function SessionList({ sessions, openIds, onOpen, onAllow, actions }: { sessions: SessionSummary[]; openIds: string[]; onOpen: (id: string) => void; onAllow: (id: string, askId?: string) => void; actions: SessionActions }) {
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const menuSession = menu ? sessions.find((x) => x.id === menu.id) : undefined
  const list = sidebarList(sessions)
  const unread = list.filter((s) => s.unread)
  const waitingCount = list.filter((s) => s.status === 'waiting').length
  const runningCount = list.filter((s) => s.status === 'running').length
  if (!list.length)
    return (
      <div style={{ flex: 1, padding: '20px 16px', fontSize: 12.5, lineHeight: 1.5, color: 'var(--tx3)' }}>
        Nothing running and nothing unread. Finished sessions are in the Sessions list.
      </div>
    )
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', height: 24, padding: '0 14px 0 16px', fontSize: 11.5, color: 'var(--tx3)', flexShrink: 0 }}>
        <span style={{ flex: 1 }}>
          {[waitingCount ? `${waitingCount} waiting` : '', runningCount ? `${runningCount} running` : '', unread.length ? `${unread.length} unread` : ''].filter(Boolean).join(' · ')}
        </span>
        {unread.length > 0 && actions.onMarkRead && (
          <button className="mark-read" onClick={() => actions.onMarkRead?.(unread.map((x) => x.id))} style={{ fontSize: 11.5, color: 'var(--tx3)', cursor: 'pointer' }}>
            Mark all read
          </button>
        )}
      </div>
      <div className="side-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', paddingBottom: 8, borderTop: '1px solid var(--line-soft)', marginTop: 4 }}>
        {list.map((s) => (
          <SessionItem
            key={s.id}
            s={s}
            selected={openIds.includes(s.id)}
            renaming={renaming === s.id}
            onOpen={onOpen}
            onAllow={onAllow}
            onMenu={(id, x, y) => setMenu({ id, x, y })}
            onRenamed={(title) => {
              setRenaming(null)
              if (title) actions.onRename?.(s.id, title).catch((err: unknown) => console.error('Could not rename the session', err))
            }}
          />
        ))}
        {menu && menuSession && <SessionMenu s={menuSession} x={menu.x} y={menu.y} actions={actions} onRename={() => setRenaming(menu.id)} onClose={() => setMenu(null)} />}
      </div>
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
        style={{ display: 'flex', borderRadius: 8, padding: 6, background: on ? 'var(--wait-bg)' : undefined }}
      >
        <Icon name="coffee" size={19} color={on ? 'var(--wait-tx)' : 'var(--tx3)'} />
      </button>
      <span
        id="keep-awake-tip"
        role="tooltip"
        style={{
          display: tip ? 'flex' : 'none',
          flexDirection: 'column',
          gap: 3,
          position: 'absolute',
          left: 'calc(100% + 12px)',
          top: '50%',
          transform: 'translateY(-50%)',
          width: 220,
          padding: '8px 10px',
          borderRadius: 7,
          background: 'var(--tx)',
          color: 'var(--panel)',
          fontSize: 12,
          lineHeight: 1.4,
          zIndex: 100,
          pointerEvents: 'none'
        }}
      >
        <span aria-hidden style={{ position: 'absolute', left: -6, top: '50%', transform: 'translateY(-50%)', border: '6px solid transparent', borderLeftWidth: 0, borderRightColor: 'var(--tx)' }} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
          Keep awake
          <span style={{ padding: '0 6px', borderRadius: 4, fontSize: 11, fontWeight: 600, background: on ? 'var(--wait)' : 'rgba(127,127,127,.35)', color: on ? '#1C1B19' : 'inherit' }}>{on ? 'On' : 'Off'}</span>
        </span>
        <span>{on ? `Your ${api.platform === 'darwin' ? 'Mac' : 'computer'} stays awake while Kokpit is open.` : `Your ${api.platform === 'darwin' ? 'Mac' : 'computer'} can sleep and pause long sessions.`}</span>
        <span style={{ opacity: 0.65 }}>Click to turn {on ? 'off' : 'on'}</span>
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
  actions = {},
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
  actions?: SessionActions
  theme: 'light' | 'dark' | 'system'
  onToggleTheme: () => void
}) {
  const work: NavItem[] = [
    { id: 'overview', icon: 'space_dashboard', label: 'Overview' },
    { id: 'sessions', icon: 'forum', label: 'Sessions', wait: counts.waiting }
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
        pill: meetingPill(meeting),
        review: counts.prReviews,
        title: workTitle
      }
    : null
  const contextItem: NavItem = {
    id: lastContextPage(localStorage.getItem(CONTEXT_KEY)),
    icon: 'tune',
    label: 'Context',
    title: 'CLAUDE.md, Memory, Skills, Agents, Commands, Hooks, MCP servers and Plugins'
  }

  const scheduleItem: NavItem = { id: 'schedules', icon: 'schedule', label: 'Schedules', review: counts.scheduleUnread, title: counts.scheduleUnread ? `${counts.scheduleUnread} new results` : 'Sessions that start on their own at the times you pick' }
  const items: NavItem[] = [work[1] as NavItem, work[0] as NavItem, ...(workItem ? [workItem] : []), scheduleItem, contextItem]
  const isActive = (it: NavItem) => (it.id === 'sessions' ? current === 'sessions' : it.id === 'overview' ? current === 'overview' : it.id === 'schedules' ? current === 'schedules' : it === workItem ? isWorkPage(current) : isContextPage(current))

  return (
    <aside style={{ flexShrink: 0, height: '100%', display: 'flex', fontSize: 13, color: 'var(--tx)' }}>
      <nav aria-label="Pages" style={{ width: 64, flexShrink: 0, background: 'var(--rail)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '0 0 12px' }}>
        <div className="drag" style={{ height: 52, alignSelf: 'stretch', flexShrink: 0 }} />
        {items.map((it) => (
          <RailButton key={it.label} item={it} active={isActive(it)} onSelect={onSelect} />
        ))}
        <span style={{ flex: 1 }} />
        <KeepAwake />
        <button
          onClick={onToggleTheme}
          data-tip={`Theme: ${theme}`}
          aria-label={`Theme: ${theme}. Switch theme`}
          style={{ position: 'relative', display: 'flex', borderRadius: 8, padding: 6 }}
          className="menu-item rail-tip"
        >
          <Icon name={theme === 'light' ? 'light_mode' : theme === 'dark' ? 'dark_mode' : 'contrast'} size={19} color="var(--tx3)" />
        </button>
        <button
          onClick={() => onSelect('settings')}
          data-tip={counts.connectionWarning ? 'Settings · a connection needs attention' : 'Settings'}
          aria-label={counts.connectionWarning ? 'Settings, a connection needs attention' : 'Settings'}
          aria-current={current === 'settings' ? 'page' : undefined}
          className={current === 'settings' ? 'rail-tip' : 'menu-item rail-tip'}
          style={{ position: 'relative', display: 'flex', borderRadius: 8, padding: 6, background: current === 'settings' ? 'var(--sel)' : undefined }}
        >
          <Icon name="settings" size={19} color={current === 'settings' ? 'var(--tx)' : 'var(--tx3)'} />
          {counts.connectionWarning && <span style={{ position: 'absolute', top: 0, right: 0, width: 7, height: 7, borderRadius: '50%', background: 'var(--wait)', boxShadow: '0 0 0 2px var(--rail)' }} />}
        </button>
      </nav>
      <div style={{ position: 'relative', width: 252, flexShrink: 0, background: 'var(--side)', borderRight: '1px solid var(--line)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <span aria-hidden style={{ position: 'absolute', left: 0, top: 52, bottom: 0, width: 1, background: 'var(--line)' }} />
        <div className="drag" style={{ height: 52, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, padding: '0 10px 0 30px' }}>
          <button className="no-drag" onClick={() => onSelect('sessions')} title="All sessions" style={{ fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            Sessions
          </button>
          <span style={{ flex: 1 }} />
          <button
            onClick={onNew}
            title="New session"
            aria-label="New session"
            className="menu-item no-drag"
            style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 7, cursor: 'pointer' }}
          >
            <Icon name="edit_square" size={18} color="var(--tx2)" />
          </button>
        </div>
        <button
          onClick={onSearch}
          style={{ margin: '0 12px 10px', display: 'flex', alignItems: 'center', gap: 6, height: 28, padding: '0 8px', borderRadius: 7, background: 'var(--hover)', color: 'var(--tx3)', textAlign: 'left', flexShrink: 0 }}
        >
          <Icon name="search" size={16} />
          <span style={{ flex: 1 }}>Search</span>
        </button>
        <SessionList sessions={sessions} openIds={active === 'session' ? openSessionIds : []} onOpen={onOpenSession} onAllow={onAllow} actions={actions} />
        <div style={{ padding: '0 6px 10px' }}>
          <LimitMeter onOpen={() => onSelect('overview')} />
        </div>
      </div>
    </aside>
  )
}
