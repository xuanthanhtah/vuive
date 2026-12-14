import { DEFAULT_RULES } from '@game/rules.ts'
import type { TableView } from '@table/protocol.ts'
import { expect, it } from 'vitest'
import { soundsFor } from '../src/ui/useSounds.ts'

const A = { rank: 1, suit: 'co' }
const K = { rank: 13, suit: 'co' }
const hidden = [null, null]
const view = (over: object) =>
  ({
    roundNo: 1,
    version: 1,
    phase: 'nha-con',
    turn: 'b',
    rules: DEFAULT_RULES,
    dealer: { playerId: 'cai', cards: hidden },
    players: [
      { playerId: 'a', cards: hidden, status: 'cho', bet: 10, result: null },
      { playerId: 'b', cards: hidden, status: 'cho', bet: 10, result: null },
    ],
    ...over,
  }) as unknown as TableView

const start = view({})

it('chia bài, rồi báo người tới lượt', () => {
  expect(soundsFor(null, start, 'a')).toEqual(['chia'])
  expect(soundsFor(null, start, 'b')).toEqual(['chia', 'luot'])
  expect(soundsFor(start, view({ version: 2, turn: 'a' }), 'a')).toEqual(['luot'])
})

it('tải lại trang giữa ván thì im lặng', () => {
  expect(soundsFor(null, view({ version: 4 }), 'b')).toEqual([])
})

it('rút bài mà vẫn lượt mình thì không báo lượt lại', () => {
  const drawn = view({ version: 2, dealer: { playerId: 'cai', cards: [null, null, null] } })
  expect(soundsFor(start, drawn, 'b')).toEqual(['rut'])
})

it('thắng thua chỉ báo một lần, xì dách có tiếng pháo cho cả bàn', () => {
  const won = view({
    version: 2,
    players: [
      { playerId: 'a', cards: [A, K], status: 'da-xet', bet: 10, result: { outcome: 'thang', delta: 20 } },
      start.players[1],
    ],
  })
  expect(soundsFor(start, won, 'a')).toEqual(['phao', 'thang'])
  expect(soundsFor(start, won, 'b')).toEqual(['phao'])
  expect(soundsFor(won, { ...won, version: 3 }, 'a')).toEqual([])
})
