import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import type { LibraryRepo } from '@shared/library'
import { MODE_LABELS, MODES, type RunnerEffort, type RunnerMode } from '@shared/runner'
import { libraryApi } from '@/data/libraryApi'
import { useRunner } from '@/data/useRunner'
import { useSlashCommands } from './SlashCommands'
import { useModels } from '@/data/useModels'
import { useFileMentions } from './FileMentions'
import { usePastedImages, withImageMarkers } from './PastedImages'
import type { SessionSummary } from '@shared/types'
import { Status } from './Status'
import { Icon, PrimaryButton } from './primitives'
import { fileDropProps } from '@/data/dropPaths'

const MONO = "'Geist Mono',monospace"
const OTHER = '__other__'


const EFFORTS: RunnerEffort[] = ['low', 'medium', 'high', 'xhigh', 'max']

type Focus = 'path' | 'prompt' | null

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

const JIRA_KEY = /\b[A-Z][A-Z0-9]+-\d+\b/

export function sessionsForTask(sessions: SessionSummary[], text: string): { key: string; list: SessionSummary[] } {
  const key = JIRA_KEY.exec(text)?.[0] ?? ''
  if (!key) return { key, list: [] }
  const list = sessions
    .filter((s) => s.jira === key || s.title.includes(key))
    .sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? ''))
    .slice(0, 3)
  return { key, list }
}

export function NewSessionDialog({
  jiraKey,
  sessions = [],
  onOpenExisting,
  onClose,
  onStarted,
  defaultModel = 'claude-opus-5-5',
  defaultEffort = 'high',
  defaultMode = 'default'
}: {
  jiraKey?: string
  sessions?: SessionSummary[]
  onOpenExisting?: (id: string) => void
  onClose: () => void
  onStarted: (tempId: string) => void
  defaultModel?: string
  defaultEffort?: RunnerEffort
  defaultMode?: RunnerMode
}) {
  const { start } = useRunner()
  const [repos, setRepos] = useState<LibraryRepo[]>([])
  const [repo, setRepo] = useState(OTHER)
  const [path, setPath] = useState('')
  const [prompt, setPrompt] = useState(jiraKey ? `Work on ${jiraKey}: ` : '')
  const slash = useSlashCommands(prompt, setPrompt, 'below', repo === OTHER ? undefined : repo)
  const mention = useFileMentions(prompt, setPrompt, 'below', repo === OTHER ? undefined : repo)
  const pasted = usePastedImages()
  const models = useModels()
  const [title, setTitle] = useState(jiraKey ? `${jiraKey} ` : '')
  const existing = sessionsForTask(sessions, `${title} ${jiraKey ?? ''}`)
  const [model, setModel] = useState(defaultModel)
  const [effort, setEffort] = useState<RunnerEffort>(defaultEffort)
  const [mode, setMode] = useState<RunnerMode>(defaultMode)
  const [focus, setFocus] = useState<Focus>('prompt')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const promptRef = useRef<HTMLTextAreaElement>(null)
  const pending = useRef(false)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    const el = promptRef.current
    if (el) el.setSelectionRange(el.value.length, el.value.length)
    libraryApi()
      ?.list()
      .then((l) => {
        if (!alive.current) return
        setRepos(l.repos)
        const first = l.repos[0]
        if (first) setRepo((r) => (r === OTHER ? first.root : r))
      })
      .catch((err: unknown) => alive.current && setError(errorText(err)))
    return () => {
      alive.current = false
    }
  }, [])

  const cwd = repo === OTHER ? path.trim() : repo

  const submit = () => {
    if (pending.current) return
    if (!cwd) return setError('Pick a repository or enter a folder.')
    if (!/^(\/|[A-Za-z]:[\\/])/.test(cwd)) return setError('Enter an absolute folder path.')
    pending.current = true
    setBusy(true)
    setError(null)
    start({
      cwd,
      prompt: withImageMarkers(prompt.trim(), pasted.count),
      images: pasted.count ? pasted.payload() : undefined,
      title: title.trim() || undefined,
      model,
      effort,
      mode
    })
      .then((tempId) => alive.current && onStarted(tempId))
      .catch((err: unknown) => alive.current && setError(errorText(err)))
      .finally(() => {
        pending.current = false
        if (alive.current) setBusy(false)
      })
  }

  const onKeyDown = (e: ReactKeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'Enter' && e.metaKey) {
      e.preventDefault()
      submit()
    } else if (e.key === 'Tab') {
      const nodes = [...(boxRef.current?.querySelectorAll<HTMLElement>('input,textarea,select,button') ?? [])]
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first?.focus()
      }
    }
  }

  const selected = repos.find((r) => r.root === repo)
  const modelList = models.some((m) => m.id === model) ? models : [{ id: model, label: model }, ...models]
  const willStart = !!prompt.trim() || pasted.count > 0

  return (
    <div
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className="overlay"
      style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'var(--scrim)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 110 }}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal
        aria-label="New session"
        onKeyDown={onKeyDown}
        style={{ width: 620, maxWidth: 'calc(100vw - 40px)', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 14, boxShadow: 'var(--pop)', display: 'flex', flexDirection: 'column' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px 10px 18px' }}>
          <span className="tint-tile" style={{ '--h': 255, width: 28, height: 28, borderRadius: 8, display: 'grid', placeItems: 'center', flexShrink: 0 } as CSSProperties}>
            <Icon name="add_comment" size={16} />
          </span>
          <input
            aria-label="Title"
            className="bare"
            value={title}
            maxLength={120}
            placeholder="New session"
            title="Title, optional. Leave empty and Claude names it."
            onChange={(e) => setTitle(e.target.value)}
            style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, color: 'var(--tx)', background: 'none', border: 0, outline: 'none' }}
          />
          {jiraKey && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, height: 24, padding: '0 8px', border: '1px solid var(--line)', borderRadius: 6, flexShrink: 0 }}>
              <Icon name="task_alt" size={14} color="var(--run)" />
              <span style={{ font: `500 11.5px/1 ${MONO}`, color: 'var(--tx)' }}>{jiraKey}</span>
            </span>
          )}
          <button onClick={onClose} aria-label="Close" title="Close" className="menu-item" style={{ display: 'flex', padding: 4, borderRadius: 6, cursor: 'pointer', flexShrink: 0 }}>
            <Icon name="close" size={18} color="var(--tx3)" />
          </button>
        </div>

        {onOpenExisting && existing.list.length > 0 && (
          <div role="note" style={{ display: 'flex', flexDirection: 'column', gap: 4, margin: '0 16px 10px', padding: '8px 10px 8px 12px', borderLeft: `2px solid var(--wait-tx)`, borderRadius: '2px 8px 8px 2px', background: 'var(--hover)' }}>
            <span style={{ fontSize: 12.5, color: 'var(--tx2)' }}>
              {existing.key} already has {existing.list.length === 1 ? 'a session' : `${existing.list.length} sessions`}. Continue there instead of starting over?
            </span>
            {existing.list.map((s) => (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, minHeight: 28 }}>
                <Status status={s.status} />
                <span style={{ flex: 1, minWidth: 0, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.title}</span>
                <span style={{ flexShrink: 0, fontSize: 12, color: 'var(--tx3)' }}>{s.time}</span>
                <button onClick={() => onOpenExisting(s.id)} className="menu-item" style={{ flexShrink: 0, height: 24, padding: '0 9px', borderRadius: 6, border: '1px solid var(--line)', fontSize: 12, fontWeight: 500, cursor: 'pointer' }}>
                  Open
                </button>
              </div>
            ))}
          </div>
        )}

        <div style={{ margin: '0 16px', border: `1px solid ${focus === 'prompt' ? 'var(--tx3)' : 'var(--line)'}`, borderRadius: 8, background: 'var(--bg)', transition: 'border-color .12s' }}>
          <div style={{ position: 'relative' }}>
            {pasted.tray && <div style={{ padding: '10px 12px 0' }}>{pasted.tray}</div>}
            {slash.menu}
            {mention.menu}
            <textarea
              ref={promptRef}
              autoFocus
              aria-label="Prompt"
              rows={6}
              placeholder="What should Claude do? Type / for commands, @ for files, paste a screenshot."
              value={prompt}
              onFocus={() => setFocus('prompt')}
              onBlur={() => setFocus(null)}
              onPaste={pasted.onPaste}
              {...fileDropProps((v) => {
                setError(null)
                setPrompt(v)
              })}
              onKeyDown={(e) => {
                if (!slash.onKeyDown(e)) mention.onKeyDown(e)
              }}
              onChange={(e) => {
                setError(null)
                setPrompt(e.target.value)
              }}
              style={{ display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 132, padding: '12px 14px', border: 0, borderRadius: 8, font: 'inherit', fontSize: 13.5, lineHeight: 1.55, color: 'var(--tx)', background: 'none', outline: 'none', resize: 'none', userSelect: 'text' }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, padding: '8px 10px', borderTop: '1px solid var(--line-soft)' }}>
            <ChipSelect icon="folder" label="Repository" text={selected?.name ?? 'Other folder'} title={selected?.root} value={repo} onChange={(v) => {
              setError(null)
              setRepo(v)
            }}>
              {repos.map((r) => (
                <option key={r.root} value={r.root}>
                  {r.name} — {r.root}
                </option>
              ))}
              <option value={OTHER}>Other folder…</option>
            </ChipSelect>
            <span style={{ flex: 1 }} />
            <ChipSelect icon="auto_awesome" label="Model" text={modelList.find((m) => m.id === model)?.label ?? model} value={model} onChange={setModel}>
              {modelList.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </ChipSelect>
            <ChipSelect icon="psychology" label="Effort" text={effort} value={effort} onChange={(v) => setEffort(v as RunnerEffort)}>
              {EFFORTS.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </ChipSelect>
            <ChipSelect icon="shield" label="Mode" text={MODE_LABELS[mode]} value={mode} onChange={(v) => setMode(v as RunnerMode)}>
              {MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_LABELS[m]}
                </option>
              ))}
            </ChipSelect>
          </div>
        </div>

        {repo === OTHER && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 16px 0', height: 34, padding: '0 10px', borderRadius: 8, border: `1px solid ${focus === 'path' ? 'var(--tx3)' : 'var(--line)'}` }}>
            <Icon name="folder_open" size={16} color="var(--tx3)" />
            <input
              aria-label="Folder path"
              className="bare"
              spellCheck={false}
              placeholder="/Users/you/code/project"
              value={path}
              onFocus={() => setFocus('path')}
              onBlur={() => setFocus(null)}
              onChange={(e) => {
                setError(null)
                setPath(e.target.value)
              }}
              style={{ flex: 1, minWidth: 0, font: `13px/1 ${MONO}`, background: 'none', border: 0, outline: 'none', color: 'var(--tx)' }}
            />
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 16px 16px' }}>
          <span role={error ? 'alert' : undefined} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: error ? 'var(--err)' : 'var(--tx3)' }}>
            {error && <Icon name="error" size={14} color="var(--err)" />}
            {error ?? (willStart ? 'Claude starts on this right away.' : 'Leave it empty to open the session and write your first message there.')}
          </span>
          <button onClick={onClose} className="menu-item" style={{ display: 'inline-flex', alignItems: 'center', height: 32, padding: '0 12px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, color: 'var(--tx2)' }}>
            Cancel
          </button>
          <PrimaryButton onClick={submit} style={{ borderRadius: 7, fontSize: 12.5, opacity: busy ? 0.6 : 1 }}>
            {busy ? 'Starting…' : willStart ? 'Start session' : 'Open session'}
          </PrimaryButton>
        </div>
      </div>
    </div>
  )
}

function ChipSelect({ icon, label, text, title, value, onChange, children }: { icon: string; label: string; text: string; title?: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className="menu-item" title={title ?? label} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, padding: '0 8px', borderRadius: 7, fontSize: 12.5, color: 'var(--tx2)', cursor: 'pointer', maxWidth: 220, minWidth: 0 }}>
      <Icon name={icon} size={15} color="var(--tx3)" />
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{text}</span>
      <Icon name="expand_more" size={15} color="var(--tx3)" />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%' }}>
        {children}
      </select>
    </label>
  )
}
