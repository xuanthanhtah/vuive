import { createDeck, type Card, type Rank } from '@game/cards.ts'
import type { PlayerHand, RoundState } from '@game/round.ts'
import { startRound } from '@game/round.ts'
import { DEFAULT_RULES, type RuleConfig } from '@game/rules.ts'

/** Cược nhỏ cho dễ đọc kết quả; ván không quan tâm đơn vị tiền. */
export const TEST_RULES: RuleConfig = { ...DEFAULT_RULES, minBet: 1, maxBet: 100 }

const RANK_BY_LABEL: Record<string, Rank> = { A: 1, J: 11, Q: 12, K: 13 }

/** cards('A 10 K') → ba lá bài, chất không quan trọng với luật. */
export function cards(text: string): Card[] {
  return text.split(' ').map((label) => ({
    rank: RANK_BY_LABEL[label] ?? (Number(label) as Rank),
    suit: 'co',
  }))
}

/**
 * Dựng ván với bài định sẵn. `draws` là các lá sẽ rút tiếp theo thứ tự.
 * Nhà con tên p1, p2, ...; nhà cái tên "cai"; mỗi nhà cược 10.
 */
export function deal(
  hands: string[],
  dealer: string,
  draws = '',
  rules: RuleConfig = TEST_RULES,
): RoundState {
  const seats = [...hands, dealer].map(cards)
  const deck = [
    ...seats.map((hand) => hand[0]!),
    ...seats.map((hand) => hand[1]!),
    ...(draws ? cards(draws) : []),
    ...createDeck(),
  ]
  return startRound({
    dealerId: 'cai',
    players: hands.map((_, i) => ({ playerId: `p${i + 1}`, bet: 10 })),
    deck,
    rules,
  })
}

export function playerOf(state: RoundState, id: string): PlayerHand {
  return state.players.find((p) => p.playerId === id)!
}
