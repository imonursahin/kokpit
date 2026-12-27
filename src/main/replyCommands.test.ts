import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { commandName, syncReplyCommands } from './replyCommands'

const home = () => mkdtempSync(join(tmpdir(), 'kokpit-qr-'))
const list = (h: string) => readdirSync(join(h, 'commands')).sort()

test('a quick reply title becomes a command name; one already written like abc-abc stays as it is', () => {
  expect(commandName('abc-abc')).toBe('abc-abc')
  expect(commandName('Devam et')).toBe('devam-et')
  expect(commandName('Işığı aç, özet geç!')).toBe('isigi-ac-ozet-gec')
  expect(commandName('  PR  aç  ')).toBe('pr-ac')
  expect(commandName('🚀')).toBe('')
  expect(commandName('a'.repeat(80))).toHaveLength(50)
})

test('each quick reply becomes a command that sends its message', async () => {
  const h = home()
  await syncReplyCommands(h, [{ title: 'Devam et', message: 'Devam et, bitince özet geç' }, { title: 'abc-abc', message: 'x: "y"' }])
  expect(list(h)).toEqual(['abc-abc.md', 'devam-et.md'])
  const text = readFileSync(join(h, 'commands', 'devam-et.md'), 'utf8')
  expect(text).toContain('description: "Quick reply: Devam et"')
  expect(text).toContain('disable-model-invocation: true')
  expect(text.trim().endsWith('Devam et, bitince özet geç')).toBe(true)
})

test('renaming or deleting a quick reply updates its command, and your own commands and skills are never touched', async () => {
  const h = home()
  mkdirSync(join(h, 'commands'), { recursive: true })
  mkdirSync(join(h, 'skills', 'coding'), { recursive: true })
  writeFileSync(join(h, 'commands', 'task-init.md'), 'mine')
  await syncReplyCommands(h, [
    { title: 'Old name', message: 'a' },
    { title: 'task-init', message: 'clash with my command' },
    { title: 'Coding', message: 'clash with my skill' }
  ])
  expect(list(h)).toEqual(['old-name.md', 'task-init.md'])
  await syncReplyCommands(h, [{ title: 'New name', message: 'a' }])
  expect(list(h)).toEqual(['new-name.md', 'task-init.md'])
  await syncReplyCommands(h, [{ title: 'New name', message: 'edited message' }])
  expect(readFileSync(join(h, 'commands', 'new-name.md'), 'utf8')).toContain('edited message')
  expect(readFileSync(join(h, 'commands', 'task-init.md'), 'utf8')).toBe('mine')
  await syncReplyCommands(h, [])
  expect(list(h)).toEqual(['task-init.md'])
})

test('two titles with the same name keep the first, and quick changes in a row end with the last list', async () => {
  const h = home()
  await syncReplyCommands(h, [{ title: 'Devam et', message: 'first' }, { title: 'devam-et', message: 'second' }])
  expect(readFileSync(join(h, 'commands', 'devam-et.md'), 'utf8')).toContain('first')
  await Promise.all([1, 2, 3].map((n) => syncReplyCommands(h, [{ title: `r${n}`, message: 'm' }])))
  expect(list(h)).toEqual(['r3.md'])
})
