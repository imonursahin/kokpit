import { expect, test } from 'vitest'
import type { SessionSummary } from '@shared/types'
import { statusLabel } from './StatusMark'

const s = (status: SessionSummary['status'], unread = false) => ({ status, unread }) as SessionSummary

test('the status label names running, waiting and failed sessions and leaves finished ones to the time', () => {
  expect(statusLabel(s('running'))?.text).toBe('Running')
  expect(statusLabel(s('waiting'))?.text).toBe('Needs you')
  expect(statusLabel(s('error', true))?.text).toBe('Failed')
  expect(statusLabel(s('done', true))).toBeNull()
})
