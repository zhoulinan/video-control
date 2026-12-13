import { formatCompact, formatExact } from '../format'
import { sortContents } from '../sort'
import type { ContentItem, SortDir } from '../types'

interface Props {
  items: ContentItem[]
  sortDir: SortDir
  onSortToggle: () => void
  loading: boolean
}

/** 区块 4：内容明细表（标题/发布时间/播放/点赞/评论，播放列排序+高亮）。 */
export function ContentTable({ items, sortDir, onSortToggle, loading }: Props) {
  const sorted = sortContents(items, 'plays', sortDir)
  const arrow = sortDir === 'desc' ? '▼' : '▲'

  if (loading) {
    return (
      <section className="panel table" aria-label="内容明细">
        <header className="panel__head">
          <h2>内容明细</h2>
        </header>
        <div className="table__skeleton">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="table__row table__row--skeleton" />
          ))}
        </div>
      </section>
    )
  }

  return (
    <section className="panel table" aria-label="内容明细">
      <header className="panel__head">
        <h2>内容明细</h2>
        <span className="table__count">共 {sorted.length} 条</span>
      </header>
      <table className="table__grid">
        <thead>
          <tr>
            <th>标题</th>
            <th>发布时间</th>
            <th className="table__sortable" onClick={onSortToggle} aria-sort={sortDir === 'desc' ? 'descending' : 'ascending'}>
              <button type="button" className="table__sortbtn">
                播放 <span className="table__arrow" aria-hidden="true">{arrow}</span>
              </button>
            </th>
            <th>点赞</th>
            <th>评论</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((item, i) => (
            <tr key={`${item.title}-${i}`}>
              <td className="table__title" title={item.title}>{item.title}</td>
              <td className="table__date">{item.published_at}</td>
              <td>
                <span className="table__num" title={`精确值：${formatExact(item.plays)}`}>
                  {formatCompact(item.plays)}
                </span>
              </td>
              <td>
                <span title={`精确值：${formatExact(item.likes)}`}>{formatCompact(item.likes)}</span>
              </td>
              <td>
                <span title={`精确值：${formatExact(item.comments)}`}>{formatCompact(item.comments)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
