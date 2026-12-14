import type { Card } from './cards.ts'
import { MAX_HAND, TARGET, type RuleConfig } from './rules.ts'

export type HandKind = 'xi-bang' | 'xi-dach' | 'ngu-linh' | 'thuong' | 'quac'

export interface HandValue {
  readonly kind: HandKind
  readonly total: number
}

export type Outcome = 'thang' | 'thua' | 'hoa'

export interface Settlement {
  readonly outcome: Outcome
  readonly multiplier: number
}

const STRENGTH: Record<HandKind, number> = {
  'xi-bang': 4,
  'xi-dach': 3,
  'ngu-linh': 2,
  thuong: 1,
  quac: 0,
}

/** Tổng cao nhất không quá 21; nếu cách tính nào cũng quắc thì lấy tổng thấp nhất. */
function bestTotal(cards: readonly Card[], rules: RuleConfig): number {
  const aceValues = cards.length >= rules.aceLowFrom ? [1] : [1, 10, 11]
  let totals = [0]
  for (const card of cards) {
    const values = card.rank === 1 ? aceValues : [Math.min(card.rank, 10)]
    totals = totals.flatMap((total) => values.map((value) => total + value))
  }
  const valid = totals.filter((total) => total <= TARGET)
  return valid.length > 0 ? Math.max(...valid) : Math.min(...totals)
}

export function evaluateHand(cards: readonly Card[], rules: RuleConfig): HandValue {
  if (cards.length === 2) {
    const aces = cards.filter((card) => card.rank === 1).length
    if (aces === 2) return { kind: 'xi-bang', total: TARGET }
    if (aces === 1 && cards.some((card) => card.rank >= 10)) {
      return { kind: 'xi-dach', total: TARGET }
    }
  }
  const total = bestTotal(cards, rules)
  if (total > TARGET) return { kind: 'quac', total }
  if (cards.length === MAX_HAND) return { kind: 'ngu-linh', total }
  return { kind: 'thuong', total }
}

/** Xì bàng và xì dách được xét ngay sau khi chia. */
export function isNatural(hand: HandValue): boolean {
  return hand.kind === 'xi-bang' || hand.kind === 'xi-dach'
}

/** Bài đã đủ 5 lá hoặc đã quắc thì không rút được nữa. */
export function canDraw(cards: readonly Card[], rules: RuleConfig): boolean {
  return cards.length < MAX_HAND && evaluateHand(cards, rules).kind !== 'quac'
}

/** "Đủ tuổi": được dằn (nhà con) hoặc được xét bài (nhà cái). */
export function isOldEnough(cards: readonly Card[], minimum: number, rules: RuleConfig): boolean {
  const hand = evaluateHand(cards, rules)
  return hand.kind !== 'thuong' || hand.total >= minimum
}

function multiplierOf(kind: HandKind, rules: RuleConfig): number {
  switch (kind) {
    case 'xi-bang':
      return rules.multipliers.xiBang
    case 'xi-dach':
      return rules.multipliers.xiDach
    case 'ngu-linh':
      return rules.multipliers.nguLinh
    default:
      return 1
  }
}

/** So bài nhà con với nhà cái. Kết quả tính theo phía nhà con, hệ số theo bài bên thắng. */
export function settle(player: HandValue, dealer: HandValue, rules: RuleConfig): Settlement {
  let diff = STRENGTH[player.kind] - STRENGTH[dealer.kind]
  if (diff === 0 && player.kind === 'thuong') diff = player.total - dealer.total
  if (diff === 0) return { outcome: 'hoa', multiplier: 0 }
  return diff > 0
    ? { outcome: 'thang', multiplier: multiplierOf(player.kind, rules) }
    : { outcome: 'thua', multiplier: multiplierOf(dealer.kind, rules) }
}
