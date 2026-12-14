import { describe, expect, it } from 'vitest'
import { parseSpeech, PHRASES } from '../src/room/phrases.ts'
import { placeSeats } from '../src/ui/layout.ts'

describe('xếp chỗ quanh chiếu', () => {
  it('ghế mình không nằm trong vùng người khác, người kế lượt ở bên trái mình', () => {
    const placed = placeSeats([0, 1, 2, 3, 4, 5, 6], 4)
    expect(placed.map((p) => p.seat)).toEqual([5, 6, 0, 1, 2, 3])
    expect(placed[0]!.spot[0]).toBeLessThan(50)
  })

  it('mọi số người đều có chỗ riêng, cách nhau đủ xa', () => {
    for (const own of [0, null]) {
      for (let n = 1; n <= 7; n++) {
        const spots = placeSeats(Array.from({ length: n }, (_, i) => i), own).map((p) => p.spot)
        expect(spots).toHaveLength(own === null ? n : n - 1)
        for (const [i, [x, y]] of spots.entries()) {
          for (const [x2, y2] of spots.slice(i + 1)) {
            // Ghế rộng 108px trên chiếu 343px, cao 117px trên vùng tối thiểu 240px.
            expect(Math.abs(x - x2) >= 31 || Math.abs(y - y2) >= 24).toBe(true)
          }
        }
      }
    }
  })
})

describe('câu nói nhanh', () => {
  it('chỉ nhận câu có trong danh sách', () => {
    expect(parseSpeech({ id: 'a', index: 0 })).toEqual({ id: 'a', phrase: PHRASES[0] })
    for (const index of [-1, 0.5, PHRASES.length, 'Lì xì', undefined]) {
      expect(parseSpeech({ id: 'a', index })).toBeNull()
    }
    expect(parseSpeech(null)).toBeNull()
  })
})
