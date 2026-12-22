import { useEffect, useState, type CSSProperties } from 'react'
import { Icon } from './primitives'

const BOXED: CSSProperties = {
  height: 28,
  padding: '0 10px',
  border: '1px solid var(--line)',
  borderRadius: 7,
  fontSize: 12.5,
  fontWeight: 500,
  background: 'var(--panel)',
  whiteSpace: 'nowrap'
}

export function CopyLink({ url, boxed }: { url: string; boxed?: boolean }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (state === 'idle') return
    const t = window.setTimeout(() => setState('idle'), 1600)
    return () => window.clearTimeout(t)
  }, [state])
  if (!url) return null
  const color = state === 'copied' ? 'var(--ok)' : state === 'failed' ? 'var(--err)' : boxed ? 'var(--tx)' : 'var(--tx3)'
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        navigator.clipboard.writeText(url).then(
          () => setState('copied'),
          () => setState('failed')
        )
      }}
      onKeyDown={(e) => e.stopPropagation()}
      title={url}
      className="no-drag"
      style={{ display: 'inline-flex', alignItems: 'center', gap: boxed ? 6 : 4, color, ...(boxed ? BOXED : {}) }}
    >
      <Icon name={state === 'copied' ? 'check' : 'link'} size={boxed ? 15 : 14} />
      {state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy' : 'Copy link'}
    </button>
  )
}
