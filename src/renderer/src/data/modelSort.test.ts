import { expect, test } from 'vitest'
import { modelFamily, sortModels } from './modelSort'

const labels = (xs: string[]) => sortModels(xs.map((label) => ({ label }))).map((x) => x.label)

test('models are grouped by family, newest version first', () => {
  expect(labels(['Opus 5.6', 'Fable 5.2', 'Sonnet 5.6', 'Haiku 5.5', 'Opus 5.5', 'Sonnet 5.5', 'Fable 5.1', 'Haiku 4.5', 'Sonnet 5', 'Opus 5', 'Fable 5', 'Opus 4.8', 'Opus 4.7', 'Opus 4.6'])).toEqual([
    'Fable 5.2',
    'Fable 5.1',
    'Fable 5',
    'Opus 5.6',
    'Opus 5.5',
    'Opus 5',
    'Opus 4.8',
    'Opus 4.7',
    'Opus 4.6',
    'Sonnet 5.6',
    'Sonnet 5.5',
    'Sonnet 5',
    'Haiku 5.5',
    'Haiku 4.5'
  ])
})

test('labels that are not a known family stay first in their own order', () => {
  expect(labels(['Opus 5.5', 'Default (recommended)', 'Sonnet 5.6', 'custom-model'])).toEqual(['Default (recommended)', 'custom-model', 'Opus 5.5', 'Sonnet 5.6'])
  expect(modelFamily('Opus 5.6 (1M)')).toBe('opus')
  expect(modelFamily('claude-opus-5-5')).toBe('')
})
