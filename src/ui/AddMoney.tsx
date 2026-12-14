import { useState, type FormEvent } from 'react'
import type { RoomSession, RoomSnapshot } from '../room/session.ts'
import { errorText, shortMoney } from './text.ts'

const OWNER_FLAG = 'xidanh:chu-game'
const KEY_STORE = 'xidanh:khoa-chu-game'
const AMOUNTS = [10_000, 20_000, 50_000, 100_000, 200_000, 500_000]

/** Mở trang với `?chu-game` một lần thì máy này hiện ô thêm tiền. Chỉ để gọn mắt; chặn thật là ở khóa. */
export function rememberOwner(): void {
  if (new URLSearchParams(window.location.search).has('chu-game')) localStorage.setItem(OWNER_FLAG, '1')
}

export const isOwnerDevice = () => localStorage.getItem(OWNER_FLAG) === '1'

export function AddMoney({ snapshot, session }: { snapshot: RoomSnapshot; session: RoomSession }) {
  const { lobby, self } = snapshot
  const members = [...lobby.seats, ...lobby.watching].flatMap((m) => (m ? [m] : []))
  const [key, setKey] = useState(() => sessionStorage.getItem(KEY_STORE) ?? '')
  const [target, setTarget] = useState('')
  const [amount, setAmount] = useState(100_000)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const chosen = members.find((m) => m.id === target) ?? members[0]

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!chosen || busy) return
    setBusy(true)
    const code = await session.addMoney(chosen.id, amount, key.trim())
    setBusy(false)
    setError(code ? errorText(code) : '')
    if (!code) sessionStorage.setItem(KEY_STORE, key.trim())
  }

  return (
    <details className="rounded-2xl bg-giay text-muc">
      <summary className="cursor-pointer rounded-2xl px-4 py-3 font-semibold">Thêm tiền (chủ game)</summary>
      <form onSubmit={submit} className="flex flex-col gap-3 px-4 pb-4">
        <div className="flex gap-2">
          <select
            aria-label="Thêm cho ai"
            value={chosen?.id}
            onChange={(e) => setTarget(e.target.value)}
            className="min-h-11 min-w-0 flex-1 cursor-pointer rounded-lg bg-chieu px-2 font-semibold"
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id === self.id ? 'Bạn' : m.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Số tiền"
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
            className="min-h-11 cursor-pointer rounded-lg bg-chieu px-2 font-semibold"
          >
            {AMOUNTS.map((a) => (
              <option key={a} value={a}>
                +{shortMoney(a)}
              </option>
            ))}
          </select>
        </div>
        <label className="text-sm font-semibold">
          Khóa chủ game
          <input
            type="password"
            value={key}
            autoComplete="off"
            onChange={(e) => {
              setKey(e.target.value)
              setError('')
            }}
            className="field mt-1 font-normal"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm font-semibold text-son">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || !key.trim()} className="btn btn-son">
          {busy ? 'Đang thêm…' : `Thêm ${shortMoney(amount)} cho ${chosen?.id === self.id ? 'bạn' : chosen?.name}`}
        </button>
      </form>
    </details>
  )
}
