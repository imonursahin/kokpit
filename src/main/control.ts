import { createServer, type IncomingMessage, type Server } from 'node:http'
import { connect } from 'node:net'
import { chmod, mkdir, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { LiveState } from '../shared/runner'

export type NewSessionRequest = { name: string; message: string; repo: string }

export type ControlHandlers = {
  toPhone: (sessionId: string) => Promise<{ url: string }>
  send?: (sessionId: string, message: string) => Promise<object>
  create?: (req: NewSessionRequest) => Promise<{ id: string; name: string }>
  sessions?: () => Promise<unknown>
}

const MAX_BODY = 1_000_000
const ROUTES = 'POST /remote/<session id>, POST /send/<session id>, POST /new, GET /sessions'

export class ControlError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message)
  }
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new ControlError('The body is too large', 413))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('error', reject)
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (!text) return resolve({})
      try {
        const v: unknown = JSON.parse(text)
        if (typeof v !== 'object' || v === null || Array.isArray(v)) return reject(new ControlError('The body must be a JSON object'))
        resolve(v as Record<string, unknown>)
      } catch {
        reject(new ControlError('The body is not valid JSON'))
      }
    })
  })
}

const text = (v: unknown, field: string, required: boolean): string => {
  if (v === undefined || v === null) {
    if (required) throw new ControlError(`"${field}" is required`)
    return ''
  }
  if (typeof v !== 'string') throw new ControlError(`"${field}" must be a string`)
  if (required && !v.trim()) throw new ControlError(`"${field}" is required`)
  return v
}

export function parseNewSession(body: Record<string, unknown>): NewSessionRequest {
  const name = text(body['name'], 'name', true).trim()
  if (name.length > 120) throw new ControlError('"name" is longer than 120 characters')
  return { name, message: text(body['message'], 'message', false), repo: text(body['repo'], 'repo', false).trim() }
}

export const CONTINUE_PROMPT = 'You were stopped so the user can follow this session on their phone. Continue where you left off.'

export type HandDeps = {
  /** Sessions being moved right now. Kokpit refuses messages to them until the move ends. */
  moving: Set<string>
  onPhone: (id: string) => boolean
  link: (id: string) => string
  live: (id: string) => { state: LiveState; background: number } | null
  /** Throws when the session cannot go to the phone at all (no transcript, missing folder, open in a terminal). */
  check: (id: string) => void
  interrupt: (id: string) => Promise<unknown>
  start: (id: string, prompt?: string) => Promise<unknown>
  pollMs?: number
  settleMs?: number
  linkMs?: number
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Stop a Kokpit session if it is working (for example waiting for an approval), reopen it with Remote Control and
 * ask it to continue, so the approval shows up in the user's Claude app. Resolves with the claude.ai link, or '' if
 * Remote Control is still starting.
 */
export async function handToPhone(id: string, d: HandDeps): Promise<{ url: string }> {
  const poll = d.pollMs ?? 250
  const waitLink = async (): Promise<string> => {
    for (let waited = 0; waited < (d.linkMs ?? 20_000); waited += poll) {
      if (!d.onPhone(id)) throw new Error('Remote Control did not start. Open the session in Kokpit to see why.')
      const url = d.link(id)
      if (url) return url
      await sleep(poll)
    }
    return ''
  }
  if (d.onPhone(id)) return { url: await waitLink() }
  if (d.moving.has(id)) throw new Error('This session is already moving to the phone')
  d.moving.add(id)
  try {
    d.check(id)
    const l = d.live(id)
    const working = !!l && l.state !== 'idle' && l.state !== 'error'
    if (!working && l?.background) throw new Error('A background task is still running in this session. Wait for it or stop it first.')
    if (working) {
      const stuck = new Error('Kokpit stopped the session but it did not settle in time, so it was not moved. Try again in a moment.')
      await Promise.race([d.interrupt(id), sleep(d.settleMs ?? 15_000).then(() => Promise.reject(stuck))])
      const busy = () => {
        const x = d.live(id)
        return !!x && ((x.state !== 'idle' && x.state !== 'error') || x.background > 0)
      }
      for (let waited = 0; busy(); waited += poll) {
        if (waited >= (d.settleMs ?? 15_000)) throw stuck
        await sleep(poll)
      }
    }
    await d.start(id, working ? CONTINUE_PROMPT : undefined)
    return { url: await waitLink() }
  } finally {
    d.moving.delete(id)
  }
}

/**
 * A local door for Claude sessions: `curl --unix-socket <file> -X POST http://kokpit/remote/<id>` hands that session
 * to the user's phone, /send and /new message or open sessions, GET /sessions lists them. The socket sits in a folder
 * only this user can open, so no token is needed.
 */
export class ControlSocket {
  private server: Server | null = null

  constructor(
    private readonly file: string,
    private readonly handlers: ControlHandlers
  ) {}

  async start(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
    await chmod(dirname(this.file), 0o700)
    const taken = await new Promise<boolean>((resolve) => {
      const s = connect(this.file)
      s.once('connect', () => (s.destroy(), resolve(true)))
      s.once('error', () => resolve(false))
    })
    if (taken) throw new Error('Another Kokpit is already listening on the session control socket')
    await rm(this.file, { force: true })
    const server = createServer((req, res) => {
      const reply = (status: number, body: object) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(`${JSON.stringify(body)}\n`)
      }
      const fail = (err: unknown) => reply(err instanceof ControlError ? err.status : 400, { error: err instanceof Error ? err.message : String(err) })
      const url = (req.url ?? '').split('?')[0] ?? ''
      const route = (pattern: RegExp, method: string): string[] | null => {
        const m = pattern.exec(url)
        if (!m) return null
        if (req.method !== method) throw new ControlError(`Use ${method}`, 405)
        return m.slice(1)
      }
      const run = async () => {
        const remote = route(/^\/remote\/([^/#]+)$/, 'POST')
        if (remote) {
          req.resume()
          const r = await this.handlers.toPhone(remote[0] ?? '')
          return reply(200, r.url ? { ok: true, url: r.url } : { ok: true, url: '', note: 'Remote Control is starting but has no link yet. The session shows up in the Claude app shortly.' })
        }
        const send = route(/^\/send\/([^/#]+)$/, 'POST')
        if (send) {
          if (!this.handlers.send) throw new ControlError('Not available', 404)
          const message = text((await readJson(req))['message'], 'message', true)
          return reply(200, await this.handlers.send(send[0] ?? '', message))
        }
        if (route(/^\/new$/, 'POST')) {
          if (!this.handlers.create) throw new ControlError('Not available', 404)
          return reply(200, await this.handlers.create(parseNewSession(await readJson(req))))
        }
        if (route(/^\/sessions$/, 'GET')) {
          if (!this.handlers.sessions) throw new ControlError('Not available', 404)
          req.resume()
          return reply(200, (await this.handlers.sessions()) as object)
        }
        throw new ControlError(`Not found. Use ${ROUTES}.`, 404)
      }
      run().catch(fail)
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(this.file, () => resolve())
    })
    await chmod(this.file, 0o600)
    this.server = server
  }

  async dispose(): Promise<void> {
    const server = this.server
    this.server = null
    if (!server) return
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await rm(this.file, { force: true })
  }
}
