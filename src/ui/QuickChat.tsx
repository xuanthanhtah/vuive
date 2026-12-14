import { useEffect, useRef, useState } from 'react'
import { PHRASES } from '../room/phrases.ts'

/** Nút mở bảng câu nói nhanh, nằm ở góc chiếu. */
export function QuickChat({ onSay }: { onSay(index: number): void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={root} className="absolute right-2 bottom-5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="relative min-h-8 cursor-pointer rounded-lg bg-giay px-3 text-sm font-semibold text-muc after:absolute after:-inset-2 hover:bg-white"
      >
        Nói
      </button>
      {open && (
        <div className="absolute right-0 bottom-[calc(100%+6px)] z-20 grid w-72 grid-cols-4 gap-1.5 rounded-2xl bg-giay p-2.5 shadow-[0_4px_16px_rgb(58_15_10/0.4)]">
          {PHRASES.map((phrase, i) => {
            const emoji = phrase.length <= 2
            return (
              <button
                key={phrase}
                type="button"
                onClick={() => {
                  onSay(i)
                  setOpen(false)
                }}
                className={`min-h-11 cursor-pointer rounded-lg bg-chieu px-1 font-semibold text-muc hover:bg-mai ${
                  emoji ? 'text-2xl' : 'col-span-2 text-sm'
                }`}
              >
                {phrase}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
