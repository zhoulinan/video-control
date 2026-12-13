import type { ContentItem, SortDir, SortKey } from './types'

/** 纯函数排序：返回新数组，不改原数组（便于组件测试）。 */
export function sortContents(
  items: ContentItem[],
  key: SortKey,
  dir: SortDir,
): ContentItem[] {
  return [...items].sort((a, b) => {
    const diff = a[key] - b[key]
    return dir === 'desc' ? diff * -1 : diff
  })
}
