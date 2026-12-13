import { describe, expect, it } from 'vitest'
import { formatCompact, formatExact } from '../../src/frontend/src/format'

describe('formatCompact', () => {
  it('千以下不缩写', () => {
    expect(formatCompact(0)).toBe('0')
    expect(formatCompact(999)).toBe('999')
    expect(formatCompact(9999)).toBe('9999')
  })

  it('万量级缩写并去尾零', () => {
    expect(formatCompact(15000)).toBe('1.5万')
    expect(formatCompact(123456)).toBe('12.35万')
    expect(formatCompact(1_000_000)).toBe('100万')  // 100 万 = 1,000,000
  })

  it('亿量级缩写', () => {
    expect(formatCompact(123456789)).toBe('1.23亿')
    expect(formatCompact(100000000)).toBe('1亿')
  })

  it('非法值兜底', () => {
    expect(formatCompact(Number.NaN)).toBe('-')
    expect(formatCompact(Number.POSITIVE_INFINITY)).toBe('-')
  })
})

describe('formatExact', () => {
  it('千分位精确值', () => {
    expect(formatExact(1234567)).toBe('1,234,567')
  })
})
