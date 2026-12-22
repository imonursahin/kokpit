import { statSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'

function isFile(abs: string): boolean {
  try {
    return statSync(abs).isFile()
  } catch {
    return false
  }
}

export function editorUrl(root: unknown, path: unknown, line: unknown, exists: (abs: string) => boolean = isFile): string {
  if (typeof root !== 'string' || !isAbsolute(root) || typeof path !== 'string' || !path) throw new Error('invalid request')
  const base = resolve(root)
  const abs = resolve(base, path)
  if (!abs.startsWith(`${base}/`)) throw new Error('That file is outside the repository')
  if (!exists(abs)) throw new Error('That file is not on disk any more')
  const n = typeof line === 'number' && Number.isInteger(line) && line > 0 ? line : 1
  return `vscode://file${abs.split('/').map(encodeURIComponent).join('/')}:${n}`
}
