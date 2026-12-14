import type { Card } from '@game/cards.ts'
import { useRef, useState, type PointerEvent } from 'react'
import { PlayingCard } from './Card.tsx'

interface OwnHandProps {
  cards: readonly (Card | null)[]
  /** Lá này đã mở chưa. */
  isOpen(index: number): boolean
  onOpen(index: number): void
}

export function OwnHand({ cards, isOpen, onOpen }: OwnHandProps) {
  return (
    <div className="flex justify-center gap-1">
      {cards.map((card, i) => (
        <span key={i} className="chia" style={{ animationDelay: `${i < 2 ? 60 + i * 120 : 0}ms` }}>
          {card ? (
            <SqueezeCard card={card} number={i + 1} open={isOpen(i)} onOpen={() => onOpen(i)} />
          ) : (
            <PlayingCard card={null} size="lon" />
          )}
        </span>
      ))}
    </div>
  )
}

/** Kéo bao xa (px) thì coi như mở hẳn lá bài. */
const OPEN_DISTANCE = 48
const TAP_DISTANCE = 6

interface SqueezeCardProps {
  card: Card
  number: number
  open: boolean
  onOpen(): void
}

/** Lá úp nằm trên lá ngửa: kéo để hé dần, kéo đủ xa hoặc chạm thì mở. */
function SqueezeCard({ card, number, open, onOpen }: SqueezeCardProps) {
  const start = useRef<{ x: number; y: number } | null>(null)
  const dragged = useRef(false)
  const [offset, setOffset] = useState({ x: 0, y: 0 })

  const move = (event: PointerEvent) => {
    if (!start.current) return
    const next = { x: event.clientX - start.current.x, y: event.clientY - start.current.y }
    if (Math.hypot(next.x, next.y) > TAP_DISTANCE) dragged.current = true
    setOffset(next)
  }
  const release = () => {
    if (!start.current) return
    start.current = null
    if (Math.hypot(offset.x, offset.y) >= OPEN_DISTANCE) onOpen()
    setOffset({ x: 0, y: 0 })
  }

  return (
    <span className="relative block">
      <span aria-hidden={!open} className="block">
        <PlayingCard card={card} size="lon" />
      </span>
      {!open && (
        <button
          type="button"
          aria-label={`Mở lá thứ ${number}`}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            start.current = { x: event.clientX, y: event.clientY }
            dragged.current = false
          }}
          onPointerMove={move}
          onPointerUp={release}
          onPointerCancel={() => {
            start.current = null
            setOffset({ x: 0, y: 0 })
          }}
          // Sau khi kéo dở, trình duyệt vẫn bắn click; chỉ tính click khi là chạm thật hoặc phím Enter.
          onClick={() => {
            if (!dragged.current) onOpen()
            dragged.current = false
          }}
          className="li-xi absolute inset-0 z-1 cursor-grab touch-none rounded-lg active:cursor-grabbing"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) rotate(${offset.x / 8}deg)`,
            transition: start.current ? 'none' : 'transform 160ms ease-out',
          }}
        />
      )}
    </span>
  )
}
