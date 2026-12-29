import { expect, test } from 'vitest'
import { commandPrompt, localCommandOutput } from './detail'

test('slash command messages turn back into what the user typed', () => {
  expect(commandPrompt('<command-name>/context</command-name>\n<command-message>context</command-message>\n<command-args></command-args>')).toBe('/context')
  expect(commandPrompt('<command-name>kokpit:review</command-name><command-args>https://x/pull/1</command-args>')).toBe('/kokpit:review https://x/pull/1')
  expect(commandPrompt('plain message')).toBe('')
})

test('local command output drops the wrapper tags and color codes', () => {
  expect(localCommandOutput('<local-command-stdout>\u001b[32mReloaded 3 plugins\u001b[0m</local-command-stdout>')).toBe('Reloaded 3 plugins')
  expect(localCommandOutput('<local-command-stderr>Unknown command</local-command-stderr>')).toBe('Unknown command')
  expect(localCommandOutput('<local-command-stdout></local-command-stdout>')).toBe('')
})

test('images a tool returned are counted on the step and read back one at a time', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail, readToolImage } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-detail-'))
  const file = join(dir, 's.jsonl')
  const img = (data: string, media = 'image/png') => ({ type: 'image', source: { type: 'base64', media_type: media, data } })
  writeFileSync(
    file,
    [
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'look at the screenshot' } }),
      JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T10:00:01Z', message: { id: 'm1', model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: '/r/a.png' } }, { type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'ls' } }] } }),
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:02Z', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: [img('QUJD'), img('REVG', 'image/jpeg'), img('PHN2Zz4=', 'image/svg+xml')] }] }, toolUseResult: {} }),
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:03Z', message: { content: [{ type: 'tool_result', tool_use_id: 't2', content: 'a.png' }] }, toolUseResult: {} }),
      JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T10:00:04Z', message: { id: 'm2', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Seen.' }] } })
    ].join('\n')
  )
  const item = { id: 's', file, title: 't', cwd: dir, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:00:04Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false } as const
  const detail = await buildDetail({ ...item })
  const claude = detail.turns.find((t) => t.kind === 'claude')
  const steps = claude?.kind === 'claude' ? claude.steps : []
  expect(steps.map((st) => [st.toolUseId, st.images])).toEqual([
    ['t1', 3],
    [undefined, undefined]
  ])
  expect(await readToolImage({ ...item }, 't1', 0)).toEqual({ mediaType: 'image/png', data: 'QUJD' })
  expect(await readToolImage({ ...item }, 't1', 1)).toEqual({ mediaType: 'image/jpeg', data: 'REVG' })
  expect(await readToolImage({ ...item }, 't1', 2)).toBeNull()
  expect(await readToolImage({ ...item }, 't1', 5)).toBeNull()
  expect(await readToolImage({ ...item }, 'missing', 0)).toBeNull()
  await expect(readToolImage({ ...item }, '../etc', 0)).rejects.toThrow('invalid image request')
  await expect(readToolImage({ ...item }, 't1', -1)).rejects.toThrow('invalid image request')
})

test('a claude turn keeps text and tool steps in the order they happened', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-detail-'))
  const file = join(dir, 's.jsonl')
  const a = (content: unknown[], ts: string) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id: ts, model: 'claude-opus-5-5', content } })
  writeFileSync(
    file,
    [
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'fix it' } }),
      a([{ type: 'thinking', thinking: 'Where is the bug?' }, { type: 'text', text: 'Looking first.' }], '2026-01-01T10:00:01Z'),
      a([{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }], '2026-01-01T10:00:02Z'),
      a([{ type: 'tool_use', id: 't2', name: 'Read', input: { file_path: '/r/a.ts' } }], '2026-01-01T10:00:03Z'),
      a([{ type: 'text', text: 'Found it.' }], '2026-01-01T10:00:04Z'),
      a([{ type: 'text', text: 'Done.' }], '2026-01-01T10:00:05Z')
    ].join('\n')
  )
  const item = { id: 's', file, title: 't', cwd: dir, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:00:05Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false } as const
  const detail = await buildDetail({ ...item })
  const claude = detail.turns.find((t) => t.kind === 'claude')
  expect(claude?.kind === 'claude' && claude.parts?.map((p) => (p.kind === 'steps' ? `steps:${p.steps.length}` : `${p.kind}:${p.text}`))).toEqual([
    'thinking:Where is the bug?',
    'text:Looking first.',
    'steps:2',
    'text:Found it.\n\nDone.'
  ])
})

test('a message sent while Claude was working shows up where it was sent', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-detail-'))
  const file = join(dir, 's.jsonl')
  const a = (text: string, ts: string) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id: ts, model: 'claude-opus-5-5', content: [{ type: 'text', text }] } })
  const queued = (prompt: string, ts: string, humanTurn = true) =>
    JSON.stringify({ type: 'attachment', timestamp: ts, attachment: { type: 'queued_command', prompt, humanTurn } })
  writeFileSync(
    file,
    [
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'fix it' } }),
      a('Working on it.', '2026-01-01T10:00:01Z'),
      queued('also check the tests', '2026-01-01T10:00:02Z'),
      queued('<task-notification>done</task-notification>', '2026-01-01T10:00:03Z'),
      queued('subagent report', '2026-01-01T10:00:04Z', false),
      a('Tests checked too.', '2026-01-01T10:00:05Z')
    ].join('\n')
  )
  const item = { id: 's', file, title: 't', cwd: dir, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:00:05Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false } as const
  const detail = await buildDetail({ ...item })
  expect(detail.turns.map((t) => (t.kind === 'user' ? `user:${t.text}` : 'claude'))).toEqual(['user:fix it', 'claude', 'user:also check the tests', 'claude'])
})

test('the changes list only shows files inside the session folder', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-detail-'))
  const file = join(dir, 's.jsonl')
  const write = (id: string, path: string, ts: string) =>
    JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, model: 'claude-opus-5-5', content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: path, content: 'x\n' } }] } })
  writeFileSync(
    file,
    [
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'go' } }),
      write('w1', join(dir, 'src', 'app.ts'), '2026-01-01T10:00:01Z'),
      write('w2', '/var/folders/xy/T/task-draft.md', '2026-01-01T10:00:02Z')
    ].join('\n')
  )
  const item = { id: 's', file, title: 't', cwd: dir, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:00:02Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false } as const
  const detail = await buildDetail({ ...item })
  expect(detail.files.map((f) => f.path)).toEqual(['src/app.ts'])
})

test('a subagent step links to its own transcript and shows its background report', async () => {
  const { mkdirSync, mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail, buildSubagentDetail } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-detail-'))
  const file = join(dir, 's.jsonl')
  const sub = join(dir, 's', 'subagents')
  mkdirSync(sub, { recursive: true })
  const report = '<agent-message from="a12ab">\n[Subagent hand-back] Framing text. The report follows:\n  [harness: control tags neutralized]\n  \n  Found 2 bugs.\n  \n  - one\n</agent-message>'
  writeFileSync(
    file,
    [
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'audit it' } }),
      JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T10:00:01Z', message: { id: 'm1', model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 't1', name: 'Agent', input: { description: 'Audit the code', subagent_type: 'Explore' } }] } }),
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:02Z', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'Async agent launched successfully.' }] }, toolUseResult: { isAsync: true } }),
      JSON.stringify({ type: 'attachment', timestamp: '2026-01-01T10:05:00Z', attachment: { type: 'queued_command', prompt: report, humanTurn: false } })
    ].join('\n')
  )
  writeFileSync(join(sub, 'agent-a12ab.meta.json'), JSON.stringify({ agentType: 'Explore', description: 'Audit the code', toolUseId: 't1', finished: true }))
  writeFileSync(
    join(sub, 'agent-a12ab.jsonl'),
    [
      JSON.stringify({ type: 'user', isSidechain: true, timestamp: '2026-01-01T10:00:02Z', message: { content: 'Audit the code in src/' } }),
      JSON.stringify({ type: 'assistant', isSidechain: true, timestamp: '2026-01-01T10:04:00Z', message: { id: 'x1', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Found 2 bugs.' }] } })
    ].join('\n')
  )
  const item = { id: 's', file, title: 't', cwd: dir, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:05:00Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false } as const
  const detail = await buildDetail({ ...item })
  const step = detail.turns.flatMap((t) => (t.kind === 'claude' ? t.steps : [])).find((s) => s.agent)
  expect(step?.agent).toEqual({ id: 'a12ab', type: 'Explore' })
  expect(step?.output).toBe('Found 2 bugs.\n\n- one')
  expect(step?.state).toBe('done')
  expect(detail.turns.filter((t) => t.kind === 'user').length).toBe(1)

  const agent = await buildSubagentDetail({ ...item }, 'a12ab')
  expect(agent.agent).toMatchObject({ type: 'Explore', description: 'Audit the code', finished: true })
  expect(agent.turns.map((t) => (t.kind === 'user' ? `user:${t.text}` : 'claude'))).toEqual(['user:Audit the code in src/', 'claude'])
  await expect(buildSubagentDetail({ ...item }, '../../etc')).rejects.toThrow('invalid agent id')
})

test('compaction shows as one divider, not as a long user message', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-detail-'))
  const file = join(dir, 's.jsonl')
  writeFileSync(
    file,
    [
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'fix it' } }),
      JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T10:00:01Z', message: { id: 'a', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Done.' }] } }),
      JSON.stringify({ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', timestamp: '2026-01-01T10:10:00Z' }),
      JSON.stringify({ type: 'user', isCompactSummary: true, timestamp: '2026-01-01T10:10:01Z', message: { content: 'This session is being continued... long summary' } }),
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:11:00Z', message: { content: 'next' } })
    ].join('\n')
  )
  const item = { id: 's', file, title: 't', cwd: dir, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:11:00Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false } as const
  const detail = await buildDetail({ ...item })
  expect(detail.turns.map((t) => (t.kind === 'claude' ? 'claude' : `${t.kind}:${t.text}`))).toEqual(['user:fix it', 'claude', 'note:Conversation compacted', 'user:next'])
})

test('a todo update shows progress and the checklist', async () => {
  const { todoStep } = await import('./detail')
  const step = todoStep({
    todos: [
      { content: 'Read the code', status: 'completed', activeForm: 'Reading the code' },
      { content: 'Fix the bug', status: 'in_progress', activeForm: 'Fixing the bug' },
      { content: 'Write a test', status: 'pending', activeForm: 'Writing a test' }
    ]
  })
  expect(step.target).toBe('1/3 done · Fixing the bug')
  expect(step.output).toBe('[x] Read the code\n[>] Fix the bug\n[ ] Write a test')
})

test('hook errors and messages show as steps, session start notes stay hidden', async () => {
  const { hookStep } = await import('./detail')
  expect(hookStep({ type: 'hook_blocking_error', hookName: 'Stop', hookEvent: 'Stop', blockingError: { blockingError: 'push-gate: report drafted\nmore' } })).toMatchObject({
    label: 'Hook · Stop',
    target: 'push-gate: report drafted',
    state: 'error'
  })
  expect(hookStep({ type: 'hook_system_message', hookName: 'SessionStart:startup', hookEvent: 'SessionStart', content: 'up to date' })).toBeNull()
  expect(hookStep({ type: 'hook_system_message', hookName: 'PostToolUse', hookEvent: 'PostToolUse', content: 'formatted 2 files' })?.state).toBe('done')
  expect(hookStep({ type: 'queued_command', prompt: 'x' })).toBeNull()
})

test('a background command stays running until its task notification arrives', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-detail-'))
  const file = join(dir, 's.jsonl')
  const lines = [
    JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'build it' } }),
    JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T10:00:01Z', message: { id: 'a', model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'npm run dist', run_in_background: true } }] } }),
    JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:02Z', message: { content: [{ type: 'tool_result', tool_use_id: 'b1', content: 'Command running in background with ID: x1' }] } })
  ]
  const item = { id: 's', file, title: 't', cwd: dir, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:00:02Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'running', sub: '', headless: false } as const
  const stepOf = async () => (await buildDetail({ ...item })).turns.flatMap((t) => (t.kind === 'claude' ? t.steps : []))[0]
  writeFileSync(file, lines.join('\n'))
  expect(await stepOf()).toMatchObject({ state: 'running', meta: 'in background' })
  const note = '<task-notification>\n<task-id>x1</task-id>\n<tool-use-id>b1</tool-use-id>\n<status>completed</status>\n<summary>done</summary>\n</task-notification>'
  writeFileSync(file, [...lines, JSON.stringify({ type: 'attachment', timestamp: '2026-01-01T10:05:00Z', attachment: { type: 'queued_command', prompt: note } })].join('\n'))
  expect(await stepOf()).toMatchObject({ state: 'done', meta: 'finished in background' })
})

test('a workflow run lists its steps with phase, state and timing from its journal', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { readWorkflowRun } = await import('./detail')
  const root = mkdtempSync(join(tmpdir(), 'kokpit-wf-'))
  const dir = join(root, 's1', 'subagents', 'workflows', 'wf_abc-1')
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'journal.jsonl'),
    [
      { type: 'launched' },
      { type: 'started', agentId: 'a1', label: 'Preflight', phase: '▸ sdlc-workflows:Prepare' },
      { type: 'result', agentId: 'a1', result: {} },
      { type: 'started', agentId: 'a2', label: 'Develop', phase: '▸ sdlc-workflows:Develop' },
      { type: 'started', agentId: 'a3', label: 'Lint', phase: '▸ sdlc-workflows:Develop' },
      { type: 'failed', agentId: 'a3' }
    ]
      .map((e) => JSON.stringify(e))
      .join('\n')
  )
  writeFileSync(join(dir, 'agent-a1.jsonl'), '{"type":"user","timestamp":"2026-11-09T07:15:00.000Z"}\n')
  const run = await readWorkflowRun({ file: join(root, 's1.jsonl') } as never, 'wf_abc-1')
  expect(run.steps.map((s) => [s.label, s.phase, s.state])).toEqual([
    ['Preflight', 'sdlc-workflows:Prepare', 'done'],
    ['Develop', 'sdlc-workflows:Develop', 'running'],
    ['Lint', 'sdlc-workflows:Develop', 'error']
  ])
  expect(run.steps[0]?.startedAt).toBe('2026-11-09T07:15:00.000Z')
  expect(run.steps[0]?.endedAt).toBeTruthy()
  await expect(readWorkflowRun({ file: join(root, 's1.jsonl') } as never, '../etc')).rejects.toThrow('invalid workflow run')
})

test('a background workflow shows as running until its completion notice, which can arrive as a user message', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-bgwf-'))
  const file = join(dir, 's.jsonl')
  const lines = [
    { type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'run it' } },
    { type: 'assistant', timestamp: '2026-01-01T10:00:01Z', message: { id: 'm1', model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 'wf1', name: 'Workflow', input: { name: 'dev-pipeline-run' } }] } },
    {
      type: 'user',
      timestamp: '2026-01-01T10:00:02Z',
      message: { content: [{ type: 'tool_result', tool_use_id: 'wf1', content: 'Workflow launched in background.' }] },
      toolUseResult: { status: 'async_launched', taskId: 'w1', runId: 'wf_abc-1', workflowName: 'dev-pipeline-run' }
    },
    { type: 'assistant', timestamp: '2026-01-01T10:00:03Z', message: { id: 'm2', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Started.' }] } }
  ]
  const item = { id: 's', file, title: 't', cwd: dir, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:00:03Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false } as const
  const { mkdirSync } = await import('node:fs')
  mkdirSync(join(dir, 's', 'subagents', 'workflows', 'wf_abc-1'), { recursive: true })
  writeFileSync(join(dir, 's', 'subagents', 'workflows', 'wf_abc-1', 'journal.jsonl'), '{"type":"launched"}\n')
  const stepOf = async () => {
    writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n'))
    const d = await buildDetail({ ...item })
    return d.turns.flatMap((t) => (t.kind === 'claude' ? t.steps : [])).find((s) => s.workflow)
  }
  expect(await stepOf()).toMatchObject({ state: 'running', meta: 'in background', workflow: { runId: 'wf_abc-1', name: 'dev-pipeline-run' } })
  writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n'))
  const afterRestart = await buildDetail({ ...item }, Date.now(), { processAlive: false })
  expect(afterRestart.turns.flatMap((t) => (t.kind === 'claude' ? t.steps : [])).find((s) => s.workflow)).toMatchObject({ state: 'done', meta: 'stopped' })
  lines.push({ type: 'user', timestamp: '2026-01-01T10:05:00Z', message: { content: '<task-notification>\n<task-id>w1</task-id>\n<tool-use-id>wf1</tool-use-id>\n<status>completed</status>\n</task-notification>' } })
  expect(await stepOf()).toMatchObject({ state: 'done', meta: 'finished in background' })
})

test('a prompt stopped before Claude answered drops out of the conversation, an answered one stays', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-detail-'))
  const file = join(dir, 's.jsonl')
  const u = (content: unknown, ts: string, uuid: string) => JSON.stringify({ type: 'user', uuid, timestamp: ts, message: { content } })
  const a = (content: unknown[], ts: string) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id: ts, model: 'claude-opus-5-5', content } })
  const hook = (ts: string) => JSON.stringify({ type: 'attachment', timestamp: ts, attachment: { type: 'hook_system_message', hookEvent: 'UserPromptSubmit', hookName: 'guard', content: 'read the skills' } })
  writeFileSync(
    file,
    [
      u('first', '2026-01-01T10:00:00Z', 'u1'),
      a([{ type: 'text', text: 'Answer one.' }], '2026-01-01T10:00:01Z'),
      u('typo promt', '2026-01-01T10:01:00Z', 'u2'),
      hook('2026-01-01T10:01:00Z'),
      u([{ type: 'text', text: '[Request interrupted by user]' }], '2026-01-01T10:01:02Z', 'u3'),
      u('typo prompt', '2026-01-01T10:01:10Z', 'u4'),
      a([{ type: 'text', text: 'Partial answer' }], '2026-01-01T10:01:11Z'),
      u([{ type: 'text', text: '[Request interrupted by user]' }], '2026-01-01T10:01:12Z', 'u5')
    ].join('\n')
  )
  const item = { id: 's', file, title: 't', cwd: dir, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:01:12Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false } as const
  const detail = await buildDetail({ ...item })
  expect(detail.turns.flatMap((t) => (t.kind === 'user' ? [t.text] : []))).toEqual(['first', 'typo prompt'])
  expect(detail.turns.map((t) => t.kind)).toEqual(['user', 'claude', 'user', 'claude', 'note'])
  expect(detail.turns.at(-1)).toEqual({ kind: 'note', text: 'Interrupted', tone: 'info' })
})

test('long tool output keeps its head and tail and says how much was hidden', async () => {
  const { clipOutput } = await import('./detail')
  const text = Array.from({ length: 2000 }, (_, i) => `line ${i}`).join('\n')
  const out = clipOutput(text, 400)
  expect(out.startsWith('line 0\n')).toBe(true)
  expect(out.endsWith('line 1999')).toBe(true)
  expect(out).toMatch(/… \d+ lines hidden …/)
  expect(clipOutput('short', 400)).toBe('short')
})

test('tool steps show diffs, rejections, plans, MCP arguments, API errors and hook warnings', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-detail-'))
  const file = join(dir, 's.jsonl')
  const a = (content: unknown[], ts: string, extra: Record<string, unknown> = {}) => JSON.stringify({ type: 'assistant', timestamp: ts, ...extra, message: { id: ts, model: 'claude-opus-5-5', content } })
  const r = (id: string, content: string, isError = false) => JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:09Z', message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] }, toolUseResult: {} })
  writeFileSync(
    file,
    [
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'go' } }),
      a([{ type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: `${dir}/a.ts`, old_string: 'old', new_string: 'new' } }], '2026-01-01T10:00:01Z'),
      r('e1', 'The file has been updated.'),
      a([{ type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'rm -rf build' } }], '2026-01-01T10:00:02Z'),
      r('b1', "The user doesn't want to proceed with this tool use. The tool use was rejected.", true),
      a([{ type: 'tool_use', id: 'p1', name: 'ExitPlanMode', input: { plan: '# Ship it\n\n1. Do the thing' } }], '2026-01-01T10:00:03Z'),
      r('p1', 'User has approved your plan.'),
      a([{ type: 'tool_use', id: 'm1', name: 'mcp__zoe__jira', input: { action: 'call', tool: 'getJiraIssue' } }], '2026-01-01T10:00:04Z'),
      r('m1', '{"key":"PA-1"}'),
      a([{ type: 'tool_use', id: 'g1', name: 'Grep', input: { pattern: 'nope' } }], '2026-01-01T10:00:05Z'),
      r('g1', 'No files found'),
      a([{ type: 'text', text: 'API Error: Overloaded' }], '2026-01-01T10:00:06Z', { isApiErrorMessage: true }),
      JSON.stringify({ type: 'system', subtype: 'informational', level: 'warning', timestamp: '2026-01-01T10:00:07Z', content: 'UserPromptSubmit operation blocked by hook' })
    ].join('\n')
  )
  const item = { id: 's', file, title: 't', cwd: dir, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:00:07Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false } as const
  const detail = await buildDetail({ ...item })
  const steps = detail.turns.flatMap((t) => (t.kind === 'claude' ? t.steps : []))
  expect(steps[0]).toMatchObject({ label: 'Edited', target: 'a.ts', output: '- old\n+ new', state: 'done' })
  expect(steps[1]).toMatchObject({ label: 'Ran', state: 'done', meta: 'Rejected' })
  expect(steps[2]).toMatchObject({ label: 'Plan', target: 'Ship it', meta: 'Approved' })
  expect(steps[2]?.output).toContain('Do the thing')
  expect(steps[3]).toMatchObject({ label: 'Called', target: 'zoe · jira (action: call, tool: getJiraIssue)', output: '{"key":"PA-1"}' })
  expect(steps[4]).toMatchObject({ meta: 'no matches' })
  const notes = detail.turns.filter((t) => t.kind === 'note')
  expect(notes).toEqual([
    { kind: 'note', text: 'API Error: Overloaded', tone: 'error', at: '2026-01-01T10:00:06Z' },
    { kind: 'note', text: 'UserPromptSubmit operation blocked by hook', tone: 'error', at: '2026-01-01T10:00:07Z' }
  ])
})

test('a background shell that writes to its own log shows that log', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { backgroundCommand, redirectFile } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-detail-'))
  const file = join(dir, 's.jsonl')
  writeFileSync(
    file,
    [
      JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'cd /tmp/demo && vite > vite.log 2>&1', run_in_background: true } }] } }),
      JSON.stringify({ type: 'user', toolUseResult: { backgroundTaskId: 'bg1' }, message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'running' }] } })
    ].join('\n')
  )
  const command = await backgroundCommand(file, 'bg1')
  expect(command).toBe('cd /tmp/demo && vite > vite.log 2>&1')
  expect(redirectFile(command, '/repo')).toBe('/tmp/demo/vite.log')
  expect(redirectFile('npm run dev > out.log', '/repo')).toBe('/repo/out.log')
  expect(redirectFile('npm run dev >/dev/null 2>&1', '/repo')).toBe('')
  expect(await backgroundCommand(file, 'nope')).toBe('')
})

test('a pending gate decision of this session is read from the run the transcript names', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, appendFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { readGateAsk } = await import('./detail')
  const root = mkdtempSync(join(tmpdir(), 'kokpit-gate-'))
  const run = join(root, 'repo', '.git', 'gate', 'runs', 'a'.repeat(64))
  mkdirSync(join(run, 'decision'), { recursive: true })
  const file = join(root, 's.jsonl')
  writeFileSync(file, JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: `run dir ${run}` }] } }) + '\n')
  const item = { id: 'sess-1', file } as never
  const now = Date.now()
  const hold = { id: 'finding:abc', target: 'finding', text: 'Retry hides a real failure', places: ['ci.yml:12'], seat: 'core:code-review', severity: 'Medium', consequence: 'Defer → listed in the PR body', kinds: ['defer', 'dispute'] }
  const ask = (over: object) => writeFileSync(join(run, 'decision', 'ask.json'), JSON.stringify({ session_id: 'sess-1', run_id: 'gate-1', branch: 'feature/x', deadline_ms: now + 600_000, holds: [hold, { id: '' }], ...over }))
  ask({})
  expect(await readGateAsk(item, now)).toEqual({
    runId: 'gate-1',
    branch: 'feature/x',
    deadline: new Date(now + 600_000).toISOString(),
    holds: [{ id: 'finding:abc', target: 'finding', text: 'Retry hides a real failure', place: 'ci.yml:12', severity: 'Medium', seat: 'core:code-review', consequence: 'Defer → listed in the PR body', kinds: ['defer', 'dispute'] }]
  })
  ask({ session_id: 'other' })
  expect(await readGateAsk(item, now)).toBeNull()
  ask({ deadline_ms: now - 1 })
  expect(await readGateAsk(item, now)).toBeNull()
  ask({})
  writeFileSync(join(run, 'decision', 'result.json'), '{}')
  expect(await readGateAsk(item, now)).toBeNull()
  const later = join(root, 'repo', '.git', 'gate', 'runs', 'b'.repeat(64))
  mkdirSync(join(later, 'decision'), { recursive: true })
  writeFileSync(join(later, 'decision', 'ask.json'), JSON.stringify({ session_id: 'sess-1', run_id: 'gate-2', deadline_ms: now + 60_000, holds: [hold] }))
  appendFileSync(file, JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: `RD=${later}` }] } }) + '\n')
  expect((await readGateAsk(item, now))?.runId).toBe('gate-2')
})

test('a background script that writes its progress to a file shows that file', async () => {
  const { mkdtempSync, writeFileSync, utimesSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { scriptOutputFile } = await import('./detail')
  const { scriptOf, scriptTargets } = await import('../../shared/shellRedirect')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-script-'))
  const old = join(dir, 'old.txt')
  const status = join(dir, 'status.txt')
  writeFileSync(old, 'old')
  writeFileSync(status, '15:03 queued')
  utimesSync(old, new Date(1000), new Date(1000))
  writeFileSync(join(dir, 'watch.sh'), `#!/bin/bash\necho a > ${old}\nwhile true; do\n  echo "$x" > ${status}\n  echo b >/dev/null 2>&1\n  echo c > "$OUT"\ndone\n`)
  expect(scriptOf(`${dir}/watch.sh`)).toBe(`${dir}/watch.sh`)
  expect(scriptOf(`cd ${dir} && bash ./watch.sh arg`)).toBe('./watch.sh')
  expect(scriptOf('npm run dev')).toBe('')
  expect(scriptTargets('a > /tmp/x\nb >> /tmp/x\nc > /dev/null\nd > "$F"\ne 2> err.log')).toEqual(['/tmp/x'])
  expect(await scriptOutputFile(`${dir}/watch.sh`, '/repo')).toBe(status)
  expect(await scriptOutputFile(`cd ${dir} && ./watch.sh`, '/repo')).toBe(status)
  expect(await scriptOutputFile(`${dir}/missing.sh`, '/repo')).toBe('')
})

test('a background shell is not shown running once it was stopped or its Kokpit process no longer has it', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail } = await import('./detail')
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-detail-'))
  const file = join(dir, 's.jsonl')
  const lines = [
    JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'run the app' } }),
    JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T10:00:01Z', message: { id: 'a', model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'npm run dev', run_in_background: true } }] } }),
    JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:02Z', toolUseResult: { backgroundTaskId: 'x1' }, message: { content: [{ type: 'tool_result', tool_use_id: 'b1', content: 'Command running in background with ID: x1' }] } })
  ]
  const item = { id: 's', file, title: 't', cwd: dir, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:00:02Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false } as const
  const stepOf = async (opts: { processAlive?: boolean; liveTasks?: string[] }) => (await buildDetail({ ...item }, Date.now(), opts)).turns.flatMap((t) => (t.kind === 'claude' ? t.steps : []))[0]
  writeFileSync(file, lines.join('\n'))
  expect(await stepOf({ processAlive: true })).toMatchObject({ state: 'running', meta: 'in background' })
  expect(await stepOf({ processAlive: true, liveTasks: ['x1'] })).toMatchObject({ state: 'running', meta: 'in background' })
  expect(await stepOf({ processAlive: true, liveTasks: [] })).toMatchObject({ state: 'done', meta: 'stopped' })
  writeFileSync(
    file,
    [
      ...lines,
      JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T10:01:00Z', message: { id: 'c', model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 's1', name: 'TaskStop', input: { task_id: 'x1' } }] } }),
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:01:01Z', message: { content: [{ type: 'tool_result', tool_use_id: 's1', content: 'Successfully stopped task: x1' }] } })
    ].join('\n')
  )
  expect(await stepOf({ processAlive: true })).toMatchObject({ state: 'done', meta: 'stopped' })
})

test('a session that edited through the shell shows the uncommitted changes of its folder', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { execFileSync } = await import('node:child_process')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { buildDetail } = await import('./detail')
  const repo = mkdtempSync(join(tmpdir(), 'kokpit-wt-'))
  const git = (...args: string[]) => execFileSync('git', ['-C', repo, '-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' })
  git('init', '-q')
  writeFileSync(join(repo, 'a.txt'), 'one\n')
  git('add', 'a.txt')
  git('commit', '-q', '-m', 'init')
  writeFileSync(join(repo, 'a.txt'), 'one\ntwo\n')
  const file = join(repo, 's.jsonl')
  const a = (content: unknown[], ts: string) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id: ts, model: 'claude-opus-5-5', content } })
  writeFileSync(
    file,
    [
      JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'plan it' } }),
      a([{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: "python3 -c 'edit a.txt'" } }], '2026-01-01T10:00:02Z')
    ].join('\n')
  )
  const item = { id: 's', file, title: 't', cwd: repo, repo: 'r', branch: 'main', jira: '', prNumber: null, prUrl: '', startedAt: '2026-01-01T10:00:00Z', lastAt: '2026-01-01T10:00:05Z', costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false } as const
  const detail = await buildDetail({ ...item })
  expect(detail.filesSource).toBe('worktree')
  expect(detail.files.map((f) => f.path)).toContain('a.txt')
  expect(detail.filesRoot).toBeNull()
})

test('the full file diff keeps every line of the file around the change, and refuses paths outside the repo', async () => {
  const { mkdtempSync, writeFileSync, realpathSync } = await import('node:fs')
  const { execFileSync } = await import('node:child_process')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { fullFileDiff } = await import('./detail')
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'kokpit-full-')))
  const git = (...args: string[]) => execFileSync('git', ['-C', repo, '-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' })
  const body = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`)
  git('init', '-q')
  writeFileSync(join(repo, 'a.txt'), `${body.join('\n')}\n`)
  git('add', 'a.txt')
  git('commit', '-q', '-m', 'init')
  writeFileSync(join(repo, 'a.txt'), `${body.map((l, i) => (i === 19 ? 'changed 20' : l)).join('\n')}\n`)
  const { lines, truncated } = await fullFileDiff(repo, 'a.txt', 'worktree')
  expect(truncated).toBe(false)
  expect(lines.filter((l) => l.sign === ' ')).toHaveLength(39)
  expect(lines.filter((l) => l.sign === '+').map((l) => l.t)).toEqual(['changed 20'])
  expect(lines.filter((l) => l.sign === '-').map((l) => l.t)).toEqual(['line 20'])
  await expect(fullFileDiff(repo, '../../etc/passwd', 'worktree')).rejects.toThrow('outside')
})
