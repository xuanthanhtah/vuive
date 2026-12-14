import { START_MONEY } from '@game/rules.ts'
import { useState, type FormEvent } from 'react'
import { CODE_LENGTH, isRoomCode, normalizeCode } from '../room/code.ts'
import { AVATARS, cleanName, MAX_NAME, type Profile } from '../room/lobby.ts'
import { Petals } from './Effects.tsx'
import { MaiBranch } from './MaiBranch.tsx'
import { fullMoney } from './text.ts'

interface HomeProps {
  initialProfile: Profile
  initialCode: string
  notice: string
  onCreate(profile: Profile): void
  onJoin(code: string, profile: Profile): void
}

export function Home({ initialProfile, initialCode, notice, onCreate, onJoin }: HomeProps) {
  const [name, setName] = useState(initialProfile.name)
  const [avatar, setAvatar] = useState(initialProfile.avatar)
  const [code, setCode] = useState(initialCode)
  const [error, setError] = useState<{ field: 'name' | 'code'; text: string } | null>(null)
  const invited = isRoomCode(initialCode)

  const withProfile = (next: (profile: Profile) => void) => {
    const cleaned = cleanName(name)
    if (!cleaned) {
      setError({ field: 'name', text: 'Nhập tên để mọi người nhận ra bạn.' })
      document.getElementById('ten')?.focus()
      return
    }
    next({ name: cleaned, avatar })
  }
  const submitJoin = (event: FormEvent) => {
    event.preventDefault()
    if (!isRoomCode(code)) {
      setError({ field: 'code', text: `Mã phòng gồm ${CODE_LENGTH} ký tự.` })
      document.getElementById('ma')?.focus()
      return
    }
    withProfile((profile) => onJoin(code, profile))
  }

  return (
    <main className="relative isolate mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 overflow-hidden px-5 py-6">
      <Petals />
      <MaiBranch className="pointer-events-none absolute -top-3 -right-6 w-40" />
      <header>
        <h1 className="font-display text-5xl leading-[1.1] text-mai">
          Xì Dách
          <br />
          Tết
        </h1>
        <p className="mt-3 max-w-64">Trải chiếu, rủ cả nhà vào một phòng rồi chia bài.</p>
      </header>

      {notice && (
        <p role="status" className="rounded-xl bg-muc px-4 py-3 text-sm">
          {notice}
        </p>
      )}

      <form onSubmit={submitJoin} className="flex flex-col gap-5 rounded-2xl bg-giay p-5 text-muc">
        <div>
          <label htmlFor="ten" className="font-semibold">
            Tên của bạn
          </label>
          <input
            id="ten"
            value={name}
            maxLength={MAX_NAME}
            autoComplete="nickname"
            placeholder="Ví dụ: Út Mười"
            aria-invalid={error?.field === 'name'}
            aria-describedby={error?.field === 'name' ? 'loi' : undefined}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            className="field mt-1.5"
          />
        </div>

        <fieldset>
          <legend className="font-semibold">Hình đại diện</legend>
          <div className="mt-1.5 grid grid-cols-5 gap-2">
            {AVATARS.map((option) => (
              <label
                key={option}
                className="relative grid aspect-square cursor-pointer place-content-center rounded-xl border-2 border-transparent bg-chieu text-2xl has-checked:border-son has-checked:bg-mai has-focus-visible:outline-3 has-focus-visible:outline-la"
              >
                <input
                  type="radio"
                  name="avatar"
                  value={option}
                  checked={avatar === option}
                  onChange={() => setAvatar(option)}
                  className="sr-only"
                />
                {option}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="ma" className="font-semibold">
            Mã phòng
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id="ma"
              value={code}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="6 ký tự"
              aria-invalid={error?.field === 'code'}
              aria-describedby={error?.field === 'code' ? 'loi' : undefined}
              onChange={(e) => {
                setCode(normalizeCode(e.target.value))
                setError(null)
              }}
              className="field min-w-0 flex-1 font-semibold tracking-widest placeholder:font-normal placeholder:tracking-normal"
            />
            <button type="submit" className={invited ? 'btn btn-son' : 'btn btn-vien'}>
              Vào phòng
            </button>
          </div>
        </div>

        {error && (
          <p id="loi" role="alert" className="text-sm font-semibold text-son">
            {error.text}
          </p>
        )}
      </form>

      <button
        type="button"
        onClick={() => withProfile(onCreate)}
        className={invited ? 'btn btn-vien-sang' : 'btn btn-mai text-lg'}
      >
        Tạo phòng mới
      </button>
      <p className="text-center text-sm text-giay/80">
        Mỗi người có {fullMoney(START_MONEY)} tiền ảo trong phòng. Không nạp, không đổi ra tiền thật.
      </p>
    </main>
  )
}
