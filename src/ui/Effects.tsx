import { evaluateHand } from '@game/hand.ts'
import type { TableView } from '@table/protocol.ts'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { handText } from './text.ts'

const SHOW_MS = 2600
const COLORS = ['#f5b82e', '#fbf1dc', '#c8322a', '#2f6b34', '#ffd86b']

/** Số cố định theo thứ tự mảnh, để vẽ lại không làm mảnh giấy nhảy chỗ. */
function spread(i: number, salt: number): number {
  const value = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453
  return value - Math.floor(value)
}

/** Những tay bài đặc biệt vừa thắng trong trạng thái này. */
export function specialWins(view: TableView): { id: string; text: string }[] {
  const hands = view.players
    .filter((p) => p.result?.outcome === 'thang')
    .map((p) => ({ id: p.playerId, cards: p.cards }))
  if (view.players.some((p) => p.result?.outcome === 'thua')) {
    hands.push({ id: view.dealer.playerId, cards: view.dealer.cards })
  }
  return hands.flatMap(({ id, cards }) => {
    const open = cards.filter((c) => c !== null)
    if (open.length < cards.length) return []
    const { kind } = evaluateHand(open, view.rules)
    if (kind === 'thuong' || kind === 'quac') return []
    return [{ id, text: handText(cards, view.rules)! }]
  })
}

interface CelebrationProps {
  view: TableView | null
  nameOf(id: string): string
  effects: boolean
}

/** Pháo giấy và tên người vừa thắng bằng xì bàng, xì dách hoặc ngũ linh. */
export function Celebration({ view, nameOf, effects }: CelebrationProps) {
  const seen = useRef<Set<string> | null>(null)
  const [shown, setShown] = useState<{ key: string; text: string } | null>(null)

  useEffect(() => {
    if (!view) return
    const wins = specialWins(view).map((w) => ({ ...w, key: `${view.roundNo}:${w.id}` }))
    const fresh = wins.filter((w) => !seen.current?.has(w.key))
    // Vào phòng hoặc tải lại trang giữa ván thì không ăn mừng lại chuyện đã qua.
    const missed = seen.current === null && view.version > 1
    seen.current = new Set([...(seen.current ?? []), ...wins.map((w) => w.key)])
    if (missed || fresh.length === 0) return
    setShown({
      key: fresh.map((w) => w.key).join(),
      text: fresh.map((w) => `${nameOf(w.id)}: ${w.text}!`).join('\n'),
    })
    // nameOf chỉ dùng lúc vừa có người thắng.
  }, [view?.id])

  useEffect(() => {
    if (!shown) return
    const timer = setTimeout(() => setShown(null), SHOW_MS)
    return () => clearTimeout(timer)
  }, [shown])

  return (
    <div aria-live="polite" className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {shown && (
        <div key={shown.key}>
          {effects &&
            Array.from({ length: 44 }, (_, i) => (
              <span
                key={i}
                className="phao absolute top-1/3 left-1/2 block h-2.5 w-1.5"
                style={
                  {
                    background: COLORS[i % COLORS.length],
                    '--x': `${(spread(i, 1) - 0.5) * 420}px`,
                    '--len': `${-60 - spread(i, 2) * 130}px`,
                    '--xoay': `${(spread(i, 3) - 0.5) * 1400}deg`,
                    animationDelay: `${spread(i, 4) * 180}ms`,
                  } as CSSProperties
                }
              />
            ))}
          <p className="bat absolute top-1/3 left-1/2 w-max max-w-[92%] -translate-1/2 rounded-xl bg-son px-5 py-3 text-center font-display text-xl leading-snug whitespace-pre-line text-mai">
            {shown.text}
          </p>
        </div>
      )}
    </div>
  )
}

/** Vài cánh mai rơi chậm phía sau. */
export function Petals() {
  return (
    <div aria-hidden="true" className="co-dong pointer-events-none absolute inset-0 -z-1 overflow-hidden">
      {Array.from({ length: 9 }, (_, i) => (
        <span
          key={i}
          className="canh-mai absolute -top-6 block size-3 rounded-[70%_10%_70%_10%] bg-mai"
          style={
            {
              left: `${spread(i, 5) * 100}%`,
              '--x': `${(spread(i, 6) - 0.3) * 120}px`,
              animationDuration: `${9 + spread(i, 7) * 7}s`,
              animationDelay: `${-spread(i, 8) * 14}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}
