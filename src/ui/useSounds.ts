import type { TableView } from '@table/protocol.ts'
import { useEffect, useRef } from 'react'
import { specialWins } from './Effects.tsx'
import { roundDelta } from './seatStatus.ts'
import { play, type Sound } from './sound.ts'

const TICKS = 5

const cardCount = (view: TableView) =>
  [view.dealer, ...view.players].reduce((sum, hand) => sum + hand.cards.length, 0)

/** Các âm cần phát khi bàn chuyển từ trạng thái này sang trạng thái kia, theo thứ tự. */
export function soundsFor(before: TableView | null, view: TableView, selfId: string): Sound[] {
  // Vừa vào phòng hoặc tải lại trang giữa ván thì không phát lại chuyện đã qua.
  if (!before && view.version > 1) return []
  const sameRound = before?.roundNo === view.roundNo
  const sounds: Sound[] = []
  if (!sameRound) sounds.push('chia')
  else if (cardCount(view) > cardCount(before)) sounds.push('rut')

  if (specialWins(view).length > (sameRound ? specialWins(before).length : 0)) sounds.push('phao')
  const delta = roundDelta(view, selfId)
  if (delta && !(sameRound && roundDelta(before, selfId) !== null)) {
    sounds.push(delta > 0 ? 'thang' : 'thua')
  }
  const myTurn = (v: TableView) => v.turn === selfId && v.phase !== 'ket-thuc'
  if (myTurn(view) && !(sameRound && myTurn(before))) sounds.push('luot')
  return sounds
}

export function useSounds(view: TableView | null, selfId: string, localDeadline: number, enabled: boolean) {
  const last = useRef<TableView | null>(null)
  const myTurn = view !== null && view.phase !== 'ket-thuc' && view.turn === selfId

  useEffect(() => {
    if (!view) return
    const before = last.current
    last.current = view
    if (enabled) soundsFor(before, view, selfId).forEach((sound, i) => play(sound, i * 0.4))
    // Bài của mình về sau vẫn cùng một id, nên mỗi bước chỉ phát một lần.
  }, [view?.id])

  // Sắp hết giờ của mình thì đếm từng giây.
  useEffect(() => {
    if (!myTurn || !enabled) return
    const timers = Array.from({ length: TICKS }, (_, i) => localDeadline - Date.now() - (i + 1) * 1000)
      .filter((wait) => wait > 0)
      .map((wait) => setTimeout(() => play('dem'), wait))
    return () => timers.forEach(clearTimeout)
  }, [myTurn, localDeadline, enabled])
}
