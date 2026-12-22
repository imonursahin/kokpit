import { expect, test } from 'vitest'
import type { Step } from '@/components/StepRow'
import type { Turn } from '@/mock/sessionDetail'
import { mcpCall, summarizeActivity } from './activity'

const step = (label: string, target: string, extra: Partial<Step> = {}): Step => ({ kind: 'command', label, target, state: 'done', ...extra })
const claude = (steps: Step[]): Turn => ({ kind: 'claude', steps })

test('an MCP call names the plugin it belongs to, or the server when it is not a plugin', () => {
  expect(mcpCall('plugin_zoe_zoe · search (query: foo)')).toEqual({ owner: 'zoe', tool: 'search' })
  expect(mcpCall('plugin_chrome-devtools-mcp_chrome-devtools · take snapshot')).toEqual({ owner: 'chrome-devtools-mcp', tool: 'take snapshot' })
  expect(mcpCall('claude_ai_Claude_Docs · read')).toEqual({ owner: 'claude_ai_Claude_Docs', tool: 'read' })
  expect(mcpCall('weird')).toEqual({ owner: 'unknown', tool: 'weird' })
})

test('skills, agents, plugin tools, workflows and slash commands are counted, the rest only by name', () => {
  const turns: Turn[] = [
    { kind: 'earlier', text: '12 earlier turns', more: true },
    { kind: 'user', text: ['/kokpit:review-pr ', { code: 'https://x/pull/1' }] },
    { kind: 'user', text: ['just a question'] },
    claude([
      step('Skill', 'kokpit:coding', { kind: 'read' }),
      step('Called', 'plugin_zoe_zoe · search (query: a)', { kind: 'fetch' }),
      step('Called', 'plugin_zoe_zoe · search (query: b)', { kind: 'fetch' }),
      step('Called', 'plugin_zoe_zoe · jira', { kind: 'jira', state: 'error' }),
      step('Agent', 'check the diff', { agent: { id: 'a1', type: 'kokpit:reviewer' } }),
      step('Ran', 'npm test'),
      step('Ran', 'git status'),
      step('Read', 'a.ts', { kind: 'read' })
    ]),
    claude([step('Skill', 'kokpit:coding', { kind: 'read' }), step('Workflow', 'ai-review', { workflow: { runId: 'wf_1', name: 'ai-review-staged' }, state: 'running' }), step('Agent', 'no meta')])
  ]
  const a = summarizeActivity(turns)
  expect(a.groups.skills).toMatchObject([{ name: 'kokpit:coding', count: 2 }])
  expect(a.groups.commands.map((c) => c.name)).toEqual(['/kokpit:review-pr'])
  expect(a.groups.plugins).toMatchObject([{ name: 'zoe', count: 3, state: 'error', tools: [{ name: 'search', count: 2 }, { name: 'jira', count: 1 }] }])
  expect(a.groups.agents.map((x) => [x.name, x.count])).toEqual([['kokpit:reviewer', 1], ['subagent', 1]])
  expect(a.groups.workflows).toMatchObject([{ name: 'ai-review-staged', state: 'running' }])
  expect(a.other).toEqual([{ label: 'Ran', count: 2 }, { label: 'Read', count: 1 }])
  expect(a.total).toBe(2 + 1 + 3 + 2 + 1 + 3)
  expect(summarizeActivity([]).total).toBe(0)
})
