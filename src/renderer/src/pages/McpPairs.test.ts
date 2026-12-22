import { expect, test } from 'vitest'
import { pairsToRecord } from './McpPage'

test('blank rows are dropped and names are trimmed', () => {
  expect(pairsToRecord([{ key: ' A ', value: '1' }, { key: '', value: 'x' }, { key: '  ', value: 'y' }])).toEqual({ A: '1' })
  expect(pairsToRecord([])).toBeUndefined()
  expect(pairsToRecord([{ key: '', value: '' }])).toBeUndefined()
})
