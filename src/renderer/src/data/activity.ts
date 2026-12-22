import type { Step } from '@/components/StepRow'
import type { Turn } from '@/mock/sessionDetail'

export type ActivityCall = { label: string; state?: Step['state'] }
export type ActivityItem = { name: string; count: number; state: 'running' | 'error' | 'done'; calls: ActivityCall[]; tools?: { name: string; count: number }[] }
export type ActivityGroupId = 'skills' | 'agents' | 'plugins' | 'workflows' | 'commands'
export type Activity = { groups: Record<ActivityGroupId, ActivityItem[]>; other: { label: string; count: number }[]; total: number }

const PLUGIN_SERVER = /^plugin_(.+?)_([^_]+)$/

export function mcpCall(target: string): { owner: string; tool: string } {
  const at = target.indexOf(' · ')
  const server = at < 0 ? '' : target.slice(0, at)
  const rest = at < 0 ? target : target.slice(at + 3)
  const m = PLUGIN_SERVER.exec(server)
  return { owner: m?.[1] ?? (server || 'unknown'), tool: rest.replace(/ \(.*\)$/s, '') || rest }
}

const richText = (t: Turn & { kind: 'user' }) => t.text.map((p) => (typeof p === 'string' ? p : p.code)).join('')

export function summarizeActivity(turns: Turn[]): Activity {
  const groups: Activity['groups'] = { skills: [], agents: [], plugins: [], workflows: [], commands: [] }
  const other = new Map<string, number>()
  const add = (id: ActivityGroupId, name: string, call: ActivityCall, tool?: string) => {
    let item = groups[id].find((i) => i.name === name)
    if (!item) {
      item = { name, count: 0, state: 'done', calls: [], ...(tool !== undefined ? { tools: [] } : {}) }
      groups[id].push(item)
    }
    item.count += 1
    item.calls.push(call)
    if (call.state === 'running') item.state = 'running'
    else if (call.state === 'error' && item.state !== 'running') item.state = 'error'
    if (tool !== undefined) {
      const t = item.tools?.find((x) => x.name === tool)
      if (t) t.count += 1
      else item.tools?.push({ name: tool, count: 1 })
    }
  }
  for (const turn of turns) {
    if (turn.kind === 'user') {
      const text = richText(turn).trim()
      const cmd = /^\/([\w:.-]+)/.exec(text)
      if (cmd) add('commands', `/${cmd[1]}`, { label: text.slice(0, 120) })
      continue
    }
    if (turn.kind !== 'claude') continue
    for (const s of turn.steps) {
      const call = { label: s.target, state: s.state }
      if (s.label === 'Skill') add('skills', s.target || 'unknown', call)
      else if (s.workflow) add('workflows', s.workflow.name || 'workflow', call)
      else if (s.label === 'Agent') add('agents', s.agent?.type || 'subagent', call)
      else if (s.label === 'Called') {
        const { owner, tool } = mcpCall(s.target)
        add('plugins', owner, { label: tool, state: s.state }, tool)
      } else other.set(s.label, (other.get(s.label) ?? 0) + 1)
    }
  }
  for (const list of Object.values(groups)) {
    list.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    for (const item of list) item.tools?.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }
  const otherList = [...other].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
  const total = Object.values(groups).flat().reduce((n, i) => n + i.count, 0) + otherList.reduce((n, o) => n + o.count, 0)
  return { groups, other: otherList, total }
}
