import type { TableMessage, TableView } from '@table/protocol.ts'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string'
const isInt = (v: unknown): v is number => Number.isSafeInteger(v)

function isCards(v: unknown): boolean {
  return (
    Array.isArray(v) &&
    v.length >= 2 &&
    v.length <= 5 &&
    v.every((c) => c === null || (isRecord(c) && isInt(c.rank) && isText(c.suit)))
  )
}

/** Kênh phòng là kênh công khai nên phải kiểm tra dạng tin trước khi đưa lên giao diện. */
export function parseTableMessage(raw: unknown, room: string): TableMessage | null {
  if (!isRecord(raw) || !isText(raw.sealed) || !isRecord(raw.view)) return null
  const v = raw.view
  const valid =
    v.room === room &&
    isInt(v.roundNo) &&
    isInt(v.version) &&
    isText(v.id) &&
    (v.prevId === null || isText(v.prevId)) &&
    typeof v.auto === 'boolean' &&
    isText(v.startedBy) &&
    ['nha-con', 'nha-cai', 'ket-thuc'].includes(v.phase as string) &&
    (v.turn === null || isText(v.turn)) &&
    isRecord(v.rules) &&
    isRecord(v.rules.multipliers) &&
    isRecord(v.dealer) &&
    isText(v.dealer.playerId) &&
    isCards(v.dealer.cards) &&
    Array.isArray(v.players) &&
    v.players.every(
      (p) =>
        isRecord(p) &&
        isText(p.playerId) &&
        isInt(p.bet) &&
        isCards(p.cards) &&
        ['cho', 'dan', 'da-xet'].includes(p.status as string) &&
        (p.result === null || (isRecord(p.result) && isInt(p.result.delta))),
    ) &&
    isRecord(v.money) &&
    Object.values(v.money).every(isInt) &&
    (v.gift === null || (isRecord(v.gift) && isText(v.gift.playerId) && isInt(v.gift.amount))) &&
    isInt(v.deadline) &&
    isInt(v.now)
  return valid ? (raw as unknown as TableMessage) : null
}

/**
 * Có nhận trạng thái mới không. Mọi máy cùng dùng quy tắc này, nên người gửi lại
 * trạng thái cũ để chọn nước khác sẽ bị cả phòng bỏ qua.
 */
export function shouldAccept(
  current: TableView | null,
  next: TableView,
  { relayed, hostId }: { relayed: boolean; hostId: string | null },
): boolean {
  const newRound = current === null || next.roundNo > current.roundNo
  if (newRound) {
    // Chỉ chủ phòng được mở ván. Tin do người khác gửi lại có thể là ván của chủ phòng cũ.
    return relayed || next.version > 1 || hostId === null || next.startedBy === hostId
  }
  if (next.roundNo < current.roundNo) return false
  // Nhảy cách thì máy mình đã lỡ tin ở giữa.
  if (next.version > current.version + 1) return true
  if (next.version === current.version + 1) {
    // Bản mình đang giữ do hết giờ mà ra có thể là nhánh lạc, khi máy mình vừa ngủ dậy.
    return next.prevId === current.id || current.auto
  }
  // Người chơi bấm cùng lúc với máy khác báo hết giờ: ưu tiên người chơi.
  return (
    next.version === current.version &&
    next.prevId === current.prevId &&
    current.auto &&
    !next.auto
  )
}
