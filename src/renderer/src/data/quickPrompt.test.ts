import { expect, test } from 'vitest'
import type { SessionIndexItem } from '@shared/sessionIndex'
import { findSessions, readPinned, recentRepos } from './quickPrompt'

const item = (id: string, over: Partial<SessionIndexItem>): SessionIndexItem => ({
  id,
  file: '',
  title: id,
  cwd: '/r/a',
  repo: 'a',
  branch: 'main',
  jira: '',
  prNumber: null,
  prUrl: '',
  startedAt: '2026-01-01T00:00:00Z',
  lastAt: '2026-01-01T00:00:00Z',
  costUsd: 0,
  costComplete: true,
  model: '',
  mode: '',
  status: 'done',
  sub: '',
  headless: false,
  ...over
})

test('sessions are searched by title, repo and branch, newest first, without headless ones', () => {
  const list = [
    item('old', { title: 'Fix login', lastAt: '2026-01-01T00:00:00Z' }),
    item('new', { title: 'Fix login page', lastAt: '2026-01-03T00:00:00Z' }),
    item('bg', { title: 'Fix login job', headless: true, lastAt: '2026-01-04T00:00:00Z' }),
    item('other', { title: 'Docs', repo: 'web', branch: 'feature/login', lastAt: '2026-01-02T00:00:00Z' })
  ]
  expect(findSessions(list, 'login').recent.map((s) => s.id)).toEqual(['new', 'other', 'old'])
  expect(findSessions(list, 'fix PAGE').recent.map((s) => s.id)).toEqual(['new'])
  expect(findSessions(list, '', [], 2).recent.map((s) => s.id)).toEqual(['new', 'other'])
})

test('pinned sessions stay on top in pin order, are not counted in the limit and are searched too', () => {
  const list = [
    item('a', { title: 'Alpha', lastAt: '2026-01-05T00:00:00Z' }),
    item('b', { title: 'Beta', lastAt: '2026-01-01T00:00:00Z' }),
    item('c', { title: 'Gamma', lastAt: '2026-01-02T00:00:00Z' }),
    item('d', { title: 'Delta', lastAt: '2026-01-03T00:00:00Z' })
  ]
  const r = findSessions(list, '', ['c', 'gone', 'b'], 1)
  expect(r.pinned.map((s) => s.id)).toEqual(['c', 'b'])
  expect(r.recent.map((s) => s.id)).toEqual(['a'])
  expect(findSessions(list, 'beta', ['c', 'b']).pinned.map((s) => s.id)).toEqual(['b'])
})

test('the pin list is read safely', () => {
  expect(readPinned('["a",1,"b"]')).toEqual(['a', 'b'])
  expect(readPinned('nope')).toEqual([])
  expect(readPinned(null)).toEqual([])
})

test('new sessions can start in the folders of recent sessions, the most recent first', () => {
  const list = [
    item('1', { cwd: '/r/a', repo: 'a', lastAt: '2026-01-01T00:00:00Z' }),
    item('2', { cwd: '/r/b', repo: 'b', lastAt: '2026-01-03T00:00:00Z' }),
    item('3', { cwd: '/r/a', repo: 'a', lastAt: '2026-01-02T00:00:00Z' }),
    item('4', { cwd: '/r/bg', repo: 'bg', headless: true, lastAt: '2026-01-04T00:00:00Z' }),
    item('5', { cwd: '', repo: 'x' })
  ]
  expect(recentRepos(list, [{ name: 'Kokpit', root: '/k' }, { name: 'dup', root: '/r/a' }])).toEqual([
    { name: 'b', root: '/r/b' },
    { name: 'a', root: '/r/a' },
    { name: 'Kokpit', root: '/k' }
  ])
  expect(recentRepos(list, [], 1)).toEqual([{ name: 'b', root: '/r/b' }])
})
