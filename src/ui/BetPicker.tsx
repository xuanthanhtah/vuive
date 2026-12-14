import type { RuleConfig } from '@game/rules.ts'
import { clampBet } from '../room/lobby.ts'

const CHIPS = [5, 10, 20, 50, 100, 200, 500]

interface BetPickerProps {
  bet: number
  rules: RuleConfig
  onChange(bet: number): void
}

export function BetPicker({ bet, rules, onChange }: BetPickerProps) {
  const current = clampBet(bet, rules)
  const inRange = CHIPS.filter((c) => c >= rules.minBet && c <= rules.maxBet)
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
            {chip}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
