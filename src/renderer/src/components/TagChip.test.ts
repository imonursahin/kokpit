import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { TagPicker } from './TagChip'

test('the tag picker shows the chosen tags and an add button until a session has three', () => {
  const tags = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: `Tag ${id}`, color: 'blue' }))
  const render = (tagIds: string[]) => renderToStaticMarkup(createElement(TagPicker, { tags, tagIds, onTags: () => {} }))
  const one = render(['b'])
  expect(one).toContain('Tag b')
  expect(one).toContain('title="Add a tag"')
  expect(one).toContain('title="Change or remove this tag"')
  expect(render(['a', 'b', 'c'])).not.toContain('title="Add a tag"')
})

test('picking from a tag swaps it in place, picking the same tag removes it, and the add button appends', async () => {
  const { nextTags } = await import('./TagChip')
  expect(nextTags(['a', 'b'], 'add', 'c')).toEqual(['a', 'b', 'c'])
  expect(nextTags(['a', 'b'], 'a', 'c')).toEqual(['c', 'b'])
  expect(nextTags(['a', 'b'], 'b', 'b')).toEqual(['a'])
})

test('a session row shows its first tag and folds the others into a count', async () => {
  const { TagList, splitTags } = await import('./TagChip')
  expect(splitTags(['a', 'b', 'c'], 1)).toEqual({ shown: ['a'], rest: ['b', 'c'] })
  expect(splitTags(['a'], 1)).toEqual({ shown: ['a'], rest: [] })
  const html = renderToStaticMarkup(createElement(TagList, { tags: [{ name: 'Bug', color: 'red' }, { name: 'Infra', color: 'blue' }, { name: 'Later', color: 'gray' }] }))
  expect(html).toContain('Bug')
  expect(html).not.toContain('>Infra<')
  expect(html).toContain('title="Infra, Later"')
  expect(html).toContain('+2')
})
