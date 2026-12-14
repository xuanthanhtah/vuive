import { useEffect, useState } from 'react'
import { createRoomCode, isRoomCode, normalizeCode } from './room/code.ts'
import { backend } from './room/connect.ts'
import { AVATARS, cleanName, type Profile } from './room/lobby.ts'
import { prepareNewRoom } from './room/session.ts'
import { Home } from './ui/Home.tsx'
import { RoomScreen } from './ui/RoomScreen.tsx'

const PROFILE_KEY = 'xidanh:ho-so'

function loadProfile(): Profile {
  try {
    const raw = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? '{}') as Partial<Profile>
    return {
      name: typeof raw.name === 'string' ? cleanName(raw.name) : '',
      avatar: AVATARS.find((a) => a === raw.avatar) ?? AVATARS[0],
    }
  } catch {
    return { name: '', avatar: AVATARS[0] }
  }
}

const codeFromUrl = () =>
  normalizeCode(new URLSearchParams(window.location.search).get('phong') ?? '')

export function App() {
  const [profile, setProfile] = useState(loadProfile)
  const [code, setCode] = useState(codeFromUrl)
  // Mở link mời mà chưa có tên thì phải nhập tên trước.
  const [entered, setEntered] = useState(() => isRoomCode(codeFromUrl()) && profile.name !== '')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const onPopState = () => {
      const next = codeFromUrl()
      setCode(next)
      setEntered(isRoomCode(next) && loadProfile().name !== '')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  if (!backend) {
    return (
      <main className="grid min-h-dvh place-content-center gap-2 p-6 text-center">
        <h1 className="font-display text-3xl text-mai">Chưa nối được máy chủ</h1>
        <p>Trang này thiếu cấu hình Supabase. Xem file .env.example.</p>
      </main>
    )
  }

  const enter = (nextCode: string, nextProfile: Profile) => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(nextProfile))
    if (codeFromUrl() !== nextCode) window.history.pushState(null, '', `?phong=${nextCode}`)
    setProfile(nextProfile)
    setCode(nextCode)
    setNotice('')
    setEntered(true)
    window.scrollTo(0, 0)
  }
  const goHome = (message = '') => {
    // Mã sai thì thay luôn mục lịch sử, để nút Back không quay lại phòng không tồn tại.
    const method = message ? 'replaceState' : 'pushState'
    window.history[method](null, '', window.location.pathname)
    setCode('')
    setNotice(message)
    setEntered(false)
  }

  return entered ? (
    <RoomScreen
      key={code}
      code={code}
      profile={profile}
      backend={backend}
      onLeave={() => goHome()}
      onNotFound={() => goHome(`Không có ai trong phòng ${code}. Kiểm tra lại mã hoặc tạo phòng mới.`)}
    />
  ) : (
    <Home
      key={code}
      initialProfile={profile}
      initialCode={code}
      notice={notice}
      onCreate={(nextProfile) => {
        const newCode = createRoomCode()
        prepareNewRoom(newCode, sessionStorage)
        enter(newCode, nextProfile)
      }}
      onJoin={enter}
    />
  )
}
