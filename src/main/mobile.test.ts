import { request } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { hostAllowed, MobileServer, phoneTagPatch, staticFile, tailscaleAddress, tokenMatches, type MobileHandler } from './mobile'

const iface = (address: string, internal = false) => ({ address, family: 'IPv4' as const, internal, netmask: '', mac: '', cidr: null })

test('finds the Tailscale address and ignores other networks', () => {
  expect(tailscaleAddress({ en0: [iface('192.168.1.20')], utun4: [iface('100.101.7.9')] })).toBe('100.101.7.9')
  expect(tailscaleAddress({ en0: [iface('192.168.1.20')], lo0: [iface('127.0.0.1', true)] })).toBe('')
  // 100.0.0.0/8 outside 100.64.0.0/10 is public address space, not Tailscale.
  expect(tailscaleAddress({ en0: [iface('100.20.1.1'), iface('100.128.0.1')] })).toBe('')
  // Carrier NAT and some hotspots hand out the same range on Wi-Fi; that is not Tailscale.
  expect(tailscaleAddress({ en0: [iface('100.101.7.9')] })).toBe('')
})

test('the phone changes only the tags of the sessions it names', () => {
  const current = { a: ['t1'], b: ['t2'] }
  expect(phoneTagPatch(current, { sessionTagOf: { a: ['t1', 't3'] } })).toEqual({ a: ['t1', 't3'], b: ['t2'] })
  expect(phoneTagPatch(current, { sessionTagOf: { b: [] } })).toEqual({ a: ['t1'] })
  expect(phoneTagPatch(current, { sessionTagOf: { c: ['t1', 7] }, claudeExecutable: '/tmp/x' })).toEqual({ a: ['t1'], b: ['t2'], c: ['t1'] })
  expect(() => phoneTagPatch(current, { claudeExecutable: '/tmp/x' })).toThrow('Only session tags')
  expect(() => phoneTagPatch(current, null)).toThrow('Only session tags')
  expect(current).toEqual({ a: ['t1'], b: ['t2'] })
})

test('token check needs the exact bearer token', () => {
  expect(tokenMatches('Bearer abc', 'abc')).toBe(true)
  expect(tokenMatches('Bearer abcd', 'abc')).toBe(false)
  expect(tokenMatches('abc', 'abc')).toBe(false)
  expect(tokenMatches(undefined, 'abc')).toBe(false)
  expect(tokenMatches('Bearer ', '')).toBe(false)
})

test('serves only the phone page and assets, nothing outside the build folder', () => {
  const root = '/app/out/renderer'
  expect(staticFile(root, '/')).toBe('/app/out/renderer/mobile.html')
  expect(staticFile(root, '/assets/mobile-1.js?v=2')).toBe('/app/out/renderer/assets/mobile-1.js')
  expect(staticFile(root, '/index.html')).toBeNull()
  expect(staticFile(root, '/assets/../../main/index.js')).toBeNull()
  expect(staticFile(root, '/assets/%2e%2e/%2e%2e/main/index.js')).toBeNull()
  expect(staticFile(root, '/assets/%E0%A4%A')).toBeNull()
  expect(staticFile(root, '/assets/%2e%2e/index.html')).toBeNull()
})

test('host must be this Mac on the tailnet', () => {
  expect(hostAllowed('100.101.7.9:47821', '100.101.7.9', 47821)).toBe(true)
  expect(hostAllowed('my-mac.tail1234.ts.net:47821', '100.101.7.9', 47821)).toBe(true)
  expect(hostAllowed('evil.example.com:47821', '100.101.7.9', 47821)).toBe(false)
  expect(hostAllowed('100.101.7.9', '100.101.7.9', 47821)).toBe(false)
  expect(hostAllowed(undefined, '100.101.7.9', 47821)).toBe(false)
})

let dir = ''
let server: MobileServer
let port = 0
let calls: unknown[][] = []
const handlers = new Map<string, MobileHandler>([
  ['sessions:list', (...args) => (calls.push(args), [{ id: 's1' }])],
  ['runner:send', () => Promise.reject(new Error('This session is not running in Kokpit'))],
  ['runner:btw', () => new Promise(() => {})],
  ['sessions:detail', () => 'turn '.repeat(2000)]
])
const base = () => `http://127.0.0.1:${port}`
const token = async () => (await readFile(join(dir, 'token'), 'utf8')).trim()
const callApi = async (channel: string, args: unknown[], auth?: string) =>
  fetch(`${base()}/api/call`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify({ channel, args }) })

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kokpit-mobile-'))
  await mkdir(join(dir, 'renderer', 'assets'), { recursive: true })
  await writeFile(join(dir, 'renderer', 'mobile.html'), '<html>phone</html>')
  await writeFile(join(dir, 'renderer', 'assets', 'app-abc123.js'), 'js')
  await writeFile(join(dir, 'renderer', 'index.html'), '<html>desktop</html>')
  calls = []
  port = 40000 + Math.floor(Math.random() * 20000)
  server = new MobileServer({ root: join(dir, 'renderer'), tokenFile: join(dir, 'token'), handlers, log: () => {}, port, findAddress: () => '127.0.0.1' })
  await server.apply(true)
})

afterEach(async () => {
  await server.dispose()
  await rm(dir, { recursive: true, force: true })
})

test('creates a private token file and puts the token only in the link fragment', async () => {
  const t = await token()
  expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect((await stat(join(dir, 'token'))).mode & 0o777).toBe(0o600)
  const s = server.status()
  expect(s.running).toBe(true)
  expect(s.url).toBe(`http://127.0.0.1:${port}/#k=${t}`)
})

test('serves the phone page without a token but refuses API calls without one', async () => {
  const page = await fetch(`${base()}/`)
  expect(await page.text()).toBe('<html>phone</html>')
  expect(page.headers.get('cache-control')).toBe('no-store')
  // Hashed build assets are cached by the phone, so icons and code do not download on every visit.
  expect((await fetch(`${base()}/assets/app-abc123.js`)).headers.get('cache-control')).toContain('immutable')
  expect((await fetch(`${base()}/index.html`)).status).toBe(404)
  expect((await callApi('sessions:list', [])).status).toBe(401)
  expect((await callApi('sessions:list', [], 'wrong')).status).toBe(401)
  expect(calls).toEqual([])
})

test('runs allowed handlers with the token and refuses everything else', async () => {
  const t = await token()
  const ok = await callApi('sessions:list', ['a', 1], t)
  expect(ok.status).toBe(200)
  expect(await ok.json()).toEqual({ value: [{ id: 's1' }] })
  expect(calls).toEqual([['a', 1]])

  const blocked = await callApi('shell:run', ['/', 'rm -rf ~'], t)
  expect(blocked.status).toBe(404)

  const failed = await callApi('runner:send', ['x', 'hi'], t)
  expect(failed.status).toBe(500)
  expect(await failed.json()).toEqual({ error: 'This session is not running in Kokpit' })

  const bad = await fetch(`${base()}/api/call`, { method: 'POST', headers: { Authorization: `Bearer ${t}` }, body: '{nope' })
  expect(bad.status).toBe(400)
})

test('rejects requests for another host name', async () => {
  // fetch does not let a caller set Host, so this goes through node:http.
  const status = await new Promise<number | undefined>((resolve, reject) =>
    request({ host: '127.0.0.1', port, path: '/', headers: { Host: 'evil.example.com' } }, (res) => {
      res.resume()
      resolve(res.statusCode)
    })
      .on('error', reject)
      .end()
  )
  expect(status).toBe(421)
})

test('streams events to paired phones, and a new code signs them out', async () => {
  const old = await token()
  const res = await fetch(`${base()}/api/events`, { headers: { Authorization: `Bearer ${old}` } })
  expect(res.status).toBe(200)
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  expect((await reader.read()).value).toContain(': connected')
  server.emit('sessions:changed', [{ id: 's2' }])
  expect((await reader.read()).value).toBe(`data: ${JSON.stringify({ channel: 'sessions:changed', payload: [{ id: 's2' }] })}\n\n`)

  await server.resetToken()
  expect((await reader.read()).done).toBe(true)
  expect(await token()).not.toBe(old)
  expect((await callApi('sessions:list', [], old)).status).toBe(401)
})

test('turning the setting off stops the server', async () => {
  await server.apply(false)
  expect(server.status()).toMatchObject({ enabled: false, running: false, url: '' })
  await expect(fetch(`${base()}/`)).rejects.toThrow()
})

test('stays off with a reason when Tailscale is not connected', async () => {
  await server.dispose()
  server = new MobileServer({ root: join(dir, 'renderer'), tokenFile: join(dir, 'token'), handlers, log: () => {}, port, findAddress: () => '' })
  await server.apply(true)
  expect(server.status()).toMatchObject({ enabled: true, running: false, url: '', reason: 'Tailscale is not connected on this Mac.' })
})

test('turning access off does not wait for a call that is still running', async () => {
  const pending = callApi('runner:btw', [], await token()).catch(() => null)
  await new Promise((r) => setTimeout(r, 50))
  await server.apply(false)
  expect(server.status().running).toBe(false)
  expect(await pending).toBeNull()
})

test('settings saved twice at once start one server with one token', async () => {
  await server.dispose()
  const file = join(dir, 'token2')
  server = new MobileServer({ root: join(dir, 'renderer'), tokenFile: file, handlers, log: () => {}, port, findAddress: () => '127.0.0.1' })
  await Promise.all([server.apply(true), server.apply(true)])
  const saved = (await readFile(file, 'utf8')).trim()
  expect(server.status()).toMatchObject({ running: true, url: `http://127.0.0.1:${port}/#k=${saved}` })
  expect((await callApi('sessions:list', [], saved)).status).toBe(200)
})

test('compresses text for phones that accept gzip, big API answers included', async () => {
  const js = 'console.log("phone")\n'.repeat(500)
  await writeFile(join(dir, 'renderer', 'assets', 'big-abc123.js'), js)
  const asset = await fetch(`${base()}/assets/big-abc123.js`, { headers: { 'Accept-Encoding': 'gzip' } })
  expect(asset.headers.get('content-encoding')).toBe('gzip')
  expect(await asset.text()).toBe(js)
  const again = await fetch(`${base()}/assets/big-abc123.js`, { headers: { 'Accept-Encoding': 'gzip' } })
  expect(await again.text()).toBe(js)

  const detail = await fetch(`${base()}/api/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept-Encoding': 'gzip', Authorization: `Bearer ${await token()}` },
    body: JSON.stringify({ channel: 'sessions:detail', args: [] })
  })
  expect(detail.headers.get('content-encoding')).toBe('gzip')
  expect(await detail.json()).toEqual({ value: 'turn '.repeat(2000) })
  // Small answers are not worth compressing.
  const list = await callApi('sessions:list', [], await token())
  expect(list.headers.get('content-encoding')).toBeNull()
})
