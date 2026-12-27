import type { LiveSession, PendingAsk, RunnerEvent, StartSession } from '@shared/runner'
import type { DetailFile, DetailStep, DetailTurn, SessionDetailData } from '@shared/sessionDetail'
import type { SessionIndexItem } from '@shared/sessionIndex'

type Api = NonNullable<Window['kokpit']>

const HOME = '/Users/me'
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()

function item(id: string, p: Partial<SessionIndexItem> & Pick<SessionIndexItem, 'title' | 'cwd' | 'status' | 'sub'>, min: number): SessionIndexItem {
  return {
    id,
    file: '',
    repo: p.cwd.split('/').pop() ?? '',
    branch: 'main',
    jira: '',
    prNumber: null,
    prUrl: '',
    startedAt: ago(min + 20),
    lastAt: ago(min),
    costUsd: 0.4,
    costComplete: true,
    model: 'claude-opus-5-5',
    mode: 'default',
    headless: false,
    ...p
  }
}

// Made-up preview data only; nothing here comes from a real machine.
const SESSIONS: SessionIndexItem[] = [
  item('m1', { title: 'Speed up the test suite', cwd: `${HOME}/code/todo-app`, status: 'waiting', sub: 'Wants to run npm test -- --runInBand', branch: 'perf/tests' }, 2),
  item('m2', { title: 'Add dark mode to the settings page', cwd: `${HOME}/code/web-app`, status: 'waiting', sub: 'Asked: follow the system theme or add a switch?', branch: 'feat/dark-mode' }, 6),
  item('m3', { title: 'Clean up old build folders', cwd: `${HOME}/code/web-app`, status: 'running', sub: 'Running du -sh dist build .cache' }, 0),
  item('m4', { title: 'Fix the failing deploy', cwd: `${HOME}/code/api-server`, status: 'error', sub: 'API Error: 429 Too Many Requests' }, 48),
  item('m5', { title: 'Explain the auth middleware', cwd: `${HOME}/code/api-server`, status: 'done', sub: 'It checks the session cookie, then the API key header' }, 95),
  item('m6', { title: 'Write the release notes', cwd: `${HOME}/code/docs-site`, status: 'done', sub: 'Release notes written for 2.4.0' }, 60 * 20),
  item('m7', { title: 'Update dependencies', cwd: `${HOME}/code/todo-app`, status: 'done', sub: '12 packages updated, all tests pass' }, 60 * 26)
]

const userTurn = (text: string): DetailTurn => ({ kind: 'user', text })
const claudeTurn = (text: string, steps: DetailStep[] = []): DetailTurn => ({
  kind: 'claude',
  steps,
  parts: [...(steps.length ? [{ kind: 'steps' as const, steps }] : []), { kind: 'text' as const, text }]
})

const TURNS: Record<string, DetailTurn[]> = {
  m1: [
    userTurn('The test suite takes four minutes. Find out why and make it faster.'),
    claudeTurn('Most of the time goes into **one slow setup file** that runs before every test. Next I will run the suite in one process to measure it.', [
      { kind: 'read', label: 'Read', target: 'test/setup.ts', state: 'done' },
      { kind: 'search', label: 'Search', target: 'beforeEach', meta: '4 matches', state: 'done' }
    ])
  ],
  m2: [
    userTurn('Add dark mode to the settings page.'),
    claudeTurn('The colors already come from CSS variables, so dark mode is mostly a second set of values. One choice is left for you.')
  ],
  m3: [
    userTurn('The disk is almost full, clean up old build folders.'),
    { kind: 'claude', steps: [], parts: [{ kind: 'steps', steps: [
      { kind: 'command', label: 'Run', target: 'df -h /', state: 'done' },
      { kind: 'command', label: 'Run', target: 'du -sh dist build .cache', state: 'running' }
    ] }] }
  ],
  m4: [
    userTurn('The deploy failed this morning, check why.'),
    { kind: 'note', text: 'API Error: 429 Too Many Requests', tone: 'error' }
  ],
  m5: [userTurn('How does the auth middleware work?'), claudeTurn('**Two checks.** It reads the session cookie first, and falls back to the API key header for scripts.')],
  m6: [userTurn('Write the release notes for 2.4.0.'), claudeTurn('Release notes written. Three features and five fixes, grouped by area.')],
  m7: [userTurn('Update the dependencies.'), claudeTurn('12 packages updated. I ran the tests after each major bump, all pass.')]
}

const FILES: Record<string, DetailFile[]> = {
  m1: [
    {
      path: 'test/setup.ts',
      change: 'M',
      add: 4,
      del: 3,
      test: true,
      lines: [
        { o: '', n: '', sign: '@', t: '@@ -1,9 +1,10 @@' },
        { o: 1, n: 1, sign: ' ', t: "import { beforeAll, beforeEach } from 'vitest'" },
        { o: 2, n: 2, sign: ' ', t: "import { createDb } from '../src/db'" },
        { o: 3, n: 3, sign: ' ', t: '' },
        { o: 4, n: '', sign: '-', t: 'beforeEach(async () => {' },
        { o: 5, n: '', sign: '-', t: '  await createDb({ seed: true })' },
        { o: 6, n: '', sign: '-', t: '})' },
        { o: '', n: 4, sign: '+', t: '// One database for the whole run; each test rolls back its own changes.' },
        { o: '', n: 5, sign: '+', t: 'beforeAll(async () => {' },
        { o: '', n: 6, sign: '+', t: '  await createDb({ seed: true })' },
        { o: '', n: 7, sign: '+', t: '})' }
      ]
    },
    {
      path: 'package.json',
      change: 'M',
      add: 1,
      del: 1,
      test: false,
      lines: [
        { o: '', n: '', sign: '@', t: '@@ -6,3 +6,3 @@' },
        { o: 6, n: '', sign: '-', t: '    "test": "vitest run",' },
        { o: '', n: 6, sign: '+', t: '    "test": "vitest run --pool threads",' },
        { o: 7, n: 7, sign: ' ', t: '    "lint": "eslint ."' }
      ]
    }
  ]
}

const ask = (sessionId: string, p: Omit<PendingAsk, 'sessionId' | 'createdAt' | 'requestId'>, min: number): PendingAsk => ({
  ...p,
  sessionId,
  requestId: `${sessionId}-ask`,
  createdAt: ago(min)
})

const PENDING: Record<string, PendingAsk[]> = {
  m1: [
    ask('m1', { toolName: 'Bash', title: 'Run a command', detail: 'npm test -- --runInBand', input: {}, canAlwaysAllow: true }, 2)
  ],
  m2: [
    ask('m2', {
      toolName: 'AskUserQuestion',
      title: 'Question',
      detail: '',
      canAlwaysAllow: false,
      input: {
        questions: [
          {
            question: 'Should dark mode follow the system theme or have its own switch?',
            header: 'Theme',
            options: [
              { label: 'Follow the system', description: 'Switches with the operating system setting' },
              { label: 'Add a switch', description: 'A light / dark / system choice in settings' }
            ]
          }
        ]
      }
    }, 6)
  ]
}

export function mockApi(): Api {
  const sessions = SESSIONS.map((s) => ({ ...s }))
  const turns: Record<string, DetailTurn[]> = structuredClone(TURNS)
  const live = new Map<string, LiveSession>()
  for (const s of sessions)
    if (s.status === 'waiting' || s.status === 'running')
      live.set(s.id, { sessionId: s.id, title: s.title, cwd: s.cwd, state: s.status, model: s.model, mode: 'default', costUsd: s.costUsd, pending: PENDING[s.id] ?? [], startedAt: s.startedAt })

  const sessionListeners = new Set<(items: SessionIndexItem[]) => void>()
  const runnerListeners = new Set<(e: RunnerEvent) => void>()
  const emit = (e: RunnerEvent) => runnerListeners.forEach((cb) => cb(e))

  const update = (id: string, patch: Partial<SessionIndexItem>, state?: LiveSession['state']) => {
    const s = sessions.find((x) => x.id === id)
    if (s) Object.assign(s, patch, { lastAt: new Date().toISOString() })
    const l = live.get(id)
    if (l && state) {
      l.state = state
      emit({ type: 'state', session: { ...l } })
    }
    sessionListeners.forEach((cb) => cb(sessions.map((x) => ({ ...x }))))
  }

  // Streams a canned answer word by word so the page shows a running turn.
  const answer = (id: string, text: string) => {
    update(id, { status: 'running', sub: 'Thinking…' }, 'running')
    const words = text.split(' ')
    let n = 0
    const t = setInterval(() => {
      n += 2
      emit({ type: 'partial', sessionId: id, text: words.slice(0, n).join(' ') })
      if (n < words.length) return
      clearInterval(t)
      emit({ type: 'partial', sessionId: id, text: '' })
      turns[id]?.push(claudeTurn(text))
      update(id, { status: 'done', sub: text.replaceAll('**', '') }, 'idle')
    }, 120)
  }

  const none = () => () => {}
  const settings = {
    defaultEffort: 'high',
    defaultMode: 'default',
    sessionTags: [
      { id: 't1', name: 'urgent', color: 'red' },
      { id: 't2', name: 'review', color: 'blue' }
    ],
    sessionTagOf: { m1: ['t1'], m4: ['t1', 't2'] } as Record<string, string[]>
  }
  const api = {
    settings: {
      get: async () => ({ ...settings }),
      update: async (patch: { sessionTagOf?: Record<string, string[]> }) => {
        for (const [id, ids] of Object.entries(patch.sessionTagOf ?? {})) settings.sessionTagOf[id] = ids
        return { ...settings }
      },
      onChanged: none
    },
    remote: { list: async () => [], onChanged: none },
    mentionFiles: async () => [],
    listSessions: async () => sessions.map((s) => ({ ...s })),
    onSessionsChanged: (cb: (items: SessionIndexItem[]) => void) => {
      sessionListeners.add(cb)
      return () => sessionListeners.delete(cb)
    },
    sessionDetail: async (id: string): Promise<SessionDetailData> => {
      const s = sessions.find((x) => x.id === id)
      if (!s) throw new Error('Session not found')
      return {
        id,
        header: { title: s.title, status: s.status, elapsed: '24m', cost: `$${s.costUsd.toFixed(2)}`, repo: s.repo, branch: s.branch, context: { used: 31_000, window: 200_000 } },
        turns: turns[id] ?? [],
        earlierCount: 0,
        model: 'Opus 5.5',
        running: s.status === 'running',
        files: FILES[id] ?? [],
        filesSource: FILES[id] ? 'transcript' : 'none',
        filesRoot: null,
        diffRoot: null,
        diffSource: null
      }
    },
    runner: {
      list: async () => [...live.values()].map((l) => ({ ...l })),
      onEvent: (cb: (e: RunnerEvent) => void) => {
        runnerListeners.add(cb)
        return () => runnerListeners.delete(cb)
      },
      send: async (id: string, text: string) => {
        turns[id]?.push(userTurn(text))
        answer(id, `Got it. I will **${text.toLowerCase().replace(/[.!?]$/, '')}** and report back here when it is done.`)
        return 'uuid'
      },
      start: async (req: StartSession) => {
        const id = req.resumeId ?? `m${sessions.length + 1}`
        if (!req.resumeId) sessions.unshift(item(id, { title: req.prompt.slice(0, 60), cwd: req.cwd, status: 'running', sub: 'Starting…' }, 0))
        live.set(id, { sessionId: id, cwd: req.cwd, state: 'running', model: 'claude-opus-5-5', mode: 'default', costUsd: 0, pending: [], startedAt: new Date().toISOString() })
        turns[id] = [...(turns[id] ?? []), userTurn(req.prompt)]
        answer(id, 'Started. I am looking at the folder first, then I will come back with a plan.')
        return { tempId: id }
      },
      respond: async (id: string, _requestId: string, decision: string) => {
        const l = live.get(id)
        if (l) l.pending = []
        if (decision === 'deny') {
          turns[id]?.push({ kind: 'note', text: 'You denied the request. Claude stopped.' })
          update(id, { status: 'done', sub: 'Stopped' }, 'idle')
          return
        }
        answer(id, 'Done. The suite now takes **48 seconds** instead of **4 minutes**, and every test still passes.')
      },
      models: async () => [
        { id: 'claude-opus-5-5', label: 'Opus 5.5' },
        { id: 'claude-sonnet-5-6', label: 'Sonnet 5.6' },
        { id: 'claude-haiku-5-5', label: 'Haiku 5.5' }
      ],
      commands: async () => [{ name: 'compact', description: 'Summarize the conversation so far', argumentHint: '' }],
      setMode: async () => {},
      restart: async (id: string) => {
        update(id, { status: 'done', sub: 'Restarted' }, 'idle')
        return { tempId: id }
      },
      cancelQueued: async () => true,
      stopTask: async () => {},
      interrupt: async (id: string) => {
        update(id, { status: 'done', sub: 'Stopped' }, 'idle')
        return { cancelled: [] }
      }
    }
  }
  return api as unknown as Api
}
