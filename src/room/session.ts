import type { Action } from '@game/round.ts'
import { DEFAULT_RULES, MAX_SEATS, type RuleConfig } from '@game/rules.ts'
import type { ApiErrorCode, TableApi } from '../table/api.ts'
import { TableClient, type TableSnapshot } from '../table/client.ts'
import { createPlayerSecret, leaveKeyFrom, playerIdFrom } from './code.ts'
import {
  checkStart,
  AVATARS,
  clampBet,
  dealerOf,
  dealRequests,
  DEFAULT_BET,
  findSuccessor,
  isReady,
  moneyOf,
  parseMember,
  resolveLobby,
  rulesKey,
  turnOrder,
  type HostClaim,
  type Lobby,
  type Member,
  type Profile,
  type Seated,
} from './lobby.ts'
import { parseSpeech, PHRASES, SPEECH_GAP_MS, type Speech } from './phrases.ts'
import type { ConnectRoom, RoomTransport } from './transport.ts'

/** Chờ bấy lâu không thấy chủ phòng mới coi là đã rời, để chủ phòng kịp tải lại trang. */
export const HOST_GRACE_MS = 4000
/** Chủ phòng đã bấm rời thì chỉ chờ chút cho mọi máy cùng nhận tin. */
export const HOST_LEFT_MS = 300

export interface RoomSnapshot {
  readonly phase: 'dang-tim' | 'trong-phong' | 'khong-tim-thay'
  readonly connected: boolean
  readonly self: Member
  readonly lobby: Lobby
  readonly table: TableSnapshot
  /** Người có bài trong ván nhưng không còn trong phòng. */
  readonly absent: readonly Seated[]
  /** Tên của mọi người từng gặp trong phòng, kể cả người đã rời. */
  nameOf(id: string | null): string
}

/** Lưu trong tab để tải lại trang không mất chỗ. `secret` không bao giờ công bố cho phòng. */
type SavedSelf = Omit<Member, 'id' | 'name' | 'avatar'> & { readonly secret: string }
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const storeKey = (code: string) => `xidanh:phong:${code}`

function newSelf(host: HostClaim | null): SavedSelf {
  return {
    secret: createPlayerSecret(),
    joinedAt: Date.now(),
    seat: null,
    seatedAt: 0,
    readyFor: null,
    bet: DEFAULT_BET,
    wantsDeal: null,
    host,
  }
}

/** Đánh dấu tab này là chủ của một phòng mới. Gọi trước khi mở RoomSession. */
export function prepareNewRoom(code: string, store: Store): void {
  const host = { term: 1, rev: 0, rules: DEFAULT_RULES, heir: null, dealer: null }
  store.setItem(storeKey(code), JSON.stringify(newSelf(host)))
}

function loadSelf(code: string, profile: Profile, store: Store): { self: Member; secret: string } {
  const saved = store.getItem(storeKey(code))
  if (saved) {
    try {
      const { secret, ...data } = JSON.parse(saved) as { secret?: unknown }
      if (typeof secret === 'string') {
        const self = parseMember(playerIdFrom(secret), { ...data, ...profile })
        if (self) return { self, secret }
      }
    } catch {
      // Bản lưu hỏng thì vào phòng như người mới.
    }
  }
  const { secret, ...rest } = newSelf(null)
  return { self: { id: playerIdFrom(secret), ...rest, ...profile }, secret }
}

/** Người rời trước khi mình vào phòng, nên không biết tên. */
function strangerOf(id: string): Member {
  return {
    id,
    name: 'Khách',
    avatar: AVATARS[0],
    joinedAt: 0,
    seat: null,
    seatedAt: 0,
    readyFor: null,
    bet: DEFAULT_BET,
    wantsDeal: null,
    host: null,
  }
}

export interface RoomSessionOptions {
  readonly code: string
  readonly profile: Profile
  readonly connect: ConnectRoom
  readonly api: TableApi
  readonly store: Store
  readonly onChange: (snapshot: RoomSnapshot) => void
  readonly onSpeech?: (speech: Speech) => void
}

/** Một lượt có mặt trong phòng của tab này. */
export class RoomSession {
  private readonly options: RoomSessionOptions
  private readonly transport: RoomTransport
  private readonly table: TableClient
  private readonly secret: string
  private self: Member
  private others: readonly Member[] = []
  /** Lần cuối thấy mỗi người, để vẫn hiện tên khi họ rời giữa ván. */
  private readonly known = new Map<string, Member>()
  private readonly leaveKeys = new Map<string, string>()
  private lastClaim: HostClaim | null = null
  private lastHostId: string | null = null
  private connected = false
  private notFound = false
  private closed = false
  private lastSent = ''
  private readonly lastSpoke = new Map<string, number>()
  private hostTimer: ReturnType<typeof setTimeout> | null = null

  constructor(options: RoomSessionOptions) {
    this.options = options
    const { self, secret } = loadSelf(options.code, options.profile, options.store)
    this.self = self
    this.secret = secret
    this.table = new TableClient({
      room: options.code,
      secret,
      selfId: self.id,
      api: options.api,
      hostId: () => this.resolve().host?.id ?? null,
      rank: () => [this.self.id, ...this.others.map((m) => m.id)].sort().indexOf(this.self.id),
      leaveKeyOf: (id) => this.leaveKeys.get(id),
      onStale: () => this.transport.hello(),
      // Bỏ máy thì nghỉ ván sau, để cả bàn khỏi phải chờ thêm lần nữa.
      onTimedOut: () => {
        this.self = { ...this.self, readyFor: null }
        this.update()
      },
      onChange: () => this.emit(this.resolve()),
    })
    this.transport = options.connect(options.code, this.self.id, {
      onMembers: (raw) => {
        this.others = [...raw]
          .filter(([id]) => id !== this.self.id)
          .flatMap(([id, payload]) => parseMember(id, payload) ?? [])
        for (const member of this.others) this.known.set(member.id, member)
        this.update()
      },
      onConnected: (connected) => {
        this.connected = connected
        // Kết nối lại thì phải công bố lại từ đầu.
        this.lastSent = ''
        this.update()
      },
      onTable: (message, relayed) => this.table.receive(message, relayed),
      onSpeech: (message) => {
        const speech = parseSpeech(message)
        if (speech) this.hear(speech)
      },
      onLeft: (id, leaveKey) => {
        this.leaveKeys.set(id, leaveKey)
        this.table.playerLeft(id)
        // Có thể đã thấy vắng chủ và hẹn giờ dài trước khi tin này tới.
        this.stopHostTimer()
        this.update()
      },
      onHello: () => {
        if (this.table.message) this.transport.relayTable(this.table.message)
      },
    })
  }

  sit(seat: number): void {
    const { seats } = this.resolve()
    if (seat < 0 || seat >= MAX_SEATS || seats[seat]) return
    this.self = { ...this.self, seat, seatedAt: Date.now() }
    this.update()
  }

  toggleReady(): void {
    const lobby = this.resolve()
    const readyFor = isReady(this.self, lobby) ? null : rulesKey(lobby)
    this.self = { ...this.self, readyFor }
    this.update()
  }

  setRules(rules: RuleConfig): void {
    const { host } = this.self
    if (!host) return
    this.self = { ...this.self, host: { ...host, rev: host.rev + 1, rules } }
    this.update()
  }

  /** Nhường quyền chủ phòng. Mình vẫn là chủ tới khi người kia nhận, nên phòng không lúc nào vắng chủ. */
  passHost(heir: string): void {
    const { host } = this.self
    if (!host || !this.others.some((m) => m.id === heir)) return
    // Chủ phòng không cần bấm sẵn sàng; thành người thường thì giữ luôn chỗ ván tới.
    const readyFor = rulesKey(this.resolve())
    this.self = { ...this.self, readyFor, host: { ...host, rev: host.rev + 1, heir } }
    this.update()
  }

  /** Xin làm cái ván tới, hoặc rút lại lời xin. Chủ phòng thì khỏi phải xin. */
  toggleWantsDeal(): void {
    const last = this.table.snapshot.view
    if (!last || last.phase !== 'ket-thuc' || this.self.seat === null) return
    if (this.self.host) return this.giveDeal(this.self.id, last.roundNo)
    const asking = this.self.wantsDeal !== last.roundNo
    this.self = {
      ...this.self,
      wantsDeal: asking ? last.roundNo : null,
      // Xin làm cái tức là muốn chơi ván tới.
      readyFor: asking ? rulesKey(this.resolve()) : this.self.readyFor,
    }
    this.update()
  }

  /** Chủ phòng đồng ý cho người đang xin làm cái ván tới. */
  grantDeal(id: string): void {
    const last = this.table.snapshot.view
    if (last?.phase !== 'ket-thuc') return
    if (dealRequests(this.resolve(), last).some((m) => m.id === id)) this.giveDeal(id, last.roundNo)
  }

  private giveDeal(id: string, after: number): void {
    const { host } = this.self
    if (!host) return
    this.self = { ...this.self, host: { ...host, rev: host.rev + 1, dealer: { after, id } } }
    this.update()
  }

  setBet(bet: number): void {
    this.self = { ...this.self, bet }
    this.update()
  }

  /** Chủ phòng chia bài ván mới. */
  startRound(): void {
    const lobby = this.resolve()
    const last = this.table.snapshot.view
    const check = checkStart(lobby, last)
    if (!this.self.host || !lobby.claim || (check !== 'du' && check !== 'du-mot-phan')) return
    if (last && last.phase !== 'ket-thuc') return
    const dealerId = dealerOf(lobby, last)
    if (!dealerId) return
    const { rules } = lobby.claim
    const players = turnOrder(lobby, last, dealerId).map((m) => ({
      playerId: m.id,
      bet: clampBet(m.bet, rules, moneyOf(last, m.id)),
    }))
    void this.table.start({ dealerId, players, rules })
  }

  /** Chỉ chủ game có khóa mới thêm được; trọng tài là bên kiểm tra khóa. */
  addMoney(playerId: string, amount: number, adminKey: string): Promise<ApiErrorCode | null> {
    return this.table.addMoney(playerId, amount, adminKey)
  }

  act(action: Action): void {
    void this.table.act(action)
  }

  say(index: number): void {
    const phrase = PHRASES[index]
    if (phrase && this.hear({ id: this.self.id, phrase })) this.transport.say(index)
  }

  /** Rời hẳn phòng. Khác với `close`, lần sau vào lại sẽ là người mới. */
  leave(): void {
    this.end(leaveKeyFrom(this.secret))
    this.options.store.removeItem(storeKey(this.options.code))
  }

  /** Nối lại từ đầu, sau khi máy ngủ lâu hoặc vừa có mạng. */
  refresh(): void {
    if (!this.closed) this.transport.refresh()
  }

  close(): void {
    this.end()
  }

  private end(leaveKey?: string): void {
    if (this.closed) return
    this.closed = true
    this.stopHostTimer()
    this.table.close()
    this.transport.close(leaveKey)
  }

  /** Bỏ qua người nói quá dày. */
  private hear(speech: Speech): boolean {
    const now = Date.now()
    if (this.closed || now - (this.lastSpoke.get(speech.id) ?? 0) < SPEECH_GAP_MS) return false
    this.lastSpoke.set(speech.id, now)
    this.options.onSpeech?.(speech)
    return true
  }

  private resolve(): Lobby {
    return resolveLobby([this.self, ...this.others])
  }

  private update(): void {
    if (this.closed || this.notFound) return
    let lobby = this.resolve()

    // Được nhường quyền thì nhận.
    if (lobby.claim && lobby.claim.heir === this.self.id && !this.self.host) {
      const { term, rules, dealer } = lobby.claim
      this.self = { ...this.self, host: { term: term + 1, rev: 0, rules, heir: null, dealer } }
      lobby = this.resolve()
    }

    // Có chủ phòng nhiệm kỳ mới hơn thì nhường quyền.
    if (this.self.host && lobby.host?.id !== this.self.id) {
      this.self = { ...this.self, host: null }
      lobby = this.resolve()
    }
    if (lobby.claim) {
      this.lastClaim = lobby.claim
      this.lastHostId = lobby.host?.id ?? null
    }

    // Chỉ chọn ghế khi đã thấy chủ phòng, tức là đã nhận được danh sách người trong phòng.
    if (this.connected && lobby.host) {
      const lostSeat = this.self.seat === null || lobby.seats[this.self.seat]?.id !== this.self.id
      if (lostSeat) {
        const free = lobby.seats.indexOf(null)
        this.self =
          free === -1
            ? { ...this.self, seat: null }
            : { ...this.self, seat: free, seatedAt: Date.now() }
        lobby = this.resolve()
      }
    }

    if (!this.connected || lobby.host) this.stopHostTimer()
    else this.hostTimer ??= setTimeout(() => this.onHostMissing(), this.hostGrace())

    this.publish()
    this.emit(lobby)
    this.table.lobbyChanged()
  }

  private hostGrace(): number {
    return this.lastHostId !== null && this.leaveKeys.has(this.lastHostId) ? HOST_LEFT_MS : HOST_GRACE_MS
  }

  private onHostMissing(): void {
    this.hostTimer = null
    if (this.others.length === 0 && !this.lastClaim) {
      this.notFound = true
      this.emit(this.resolve())
      this.leave()
      return
    }
    if (findSuccessor([this.self, ...this.others])?.id === this.self.id) {
      const { term, rules, dealer } = this.lastClaim ?? { term: 0, rules: DEFAULT_RULES, dealer: null }
      this.self = { ...this.self, host: { term: term + 1, rev: 0, rules, heir: null, dealer } }
    }
    // Nếu người kế nhiệm không nhận quyền, update() sẽ hẹn giờ kiểm tra lại.
    this.update()
  }

  private stopHostTimer(): void {
    if (this.hostTimer !== null) clearTimeout(this.hostTimer)
    this.hostTimer = null
  }

  private publish(): void {
    const { id: _id, ...payload } = this.self
    const { name: _name, avatar: _avatar, ...rest } = payload
    const saved: SavedSelf = { secret: this.secret, ...rest }
    this.options.store.setItem(storeKey(this.options.code), JSON.stringify(saved))
    if (!this.connected) return
    const text = JSON.stringify(payload)
    if (text === this.lastSent) return
    this.lastSent = text
    this.transport.track(payload)
  }

  private absentPlayers(): Seated[] {
    const view = this.table.snapshot.view
    if (!view) return []
    const present = new Set([this.self.id, ...this.others.map((m) => m.id)])
    return [view.dealer.playerId, ...view.players.map((p) => p.playerId)]
      .filter((id) => !present.has(id))
      .map((id) => ({
        member: this.known.get(id) ?? strangerOf(id),
        gone: this.leaveKeys.has(id) ? 'da-roi' : 'mat-ket-noi',
      }))
  }

  private emit(lobby: Lobby): void {
    this.options.onChange({
      phase: this.notFound ? 'khong-tim-thay' : this.lastClaim ? 'trong-phong' : 'dang-tim',
      connected: this.connected,
      self: this.self,
      lobby,
      table: this.table.snapshot,
      absent: this.absentPlayers(),
      nameOf: (id) => (id !== null && this.known.get(id)?.name) || 'Khách',
    })
  }
}
