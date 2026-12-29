import { execFile } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import { MAX_ITEMS_PER_CHECK, MAX_RUNS_KEPT, isDue, itemKey, nextFor, parseItems, reusableSession, sanitizeSchedule, type Schedule, type ScheduleCheck, type ScheduleRun, type ScheduleView } from '../shared/schedules'

type Seen = Record<string, number>
type State = { schedules: Schedule[]; runs: ScheduleRun[]; seen: Record<string, Seen>; checks: Record<string, ScheduleCheck> }
export type StartRun = (s: Schedule, previous?: string, items?: string[]) => Promise<string>
export type RunCheck = (s: Schedule) => Promise<string>

const TICK_MS = 10_000
const FORGET_AFTER_MISSES = 2

const empty = (): State => ({ schedules: [], runs: [], seen: {}, checks: {} })
const record = <T>(raw: unknown, ok: (v: unknown) => v is T): Record<string, T> =>
  Object.fromEntries(Object.entries(typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {}).filter((e): e is [string, T] => ok(e[1])))
const toSeen = (v: unknown): Seen | null => {
  if (Array.isArray(v)) return Object.fromEntries(v.filter((k): k is string => typeof k === 'string').map((k) => [k, 0]))
  if (typeof v !== 'object' || v === null) return null
  return Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === 'number'))
}
const readSeen = (raw: unknown): Record<string, Seen> =>
  Object.fromEntries(Object.entries(typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {}).flatMap(([id, v]) => {
    const seen = toSeen(v)
    return seen ? [[id, seen]] : []
  }))
const isCheck = (v: unknown): v is ScheduleCheck => typeof (v as ScheduleCheck | null)?.at === 'string'

export function runCheckCommand(command: string, cwd: string, timeoutMs = 60_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(process.env['SHELL'] || '/bin/zsh', ['-lc', command], { cwd, timeout: timeoutMs, maxBuffer: 1024 * 1024, env: process.env }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout)
      const killed = (err as { killed?: boolean }).killed
      const detail = String(stderr).trim().split('\n').slice(-3).join(' ').slice(0, 300)
      reject(new Error(killed ? `The check command did not finish in ${Math.round(timeoutMs / 1000)} seconds.` : `The check command failed${detail ? `: ${detail}` : '.'}`))
    })
  })
}

export class Schedules {
  private state: State = empty()
  private loaded: Promise<void> | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private readonly running = new Set<string>()
  private writing = Promise.resolve()

  constructor(
    private readonly file: string,
    private readonly startRun: StartRun,
    private readonly onChange: () => void,
    private readonly now: () => Date = () => new Date(),
    private readonly runCheck: RunCheck = () => Promise.reject(new Error('Checks are not available.'))
  ) {}

  private load(): Promise<void> {
    this.loaded ??= readFile(this.file, 'utf8')
      .then((raw) => {
        const o = JSON.parse(raw) as Partial<State>
        const schedules: Schedule[] = []
        for (const s of Array.isArray(o.schedules) ? o.schedules : []) {
          try {
            const clean = sanitizeSchedule(s)
            const rec = s as Partial<Schedule>
            if (typeof rec.id === 'string' && typeof rec.updatedAt === 'string') schedules.push({ ...clean, id: rec.id, updatedAt: rec.updatedAt })
          } catch {
            continue
          }
        }
        const runs = (Array.isArray(o.runs) ? o.runs : []).filter((r): r is ScheduleRun => typeof r?.scheduleId === 'string' && typeof r?.at === 'string')
        this.state = { schedules, runs, seen: readSeen(o.seen), checks: record(o.checks, isCheck) }
      })
      .catch(() => {
        this.state = empty()
      })
    return this.loaded
  }

  private save(): Promise<void> {
    const body = JSON.stringify(this.state, null, 2)
    this.writing = this.writing.then(async () => {
      await mkdir(dirname(this.file), { recursive: true })
      const tmp = `${this.file}.${randomUUID()}.tmp`
      await writeFile(tmp, body, { encoding: 'utf8', mode: 0o600 })
      await rename(tmp, this.file)
    })
    return this.writing
  }

  async list(): Promise<ScheduleView[]> {
    await this.load()
    return this.state.schedules.map((s) => {
      const runs = this.state.runs.filter((r) => r.scheduleId === s.id).sort((a, b) => (a.at < b.at ? 1 : -1))
      const lastCheck = s.check ? this.state.checks[s.id] : undefined
      const next = s.enabled ? nextFor(s, runs, lastCheck?.at) : null
      return { ...s, runs, nextAt: next ? next.toISOString() : null, running: this.running.has(s.id), ...(lastCheck ? { lastCheck } : {}) }
    })
  }

  async upsert(raw: unknown): Promise<ScheduleView[]> {
    await this.load()
    const input = sanitizeSchedule(raw)
    if (!existsSync(input.cwd) || !statSync(input.cwd).isDirectory()) throw new Error(`Folder not found: ${input.cwd}`)
    const updatedAt = this.now().toISOString()
    const at = input.id ? this.state.schedules.findIndex((s) => s.id === input.id) : -1
    if (input.id && at < 0) throw new Error('That schedule is gone. Refresh and try again.')
    const next: Schedule = { ...input, id: input.id ?? randomUUID(), updatedAt }
    if (at >= 0) this.state.schedules[at] = next
    else this.state.schedules.push(next)
    await this.save()
    this.onChange()
    return this.list()
  }

  async setEnabled(id: unknown, enabled: unknown): Promise<ScheduleView[]> {
    await this.load()
    const s = this.state.schedules.find((x) => x.id === id)
    if (!s || typeof enabled !== 'boolean') throw new Error('That schedule is gone. Refresh and try again.')
    s.enabled = enabled
    if (enabled) s.updatedAt = this.now().toISOString()
    await this.save()
    this.onChange()
    return this.list()
  }

  async remove(id: unknown): Promise<ScheduleView[]> {
    await this.load()
    this.state.schedules = this.state.schedules.filter((s) => s.id !== id)
    this.state.runs = this.state.runs.filter((r) => r.scheduleId !== id)
    if (typeof id === 'string') {
      delete this.state.seen[id]
      delete this.state.checks[id]
    }
    await this.save()
    this.onChange()
    return this.list()
  }

  async runNow(id: unknown): Promise<ScheduleView[]> {
    await this.load()
    const s = this.state.schedules.find((x) => x.id === id)
    if (!s) throw new Error('That schedule is gone. Refresh and try again.')
    await this.run(s, true)
    return this.list()
  }

  private async run(s: Schedule, manual: boolean): Promise<void> {
    if (this.running.has(s.id)) throw new Error('This schedule is already starting a session.')
    this.running.add(s.id)
    if (s.check) return this.check(s, manual)
    const run: ScheduleRun = { scheduleId: s.id, at: this.now().toISOString(), ...(manual ? { manual } : {}) }
    this.state.runs.push(run)
    this.onChange()
    try {
      const previous = s.reuse ? reusableSession(this.state.runs.filter((r) => r.scheduleId === s.id && r !== run)) : undefined
      run.sessionId = await this.startRun(s, previous)
    } catch (err) {
      run.error = err instanceof Error ? err.message : String(err)
    } finally {
      await this.finish(s)
    }
    if (run.error && manual) throw new Error(run.error)
  }

  private async check(s: Schedule, manual: boolean): Promise<void> {
    const at = this.now().toISOString()
    let failure: string | undefined
    try {
      const items = parseItems(await this.runCheck(s))
      const seen = this.state.seen[s.id] ?? {}
      const present = new Set(items.map(itemKey))
      const fresh = items.filter((item) => !(itemKey(item) in seen))
      const batch = fresh.slice(0, MAX_ITEMS_PER_CHECK)
      const next: Seen = {}
      for (const [key, misses] of Object.entries(seen)) {
        if (present.has(key)) next[key] = 0
        else if (misses + 1 < FORGET_AFTER_MISSES) next[key] = misses + 1
      }
      for (const item of batch) next[itemKey(item)] = 0
      this.state.seen[s.id] = next
      this.state.checks[s.id] = { at, found: items.length, fresh: fresh.length }
      const groups = s.reuse ? (batch.length ? [batch] : []) : batch.map((item) => [item])
      for (const group of groups) {
        if (!this.state.schedules.some((x) => x.id === s.id)) break
        const previous = s.reuse ? reusableSession(this.state.runs.filter((r) => r.scheduleId === s.id)) : undefined
        const run: ScheduleRun = { scheduleId: s.id, at: this.now().toISOString(), ...(group.length === 1 ? { item: group[0] } : { items: group }), ...(manual ? { manual } : {}) }
        this.state.runs.push(run)
        this.onChange()
        try {
          run.sessionId = await this.startRun(s, previous, group)
        } catch (err) {
          run.error = err instanceof Error ? err.message : String(err)
        }
      }
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err)
      this.state.checks[s.id] = { at, found: 0, fresh: 0, error: failure }
    } finally {
      await this.finish(s)
    }
    if (failure && manual) throw new Error(failure)
  }

  private async finish(s: Schedule): Promise<void> {
    this.running.delete(s.id)
    const mine = this.state.runs.filter((r) => r.scheduleId === s.id)
    const drop = new Set(mine.slice(0, Math.max(0, mine.length - MAX_RUNS_KEPT)))
    this.state.runs = this.state.runs.filter((r) => !drop.has(r))
    await this.save().catch(() => undefined)
    this.onChange()
  }

  async tick(): Promise<void> {
    await this.load()
    const now = this.now()
    const due = this.state.schedules.filter((s) => !this.running.has(s.id) && isDue(s, this.state.runs.filter((r) => r.scheduleId === s.id), now, s.check ? this.state.checks[s.id]?.at : undefined))
    await Promise.all(due.map((s) => this.run(s, false).catch(() => undefined)))
  }

  start(): void {
    if (this.timer) return
    void this.tick()
    this.timer = setInterval(() => void this.tick(), TICK_MS)
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }
}
