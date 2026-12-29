import { execFile } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { open, readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import type { SessionIndexItem } from '../../shared/sessionIndex'
import type { DetailFile, DetailStep, DetailStepKind, DetailTurn, GateAsk, GateHold, SessionDetailData, SubagentDetail, WorkflowRun, WorkflowStep } from '../../shared/sessionDetail'
import { editAsDiff, isTestPath, lineCount, parseUnifiedDiff } from './diff'
import { contextTokens, contextWindow, costOf, type Usage } from './pricing'
import { commandDir, redirectTarget, scriptOf, scriptTargets } from '../../shared/shellRedirect'
import { homedir } from 'node:os'
import { gitRoot } from './repo'

const run = promisify(execFile)

const MAX_TURNS = 60
const MAX_TEXT = 200_000
const MAX_OUTPUT = 8000

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const chain = (o: Obj): { uuid?: string; parentUuid?: string } => ({ uuid: str(o['uuid']) || undefined, parentUuid: str(o['parentUuid']) || undefined })
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n…` : s)

export function clipOutput(s: string, n = MAX_OUTPUT): string {
  if (s.length <= n) return s
  const head = s.slice(0, Math.floor(n * 0.4))
  const tail = s.slice(s.length - Math.floor(n * 0.6))
  const headCut = head.lastIndexOf('\n') > 0 ? head.slice(0, head.lastIndexOf('\n')) : head
  const tailCut = tail.indexOf('\n') >= 0 ? tail.slice(tail.indexOf('\n') + 1) : tail
  const hidden = lineCount(s) - lineCount(headCut) - lineCount(tailCut)
  return `${headCut}\n… ${hidden} line${hidden === 1 ? '' : 's'} hidden …\n${tailCut}`
}

const diffText = (oldText: string, newText: string) =>
  [...(oldText ? oldText.split('\n').map((l) => `- ${l}`) : []), ...(newText ? newText.split('\n').map((l) => `+ ${l}`) : [])].join('\n')

function argSummary(input: Obj): string {
  return Object.entries(input)
    .filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
    .slice(0, 3)
    .map(([k, v]) => `${k}: ${String(v).replace(/\s+/g, ' ').slice(0, 60)}`)
    .join(', ')
}

type ClaudeTurn = Extract<DetailTurn, { kind: 'claude' }>
type EditRecord = { path: string; oldText: string; newText: string; created: boolean }

function rel(path: string, base: string): string {
  return base && path.startsWith(`${base}/`) ? path.slice(base.length + 1) : path
}

export function todoStep(input: Obj): DetailStep {
  const todos = (Array.isArray(input['todos']) ? input['todos'] : []).filter(isObj)
  const done = todos.filter((t) => t['status'] === 'completed').length
  const active = todos.find((t) => t['status'] === 'in_progress')
  const mark = (s: unknown) => (s === 'completed' ? '[x]' : s === 'in_progress' ? '[>]' : '[ ]')
  return {
    kind: 'todo',
    label: 'Todos',
    target: `${done}/${todos.length} done${active ? ` · ${str(active['activeForm']) || str(active['content'])}` : ''}`,
    state: 'done',
    output: todos.map((t) => `${mark(t['status'])} ${str(t['content'])}`).join('\n')
  }
}

function stepFor(name: string, input: Obj, cwd: string): DetailStep {
  const path = rel(str(input['file_path']) || str(input['notebook_path']) || str(input['path']), cwd)
  const step = (kind: DetailStepKind, label: string, target: string, extra: Partial<DetailStep> = {}): DetailStep => ({
    kind,
    label,
    target,
    state: 'done',
    ...extra
  })
  switch (name) {
    case 'Read':
      return step('read', 'Read', path)
    case 'Edit':
      return step('edit', 'Edited', path, { add: lineCount(str(input['new_string'])), del: lineCount(str(input['old_string'])), output: clipOutput(diffText(str(input['old_string']), str(input['new_string']))) })
    case 'MultiEdit': {
      const edits = Array.isArray(input['edits']) ? input['edits'].filter(isObj) : []
      return step('edit', 'Edited', path, {
        add: edits.reduce((s, e) => s + lineCount(str(e['new_string'])), 0),
        del: edits.reduce((s, e) => s + lineCount(str(e['old_string'])), 0),
        output: clipOutput(edits.map((e) => diffText(str(e['old_string']), str(e['new_string']))).join('\n\n'))
      })
    }
    case 'NotebookEdit':
      return step('edit', 'Edited', path)
    case 'Write':
      return step('create', 'Wrote', path, { add: lineCount(str(input['content'])), output: clipOutput(diffText('', str(input['content']))) })
    case 'Bash':
      return step('command', 'Ran', str(input['command']).split('\n')[0] ?? '', str(input['command']).includes('\n') ? { command: str(input['command']) } : {})
    case 'Grep':
      return step('search', 'Searched', str(input['pattern']))
    case 'Glob':
      return step('search', 'Found', str(input['pattern']))
    case 'WebFetch':
      return step('fetch', 'Fetched', str(input['url']))
    case 'WebSearch':
      return step('fetch', 'Searched the web', str(input['query']))
    case 'Agent':
    case 'Task':
      return step('command', 'Agent', str(input['description']))
    case 'Skill':
      return step('read', 'Skill', str(input['skill']))
    case 'TodoWrite':
      return todoStep(input)
    case 'ExitPlanMode':
      return step('read', 'Plan', str(input['plan']).split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '') ?? '', { output: clipOutput(str(input['plan']), MAX_TEXT) })
    case 'AskUserQuestion': {
      const qs = (Array.isArray(input['questions']) ? input['questions'] : []).filter(isObj)
      return step('command', 'Asked', str(qs[0]?.['question']) + (qs.length > 1 ? ` (+${qs.length - 1})` : ''))
    }
    default: {
      if (name.startsWith('mcp__')) {
        const parts = name.split('__')
        const tool = parts.slice(2).join(' ') || name
        const kind: DetailStepKind = /jira/i.test(name) ? 'jira' : 'fetch'
        const args = argSummary(input)
        return step(kind, 'Called', `${parts[1] ?? ''} · ${tool}${args ? ` (${args})` : ''}`)
      }
      return step('command', name, argSummary(input))
    }
  }
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter(isObj)
    .map((b) => (b['type'] === 'text' ? str(b['text']) : b['type'] === 'image' ? '[image]' : ''))
    .join('\n')
}

function imageCount(content: unknown): number {
  return Array.isArray(content) ? content.filter((b) => isObj(b) && b['type'] === 'image').length : 0
}

export const isRejection = (text: string) => /^The user doesn't want to (proceed|take this action)/.test(text.trim())

function resultMeta(step: DetailStep, text: string, isError: boolean): string {
  if (isError) return isRejection(text) ? 'Rejected' : (text.split('\n').find((l) => l.trim())?.slice(0, 80) ?? 'failed')
  if (step.label === 'Plan') return /approved/i.test(text) ? 'Approved' : ''
  if (step.label === 'Skill') return ''
  if (step.kind === 'read') {
    const n = lineCount(text)
    return n === 1 ? '1 line' : `${n} lines`
  }
  if (step.kind === 'search') {
    if (/^No (files|matches) found/i.test(text.trim())) return 'no matches'
    const found = /^Found (\d+)/.exec(text.trim())
    if (found) return `${found[1]} results`
    const n = text.split('\n').filter((l) => l.trim()).length
    return n ? `${n} results` : 'no matches'
  }
  return ''
}

function promptOf(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter(isObj)
    .filter((b) => b['type'] === 'text')
    .map((b) => str(b['text']))
    .join('\n')
}

const tag = (text: string, name: string): string | null => {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(text)
  return m ? (m[1] ?? '') : null
}

export function commandPrompt(text: string): string {
  const name = tag(text, 'command-name')?.trim()
  if (!name) return ''
  const args = tag(text, 'command-args')?.trim() ?? ''
  return `${name.startsWith('/') ? name : `/${name}`}${args ? ` ${args}` : ''}`
}

export function localCommandOutput(content: string): string {
  const out = [tag(content, 'local-command-stdout'), tag(content, 'local-command-stderr')].filter((x): x is string => !!x && !!x.trim())
  const raw = out.length ? out.join('\n\n') : /<local-command-std(out|err)>/.test(content) ? '' : content
  return raw.replace(/\x1b\[[0-9;]*m/g, '').trim()
}

function isNoise(text: string): boolean {
  const t = text.trimStart()
  return !t || t.startsWith('<command-') || t.startsWith('<local-command') || t.startsWith('<system-reminder>') || t.startsWith('Caveat:') || t.startsWith('[Request interrupted') || t.startsWith('<task-notification>')
}

const AGENT_MESSAGE = /^<agent-message from="([A-Za-z0-9_-]+)">\n?([\s\S]*?)<\/agent-message>\s*$/

export function agentReport(prompt: string): { id: string; text: string } | null {
  const m = AGENT_MESSAGE.exec(prompt.trim())
  if (!m?.[1]) return null
  let body = m[2] ?? ''
  const start = body.indexOf('The report follows:')
  if (start >= 0) body = body.slice(body.indexOf('\n', start) + 1)
  const text = body
    .split('\n')
    .map((l) => (l.startsWith('  ') ? l.slice(2) : l))
    .join('\n')
    .replace(/^\[harness:[^\n]*\]\s*/, '')
    .trim()
  return { id: m[1], text }
}

type AgentMeta = { id: string; type: string; description: string; finished: boolean; toolUseId: string; active: boolean }

const AGENT_ID = /^[A-Za-z0-9_-]{1,64}$/
const WORKFLOW_RUN = /^wf_[A-Za-z0-9-]{1,64}$/
const AGENT_ACTIVE_MS = 10 * 60_000

function subagentDir(sessionFile: string): string {
  return join(sessionFile.replace(/\.jsonl$/, ''), 'subagents')
}

async function readAgentMeta(dir: string, id: string, nowMs: number): Promise<AgentMeta | null> {
  try {
    const raw: unknown = JSON.parse(await readFile(join(dir, `agent-${id}.meta.json`), 'utf8'))
    if (!isObj(raw)) return null
    const mtime = await stat(join(dir, `agent-${id}.jsonl`)).then((s) => s.mtimeMs, () => 0)
    return {
      id,
      type: str(raw['agentType']) || 'agent',
      description: str(raw['description']),
      finished: raw['finished'] === true,
      toolUseId: str(raw['toolUseId']),
      active: nowMs - mtime < AGENT_ACTIVE_MS
    }
  } catch {
    return null
  }
}

async function subagentMetas(sessionFile: string, nowMs: number): Promise<AgentMeta[]> {
  const dir = subagentDir(sessionFile)
  const names = await readdir(dir).catch(() => [] as string[])
  const ids = names.filter((n) => n.startsWith('agent-') && n.endsWith('.meta.json')).map((n) => n.slice(6, -10)).filter((id) => AGENT_ID.test(id))
  return (await Promise.all(ids.map((id) => readAgentMeta(dir, id, nowMs)))).filter((m): m is AgentMeta => m !== null)
}

export function taskNotification(prompt: string): { toolUseId: string; status: string } | null {
  const text = prompt.trim()
  if (!text.startsWith('<task-notification>')) return null
  const toolUseId = tag(text, 'tool-use-id')?.trim()
  const status = tag(text, 'status')?.trim()
  return toolUseId && status ? { toolUseId, status } : null
}

const HOOK_STATES: Record<string, DetailStep['state']> = {
  hook_blocking_error: 'error',
  hook_non_blocking_error: 'error',
  hook_cancelled: 'error',
  hook_system_message: 'done'
}

function firstText(v: unknown, depth = 0): string {
  if (typeof v === 'string') return v
  if (!isObj(v) || depth > 3) return ''
  for (const key of ['blockingError', 'error', 'stderr', 'content', 'message']) {
    const t = firstText(v[key], depth + 1)
    if (t.trim()) return t
  }
  return ''
}

export function hookStep(att: Obj): DetailStep | null {
  const state = HOOK_STATES[str(att['type'])]
  if (!state) return null
  const event = str(att['hookEvent'])
  if (att['type'] === 'hook_system_message' && event === 'SessionStart') return null
  const text = (att['type'] === 'hook_cancelled' ? firstText(att) || 'Hook was cancelled' : firstText(att)).trim()
  if (!text) return null
  return {
    kind: 'command',
    label: `Hook · ${str(att['hookName']) || event || 'hook'}`,
    target: text.split('\n')[0]?.slice(0, 160) ?? '',
    state,
    output: clip(text, MAX_OUTPUT)
  }
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms)) return ''
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`
  return `${h}h ${m % 60}m`
}

function shortModel(model: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(model)
  if (!m?.[1]) return model
  const name = m[1][0]?.toUpperCase() + m[1].slice(1)
  return `${name} ${m[2]}${m[3] && m[3].length <= 2 ? `.${m[3]}` : ''}`
}

async function unpushedBase(root: string): Promise<string> {
  for (const ref of ['@{upstream}', 'origin/HEAD']) {
    try {
      return (await run('git', ['merge-base', 'HEAD', ref], { cwd: root, timeout: 10_000 })).stdout.trim() || 'HEAD'
    } catch {
      continue
    }
  }
  return 'HEAD'
}

export async function gitFiles(root: string, paths: string[], since?: string, context = 3): Promise<DetailFile[]> {
  if (!paths.length) return []
  const relPaths = paths.map((p) => rel(p, root))
  const opts = { cwd: root, maxBuffer: 32 * 1024 * 1024, timeout: 15_000 }
  let diff = ''
  try {
    const base = since ?? (await unpushedBase(root))
    diff = (await run('git', ['diff', '--no-color', '--no-ext-diff', `-U${context}`, base, '--', ...relPaths], opts)).stdout
  } catch (err) {
    if (!/bad revision|unknown revision|ambiguous argument 'HEAD'/i.test((err as Error).message)) throw err
  }
  const files: DetailFile[] = parseUnifiedDiff(diff).map((d) => ({ ...d, test: isTestPath(d.path) }))
  const { stdout: untracked } = await run('git', ['ls-files', '--others', '--exclude-standard', '--', ...relPaths], opts)
  for (const p of untracked.split('\n').filter(Boolean)) {
    try {
      const content = await readFile(`${root}/${p}`, 'utf8')
      const body = content.split('\n')
      files.push({
        path: p,
        change: 'A',
        add: body.length,
        del: 0,
        test: isTestPath(p),
        lines: [{ o: '', n: '', sign: '@', t: `@@ -0,0 +1,${body.length} @@` }, ...body.map((t, i) => ({ o: '' as const, n: i + 1, sign: '+' as const, t }))]
      })
    } catch {
      continue
    }
  }
  return files
}

const MAX_DIFF_LINES = 2000

const MAX_FULL_LINES = 6000

export async function fullFileDiff(root: string, path: string, source: 'git' | 'worktree'): Promise<{ lines: DetailFile['lines']; truncated: boolean }> {
  const top = gitRoot(root)
  if (!top || top !== root) throw new Error('This folder is not a git repository')
  const abs = resolve(root, path)
  if (abs !== root && !abs.startsWith(`${root}/`)) throw new Error('That file is outside the repository')
  const [file] = await gitFiles(root, [abs], source === 'worktree' ? 'HEAD' : undefined, 1_000_000)
  const lines = file?.lines ?? []
  return lines.length > MAX_FULL_LINES ? { lines: lines.slice(0, MAX_FULL_LINES), truncated: true } : { lines, truncated: false }
}

export async function workingTreeFiles(cwd: string): Promise<DetailFile[]> {
  const root = gitRoot(cwd)
  if (!root) throw new Error('This folder is not in a git repository')
  const opts = { cwd: root, maxBuffer: 32 * 1024 * 1024, timeout: 15_000 }
  let tracked = ''
  try {
    tracked = (await run('git', ['diff', '--name-only', '--no-ext-diff', 'HEAD'], opts)).stdout
  } catch (err) {
    if (!/bad revision|unknown revision|ambiguous argument 'HEAD'/i.test((err as Error).message)) throw err
  }
  const untracked = (await run('git', ['ls-files', '--others', '--exclude-standard'], opts)).stdout
  const paths = [...new Set([...tracked.split('\n'), ...untracked.split('\n')].filter(Boolean))].map((p) => join(root, p))
  const files = await gitFiles(root, paths, 'HEAD')
  return files.map((f) =>
    f.lines.length > MAX_DIFF_LINES ? { ...f, lines: [...f.lines.slice(0, MAX_DIFF_LINES), { o: '', n: '', sign: '@', t: `… ${f.lines.length - MAX_DIFF_LINES} more lines` }] } : f
  )
}

function transcriptFiles(edits: EditRecord[], base: string): DetailFile[] {
  const byPath = new Map<string, DetailFile>()
  for (const e of edits) {
    const path = rel(e.path, base)
    const f = byPath.get(path) ?? { path, change: e.created ? 'A' : 'M', add: 0, del: 0, test: isTestPath(path), lines: [] }
    const lines = editAsDiff(e.oldText, e.newText)
    f.lines.push(...lines)
    f.add += lineCount(e.newText)
    f.del += lineCount(e.oldText)
    byPath.set(path, f)
  }
  return [...byPath.values()]
}

const PLAN_FILE = /(^|\/)([A-Z][A-Z0-9]+-\d+-)?plan\.md$|\/\.claude\/plans\/[^/]+\.md$/i

export async function buildDetail(item: SessionIndexItem, nowMs = Date.now(), opts: { sidechain?: boolean; maxTurns?: number; processAlive?: boolean; liveTasks?: string[] } = {}): Promise<SessionDetailData> {
  const maxTurns = opts.maxTurns ?? MAX_TURNS
  const turns: DetailTurn[] = []
  const steps = new Map<string, DetailStep>()
  const seen = new Set<string>()
  const edits: EditRecord[] = []
  let current: ClaudeTurn | null = null
  let turnStart = ''
  let turnEnd = ''
  let turnCost = 0
  let model = item.model

  const closeTurn = () => {
    if (current && current.meta) {
      current.meta.time = formatDuration(Date.parse(turnEnd) - Date.parse(turnStart))
      current.meta.cost = `$${turnCost.toFixed(2)}`
    }
    current = null
    turnCost = 0
  }

  const retractUnanswered = () => {
    const last = turns[turns.length - 1]
    const onlyHooks =
      last?.kind === 'claude' && !last.text && !last.output && !last.parts?.some((p) => p.kind !== 'steps') && last.steps.every((s) => s.label.startsWith('Hook · '))
    const at = onlyHooks ? turns.length - 2 : turns.length - 1
    if (turns[at]?.kind !== 'user') {
      const prev = turns[turns.length - 1]
      if (!(prev?.kind === 'note' && prev.text === 'Interrupted')) {
        closeTurn()
        turns.push({ kind: 'note', text: 'Interrupted', tone: 'info' })
      }
      return
    }
    turns.splice(at)
    current = null
  }

  let lastUserAt = ''
  const reports = new Map<string, string>()
  const background = new Set<string>()
  const stops = new Map<string, string>()
  const finishBackground = (done: { toolUseId: string; status: string }) => {
    const step = steps.get(done.toolUseId)
    if (!step || !background.has(done.toolUseId)) return
    step.state = done.status === 'completed' ? 'done' : 'error'
    step.meta = done.status === 'completed' ? 'finished in background' : done.status
  }
  let lastContext = 0
  const rl = createInterface({ input: createReadStream(item.file, { encoding: 'utf8' }), crlfDelay: Infinity })
  for await (const raw of rl) {
    if (!raw.trim()) continue
    let o: unknown
    try {
      o = JSON.parse(raw)
    } catch {
      continue
    }
    if (!isObj(o) || (o['isSidechain'] === true && !opts.sidechain)) continue
    const type = str(o['type'])
    const ts = str(o['timestamp'])
    const message = isObj(o['message']) ? o['message'] : {}

    const compactNote = () => {
      const prev = turns.at(-1)
      if (prev?.kind === 'note' && prev.text === 'Conversation compacted') return
      closeTurn()
      turns.push({ kind: 'note', text: 'Conversation compacted' })
    }
    if (type === 'system' && str(o['subtype']) === 'compact_boundary') {
      compactNote()
      continue
    }
    if (type === 'user' && o['isCompactSummary'] === true) {
      compactNote()
      continue
    }

    if (type === 'user') {
      if (o['isMeta'] === true) continue
      const content = message['content']
      if (Array.isArray(content)) {
        for (const b of content.filter(isObj)) {
          if (b['type'] !== 'tool_result') continue
          const step = steps.get(str(b['tool_use_id']))
          if (!step) continue
          const text = resultText(b['content'])
          const isError = b['is_error'] === true
          const images = imageCount(b['content'])
          if (images) step.images = images
          step.state = isError && !isRejection(text) ? 'error' : 'done'
          step.meta = resultMeta(step, text, isError)
          const stopped = stops.get(str(b['tool_use_id']))
          if (stopped && !isError) {
            for (const [id, s] of steps) if (background.has(id) && s.taskId === stopped && s.state === 'running') Object.assign(s, { state: 'done', meta: 'stopped' })
          }
          const launched = isObj(o['toolUseResult']) ? o['toolUseResult'] : {}
          if (!isError && (launched['status'] === 'async_launched' || str(launched['backgroundTaskId']))) background.add(str(b['tool_use_id']))
          const taskId = str(launched['taskId']) || str(launched['backgroundTaskId'])
          if (!isError && taskId) step.taskId = taskId
          if (!isError && WORKFLOW_RUN.test(str(launched['runId']))) step.workflow = { runId: str(launched['runId']), name: str(launched['workflowName']) }
          if (!isError && background.has(str(b['tool_use_id']))) {
            step.state = 'running'
            step.meta = 'in background'
          }
          if (isError || !step.output) step.output = clipOutput(step.command ? `$ ${step.command}\n\n${text}` : text, step.kind === 'read' ? 2000 : MAX_OUTPUT)
        }
      }
      const prompt = promptOf(content)
      const finished = taskNotification(prompt)
      if (finished) {
        finishBackground(finished)
        continue
      }
      if (o['toolUseResult'] === undefined && prompt.trimStart().startsWith('[Request interrupted')) {
        retractUnanswered()
        continue
      }
      const command = commandPrompt(prompt)
      if (command) {
        closeTurn()
        turns.push({ kind: 'user', text: clip(command, MAX_TEXT), ...chain(o) })
        lastUserAt = ts
        continue
      }
      if (!isNoise(prompt) && o['toolUseResult'] === undefined) {
        closeTurn()
        turns.push({ kind: 'user', text: clip(prompt, MAX_TEXT), ...chain(o) })
        lastUserAt = ts
      }
      continue
    }

    if (type === 'attachment') {
      const att = isObj(o['attachment']) ? o['attachment'] : {}
      const hook = hookStep(att)
      if (hook) {
        if (!current) {
          current = { kind: 'claude', steps: [], meta: { model: shortModel(model), time: '', cost: '' } }
          turns.push(current)
          turnStart = ts
        }
        current.steps.push(hook)
        const parts = (current.parts ??= [])
        const last = parts[parts.length - 1]
        if (last?.kind === 'steps') last.steps.push(hook)
        else parts.push({ kind: 'steps', steps: [hook] })
        continue
      }
      if (str(att['type']) !== 'queued_command') continue
      const prompt = promptOf(att['prompt'])
      const report = agentReport(prompt)
      if (report) {
        reports.set(report.id, report.text)
        continue
      }
      const done = taskNotification(prompt)
      if (done) {
        finishBackground(done)
        continue
      }
      if (att['humanTurn'] === false) continue
      const command = commandPrompt(prompt)
      if (!command && (isNoise(prompt) || prompt.trimStart().startsWith('<'))) continue
      closeTurn()
      turns.push({ kind: 'user', text: clip(command || prompt, MAX_TEXT), ...chain(o) })
      lastUserAt = ts
      continue
    }

    if (type === 'system' && str(o['subtype']) === 'informational') {
      const text = str(o['content']).trim()
      if (text) {
        closeTurn()
        turns.push({ kind: 'note', text: clip(text, 600), tone: str(o['level']) === 'warning' || str(o['level']) === 'error' ? 'error' : 'info', ...(ts ? { at: ts } : {}) })
      }
      continue
    }

    if (type === 'system' && str(o['subtype']) === 'local_command') {
      const output = localCommandOutput(str(o['content']))
      if (output) {
        closeTurn()
        const markdown = /^(#{1,6} |\|)/m.test(output)
        turns.push({ kind: 'claude', steps: [], ...(markdown ? { text: clip(output, MAX_TEXT) } : { output: clip(output, MAX_TEXT) }), meta: { model: 'Command output', time: '', cost: '' } })
      }
      continue
    }

    if (type !== 'assistant') continue
    if (o['isApiErrorMessage'] === true) {
      closeTurn()
      turns.push({ kind: 'note', text: clip(promptOf(message['content']).trim() || 'API error', 600), tone: 'error', ...(ts ? { at: ts } : {}) })
      continue
    }
    const msgModel = str(message['model'])
    if (msgModel && msgModel !== '<synthetic>') model = msgModel
    if (!current) {
      current = { kind: 'claude', steps: [], meta: { model: shortModel(model), time: '', cost: '' } }
      turns.push(current)
      turnStart = ts
    }
    if (ts) turnEnd = ts
    if (current.meta) current.meta.model = shortModel(model)
    const id = str(message['id'])
    if (isObj(message['usage']) && msgModel && msgModel !== '<synthetic>') {
      const used = contextTokens(message['usage'] as Usage)
      if (used > 0) lastContext = used
    }
    if (id && !seen.has(id) && isObj(message['usage']) && msgModel && msgModel !== '<synthetic>') {
      seen.add(id)
      turnCost += costOf(msgModel, message['usage'] as Usage).usd
    }
    const content = message['content']
    if (!Array.isArray(content)) continue
    for (const b of content.filter(isObj)) {
      if (b['type'] === 'text' && str(b['text']).trim()) {
        current.text = clip(current.text ? `${current.text}\n\n${str(b['text'])}` : str(b['text']), MAX_TEXT)
        const parts = (current.parts ??= [])
        const last = parts[parts.length - 1]
        if (last?.kind === 'text') last.text = clip(`${last.text}\n\n${str(b['text'])}`, MAX_TEXT)
        else parts.push({ kind: 'text', text: clip(str(b['text']), MAX_TEXT) })
      } else if (b['type'] === 'thinking' && str(b['thinking']).trim()) {
        const parts = (current.parts ??= [])
        const last = parts[parts.length - 1]
        if (last?.kind === 'thinking') last.text = clip(`${last.text}\n\n${str(b['thinking'])}`, MAX_TEXT)
        else parts.push({ kind: 'thinking', text: clip(str(b['thinking']), MAX_TEXT) })
      } else if (b['type'] === 'tool_use') {
        const name = str(b['name'])
        const input = isObj(b['input']) ? b['input'] : {}
        const step = stepFor(name, input, item.cwd)
        step.state = 'running'
        step.toolUseId = str(b['id'])
        step.startedAt = ts || undefined
        steps.set(str(b['id']), step)
        if (input['run_in_background'] === true) background.add(str(b['id']))
        if (name === 'TaskStop') stops.set(str(b['id']), str(input['task_id']) || str(input['shell_id']))
        current.steps.push(step)
        const parts = (current.parts ??= [])
        const last = parts[parts.length - 1]
        if (last?.kind === 'steps') last.steps.push(step)
        else parts.push({ kind: 'steps', steps: [step] })
        const path = str(input['file_path'])
        if (path && (name === 'Edit' || name === 'Write' || name === 'MultiEdit')) {
          if (name === 'Write') edits.push({ path, oldText: '', newText: str(input['content']), created: true })
          else if (name === 'Edit') edits.push({ path, oldText: str(input['old_string']), newText: str(input['new_string']), created: false })
          else
            for (const e of (Array.isArray(input['edits']) ? input['edits'] : []).filter(isObj))
              edits.push({ path, oldText: str(e['old_string']), newText: str(e['new_string']), created: false })
        }
      }
    }
  }
  closeTurn()

  const running = item.status === 'running' || item.status === 'waiting'
  if (!running) {
    const known = opts.liveTasks ? new Set(opts.liveTasks) : null
    for (const [id, s] of steps) {
      if (s.state !== 'running') continue
      const live = background.has(id) && (known && !s.workflow ? known.has(id) || (!!s.taskId && known.has(s.taskId)) : s.workflow ? opts.processAlive !== false && (await workflowActive(item.file, s.workflow.runId, nowMs)) : opts.processAlive === true)
      if (live) continue
      s.state = 'done'
      if (background.has(id) && s.meta === 'in background') s.meta = 'stopped'
    }
  }
  for (const meta of await subagentMetas(item.file, nowMs)) {
    const step = steps.get(meta.toolUseId)
    if (!step) continue
    step.agent = { id: meta.id, type: meta.type }
    const report = reports.get(meta.id)
    if (report) step.output = clip(report, MAX_OUTPUT)
    else if (step.output?.startsWith('Async agent launched')) step.output = undefined
    step.state = step.state === 'running' && !meta.finished && meta.active && !report ? 'running' : step.state === 'error' ? 'error' : 'done'
  }
  for (const s of steps.values()) {
    if (s.state === 'running') continue
    if (!s.images) delete s.toolUseId
    delete s.taskId
    delete s.startedAt
  }

  const editedPaths = [...new Set(edits.map((e) => e.path))].filter((p) => !PLAN_FILE.test(p))
  let files: DetailFile[] = []
  let filesSource: SessionDetailData['filesSource'] = 'none'
  const rootVotes = new Map<string, number>()
  for (const p of editedPaths) {
    const r = gitRoot(p.slice(0, p.lastIndexOf('/')))
    if (r) rootVotes.set(r, (rootVotes.get(r) ?? 0) + 1)
  }
  const root = [...rootVotes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  let fromGit = false
  if (root) {
    try {
      files = await gitFiles(root, editedPaths.filter((p) => p.startsWith(`${root}/`)))
      fromGit = true
      if (files.length) filesSource = 'git'
    } catch (err) {
      console.log(`[kokpit] git diff failed in ${root}: ${(err as Error).message}`)
    }
  }
  if (!files.length && item.cwd && gitRoot(item.cwd)) {
    try {
      files = await workingTreeFiles(item.cwd)
      filesSource = files.length ? 'worktree' : 'none'
    } catch (err) {
      console.log(`[kokpit] working tree diff failed in ${item.cwd}: ${(err as Error).message}`)
    }
  }
  if (!files.length && edits.length) {
    const base = root ?? item.cwd
    files = transcriptFiles(
      edits.filter((e) => !PLAN_FILE.test(e.path) && e.path.startsWith(`${base}/`)),
      base
    )
    filesSource = files.length ? 'transcript' : 'none'
  }

  const earlierCount = Math.max(0, turns.length - maxTurns)
  return {
    id: item.id,
    header: {
      title: item.title,
      status: item.status,
      elapsed: formatDuration(Date.parse(item.lastAt) - Date.parse(item.startedAt)),
      cost: `$${item.costUsd.toFixed(2)}`,
      repo: item.repo,
      branch: item.branch,
      jira: item.jira ? { key: item.jira, title: '' } : undefined,
      pr: item.prNumber ? { number: `#${item.prNumber}`, url: item.prUrl } : undefined,
      context: lastContext ? { used: lastContext, window: contextWindow(model, lastContext) } : undefined
    },
    turns: turns.slice(-maxTurns),
    earlierCount,
    model: shortModel(model),
    running,
    activeSince: running && lastUserAt ? lastUserAt : undefined,
    files,
    filesSource,
    filesRoot: filesSource === 'git' ? root : null,
    diffRoot: filesSource === 'git' ? root : filesSource === 'worktree' ? gitRoot(item.cwd) : null,
    diffSource: filesSource === 'git' || filesSource === 'worktree' ? filesSource : null
  }
}

async function workflowActive(sessionFile: string, runId: string, nowMs: number): Promise<boolean> {
  if (!WORKFLOW_RUN.test(runId)) return false
  const dir = join(subagentDir(sessionFile), 'workflows', runId)
  const names = await readdir(dir).catch(() => [] as string[])
  const times = await Promise.all(names.map((n) => stat(join(dir, n)).then((st) => st.mtimeMs, () => 0)))
  return times.some((t) => nowMs - t < AGENT_ACTIVE_MS)
}

async function firstTimestamp(file: string): Promise<string | undefined> {
  const fh = await open(file, 'r').catch(() => null)
  if (!fh) return undefined
  try {
    const buf = Buffer.alloc(16_384)
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0)
    return /"timestamp":"([^"]+)"/.exec(buf.subarray(0, bytesRead).toString('utf8'))?.[1]
  } finally {
    await fh.close()
  }
}

const TASK_ID = /^[A-Za-z0-9_-]{1,64}$/
const MAX_TASK_OUTPUT = 40_000

const taskCommands = new Map<string, string>()

export async function backgroundCommand(file: string, taskId: string): Promise<string> {
  const key = `${file}:${taskId}`
  const hit = taskCommands.get(key)
  if (hit !== undefined) return hit
  const commands = new Map<string, string>()
  let found = ''
  const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity })
  for await (const raw of rl) {
    const bash = raw.includes('"Bash"')
    const result = raw.includes(taskId)
    if (!bash && !result) continue
    let o: unknown
    try {
      o = JSON.parse(raw)
    } catch {
      continue
    }
    if (!isObj(o)) continue
    const content = isObj(o['message']) ? o['message']['content'] : undefined
    for (const b of (Array.isArray(content) ? content : []).filter(isObj)) {
      if (b['type'] === 'tool_use' && b['name'] === 'Bash' && isObj(b['input'])) commands.set(str(b['id']), str(b['input']['command']))
      if (b['type'] === 'tool_result' && isObj(o['toolUseResult']) && str(o['toolUseResult']['backgroundTaskId']) === taskId) found = commands.get(str(b['tool_use_id'])) ?? ''
    }
    if (found) break
  }
  rl.close()
  taskCommands.set(key, found)
  return found
}

export function redirectFile(command: string, cwd: string): string {
  const target = redirectTarget(command)
  if (!target || target.startsWith('/dev/')) return ''
  const path = isAbsolute(target) ? target : join(commandDir(command) || cwd, target)
  return isAbsolute(path) ? path : ''
}

async function tail(file: string): Promise<{ text: string; truncated: boolean } | null> {
  const fh = await open(file, 'r').catch(() => null)
  if (!fh) return null
  try {
    const st = await fh.stat()
    if (!st.isFile()) return null
    const start = Math.max(0, st.size - MAX_TASK_OUTPUT)
    const buf = Buffer.alloc(st.size - start)
    await fh.read(buf, 0, buf.length, start)
    return { text: buf.toString('utf8').replace(/\x1b\[[0-9;]*m/g, ''), truncated: start > 0 }
  } finally {
    await fh.close()
  }
}

export async function readTaskOutput(item: SessionIndexItem, taskId: string): Promise<{ text: string; truncated: boolean; missing: boolean; source?: string }> {
  if (!TASK_ID.test(taskId)) throw new Error('invalid task id')
  const uid = typeof process.getuid === 'function' ? process.getuid() : 0
  const file = join('/tmp', `claude-${uid}`, basename(dirname(item.file)), item.id, 'tasks', `${taskId}.output`)
  const own = await tail(file)
  const ownText = own?.text.trim() ?? ''
  const onlyKilled = ownText === '[killed]'
  if (ownText && !onlyKilled) return { text: own?.text ?? '', truncated: own?.truncated ?? false, missing: false }
  const command = await backgroundCommand(item.file, taskId).catch(() => '')
  const target = command ? redirectFile(command, item.cwd) : ''
  const written = target ? '' : command ? await scriptOutputFile(command, item.cwd) : ''
  const source = target || written
  const other = source ? await tail(source) : null
  if (other && (target || other.text)) return { text: onlyKilled ? `${other.text.replace(/\n*$/, '\n')}[killed]\n` : other.text, truncated: other.truncated, missing: false, source }
  if (onlyKilled && own) return { ...own, missing: false }
  return { text: '', truncated: false, missing: !own }
}

const MAX_SCRIPT = 256 * 1024

const GATE_RUN_DIR = /\/[^\s"'\\$]*\/\.git\/gate\/runs\/[0-9a-f]{64}/g
const GATE_RUN_EXACT = /^\/.+\/\.git\/gate\/runs\/[0-9a-f]{64}$/
const MAX_GATE_DIRS = 40
const gateDirCache = new Map<string, { size: number; dirs: string[] }>()

async function gateRunDirs(file: string): Promise<string[]> {
  const st = await stat(file).catch(() => null)
  if (!st) return []
  const hit = gateDirCache.get(file)
  const from = hit && hit.size <= st.size ? hit.size : 0
  const dirs = from ? [...(hit?.dirs ?? [])] : []
  if (from < st.size) {
    const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8', start: from }), crlfDelay: Infinity })
    for await (const line of rl) {
      if (!line.includes('/.git/gate/runs/')) continue
      for (const m of line.matchAll(GATE_RUN_DIR)) {
        const dir = m[0]
        if (!GATE_RUN_EXACT.test(dir)) continue
        const at = dirs.indexOf(dir)
        if (at >= 0) dirs.splice(at, 1)
        dirs.push(dir)
      }
    }
  }
  const kept = dirs.slice(-MAX_GATE_DIRS)
  gateDirCache.set(file, { size: st.size, dirs: kept })
  return kept
}

function gateHold(raw: unknown): GateHold | null {
  if (!isObj(raw)) return null
  const id = str(raw['id'])
  const text = str(raw['text'])
  if (!id || !text) return null
  const place = Array.isArray(raw['places']) && typeof raw['places'][0] === 'string' ? raw['places'][0] : str(raw['file'])
  const kinds = Array.isArray(raw['kinds']) ? raw['kinds'].filter((k): k is string => typeof k === 'string') : []
  return {
    id,
    target: str(raw['target']) || 'finding',
    text,
    ...(place ? { place } : {}),
    ...(str(raw['severity']) ? { severity: str(raw['severity']) } : {}),
    ...(str(raw['seat']) ? { seat: str(raw['seat']) } : {}),
    ...(str(raw['consequence']) ? { consequence: str(raw['consequence']) } : {}),
    kinds
  }
}

export async function readGateAsk(item: SessionIndexItem, nowMs: number): Promise<GateAsk | null> {
  const dirs = await gateRunDirs(item.file)
  for (const dir of [...dirs].reverse()) {
    const raw = await readFile(join(dir, 'decision', 'ask.json'), 'utf8').catch(() => '')
    if (!raw) continue
    let ask: unknown
    try {
      ask = JSON.parse(raw)
    } catch {
      continue
    }
    if (!isObj(ask) || ask['session_id'] !== item.id) continue
    const deadline = typeof ask['deadline_ms'] === 'number' ? ask['deadline_ms'] : 0
    if (deadline <= nowMs) continue
    if (await stat(join(dir, 'decision', 'result.json')).then(() => true, () => false)) continue
    const holds = (Array.isArray(ask['holds']) ? ask['holds'] : []).map(gateHold).filter((h): h is GateHold => !!h)
    if (!holds.length) continue
    return { runId: str(ask['run_id']), branch: str(ask['branch']), deadline: new Date(deadline).toISOString(), holds }
  }
  return null
}

export async function scriptOutputFile(command: string, cwd: string): Promise<string> {
  const script = scriptOf(command)
  if (!script) return ''
  const dir = commandDir(command) || cwd
  const at = (p: string) => (p.startsWith('~/') ? join(homedir(), p.slice(2)) : isAbsolute(p) ? p : join(dir, p))
  const path = at(script)
  const st = await stat(path).catch(() => null)
  if (!st?.isFile() || st.size > MAX_SCRIPT) return ''
  const text = await readFile(path, 'utf8').catch(() => '')
  let newest = ''
  let newestAt = -1
  for (const target of scriptTargets(text)) {
    const file = at(target)
    if (!isAbsolute(file)) continue
    const t = await stat(file).catch(() => null)
    if (t?.isFile() && t.mtimeMs > newestAt) {
      newest = file
      newestAt = t.mtimeMs
    }
  }
  return newest
}

const TOOL_USE_ID = /^[A-Za-z0-9_-]{1,120}$/
const MAX_TOOL_IMAGE = 30_000_000

async function toolImageIn(file: string, toolUseId: string, index: number): Promise<{ mediaType: string; data: string } | null> {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity })
  try {
    for await (const line of rl) {
      if (!line.includes(toolUseId) || !line.includes('"image"')) continue
      let o: unknown
      try {
        o = JSON.parse(line)
      } catch {
        continue
      }
      const content = isObj(o) && isObj(o['message']) ? o['message']['content'] : null
      if (!Array.isArray(content)) continue
      const result = content.find((b) => isObj(b) && b['type'] === 'tool_result' && b['tool_use_id'] === toolUseId)
      if (!isObj(result) || !Array.isArray(result['content'])) continue
      const image = result['content'].filter((b) => isObj(b) && b['type'] === 'image')[index]
      const source = isObj(image) && isObj(image['source']) ? image['source'] : null
      if (!source || source['type'] !== 'base64') return null
      const mediaType = str(source['media_type'])
      const data = str(source['data'])
      if (!/^image\/(png|jpeg|gif|webp)$/.test(mediaType) || !data || data.length > MAX_TOOL_IMAGE) return null
      return { mediaType, data }
    }
    return null
  } finally {
    rl.close()
  }
}

export async function readToolImage(item: SessionIndexItem, toolUseId: string, index: number): Promise<{ mediaType: string; data: string } | null> {
  if (!TOOL_USE_ID.test(toolUseId) || !Number.isInteger(index) || index < 0 || index > 100) throw new Error('invalid image request')
  const own = await toolImageIn(item.file, toolUseId, index).catch(() => null)
  if (own) return own
  const dir = subagentDir(item.file)
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith('.jsonl'))
  for (const f of files) {
    const hit = await toolImageIn(join(dir, f), toolUseId, index).catch(() => null)
    if (hit) return hit
  }
  return null
}

export async function readWorkflowRun(item: SessionIndexItem, runId: string): Promise<WorkflowRun> {
  if (!WORKFLOW_RUN.test(runId)) throw new Error('invalid workflow run')
  const dir = join(subagentDir(item.file), 'workflows', runId)
  const raw = await readFile(join(dir, 'journal.jsonl'), 'utf8').catch(() => '')
  const byAgent = new Map<string, WorkflowStep>()
  for (const line of raw.split('\n')) {
    let e: unknown
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    if (!isObj(e)) continue
    const agentId = str(e['agentId'])
    if (!AGENT_ID.test(agentId)) continue
    const type = str(e['type'])
    if (type === 'started') byAgent.set(agentId, { agentId, label: str(e['label']) || 'Step', phase: str(e['phase']).replace(/^▸\s*/, ''), state: 'running' })
    const step = byAgent.get(agentId)
    if (step && type === 'result') step.state = 'done'
    if (step && type === 'failed') step.state = 'error'
  }
  const steps = [...byAgent.values()]
  await Promise.all(
    steps.map(async (s) => {
      const file = join(dir, `agent-${s.agentId}.jsonl`)
      s.startedAt = await firstTimestamp(file)
      if (s.state !== 'running') s.endedAt = await stat(file).then((st) => st.mtime.toISOString(), () => undefined)
    })
  )
  return { runId, steps }
}

export async function buildSubagentDetail(item: SessionIndexItem, ref: string, nowMs = Date.now()): Promise<SubagentDetail> {
  const [runId, agentId] = ref.includes('/') ? ref.split('/', 2) : ['', ref]
  if (!agentId || !AGENT_ID.test(agentId) || (runId && !WORKFLOW_RUN.test(runId))) throw new Error('invalid agent id')
  const dir = runId ? join(subagentDir(item.file), 'workflows', runId) : subagentDir(item.file)
  const meta = await readAgentMeta(dir, agentId, nowMs)
  if (!meta) throw new Error('Subagent not found')
  const live = !meta.finished && meta.active
  const detail = await buildDetail(
    { ...item, file: join(dir, `agent-${agentId}.jsonl`), title: meta.description || item.title, status: live ? 'running' : 'done' },
    nowMs,
    { sidechain: true }
  )
  return { ...detail, agent: { id: meta.id, type: meta.type, description: meta.description, finished: !live } }
}
