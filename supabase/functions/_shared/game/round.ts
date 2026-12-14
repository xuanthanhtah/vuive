import type { Card } from './cards.ts'
import {
  canDraw,
  evaluateHand,
  isNatural,
  isOldEnough,
  settle,
  type Settlement,
} from './hand.ts'
import { MAX_HAND, MAX_SEATS, MIN_SEATS, type RuleConfig } from './rules.ts'

export interface PlayerResult extends Settlement {
  /** Tiền nhà con nhận (dương) hoặc mất (âm). */
  readonly delta: number
}

export interface PlayerHand {
  readonly playerId: string
  readonly bet: number
  readonly cards: readonly Card[]
  readonly status: 'cho' | 'dan' | 'da-xet'
  readonly result: PlayerResult | null
}

/** Toàn bộ ván, gồm cả bài úp. Chỉ server được đọc; không gửi thẳng cho người chơi. */
export interface RoundState {
  readonly phase: 'nha-con' | 'nha-cai' | 'ket-thuc'
  /** Tăng 1 sau mỗi hành động hợp lệ, dùng để bỏ qua trạng thái cũ. */
  readonly version: number
  readonly rules: RuleConfig
  readonly deck: readonly Card[]
  readonly dealer: { readonly playerId: string; readonly cards: readonly Card[] }
  /** Theo thứ tự lượt đi. */
  readonly players: readonly PlayerHand[]
  /** Người đang tới lượt, null khi ván kết thúc. */
  readonly turn: string | null
}

export type Action =
  | { readonly type: 'rut' }
  | { readonly type: 'dan' }
  | { readonly type: 'xet'; readonly targetId: string }
  | { readonly type: 'xet-het' }

export type GameErrorCode =
  | 'so-nguoi-khong-hop-le'
  | 'trung-nguoi-choi'
  | 'cuoc-khong-hop-le'
  | 'bo-bai-khong-hop-le'
  | 'van-da-ket-thuc'
  | 'chua-toi-luot'
  | 'hanh-dong-khong-hop-le'
  | 'khong-the-rut'
  | 'chua-du-tuoi'
  | 'khong-the-xet'

export class GameError extends Error {
  readonly code: GameErrorCode

  constructor(code: GameErrorCode) {
    super(code)
    this.name = 'GameError'
    this.code = code
  }
}

export interface RoundSetup {
  readonly dealerId: string
  /** Nhà con theo thứ tự lượt đi. */
  readonly players: readonly { readonly playerId: string; readonly bet: number }[]
  /** Bộ bài đã xáo, lá đầu mảng được chia trước. */
  readonly deck: readonly Card[]
  readonly rules: RuleConfig
}

export function startRound({ dealerId, players, deck, rules }: RoundSetup): RoundState {
  const seats = players.length + 1
  if (seats < MIN_SEATS || seats > MAX_SEATS) throw new GameError('so-nguoi-khong-hop-le')
  if (new Set([dealerId, ...players.map((p) => p.playerId)]).size !== seats) {
    throw new GameError('trung-nguoi-choi')
  }
  for (const { bet } of players) {
    if (!Number.isInteger(bet) || bet < rules.minBet || bet > rules.maxBet) {
      throw new GameError('cuoc-khong-hop-le')
    }
  }
  if (deck.length < seats * MAX_HAND) throw new GameError('bo-bai-khong-hop-le')

  // Chia hai vòng, mỗi vòng một lá; nhà cái nhận sau cùng.
  const dealt = (seat: number): Card[] => [deck[seat]!, deck[seat + seats]!]
  const state: RoundState = {
    phase: 'nha-con',
    version: 1,
    rules,
    deck: deck.slice(seats * 2),
    dealer: { playerId: dealerId, cards: dealt(seats - 1) },
    players: players.map(({ playerId, bet }, seat) => ({
      playerId,
      bet,
      cards: dealt(seat),
      status: 'cho',
      result: null,
    })),
    turn: null,
  }

  // Cái có xì bàng/xì dách thì lật cả làng; không thì chỉ những nhà con có được xét ngay.
  const dealerNatural = isNatural(evaluateHand(state.dealer.cards, rules))
  return advance(
    settlePlayers(state, (p) => dealerNatural || isNatural(evaluateHand(p.cards, rules))),
  )
}

/** Áp dụng một hành động. Trả về trạng thái mới, ném GameError nếu sai luật. */
export function applyAction(state: RoundState, actorId: string, action: Action): RoundState {
  if (state.phase === 'ket-thuc') throw new GameError('van-da-ket-thuc')
  if (state.turn !== actorId) throw new GameError('chua-toi-luot')
  const next =
    state.phase === 'nha-con'
      ? applyPlayerAction(state, actorId, action)
      : applyDealerAction(state, action)
  return { ...next, version: state.version + 1 }
}

function applyPlayerAction(state: RoundState, actorId: string, action: Action): RoundState {
  const { rules } = state
  const player = state.players.find((p) => p.playerId === actorId)!

  if (action.type === 'rut') {
    if (!canDraw(player.cards, rules)) throw new GameError('khong-the-rut')
    const cards = [...player.cards, state.deck[0]!]
    // Đủ 5 lá thì tự dằn. Quắc sớm hơn vẫn phải tự bấm dằn, để cả bàn không đoán được là đã quắc.
    const status = cards.length === MAX_HAND ? 'dan' : 'cho'
    return advance({
      ...state,
      deck: state.deck.slice(1),
      players: replacePlayer(state.players, { ...player, cards, status }),
    })
  }
  if (action.type === 'dan') {
    if (!isOldEnough(player.cards, rules.playerMin, rules)) throw new GameError('chua-du-tuoi')
    return advance({
      ...state,
      players: replacePlayer(state.players, { ...player, status: 'dan' }),
    })
  }
  throw new GameError('hanh-dong-khong-hop-le')
}

function applyDealerAction(state: RoundState, action: Action): RoundState {
  const { rules, dealer } = state

  if (action.type === 'rut') {
    if (!canDraw(dealer.cards, rules)) throw new GameError('khong-the-rut')
    const cards = [...dealer.cards, state.deck[0]!]
    const next = { ...state, deck: state.deck.slice(1), dealer: { ...dealer, cards } }
    // Quắc hoặc đủ 5 lá thì cái không còn lựa chọn nào, xét hết luôn.
    return advance(canDraw(cards, rules) ? next : settlePlayers(next, () => true))
  }
  if (action.type === 'xet' || action.type === 'xet-het') {
    if (!isOldEnough(dealer.cards, rules.dealerMin, rules)) throw new GameError('chua-du-tuoi')
    if (action.type === 'xet-het') return advance(settlePlayers(state, () => true))
    const target = state.players.find((p) => p.playerId === action.targetId)
    if (target?.status !== 'dan') throw new GameError('khong-the-xet')
    return advance(settlePlayers(state, (p) => p.playerId === target.playerId))
  }
  throw new GameError('hanh-dong-khong-hop-le')
}

/** Hết giờ: rút tới khi đủ tuổi rồi dằn (nhà con) hoặc xét hết (nhà cái). */
export function autoPlay(state: RoundState): RoundState {
  if (state.phase === 'ket-thuc' || state.turn === null) throw new GameError('van-da-ket-thuc')
  const { phase, turn: actorId, rules } = state
  const minimum = phase === 'nha-con' ? rules.playerMin : rules.dealerMin

  let current = state
  while (current.phase === phase && current.turn === actorId) {
    const cards =
      phase === 'nha-con'
        ? current.players.find((p) => p.playerId === actorId)!.cards
        : current.dealer.cards
    const action: Action = !isOldEnough(cards, minimum, rules)
      ? { type: 'rut' }
      : { type: phase === 'nha-con' ? 'dan' : 'xet-het' }
    current = applyAction(current, actorId, action)
  }
  return current
}

/** Tiền thay đổi của từng người trong ván, gồm cả nhà cái. Tổng luôn bằng 0. */
export function roundDeltas(state: RoundState): Record<string, number> {
  const deltas: Record<string, number> = {}
  let dealerDelta = 0
  for (const { playerId, result } of state.players) {
    const delta = result?.delta ?? 0
    deltas[playerId] = delta
    dealerDelta -= delta
  }
  deltas[state.dealer.playerId] = dealerDelta
  return deltas
}

/** Nhà cái ván sau. `seats` là những người còn trong phòng, theo thứ tự ghế. */
export function nextDealer(
  seats: readonly string[],
  currentDealerId: string,
  mode: RuleConfig['dealerMode'],
): string | null {
  const index = seats.indexOf(currentDealerId)
  if (index === -1) return seats[0] ?? null
  return mode === 'fixed' ? currentDealerId : seats[(index + 1) % seats.length]!
}

function replacePlayer(players: readonly PlayerHand[], updated: PlayerHand): PlayerHand[] {
  return players.map((p) => (p.playerId === updated.playerId ? updated : p))
}

function settlePlayers(state: RoundState, shouldSettle: (p: PlayerHand) => boolean): RoundState {
  const dealerHand = evaluateHand(state.dealer.cards, state.rules)
  return {
    ...state,
    players: state.players.map((player) => {
      if (player.status === 'da-xet' || !shouldSettle(player)) return player
      const settlement = settle(evaluateHand(player.cards, state.rules), dealerHand, state.rules)
      const sign = { thang: 1, thua: -1, hoa: 0 }[settlement.outcome]
      const delta = sign === 0 ? 0 : sign * player.bet * settlement.multiplier
      return { ...player, status: 'da-xet', result: { ...settlement, delta } }
    }),
  }
}

/** Tính lại giai đoạn và lượt đi từ trạng thái các tay bài. */
function advance(state: RoundState): RoundState {
  const waiting = state.players.find((p) => p.status === 'cho')
  if (waiting) return { ...state, phase: 'nha-con', turn: waiting.playerId }
  if (state.players.some((p) => p.status === 'dan')) {
    return { ...state, phase: 'nha-cai', turn: state.dealer.playerId }
  }
  return { ...state, phase: 'ket-thuc', turn: null }
}
