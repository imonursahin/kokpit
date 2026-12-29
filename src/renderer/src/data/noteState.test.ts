import { expect, test } from 'vitest'
import type { Turn } from '@/mock/sessionDetail'
import { markResolved } from './noteState'

const note = (text: string, at?: string): Turn => ({ kind: 'earlier', text, tone: 'error', ...(at ? { at } : {}) })
const resolved = (turns: Turn[]) => turns.map((t) => (t.kind === 'earlier' ? !!t.resolved : null))

test('an error note followed by more work is resolved, the last one is not', () => {
  const turns: Turn[] = [note('API error'), { kind: 'user', text: ['try again'] }, note('Hook blocked the edit')]
  expect(resolved(markResolved(turns))).toEqual([true, null, false])
})

test('a Remote Control disconnect is resolved once the session went back to the phone after it', () => {
  const turns: Turn[] = [note('Remote Control disconnected, run /remote-control to reconnect', '2026-12-29T03:35:07Z')]
  expect(resolved(markResolved(turns, '2026-12-29T09:00:00Z'))).toEqual([true])
  expect(resolved(markResolved(turns, '2026-12-29T01:00:00Z'))).toEqual([false])
  expect(resolved(markResolved(turns))).toEqual([false])
})

test('info notes and earlier-turn markers are left alone', () => {
  const turns: Turn[] = [{ kind: 'earlier', text: '3 earlier turns', more: true }, { kind: 'earlier', text: 'Compacted', tone: 'info' }, { kind: 'user', text: ['hi'] }]
  expect(markResolved(turns)).toEqual(turns)
})
