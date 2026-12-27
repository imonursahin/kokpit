import { lazy, memo, Suspense, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { SessionIndexItem } from '@shared/sessionIndex'
import type { SessionStatus } from '@shared/types'
import { isRunnerMode, type LiveSession } from '@shared/runner'
import type { SessionDetailData } from '@shared/sessionDetail'
import { EFFORT_CHOICES, type KokpitSettings } from '@shared/settings'
import { relativeTime } from '@shared/time'
import { useSessions } from '@/data/useSessions'
import { useRunner, type Runner } from '@/data/useRunner'
import { useSessionDetail } from '@/data/useSessionDetail'
import { Status } from '@/components/Status'
import { TagChip } from '@/components/TagChip'
import { Icon, Spinner } from '@/components/primitives'
import { pairWith } from './httpApi'
import { useModels } from '@/data/useModels'

// The session screen is the desktop one, so a session looks and works the same on the phone and in Kokpit.
// It carries the code viewer and most of the bundle, so the list shows first and the screen loads after.
const loadSessionPage = () => import('@/pages/SessionDetailPage')
const RealSessionDetailPage = lazy(() => loadSessionPage().then((m) => ({ default: m.RealSessionDetailPage })))
const ChangesScreen = lazy(() => import('./ChangesScreen').then((m) => ({ default: m.ChangesScreen })))

const screen: CSSProperties = {
  height: '100dvh',
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--bg)'
}
const topBar: CSSProperties = {
  paddingTop: 'env(safe-area-inset-top)',
  background: 'var(--panel)',
  borderBottom: '1px solid var(--line)',
  flexShrink: 0
}
const scroller: CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  WebkitOverflowScrolling: 'touch',
  overscrollBehavior: 'contain'
}
const roundButton: CSSProperties = {
  width: 40,
  height: 40,
  borderRadius: 20,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0
}

/** What the Mac shares with the phone: new-session defaults and session tags. */
type PhoneSettings = Pick<KokpitSettings, 'defaultModel' | 'defaultEffort' | 'defaultMode' | 'sessionTags' | 'sessionTagOf'>
type Tag = PhoneSettings['sessionTags'][number]
const NO_TAGS: Tag[] = []
const tagsOf = (s: PhoneSettings | null, id: string): Tag[] => (s?.sessionTagOf[id] ? s.sessionTags.filter((t) => s.sessionTagOf[id]?.includes(t.id)) : NO_TAGS)

function statusOf(item: SessionIndexItem | undefined, live: LiveSession | undefined): SessionStatus {
  if (live?.pending.length) return 'waiting'
  if (live?.state === 'running' || live?.state === 'starting') return 'running'
  if (live?.state === 'error') return 'error'
  if (live?.state === 'idle' && item?.status !== 'error') return 'done'
  return item?.status ?? 'done'
}

export function MobileApp({ connected }: { connected: boolean }) {
  const { items } = useSessions()
  const [open, setOpen] = useState<string | null>(null)
  // /clear and similar swap the session for a new one; follow it like the desktop does.
  const runner = useRunner((oldId, newId) => setOpen((cur) => (cur === oldId ? newId : cur)))
  const [creating, setCreating] = useState(false)
  const [settings, setSettings] = useState<PhoneSettings | null>(null)
  useEffect(() => {
    const api = window.kokpit
    void api?.settings
      .get()
      .then(setSettings)
      .catch(() => {})
    // Tags set at the Mac or on another phone.
    const off = api?.settings.onChanged(setSettings)
    // Fetch the session screen while the list is on screen, so opening a session does not wait for it.
    const t = setTimeout(() => void loadSessionPage().catch(() => {}), 1500)
    return () => {
      off?.()
      clearTimeout(t)
    }
  }, [])
  // The patch names just this session, so tags set at the Mac in the meantime stay.
  const setTags = (id: string, tagIds: string[]) =>
    void window.kokpit?.settings
      .update({ sessionTagOf: { [id]: tagIds } })
      .then(setSettings)
      .catch(() => {})

  const id = open ? (runner.sessionIdFor(open) ?? open) : null
  if (id)
    return (
      <SessionScreen
        key={id}
        id={id}
        item={items.find((i) => i.id === id)}
        live={runner.live.get(id)}
        runner={runner}
        settings={settings}
        // Like the desktop: only sessions with a real id can carry tags.
        onTags={/^[0-9a-f-]{36}$/i.test(id) && settings ? (tagIds) => setTags(id, tagIds) : undefined}
        onOpen={setOpen}
        onBack={() => setOpen(null)}
      />
    )
  return (
    <>
      <ListScreen items={items} live={runner.live} settings={settings} connected={connected} onOpen={setOpen} onNew={() => setCreating(true)} />
      {creating && (
        <NewSessionSheet
          folders={[...new Set(items.map((i) => i.cwd))]}
          onClose={() => setCreating(false)}
          onStart={async (cwd, prompt) => {
            const tempId = await runner.start({
              cwd,
              prompt,
              model: settings?.defaultModel,
              effort: settings?.defaultEffort,
              mode: settings?.defaultMode
            })
            setCreating(false)
            setOpen(tempId)
          }}
        />
      )}
    </>
  )
}

function ListScreen({
  items,
  live,
  settings,
  connected,
  onOpen,
  onNew
}: {
  items: SessionIndexItem[]
  live: Map<string, LiveSession>
  settings: PhoneSettings | null
  connected: boolean
  onOpen: (id: string) => void
  onNew: () => void
}) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const rows = items
    .filter((i) => !i.headless)
    .map((i) => ({ item: i, status: statusOf(i, live.get(i.id)) }))
    .sort((a, b) => b.item.lastAt.localeCompare(a.item.lastAt))
  const groups: [string, typeof rows][] = [
    ['Needs you', rows.filter((r) => r.status === 'waiting')],
    ['Running', rows.filter((r) => r.status === 'running')],
    ['Recent', rows.filter((r) => r.status === 'done' || r.status === 'error').slice(0, 40)]
  ]

  return (
    <div style={screen}>
      <div style={topBar}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '10px 12px 10px 18px',
            gap: 8
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 22, fontWeight: 650, letterSpacing: -0.3 }}>Kokpit</div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                color: 'var(--tx3)',
                marginTop: 2
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  background: connected ? 'var(--ok)' : 'var(--wait)'
                }}
              />
              {connected ? 'Connected to your Mac' : 'Connecting to your Mac…'}
            </div>
          </div>
          <button
            aria-label="New session"
            onClick={onNew}
            style={{
              ...roundButton,
              background: 'var(--pri)',
              color: 'var(--inv)'
            }}
          >
            <Icon name="add" size={22} />
          </button>
        </div>
      </div>
      <div style={scroller}>
        {groups.map(([title, list]) =>
          list.length ? (
            <section key={title}>
              <div
                style={{
                  padding: '18px 18px 6px',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--tx3)',
                  textTransform: 'uppercase',
                  letterSpacing: 0.4
                }}
              >
                {title} <span style={{ fontWeight: 500 }}>· {list.length}</span>
              </div>
              <div
                style={{
                  background: 'var(--panel)',
                  borderTop: '1px solid var(--line-soft)',
                  borderBottom: '1px solid var(--line-soft)'
                }}
              >
                {list.map(({ item, status }) => (
                  <SessionRow key={item.id} item={item} status={status} tags={tagsOf(settings, item.id)} now={now} onOpen={onOpen} />
                ))}
              </div>
            </section>
          ) : null
        )}
        <div style={{ height: 'calc(24px + env(safe-area-inset-bottom))' }} />
      </div>
    </div>
  )
}

type RowProps = {
  item: SessionIndexItem
  status: SessionStatus
  tags: Tag[]
  now: number
  onOpen: (id: string) => void
}
// The Mac sends the whole list again whenever any session changes, as new objects; compare what a
// row shows so only the rows that changed render again.
const sameRow = (a: RowProps, b: RowProps) =>
  a.status === b.status &&
  a.now === b.now &&
  a.onOpen === b.onOpen &&
  a.tags.length === b.tags.length &&
  a.tags.every((t, i) => t === b.tags[i]) &&
  (['id', 'title', 'sub', 'lastAt', 'repo', 'branch'] as const).every((k) => a.item[k] === b.item[k])

const SessionRow = memo(function SessionRow({ item, status, tags, now, onOpen }: RowProps) {
  return (
    <button
      onClick={() => onOpen(item.id)}
      className="menu-item"
      style={{
        display: 'flex',
        gap: 12,
        width: '100%',
        padding: '13px 18px',
        textAlign: 'left',
        borderBottom: '1px solid var(--line-soft)'
      }}
    >
      <span style={{ paddingTop: 3 }}>
        <Status status={status} />
      </span>
      <span
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 3
        }}
      >
        <span style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
          <span
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: 15,
              fontWeight: 550,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {item.title}
          </span>
          {tags.map((t) => (
            <TagChip key={t.id} name={t.name} color={t.color} />
          ))}
          <span style={{ fontSize: 12, color: 'var(--tx3)', flexShrink: 0 }}>{relativeTime(item.lastAt, now)}</span>
        </span>
        {item.sub && (
          <span
            style={{
              fontSize: 13.5,
              lineHeight: 1.4,
              color: status === 'waiting' ? 'var(--wait-tx)' : status === 'error' ? 'var(--err)' : 'var(--tx2)',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden'
            }}
          >
            {item.sub}
          </span>
        )}
        <span style={{ fontSize: 12, color: 'var(--tx3)' }}>
          {item.repo}
          {item.branch && item.branch !== 'main' && item.branch !== 'HEAD' ? ` · ${item.branch}` : ''}
        </span>
      </span>
    </button>
  )
}, sameRow)

function SessionScreen({
  id,
  item,
  live,
  runner,
  settings,
  onTags,
  onOpen,
  onBack
}: {
  id: string
  item?: SessionIndexItem
  live?: LiveSession
  runner: Runner
  settings: PhoneSettings | null
  onTags?: (tagIds: string[]) => void
  onOpen: (id: string) => void
  onBack: () => void
}) {
  const models = useModels()
  const [maxTurns, setMaxTurns] = useState(60)
  const [changes, setChanges] = useState(false)
  const detail = useSessionDetail(id, `${item?.lastAt ?? ''}:${item?.status ?? ''}:${item?.title ?? ''}:${live?.state ?? ''}:${live?.pending.length ?? 0}`, maxTurns)

  if (!detail.data && !live)
    return (
      <div
        style={{
          ...screen,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          color: 'var(--tx3)',
          fontSize: 13.5
        }}
      >
        {detail.error ? `Could not open this session: ${detail.error}` : <Spinner size={18} />}
        <button onClick={onBack} style={{ textDecoration: 'underline' }}>
          Back
        </button>
      </div>
    )

  // Same props as the desktop session page in App.tsx, minus what only makes sense at the Mac
  // (file picker, delete, revert, Remote Control, settings links).
  const cwd = item?.cwd ?? live?.cwd ?? ''
  const effort = (e?: string) => ((EFFORT_CHOICES as string[]).includes(e ?? '') ? (e as KokpitSettings['defaultEffort']) : settings?.defaultEffort)
  const mode = isRunnerMode(item?.mode) ? item.mode : settings?.defaultMode
  const data: SessionDetailData = detail.data ?? {
    id,
    header: {
      title: live?.title ?? 'New session',
      status: 'running',
      elapsed: '',
      cost: `$${(live?.costUsd ?? 0).toFixed(2)}`,
      repo: cwd.split('/').pop() ?? '',
      branch: ''
    },
    turns: [],
    earlierCount: 0,
    model: models.find((m) => m.id === live?.model)?.label ?? live?.model ?? '',
    running: false,
    files: [],
    filesSource: 'none',
    filesRoot: null,
    diffRoot: null,
    diffSource: null
  }
  return (
    // A row, like the desktop window: the page fills the height instead of growing with the conversation.
    <div
      style={{
        ...screen,
        flexDirection: 'row',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)'
      }}
    >
      <Suspense
        fallback={
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Spinner size={18} />
          </div>
        }
      >
        <RealSessionDetailPage
          key={data.id}
          data={data}
          live={live}
          onBack={onBack}
          onSend={async (text, opts) => {
            const resume = () =>
              runner.start({
                cwd,
                prompt: text,
                images: opts?.images,
                resumeId: id,
                resumeAt: opts?.rewindAt,
                model: opts?.model ?? settings?.defaultModel,
                effort: effort(opts?.effort),
                mode: opts?.mode ?? mode
              })
            // Rewinding starts a new session from that point, so the screen moves to it.
            if (opts?.rewindAt) return void onOpen(await resume())
            if (!runner.live.has(id) && !live) {
              await resume()
              return
            }
            return runner
              .send(live?.sessionId ?? id, text, opts?.images, {
                model: opts?.model,
                effort: effort(opts?.effort)
              })
              .catch(async (err: unknown) => {
                if (!/not running in Kokpit/.test((err as Error)?.message ?? '')) throw err
                await resume()
                return undefined
              })
          }}
          permissionMode={live?.mode ?? (isRunnerMode(item?.mode) ? item.mode : undefined)}
          onMode={live ? (m) => runner.setMode(live.sessionId, m) : undefined}
          modelOptions={models}
          effortOptions={EFFORT_CHOICES}
          defaultEffort={settings?.defaultEffort}
          defaultMode={settings?.defaultMode}
          tags={settings?.sessionTags}
          tagIds={settings?.sessionTagOf[id]}
          onTags={onTags}
          onShowChanges={() => setChanges(true)}
          imageAttach
          cwd={item?.cwd}
          partial={live ? runner.partial.get(live.sessionId) : undefined}
          onCancelQueued={live ? (uuid) => window.kokpit?.runner.cancelQueued(live.sessionId, uuid) ?? Promise.resolve(false) : undefined}
          onLoadEarlier={() => setMaxTurns((n) => n + 100)}
          onRename={detail.data ? (title) => window.kokpit?.renameSession(id, title) ?? Promise.resolve() : undefined}
          onRestart={
            live || item?.cwd
              ? () =>
                  window.kokpit?.runner.restart(live?.sessionId ?? id, {
                    cwd,
                    model: settings?.defaultModel,
                    effort: settings?.defaultEffort,
                    mode
                  }) ?? Promise.reject(new Error('Not available'))
              : undefined
          }
          // The page offers Remote Control whenever window.kokpit exists; it means nothing on the phone itself.
          onPhone={undefined}
          onStop={() => runner.interrupt(id)}
          onRespond={(requestId, decision, answers, note) => void runner.respond(id, requestId, decision, note, answers)}
        />
        {/* Over the session page rather than instead of it, so the draft and scroll position stay. */}
        {changes && <ChangesScreen files={detail.data?.files ?? []} onClose={() => setChanges(false)} />}
      </Suspense>
    </div>
  )
}

function Note({ tone, children }: { tone?: 'error' | 'info'; children: ReactNode }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      style={{
        fontSize: 13.5,
        lineHeight: 1.45,
        padding: '9px 12px',
        borderRadius: 10,
        color: tone === 'error' ? 'var(--err)' : 'var(--tx2)',
        background: tone === 'error' ? 'var(--err-bg)' : 'var(--hover)'
      }}
    >
      {children}
    </div>
  )
}

function NewSessionSheet({ folders, onClose, onStart }: { folders: string[]; onClose: () => void; onStart: (cwd: string, prompt: string) => Promise<void> }) {
  const [cwd, setCwd] = useState(folders[0] ?? '')
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = !!cwd && !!prompt.trim() && !busy

  return (
    <div
      role="dialog"
      aria-modal
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--scrim)',
        display: 'flex',
        alignItems: 'flex-end'
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          background: 'var(--panel)',
          borderRadius: '16px 16px 0 0',
          padding: '14px 16px calc(16px + env(safe-area-inset-bottom))',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          boxShadow: 'var(--pop)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <span style={{ flex: 1, fontSize: 17, fontWeight: 600 }}>New session</span>
          <button aria-label="Close" onClick={onClose} style={roundButton}>
            <Icon name="close" size={20} />
          </button>
        </div>
        <label
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 12.5,
            color: 'var(--tx3)'
          }}
        >
          Folder
          <select
            value={cwd}
            onChange={(e) => setCwd(e.target.value)}
            style={{
              height: 42,
              borderRadius: 10,
              border: '1px solid var(--line)',
              background: 'var(--bg)',
              color: 'var(--tx)',
              fontSize: 16,
              padding: '0 10px'
            }}
          >
            {folders.map((f) => (
              <option key={f} value={f}>
                {f.split('/').slice(-2).join('/')}
              </option>
            ))}
          </select>
        </label>
        <textarea
          autoFocus
          rows={4}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="What should Claude do?"
          style={{
            resize: 'none',
            font: 'inherit',
            fontSize: 16,
            lineHeight: 1.45,
            color: 'var(--tx)',
            background: 'var(--bg)',
            border: '1px solid var(--line)',
            borderRadius: 12,
            padding: '10px 12px',
            outline: 'none'
          }}
        />
        {error && <Note tone="error">{error}</Note>}
        <button
          disabled={!ready}
          onClick={() => {
            setBusy(true)
            setError('')
            onStart(cwd, prompt.trim()).catch((err: Error) => {
              setError(err.message)
              setBusy(false)
            })
          }}
          style={{
            height: 46,
            borderRadius: 12,
            background: 'var(--pri)',
            color: 'var(--inv)',
            fontSize: 15.5,
            fontWeight: 600,
            opacity: ready ? 1 : 0.4
          }}
        >
          {busy ? 'Starting…' : 'Start session'}
        </button>
      </div>
    </div>
  )
}

export function Unpaired() {
  const [link, setLink] = useState('')
  const [error, setError] = useState(false)
  return (
    <div
      style={{
        ...screen,
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 32px',
        gap: 14,
        textAlign: 'center'
      }}
    >
      <Icon name="qr_code_scanner" size={44} color="var(--tx3)" />
      <div style={{ fontSize: 19, fontWeight: 600 }}>Pair this phone with Kokpit</div>
      <div style={{ fontSize: 14.5, lineHeight: 1.5, color: 'var(--tx2)' }}>
        On your Mac, open Kokpit, go to Settings → Phone access and scan the code with this phone&apos;s camera. From the Home Screen app, copy the link there instead and paste it
        here.
      </div>
      <form
        style={{ display: 'flex', gap: 8, width: '100%', marginTop: 6 }}
        onSubmit={(e) => {
          e.preventDefault()
          if (pairWith(link)) location.reload()
          else setError(true)
        }}
      >
        <input
          value={link}
          onChange={(e) => {
            setLink(e.target.value)
            setError(false)
          }}
          placeholder="Pairing link"
          aria-label="Pairing link"
          autoCapitalize="off"
          autoCorrect="off"
          style={{
            flex: 1,
            minWidth: 0,
            height: 42,
            borderRadius: 10,
            border: '1px solid var(--line)',
            background: 'var(--panel)',
            color: 'var(--tx)',
            fontSize: 16,
            padding: '0 12px'
          }}
        />
        <button
          disabled={!link.trim()}
          style={{
            height: 42,
            padding: '0 16px',
            borderRadius: 10,
            background: 'var(--pri)',
            color: 'var(--inv)',
            fontSize: 15,
            fontWeight: 600,
            opacity: link.trim() ? 1 : 0.4
          }}
        >
          Pair
        </button>
      </form>
      {error && <Note tone="error">That is not a Kokpit pairing link. Copy it again from Settings → Phone access.</Note>}
    </div>
  )
}
