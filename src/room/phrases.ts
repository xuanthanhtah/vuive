/** Chỉ gửi số thứ tự qua mạng, nên không ai chèn được chữ lạ vào phòng. */
export const PHRASES = [
  'Dằn non hả?',
  'Quắc rồi!',
  'Lì xì đi!',
  'Nhanh lên nào!',
  'Hên quá!',
  'Xui ghê!',
  'Xét đi cái ơi!',
  'Ván nữa!',
  '😂',
  '😭',
  '🎉',
  '👏',
] as const

export interface Speech {
  readonly id: string
  readonly phrase: string
}

export const SPEECH_GAP_MS = 800

export function parseSpeech(raw: unknown): Speech | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { id, index } = raw as Record<string, unknown>
  const phrase = typeof index === 'number' ? PHRASES[index] : undefined
  return typeof id === 'string' && phrase ? { id, phrase } : null
}
