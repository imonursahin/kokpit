import { expect, test } from 'vitest'
import { entryBody, entryHead } from './libraryBody'

test('an agent head carries tools and model only when chosen', () => {
  expect(entryHead('agents', { name: 'a', desc: 'd' })).toBe('---\nname: a\ndescription: d\n---\n')
  expect(entryHead('agents', { name: 'a', desc: 'd', tools: 'read', model: 'haiku' })).toBe('---\nname: a\ndescription: d\ntools: Read, Grep, Glob\nmodel: haiku\n---\n')
  expect(entryHead('agents', { name: 'a', desc: 'd', tools: 'all', model: 'gpt' })).toBe('---\nname: a\ndescription: d\n---\n')
})

test('skills ignore agent fields and get a title', () => {
  expect(entryBody('skills', { name: 'deploy-preview', desc: 'd', tools: 'read', model: 'opus' })).toBe('---\nname: deploy-preview\ndescription: d\n---\n\n# Deploy preview\n\n')
})

test('commands keep argument placeholders', () => {
  expect(entryBody('commands', { name: 'r', desc: 'd', args: '<a> <b>' })).toBe('---\ndescription: d\nargument-hint: <a> <b>\n---\n\n<a>: $0\n<b>: $1\n')
})
