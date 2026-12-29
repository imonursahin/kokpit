import { app, BrowserWindow, ipcMain } from 'electron'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { demoData } from './demo-data.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = process.env.KOKPIT_SHOTS_OUT ?? join(root, 'docs', 'screenshots')
const info = JSON.parse(process.env.KOKPIT_DEMO_INFO ?? '{}')
const nowMs = Number(process.env.KOKPIT_DEMO_NOW ?? Date.now())
const only = new Set((process.env.KOKPIT_SHOTS_ONLY ?? '').split(',').filter(Boolean))
const preload = join(root, 'out', 'preload', 'index.cjs')
const page = join(root, 'out', 'renderer', 'index.html')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

void (async () => {
  const step = (m) => process.stdout.write(`step ${m}\n`)
  app.getAppPath = () => root
  step('import main')
  await import(pathToFileURL(join(root, 'out', 'main', 'index.js')).href)
  step('wait ready')
  await app.whenReady()
  step('ready')

  async function until(get, ms = 20_000) {
    const end = Date.now() + ms
    for (;;) {
      const v = await get()
      if (v) return v
      if (Date.now() > end) throw new Error('timed out waiting for the app')
      await wait(200)
    }
  }

  const win = await until(() => BrowserWindow.getAllWindows()[0])
  step('window')
  const handlers = demoData(nowMs, info)
  const override = (channel, fn) => {
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, (_e, ...args) => fn(...args))
  }
  for (const [channel, fn] of Object.entries(handlers)) override(channel, fn)
  override('quick:status', () => ({ enabled: true, shortcut: 'Alt+Command+K', registered: true }))

  await until(() => win.isVisible())
  step('visible')
  win.unmaximize()
  await wait(300)
  win.setContentSize(1440, 806)
  win.center()

  const js = (code, target = win) => target.webContents.executeJavaScript(code)
  const reload = async (target = win) => {
    const done = new Promise((r) => target.webContents.once('did-finish-load', r))
    target.webContents.reload()
    await done
    await wait(2500)
  }
  mkdirSync(outDir, { recursive: true })
  const shot = async (name, target = win) => {
    if (only.size && !only.has(name)) return
    await wait(700)
    const img = await target.webContents.capturePage()
    writeFileSync(join(outDir, `${name}.png`), img.toPNG())
    process.stdout.write(`saved ${name}.png\n`)
  }
  const key = (k, opts = {}) => js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, code: ${JSON.stringify(opts.code ?? '')}, metaKey: ${!!opts.meta}, shiftKey: ${!!opts.shift}, bubbles: true }))`)
  const escape = () => js(`document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) || window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  const click = async (text, scope = 'body', exact = true) => {
    const ok = await js(`(() => {
      const want = ${JSON.stringify(text)}
      const nodes = [...document.querySelectorAll(${JSON.stringify(scope)} + ' *')].filter((e) => e.children.length === 0 || e.tagName === 'BUTTON')
      const hit = nodes.find((e) => (${exact} ? e.textContent.trim() === want : e.textContent.includes(want)) && e.offsetParent !== null)
      const target = hit?.closest('button, [role=button], [role=tab], [role=option], a') ?? hit
      target?.click()
      return !!target
    })()`)
    if (!ok) process.stdout.write(`could not click "${text}"\n`)
    await wait(900)
  }
  const clickSelector = async (selector) => {
    await js(`document.querySelector(${JSON.stringify(selector)})?.click()`)
    await wait(900)
  }
  const type = async (selector, text, target = win) => {
    await js(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      if (!el) return
      el.focus()
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(text)})
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })()`, target)
    await wait(600)
  }
  const settings = async (section) => {
    if (!(await js(`document.body.innerText.includes('How Kokpit looks') || !!document.querySelector('main h1')?.textContent?.startsWith('Settings')`))) await clickSelector('aside button[aria-label^="Settings"]')
    const ok = await js(`(() => {
      const b = [...document.querySelectorAll('nav[aria-label="Settings sections"] button')].find((e) => e.textContent.trim().endsWith(${JSON.stringify(section)}))
      b?.click()
      return !!b
    })()`)
    if (!ok) process.stdout.write(`could not click "${section}"\n`)
    await wait(900)
  }

  await js(`localStorage.setItem('kokpit.theme', 'light'); localStorage.setItem('kokpit.pinned', JSON.stringify([${JSON.stringify(info.sessions.retry)}]))`)
  await reload()

  await clickSelector('.rail-btn[aria-label="Overview"]')
  await shot('overview')

  await clickSelector('.rail-btn[aria-label="Sessions"]')
  await shot('sessions')

  await click('Refactor useInvoiceFilters hook', 'main')
  await wait(1500)
  await shot('session')

  await clickSelector('button[aria-label="Show diff"]')
  await wait(800)
  await click('useInvoiceFilters.ts')
  await wait(800)
  await shot('diff')
  await click('Full file', 'body', false)
  await wait(1200)
  await shot('diff-full')
  await escape()

  await key('n', { meta: true })
  await type('textarea', 'Add a CSV export to the invoices page, same filters as the table')
  await shot('new-session')
  await escape()

  await key('k', { meta: true })
  await wait(600)
  await type('input', 'invoice')
  await wait(800)
  await shot('search')
  await escape()

  await key('2', { meta: true })
  await shot('jira')

  await key('3', { meta: true })
  await wait(1200)
  await shot('pull-requests')

  await key('c', { meta: true, shift: true })
  await wait(1000)
  await shot('calendar')
  await click('Week', 'main')
  await shot('calendar-week')
  await click('Day', 'main')

  await clickSelector('.rail-btn[aria-label="Schedules"]')
  await wait(800)
  await shot('schedules')
  await click('Review requests', 'main')
  await wait(800)
  await shot('schedule-edit')
  await clickSelector('aside button[aria-label="Close"]')

  await key('4', { meta: true })
  await shot('claude-md')
  await key('m', { meta: true, shift: true })
  await shot('memory')
  await key('5', { meta: true })
  await shot('skills')
  await key('6', { meta: true })
  await shot('agents')
  await key('7', { meta: true })
  await shot('commands')
  await key('8', { meta: true })
  await shot('hooks')
  await key('9', { meta: true })
  await wait(1000)
  await shot('mcp')
  await key('p', { meta: true, shift: true })
  await wait(1000)
  await shot('plugins')
  await click('Discover', 'main')
  await wait(800)
  await shot('plugins-discover')

  for (const [section, name] of [
    ['General', 'settings-general'],
    ['Connections', 'connections'],
    ['Quick replies', 'settings-quick-replies'],
    ['Quick prompt', 'settings-quick-prompt'],
    ['Claude', 'settings-claude'],
    ['Notifications', 'settings-notifications'],
    ['Phone access', 'settings-phone'],
    ['Sessions', 'settings-sessions'],
    ['Doctor', 'settings-doctor'],
    ['About', 'settings-about']
  ]) {
    await settings(section)
    await shot(name)
  }

  await js(`localStorage.setItem('kokpit.theme', 'dark')`)
  await reload()
  await clickSelector('.rail-btn[aria-label="Overview"]')
  await shot('overview-dark')
  await js(`localStorage.setItem('kokpit.theme', 'light')`)

  override('remote:list', () => [{ sessionId: info.sessions.refactor, url: 'https://claude.ai/code/session_demo', startedAt: new Date(nowMs - 5 * 60_000).toISOString() }])
  await reload()
  await clickSelector('.rail-btn[aria-label="Sessions"]')
  await click('Refactor useInvoiceFilters hook', 'main')
  await wait(1500)
  await shot('phone')

  const side = (width, height, hash) => {
    const w = new BrowserWindow({ width, height, show: true, frame: false, backgroundColor: '#ececec', webPreferences: { preload, contextIsolation: true, sandbox: true } })
    return w.loadFile(page, { hash }).then(() => w)
  }

  const tray = await side(380, 840, 'tray')
  await wait(2500)
  await shot('menu-bar', tray)
  tray.destroy()

  const quick = await side(760, 600, 'quick')
  await js(`document.body.style.padding = '40px'; document.body.style.background = '#d9dbe0'`, quick)
  await wait(1500)
  const image = { mediaType: 'image/png', data: readFileSync(join(outDir, 'pull-requests.png')).toString('base64') }
  quick.webContents.send('quick:open', { image })
  await wait(800)
  await type('textarea', 'CI fails on #1192 — find out why and fix it', quick)
  await js(`[...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-expanded') !== null)?.click()`, quick)
  await wait(500)
  await js(`[...document.querySelectorAll('[role=tab]')].find((b) => b.textContent.includes('Existing'))?.click()`, quick)
  await wait(800)
  await shot('quick-prompt', quick)
  quick.destroy()

  app.exit(0)
})().catch((e) => {
  process.stdout.write(`error ${e?.stack ?? e}\n`)
  app.exit(1)
})
