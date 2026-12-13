import type { Brief } from '../types'

interface Props {
  items: Brief[]
  loading: boolean
  onView: (brief: Brief) => void
  onCopy: (brief: Brief) => void
}

function platformLabel(id: string): string {
  return { douyin: '抖音', channels: '视频号', xiaohongshu: '小红书' }[id] ?? id
}

/** 存量稿列表：时间倒序，可查看 / 复制。 */
export function BriefList({ items, loading, onView, onCopy }: Props) {
  if (loading) {
    return (
      <section className="panel brieflist" aria-label="存量稿件">
        <header className="panel__head">
          <h2>存量稿件</h2>
        </header>
        <div className="brieflist__skeleton">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="briefrow briefrow--skeleton" />
          ))}
        </div>
      </section>
    )
  }

  // 时间倒序（created_at 降序，同秒按 id 降序），与后端口径一致
  const sorted = [...items].sort(
    (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id,
  )

  return (
    <section className="panel brieflist" aria-label="存量稿件">
      <header className="panel__head">
        <h2>存量稿件</h2>
        <span className="brieflist__count">共 {sorted.length} 条</span>
      </header>
      {sorted.length === 0 ? (
        <p className="brieflist__empty">暂无存量稿，先在上方生成一条吧</p>
      ) : (
        <ul className="brieflist__rows">
          {sorted.map((brief) => (
            <li key={brief.id} className="briefrow">
              <div className="briefrow__main">
                <span className="briefrow__topic">{brief.topic}</span>
                <span className="briefrow__meta">
                  {platformLabel(brief.platform)} · {brief.style || '未指定风格'} · {brief.created_at}
                </span>
              </div>
              <div className="briefrow__actions">
                <button type="button" className="btn btn--sm" onClick={() => onView(brief)}>
                  查看
                </button>
                <button type="button" className="btn btn--sm" onClick={() => onCopy(brief)}>
                  复制
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
