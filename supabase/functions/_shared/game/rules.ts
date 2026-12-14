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

/** Tiền ảo mỗi người có khi vào phòng. Không có cách nạp, chỉ chủ game thêm được. */
export const START_MONEY = 100_000
/** Cược và tiền thêm đều là bội của mức này. */
export const MONEY_STEP = 1000
export const BET_LIMIT = 100_000

export const DEFAULT_RULES: RuleConfig = {
  playerMin: 16,
  dealerMin: 15,
  aceLowFrom: 4,
  multipliers: { xiBang: 3, xiDach: 2, nguLinh: 2 },
  minBet: 1000,
  maxBet: 20_000,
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
  const money = (value: unknown, min: number, fallback: number) =>
    Math.ceil(clampInt(value, min, BET_LIMIT, fallback) / MONEY_STEP) * MONEY_STEP
  const minBet = money(r.minBet, MONEY_STEP, d.minBet)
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
    maxBet: money(r.maxBet, minBet, Math.max(minBet, d.maxBet)),
    dealerMode: r.dealerMode === 'rotate' ? 'rotate' : 'fixed',
    turnSeconds: clampInt(r.turnSeconds, 10, 60, d.turnSeconds),
  }
}
