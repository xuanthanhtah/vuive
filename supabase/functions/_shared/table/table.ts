import type { Card } from '../game/cards.ts'
import { evaluateHand, isNatural } from '../game/hand.ts'
import { roundDeltas, type RoundState } from '../game/round.ts'
import type { TableView } from './protocol.ts'

/** Nội dung bên trong bản niêm phong. */
export interface TableState {
  readonly room: string
  readonly roundNo: number
  readonly id: string
  readonly prevId: string | null
  readonly auto: boolean
  readonly startedBy: string
  readonly deadline: number
  readonly scores: Readonly<Record<string, number>>
  readonly round: RoundState
}

/** Cộng kết quả vào bảng điểm khi ván vừa kết thúc. */
export function addScores(scores: TableState['scores'], round: RoundState): TableState['scores'] {
  if (round.phase !== 'ket-thuc') return scores
  const next: Record<string, number> = { ...scores }
  for (const [id, delta] of Object.entries(roundDeltas(round))) next[id] = (next[id] ?? 0) + delta
  return next
}

export function ownCards(state: TableState, playerId: string): readonly Card[] | null {
  const { dealer, players } = state.round
  if (dealer.playerId === playerId) return dealer.cards
  return players.find((p) => p.playerId === playerId)?.cards ?? null
}

const faceDown = (cards: readonly Card[]) => cards.map(() => null)

/** Bản che bài cho cả phòng. Chỉ chép từng trường cần thiết, để thêm trường mới không vô tình lộ bài. */
export function publicView(state: TableState, now: number): TableView {
  const { round } = state
  // Cái lật bài khi bắt đầu xét; lúc đó mọi nhà con đã dằn nên không ai lợi dụng được.
  const dealerShown =
    round.phase === 'ket-thuc' ||
    // Nhà có xì bàng/xì dách đã được xét từ lúc chia, khi đó cái chưa lật bài.
    round.players.some(
      (p) => p.status === 'da-xet' && !isNatural(evaluateHand(p.cards, round.rules)),
    )
  return {
    room: state.room,
    roundNo: state.roundNo,
    version: round.version,
    id: state.id,
    prevId: state.prevId,
    auto: state.auto,
    startedBy: state.startedBy,
    phase: round.phase,
    turn: round.turn,
    rules: round.rules,
    dealer: {
      playerId: round.dealer.playerId,
      cards: dealerShown ? round.dealer.cards : faceDown(round.dealer.cards),
    },
    players: round.players.map(({ playerId, bet, cards, status, result }) => ({
      playerId,
      bet,
      cards: status === 'da-xet' ? cards : faceDown(cards),
      status,
      result,
    })),
    scores: state.scores,
    deadline: state.deadline,
    now,
  }
}
