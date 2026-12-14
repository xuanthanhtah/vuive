import type { RuleConfig } from '@game/rules.ts'
import { clampBet } from '../room/lobby.ts'
import { shortMoney } from './text.ts'

const CHIPS = [1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000]

interface BetPickerProps {
  bet: number
  rules: RuleConfig
  money: number
  onChange(bet: number): void
}

export function BetPicker({ bet, rules, money, onChange }: BetPickerProps) {
  const current = clampBet(bet, rules, money)
  const inRange = CHIPS.filter((c) => c >= rules.minBet && c <= Math.min(rules.maxBet, money))
  const options = [...new Set([...inRange, current])].sort((a, b) => a - b).slice(-6)
  return (
    <fieldset className="flex items-center gap-3">
      <legend className="float-left text-sm">Cược</legend>
      <div className="flex flex-1 gap-1.5">
        {options.map((chip) => (
          <label
            key={chip}
            className="relative grid min-h-11 flex-1 cursor-pointer place-content-center rounded-lg border-2 border-giay/40 font-semibold has-checked:border-mai has-checked:bg-mai has-checked:text-muc has-focus-visible:outline-3 has-focus-visible:outline-giay"
          >
            <input
              type="radio"
              name="cuoc"
              value={chip}
              checked={chip === current}
              onChange={() => onChange(chip)}
              className="sr-only"
            />
            {shortMoney(chip)}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
