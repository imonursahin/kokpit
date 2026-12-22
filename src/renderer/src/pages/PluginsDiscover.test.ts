import { expect, test } from 'vitest'
import { filterAvailable } from './PluginsDiscover'
import { changedValues } from './PluginsPage'

const list = [
  { id: 'a@m1', name: 'alpha', description: 'Draws charts', marketplace: 'm1', version: '1' },
  { id: 'b@m2', name: 'beta', description: 'Reviews code', marketplace: 'm2', version: '1' }
]

test('discover search matches name and description, and a marketplace narrows it', () => {
  expect(filterAvailable(list, 'ALPHA', '').map((p) => p.id)).toEqual(['a@m1'])
  expect(filterAvailable(list, 'code', '').map((p) => p.id)).toEqual(['b@m2'])
  expect(filterAvailable(list, '', 'm2').map((p) => p.id)).toEqual(['b@m2'])
  expect(filterAvailable(list, 'alpha', 'm2')).toEqual([])
  expect(filterAvailable(list, ' ', '')).toHaveLength(2)
})

const opt = (key: string, value: string, sensitive = false) => ({ key, title: key, description: '', type: 'string', required: false, sensitive, value, configured: true })

test('only edited settings are sent, and an empty secret keeps the saved one', () => {
  const options = [opt('host', 'a'), opt('key', '', true), opt('n', '3')]
  expect(changedValues(options, { host: 'b', key: '', n: '3' })).toEqual({ host: 'b' })
  expect(changedValues(options, { key: 'new' })).toEqual({ key: 'new' })
  expect(changedValues(options, {})).toEqual({})
  expect(changedValues(options, { host: '' })).toEqual({ host: '' })
})
