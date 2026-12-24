import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { DesktopServer, McpAddInput, McpServerInfo, McpStatus } from '@shared/mcp'
import { Icon, PrimaryButton } from '@/components/primitives'
import { TerminalModal } from '@/components/TerminalModal'
import { Drawer } from '@/components/Drawer'
import { filterCounts, filterServers, type McpFilter } from '@/data/mcpFilters'

const MONO = "'Geist Mono',monospace"

const STATUS: Record<McpStatus, { label: string; color: string; bg: string; icon: string }> = {
  connected: { label: 'Connected', color: 'var(--ok)', bg: 'var(--ok-bg)', icon: 'check_circle' },
  'needs-auth': { label: 'Needs login', color: 'var(--wait-tx)', bg: 'var(--wait-bg)', icon: 'key' },
  failed: { label: 'Failed', color: 'var(--err)', bg: 'var(--err-bg)', icon: 'error' },
  pending: { label: 'Connecting', color: 'var(--run)', bg: 'var(--run-bg)', icon: 'progress_activity' },
  disabled: { label: 'Disabled', color: 'var(--tx3)', bg: 'var(--hover)', icon: 'block' }
}

const SOURCE_LABEL: Record<string, string> = {
  user: 'User',
  local: 'Local',
  project: 'Project',
  claudeai: 'claude.ai',
  plugin: 'Plugin',
  managed: 'Managed',
  enterprise: 'Managed',
  dynamic: 'Plugin'
}

function Chip({ status }: { status: McpStatus }) {
  const s = STATUS[status]
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        height: 22,
        padding: '0 9px 0 7px',
        borderRadius: 11,
        background: s.bg,
        color: s.color,
        fontSize: 12,
        fontWeight: 500,
        whiteSpace: 'nowrap'
      }}
    >
      <Icon name={s.icon} size={14} color={s.color} />
      {s.label}
    </span>
  )
}

export function Action({ children, onClick, danger, busy, disabled, title }: { children: ReactNode; onClick: () => void; danger?: boolean; busy?: boolean; disabled?: boolean; title?: string }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      disabled={busy || disabled}
      title={title}
      style={{
        height: 28,
        padding: '0 10px',
        borderRadius: 7,
        border: '1px solid var(--line)',
        fontSize: 12.5,
        fontWeight: 500,
        whiteSpace: 'nowrap',
        color: danger ? 'var(--err)' : 'var(--tx)',
        opacity: busy || disabled ? 0.5 : 1,
        cursor: busy || disabled ? 'default' : 'pointer'
      }}
    >
      {children}
    </button>
  )
}

export function Confirm({ title, body, action, onCancel, onConfirm, tone = 'danger' }: { title: string; body: ReactNode; action: string; onCancel: () => void; onConfirm: () => void; tone?: 'danger' | 'primary' }) {
  return (
    <div
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
      className="overlay"
      style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 140, zIndex: 50 }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
        style={{ width: 460, background: 'var(--panel)', borderRadius: 12, boxShadow: 'var(--pop)', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div style={{ fontSize: 15, fontWeight: 600 }}>{title}</div>
        <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--tx2)' }}>{body}</div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <button autoFocus onClick={onCancel} style={{ height: 32, padding: '0 12px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, color: 'var(--tx2)' }}>
            Cancel
          </button>
          <button onClick={onConfirm} style={{ height: 32, padding: '0 14px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, background: tone === 'danger' ? 'var(--err)' : 'var(--tx)', color: tone === 'danger' ? '#fff' : 'var(--panel)' }}>
            {action}
          </button>
        </div>
      </div>
    </div>
  )
}

export type Pair = { key: string; value: string }

export function pairsToRecord(pairs: Pair[]): Record<string, string> | undefined {
  const rows = pairs.filter((p) => p.key.trim())
  return rows.length ? Object.fromEntries(rows.map((p) => [p.key.trim(), p.value])) : undefined
}

function PairsEditor({ label, keyPlaceholder, pairs, onChange, secret }: { label: string; keyPlaceholder: string; pairs: Pair[]; onChange: (p: Pair[]) => void; secret?: boolean }) {
  const cell = { height: 30, padding: '0 8px', border: '1px solid var(--line)', borderRadius: 6, background: 'var(--panel)', color: 'var(--tx)', font: `12.5px ${MONO}`, minWidth: 0 } as const
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <span style={{ fontSize: 12.5, fontWeight: 500 }}>{label}</span>
        <span style={{ flex: 1 }} />
        <button onClick={() => onChange([...pairs, { key: '', value: '' }])} style={{ fontSize: 12.5, color: 'var(--tx2)' }}>
          + Add
        </button>
      </div>
      {pairs.map((p, i) => (
        <div key={i} style={{ display: 'flex', gap: 6 }}>
          <input aria-label={`${label} name`} value={p.key} placeholder={keyPlaceholder} onChange={(e) => onChange(pairs.map((x, n) => (n === i ? { ...x, key: e.target.value } : x)))} style={{ ...cell, width: 150 }} />
          <input
            aria-label={`${label} value`}
            type={secret ? 'password' : 'text'}
            autoComplete="off"
            value={p.value}
            placeholder="value"
            onChange={(e) => onChange(pairs.map((x, n) => (n === i ? { ...x, value: e.target.value } : x)))}
            style={{ ...cell, flex: 1 }}
          />
          <button aria-label="Remove row" onClick={() => onChange(pairs.filter((_, n) => n !== i))} style={{ display: 'flex', alignItems: 'center' }}>
            <Icon name="close" size={16} color="var(--tx3)" />
          </button>
        </div>
      ))}
    </div>
  )
}

function ImportDialog({ onCancel, onDone }: { onCancel: () => void; onDone: (text: string) => void }) {
  const api = window.kokpit
  const [list, setList] = useState<DesktopServer[] | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api?.mcp
      .desktopServers()
      .then((l) => {
        setList(l)
        setPicked(new Set(l.map((s) => s.name)))
      })
      .catch((err: Error) => setError(err.message))
  }, [api])
  const submit = () => {
    if (busy || !picked.size) return
    setBusy(true)
    setError('')
    api!.mcp
      .importDesktop([...picked])
      .then(onDone)
      .catch((err: Error) => setError(err.message))
      .finally(() => setBusy(false))
  }
  return (
    <div role="presentation" className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onCancel()} style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 110, zIndex: 50 }}>
      <div role="dialog" aria-modal="true" onKeyDown={(e) => e.key === 'Escape' && onCancel()} style={{ width: 520, background: 'var(--panel)', borderRadius: 12, boxShadow: 'var(--pop)', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 15, fontWeight: 600 }}>Import from Claude Desktop</div>
        <div style={{ fontSize: 12.5, color: 'var(--tx3)', lineHeight: 1.5 }}>Copies the servers you set up in Claude Desktop to your user config. Their variable values are copied as they are and not shown here.</div>
        {!list && !error && <div style={{ fontSize: 12.5, color: 'var(--tx3)' }}>Reading the Claude Desktop config…</div>}
        {list && list.length === 0 && <div style={{ fontSize: 12.5, color: 'var(--tx2)' }}>No command-based MCP servers found in Claude Desktop.</div>}
        {list?.map((s) => (
          <label key={s.name} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13 }}>
            <input
              type="checkbox"
              checked={picked.has(s.name)}
              onChange={(e) =>
                setPicked((prev) => {
                  const next = new Set(prev)
                  if (e.target.checked) next.add(s.name)
                  else next.delete(s.name)
                  return next
                })
              }
              style={{ marginTop: 3 }}
            />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span style={{ fontWeight: 500 }}>{s.name}</span>
              <span style={{ font: `11.5px ${MONO}`, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.target}</span>
              {s.envKeys.length > 0 && <span style={{ fontSize: 11.5, color: 'var(--tx3)' }}>Variables: {s.envKeys.join(', ')}</span>}
            </span>
          </label>
        ))}
        {error && <div className="selectable" style={{ fontSize: 12.5, color: 'var(--err)' }}>{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button onClick={onCancel} style={{ height: 32, padding: '0 12px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, color: 'var(--tx2)' }}>
            Cancel
          </button>
          <PrimaryButton onClick={submit} style={{ borderRadius: 7, fontSize: 12.5 }}>
            {busy ? 'Importing…' : `Import ${picked.size || ''}`.trim()}
          </PrimaryButton>
        </div>
      </div>
    </div>
  )
}

function AddDialog({ onCancel, onAdd }: { onCancel: () => void; onAdd: (input: McpAddInput) => Promise<void> }) {
  const [input, setInput] = useState<McpAddInput>({ name: '', transport: 'http', target: '', scope: 'user' })
  const [mode, setMode] = useState<'form' | 'json'>('form')
  const [json, setJson] = useState('')
  const [env, setEnv] = useState<Pair[]>([])
  const [headers, setHeaders] = useState<Pair[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const field = { height: 34, padding: '0 10px', border: '1px solid var(--line)', borderRadius: 7, background: 'var(--panel)', color: 'var(--tx)', font: `13px ${MONO}` } as const
  const submit = () => {
    if (busy) return
    setBusy(true)
    setError(null)
    onAdd(mode === 'json' ? { ...input, json } : { ...input, env: input.transport === 'stdio' ? pairsToRecord(env) : undefined, headers: input.transport === 'stdio' ? undefined : pairsToRecord(headers) })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false))
  }
  return (
    <div
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
      className="overlay"
      style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 110, zIndex: 50 }}
    >
      <div
        role="dialog"
        aria-modal="true"
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel()
          if (e.key === 'Enter' && e.metaKey) submit()
        }}
        style={{ width: 520, background: 'var(--panel)', borderRadius: 12, boxShadow: 'var(--pop)', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>Add MCP server</span>
          <span style={{ flex: 1 }} />
          <span role="tablist" style={{ display: 'inline-flex', gap: 2, padding: 2, background: 'var(--hover)', borderRadius: 8, fontSize: 12.5 }}>
            {(
              [
                ['form', 'Form'],
                ['json', 'Paste JSON']
              ] as const
            ).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={mode === id} onClick={() => setMode(id)} style={{ height: 24, padding: '0 10px', borderRadius: 6, ...(mode === id ? { background: 'var(--panel)', boxShadow: '0 0 0 1px var(--line)', fontWeight: 500 } : { color: 'var(--tx2)' }) }}>
                {label}
              </button>
            ))}
          </span>
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 500 }}>
          Name
          <input autoFocus value={input.name} placeholder="sentry" onChange={(e) => setInput({ ...input, name: e.target.value })} style={field} />
        </label>
        {mode === 'form' && (
        <div style={{ display: 'flex', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 500, flex: 1 }}>
            Type
            <select value={input.transport} onChange={(e) => setInput({ ...input, transport: e.target.value as McpAddInput['transport'] })} style={field}>
              <option value="http">HTTP</option>
              <option value="sse">SSE</option>
              <option value="stdio">Command (stdio)</option>
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 500, flex: 1 }}>
            Scope
            <select value={input.scope} onChange={(e) => setInput({ ...input, scope: e.target.value as McpAddInput['scope'] })} style={field}>
              <option value="user">User · every project</option>
              <option value="local">Local · home folder only</option>
            </select>
          </label>
        </div>
        )}
        {mode === 'json' && (
          <>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 500 }}>
              Scope
              <select value={input.scope} onChange={(e) => setInput({ ...input, scope: e.target.value as McpAddInput['scope'] })} style={field}>
                <option value="user">User · every project</option>
                <option value="local">Local · home folder only</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 500 }}>
              Server JSON
              <textarea
                value={json}
                onChange={(e) => setJson(e.target.value)}
                spellCheck={false}
                placeholder={'{ "type": "http", "url": "https://mcp.example.com/mcp", "headers": { "X-Api-Key": "…" } }'}
                style={{ ...field, height: 120, padding: 10, resize: 'vertical', fontSize: 12.5 }}
              />
            </label>
          </>
        )}
        {mode === 'form' && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 500 }}>
          {input.transport === 'stdio' ? 'Command' : 'URL'}
          <input
            value={input.target}
            placeholder={input.transport === 'stdio' ? 'npx -y @modelcontextprotocol/server-github' : 'https://mcp.example.com/mcp'}
            onChange={(e) => setInput({ ...input, target: e.target.value })}
            style={field}
          />
        </label>
        )}
        {mode === 'form' && input.transport === 'stdio' && <PairsEditor label="Environment variables" keyPlaceholder="API_KEY" pairs={env} onChange={setEnv} secret />}
        {mode === 'form' && input.transport !== 'stdio' && <PairsEditor label="Headers" keyPlaceholder="Authorization" pairs={headers} onChange={setHeaders} secret />}
        {error && <div className="selectable" style={{ fontSize: 12.5, color: 'var(--err)' }}>{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button onClick={onCancel} style={{ height: 32, padding: '0 12px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, color: 'var(--tx2)' }}>
            Cancel
          </button>
          <PrimaryButton hint="⌘↵" onClick={submit} style={{ borderRadius: 7, fontSize: 12.5 }}>
            {busy ? 'Adding…' : 'Add server'}
          </PrimaryButton>
        </div>
      </div>
    </div>
  )
}

function ServerCard({ s, busy, onOpen }: { s: McpServerInfo; busy: boolean; onOpen: () => void }) {
  const st = STATUS[s.status]
  return (
    <button
      onClick={onOpen}
      className="menu-item"
      style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 14px 12px 18px', border: '1px solid var(--line)', borderRadius: 12, textAlign: 'left', background: 'var(--panel)', overflow: 'hidden', opacity: busy ? 0.6 : 1, cursor: 'pointer' }}
    >
      <span aria-hidden style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: st.color }} />
      <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <span style={{ width: 28, height: 28, borderRadius: 8, background: st.bg, color: st.color, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          {s.name.slice(0, 1).toUpperCase()}
        </span>
        <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 13.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</span>
          <span style={{ fontSize: 11.5, color: 'var(--tx3)' }}>{[SOURCE_LABEL[s.source] ?? SOURCE_LABEL[s.scope] ?? s.source, s.transport].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: st.color, fontWeight: 500 }}>
          <Icon name={st.icon} size={14} color={st.color} />
          {st.label}
        </span>
        <span style={{ flex: 1 }} />
        {s.status === 'connected' && <span style={{ color: 'var(--tx3)' }}>{s.toolNames.length || s.tools} tool{(s.toolNames.length || s.tools) === 1 ? '' : 's'}</span>}
      </span>
      {s.error && <span style={{ fontSize: 11.5, color: 'var(--err)', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{s.error}</span>}
    </button>
  )
}

function ServerFacts({ s }: { s: McpServerInfo }) {
  const rows: [string, string][] = [
    ['Type', s.transport || 'unknown'],
    [s.transport === 'stdio' ? 'Command' : 'URL', s.target],
    ['Scope', s.scope],
    ['Version', s.version]
  ]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k} style={{ display: 'grid', gridTemplateColumns: '80px 1fr', gap: 10, fontSize: 12.5 }}>
            <span style={{ color: 'var(--tx3)' }}>{k}</span>
            <span className="selectable" style={{ font: `12px ${MONO}`, color: 'var(--tx)', overflowWrap: 'anywhere' }}>
              {v}
            </span>
          </div>
        ))}
    </div>
  )
}

function ServerTools({ names, connected }: { names: string[]; connected: boolean }) {
  const [q, setQ] = useState('')
  const shown = names.filter((n) => n.toLowerCase().includes(q.trim().toLowerCase()))
  if (!connected) return <div style={{ fontSize: 12.5, color: 'var(--tx3)' }}>Tools show up once the server is connected.</div>
  if (names.length === 0) return <div style={{ fontSize: 12.5, color: 'var(--tx3)' }}>This server did not list any tools.</div>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)' }}>
        Tools <span style={{ fontWeight: 400, color: 'var(--tx3)' }}>{names.length}</span>
      </span>
      {names.length > 10 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter tools" aria-label="Filter tools" style={{ height: 30, padding: '0 10px', border: '1px solid var(--line)', borderRadius: 7, background: 'var(--panel)', color: 'var(--tx)', fontSize: 12.5 }} />}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {shown.map((n) => (
          <span key={n} className="selectable" style={{ height: 24, display: 'inline-flex', alignItems: 'center', padding: '0 9px', borderRadius: 6, background: 'var(--hover)', font: `12px ${MONO}` }}>
            {n}
          </span>
        ))}
        {shown.length === 0 && <span style={{ fontSize: 12.5, color: 'var(--tx3)' }}>No tool matches.</span>}
      </div>
    </div>
  )
}

export function McpPage({ fileEditor }: { fileEditor: ReactNode }) {
  const api = window.kokpit
  const [tab, setTab] = useState<'servers' | 'file'>('servers')
  const [servers, setServers] = useState<McpServerInfo[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [removing, setRemoving] = useState<McpServerInfo | null>(null)
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [detail, setDetail] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<McpFilter>('all')
  const [loginFor, setLoginFor] = useState<string | null>(null)
  const startLogin = useCallback(
    (cols: number, rows: number) => (loginFor && api ? api.terminal.mcpLogin(loginFor, cols, rows) : Promise.reject(new Error('Not available'))),
    [api, loginFor]
  )
  const [attempt, setAttempt] = useState(0)
  const request = useRef(0)

  useEffect(() => {
    if (!api) return
    const mine = ++request.current
    setLoading(true)
    setError(null)
    api.mcp
      .status()
      .then((list) => mine === request.current && setServers(list))
      .catch((err: Error) => mine === request.current && setError(err.message))
      .finally(() => mine === request.current && setLoading(false))
  }, [api, attempt])

  const act = (name: string, run: () => Promise<string>, ok: string, refresh = true) => {
    setBusy(name)
    setMsg(null)
    run()
      .then(() => {
        setMsg({ tone: 'ok', text: ok })
        if (refresh) setAttempt((a) => a + 1)
      })
      .catch((err: Error) => setMsg({ tone: 'err', text: err.message }))
      .finally(() => setBusy(null))
  }

  const reconnect = (name: string) => {
    setBusy(name)
    setMsg(null)
    api!.mcp
      .reconnect(name)
      .then(({ sessions, failed }) => {
        if (failed.length) setMsg({ tone: 'err', text: `${name}: could not reconnect in ${failed.join('; ')}` })
        else
          setMsg({
            tone: 'ok',
            text: sessions
              ? `${name} reconnected in ${sessions} running session${sessions === 1 ? '' : 's'}`
              : `${name}: no Kokpit session is running. New sessions start with the latest version.`
          })
        setAttempt((a) => a + 1)
      })
      .catch((err: Error) => setMsg({ tone: 'err', text: err.message }))
      .finally(() => setBusy(null))
  }

  const connected = servers?.filter((s) => s.status === 'connected').length ?? 0
  const counts = filterCounts(servers ?? [])
  const visible = filterServers(servers ?? [], filter, query)
  const detailServer = servers?.find((s) => `${s.source}:${s.name}` === detail) ?? null
  const FILTERS: [McpFilter, string][] = [
    ['all', 'All'],
    ['attention', 'Needs attention'],
    ['user', 'Yours'],
    ['plugin', 'Plugins'],
    ['claudeai', 'claude.ai']
  ]

  return (
    <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--panel)' }}>
      <div className="drag" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '22px 28px 4px' }}>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-.01em' }}>MCP servers</h1>
        <span style={{ flex: 1 }} />
        {tab === 'servers' && (
          <>
            <button
              onClick={() => setAttempt((a) => a + 1)}
              disabled={loading}
              aria-busy={loading}
              style={{ display: 'flex', alignItems: 'center', gap: 6, height: 28, padding: '0 10px 0 8px', borderRadius: 7, border: '1px solid var(--line)', fontSize: 12.5, color: loading ? 'var(--tx3)' : 'var(--tx2)' }}
            >
              <Icon name="refresh" size={17} color={loading ? 'var(--run)' : 'var(--tx2)'} style={loading ? { animation: 'dcspin .9s linear infinite' } : undefined} />
              {loading ? 'Checking…' : 'Refresh'}
            </button>
            <button
              onClick={() => setImporting(true)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, height: 28, padding: '0 10px', borderRadius: 7, border: '1px solid var(--line)', fontSize: 12.5, color: 'var(--tx2)' }}
            >
              <Icon name="download" size={17} color="var(--tx2)" />
              Import from Claude Desktop
            </button>
            <PrimaryButton icon="add" onClick={() => setAdding(true)}>
              Add server
            </PrimaryButton>
          </>
        )}
      </div>
      <div style={{ padding: '0 28px 12px', fontSize: 12.5, color: 'var(--tx3)' }}>
        The servers every Kokpit session connects to{servers ? ` · ${connected} of ${servers.length} connected` : ''}
      </div>
      <div style={{ display: 'flex', gap: 2, padding: 2, margin: '0 28px 12px', alignSelf: 'flex-start', background: 'var(--hover)', borderRadius: 8, fontSize: 12.5, color: 'var(--tx2)' }}>
        {(
          [
            ['servers', 'Connected servers'],
            ['file', 'Kokpit .mcp.json']
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            style={{
              height: 26,
              padding: '0 10px',
              borderRadius: 6,
              ...(tab === id ? { background: 'var(--panel)', boxShadow: '0 0 0 1px var(--line)', fontWeight: 500, color: 'var(--tx)' } : {})
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'file' ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', borderTop: '1px solid var(--line)' }}>{fileEditor}</div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', borderTop: '1px solid var(--line)' }}>
          <div style={{ height: 2, background: loading ? 'var(--run-bg)' : 'transparent', position: 'relative', overflow: 'hidden' }}>
            {loading && <div className="kokpit-progress" />}
          </div>
          {msg && <div className="selectable" style={{ padding: '10px 28px', fontSize: 12.5, color: msg.tone === 'err' ? 'var(--err)' : 'var(--ok)' }}>{msg.text}</div>}
          {error && <div style={{ padding: '14px 28px', fontSize: 12.5, color: 'var(--err)' }}>{error}</div>}
          {!servers && !error && <div style={{ padding: '14px 28px', fontSize: 12.5, color: 'var(--tx3)' }}>Checking servers… this starts Claude briefly and takes a few seconds.</div>}
          {servers && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 28px 4px', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative' }}>
                  <Icon name="search" size={16} color="var(--tx3)" style={{ position: 'absolute', left: 10, top: 8 }} />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search servers or tools" aria-label="Search servers or tools" style={{ height: 32, width: 260, padding: '0 10px 0 32px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--panel)', color: 'var(--tx)', fontSize: 13 }} />
                </div>
                {FILTERS.map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setFilter(id)}
                    aria-pressed={filter === id}
                    style={{ height: 28, padding: '0 11px', borderRadius: 14, border: '1px solid var(--line)', fontSize: 12.5, fontWeight: filter === id ? 500 : 400, background: filter === id ? 'var(--tx)' : 'transparent', color: filter === id ? 'var(--panel)' : 'var(--tx2)', cursor: 'pointer' }}
                  >
                    {label} <span style={{ opacity: 0.6 }}>{counts[id]}</span>
                  </button>
                ))}
              </div>
              {visible.length === 0 ? (
                <div style={{ padding: '24px 28px', fontSize: 12.5, color: 'var(--tx3)' }}>{servers.length === 0 ? 'No MCP servers yet. Add one or import from Claude Desktop.' : 'No server matches.'}</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 12, padding: '12px 28px 28px' }}>
                  {visible.map((s) => (
                    <ServerCard key={`${s.source}:${s.name}`} s={s} busy={busy === s.name} onOpen={() => setDetail(`${s.source}:${s.name}`)} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {detailServer && (
        <Drawer
          title={detailServer.name}
          badge={<Chip status={detailServer.status} />}
          subtitle={[SOURCE_LABEL[detailServer.source] ?? SOURCE_LABEL[detailServer.scope] ?? detailServer.source, detailServer.transport].filter(Boolean).join(' · ')}
          onClose={() => setDetail(null)}
          footer={
            <>
              <Action busy={busy === detailServer.name} title="Reconnect it in every running Kokpit session" onClick={() => reconnect(detailServer.name)}>
                Reconnect
              </Action>
              {detailServer.canLogin && (
                <Action
                  busy={busy === detailServer.name}
                  onClick={() => {
                    setMsg(null)
                    setLoginFor(detailServer.name)
                    setDetail(null)
                  }}
                >
                  {detailServer.status === 'needs-auth' ? 'Log in' : 'Re-authenticate'}
                </Action>
              )}
              {detailServer.canLogin && detailServer.status === 'connected' && (
                <Action busy={busy === detailServer.name} onClick={() => act(detailServer.name, () => api!.mcp.logout(detailServer.name), `${detailServer.name}: logged out`)}>
                  Log out
                </Action>
              )}
              {detailServer.removable && (
                <Action
                  danger
                  busy={busy === detailServer.name}
                  onClick={() => {
                    setRemoving(detailServer)
                    setDetail(null)
                  }}
                >
                  Remove
                </Action>
              )}
            </>
          }
        >
          {detailServer.error && <div className="selectable" style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--err)' }}>{detailServer.error}</div>}
          <ServerFacts s={detailServer} />
          <ServerTools names={detailServer.toolNames} connected={detailServer.status === 'connected'} />
          {!detailServer.removable && (
            <div style={{ fontSize: 12.5, color: 'var(--tx3)' }}>
              {detailServer.source === 'claudeai' ? 'Connect and disconnect this server on claude.ai.' : 'A plugin or your organisation manages this server. Change it there.'}
            </div>
          )}
        </Drawer>
      )}
      {removing && (
        <Confirm
          title={`Remove ${removing.name}?`}
          action="Remove server"
          body={
            <>
              Removes <span style={{ font: `12px ${MONO}`, color: 'var(--tx)' }}>{removing.name}</span> from every Claude Code scope it is in (user, local,
              project){removing.transport === 'http' || removing.transport === 'sse' ? ' and deletes its saved login' : ''}. Every session, in Kokpit and in the
              terminal, stops connecting to it.
            </>
          }
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const s = removing
            setRemoving(null)
            act(s.name, () => api!.mcp.remove(s.name, s.source === 'user' || s.source === 'local' || s.source === 'project' ? s.source : s.scope, s.transport), `${s.name} removed`)
          }}
        />
      )}
      {loginFor && (
        <TerminalModal
          title={`Sign in to ${loginFor}`}
          start={startLogin}
          onClose={(code) => {
            const name = loginFor
            setLoginFor(null)
            if (code === 0) setMsg({ tone: 'ok', text: `${name}: signed in` })
            setAttempt((a) => a + 1)
          }}
        />
      )}
      {importing && (
        <ImportDialog
          onCancel={() => setImporting(false)}
          onDone={(text) => {
            setImporting(false)
            setMsg({ tone: 'ok', text })
            setAttempt((a) => a + 1)
          }}
        />
      )}
      {adding && (
        <AddDialog
          onCancel={() => setAdding(false)}
          onAdd={async (input) => {
            await api!.mcp.add(input)
            setAdding(false)
            setMsg({ tone: 'ok', text: `${input.name} added` })
            setAttempt((a) => a + 1)
          }}
        />
      )}
    </main>
  )
}
