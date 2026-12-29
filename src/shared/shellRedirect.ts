export function redirectTarget(command: string): string {
  const m = /(?:^|\s)(?:&>>?|1?>>?)\s*([^\s;&|<>()]+)/.exec(command)
  return m?.[1] ?? ''
}

export function commandDir(command: string): string {
  return /^\s*cd\s+([^\s;&|]+)\s*&&/.exec(command)?.[1] ?? ''
}

export function scriptOf(command: string): string {
  const rest = command.replace(/^\s*cd\s+[^\s;&|]+\s*&&\s*/, '').trim()
  const m = /^(?:(?:ba|z)?sh\s+)?((?:\/|\.\/|~\/)?[^\s;&|<>()$'"`]+\.(?:sh|bash|zsh))(?:\s|$)/.exec(rest)
  return m?.[1] ?? ''
}

export function scriptTargets(script: string): string[] {
  const out: string[] = []
  for (const m of script.matchAll(/(?:^|\s)(?:&>>?|1?>>?)\s*([^\s;&|<>()]+)/g)) {
    const target = m[1] ?? ''
    if (!target || target.startsWith('/dev/') || /[$'"`]/.test(target) || out.includes(target)) continue
    out.push(target)
  }
  return out
}
