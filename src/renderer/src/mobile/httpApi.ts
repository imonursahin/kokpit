import type { SessionIndexItem } from '@shared/sessionIndex'
import type { LiveSession, RunnerEvent } from '@shared/runner'
import { saveReplies, type QuickReply } from '@/data/quickReplies'

type Api = NonNullable<Window['kokpit']>

const TOKEN_KEY = 'kokpit.mobileToken'

/** The pairing link carries the token in the fragment; keep it and take it out of the address bar. */
export function readToken(): string {
  const fromLink = new URLSearchParams(location.hash.slice(1)).get('k')
  if (fromLink) {
    localStorage.setItem(TOKEN_KEY, fromLink)
    history.replaceState(null, '', location.pathname)
    return fromLink
  }
  return localStorage.getItem(TOKEN_KEY) ?? ''
}

/** A home screen app on iOS has its own storage and cannot be opened from the QR code, so it takes a pasted link. */
export function pairWith(link: string): boolean {
  const token = new URLSearchParams(link.split('#')[1] ?? '').get('k')?.trim()
  if (!token) return false
  localStorage.setItem(TOKEN_KEY, token)
  return true
}

/** Only drop our own token: another tab may already hold a newer one. */
export const forgetToken = (token: string) => {
  if (localStorage.getItem(TOKEN_KEY) === token) localStorage.removeItem(TOKEN_KEY)
}

export class Unpaired extends Error {}

/** Calls the desktop handlers through the Mac and keeps one event stream open for live updates. */
export function httpApi(token: string, on: { unpaired: () => void; connected: (up: boolean) => void }): Api {
  const auth = { Authorization: `Bearer ${token}` }
  const listeners = new Map<string, Set<(payload: never) => void>>()
  const listen = <T>(channel: string, cb: (payload: T) => void) => {
    const set = listeners.get(channel) ?? new Set()
    set.add(cb as (payload: never) => void)
    listeners.set(channel, set)
    return () => void set.delete(cb as (payload: never) => void)
  }
  const dispatch = (channel: string, payload: unknown) => {
    for (const cb of listeners.get(channel) ?? []) cb(payload as never)
  }
  // Live sessions the page knows about, so a resync can tell it which ones ended while the phone was away.
  const live = new Set<string>()

  const call = async <T>(channel: string, ...args: unknown[]): Promise<T> => {
    const res = await fetch('/api/call', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ channel, args }) })
    if (res.status === 401) {
      on.unpaired()
      throw new Unpaired('This phone is not paired')
    }
    const body = (await res.json().catch(() => ({}))) as { value?: T; error?: string }
    if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`)
    return body.value as T
  }

  // Events sent while the stream was down are gone; after every (re)connect bring the page up to date.
  const resync = async () => {
    const [items, list, settings] = await Promise.all([call<SessionIndexItem[]>('sessions:list'), call<LiveSession[]>('runner:list'), call('settings:get')])
    dispatch('sessions:changed', items)
    dispatch('settings:changed', settings)
    const now = new Set(list.map((s) => s.sessionId))
    for (const id of live)
      if (!now.has(id)) {
        live.delete(id)
        dispatch('runner:event', { type: 'ended', sessionId: id })
      }
    for (const session of list) {
      live.add(session.sessionId)
      dispatch('runner:event', { type: 'state', session })
    }
  }

  let stream: AbortController | null = null
  let retry = 1000
  const connect = async () => {
    stream?.abort()
    const ctl = new AbortController()
    stream = ctl
    try {
      const res = await fetch('/api/events', { headers: auth, signal: ctl.signal })
      if (res.status === 401) return on.unpaired()
      if (!res.ok || !res.body) throw new Error(`events ${res.status}`)
      on.connected(true)
      retry = 1000
      void resync().catch(() => {})
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      let buf = ''
      for (;;) {
        // The Mac pings every 25 s; silence longer than that means the network changed under a dead connection.
        const stale = setTimeout(() => ctl.abort('stale'), 60_000)
        const { value, done } = await reader.read().finally(() => clearTimeout(stale))
        if (done) break
        buf += value
        let cut: number
        while ((cut = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, cut)
          buf = buf.slice(cut + 2)
          if (!block.startsWith('data: ')) continue
          const { channel, payload } = JSON.parse(block.slice(6)) as { channel: string; payload: RunnerEvent }
          if (channel === 'runner:event' && payload.type === 'state') live.add(payload.session.sessionId)
          if (channel === 'runner:event' && payload.type === 'ended') live.delete(payload.sessionId)
          if (channel === 'runner:event' && payload.type === 'started') live.delete(payload.tempId)
          dispatch(channel, payload)
        }
      }
    } catch {
      if (ctl.signal.aborted && ctl.signal.reason !== 'stale') return
    }
    if (stream !== ctl) return
    on.connected(false)
    setTimeout(() => stream === ctl && void connect(), retry)
    retry = Math.min(retry * 2, 15_000)
  }
  // iOS suspends the page in the background and drops the stream; reconnect when it comes back.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void connect()
  })
  void connect()
  void call<QuickReply[]>('quickReplies:get')
    .then((list) => saveReplies(list ?? []))
    .catch(() => {})

  const api = {
    platform: 'web',
    listSessions: () => call<SessionIndexItem[]>('sessions:list'),
    onSessionsChanged: (cb: (items: SessionIndexItem[]) => void) => listen('sessions:changed', cb),
    sessionDetail: (id: string, maxTurns?: number) => call('sessions:detail', id, maxTurns),
    subagentDetail: (id: string, agentId: string) => call('sessions:subagent', id, agentId),
    workflowRun: (id: string, runId: string) => call('sessions:workflow', id, runId),
    taskOutput: (id: string, taskId: string) => call('sessions:taskOutput', id, taskId),
    gateAsk: (id: string) => call('sessions:gateAsk', id),
    toolImage: (id: string, toolUseId: string, index: number) => call('sessions:toolImage', id, toolUseId, index),
    renameSession: (id: string, title: string) => call('sessions:rename', id, title),
    mentionFiles: (cwd: string, query: string) => call('files:mention', cwd, query),
    // The Mac answers with the new-session defaults and session tags only, and update takes only tags.
    settings: {
      get: () => call('settings:get'),
      update: (patch: unknown) => call('settings:update', patch),
      onChanged: (cb: (s: never) => void) => listen('settings:changed', cb)
    },
    remote: { list: async () => [], onChanged: () => () => {} },
    // Quick replies come from the Mac; the phone keeps a copy and never sends them back.
    mobile: { setQuickReplies: () => {} },
    runner: {
      list: () =>
        call<LiveSession[]>('runner:list').then((list) => {
          for (const s of list) live.add(s.sessionId)
          return list
        }),
      start: (req: unknown) => call('runner:start', req),
      send: (id: string, text: string, images?: unknown, settings?: unknown) => call('runner:send', id, text, images, settings),
      respond: (id: string, requestId: string, decision: string, note?: string, answers?: unknown) => call('runner:respond', id, requestId, decision, note, answers),
      interrupt: (id: string) => call('runner:interrupt', id),
      restart: (id: string, idle?: unknown) => call('runner:restart', id, idle),
      stopTask: (id: string, taskId: string) => call('runner:stopTask', id, taskId),
      commands: (cwd: string) => call('runner:commands', cwd),
      models: () => call('runner:models'),
      cancelQueued: (id: string, uuid: string) => call('runner:cancelQueued', id, uuid),
      rewindFiles: (id: string, cwd: string, uuid: string, dryRun: boolean) => call('runner:rewindFiles', id, cwd, uuid, dryRun),
      setMode: (id: string, mode: string) => call('runner:setMode', id, mode),
      fork: (id: string, req: unknown) => call('runner:fork', id, req),
      btw: (id: string, cwd: string, question: string) => call('runner:btw', id, cwd, question),
      onEvent: (cb: (e: RunnerEvent) => void) => listen('runner:event', cb)
    }
  }
  return withFallback(api, '') as unknown as Api
}

/**
 * Anything the desktop page reaches for that the phone does not offer (file picker, terminal, Jira…)
 * fails with a clear message instead of crashing on undefined. Subscriptions get a no-op unsubscribe.
 * Proxies are cached: hooks keep `window.kokpit.runner` in effect deps, so it must stay the same object.
 */
const missingCache = new Map<string, unknown>()
function missing(name: string): unknown {
  const hit = missingCache.get(name)
  if (hit) return hit
  const last = name.split('.').pop() ?? ''
  const fn = /^on[A-Z]/.test(last) ? () => () => {} : () => Promise.reject(new Error(`${name} is not available on the phone`))
  const proxy = new Proxy(fn, { get: (_t, k) => (typeof k === 'string' && k !== 'then' ? missing(`${name}.${k}`) : undefined) })
  missingCache.set(name, proxy)
  return proxy
}

const wrapped = new WeakMap<object, object>()
export function withFallback<T extends object>(obj: T, prefix: string): T {
  const hit = wrapped.get(obj)
  if (hit) return hit as T
  const proxy = new Proxy(obj, {
    get(target, key, receiver) {
      if (typeof key !== 'string' || key === 'then') return Reflect.get(target, key, receiver)
      if (!(key in target)) return missing(`${prefix}${key}`)
      const v = Reflect.get(target, key, receiver)
      return v && typeof v === 'object' && !Array.isArray(v) ? withFallback(v as object, `${prefix}${key}.`) : v
    }
  })
  wrapped.set(obj, proxy)
  return proxy
}
