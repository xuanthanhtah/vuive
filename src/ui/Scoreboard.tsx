import type { TableView } from '@table/protocol.ts'
import { moneyOf } from '../room/lobby.ts'
import type { RoomSnapshot } from '../room/session.ts'
import { fullMoney, shortMoney } from './text.ts'

/** Tiền của mọi người, kể cả người đã rời và người chưa chơi ván nào. */
export function Scoreboard({ view, snapshot }: { view: TableView; snapshot: RoomSnapshot }) {
  const { lobby, self, nameOf } = snapshot
  const present = new Map([...lobby.seats, ...lobby.watching].flatMap((m) => (m ? [[m.id, m]] : [])))
  const rows = [...new Set([...present.keys(), ...Object.keys(view.money)])]
    .map((id) => ({ id, money: moneyOf(view, id), member: present.get(id) }))
    .sort((a, b) => b.money - a.money)
  const { gift } = view
  return (
    <section aria-labelledby="bang-tien" className="rounded-2xl bg-giay px-4 py-3 text-muc">
      <h2 id="bang-tien" className="font-semibold">
        Tiền sau {view.roundNo} ván
      </h2>
      {gift && (
        <p role="status" className="text-sm">
          Chủ game vừa thêm {shortMoney(gift.amount)} cho {gift.playerId === self.id ? 'bạn' : nameOf(gift.playerId)}.
        </p>
      )}
      <ol className="mt-1 divide-y divide-muc/15">
        {rows.map(({ id, money, member }) => (
          <li key={id} className="flex min-h-9 items-center justify-between">
            <span>
              {member ? `${member.avatar} ${id === self.id ? 'Bạn' : member.name}` : `${nameOf(id)} (đã rời)`}
            </span>
            <span className={`font-semibold tabular-nums ${money === 0 ? 'text-son' : ''}`}>{fullMoney(money)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
