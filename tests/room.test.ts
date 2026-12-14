import { DEFAULT_RULES, parseRules } from '@game/rules.ts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoomCode, isRoomCode, normalizeCode } from '../src/room/code.ts'
import { checkStart, isReady, parseMember, resolveLobby } from '../src/room/lobby.ts'
import { HOST_GRACE_MS, prepareNewRoom, RoomSession, type RoomSnapshot } from '../src/room/session.ts'
import { FakeServer, memoryStore } from './fakeServer.ts'

const CODE = 'TETVUA'

describe('vào phòng', () => {
  let server: FakeServer

  beforeEach(() => {
    vi.useFakeTimers()
    server = new FakeServer(CODE)
  })
  afterEach(() => vi.useRealTimers())

  function join(name: string, { create = false, store = memoryStore() } = {}) {
    if (create) prepareNewRoom(CODE, store)
    const player = { store, snapshot: null as unknown as RoomSnapshot, session: null as unknown as RoomSession }
    player.session = new RoomSession({
      code: CODE,
      profile: { name, avatar: '🍉' },
      connect: server.connect,
      api: server.api,
      store,
      onChange: (snapshot) => (player.snapshot = snapshot),
    })
    return player
  }
  const settle = (ms = 50) => vi.advanceTimersByTime(ms)
  const names = (p: { snapshot: RoomSnapshot }) => p.snapshot.lobby.seats.map((m) => m?.name ?? null)

  it('người tạo làm chủ phòng, người vào sau thấy nhau và có ghế riêng', () => {
    const an = join('An', { create: true })
    settle()
    const binh = join('Bình')
    settle()
    expect(names(an).slice(0, 3)).toEqual(['An', 'Bình', null])
    expect(names(binh)).toEqual(names(an))
    expect(binh.snapshot.phase).toBe('trong-phong')
    expect(binh.snapshot.lobby.host?.name).toBe('An')
  })

  it('mã không có ai thì báo không tìm thấy', () => {
    const an = join('An')
    settle()
    expect(an.snapshot.phase).toBe('dang-tim')
    settle(HOST_GRACE_MS)
    expect(an.snapshot.phase).toBe('khong-tim-thay')
    expect(server.members.size).toBe(0)
  })

  it('nhiều người vào cùng lúc thì không ai trùng ghế, người thứ 8 đứng xem', () => {
    const host = join('P0', { create: true })
    settle()
    const rest = Array.from({ length: 7 }, (_, i) => join(`P${i + 1}`))
    settle(500)
    expect(new Set(names(host)).size).toBe(7)
    expect(names(host)).not.toContain(null)
    expect(host.snapshot.lobby.watching).toHaveLength(1)
    for (const p of rest) expect(names(p)).toEqual(names(host))

    // Có ghế trống thì người đứng xem được vào ngồi.
    rest.find((p) => p.snapshot.self.seat !== null)!.session.leave()
    settle(500)
    expect(host.snapshot.lobby.watching).toHaveLength(0)
    expect(names(host)).not.toContain(null)
  })

  it('đổi được sang ghế trống, không giành được ghế có người', () => {
    const an = join('An', { create: true })
    settle()
    const binh = join('Bình')
    settle()
    binh.session.sit(0)
    settle()
    expect(binh.snapshot.self.seat).toBe(1)
    binh.session.sit(5)
    settle()
    expect(names(an)[5]).toBe('Bình')
    expect(names(an)[1]).toBeNull()
  })

  it('đủ người sẵn sàng thì bắt đầu được; đổi luật thì phải sẵn sàng lại', () => {
    const an = join('An', { create: true })
    settle()
    expect(checkStart(an.snapshot.lobby, null)).toBe('thieu-nguoi')
    const binh = join('Bình')
    settle()
    expect(checkStart(an.snapshot.lobby, null)).toBe('cho-san-sang')
    binh.session.toggleReady()
    settle()
    expect(checkStart(an.snapshot.lobby, null)).toBe('du')

    an.session.setRules({ ...DEFAULT_RULES, turnSeconds: 40 })
    settle()
    expect(binh.snapshot.lobby.claim?.rules.turnSeconds).toBe(40)
    expect(isReady(binh.snapshot.self, binh.snapshot.lobby)).toBe(false)
    expect(checkStart(an.snapshot.lobby, null)).toBe('cho-san-sang')
  })

  it('người thường không sửa được luật', () => {
    const an = join('An', { create: true })
    settle()
    const binh = join('Bình')
    settle()
    binh.session.setRules({ ...DEFAULT_RULES, turnSeconds: 60 })
    settle()
    expect(an.snapshot.lobby.claim?.rules).toEqual(DEFAULT_RULES)
  })

  it('chủ phòng rời thì người vào sớm nhất lên thay và giữ nguyên luật', () => {
    const an = join('An', { create: true })
    settle()
    const binh = join('Bình')
    settle()
    const chi = join('Chi')
    settle()
    an.session.setRules({ ...DEFAULT_RULES, turnSeconds: 40 })
    settle()
    an.session.leave()
    settle(HOST_GRACE_MS + 50)
    for (const p of [binh, chi]) {
      expect(p.snapshot.lobby.host?.name).toBe('Bình')
      expect(p.snapshot.lobby.claim).toMatchObject({ term: 2, rules: { turnSeconds: 40 } })
    }
  })

  it('nhường chủ phòng: người kia nhận ngay, luật và sẵn sàng giữ nguyên', () => {
    const an = join('An', { create: true })
    settle()
    const binh = join('Bình')
    settle()
    const chi = join('Chi')
    settle()
    an.session.setRules({ ...DEFAULT_RULES, turnSeconds: 40 })
    settle()
    binh.session.toggleReady()
    settle()
    an.session.passHost('khong-co-ai')
    chi.session.passHost(chi.snapshot.self.id)
    settle()
    expect(chi.snapshot.lobby.host?.name).toBe('An')

    an.session.passHost(chi.snapshot.self.id)
    settle(500)
    for (const p of [an, binh, chi]) {
      expect(p.snapshot.lobby.host?.name).toBe('Chi')
      expect(p.snapshot.lobby.claim).toMatchObject({ term: 2, heir: null, rules: { turnSeconds: 40 } })
      expect(checkStart(p.snapshot.lobby, null)).toBe('du')
    }
    expect(an.snapshot.self.host).toBeNull()

    // Nhường lại được, và chủ mới rời thì phòng vẫn có chủ.
    chi.session.passHost(an.snapshot.self.id)
    settle(500)
    expect(binh.snapshot.lobby.host?.name).toBe('An')
  })

  it('chủ phòng tải lại trang nhanh thì vẫn là chủ, giữ ghế cũ', () => {
    const an = join('An', { create: true })
    settle()
    const binh = join('Bình')
    settle()
    an.session.sit(4)
    settle()
    an.session.close()
    settle(1500)
    const lai = join('An', { store: an.store })
    settle(HOST_GRACE_MS + 50)
    expect(lai.snapshot.self.seat).toBe(4)
    expect(binh.snapshot.lobby.host?.name).toBe('An')
    expect(names(binh).filter(Boolean)).toHaveLength(2)
  })

  it('chủ cũ quay lại trễ thì nhường chủ mới', () => {
    const an = join('An', { create: true })
    settle()
    const binh = join('Bình')
    settle()
    an.session.close()
    settle(HOST_GRACE_MS + 50)
    const lai = join('An', { store: an.store })
    settle()
    expect(lai.snapshot.self.host).toBeNull()
    expect(lai.snapshot.lobby.host?.name).toBe('Bình')
    expect(binh.snapshot.self.host?.term).toBe(2)
  })

  it('mất mạng thì không giành quyền, có mạng lại thì công bố lại', () => {
    const an = join('An', { create: true })
    settle()
    const binh = join('Bình')
    settle()
    const id = binh.snapshot.self.id
    const handlers = server.clients.get(id)!
    server.drop(id)
    handlers.onMembers(new Map())
    handlers.onConnected(false)
    settle(HOST_GRACE_MS * 2)
    expect(binh.snapshot).toMatchObject({ connected: false, self: { host: null } })
    server.clients.set(id, handlers)
    handlers.onConnected(true)
    settle()
    expect(names(an)).toContain('Bình')
    expect(binh.snapshot.lobby.host?.name).toBe('An')
  })
})

describe('dữ liệu từ máy khác', () => {
  it('bỏ qua dữ liệu hỏng và cắt giá trị vượt mức', () => {
    expect(parseMember('x', null)).toBeNull()
    expect(parseMember('x', { name: '   ', joinedAt: 1 })).toBeNull()
    expect(parseMember('x', { name: 'An' })).toBeNull()
    const member = parseMember('x', {
      name: 'Một cái tên dài quá mức',
      avatar: '<img>',
      joinedAt: 1,
      seat: 99,
      host: { term: 1, rev: 0, rules: { maxBet: 1e9, minBet: 1500, turnSeconds: 'x' } },
    })!
    expect([...member.name].length).toBeLessThanOrEqual(14)
    expect(member).toMatchObject({ avatar: '🍉', seat: null })
    expect(member.host?.rules).toMatchObject({ maxBet: 100_000, minBet: 2000, turnSeconds: 25 })
  })

  it('luật mặc định đọc lại không đổi', () => {
    expect(parseRules(DEFAULT_RULES)).toEqual(DEFAULT_RULES)
    expect(parseRules(null)).toEqual(DEFAULT_RULES)
  })

  it('giành ghế cùng lúc thì mọi máy chọn cùng một người', () => {
    const make = (id: string) => parseMember(id, { name: id, joinedAt: 1, seat: 2, seatedAt: 5 })!
    const [a, b] = [make('a'), make('b')]
    expect(resolveLobby([a, b]).seats[2]?.id).toBe('a')
    expect(resolveLobby([b, a]).seats[2]?.id).toBe('a')
  })
})

describe('mã phòng', () => {
  it('tạo mã hợp lệ và đọc được mã gõ lẫn ký tự thừa', () => {
    for (let i = 0; i < 200; i++) expect(isRoomCode(createRoomCode())).toBe(true)
    expect(normalizeCode(' tet-vua ')).toBe('TETVUA')
    expect(isRoomCode('TETVU')).toBe(false)
  })
})
