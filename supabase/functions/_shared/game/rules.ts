export interface RuleConfig {
  /** Điểm tối thiểu để nhà con được dằn. */
  readonly playerMin: number
  /** Điểm tối thiểu để nhà cái được xét bài. */
  readonly dealerMin: number
  /** Từ số lá này trở lên, Át chỉ tính 1 điểm. */
  readonly aceLowFrom: number
  readonly multipliers: {
    readonly xiBang: number
    readonly xiDach: number
    readonly nguLinh: number
  }
  readonly minBet: number
  readonly maxBet: number
  readonly dealerMode: 'fixed' | 'rotate'
  readonly turnSeconds: number
}

export const DEFAULT_RULES: RuleConfig = {
  playerMin: 16,
  dealerMin: 15,
  aceLowFrom: 4,
  multipliers: { xiBang: 3, xiDach: 2, nguLinh: 2 },
  minBet: 1,
  maxBet: 100,
  dealerMode: 'fixed',
  turnSeconds: 25,
}

export const MIN_SEATS = 2
export const MAX_SEATS = 7
export const MAX_HAND = 5
export const TARGET = 21

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** Đọc luật do máy khác gửi tới: thiếu hoặc sai thì dùng mặc định, vượt mức thì kéo về giới hạn. */
export function parseRules(raw: unknown): RuleConfig {
  const r = (raw ?? {}) as Record<string, unknown>
  const m = (r.multipliers ?? {}) as Record<string, unknown>
  const d = DEFAULT_RULES
  const minBet = clampInt(r.minBet, 1, 1000, d.minBet)
  return {
    playerMin: clampInt(r.playerMin, 14, 18, d.playerMin),
    dealerMin: clampInt(r.dealerMin, 14, 18, d.dealerMin),
    aceLowFrom: clampInt(r.aceLowFrom, 3, 4, d.aceLowFrom),
    multipliers: {
      xiBang: clampInt(m.xiBang, 1, 5, d.multipliers.xiBang),
      xiDach: clampInt(m.xiDach, 1, 5, d.multipliers.xiDach),
      nguLinh: clampInt(m.nguLinh, 1, 5, d.multipliers.nguLinh),
    },
    minBet,
    maxBet: clampInt(r.maxBet, minBet, 1000, Math.max(minBet, d.maxBet)),
    dealerMode: r.dealerMode === 'rotate' ? 'rotate' : 'fixed',
    turnSeconds: clampInt(r.turnSeconds, 10, 60, d.turnSeconds),
  }
}
