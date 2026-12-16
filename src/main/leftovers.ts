import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { DoctorCheck } from '../shared/settings'

const run = promisify(execFile)

export type Proc = { pid: number; ppid: number; pgid: number; uid: number; cpu: number; command: string }
export type Leftover = Proc & { task: string }

// A Claude Code Bash task writes its output to $TMPDIR/claude-<uid>/<project>/<session>/tasks/<id>.output
const TASK_FILE = /\/claude-\d+\/.+\/tasks\/[^/]+\.output$/

export function parsePs(out: string): Proc[] {
  const procs: Proc[] = []
  for (const line of out.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([\d.]+)\s+(.+)$/)
    if (!m) continue
    const [, pid, ppid, pgid, uid, cpu, command] = m
    procs.push({ pid: Number(pid), ppid: Number(ppid), pgid: Number(pgid), uid: Number(uid), cpu: Number(cpu), command: command ?? '' })
  }
  return procs
}

export function parseLsof(out: string): Map<number, string> {
  const files = new Map<number, string>()
  let pid = 0
  for (const line of out.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1))
    else if (line.startsWith('n') && pid && TASK_FILE.test(line.slice(1)) && !files.has(pid)) files.set(pid, line.slice(1))
  }
  return files
}

// A task's commands run in their own process group, led by the shell Claude started. When that shell is gone,
// the rest of the group is reparented to launchd (ppid 1) and keeps running with nobody reading its output.
export function pickLeftovers(procs: Proc[], taskFiles: Map<number, string>, uid: number, self: number): Leftover[] {
  const alive = new Set(procs.map((p) => p.pid))
  const orphan = (p: Proc) => p.ppid === 1 && p.uid === uid && p.pid !== self && !(p.pgid !== p.pid && alive.has(p.pgid))
  const groups = new Map<number, string>()
  for (const p of procs) {
    const task = taskFiles.get(p.pid)
    if (task && orphan(p) && !groups.has(p.pgid)) groups.set(p.pgid, task)
  }
  return procs.filter((p) => orphan(p) && groups.has(p.pgid)).map((p) => ({ ...p, task: groups.get(p.pgid)! }))
}

async function stdout(cmd: string, args: string[]): Promise<string> {
  try {
    return (await run(cmd, args, { timeout: 15_000, maxBuffer: 8 * 1024 * 1024 })).stdout
  } catch (err) {
    // lsof exits 1 when one of the listed processes is already gone, but still prints the rest
    const out = (err as { stdout?: string }).stdout
    if (out) return out
    throw err
  }
}

export async function findLeftovers(): Promise<Leftover[]> {
  const uid = process.getuid?.() ?? -1
  const procs = parsePs(await stdout('ps', ['-Ao', 'pid=,ppid=,pgid=,uid=,pcpu=,command=']))
  const candidates = procs.filter((p) => p.ppid === 1 && p.uid === uid && p.pid !== process.pid)
  if (!candidates.length) return []
  const files = parseLsof(await stdout('lsof', ['-a', '-p', candidates.map((p) => p.pid).join(','), '-d', '0-2', '-Fpn']))
  return pickLeftovers(procs, files, uid, process.pid)
}

export async function stopLeftovers(): Promise<number> {
  let stopped = 0
  for (const p of await findLeftovers()) {
    try {
      process.kill(p.pid, 'SIGTERM')
      stopped++
    } catch {
      continue
    }
  }
  return stopped
}

const name = (command: string) => command.split(/\s+/)[0]?.split('/').pop() ?? command

export function leftoversCheck(list: Leftover[] | null): DoctorCheck {
  const base = { id: 'leftovers', label: 'Leftover processes' }
  if (!list) return { ...base, status: 'warn', value: 'Unknown', detail: 'Could not list running processes.' }
  if (!list.length) return { ...base, status: 'ok', value: 'None', detail: 'No commands left running by ended Claude sessions.' }
  const cpu = Math.round(list.reduce((sum, p) => sum + p.cpu, 0))
  return {
    ...base,
    status: 'warn',
    value: `${list.length} running · ${cpu}% CPU`,
    detail: `Left running by ended Claude sessions: ${[...new Set(list.map((p) => name(p.command)))].join(', ')}`,
    action: { id: 'stopLeftovers', label: 'Stop' }
  }
}
