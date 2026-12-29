import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import type { LibraryRepo } from '@shared/library'
import { MODE_LABELS, MODES, type RunnerEffort, type RunnerMode } from '@shared/runner'
import { DAY_NAMES, describeRepeat, minSeconds, runLabel, nextRun, type Check, type Repeat, type ScheduleCheck, type ScheduleInput, type ScheduleRun, type ScheduleView } from '@shared/schedules'
import { relativeTime } from '@shared/time'
import { PageHeader } from '@/components/PageHeader'
import { Banner, Toast } from '@/components/Banner'
import { Icon, PrimaryButton, Spinner } from '@/components/primitives'
import { libraryApi } from '@/data/libraryApi'
import { useModels } from '@/data/useModels'

const MONO = "'Geist Mono',monospace"
const OTHER = '__other__'
const EFFORTS: RunnerEffort[] = ['low', 'medium', 'high', 'xhigh', 'max']
const HUES = [25, 75, 150, 200, 255, 285, 330]
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]
const COLUMNS = '34px minmax(160px, 1.4fr) minmax(80px, 120px) minmax(130px, 1fr) minmax(110px, 150px) minmax(100px, 130px) 96px'
const COMPACT = '34px minmax(140px, 1.4fr) minmax(120px, 1fr) minmax(96px, 130px) 96px'

type CheckKind = 'none' | Check['kind']
type Draft = { id?: string; name: string; prompt: string; cwd: string; path: string; repeat: Repeat; model: string; effort: string; mode: string; enabled: boolean; reuse: boolean; checkKind: CheckKind; checkText: string }

const UNITS = [
  { id: 1, label: 'seconds' },
  { id: 60, label: 'minutes' },
  { id: 3600, label: 'hours' }
]

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

const hueOf = (id: string) => HUES[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % HUES.length] ?? 255

const blank = (cwd: string): Draft => ({ name: '', prompt: '', cwd, path: '', repeat: { kind: 'days', days: [1, 2, 3, 4, 5], time: '09:00' }, model: '', effort: '', mode: '', enabled: true, reuse: true, checkKind: 'none', checkText: '' })

const toDraft = (s: ScheduleView, repos: LibraryRepo[]): Draft => {
  const known = repos.some((r) => r.root === s.cwd)
  const checkText = s.check?.kind === 'command' ? s.check.command : s.check?.kind === 'claude' ? s.check.prompt : ''
  return { id: s.id, name: s.name, prompt: s.prompt, cwd: known ? s.cwd : OTHER, path: known ? '' : s.cwd, repeat: s.repeat, model: s.model ?? '', effort: s.effort ?? '', mode: s.mode ?? '', enabled: s.enabled, reuse: s.reuse, checkKind: s.check?.kind ?? 'none', checkText }
}

export function toInput(d: Draft): ScheduleInput {
  return {
    ...(d.id ? { id: d.id } : {}),
    name: d.name,
    prompt: d.prompt,
    cwd: d.cwd === OTHER ? d.path.trim() : d.cwd,
    repeat: d.repeat,
    enabled: d.enabled,
    reuse: d.reuse,
    ...(d.checkKind === 'command' ? { check: { kind: 'command', command: d.checkText } } : d.checkKind === 'claude' ? { check: { kind: 'claude', prompt: d.checkText } } : {}),
    ...(d.model ? { model: d.model } : {}),
    ...(d.effort ? { effort: d.effort as RunnerEffort } : {}),
    ...(d.mode ? { mode: d.mode as RunnerMode } : {})
  }
}

const localInput = (iso: string) => {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function whenLabel(iso: string | null, nowMs: number): string {
  if (!iso) return ''
  const d = new Date(iso)
  const now = new Date(nowMs)
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000)
  if (days === 0) return `Today ${time}`
  if (days === 1) return `Tomorrow ${time}`
  if (days > 1 && days < 7) return `${DAY_NAMES[d.getDay()]?.slice(0, 3)} ${time}`
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`
}

function Tile({ id, dim, size = 28 }: { id: string; dim?: boolean; size?: number }) {
  return (
    <span className="tint-tile" style={{ '--h': hueOf(id), width: size, height: size, borderRadius: 8, display: 'grid', placeItems: 'center', flexShrink: 0, opacity: dim ? 0.55 : 1 } as CSSProperties}>
      <Icon name="schedule" size={Math.round(size * 0.6)} />
    </span>
  )
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={on ? 'On' : 'Paused'}
      onClick={(e) => {
        e.stopPropagation()
        onChange(!on)
      }}
      style={{ position: 'relative', width: 30, height: 18, borderRadius: 9, flexShrink: 0, cursor: 'pointer', background: on ? 'var(--ok)' : 'var(--hover)', border: on ? '1px solid transparent' : '1px solid var(--line)', transition: 'background .12s' }}
    >
      <span style={{ position: 'absolute', top: 2, left: on ? 14 : 2, width: 12, height: 12, borderRadius: '50%', background: on ? 'var(--panel)' : 'var(--tx3)', transition: 'left .12s' }} />
    </button>
  )
}

function LastRun({ run, running, check, checks, nowMs }: { run?: ScheduleRun; running: boolean; check?: ScheduleCheck; checks: boolean; nowMs: number }) {
  if (running)
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--run)' }}>
        <Spinner size={11} /> {checks ? 'Checking' : 'Starting'}
      </span>
    )
  if (checks) {
    if (!check) return <span style={{ fontSize: 12.5, color: 'var(--tx3)' }}>Not checked yet</span>
    const label = check.error ? `Check failed · ${relativeTime(check.at, nowMs)}` : `${check.fresh ? `${check.fresh} new` : 'Nothing new'} · ${relativeTime(check.at, nowMs)}`
    return (
      <span title={check.error} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, minWidth: 0, color: check.error ? 'var(--err)' : 'var(--tx2)' }}>
        <span style={{ width: 7, height: 7, borderRadius: '50%', flexShrink: 0, background: check.error ? 'var(--err)' : check.fresh ? 'var(--run)' : 'var(--ok)' }} />
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
      </span>
    )
  }
  if (!run) return <span style={{ fontSize: 12.5, color: 'var(--tx3)' }}>Never ran</span>
  return (
    <span title={run.error} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, minWidth: 0, color: run.error ? 'var(--err)' : 'var(--tx2)' }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', flexShrink: 0, background: run.error ? 'var(--err)' : 'var(--ok)' }} />
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{run.error ? `Failed · ${relativeTime(run.at, nowMs)}` : relativeTime(run.at, nowMs)}</span>
    </span>
  )
}

let lastPicked: string | undefined

function RunList({ runs, unread, nowMs, onOpen }: { runs: ScheduleRun[]; unread?: ReadonlySet<string>; nowMs: number; onOpen: (id: string) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {runs.map((r) => {
        const fresh = !!r.sessionId && !!unread?.has(r.sessionId)
        const label = runLabel(r)
        return (
          <div key={`${r.at}-${r.item ?? ''}`} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 32, borderBottom: '1px solid var(--line-soft)', fontSize: 12.5 }}>
            <span title={fresh ? 'New result' : undefined} style={{ width: 7, height: 7, borderRadius: '50%', flexShrink: 0, background: r.error ? 'var(--err)' : fresh ? 'var(--run)' : 'var(--ok)' }} />
            {label ? (
              <span title={(r.items ?? [r.item]).join('\n')} style={{ flex: 1, minWidth: 0, fontWeight: fresh ? 600 : 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {label}
              </span>
            ) : (
              <span style={{ flexShrink: 0 }}>{whenLabel(r.at, nowMs)}</span>
            )}
            <span style={{ flex: label ? '0 0 auto' : 1, minWidth: 0, color: r.error ? 'var(--err)' : 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.error}>
              {r.error ?? (label ? relativeTime(r.at, nowMs) : r.manual ? 'started by hand' : '')}
            </span>
            {r.sessionId && (
              <button onClick={() => r.sessionId && onOpen(r.sessionId)} className="menu-item" style={{ padding: '2px 8px', borderRadius: 6, fontSize: 12, color: 'var(--tx2)', cursor: 'pointer' }}>
                Open
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontSize: 12.5, fontWeight: 500 }}>{label}</span>
      {children}
      {hint && <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{hint}</span>}
    </div>
  )
}

const INPUT: CSSProperties = { height: 34, padding: '0 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'none', color: 'var(--tx)', font: 'inherit', fontSize: 13, outline: 'none', minWidth: 0 }

function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div style={{ display: 'flex', gap: 2, padding: 2, background: 'var(--hover)', borderRadius: 8 }}>
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          style={{ flex: 1, height: 26, borderRadius: 6, fontSize: 12.5, cursor: 'pointer', ...(o.id === value ? { background: 'var(--panel)', boxShadow: '0 0 0 1px var(--line)', fontWeight: 500, color: 'var(--tx)' } : { color: 'var(--tx2)' }) }}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function IntervalEditor({ seconds, min, onChange }: { seconds: number; min: number; onChange: (seconds: number) => void }) {
  const unit = [...UNITS].reverse().find((u) => seconds % u.id === 0)?.id ?? 1
  const [text, setText] = useState(String(seconds / unit))
  useEffect(() => setText(String(seconds / unit)), [seconds, unit])
  const commit = (value: string, u: number) => {
    const n = Number(value)
    if (Number.isInteger(n) && n > 0) onChange(n * u)
  }
  return (
    <Field label="Every" hint={seconds < min ? `Without a check the shortest interval is ${min / 60} minutes. A command check can run every 30 seconds, a Claude check every minute.` : undefined}>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          aria-label="Interval"
          inputMode="numeric"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            commit(e.target.value, unit)
          }}
          style={{ ...INPUT, width: 80 }}
        />
        <select aria-label="Interval unit" value={unit} onChange={(e) => commit(text, Number(e.target.value))} style={{ ...INPUT, width: 120 }}>
          {UNITS.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
      </div>
    </Field>
  )
}

function RepeatEditor({ repeat, min, onChange }: { repeat: Repeat; min: number; onChange: (r: Repeat) => void }) {
  const toKind = (kind: Repeat['kind']) => {
    if (kind === repeat.kind) return
    if (kind === 'days') onChange({ kind, days: [1, 2, 3, 4, 5], time: '09:00' })
    else if (kind === 'every') onChange({ kind, seconds: Math.max(min, 300) })
    else if (kind === 'hours') onChange({ kind, every: 2, from: '09:00', to: '18:00' })
    else {
      const at = new Date(Date.now() + 3_600_000)
      at.setMinutes(0, 0, 0)
      onChange({ kind, at: at.toISOString() })
    }
  }
  return (
    <>
      <Field label="Repeat">
        <Seg
          value={repeat.kind}
          onChange={toKind}
          options={[
            { id: 'days', label: 'On days' },
            { id: 'hours', label: 'Hours' },
            { id: 'every', label: 'Interval' },
            { id: 'once', label: 'Once' }
          ]}
        />
      </Field>
      {repeat.kind === 'days' && (
        <>
          <div role="group" aria-label="Days" style={{ display: 'flex', gap: 6 }}>
            {DAY_ORDER.map((d) => {
              const on = repeat.days.includes(d)
              return (
                <button
                  key={d}
                  aria-pressed={on}
                  title={DAY_NAMES[d]}
                  onClick={() => onChange({ ...repeat, days: on ? repeat.days.filter((x) => x !== d) : [...repeat.days, d] })}
                  style={{ flex: 1, height: 30, borderRadius: 7, fontSize: 12, cursor: 'pointer', border: `1px solid ${on ? 'color-mix(in oklab, var(--run) 50%, transparent)' : 'var(--line)'}`, background: on ? 'var(--sel)' : 'none', color: on ? 'var(--tx)' : 'var(--tx3)', fontWeight: on ? 500 : 400 }}
                >
                  {DAY_NAMES[d]?.slice(0, 2)}
                </button>
              )
            })}
          </div>
          <Field label="Time">
            <input aria-label="Time" type="time" value={repeat.time} onChange={(e) => onChange({ ...repeat, time: e.target.value })} style={{ ...INPUT, width: 130 }} />
          </Field>
        </>
      )}
      {repeat.kind === 'hours' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <Field label="Every">
            <select aria-label="Every" value={repeat.every} onChange={(e) => onChange({ ...repeat, every: Number(e.target.value) })} style={{ ...INPUT, width: 110 }}>
              {[1, 2, 3, 4, 6, 8, 12].map((h) => (
                <option key={h} value={h}>
                  {h === 1 ? '1 hour' : `${h} hours`}
                </option>
              ))}
            </select>
          </Field>
          <Field label="From">
            <input aria-label="From" type="time" value={repeat.from} onChange={(e) => onChange({ ...repeat, from: e.target.value })} style={{ ...INPUT, width: 110 }} />
          </Field>
          <Field label="To">
            <input aria-label="To" type="time" value={repeat.to} onChange={(e) => onChange({ ...repeat, to: e.target.value })} style={{ ...INPUT, width: 110 }} />
          </Field>
        </div>
      )}
      {repeat.kind === 'every' && <IntervalEditor seconds={repeat.seconds} min={min} onChange={(seconds) => onChange({ kind: 'every', seconds })} />}
      {repeat.kind === 'once' && (
        <Field label="Date and time">
          <input
            aria-label="Date and time"
            type="datetime-local"
            value={localInput(repeat.at)}
            onChange={(e) => {
              const at = new Date(e.target.value)
              if (Number.isFinite(at.getTime())) onChange({ kind: 'once', at: at.toISOString() })
            }}
            style={{ ...INPUT, width: 220 }}
          />
        </Field>
      )}
    </>
  )
}

export function SchedulesPage({ onOpenSession, unread }: { onOpenSession: (id: string) => void; unread?: ReadonlySet<string> }) {
  const api = window.kokpit
  const models = useModels()
  const [list, setList] = useState<ScheduleView[] | null>(null)
  const [repos, setRepos] = useState<LibraryRepo[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState<'save' | 'run' | 'delete' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const load = useCallback(() => {
    if (!api?.schedules) return
    api.schedules
      .list()
      .then(setList)
      .catch((err: unknown) => setError(errorText(err)))
  }, [api])

  useEffect(() => {
    load()
    libraryApi()
      ?.list()
      .then((l) => setRepos(l.repos))
      .catch(() => undefined)
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000)
    const off = api?.schedules?.onChanged(load)
    return () => {
      window.clearInterval(t)
      off?.()
    }
  }, [api, load])

  const current = draft?.id ? list?.find((s) => s.id === draft.id) : undefined
  const [restored, setRestored] = useState(false)
  useEffect(() => {
    if (restored || !list) return
    setRestored(true)
    const s = lastPicked ? list.find((x) => x.id === lastPicked) : undefined
    if (s) setDraft(toDraft(s, repos))
  }, [restored, list, repos])
  const preview = useMemo(() => (draft && draft.enabled ? nextRun(draft.repeat, new Date(nowMs)) : null), [draft, nowMs])

  const pick = (s: ScheduleView) => {
    lastPicked = s.id
    setDraft(toDraft(s, repos))
    setError(null)
    setConfirmDelete(false)
  }
  const close = () => {
    lastPicked = undefined
    setDraft(null)
  }
  const startNew = () => {
    lastPicked = undefined
    setDraft(blank(repos[0]?.root ?? OTHER))
    setError(null)
    setConfirmDelete(false)
  }
  const patch = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p } : d))

  const act = (kind: 'save' | 'run' | 'delete', job: () => Promise<ScheduleView[]>, after?: (l: ScheduleView[]) => void) => {
    if (busy) return
    setBusy(kind)
    setError(null)
    job()
      .then((l) => {
        setList(l)
        after?.(l)
      })
      .catch((err: unknown) => setError(errorText(err)))
      .finally(() => setBusy(null))
  }

  const save = () => {
    if (!draft || !api?.schedules) return
    const isNew = !draft.id
    act('save', () => api.schedules.save(toInput(draft)), (l) => {
      const saved = l.find((s) => s.id === draft.id)
      if (isNew) setDraft(null)
      else if (saved) setDraft(toDraft(saved, repos))
      setNotice(isNew ? 'Schedule created' : 'Schedule saved')
    })
  }

  const count = list?.length ?? 0
  const active = list?.filter((s) => s.enabled).length ?? 0

  return (
    <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--panel)', overflow: 'hidden' }}>
      <PageHeader title="Schedules" meta={count ? `${active} active · ${count} total` : undefined}>
        <PrimaryButton onClick={startNew} style={{ borderRadius: 7, fontSize: 12.5 }}>
          <Icon name="add" size={16} color="var(--inv)" />
          New schedule
        </PrimaryButton>
      </PageHeader>
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '12px 20px 4px' }}>
            <Banner tone="warn">Schedules run while Kokpit is open and your Mac is awake. A run that was missed starts once when Kokpit opens again.</Banner>
          </div>
          {list === null && !error && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '20px', fontSize: 12.5, color: 'var(--tx3)' }}>
              <Spinner size={11} /> Loading…
            </div>
          )}
          {list && count === 0 && <div style={{ padding: '28px 20px', fontSize: 13, color: 'var(--tx3)' }}>No schedules yet. A schedule opens a new session in a repo at the times you pick and sends Claude your message.</div>}
          {count > 0 && (
            <div role="row" style={{ display: 'grid', gridTemplateColumns: draft ? COMPACT : COLUMNS, alignItems: 'center', gap: 12, height: 34, padding: '0 20px', marginTop: 8, fontSize: 11.5, color: 'var(--tx3)', borderBottom: '1px solid var(--line-soft)' }}>
              <span />
              <span>Schedule</span>
              {!draft && <span>Repo</span>}
              <span>When</span>
              {!draft && <span>Last run</span>}
              <span>Next run</span>
              <span />
            </div>
          )}
          {list?.map((s) => {
            const on = draft?.id === s.id
            const repo = repos.find((r) => r.root === s.cwd)?.name ?? s.cwd.split('/').pop() ?? s.cwd
            const fresh = s.runs.some((r) => r.sessionId && unread?.has(r.sessionId))
            const many = !s.reuse && new Set(s.runs.flatMap((r) => (r.sessionId ? [r.sessionId] : []))).size > 1
            return (
              <div
                key={s.id}
                role="button"
                tabIndex={0}
                onClick={() => pick(s)}
                onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && pick(s)}
                className="hover-row step-row"
                style={{ display: 'grid', gridTemplateColumns: draft ? COMPACT : COLUMNS, alignItems: 'center', gap: 12, height: 58, padding: '0 20px', borderBottom: '1px solid var(--line-soft)', cursor: 'pointer', background: on ? 'var(--sel)' : undefined }}
              >
                <Tile id={s.id} dim={!s.enabled} />
                <div style={{ minWidth: 0, opacity: s.enabled ? 1 : 0.55 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: fresh ? 600 : 500, minWidth: 0 }}>
                    {fresh && <span title="New result" aria-label="New result" style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--run)', flexShrink: 0 }} />}
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.prompt}</div>
                </div>
                {!draft && (
                  <span title={s.cwd} style={{ font: `12px ${MONO}`, color: 'var(--tx2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {repo}
                  </span>
                )}
                <span style={{ fontSize: 12.5, color: 'var(--tx2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{describeRepeat(s.repeat)}</span>
                {!draft && <LastRun run={s.runs[0]} running={s.running} check={s.lastCheck} checks={!!s.check} nowMs={nowMs} />}
                <span style={{ fontSize: 12.5, color: s.enabled ? 'var(--tx2)' : 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.enabled ? whenLabel(s.nextAt, nowMs) || 'No more runs' : 'Paused'}</span>
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                  {s.runs.find((r) => r.sessionId) && (
                    <button
                      aria-label={many ? `Show the sessions of ${s.name}` : `Open the session of ${s.name}`}
                      title={many ? 'Show its sessions' : 'Open the session'}
                      className={fresh ? 'menu-item' : 'row-actions menu-item'}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (many) return pick(s)
                        const id = s.runs.find((r) => r.sessionId)?.sessionId
                        if (id) onOpenSession(id)
                      }}
                      style={{ display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 6, cursor: 'pointer' }}
                    >
                      <Icon name="open_in_new" size={16} color="var(--tx2)" />
                    </button>
                  )}
                  <Switch on={s.enabled} label={`${s.name} on`} onChange={(v) => api?.schedules && act('save', () => api.schedules.setEnabled(s.id, v), () => on && patch({ enabled: v }))} />
                  <button
                    aria-label={`Run ${s.name} now`}
                    title="Run now"
                    className="row-actions menu-item"
                    disabled={s.running}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (api?.schedules) act('run', () => api.schedules.runNow(s.id), () => setNotice(`Started ${s.name}`))
                    }}
                    style={{ display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 6, cursor: 'pointer' }}
                  >
                    <Icon name="play_arrow" size={18} color="var(--tx2)" />
                  </button>
                </span>
              </div>
            )
          })}
          {error && !draft && (
            <div style={{ padding: '12px 20px' }}>
              <Banner tone="error" onDismiss={() => setError(null)}>
                {error}
              </Banner>
            </div>
          )}
          {notice && !draft && (
            <div style={{ position: 'sticky', bottom: 0, marginTop: 'auto' }}>
              <Toast text={notice} onDone={() => setNotice(null)} />
            </div>
          )}
        </div>

        {draft && (
          <aside aria-label={draft.id ? 'Edit schedule' : 'New schedule'} style={{ width: 400, flexShrink: 0, borderLeft: '1px solid var(--line)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px 12px 18px' }}>
              <Tile id={draft.id ?? 'new'} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{draft.name.trim() || (draft.id ? 'Untitled' : 'New schedule')}</div>
                <div style={{ fontSize: 12, color: 'var(--tx3)' }}>{draft.reuse ? 'Runs in one session' : draft.checkKind !== 'none' ? 'Opens a session for each new item' : 'Opens a new session on each run'}</div>
              </div>
              <Switch on={draft.enabled} label="Schedule on" onChange={(v) => patch({ enabled: v })} />
              <button onClick={close} aria-label="Close" className="menu-item" style={{ display: 'flex', padding: 4, borderRadius: 6, cursor: 'pointer' }}>
                <Icon name="close" size={18} color="var(--tx3)" />
              </button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 18px 18px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              {error && (
                <Banner tone="error" onDismiss={() => setError(null)}>
                  {error}
                </Banner>
              )}
              {current && !current.reuse && current.runs.length > 0 && (
                <Field label={`Sessions it opened · ${current.runs.length}`}>
                  <RunList runs={current.runs} unread={unread} nowMs={nowMs} onOpen={onOpenSession} />
                </Field>
              )}
              <Field label="Name">
                <input aria-label="Name" value={draft.name} maxLength={80} placeholder="Morning Sentry check" onChange={(e) => patch({ name: e.target.value })} style={INPUT} />
              </Field>
              <Field label="Repository">
                <select aria-label="Repository" value={draft.cwd} onChange={(e) => patch({ cwd: e.target.value })} style={INPUT}>
                  {repos.map((r) => (
                    <option key={r.root} value={r.root}>
                      {r.name} — {r.root}
                    </option>
                  ))}
                  <option value={OTHER}>Other folder…</option>
                </select>
                {draft.cwd === OTHER && <input aria-label="Folder path" spellCheck={false} value={draft.path} placeholder="/Users/you/code/project" onChange={(e) => patch({ path: e.target.value })} style={{ ...INPUT, font: `12.5px ${MONO}` }} />}
              </Field>
              <Field
                label="Look for new items first"
                hint={
                  draft.checkKind === 'command'
                    ? 'Runs in the repository. Each line it prints is one item, and the first word of the line is its id. Nothing opens when there is nothing new.'
                    : draft.checkKind === 'claude'
                      ? 'A quick Claude (Haiku) looks with your MCP servers and can only read. It lists what it finds, one item per line. Nothing opens when there is nothing new.'
                      : 'Without this, every run opens a session.'
                }
              >
                <Seg
                  value={draft.checkKind}
                  onChange={(checkKind) => patch({ checkKind })}
                  options={[
                    { id: 'none', label: 'Off' },
                    { id: 'command', label: 'With a command' },
                    { id: 'claude', label: 'With Claude' }
                  ]}
                />
                {draft.checkKind !== 'none' && (
                  <textarea
                    aria-label={draft.checkKind === 'command' ? 'Check command' : 'What to look for'}
                    spellCheck={draft.checkKind === 'claude'}
                    value={draft.checkText}
                    placeholder={draft.checkKind === 'command' ? "gh search prs --review-requested=@me --state=open --json url -q '.[].url'" : 'List the alerts firing right now in production, one per line with its id.'}
                    onChange={(e) => patch({ checkText: e.target.value })}
                    style={{ minHeight: 64, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--tx)', font: draft.checkKind === 'command' ? `12.5px ${MONO}` : 'inherit', fontSize: draft.checkKind === 'command' ? 12.5 : 13, lineHeight: 1.5, resize: 'vertical', outline: 'none' }}
                  />
                )}
              </Field>
              <Field label={draft.checkKind === 'none' ? 'Message to Claude' : 'Then, with the new items'} hint={draft.checkKind === 'none' ? undefined : 'Claude gets this message with the new items listed at the end.'}>
                <textarea
                  aria-label="Message to Claude"
                  value={draft.prompt}
                  placeholder={draft.checkKind === 'none' ? 'Check new Sentry errors since yesterday and summarize the top 3. Do not change any code.' : 'Review this pull request with my review skill and show me the draft. Do not post anything.'}
                  onChange={(e) => patch({ prompt: e.target.value })}
                  style={{ minHeight: 120, padding: '10px 12px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--tx)', font: 'inherit', fontSize: 13, lineHeight: 1.55, resize: 'vertical', outline: 'none' }}
                />
              </Field>
              <RepeatEditor repeat={draft.repeat} min={minSeconds(draft.checkKind === 'none' ? undefined : ({ kind: draft.checkKind } as Check))} onChange={(repeat) => patch({ repeat })} />
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 500 }}>Continue in the same session</span>
                  <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{draft.checkKind !== 'none' ? (draft.reuse ? 'New items go to one session as one message, so everything stays in one place.' : 'Every new item opens its own session.') : draft.reuse ? 'Every run goes to the session the first run opened, so the results pile up in one place.' : 'Every run opens a fresh session.'}</span>
                </div>
                <Switch on={draft.reuse} label="Continue in the same session" onChange={(v) => patch({ reuse: v })} />
              </div>
              {current?.check && current.lastCheck && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: current.lastCheck.error ? 'var(--err)' : 'var(--tx2)' }}>
                  <Icon name={current.lastCheck.error ? 'error' : 'manage_search'} size={16} color={current.lastCheck.error ? 'var(--err)' : 'var(--tx3)'} />
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {current.lastCheck.error ? `Last check failed: ${current.lastCheck.error}` : `Last check ${relativeTime(current.lastCheck.at, nowMs)} found ${current.lastCheck.found}, ${current.lastCheck.fresh} new`}
                  </span>
                </div>
              )}
              <Field label="Model, effort and mode" hint="Empty uses your defaults for new sessions. Ask stops for approvals, so you get a notification when a run needs you.">
                <div style={{ display: 'flex', gap: 6 }}>
                  <select aria-label="Model" value={draft.model} onChange={(e) => patch({ model: e.target.value })} style={{ ...INPUT, flex: 1.4 }}>
                    <option value="">Default model</option>
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <select aria-label="Effort" value={draft.effort} onChange={(e) => patch({ effort: e.target.value })} style={{ ...INPUT, flex: 1 }}>
                    <option value="">Default</option>
                    {EFFORTS.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                  <select aria-label="Mode" value={draft.mode} onChange={(e) => patch({ mode: e.target.value })} style={{ ...INPUT, flex: 1 }}>
                    <option value="">Default</option>
                    {MODES.map((m) => (
                      <option key={m} value={m}>
                        {MODE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
              </Field>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 8, background: 'var(--hover)', fontSize: 12.5, color: 'var(--tx2)' }}>
                <Icon name="event_upcoming" size={16} color="var(--run)" />
                {!draft.enabled ? 'Paused, it will not run' : preview ? `Next run ${whenLabel(preview.toISOString(), nowMs).replace(/^T/, 't')}` : 'No run left for this time'}
              </div>
              {current?.reuse && current.runs.length > 0 && (
                <Field label="Recent runs">
                  <RunList runs={current.runs.slice(0, 8)} unread={unread} nowMs={nowMs} onOpen={onOpenSession} />
                </Field>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderTop: '1px solid var(--line)' }}>
              {current && (
                <button
                  onClick={() => api?.schedules && act('run', () => api.schedules.runNow(current.id), () => setNotice(`Started ${current.name}`))}
                  disabled={!!busy || current.running}
                  className="menu-item"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 30, padding: '0 10px', borderRadius: 7, border: '1px solid var(--line)', fontSize: 12.5, fontWeight: 500, cursor: 'pointer', opacity: busy || current.running ? 0.6 : 1 }}
                >
                  {busy === 'run' || current.running ? <Spinner size={11} /> : <Icon name="play_arrow" size={16} color="var(--tx2)" />}
                  Run now
                </button>
              )}
              <span style={{ flex: 1 }} />
              {current && (
                <button
                  onClick={() => {
                    if (!confirmDelete) return setConfirmDelete(true)
                    if (api?.schedules) act('delete', () => api.schedules.remove(current.id), close)
                  }}
                  onBlur={() => setConfirmDelete(false)}
                  className="menu-item"
                  style={{ height: 30, padding: '0 10px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, color: 'var(--err)', cursor: 'pointer' }}
                >
                  {confirmDelete ? (current.runs.some((r) => r.sessionId) ? 'Delete with its sessions?' : 'Click again to delete') : 'Delete'}
                </button>
              )}
              <PrimaryButton onClick={save} style={{ borderRadius: 7, fontSize: 12.5, opacity: busy === 'save' ? 0.6 : 1 }}>
                {busy === 'save' ? 'Saving…' : draft.id ? 'Save' : 'Create'}
              </PrimaryButton>
            </div>
            {notice && <Toast text={notice} onDone={() => setNotice(null)} />}
          </aside>
        )}
      </div>
    </main>
  )
}
