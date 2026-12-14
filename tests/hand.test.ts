import { createDeck, shuffle } from '@game/cards.ts'
import { canDraw, evaluateHand, isOldEnough, settle } from '@game/hand.ts'
import { DEFAULT_RULES } from '@game/rules.ts'
import { describe, expect, it } from 'vitest'
import { cards } from './helpers.ts'

const evaluate = (text: string) => evaluateHand(cards(text), DEFAULT_RULES)

describe('bộ bài', () => {
  it('có 52 lá khác nhau và giữ nguyên sau khi xáo', () => {
    const deck = createDeck()
    const key = (c: { rank: number; suit: string }) => `${c.rank}-${c.suit}`
    const shuffled = shuffle(deck, (max) => Math.floor(Math.random() * max))
    expect(new Set(deck.map(key)).size).toBe(52)
    expect(shuffled.map(key).sort()).toEqual(deck.map(key).sort())
  })
})

describe('tính điểm', () => {
  it.each([
    ['A A', 'xi-bang', 21],
    ['A 10', 'xi-dach', 21],
    ['J A', 'xi-dach', 21],
    ['A Q', 'xi-dach', 21],
    ['A K', 'xi-dach', 21],
    ['A 9', 'thuong', 20],
    ['A 5', 'thuong', 16],
    ['K Q', 'thuong', 20],
    // 3 lá: Át là 11, 10 hoặc 1
    ['A 2 8', 'thuong', 21],
    ['A 4 7', 'thuong', 21],
    ['A 5 K', 'thuong', 16],
    ['A A 9', 'thuong', 21],
    ['A A A', 'thuong', 21],
    ['A J K', 'thuong', 21],
    // Từ 4 lá: Át chỉ là 1
    ['A 2 3 4', 'thuong', 10],
    ['A A 8 10', 'thuong', 20],
    // Quắc và ngũ linh
    ['K Q 2', 'quac', 22],
    ['K J Q', 'quac', 30],
    ['2 3 4 5 6', 'ngu-linh', 20],
    ['A 2 3 5 K', 'ngu-linh', 21],
    ['A A 2 2 3', 'ngu-linh', 9],
    ['2 3 4 5 8', 'quac', 22],
  ])('%s là %s, %i điểm', (text, kind, total) => {
    expect(evaluate(text)).toEqual({ kind, total })
  })

  it('đổi được số lá mà Át bắt đầu tính 1', () => {
    expect(evaluateHand(cards('A 2 8'), { ...DEFAULT_RULES, aceLowFrom: 3 }).total).toBe(11)
  })
})

describe('rút và đủ tuổi', () => {
  it('không rút được khi đã quắc hoặc đủ 5 lá', () => {
    expect(canDraw(cards('K Q 2'), DEFAULT_RULES)).toBe(false)
    expect(canDraw(cards('A A 2 2 3'), DEFAULT_RULES)).toBe(false)
    expect(canDraw(cards('K Q'), DEFAULT_RULES)).toBe(true)
  })

  it.each([
    ['K 5', 16, false],
    ['K 6', 16, true],
    ['K 4', 15, false],
    ['K 5', 15, true],
    ['K Q 2', 16, true],
    ['A A 2 2 3', 16, true],
  ])('%s với mức %i: %s', (text, minimum, expected) => {
    expect(isOldEnough(cards(text), minimum, DEFAULT_RULES)).toBe(expected)
  })
})

describe('so bài với nhà cái', () => {
  it.each([
    ['A A', 'A K', 'thang', 3],
    ['A K', 'A A', 'thua', 3],
    ['A K', '10 4 7', 'thang', 2],
    ['10 4 7', 'A K', 'thua', 2],
    ['A K', '2 3 4 5 6', 'thang', 2],
    ['2 3 4 5 6', 'K 4 7', 'thang', 2],
    ['K 4 7', '2 3 4 5 6', 'thua', 2],
    ['K Q', 'K 9', 'thang', 1],
    ['K 8', 'K 9', 'thua', 1],
    ['K 6', 'K Q 2', 'thang', 1],
    ['K Q 2', 'K 6', 'thua', 1],
    ['K Q 2', '2 3 4 5 6', 'thua', 2],
    // Hòa
    ['K 9', 'Q 9', 'hoa', 0],
    ['K Q 2', 'K Q J', 'hoa', 0],
    ['A A', 'A A', 'hoa', 0],
    ['A K', 'A 10', 'hoa', 0],
    ['2 3 4 5 6', 'A A 2 2 3', 'hoa', 0],
  ])('con [%s] gặp cái [%s]: %s x%i', (player, dealer, outcome, multiplier) => {
    expect(settle(evaluate(player), evaluate(dealer), DEFAULT_RULES)).toEqual({
      outcome,
      multiplier,
    })
  })
})
