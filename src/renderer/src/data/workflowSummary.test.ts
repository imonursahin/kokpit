import { expect, test } from 'vitest'
import { phaseName, summarizeWorkflow } from './workflowSummary'

test('phase names drop the plugin prefix', () => {
  expect(phaseName('code-review:ai-review-context')).toBe('ai-review-context')
  expect(phaseName('Build')).toBe('Build')
  expect(phaseName('')).toBe('Steps')
})

test('summary counts steps and groups consecutive phases', () => {
  const s = summarizeWorkflow({
    runId: 'wf',
    steps: [
      { agentId: 'a', label: 'pre-gather', phase: 'x:context', state: 'done' },
      { agentId: 'b', label: 'judgment', phase: 'x:context', state: 'done' },
      { agentId: 'c', label: 'cross-repo', phase: 'x:converge', state: 'running' },
      { agentId: 'd', label: 'ac', phase: 'x:converge', state: 'error' }
    ]
  })
  expect(s).toMatchObject({ total: 4, done: 2, failed: 1, running: ['cross-repo'] })
  expect(s.phases.map((p) => [p.name, p.done, p.state])).toEqual([
    ['context', 2, 'done'],
    ['converge', 1, 'running']
  ])
})

test('an empty or missing run has no steps', () => {
  expect(summarizeWorkflow(null)).toEqual({ total: 0, done: 0, failed: 0, running: [], phases: [] })
})
