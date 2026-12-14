import type { Card } from '../game/cards.ts'
import { evaluateHand, isNatural } from '../game/hand.ts'
import { roundDeltas, type PlayerHand, type RoundState } from '../game/round.ts'
import { MONEY_STEP, START_MONEY } from '../game/rules.ts'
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
  /** Tiền từng người; ai chưa có tên thì còn nguyên số ban đầu. */
  readonly money: Readonly<Record<string, number>>
  /** Bước này là chủ game vừa thêm tiền. */
  readonly gift: TableView['gift']
  readonly round: RoundState
}

export function moneyOf(money: TableState['money'], id: string): number {
  return money[id] ?? START_MONEY
}

/**
 * Không ai trả quá số tiền đang có. Cái gom tiền thua trước rồi mới trả; không đủ thì
 * nhà thắng chia nhau theo tỉ lệ, nên tổng tiền cả bàn không đổi.
 */
function capToMoney(round: RoundState, money: TableState['money']): RoundState {
  const deltaOf = (p: PlayerHand) => {
    const delta = p.result?.delta ?? 0
    return Math.max(delta, -moneyOf(money, p.playerId))
  }
  const deltas = round.players.map(deltaOf)
  const sum = (sign: 1 | -1) => deltas.reduce((total, d) => total + Math.max(0, sign * d), 0)
  const owed = sum(1)
  const pool = moneyOf(money, round.dealer.playerId) + sum(-1)
  if (owed > pool) {
    let left = pool
    for (const [i, delta] of deltas.entries()) {
      if (delta <= 0) continue
      deltas[i] = Math.floor((delta * pool) / owed / MONEY_STEP) * MONEY_STEP
      left -= deltas[i]!
    }
    // Phần lẻ chia từng nghìn theo thứ tự lượt.
    const winners = round.players.flatMap((p, i) => ((p.result?.delta ?? 0) > 0 ? [i] : []))
    for (let n = 0; left >= MONEY_STEP; n++, left -= MONEY_STEP) deltas[winners[n % winners.length]!]! += MONEY_STEP
  }
  return {
    ...round,
    players: round.players.map((p, i) => (p.result ? { ...p, result: { ...p.result, delta: deltas[i]! } } : p)),
  }
}

/** Ván vừa kết thúc thì trả tiền; chưa thì giữ nguyên ví. */
export function payOut(
  money: TableState['money'],
  round: RoundState,
): Pick<TableState, 'money' | 'round'> {
  if (round.phase !== 'ket-thuc') return { money, round }
  const paid = capToMoney(round, money)
  const next: Record<string, number> = { ...money }
  for (const [id, delta] of Object.entries(roundDeltas(paid))) next[id] = moneyOf(money, id) + delta
  return { money: next, round: paid }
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
    money: state.money,
    gift: state.gift,
    deadline: state.deadline,
    now,
  }
}
