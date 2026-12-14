import { useState } from 'react'

export interface Prefs {
  /** Bài mình được chia úp, phải tự vuốt hoặc chạm để mở. */
  readonly squeeze: boolean
  readonly effects: boolean
  readonly sound: boolean
}

const KEY = 'xidanh:tuy-chon'

function load(): Prefs {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const defaults = { squeeze: true, effects: !calm, sound: true }
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>
    return {
      squeeze: typeof raw.squeeze === 'boolean' ? raw.squeeze : defaults.squeeze,
      effects: typeof raw.effects === 'boolean' ? raw.effects : defaults.effects,
      sound: typeof raw.sound === 'boolean' ? raw.sound : defaults.sound,
    }
  } catch {
    return defaults
  }
}

export function usePrefs() {
  const [prefs, setPrefs] = useState(load)
  const update = (patch: Partial<Prefs>) => {
    const next = { ...prefs, ...patch }
    localStorage.setItem(KEY, JSON.stringify(next))
    setPrefs(next)
  }
  return [prefs, update] as const
}
