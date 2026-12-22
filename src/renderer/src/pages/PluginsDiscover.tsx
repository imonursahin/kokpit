import { useEffect, useMemo, useState } from 'react'
import type { AvailablePlugin, MarketplaceInfo } from '@shared/plugins'
import { Icon } from '@/components/primitives'
import { Action, Confirm } from './McpPage'

const MONO = "'Geist Mono',monospace"
const PAGE = 60

const field = { height: 32, padding: '0 10px', border: '1px solid var(--line)', borderRadius: 7, background: 'var(--panel)', color: 'var(--tx)', fontSize: 13 } as const

export function filterAvailable(list: AvailablePlugin[], query: string, marketplace: string): AvailablePlugin[] {
  const q = query.trim().toLowerCase()
  return list.filter((p) => (!marketplace || p.marketplace === marketplace) && (!q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)))
}

function Notice({ note }: { note: { tone: 'ok' | 'err'; text: string } | null }) {
  if (!note) return null
  return (
    <div className="selectable" role="status" style={{ fontSize: 12.5, lineHeight: 1.5, color: note.tone === 'err' ? 'var(--err)' : 'var(--ok)', whiteSpace: 'pre-wrap' }}>
      {note.text}
    </div>
  )
}

export function DiscoverPanel({ version, onChanged }: { version: number; onChanged: () => void }) {
  const api = window.kokpit
  const [list, setList] = useState<AvailablePlugin[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [market, setMarket] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [asking, setAsking] = useState<AvailablePlugin | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!api) return
    let alive = true
    setList(null)
    setError('')
    api.plugins
      .available()
      .then((l) => alive && setList(l))
      .catch((err: Error) => alive && setError(err.message))
    return () => {
      alive = false
    }
  }, [api, version, attempt])

  const markets = useMemo(() => [...new Set((list ?? []).map((p) => p.marketplace))].sort(), [list])
  const filtered = useMemo(() => filterAvailable(list ?? [], query, market), [list, query, market])

  const install = (p: AvailablePlugin) => {
    setBusy(p.id)
    setNote(null)
    api!.plugins
      .install(p.id, 'user', '')
      .then((msg) => {
        setNote({ tone: 'ok', text: `${msg}\nNew sessions pick it up.` })
        setList((l) => l && l.filter((x) => x.id !== p.id))
        onChanged()
      })
      .catch((err: Error) => setNote({ tone: 'err', text: err.message }))
      .finally(() => setBusy(null))
  }

  return (
    <section style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--panel)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 28px 12px' }}>
        <div style={{ position: 'relative', flex: 1, maxWidth: 420 }}>
          <Icon name="search" size={16} color="var(--tx3)" style={{ position: 'absolute', left: 10, top: 8 }} />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setShown(PAGE)
            }}
            placeholder="Search plugins you can install"
            aria-label="Search plugins you can install"
            style={{ ...field, width: '100%', boxSizing: 'border-box', paddingLeft: 32 }}
          />
        </div>
        <select
          value={market}
          onChange={(e) => {
            setMarket(e.target.value)
            setShown(PAGE)
          }}
          aria-label="Marketplace"
          style={{ ...field, maxWidth: 240 }}
        >
          <option value="">All marketplaces</option>
          {markets.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <span style={{ flex: 1 }} />
        {list && <span style={{ fontSize: 12.5, color: 'var(--tx3)' }}>{filtered.length} available</span>}
      </div>
      {note && (
        <div style={{ padding: '0 28px 10px' }}>
          <Notice note={note} />
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', borderTop: '1px solid var(--line)' }}>
        {error && (
          <div style={{ padding: '16px 28px', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
            <span className="selectable" style={{ fontSize: 12.5, color: 'var(--err)' }}>
              {error}
            </span>
            <Action onClick={() => setAttempt((a) => a + 1)}>Retry</Action>
          </div>
        )}
        {!list && !error && <div style={{ padding: '16px 28px', fontSize: 12.5, color: 'var(--tx3)' }}>Reading your marketplaces… the first time this can take a few seconds.</div>}
        {list && filtered.length === 0 && (
          <div style={{ padding: '16px 28px', fontSize: 12.5, color: 'var(--tx3)' }}>
            {list.length === 0 ? 'Nothing to install. Add a marketplace in the Marketplaces tab.' : 'No plugin matches the search.'}
          </div>
        )}
        {filtered.slice(0, shown).map((p) => (
          <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 28px', borderBottom: '1px solid var(--line-soft)', opacity: busy === p.id ? 0.55 : 1 }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
                <span style={{ fontSize: 13.5, fontWeight: 500, whiteSpace: 'nowrap' }}>{p.name}</span>
                <span style={{ fontSize: 12, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {p.marketplace}
                  {p.version ? ` · ${p.version}` : ''}
                </span>
              </div>
              {p.description && <span style={{ fontSize: 12.5, lineHeight: 1.45, color: 'var(--tx2)', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{p.description}</span>}
            </div>
            <Action busy={busy === p.id} disabled={busy !== null} onClick={() => setAsking(p)}>
              Install
            </Action>
          </div>
        ))}
        {filtered.length > shown && (
          <button onClick={() => setShown((n) => n + PAGE)} style={{ width: '100%', padding: '12px 28px', textAlign: 'left', fontSize: 12.5, color: 'var(--tx2)' }}>
            Show {Math.min(PAGE, filtered.length - shown)} more
          </button>
        )}
      </div>
      {asking && (
        <Confirm
          tone="primary"
          title={`Install ${asking.name}?`}
          action="Install"
          body={
            <>
              Installs <span style={{ font: `12px ${MONO}`, color: 'var(--tx)' }}>{asking.id}</span> for every project. A plugin can add skills, agents, hooks and MCP
              servers that run code on this computer, so install only from sources you trust.
              {asking.description && <div style={{ marginTop: 8, color: 'var(--tx3)' }}>{asking.description}</div>}
            </>
          }
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            const p = asking
            setAsking(null)
            install(p)
          }}
        />
      )}
    </section>
  )
}

export function MarketplacesPanel({ onChanged }: { onChanged: () => void }) {
  const api = window.kokpit
  const [list, setList] = useState<MarketplaceInfo[] | null>(null)
  const [error, setError] = useState('')
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const [removing, setRemoving] = useState<MarketplaceInfo | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!api) return
    let alive = true
    api.plugins
      .marketplaces()
      .then((l) => alive && setList(l))
      .catch((err: Error) => alive && setError(err.message))
    return () => {
      alive = false
    }
  }, [api, attempt])

  const run = (key: string, job: () => Promise<string>, done: string) => {
    setBusy(key)
    setNote(null)
    job()
      .then((msg) => {
        setNote({ tone: 'ok', text: msg || done })
        setAttempt((a) => a + 1)
        onChanged()
      })
      .catch((err: Error) => setNote({ tone: 'err', text: err.message }))
      .finally(() => setBusy(null))
  }

  const add = () => {
    const s = source.trim()
    if (!s || busy) return
    run('add', () => api!.plugins.addMarketplace(s), 'Marketplace added.')
    setSource('')
  }

  return (
    <section style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--panel)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '16px 28px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input
            value={source}
            onChange={(e) => setSource(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            placeholder="owner/repo, a git URL or a folder path"
            aria-label="Marketplace source"
            style={{ ...field, flex: 1, maxWidth: 520, font: `13px ${MONO}` }}
          />
          <Action busy={busy === 'add'} disabled={!source.trim() || busy !== null} onClick={add}>
            Add marketplace
          </Action>
          <span style={{ flex: 1 }} />
          <Action busy={busy === 'all'} disabled={busy !== null} onClick={() => run('all', () => api!.plugins.updateMarketplace(), 'Marketplaces updated.')}>
            Update all
          </Action>
        </div>
        <Notice note={note} />
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', borderTop: '1px solid var(--line)' }}>
        {error && (
          <div className="selectable" style={{ padding: '16px 28px', fontSize: 12.5, color: 'var(--err)' }}>
            {error}
          </div>
        )}
        {!list && !error && <div style={{ padding: '16px 28px', fontSize: 12.5, color: 'var(--tx3)' }}>Reading marketplaces…</div>}
        {list && list.length === 0 && <div style={{ padding: '16px 28px', fontSize: 12.5, color: 'var(--tx3)' }}>No marketplace added yet.</div>}
        {list?.map((m) => (
          <div key={m.name} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 28px', borderBottom: '1px solid var(--line-soft)', opacity: busy === m.name ? 0.55 : 1 }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: 13.5, fontWeight: 500 }}>{m.name}</span>
              <span className="selectable" style={{ font: `12px ${MONO}`, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {m.source}
              </span>
            </div>
            <Action busy={busy === m.name} disabled={busy !== null} onClick={() => run(m.name, () => api!.plugins.updateMarketplace(m.name), `${m.name} updated.`)}>
              Update
            </Action>
            <Action danger disabled={busy !== null} onClick={() => setRemoving(m)}>
              Remove
            </Action>
          </div>
        ))}
      </div>
      {removing && (
        <Confirm
          title={`Remove ${removing.name}?`}
          action="Remove"
          body={<>Plugins already installed from this marketplace keep working, but you can no longer install or update them from it until you add it again.</>}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const m = removing
            setRemoving(null)
            run(m.name, () => api!.plugins.removeMarketplace(m.name), `${m.name} removed.`)
          }}
        />
      )}
    </section>
  )
}
