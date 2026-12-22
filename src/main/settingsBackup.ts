import { existsSync, statSync } from 'node:fs'
import { DEFAULT_SETTINGS, type KokpitSettings } from '../shared/settings'
import { sanitizeSettings } from './settings'

export const MAX_IMPORT_BYTES = 1_000_000

const LOCAL_ONLY = new Set<keyof KokpitSettings>(['sessionTagOf'])

export type BackupUi = { theme?: unknown; quickReplies?: unknown }

export function buildExport(settings: KokpitSettings, ui: unknown, now = new Date()): string {
  const exported = Object.fromEntries(Object.entries(settings).filter(([k]) => !LOCAL_ONLY.has(k as keyof KokpitSettings)))
  const u = typeof ui === 'object' && ui !== null ? (ui as Record<string, unknown>) : {}
  return `${JSON.stringify({ app: 'kokpit', kind: 'settings', version: 1, exportedAt: now.toISOString(), settings: exported, ui: { theme: u['theme'], quickReplies: u['quickReplies'] } }, null, 2)}\n`
}

const folderExists = (p: unknown) => typeof p === 'string' && (!p.trim() || (existsSync(p) && statSync(p).isDirectory()))

export function parseImport(raw: string, current: KokpitSettings): { settings: KokpitSettings; ui: BackupUi; skipped: string[] } {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    throw new Error('This file is not valid JSON')
  }
  const o = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {}
  if (o['app'] !== 'kokpit' || o['kind'] !== 'settings' || typeof o['settings'] !== 'object' || o['settings'] === null) throw new Error('This is not a Kokpit settings file')
  const incoming = o['settings'] as Record<string, unknown>
  const known = Object.keys(DEFAULT_SETTINGS).filter((k) => k in incoming && !LOCAL_ONLY.has(k as keyof KokpitSettings)) as (keyof KokpitSettings)[]
  const groups = known.map((k) => [k])
  const accepted: Record<string, unknown> = {}
  const skipped: string[] = []
  for (const group of groups) {
    const patch = Object.fromEntries(group.map((k) => [k, incoming[k]]))
    try {
      if (group.includes('assistantHome') && !folderExists(incoming['assistantHome'])) throw new Error('missing folder')
      const clean = sanitizeSettings(patch, current, true)
      if (group.some((k) => JSON.stringify(clean[k]) !== JSON.stringify(incoming[k]))) throw new Error('changed on the way in')
      Object.assign(accepted, patch)
    } catch {
      skipped.push(...group)
    }
  }
  const ui = typeof o['ui'] === 'object' && o['ui'] !== null ? (o['ui'] as BackupUi) : {}
  return { settings: sanitizeSettings(accepted, current, true), ui: { theme: ui.theme, quickReplies: ui.quickReplies }, skipped }
}
