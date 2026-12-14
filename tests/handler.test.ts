import type { Card } from '@game/cards.ts'
import { DEFAULT_RULES } from '@game/rules.ts'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createHandler } from '@table/handler.ts'
import {
  TIMEOUT_GRACE_MS,
  type TableMessage,
  type TableReply,
} from '@table/protocol.ts'
import { leaveKeyFrom } from '../src/room/code.ts'
import { playerIdOf, secureRandomInt } from '@table/vault.ts'

const ROOM = 'TETVUA'
const ADMIN = 'khoa-cua-chu-game'
const key = (n: number) => String(n).repeat(32)
const ids: string[] = []
beforeAll(async () => {
  for (let i = 0; i < 4; i++) ids.push(await playerIdOf(key(i)))
})

let sent: TableMessage[]
let failPublish: boolean
let clock: number
let handler: (request: Request) => Promise<Response>

beforeEach(() => {
  sent = []
  failPublish = false
  clock = 1_000_000
  handler = createHandler({
    secret: 'x'.repeat(32),
    adminKey: ADMIN,
    now: () => clock,
    publish: async (_room, message) => {
      if (failPublish) throw new Error('mất mạng')
      sent.push(message)
    },
  })
})

async function call(body: object): Promise<TableReply & { error?: string }> {
  const response = await handler(
    new Request('http://x', { method: 'POST', body: JSON.stringify({ room: ROOM, ...body }) }),
  )
  return response.json()
}
/** Người 0 là cái, 1 và 2 là con. */
const start = (extra: object = {}) =>
  call({
    op: 'bat-dau',
    secret: key(0),
    prev: null,
    dealerId: ids[0],
    players: [
      { playerId: ids[1], bet: 10_000 },
      { playerId: ids[2], bet: 20_000 },
    ],
    rules: DEFAULT_RULES,
    ...extra,
  })
const act = (who: number, sealed: string, action: object) =>
  call({ op: 'hanh-dong', secret: key(who), sealed, action })

/** Chia lại tới khi không ai có xì bàng/xì dách. */
async function startPlain(): Promise<TableReply> {
  for (;;) {
    const r = await start()
    if (r.table.view.turn === ids[1] && r.table.view.players.every((p) => p.status !== 'da-xet')) {
      sent = [r.table]
      return r
    }
  }
}

describe('giấu bài', () => {
  it('tin gửi cả phòng chỉ có lá úp; mỗi người chỉ xem được bài mình', async () => {
    const { table } = await startPlain()
    const { view, sealed } = table
    expect(view.dealer.cards).toEqual([null, null])
    for (const p of view.players.filter((p) => p.status !== 'da-xet')) {
      expect(p.cards).toEqual([null, null])
    }
    expect(JSON.stringify(view)).not.toMatch(/deck|"suit"/)
    // Bản niêm phong không chứa chữ nào của bộ bài.
    expect(Buffer.from(sealed, 'base64url').toString('latin1')).not.toMatch(/rank|suit|deck/)

    const hands = await Promise.all(
      [0, 1, 2].map(async (n) => (await call({ op: 'xem', secret: key(n), sealed })).own!),
    )
    const flat = hands.flat().map((c: Card) => `${c.rank}-${c.suit}`)
    expect(new Set(flat).size).toBe(6)
    expect(await call({ op: 'xem', secret: key(3), sealed })).toEqual({ error: 'khong-co-trong-van' })
  })

  it('"xem" không trả kèm bài người khác', async () => {
    const { table } = await startPlain()
    const reply = await call({ op: 'xem', secret: key(1), sealed: table.sealed })
    expect(Object.keys(reply).sort()).toEqual(['own', 'table'])
    expect(JSON.stringify(reply.table.view)).not.toContain('"suit"')
  })

  it('không trả bài vừa rút nếu chưa báo được cả phòng', async () => {
    const { table } = await startPlain()
    failPublish = true
    expect(await act(1, table.sealed, { type: 'rut' })).toEqual({ error: 'khong-gui-duoc' })
  })
})

describe('rời giữa ván', () => {
  const timeout = (who: number, sealed: string, leaveKey: string | null) =>
    call({ op: 'het-gio', secret: key(who), sealed, leaveKey })

  it('giấy ủy quyền của người đang tới lượt thì đánh thay ngay, của người khác thì không', async () => {
    const { table } = await startPlain()
    expect(await timeout(2, table.sealed, null)).toEqual({ error: 'chua-het-gio' })
    expect(await timeout(2, table.sealed, leaveKeyFrom(key(2)))).toEqual({ error: 'chua-het-gio' })
    expect(await timeout(2, table.sealed, ids[1]!)).toEqual({ error: 'chua-het-gio' })
    const done = await timeout(2, table.sealed, leaveKeyFrom(key(1)))
    expect(done.table.view).toMatchObject({ auto: true, prevId: table.view.id })
    expect(done.table.view.turn).not.toBe(ids[1])
  })

  it('giấy ủy quyền không xem được bài, không chọn được nước', async () => {
    const { table } = await startPlain()
    const secret = leaveKeyFrom(key(1))
    expect(await call({ op: 'xem', secret, sealed: table.sealed })).toEqual({ error: 'khong-co-trong-van' })
    expect(await call({ op: 'hanh-dong', secret, sealed: table.sealed, action: { type: 'rut' } })).toEqual({
      error: 'khong-co-trong-van',
    })
  })

  it('người đứng xem báo hết giờ được nhưng không nhận bài nào', async () => {
    const { table } = await startPlain()
    clock += 60_000
    const reply = await timeout(3, table.sealed, null)
    expect(reply.own).toBeNull()
    expect(reply.table.view.auto).toBe(true)
  })
})

describe('chống gian lận', () => {
  it('không đánh thay người khác được', async () => {
    const { table } = await startPlain()
    expect(await act(2, table.sealed, { type: 'rut' })).toEqual({ error: 'chua-toi-luot' })
    expect(await act(0, table.sealed, { type: 'rut' })).toEqual({ error: 'chua-toi-luot' })
    expect(await act(3, table.sealed, { type: 'rut' })).toEqual({ error: 'khong-co-trong-van' })
    // Biết mã công khai cũng không dùng làm khóa được.
    expect(
      await call({ op: 'hanh-dong', secret: ids[1], sealed: table.sealed, action: { type: 'rut' } }),
    ).toEqual({ error: 'khong-co-trong-van' })
  })

  it('không mở được bản bị sửa, sai phòng hoặc khác khóa server', async () => {
    const { sealed } = (await startPlain()).table
    const flipped = sealed.slice(0, 50) + (sealed[50] === 'A' ? 'B' : 'A') + sealed.slice(51)
    const error = { error: 'khong-doc-duoc-van' }
    expect(await act(1, flipped, { type: 'rut' })).toEqual(error)
    expect(await call({ op: 'xem', room: 'KHACAA', secret: key(1), sealed })).toEqual(error)
    const other = createHandler({ secret: 'y'.repeat(32), publish: async () => {} })
    const response = await other(
      new Request('http://x', {
        method: 'POST',
        body: JSON.stringify({ op: 'xem', room: ROOM, secret: key(1), sealed }),
      }),
    )
    expect(await response.json()).toEqual(error)
  })

  it('gửi lại trạng thái cũ chỉ ra đúng lá cũ, cùng mã cũ', async () => {
    const { table } = await startPlain()
    const first = await act(1, table.sealed, { type: 'rut' })
    const again = await act(1, table.sealed, { type: 'rut' })
    expect(again.own).toEqual(first.own)
    expect(again.table.view.id).toBe(first.table.view.id)
    expect(first.table.view.prevId).toBe(table.view.id)
  })

  it('người mở ván không ngồi trong ván thì không nhận bài nào', async () => {
    // Máy của cả phòng chỉ theo ván do chủ phòng mở, xem shouldAccept.
    const reply = await start({ secret: key(3) })
    expect(reply.own).toBeNull()
    expect(reply.table.view.startedBy).toBe(ids[3])
  })
})

describe('diễn biến', () => {
  it('chơi tới hết ván, cộng điểm qua nhiều ván và tổng luôn bằng 0', async () => {
    let prev: string | null = null
    for (let roundNo = 1; roundNo <= 30; roundNo++) {
      // Cược nhỏ nhất, để 30 ván thua hết cũng chưa ai cháy túi.
      let reply = await start({ prev, players: [1, 2].map((n) => ({ playerId: ids[n], bet: 1000 })) })
      expect(reply.table.view.roundNo).toBe(roundNo)
      for (let i = 0; reply.table.view.phase !== 'ket-thuc'; i++) {
        expect(i).toBeLessThan(40)
        const { view, sealed } = reply.table
        const who = ids.indexOf(view.turn!)
        const last = view.phase === 'nha-cai' ? 'xet-het' : 'dan'
        const next = await act(who, sealed, { type: last })
        reply = next.error ? await act(who, sealed, { type: 'rut' }) : next
        expect(reply.error).toBeUndefined()
      }
      const { view, sealed } = reply.table
      expect([...view.dealer.cards, ...view.players.flatMap((p) => p.cards)]).not.toContain(null)
      expect(Object.values(view.money).reduce((a, b) => a + b, 0)).toBe(300_000)
      prev = sealed
    }
    // Server gửi cả phòng đủ số bước.
    expect(sent.length).toBeGreaterThan(30)
  })

  it('chưa xong ván thì không mở ván mới', async () => {
    const { table } = await startPlain()
    expect(await start({ prev: table.sealed })).toEqual({ error: 'van-chua-xong' })
  })

  it('chỉ đánh thay khi thật sự hết giờ, và tính là một bước', async () => {
    const { table } = await startPlain()
    const timeout = () => call({ op: 'het-gio', secret: key(2), sealed: table.sealed })
    clock = table.view.deadline + TIMEOUT_GRACE_MS - 1
    expect(await timeout()).toEqual({ error: 'chua-het-gio' })
    clock += 1
    const reply = await timeout()
    expect(reply.table.view).toMatchObject({ auto: true, version: table.view.version + 1 })
    expect(reply.table.view.players[0]!.status).toBe('dan')
    // Người gọi không thấy bài của người bị đánh thay.
    expect(reply.table.view.players[0]!.cards.every((c) => c === null)).toBe(true)
  })

  it('cái chỉ lật bài khi bắt đầu xét', async () => {
    let reply = await startPlain()
    while (reply.table.view.phase !== 'nha-cai') {
      clock = reply.table.view.deadline + TIMEOUT_GRACE_MS
      reply = await call({ op: 'het-gio', secret: key(0), sealed: reply.table.sealed })
    }
    expect(reply.table.view.dealer.cards).not.toContainEqual(expect.objectContaining({ rank: expect.any(Number) }))
  })
})

describe('yêu cầu sai dạng', () => {
  it.each([
    ['không phải JSON', 'abc'],
    ['mảng', '[]'],
    ['thiếu khóa', JSON.stringify({ op: 'xem', room: ROOM })],
    ['sai mã phòng', JSON.stringify({ op: 'xem', room: '../x', secret: key(1) })],
    ['lệnh lạ', JSON.stringify({ op: 'xoa', room: ROOM, secret: key(1), sealed: 'a' })],
  ])('từ chối %s', async (_, body) => {
    const response = await handler(new Request('http://x', { method: 'POST', body }))
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'yeu-cau-khong-hop-le' })
  })

  it('từ chối cược và nhà cái sai', async () => {
    expect(await start({ players: [{ playerId: ids[1], bet: 'nhiều' }] })).toEqual({ error: 'cuoc-khong-hop-le' })
    expect(await start({ secret: key(1), dealerId: ids[1] })).toEqual({ error: 'trung-nguoi-choi' })
  })
})

it('số ngẫu nhiên nằm trong khoảng và phủ đều', () => {
  const counts = Array<number>(5).fill(0)
  for (let i = 0; i < 5000; i++) counts[secureRandomInt(5)]!++
  expect(Math.min(...counts)).toBeGreaterThan(800)
})

describe('tiền ảo', () => {
  /** Chơi hết ván bằng đánh thay. */
  async function finish(reply: TableReply): Promise<TableReply> {
    while (reply.table.view.phase !== 'ket-thuc') {
      clock = reply.table.view.deadline + TIMEOUT_GRACE_MS
      reply = await call({ op: 'het-gio', secret: key(0), sealed: reply.table.sealed, leaveKey: null })
    }
    return reply
  }
  const give = (sealed: string, extra: object = {}) =>
    call({ op: 'them-tien', secret: key(3), sealed, adminKey: ADMIN, playerId: ids[1], amount: 50_000, ...extra })

  it('chỉ chủ game có khóa mới thêm được tiền, giữa hai ván', async () => {
    const playing = await startPlain()
    expect(await give(playing.table.sealed)).toEqual({ error: 'van-chua-xong' })
    const { table } = await finish(playing)
    for (const adminKey of ['', 'sai', undefined, key(0)]) {
      expect(await give(table.sealed, { adminKey })).toEqual({ error: 'sai-khoa-chu-game' })
    }
    for (const amount of [-1000, 0, 500, 1500, 1e9, '1000']) {
      expect(await give(table.sealed, { amount })).toEqual({ error: 'yeu-cau-khong-hop-le' })
    }
    const before = table.view.money[ids[1]!]!
    const once = await give(table.sealed)
    expect(once.table.view).toMatchObject({
      prevId: table.view.id,
      version: table.view.version + 1,
      gift: { playerId: ids[1], amount: 50_000 },
    })
    const twice = await give(once.table.sealed)
    expect(twice.table.view.money[ids[1]!]).toBe(before + 100_000)
    expect(JSON.stringify(sent)).not.toContain(ADMIN)
    // Ván sau vẫn giữ tiền đã thêm.
    const next = await finish(await start({ prev: twice.table.sealed }))
    expect(Object.values(next.table.view.money).reduce((a, b) => a + b, 0)).toBe(400_000)
  })

  it('chưa đặt khóa chủ game thì không ai thêm được', async () => {
    const { table } = await finish(await startPlain())
    handler = createHandler({ secret: 'x'.repeat(32), now: () => clock, publish: async () => {} })
    expect(await give(table.sealed, { adminKey: '' })).toEqual({ error: 'chua-bat-them-tien' })
  })

  it('không cược quá tiền đang có, hết tiền thì không được chia bài', async () => {
    const rules = { ...DEFAULT_RULES, maxBet: 100_000 }
    const all = { rules, players: [{ playerId: ids[1], bet: 100_000 }] }
    expect(await start({ ...all, players: [{ playerId: ids[1], bet: 1500 }] })).toEqual({ error: 'cuoc-khong-hop-le' })
    let reply = await finish(await start(all))
    while (reply.table.view.money[ids[1]!] === 100_000) reply = await finish(await start(all))
    const money = reply.table.view.money
    // Thưởng x2, x3 cũng không làm ai âm tiền.
    expect([money[ids[0]!], money[ids[1]!]].sort()).toEqual([0, 200_000])
    const broke = money[ids[0]!] === 0 ? 0 : 1
    const other = 1 - broke
    const again = (dealer: number, player: number, bet = 1000) =>
      start({ prev: reply.table.sealed, rules, dealerId: ids[dealer], players: [{ playerId: ids[player], bet }] })
    expect(await again(other, broke)).toEqual({ error: 'khong-du-tien' })
    expect(await again(broke, other)).toEqual({ error: 'khong-du-tien' })
    expect((await again(other, 2)).error).toBeUndefined()
  })
})
