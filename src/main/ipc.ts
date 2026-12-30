import { app, BrowserWindow, dialog, ipcMain, Notification, powerSaveBlocker, shell } from 'electron'
import { watch, type FSWatcher } from 'node:fs'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import { jiraKeyFrom, type SessionIndexItem } from '../shared/sessionIndex'
import type { CalendarEvent, MyPullRequests } from '../shared/integrations'
import type { SessionStatus } from '../shared/types'
import { meetingNotices, prNotices, sessionNotices, type Notice } from './notifier'
import { buildExport, MAX_IMPORT_BYTES, parseImport } from './settingsBackup'
import type { LibraryEntry, LibraryRepo } from '../shared/library'
import { Library } from './library'
import { Integrations } from './integrations'
import { Secrets } from './integrations/secrets'
import { deleteSession, renameSession } from '@anthropic-ai/claude-agent-sdk'
import { assertSessionId, deleteSessionTraces } from './sessions/delete'
import { desktopServers, mcpAdd, mcpImportDesktop, mcpLogout, mcpRemove, mcpStatus, type McpContext } from './mcp'
import { marketplaceAdd, marketplaceList, marketplaceRemove, marketplaceUpdate, pluginAction, pluginAvailable, pluginDetails, pluginInstall, pluginList, pluginOptions, pluginSaveOptions, pluginUpdates } from './plugins'
import { Runner } from './runner'
import { Terminals } from './terminal'
import { SessionShells } from './terminal/shells'
import { shellEnv } from './terminal/shellEnv'
import { RemoteSessions } from './remote'
import { ControlError, ControlSocket, handToPhone, type NewSessionRequest } from './control'
import { Schedules, runCheckCommand } from './schedules'
import { itemPrompt, itemTitle } from '../shared/schedules'
import { syncReplyCommands } from './replyCommands'
import { playDoneSound } from './sound'
import { caffeinate } from './keepAwake'
import { sessionState, sessionStateNote, writeSessionState } from './sessionState'
import { assistantHome, assistantPrompt, ensureAssistantHome, memoryDir } from './assistant'
import { SettingsStore } from './settings'
import { runDoctor } from './doctor'
import { stopLeftovers } from './leftovers'
import { planUsage } from './planUsage'
import { checkForUpdate, updateCommand } from './updates'
import { focusAndNavigate } from './tray'
import type { KokpitSettings, PlanUsage, UpdateStatus } from '../shared/settings'
import { SearchIndex } from './search'
import { relativeTime } from '../shared/time'
import { buildDetail, buildSubagentDetail, fullFileDiff, readGateAsk, readTaskOutput, readToolImage, readWorkflowRun, workingTreeFiles } from './sessions/detail'
import { KokpitSessions } from './sessions/origin'
import { liveListStatus, readCliStatuses } from './sessions/live'
import { listFiles, rankFiles } from './files'
import { editorUrl } from './editor'
import { appendMemory, runShell } from './shell'
import { PROJECTS_DIR, SessionStore } from './sessions/store'
import { MobileServer, phoneTagPatch, type MobileHandler } from './mobile'

const log = (msg: string) => console.log(`[kokpit] ${msg}`)

const RESTART_NOTE =
  "This session runs inside Kokpit. After plugins, skills, agents or hooks change, ask the user to type /reload-plugins in this session. After settings.json, environment variables, MCP server config or CLAUDE.md change, ask the user to press Restart session in the session header: it restarts Claude and keeps this conversation. Never ask the user to restart Kokpit itself or to close and reopen the session for these."

export function registerIpc(
  opts: {
    onSessions?: (items: SessionIndexItem[], showHeadless: boolean, menuBar: boolean) => void
    onPlanUsage?: (usage: PlanUsage) => void
    onUnread?: (list: { id: string; title: string }[]) => void
    onMeetings?: (list: CalendarEvent[] | null, reminderMinutes: number) => void
    onSettings?: (s: KokpitSettings) => void
    mainWindow?: () => BrowserWindow | null
  } = {}
): () => void {
  const store = new SessionStore(join(app.getPath('userData'), 'session-index.json'), PROJECTS_DIR, log, readCliStatuses)
  const settings = new SettingsStore(join(app.getPath('userData'), 'settings.json'))
  // Channels the phone page may call. Each one is the same handler the desktop window uses.
  const phoneHandlers = new Map<string, MobileHandler>()
  const phoneHandle: typeof ipcMain.handle = (channel, fn) => {
    ipcMain.handle(channel, fn)
    phoneHandlers.set(channel, (...args) => fn(undefined as never, ...args))
  }
  const phone = new MobileServer({
    root: join(import.meta.dirname, '../renderer'),
    tokenFile: join(app.getPath('userData'), 'mobile-token'),
    handlers: phoneHandlers,
    log
  })
  let claudeExecutable = ''
  const showNotices = (list: Notice[], force = false) => {
    void settings.get().then((s) => {
      if (!list.length || !Notification.isSupported() || (!force && !s.notifyEnabled)) return
      const win = opts.mainWindow?.() ?? null
      if (!force && !s.notifyWhenFocused && win?.isFocused()) return
      for (const n of list.filter((x) => force || s.notify[x.event]).slice(0, 5)) {
        const note = new Notification({ title: n.title, body: n.body })
        note.on('click', () => {
          const w = opts.mainWindow?.()
          if (!w) return
          if (w.isMinimized()) w.restore()
          w.show()
          w.focus()
          w.webContents.send('app:navigate', n.target)
        })
        note.show()
      }
    })
  }
  const lastStatus = new Map<string, SessionStatus>()
  let sessionsPrimed = false
  const watchSessions = (items: SessionIndexItem[]) => {
    void settings.get().then((s) => {
      const list = sessionsPrimed ? sessionNotices(lastStatus, items, s.showHeadless) : []
      sessionsPrimed = true
      for (const i of items) lastStatus.set(i.id, i.status)
      if (s.doneSound && list.some((n) => n.event === 'sessionDone')) void playDoneSound(app.getPath('userData'), log)
      showNotices(list)
      opts.onSessions?.(items, s.showHeadless, s.menuBar)
    })
  }
  let lastPrs: MyPullRequests | null = null
  const watchPrs = (data: MyPullRequests) => {
    const list = lastPrs ? prNotices(lastPrs, data) : []
    lastPrs = data
    showNotices(list)
  }
  let home = assistantHome('')
  void settings.get().then(async (s) => {
    opts.onSettings?.(s)
    void phone.apply(s.mobileAccess).catch((err: Error) => log(`phone access: ${err.message}`))
    claudeExecutable = s.claudeExecutable
    home = assistantHome(s.assistantHome)
    await ensureAssistantHome(home).catch((err: Error) => log(`assistant folder: ${err.message}`))
    syncReplies()
  })
  const bundledClaude = app.isPackaged
    ? join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', '@anthropic-ai', `claude-agent-sdk-darwin-${process.arch}`, 'claude')
    : ''
  const kokpitSessions = new KokpitSessions(join(app.getPath('userData'), 'kokpit-sessions.json'))
  void kokpitSessions.load()
  const runner = new Runner((e) => {
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('runner:event', e)
    phone.emit('runner:event', e)
    if (e.type === 'started') kokpitSessions.add(e.sessionId)
    if (e.type === 'state') kokpitSessions.add(e.session.sessionId)
    if (e.type === 'state') {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => void broadcast(), 300)
    }
  }, log, () => claudeExecutable || (bundledClaude && existsSync(bundledClaude) ? bundledClaude : undefined), async () => {
    if (!existsSync(home)) return null
    return { home, prompt: [await assistantPrompt(home), stateNote, RESTART_NOTE].filter(Boolean).join('\n\n') }
  }, async (): Promise<Record<string, string | null>> => ((await settings.get()).claudeInChrome ? { chrome: null } : {}))
  let phoneIds = new Set<string>()
  const withLive = (items: SessionIndexItem[]): SessionIndexItem[] => {
    const live = new Map(runner.list().map((l) => [l.sessionId, l]))
    const known = new Set(items.map((i) => i.id))
    const unsaved: SessionIndexItem[] = [...live.values()]
      .filter((l) => !known.has(l.sessionId))
      .map((l) => ({
        id: l.sessionId,
        file: '',
        title: l.title || 'New session',
        cwd: l.cwd,
        repo: basename(l.cwd),
        branch: '',
        jira: jiraKeyFrom(l.title ?? ''),
        prNumber: null,
        prUrl: '',
        startedAt: l.startedAt,
        lastAt: l.startedAt,
        costUsd: l.costUsd,
        costComplete: true,
        model: l.model,
        mode: l.mode,
        status: 'done',
        sub: l.state === 'idle' ? 'No messages yet' : '',
        headless: false
      }))
    const alive = readCliStatuses()
    return [...unsaved, ...items].map((item) => {
      const i = { ...(item.headless && kokpitSessions.has(item.id) ? { ...item, headless: false } : item), onPhone: phoneIds.has(item.id) || undefined }
      const l = live.get(i.id)
      if (!l) return (i.status === 'running' || i.status === 'waiting') && !alive.has(i.id) ? { ...i, status: 'done' } : i
      const bg = l.background?.[0]
      const status = liveListStatus(l.state, l.background)
      const ask = l.pending[0]
      const sub = ask ? `${ask.title}: ${ask.detail}` : l.state === 'idle' && bg ? `In background: ${bg.kind} · ${bg.description}` : i.sub
      return { ...i, status, sub: sub.slice(0, 200), askId: ask?.requestId }
    })
  }
  let timer: NodeJS.Timeout | null = null
  let refreshing: Promise<SessionIndexItem[]> | null = null
  let again = false

  const refresh = (): Promise<SessionIndexItem[]> => {
    if (refreshing) {
      again = true
      return refreshing
    }
    refreshing = store
      .refresh()
      .then(withLive)
      .finally(() => {
        refreshing = null
        if (again) {
          again = false
          void broadcast()
        }
      })
    return refreshing
  }

  const stateFile = join(app.getPath('userData'), 'sessions-state.json')
  const controlFile = join(app.getPath('userData'), 'control', 'kokpit.sock')
  const stateNote = sessionStateNote(stateFile, controlFile)
  let unreadIds = new Set<string>()
  let pinnedIds = new Set<string>()
  let lastItems: SessionIndexItem[] = []
  const saveState = () => void writeSessionState(stateFile, sessionState(lastItems, unreadIds, pinnedIds)).catch((err: Error) => log(`session state: ${err.message}`))
  const broadcast = async () => {
    try {
      const items = await refresh()
      lastItems = items
      saveState()
      watchSessions(items)
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send('sessions:changed', items)
      phone.emit('sessions:changed', items)
    } catch (err) {
      log(`session refresh failed: ${(err as Error).message}`)
    }
  }

  phoneHandle('sessions:list', () => refresh())
  ipcMain.handle('app:user', async () => {
    const git = async (key: string) => {
      try {
        return (await promisify(execFile)('git', ['config', '--global', key], { timeout: 5000 })).stdout.trim()
      } catch {
        return ''
      }
    }
    const [name, email] = await Promise.all([git('user.name'), git('user.email')])
    return { name: name || 'You', email }
  })
  phoneHandle('sessions:subagent', async (_e, id: unknown, agentId: unknown) => {
    if (typeof id !== 'string' || typeof agentId !== 'string') throw new Error('invalid subagent request')
    const item = store.items().find((i) => i.id === id)
    if (!item) throw new Error(`session ${id} not found`)
    return buildSubagentDetail(item, agentId)
  })
  phoneHandle('sessions:workflow', async (_e, id: unknown, runId: unknown) => {
    if (typeof id !== 'string' || typeof runId !== 'string') throw new Error('invalid workflow request')
    const item = store.items().find((i) => i.id === id)
    if (!item) throw new Error(`session ${id} not found`)
    return readWorkflowRun(item, runId)
  })
  phoneHandle('sessions:taskOutput', async (_e, id: unknown, taskId: unknown) => {
    if (typeof id !== 'string' || typeof taskId !== 'string') throw new Error('invalid task output request')
    const item = store.items().find((i) => i.id === id)
    if (!item) throw new Error(`session ${id} not found`)
    return readTaskOutput(item, taskId)
  })
  phoneHandle('sessions:gateAsk', async (_e, id: unknown) => {
    if (typeof id !== 'string') throw new Error('invalid gate request')
    const item = store.items().find((i) => i.id === id)
    if (!item) return null
    return readGateAsk(item, Date.now())
  })
  phoneHandle('sessions:toolImage', async (_e, id: unknown, toolUseId: unknown, index: unknown) => {
    if (typeof id !== 'string' || typeof toolUseId !== 'string' || typeof index !== 'number') throw new Error('invalid image request')
    const item = withLive(store.items()).find((i) => i.id === id)
    if (!item) throw new Error(`session ${id} not found`)
    return readToolImage(item, toolUseId, index)
  })
  phoneHandle('sessions:detail', async (_e, id: unknown, maxTurns: unknown) => {
    if (typeof id !== 'string') throw new Error('session id must be a string')
    const item = withLive(store.items()).find((i) => i.id === id) ?? (await refresh()).find((i) => i.id === id)
    if (!item) throw new Error(`session ${id} not found`)
    const limit = typeof maxTurns === 'number' && Number.isInteger(maxTurns) ? Math.min(5000, Math.max(20, maxTurns)) : undefined
    const kokpitLive = runner.list().find((l) => l.sessionId === id)
    const processAlive = !!kokpitLive || readCliStatuses().has(id)
    const liveTasks = kokpitLive ? (kokpitLive.background ?? []).flatMap((t) => [t.taskId, t.toolUseId].filter((v): v is string => !!v)) : undefined
    const detail = await buildDetail(item, Date.now(), { maxTurns: limit, processAlive, liveTasks })
    return detail
  })
  phoneHandle('sessions:rename', async (_e, id: unknown, title: unknown) => {
    if (typeof id !== 'string' || typeof title !== 'string') throw new Error('invalid rename')
    const clean = title.replace(/\s+/g, ' ').trim().slice(0, 120)
    if (!clean) throw new Error('Title cannot be empty')
    if (!store.items().some((i) => i.id === id)) throw new Error('Session not found')
    await renameSession(id, clean)
    void broadcast()
  })
  const removeSession = async (rawId: unknown, stopLive = false): Promise<void> => {
    const busy = (state: string) => state === 'running' || state === 'waiting' || state === 'starting'
    const unsaved = typeof rawId === 'string' && /^(pending-)?[0-9a-f-]{36}$/i.test(rawId) ? runner.list().find((l) => l.sessionId === rawId) : undefined
    if (unsaved && !store.items().some((i) => i.id === rawId)) {
      if (!stopLive && busy(unsaved.state)) throw new Error('Claude is still working in this session. Stop it first.')
      runner.close(unsaved.sessionId)
      return
    }
    const id = assertSessionId(rawId)
    const live = runner.list().find((l) => l.sessionId === id)
    if (!stopLive && live && busy(live.state)) throw new Error('Claude is still working in this session. Stop it first.')
    const item = withLive(store.items()).find((i) => i.id === id)
    if (!item) throw new Error('Session not found')
    if (item.status === 'running' && !(stopLive && live)) throw new Error('This session is running in a terminal. Stop it there first.')
    if (live) runner.close(id)
    shells.close(id)
    await deleteSessionTraces(id, (sid) => deleteSession(sid))
    store.forget(item.file)
    search.drop(item.file)
    kokpitSessions.remove(id)
    void broadcast()
  }
  ipcMain.handle('sessions:delete', (_e, rawId: unknown) => removeSession(rawId))

  const mcpCtx = (): McpContext => ({
    executable: claudeExecutable || (bundledClaude && existsSync(bundledClaude) ? bundledClaude : undefined),
    plugin: existsSync(home) ? home : undefined
  })
  ipcMain.handle('mcp:status', () => mcpStatus(mcpCtx()))
  ipcMain.handle('mcp:remove', (_e, name: unknown, scope: unknown, transport: unknown) => mcpRemove(mcpCtx(), name, scope, transport))
  const terminals = new Terminals((e) => {
    remote.onTerminal(e)
    shells.onTerminal(e)
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('term:event', e)
  })
  const remote = new RemoteSessions(
    (termId) => terminals.kill(termId),
    (list) => {
      phoneIds = new Set(list.map((r) => r.sessionId))
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send('remote:changed', list)
      void broadcast()
    }
  )
  const PARENT_SESSION_ENV = ['CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_SESSION_ATTENDED', 'CLAUDE_PID', 'CLAUDE_AGENT_SDK_VERSION']
  const PERMISSION_MODES = new Set(['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'])
  const moving = new Set<string>()
  const notOnPhone = (id: unknown) => {
    if (typeof id === 'string' && (remote.has(id) || moving.has(id))) throw new Error('This session is on your phone. Bring it back to Kokpit first.')
  }
  const shells = new SessionShells(
    (command, cols, rows, o) => terminals.start(command, cols, rows, o),
    (termId) => terminals.kill(termId),
    undefined,
    (shell) => shellEnv(shell, join(app.getPath('userData'), 'zsh'))
  )
  ipcMain.handle('term:shell', (_e, id: unknown, cwd: unknown, cols: unknown, rows: unknown) => {
    if (typeof id === 'string' && id.startsWith('pending-')) throw new Error('Send a first message, then open the terminal.')
    return shells.open(assertSessionId(id), cwd, cols, rows)
  })
  phoneHandle('runner:btw', (_e, id: unknown, cwd: unknown, question: unknown) => runner.btw(id, cwd, question))
  phoneHandle('runner:fork', (_e, id: unknown, req: unknown) => runner.fork(id, req))
  ipcMain.handle('changes:diff', (_e, cwd: unknown) => {
    if (typeof cwd !== 'string' || !cwd.startsWith('/')) throw new Error('This session has no folder')
    return workingTreeFiles(cwd)
  })
  ipcMain.handle('changes:fullFile', (_e, root: unknown, path: unknown, source: unknown) => {
    if (typeof root !== 'string' || !root.startsWith('/') || typeof path !== 'string' || (source !== 'git' && source !== 'worktree')) throw new Error('invalid request')
    return fullFileDiff(root, path, source)
  })
  ipcMain.handle('changes:openInEditor', async (_e, root: unknown, path: unknown, line: unknown) => {
    try {
      await shell.openExternal(editorUrl(root, path, line))
    } catch (err) {
      const msg = (err as Error).message
      throw new Error(/outside|not on disk|invalid/.test(msg) ? msg : 'VS Code did not open. Is it installed?')
    }
  })
  ipcMain.handle('remote:list', () => remote.list())
  ipcMain.handle('remote:attach', (_e, id: unknown) => remote.attach(assertSessionId(id)))
  ipcMain.handle('remote:stop', (_e, id: unknown) => remote.stop(assertSessionId(id)))
  const remoteItem = (id: string) => {
    const live = runner.list().find((l) => l.sessionId === id)
    const item = withLive(store.items()).find((i) => i.id === id)
    if (!item?.file) throw new Error('Send a first message, then continue the session on your phone.')
    if (!live && (item.status === 'running' || item.status === 'waiting')) throw new Error('This session is running in a terminal. Stop it there first.')
    if (!existsSync(item.cwd)) throw new Error(`Folder not found: ${item.cwd}`)
    return { item, live }
  }
  const idleOrThrow = (id: string) => {
    const live = runner.list().find((l) => l.sessionId === id)
    if (live && live.state !== 'idle' && live.state !== 'error') throw new Error('Claude is still working in this session. Wait for it to finish or stop it first.')
    if (live?.background?.length) throw new Error('A background task is still running in this session. Wait for it or stop it first.')
  }
  const starting = new Set<string>()
  const startRemote = async (id: string, cols: unknown, rows: unknown, prompt?: string) => {
    if (starting.has(id)) throw new Error('This session is already moving to the phone')
    starting.add(id)
    try {
      return await openRemote(id, cols, rows, prompt)
    } finally {
      starting.delete(id)
    }
  }
  const openRemote = async (id: string, cols: unknown, rows: unknown, prompt?: string) => {
    idleOrThrow(id)
    const { item, live } = remoteItem(id)
    const mode = live?.mode ?? item.mode
    const args = [mcpCtx().executable || 'claude', '--resume', id, `--remote-control=${(item.title || 'Kokpit session').replace(/\s+/g, ' ').slice(0, 60)}`]
    if (PERMISSION_MODES.has(mode)) args.push('--permission-mode', mode)
    if ((await settings.get()).claudeInChrome) args.push('--chrome')
    if (mode === 'bypassPermissions') args.push('--allow-dangerously-skip-permissions')
    const env: NodeJS.ProcessEnv = { ...process.env }
    for (const key of PARENT_SESSION_ENV) delete env[key]
    if (existsSync(home)) {
      const append = [await assistantPrompt(home), stateNote].filter(Boolean).join('\n\n')
      args.push('--plugin-dir', home)
      if (append) args.push(`--append-system-prompt=${append}`)
      env['CLAUDE_COWORK_MEMORY_PATH_OVERRIDE'] = memoryDir(home)
    }
    if (prompt) args.push(prompt)
    // The awaits above leave room for a message or another move to land, so check again before taking over.
    if (remote.has(id)) return remote.attach(id)
    idleOrThrow(id)
    if (live || runner.list().some((l) => l.sessionId === id)) runner.close(id)
    return remote.add(id, terminals.start(args, cols, rows, { cwd: item.cwd, env }))
  }
  ipcMain.handle('remote:start', async (_e, rawId: unknown, cols: unknown, rows: unknown) => {
    const id = assertSessionId(rawId)
    if (remote.has(id)) return remote.attach(id)
    return startRemote(id, cols, rows)
  })
  const sendFromControl = async (rawId: string, message: string) => {
    const id = assertSessionId(rawId)
    notOnPhone(id)
    const s = await settings.get()
    if (runner.list().some((l) => l.sessionId === id)) {
      await runner.send(id, message)
      return { ok: true, id, resumed: false }
    }
    const item = withLive(store.items()).find((i) => i.id === id) ?? (await refresh()).find((i) => i.id === id)
    if (!item?.file) throw new ControlError(`Session ${id} not found`, 404)
    if (item.status === 'running' || item.status === 'waiting') throw new ControlError('This session is running in a terminal. Stop it there first.', 409)
    if (!existsSync(item.cwd)) throw new ControlError(`Folder not found: ${item.cwd}`)
    await runner.start({ cwd: item.cwd, prompt: message, resumeId: id, model: s.defaultModel, effort: s.defaultEffort, mode: s.defaultMode })
    return { ok: true, id, resumed: true }
  }
  const repoFolder = (repo: string): string => {
    if (!repo || repo.toLowerCase() === 'kokpit') return home
    if (repo.startsWith('/')) {
      if (!existsSync(repo)) throw new ControlError(`Folder not found: ${repo}`)
      return repo
    }
    const hit = [...lastItems].sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1)).find((i) => i.repo === repo || basename(i.cwd) === repo)
    if (!hit || !existsSync(hit.cwd)) throw new ControlError(`Unknown repo "${repo}". Pass a folder path or the name of a repo a session already used.`)
    return hit.cwd
  }
  const createFromControl = async (req: NewSessionRequest) => {
    const cwd = repoFolder(req.repo)
    const s = await settings.get()
    const { tempId } = await runner.start({ cwd, prompt: req.message, title: req.name, model: s.defaultModel, effort: s.defaultEffort, mode: s.defaultMode })
    if (!req.message.trim()) return { id: tempId, name: req.name, note: 'No message was given, so Claude has not started yet and the session has no id. Send a first message from Kokpit.' }
    for (let waited = 0; waited < 30_000; waited += 250) {
      const id = runner.sessionIdFor(tempId)
      if (!id) throw new ControlError('The session stopped before it started. Open Kokpit to see why.', 500)
      if (!id.startsWith('pending-')) return { id, name: req.name }
      await new Promise((r) => setTimeout(r, 250))
    }
    return { id: tempId, name: req.name, note: 'The session is starting but has no id yet. It shows up in GET /sessions shortly.' }
  }
  const waitForId = async (tempId: string): Promise<string> => {
    for (let waited = 0; waited < 30_000; waited += 250) {
      const id = runner.sessionIdFor(tempId)
      if (!id) throw new Error('The session stopped before it started. Open it in Kokpit to see why.')
      if (!id.startsWith('pending-')) return id
      await new Promise((r) => setTimeout(r, 250))
    }
    return tempId
  }
  const schedules = new Schedules(
    join(app.getPath('userData'), 'schedules.json'),
    async (s, previous, items) => {
      if (!existsSync(s.cwd)) throw new Error(`Folder not found: ${s.cwd}`)
      const d = await settings.get()
      const turn = { model: s.model ?? d.defaultModel, effort: s.effort ?? d.defaultEffort, mode: s.mode ?? d.defaultMode }
      const prompt = items?.length ? itemPrompt(s.prompt, items) : s.prompt
      const title = items?.length === 1 && !s.reuse ? itemTitle(s.name, items[0] ?? '') : s.name
      if (previous) {
        if (runner.list().some((l) => l.sessionId === previous)) {
          await runner.send(previous, prompt)
          return previous
        }
        const item = withLive(store.items()).find((i) => i.id === previous)
        if (item?.file && item.status !== 'running' && item.status !== 'waiting' && existsSync(item.cwd)) {
          const { tempId } = await runner.start({ cwd: item.cwd, prompt, resumeId: previous, ...turn })
          return waitForId(tempId)
        }
      }
      const { tempId } = await runner.start({ cwd: s.cwd, prompt, title, ...turn })
      return waitForId(tempId)
    },
    () => {
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send('schedules:changed')
    },
    () => new Date(),
    (s) => {
      if (s.check?.kind === 'claude') return runner.check(s.cwd, s.check.prompt)
      if (s.check?.kind === 'command') return runCheckCommand(s.check.command, s.cwd)
      return Promise.resolve('')
    }
  )
  ipcMain.handle('schedules:list', () => schedules.list())
  ipcMain.handle('schedules:save', (_e, raw: unknown) => schedules.upsert(raw))
  ipcMain.handle('schedules:enable', (_e, id: unknown, enabled: unknown) => schedules.setEnabled(id, enabled))
  ipcMain.handle('schedules:delete', async (_e, id: unknown) => {
    const runs = (await schedules.list()).find((s) => s.id === id)?.runs ?? []
    const list = await schedules.remove(id)
    for (const sid of new Set(runs.flatMap((r) => (r.sessionId ? [r.sessionId] : [])))) await removeSession(sid, true).catch(() => undefined)
    return list
  })
  ipcMain.handle('schedules:runNow', (_e, id: unknown) => schedules.runNow(id))
  schedules.start()
  const control = new ControlSocket(controlFile, {
    send: sendFromControl,
    create: createFromControl,
    sessions: async () => JSON.parse(await readFile(stateFile, 'utf8').catch(() => '{"sessions":[]}')) as unknown,
    toPhone: (rawId) =>
      handToPhone(assertSessionId(rawId), {
        moving,
        onPhone: (id) => remote.has(id),
        link: (id) => remote.list().find((r) => r.sessionId === id)?.url ?? '',
        live: (id) => {
          const l = runner.list().find((x) => x.sessionId === id)
          return l ? { state: l.state, background: l.background?.length ?? 0 } : null
        },
        check: (id) => void remoteItem(id),
        interrupt: (id) => runner.interrupt(id),
        start: (id, prompt) => startRemote(id, 120, 40, prompt)
      })
  })
  void control.start().catch((err: Error) => log(`session control: ${err.message}`))
  ipcMain.handle('term:mcpLogin', (_e, name: unknown, cols: unknown, rows: unknown) => {
    if (typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(name)) throw new Error('Invalid server name')
    return terminals.start([mcpCtx().executable || 'claude', 'mcp', 'login', name], cols, rows)
  })
  ipcMain.handle('term:update', (_e, cols: unknown, rows: unknown) => {
    const cmd = updateCommand()
    if (!cmd) throw new Error('Homebrew is not installed, so Kokpit cannot update itself')
    return terminals.start(cmd, cols, rows)
  })
  let updateStatus: UpdateStatus | null = null
  let notifiedVersion = ''
  const refreshUpdate = async () => {
    const status = await checkForUpdate(app.getVersion(), app.isPackaged)
    updateStatus = status
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('update:status', status)
    if (app.isPackaged && status.hasUpdate && status.latest && status.latest !== notifiedVersion && Notification.isSupported()) {
      notifiedVersion = status.latest
      const note = new Notification({
        title: 'Kokpit update available',
        body: `${status.latest} is out (you have ${status.current}). Click to update.`
      })
      note.on('click', () => {
        const w = opts.mainWindow?.()
        if (w) focusAndNavigate(w, { page: 'about' })
      })
      note.show()
    }
    return status
  }
  const updateFirst = setTimeout(() => void refreshUpdate(), 10_000)
  const updateTick = setInterval(() => void refreshUpdate(), 4 * 3_600_000)
  ipcMain.handle('update:get', () => updateStatus ?? refreshUpdate())
  ipcMain.handle('update:check', () => refreshUpdate())
  ipcMain.handle('app:relaunch', () => {
    app.relaunch()
    app.quit()
  })
  ipcMain.handle('term:write', (_e, id: unknown, data: unknown) => terminals.write(id, data))
  ipcMain.handle('term:resize', (_e, id: unknown, cols: unknown, rows: unknown) => terminals.resize(id, cols, rows))
  ipcMain.handle('term:kill', (_e, id: unknown) => terminals.kill(id))
  ipcMain.handle('mcp:logout', (_e, name: unknown) => mcpLogout(mcpCtx(), name))
  ipcMain.handle('mcp:reconnect', (_e, name: unknown) => runner.reconnectMcp(name))
  ipcMain.handle('mcp:add', (_e, input: unknown) => mcpAdd(mcpCtx(), input))
  ipcMain.handle('mcp:desktopServers', () => desktopServers())
  ipcMain.handle('mcp:importDesktop', (_e, names: unknown) => mcpImportDesktop(mcpCtx(), names))
  ipcMain.handle('plugins:list', () => pluginList(mcpCtx()))
  ipcMain.handle('app:testSound', () => playDoneSound(app.getPath('userData'), log))
  ipcMain.handle('plugins:details', (_e, id: unknown) => pluginDetails(mcpCtx(), id))
  ipcMain.handle('plugins:updates', (_e, force: unknown) => pluginUpdates(mcpCtx(), force === true))
  ipcMain.handle('plugins:available', () => pluginAvailable(mcpCtx()))
  ipcMain.handle('plugins:install', (_e, id: unknown, scope: unknown, projectPath: unknown) => pluginInstall(mcpCtx(), id, scope, projectPath))
  ipcMain.handle('plugins:options', (_e, id: unknown) => pluginOptions(mcpCtx(), id))
  ipcMain.handle('plugins:saveOptions', (_e, id: unknown, values: unknown) => pluginSaveOptions(mcpCtx(), id, values))
  ipcMain.handle('plugins:marketplaces', () => marketplaceList(mcpCtx()))
  ipcMain.handle('plugins:marketplaceAdd', (_e, source: unknown) => marketplaceAdd(mcpCtx(), source))
  ipcMain.handle('plugins:marketplaceRemove', (_e, name: unknown) => marketplaceRemove(mcpCtx(), name))
  ipcMain.handle('plugins:marketplaceUpdate', (_e, name: unknown) => marketplaceUpdate(mcpCtx(), name))
  ipcMain.handle('plugins:act', (_e, action: unknown, id: unknown, scope: unknown, projectPath: unknown) => pluginAction(mcpCtx(), action, id, scope, projectPath))

  const library = new Library()
  let repos: LibraryRepo[] = []
  let libraryEntries: LibraryEntry[] = []
  const listLibrary = async () => {
    const listing = await library.list(home, store.usage())
    repos = listing.repos
    libraryEntries = listing.entries
    return listing
  }
  ipcMain.handle('library:list', () => listLibrary())

  const search = new SearchIndex(log)
  void refresh()
    .then(async (items) => {
      await listLibrary()
      await search.sync(items)
    })
    .catch((err: Error) => log(`initial index failed: ${err.message}`))
  ipcMain.handle('search:query', (_e, q: unknown) => {
    if (typeof q !== 'string') throw new Error('query must be a string')
    const items = withLive(store.items())
    void search.sync(items)
    const now = Date.now()
    return search.search(q.slice(0, 200), items, libraryEntries, (iso) => relativeTime(iso, now))
  })
  ipcMain.handle('library:save', (_e, absPath: unknown, body: unknown) => library.save(absPath, body, store.usage()))
  ipcMain.handle('library:delete', (_e, absPath: unknown) => library.remove(absPath))
  ipcMain.handle('library:import', (_e, kind: unknown, files: unknown) => library.import(kind, files, store.usage()))
  ipcMain.handle('library:create', (_e, input: unknown) => library.create(input as never, store.usage()))
  ipcMain.handle('library:createFile', (_e, skill: unknown, rel: unknown) => library.createSkillFile(skill, rel, store.usage()))

  let watcher: FSWatcher | null = null
  try {
    watcher = watch(PROJECTS_DIR, { recursive: true }, (_event, file) => {
      if (!file || !String(file).endsWith('.jsonl')) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => void broadcast(), 800)
    })
    watcher.on('error', (err) => log(`session watcher stopped: ${err.message}`))
  } catch (err) {
    log(`cannot watch ${PROJECTS_DIR}: ${(err as Error).message}`)
  }

  const tick = setInterval(() => void broadcast(), 30_000)

  const integrations = new Integrations(new Secrets(join(app.getPath('userData'), 'secrets.json')))
  ipcMain.handle('integrations:status', () => integrations.status())
  ipcMain.handle('integrations:connectJira', (_e, input: unknown) => integrations.connectJira(input))
  ipcMain.handle('integrations:connectGithub', (_e, input: unknown) => integrations.connectGithub(input))
  ipcMain.handle('integrations:disconnect', (_e, id: unknown) => integrations.disconnect(id))
  ipcMain.handle('integrations:connectGoogle', (_e, input: unknown) => integrations.connectGoogle(input, (url) => void shell.openExternal(url)))
  ipcMain.handle('calendar:events', (_e, range: unknown, offset: unknown) => integrations.calendar(range, offset))
  const meetingsSent = new Set<string>()
  const meetingPoll = setInterval(() => {
    void settings.get().then(async (s) => {
      if (s.menuBar && s.menuBarMeetings)
        void integrations
          .status()
          .then((list) => (list.some((c) => c.id === 'google' && c.status !== 'disconnected') ? integrations.calendar('day') : null))
          .then((events) => opts.onMeetings?.(events, s.meetingReminderMinutes))
          .catch(() => undefined)
      else opts.onMeetings?.(null, s.meetingReminderMinutes)
      if (!s.notifyEnabled || !s.notify.meetingSoon || !Notification.isSupported()) return
      const events = await integrations.upcoming().catch(() => [])
      if (meetingsSent.size > 500) meetingsSent.clear()
      for (const n of meetingNotices(events, Date.now(), meetingsSent, s.meetingReminderMinutes)) {
        const note = new Notification({ title: n.title, body: n.body })
        note.on('click', () => {
          if (n.url) return void shell.openExternal(n.url)
          const w = opts.mainWindow?.()
          if (!w) return
          w.show()
          w.focus()
          w.webContents.send('app:navigate', { page: 'calendar' })
        })
        note.show()
      }
    })
  }, 15_000)
  ipcMain.handle('jira:issues', (_e, force: unknown) => integrations.issues(force === true))
  ipcMain.handle('github:prs', (_e, key: unknown) => integrations.pullRequests(key))
  ipcMain.handle('jira:issue', (_e, key: unknown) => integrations.issue(key))
  ipcMain.handle('jira:comment', (_e, key: unknown, text: unknown) => integrations.addJiraComment(key, text))
  ipcMain.handle('github:mine', async (_e, force: unknown) => integrations.myPullRequests((await settings.get()).includeDraftReviews, force === true ? 0 : 45_000))
  integrations.onPullRequests = watchPrs
  let prPolledAt = 0
  const prPoll = setInterval(() => {
    void settings.get().then((s) => {
      const wanted = s.notifyEnabled && (s.notify.prChecksFailed || s.notify.prChangesRequested || s.notify.prReviewRequested)
      if (!wanted || Date.now() - prPolledAt < s.githubRefreshMinutes * 60_000 - 5_000) return
      prPolledAt = Date.now()
      integrations.myPullRequests(s.includeDraftReviews).catch(() => undefined)
    })
  }, 60_000)
  ipcMain.handle('app:testNotification', () =>
    showNotices([{ event: 'sessionDone', title: 'Kokpit notifications are on', body: 'You will see alerts like this one.', target: { page: 'overview' } }], true)
  )
  ipcMain.handle('github:counts', async () => integrations.myPullRequestCounts((await settings.get()).includeDraftReviews))
  ipcMain.handle('github:prsByUrl', (_e, urls: unknown) => integrations.pullRequestsByUrl(urls))

  ipcMain.handle('settings:get', () => settings.get())
  // The phone gets the new-session defaults and session tags, not paths or the rest of the settings.
  const phoneSettings = (s: KokpitSettings) => ({
    defaultModel: s.defaultModel,
    defaultEffort: s.defaultEffort,
    defaultMode: s.defaultMode,
    sessionTags: s.sessionTags,
    sessionTagOf: s.sessionTagOf
  })
  const applySettings = async (patch: unknown) => {
    const next = await settings.update(patch, (candidate) => ensureAssistantHome(assistantHome(candidate.assistantHome)))
    opts.onSettings?.(next)
    phone.emit('settings:changed', phoneSettings(next))
    await phone.apply(next.mobileAccess).catch((err: Error) => log(`phone access: ${err.message}`))
    void broadcast()
    claudeExecutable = next.claudeExecutable
    const oldHome = home
    home = assistantHome(next.assistantHome)
    if (home !== oldHome && repliesKnown) {
      if (existsSync(oldHome)) void syncReplyCommands(oldHome, []).catch((err: Error) => log(`quick reply commands: ${err.message}`))
      syncReplies()
    }
    return next
  }
  ipcMain.handle('settings:update', (_e, patch: unknown) => applySettings(patch))
  phoneHandlers.set('settings:get', async () => phoneSettings(await settings.get()))
  // The phone can only change session tags. The settings parser drops unknown tags and bad ids.
  phoneHandlers.set('settings:update', async (patch: unknown) => {
    const saved = await applySettings({ sessionTagOf: phoneTagPatch((await settings.get()).sessionTagOf, patch) })
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('settings:changed', saved)
    return phoneSettings(saved)
  })
  phoneHandlers.set('remote:list', () => [])
  // Quick replies live in the desktop window's storage; it sends them here so the phone can show them too.
  let quickReplies: { title: string; message: string }[] = []
  let repliesKnown = false
  // Each quick reply is also a `/kokpit:<name>` command, for Remote Control where Kokpit's buttons are not shown.
  const syncReplies = () => {
    if (repliesKnown && existsSync(home)) void syncReplyCommands(home, quickReplies).catch((err: Error) => log(`quick reply commands: ${err.message}`))
  }
  phoneHandlers.set('quickReplies:get', () => quickReplies)
  const onQuickReplies = (_e: unknown, list: unknown) => {
    if (!Array.isArray(list)) return
    quickReplies = list
      .filter((r): r is { title: string; message: string } => typeof r?.title === 'string' && typeof r?.message === 'string')
      .slice(0, 12)
      .map((r) => ({ title: r.title.slice(0, 30), message: r.message.slice(0, 4000) }))
    repliesKnown = true
    syncReplies()
  }
  ipcMain.on('mobile:quickReplies', onQuickReplies)
  ipcMain.handle('mobile:status', () => phone.status())
  ipcMain.handle('mobile:resetToken', async () => {
    await phone.resetToken()
    return phone.status()
  })
  ipcMain.handle('settings:export', async (e, ui: unknown) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const day = new Date().toISOString().slice(0, 10)
    const options = { title: 'Export Kokpit settings', defaultPath: join(app.getPath('downloads'), `kokpit-settings-${day}.json`), filters: [{ name: 'JSON', extensions: ['json'] }] }
    const res = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
    if (res.canceled || !res.filePath) return null
    await writeFile(res.filePath, buildExport(await settings.get(), ui), 'utf8')
    return res.filePath
  })
  ipcMain.handle('settings:import', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const options = { title: 'Import Kokpit settings', properties: ['openFile' as const], filters: [{ name: 'JSON', extensions: ['json'] }] }
    const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    const file = res.filePaths[0]
    if (res.canceled || !file) return null
    if ((await stat(file)).size > MAX_IMPORT_BYTES) throw new Error('This file is too large to be a Kokpit settings file')
    const parsed = parseImport(await readFile(file, 'utf8'), await settings.get())
    return { settings: await applySettings(parsed.settings), ui: parsed.ui, skipped: parsed.skipped }
  })
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    dataDir: app.getPath('userData'),
    projectsDir: PROJECTS_DIR,
    packaged: app.isPackaged,
    bundledClaude,
    assistantHome: home
  }))
  ipcMain.handle('app:openFolder', (_e, which: unknown) => {
    const target = which === 'data' ? app.getPath('userData') : which === 'projects' ? PROJECTS_DIR : which === 'assistant' ? home : null
    if (!target) throw new Error('unknown folder')
    return shell.openPath(target)
  })
  ipcMain.handle('app:doctor', () =>
    runDoctor({
      executable: claudeExecutable || (bundledClaude && existsSync(bundledClaude) ? bundledClaude : undefined),
      home,
      connections: () => integrations.status()
    })
  )
  ipcMain.handle('app:stopLeftovers', () => stopLeftovers())
  let plan: { at: number; promise: Promise<PlanUsage> } | null = null
  const readPlan = (maxAgeMs: number): Promise<PlanUsage> => {
    if (plan && Date.now() - plan.at < maxAgeMs) return plan.promise
    const promise = planUsage(claudeExecutable || (bundledClaude && existsSync(bundledClaude) ? bundledClaude : undefined))
    plan = { at: Date.now(), promise }
    promise.then((u) => opts.onPlanUsage?.(u)).catch(() => {
      if (plan?.promise === promise) plan = null
    })
    return promise
  }
  ipcMain.handle('app:planUsage', () => readPlan(60_000))
  const onUnread = (_e: unknown, list: unknown) => {
    if (!Array.isArray(list)) return
    const clean = list
      .filter((x): x is { id: string; title: string } => !!x && typeof x.id === 'string' && typeof x.title === 'string')
      .slice(0, 50)
      .map((x) => ({ id: x.id.slice(0, 100), title: x.title.slice(0, 200) }))
    unreadIds = new Set(clean.map((x) => x.id))
    saveState()
    opts.onUnread?.(clean)
  }
  ipcMain.on('tray:unread', onUnread)
  const onPinned = (_e: unknown, ids: unknown) => {
    if (!Array.isArray(ids)) return
    pinnedIds = new Set(ids.filter((x): x is string => typeof x === 'string').slice(0, 200).map((x) => x.slice(0, 100)))
    saveState()
  }
  ipcMain.on('sessions:pinned', onPinned)
  ipcMain.handle('tray:refreshUsage', () => readPlan(5_000))
  const pollPlan = () =>
    void settings.get().then((s) => {
      if (s.menuBar) readPlan(0).catch(() => undefined)
    })
  const planFirst = setTimeout(pollPlan, 15_000)
  const planTick = setInterval(pollPlan, 10 * 60_000)
  let stopAwake: (() => void) | null = null
  ipcMain.handle('app:keepAwake', (_e, on: unknown) => {
    if (on === true && stopAwake === null) {
      if (process.platform === 'darwin') {
        stopAwake = caffeinate(() => {
          stopAwake = null
        })
      } else {
        const id = powerSaveBlocker.start('prevent-display-sleep')
        stopAwake = () => powerSaveBlocker.stop(id)
      }
    }
    if (on === false && stopAwake !== null) {
      stopAwake()
      stopAwake = null
    }
    return stopAwake !== null
  })
  ipcMain.handle('sessions:rebuild', async () => {
    await rm(join(app.getPath('userData'), 'session-index.json'), { force: true })
    store.reset()
    const items = await refresh()
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('sessions:changed', items)
    phone.emit('sessions:changed', items)
    return true
  })
  ipcMain.handle('dialog:pickFiles', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const res = win
      ? await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] })
      : await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] })
    return res.canceled ? [] : res.filePaths
  })

  phoneHandle('runner:list', () => runner.list())
  phoneHandle('runner:start', (_e, req: unknown) => {
    notOnPhone((req as { resumeId?: unknown } | null)?.resumeId)
    return runner.start(req as never)
  })
  phoneHandle('runner:send', (_e, id: unknown, text: unknown, images: unknown, settings: unknown) => {
    notOnPhone(id)
    return runner.send(id, text, images, settings)
  })
  phoneHandle('runner:respond', (_e, id: unknown, requestId: unknown, decision: unknown, note: unknown, answers: unknown) =>
    runner.respond(id, requestId, decision, note, answers)
  )
  phoneHandle('runner:interrupt', (_e, id: unknown) => runner.interrupt(id))
  phoneHandle('runner:restart', (_e, id: unknown, idle: unknown) => {
    notOnPhone(id)
    return runner.restart(id, idle)
  })
  phoneHandle('runner:stopTask', (_e, id: unknown, taskId: unknown) => runner.stopTask(id, taskId))
  phoneHandle('runner:commands', (_e, cwd: unknown) => runner.commands(cwd))
  phoneHandle('runner:models', () => runner.models())
  phoneHandle('runner:cancelQueued', (_e, id: unknown, uuid: unknown) => runner.cancelQueued(id, uuid))
  phoneHandle('runner:rewindFiles', (_e, id: unknown, cwd: unknown, uuid: unknown, dryRun: unknown) => runner.rewindFiles(id, cwd, uuid, dryRun))
  ipcMain.handle('shell:run', (_e, cwd: unknown, command: unknown) => runShell(cwd, command))
  ipcMain.handle('memory:append', (_e, target: unknown, cwd: unknown, note: unknown) => appendMemory(target, cwd, note))
  phoneHandle('files:mention', async (_e, cwd: unknown, query: unknown) => rankFiles(await listFiles(cwd), typeof query === 'string' ? query.slice(0, 200) : ''))
  phoneHandle('runner:setMode', (_e, id: unknown, mode: unknown) => runner.setMode(id, mode))

  return () => {
    clearInterval(tick)
    clearTimeout(updateFirst)
    clearInterval(updateTick)
    clearInterval(prPoll)
    clearInterval(meetingPoll)
    clearTimeout(planFirst)
    ipcMain.removeListener('tray:unread', onUnread)
    ipcMain.removeListener('sessions:pinned', onPinned)
    ipcMain.removeListener('mobile:quickReplies', onQuickReplies)
    ipcMain.removeHandler('mobile:status')
    ipcMain.removeHandler('mobile:resetToken')
    void phone.dispose()
    void control.dispose()
    schedules.dispose()
    clearInterval(planTick)
    if (timer) clearTimeout(timer)
    watcher?.close()
    ipcMain.removeHandler('sessions:list')
    ipcMain.removeHandler('sessions:detail')
    for (const ch of ['library:list', 'library:save', 'library:create', 'library:createFile', 'library:import', 'library:delete', 'search:query', 'runner:list', 'runner:start', 'runner:send', 'runner:respond', 'runner:interrupt', 'runner:commands', 'runner:models', 'runner:cancelQueued', 'runner:rewindFiles', 'files:mention', 'shell:run', 'memory:append', 'runner:setMode', 'integrations:status', 'integrations:connectJira', 'integrations:connectGithub', 'integrations:connectGoogle', 'calendar:events', 'integrations:disconnect', 'jira:issues', 'jira:issue', 'github:prs', 'app:user', 'github:prsByUrl', 'settings:get', 'settings:update', 'settings:export', 'settings:import', 'app:info', 'app:openFolder', 'app:keepAwake', 'app:doctor', 'app:planUsage', 'tray:refreshUsage', 'app:testNotification', 'sessions:rebuild', 'dialog:pickFiles', 'jira:comment', 'github:mine', 'github:counts', 'sessions:rename', 'sessions:delete', 'sessions:subagent', 'sessions:workflow', 'sessions:taskOutput', 'sessions:gateAsk', 'sessions:toolImage', 'runner:stopTask', 'mcp:status', 'mcp:remove', 'mcp:logout', 'mcp:add', 'mcp:desktopServers', 'mcp:importDesktop', 'term:mcpLogin', 'term:update', 'update:get', 'update:check', 'app:relaunch', 'term:write', 'term:resize', 'term:kill', 'remote:list', 'remote:attach', 'remote:stop', 'remote:start', 'plugins:list', 'plugins:details', 'plugins:act', 'plugins:updates', 'plugins:available', 'plugins:install', 'plugins:options', 'plugins:saveOptions', 'plugins:marketplaces', 'plugins:marketplaceAdd', 'plugins:marketplaceRemove', 'plugins:marketplaceUpdate', 'app:testSound', 'mcp:reconnect', 'runner:restart', 'term:shell', 'runner:btw', 'runner:fork', 'changes:diff', 'changes:fullFile', 'changes:openInEditor', 'app:stopLeftovers', 'schedules:list', 'schedules:save', 'schedules:enable', 'schedules:delete', 'schedules:runNow'])
      ipcMain.removeHandler(ch)
    stopAwake?.()
    runner.dispose()
    terminals.dispose()
  }
}
