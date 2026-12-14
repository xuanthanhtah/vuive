import { nextDealer } from '@game/round.ts'
import type { TableView } from '@table/protocol.ts'
import { BET_LIMIT, MAX_SEATS, MIN_SEATS, MONEY_STEP, parseRules, START_MONEY, type RuleConfig } from '@game/rules.ts'

export const AVATARS = ['🍉', '🧧', '🌼', '🐐', '🦁', '🥥', '🍊', '🐉', '🪭', '🥭'] as const
export const MAX_NAME = 14
export const DEFAULT_BET = 5000

export interface Profile {
  readonly name: string
  readonly avatar: string
}

/** Quyền chủ phòng. Mỗi lần đổi chủ thì `term` tăng, mỗi lần sửa luật thì `rev` tăng. */
export interface HostClaim {
  readonly term: number
  readonly rev: number
  readonly rules: RuleConfig
  /** Người được chủ phòng nhường quyền. Người đó tự nhận bằng nhiệm kỳ mới. */
  readonly heir: string | null
  /** Người được chủ phòng cho làm cái ở ván ngay sau ván `after`. */
  readonly dealer: { readonly after: number; readonly id: string } | null
}

/** Những gì mỗi người tự công bố về mình qua Presence. */
export interface Member extends Profile {
  readonly id: string
  readonly joinedAt: number
  readonly seat: number | null
  readonly seatedAt: number
  /** Khóa luật mà người này đã đồng ý; luật đổi thì tự hết sẵn sàng. */
  readonly readyFor: string | null
  readonly bet: number
  /** Số của ván vừa xong, nếu người này xin làm cái ván kế. Sang ván mới thì tự hết hiệu lực. */
  readonly wantsDeal: number | null
  readonly host: HostClaim | null
}

export interface Lobby {
  readonly host: Member | null
  readonly claim: HostClaim | null
  readonly seats: readonly (Member | null)[]
  readonly watching: readonly Member[]
}

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export function cleanName(name: string): string {
  return [...name.replace(/\s+/g, ' ').trim()].slice(0, MAX_NAME).join('')
}

/** Dữ liệu Presence đến từ máy khác nên phải kiểm tra trước khi dùng. */
export function parseMember(id: string, raw: unknown): Member | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const name = typeof r.name === 'string' ? cleanName(r.name) : ''
  if (!name || !isCount(r.joinedAt)) return null
  const claim = r.host as Record<string, unknown> | null | undefined
  const dealer = claim?.dealer as Record<string, unknown> | null | undefined
  return {
    id,
    name,
    avatar: AVATARS.find((a) => a === r.avatar) ?? AVATARS[0],
    joinedAt: r.joinedAt,
    seat: isCount(r.seat) && r.seat < MAX_SEATS ? r.seat : null,
    seatedAt: isCount(r.seatedAt) ? r.seatedAt : 0,
    readyFor: typeof r.readyFor === 'string' ? r.readyFor : null,
    bet: isCount(r.bet) && r.bet > 0 && r.bet % MONEY_STEP === 0 ? Math.min(r.bet, BET_LIMIT) : DEFAULT_BET,
    wantsDeal: isCount(r.wantsDeal) ? r.wantsDeal : null,
    host:
      claim && isCount(claim.term) && isCount(claim.rev)
        ? {
            term: claim.term,
            rev: claim.rev,
            rules: parseRules(claim.rules),
            heir: typeof claim.heir === 'string' ? claim.heir : null,
            dealer:
              dealer && isCount(dealer.after) && typeof dealer.id === 'string'
                ? { after: dealer.after, id: dealer.id }
                : null,
          }
        : null,
  }
}

const byId = (a: Member, b: Member) => (a.id < b.id ? -1 : 1)

/**
 * Suy ra phòng chờ từ danh sách thành viên. Mọi máy chạy cùng phép tính này nên
 * cùng ra một kết quả, kể cả khi hai người giành một ghế.
 */
export function resolveLobby(members: readonly Member[]): Lobby {
  const host =
    members
      .filter((m) => m.host)
      .sort((a, b) => b.host!.term - a.host!.term || byId(a, b))[0] ?? null
  const seats = Array.from(
    { length: MAX_SEATS },
    (_, seat) =>
      members
        .filter((m) => m.seat === seat)
        .sort((a, b) => a.seatedAt - b.seatedAt || byId(a, b))[0] ?? null,
  )
  return {
    host,
    claim: host?.host ?? null,
    seats,
    watching: members.filter((m) => !seats.includes(m)).sort((a, b) => a.joinedAt - b.joinedAt),
  }
}

/** Người lên thay khi chủ phòng rời đi: ai vào sớm nhất. */
export function findSuccessor(members: readonly Member[]): Member | null {
  return [...members].sort((a, b) => a.joinedAt - b.joinedAt || byId(a, b))[0] ?? null
}

/** Theo nội dung luật, nên đổi chủ phòng mà luật giữ nguyên thì không phải sẵn sàng lại. */
export function rulesKey(lobby: Lobby): string | null {
  return lobby.claim && JSON.stringify(lobby.claim.rules)
}

export function isReady(member: Member, lobby: Lobby): boolean {
  return member.readyFor !== null && member.readyFor === rulesKey(lobby)
}

type LastRound = Pick<TableView, 'roundNo' | 'dealer' | 'money'>

/** Tiền còn lại theo ván gần nhất. Người chưa chơi ván nào còn nguyên số ban đầu. */
export function moneyOf(last: Pick<TableView, 'money'> | null, id: string): number {
  return last?.money[id] ?? START_MONEY
}

/** Không đủ mức cược nhỏ nhất thì phải nghỉ, chờ chủ game thêm tiền. */
export function isBroke(lobby: Lobby, last: Pick<TableView, 'money'> | null, id: string): boolean {
  return moneyOf(last, id) < (lobby.claim?.rules.minBet ?? MONEY_STEP)
}

/**
 * Những người sẽ được chia bài, theo thứ tự ghế. Chủ phòng là người bấm chia nên không cần
 * sẵn sàng; ai chưa sẵn sàng hoặc hết tiền thì nghỉ ván đó.
 */
export function readyPlayers(lobby: Lobby, last: LastRound | null): Member[] {
  return lobby.seats.filter(
    (m) => m !== null && !isBroke(lobby, last, m.id) && (m.id === lobby.host?.id || isReady(m, lobby)),
  ) as Member[]
}

export type StartCheck = 'du' | 'du-mot-phan' | 'thieu-nguoi' | 'cho-san-sang'

/** Một nhà cái và ít nhất một nhà con là chơi được. */
export function checkStart(lobby: Lobby, last: LastRound | null): StartCheck {
  const seated = lobby.seats.filter((m) => m !== null)
  if (seated.length < MIN_SEATS || !seated.some((m) => m.id === lobby.host?.id)) {
    return 'thieu-nguoi'
  }
  const ready = readyPlayers(lobby, last).length
  if (ready === seated.length) return 'du'
  return ready >= MIN_SEATS ? 'du-mot-phan' : 'cho-san-sang'
}

/** Chủ phòng đã chọn người làm cái ván tới, và người đó vẫn sẵn sàng. */
export function isDealGranted(lobby: Lobby, last: LastRound | null): boolean {
  const granted = lobby.claim?.dealer
  return !!granted && granted.after === last?.roundNo && dealerOf(lobby, last) === granted.id
}

/** Những người đang xin làm cái. Duyệt một người rồi thì coi như xong. */
export function dealRequests(lobby: Lobby, last: LastRound | null): Member[] {
  if (!last || isDealGranted(lobby, last)) return []
  const next = dealerOf(lobby, last)
  return lobby.seats.filter(
    (m) => m !== null && m.wantsDeal === last.roundNo && m.id !== next && !isBroke(lobby, last, m.id),
  ) as Member[]
}

/**
 * Nhà cái ván tới. Ai xin và được chủ phòng đồng ý thì làm. Ván đầu, hoặc khi cái cũ đã rời hay nghỉ, thì chủ phòng làm cái.
 * Xoay vòng thì tới người kế tiếp đang sẵn sàng.
 */
export function dealerOf(lobby: Lobby, last: LastRound | null): string | null {
  const lastDealerId = last?.dealer.playerId ?? null
  const eligible = new Set(readyPlayers(lobby, last).map((m) => m.id))
  const hostId = lobby.host?.id ?? null
  // Chủ phòng hết tiền thì người sẵn sàng đầu tiên làm cái thay.
  const fallback = hostId !== null && eligible.has(hostId) ? hostId : ([...eligible][0] ?? hostId)
  const seated = lobby.seats.flatMap((m) => (m ? [m.id] : []))
  const granted = lobby.claim?.dealer
  if (granted && granted.after === last?.roundNo && eligible.has(granted.id)) return granted.id
  if (!lastDealerId || !seated.includes(lastDealerId)) return fallback
  if (lobby.claim?.rules.dealerMode !== 'rotate') {
    return eligible.has(lastDealerId) ? lastDealerId : fallback
  }
  let next = nextDealer(seated, lastDealerId, 'rotate')
  while (next && next !== lastDealerId && !eligible.has(next)) {
    next = nextDealer(seated, next, 'rotate')
  }
  return next && eligible.has(next) ? next : fallback
}

/** Các nhà con theo thứ tự lượt, bắt đầu từ người kế nhà cái. */
export function turnOrder(lobby: Lobby, last: LastRound | null, dealerId: string): Member[] {
  const players = readyPlayers(lobby, last)
  const start = players.findIndex((m) => m.id === dealerId)
  return [...players.slice(start + 1), ...players.slice(0, Math.max(start, 0))]
}

/** Một người trên chiếu: đang có mặt, hoặc đã rời nhưng bài vẫn còn trong ván. */
export interface Seated {
  readonly member: Member
  readonly gone: 'da-roi' | 'mat-ket-noi' | null
}

/** Ghép những người đã rời giữa ván vào chỗ cũ của họ, để bàn vẫn đủ bài. */
export function seatRound(
  lobby: Lobby,
  roundIds: readonly string[],
  absent: readonly Seated[],
  selfId: string,
): (Seated | null)[] {
  const seats: (Seated | null)[] = lobby.seats.map((member) => member && { member, gone: null })
  for (const ghost of absent) {
    const old = ghost.member.seat
    // Hết ghế trống thì tạm che người không có bài trong ván này.
    const bystander = seats.findIndex(
      (s) => s !== null && s.member.id !== selfId && !roundIds.includes(s.member.id),
    )
    const spot = old !== null && !seats[old] ? old : seats.includes(null) ? seats.indexOf(null) : bystander
    if (spot !== -1) seats[spot] = ghost
  }
  return seats
}

/** Luật phòng và tiền có thể đổi sau khi đặt cược, nên kéo mức cược về khoảng cho phép. */
export function clampBet(bet: number, rules: RuleConfig, money: number): number {
  const affordable = Math.floor(money / MONEY_STEP) * MONEY_STEP
  return Math.max(rules.minBet, Math.min(rules.maxBet, affordable, bet))
}
