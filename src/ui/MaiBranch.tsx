const FLOWERS = [
  [60, 92, 15],
  [92, 58, 18],
  [128, 84, 13],
  [150, 40, 16],
  [38, 124, 10],
] as const

/** Cành mai vàng trang trí. */
export function MaiBranch({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 150" className={className} aria-hidden="true">
      <g fill="none" stroke="#4a1c10" strokeLinecap="round">
        <path d="M200 8 C160 30 120 60 70 84 S36 112 26 138" strokeWidth="6" />
        <path d="M150 38 C146 58 138 72 124 88" strokeWidth="3.5" />
        <path d="M104 64 C96 56 92 48 90 34" strokeWidth="3" />
      </g>
      {FLOWERS.map(([x, y, r]) => (
        <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
          {[0, 72, 144, 216, 288].map((angle) => (
            <ellipse
              key={angle}
              cy={-r * 0.72}
              rx={r * 0.56}
              ry={r * 0.72}
              transform={`rotate(${angle + x})`}
              fill="#f8c63d"
              stroke="#e09a12"
              strokeWidth="0.8"
            />
          ))}
          <circle r={r * 0.28} fill="#b4551a" />
        </g>
      ))}
      <g fill="#7fb04a">
        <ellipse cx="90" cy="30" rx="4" ry="8" transform="rotate(-12 90 30)" />
        <ellipse cx="176" cy="32" rx="4" ry="9" transform="rotate(50 176 32)" />
        <ellipse cx="24" cy="142" rx="4" ry="7" transform="rotate(20 24 142)" />
      </g>
    </svg>
  )
}
