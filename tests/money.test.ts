import type { RoundState } from '@game/round.ts'
import { payOut } from '@table/table.ts'
import { expect, it } from 'vitest'
import { deal } from './helpers.ts'

/** Ván đã xong với số tiền ăn thua định sẵn. */
function ended(deltas: number[]): RoundState {
  const round = deal(deltas.map(() => 'K 7'), 'K 8')
  return {
    ...round,
    phase: 'ket-thuc',
    turn: null,
    players: round.players.map((p, i) => ({
      ...p,
      status: 'da-xet',
      result: { outcome: deltas[i]! > 0 ? 'thang' : 'thua', multiplier: 1, delta: deltas[i]! },
    })),
  }
}
const pay = (deltas: number[], money: Record<string, number> = {}) => {
  const paid = payOut(money, ended(deltas))
  return { money: paid.money, deltas: paid.round.players.map((p) => p.result!.delta) }
}

it('đủ tiền thì trả đúng số, người mới bắt đầu từ 100k', () => {
  expect(pay([20_000, -5000]).money).toEqual({ p1: 120_000, p2: 95_000, cai: 85_000 })
})

it('nhà con thua quá số đang có thì chỉ mất hết số đó', () => {
  expect(pay([-30_000], { p1: 4000 })).toEqual({ money: { p1: 0, cai: 104_000 }, deltas: [-4000] })
})

it('cái gom tiền thua rồi mới trả, thiếu thì chia theo tỉ lệ, không mất đồng nào', () => {
  // Có 3k, thu 4k, nợ 10k + 20k.
  const { money, deltas } = pay([10_000, 20_000, -4000], { cai: 3000, p1: 0, p2: 0, p3: 10_000 })
  expect(deltas).toEqual([3000, 4000, -4000])
  expect(money).toEqual({ p1: 3000, p2: 4000, p3: 6000, cai: 0 })
})

it('ván chưa xong thì ví giữ nguyên', () => {
  const money = { p1: 5000 }
  expect(payOut(money, { ...ended([10_000]), phase: 'nha-cai' }).money).toBe(money)
})
