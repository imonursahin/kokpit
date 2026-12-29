import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildDemoHome } from './demo-home.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const electron = createRequire(import.meta.url)('electron')
const home = realpathSync(mkdtempSync(join(tmpdir(), 'kokpit-demo-')))
const userData = join(home, 'user-data')
const nowMs = Date.now()
const info = buildDemoHome(home, nowMs, process.pid)

mkdirSync(userData, { recursive: true })
writeFileSync(join(userData, 'settings.json'), `${JSON.stringify({ notifyEnabled: false, doneSound: false, menuBar: false, quickPrompt: true }, null, 2)}\n`)

const env = { ...process.env, LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8', HOME: home, KOKPIT_DEMO_INFO: JSON.stringify(info), KOKPIT_DEMO_NOW: String(nowMs) }
for (const k of Object.keys(env)) if (k.startsWith('CLAUDE_CODE') || k === 'CLAUDECODE') delete env[k]

const child = spawn(electron, [join(here, 'capture.mjs'), `--user-data-dir=${userData}`, '--lang=en-US'], { env, stdio: 'inherit' })
child.on('exit', (code) => {
  rmSync(home, { recursive: true, force: true })
  process.exit(code ?? 1)
})
