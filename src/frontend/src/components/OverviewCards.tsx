import { formatCompact, formatExact } from '../format'
import type { Overview } from '../types'

interface Props {
  overview: Overview | null
  loading: boolean
}

/** 区块 2：4 张概览卡（播放/点赞/评论/涨粉），等宽网格。 */
export function OverviewCards({ overview, loading }: Props) {
  const cells: Array<{ key: string; label: string; value: number }> = overview
    ? [
        { key: 'plays', label: '播放量', value: overview.plays },
        { key: 'likes', label: '点赞', value: overview.likes },
        { key: 'comments', label: '评论', value: overview.comments },
        { key: 'followers', label: '涨粉', value: overview.followers },
      ]
    : []

  return (
    <section className="cards" aria-label="数据概览">
      {cells.map((cell) => (
        <div className="card" key={cell.key}>
          <span className="card__label">{cell.label}</span>
          {loading ? (
            <div className="card__skeleton" />
          ) : (
            <span
              className="card__value"
              title={`精确值：${formatExact(cell.value)}`}
            >
              {formatCompact(cell.value)}
            </span>
          )}
        </div>
      ))}
    </section>
  )
}
