import { expect, test } from 'vitest'
import { usableCommands } from './SlashCommands'

test('commands that answer "not available here" are left out of the menu', () => {
  const list = [{ name: 'context' }, { name: 'fast' }, { name: 'usage-credits' }, { name: 'model' }, { name: 'ultrareview' }, { name: 'plugin:fast' }]
  expect(usableCommands(list).map((c) => c.name)).toEqual(['context', 'model', 'plugin:fast'])
})
