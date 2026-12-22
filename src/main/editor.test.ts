import { describe, expect, it } from 'vitest'
import { editorUrl } from './editor'

const yes = () => true

describe('editorUrl', () => {
  it('builds a VS Code link at the given line', () => {
    expect(editorUrl('/repo', 'src/a.ts', 42, yes)).toBe('vscode://file/repo/src/a.ts:42')
  })

  it('encodes characters that would break the link', () => {
    expect(editorUrl('/my repo', 'src/a#b?.ts', 3, yes)).toBe('vscode://file/my%20repo/src/a%23b%3F.ts:3')
  })

  it('falls back to line 1 for a missing or bad line', () => {
    expect(editorUrl('/repo', 'a.ts', undefined, yes)).toBe('vscode://file/repo/a.ts:1')
    expect(editorUrl('/repo', 'a.ts', 0, yes)).toBe('vscode://file/repo/a.ts:1')
    expect(editorUrl('/repo', 'a.ts', 2.5, yes)).toBe('vscode://file/repo/a.ts:1')
    expect(editorUrl('/repo', 'a.ts', '7', yes)).toBe('vscode://file/repo/a.ts:1')
  })

  it('refuses paths that leave the repository', () => {
    expect(() => editorUrl('/repo', '../etc/passwd', 1, yes)).toThrow('outside the repository')
    expect(() => editorUrl('/repo', '/etc/passwd', 1, yes)).toThrow('outside the repository')
    expect(() => editorUrl('/repo', '.', 1, yes)).toThrow('outside the repository')
    expect(() => editorUrl('/repo', 'x/../../repo2/a.ts', 1, yes)).toThrow('outside the repository')
  })

  it('refuses a relative root or a bad path', () => {
    expect(() => editorUrl('repo', 'a.ts', 1, yes)).toThrow('invalid request')
    expect(() => editorUrl('/repo', '', 1, yes)).toThrow('invalid request')
    expect(() => editorUrl(null, 'a.ts', 1, yes)).toThrow('invalid request')
  })

  it('refuses a file that is gone', () => {
    expect(() => editorUrl('/repo', 'a.ts', 1, () => false)).toThrow('not on disk')
  })
})
