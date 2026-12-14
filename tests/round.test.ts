import { createDeck, shuffle } from '@game/cards.ts'
import { canDraw, isOldEnough } from '@game/hand.ts'
import {
  applyAction,
  autoPlay,
  nextDealer,
  roundDeltas,
  startRound,
  type Action,
  type RoundState,
} from '@game/round.ts'
import { DEFAULT_RULES } from '@game/rules.ts'
import { describe, expect, it } from 'vitest'
import { cards, deal, playerOf } from './helpers.ts'

const draw: Action = { type: 'rut' }
const stand: Action = { type: 'dan' }
const checkAll: Action = { type: 'xet-het' }
const check = (targetId: string): Action => ({ type: 'xet', targetId })

describe('chia bài', () => {
  it('chia mỗi người 2 lá và bắt đầu từ nhà con đầu tiên', () => {
    const state = deal(['K 6', '9 8'], '10 7')
    expect(playerOf(state, 'p1').cards).toEqual(cards('K 6'))
    expect(playerOf(state, 'p2').cards).toEqual(cards('9 8'))
    expect(state.dealer.cards).toEqual(cards('10 7'))
    expect(state).toMatchObject({ phase: 'nha-con', turn: 'p1', version: 1 })
  })

  it('cái có xì dách thì lật cả làng ngay', () => {
    const state = deal(['K 6', 'A Q', 'A A'], 'A K')
    expect(state).toMatchObject({ phase: 'ket-thuc', turn: null })
    expect(roundDeltas(state)).toEqual({ p1: -20, p2: 0, p3: 30, cai: -10 })
  })

  it('nhà con có xì dách được xét ngay và bỏ qua lượt', () => {
    const state = deal(['A K', 'K 6'], '10 7')
    expect(playerOf(state, 'p1').result).toEqual({ outcome: 'thang', multiplier: 2, delta: 20 })
    expect(state.turn).toBe('p2')
  })

  it('kết thúc luôn khi mọi nhà con đều có xì dách hoặc xì bàng', () => {
    expect(deal(['A K', 'A A'], '10 7').phase).toBe('ket-thuc')
  })

  it.each([
    ['không có nhà con', [], 'so-nguoi-khong-hop-le'],
    ['quá 7 người', Array.from({ length: 7 }, (_, i) => [`p${i}`, 10]), 'so-nguoi-khong-hop-le'],
    ['trùng nhà cái', [['cai', 10]], 'trung-nguoi-choi'],
    ['cược 0', [['p1', 0]], 'cuoc-khong-hop-le'],
    ['cược lẻ', [['p1', 1.5]], 'cuoc-khong-hop-le'],
    ['cược quá mức', [['p1', 101]], 'cuoc-khong-hop-le'],
  ] as [string, [string, number][], string][])('từ chối khi %s', (_, seats, code) => {
    expect(() =>
      startRound({
        dealerId: 'cai',
        players: seats.map(([playerId, bet]) => ({ playerId, bet })),
        deck: createDeck(),
        rules: DEFAULT_RULES,
      }),
    ).toThrow(code)
  })
})

describe('lượt nhà con', () => {
  it('chưa đủ 16 thì không được dằn, rút đủ thì được', () => {
    let state = deal(['K 5'], '10 7', '3')
    expect(() => applyAction(state, 'p1', stand)).toThrow('chua-du-tuoi')
    state = applyAction(state, 'p1', draw)
    expect(playerOf(state, 'p1').cards).toEqual(cards('K 5 3'))
    state = applyAction(state, 'p1', stand)
    expect(state).toMatchObject({ phase: 'nha-cai', turn: 'cai', version: 3 })
  })

  it('không cho đi khi chưa tới lượt hoặc xét bài khi là nhà con', () => {
    const state = deal(['K 6', 'K 7'], '10 7')
    expect(() => applyAction(state, 'p2', draw)).toThrow('chua-toi-luot')
    expect(() => applyAction(state, 'cai', draw)).toThrow('chua-toi-luot')
    expect(() => applyAction(state, 'p1', checkAll)).toThrow('hanh-dong-khong-hop-le')
  })

  it('quắc vẫn giữ lượt tới khi tự dằn, để không lộ bài', () => {
    let state = deal(['K 6', 'K 7'], '10 7', 'Q')
    state = applyAction(state, 'p1', draw)
    expect(state.turn).toBe('p1')
    expect(() => applyAction(state, 'p1', draw)).toThrow('khong-the-rut')
    expect(applyAction(state, 'p1', stand).turn).toBe('p2')
  })

  it('đủ 5 lá thì tự dằn', () => {
    let state = deal(['2 3'], '10 7', '2 3 4')
    for (let i = 0; i < 3; i++) state = applyAction(state, 'p1', draw)
    expect(state.phase).toBe('nha-cai')
    expect(roundDeltas(applyAction(state, 'cai', checkAll))).toEqual({ p1: 20, cai: -20 })
  })
})

describe('lượt nhà cái', () => {
  const ready = (dealer: string, draws = '') => {
    let state = deal(['K 6', 'K 9'], dealer, draws)
    state = applyAction(state, 'p1', stand)
    return applyAction(state, 'p2', stand)
  }

  it('chưa đủ 15 thì không được xét', () => {
    const state = ready('10 4')
    expect(() => applyAction(state, 'cai', check('p1'))).toThrow('chua-du-tuoi')
    expect(() => applyAction(state, 'cai', checkAll)).toThrow('chua-du-tuoi')
  })

  it('xét một nhà, rút thêm rồi xét nhà còn lại; kết quả cũ không đổi', () => {
    let state = ready('10 7', '4')
    state = applyAction(state, 'cai', check('p1'))
    expect(playerOf(state, 'p1').result?.delta).toBe(-10)
    expect(playerOf(state, 'p2').result).toBeNull()
    expect(() => applyAction(state, 'cai', check('p1'))).toThrow('khong-the-xet')
    state = applyAction(state, 'cai', draw)
    state = applyAction(state, 'cai', check('p2'))
    expect(state.phase).toBe('ket-thuc')
    expect(roundDeltas(state)).toEqual({ p1: -10, p2: -10, cai: 20 })
  })

  it('quắc sau khi xét một nhà thì chỉ thua các nhà còn lại', () => {
    let state = ready('10 7', 'K')
    state = applyAction(state, 'cai', check('p1'))
    state = applyAction(state, 'cai', draw)
    expect(state.phase).toBe('ket-thuc')
    expect(roundDeltas(state)).toEqual({ p1: -10, p2: 10, cai: 0 })
  })

  it('không được dằn, không xét người lạ, không đi tiếp khi ván đã xong', () => {
    const state = ready('10 7')
    expect(() => applyAction(state, 'cai', stand)).toThrow('hanh-dong-khong-hop-le')
    expect(() => applyAction(state, 'cai', check('la'))).toThrow('khong-the-xet')
    const done = applyAction(state, 'cai', checkAll)
    expect(() => applyAction(done, 'cai', draw)).toThrow('van-da-ket-thuc')
    expect(() => autoPlay(done)).toThrow('van-da-ket-thuc')
  })
})

describe('hết giờ', () => {
  it('nhà con rút tới đủ tuổi rồi dằn, không đụng lượt người sau', () => {
    const state = autoPlay(deal(['2 3', 'K 5'], '10 7', '4 8'))
    expect(playerOf(state, 'p1')).toMatchObject({ cards: cards('2 3 4 8'), status: 'dan' })
    expect(playerOf(state, 'p2').cards).toHaveLength(2)
    expect(state.turn).toBe('p2')
  })

  it('nhà cái rút tới đủ 15 rồi xét hết', () => {
    const state = autoPlay(applyAction(deal(['K 6'], '10 4', '3'), 'p1', stand))
    expect(state.dealer.cards).toEqual(cards('10 4 3'))
    expect(state.phase).toBe('ket-thuc')
  })
})

describe('nhà cái ván sau', () => {
  it('giữ nguyên hoặc xoay vòng', () => {
    expect(nextDealer(['a', 'b', 'c'], 'b', 'fixed')).toBe('b')
    expect(nextDealer(['a', 'b', 'c'], 'b', 'rotate')).toBe('c')
    expect(nextDealer(['a', 'b', 'c'], 'c', 'rotate')).toBe('a')
  })

  it('về ghế đầu khi nhà cái đã rời phòng', () => {
    expect(nextDealer(['a', 'b'], 'x', 'fixed')).toBe('a')
    expect(nextDealer([], 'x', 'rotate')).toBeNull()
  })
})

describe('chơi ngẫu nhiên', () => {
  // Bộ sinh số có hạt giống, để ván lỗi tái hiện được.
  function seeded(seed: number) {
    let s = seed
    return (max: number) => {
      s = (s + 0x6d2b79f5) | 0
      let t = Math.imul(s ^ (s >>> 15), 1 | s)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * max)
    }
  }

  function legalActions(state: RoundState): Action[] {
    const { rules } = state
    const isPlayer = state.phase === 'nha-con'
    const hand = isPlayer ? playerOf(state, state.turn!).cards : state.dealer.cards
    const actions: Action[] = canDraw(hand, rules) ? [draw] : []
    if (isPlayer) {
      if (isOldEnough(hand, rules.playerMin, rules)) actions.push(stand)
    } else if (isOldEnough(hand, rules.dealerMin, rules)) {
      const open = state.players.filter((p) => p.status === 'dan')
      actions.push(checkAll, ...open.map((p) => check(p.playerId)))
    }
    return actions
  }

  it('2000 ván luôn kết thúc, đủ 52 lá và tổng điểm bằng 0', () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const random = seeded(seed)
      let state = startRound({
        dealerId: 'cai',
        players: Array.from({ length: 1 + random(6) }, (_, i) => ({
          playerId: `p${i + 1}`,
          bet: 1 + random(100),
        })),
        deck: shuffle(createDeck(), random),
        rules: DEFAULT_RULES,
      })
      let steps = 0
      while (state.phase !== 'ket-thuc') {
        const actions = legalActions(state)
        expect(actions.length, `ván ${seed} bị kẹt`).toBeGreaterThan(0)
        state = applyAction(state, state.turn!, actions[random(actions.length)]!)
        expect(++steps, `ván ${seed} không dừng`).toBeLessThan(60)
      }
      const all = [...state.deck, ...state.dealer.cards, ...state.players.flatMap((p) => p.cards)]
      expect(new Set(all.map((c) => `${c.rank}-${c.suit}`)).size, `ván ${seed}`).toBe(52)
      expect(state.players.every((p) => p.result !== null), `ván ${seed}`).toBe(true)
      const sum = Object.values(roundDeltas(state)).reduce((a, b) => a + b, 0)
      expect(sum, `ván ${seed}`).toBe(0)
    }
  })
})
