import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Page } from '@shared/types'
import type { LibraryKind } from '@shared/library'
import type { SessionDetailData } from '@shared/sessionDetail'
import { Sidebar } from '@/components/Sidebar'
import { SearchPalette } from '@/components/SearchPalette'
import { SessionsPage } from '@/pages/SessionsPage'
import { JiraPage } from '@/pages/JiraPage'
import { OverviewPage } from '@/pages/OverviewPage'
import { RealSessionDetailPage, SessionDetailPage } from '@/pages/SessionDetailPage'
import { useSessionDetail } from '@/data/useSessionDetail'
import { LibraryPage } from '@/pages/LibraryPage'
import { PullRequestsPage } from '@/pages/PullRequestsPage'
import { SchedulesPage } from './pages/SchedulesPage'
import { CalendarPage } from '@/pages/CalendarPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { McpPage } from '@/pages/McpPage'
import { PluginsPage } from '@/pages/PluginsPage'
import { EFFORT_CHOICES, type KokpitSettings } from '@shared/settings'
import { isRunnerMode } from '@shared/runner'
import { useSessions } from '@/data/useSessions'
import { useTheme } from '@/data/theme'
import { useRunner } from '@/data/useRunner'
import { movePin, moveTags } from '@/data/replaced'
import { useConfigCounts } from '@/data/useCounts'
import { openAboutSettings, openSettingsSection } from '@/data/useUpdate'
import { useModels } from '@/data/useModels'
import { NewSessionDialog } from '@/components/NewSessionDialog'
import { ContextTabs } from '@/components/ContextTabs'
import { WorkTabs } from '@/components/WorkTabs'
import { WORK_KEY, isWorkPage } from '@/data/workTabs'
import { CONTEXT_KEY, isContextPage } from '@/data/contextTabs'
import type { SearchResult } from '@/mock/search'
import { loadReplies } from '@/data/quickReplies'
import { seenUpdates } from '@/data/sessionSort'
import { RECENT_OPENED_KEY, parseRecentOpened, previousOpened, pushRecentOpened } from '@/data/recentOpened'

const PAGE_KEYS: Record<string, Page> = {
  '1': 'sessions',
  '2': 'jira',
  '3': 'prs',
  '4': 'instructions',
  '5': 'skills',
  '6': 'agents',
  '7': 'commands',
  '8': 'hooks',
  '9': 'mcp',
  ',': 'settings'
}

const SHIFT_PAGE_KEYS: Record<string, Page> = { m: 'memory', p: 'plugins', c: 'calendar' }

function Placeholder({ title }: { title: string }) {
  return (
    <main
      className="drag"
      style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--tx3)' }}
    >
      {title}
    </main>
  )
}

export function App() {
  const [page, setPage] = useState<Page>('overview')
  const [theme, toggleTheme, setTheme] = useTheme()
  const [settings, setSettings] = useState<KokpitSettings | null>(null)
  useEffect(() => {
    void window.kokpit?.settings.get().then(setSettings)
    // The phone page reads quick replies from the main process; hand it the current list.
    window.kokpit?.mobile.setQuickReplies(loadReplies())
    // Session tags can change from the phone.
    return window.kokpit?.settings.onChanged(setSettings)
  }, [])
  const updateSettings = useCallback(async (patch: Partial<KokpitSettings>) => {
    const api = window.kokpit
    if (!api) return
    setSettings(await api.settings.update(patch))
  }, [])
  const config = useConfigCounts(page, settings?.githubRefreshMinutes ?? 1, settings?.includeDraftReviews ?? true, settings?.meetingReminderMinutes ?? 5)
  const { items, sessions, state, error, footer, retry } = useSessions(settings?.showHeadless ?? false)
  const [archived, setArchived] = useState<Set<string>>(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem('kokpit.archived') ?? '[]')
      return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [])
    } catch {
      return new Set()
    }
  })
  const [pinned, setPinned] = useState<Set<string>>(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem('kokpit.pinned') ?? '[]')
      return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [])
    } catch {
      return new Set()
    }
  })
  const [openId, setOpenId] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [libSelect, setLibSelect] = useState<{ kind: LibraryKind; path: string } | null>(null)
  const [newSession, setNewSession] = useState<{ jiraKey?: string } | null>(null)
  const runner = useRunner((oldId, newId) => {
    setArchived((prev) => {
      const next = new Set(prev).add(oldId)
      localStorage.setItem('kokpit.archived', JSON.stringify([...next].slice(-2000)))
      return next
    })
    setPinned((prev) => {
      const next = new Set(movePin([...prev], oldId, newId))
      localStorage.setItem('kokpit.pinned', JSON.stringify([...next]))
      return next
    })
    const tags = moveTags(settings?.sessionTagOf, oldId, newId)
    if (tags) void updateSettings({ sessionTagOf: tags })
  })
  const models = useModels()
  const effectiveId = openId ? (runner.sessionIdFor(openId) ?? openId) : null
  const openItem = items.find((i) => i.id === effectiveId)
  const live = effectiveId ? runner.live.get(effectiveId) : undefined
  const [turnLimit, setTurnLimit] = useState({ id: '', n: 60 })
  const maxTurns = turnLimit.id === effectiveId ? turnLimit.n : 60
  const detail = useSessionDetail(
    page === 'session' ? effectiveId : null,
    `${openItem?.lastAt ?? ''}:${openItem?.status ?? ''}:${openItem?.title ?? ''}:${live?.state ?? ''}:${live?.pending.length ?? 0}`,
    maxTurns
  )


  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey) return
      const shifted = e.shiftKey ? SHIFT_PAGE_KEYS[e.key.toLowerCase()] : undefined
      if (shifted) {
        e.preventDefault()
        setSearchOpen(false)
        setLibSelect(null)
        setPage(shifted)
        return
      }
      if (e.key === '0') {
        e.preventDefault()
        setSearchOpen(false)
        setLibSelect(null)
        openSettingsSection('connections', setPage)
        return
      }
      const target = PAGE_KEYS[e.key]
      if (target) {
        e.preventDefault()
        setSearchOpen(false)
        setLibSelect(null)
        setPage(target)
      } else if (e.key === 'k') {
        e.preventDefault()
        setSearchOpen((v) => !v)
      } else if (e.key === 'n') {
        e.preventDefault()
        setNewSession({})
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const [seen, setSeen] = useState<Record<string, string> | null>(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem('kokpit.seen') ?? 'null')
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, string>) : null
    } catch {
      return null
    }
  })
  const markSeen = useCallback((updates: Record<string, string>) => {
    setSeen((prev) => {
      const next = { ...(prev ?? {}), ...updates }
      const entries = Object.entries(next)
      const trimmed = entries.length > 3000 ? Object.fromEntries(entries.sort((a, b) => b[1].localeCompare(a[1])).slice(0, 3000)) : next
      localStorage.setItem('kokpit.seen', JSON.stringify(trimmed))
      return trimmed
    })
  }, [])
  useEffect(() => {
    if (seen === null && items.length) markSeen(Object.fromEntries(items.map((i) => [i.id, i.lastAt])))
  }, [seen, items, markSeen])
  useEffect(() => {
    if (page === 'session' && openItem && seen && (seen[openItem.id] ?? '') < openItem.lastAt) markSeen({ [openItem.id]: openItem.lastAt })
  }, [page, openItem, seen, markSeen])

  const archivedList = useMemo(() => sessions.filter((s) => archived.has(s.id)), [sessions, archived])

  const visible = useMemo(() => {
    const lastAt = new Map(items.map((i) => [i.id, i.lastAt]))
    return sessions
      .filter((s) => !archived.has(s.id))
      .map((s) => {
        const at = lastAt.get(s.id) ?? ''
        const unread = !!seen && s.status === 'done' && (seen[s.id] ?? '') < at
        const tags = (settings?.sessionTags ?? []).filter((t) => settings?.sessionTagOf?.[s.id]?.includes(t.id)).map((t) => ({ name: t.name, color: t.color }))
        return unread || pinned.has(s.id) || tags.length ? { ...s, unread, pinned: pinned.has(s.id), tags: tags.length ? tags : undefined } : s
      })
  }, [sessions, archived, pinned, items, seen, settings])

  const [scheduledIds, setScheduledIds] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    const api = window.kokpit?.schedules
    if (!api) return
    let alive = true
    const load = () =>
      void api
        .list()
        .then((l) => alive && setScheduledIds(new Set(l.flatMap((s) => s.runs.flatMap((r) => (r.sessionId ? [r.sessionId] : []))))))
        .catch(() => undefined)
    load()
    const off = api.onChanged(load)
    return () => {
      alive = false
      off()
    }
  }, [])
  const listed = useMemo(() => visible.filter((s) => !scheduledIds.has(s.id) || s.status === 'waiting'), [visible, scheduledIds])
  const scheduleUnread = useMemo(() => new Set(visible.filter((s) => s.unread && scheduledIds.has(s.id)).map((s) => s.id)), [visible, scheduledIds])

  const counts = useMemo(
    () => ({
      ...config,
      waiting: visible.filter((s) => s.status === 'waiting').length,
      prs: config.prs ?? 0,
      prReviews: config.prReviews,
      scheduleUnread: scheduleUnread.size
    }),
    [visible, config, items, scheduleUnread]
  )

  const unreadKey = useMemo(() => JSON.stringify(visible.filter((s) => s.unread).map((s) => ({ id: s.id, title: s.title }))), [visible])
  useEffect(() => window.kokpit?.setUnread(JSON.parse(unreadKey) as { id: string; title: string }[]), [unreadKey])

  const [recentOpened, setRecentOpened] = useState<string[]>(() => parseRecentOpened(localStorage.getItem(RECENT_OPENED_KEY)))
  useEffect(() => {
    if (page !== 'session' || !effectiveId) return
    setRecentOpened((cur) => {
      const next = pushRecentOpened(cur, effectiveId)
      if (next !== cur) localStorage.setItem(RECENT_OPENED_KEY, JSON.stringify(next))
      return next
    })
  }, [page, effectiveId])

  const open = useCallback(
    (id: string) => {
      if (!id.startsWith('pending-')) runner.release(id)
      setOpenId(id)
      setPage('session')
    },
    [runner.release]
  )
  const switchBack = useRef<() => void>(() => undefined)
  switchBack.current = () => {
    const target = previousOpened(recentOpened, page === 'session' ? effectiveId : null, new Set(visible.map((s) => s.id)))
    if (target) open(target)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Tab' && !e.defaultPrevented) {
        e.preventDefault()
        setSearchOpen(false)
        switchBack.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const allow = useCallback(
    (id: string, askId?: string) => {
      const pending = runner.live.get(id)?.pending ?? []
      const ask = askId ? pending.find((p) => p.requestId === askId) : pending[0]
      if (ask && ask.toolName !== 'AskUserQuestion' && !ask.defaultToNo) runner.respond(id, ask.requestId, 'allow').catch(() => open(id))
      else open(id)
    },
    [runner, open]
  )
  useEffect(
    () =>
      window.kokpit?.onNavigate((t) => {
        if (t.page === 'session' && t.id) open(t.id)
        else if (t.page === 'prs' || t.page === 'overview' || t.page === 'calendar') setPage(t.page)
        else if (t.page === 'about') openAboutSettings(setPage)
      }),
    [open]
  )
  const togglePin = useCallback(
    (id: string) =>
      setPinned((prev) => {
        const next = new Set(prev)
        if (!next.delete(id)) next.add(id)
        localStorage.setItem('kokpit.pinned', JSON.stringify([...next]))
        return next
      }),
    []
  )
  const reorderPins = useCallback((ids: string[]) => {
    setPinned((prev) => {
      const next = new Set([...ids.filter((id) => prev.has(id)), ...prev])
      localStorage.setItem('kokpit.pinned', JSON.stringify([...next]))
      return next
    })
  }, [])
  const pinOrder = useMemo(() => [...pinned], [pinned])
  useEffect(() => window.kokpit?.setPinned(pinOrder), [pinOrder])
  const archive = useCallback(
    (id: string) =>
      setArchived((prev) => {
        const next = new Set(prev).add(id)
        localStorage.setItem('kokpit.archived', JSON.stringify([...next].slice(-2000)))
        return next
      }),
    []
  )
  const unarchive = useCallback(
    (id: string) =>
      setArchived((prev) => {
        const next = new Set(prev)
        next.delete(id)
        localStorage.setItem('kokpit.archived', JSON.stringify([...next]))
        return next
      }),
    []
  )
  const noop = useCallback(() => {}, [])

  const openResult = useCallback(
    (r: SearchResult) => {
      setSearchOpen(false)
      if (r.type === 'session') return open(r.sessionId ?? r.id)
      const kind: LibraryKind = r.libraryKind ?? (r.type === 'skill' ? 'skills' : r.type === 'agent' ? 'agents' : 'instructions')
      setLibSelect(r.absPath ? { kind, path: r.absPath } : null)
      setPage(kind)
    },
    [open]
  )

  let main: React.ReactNode
  switch (page) {
    case 'overview':
      main = (
        <OverviewPage
          sessions={listed}
          items={items}
          pinOrder={pinOrder}
          onOpen={open}
          onAllow={allow}
          onNew={() => setNewSession({})}
          onGo={setPage}
          onPin={togglePin}
          onArchive={archive}
          onDelete={(id) => window.kokpit?.deleteSession(id) ?? Promise.reject(new Error('Not available'))}
          meeting={config.upcoming}
        />
      )
      break
    case 'sessions':
      main = (
        <SessionsPage
          sessions={listed}
          focusId={recentOpened[0]}
          state={state}
          errorDetail={error}
          footer={footer}
          onOpen={open}
          onAllow={allow}
          onArchive={archive}
          onUnarchive={unarchive}
          archivedSessions={archivedList}
          onDelete={(id) => window.kokpit?.deleteSession(id) ?? Promise.reject(new Error('Not available'))}
          onPin={togglePin}
          pinOrder={pinOrder}
          onReorderPins={reorderPins}
          tags={settings?.sessionTags}
          tagOf={settings?.sessionTagOf}
          onTagOf={settings ? (next) => void updateSettings({ sessionTagOf: next }) : undefined}
          onNew={() => setNewSession({})}
          onPickJira={() => setPage('jira')}
          onRetry={retry}
          onViewLogs={noop}
        />
      )
      break
    case 'jira':
      main = <JiraPage sessions={visible} onOpenSession={open} onNewSession={(key) => setNewSession({ jiraKey: key })} onConnect={() => openSettingsSection('connections', setPage)} />
      break
    case 'settings':
      main = <SettingsPage theme={theme} onTheme={setTheme} settings={settings} onSettings={updateSettings} />
      break
    case 'prs':
      main = window.kokpit ? (
        <PullRequestsPage
          items={items}
          onOpenSession={open}
          onConnect={() => openSettingsSection('connections', setPage)}
          refreshMinutes={settings?.githubRefreshMinutes ?? 1}
          includeDraftReviews={settings?.includeDraftReviews ?? true}
        />
      ) : (
        <Placeholder title="Pull requests" />
      )
      break
    case 'calendar':
      main = <CalendarPage onConnect={() => openSettingsSection('connections', setPage)} />
      break
    case 'schedules':
      main = <SchedulesPage onOpenSession={open} unread={scheduleUnread} />
      break
    case 'instructions':
    case 'skills':
    case 'agents':
    case 'commands':
    case 'hooks':
    case 'memory':
      main = <LibraryPage key={page} kind={page} selectPath={libSelect?.kind === page ? libSelect.path : undefined} />
      break
    case 'plugins':
      main = <PluginsPage />
      break
    case 'mcp':
      main = window.kokpit ? (
        <McpPage fileEditor={<LibraryPage key="mcp" kind="mcp" selectPath={libSelect?.kind === 'mcp' ? libSelect.path : undefined} />} />
      ) : (
        <LibraryPage key="mcp" kind="mcp" />
      )
      break
    case 'session': {
      const backPage = openId && scheduledIds.has(openId) ? 'schedules' : 'sessions'
      const s = visible.find((x) => x.id === openId)
      const mode = s?.status === 'waiting' ? 'approval' : /^(plan|research)\b/i.test(s?.title ?? '') ? 'plan' : 'code'
      if (!window.kokpit) {
        main = <SessionDetailPage key={`${openId}-${mode}`} mode={mode} onBack={() => setPage(backPage)} />
      } else if ((detail.data || live) && effectiveId) {
        const id = effectiveId
        const data: SessionDetailData = detail.data ?? {
          id,
          header: {
            title: live?.title ?? 'New session',
            status: 'running',
            elapsed: '',
            cost: `$${(live?.costUsd ?? 0).toFixed(2)}`,
            repo: live?.cwd.split('/').pop() ?? '',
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
        main = (
          <RealSessionDetailPage
            key={data.id}
            data={data}
            live={live}
            onBack={() => setPage(backPage)}
            onSend={async (text, opts) => {
              if (opts?.rewindAt) {
                const tempId = await runner.start({
                  cwd: openItem?.cwd ?? live?.cwd ?? '',
                  prompt: text,
                  images: opts.images,
                  resumeId: live?.sessionId ?? id,
                  resumeAt: opts.rewindAt,
                  model: opts.model ?? settings?.defaultModel,
                  effort: (EFFORT_CHOICES as string[]).includes(opts.effort ?? '') ? (opts.effort as KokpitSettings['defaultEffort']) : settings?.defaultEffort,
                  mode: opts.mode ?? settings?.defaultMode
                })
                open(tempId)
                return
              }
              const neverStarted = id.startsWith('pending-')
              const resume = async () => {
                const tempId = await runner.start({
                  cwd: openItem?.cwd ?? live?.cwd ?? '',
                  prompt: text,
                  images: opts?.images,
                  resumeId: neverStarted ? undefined : id,
                  model: opts?.model ?? settings?.defaultModel,
                  effort: (EFFORT_CHOICES as string[]).includes(opts?.effort ?? '')
                    ? (opts?.effort as KokpitSettings['defaultEffort'])
                    : settings?.defaultEffort,
                  mode: opts?.mode ?? settings?.defaultMode
                })
                if (neverStarted) open(tempId)
              }
              if (!runner.live.has(id) && !live) {
                await resume()
                return
              }
              return runner
                .send(live?.sessionId ?? id, text, opts?.images, { model: opts?.model, effort: opts?.effort as KokpitSettings['defaultEffort'] | undefined })
                .catch(async (err: unknown) => {
                  if (!/not running in Kokpit/.test((err as Error)?.message ?? '')) throw err
                  await resume()
                  return undefined
                })
            }}
            permissionMode={live?.mode ?? (isRunnerMode(openItem?.mode) ? openItem.mode : undefined)}
            onMode={live ? (m) => runner.setMode(live.sessionId, m) : undefined}
            modelOptions={models}
            effortOptions={EFFORT_CHOICES}
            defaultEffort={settings?.defaultEffort}
            defaultMode={settings?.defaultMode}
            cwd={openItem?.cwd}
            onFork={async (req) => {
              const api = window.kokpit
              if (!api) throw new Error('Not available')
              const forked = await api.runner.fork(live?.sessionId ?? id, {
                cwd: openItem?.cwd ?? live?.cwd ?? '',
                title: req.title,
                prompt: req.prompt,
                model: settings?.defaultModel,
                effort: settings?.defaultEffort,
                mode: isRunnerMode(openItem?.mode) ? openItem.mode : settings?.defaultMode
              })
              if (req.branch) open(forked.sessionId)
            }}
            onManageReplies={() => openSettingsSection('quickReplies', setPage)}
            onRestart={
              live || openItem?.cwd
                ? () =>
                    window.kokpit?.runner.restart(live?.sessionId ?? id, {
                      cwd: openItem?.cwd ?? live?.cwd ?? '',
                      model: settings?.defaultModel,
                      effort: settings?.defaultEffort,
                      mode: isRunnerMode(openItem?.mode) ? openItem.mode : settings?.defaultMode
                    }) ?? Promise.reject(new Error('Not available'))
                : undefined
            }
            partial={live ? runner.partial.get(live.sessionId) : undefined}
            onCancelQueued={live ? (uuid) => window.kokpit?.runner.cancelQueued(live.sessionId, uuid) ?? Promise.resolve(false) : undefined}
            onRewindFiles={openItem?.cwd ? (uuid, dryRun) => window.kokpit?.runner.rewindFiles(live?.sessionId ?? id, openItem.cwd, uuid, dryRun) ?? Promise.reject(new Error('Not available')) : undefined}
            onLoadEarlier={() => setTurnLimit({ id: effectiveId ?? '', n: maxTurns + 100 })}
            onAttach={() => window.kokpit?.pickFiles() ?? Promise.resolve([])}
            onRename={detail.data ? (title) => window.kokpit?.renameSession(id, title) ?? Promise.resolve() : undefined}
            tags={settings?.sessionTags}
            tagIds={settings?.sessionTagOf?.[id]}
            onTags={
              settings && /^[0-9a-f-]{36}$/i.test(id)
                ? (tagIds) => {
                    const next = { ...settings.sessionTagOf }
                    if (tagIds.length) next[id] = tagIds
                    else delete next[id]
                    void updateSettings({ sessionTagOf: next })
                  }
                : undefined
            }
            onDelete={
              detail.data || live
                ? async () => {
                    await window.kokpit?.deleteSession(id)
                    setOpenId(null)
                    setPage(backPage)
                  }
                : undefined
            }
            onStop={() => runner.interrupt(id)}
            onRespond={(requestId, decision, answers, note) => runner.respond(id, requestId, decision, note, answers)}
          />
        )
      } else {
        const starting = !!openId?.startsWith('pending-') || (live && !openItem)
        main = (
          <Placeholder
            title={starting ? 'Starting session…' : detail.error ? `Could not open this session: ${detail.error}` : 'Loading session…'}
          />
        )
      }
      break
    }
    default:
      main = <Placeholder title={page} />
  }

  const selectPage = (p: Page) => {
    setSearchOpen(false)
    setLibSelect(null)
    setPage(p)
  }
  useEffect(() => {
    if (isContextPage(page)) localStorage.setItem(CONTEXT_KEY, page)
    if (isWorkPage(page)) localStorage.setItem(WORK_KEY, page)
  }, [page])

  return (
    <div style={{ display: 'flex', height: '100%', background: 'var(--panel)', color: 'var(--tx)', fontSize: 13, position: 'relative' }}>
      <Sidebar
        active={page === 'session' && openId && scheduledIds.has(openId) ? 'schedules' : page}
        counts={counts}
        sessions={listed}
        onSelect={selectPage}
        onSearch={() => setSearchOpen(true)}
        onNew={() => setNewSession({})}
        onOpenSession={open}
        openSessionIds={[openId, effectiveId].filter((x): x is string => !!x)}
        onAllow={allow}
        actions={{
          onPin: togglePin,
          onArchive: archive,
          onMarkRead: (ids) => markSeen(seenUpdates(ids, items, new Date().toISOString())),
          onRename: (id, title) => window.kokpit?.renameSession(id, title) ?? Promise.resolve()
        }}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
      {isContextPage(page) || isWorkPage(page) ? (
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          {isContextPage(page) ? <ContextTabs active={page} counts={counts} onSelect={selectPage} /> : <WorkTabs active={page} counts={counts} onSelect={selectPage} />}
          <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>{main}</div>
        </div>
      ) : (
        main
      )}
      {newSession && (
        <NewSessionDialog
          jiraKey={newSession.jiraKey}
          sessions={visible}
          onOpenExisting={(id) => {
            setNewSession(null)
            open(id)
          }}
          defaultModel={settings?.defaultModel}
          defaultEffort={settings?.defaultEffort}
          defaultMode={settings?.defaultMode}
          onClose={() => setNewSession(null)}
          onStarted={(tempId) => {
            setNewSession(null)
            open(tempId)
          }}
        />
      )}
      {searchOpen && <SearchPalette onClose={() => setSearchOpen(false)} onOpenResult={openResult} />}
    </div>
  )
}
