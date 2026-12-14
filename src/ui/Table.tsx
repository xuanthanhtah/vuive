import { isOldEnough } from '@game/hand.ts'
import { MAX_SEATS } from '@game/rules.ts'
import type { TableView } from '@table/protocol.ts'
import type { CSSProperties } from 'react'
import { dealerOf, isReady, moneyOf, seatRound } from '../room/lobby.ts'
import type { RoomSession, RoomSnapshot } from '../room/session.ts'
import type { Bubbles } from '../room/useRoom.ts'
import { Avatar } from './Avatar.tsx'
import { Celebration } from './Effects.tsx'
import { placeSeats } from './layout.ts'
import { OwnHand } from './OwnHand.tsx'
import { QuickChat } from './QuickChat.tsx'
import { NameTag, Seat } from './Seat.tsx'
import { roundDelta, seatStatus, TONE } from './seatStatus.ts'
import { handText, shortMoney, signed } from './text.ts'
import type { HandControl } from './useOwnHand.ts'

interface TableProps {
  snapshot: RoomSnapshot
  session: RoomSession
  bubbles: Bubbles
  hand: HandControl
  effects: boolean
}

/** Chiếu chơi bài: người khác quây phía trên, bài mình ở dưới. */
export function Table({ snapshot, session, bubbles, hand, effects }: TableProps) {
  const { lobby, self, table } = snapshot
  const { view } = table
  const playing = view !== null && view.phase !== 'ket-thuc'
  const dealerId = view ? view.dealer.playerId : dealerOf(lobby, null)
  const canCheck =
    playing &&
    view.phase === 'nha-cai' &&
    view.turn === self.id &&
    hand.known !== null &&
    hand.allOpen &&
    !table.busy &&
    isOldEnough(hand.known, view.rules.dealerMin, view.rules)

  const roundIds = view ? [view.dealer.playerId, ...view.players.map((p) => p.playerId)] : []
  const seated = seatRound(lobby, roundIds, snapshot.absent, self.id)
  // Trước ván đầu hiện cả ghế trống để chọn chỗ; sau đó chỉ xếp những người đang có mặt.
  const seats = Array.from({ length: MAX_SEATS }, (_, i) => i).filter(
    (i) => view === null || seated[i],
  )
  const nameOf = (id: string) => (id === self.id ? 'Bạn' : snapshot.nameOf(id))

  return (
    <section
      aria-label="Bàn chơi"
      className="chieu relative flex h-[clamp(25rem,100dvh-12.5rem,35rem)] w-full shrink-0 flex-col rounded-lg"
    >
      <ol className="relative min-h-60 flex-1">
        {placeSeats(seats, self.seat).map(({ seat, spot: [x, y] }) => {
          const occupant = seated[seat]
          const member = occupant?.member
          const status = view?.players.find((p) => p.playerId === member?.id)?.status
          return (
            <li
              key={seat}
              className="absolute w-27 -translate-1/2 transition-[left,top] duration-300"
              style={{ left: `${x}%`, top: `${y}%`, ...flightFrom(x, y) }}
            >
              {occupant && member ? (
                <Seat
                  seated={occupant}
                  lobby={lobby}
                  dealerId={dealerId}
                  view={view}
                  localDeadline={table.localDeadline}
                  bubble={bubbles[member.id]}
                  onCheck={
                    canCheck && status === 'dan'
                      ? () => session.act({ type: 'xet', targetId: member.id })
                      : null
                  }
                />
              ) : (
                <button
                  type="button"
                  onClick={() => session.sit(seat)}
                  aria-label={`Ngồi ghế ${seat + 1}`}
                  className="mx-auto grid size-13 cursor-pointer place-content-center rounded-full border-2 border-dashed border-muc/50 text-sm text-muc transition-colors hover:bg-giay/70"
                >
                  Ngồi
                </button>
              )}
            </li>
          )
        })}
      </ol>

      <div
        className="relative flex min-h-36 flex-col items-center justify-end gap-1.5 px-2 pb-5"
        style={flightFrom(50, 140)}
      >
        {hand.cards && view ? (
          <div key={view.roundNo}>
            <OwnHand cards={hand.cards} isOpen={hand.isOpen} onOpen={hand.open} />
          </div>
        ) : (
          <Avatar
            avatar={self.avatar}
            border={
              self.id === dealerId ? 'border-son' : isReady(self, lobby) ? 'border-la' : 'border-muc/25'
            }
            turn={null}
            money={moneyOf(view, self.id)}
            bubble={bubbles[self.id]}
          />
        )}
        {hand.cards && bubbles[self.id] && (
          <p
            key={bubbles[self.id]!.key}
            className="bat absolute bottom-[calc(100%-1.25rem)] z-5 rounded-xl bg-white px-2.5 py-1 text-sm font-semibold text-muc shadow-[0_1px_4px_rgb(58_15_10/0.35)]"
          >
            {bubbles[self.id]!.phrase}
          </p>
        )}
        <div className="flex items-center gap-1.5">
          <div className="mt-1.5">
            <NameTag name={hand.cards ? `Bạn ${shortMoney(moneyOf(view, self.id))}` : 'Bạn'} isDealer={self.id === dealerId} />
          </div>
          <OwnStatus snapshot={snapshot} view={view} hand={hand} />
        </div>
        <QuickChat onSay={(index) => session.say(index)} />
      </div>

      <Celebration view={view} nameOf={nameOf} effects={effects} />
    </section>
  )
}

function OwnStatus({ snapshot, view, hand }: { snapshot: RoomSnapshot; view: TableView | null; hand: HandControl }) {
  const { self, lobby } = snapshot
  if (!view || !hand.cards) {
    const status = seatStatus(self, lobby, view)
    if (!status) return null
    return <span className={`rounded px-1.5 text-sm font-semibold text-muc ${TONE[status.tone]}`}>{status.text}</span>
  }
  const delta = roundDelta(view, self.id)
  const bet = view.players.find((p) => p.playerId === self.id)?.bet
  const text = !hand.allOpen
    ? 'Vuốt để nặn'
    : (handText(hand.cards, view.rules) ?? 'Đang lấy bài…')
  const tail = delta !== null ? ` ${signed(delta)}` : bet ? `, cược ${shortMoney(bet)}` : ''
  const tone = delta === null || delta === 0 ? 'thuong' : delta > 0 ? 'tot' : 'xau'
  return (
    <span className={`rounded px-1.5 text-sm font-semibold ${TONE[tone]} ${tone === 'thuong' ? 'text-muc' : ''}`}>
      {text}
      {tail}
    </span>
  )
}

/** Lá bài mới bay từ giữa chiếu tới chỗ này. */
function flightFrom(x: number, y: number): CSSProperties {
  return { '--bay-x': `${(50 - x) * 3.4}px`, '--bay-y': `${(50 - y) * 3}px` } as CSSProperties
}
