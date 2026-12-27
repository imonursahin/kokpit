import { existsSync, mkdtempSync, statSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import type { LiveState } from '../shared/runner'
import { CONTINUE_PROMPT, ControlError, ControlSocket, handToPhone, parseNewSession, type ControlHandlers, type HandDeps } from './control'

const call = (socketPath: string, method: string, path: string, body?: string) =>
  new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
    const req = request({ socketPath, method, path, headers: body === undefined ? {} : { 'Content-Type': 'application/json' } }, (res) => {
      let data = ''
      res.on('data', (c) => (data += c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(data) }))
    })
    req.on('error', reject)
    req.end(body)
  })

const setupWith = async (handlers: Partial<ControlHandlers>) => {
  const dir = join(mkdtempSync(join(tmpdir(), 'kokpit-ctl-')), 'control')
  const file = join(dir, 'kokpit.sock')
  const ctl = new ControlSocket(file, { toPhone: async () => ({ url: '' }), ...handlers })
  await ctl.start()
  return { ctl, file }
}

const setup = async (toPhone: (id: string) => Promise<{ url: string }>) => {
  const dir = join(mkdtempSync(join(tmpdir(), 'kokpit-ctl-')), 'control')
  const file = join(dir, 'kokpit.sock')
  const ctl = new ControlSocket(file, { toPhone })
  await ctl.start()
  return { ctl, dir, file }
}

test('POST /remote/<id> hands the session to the phone and returns the link', async () => {
  const seen: string[] = []
  const { ctl, file } = await setup(async (id) => (seen.push(id), { url: 'https://claude.ai/code/session_x' }))
  const r = await call(file, 'POST', '/remote/abc-123')
  expect(r).toEqual({ status: 200, body: { ok: true, url: 'https://claude.ai/code/session_x' } })
  expect(seen).toEqual(['abc-123'])
  await ctl.dispose()
})

test('a handler error comes back as 400 with its message, and no link yet comes back with a note', async () => {
  const { ctl, file } = await setup(async (id) => {
    if (id === 'bad') throw new Error('Invalid session id')
    return { url: '' }
  })
  expect(await call(file, 'POST', '/remote/bad')).toEqual({ status: 400, body: { error: 'Invalid session id' } })
  const r = await call(file, 'POST', '/remote/ok')
  expect(r.status).toBe(200)
  expect(r.body.url).toBe('')
  expect(r.body.note).toMatch(/starting/)
  await ctl.dispose()
})

test('other paths and methods are refused without calling the handler', async () => {
  let calls = 0
  const { ctl, file } = await setup(async () => (calls++, { url: '' }))
  expect((await call(file, 'GET', '/remote/abc')).status).toBe(405)
  expect((await call(file, 'POST', '/other')).status).toBe(404)
  expect((await call(file, 'POST', '/remote/a/b')).status).toBe(404)
  expect(calls).toBe(0)
  await ctl.dispose()
})

test('only this user can reach the socket, a stale socket file does not block start, and dispose removes it', async () => {
  const { ctl, dir, file } = await setup(async () => ({ url: '' }))
  expect(statSync(dir).mode & 0o777).toBe(0o700)
  expect(statSync(file).mode & 0o777).toBe(0o600)
  await ctl.dispose()
  expect(existsSync(file)).toBe(false)
  writeFileSync(file, 'left over after a crash')
  const again = new ControlSocket(file, { toPhone: async () => ({ url: '' }) })
  await again.start()
  expect((await call(file, 'GET', '/x')).status).toBe(404)
  await again.dispose()
})

test('a broken path does not crash Kokpit', async () => {
  const { ctl, file } = await setup(async (id) => {
    if (id === '%') throw new Error('Invalid session id')
    return { url: '' }
  })
  expect(await call(file, 'POST', '/remote/%')).toEqual({ status: 400, body: { error: 'Invalid session id' } })
  await ctl.dispose()
})

test('a second Kokpit does not take over a socket that is still answering', async () => {
  const { ctl, file } = await setup(async () => ({ url: '' }))
  await expect(new ControlSocket(file, { toPhone: async () => ({ url: '' }) }).start()).rejects.toThrow(/Another Kokpit/)
  expect((await call(file, 'GET', '/x')).status).toBe(404)
  await ctl.dispose()
})

test('POST /send/<id> passes the message to the session, and its errors keep their status', async () => {
  const seen: [string, string][] = []
  const { ctl, file } = await setupWith({
    send: async (id, message) => {
      if (id === 'gone') throw new ControlError('Session gone not found', 404)
      seen.push([id, message])
      return { ok: true, id, resumed: true }
    }
  })
  expect(await call(file, 'POST', '/send/abc-1', JSON.stringify({ message: 'devam' }))).toEqual({ status: 200, body: { ok: true, id: 'abc-1', resumed: true } })
  expect(seen).toEqual([['abc-1', 'devam']])
  expect(await call(file, 'POST', '/send/gone', JSON.stringify({ message: 'x' }))).toEqual({ status: 404, body: { error: 'Session gone not found' } })
  expect(await call(file, 'POST', '/send/abc-1', JSON.stringify({ message: '   ' }))).toEqual({ status: 400, body: { error: '"message" is required' } })
  expect(await call(file, 'POST', '/send/abc-1', '{oops')).toEqual({ status: 400, body: { error: 'The body is not valid JSON' } })
  expect(await call(file, 'POST', '/send/abc-1', '["devam"]')).toEqual({ status: 400, body: { error: 'The body must be a JSON object' } })
  expect((await call(file, 'GET', '/send/abc-1')).status).toBe(405)
  expect(seen).toHaveLength(1)
  await ctl.dispose()
})

test('POST /new opens a session with the given name, message and repo and returns its id', async () => {
  const seen: unknown[] = []
  const { ctl, file } = await setupWith({ create: async (req) => (seen.push(req), { id: 'new-1', name: req.name }) })
  expect(await call(file, 'POST', '/new', JSON.stringify({ name: ' dummy-task ', message: 'test mesajı' }))).toEqual({ status: 200, body: { id: 'new-1', name: 'dummy-task' } })
  expect(seen).toEqual([{ name: 'dummy-task', message: 'test mesajı', repo: '' }])
  expect(await call(file, 'POST', '/new', JSON.stringify({ message: 'no name' }))).toEqual({ status: 400, body: { error: '"name" is required' } })
  expect(await call(file, 'POST', '/new', JSON.stringify({ name: 'x', repo: 5 }))).toEqual({ status: 400, body: { error: '"repo" must be a string' } })
  expect(seen).toHaveLength(1)
  await ctl.dispose()
})

test('a new session needs a short name, message and repo are optional', () => {
  expect(parseNewSession({ name: 'a', repo: ' web ' })).toEqual({ name: 'a', message: '', repo: 'web' })
  expect(() => parseNewSession({ name: 'x'.repeat(121) })).toThrow(/longer than 120/)
  expect(() => parseNewSession({ name: 3 })).toThrow('"name" must be a string')
})

test('GET /sessions returns the session list, and a body that is too large is refused', async () => {
  const list = { updatedAt: '2026-12-27T10:00:00.000Z', sessions: [{ id: 's1', name: 'p90', status: 'done' }] }
  const { ctl, file } = await setupWith({ sessions: async () => list, send: async () => ({ ok: true }) })
  expect(await call(file, 'GET', '/sessions')).toEqual({ status: 200, body: list })
  expect((await call(file, 'POST', '/sessions')).status).toBe(405)
  const big = await call(file, 'POST', '/send/s1', JSON.stringify({ message: 'x'.repeat(1_100_000) })).catch(() => ({ status: 413, body: {} }))
  expect(big.status).toBe(413)
  expect((await call(file, 'GET', '/nope')).body['error']).toMatch(/POST \/send\/<session id>, POST \/new, GET \/sessions/)
  await ctl.dispose()
})

type Live = { state: LiveState; background: number } | null

const fake = (initial: Live, extra: Partial<HandDeps> = {}) => {
  let live = initial
  let phone = false
  const log: string[] = []
  const deps: HandDeps = {
    moving: new Set(),
    onPhone: () => phone,
    link: () => (phone ? 'https://claude.ai/code/session_x' : ''),
    live: () => live,
    check: () => undefined,
    interrupt: async () => {
      log.push('interrupt')
      setTimeout(() => (live = { state: 'idle', background: 0 }), 5)
    },
    start: async (_id, prompt) => {
      log.push(`start:${prompt ?? ''}`)
      phone = true
    },
    pollMs: 1,
    settleMs: 100,
    linkMs: 50,
    ...extra
  }
  return { deps, log, setLive: (l: Live) => (live = l), setPhone: (p: boolean) => (phone = p) }
}

test('a session waiting for an approval is stopped, reopened with Remote Control and told to continue', async () => {
  const f = fake({ state: 'waiting', background: 0 })
  expect(await handToPhone('s', f.deps)).toEqual({ url: 'https://claude.ai/code/session_x' })
  expect(f.log).toEqual(['interrupt', `start:${CONTINUE_PROMPT}`])
  expect(f.deps.moving.size).toBe(0)
})

test('an idle session moves without being stopped or nudged, and one already on the phone just returns its link', async () => {
  const f = fake({ state: 'idle', background: 0 })
  await handToPhone('s', f.deps)
  expect(f.log).toEqual(['start:'])
  expect(await handToPhone('s', f.deps)).toEqual({ url: 'https://claude.ai/code/session_x' })
  expect(f.log).toEqual(['start:'])
})

test('an idle session with a background task is refused instead of killing the task', async () => {
  const f = fake({ state: 'idle', background: 1 })
  await expect(handToPhone('s', f.deps)).rejects.toThrow(/background task/)
  expect(f.log).toEqual([])
})

test('a session that cannot go to the phone is refused before it is stopped', async () => {
  const f = fake({ state: 'waiting', background: 0 }, { check: () => { throw new Error('Folder not found: /gone') } })
  await expect(handToPhone('s', f.deps)).rejects.toThrow('Folder not found: /gone')
  expect(f.log).toEqual([])
  expect(f.deps.moving.size).toBe(0)
})

test('a session that does not settle after the stop is not moved, and says so', async () => {
  const f = fake({ state: 'running', background: 0 }, { interrupt: async () => undefined, settleMs: 20 })
  await expect(handToPhone('s', f.deps)).rejects.toThrow(/did not settle/)
  expect(f.deps.moving.size).toBe(0)
})

test('a stop that hangs gives up instead of blocking the session forever', async () => {
  const f = fake({ state: 'running', background: 0 }, { interrupt: () => new Promise(() => undefined), settleMs: 20 })
  await expect(handToPhone('s', f.deps)).rejects.toThrow(/did not settle/)
  expect(f.deps.moving.size).toBe(0)
})

test('Remote Control that exits right away is an error, not a success', async () => {
  const f = fake({ state: 'idle', background: 0 }, { start: async () => undefined })
  await expect(handToPhone('s', f.deps)).rejects.toThrow(/did not start/)
})

test('no link in time still succeeds with an empty link', async () => {
  const f = fake({ state: 'idle', background: 0 }, { link: () => '' })
  expect(await handToPhone('s', f.deps)).toEqual({ url: '' })
})

test('two requests for the same session at once move it only once', async () => {
  const f = fake({ state: 'waiting', background: 0 })
  const [a, b] = await Promise.allSettled([handToPhone('s', f.deps), handToPhone('s', f.deps)])
  expect(a.status).toBe('fulfilled')
  expect(b.status === 'rejected' && String(b.reason)).toMatch(/already moving/)
  expect(f.log.filter((x) => x.startsWith('start')).length).toBe(1)
})
