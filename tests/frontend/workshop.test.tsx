import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/frontend/src/App'
import { ApiError, createBrief, fetchBriefs } from '../../src/frontend/src/api'
import type { Brief, PlatformInfo } from '../../src/frontend/src/types'
import { BriefEditor } from '../../src/frontend/src/workshop/BriefEditor'
import { BriefForm } from '../../src/frontend/src/workshop/BriefForm'
import { BriefList } from '../../src/frontend/src/workshop/BriefList'
import { briefErrorMessage } from '../../src/frontend/src/workshop/briefErrors'
import { copyText, Workshop } from '../../src/frontend/src/workshop/Workshop'

const GOOD_BRIEF = '刷到就是缘分！\n今天三分钟讲透小户型收纳的三个关键动作。\n记得点赞收藏，关注我下期继续拆。'

const PLATFORMS: PlatformInfo[] = [
  { id: 'douyin', label: '抖音' },
  { id: 'channels', label: '视频号' },
  { id: 'xiaohongshu', label: '小红书' },
]

const BRIEF: Brief = {
  id: 1,
  topic: '小户型收纳改造',
  platform: 'douyin',
  style: '干货',
  engine: 'claude-api',
  content: GOOD_BRIEF,
  created_at: '2026-12-13 21:00:00',
  node: 'brief',
}

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status < 400, status, json: async () => body } as unknown as Response
}


/** 绕过 React 18 的 value tracker：走原型 setter 赋值，再派发 input/change 事件。 */
function setNativeValue(element: Element, value: string): void {
  const proto = Object.getPrototypeOf(element)
  const desc = Object.getOwnPropertyDescriptor(proto, 'value')
  if (desc && desc.set) {
    desc.set.call(element, value)
  } else {
    (element as HTMLInputElement).value = value
  }
  const eventName = element instanceof HTMLSelectElement ? 'change' : 'input'
  element.dispatchEvent(new Event(eventName, { bubbles: true }))
}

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
  vi.restoreAllMocks()
})

describe('BriefForm 选题卡', () => {
  it('渲染三字段并提交选题 payload', () => {
    const onSubmit = vi.fn()
    const { container, unmount } = render(<BriefForm platforms={PLATFORMS} busy={false} onSubmit={onSubmit} />)
    const topic = container.querySelector('input[aria-label="选题标题"]') as HTMLInputElement
    const style = container.querySelector('input[aria-label="风格"]') as HTMLInputElement
    const platform = container.querySelector('select[aria-label="平台"]') as HTMLSelectElement
    act(() => {
      setNativeValue(topic, '小户型收纳改造')
      setNativeValue(style, '干货')
      setNativeValue(platform, 'channels')
    })
    act(() => {
      container.querySelector('form button[type="submit"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(onSubmit).toHaveBeenCalledWith({ topic: '小户型收纳改造', platform: 'channels', style: '干货' })
    unmount()
  })

  it('选题为空时不提交', () => {
    const onSubmit = vi.fn()
    const { container, unmount } = render(<BriefForm platforms={PLATFORMS} busy={false} onSubmit={onSubmit} />)
    act(() => {
      container.querySelector('form button[type="submit"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(onSubmit).not.toHaveBeenCalled()
    unmount()
  })

  it('生成中态：按钮禁用且文案为「生成中…」防重复触发', () => {
    const { container, unmount } = render(<BriefForm platforms={PLATFORMS} busy={true} onSubmit={() => {}} />)
    const button = container.querySelector('button[type="submit"]') as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(button.textContent).toBe('生成中…')
    unmount()
  })
})

describe('BriefEditor 稿面编辑', () => {
  it('textarea 展示生成稿，编辑后保存回调新内容', () => {
    const onSave = vi.fn()
    const { container, unmount } = render(<BriefEditor brief={BRIEF} saving={false} onSave={onSave} onCopy={() => {}} />)
    const area = container.querySelector('textarea[aria-label="稿面编辑"]') as HTMLTextAreaElement
    expect(area.value).toBe(GOOD_BRIEF)
    act(() => {
      setNativeValue(area, '编辑后的口播稿')
    })
    const buttons = container.querySelectorAll('button')
    act(() => {
      buttons[0].dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(onSave).toHaveBeenCalledWith('编辑后的口播稿')
    unmount()
  })

  it('复制按钮触发 onCopy 回调', () => {
    const onCopy = vi.fn()
    const { container, unmount } = render(<BriefEditor brief={BRIEF} saving={false} onSave={() => {}} onCopy={onCopy} />)
    const buttons = container.querySelectorAll('button')
    act(() => {
      buttons[1].dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(onCopy).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('copyText 走 Clipboard API', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    await act(async () => {
      await copyText(GOOD_BRIEF)
    })
    expect(writeText).toHaveBeenCalledWith(GOOD_BRIEF)
  })
})

describe('BriefList 存量稿', () => {
  it('按时间倒序渲染，查看/复制按钮回调对应稿件', () => {
    const older: Brief = { ...BRIEF, id: 2, topic: '旧稿', created_at: '2026-12-12 10:00:00' }
    const onView = vi.fn()
    const onCopy = vi.fn()
    const { container, unmount } = render(<BriefList items={[BRIEF, older]} loading={false} onView={onView} onCopy={onCopy} />)
    const topics = Array.from(container.querySelectorAll('.briefrow__topic')).map((n) => n.textContent)
    expect(topics).toEqual(['小户型收纳改造', '旧稿'])
    const viewBtn = container.querySelectorAll('.briefrow__actions button')[0]
    const copyBtn = container.querySelectorAll('.briefrow__actions button')[1]
    act(() => {
      viewBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    act(() => {
      copyBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(onView).toHaveBeenCalledWith(BRIEF)
    expect(onCopy).toHaveBeenCalledWith(BRIEF)
    unmount()
  })

  it('空列表显示空态文案', () => {
    const { container, unmount } = render(<BriefList items={[]} loading={false} onView={() => {}} onCopy={() => {}} />)
    expect(container.textContent).toContain('暂无存量稿')
    unmount()
  })
})

describe('briefErrorMessage 三态文案', () => {
  it('缺密钥：明确「请配置密钥」而非 500', () => {
    expect(briefErrorMessage(503, '生成引擎未配置：请在 .env 设置 MAAS_API_KEY 与 MAAS_API_BASE')).toContain('请配置密钥')
    expect(briefErrorMessage(503, '生成引擎未配置：请在 .env 设置 MAAS_API_KEY 与 MAAS_API_BASE')).toContain('MAAS_API_KEY')
  })

  it('引擎不可用：明确文案不白屏', () => {
    expect(briefErrorMessage(503, '生成服务暂不可用：引擎返回 HTTP 502')).toContain('生成服务暂不可用')
  })

  it('口径不过：透出具体原因', () => {
    expect(briefErrorMessage(502, '钩子超长：首句 23 字（上限 15 字）')).toContain('钩子超长')
  })
})

describe('Workshop 生成主流程', () => {
  it('一键生成：请求期间按钮禁用，成功后稿面编辑器出现', async () => {
    let resolvePost: (value: unknown) => void = () => {}
    const gate = new Promise((resolve) => {
      resolvePost = resolve
    })
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/briefs' && method === 'GET') return jsonResponse({ items: [], total: 0 })
      if (url === '/api/briefs' && method === 'POST') return jsonResponse(await gate)
      return jsonResponse({})
    })
    vi.stubGlobal('fetch', fetchMock)

    const { container, unmount } = render(<Workshop platforms={PLATFORMS} />)
    const topic = container.querySelector('input[aria-label="选题标题"]') as HTMLInputElement
    act(() => {
      setNativeValue(topic, '小户型收纳改造')
    })
    const button = container.querySelector('button[type="submit"]') as HTMLButtonElement
    act(() => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    // 生成中态：按钮禁用 + 生成中文案
    expect(button.disabled).toBe(true)
    expect(button.textContent).toBe('生成中…')
    expect(fetchMock).toHaveBeenCalledWith('/api/briefs', expect.objectContaining({ method: 'POST' }))

    await act(async () => {
      resolvePost(BRIEF)
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(container.querySelector('textarea[aria-label="稿面编辑"]')).not.toBeNull()
    expect(container.textContent).toContain('稿面编辑')
    unmount()
  })

  it('生成失败态：错误提示 + 重试按钮，不白屏', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ detail: '生成服务暂不可用：引擎返回 HTTP 502' }, 503))
    vi.stubGlobal('fetch', fetchMock)
    const { container, unmount } = render(<Workshop platforms={PLATFORMS} />)
    const topic = container.querySelector('input[aria-label="选题标题"]') as HTMLInputElement
    act(() => {
      setNativeValue(topic, '小户型收纳改造')
    })
    act(() => {
      container.querySelector('button[type="submit"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    const errorbar = container.querySelector('.errorbar')
    expect(errorbar).not.toBeNull()
    expect(container.textContent).toContain('生成服务暂不可用')
    expect(errorbar?.textContent).toContain('重试')
    unmount()
  })

  it('缺密钥态：点击生成给「请配置密钥」提示而非 500', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ detail: '生成引擎未配置：请在 .env 设置 MAAS_API_KEY 与 MAAS_API_BASE' }, 503),
    )
    vi.stubGlobal('fetch', fetchMock)
    const { container, unmount } = render(<Workshop platforms={PLATFORMS} />)
    const topic = container.querySelector('input[aria-label="选题标题"]') as HTMLInputElement
    act(() => {
      setNativeValue(topic, '城市夜跑 vlog')
    })
    act(() => {
      container.querySelector('button[type="submit"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(container.textContent).toContain('请配置密钥')
    unmount()
  })
})

describe('路由 /workshop', () => {
  it('/workshop 渲染工作台，/ 渲染数据看板', () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/platforms') return jsonResponse({ platforms: PLATFORMS })
      if (url.startsWith('/api/overview')) return jsonResponse({ platform: 'douyin', plays: 1, likes: 1, comments: 1, followers: 1 })
      if (url.startsWith('/api/trend')) return jsonResponse({ points: [], total: 0 })
      if (url.startsWith('/api/contents')) return jsonResponse({ items: [] })
      if (url === '/api/briefs') return jsonResponse({ items: [], total: 0 })
      return jsonResponse({})
    })
    vi.stubGlobal('fetch', fetchMock)

    window.history.pushState({}, '', '/workshop')
    const { container: ws, unmount: unmountWs } = render(<App />)
    expect(ws.textContent).toContain('内容工作台')
    expect(ws.textContent).toContain('一键生成')
    expect(ws.textContent).not.toContain('内容明细')
    unmountWs()

    window.history.pushState({}, '', '/')
    const { container: db, unmount: unmountDb } = render(<App />)
    expect(db.textContent).toContain('内容明细')
    expect(db.textContent).not.toContain('一键生成')
    unmountDb()
  })
})

describe('api 错误映射', () => {
  it('ApiError 携带状态码与 detail', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ detail: '生成服务暂不可用' }, 503)))
    await expect(fetchBriefs()).rejects.toBeInstanceOf(ApiError)
    try {
      await fetchBriefs()
    } catch (err) {
      expect(err instanceof ApiError && err.status).toBe(503)
      expect(err instanceof ApiError && err.message).toBe('生成服务暂不可用')
    }
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ detail: '未知平台: bogus' }, 400)))
    await expect(createBrief({ topic: 'x', platform: 'douyin', style: '' })).rejects.toBeInstanceOf(ApiError)
  })
})
