import { useEffect } from 'react'
import type { Backend } from '../room/connect.ts'
import { type Member, type Profile } from '../room/lobby.ts'
import type { RoomSession, RoomSnapshot } from '../room/session.ts'
import { useRoom, type Bubbles } from '../room/useRoom.ts'
import { AddMoney, isOwnerDevice } from './AddMoney.tsx'
import { LobbyControls, TurnControls } from './Controls.tsx'
import { Invite } from './Invite.tsx'
import { Menu } from './Menu.tsx'
import { RulesPanel } from './RulesPanel.tsx'
import { Scoreboard } from './Scoreboard.tsx'
import { Table } from './Table.tsx'
import { errorText } from './text.ts'
import { useOwnHand } from './useOwnHand.ts'
import { useSounds } from './useSounds.ts'
import { usePrefs } from './usePrefs.ts'

interface RoomScreenProps {
  code: string
  profile: Profile
  backend: Backend
  onLeave(): void
  onNotFound(): void
}

export function RoomScreen({ code, profile, backend, onLeave, onNotFound }: RoomScreenProps) {
  const { snapshot, bubbles, session } = useRoom(code, profile, backend)
  const phase = snapshot?.phase

  useEffect(() => {
    if (phase === 'khong-tim-thay') onNotFound()
    // onNotFound tạo mới mỗi lần App vẽ lại, chỉ cần chạy khi phase đổi.
  }, [phase])

  const leave = () => {
    session.current?.leave()
    onLeave()
  }

  if (!snapshot || !session.current || phase !== 'trong-phong') {
    return (
      <main className="grid min-h-dvh place-content-center justify-items-center gap-5 p-6 text-center">
        <p role="status" className="text-lg">
          Đang vào phòng <strong className="tracking-widest text-mai">{code}</strong>…
        </p>
        <button type="button" onClick={leave} className="btn btn-vien-sang">
          Quay lại
        </button>
      </main>
    )
  }
  return (
    <Room
      code={code}
      snapshot={snapshot}
      bubbles={bubbles}
      session={session.current}
      onLeave={leave}
    />
  )
}

interface RoomProps {
  code: string
  snapshot: RoomSnapshot
  bubbles: Bubbles
  session: RoomSession
  onLeave(): void
}

function Room({ code, snapshot, bubbles, session, onLeave }: RoomProps) {
  const { lobby, self, connected, table } = snapshot
  const { view } = table
  const playing = view !== null && view.phase !== 'ket-thuc'
  const [prefs, setPrefs] = usePrefs()
  const hand = useOwnHand(view, self.id, prefs.squeeze)
  const isHost = lobby.host?.id === self.id
  useSounds(view, self.id, table.localDeadline, prefs.sound)
  const myTurn = playing && view.turn === self.id

  useEffect(() => {
    if (myTurn) navigator.vibrate?.(80)
  }, [myTurn])

  return (
    <main
      className={`mx-auto flex min-h-dvh max-w-md flex-col gap-3 px-4 pt-3 ${prefs.effects ? 'co-dong' : ''}`}
    >
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-sm leading-tight">{view ? `Ván ${view.roundNo}, phòng` : 'Phòng'}</h1>
          <p className="font-display text-xl leading-none tracking-wider text-mai">{code}</p>
        </div>
        <div className="flex gap-2">
          {!playing && <Invite code={code} />}
          <Menu
            prefs={prefs}
            playing={playing}
            onPrefs={setPrefs}
            onLeave={onLeave}
            heirs={isHost ? [...lobby.seats, ...lobby.watching].filter((m) => m !== null && m.id !== self.id) as Member[] : []}
            onPassHost={(id) => session.passHost(id)}
          />
        </div>
      </header>

      {!connected && (
        <p role="status" className="rounded-xl bg-muc px-4 py-3 text-sm">
          Mất kết nối. Đang nối lại…
        </p>
      )}

      <Table
        snapshot={snapshot}
        session={session}
        bubbles={bubbles}
        hand={hand}
        effects={prefs.effects}
      />

      {!playing && (
        <>
          {lobby.watching.length > 0 && (
            <p className="text-sm">
              Đang chờ ghế trống: {lobby.watching.map((m) => `${m.avatar} ${m.name}`).join(', ')}
            </p>
          )}
          {view && <Scoreboard view={view} snapshot={snapshot} />}
          {view && isOwnerDevice() && <AddMoney snapshot={snapshot} session={session} />}
          {lobby.claim && (
            <RulesPanel
              rules={lobby.claim.rules}
              editable={isHost}
              onChange={(rules) => session.setRules(rules)}
            />
          )}
        </>
      )}

      <footer className="sticky bottom-0 z-10 -mx-4 mt-auto flex flex-col gap-2 bg-son px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {table.error && (
          <p role="alert" className="rounded-lg bg-muc px-3 py-2 text-center text-sm">
            {errorText(table.error)}
          </p>
        )}
        {playing ? (
          <TurnControls
            view={view}
            nameOf={snapshot.nameOf}
            selfId={self.id}
            hand={hand}
            localDeadline={table.localDeadline}
            disabled={table.busy || !connected}
            onAct={(action) => session.act(action)}
          />
        ) : (
          <LobbyControls
            lobby={lobby}
            self={self}
            last={view}
            busy={table.busy}
            connected={connected}
            session={session}
          />
        )}
      </footer>
    </main>
  )
}
