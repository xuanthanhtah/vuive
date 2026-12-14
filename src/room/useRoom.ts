import { useEffect, useRef, useState } from 'react'
import type { Backend } from './connect.ts'
import type { Profile } from './lobby.ts'
import { RoomSession, type RoomSnapshot } from './session.ts'

const SPEECH_MS = 3500
/** Ẩn trang lâu hơn mức này thì điện thoại có thể đã cắt kết nối mà trình duyệt chưa biết. */
const HIDDEN_MS = 15_000

/** Câu đang hiện trên đầu mỗi người. `key` đổi mỗi lần nói để chạy lại hiệu ứng. */
export type Bubbles = Readonly<Record<string, { readonly phrase: string; readonly key: number }>>

/** Giữ kết nối phòng trong lúc component còn hiển thị. `profile` và `backend` phải ổn định. */
export function useRoom(code: string, profile: Profile, backend: Backend) {
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null)
  const [bubbles, setBubbles] = useState<Bubbles>({})
  const session = useRef<RoomSession | null>(null)

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>()
    let key = 0
    const current = new RoomSession({
      code,
      profile,
      connect: backend.connect,
      api: backend.table,
      store: sessionStorage,
      onChange: setSnapshot,
      onSpeech: ({ id, phrase }) => {
        const bubble = { phrase, key: ++key }
        setBubbles((all) => ({ ...all, [id]: bubble }))
        const timer = setTimeout(() => {
          timers.delete(timer)
          setBubbles(({ [id]: shown, ...rest }) => (shown && shown !== bubble ? { ...rest, [id]: shown } : rest))
        }, SPEECH_MS)
        timers.add(timer)
      },
    })
    session.current = current

    let hiddenAt: number | null = null
    const onVisibility = () => {
      if (document.hidden) hiddenAt = Date.now()
      else if (hiddenAt !== null) {
        if (Date.now() - hiddenAt > HIDDEN_MS) current.refresh()
        hiddenAt = null
      }
    }
    const onOnline = () => current.refresh()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', onOnline)

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', onOnline)
      current.close()
      timers.forEach(clearTimeout)
    }
  }, [code, profile, backend])

  return { snapshot, bubbles, session }
}
