export type DeleteResult = { deleted: string[]; failed: { id: string; message: string }[] }

const clean = (m: string) => m.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export async function deleteMany(ids: string[], del: (id: string) => Promise<void>, onProgress?: (done: number) => void): Promise<DeleteResult> {
  const result: DeleteResult = { deleted: [], failed: [] }
  for (const id of ids) {
    try {
      await del(id)
      result.deleted.push(id)
    } catch (err) {
      result.failed.push({ id, message: clean(err instanceof Error ? err.message : String(err)) })
    }
    onProgress?.(result.deleted.length + result.failed.length)
  }
  return result
}

export const canDelete = (status: string) => status !== 'running' && status !== 'waiting'

export function rangeBetween(order: string[], a: string, b: string): string[] {
  const i = order.indexOf(a)
  const j = order.indexOf(b)
  if (i < 0 || j < 0) return [b]
  return order.slice(Math.min(i, j), Math.max(i, j) + 1)
}
