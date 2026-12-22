const MODIFIERS: Record<string, string> = {
  command: 'Command',
  cmd: 'Command',
  commandorcontrol: 'CommandOrControl',
  cmdorctrl: 'CommandOrControl',
  alt: 'Alt',
  option: 'Alt',
  control: 'Control',
  ctrl: 'Control',
  shift: 'Shift'
}

const NAMED_KEYS = ['Space', 'Enter', 'Tab', 'Up', 'Down', 'Left', 'Right', 'Home', 'End', 'PageUp', 'PageDown', 'Escape', 'Backspace', 'Delete']

const SYMBOL: Record<string, string> = { Command: '⌘', CommandOrControl: '⌘', Alt: '⌥', Control: '⌃', Shift: '⇧' }

const ORDER = ['Control', 'Alt', 'Shift', 'Command', 'CommandOrControl']

export const DEFAULT_SHOT_SHORTCUT = 'Alt+Command+K'

export type QuickStatus = { enabled: boolean; shortcut: string; registered: boolean }

function normalKey(raw: string): string | null {
  if (/^[a-z0-9]$/i.test(raw)) return raw.toUpperCase()
  if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(raw)) return raw.toUpperCase()
  return NAMED_KEYS.find((k) => k.toLowerCase() === raw.toLowerCase()) ?? null
}

export function normalizeShortcut(input: string): string | null {
  const parts = input
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length < 2 || parts.length > 3) return null
  const key = normalKey(parts[parts.length - 1] ?? '')
  if (!key) return null
  const mods = new Set<string>()
  for (const p of parts.slice(0, -1)) {
    const m = MODIFIERS[p.toLowerCase()]
    if (!m || mods.has(m)) return null
    mods.add(m)
  }
  if (mods.size === 1 && mods.has('Shift')) return null
  return [...[...mods].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)), key].join('+')
}

export function shortcutFromKey(e: { metaKey: boolean; altKey: boolean; ctrlKey: boolean; shiftKey: boolean; code: string }): string | null {
  const key = /^Key([A-Z])$/.exec(e.code)?.[1] ?? /^Digit([0-9])$/.exec(e.code)?.[1] ?? (/^F([1-9]|1[0-9]|2[0-4])$/.test(e.code) ? e.code : null) ?? NAMED_KEYS.find((k) => k === e.code || `Arrow${k}` === e.code) ?? null
  if (!key) return null
  const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command'].filter((m): m is string => !!m)
  return normalizeShortcut([...mods, key].join('+'))
}

export function shortcutLabel(shortcut: string): string {
  const parts = shortcut.split('+')
  const key = parts.pop() ?? ''
  return `${parts.map((p) => SYMBOL[p] ?? p).join('')}${key === 'Space' ? ' Space' : key}`
}
