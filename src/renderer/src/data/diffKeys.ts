export type KeyedLine = { o: number | ''; n: number | ''; sign: '+' | '-' | ' ' | '@' }

export function lineKey(l: KeyedLine): string {
  return `${l.sign === '+' ? 'a' : l.sign === '-' ? 'd' : 'c'}${l.n || l.o}`
}

export function editorLine(lines: KeyedLine[], index: number): number {
  if (index < 0 || index >= lines.length) return 1
  const hasLine = (l: KeyedLine) => l.sign !== '@' && !!l.n
  const hit = lines.slice(index).find(hasLine) ?? lines.slice(0, index).reverse().find(hasLine)
  return hit ? Number(hit.n) : 1
}

export function indexOfKey(lines: KeyedLine[], key: string): number {
  return lines.findIndex((l) => l.sign !== '@' && lineKey(l) === key)
}
