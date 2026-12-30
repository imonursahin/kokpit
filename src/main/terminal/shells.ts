import { existsSync, statSync } from 'node:fs'
import type { TerminalEvent } from './index'

const LOG_LIMIT = 256 * 1024

type Start = (command: string[], cols: unknown, rows: unknown, opts: { cwd: string; env?: NodeJS.ProcessEnv }) => string

export class SessionShells {
  private bySession = new Map<string, { termId: string; log: string }>()

  constructor(
    private readonly start: Start,
    private readonly kill: (termId: string) => void,
    private readonly shell: string = process.env['SHELL'] || '/bin/zsh',
    private readonly envFor: (shell: string) => NodeJS.ProcessEnv | undefined = () => undefined
  ) {}

  open(sessionId: string, cwd: unknown, cols: unknown, rows: unknown): string | { id: string; backlog: string } {
    const running = this.bySession.get(sessionId)
    if (running) return { id: running.termId, backlog: running.log }
    if (typeof cwd !== 'string' || !cwd || !existsSync(cwd) || !statSync(cwd).isDirectory()) throw new Error(`Folder not found: ${String(cwd)}`)
    const env = this.envFor(this.shell)
    const termId = this.start([this.shell, '-l'], cols, rows, env ? { cwd, env } : { cwd })
    this.bySession.set(sessionId, { termId, log: '' })
    return termId
  }

  close(sessionId: string): void {
    const e = this.bySession.get(sessionId)
    if (e) this.kill(e.termId)
  }

  onTerminal(ev: TerminalEvent): void {
    for (const [sessionId, e] of this.bySession) {
      if (e.termId !== ev.id) continue
      if (ev.type === 'exit') this.bySession.delete(sessionId)
      else e.log = (e.log + ev.data).slice(-LOG_LIMIT)
      return
    }
  }
}
