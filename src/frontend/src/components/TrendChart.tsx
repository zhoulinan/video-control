import type { Range, Trend } from '../types'

interface Props {
  trend: Trend | null
  range: Range
  loading: boolean
  onRangeChange: (range: Range) => void
}

const RANGE_OPTIONS: Array<{ value: Range; label: string }> = [
  { value: 7, label: '7天' },
  { value: 30, label: '30天' },
  { value: 90, label: '90天' },
]

/** 区块 3：播放量趋势折线（SVG）+ 7/30/90 时间范围切换。 */
export function TrendChart({ trend, range, loading, onRangeChange }: Props) {
  const points = trend?.points ?? []
  const W = 720
  const H = 260
  const PAD = 36
  const maxPlays = points.length > 0 ? Math.max(...points.map((p) => p.plays)) : 0

  const path =
    points.length > 1
      ? points
          .map((p, i) => {
            const x = PAD + (i * (W - PAD * 2)) / (points.length - 1)
            const y = H - PAD - (p.plays / maxPlays) * (H - PAD * 2)
            return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
          })
          .join(' ')
      : ''

  const areaPath =
    points.length > 1
      ? `${path} L${(W - PAD).toFixed(1)},${(H - PAD).toFixed(1)} L${PAD.toFixed(1)},${(H - PAD).toFixed(1)} Z`
      : ''

  return (
    <section className="panel chart" aria-label="播放量趋势">
      <header className="panel__head">
        <h2>播放量趋势</h2>
        <div className="range-switch" role="group" aria-label="时间范围">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`range-btn${opt.value === range ? ' range-btn--active' : ''}`}
              aria-pressed={opt.value === range}
              onClick={() => onRangeChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </header>

      {loading ? (
        <div className="chart__skeleton" />
      ) : points.length === 0 ? (
        <div className="chart__empty">该平台暂无趋势数据</div>
      ) : (
        <svg className="chart__svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="播放量趋势折线图">
          <defs>
            <linearGradient id="vc-area-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4F8CFF" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#4F8CFF" stopOpacity={0} />
            </linearGradient>
          </defs>
          <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} className="chart__axis" />
          <line x1={PAD} y1={PAD} x2={PAD} y2={H - PAD} className="chart__axis" />
          {maxPlays > 0 && (
            <text x={W - PAD} y={PAD - 8} className="chart__max" textAnchor="end">
              峰值 {Math.round(maxPlays / 1000)}k
            </text>
          )}
          {areaPath && <path d={areaPath} className="chart__area" fill="url(#vc-area-fill)" />}
          {path && <path d={path} className="chart__line" />}
          {points.map((p, i) => {
            const x = PAD + (i * (W - PAD * 2)) / (points.length - 1)
            const y = H - PAD - (p.plays / maxPlays) * (H - PAD * 2)
            return (
              <circle
                key={p.date}
                cx={x}
                cy={y}
                r={2.6}
                className="chart__dot"
              >
                <title>{`${p.date}：${p.plays.toLocaleString('zh-CN')} 播放`}</title>
              </circle>
            )
          })}
          <text x={PAD} y={H - 10} className="chart__label">
            {points[0]?.date}
          </text>
          <text x={W - PAD} y={H - 10} className="chart__label" textAnchor="end">
            {points[points.length - 1]?.date}
          </text>
        </svg>
      )}
    </section>
  )
}
