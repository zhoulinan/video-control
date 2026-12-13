import { describe, expect, it } from 'vitest'
import { sortContents } from '../../src/frontend/src/sort'
import type { ContentItem } from '../../src/frontend/src/types'

const items: ContentItem[] = [
  { title: 'a', published_at: '2026-12-01', plays: 300, likes: 3, comments: 1 },
  { title: 'b', published_at: '2026-12-02', plays: 100, likes: 1, comments: 0 },
  { title: 'c', published_at: '2026-12-03', plays: 200, likes: 2, comments: 0 },
]

describe('sortContents', () => {
  it('降序按播放排序', () => {
    expect(sortContents(items, 'plays', 'desc').map((i) => i.plays)).toEqual([300, 200, 100])
  })

  it('升序按播放排序', () => {
    expect(sortContents(items, 'plays', 'asc').map((i) => i.plays)).toEqual([100, 200, 300])
  })

  it('不修改原数组', () => {
    const copy = [...items]
    sortContents(items, 'plays', 'asc')
    expect(items).toEqual(copy)
  })
})
