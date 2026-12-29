import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi, type Mock } from 'vitest'
import { Schedules, runCheckCommand, type RunCheck, type StartRun } from './schedules'

const setup = (start: Mock<StartRun> = vi.fn<StartRun>(async () => 'session-1')) => {
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-sched-'))
  let now = new Date(2026, 11, 29, 8, 0)
  const onChange = vi.fn()
  const store = new Schedules(join(dir, 'schedules.json'), start, onChange, () => now)
  return { dir, store, start, onChange, file: join(dir, 'schedules.json'), setNow: (d: Date) => (now = d) }
}

const checked = (check: Mock<RunCheck>, start: Mock<StartRun> = vi.fn<StartRun>(async (_s, _p, item) => `session-${item}`)) => {
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-sched-'))
  let now = new Date(2026, 11, 29, 8, 0)
  const store = new Schedules(join(dir, 'schedules.json'), start, vi.fn(), () => now, check)
  return { dir, store, start, check, setNow: (d: Date) => (now = d) }
}

const input = (cwd: string) => ({ name: 'Morning', prompt: 'Check Sentry', cwd, repeat: { kind: 'days', days: [0, 1, 2, 3, 4, 5, 6], time: '09:00' } })

test('a saved schedule runs once when it is due and not again until the next time', async () => {
  const t = setup()
  const [s] = await t.store.upsert(input(t.dir))
  expect(s?.nextAt).toBe(new Date(2026, 11, 29, 9, 0).toISOString())
  await t.store.tick()
  expect(t.start).not.toHaveBeenCalled()
  t.setNow(new Date(2026, 11, 29, 9, 0, 30))
  await t.store.tick()
  await t.store.tick()
  expect(t.start).toHaveBeenCalledTimes(1)
  const [after] = await t.store.list()
  expect(after?.runs[0]).toMatchObject({ sessionId: 'session-1' })
  expect(after?.nextAt).toBe(new Date(2026, 11, 30, 9, 0).toISOString())
  expect(JSON.parse(readFileSync(t.file, 'utf8')).runs).toHaveLength(1)
})

test('a paused schedule does not run and a failed run is recorded with its error', async () => {
  const t = setup(vi.fn(async () => {
    throw new Error('Folder not found')
  }))
  const [s] = await t.store.upsert(input(t.dir))
  await t.store.setEnabled(s?.id, false)
  t.setNow(new Date(2026, 11, 29, 10, 0))
  await t.store.tick()
  expect(t.start).not.toHaveBeenCalled()
  await expect(t.store.runNow(s?.id)).rejects.toThrow('Folder not found')
  const [after] = await t.store.list()
  expect(after?.runs[0]).toMatchObject({ error: 'Folder not found', manual: true })
})

test('saving checks the folder and an unknown id, deleting drops the runs too', async () => {
  const t = setup()
  await expect(t.store.upsert(input('/no/such/folder'))).rejects.toThrow('Folder not found')
  await expect(t.store.upsert({ ...input(t.dir), id: 'missing' })).rejects.toThrow('gone')
  const [s] = await t.store.upsert(input(t.dir))
  await t.store.runNow(s?.id)
  expect(await t.store.remove(s?.id)).toEqual([])
  expect(JSON.parse(readFileSync(t.file, 'utf8'))).toEqual({ schedules: [], runs: [], seen: {}, checks: {} })
})

test('a reused schedule hands the last session to the next run, a fresh one does not', async () => {
  const t = setup(vi.fn<StartRun>(async (_s, previous) => previous ?? 'session-1'))
  const [s] = await t.store.upsert(input(t.dir))
  await t.store.runNow(s?.id)
  await t.store.runNow(s?.id)
  expect(t.start.mock.calls.map((c) => c[1])).toEqual([undefined, 'session-1'])
  await t.store.upsert({ ...input(t.dir), id: s?.id, reuse: false })
  await t.store.runNow(s?.id)
  expect(t.start.mock.calls[2]?.[1]).toBeUndefined()
})

test('a schedule that is still starting is not started twice', async () => {
  let release: (v: string) => void = () => undefined
  const t = setup(vi.fn<StartRun>(() => new Promise<string>((r) => (release = r))))
  const [s] = await t.store.upsert(input(t.dir))
  const first = t.store.runNow(s?.id)
  await new Promise((r) => setTimeout(r, 0))
  await expect(t.store.runNow(s?.id)).rejects.toThrow('already')
  release('session-2')
  await first
  expect(t.start).toHaveBeenCalledTimes(1)
})

test('a check without the same session opens one session per new item and skips the items it has seen', async () => {
  const t = checked(vi.fn<RunCheck>().mockResolvedValueOnce('pr/1\npr/2 pending\n').mockResolvedValueOnce('pr/2 firing\npr/3\n'))
  const [s] = await t.store.upsert({ ...input(t.dir), reuse: false, repeat: { kind: 'every', seconds: 30 }, check: { kind: 'command', command: 'list' } })
  expect(s?.nextAt).toBe(new Date(2026, 11, 29, 8, 0, 30).toISOString())
  t.setNow(new Date(2026, 11, 29, 8, 0, 30))
  await t.store.tick()
  t.setNow(new Date(2026, 11, 29, 8, 0, 45))
  await t.store.tick()
  t.setNow(new Date(2026, 11, 29, 8, 1, 0))
  await t.store.tick()
  expect(t.check).toHaveBeenCalledTimes(2)
  expect(t.start.mock.calls.map((c) => [c[1], c[2]])).toEqual([[undefined, ['pr/1']], [undefined, ['pr/2 pending']], [undefined, ['pr/3']]])
  const [after] = await t.store.list()
  expect(after?.lastCheck).toMatchObject({ found: 2, fresh: 1 })
  expect(after?.runs.map((r) => r.sessionId)).toEqual(['session-pr/3', 'session-pr/2 pending', 'session-pr/1'])
})

test('a check starts at most five items at a time and records a failed check without a run', async () => {
  const t = checked(vi.fn<RunCheck>().mockResolvedValueOnce('a\nb\nc\nd\ne\nf\ng').mockRejectedValueOnce(new Error('gh: not logged in')).mockResolvedValueOnce('a\nb\nc\nd\ne\nf\ng'))
  const [s] = await t.store.upsert({ ...input(t.dir), reuse: false, repeat: { kind: 'every', seconds: 60 }, check: { kind: 'claude', prompt: 'List alerts' } })
  await t.store.runNow(s?.id)
  expect(t.start).toHaveBeenCalledTimes(5)
  await expect(t.store.runNow(s?.id)).rejects.toThrow('not logged in')
  const [failed] = await t.store.list()
  expect(failed?.lastCheck).toMatchObject({ error: 'gh: not logged in' })
  expect(failed?.runs).toHaveLength(5)
  await t.store.runNow(s?.id)
  expect(t.start.mock.calls.slice(5).map((c) => c[2])).toEqual([['f'], ['g']])
})

test('a check in the same session sends the new items together to the session it opened first', async () => {
  const t = checked(vi.fn<RunCheck>().mockResolvedValueOnce('pr/1\npr/2\n').mockResolvedValueOnce('pr/2\n').mockResolvedValueOnce('pr/2\npr/3\npr/4\n'), vi.fn<StartRun>(async (_s, previous) => previous ?? 'session-1'))
  const [s] = await t.store.upsert({ ...input(t.dir), repeat: { kind: 'every', seconds: 60 }, check: { kind: 'command', command: 'list' } })
  await t.store.runNow(s?.id)
  await t.store.runNow(s?.id)
  await t.store.runNow(s?.id)
  expect(t.start.mock.calls.map((c) => [c[1], c[2]])).toEqual([[undefined, ['pr/1', 'pr/2']], ['session-1', ['pr/3', 'pr/4']]])
  const [after] = await t.store.list()
  expect(after?.runs.map((r) => r.items)).toEqual([['pr/3', 'pr/4'], ['pr/1', 'pr/2']])
})

test('an item that leaves the check output for two checks is new again when it comes back', async () => {
  const outputs = ['pr/1\n', '', 'pr/1\n', '', '', 'pr/1\n']
  const t = checked(vi.fn<RunCheck>(async () => outputs.shift() ?? ''))
  const [s] = await t.store.upsert({ ...input(t.dir), reuse: false, repeat: { kind: 'every', seconds: 60 }, check: { kind: 'command', command: 'list' } })
  for (let i = 0; i < 6; i++) await t.store.runNow(s?.id)
  expect(t.start.mock.calls.map((c) => c[2])).toEqual([['pr/1'], ['pr/1']])
})

test('seen items saved by the earlier list format still count as seen', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-sched-'))
  const file = join(dir, 'schedules.json')
  writeFileSync(file, JSON.stringify({ schedules: [{ id: 'a', name: 'PRs', prompt: 'Review', cwd: dir, repeat: { kind: 'every', seconds: 60 }, check: { kind: 'command', command: 'list' }, enabled: false, reuse: false, updatedAt: '2026-12-29T08:00:00.000Z' }], runs: [], seen: { a: ['pr/1'] }, checks: {} }))
  const start = vi.fn<StartRun>(async () => 'session-1')
  const store = new Schedules(file, start, vi.fn(), () => new Date(2026, 11, 29, 9), vi.fn<RunCheck>(async () => 'pr/1\npr/2\n'))
  await store.runNow('a')
  expect(start.mock.calls.map((c) => c[2])).toEqual([['pr/2']])
})

test('a check command returns its output and reports a failing command with its error', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-sched-'))
  expect(await runCheckCommand('printf "one\\ntwo\\n"', dir)).toBe('one\ntwo\n')
  await expect(runCheckCommand('echo broken >&2; exit 3', dir)).rejects.toThrow('The check command failed: broken')
})
