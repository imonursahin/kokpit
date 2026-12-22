import { expect, test } from 'vitest'
import { DEFAULT_REPLIES, MAX_REPLIES, MAX_TITLE, cleanReplies, parseReplies } from './quickReplies'

test('a reply needs a message, a missing title comes from the message, and titles are unique', () => {
  expect(cleanReplies([{ title: ' Go ', message: ' ilerle ' }, { title: 'Go', message: 'again' }, { title: 'x', message: '  ' }])).toEqual([{ title: 'Go', message: 'ilerle' }])
  expect(cleanReplies([{ title: '', message: 'komutu ver\nsecond line' }])).toEqual([{ title: 'komutu ver', message: 'komutu ver\nsecond line' }])
})

test('titles are cut short and the list is capped', () => {
  expect(cleanReplies([{ title: 'x'.repeat(80), message: 'm' }])[0]?.title).toHaveLength(MAX_TITLE)
  expect(cleanReplies(Array.from({ length: 20 }, (_, i) => ({ title: `t${i}`, message: `m${i}` })))).toHaveLength(MAX_REPLIES)
})

test('saved replies load, the old plain list is carried over, and nothing saved gives the defaults', () => {
  expect(parseReplies('[{"title":"A","message":"say a"}]')).toEqual([{ title: 'A', message: 'say a' }])
  expect(parseReplies(null, '["ilerle","yap"]')).toEqual([{ title: 'ilerle', message: 'ilerle' }, { title: 'yap', message: 'yap' }])
  expect(parseReplies(null, null)).toEqual(DEFAULT_REPLIES)
  expect(parseReplies('[]')).toEqual([])
  expect(parseReplies('{oops', null)).toEqual(DEFAULT_REPLIES)
})
