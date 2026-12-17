export function movePin(order: string[], from: string, to: string): string[] {
  if (!order.includes(from)) return order
  return order.map((id) => (id === from ? to : id))
}

export function moveTags(tagOf: Record<string, string[]> | undefined, from: string, to: string): Record<string, string[]> | null {
  const tags = tagOf?.[from]
  if (!tagOf || !tags?.length) return null
  const { [from]: _gone, ...rest } = tagOf
  return { ...rest, [to]: tags }
}
