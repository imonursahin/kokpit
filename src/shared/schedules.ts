import { MODES, type RunnerEffort, type RunnerMode } from './runner'

export type Repeat = { kind: 'days'; days: number[]; time: string } | { kind: 'hours'; every: number; from: string; to: string } | { kind: 'every'; seconds: number } | { kind: 'once'; at: string }

export type Check = { kind: 'command'; command: string } | { kind: 'claude'; prompt: string }

export type ScheduleCheck = { at: string; found: number; fresh: number; error?: string }

export type Schedule = {
  id: string
  name: string
  prompt: string
  cwd: string
  repeat: Repeat
  model?: string
  effort?: RunnerEffort
  mode?: RunnerMode
  enabled: boolean
  reuse: boolean
  check?: Check
  updatedAt: string
}

export type ScheduleRun = { scheduleId: string; at: string; sessionId?: string; error?: string; manual?: boolean; item?: string; items?: string[] }

export type ScheduleView = Schedule & { runs: ScheduleRun[]; nextAt: string | null; running: boolean; lastCheck?: ScheduleCheck }

export type ScheduleInput = Omit<Schedule, 'id' | 'updatedAt'> & { id?: string }

export const MAX_RUNS_KEPT = 20
export const MAX_ITEMS_PER_CHECK = 5
export const MAX_ITEM_LENGTH = 300

export function minSeconds(check?: Check): number {
  return check?.kind === 'command' ? 30 : check?.kind === 'claude' ? 60 : 300
}

export function itemKey(item: string): string {
  return item.split(/\s+/)[0] ?? item
}

export function parseItems(text: string): string[] {
  const items = new Map<string, string>()
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().slice(0, MAX_ITEM_LENGTH)
    if (!line || /^none\.?$/i.test(line) || items.has(itemKey(line))) continue
    items.set(itemKey(line), line)
    if (items.size >= 50) break
  }
  return [...items.values()]
}

const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'ToolSearch', 'ListMcpResourcesTool', 'ReadMcpResourceTool'])
const WRITE_WORDS = /(^|_)(write|create|update|delete|remove|purge|restart|rollout|refresh|send|post|put|patch|apply|set|add|edit|upload|approve|merge|close|cancel|kill|trigger|run|execute|invoke|start|stop)(_|$)/i

export function isReadOnlyTool(name: string): boolean {
  if (READ_TOOLS.has(name)) return true
  if (!name.startsWith('mcp__')) return false
  const leaf = name.split('__').slice(2).join('__')
  return !!leaf && !WRITE_WORDS.test(leaf)
}

export const CHECK_INSTRUCTIONS =
  'You are a background check. Look only, never change anything. Answer with one line per item you find and nothing else: a short stable key for the item (an id or a URL) followed by a one-line summary. If there is nothing, answer NONE.'

export function itemPrompt(prompt: string, items: string[]): string {
  if (items.length === 1) return `${prompt}\n\nItem: ${items[0]}`
  return `${prompt}\n\nItems:\n${items.map((i) => `- ${i}`).join('\n')}`
}

export function runLabel(run: ScheduleRun): string | undefined {
  const items = run.items ?? (run.item ? [run.item] : [])
  if (!items.length) return undefined
  return items.length === 1 ? itemLabel(items[0] ?? '') : `${items.length} items: ${items.map(itemLabel).join(', ')}`
}

export function itemLabel(item: string): string {
  const pr = /github\.com\/[^/\s]+\/([^/\s]+)\/pull\/(\d+)/.exec(item)
  return pr ? `${pr[1]} #${pr[2]}` : item
}

export function itemTitle(name: string, item: string): string {
  const title = `${name} · ${itemLabel(item)}`
  return title.length > 80 ? `${title.slice(0, 79)}…` : title
}
const EFFORTS: RunnerEffort[] = ['low', 'medium', 'high', 'xhigh', 'max']
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/

const minutesOf = (time: string): number => {
  const m = TIME.exec(time)
  return m ? Number(m[1]) * 60 + Number(m[2]) : -1
}

const atMinutes = (day: Date, minutes: number): Date => {
  const d = new Date(day)
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
  return d
}

export function nextRun(repeat: Repeat, after: Date): Date | null {
  if (repeat.kind === 'once') {
    const at = new Date(repeat.at)
    return Number.isFinite(at.getTime()) && at > after ? at : null
  }
  if (repeat.kind === 'every') return new Date(after.getTime() + repeat.seconds * 1000)
  for (let offset = 0; offset <= 7; offset++) {
    const day = new Date(after)
    day.setDate(day.getDate() + offset)
    if (repeat.kind === 'days') {
      if (!repeat.days.includes(day.getDay())) continue
      const at = atMinutes(day, minutesOf(repeat.time))
      if (at > after) return at
      continue
    }
    const from = minutesOf(repeat.from)
    const to = Math.max(from, minutesOf(repeat.to))
    for (let m = from; m <= to; m += repeat.every * 60) {
      const at = atMinutes(day, m)
      if (at > after) return at
    }
  }
  return null
}

export function reusableSession(runs: ScheduleRun[]): string | undefined {
  return [...runs].sort((a, b) => (a.at < b.at ? 1 : -1)).find((r) => r.sessionId && !r.sessionId.startsWith('pending-'))?.sessionId
}

export function lastRunAt(runs: ScheduleRun[]): string | undefined {
  return runs.filter((r) => !r.manual).reduce<string | undefined>((max, r) => (!max || r.at > max ? r.at : max), undefined)
}

export function nextFor(s: Schedule, runs: ScheduleRun[], checkedAt?: string): Date | null {
  const base = [lastRunAt(runs), checkedAt].reduce<string>((max, at) => (at && at > max ? at : max), s.updatedAt)
  return nextRun(s.repeat, new Date(base))
}

export function isDue(s: Schedule, runs: ScheduleRun[], now: Date, checkedAt?: string): boolean {
  if (!s.enabled) return false
  const next = nextFor(s, runs, checkedAt)
  return !!next && next <= now
}

export function describeEvery(seconds: number): string {
  if (seconds % 3600 === 0) return seconds === 3600 ? 'Every hour' : `Every ${seconds / 3600} hours`
  if (seconds % 60 === 0) return seconds === 60 ? 'Every minute' : `Every ${seconds / 60} min`
  return `Every ${seconds}s`
}

export function describeRepeat(r: Repeat): string {
  if (r.kind === 'once') {
    const d = new Date(r.at)
    return `Once · ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
  }
  if (r.kind === 'every') return describeEvery(r.seconds)
  if (r.kind === 'hours') return `Every ${r.every === 1 ? 'hour' : `${r.every} hours`} · ${r.from}–${r.to}`
  const days = [...r.days].sort((a, b) => a - b).join(',')
  const label = days === '1,2,3,4,5' ? 'Weekdays' : days === '0,1,2,3,4,5,6' ? 'Every day' : days === '0,6' ? 'Weekends' : r.days.length === 1 ? `${DAY_NAMES[r.days[0] ?? 0]}s` : [...r.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAY_NAMES[d]?.slice(0, 3)).join(', ')
  return `${label} · ${r.time}`
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function sanitizeRepeat(raw: unknown): Repeat {
  const o = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  if (o['kind'] === 'once') {
    const at = typeof o['at'] === 'string' ? new Date(o['at']) : new Date(NaN)
    if (!Number.isFinite(at.getTime())) throw new Error('Pick a date and time for the run.')
    return { kind: 'once', at: at.toISOString() }
  }
  if (o['kind'] === 'hours') {
    const every = typeof o['every'] === 'number' && Number.isInteger(o['every']) ? o['every'] : 0
    if (every < 1 || every > 12) throw new Error('Every must be between 1 and 12 hours.')
    const from = typeof o['from'] === 'string' && TIME.test(o['from']) ? o['from'] : ''
    const to = typeof o['to'] === 'string' && TIME.test(o['to']) ? o['to'] : ''
    if (!from || !to) throw new Error('Pick a start and end time like 09:00.')
    if (minutesOf(to) < minutesOf(from)) throw new Error('The end time must be after the start time.')
    return { kind: 'hours', every, from, to }
  }
  if (o['kind'] === 'every') {
    const seconds = typeof o['seconds'] === 'number' && Number.isInteger(o['seconds']) ? o['seconds'] : 0
    if (seconds < 30 || seconds > 86_400) throw new Error('Pick an interval between 30 seconds and 24 hours.')
    return { kind: 'every', seconds }
  }
  if (o['kind'] === 'days') {
    const days = Array.isArray(o['days']) ? [...new Set(o['days'].filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b) : []
    if (!days.length) throw new Error('Pick at least one day.')
    const time = typeof o['time'] === 'string' && TIME.test(o['time']) ? o['time'] : ''
    if (!time) throw new Error('Pick a time like 09:00.')
    return { kind: 'days', days, time }
  }
  throw new Error('Pick how often it repeats.')
}

export function sanitizeCheck(raw: unknown): Check | undefined {
  const o = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : null
  if (!o) return undefined
  if (o['kind'] === 'command') {
    const command = typeof o['command'] === 'string' ? o['command'].trim() : ''
    if (!command) throw new Error('Write the command that lists the items, one per line.')
    if (command.length > 2000) throw new Error('The check command is too long, keep it under 2000 characters.')
    return { kind: 'command', command }
  }
  if (o['kind'] === 'claude') {
    const prompt = typeof o['prompt'] === 'string' ? o['prompt'].trim() : ''
    if (!prompt) throw new Error('Write what Claude should look for in the check.')
    if (prompt.length > 4000) throw new Error('The check is too long, keep it under 4000 characters.')
    return { kind: 'claude', prompt }
  }
  return undefined
}

export function sanitizeSchedule(raw: unknown): ScheduleInput {
  const o = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const name = typeof o['name'] === 'string' ? o['name'].replace(/\s+/g, ' ').trim() : ''
  if (!name || name.length > 80) throw new Error('Give it a name up to 80 characters.')
  const prompt = typeof o['prompt'] === 'string' ? o['prompt'].trim() : ''
  if (!prompt) throw new Error('Write the message Claude gets on each run.')
  if (prompt.length > 8000) throw new Error('The message is too long, keep it under 8000 characters.')
  const cwd = typeof o['cwd'] === 'string' ? o['cwd'].trim() : ''
  if (!cwd.startsWith('/')) throw new Error('Pick a repository or an absolute folder.')
  const id = typeof o['id'] === 'string' && /^[a-z0-9-]{1,64}$/.test(o['id']) ? o['id'] : undefined
  const model = typeof o['model'] === 'string' && /^claude-[a-z0-9.-]{1,60}$/.test(o['model']) ? o['model'] : undefined
  const effort = typeof o['effort'] === 'string' && (EFFORTS as string[]).includes(o['effort']) ? (o['effort'] as RunnerEffort) : undefined
  const mode = typeof o['mode'] === 'string' && (MODES as string[]).includes(o['mode']) ? (o['mode'] as RunnerMode) : undefined
  const repeat = sanitizeRepeat(o['repeat'])
  const check = sanitizeCheck(o['check'])
  if (repeat.kind === 'every' && repeat.seconds < minSeconds(check)) {
    throw new Error(check ? `A ${check.kind === 'claude' ? 'Claude' : 'command'} check runs at most ${describeEvery(minSeconds(check)).toLowerCase()}.` : 'Without a check, a schedule runs at most every 5 minutes. Add a check to look more often.')
  }
  return { ...(id ? { id } : {}), name, prompt, cwd, repeat, ...(check ? { check } : {}), enabled: o['enabled'] !== false, reuse: o['reuse'] !== false, ...(model ? { model } : {}), ...(effort ? { effort } : {}), ...(mode ? { mode } : {}) }
}
