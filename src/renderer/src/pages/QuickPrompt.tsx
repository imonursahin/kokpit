import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Segmented } from '@/components/Tabs'
import type { ImageInput } from '@shared/runner'
import type { SessionIndexItem } from '@shared/sessionIndex'
import { relativeTime } from '@shared/time'
import { Icon, Spinner } from '@/components/primitives'
import { withImageMarkers } from '@/components/PastedImages'
import { findSessions, readPinned, recentRepos, type QuickRepo } from '@/data/quickPrompt'

type Target = { kind: 'new'; cwd: string } | { kind: 'session'; id: string }

const MONO = "'Geist Mono',monospace"
const THUMB: CSSProperties = { position: 'relative', width: 112, height: 72, borderRadius: 9, overflow: 'hidden', flexShrink: 0, border: '1px solid var(--line)', background: 'var(--hover)', padding: 0, cursor: 'zoom-in' }
const MAX_IMAGES = 10
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      aria-label={label}
      title="Remove"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className="row-actions"
      style={{ position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,.62)', cursor: 'pointer' }}
    >
      <Icon name="close" size={13} color="#fff" />
    </button>
  )
}

export function QuickPrompt() {
  const api = window.kokpit
  const cardRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [images, setImages] = useState<ImageInput[]>([])
  const [sessions, setSessions] = useState<SessionIndexItem[]>([])
  const [repos, setRepos] = useState<QuickRepo[]>([])
  const [pinnedIds, setPinnedIds] = useState<string[]>([])
  const [target, setTarget] = useState<Target>({ kind: 'new', cwd: '' })
  const [picker, setPicker] = useState<'new' | 'session' | null>(null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [shooting, setShooting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState<number | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    document.documentElement.style.background = 'transparent'
    document.body.style.background = 'transparent'
  }, [])

  const refresh = useCallback(() => {
    if (!api) return
    setNowMs(Date.now())
    setPinnedIds(readPinned(localStorage.getItem('kokpit.pinned')))
    void Promise.all([api.listSessions().catch(() => []), api.library.list().then((l) => l.repos).catch(() => [])]).then(([items, extra]) => {
      const list = recentRepos(items, extra)
      setSessions(items)
      setRepos(list)
      setTarget((t) => (t.kind === 'new' && !list.some((r) => r.root === t.cwd) ? { kind: 'new', cwd: list[0]?.root ?? '' } : t))
    })
  }, [api])

  useEffect(() => {
    if (!api) return
    refresh()
    return api.quick.onOpen(({ image }) => {
      setText('')
      setImages([image])
      setZoom(null)
      setError(null)
      setPicker(null)
      setQuery('')
      refresh()
      window.setTimeout(() => inputRef.current?.focus(), 0)
    })
  }, [api, refresh])

  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [text])

  useEffect(() => {
    const el = cardRef.current
    if (!el || !api) return
    const ro = new ResizeObserver(() => void api.quick.resize(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [api])

  useEffect(() => {
    if (picker === 'session') searchRef.current?.focus()
  }, [picker])

  const close = () => void api?.quick.hide()

  const shoot = async () => {
    if (!api || shooting || images.length >= MAX_IMAGES) return
    setShooting(true)
    setError(null)
    try {
      const img = await api.quick.screenshot()
      if (img) setImages((list) => [...list, img])
    } catch (err) {
      setError(errorText(err))
    } finally {
      setShooting(false)
      inputRef.current?.focus()
    }
  }

  const send = async (open: boolean) => {
    if (!api || busy) return
    const message = text.trim()
    if (!message && !images.length) return
    const prompt = withImageMarkers(message, images.length)
    const pics = images.length ? images : undefined
    setBusy(true)
    setError(null)
    try {
      const s = await api.settings.get()
      const turn = { model: s.defaultModel, effort: s.defaultEffort, mode: s.defaultMode }
      let id: string
      if (target.kind === 'new') {
        if (!target.cwd) throw new Error('Pick a repository for the new session.')
        id = (await api.runner.start({ cwd: target.cwd, prompt, images: pics, ...turn })).tempId
      } else {
        const live = (await api.runner.list()).find((l) => l.sessionId === target.id)
        const item = sessions.find((i) => i.id === target.id)
        if (live) {
          await api.runner.send(live.sessionId, prompt, pics)
          id = live.sessionId
        } else {
          if (!item) throw new Error('That session is gone. Pick another one.')
          id = (await api.runner.start({ cwd: item.cwd, prompt, images: pics, resumeId: item.id, ...turn })).tempId
        }
      }
      setText('')
      setImages([])
      setZoom(null)
      if (open) await api.quick.openSession(id)
      else close()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const repoName = (cwd: string) => repos.find((r) => r.root === cwd)?.name ?? cwd.split('/').pop() ?? cwd
  const picked = target.kind === 'session' ? sessions.find((s) => s.id === target.id) : undefined
  const targetLabel = target.kind === 'new' ? `New session · ${target.cwd ? repoName(target.cwd) : 'pick a repo'}` : picked?.title || 'Pick a session'
  const found = findSessions(sessions, query, pinnedIds, 7)
  const rows = [...found.pinned.map((s) => ({ s, pinned: true })), ...found.recent.map((s) => ({ s, pinned: false }))]
  const canSend = !busy && (!!text.trim() || images.length > 0)

  return (
    <div
      ref={cardRef}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          if (zoom !== null) setZoom(null)
          else if (picker) setPicker(null)
          else close()
        }
      }}
      style={{ display: 'flex', flexDirection: 'column', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px 12px' }}>
        <span className="tint-tile" style={{ '--h': 75, width: 28, height: 28, borderRadius: 8, display: 'grid', placeItems: 'center', flexShrink: 0 } as CSSProperties}>
          <Icon name="bolt" size={17} />
        </span>
        <textarea
          ref={inputRef}
          value={text}
          autoFocus
          rows={1}
          placeholder={images.length ? 'Ask Claude about this screenshot…' : 'Ask Claude…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send(e.metaKey)
            }
          }}
          style={{ flex: 1, resize: 'none', border: 0, outline: 0, background: 'transparent', color: 'var(--tx)', font: '15px/1.5 var(--font-ui)', padding: '3px 0 0' }}
        />
      </div>

      {images.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 16px 12px 56px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {images.map((img, i) => (
              <button
                key={i}
                className="hover-row"
                aria-label={`Screenshot ${i + 1}`}
                aria-pressed={zoom === i}
                title={zoom === i ? 'Hide preview' : 'Show larger'}
                onClick={() => setZoom((z) => (z === i ? null : i))}
                style={{ ...THUMB, ...(zoom === i ? { borderColor: 'var(--tx)', boxShadow: '0 0 0 2px var(--hover)' } : {}) }}
              >
                <img alt="" src={`data:${img.mediaType};base64,${img.data}`} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                <RemoveButton
                  label={`Remove screenshot ${i + 1}`}
                  onClick={() => {
                    setImages((list) => list.filter((_, j) => j !== i))
                    setZoom((z) => (z === null || z < i ? z : z === i ? null : z - 1))
                  }}
                />
              </button>
            ))}
            {images.length < MAX_IMAGES && (
              <button
                onClick={() => void shoot()}
                disabled={shooting}
                aria-label="Add another screenshot"
                title="Add another screenshot"
                className="menu-item"
                style={{ ...THUMB, cursor: 'pointer', background: 'none', border: '1px dashed var(--line)', display: 'grid', placeItems: 'center', color: 'var(--tx3)' }}
              >
                {shooting ? <Spinner size={14} /> : <Icon name="add_photo_alternate" size={20} color="var(--tx3)" />}
              </button>
            )}
          </div>
          {zoom !== null && images[zoom] && (
            <img
              alt={`Screenshot ${zoom + 1}, larger`}
              src={`data:${images[zoom].mediaType};base64,${images[zoom].data}`}
              onClick={() => setZoom(null)}
              style={{ maxWidth: '100%', maxHeight: 260, alignSelf: 'flex-start', borderRadius: 9, border: '1px solid var(--line)', objectFit: 'contain', cursor: 'zoom-out', background: 'var(--hover)' }}
            />
          )}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 10px 8px 12px', borderTop: '1px solid var(--line-soft)' }}>
        <button
          onClick={() => void shoot()}
          disabled={shooting || images.length >= MAX_IMAGES}
          className="menu-item"
          title={images.length >= MAX_IMAGES ? `Up to ${MAX_IMAGES} screenshots` : 'Select an area of the screen'}
          style={{ display: 'flex', alignItems: 'center', gap: 6, height: 28, padding: '0 8px', borderRadius: 7, fontSize: 12.5, color: 'var(--tx2)', opacity: images.length >= MAX_IMAGES ? 0.5 : 1 }}
        >
          {shooting ? <Spinner size={13} /> : <Icon name="screenshot_region" size={16} color="var(--tx3)" />}
          {images.length ? `Screenshot · ${images.length}` : 'Screenshot'}
        </button>
        <span style={{ flex: 1 }} />
        <button
          onClick={() => setPicker((p) => (p ? null : target.kind === 'session' ? 'session' : 'new'))}
          aria-expanded={!!picker}
          className="menu-item"
          style={{ display: 'flex', alignItems: 'center', gap: 6, height: 28, padding: '0 6px 0 9px', borderRadius: 7, fontSize: 12.5, color: 'var(--tx)', maxWidth: 320, minWidth: 0, background: picker ? 'var(--hover)' : undefined }}
        >
          <Icon name={target.kind === 'new' ? 'add_circle' : 'forum'} size={15} color="var(--tx3)" />
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{targetLabel}</span>
          <Icon name={picker ? 'expand_less' : 'expand_more'} size={16} color="var(--tx3)" />
        </button>
        <button
          onClick={() => void send(false)}
          disabled={!canSend}
          title="Send (↵). Send and open in Kokpit (⌘↵)"
          style={{ display: 'flex', alignItems: 'center', gap: 6, height: 28, padding: '0 10px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, background: 'var(--pri)', color: 'var(--inv)', opacity: canSend ? 1 : 0.45 }}
        >
          {busy ? <Spinner size={12} /> : <Icon name="arrow_upward" size={15} color="var(--inv)" />}
          Send
        </button>
      </div>

      {error && (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 16px 10px', fontSize: 12, color: 'var(--err)' }}>
          <Icon name="error" size={14} color="var(--err)" />
          {error}
        </div>
      )}

      {picker && (
        <div style={{ borderTop: '1px solid var(--line-soft)', padding: '8px 8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex' }}>
            <Segmented
              label="Target"
              value={picker}
              onChange={setPicker}
              items={[
                { id: 'new', label: 'New session' },
                { id: 'session', label: 'Existing session' }
              ]}
            />
          </div>
          {picker === 'new' ? (
            <div role="listbox" aria-label="Repository" style={{ display: 'flex', flexDirection: 'column', maxHeight: 220, overflow: 'auto' }}>
              {repos.length === 0 && <span style={{ padding: '6px 8px', fontSize: 12.5, color: 'var(--tx3)' }}>No repositories yet. Start a session in Kokpit first.</span>}
              {repos.map((r) => {
                const on = target.kind === 'new' && target.cwd === r.root
                return (
                  <button
                    key={r.root}
                    role="option"
                    aria-selected={on}
                    onClick={() => {
                      setTarget({ kind: 'new', cwd: r.root })
                      setPicker(null)
                      inputRef.current?.focus()
                    }}
                    className="menu-item"
                    style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 7, textAlign: 'left', fontSize: 13 }}
                  >
                    <Icon name="folder" size={15} color="var(--tx3)" />
                    <span style={{ fontWeight: on ? 600 : 400 }}>{r.name}</span>
                    <span style={{ flex: 1, minWidth: 0, font: `11px ${MONO}`, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.root}</span>
                    {on && <Icon name="check" size={15} color="var(--tx2)" />}
                  </button>
                )
              })}
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, height: 30, padding: '0 8px', borderRadius: 7, border: '1px solid var(--line)' }}>
                <Icon name="search" size={15} color="var(--tx3)" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    const first = rows[0]
                    if (e.key === 'Enter' && first) {
                      e.preventDefault()
                      setTarget({ kind: 'session', id: first.s.id })
                      setPicker(null)
                      inputRef.current?.focus()
                    }
                  }}
                  placeholder="Search sessions"
                  style={{ flex: 1, border: 0, outline: 0, background: 'transparent', color: 'var(--tx)', fontSize: 13 }}
                />
              </div>
              <div role="listbox" aria-label="Session" style={{ display: 'flex', flexDirection: 'column', maxHeight: 300, overflow: 'auto' }}>
                {rows.length === 0 && <span style={{ padding: '6px 8px', fontSize: 12.5, color: 'var(--tx3)' }}>No sessions match.</span>}
                {rows.map(({ s, pinned }, i) => {
                  const on = target.kind === 'session' && target.id === s.id
                  const heading = found.pinned.length > 0 && (i === 0 ? 'Pinned' : i === found.pinned.length ? 'Recent' : '')
                  return (
                    <Fragment key={s.id}>
                    {heading && <span style={{ padding: i ? '8px 8px 2px' : '2px 8px', fontSize: 11, fontWeight: 600, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '.04em' }}>{heading}</span>}
                    <button
                      role="option"
                      aria-selected={on}
                      onClick={() => {
                        setTarget({ kind: 'session', id: s.id })
                        setPicker(null)
                        inputRef.current?.focus()
                      }}
                      className="menu-item"
                      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 7, textAlign: 'left', fontSize: 13, minWidth: 0 }}
                    >
                      {pinned && <Icon name="push_pin" size={13} color="var(--tx3)" />}
                      <span style={{ fontWeight: on ? 600 : 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, flex: 1 }}>{s.title || 'Untitled'}</span>
                      <span style={{ font: `11px ${MONO}`, color: 'var(--tx3)', whiteSpace: 'nowrap' }}>{[s.repo, s.branch].filter(Boolean).join(' / ')}</span>
                      <span style={{ fontSize: 11.5, color: 'var(--tx3)', whiteSpace: 'nowrap', width: 52, textAlign: 'right' }}>{relativeTime(s.lastAt, nowMs)}</span>
                    </button>
                    </Fragment>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
