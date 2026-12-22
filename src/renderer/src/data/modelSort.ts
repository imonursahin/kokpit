const FAMILIES = ['fable', 'opus', 'sonnet', 'haiku']

export function modelFamily(label: string): string {
  const name = /^([a-z]+)\s+\d/i.exec(label.trim())?.[1]?.toLowerCase() ?? ''
  return FAMILIES.includes(name) ? name : ''
}

function version(label: string): number[] {
  return (/(\d+(?:\.\d+)*)/.exec(label)?.[1] ?? '0').split('.').map(Number)
}

function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (b[i] ?? 0) - (a[i] ?? 0)
    if (d) return d
  }
  return 0
}

export function sortModels<T extends { label: string }>(list: T[]): T[] {
  return list
    .map((m, i) => ({ m, i, family: modelFamily(m.label) }))
    .sort((a, b) => {
      if (!a.family || !b.family) return a.family === b.family ? a.i - b.i : a.family ? 1 : -1
      return FAMILIES.indexOf(a.family) - FAMILIES.indexOf(b.family) || compareVersions(version(a.m.label), version(b.m.label)) || a.i - b.i
    })
    .map((x) => x.m)
}
