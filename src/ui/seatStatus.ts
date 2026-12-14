import type { TableView } from '@table/protocol.ts'
import { dealRequests, isBroke, isReady, type Lobby, type Member, type Seated } from '../room/lobby.ts'
import { handText, shortMoney, signed } from './text.ts'

export const TONE = {
  thuong: 'bg-giay/85',
  tot: 'bg-la text-giay',
  xau: 'bg-muc text-giay',
} as const

interface Status {
  readonly text: string
  readonly tone: keyof typeof TONE
}

const toneOf = (delta: number) => (delta > 0 ? 'tot' : delta < 0 ? 'xau' : 'thuong')

/** Điểm một người ăn hoặc mất trong ván, null nếu không có trong ván hoặc chưa xét. */
export function roundDelta(view: TableView, id: string): number | null {
  if (view.dealer.playerId === id) {
    if (view.phase !== 'ket-thuc') return null
    return view.players.reduce((sum, p) => sum - (p.result?.delta ?? 0), 0)
  }
  return view.players.find((p) => p.playerId === id)?.result?.delta ?? null
}

/** Dòng chữ nhỏ dưới tên mỗi người. */
export function seatStatus(
  member: Member,
  lobby: Lobby,
  view: TableView | null,
  gone: Seated['gone'] = null,
): Status | null {
  const isDealer = view?.dealer.playerId === member.id
  const player = view?.players.find((p) => p.playerId === member.id)

  if (view && (isDealer || player)) {
    const text = handText(isDealer ? view.dealer.cards : player!.cards, view.rules)
    const delta = roundDelta(view, member.id)
    if (delta !== null && view.phase === 'ket-thuc' && dealRequests(lobby, view).includes(member)) {
      return { text: `Xin làm cái, ${signed(delta)}`, tone: toneOf(delta) }
    }
    if (delta !== null) return { text: `${text} ${signed(delta)}`, tone: toneOf(delta) }
    if (gone) return { text: gone === 'da-roi' ? 'Đã rời' : 'Mất kết nối', tone: 'thuong' }
    if (isDealer) return text ? { text, tone: 'thuong' } : null
    const bet = `cược ${shortMoney(player!.bet)}`
    return { text: player!.status === 'dan' ? `Đã dằn, ${bet}` : `Cược ${shortMoney(player!.bet)}`, tone: 'thuong' }
  }
  if (view && view.phase !== 'ket-thuc') return { text: 'Chờ ván sau', tone: 'thuong' }
  if (isBroke(lobby, view, member.id)) return { text: 'Hết tiền', tone: 'xau' }
  if (member.id === lobby.host?.id) return { text: 'Chủ phòng', tone: 'thuong' }
  return isReady(member, lobby)
    ? { text: 'Sẵn sàng', tone: 'tot' }
    : { text: 'Đang chờ', tone: 'thuong' }
}
