import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { ContentTable } from '../../src/frontend/src/components/ContentTable'
import { EmptyState } from '../../src/frontend/src/components/States'
import type { ContentItem } from '../../src/frontend/src/types'

const items: ContentItem[] = [
  { title: '城市夜跑 vlog｜江边十公里', published_at: '2026-12-06', plays: 321_376, likes: 19_200, comments: 582 },
  { title: '周末市集探店合集', published_at: '2026-12-05', plays: 287_000, likes: 17_100, comments: 512 },
  { title: '十分钟学会家常红烧肉', published_at: '2026-12-04', plays: 198_440, likes: 11_800, comments: 356 },
]

function render(ui: React.ReactElement) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => {
    root.render(ui)
  })
  return {
    container,
    root,
    unmount: () => {
      act(() => {
        root.unmount()
      })
      container.remove()
    },
  }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ContentTable', () => {
  it('按播放降序渲染并高亮排序列', () => {
    const { container, unmount } = render(
      <ContentTable items={items} sortDir="desc" loading={false} onSortToggle={() => {}} />,
    )
    const rows = container.querySelectorAll('tbody tr')
    expect(rows).toHaveLength(3)
    const firstPlays = rows[0].querySelectorAll('td')[2].textContent
    expect(firstPlays).toBe('32.14万') // 321376 → 32.14万
    const arrow = container.querySelector('.table__arrow')
    expect(arrow?.textContent).toBe('▼')
    unmount()
  })

  it('点击播放列切换升序并更新箭头', () => {
    let dir: 'desc' | 'asc' = 'desc'
    const { container, root, unmount } = render(
      <ContentTable items={items} sortDir={dir} loading={false} onSortToggle={() => {
        dir = dir === 'desc' ? 'asc' : 'desc'
      }} />,
    )
    const sortHeader = container.querySelector('.table__sortable')
    expect(sortHeader).not.toBeNull()
    act(() => {
      sortHeader?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(dir).toBe('asc')
    // 模拟父组件以新 sortDir 重渲染（真实场景由 App 的 URL 状态驱动）
    act(() => {
      root.render(
        <ContentTable items={items} sortDir={dir} loading={false} onSortToggle={() => {}} />,
      )
    })
    expect(container.querySelector('.table__arrow')?.textContent).toBe('▲')
    unmount()
  })

  it('空列表不渲染表格行', () => {
    const { container, unmount } = render(
      <ContentTable items={[]} sortDir="desc" loading={false} onSortToggle={() => {}} />,
    )
    expect(container.querySelectorAll('tbody tr')).toHaveLength(0)
    unmount()
  })
})

describe('EmptyState', () => {
  it('渲染空态插画与文案', () => {
    const { container, unmount } = render(<EmptyState text="该平台暂无数据" />)
    expect(container.querySelector('.empty__art')).not.toBeNull()
    expect(container.textContent).toContain('该平台暂无数据')
    unmount()
  })
})
