import { expect, test, vi } from 'vitest'

vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: vi.fn(), renameSession: vi.fn(), forkSession: vi.fn() }))

test('a stopped turn ends idle, not as an error', async () => {
  const { stateAfterResult } = await import('./runner')
  const interrupted = { is_error: true, subtype: 'error_during_execution' }
  expect(stateAfterResult('running', interrupted, true)).toEqual({ state: 'idle', lastError: undefined })
  expect(stateAfterResult('running', interrupted, false)).toEqual({ state: 'error', lastError: 'error_during_execution' })
  expect(stateAfterResult('running', { is_error: false, subtype: 'success' }, false)).toEqual({ state: 'idle', lastError: undefined })
  expect(stateAfterResult('error', { is_error: false, subtype: 'success' }, false)).toBeNull()
})

test('the session mode follows the CLI and can be switched while it runs', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  let feed: (m: unknown) => void = () => {}
  const msgs: unknown[] = []
  const setPermissionMode = vi.fn(async () => {})
  vi.mocked(sdk.query).mockImplementation(((args: { options: { permissionMode?: string } }) => {
    expect(args.options.permissionMode).toBe('plan')
    return {
      setPermissionMode,
      close: vi.fn(),
      async *[Symbol.asyncIterator]() {
        while (true) {
          const m = msgs.shift() ?? (await new Promise((r) => (feed = r)))
          yield m
        }
      }
    }
  }) as never)
  const { Runner } = await import('./runner')
  const states: string[] = []
  const runner = new Runner((e) => {
    if (e.type === 'state') states.push(e.session.mode)
  })
  const { tempId } = await runner.start({ cwd: process.cwd(), prompt: 'hi', mode: 'plan' })
  expect(runner.list()[0]?.mode).toBe('plan')

  feed({ type: 'system', subtype: 'status', status: null, permissionMode: 'auto', session_id: tempId })
  await vi.waitFor(() => expect(runner.list()[0]?.mode).toBe('auto'))

  await runner.setMode(tempId, 'acceptEdits')
  expect(setPermissionMode).toHaveBeenCalledWith('acceptEdits')
  expect(runner.list()[0]?.mode).toBe('acceptEdits')
  await expect(runner.setMode(tempId, 'toString')).rejects.toThrow('invalid mode')
  await expect(runner.start({ cwd: process.cwd(), prompt: 'x', mode: 'yolo' as never })).rejects.toThrow('invalid mode')
  runner.dispose()
})

test('pasted images go to Claude as image blocks before the text', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  let prompt: AsyncIterable<{ message: { content: unknown } }> | undefined
  vi.mocked(sdk.query).mockImplementation(((args: { prompt: typeof prompt }) => {
    prompt = args.prompt
    return { close: vi.fn(), async *[Symbol.asyncIterator]() {} }
  }) as never)
  const { Runner, imageInputs } = await import('./runner')
  const runner = new Runner(() => {})
  await runner.start({ cwd: process.cwd(), prompt: '[Image #1] what is wrong here?', images: [{ mediaType: 'image/png', data: 'iVBORw0KGgo=' }] })
  const first = await prompt?.[Symbol.asyncIterator]().next()
  expect(first?.value?.message.content).toEqual([
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } },
    { type: 'text', text: '[Image #1] what is wrong here?' }
  ])
  expect(() => imageInputs([{ mediaType: 'image/tiff', data: 'AAAA' }])).toThrow('Only PNG')
  expect(() => imageInputs([{ mediaType: 'image/png', data: 'not base64!' }])).toThrow('invalid image')
  expect(() => imageInputs([{ mediaType: 'image/png', data: 'A'.repeat(7_000_000) }])).toThrow('under 5 MB')
  expect(imageInputs(undefined)).toEqual([])
  runner.dispose()
})

test('answers reach Claude and model or effort changes apply to the running session', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  type CanUse = (tool: string, input: Record<string, unknown>, o: { signal: AbortSignal; suggestions?: unknown[] }) => Promise<{ behavior: string; updatedInput?: Record<string, unknown> }>
  let canUseTool: CanUse | undefined
  const setModel = vi.fn(async () => {})
  const applyFlagSettings = vi.fn(async () => {})
  vi.mocked(sdk.query).mockImplementation(((args: { options: { canUseTool: CanUse } }) => {
    canUseTool = args.options.canUseTool
    return { setModel, applyFlagSettings, close: vi.fn(), async *[Symbol.asyncIterator]() { await new Promise(() => {}) } }
  }) as never)
  const { Runner, answerInputs } = await import('./runner')
  const runner = new Runner(() => {})
  const { tempId } = await runner.start({ cwd: process.cwd(), prompt: 'go', model: 'claude-opus-5-5', effort: 'high' })
  expect(runner.list()[0]?.effort).toBe('high')

  const questions = [{ question: 'Which DB?', header: 'DB', options: [{ label: 'Postgres', description: '' }, { label: 'MySQL', description: '' }], multiSelect: false }]
  const pending = canUseTool?.('AskUserQuestion', { questions }, { signal: new AbortController().signal })
  const ask = runner.list()[0]?.pending[0]
  expect(ask?.toolName).toBe('AskUserQuestion')
  runner.respond(tempId, ask?.requestId, 'allow', undefined, { 'Which DB?': 'Postgres' })
  expect(await pending).toMatchObject({ behavior: 'allow', updatedInput: { questions, answers: { 'Which DB?': 'Postgres' } } })
  expect(() => answerInputs({ q: '' })).toThrow('invalid answers')

  await runner.send(tempId, 'next', undefined, { model: 'claude-sonnet-5-5', effort: 'low' })
  expect(setModel).toHaveBeenCalledWith('claude-sonnet-5-5')
  expect(applyFlagSettings).toHaveBeenCalledWith({ effortLevel: 'low' })
  await runner.send(tempId, 'again', undefined, { model: 'claude-sonnet-5-5', effort: 'low' })
  expect(setModel).toHaveBeenCalledTimes(1)
  expect(applyFlagSettings).toHaveBeenCalledTimes(1)
  expect(runner.list()[0]?.effort).toBe('low')
  runner.dispose()
})

test('streamed text is sent as it arrives and cleared when the turn ends', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  let wake: () => void = () => {}
  const msgs: unknown[] = []
  const feed = (m: unknown) => {
    msgs.push(m)
    wake()
  }
  vi.mocked(sdk.query).mockImplementation(((args: { options: { includePartialMessages?: boolean } }) => {
    expect(args.options.includePartialMessages).toBe(true)
    return {
      close: vi.fn(),
      async *[Symbol.asyncIterator]() {
        while (true) {
          if (msgs.length) yield msgs.shift()
          else await new Promise<void>((r) => (wake = r))
        }
      }
    }
  }) as never)
  const { Runner } = await import('./runner')
  const partials: string[] = []
  const runner = new Runner((e) => {
    if (e.type === 'partial') partials.push(e.text)
  })
  const { tempId } = await runner.start({ cwd: process.cwd(), prompt: 'hi' })
  const ev = (event: unknown) => feed({ type: 'stream_event', session_id: tempId, event })
  ev({ type: 'message_start' })
  ev({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hello ' } })
  ev({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'world' } })
  await vi.waitFor(() => expect(partials.at(-1)).toBe('Hello world'))
  feed({ type: 'result', subtype: 'success', is_error: false, total_cost_usd: 0, session_id: tempId })
  await vi.waitFor(() => expect(partials.at(-1)).toBe(''))
  runner.dispose()
})

test('editing an earlier message forks the session at that point', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  let options: Record<string, unknown> = {}
  vi.mocked(sdk.query).mockImplementation(((args: { options: Record<string, unknown> }) => {
    options = args.options
    return { close: vi.fn(), async *[Symbol.asyncIterator]() {} }
  }) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  const at = '11111111-2222-3333-4444-555555555555'
  const { tempId } = await runner.start({ cwd: process.cwd(), prompt: 'try again', resumeId: 'old-session', resumeAt: at })
  expect(tempId.startsWith('pending-')).toBe(true)
  expect(options).toMatchObject({ resume: 'old-session', forkSession: true, resumeSessionAt: at })
  await expect(runner.start({ cwd: process.cwd(), prompt: 'x', resumeId: 'old-session', resumeAt: 'nope' })).rejects.toThrow('invalid rewind point')
  runner.dispose()
})

test('a queued message can be taken back, models come from Claude Code, files can be rewound', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  const sent: { uuid?: string }[] = []
  const cancelAsyncMessage = vi.fn(async () => true)
  const rewindFiles = vi.fn(async () => ({ canRewind: true, filesChanged: ['/r/a.ts'], insertions: 1, deletions: 2 }))
  const supportedModels = vi.fn(async () => [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5' },
    { value: 'claude-sonnet-4-6', resolvedModel: 'claude-sonnet-4-6', displayName: 'Sonnet 4.6' },
    { value: 'weird', resolvedModel: 'not a model', displayName: 'Nope' }
  ])
  vi.mocked(sdk.query).mockImplementation(((args: { prompt: AsyncIterable<{ uuid?: string }> }) => {
    void (async () => {
      for await (const m of args.prompt) sent.push(m)
    })()
    return { cancelAsyncMessage, rewindFiles, supportedModels, close: vi.fn(), async *[Symbol.asyncIterator]() { await new Promise(() => {}) } }
  }) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  const { tempId } = await runner.start({ cwd: process.cwd(), prompt: 'first' })
  const uuid = await runner.send(tempId, 'second')
  await vi.waitFor(() => expect(sent.at(-1)?.uuid).toBe(uuid))
  expect(await runner.cancelQueued(tempId, uuid)).toBe(true)
  expect(cancelAsyncMessage).toHaveBeenCalledWith(uuid)
  await expect(runner.cancelQueued(tempId, 'not-a-uuid')).rejects.toThrow('invalid message id')

  expect(await runner.models()).toEqual([
    { id: 'claude-opus-5-5', label: 'Opus 5.5' },
    { id: 'claude-sonnet-4-6', label: 'Sonnet 4.6' }
  ])

  const at = '11111111-2222-3333-4444-555555555555'
  expect(await runner.rewindFiles(tempId, process.cwd(), at, true)).toEqual({ canRewind: true, error: undefined, filesChanged: ['/r/a.ts'], insertions: 1, deletions: 2 })
  expect(rewindFiles).toHaveBeenCalledWith(at, { dryRun: true })
  await expect(runner.rewindFiles(tempId, process.cwd(), 'x', true)).rejects.toThrow('invalid rewind point')
  runner.dispose()
})

test('when the Claude process ends the session is dropped and the UI is told', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  vi.mocked(sdk.query).mockImplementation((() => ({
    close: vi.fn(),
    async *[Symbol.asyncIterator]() {
      yield { type: 'system', subtype: 'init', session_id: 'sess-1', model: 'm', permissionMode: 'default' }
      yield { type: 'result', subtype: 'success', is_error: false, total_cost_usd: 0, session_id: 'sess-1' }
    }
  })) as never)
  const { Runner } = await import('./runner')
  const ended: string[] = []
  const runner = new Runner((e) => {
    if (e.type === 'ended') ended.push(e.sessionId)
  })
  await runner.start({ cwd: process.cwd(), prompt: 'hi' })
  await vi.waitFor(() => expect(ended).toEqual(['sess-1']))
  expect(runner.list()).toEqual([])
  await expect(runner.send('sess-1', 'again')).rejects.toThrow('not running')
})

test('when the Claude process crashes, its background tasks are not left running in the last update', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  vi.mocked(sdk.query).mockImplementation((() => ({
    close: vi.fn(),
    async *[Symbol.asyncIterator]() {
      yield { type: 'system', subtype: 'init', session_id: 'sess-crash', model: 'm', permissionMode: 'default' }
      yield { type: 'system', subtype: 'task_started', task_id: 't1', task_type: 'local_bash', description: 'watch' }
      throw new Error('process exited')
    }
  })) as never)
  const { Runner } = await import('./runner')
  const updates: { state?: string; background?: unknown[] }[] = []
  let ended = false
  const runner = new Runner((e) => {
    if (e.type === 'ended') ended = true
    if (e.type === 'state') updates.push(e.session)
  })
  await runner.start({ cwd: process.cwd(), prompt: 'hi' })
  await vi.waitFor(() => expect(ended).toBe(true))
  const last = updates.at(-1)
  expect(last?.state).toBe('error')
  expect(last?.background).toEqual([])
})

test('a title typed for a new session is given to Claude Code at start, so it is never auto-named', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  const titles: unknown[] = []
  vi.mocked(sdk.query).mockImplementation(((args: { options: { title?: string } }) => {
    titles.push(args.options.title)
    return { close: vi.fn(), async *[Symbol.asyncIterator]() {} }
  }) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  await runner.start({ cwd: process.cwd(), prompt: 'hi', title: '  abc  ' })
  await runner.start({ cwd: process.cwd(), prompt: 'hi', title: '' })
  await runner.start({ cwd: process.cwd(), prompt: 'hi', title: 'abc', resumeId: '11111111-1111-1111-1111-111111111111' })
  expect(titles).toEqual(['abc', undefined, undefined])
  runner.dispose()
})

test('background work keeps showing after the turn ends, until its task finishes', async () => {
  const { trackTask } = await import('./runner')
  const tasks = new Map()
  const at = new Date('2026-11-09T10:00:00Z')
  expect(trackTask(tasks, { subtype: 'task_started', task_id: 'w1', task_type: 'local_workflow', workflow_name: 'dev-pipeline', description: 'x' }, at)).toBe(true)
  expect(trackTask(tasks, { subtype: 'task_started', task_id: 'a1', ambient: true, description: 'watcher' }, at)).toBe(false)
  expect(trackTask(tasks, { subtype: 'task_progress', task_id: 'w1', usage: { tool_uses: 7 }, last_tool_name: 'Bash' })).toBe(true)
  expect([...tasks.values()]).toEqual([{ id: 'w1', taskId: 'w1', toolUseId: undefined, kind: 'Workflow', description: 'dev-pipeline', startedAt: at.toISOString(), toolUses: 7, lastTool: 'Bash' }])
  expect(trackTask(tasks, { subtype: 'task_updated', task_id: 'w1', patch: { status: 'running' } })).toBe(false)
  expect(trackTask(tasks, { subtype: 'task_notification', task_id: 'w1', status: 'completed' })).toBe(true)
  expect(tasks.size).toBe(0)

  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  let wake: () => void = () => {}
  const msgs: unknown[] = []
  const feed = (m: unknown) => {
    msgs.push(m)
    wake()
  }
  vi.mocked(sdk.query).mockImplementation((() => ({
    close: vi.fn(),
    async *[Symbol.asyncIterator]() {
      while (true) {
        if (msgs.length) yield msgs.shift()
        else await new Promise<void>((r) => (wake = r))
      }
    }
  })) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  await runner.start({ cwd: process.cwd(), prompt: 'run it' })
  feed({ type: 'system', subtype: 'init', session_id: 's1', model: 'm', permissionMode: 'default' })
  feed({ type: 'system', subtype: 'task_started', task_id: 'w1', task_type: 'local_workflow', workflow_name: 'dev-pipeline', session_id: 's1' })
  feed({ type: 'result', subtype: 'success', is_error: false, total_cost_usd: 0, session_id: 's1' })
  await vi.waitFor(() => expect(runner.list()[0]).toMatchObject({ state: 'idle', background: [{ kind: 'Workflow', description: 'dev-pipeline' }] }))
  feed({ type: 'system', subtype: 'task_notification', task_id: 'w1', status: 'completed', session_id: 's1' })
  await vi.waitFor(() => expect(runner.list()[0]?.background).toEqual([]))
  runner.dispose()
})

test('the session reports what Claude is doing right now: thinking, writing or running a tool', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  let wake: () => void = () => {}
  const msgs: unknown[] = []
  const feed = (m: unknown) => {
    msgs.push(m)
    wake()
  }
  vi.mocked(sdk.query).mockImplementation((() => ({
    close: vi.fn(),
    async *[Symbol.asyncIterator]() {
      while (true) {
        if (msgs.length) yield msgs.shift()
        else await new Promise<void>((r) => (wake = r))
      }
    }
  })) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  await runner.start({ cwd: process.cwd(), prompt: 'go' })
  const now = () => runner.list()[0]?.activity
  feed({ type: 'stream_event', session_id: 's1', event: { type: 'content_block_start', content_block: { type: 'thinking' } } })
  await vi.waitFor(() => expect(now()).toEqual({ kind: 'thinking' }))
  feed({ type: 'stream_event', session_id: 's1', parent_tool_use_id: 'x', event: { type: 'content_block_start', content_block: { type: 'text' } } })
  feed({ type: 'stream_event', session_id: 's1', event: { type: 'content_block_start', content_block: { type: 'text' } } })
  await vi.waitFor(() => expect(now()).toEqual({ kind: 'writing' }))
  feed({ type: 'assistant', session_id: 's1', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm   test' } }] } })
  await vi.waitFor(() => expect(now()).toEqual({ kind: 'tool', tool: 'Bash', detail: 'npm test' }))
  feed({ type: 'user', session_id: 's1', parent_tool_use_id: null, message: { content: 'hook note while the command runs' } })
  feed({ type: 'system', subtype: 'status', session_id: 's1' })
  await new Promise((r) => setTimeout(r, 20))
  expect(now()).toEqual({ kind: 'tool', tool: 'Bash', detail: 'npm test' })
  feed({ type: 'user', session_id: 's1', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } })
  await vi.waitFor(() => expect(now()).toEqual({ kind: 'thinking' }))
  feed({ type: 'result', subtype: 'success', is_error: false, total_cost_usd: 0, session_id: 's1' })
  await vi.waitFor(() => expect(now()).toBeUndefined())
  runner.dispose()
})

test('a queued message keeps a waiting session waiting', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  let wake: () => void = () => {}
  const msgs: unknown[] = []
  let canUse: ((name: string, input: unknown, opts: { signal: AbortSignal; suggestions?: unknown[] }) => Promise<unknown>) | undefined
  const feed = (m: unknown) => {
    msgs.push(m)
    wake()
  }
  vi.mocked(sdk.query).mockImplementation(((args: { options: { canUseTool: typeof canUse } }) => {
    canUse = args.options.canUseTool
    return {
      close: vi.fn(),
      interrupt: vi.fn(async () => undefined),
      async *[Symbol.asyncIterator]() {
        while (true) {
          if (msgs.length) yield msgs.shift()
          else await new Promise<void>((r) => (wake = r))
        }
      }
    }
  }) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  await runner.start({ cwd: process.cwd(), prompt: 'go', resumeId: '22222222-2222-2222-2222-222222222222' })
  const id = '22222222-2222-2222-2222-222222222222'
  void canUse?.('Bash', { command: 'rm -rf build' }, { signal: new AbortController().signal })
  await vi.waitFor(() => expect(runner.list().find((l) => l.sessionId === id)?.state).toBe('waiting'))
  await runner.send(id, 'also check the tests')
  expect(runner.list().find((l) => l.sessionId === id)?.state).toBe('waiting')
  runner.dispose()
})

test('a failed turn shows the real reason, not the result subtype', async () => {
  const { stateAfterResult } = await import('./runner')
  expect(stateAfterResult('running', { is_error: true, subtype: 'error_during_execution', errors: ['Prompt is too long'] }, false)).toEqual({ state: 'error', lastError: 'Prompt is too long' })
  expect(stateAfterResult('running', { is_error: true, subtype: 'success', result: 'API Error: 529 Overloaded' }, false)).toEqual({ state: 'error', lastError: 'API Error: 529 Overloaded' })
  expect(stateAfterResult('running', { is_error: true, subtype: 'error_max_turns', errors: [] }, false)).toEqual({ state: 'error', lastError: 'error_max_turns' })
})

test('the background task list follows the full set the SDK reports, so a missed end event cannot leave it running', async () => {
  const { syncTasks, trackTask } = await import('./runner')
  const tasks = new Map()
  trackTask(tasks, { subtype: 'task_started', task_id: 'a', task_type: 'local_bash', description: 'dev server' }, new Date('2026-01-01T10:00:00Z'))
  trackTask(tasks, { subtype: 'task_started', task_id: 'b', task_type: 'local_agent', description: 'review' })
  syncTasks(tasks, [
    { task_id: 'a', task_type: 'local_bash', description: 'dev server' },
    { task_id: 'c', task_type: 'local_workflow', description: 'audit' },
    { task_id: 'd', task_type: 'monitor', description: 'watch', ambient: true }
  ])
  expect([...tasks.keys()]).toEqual(['a', 'c'])
  expect(tasks.get('a').startedAt).toBe('2026-01-01T10:00:00.000Z')
  expect(tasks.get('c').kind).toBe('Workflow')
})

test('a new session with no message yet can be closed and leaves the list', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  vi.mocked(sdk.query).mockImplementation(((args: { prompt: AsyncIterable<unknown> }) => ({
    close: vi.fn(),
    async *[Symbol.asyncIterator]() {
      for await (const _ of args.prompt) yield { type: 'result', subtype: 'success', is_error: false, total_cost_usd: 0 }
    }
  })) as never)
  const { Runner } = await import('./runner')
  const ended: string[] = []
  const runner = new Runner((e) => {
    if (e.type === 'ended') ended.push(e.sessionId)
  })
  const { tempId } = await runner.start({ cwd: process.cwd(), prompt: '' })
  expect(runner.list().map((l) => [l.sessionId, l.state])).toEqual([[tempId, 'idle']])
  runner.close(tempId)
  await vi.waitFor(() => expect(ended).toEqual([tempId]))
  expect(runner.list()).toEqual([])
})

test('Esc stops the turn, cancels queued messages in the same step, and stops background work', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  let wake: () => void = () => {}
  const msgs: unknown[] = []
  const feed = (m: unknown) => {
    msgs.push(m)
    wake()
  }
  const interrupt = vi.fn(async () => ({ still_queued: [], cancelled: ['q-1', 'q-2'] }))
  const stopTask = vi.fn(async (_taskId: string) => {})
  vi.mocked(sdk.query).mockImplementation((() => ({
    close: vi.fn(),
    interrupt,
    stopTask,
    async *[Symbol.asyncIterator]() {
      while (true) {
        if (msgs.length) yield msgs.shift()
        else await new Promise<void>((r) => (wake = r))
      }
    }
  })) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  await runner.start({ cwd: process.cwd(), prompt: 'run it' })
  feed({ type: 'system', subtype: 'init', session_id: 's2', model: 'm', permissionMode: 'default' })
  feed({ type: 'system', subtype: 'task_started', task_id: 'w1', task_type: 'local_workflow', workflow_name: 'dev-pipeline', session_id: 's2' })
  feed({ type: 'system', subtype: 'task_started', task_id: 'b1', task_type: 'local_bash', description: 'npm run dev', session_id: 's2' })
  await vi.waitFor(() => expect(runner.list()[0]?.background).toHaveLength(2))
  expect(await runner.interrupt('s2')).toEqual({ cancelled: ['q-1', 'q-2'] })
  expect(interrupt).toHaveBeenCalledWith({ cancelQueued: true })
  expect(stopTask.mock.calls.map((c) => c[0]).sort()).toEqual(['b1', 'w1'])

  feed({ type: 'result', subtype: 'error_during_execution', is_error: true, total_cost_usd: 0, session_id: 's2' })
  feed({ type: 'system', subtype: 'task_started', task_id: 'w2', task_type: 'local_workflow', workflow_name: 'later', session_id: 's2' })
  await vi.waitFor(() => expect(runner.list()[0]).toMatchObject({ state: 'idle' }))
  interrupt.mockClear()
  stopTask.mockClear()
  expect(await runner.interrupt('s2')).toEqual({ cancelled: [] })
  expect(interrupt).not.toHaveBeenCalled()
  expect(stopTask.mock.calls.map((c) => c[0])).toContain('w2')
  runner.dispose()
})

test('the live session keeps the lifecycle of each queued message, and a new turn clears the last turn\'s error', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  let wake: () => void = () => {}
  const msgs: unknown[] = []
  const feed = (m: unknown) => {
    msgs.push(m)
    wake()
  }
  vi.mocked(sdk.query).mockImplementation((() => ({
    close: vi.fn(),
    async *[Symbol.asyncIterator]() {
      while (true) {
        if (msgs.length) yield msgs.shift()
        else await new Promise<void>((r) => (wake = r))
      }
    }
  })) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  await runner.start({ cwd: process.cwd(), prompt: 'go' })
  feed({ type: 'system', subtype: 'init', session_id: 's3', model: 'm', permissionMode: 'default' })
  feed({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['API Error: No response from API'], total_cost_usd: 0, session_id: 's3' })
  await vi.waitFor(() => expect(runner.list()[0]?.lastError).toBeTruthy())
  feed({ type: 'command_lifecycle', uuid: 'q-1', state: 'started', session_id: 's3' })
  await vi.waitFor(() => expect(runner.list()[0]?.lastError).toBeUndefined())
  feed({ type: 'command_lifecycle', uuid: 'q-2', state: 'cancelled', session_id: 's3' })
  feed({ type: 'command_lifecycle', uuid: 'q-1', state: 'completed', session_id: 's3' })
  await vi.waitFor(() => expect(runner.list()[0]?.queue).toEqual({ 'q-1': 'completed', 'q-2': 'cancelled' }))
  runner.dispose()
})

test('sending a new message after a failed turn clears the old error', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  let wake: () => void = () => {}
  const msgs: unknown[] = []
  const feed = (m: unknown) => {
    msgs.push(m)
    wake()
  }
  vi.mocked(sdk.query).mockImplementation((() => ({
    close: vi.fn(),
    async *[Symbol.asyncIterator]() {
      while (true) {
        if (msgs.length) yield msgs.shift()
        else await new Promise<void>((r) => (wake = r))
      }
    }
  })) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  await runner.start({ cwd: process.cwd(), prompt: 'go' })
  feed({ type: 'system', subtype: 'init', session_id: 's4', model: 'm', permissionMode: 'default' })
  feed({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['API Error: No response from API'], total_cost_usd: 0, session_id: 's4' })
  await vi.waitFor(() => expect(runner.list()[0]).toMatchObject({ state: 'error' }))
  expect(runner.list()[0]?.lastError).toBeTruthy()
  await runner.send('s4', 'devam')
  expect(runner.list()[0]).toMatchObject({ state: 'running', lastError: undefined })
  runner.dispose()
})

test('reconnecting an MCP server reaches every running session and reports the ones that failed', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  let n = 0
  vi.mocked(sdk.query).mockImplementation((() => {
    const fail = n++ === 1
    return {
      close: vi.fn(),
      reconnectMcpServer: vi.fn(async () => {
        if (fail) throw new Error('server did not start')
      }),
      async *[Symbol.asyncIterator]() {
        await new Promise(() => {})
      }
    }
  }) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  await runner.start({ cwd: process.cwd(), prompt: 'a', title: 'first' })
  await runner.start({ cwd: process.cwd(), prompt: 'b', title: 'second' })
  const r = await runner.reconnectMcp('local-db')
  expect(r.sessions).toBe(1)
  expect(r.failed).toEqual(['second: server did not start'])
  await expect(runner.reconnectMcp('bad name')).rejects.toThrow('Invalid server name')
  runner.dispose()
})

test('restarting a session starts a new Claude process on the same conversation, also when none is running, but not while Claude is working', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  const starts: { resume?: string; model?: string }[] = []
  const feeds: ((m: unknown) => void)[] = []
  vi.mocked(sdk.query).mockImplementation(((args: { prompt: AsyncIterable<unknown>; options: { resume?: string; model?: string } }) => {
    starts.push({ resume: args.options.resume, model: args.options.model })
    const msgs: unknown[] = []
    let wake: () => void = () => {}
    let done = false
    feeds.push((m) => {
      msgs.push(m)
      wake()
    })
    void (async () => {
      for await (const _ of args.prompt) void _
      done = true
      wake()
    })()
    return {
      close: vi.fn(() => {
        done = true
        wake()
      }),
      async *[Symbol.asyncIterator]() {
        while (!done) {
          if (msgs.length) yield msgs.shift()
          else await new Promise<void>((r) => (wake = r))
        }
      }
    }
  }) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  await runner.start({ cwd: process.cwd(), prompt: 'go', model: 'claude-opus-5-5' })
  feeds[0]?.({ type: 'system', subtype: 'init', session_id: 's5', model: 'claude-opus-5-5', permissionMode: 'default' })
  await vi.waitFor(() => expect(runner.list()[0]).toMatchObject({ sessionId: 's5', state: 'running' }))
  await expect(runner.restart('s5')).rejects.toThrow('still working')
  feeds[0]?.({ type: 'result', subtype: 'success', is_error: false, total_cost_usd: 0, session_id: 's5' })
  await vi.waitFor(() => expect(runner.list()[0]).toMatchObject({ state: 'idle' }))
  expect(await runner.restart('s5')).toEqual({ tempId: 's5' })
  expect(starts).toEqual([{ resume: undefined, model: 'claude-opus-5-5' }, { resume: 's5', model: 'claude-opus-5-5' }])
  expect(runner.list().map((l) => [l.sessionId, l.state])).toEqual([['s5', 'idle']])
  await expect(runner.restart('nope')).rejects.toThrow('not running in Kokpit')
  expect(await runner.restart('s6', { cwd: process.cwd(), model: 'claude-sonnet-5-5', effort: 'low', mode: 'plan' })).toEqual({ tempId: 's6' })
  expect(starts[2]).toEqual({ resume: 's6', model: 'claude-sonnet-5-5' })
  expect(runner.list().find((l) => l.sessionId === 's6')).toMatchObject({ state: 'idle', effort: 'low', mode: 'plan' })
  await expect(runner.restart('pending-x', { cwd: process.cwd() })).rejects.toThrow('not running in Kokpit')
  const { tempId } = await runner.start({ cwd: process.cwd(), prompt: '' })
  await expect(runner.restart(tempId)).rejects.toThrow('Send a first message')
  runner.dispose()
})

test('clearing a conversation tells the app which session replaced which, and only then', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  const feeds: ((m: unknown) => void)[] = []
  vi.mocked(sdk.query).mockImplementation(((args: { prompt: AsyncIterable<unknown> }) => {
    const msgs: unknown[] = []
    let wake: () => void = () => {}
    feeds.push((m) => {
      msgs.push(m)
      wake()
    })
    void (async () => {
      for await (const _ of args.prompt) void _
    })()
    return {
      close: vi.fn(),
      async *[Symbol.asyncIterator]() {
        for (;;) {
          if (msgs.length) yield msgs.shift()
          else await new Promise<void>((r) => (wake = r))
        }
      }
    }
  }) as never)
  const events: { type: string; oldId?: string; newId?: string }[] = []
  const { Runner } = await import('./runner')
  const runner = new Runner((e) => events.push(e as never))
  await runner.start({ cwd: process.cwd(), prompt: 'go' })
  feeds[0]?.({ type: 'system', subtype: 'init', session_id: 's1', model: 'm', permissionMode: 'default' })
  await vi.waitFor(() => expect(runner.list()[0]?.sessionId).toBe('s1'))
  expect(events.filter((e) => e.type === 'replaced')).toEqual([])

  feeds[0]?.({ type: 'conversation_reset', session_id: 's1', new_conversation_id: 's2', uuid: 'u', trigger: 'clear' })
  feeds[0]?.({ type: 'system', subtype: 'init', session_id: 's2', model: 'm', permissionMode: 'default' })
  await vi.waitFor(() => expect(runner.list()[0]?.sessionId).toBe('s2'))
  expect(events.filter((e) => e.type === 'replaced')).toEqual([{ type: 'replaced', oldId: 's1', newId: 's2' }])

  feeds[0]?.({ type: 'system', subtype: 'init', session_id: 's3', model: 'm', permissionMode: 'default' })
  await vi.waitFor(() => expect(runner.list()[0]?.sessionId).toBe('s3'))
  expect(events.filter((e) => e.type === 'replaced')).toHaveLength(1)
  runner.dispose()
})

test('a side question reads the conversation from a throwaway copy and a fork starts a new session from it', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  const calls: Record<string, unknown>[] = []
  vi.mocked(sdk.query).mockImplementation(((args: { prompt: unknown; options: Record<string, unknown> }) => {
    calls.push({ prompt: typeof args.prompt === 'string' ? args.prompt : 'stream', ...args.options })
    const answer = typeof args.prompt === 'string'
    return {
      close: vi.fn(),
      interrupt: vi.fn(async () => {}),
      async *[Symbol.asyncIterator]() {
        if (answer) yield { type: 'result', subtype: 'success', is_error: false, result: ' PINEAPPLE ', total_cost_usd: 0 }
        else await new Promise(() => {})
      }
    }
  }) as never)
  vi.mocked(sdk.forkSession).mockResolvedValue({ sessionId: '22222222-2222-2222-2222-222222222222' })
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  const id = '11111111-1111-1111-1111-111111111111'

  expect(await runner.btw(id, process.cwd(), 'What was the code word?')).toBe('PINEAPPLE')
  expect(calls[0]).toMatchObject({ prompt: 'What was the code word?', resume: id, forkSession: true, persistSession: false, tools: [], strictMcpConfig: true, maxTurns: 1 })
  await expect(runner.btw(id, process.cwd(), '  ')).rejects.toThrow('Write a question')
  await expect(runner.btw('pending-x', process.cwd(), 'hi')).rejects.toThrow('Send a first message')

  expect(await runner.fork(id, { cwd: process.cwd(), title: 'try B', model: 'claude-opus-5-5', effort: 'low', mode: 'plan' })).toEqual({ sessionId: '22222222-2222-2222-2222-222222222222' })
  expect(sdk.forkSession).toHaveBeenCalledWith(id, { title: 'try B' })
  expect(calls[1]).toMatchObject({ resume: '22222222-2222-2222-2222-222222222222', model: 'claude-opus-5-5', effort: 'low', permissionMode: 'plan' })
  expect(runner.list().find((l) => l.sessionId === '22222222-2222-2222-2222-222222222222')).toMatchObject({ state: 'idle', effort: 'low' })
  await expect(runner.fork('pending-x', { cwd: process.cwd() })).rejects.toThrow('Send a first message')
  runner.dispose()
})

test('sessions start with the launch flags Kokpit settings ask for, such as Claude in Chrome', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  const seen: unknown[] = []
  vi.mocked(sdk.query).mockImplementation(((args: { options: { extraArgs?: unknown } }) => {
    seen.push(args.options.extraArgs)
    return { close: vi.fn(), async *[Symbol.asyncIterator]() {} }
  }) as never)
  const { Runner } = await import('./runner')
  let chrome = false
  const runner = new Runner(() => {}, () => {}, () => undefined, async () => null, async (): Promise<Record<string, string | null>> => (chrome ? { chrome: null } : {}))
  await runner.start({ cwd: process.cwd(), prompt: 'a' })
  chrome = true
  await runner.start({ cwd: process.cwd(), prompt: 'b' })
  expect(seen).toEqual([undefined, { chrome: null }])
  runner.dispose()
})

test('only a real hook block marks the session as failed, a report-only safety notice does not', async () => {
  const { isHookBlock } = await import('./runner')
  expect(isHookBlock('Operation blocked by hook:\n- no force push')).toBe(true)
  expect(isHookBlock('Bash blocked by PreToolUse hook')).toBe(true)
  expect(isHookBlock('[REPORT] WOULD BLOCK: BLOCKED: Bash command reads .env secrets.')).toBe(false)
  expect(isHookBlock('mergeStateStatus BLOCKED')).toBe(false)
  expect(isHookBlock('dev-pipeline telemetry: exported 1 run(s)')).toBe(false)
})

test('when auto mode cannot check a call, the user is asked once instead of the call being refused', async () => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  type Opts = { askWhenAutoModeCannotCheck?: boolean; canUseTool: (n: string, i: Record<string, unknown>, o: Record<string, unknown>) => Promise<unknown> }
  let options: Opts | null = null
  vi.mocked(sdk.query).mockImplementation(((args: { options: Opts }) => {
    options = args.options
    return { close: vi.fn(), async *[Symbol.asyncIterator]() { await new Promise(() => {}) } }
  }) as never)
  const { Runner } = await import('./runner')
  const runner = new Runner(() => {})
  await runner.start({ cwd: process.cwd(), prompt: 'hi', mode: 'auto' })
  await vi.waitFor(() => expect(options).not.toBeNull())
  const o = options as unknown as Opts
  expect(o.askWhenAutoModeCannotCheck).toBe(true)
  const signal = new AbortController().signal
  void o.canUseTool('Bash', { command: 'ls' }, { signal, suggestions: [{ type: 'addRules' }], autoModeUnchecked: true })
  await vi.waitFor(() => expect(runner.list()[0]?.pending).toHaveLength(1))
  expect(runner.list()[0]?.pending[0]?.canAlwaysAllow).toBe(false)
  runner.dispose()
})

