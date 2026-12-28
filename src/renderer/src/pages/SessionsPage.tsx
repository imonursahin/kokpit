import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { SessionStatus, SessionSummary } from '@shared/types'
import { SESSION_COLS_NO_COST, SessionRow } from '@/components/SessionRow'
import { SelectChip } from '@/components/Menu'
import { Icon, PrimaryButton, SecondaryButton } from '@/components/primitives'
import { canDelete, deleteMany, rangeBetween, type DeleteResult } from '@/data/bulkDelete'
import { dateGroup, matchesSession } from '@/data/sessionGroups'
import { clearTags, tagCoverage, toggleBulkTag } from '@/data/bulkTags'
import { useDismiss } from '@/data/useDismiss'
import { TagChip } from '@/components/TagChip'
import type { SessionTag } from '@shared/settings'

export type LoadState = 'list' | 'loading' | 'empty' | 'error'

type Tab = 'all' | SessionStatus

const kept: { view: 'active' | 'archived'; tab: Tab; tag: string; query: string; showAll: boolean } = { view: 'active', tab: 'all', tag: '', query: '', showAll: false }

function BulkTagMenu({ tags, tagOf, ids, onTagOf }: { tags: SessionTag[]; tagOf: Record<string, string[]>; ids: string[]; onTagOf: (next: Record<string, string[]>) => void }) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, ref, () => setOpen(false))
  const anyTagged = ids.some((id) => tagOf[id]?.length)
  const item = { display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 28, padding: '0 8px', borderRadius: 6, fontSize: 12.5, textAlign: 'left', color: 'var(--tx)', cursor: 'pointer' } as const
  return (
    <div ref={ref} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8 }}>
      {note && <span style={{ fontSize: 12, color: 'var(--wait-tx)' }}>{note}</span>}
      <button
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{ display: 'flex', alignItems: 'center', gap: 6, height: 28, padding: '0 8px 0 10px', borderRadius: 7, border: '1px solid var(--line)', fontSize: 12.5, fontWeight: 500, cursor: 'pointer' }}
      >
        <Icon name="sell" size={15} color="var(--tx3)" />
        Tag
        <Icon name="expand_more" size={16} color="var(--tx3)" />
      </button>
      {open && (
        <div role="menu" style={{ position: 'absolute', top: 32, right: 0, minWidth: 220, maxHeight: 320, overflow: 'auto', background: 'var(--panel)', borderRadius: 9, boxShadow: 'var(--pop)', border: '1px solid var(--line)', padding: 4, zIndex: 20 }}>
          {!tags.length && <div style={{ padding: '6px 8px', fontSize: 12.5, color: 'var(--tx3)' }}>No tags yet. Add them in Settings, Sessions.</div>}
          {tags.map((t) => {
            const cover = tagCoverage(tagOf, ids, t.id)
            return (
              <button
                key={t.id}
                role="menuitemcheckbox"
                aria-checked={cover === 'all' ? true : cover === 'some' ? 'mixed' : false}
                className="menu-item"
                title={cover === 'all' ? `Remove from all ${ids.length}` : `Add to all ${ids.length}`}
                onClick={() => {
                  const r = toggleBulkTag(tagOf, ids, t.id)
                  onTagOf(r.next)
                  setNote(r.full ? `${r.full} already had ${r.full === 1 ? 'the most tags' : 'the most tags each'}, skipped` : '')
                }}
                style={item}
              >
                <Icon name={cover === 'all' ? 'check_box' : cover === 'some' ? 'indeterminate_check_box' : 'check_box_outline_blank'} size={16} color="var(--tx2)" />
                <TagChip name={t.name} color={t.color} />
              </button>
            )
          })}
          {anyTagged && (
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                onTagOf(clearTags(tagOf, ids))
                setNote('')
                setOpen(false)
              }}
              style={{ ...item, color: 'var(--tx2)', borderTop: '1px solid var(--line-soft)', marginTop: 4 }}
            >
              <Icon name="label_off" size={16} color="var(--tx3)" />
              Remove all tags
            </button>
          )}
        </div>
      )}
    </div>
  )
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'waiting', label: 'Needs you' },
  { id: 'running', label: 'Running' },
  { id: 'error', label: 'Error' },
  { id: 'done', label: 'Done' }
]

const SKELETON: [string, string][] = [
  ['58%', '34%'],
  ['44%', '52%'],
  ['63%', '30%'],
  ['38%', '46%'],
  ['52%', '40%'],
  ['47%', '28%'],
  ['60%', '36%'],
  ['41%', '44%']
]

function parseCost(cost: string): number {
  const n = Number.parseFloat(cost.replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) ? n : 0
}

function Dot({ color }: { color: string }) {
  return <span style={{ width: 7, height: 7, borderRadius: '50%', background: color }} />
}

function KeyLegend({ k, label }: { k: string; label: string }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
      <span
        style={{
          font: "500 10.5px/1 'Geist Mono',monospace",
          color: 'var(--tx2)',
          border: '1px solid var(--line)',
          borderBottomWidth: 2,
          borderRadius: 4,
          padding: '2px 4px'
        }}
      >
        {k}
      </span>
      {label}
    </span>
  )
}

function CenterState({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        paddingBottom: 60,
        textAlign: 'center'
      }}
    >
      {children}
    </div>
  )
}

const RECENT_DAYS = 14

export function movePin(order: string[], id: string, target: string): string[] {
  const from = order.indexOf(id)
  const to = order.indexOf(target)
  if (from < 0 || to < 0 || from === to) return order
  const next = order.filter((x) => x !== id)
  next.splice(next.indexOf(target) + (from < to ? 1 : 0), 0, id)
  return next
}

function GroupLabel({ children, first }: { children: ReactNode; first?: boolean }) {
  return (
    <div
      style={{
        flexShrink: 0,
        padding: first ? '12px 28px 6px' : '18px 28px 6px',
        borderTop: first ? undefined : '1px solid var(--line)',
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: '.04em',
        textTransform: 'uppercase',
        color: 'var(--tx3)'
      }}
    >
      {children}
    </div>
  )
}

export type DeleteDialogState = { phase: 'ask' } | { phase: 'busy'; done: number; total: number } | { phase: 'done'; result: DeleteResult }

export function DeleteDialog({ dialog, picked, titleOf, onConfirm, onClose }: { dialog: DeleteDialogState; picked: SessionSummary[]; titleOf: (id: string) => string; onConfirm: () => void; onClose: () => void }) {
  const busy = dialog.phase === 'busy'
  const pinned = picked.filter((s) => s.pinned).length
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [busy, onClose])
  return (
    <div
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
      className="overlay"
      style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 140, zIndex: 50 }}
    >
      <div role="alertdialog" aria-modal="true" style={{ width: 500, background: 'var(--panel)', borderRadius: 12, boxShadow: 'var(--pop)', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {dialog.phase === 'done' ? (
          <>
            <div style={{ fontSize: 15, fontWeight: 600 }}>
              Deleted {dialog.result.deleted.length}, {dialog.result.failed.length} could not be deleted
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 220, overflow: 'auto' }}>
              {dialog.result.failed.map((f) => (
                <div key={f.id} style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                  <span style={{ fontWeight: 500 }}>{titleOf(f.id)}</span>
                  <span style={{ color: 'var(--err)' }}> · {f.message}</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{`Delete ${picked.length} session${picked.length === 1 ? '' : 's'}?`}</div>
            <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--tx2)' }}>
              Each one is deleted from this Mac: the conversation file, its subagent transcripts, file history and its prompts in Claude Code’s history. They disappear from Kokpit, search and{' '}
              <span style={{ font: "12px 'Geist Mono',monospace" }}>claude --resume</span>. This can’t be undone.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12.5, color: 'var(--tx)' }}>
              {picked.slice(0, 5).map((s) => (
                <span key={s.id} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {s.title}
                </span>
              ))}
              {picked.length > 5 && <span style={{ color: 'var(--tx3)' }}>and {picked.length - 5} more</span>}
            </div>
            {pinned > 0 && <div style={{ fontSize: 12.5, color: 'var(--wait-tx)' }}>{pinned === 1 ? '1 of them is pinned.' : `${pinned} of them are pinned.`}</div>}
          </>
        )}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          {busy && <span style={{ flex: 1, fontSize: 12.5, color: 'var(--tx3)' }}>{`Deleting ${dialog.done} of ${dialog.total}…`}</span>}
          {dialog.phase !== 'busy' && (
            <button autoFocus onClick={onClose} style={{ height: 32, padding: '0 12px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, color: 'var(--tx2)' }}>
              {dialog.phase === 'done' ? 'Close' : 'Cancel'}
            </button>
          )}
          {dialog.phase === 'ask' && (
            <button onClick={onConfirm} style={{ height: 32, padding: '0 14px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, background: 'var(--err)', color: '#fff' }}>
              {`Delete ${picked.length} session${picked.length === 1 ? '' : 's'}`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export function SessionsPage({
  sessions,
  state,
  errorDetail,
  footer,
  onOpen,
  onAllow,
  onArchive,
  onUnarchive,
  archivedSessions = [],
  onDelete,
  onPin,
  pinOrder = [],
  onReorderPins,
  onNew,
  onPickJira,
  onRetry,
  onViewLogs,
  tags = [],
  tagOf = {},
  onTagOf
}: {
  tags?: SessionTag[]
  tagOf?: Record<string, string[]>
  onTagOf?: (next: Record<string, string[]>) => void
  sessions: SessionSummary[]
  state: LoadState
  errorDetail?: string
  footer?: string
  onOpen: (id: string) => void
  onAllow: (id: string, askId?: string) => void
  onArchive: (id: string) => void
  onUnarchive?: (id: string) => void
  archivedSessions?: SessionSummary[]
  onDelete?: (id: string) => Promise<void>
  onPin: (id: string) => void
  pinOrder?: string[]
  onReorderPins?: (ids: string[]) => void
  onNew: () => void
  onPickJira: () => void
  onRetry: () => void
  onViewLogs: () => void
}) {
  const [view, setView] = useState<'active' | 'archived'>(kept.view)
  const [tab, setTab] = useState<Tab>(kept.tab)
  const [tag, setTag] = useState(kept.tag)
  const [query, setQuery] = useState(kept.query)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const filterRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const pendingG = useRef(false)

  const [showAll, setShowAll] = useState(kept.showAll)
  useEffect(() => {
    Object.assign(kept, { view, tab, tag, query, showAll })
  }, [view, tab, tag, query, showAll])
  const scoped = useMemo(() => {
    if (showAll) return sessions
    const since = Date.now() - RECENT_DAYS * 86_400_000
    return sessions.filter((s) => s.pinned || s.status !== 'done' || !s.lastAt || Date.parse(s.lastAt) >= since)
  }, [sessions, showAll])
  const olderCount = sessions.length - scoped.length

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { all: scoped.length, waiting: 0, running: 0, error: 0, done: 0 }
    for (const s of scoped) c[s.status] += 1
    return c
  }, [scoped])

  const tagNames = useMemo(() => [...new Set(sessions.flatMap((s) => (s.tags ?? []).map((t) => t.name)))].sort((a, b) => a.localeCompare(b)), [sessions])
  const activeTag = tagNames.includes(tag) ? tag : ''

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (view === 'archived') return archivedSessions.filter((s) => matchesSession(s, q))
    return (q || activeTag ? sessions : scoped)
      .filter(
        (s) =>
          (tab === 'all' || s.status === tab) &&
          (!activeTag || !!s.tags?.some((t) => t.name === activeTag)) &&
          matchesSession(s, q)
      )
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (a.pinned && b.pinned ? pinOrder.indexOf(a.id) - pinOrder.indexOf(b.id) : 0))
  }, [sessions, scoped, tab, activeTag, query, pinOrder, view, archivedSessions])
  const [drag, setDrag] = useState<{ id: string; over?: string } | null>(null)
  const dropPin = (target: string) => {
    if (!drag || drag.id === target || !onReorderPins) return setDrag(null)
    onReorderPins(movePin(rows.filter((r) => r.pinned).map((r) => r.id), drag.id, target))
    setDrag(null)
  }

  const selected = rows.find((r) => r.id === selectedId) ?? null

  const [checked, setChecked] = useState<Set<string>>(() => new Set())
  const [dialog, setDialog] = useState<DeleteDialogState | null>(null)
  const lastChecked = useRef<string | null>(null)
  const headerCheck = useRef<HTMLInputElement>(null)
  const picked = useMemo(() => rows.filter((r) => checked.has(r.id) && canDelete(r.status)), [rows, checked])
  const pickable = useMemo(() => rows.filter((r) => canDelete(r.status)), [rows])
  const toggleCheck = (id: string, shift: boolean) =>
    setChecked((prev) => {
      const next = new Set(prev)
      const ids = shift && lastChecked.current ? rangeBetween(rows.map((r) => r.id), lastChecked.current, id).filter((x) => canDelete(rows.find((r) => r.id === x)?.status ?? 'running')) : [id]
      const on = !prev.has(id)
      for (const x of ids) on ? next.add(x) : next.delete(x)
      return next
    })
  const allPicked = pickable.length > 0 && picked.length === pickable.length
  useEffect(() => {
    if (headerCheck.current) headerCheck.current.indeterminate = picked.length > 0 && !allPicked
  }, [picked.length, allPicked])
  const runDelete = async () => {
    if (!onDelete) return
    const ids = picked.map((s) => s.id)
    setDialog({ phase: 'busy', done: 0, total: ids.length })
    const result = await deleteMany(ids, onDelete, (done) => setDialog({ phase: 'busy', done, total: ids.length }))
    setChecked((prev) => new Set([...prev].filter((id) => !result.deleted.includes(id))))
    setDialog(result.failed.length ? { phase: 'done', result } : null)
  }

  useEffect(() => {
    if (!selectedId) return
    const el = listRef.current?.querySelector<HTMLElement>(`[data-session-id="${CSS.escape(selectedId)}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [selectedId])
  const total = sessions.reduce((sum, s) => sum + parseCost(s.cost), 0)

  useEffect(() => {
    if (state !== 'list') return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (dialog) return
      if (e.key === 'Escape' && picked.length && target.tagName !== 'INPUT') {
        setChecked(new Set())
        return
      }
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) {
        if (e.key === 'Escape' && target === filterRef.current) filterRef.current?.blur()
        return
      }
      const idx = rows.findIndex((r) => r.id === selectedId)
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        if (!rows.length) return
        const next = e.key === 'ArrowDown' ? Math.min(rows.length - 1, idx + 1) : Math.max(0, idx < 0 ? 0 : idx - 1)
        setSelectedId(rows[next]?.id ?? null)
      } else if (e.key === 'Enter' && selected && !(e.target as HTMLElement).closest('button,[role="button"],a')) {
        onOpen(selected.id)
      } else if ((e.key === 'y' || e.key === 'Y') && selected?.status === 'waiting') {
        onAllow(selected.id, selected.askId)
      } else if (e.key === 'Backspace' && selected && view === 'active') {
        onArchive(selected.id)
      } else if ((e.key === 'p' || e.key === 'P') && selected && view === 'active') {
        onPin(selected.id)
      } else if (e.key === '/') {
        e.preventDefault()
        filterRef.current?.focus()
      } else if (e.key === 'g') {
        pendingG.current = true
        window.setTimeout(() => (pendingG.current = false), 800)
        return
      } else if (e.key === 'w' && pendingG.current) {
        const ordered = [...rows.slice(idx + 1), ...rows.slice(0, idx + 1)]
        const next = ordered.find((r) => r.status === 'waiting')
        if (next) setSelectedId(next.id)
      }
      pendingG.current = false
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [state, rows, selectedId, selected, onOpen, onAllow, onArchive, onPin, dialog, picked.length, view])

  const isList = state === 'list'
  const nowMs = Date.now()
  const labelOf = (s: SessionSummary): string => (s.pinned && view === 'active' ? 'Pinned' : dateGroup(s, nowMs))

  return (
    <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--panel)' }}>
      <div className="drag" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '22px 28px 16px' }}>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-.01em' }}>Sessions</h1>
        {isList && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 12.5, color: 'var(--tx2)' }}>
            {counts.waiting > 0 && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Dot color="var(--wait)" />
                {counts.waiting} need you
              </span>
            )}
            {counts.running > 0 && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Dot color="var(--run)" />
                {counts.running} running
              </span>
            )}
            {counts.error > 0 && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Dot color="var(--err)" />
                {counts.error} failed
              </span>
            )}
          </div>
        )}
        {state === 'loading' && <span style={{ fontSize: 12.5, color: 'var(--tx3)' }}>Loading sessions…</span>}
        <span style={{ flex: 1 }} />
        <PrimaryButton icon="add" hint="⌘N" onClick={onNew} style={{ padding: '0 10px' }}>
          New session
        </PrimaryButton>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '0 28px 14px',
          opacity: isList ? 1 : 0.45,
          pointerEvents: isList ? 'auto' : 'none'
        }}
      >
        <div role="tablist" aria-label="Sessions view" style={{ display: 'flex', alignItems: 'center', gap: 2, padding: 2, background: 'var(--hover)', borderRadius: 8, fontSize: 12.5, color: 'var(--tx2)' }}>
          {(
            [
              ['active', 'Sessions', sessions.length],
              ['archived', 'Archived', archivedSessions.length]
            ] as const
          ).map(([id, label, n]) => (
            <button
              key={id}
              role="tab"
              aria-selected={view === id}
              onClick={() => {
                setView(id)
                setChecked(new Set())
              }}
              style={{ height: 26, padding: '0 10px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 6, ...(view === id ? { background: 'var(--panel)', boxShadow: '0 0 0 1px var(--line)', fontWeight: 500, color: 'var(--tx)' } : {}) }}
            >
              {label}
              <span style={{ color: 'var(--tx3)', fontWeight: 400 }}>{n}</span>
            </button>
          ))}
        </div>
        {view === 'active' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            padding: 2,
            background: 'var(--hover)',
            borderRadius: 8,
            fontSize: 12.5,
            color: 'var(--tx2)'
          }}
        >
          {TABS.map((t) => {
            const on = tab === t.id
            const n = counts[t.id]
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                style={{
                  height: 26,
                  padding: '0 10px',
                  borderRadius: 6,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  ...(on
                    ? { background: 'var(--panel)', boxShadow: '0 0 0 1px var(--line)', fontWeight: 500, color: 'var(--tx)' }
                    : {})
                }}
              >
                {t.label}
                {t.id === 'waiting' && n > 0 ? (
                  <span
                    style={{
                      minWidth: 16,
                      height: 16,
                      padding: '0 4px',
                      borderRadius: 8,
                      background: 'var(--wait)',
                      color: '#1C1B19',
                      fontSize: 10.5,
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    {n}
                  </span>
                ) : (
                  <span style={{ color: 'var(--tx3)', fontWeight: 400 }}>{n}</span>
                )}
              </button>
            )
          })}
        </div>
        )}
        {view === 'active' && tagNames.length > 0 && (
          <SelectChip label="Tag" value={activeTag} onChange={setTag} options={[{ value: '', label: 'Any' }, ...tagNames.map((n) => ({ value: n, label: n }))]} />
        )}
        <span style={{ flex: 1 }} />
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: 220,
            height: 30,
            padding: '0 8px',
            border: '1px solid var(--line)',
            borderRadius: 7,
            fontSize: 12.5,
            color: 'var(--tx3)'
          }}
        >
          <Icon name="filter_list" size={16} />
          <input
            ref={filterRef}
            className="bare"
            style={{ flex: 1 }}
            placeholder="Filter by title, repo or branch"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span
            style={{
              font: "500 10.5px/1 'Geist Mono',monospace",
              border: '1px solid var(--line)',
              borderBottomWidth: 2,
              borderRadius: 4,
              padding: '2px 5px'
            }}
          >
            /
          </span>
        </label>
      </div>

      {isList && onDelete && picked.length > 0 && (
        <div role="toolbar" aria-label="Selected sessions" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 28px', fontSize: 12.5, background: 'var(--sel)', borderTop: '1px solid var(--line)' }}>
          <span style={{ fontWeight: 500 }}>{picked.length} selected</span>
          {!allPicked && (
            <button onClick={() => setChecked(new Set(pickable.map((r) => r.id)))} style={{ color: 'var(--tx2)', cursor: 'pointer' }}>
              Select all {pickable.length}
            </button>
          )}
          <button onClick={() => setChecked(new Set())} style={{ color: 'var(--tx2)', cursor: 'pointer' }}>
            Clear
          </button>
          <span style={{ flex: 1 }} />
          {onTagOf && <BulkTagMenu tags={tags} tagOf={tagOf} ids={picked.map((p) => p.id)} onTagOf={onTagOf} />}
          <button
            onClick={() => setDialog({ phase: 'ask' })}
            style={{ height: 28, padding: '0 12px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, background: 'var(--err)', color: '#fff', cursor: 'pointer' }}
          >
            Delete {picked.length}
          </button>
        </div>
      )}
      <div ref={listRef} style={{ flex: 1, minHeight: 0, overflow: isList ? 'auto' : 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 4,
          flexShrink: 0,
          background: 'var(--panel)',
          display: 'grid',
          gridTemplateColumns: SESSION_COLS_NO_COST,
          columnGap: 16,
          padding: '8px 28px',
          fontSize: 11.5,
          color: 'var(--tx3)',
          borderTop: '1px solid var(--line)',
          borderBottom: '1px solid var(--line)'
        }}
      >
        {isList && onDelete && pickable.length > 0 && (
          <input
            ref={headerCheck}
            type="checkbox"
            aria-label="Select all sessions"
            title="Select all"
            checked={allPicked}
            onChange={() => setChecked(allPicked ? new Set() : new Set(pickable.map((r) => r.id)))}
            style={{ position: 'absolute', left: 7, top: '50%', transform: 'translateY(-50%)', margin: 0, accentColor: 'var(--tx)', cursor: 'pointer' }}
          />
        )}
        <span />
        <span>Session</span>
        <span>Jira</span>
        <span>PR</span>
        <span style={{ textAlign: 'right' }}>Activity</span>
      </div>

        {isList &&
          rows.map((s, i) => (
            <Fragment key={s.id}>
              {(i === 0 || labelOf(rows[i - 1] as SessionSummary) !== labelOf(s)) && <GroupLabel first={i === 0}>{labelOf(s)}</GroupLabel>}
              <div
                className={`sel-wrap${picked.length ? ' any' : ''}`}
                draggable={!!s.pinned && !!onReorderPins}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move'
                  setDrag({ id: s.id })
                }}
                onDragOver={(e) => {
                  if (!drag || !s.pinned) return
                  e.preventDefault()
                  if (drag.over !== s.id) setDrag({ ...drag, over: s.id })
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  dropPin(s.id)
                }}
                onDragEnd={() => setDrag(null)}
                style={{
                  position: 'relative',
                  flexShrink: 0,
                  opacity: drag?.id === s.id ? 0.5 : 1,
                  boxShadow: drag?.over === s.id && drag.id !== s.id ? `inset 0 ${rows.findIndex((r) => r.id === drag.id) < i ? -2 : 2}px 0 var(--tx)` : undefined
                }}
              >
                {onDelete && (
                  <span
                    title={canDelete(s.status) ? 'Select' : 'Stop this session first to delete it'}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (!canDelete(s.status)) return
                      toggleCheck(s.id, e.shiftKey)
                      lastChecked.current = s.id
                    }}
                    style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 28, zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: canDelete(s.status) ? 'pointer' : 'not-allowed' }}
                  >
                    <input
                      type="checkbox"
                      className="row-check"
                      aria-label={`Select ${s.title}`}
                      checked={checked.has(s.id) && canDelete(s.status)}
                      disabled={!canDelete(s.status)}
                      onChange={() => undefined}
                      style={{ margin: 0, accentColor: 'var(--tx)', pointerEvents: 'none' }}
                    />
                  </span>
                )}
                <SessionRow
                  s={s}
                  selected={s.id === selectedId}
                  hideCost
                  onOpen={() => onOpen(s.id)}
                  onAllow={() => onAllow(s.id, s.askId)}
                  onPin={view === 'active' ? () => onPin(s.id) : undefined}
                  onArchive={view === 'active' ? () => onArchive(s.id) : undefined}
                  onRestore={view === 'archived' && onUnarchive ? () => onUnarchive(s.id) : undefined}
                />
              </div>
            </Fragment>
          ))}

        {isList && rows.length === 0 && (
          <CenterState>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{view === 'archived' && archivedSessions.length === 0 ? 'Nothing archived yet' : 'No sessions match'}</div>
            <div style={{ maxWidth: 340, fontSize: 13, lineHeight: 1.55, color: 'var(--tx2)' }}>
              {view === 'archived' && archivedSessions.length === 0 ? 'Archive a session from the list and it will wait here until you restore it.' : 'Nothing fits the filters you set.'}
            </div>
            {(query || tab !== 'all' || activeTag) && (
              <SecondaryButton
                onClick={() => {
                  setQuery('')
                  setTab('all')
                  setTag('')
                }}
              >
                Clear filters
              </SecondaryButton>
            )}
          </CenterState>
        )}

        {isList && view === 'active' && olderCount > 0 && !query.trim() && !activeTag && (
          <button
            onClick={() => setShowAll(true)}
            style={{ alignSelf: 'center', display: 'flex', alignItems: 'center', gap: 6, margin: '18px 0 24px', height: 32, padding: '0 14px', border: '1px solid var(--line)', borderRadius: 8, fontSize: 12.5, fontWeight: 500, color: 'var(--tx2)', cursor: 'pointer', flexShrink: 0 }}
          >
            <Icon name="history" size={16} color="var(--tx3)" />
            Load all · {olderCount} older than {RECENT_DAYS} days
          </button>
        )}

        {state === 'loading' &&
          SKELETON.map(([w, w2], i) => (
            <div
              key={i}
              style={{
                display: 'grid',
                gridTemplateColumns: SESSION_COLS_NO_COST,
                columnGap: 16,
                alignItems: 'center',
                padding: '10px 28px',
                height: 60,
                borderBottom: '1px solid var(--line-soft)',
                opacity: 1 - i * 0.1
              }}
            >
              <span style={{ width: 14, height: 14, borderRadius: '50%', background: 'var(--hover)' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span style={{ height: 10, width: w, borderRadius: 4, background: 'var(--hover)' }} />
                <span style={{ height: 8, width: w2, borderRadius: 4, background: 'var(--hover)' }} />
              </div>
              <span style={{ height: 16, width: 62, borderRadius: 4, background: 'var(--hover)' }} />
              <span style={{ height: 8, width: 34, borderRadius: 4, background: 'var(--hover)' }} />
              <span style={{ height: 8, width: 44, borderRadius: 4, background: 'var(--hover)', justifySelf: 'end' }} />
            </div>
          ))}

        {state === 'empty' && (
          <CenterState>
            <span
              className="ms"
              style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                border: '1px solid var(--line)',
                background: 'var(--bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                font: "300 24px/1 'Material Symbols Rounded'",
                color: 'var(--tx3)'
              }}
            >
              forum
            </span>
            <div style={{ fontSize: 16, fontWeight: 600 }}>No sessions yet</div>
            <div style={{ maxWidth: 380, fontSize: 13, lineHeight: 1.55, color: 'var(--tx2)', textWrap: 'pretty' }}>
              Start from a Jira task or a blank prompt. Claude works in your repo and asks before running commands or changing
              files.
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <PrimaryButton hint="⌘N" onClick={onNew}>
                New session
              </PrimaryButton>
              <SecondaryButton hint="⌘2" onClick={onPickJira}>
                Pick a Jira task
              </SecondaryButton>
            </div>
          </CenterState>
        )}

        {state === 'error' && (
          <CenterState>
            <span
              className="ms"
              style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                background: 'var(--err-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                font: "400 24px/1 'Material Symbols Rounded'",
                color: 'var(--err)'
              }}
            >
              cloud_off
            </span>
            <div style={{ fontSize: 16, fontWeight: 600 }}>Can’t reach the Claude runtime</div>
            <div style={{ maxWidth: 400, fontSize: 13, lineHeight: 1.55, color: 'var(--tx2)', textWrap: 'pretty' }}>
              The local agent stopped responding. Your sessions are safe and will reappear as soon as it’s back.
            </div>
            {errorDetail && (
              <div
                className="selectable"
                style={{
                  font: "12px/1 'Geist Mono',monospace",
                  color: 'var(--tx3)',
                  background: 'var(--code)',
                  border: '1px solid var(--line-soft)',
                  borderRadius: 6,
                  padding: '7px 10px'
                }}
              >
                {errorDetail}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <PrimaryButton hint="⌘R" onClick={onRetry}>
                Retry
              </PrimaryButton>
              <SecondaryButton onClick={onViewLogs}>View logs</SecondaryButton>
            </div>
          </CenterState>
        )}
      </div>

      <div
        style={{
          height: 36,
          flexShrink: 0,
          borderTop: '1px solid var(--line)',
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          padding: '0 28px',
          fontSize: 12,
          color: 'var(--tx3)'
        }}
      >
        <KeyLegend k="↑↓" label="Navigate" />
        <KeyLegend k="↵" label="Open" />
        <KeyLegend k="Y" label="Allow" />
        <KeyLegend k="G W" label="Jump to next waiting" />
        <KeyLegend k="P" label="Pin" />
        <KeyLegend k="⌫" label="Archive" />
        <span style={{ flex: 1 }} />
        {isList && <span>{footer ?? `Today · ${sessions.length} sessions · $${total.toFixed(2)}`}</span>}
      </div>
      {dialog && (
        <DeleteDialog
          dialog={dialog}
          picked={picked}
          titleOf={(id) => sessions.find((x) => x.id === id)?.title ?? id}
          onConfirm={() => void runDelete()}
          onClose={() => setDialog(null)}
        />
      )}
    </main>
  )
}
