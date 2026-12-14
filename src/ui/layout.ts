import { MAX_SEATS } from '@game/rules.ts'

/** Tính theo % của vùng phía trên bài mình. */
export type Spot = readonly [x: number, y: number]

const TOP = 26
const LOW = 76

/** Chỗ của những người khác, theo chiều kim đồng hồ bắt đầu từ bên trái mình. */
const ARRANGEMENTS: readonly (readonly Spot[])[] = [
  [],
  [[50, 40]],
  [[25, 45], [75, 45]],
  [[17, 60], [50, TOP], [83, 60]],
  [[17, LOW], [30, TOP], [70, TOP], [83, LOW]],
  [[17, LOW], [17, TOP], [50, TOP], [83, TOP], [83, LOW]],
  [[17, LOW], [17, TOP], [50, TOP], [83, TOP], [83, LOW], [50, LOW]],
]

export interface Placed {
  readonly seat: number
  readonly spot: Spot
}

/** Xếp các ghế quanh chiếu sao cho ghế mình luôn ở dưới cùng (không nằm trong kết quả). */
export function placeSeats(seats: readonly number[], ownSeat: number | null): Placed[] {
  const distance = (seat: number) =>
    ownSeat === null ? seat + 1 : (seat - ownSeat + MAX_SEATS) % MAX_SEATS
  const others = seats.filter((s) => s !== ownSeat).sort((a, b) => distance(a) - distance(b))
  // Đứng xem thì có thể thấy đủ 7 người: người thứ 7 ngồi chỗ của mình.
  const spots = ARRANGEMENTS[others.length] ?? [...ARRANGEMENTS[6]!, [50, 100]]
  return others.map((seat, i) => ({ seat, spot: spots[i]! }))
}
