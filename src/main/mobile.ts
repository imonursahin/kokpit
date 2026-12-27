import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, extname, join, normalize, posix, sep } from 'node:path'
import type { MobileStatus } from '../shared/mobile'

export const MOBILE_PORT = 47821
const MAX_BODY = 25 * 1024 * 1024
const HEARTBEAT_MS = 25_000
const ADDRESS_POLL_MS = 15_000
// Text compresses to about a third; fonts and images are compressed already.
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg'])

export type MobileHandler = (...args: unknown[]) => unknown

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
}

/**
 * The Mac's address on the Tailscale network, or '' when Tailscale is not connected. 100.64.0.0/10 is
 * shared with carrier NAT and some hotspots, so only tunnel interfaces count, never Wi-Fi or Ethernet.
 */
export function tailscaleAddress(ifaces: ReturnType<typeof networkInterfaces> = networkInterfaces()): string {
  for (const [name, list] of Object.entries(ifaces)) {
    if (!name.startsWith('utun')) continue
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue
      const [x, y] = a.address.split('.').map(Number)
      if (x === 100 && y !== undefined && y >= 64 && y <= 127) return a.address
    }
  }
  return ''
}

/**
 * Applies a session tag change from the phone. The patch lists only the sessions it changes, so tags
 * set at the Mac in the meantime are kept; anything other than session tags is refused.
 */
export function phoneTagPatch(current: Record<string, string[]>, patch: unknown): Record<string, string[]> {
  const of = (patch as { sessionTagOf?: unknown } | null)?.sessionTagOf
  if (typeof of !== 'object' || of === null || Array.isArray(of)) throw new Error('Only session tags can be changed from the phone')
  const next = { ...current }
  for (const [id, ids] of Object.entries(of)) {
    if (Array.isArray(ids) && ids.length) next[id] = ids.filter((t): t is string => typeof t === 'string')
    else delete next[id]
  }
  return next
}

export function tokenMatches(header: string | undefined, token: string): boolean {
  if (!token || typeof header !== 'string' || !header.startsWith('Bearer ')) return false
  // Hashing first gives both sides the same length, so the compare takes the same time either way.
  const a = createHash('sha256').update(header.slice(7)).digest()
  const b = createHash('sha256').update(token).digest()
  return timingSafeEqual(a, b)
}

/** Only the phone page and its build assets are served, never anything else under root. */
export function staticFile(root: string, url: string): string | null {
  let path: string
  try {
    path = decodeURIComponent(url.split('?')[0] ?? '')
  } catch {
    return null
  }
  path = path === '/' ? '/mobile.html' : posix.normalize(path)
  if (path !== '/mobile.html' && !path.startsWith('/assets/')) return null
  const file = normalize(join(root, path))
  return file.startsWith(root + sep) ? file : null
}

/** Host must be this Mac on the tailnet, so a page elsewhere cannot reach the server through DNS rebinding. */
export function hostAllowed(host: string | undefined, address: string, port: number): boolean {
  if (!host) return false
  const h = host.toLowerCase()
  return h === `${address}:${port}` || (h.endsWith(`.ts.net:${port}`) && /^[a-z0-9.-]+$/.test(h.slice(0, -`:${port}`.length)))
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw Object.assign(new Error('Request is too large'), { status: 413 })
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * Serves the phone page and a small API over the Tailscale network. Every API call needs the
 * pairing token; the calls themselves are the same handlers the desktop window uses over IPC,
 * limited to the channels passed in.
 */
export class MobileServer {
  private server: Server | null = null
  private address = ''
  private enabled = false
  private reason = ''
  private token = ''
  private poll: ReturnType<typeof setInterval> | null = null
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private readonly clients = new Set<ServerResponse>()
  private readonly port: number
  // Build assets never change under the same name, so each is compressed once.
  private readonly gzipped = new Map<string, Buffer>()
  // Settings changes and the address poll both start and stop the server; one at a time.
  private queue: Promise<void> = Promise.resolve()

  constructor(
    private readonly opts: {
      root: string
      tokenFile: string
      handlers: ReadonlyMap<string, MobileHandler>
      log: (msg: string) => void
      port?: number
      findAddress?: () => string
    }
  ) {
    this.port = opts.port ?? MOBILE_PORT
  }

  apply(enabled: boolean): Promise<void> {
    return this.serial(() => this.applyNow(enabled))
  }

  private serial(fn: () => Promise<void>): Promise<void> {
    const run = this.queue.then(fn)
    this.queue = run.catch(() => {})
    return run
  }

  private async applyNow(enabled: boolean): Promise<void> {
    this.enabled = enabled
    if (!enabled) {
      if (this.poll) clearInterval(this.poll)
      this.poll = null
      this.reason = ''
      await this.close()
      return
    }
    if (!this.token) this.token = await this.loadToken()
    await this.sync()
    // Tailscale can connect after Kokpit starts or get a new address; follow it.
    this.poll ??= setInterval(() => void this.serial(() => this.sync()).catch(() => {}), ADDRESS_POLL_MS)
  }

  status(): MobileStatus {
    const on = this.enabled && !!this.server
    return {
      enabled: this.enabled,
      running: on,
      address: on ? this.address : '',
      url: on ? `http://${this.address}:${this.port}/#k=${this.token}` : '',
      reason: this.reason,
      clients: this.clients.size
    }
  }

  emit(channel: string, payload: unknown): void {
    if (!this.clients.size) return
    const line = `data: ${JSON.stringify({ channel, payload })}\n\n`
    for (const c of this.clients) c.write(line)
  }

  /** A new token signs every paired phone out. */
  resetToken(): Promise<void> {
    return this.serial(async () => {
      this.token = randomBytes(32).toString('base64url')
      await this.saveToken(this.token)
      for (const c of this.clients) c.end()
      this.clients.clear()
    })
  }

  async dispose(): Promise<void> {
    await this.apply(false)
  }

  private async loadToken(): Promise<string> {
    try {
      const t = (await readFile(this.opts.tokenFile, 'utf8')).trim()
      if (/^[A-Za-z0-9_-]{43,}$/.test(t)) return t
    } catch {
      // No token yet.
    }
    const t = randomBytes(32).toString('base64url')
    await this.saveToken(t)
    return t
  }

  private async saveToken(t: string): Promise<void> {
    await mkdir(dirname(this.opts.tokenFile), { recursive: true })
    await writeFile(this.opts.tokenFile, t, { mode: 0o600 })
  }

  private async sync(): Promise<void> {
    if (!this.enabled) return
    const address = (this.opts.findAddress ?? tailscaleAddress)()
    if (address && address === this.address && this.server) return
    await this.close()
    if (!address) {
      this.reason = 'Tailscale is not connected on this Mac.'
      return
    }
    const server = createServer((req, res) => void this.handle(req, res))
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(this.port, address, () => resolve())
      })
    } catch (err) {
      this.reason = (err as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `Port ${this.port} is already in use by another app.` : (err as Error).message
      this.opts.log(`phone access: ${this.reason}`)
      return
    }
    if (!this.enabled) {
      server.close()
      return
    }
    this.server = server
    this.address = address
    this.reason = ''
    this.heartbeat = setInterval(() => {
      for (const c of this.clients) c.write(': ping\n\n')
    }, HEARTBEAT_MS)
    this.opts.log(`phone access on ${address}:${this.port}`)
  }

  private async close(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat)
    this.heartbeat = null
    for (const c of this.clients) c.end()
    this.clients.clear()
    const s = this.server
    this.server = null
    this.address = ''
    if (!s) return
    const closed = new Promise<void>((resolve) => s.close(() => resolve()))
    // A long call (a /btw answer) would keep close() waiting; turning access off has to take effect now.
    s.closeAllConnections()
    await closed
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'DENY')
    const gzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))
    const send = (status: number, body: unknown) => {
      const json = Buffer.from(JSON.stringify(body))
      // The session list and session details go out often and are mostly repeated text.
      if (gzip && json.length > 1024) {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' })
        res.end(gzipSync(json))
        return
      }
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(json)
    }
    if (!hostAllowed(req.headers.host, this.address, this.port)) return send(421, { error: 'Unknown host' })
    const url = req.url ?? '/'

    if (!url.startsWith('/api/')) {
      if (req.method !== 'GET') return send(405, { error: 'Method not allowed' })
      const file = staticFile(this.opts.root, url)
      if (!file) return send(404, { error: 'Not found' })
      try {
        const asset = url.startsWith('/assets/')
        const compress = gzip && COMPRESSIBLE.has(extname(file))
        let body = compress ? this.gzipped.get(file) : undefined
        if (!body) {
          body = await readFile(file)
          if (compress) {
            body = gzipSync(body)
            if (asset) this.gzipped.set(file, body)
          }
        }
        if (compress) res.setHeader('Content-Encoding', 'gzip')
        res.setHeader('Vary', 'Accept-Encoding')
        // Build assets have a content hash in the name, so the phone can keep them; the 5 MB icon font
        // would otherwise download again on every visit. The page itself stays no-store.
        if (asset) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' })
        res.end(body)
      } catch {
        send(404, { error: 'Not found' })
      }
      return
    }

    if (!tokenMatches(req.headers.authorization, this.token)) return send(401, { error: 'This phone is not paired. Scan the code in Kokpit settings again.' })

    if (url === '/api/events' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' })
      res.write(': connected\n\n')
      this.clients.add(res)
      req.on('close', () => this.clients.delete(res))
      return
    }

    if (url === '/api/call' && req.method === 'POST') {
      let channel = ''
      try {
        const body = JSON.parse(await readBody(req)) as { channel?: unknown; args?: unknown }
        channel = typeof body.channel === 'string' ? body.channel : ''
        const handler = this.opts.handlers.get(channel)
        if (!handler) return send(404, { error: 'This is not available on the phone' })
        const args = Array.isArray(body.args) ? body.args : []
        return send(200, { value: (await handler(...args)) ?? null })
      } catch (err) {
        const status = (err as { status?: number }).status ?? (err instanceof SyntaxError ? 400 : 500)
        if (status === 500) this.opts.log(`phone access ${channel || 'call'}: ${(err as Error).message}`)
        return send(status, { error: (err as Error).message })
      }
    }

    send(404, { error: 'Not found' })
  }
}
