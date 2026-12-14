import type { RuleConfig } from '@game/rules.ts'
import { shortMoney } from './text.ts'

interface RuleOption {
  label: string
  values: readonly (readonly [value: number | string, text: string])[]
  get(rules: RuleConfig): number | string
  set(rules: RuleConfig, value: string): RuleConfig
}

const points = (...values: number[]) => values.map((v) => [v, `${v} điểm`] as const)
const times = [1, 2, 3, 4, 5].map((v) => [v, `x${v}`] as const)

const OPTIONS: readonly RuleOption[] = [
  {
    label: 'Nhà cái',
    values: [
      ['fixed', 'Cố định'],
      ['rotate', 'Xoay vòng'],
    ],
    get: (r) => r.dealerMode,
    set: (r, v) => ({ ...r, dealerMode: v === 'rotate' ? 'rotate' : 'fixed' }),
  },
  {
    label: 'Nhà con được dằn từ',
    values: points(15, 16, 17),
    get: (r) => r.playerMin,
    set: (r, v) => ({ ...r, playerMin: Number(v) }),
  },
  {
    label: 'Cái được xét từ',
    values: points(15, 16, 17),
    get: (r) => r.dealerMin,
    set: (r, v) => ({ ...r, dealerMin: Number(v) }),
  },
  {
    label: 'Át chỉ tính 1 khi có từ',
    values: [
      [3, '3 lá'],
      [4, '4 lá'],
    ],
    get: (r) => r.aceLowFrom,
    set: (r, v) => ({ ...r, aceLowFrom: Number(v) }),
  },
  {
    label: 'Thưởng xì bàng',
    values: times,
    get: (r) => r.multipliers.xiBang,
    set: (r, v) => ({ ...r, multipliers: { ...r.multipliers, xiBang: Number(v) } }),
  },
  {
    label: 'Thưởng xì dách',
    values: times,
    get: (r) => r.multipliers.xiDach,
    set: (r, v) => ({ ...r, multipliers: { ...r.multipliers, xiDach: Number(v) } }),
  },
  {
    label: 'Thưởng ngũ linh',
    values: times,
    get: (r) => r.multipliers.nguLinh,
    set: (r, v) => ({ ...r, multipliers: { ...r.multipliers, nguLinh: Number(v) } }),
  },
  {
    label: 'Cược tối đa',
    values: [5000, 10_000, 20_000, 50_000, 100_000].map((v) => [v, shortMoney(v)] as const),
    get: (r) => r.maxBet,
    set: (r, v) => ({ ...r, maxBet: Number(v) }),
  },
  {
    label: 'Thời gian mỗi lượt',
    values: [15, 25, 40, 60].map((v) => [v, `${v} giây`] as const),
    get: (r) => r.turnSeconds,
    set: (r, v) => ({ ...r, turnSeconds: Number(v) }),
  },
]

interface RulesPanelProps {
  rules: RuleConfig
  editable: boolean
  onChange(rules: RuleConfig): void
}

export function RulesPanel({ rules, editable, onChange }: RulesPanelProps) {
  return (
    <details className="rounded-2xl bg-giay text-muc">
      <summary className="cursor-pointer rounded-2xl px-4 py-3 font-semibold">
        Luật chơi của phòng
      </summary>
      <div className="px-4 pb-4">
        <p className="mb-2 text-sm">
          {editable
            ? 'Đổi luật thì mọi người phải bấm sẵn sàng lại.'
            : 'Chỉ chủ phòng được đổi luật.'}
        </p>
        <dl className="divide-y divide-muc/15">
          {OPTIONS.map((option) => {
            const value = option.get(rules)
            const known = option.values.find(([v]) => v === value)
            return (
              <div key={option.label} className="flex min-h-11 items-center justify-between gap-3 py-1">
                <dt className="text-sm">{option.label}</dt>
                <dd className="font-semibold">
                  {editable ? (
                    <select
                      aria-label={option.label}
                      value={value}
                      onChange={(e) => onChange(option.set(rules, e.target.value))}
                      className="min-h-11 cursor-pointer rounded-lg bg-chieu px-2"
                    >
                      {!known && <option value={value}>{value}</option>}
                      {option.values.map(([v, text]) => (
                        <option key={v} value={v}>
                          {text}
                        </option>
                      ))}
                    </select>
                  ) : (
                    (known?.[1] ?? value)
                  )}
                </dd>
              </div>
            )
          })}
        </dl>
      </div>
    </details>
  )
}
