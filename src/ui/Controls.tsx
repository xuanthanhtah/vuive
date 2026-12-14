import { canDraw, isOldEnough } from '@game/hand.ts'
import type { Action } from '@game/round.ts'
import type { TableView } from '@table/protocol.ts'
import { checkStart, dealerOf, dealRequests, isBroke, isDealGranted, isReady, moneyOf, readyPlayers, type Lobby, type Member } from '../room/lobby.ts'
import type { RoomSession } from '../room/session.ts'
import { BetPicker } from './BetPicker.tsx'
import { Countdown } from './Countdown.tsx'
import type { HandControl } from './useOwnHand.ts'

interface TurnControlsProps {
  view: TableView
  nameOf(id: string | null): string
  selfId: string
  hand: HandControl
  localDeadline: number
  disabled: boolean
  onAct(action: Action): void
}

export function TurnControls({ view, nameOf, selfId, hand, localDeadline, disabled, onAct }: TurnControlsProps) {
  const isDealer = view.dealer.playerId === selfId
  if (view.turn !== selfId) {
    const name = nameOf(view.turn)
    return (
      <p role="status" className="grid min-h-12 place-content-center text-center">
        <span>
          {view.phase === 'nha-cai' ? `Nhà cái ${name} đang xét bài, ` : `Đang tới lượt ${name}, `}
          <Countdown deadline={localDeadline} />
        </span>
      </p>
    )
  }
  const own = hand.known
  const minimum = isDealer ? view.rules.dealerMin : view.rules.playerMin
  const mayDraw = own !== null && canDraw(own, view.rules)
  const mayFinish = own !== null && isOldEnough(own, minimum, view.rules)
  if (own && !hand.allOpen) {
    return (
      <>
        <p role="status" className="text-center text-sm">
          Tới lượt bạn, <Countdown deadline={localDeadline} />. Nặn xong mới rút hoặc dằn.
        </p>
        <button type="button" onClick={hand.openAll} className="btn btn-mai min-h-14 text-lg">
          Mở hết bài
        </button>
      </>
    )
  }
  return (
    <>
      <p role="status" className="text-center text-sm">
        Tới lượt bạn, <Countdown deadline={localDeadline} />.{' '}
        {!mayFinish
          ? `Phải rút tới ${minimum} điểm.`
          : isDealer
            ? 'Xét từng nhà hay xét hết?'
            : mayDraw
              ? 'Rút thêm hay dằn?'
              : 'Bạn quắc rồi. Bấm Dằn, đừng để lộ.'}
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          disabled={disabled || !mayDraw}
          onClick={() => onAct({ type: 'rut' })}
          className="btn btn-mai min-h-14 flex-1 text-lg"
        >
          Rút
        </button>
        <button
          type="button"
          disabled={disabled || !mayFinish}
          onClick={() => onAct({ type: isDealer ? 'xet-het' : 'dan' })}
          className="btn btn-vien-sang min-h-14 flex-1 text-lg"
        >
          {isDealer ? 'Xét hết' : 'Dằn'}
        </button>
      </div>
    </>
  )
}

interface LobbyControlsProps {
  lobby: Lobby
  self: Member
  /** Ván vừa xong, null khi chưa chơi ván nào. */
  last: TableView | null
  busy: boolean
  connected: boolean
  session: RoomSession
}

export function LobbyControls(props: LobbyControlsProps) {
  const { lobby, self, last, busy, connected, session } = props
  const firstRound = last === null
  const broke = isBroke(lobby, last, self.id)
  const nextDealer = dealerOf(lobby, last)
  const isHost = lobby.host?.id === self.id
  const ready = isReady(self, lobby)
  const seated = self.seat !== null
  const check = checkStart(lobby, last)
  const asking = last !== null && self.wantsDeal === last.roundNo
  const askButton = last && seated && !broke && self.id !== nextDealer && (isHost || !isDealGranted(lobby, last)) && (
    <button
      type="button"
      disabled={!connected}
      onClick={() => session.toggleWantsDeal()}
      className="btn btn-vien-sang min-h-14 px-4"
    >
      {isHost ? 'Tôi làm cái' : asking ? 'Thôi xin cái' : 'Xin làm cái'}
    </button>
  )
  return (
    <>
      {isHost && !busy && (
        <DealRequests members={dealRequests(lobby, last)} onGrant={(id) => session.grantDeal(id)} />
      )}
      {seated && !broke && self.id !== nextDealer && lobby.claim && (
        <BetPicker bet={self.bet} rules={lobby.claim.rules} money={moneyOf(last, self.id)} onChange={(bet) => session.setBet(bet)} />
      )}
      <p role="status" className="text-center text-sm">
        {lobbyStatus(lobby, self, ready, nextDealer, last)}
      </p>
      <div className="flex gap-3">
        {askButton}
        {isHost ? (
          <button
            type="button"
            disabled={(check !== 'du' && check !== 'du-mot-phan') || busy || !connected}
            onClick={() => session.startRound()}
            className="btn btn-mai min-h-14 flex-1 text-lg"
          >
            {busy ? 'Đang chia…' : firstRound ? 'Chia bài' : 'Chia ván mới'}
          </button>
        ) : (
          <button
            type="button"
            disabled={!seated || broke || !connected}
            onClick={() => session.toggleReady()}
            className={`btn min-h-14 flex-1 text-lg ${ready ? 'btn-vien-sang' : 'btn-mai'}`}
          >
            {ready ? 'Bỏ sẵn sàng' : 'Sẵn sàng'}
          </button>
        )}
      </div>
    </>
  )
}

/** Một người xin thì một nút Đồng ý; nhiều người thì chọn tên, để không che mất bàn. */
function DealRequests({ members, onGrant }: { members: readonly Member[]; onGrant(id: string): void }) {
  if (members.length === 0) return null
  const single = members.length === 1
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-giay py-1.5 pr-1.5 pl-4 text-muc">
      <p role="status" className="shrink-0">
        {single ? `${members[0]!.name} xin làm cái` : 'Cho ai làm cái?'}
      </p>
      <div className="flex gap-1.5 overflow-x-auto rounded-xl [scrollbar-width:none]">
        {members.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-label={`Đồng ý cho ${m.name} làm cái`}
            onClick={() => onGrant(m.id)}
            className="btn btn-son shrink-0 px-4"
          >
            {single ? 'Đồng ý' : m.name}
          </button>
        ))}
      </div>
    </div>
  )
}

function lobbyStatus(
  lobby: Lobby,
  self: Member,
  ready: boolean,
  nextDealer: string | null,
  last: TableView | null,
): string {
  const firstRound = last === null
  const broke = (id: string) => isBroke(lobby, last, id)
  if (self.seat === null) return 'Phòng đủ 7 người. Bạn sẽ được vào khi có ghế trống.'
  const isHost = lobby.host?.id === self.id
  const check = checkStart(lobby, last)
  if (check === 'thieu-nguoi') return 'Cần ít nhất 2 người. Gửi mã phòng để rủ thêm.'
  if (!isHost && broke(self.id)) return 'Bạn hết tiền. Nhờ chủ game thêm tiền để chơi tiếp.'
  if (!isHost && !ready) {
    return firstRound
      ? 'Xem luật, chọn mức cược rồi bấm Sẵn sàng.'
      : 'Bấm Sẵn sàng để chơi ván tới, không thì bạn nghỉ ván này.'
  }
  if (check === 'cho-san-sang') {
    return lobby.seats.some((m) => m && broke(m.id))
      ? 'Chưa đủ 2 người còn tiền và sẵn sàng.'
      : 'Đang chờ người khác sẵn sàng.'
  }
  const dealer = nextDealer === self.id ? 'Bạn' : (memberName(lobby, nextDealer) ?? 'Chủ phòng')
  const who = firstRound ? `${dealer} làm cái.` : `Ván tới ${dealer === 'Bạn' ? 'bạn' : dealer} làm cái.`
  if (isHost && check === 'du-mot-phan') {
    const playing = readyPlayers(lobby, last)
    const idle = lobby.seats.filter((m) => m !== null && !playing.includes(m))
    const names = idle.length > 2 ? `${idle.length} người` : idle.map((m) => (m!.id === self.id ? 'Bạn' : m!.name)).join(' và ')
    if (idle.every((m) => broke(m!.id))) return `${names} hết tiền nên nghỉ ván này.`
    return `${names} chưa sẵn sàng. Chia bây giờ thì nghỉ ván này.`
  }
  return isHost ? who : `${who} Chờ chủ phòng chia bài.`
}

function memberName(lobby: Lobby, id: string | null): string | null {
  return [...lobby.seats, ...lobby.watching].find((m) => m?.id === id)?.name ?? null
}
