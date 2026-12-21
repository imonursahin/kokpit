import { expect, test } from 'vitest'
import { boardColumns } from './jiraBoard'

const t = (key: string, status: string, statusCategory: 'new' | 'indeterminate' | 'done') => ({ key, status, statusCategory })

test('columns go from to-do to done, review after in-progress, and keep the order of first appearance within a stage', () => {
  const cols = boardColumns([
    t('A-1', 'Done', 'done'),
    t('A-2', 'Code Review', 'indeterminate'),
    t('A-3', 'In Progress', 'indeterminate'),
    t('A-4', 'To Do', 'new'),
    t('A-5', 'Blocked', 'indeterminate'),
    t('A-6', 'In Progress', 'indeterminate'),
    t('A-7', 'Ready', 'new')
  ])
  expect(cols.map((c) => c.status)).toEqual(['To Do', 'Ready', 'In Progress', 'Blocked', 'Code Review', 'Done'])
  expect(cols.find((c) => c.status === 'In Progress')?.tasks.map((x) => x.key)).toEqual(['A-3', 'A-6'])
  expect(boardColumns([])).toEqual([])
})
