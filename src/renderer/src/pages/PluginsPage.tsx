import { useEffect, useMemo, useRef, useState } from 'react'
import type { PluginAction, PluginInfo, PluginInstall, PluginOption, PluginUpdate, PluginUpdates } from '@shared/plugins'
import { relativeTime } from '@shared/time'
import { Icon } from '@/components/primitives'
import { Action, Confirm } from './McpPage'
import { PLUGINS_CHANGED } from '@/data/useCounts'
import { DiscoverPanel, MarketplacesPanel } from './PluginsDiscover'
import { Drawer } from '@/components/Drawer'

type Tab = 'installed' | 'discover' | 'marketplaces'
type PluginView = 'all' | 'active' | 'inactive' | 'update'
const TABS: { id: Tab; label: string }[] = [
  { id: 'installed', label: 'Installed' },
  { id: 'discover', label: 'Discover' },
  { id: 'marketplaces', label: 'Marketplaces' }
]

const MONO = "'Geist Mono',monospace"

const base = (p: string) => p.split('/').filter(Boolean).pop() ?? p

export function placeLabel(i: PluginInstall): string {
  if (i.scope === 'user') return 'Every project'
  if (i.scope === 'managed') return 'Managed'
  return base(i.projectPath)
}

const placePhrase = (i: PluginInstall) => (i.scope === 'user' ? 'every project' : i.scope === 'managed' ? 'the managed install' : `the ${base(i.projectPath)} project`)

export function onSummary(p: PluginInfo): { text: string; tone: 'on' | 'off' | 'some' } {
  const on = p.installs.filter((i) => i.enabled).length
  if (on === 0) return { text: 'Off', tone: 'off' }
  if (on === p.installs.length) return { text: 'On', tone: 'on' }
  return { text: `On in ${on} of ${p.installs.length}`, tone: 'some' }
}

export function splitActive(list: PluginInfo[]): { active: PluginInfo[]; inactive: PluginInfo[] } {
  return { active: list.filter((p) => p.installs.some((i) => i.enabled)), inactive: list.filter((p) => !p.installs.some((i) => i.enabled)) }
}

export type PluginContents = { description: string; parts: { label: string; items: string[] }[]; alwaysOn: string }

export function parseDetails(text: string): PluginContents | null {
  const description = /^\s*Description:\s*(.+)$/m.exec(text)?.[1]?.trim() ?? ''
  const parts: PluginContents['parts'] = []
  for (const m of text.matchAll(/^\s{2}(Skills|Agents|Hooks|MCP servers|LSP servers|Commands) \((\d+)\)(.*)$/gm)) {
    const count = Number(m[2])
    if (!count) continue
    const items = (m[3] ?? '')
      .replace(/\(.*\)\s*$/, '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
    parts.push({ label: m[1] ?? '', items: items.length ? items : [`${count}`] })
  }
  const alwaysOn = /Always-on:\s*(~?[\d,.]+k?\s*tok)/.exec(text)?.[1]?.replace(/\s*tok$/, ' tokens') ?? ''
  return description || parts.length || alwaysOn ? { description, parts, alwaysOn } : null
}

const DOT = { on: 'var(--ok)', off: 'var(--line)', some: 'var(--run)' } as const
const VERB: Record<PluginAction, string> = { enable: 'turned on', disable: 'turned off', update: 'updated', uninstall: 'uninstalled' }

function Contents({ id }: { id: string }) {
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    setText(null)
    setError('')
    window.kokpit?.plugins
      .details(id)
      .then((t) => alive && setText(t))
      .catch((err: Error) => alive && setError(err.message))
    return () => {
      alive = false
    }
  }, [id])
  if (error) return <div style={{ fontSize: 12.5, color: 'var(--err)' }}>{error}</div>
  if (text === null) return <div style={{ fontSize: 12.5, color: 'var(--tx3)' }}>Loading what the plugin adds…</div>
  const c = parseDetails(text)
  if (!c)
    return (
      <pre className="selectable" style={{ margin: 0, font: `12px/1.55 ${MONO}`, color: 'var(--tx2)', whiteSpace: 'pre-wrap' }}>
        {text}
      </pre>
    )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {c.description && <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: 'var(--tx2)' }}>{c.description}</p>}
      {c.parts.map((p) => (
        <div key={p.label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)' }}>
            {p.label} <span style={{ fontWeight: 400, color: 'var(--tx3)' }}>{p.items.length}</span>
          </span>
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {p.items.map((it) => (
              <span key={it} style={{ height: 24, display: 'inline-flex', alignItems: 'center', padding: '0 9px', borderRadius: 6, background: 'var(--hover)', font: `12px ${MONO}`, color: 'var(--tx)' }}>
                {it}
              </span>
            ))}
          </span>
        </div>
      ))}
      {c.alwaysOn && <span style={{ fontSize: 12.5, color: 'var(--tx3)' }}>Adds about {c.alwaysOn} to every session.</span>}
    </div>
  )
}

export function changedValues(options: PluginOption[], edits: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const o of options) {
    const v = edits[o.key]
    if (v === undefined || v === o.value) continue
    if (o.sensitive && v === '') continue
    out[o.key] = v
  }
  return out
}

function Settings({ id }: { id: string }) {
  const [options, setOptions] = useState<PluginOption[] | null>(null)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    window.kokpit?.plugins
      .options(id)
      .then((o) => {
        if (!alive) return
        setOptions(o)
        setEdits({})
      })
      .catch(() => alive && setOptions([]))
    return () => {
      alive = false
    }
  }, [id, attempt])
  if (!options || options.length === 0) return null
  const changed = changedValues(options, edits)
  const dirty = Object.keys(changed).length > 0
  const save = () => {
    setBusy(true)
    setNote(null)
    window.kokpit!.plugins
      .saveOptions(id, changed)
      .then((text) => {
        setNote({ tone: 'ok', text })
        setAttempt((a) => a + 1)
      })
      .catch((err: Error) => setNote({ tone: 'err', text: err.message }))
      .finally(() => setBusy(false))
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)' }}>Settings</span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, border: '1px solid var(--line)', borderRadius: 10, padding: 14 }}>
        {options.map((o) => (
          <label key={o.key} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: 13, fontWeight: 500 }}>
              {o.title}
              {o.required && <span style={{ color: 'var(--err)' }}> *</span>}
              {!o.configured && <span style={{ marginLeft: 8, fontSize: 11.5, fontWeight: 400, color: 'var(--wait-tx)' }}>not set</span>}
            </span>
            {o.description && <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{o.description}</span>}
            <input
              type={o.sensitive ? 'password' : 'text'}
              inputMode={o.type === 'number' ? 'decimal' : undefined}
              autoComplete="off"
              value={edits[o.key] ?? o.value}
              placeholder={o.sensitive && o.configured ? 'Saved. Type to replace it.' : ''}
              onChange={(e) => setEdits((prev) => ({ ...prev, [o.key]: e.target.value }))}
              style={{ height: 32, padding: '0 10px', border: '1px solid var(--line)', borderRadius: 7, background: 'var(--panel)', color: 'var(--tx)', font: `13px ${MONO}` }}
            />
          </label>
        ))}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Action busy={busy} disabled={!dirty} onClick={save}>
            Save settings
          </Action>
          {note && (
            <span className="selectable" style={{ fontSize: 12.5, color: note.tone === 'err' ? 'var(--err)' : 'var(--ok)' }}>
              {note.text}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export function PluginsPage() {
  const api = window.kokpit
  const [plugins, setPlugins] = useState<PluginInfo[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [removing, setRemoving] = useState<{ plugin: PluginInfo; install: PluginInstall } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [tab, setTab] = useState<Tab>('installed')
  const [view, setView] = useState<PluginView>('all')
  const [catalogVersion, setCatalogVersion] = useState(0)
  const request = useRef(0)
  const [updates, setUpdates] = useState<PluginUpdates | null>(null)
  const [checking, setChecking] = useState(false)
  const forceCheck = useRef(false)
  const updateOf = (p: PluginInfo, i: PluginInstall): PluginUpdate | undefined => updates?.items.find((u) => u.id === p.id && u.scope === i.scope && u.projectPath === i.projectPath)

  useEffect(() => {
    if (!api) return
    let alive = true
    const force = forceCheck.current
    forceCheck.current = false
    setChecking(true)
    api.plugins
      .updates(force)
      .then((u) => alive && setUpdates(u))
      .catch((err: Error) => alive && setUpdates({ checkedAt: '', refreshError: err.message, items: [] }))
      .finally(() => alive && setChecking(false))
    return () => {
      alive = false
    }
  }, [api, attempt])

  useEffect(() => {
    if (!api) return
    const mine = ++request.current
    setLoading(true)
    setError(null)
    api.plugins
      .list()
      .then((list) => {
        if (mine !== request.current) return
        setPlugins(list)
        window.dispatchEvent(new CustomEvent(PLUGINS_CHANGED, { detail: splitActive(list).active.length }))
      })
      .catch((err: Error) => mine === request.current && setError(err.message))
      .finally(() => mine === request.current && setLoading(false))
  }, [api, attempt])

  const act = (action: PluginAction, p: PluginInfo, i: PluginInstall) => {
    const key = `${p.id}:${i.scope}:${i.projectPath}`
    setBusy(key)
    setMsg(null)
    api!.plugins
      .act(action, p.id, i.scope, i.projectPath)
      .then(() => {
        setMsg({ tone: 'ok', text: `${p.name} ${VERB[action]}. New sessions pick this up.` })
        setAttempt((a) => a + 1)
      })
      .catch((err: Error) => setMsg({ tone: 'err', text: err.message }))
      .finally(() => setBusy(null))
  }

  const sorted = useMemo(() => [...(plugins ?? [])].sort((a, b) => a.name.localeCompare(b.name) || a.marketplace.localeCompare(b.marketplace)), [plugins])
  const searched = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return q ? sorted.filter((p) => p.id.toLowerCase().includes(q)) : sorted
  }, [sorted, filter])
  const hasUpdate = (p: PluginInfo) => p.installs.some((i) => updateOf(p, i)?.state === 'outdated')
  const split = splitActive(searched)
  const viewCounts: Record<PluginView, number> = { all: searched.length, active: split.active.length, inactive: split.inactive.length, update: searched.filter(hasUpdate).length }
  const visible = view === 'active' ? split.active : view === 'inactive' ? split.inactive : view === 'update' ? searched.filter(hasUpdate) : searched
  const sel = selected ? sorted.find((p) => p.id === selected) : undefined
  const VIEWS: [PluginView, string][] = [
    ['all', 'All'],
    ['active', 'Active'],
    ['inactive', 'Inactive'],
    ['update', 'Update available']
  ]

  const tabs = (
    <div className="drag" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '18px 28px 0', flexShrink: 0, background: 'var(--panel)' }}>
      <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-.01em' }}>Plugins</h1>
      <span role="tablist" className="no-drag" style={{ display: 'inline-flex', gap: 2, padding: 2, background: 'var(--hover)', borderRadius: 8, fontSize: 12.5 }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            style={{ height: 26, padding: '0 12px', borderRadius: 6, ...(tab === t.id ? { background: 'var(--panel)', boxShadow: '0 0 0 1px var(--line)', fontWeight: 500, color: 'var(--tx)' } : { color: 'var(--tx2)' }) }}
          >
            {t.label}
            {t.id === 'installed' && plugins ? <span style={{ marginLeft: 6, color: 'var(--tx3)' }}>{plugins.length}</span> : null}
          </button>
        ))}
      </span>
    </div>
  )

  if (tab !== 'installed')
    return (
      <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--panel)' }}>
        {tabs}
        {tab === 'discover' ? (
          <DiscoverPanel version={catalogVersion} onChanged={() => setAttempt((a) => a + 1)} />
        ) : (
          <MarketplacesPanel
            onChanged={() => {
              setCatalogVersion((v) => v + 1)
              setAttempt((a) => a + 1)
            }}
          />
        )}
      </main>
    )

  return (
    <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--panel)' }}>
      {tabs}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 28px 4px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative' }}>
            <Icon name="search" size={16} color="var(--tx3)" style={{ position: 'absolute', left: 10, top: 8 }} />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search installed plugins" aria-label="Search installed plugins" style={{ height: 32, width: 260, padding: '0 10px 0 32px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--panel)', color: 'var(--tx)', fontSize: 13 }} />
          </div>
          {VIEWS.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setView(id)}
              aria-pressed={view === id}
              style={{ height: 28, padding: '0 11px', borderRadius: 14, border: '1px solid var(--line)', fontSize: 12.5, fontWeight: view === id ? 500 : 400, background: view === id ? 'var(--tx)' : 'transparent', color: view === id ? 'var(--panel)' : 'var(--tx2)', cursor: 'pointer' }}
            >
              {label} <span style={{ opacity: 0.6 }}>{viewCounts[id]}</span>
            </button>
          ))}
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 12, color: updates?.refreshError ? 'var(--err)' : 'var(--tx3)' }}>
            {checking ? 'Checking for updates…' : updates?.refreshError ? `Could not refresh marketplaces: ${updates.refreshError}` : updates ? `checked ${relativeTime(updates.checkedAt, Date.now())}` : ''}
          </span>
          <button
            aria-label="Refresh"
            title="Refresh"
            onClick={() => {
              forceCheck.current = true
              setAttempt((a) => a + 1)
            }}
            disabled={loading || checking}
            style={{ display: 'flex', alignItems: 'center', height: 28, padding: '0 8px', borderRadius: 7, border: '1px solid var(--line)' }}
          >
            <Icon name="refresh" size={17} color={loading ? 'var(--run)' : 'var(--tx2)'} style={loading ? { animation: 'dcspin .9s linear infinite' } : undefined} />
          </button>
        </div>
        {msg && (
          <div className="selectable" style={{ padding: '8px 28px 0', fontSize: 12.5, color: msg.tone === 'err' ? 'var(--err)' : 'var(--ok)' }}>
            {msg.text}
          </div>
        )}
        {error && (
          <div className="selectable" style={{ padding: '12px 28px', fontSize: 12.5, color: 'var(--err)' }}>
            {error}
          </div>
        )}
        {!plugins && !error && <div style={{ padding: '12px 28px', fontSize: 12.5, color: 'var(--tx3)' }}>Reading plugins…</div>}
        {plugins && visible.length === 0 && <div style={{ padding: '16px 28px', fontSize: 12.5, color: 'var(--tx3)' }}>{plugins.length === 0 ? 'No plugins installed. Find some in Discover.' : 'No plugin matches.'}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 12, padding: '12px 28px 28px' }}>
          {visible.map((p) => {
            const s = onSummary(p)
            const outdated = p.installs.some((i) => updateOf(p, i)?.state === 'outdated')
            return (
              <button
                key={p.id}
                className="menu-item"
                onClick={() => {
                  setMsg(null)
                  setSelected(p.id)
                }}
                style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 14px 12px 18px', border: '1px solid var(--line)', borderRadius: 12, textAlign: 'left', background: 'var(--panel)', overflow: 'hidden', cursor: 'pointer' }}
              >
                <span aria-hidden style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: DOT[s.tone] }} />
                <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--hover)', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{p.name.slice(0, 1).toUpperCase()}</span>
                  <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.marketplace}</span>
                  </span>
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                  <span style={{ color: s.tone === 'off' ? 'var(--tx3)' : 'var(--tx2)', fontWeight: 500 }}>{s.text}</span>
                  <span style={{ flex: 1 }} />
                  {outdated && <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--run)', background: 'var(--run-bg)', borderRadius: 9, padding: '1px 7px' }}>Update</span>}
                  <span style={{ color: 'var(--tx3)' }}>{[...new Set(p.installs.map((i) => i.version).filter(Boolean))][0] ?? ''}</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {sel && (
        <Drawer
          title={sel.name}
          subtitle={`from ${sel.marketplace} · ${[...new Set(sel.installs.map((i) => i.version).filter(Boolean))].join(', ') || 'no version'}`}
          onClose={() => setSelected(null)}
          width={520}
        >
          {msg && (
            <div className="selectable" style={{ fontSize: 12.5, color: msg.tone === 'err' ? 'var(--err)' : 'var(--ok)' }}>
              {msg.text}
            </div>
          )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)' }}>Installed in</span>
              <div style={{ border: '1px solid var(--line)', borderRadius: 10, overflow: 'hidden' }}>
                {sel.installs.map((i, n) => {
                  const key = `${sel.id}:${i.scope}:${i.projectPath}`
                  const u = updateOf(sel, i)
                  return (
                    <div
                      key={key}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px', borderTop: n ? '1px solid var(--line-soft)' : 'none', opacity: busy === key ? 0.55 : 1 }}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: i.enabled ? 'var(--ok)' : 'var(--line)', flexShrink: 0 }} />
                      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span title={i.projectPath || undefined} style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {placeLabel(i)}
                        </span>
                        <span style={{ fontSize: 12, color: 'var(--tx3)' }}>
                          {[i.enabled ? 'On' : 'Off', i.version, i.lastUpdated && `updated ${relativeTime(i.lastUpdated, Date.now())}`].filter(Boolean).join(' · ')}
                          {u?.state === 'outdated' && <span style={{ color: 'var(--run)', fontWeight: 500 }}> · {u.latest} available</span>}
                        </span>
                      </span>
                      <Action busy={busy === key} onClick={() => act(i.enabled ? 'disable' : 'enable', sel, i)}>
                        {i.enabled ? 'Turn off' : 'Turn on'}
                      </Action>
                      <Action
                        busy={busy === key}
                        disabled={u ? u.state === 'current' : checking}
                        title={u?.state === 'current' ? 'Already the latest version' : u?.state === 'outdated' ? `Update to ${u.latest}` : checking ? 'Checking for updates…' : 'Could not tell if there is a newer version'}
                        onClick={() => act('update', sel, i)}
                      >
                        Update
                      </Action>
                      <Action danger busy={busy === key} onClick={() => setRemoving({ plugin: sel, install: i })}>
                        Uninstall
                      </Action>
                    </div>
                  )
                })}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)' }}>What it adds</span>
              <Contents id={sel.id} />
            </div>

            <Settings id={sel.id} />
        </Drawer>
      )}

      {removing && (
        <Confirm
          title={`Uninstall ${removing.plugin.name}?`}
          action="Uninstall"
          body={
            <>
              Removes <span style={{ font: `12px ${MONO}`, color: 'var(--tx)' }}>{removing.plugin.id}</span> from {placePhrase(removing.install)}. Its skills, agents,
              hooks and MCP servers stop loading in new sessions there. You can install it again from its marketplace.
            </>
          }
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const r = removing
            setRemoving(null)
            act('uninstall', r.plugin, r.install)
          }}
        />
      )}
    </main>
  )
}
