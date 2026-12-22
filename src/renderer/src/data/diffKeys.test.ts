import { expect, test } from 'vitest'
import { editorLine, indexOfKey, lineKey, type KeyedLine } from './diffKeys'

const hunk: KeyedLine[] = [
  { o: '', n: '', sign: '@' },
  { o: 9, n: 9, sign: ' ' },
  { o: 10, n: '', sign: '-' },
  { o: '', n: 10, sign: '+' }
]

test('a line keeps the same key whether the diff shows a few lines or the whole file', () => {
  const full: KeyedLine[] = [{ o: 8, n: 8, sign: ' ' }, ...hunk.slice(1)]
  expect(hunk.slice(1).map(lineKey)).toEqual(['c9', 'd10', 'a10'])
  for (const l of hunk.slice(1)) expect(indexOfKey(full, lineKey(l))).toBeGreaterThan(-1)
})

test('opening a line in the editor uses its line in the current file', () => {
  expect(editorLine(hunk, 1)).toBe(9)
  expect(editorLine(hunk, 3)).toBe(10)
  expect(editorLine(hunk, 2)).toBe(10)
  expect(editorLine([{ o: 4, n: 4, sign: ' ' }, { o: 5, n: '', sign: '-' }], 1)).toBe(4)
  expect(editorLine(hunk, -1)).toBe(1)
  expect(editorLine([{ o: 1, n: '', sign: '-' }], 0)).toBe(1)
})

test('a missing key gives -1 and hunk headers are never matched', () => {
  expect(indexOfKey(hunk, 'a999')).toBe(-1)
  expect(indexOfKey(hunk, 'c0')).toBe(-1)
})
