import { expect, test } from 'vitest'
import { normalizeShortcut, shortcutFromKey, shortcutLabel } from './shortcut'

const key = (code: string, mods: Partial<Record<'metaKey' | 'altKey' | 'ctrlKey' | 'shiftKey', boolean>> = {}) => ({ metaKey: false, altKey: false, ctrlKey: false, shiftKey: false, code, ...mods })

test('a pressed key combination becomes a shortcut, by key position not by the typed character', () => {
  expect(shortcutFromKey(key('KeyK', { metaKey: true, altKey: true }))).toBe('Alt+Command+K')
  expect(shortcutFromKey(key('Space', { altKey: true }))).toBe('Alt+Space')
  expect(shortcutFromKey(key('Digit1', { ctrlKey: true }))).toBe('Control+1')
  expect(shortcutFromKey(key('ArrowUp', { metaKey: true }))).toBe('Command+Up')
  expect(shortcutFromKey(key('KeyK'))).toBeNull()
  expect(shortcutFromKey(key('KeyK', { metaKey: true, altKey: true, shiftKey: true }))).toBeNull()
  expect(shortcutFromKey(key('AltLeft', { altKey: true }))).toBeNull()
})

test('a shortcut needs a modifier and one key, written in a fixed order', () => {
  expect(normalizeShortcut('cmd+alt+k')).toBe('Alt+Command+K')
  expect(normalizeShortcut('Option + Space')).toBe('Alt+Space')
  expect(normalizeShortcut('ctrl+shift+f12')).toBe('Control+Shift+F12')
})

test('shortcuts that cannot be registered are refused', () => {
  expect(normalizeShortcut('Space+K')).toBeNull()
  expect(normalizeShortcut('K')).toBeNull()
  expect(normalizeShortcut('Shift+K')).toBeNull()
  expect(normalizeShortcut('Command+Command+K')).toBeNull()
  expect(normalizeShortcut('Command+KK')).toBeNull()
  expect(normalizeShortcut('Alt+Shift+Command+K')).toBeNull()
  expect(normalizeShortcut('')).toBeNull()
})

test('the label uses the macOS symbols', () => {
  expect(shortcutLabel('Alt+Command+K')).toBe('⌥⌘K')
  expect(shortcutLabel('Alt+Space')).toBe('⌥ Space')
})
