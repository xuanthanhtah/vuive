import { useEffect, useState } from 'react'

/** Đếm ngược tới `deadline` theo đồng hồ máy này. */
export function Countdown({ deadline }: { deadline: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.round((deadline - now) / 1000))
  return (
    <span role="timer" className={`font-semibold tabular-nums ${seconds <= 5 ? 'text-mai' : ''}`}>
      {seconds} giây
    </span>
  )
}
