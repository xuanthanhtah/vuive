import type { TableView } from '@table/protocol.ts'
import { playerIdOf, playerIdOfLeaveKey } from '@table/vault.ts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPlayerSecret, leaveKeyFrom, playerIdFrom } from '../src/room/code.ts'
import { checkStart, dealerOf, dealRequests, isBroke, isReady, readyPlayers, seatRound } from '../src/room/lobby.ts'
import { prepareNewRoom, RoomSession, type RoomSnapshot } from '../src/room/session.ts'
import { shouldAccept } from '../src/table/accept.ts'
import { ADMIN_KEY, FakeServer, memoryStore } from './fakeServer.ts'

const CODE = 'TETVUA'

it('mã người chơi ở web và server tính giống nhau', async () => {
  const secret = createPlayerSecret()
  expect(playerIdFrom(secret)).toBe(await playerIdOf(secret))
  expect(playerIdFrom(secret)).toBe(await playerIdOfLeaveKey(leaveKeyFrom(secret)))
})

describe('chơi trong phòng', () => {
  let server: FakeServer
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    server = new FakeServer(CODE)
  })
  afterEach(() => vi.useRealTimers())

  /** Cho mạng giả chạy tới khi yên: không còn yêu cầu dở trong vài nhịp liền. */
  async function settle(ms = 50) {
    await vi.advanceTimersByTimeAsync(ms)
    for (let quiet = 0; quiet < 5; ) {
      await new Promise((r) => setImmediate(r))
      await vi.advanceTimersByTimeAsync(1)
      quiet = server.pending === 0 ? quiet + 1 : 0
    }
  }

  function join(name: string, { create = false, store = memoryStore() } = {}) {
    if (create) prepareNewRoom(CODE, store)
    const player = { store, snap: null as unknown as RoomSnapshot, session: null as unknown as RoomSession }
    player.session = new RoomSession({
      code: CODE,
      profile: { name, avatar: '🍉' },
      connect: server.connect,
      api: server.api,
      store,
      onChange: (s) => (player.snap = s),
    })
    return player
  }
  type Player = ReturnType<typeof join>
  const view = (p: Player) => p.snap.table.view!
  const ownCards = (p: Player) => {
    const { dealer, players } = view(p)
    const id = p.snap.self.id
    return dealer.playerId === id ? dealer.cards : players.find((s) => s.playerId === id)!.cards
  }

  async function room() {
    const an = join('An', { create: true })
    await settle()
    const binh = join('Bình')
    await settle()
    const chi = join('Chi')
    await settle()
    for (const p of [binh, chi]) p.session.toggleReady()
    chi.session.setBet(10_000)
    await settle()
    return [an, binh, chi] as const
  }

  async function finish(players: readonly Player[]) {
    for (let i = 0; view(players[0]!).phase !== 'ket-thuc'; i++) {
      expect(i).toBeLessThan(60)
      const actor = players.find((p) => p.snap.self.id === view(players[0]!).turn)!
      const last = view(actor).phase === 'nha-cai' ? 'xet-het' : 'dan'
      actor.session.act({ type: last })
      await settle()
      if (actor.snap.table.error) {
        actor.session.act({ type: 'rut' })
        await settle()
        expect(actor.snap.table.error).toBeNull()
      }
      for (const p of players) expect(view(p).id).toBe(view(players[0]!).id)
    }
  }

  /** Mở ván tới khi ván không kết thúc ngay vì xì bàng/xì dách. */
  async function startOpen(players: readonly Player[]) {
    do {
      players[0]!.session.startRound()
      await settle()
    } while (view(players[0]!).phase === 'ket-thuc')
  }

  it('ba người chơi nhiều ván, luôn đồng bộ và cộng dồn điểm', async () => {
    const players = await room()
    for (let round = 1; round <= 8; round++) {
      players[0].session.startRound()
      await settle()
      for (const p of players) {
        expect(view(p).roundNo).toBe(round)
        expect(ownCards(p)).not.toContain(null)
      }
      await finish(players)
      const [a, b, c] = players.map((p) => view(p).money)
      expect(b).toEqual(a)
      expect(c).toEqual(a)
      expect(Object.values(a!).reduce((x, y) => x + y, 0)).toBe(300_000)
    }
    expect(view(players[0]).players.map((p) => p.bet)).toEqual([5000, 10_000])
  })

  it('không máy nào thấy bài úp của người khác, khóa riêng không đi qua kênh chung', async () => {
    const players = await room()
    await startOpen(players)
    for (const p of players) {
      const others = [view(p).dealer, ...view(p).players.filter((s) => s.status !== 'da-xet')].filter(
        (s) => s.playerId !== p.snap.self.id,
      )
      for (const seat of others) expect(seat.cards.every((c) => c === null)).toBe(true)
    }
    const wire = server.wire.join('\n')
    for (const p of players) {
      const { secret } = JSON.parse(p.store.getItem(`xidanh:phong:${CODE}`)!)
      expect(secret).toHaveLength(32)
      expect(wire).not.toContain(secret)
    }
  })

  it('tải lại trang giữa ván thì lấy lại được ván và bài của mình', async () => {
    const [an, binh, chi] = await room()
    await startOpen([an, binh, chi])
    const before = ownCards(chi)
    chi.session.close()
    await settle()
    const lai = join('Chi', { store: chi.store })
    await settle()
    expect(view(lai).id).toBe(view(an).id)
    expect(ownCards(lai)).toEqual(before)
  })

  it('người bỏ máy bị đánh thay, ván vẫn tới cuối', async () => {
    const players = await room()
    await startOpen(players)
    for (let i = 0; i < 6 && view(players[0]).phase !== 'ket-thuc'; i++) await settle(33_000)
    for (const p of players) expect(view(p).phase).toBe('ket-thuc')
  })

  it('người vào giữa ván chỉ xem, ván sau mới được chia bài', async () => {
    const players = await room()
    await startOpen(players)
    const dung = join('Dung')
    await settle()
    expect(view(dung).id).toBe(view(players[0]).id)
    expect(view(dung).players).toHaveLength(2)
    await finish(players)
    dung.session.toggleReady()
    await settle()
    players[0].session.startRound()
    await settle()
    expect(view(dung).players).toHaveLength(3)
    expect(ownCards(dung)).not.toContain(null)
  })

  it('cái xoay vòng', async () => {
    const [an, binh, chi] = await room()
    an.session.setRules({ ...an.snap.lobby.claim!.rules, dealerMode: 'rotate' })
    await settle()
    for (const p of [binh, chi]) p.session.toggleReady()
    await settle()
    for (const dealer of [an, binh, chi, an]) {
      an.session.startRound()
      await settle()
      expect(view(an).dealer.playerId).toBe(dealer.snap.self.id)
      await finish([an, binh, chi])
    }
  })

  it('một cái một con là chơi được', async () => {
    const an = join('An', { create: true })
    await settle()
    expect(checkStart(an.snap.lobby, null)).toBe('thieu-nguoi')
    const binh = join('Bình')
    await settle()
    binh.session.toggleReady()
    await settle()
    expect(checkStart(an.snap.lobby, null)).toBe('du')
    for (let round = 1; round <= 3; round++) {
      an.session.startRound()
      await settle()
      expect(view(binh).roundNo).toBe(round)
      expect(view(binh).players).toHaveLength(1)
      await finish([an, binh])
    }
  })

  it('cháy túi thì nghỉ, được chủ game thêm tiền thì chơi lại, chủ phòng vẫn chia được cho người khác', async () => {
    const players = await room()
    const [an, binh, chi] = players
    an.session.setRules({ ...an.snap.lobby.claim!.rules, maxBet: 100_000 })
    await settle()
    for (const p of [binh, chi]) p.session.setBet(100_000)
    let poor: Player | undefined
    while (!poor) {
      for (const p of [binh, chi]) if (!isReady(p.snap.self, p.snap.lobby)) p.session.toggleReady()
      await settle()
      an.session.startRound()
      await settle()
      await finish(players)
      poor = players.find((p) => view(an).money[p.snap.self.id] === 0)
    }
    const id = poor.snap.self.id
    const rich = players.filter((p) => !isBroke(an.snap.lobby, view(an), p.snap.self.id))
    expect(readyPlayers(an.snap.lobby, view(an)).map((m) => m.id)).not.toContain(id)
    if (rich.length === 2) {
      an.session.startRound()
      await settle()
      const { dealer, players: seats, phase } = view(poor)
      expect([dealer.playerId, ...seats.map((s) => s.playerId)]).not.toContain(id)
      if (phase !== 'ket-thuc') await finish(rich)
    }

    expect(await chi.session.addMoney(id, 50_000, 'khoa-sai-khoa-sai')).toBe('sai-khoa-chu-game')
    const before = view(an).money[id]!
    expect(await chi.session.addMoney(id, 50_000, ADMIN_KEY)).toBeNull()
    await settle()
    for (const p of players) {
      expect(view(p).money[id]).toBe(before + 50_000)
      expect(isBroke(p.snap.lobby, view(p), id)).toBe(false)
    }
    expect(server.wire.join()).not.toContain(ADMIN_KEY)
  })

  it('xin làm cái: chủ phòng đồng ý thì làm cái ván tới và giữ cái', async () => {
    const [an, binh, chi] = await room()
    const players = [an, binh, chi] as const
    const deal = async () => {
      an.session.startRound()
      await settle()
      return view(an).dealer.playerId
    }
    binh.session.toggleWantsDeal() // Chưa chơi ván nào thì chưa xin được.
    expect(binh.snap.self.wantsDeal).toBeNull()
    await startOpen(players)
    await finish(players)

    binh.session.toggleWantsDeal()
    await settle()
    expect(dealRequests(an.snap.lobby, view(an)).map((m) => m.name)).toEqual(['Bình'])
    // Không phải chủ phòng thì không duyệt được, không xin thì không được duyệt.
    chi.session.grantDeal(binh.snap.self.id)
    an.session.grantDeal(chi.snap.self.id)
    await settle()
    expect(dealerOf(an.snap.lobby, view(an))).toBe(an.snap.self.id)

    an.session.grantDeal(binh.snap.self.id)
    await settle()
    for (const p of players) {
      expect(dealerOf(p.snap.lobby, view(p))).toBe(binh.snap.self.id)
      expect(dealRequests(p.snap.lobby, view(p))).toEqual([])
      expect(isReady(p.snap.self, p.snap.lobby) || p === an).toBe(true)
    }
    expect(await deal()).toBe(binh.snap.self.id)
    await finish(players)
    // Lời xin cũ hết hiệu lực, Bình giữ cái.
    expect(dealRequests(an.snap.lobby, view(an))).toEqual([])
    expect(await deal()).toBe(binh.snap.self.id)
    await finish(players)
    // Chủ phòng tự lấy cái.
    an.session.toggleWantsDeal()
    await settle()
    expect(await deal()).toBe(an.snap.self.id)
  })

  it('chưa đủ người sẵn sàng hoặc không phải chủ phòng thì không chia được', async () => {
    const [an, binh, chi] = await room()
    binh.session.startRound()
    for (const p of [binh, chi]) p.session.toggleReady()
    await settle()
    an.session.startRound()
    await settle()
    expect(an.snap.table.view).toBeNull()
  })

  it('một người chưa sẵn sàng thì nghỉ ván, không làm kẹt cả bàn', async () => {
    const [an, binh, chi] = await room()
    chi.session.toggleReady()
    await settle()
    an.session.startRound()
    await settle()
    expect(view(an).players.map((p) => p.playerId)).toEqual([binh.snap.self.id])
    expect(view(chi).id).toBe(view(an).id)
  })

  /** Mở ván mới tới khi người này đang tới lượt. */
  async function startTurnOf(players: readonly Player[], player: Player) {
    for (;;) {
      await startOpen(players)
      if (view(players[0]!).turn === player.snap.self.id) return
      await finish(players)
    }
  }

  it('nhà con rời khi tới lượt thì được đánh thay ngay, tên và bài vẫn ở trên bàn', async () => {
    const [an, binh, chi] = await room()
    await startTurnOf([an, binh, chi], binh)
    const id = binh.snap.self.id
    binh.session.leave()
    await settle(2000)
    expect(view(an).turn).not.toBe(id)
    expect(view(an).auto).toBe(true)
    expect(view(chi).id).toBe(view(an).id)
    expect(an.snap.absent).toMatchObject([{ member: { name: 'Bình' }, gone: 'da-roi' }])
    const seats = seatRound(an.snap.lobby, [id], an.snap.absent, an.snap.self.id)
    expect(seats.filter((s) => s?.member.id === id)).toHaveLength(1)
    await finish([an, chi])
    expect(view(an).money).toHaveProperty(id)
    expect(an.snap.nameOf(id)).toBe('Bình')
  })

  it('người rời trước khi tới lượt cũng không bắt cả bàn chờ', async () => {
    const [an, binh, chi] = await room()
    await startTurnOf([an, binh, chi], binh)
    const id = chi.snap.self.id
    chi.session.leave()
    await settle(500)
    expect(view(an).turn).toBe(binh.snap.self.id)
    for (let i = 0; i < 5 && view(an).turn === binh.snap.self.id; i++) {
      binh.session.act({ type: 'dan' })
      await settle()
      if (binh.snap.table.error) binh.session.act({ type: 'rut' })
      await settle()
    }
    await settle(2000)
    expect([id, binh.snap.self.id]).not.toContain(view(an).turn)
  })

  it('chủ phòng kiêm nhà cái rời: ván được xét nốt, người kế làm chủ và chia ván mới', async () => {
    const [an, binh, chi] = await room()
    await startTurnOf([an, binh, chi], binh)
    an.session.leave()
    await settle(1000)
    expect(binh.snap.lobby.host?.name).toBe('Bình')
    expect(chi.snap.lobby.host?.name).toBe('Bình')
    // Luật không đổi nên Chi vẫn sẵn sàng.
    expect(isReady(chi.snap.self, chi.snap.lobby)).toBe(true)

    for (let i = 0; i < 8 && view(binh).phase !== 'ket-thuc'; i++) {
      const actor = [binh, chi].find((p) => p.snap.self.id === view(binh).turn)
      if (actor) actor.session.act({ type: 'dan' })
      await settle(2000)
      if (actor?.snap.table.error) {
        actor.session.act({ type: 'rut' })
        await settle()
      }
    }
    expect(view(binh).phase).toBe('ket-thuc')
    const before = view(binh).roundNo
    binh.session.startRound()
    await settle()
    for (const p of [binh, chi]) {
      expect(view(p).roundNo).toBe(before + 1)
      expect(view(p).dealer.playerId).toBe(binh.snap.self.id)
    }
  })

  it('tắt máy không bấm rời thì chờ hết giờ mới đánh thay', async () => {
    const [an, binh, chi] = await room()
    await startTurnOf([an, binh, chi], binh)
    binh.session.close()
    await settle(5000)
    expect(view(an).turn).toBe(binh.snap.self.id)
    expect(an.snap.absent).toMatchObject([{ gone: 'mat-ket-noi' }])
    await settle(30_000)
    expect(view(an).turn).not.toBe(binh.snap.self.id)
    expect(view(chi).id).toBe(view(an).id)
  })

  it('bỏ máy tới hết giờ thì tự nghỉ ván sau', async () => {
    const [an, binh, chi] = await room()
    await startTurnOf([an, binh, chi], binh)
    await settle(30_000)
    expect(view(an).auto).toBe(true)
    expect(isReady(binh.snap.self, binh.snap.lobby)).toBe(false)
    expect(isReady(chi.snap.self, chi.snap.lobby)).toBe(true)
  })

  it('mất mạng qua vài bước rồi nối lại thì bắt kịp ván', async () => {
    const [an, binh, chi] = await room()
    await startTurnOf([an, binh, chi], binh)
    const id = chi.snap.self.id
    const handlers = server.clients.get(id)!
    server.drop(id)
    handlers.onConnected(false)
    await settle(30_000)
    expect(view(an).version).toBeGreaterThan(1)
    chi.session.refresh()
    await settle(3000)
    expect(chi.snap.connected).toBe(true)
    expect(view(chi).id).toBe(view(an).id)
    expect(ownCards(chi)).not.toContain(null)
  })
})

describe('chọn trạng thái', () => {
  const view = (over: Partial<TableView>) =>
    ({ roundNo: 1, version: 3, id: 'c', prevId: 'b', auto: false, startedBy: 'chu', ...over }) as TableView
  const ctx = { relayed: false, hostId: 'chu' }
  const current = view({})

  it('nhận bước nối tiếp, bỏ bước cũ và nhánh khác', () => {
    expect(shouldAccept(current, view({ version: 4, id: 'd', prevId: 'c' }), ctx)).toBe(true)
    expect(shouldAccept(current, view({ version: 4, id: 'x', prevId: 'khac' }), ctx)).toBe(false)
    // Gửi lại trạng thái cũ để đổi nước đi.
    expect(shouldAccept(current, view({ version: 3, id: 'x' }), ctx)).toBe(false)
    expect(shouldAccept(current, view({ version: 2 }), ctx)).toBe(false)
  })

  it('lỡ tin thì nhảy tới bản mới hơn', () => {
    expect(shouldAccept(current, view({ version: 5, prevId: 'd' }), ctx)).toBe(true)
  })

  it('người chơi bấm kịp thì thắng máy báo hết giờ, không ngược lại', () => {
    expect(shouldAccept(view({ auto: true }), view({ id: 'x' }), ctx)).toBe(true)
    expect(shouldAccept(current, view({ id: 'x', auto: true }), ctx)).toBe(false)
  })

  it('chỉ chủ phòng mở được ván mới', () => {
    const next = view({ roundNo: 2, version: 1 })
    expect(shouldAccept(current, next, ctx)).toBe(true)
    expect(shouldAccept(current, { ...next, startedBy: 'la' }, ctx)).toBe(false)
    expect(shouldAccept(null, { ...next, startedBy: 'la' }, ctx)).toBe(false)
    expect(shouldAccept(null, { ...next, startedBy: 'chu-cu' }, { ...ctx, relayed: true })).toBe(true)
    expect(shouldAccept(view({ roundNo: 2 }), view({ version: 9 }), ctx)).toBe(false)
  })
})
