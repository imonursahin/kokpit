import { useEffect, useRef, type RefObject } from 'react'

export function popoverCounter() {
  let n = 0
  return {
    acquire: () => ++n,
    release: () => (n = Math.max(0, n - 1)),
    get open() {
      return n > 0
    }
  }
}

const counter = popoverCounter()

export function useDismiss(open: boolean, ref: RefObject<HTMLElement | null>, onClose: () => void): void {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open) return
    counter.acquire()
    document.body.dataset['popover'] = '1'
    const down = (e: MouseEvent | TouchEvent) => {
      if (!ref.current?.contains(e.target as Node)) close.current()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      close.current()
    }
    const blur = () => close.current()
    window.addEventListener('mousedown', down, true)
    window.addEventListener('touchstart', down, true)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('mousedown', down, true)
      window.removeEventListener('touchstart', down, true)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', blur)
      counter.release()
      if (!counter.open) delete document.body.dataset['popover']
    }
  }, [open, ref])
}
