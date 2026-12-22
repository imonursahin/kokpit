import { expect, test } from 'vitest'
import { dateGroup, matchesSession } from './sessionGroups'

const now = new Date('2026-12-22T15:00:00').getTime()
const at = (iso: string) => new Date(iso).toISOString()

test('sessions fall into today, yesterday, this week and earlier by their last activity', () => {
  expect(dateGroup({ lastAt: at('2026-12-22T01:00:00'), status: 'done' }, now)).toBe('Today')
  expect(dateGroup({ lastAt: at('2026-12-21T23:00:00'), status: 'done' }, now)).toBe('Yesterday')
  expect(dateGroup({ lastAt: at('2026-12-18T10:00:00'), status: 'done' }, now)).toBe('This week')
  expect(dateGroup({ lastAt: at('2026-12-10T10:00:00'), status: 'done' }, now)).toBe('Earlier')
  expect(dateGroup({ lastAt: undefined, status: 'done' }, now)).toBe('Earlier')
})

test('a running or waiting session always counts as today', () => {
  expect(dateGroup({ lastAt: at('2026-11-01T00:00:00'), status: 'running' }, now)).toBe('Today')
  expect(dateGroup({ lastAt: undefined, status: 'waiting' }, now)).toBe('Today')
})

test('search covers title, repo and branch but not the Jira key', () => {
  const s = { title: 'Fix login', repo: 'portal', branch: 'feature/PA-1234', jira: 'PA-1234' }
  expect(matchesSession(s, 'LOGIN')).toBe(true)
  expect(matchesSession(s, 'portal')).toBe(true)
  expect(matchesSession(s, 'feature/pa')).toBe(true)
  expect(matchesSession({ ...s, branch: 'main' }, 'PA-1234')).toBe(false)
  expect(matchesSession(s, '  ')).toBe(true)
})
