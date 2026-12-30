import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { COLOR_PROMPT, shellEnv } from './shellEnv'

const zsh = '/bin/zsh'
const promptIn = (env: NodeJS.ProcessEnv) => execFileSync(zsh, ['-lic', 'print -r -- "$PROMPT|$ZDOTDIR|$CLICOLOR"'], { env, encoding: 'utf8', cwd: tmpdir() }).trim().split('\n').at(-1)

test('a zsh with the macOS default prompt gets a coloured one and keeps its own config', () => {
  const home = mkdtempSync(join(tmpdir(), 'kokpit-home-'))
  writeFileSync(join(home, '.zshrc'), 'export FROM_USER_RC=1\n')
  const env = shellEnv(zsh, join(home, 'shim'), { PATH: process.env['PATH'], HOME: home })
  expect(env['CLICOLOR']).toBe('1')
  expect(execFileSync(zsh, ['-lic', 'print -r -- "$FROM_USER_RC"'], { env, encoding: 'utf8', cwd: tmpdir() }).trim().split('\n').at(-1)).toBe('1')
  expect(promptIn(env)).toBe(`${COLOR_PROMPT}|${home}|1`)
})

test('a prompt the user set is left alone, and other shells only get colours on', () => {
  const home = mkdtempSync(join(tmpdir(), 'kokpit-home-'))
  writeFileSync(join(home, '.zshrc'), "PROMPT='mine> '\n")
  const env = shellEnv(zsh, join(home, 'shim'), { PATH: process.env['PATH'], HOME: home })
  expect(promptIn(env)).toBe(`mine> |${home}|1`)
  expect(shellEnv('/bin/bash', join(home, 'unused'), { HOME: home })).toEqual({ HOME: home, CLICOLOR: '1' })
})
