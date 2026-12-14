export const SUITS = ['bich', 'chuon', 'ro', 'co'] as const
export type Suit = (typeof SUITS)[number]

/** 1 = Át, 11 = J, 12 = Q, 13 = K */
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13
export const RANKS: readonly Rank[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]

export interface Card {
  readonly rank: Rank
  readonly suit: Suit
}

/** Trả về số nguyên ngẫu nhiên trong [0, maxExclusive). Server phải truyền nguồn ngẫu nhiên an toàn. */
export type RandomInt = (maxExclusive: number) => number

export function createDeck(): Card[] {
  return SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })))
}

/** Xáo bài Fisher–Yates, không sửa mảng gốc. */
export function shuffle(deck: readonly Card[], randomInt: RandomInt): Card[] {
  const result = [...deck]
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}
