import { afterEach, expect, test, vi } from 'vitest'
import { forgetToken, httpApi, pairWith, withFallback } from './httpApi'

const memoryStorage = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

test('the phone API keeps the same objects across reads, so hooks do not resubscribe', () => {
  const api = withFallback({ runner: { list: () => 1 } }, '')
  expect(api.runner).toBe(api.runner)
  expect(api.runner.list()).toBe(1)
  const loose = api as unknown as Record<string, Record<string, unknown>>
  expect(loose['terminal']).toBe(loose['terminal'])
})

test('desktop-only calls fail clearly instead of crashing, and subscriptions are no-ops', async () => {
  const api = withFallback({}, '') as unknown as Record<string, Record<string, (...a: unknown[]) => unknown>>
  await expect(api['integrations']!['jiraIssue']!('X-1')).rejects.toThrow('integrations.jiraIssue is not available on the phone')
  const off = api['terminal']!['onEvent']!(() => {})
  expect(typeof off).toBe('function')
  expect((api as unknown as { then?: unknown }).then).toBeUndefined()
})

test('a pasted pairing link pairs the phone, and a stale tab does not sign out a newer pairing', () => {
  vi.stubGlobal('localStorage', memoryStorage())
  expect(pairWith('http://100.101.7.9:47821/')).toBe(false)
  expect(pairWith('http://100.101.7.9:47821/#k=new-token')).toBe(true)
  forgetToken('old-token')
  expect(localStorage.getItem('kokpit.mobileToken')).toBe('new-token')
  forgetToken('new-token')
  expect(localStorage.getItem('kokpit.mobileToken')).toBeNull()
})

test('after the event stream reconnects, the page gets the current sessions and loses ended ones', async () => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('document', { addEventListener: () => {}, visibilityState: 'visible' })
  let openStream: (r: Response) => void = () => {}
  const lists = [[{ sessionId: 'a' }], [{ sessionId: 'b' }]]
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/events') return new Promise<Response>((r) => (openStream = r))
    const { channel } = JSON.parse(String(init?.body)) as { channel: string }
    const value = channel === 'runner:list' ? lists.shift() : channel === 'sessions:list' ? [{ id: 's1' }] : []
    return new Response(JSON.stringify({ value }))
  })
  const connected = vi.fn()
  const api = httpApi('t', { unpaired: () => {}, connected })
  const events: unknown[] = []
  const sessions: unknown[] = []
  api.runner.onEvent((e) => events.push(e))
  api.onSessionsChanged((items) => sessions.push(items))

  await api.runner.list()
  openStream(new Response(new ReadableStream()))
  await vi.waitFor(() => expect(events).toHaveLength(2))
  expect(connected).toHaveBeenCalledWith(true)
  expect(sessions).toEqual([[{ id: 's1' }]])
  expect(events).toEqual([
    { type: 'ended', sessionId: 'a' },
    { type: 'state', session: { sessionId: 'b' } }
  ])
})
