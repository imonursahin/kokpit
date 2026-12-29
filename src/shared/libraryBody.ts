export const AGENT_MODELS = ['sonnet', 'opus', 'haiku'] as const
export type AgentModel = (typeof AGENT_MODELS)[number]
export type AgentTools = 'all' | 'read'
export const READ_ONLY_TOOLS = 'Read, Grep, Glob'

export type EntryFields = { name: string; desc: string; args?: string; model?: string; tools?: string }

export function argumentLines(hint: string): string {
  const names = hint.match(/<[^>]+>|\S+/g) ?? []
  if (names.length === 0) return ''
  if (names.length === 1) return '$ARGUMENTS\n'
  return names.map((n, i) => `${n}: $${i}\n`).join('')
}

const title = (n: string) => n.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())

export function entryHead(kind: 'skills' | 'agents' | 'commands', f: EntryFields): string {
  const args = (f.args ?? '').trim()
  if (kind === 'commands') return `---\ndescription: ${f.desc}\n${args ? `argument-hint: ${args}\n` : ''}---\n`
  const model = kind === 'agents' && (AGENT_MODELS as readonly string[]).includes(f.model ?? '') ? `model: ${f.model}\n` : ''
  const tools = kind === 'agents' && f.tools === 'read' ? `tools: ${READ_ONLY_TOOLS}\n` : ''
  return `---\nname: ${f.name}\ndescription: ${f.desc}\n${tools}${model}---\n`
}

export function entryBody(kind: 'skills' | 'agents' | 'commands', f: EntryFields): string {
  const head = entryHead(kind, f)
  return kind === 'commands' ? `${head}\n${argumentLines((f.args ?? '').trim())}` : `${head}\n# ${title(f.name)}\n\n`
}
