import { expect, test } from 'vitest'
import type { SessionIndexItem } from '@shared/sessionIndex'
import { defaultRepo, findSessions } from './quickPrompt'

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
  expect(findSessions(list, 'login').map((s) => s.id)).toEqual(['new', 'other', 'old'])
  expect(findSessions(list, 'fix PAGE').map((s) => s.id)).toEqual(['new'])
  expect(findSessions(list, '', 2).map((s) => s.id)).toEqual(['new', 'other'])
})

test('a new session starts in the repo used last, or the first repo', () => {
  const roots = ['/r/a', '/r/b', '/r/b/nested']
  expect(defaultRepo([item('1', { cwd: '/r/a', lastAt: '2026-01-01T00:00:00Z' }), item('2', { cwd: '/r/b/nested/x', lastAt: '2026-01-02T00:00:00Z' })], roots)).toBe('/r/b/nested')
  expect(defaultRepo([item('1', { cwd: '/elsewhere' })], roots)).toBe('/r/a')
  expect(defaultRepo([], [])).toBe('')
})
