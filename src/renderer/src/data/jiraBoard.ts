type Category = 'new' | 'indeterminate' | 'done'

export type BoardColumn<T> = { status: string; category: Category; tasks: T[] }

const RANK: Record<Category, number> = { new: 0, indeterminate: 1, done: 2 }

const weight = (c: { status: string; category: Category }) => RANK[c.category] * 2 + (c.category === 'indeterminate' && /review/i.test(c.status) ? 1 : 0)

export function boardColumns<T extends { status: string; statusCategory: Category }>(tasks: T[]): BoardColumn<T>[] {
  const byStatus = new Map<string, BoardColumn<T>>()
  for (const t of tasks) {
    const col = byStatus.get(t.status)
    if (col) col.tasks.push(t)
    else byStatus.set(t.status, { status: t.status, category: t.statusCategory, tasks: [t] })
  }
  return [...byStatus.values()].sort((a, b) => weight(a) - weight(b))
}
