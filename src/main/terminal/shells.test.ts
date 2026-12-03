import { expect, test } from 'vitest'
import { SessionShells } from './shells'

test('a session keeps one shell in the background and reattaches to it with its output', () => {
  const started: { command: string[]; cwd: string }[] = []
  const killed: string[] = []
  const shells = new SessionShells(
    (command, _c, _r, opts) => {
      started.push({ command, cwd: opts.cwd })
      return `t${started.length}`
    },
    (id) => killed.push(id),
    '/bin/zsh'
  )
  expect(shells.open('s1', process.cwd(), 80, 24)).toBe('t1')
  expect(started).toEqual([{ command: ['/bin/zsh', '-l'], cwd: process.cwd() }])
  shells.onTerminal({ type: 'data', id: 't1', data: '$ npm test\r\n' })
  shells.onTerminal({ type: 'data', id: 'other', data: 'not mine' })
  shells.onTerminal({ type: 'data', id: 't1', data: 'passed\r\n' })
  expect(shells.open('s1', process.cwd(), 80, 24)).toEqual({ id: 't1', backlog: '$ npm test\r\npassed\r\n' })
  expect(started).toHaveLength(1)

  shells.close('s1')
  expect(killed).toEqual(['t1'])
  shells.onTerminal({ type: 'exit', id: 't1', code: 0 })
  expect(shells.open('s1', process.cwd(), 80, 24)).toBe('t2')

  shells.onTerminal({ type: 'data', id: 't2', data: 'x'.repeat(300 * 1024) })
  const again = shells.open('s1', process.cwd(), 80, 24)
  expect(typeof again !== 'string' && again.backlog.length).toBe(256 * 1024)
  expect(() => shells.open('s2', '/no/such/folder', 80, 24)).toThrow('Folder not found')
})
