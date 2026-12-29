import { Fragment, type CSSProperties, type ReactNode } from 'react'

export type TabItem<T extends string> = { id: T; label: ReactNode; count?: number | null; alert?: boolean; gapBefore?: boolean; title?: string }

function TabList<T extends string>({ items, value, onChange, label, style, kind }: { items: TabItem<T>[]; value: T; onChange: (id: T) => void; label?: string; style?: CSSProperties; kind: 'tabs' | 'seg' }) {
  return (
    <div role="tablist" aria-label={label} className={`no-drag ${kind}`} style={style}>
      {items.map((t) => (
        <Fragment key={t.id}>
          {t.gapBefore && <span aria-hidden className={`${kind}-div`} />}
          <button role="tab" aria-selected={t.id === value} title={t.title} onClick={() => onChange(t.id)} className={`${kind}-btn`}>
            {t.label}
            {t.count != null && <span className={t.alert ? 'seg-n alert' : 'seg-n'}>{t.count}</span>}
          </button>
        </Fragment>
      ))}
    </div>
  )
}

export function Tabs<T extends string>(props: { items: TabItem<T>[]; value: T; onChange: (id: T) => void; label?: string; style?: CSSProperties }) {
  return <TabList {...props} kind="tabs" />
}

export function Segmented<T extends string>(props: { items: { id: T; label: string }[]; value: T; onChange: (id: T) => void; label?: string }) {
  return <TabList {...props} kind="seg" />
}
