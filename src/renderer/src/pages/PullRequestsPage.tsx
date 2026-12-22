import { useEffect, useMemo, useRef, useState } from 'react'
import type { MyPullRequests, PullRequestInfo } from '@shared/integrations'
import { jiraKeyFrom, type SessionIndexItem } from '@shared/sessionIndex'
import { relativeTime } from '@shared/time'
import { Icon, JiraKey, OpenButton, PrimaryButton } from '@/components/primitives'
import { CopyLink } from '@/components/CopyLink'
import { filterPrs, prStatus, sortPrs, type PrFilter, type PrTone } from '@/data/prStatus'

const TONE_COLOR: Record<PrTone, string> = { failing: 'var(--err)', changes: 'var(--err)', ready: 'var(--ok)', running: 'var(--run)', open: 'transparent', draft: 'transparent' }
const FILTERS: { id: PrFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'attention', label: 'Needs attention' },
  { id: 'ready', label: 'Ready' },
  { id: 'draft', label: 'Drafts' }
]

function checksText(c: PullRequestInfo['checks']): [string, string, string] {
  if (!c.total) return ['No checks', 'var(--tx3)', 'remove']
  if (c.failed) return [`${c.failed} of ${c.total} failed`, 'var(--err)', 'error']
  if (c.pending) return [`${c.passed}/${c.total} · ${c.pending} running`, 'var(--run)', 'progress_activity']
  return [`All ${c.total} passed`, 'var(--ok)', 'check_circle']
}

function ChecksCell({ checks, text, color, icon }: { checks: PullRequestInfo['checks']; text: string; color: string; icon: string }) {
  const [open, setOpen] = useState(false)
  const names = checks.failedNames
  return (
    <span
      style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color, whiteSpace: 'nowrap' }}
      onMouseEnter={() => names.length && setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <Icon name={icon} size={15} color={color} />
      <span style={names.length ? { textDecoration: 'underline dotted', textUnderlineOffset: 3 } : undefined}>{text}</span>
      {open && (
        <span
          role="tooltip"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            zIndex: 30,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            minWidth: 220,
            maxWidth: 360,
            padding: '10px 12px',
            borderRadius: 8,
            background: 'var(--panel)',
            border: '1px solid var(--line)',
            boxShadow: 'var(--pop)',
            color: 'var(--tx)',
            cursor: 'default'
          }}
        >
          <span style={{ fontSize: 11.5, color: 'var(--tx3)' }}>Failed checks</span>
          {names.map((n, i) => (
            <span key={`${n}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, whiteSpace: 'normal' }}>
              <Icon name="cancel" size={14} color="var(--err)" />
              {n || 'Unnamed check'}
            </span>
          ))}
        </span>
      )}
    </span>
  )
}

function ReviewsCell({ reviews }: { reviews: PullRequestInfo['reviews'] }) {
  if (reviews.changesRequested)
    return (
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--err)', whiteSpace: 'nowrap' }}>
        <Icon name="cancel" size={15} color="var(--err)" />
        Changes requested{reviews.approved ? ` · ${reviews.approved} approved` : ''}
      </span>
    )
  if (reviews.approved)
    return (
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--ok)', whiteSpace: 'nowrap' }}>
        <Icon name="check_circle" size={15} color="var(--ok)" />
        {reviews.approved} approved
      </span>
    )
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--tx3)', whiteSpace: 'nowrap' }}>
      <Icon name="remove" size={15} color="var(--tx3)" />
      No reviews yet
    </span>
  )
}

function StatusChip({ pr }: { pr: PullRequestInfo }) {
  const { tone, label } = prStatus(pr)
  const bad = tone === 'failing' || tone === 'changes'
  const good = tone === 'ready' || tone === 'open'
  const color = bad ? 'var(--err)' : good ? 'var(--ok)' : tone === 'running' ? 'var(--run)' : 'var(--tx2)'
  const bg = bad ? 'var(--err-bg)' : good ? 'var(--ok-bg)' : tone === 'running' ? 'var(--run-bg)' : 'var(--hover)'
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 22, padding: '0 9px 0 7px', borderRadius: 11, fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap', background: bg, color }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: color }} />
      {label}
    </span>
  )
}

function PrRow({
  pr,
  sessions,
  showAuthor,
  nowMs,
  onOpenSession
}: {
  pr: PullRequestInfo
  sessions: SessionIndexItem[]
  showAuthor: boolean
  nowMs: number
  onOpenSession: (id: string) => void
}) {
  const [text, color, icon] = checksText(pr.checks)
  const first = sessions[0]
  const jira = sessions.find((s) => s.jira)?.jira || jiraKeyFrom(pr.branch, pr.title)
  const { tone } = prStatus(pr)
  const dim: React.CSSProperties = { font: "11.5px 'Geist Mono',monospace", color: 'var(--tx3)', whiteSpace: 'nowrap' }
  return (
    <div
      role={first ? 'button' : undefined}
      tabIndex={first ? 0 : undefined}
      onClick={() => first && onOpenSession(first.id)}
      onKeyDown={(e) => e.key === 'Enter' && first && onOpenSession(first.id)}
      className={first ? 'menu-item' : undefined}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '10px 28px 11px',
        borderBottom: '1px solid var(--line-soft)',
        boxShadow: `inset 3px 0 0 ${TONE_COLOR[tone]}`,
        cursor: first ? 'pointer' : 'default',
        opacity: tone === 'draft' ? 0.8 : 1
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <Icon name="merge" size={17} color={pr.state === 'Draft' ? 'var(--tx3)' : 'var(--ok)'} />
        <span style={{ font: "500 12px/1 'Geist Mono',monospace", color: 'var(--tx2)' }}>#{pr.number}</span>
        <span className="selectable" style={{ flex: 1, minWidth: 0, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {pr.title}
        </span>
        <StatusChip pr={pr} />
        <CopyLink url={pr.url} boxed />
        <OpenButton url={pr.url} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 16px', paddingLeft: 27 }}>
        <ChecksCell checks={pr.checks} text={text} color={color} icon={icon} />
        <ReviewsCell reviews={pr.reviews} />
        <span style={dim}>{pr.repo.split('/')[1] ?? pr.repo}</span>
        <span style={{ ...dim, overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 360 }}>{`${pr.branch} → ${pr.base}`}</span>
        {showAuthor && pr.author && <span style={dim}>by @{pr.author}</span>}
        {pr.updatedAt && <span style={dim}>updated {relativeTime(pr.updatedAt, nowMs)}</span>}
        {jira && <JiraKey>{jira}</JiraKey>}
        {sessions.length > 0 && <span style={dim}>{`${sessions.length} session${sessions.length === 1 ? '' : 's'}`}</span>}
      </div>
    </div>
  )
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '20px 28px 10px' }}>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
        <span style={{ fontSize: 13, color: 'var(--tx3)' }}>{count}</span>
      </div>
      {children}
    </>
  )
}

function Empty({ children }: { children: string }) {
  return <div style={{ padding: '14px 28px', fontSize: 12.5, color: 'var(--tx3)', borderBottom: '1px solid var(--line-soft)' }}>{children}</div>
}

export function PullRequestsPage({
  items,
  onOpenSession,
  onConnect,
  refreshMinutes = 1,
  includeDraftReviews = true
}: {
  items: SessionIndexItem[]
  onOpenSession: (id: string) => void
  onConnect: () => void
  refreshMinutes?: number
  includeDraftReviews?: boolean
}) {
  const api = window.kokpit
  const [data, setData] = useState<MyPullRequests | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connected, setConnected] = useState(true)
  const [syncedAt, setSyncedAt] = useState('')
  const [attempt, setAttempt] = useState(0)
  const forceNext = useRef(false)
  const [loading, setLoading] = useState(false)
  const request = useRef(0)
  const [filter, setFilter] = useState<PrFilter>('all')
  const [query, setQuery] = useState('')

  const sessionsByUrl = useMemo(() => {
    const map = new Map<string, SessionIndexItem[]>()
    for (const i of items) {
      if (i.headless || !i.prUrl) continue
      map.set(i.prUrl, [...(map.get(i.prUrl) ?? []), i])
    }
    return map
  }, [items])

  useEffect(() => {
    if (!api) return
    const mine = ++request.current
    setError(null)
    setLoading(true)
    void api.integrations
      .status()
      .then(async (status) => {
        if (mine !== request.current) return
        const gh = status.find((s) => s.id === 'github')
        if (!gh || gh.status === 'disconnected') {
          setConnected(false)
          setData({ mine: [], reviews: [] })
          return
        }
        setConnected(true)
        const force = forceNext.current
        forceNext.current = false
        const result = await api.integrations.myPullRequests(force)
        if (mine !== request.current) return
        setData(result)
        setSyncedAt(result.fetchedAt ?? new Date().toISOString())
      })
      .catch((err: Error) => mine === request.current && setError(err.message))
      .finally(() => mine === request.current && setLoading(false))
  }, [api, attempt])

  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') setAttempt((a) => a + 1)
    }, refreshMinutes * 60_000)
    return () => window.clearInterval(t)
  }, [refreshMinutes])

  const draftSetting = useRef(includeDraftReviews)
  useEffect(() => {
    if (draftSetting.current === includeDraftReviews) return
    draftSetting.current = includeDraftReviews
    setAttempt((a) => a + 1)
  }, [includeDraftReviews])

  const now = Date.now()
  const narrowed = filter !== 'all' || query.trim() !== ''
  const reviews = useMemo(() => sortPrs(filterPrs(data?.reviews ?? [], filter, query)), [data, filter, query])
  const mine = useMemo(() => sortPrs(filterPrs(data?.mine ?? [], filter, query)), [data, filter, query])
  const countFor = (f: PrFilter) => filterPrs([...(data?.reviews ?? []), ...(data?.mine ?? [])], f, query).length
  const row = (pr: PullRequestInfo, showAuthor: boolean) => (
    <PrRow key={pr.url} pr={pr} sessions={sessionsByUrl.get(pr.url) ?? []} showAuthor={showAuthor} nowMs={now} onOpenSession={onOpenSession} />
  )

  return (
    <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--panel)' }}>
      <div className="drag" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '22px 28px 4px' }}>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-.01em' }}>Pull requests</h1>
        <span style={{ flex: 1 }} />
        <button
          aria-label={loading ? 'Refreshing' : 'Refresh'}
          aria-busy={loading}
          disabled={loading}
          onClick={() => {
            forceNext.current = true
            setAttempt((a) => a + 1)
          }}
          className="menu-item"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            height: 28,
            padding: '0 10px 0 8px',
            borderRadius: 7,
            border: '1px solid var(--line)',
            fontSize: 12.5,
            color: loading ? 'var(--tx3)' : 'var(--tx2)',
            cursor: loading ? 'default' : 'pointer'
          }}
        >
          <Icon
            name="refresh"
            size={17}
            color={loading ? 'var(--run)' : 'var(--tx2)'}
            style={loading ? { animation: 'dcspin .9s linear infinite' } : undefined}
          />
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      <div style={{ padding: '0 28px 4px', fontSize: 12.5, color: 'var(--tx3)' }}>
        Open pull requests, drafts included · GitHub
        {syncedAt ? ` · synced ${relativeTime(syncedAt, now)}` : ''} · checks every {refreshMinutes === 1 ? 'minute' : `${refreshMinutes} minutes`}
        {includeDraftReviews ? '' : ' · draft review requests hidden'}
      </div>
      {connected && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 28px 0' }}>
          <input
            aria-label="Search pull requests"
            placeholder="Search title, repo, branch, #number or Jira key"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('')
              e.stopPropagation()
            }}
            style={{ width: 340, height: 28, padding: '0 10px', borderRadius: 7, border: '1px solid var(--line)', background: 'transparent', color: 'var(--tx)', font: 'inherit', fontSize: 12.5 }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 2, padding: 2, background: 'var(--hover)', borderRadius: 8, fontSize: 12.5, color: 'var(--tx2)' }}>
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
                style={{
                  height: 26,
                  padding: '0 10px',
                  borderRadius: 6,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  ...(filter === f.id ? { background: 'var(--panel)', boxShadow: '0 0 0 1px var(--line)', fontWeight: 500, color: 'var(--tx)' } : {})
                }}
              >
                {f.label}
                <span style={{ color: 'var(--tx3)', fontWeight: 400 }}>{countFor(f.id)}</span>
              </button>
            ))}
          </div>
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 12, color: 'var(--tx3)' }}>Failing and changes requested first, drafts last</span>
        </div>
      )}
      <div style={{ height: 2, margin: '10px 0 0', background: loading ? 'var(--run-bg)' : 'transparent', overflow: 'hidden', position: 'relative' }}>
        {loading && <div className="kokpit-progress" />}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', paddingBottom: 24, opacity: loading && data ? 0.6 : 1, transition: 'opacity .15s' }}>
        {!connected && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '80px 0', textAlign: 'center' }}>
            <div style={{ fontSize: 16, fontWeight: 600 }}>GitHub is not connected</div>
            <div style={{ fontSize: 13, color: 'var(--tx2)', maxWidth: 380 }}>Connect GitHub to see your open pull requests and the ones waiting for your review.</div>
            <PrimaryButton onClick={onConnect}>Connect GitHub</PrimaryButton>
          </div>
        )}
        {error && <div style={{ padding: '18px 28px', fontSize: 12.5, color: 'var(--err)' }}>{error.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}</div>}
        {!error && data?.staleReason && (
          <div style={{ padding: '14px 28px 0', fontSize: 12.5, color: 'var(--wait-tx)' }}>
            GitHub didn’t answer the last refresh ({data.staleReason.replace(/^Error: /, '')}). Showing the list from {relativeTime(syncedAt, now)}.
          </div>
        )}
        {connected && (
          <>
            <Section title="Waiting for your review" count={reviews.length}>
              {data === null ? <Empty>Loading…</Empty> : reviews.length ? reviews.map((p) => row(p, true)) : <Empty>{narrowed ? 'No pull requests match.' : 'Nobody is waiting for your review.'}</Empty>}
            </Section>
            <Section title="Your open pull requests" count={mine.length}>
              {data === null ? <Empty>Loading…</Empty> : mine.length ? mine.map((p) => row(p, false)) : <Empty>{narrowed ? 'No pull requests match.' : 'You have no open pull requests.'}</Empty>}
            </Section>
          </>
        )}
      </div>
    </main>
  )
}
