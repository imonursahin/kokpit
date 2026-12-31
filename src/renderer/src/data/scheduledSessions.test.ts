import { expect, test } from 'vitest'
import type { ScheduleView } from '@shared/schedules'
import type { SessionSummary } from '@shared/types'
import { scheduleNames, withScheduled } from './scheduledSessions'

const session = (id: string, status: SessionSummary['status']): SessionSummary => ({ id, status, title: id, sub: '', repo: '', branch: '', jira: '', pr: '', time: '', cost: '' })

test('scheduled sessions show in the lists while they run, wait or are unread, marked with their schedule', () => {
  const schedules = [{ name: 'PR reviews', runs: [{ scheduleId: 'a', at: '', sessionId: 'run' }, { scheduleId: 'a', at: '', sessionId: 'wait' }, { scheduleId: 'a', at: '', sessionId: 'done' }, { scheduleId: 'a', at: '', sessionId: 'unread' }, { scheduleId: 'a', at: '' }] }] as unknown as ScheduleView[]
  const listed = withScheduled([session('run', 'running'), session('wait', 'waiting'), session('done', 'done'), { ...session('unread', 'done'), unread: true }, session('mine', 'done')], scheduleNames(schedules))
  expect(listed.map((s) => [s.id, s.scheduled])).toEqual([
    ['run', 'PR reviews'],
    ['wait', 'PR reviews'],
    ['unread', 'PR reviews'],
    ['mine', undefined]
  ])
})
