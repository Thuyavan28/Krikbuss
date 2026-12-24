import { useRef, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
// Retain a short, normal document for small feeds. Bound mounted history on long ones.
export function WindowRows<T>({
  items,
  render,
  keyFor,
  chat = false,
}: {
  items: T[]
  render: (x: T, n: number) => ReactNode
  keyFor: (x: T) => string | number
  chat?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const list = useVirtualizer({
    count: items.length,
    getScrollElement: () => ref.current,
    getItemKey: (index) => keyFor(items[index]),
    estimateSize: () => (chat ? 83 : 130),
    overscan: 4,
  })
  if (items.length < 24) return <>{items.map(render)}</>
  return (
    <div
      className={chat ? 'virtual chatWindow' : 'virtual'}
      ref={ref}
      tabIndex={0}
      aria-label={chat ? 'Messages' : 'Delivery history'}
    >
      <div style={{ height: list.getTotalSize(), position: 'relative' }}>
        {list.getVirtualItems().map((item) => (
          <div
            key={String(item.key)}
            ref={list.measureElement}
            data-index={item.index}
            style={{
              position: 'absolute',
              width: '100%',
              top: 0,
              transform: 'translateY(' + item.start + 'px)',
            }}
          >
            {render(items[item.index], item.index)}
          </div>
        ))}
      </div>
    </div>
  )
}
