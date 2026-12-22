import { describe, expect, it } from 'vitest'
import { groupLibrary, matchesQuery } from './libraryList'

const item = (name: string, repo: string | null, desc = '', path = `~/.claude/${name}`) => ({ id: name, name, desc, path, repo })

describe('matchesQuery', () => {
  it('matches name, description, path and repo ignoring case', () => {
    const it = item('deploy', 'web', 'Ship the preview', '~/x/deploy.md')
    expect(matchesQuery(it, 'DEPLOY')).toBe(true)
    expect(matchesQuery(it, 'preview')).toBe(true)
    expect(matchesQuery(it, 'x/dep')).toBe(true)
    expect(matchesQuery(it, 'web')).toBe(true)
    expect(matchesQuery(it, 'nope')).toBe(false)
  })

  it('matches everything on an empty query', () => {
    expect(matchesQuery(item('a', null), '  ')).toBe(true)
  })
})

describe('groupLibrary', () => {
  it('puts personal items first, then repos alphabetically', () => {
    const groups = groupLibrary([item('a', 'zeta'), item('b', null), item('c', 'alpha')], '')
    expect(groups.map((g) => g.label)).toEqual(['Personal', 'alpha', 'zeta'])
  })

  it('filters by query and drops empty groups', () => {
    const groups = groupLibrary([item('deploy', 'web'), item('lint', 'api')], 'deploy')
    expect(groups.map((g) => g.label)).toEqual(['web'])
  })

  it('keeps a skill when only one of its files matches', () => {
    const skill = { ...item('skill', null), absPath: '/s/SKILL.md' }
    const file = { ...item('notes.md', null), parent: '/s/SKILL.md' }
    const groups = groupLibrary([skill, file], 'notes')
    expect(groups[0]?.items.map((i) => i.name)).toEqual(['skill'])
  })

  it('keeps list order inside a group', () => {
    const groups = groupLibrary([item('b', null), item('a', null)], '')
    expect(groups[0]?.items.map((i) => i.name)).toEqual(['b', 'a'])
  })
})
