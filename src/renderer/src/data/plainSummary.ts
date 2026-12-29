export function plainSummary(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`+/g, '')
    .replace(/\*\*|__/g, '')
    .replace(/^\s*(?:>\s*|#{1,6}\s+|[-*]\s+)+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function shortActivity(text: string): string {
  if (/^Running\s/.test(text)) return 'Running a command'
  return plainSummary(text)
}
