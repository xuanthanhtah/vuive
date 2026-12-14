import type { ReactNode } from 'react'

interface AvatarProps {
  avatar: string
  /** Màu viền khi không tới lượt. */
  border: string
  /** Có khi đang tới lượt: vòng vàng vơi dần theo giờ. */
  turn: { deadline: number; seconds: number } | null
  bubble: { phrase: string; key: number } | undefined
  faded?: boolean
}

export function Avatar({ avatar, border, turn, bubble, faded = false }: AvatarProps) {
  return (
    <span className="relative block">
      {turn && <TurnRing key={turn.deadline} {...turn} />}
      <span
        aria-hidden="true"
        className={`relative grid size-12 place-content-center rounded-full border-3 bg-giay text-2xl ${
          turn ? 'border-giay' : border
        } ${faded ? 'grayscale' : ''}`}
      >
        <span className={faded ? 'opacity-45' : ''}>{avatar}</span>
      </span>
      {bubble && <Bubble key={bubble.key}>{bubble.phrase}</Bubble>}
    </span>
  )
}

function TurnRing({ deadline, seconds }: { deadline: number; seconds: number }) {
  // Tính một lần khi gắn vào; CSS tự chạy tiếp nên không phải vẽ lại mỗi giây.
  const elapsed = seconds - (deadline - Date.now()) / 1000
  return (
    <span
      aria-hidden="true"
      className="vong-gio absolute -inset-1.5 rounded-full"
      style={{ animationDuration: `${seconds}s`, animationDelay: `${-Math.max(0, elapsed)}s` }}
    />
  )
}

function Bubble({ children }: { children: ReactNode }) {
  return (
    <span className="bat absolute bottom-[calc(100%-6px)] left-1/2 z-5 w-max -translate-x-1/2 rounded-xl bg-white px-2.5 py-1 text-sm font-semibold text-muc shadow-[0_1px_4px_rgb(58_15_10/0.35)]">
      {children}
    </span>
  )
}
