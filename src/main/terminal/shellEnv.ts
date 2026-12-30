import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

export const MACOS_DEFAULT_PROMPT = '%n@%m %1~ %# '
export const COLOR_PROMPT = '%F{green}%n@%m%f %F{blue}%1~%f %# '

const source = (file: string) => `[[ -f "$KOKPIT_USER_ZDOTDIR/${file}" ]] && source "$KOKPIT_USER_ZDOTDIR/${file}"\n`

const FILES: Record<string, string> = {
  '.zshenv': source('.zshenv'),
  '.zprofile': source('.zprofile'),
  '.zshrc': `${source('.zshrc')}[[ "$PROMPT" == '${MACOS_DEFAULT_PROMPT}' ]] && PROMPT='${COLOR_PROMPT}'\nZDOTDIR="$KOKPIT_USER_ZDOTDIR"\n`
}

export function shellEnv(shell: string, dir: string, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base, CLICOLOR: '1' }
  if (basename(shell) !== 'zsh') return env
  try {
    mkdirSync(dir, { recursive: true })
    for (const [name, body] of Object.entries(FILES)) writeFileSync(join(dir, name), body)
  } catch {
    return env
  }
  return { ...env, KOKPIT_USER_ZDOTDIR: base['ZDOTDIR'] || base['HOME'] || homedir(), ZDOTDIR: dir }
}
