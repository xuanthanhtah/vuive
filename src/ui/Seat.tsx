import type { TableView } from '@table/protocol.ts'
import { isReady, moneyOf, type Lobby, type Seated } from '../room/lobby.ts'
import { Avatar } from './Avatar.tsx'
import { SeatCards } from './Card.tsx'
import { seatStatus, TONE } from './seatStatus.ts'

interface SeatProps {
  seated: Seated
  lobby: Lobby
  /** Người đang hoặc sắp làm cái. */
  dealerId: string | null
  view: TableView | null
  localDeadline: number
  bubble: { phrase: string; key: number } | undefined
  /** Có khi mình là cái và được xét nhà này. */
  onCheck: (() => void) | null
}

/** Ghế của người khác trên chiếu. */
export function Seat({ seated, lobby, dealerId, view, localDeadline, bubble, onCheck }: SeatProps) {
  const { member, gone } = seated
  const playing = view !== null && view.phase !== 'ket-thuc'
  const isDealer = member.id === dealerId
  const hand =
    view?.dealer.playerId === member.id
      ? view.dealer
      : view?.players.find((p) => p.playerId === member.id)
  const status = seatStatus(member, lobby, view, gone)
  const border = isDealer
    ? 'border-son'
    : !playing && isReady(member, lobby)
      ? 'border-la'
      : 'border-muc/25'

  return (
    <div className="flex flex-col items-center text-center text-muc">
      <Avatar
        avatar={member.avatar}
        border={border}
        bubble={bubble}
        faded={gone !== null}
        money={moneyOf(view, member.id)}
        turn={
          playing && view.turn === member.id
            ? { deadline: localDeadline, seconds: view.rules.turnSeconds }
            : null
        }
      />
      <NameTag name={member.name} isDealer={isDealer} />
      {hand && (
        <div key={view!.roundNo} className="mt-0.5">
          <SeatCards cards={hand.cards} />
        </div>
      )}
      {onCheck ? (
        <button
          type="button"
          onClick={onCheck}
          aria-label={`Xét ${member.name}`}
          className="relative mt-0.5 min-h-8 cursor-pointer rounded-lg bg-son px-5 text-sm font-semibold text-giay after:absolute after:-inset-x-3 after:-inset-y-1.5 hover:bg-[#861712]"
        >
          Xét
        </button>
      ) : (
        status && (
          <span className={`mt-0.5 rounded px-1.5 text-xs font-semibold whitespace-nowrap ${TONE[status.tone]}`}>
            {status.text}
          </span>
        )
      )}
    </div>
  )
}

export function NameTag({ name, isDealer }: { name: string; isDealer: boolean }) {
  return (
    <span className="z-1 -mt-1.5 flex max-w-full items-center rounded bg-giay text-sm font-semibold text-muc">
      {isDealer && <span className="rounded-l bg-son px-1 text-giay">Cái</span>}
      <span className="truncate px-1.5">{name}</span>
    </span>
  )
}
