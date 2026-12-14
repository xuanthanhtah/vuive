import { useRef } from 'react'
import type { Member } from '../room/lobby.ts'
import type { Prefs } from './usePrefs.ts'

interface MenuProps {
  prefs: Prefs
  playing: boolean
  onPrefs(patch: Partial<Prefs>): void
  onLeave(): void
  /** Những người nhận được quyền chủ phòng; rỗng khi mình không phải chủ. */
  heirs: readonly Member[]
  onPassHost(id: string): void
}

export function Menu({ prefs, playing, onPrefs, onLeave, heirs, onPassHost }: MenuProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className="btn btn-vien-sang px-3">
        Tùy chọn
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="tuy-chon"
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
        className="m-auto w-[min(22rem,calc(100vw-2rem))] rounded-2xl bg-giay p-0 text-muc backdrop:bg-muc/70"
      >
        <div className="flex flex-col gap-3 p-5">
          <h2 id="tuy-chon" className="font-semibold">
            Tùy chọn của bạn
          </h2>
          <Toggle
            label="Nặn bài"
            hint="Bài chia úp, tự vuốt để mở"
            checked={prefs.squeeze}
            onChange={(squeeze) => onPrefs({ squeeze })}
          />
          <Toggle
            label="Hiệu ứng"
            hint="Bài bay, pháo giấy"
            checked={prefs.effects}
            onChange={(effects) => onPrefs({ effects })}
          />
          <Toggle
            label="Âm thanh"
            hint="Chia bài, tới lượt, thắng thua"
            checked={prefs.sound}
            onChange={(sound) => onPrefs({ sound })}
          />
          {heirs.length > 0 && (
            <section aria-labelledby="nhuong" className="border-t border-muc/15 pt-3">
              <h3 id="nhuong" className="font-semibold">
                Nhường chủ phòng
              </h3>
              <p className="text-sm">Người bạn chọn sẽ chia bài và chỉnh luật thay bạn.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {heirs.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-label={`Nhường chủ phòng cho ${m.name}`}
                    onClick={() => {
                      onPassHost(m.id)
                      dialog.current?.close()
                    }}
                    className="min-h-11 cursor-pointer rounded-xl bg-chieu px-3 text-sm font-semibold hover:bg-mai"
                  >
                    {m.avatar} {m.name}
                  </button>
                ))}
              </div>
            </section>
          )}
          <button type="button" onClick={() => dialog.current?.close()} className="btn btn-son mt-1">
            Xong
          </button>
          <button type="button" onClick={onLeave} className="btn btn-vien">
            {playing ? 'Bỏ ván và rời phòng' : 'Rời phòng'}
          </button>
        </div>
      </dialog>
    </>
  )
}

interface ToggleProps {
  label: string
  hint: string
  checked: boolean
  onChange(checked: boolean): void
}

function Toggle({ label, hint, checked, onChange }: ToggleProps) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3">
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-muc/35 transition-colors before:absolute before:top-1 before:left-1 before:size-5 before:rounded-full before:bg-white before:transition-transform checked:bg-la checked:before:translate-x-5"
      />
    </label>
  )
}
