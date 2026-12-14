import type { Card, Suit } from '@game/cards.ts'

const SUIT: Record<Suit, { symbol: string; name: string; red: boolean }> = {
  bich: { symbol: '♠', name: 'bích', red: false },
  chuon: { symbol: '♣', name: 'chuồn', red: false },
  ro: { symbol: '♦', name: 'rô', red: true },
  co: { symbol: '♥', name: 'cơ', red: true },
}
const RANK: Record<number, string> = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }

const SIZE = { nho: 'h-9 w-6.5 rounded', lon: 'h-22 w-15 rounded-lg' }

/** null là lá úp. */
export function PlayingCard({ card, size }: { card: Card | null; size: 'nho' | 'lon' }) {
  if (!card) {
    return <span role="img" aria-label="Lá úp" className={`li-xi block shrink-0 ${SIZE[size]}`} />
  }
  const suit = SUIT[card.suit]
  const rank = RANK[card.rank] ?? String(card.rank)
  return (
    <span
      role="img"
      aria-label={`${rank} ${suit.name}`}
      className={`relative flex shrink-0 flex-col border border-muc/30 bg-white leading-none font-semibold ${SIZE[size]} ${
        suit.red ? 'text-[#c01f17]' : 'text-[#1b1b1b]'
      } ${size === 'nho' ? 'items-center justify-center' : 'px-1.5 py-1'}`}
    >
      <span className={size === 'lon' ? 'text-2xl tracking-tighter' : 'text-sm tracking-tighter'}>{rank}</span>
      <span className={size === 'lon' ? 'absolute right-1.5 bottom-1 text-4xl' : 'text-xs'}>
        {suit.symbol}
      </span>
    </span>
  )
}

/** Bài nhỏ ở ghế người khác. Lá mới bay ra từ giữa chiếu, lá úp lật khi được mở. */
export function SeatCards({ cards }: { cards: readonly (Card | null)[] }) {
  return (
    <div className={`flex justify-center ${cards.length > 3 ? '-space-x-2' : 'gap-0.5'}`}>
      {cards.map((card, i) => (
        <span key={i} className="chia" style={{ animationDelay: `${i < 2 ? i * 120 : 0}ms` }}>
          <span key={card ? 'mo' : 'up'} className={card ? 'lat block' : 'block'}>
            <PlayingCard card={card} size="nho" />
          </span>
        </span>
      ))}
    </div>
  )
}
