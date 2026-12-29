import type { ReactNode } from 'react'

export function PageHeader({ title, meta, tabs, children }: { title: ReactNode; meta?: ReactNode; tabs?: ReactNode; children?: ReactNode }) {
  return (
    <div className="drag" style={{ display: 'flex', alignItems: 'center', gap: 10, height: 52, padding: '0 20px 0 28px', flexShrink: 0, borderBottom: '1px solid var(--line)' }}>
      <h1 style={{ margin: 0, fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap' }}>{title}</h1>
      {tabs && <div className="no-drag" style={{ display: 'flex', alignSelf: 'stretch', marginLeft: 10, minWidth: 0 }}>{tabs}</div>}
      {meta && <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12.5, color: 'var(--tx3)' }}>{meta}</span>}
      <span style={{ flex: 1 }} />
      {children && <div className="no-drag" style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>{children}</div>}
    </div>
  )
}
