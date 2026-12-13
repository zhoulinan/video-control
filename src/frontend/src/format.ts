/** 数值格式化：万/亿缩写，hover 精确值由 title 属性提供。 */

function trimZeros(n: number): string {
  return n.toFixed(2).replace(/\.?0+$/, '')
}

export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return '-'
  const abs = Math.abs(value)
  if (abs >= 1e8) return `${trimZeros(value / 1e8)}亿`
  if (abs >= 1e4) return `${trimZeros(value / 1e4)}万`
  return `${value}`
}

export function formatExact(value: number): string {
  if (!Number.isFinite(value)) return '-'
  return value.toLocaleString('zh-CN')
}
