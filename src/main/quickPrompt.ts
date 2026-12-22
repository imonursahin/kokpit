import { BrowserWindow, globalShortcut, ipcMain, nativeImage, screen } from 'electron'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ImageInput } from '../shared/runner'
import type { QuickStatus } from '../shared/shortcut'

const WIDTH = 680
const MAX_IMAGE_BASE64 = 6_800_000

export function fitImage(png: Buffer, max = MAX_IMAGE_BASE64): ImageInput | null {
  if (!png.length) return null
  const raw = png.toString('base64')
  if (raw.length <= max) return { mediaType: 'image/png', data: raw }
  let img = nativeImage.createFromBuffer(png)
  for (const width of [0, 2400, 1600, 1100]) {
    if (width && img.getSize().width > width) img = img.resize({ width })
    const jpeg = img.toJPEG(80).toString('base64')
    if (jpeg.length <= max) return { mediaType: 'image/jpeg', data: jpeg }
  }
  return null
}

export class QuickPrompt {
  private win: BrowserWindow | null = null
  private shortcuts: string[] = []
  private status: QuickStatus = { enabled: false, shortcut: '', registered: false }
  private capturing = false
  private readonly channels = ['quick:hide', 'quick:resize', 'quick:screenshot', 'quick:openSession', 'quick:status']

  constructor(private readonly opts: { preload: string; load: (win: BrowserWindow) => void; openSession: (id: string) => void }) {
    ipcMain.handle('quick:hide', () => this.hide())
    ipcMain.handle('quick:resize', (_e, height: unknown) => this.resize(height))
    ipcMain.handle('quick:screenshot', () => this.screenshot())
    ipcMain.handle('quick:openSession', (_e, id: unknown) => {
      if (typeof id !== 'string' || !id || id.length > 200) throw new Error('invalid session')
      this.hide()
      this.opts.openSession(id)
    })
    ipcMain.handle('quick:status', () => this.status)
  }

  apply(enabled: boolean, shortcut: string): QuickStatus {
    for (const s of this.shortcuts) globalShortcut.unregister(s)
    this.shortcuts = []
    const register = (accelerator: string, run: () => void): boolean => {
      if (!enabled || !accelerator) return false
      let ok = false
      try {
        ok = globalShortcut.register(accelerator, run)
      } catch {
        ok = false
      }
      if (ok) this.shortcuts.push(accelerator)
      return ok
    }
    const registered = register(shortcut, () => void this.shootThenShow())
    this.status = { enabled, shortcut, registered }
    return this.status
  }

  private show(image: ImageInput): void {
    const win = this.ensure()
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
    win.setPosition(Math.round(area.x + (area.width - WIDTH) / 2), Math.round(area.y + area.height * 0.16))
    win.show()
    win.focus()
    const send = () => win.webContents.send('quick:open', { image })
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send)
    else send()
  }

  private async shootThenShow(): Promise<void> {
    if (this.capturing) return
    this.hide()
    const image = await this.capture().catch(() => null)
    if (image) this.show(image)
  }

  private hide(): void {
    if (this.win && !this.win.isDestroyed()) this.win.hide()
  }

  private resize(height: unknown): void {
    if (!this.win || this.win.isDestroyed() || typeof height !== 'number' || !Number.isFinite(height)) return
    this.win.setSize(WIDTH, Math.round(Math.min(Math.max(height, 80), 640)))
  }

  private async screenshot(): Promise<ImageInput | null> {
    const win = this.win
    if (!win || win.isDestroyed() || this.capturing) return null
    win.hide()
    try {
      return await this.capture()
    } finally {
      win.show()
      win.focus()
    }
  }

  private async capture(): Promise<ImageInput | null> {
    if (this.capturing) return null
    this.capturing = true
    const file = join(tmpdir(), `kokpit-shot-${randomUUID()}.png`)
    try {
      await new Promise<void>((resolve) => execFile('/usr/sbin/screencapture', ['-i', '-x', '-t', 'png', file], () => resolve()))
      const png = await readFile(file).catch(() => Buffer.alloc(0))
      const image = fitImage(png)
      if (png.length && !image) throw new Error('The screenshot is too large to attach')
      return image
    } finally {
      await rm(file, { force: true })
      this.capturing = false
    }
  }

  private ensure(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win
    const win = new BrowserWindow({
      width: WIDTH,
      height: 160,
      show: false,
      type: 'panel',
      frame: false,
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      transparent: true,
      roundedCorners: true,
      hasShadow: true,
      webPreferences: { preload: this.opts.preload, contextIsolation: true, sandbox: true, nodeIntegration: false }
    })
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    win.on('blur', () => {
      if (!this.capturing) win.hide()
    })
    this.opts.load(win)
    this.win = win
    return win
  }

  dispose(): void {
    for (const s of this.shortcuts) globalShortcut.unregister(s)
    this.shortcuts = []
    for (const ch of this.channels) ipcMain.removeHandler(ch)
    this.win?.destroy()
    this.win = null
  }
}
