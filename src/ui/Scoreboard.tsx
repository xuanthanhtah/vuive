import type { TableView } from '@table/protocol.ts'
import type { RoomSnapshot } from '../room/session.ts'
import { signed } from './text.ts'

/** Giữ cả người đã rời, để cộng điểm cả bàn vẫn bằng 0 khi tính với nhau. */
export function Scoreboard({ view, snapshot }: { view: TableView; snapshot: RoomSnapshot }) {
  const { lobby, self, nameOf } = snapshot
  const present = new Map([...lobby.seats, ...lobby.watching].flatMap((m) => (m ? [[m.id, m]] : [])))
  const rows = Object.entries(view.scores)
    .map(([id, score]) => ({ id, score, member: present.get(id) }))
    .sort((a, b) => b.score - a.score)
  return (
    <section aria-labelledby="bang-diem" className="rounded-2xl bg-giay px-4 py-3 text-muc">
      <h2 id="bang-diem" className="font-semibold">
        Điểm sau {view.roundNo} ván
      </h2>
      <ol className="mt-1 divide-y divide-muc/15">
        {rows.map(({ id, score, member }) => (
          <li key={id} className="flex min-h-9 items-center justify-between">
            <span>
              {member ? `${member.avatar} ${id === self.id ? 'Bạn' : member.name}` : `${nameOf(id)} (đã rời)`}
            </span>
            <span className={`font-semibold tabular-nums ${score > 0 ? 'text-la' : score < 0 ? 'text-son' : ''}`}>
              {signed(score)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
