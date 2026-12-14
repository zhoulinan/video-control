import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/frontend/src/App'
import { ApiError, fetchOrchestratorNodes, fetchOrchestratorStats, triggerOrchestratorNode } from '../../src/frontend/src/api'
import type { Brief, OrchestratorNode, PlatformInfo } from '../../src/frontend/src/types'
import { Orchestrator } from '../../src/frontend/src/orchestrator/Orchestrator'

const GOOD_BRIEF = '刷到就是缘分！\n今天三分钟讲透小户型收纳的三个关键动作。\n记得点赞收藏，关注我下期继续拆。'

const PLATFORMS: PlatformInfo[] = [
  { id: 'douyin', label: '抖音' },
  { id: 'channels', label: '视频号' },
  { id: 'xiaohongshu', label: '小红书' },
]

const NODES: OrchestratorNode[] = [
  { id: 'topic', label: '选题 Agent', kind: 'mock', badge: '数据 mock，V-002 延期', hint: '选题数据输入为 mock。' },
  { id: 'brief', label: '文案 Agent', kind: 'real', badge: '真实能力', hint: '真实能力：点击触发即调生成管线真实出稿并留痕。' },
  { id: 'spoken', label: '口播 Agent', kind: 'placeholder', badge: 'P2 边界', hint: '占位：P2 边界。' },
  { id: 'analytics', label: '数据分析 Agent', kind: 'placeholder', badge: '能力未定义', hint: '占位：能力未定义。' },
  { id: 'traffic', label: '引流 Agent', kind: 'placeholder', badge: '能力未定义', hint: '占位：能力未定义。' },
]

const BRIEF: Brief = {
  id: 1,
  topic: '小户型收纳改造',
  platform: 'douyin',
  style: '干货',
  engine: 'claude-api',
  content: GOOD_BRIEF,
  created_at: '2026-12-14 23:00:00',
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

/** 冲刷挂载期异步请求（nodes/stats fetch）并完成 act 包裹的状态更新。 */
async function flushLoad(): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
}

/** 编排面板 fetch mock：nodes/stats 可控，trigger 可控（gate 模拟真实请求耗时）。 */
function stubOrchestratorFetch(opts: { triggerStatus?: number; triggerBody?: unknown; stats?: unknown } = {}) {
  const calls: { url: string; init?: RequestInit }[] = []
  let resolveTrigger: (value: unknown) => void = () => {}
  const gate = new Promise((resolve) => {
    resolveTrigger = resolve
  })
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    if (url === '/api/orchestrator/nodes') return jsonResponse({ nodes: NODES, edges: [] })
    if (url.startsWith('/api/orchestrator/stats')) return jsonResponse(opts.stats ?? { platform: 'douyin', label: '抖音', range: 7, generated: 0, window_start: '2026-12-08', window_end: '2026-12-14', mock_counted: false, note: 'mock/占位节点触发返回 400 不入库，不计入真实能力统计' })
    if (url === '/api/orchestrator/trigger' && init?.method === 'POST') {
      if (opts.triggerStatus !== undefined) return jsonResponse(opts.triggerBody ?? { detail: 'mock' }, opts.triggerStatus)
      return jsonResponse(await gate)
    }
    return jsonResponse({})
  })
  vi.stubGlobal('fetch', fetchMock)
  return { calls, resolveTrigger, fetchMock }
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('编排面板节点图（实心/空心视觉区分）', () => {
  it('五角色节点渲染：文案实心，其余空心+角标（mock 边界机器可检）', async () => {
    stubOrchestratorFetch()
    const { container, unmount } = render(<Orchestrator platforms={PLATFORMS} />)
    await flushLoad()
    const solids = container.querySelectorAll('.node--solid')
    const hollows = container.querySelectorAll('.node--hollow')
    expect(solids.length).toBe(1)
    expect(hollows.length).toBe(4)
    expect(solids[0].getAttribute('data-node')).toBe('brief')
    expect(container.textContent).toContain('数据 mock，V-002 延期')
    expect(container.textContent).toContain('P2 边界')
    expect(container.textContent).toContain('能力未定义')
    expect(container.textContent).toContain('Agent 编排面板')
    unmount()
  })

  it('点击选题 Agent：调触发接口 → 400 → 弹明确 mock 态，不流转不白屏', async () => {
    stubOrchestratorFetch({ triggerStatus: 400, triggerBody: { detail: '选题 Agent 数据输入为 mock（V-002 延期）：无真实采集数据，触发被拒绝，不流转' } })
    const { container, unmount } = render(<Orchestrator platforms={PLATFORMS} />)
    await flushLoad()
    const topicBtn = container.querySelector('[data-node="topic"]') as HTMLButtonElement
    await act(async () => {
      topicBtn.click()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(container.textContent).toContain('选题 Agent')
    expect(container.textContent).toContain('mock 态')
    expect(container.textContent).toContain('触发被拒绝')
    expect(container.textContent).toContain('V-002')
    // 不流转：真实节点表单不出现
    expect(container.querySelector('.orch__trigger')).toBeNull()
    unmount()
  })

  it('点击数据分析/引流 Agent：400 + 能力未定义明确态', async () => {
    stubOrchestratorFetch({ triggerStatus: 400, triggerBody: { detail: '数据分析 Agent 能力未定义：占位不实现，触发被拒绝，不流转' } })
    const { container, unmount } = render(<Orchestrator platforms={PLATFORMS} />)
    await flushLoad()
    const btn = container.querySelector('[data-node="analytics"]') as HTMLButtonElement
    await act(async () => {
      btn.click()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(container.textContent).toContain('占位态')
    expect(container.textContent).toContain('能力未定义')
    unmount()
  })
})

describe('编排面板真实节点触发（文案 Agent）', () => {
  it('点击文案节点展开表单，提交触发真实生成：参数透传 + loading 防重 + 出稿', async () => {
    const { calls, resolveTrigger, fetchMock } = stubOrchestratorFetch()
    const { container, unmount } = render(<Orchestrator platforms={PLATFORMS} />)
    await flushLoad()

    const briefBtn = container.querySelector('[data-node="brief"]') as HTMLButtonElement
    act(() => {
      briefBtn.click()
    })
    // 真实节点点击：展开触发表单（不调触发接口）
    expect(container.querySelector('.orch__trigger')).not.toBeNull()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/orchestrator/trigger', expect.anything())

    const topic = container.querySelector('input[aria-label="选题标题"]') as HTMLInputElement
    const style = container.querySelector('input[aria-label="风格"]') as HTMLInputElement
    const platform = container.querySelector('select[aria-label="平台"]') as HTMLSelectElement
    act(() => {
      setNativeValue(topic, '小户型收纳改造')
      setNativeValue(style, '干货')
      setNativeValue(platform, 'channels')
    })
    const triggerBtn = container.querySelector('.orch__trigger button[type="submit"]') as HTMLButtonElement
    expect(triggerBtn.textContent).toBe('触发文案 Agent')
    act(() => {
      triggerBtn.click()
    })
    // loading 防重：请求期间按钮禁用 + 触发中文案
    expect(triggerBtn.disabled).toBe(true)
    expect(triggerBtn.textContent).toBe('生成中…')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/orchestrator/trigger',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ node: 'brief', topic: '小户型收纳改造', platform: 'channels', style: '干货' }),
      }),
    )

    await act(async () => {
      resolveTrigger(BRIEF)
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(container.querySelector('textarea[aria-label="稿面编辑"]')).not.toBeNull()
    expect(calls.some((c) => c.url.startsWith('/api/orchestrator/stats'))).toBe(true) // 生成后刷新统计
    unmount()
  })

  it('真实节点触发失败：明确错误提示不白屏（缺密钥态）', async () => {
    stubOrchestratorFetch({
      triggerStatus: 503,
      triggerBody: { detail: '生成引擎未配置：请在 .env 设置 MAAS_API_KEY 与 MAAS_API_BASE（密钥勿入库）' },
    })
    const { container, unmount } = render(<Orchestrator platforms={PLATFORMS} />)
    await flushLoad()
    act(() => {
      (container.querySelector('[data-node="brief"]') as HTMLButtonElement).click()
    })
    const topic = container.querySelector('input[aria-label="选题标题"]') as HTMLInputElement
    act(() => {
      setNativeValue(topic, '城市夜跑 vlog')
    })
    act(() => {
      container.querySelector('.orch__trigger button[type="submit"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(container.textContent).toContain('请配置密钥')
    expect(container.querySelector('.errorbar')).not.toBeNull()
    unmount()
  })

  it('统计条：与看板同窗口口径，mock 不计入', async () => {
    stubOrchestratorFetch({
      stats: { platform: 'douyin', label: '抖音', range: 7, generated: 3, window_start: '2026-12-08', window_end: '2026-12-14', mock_counted: false, note: 'mock/占位节点触发返回 400 不入库，不计入真实能力统计' },
    })
    const { container, unmount } = render(<Orchestrator platforms={PLATFORMS} />)
    await flushLoad()
    expect(container.textContent).toContain('真实能力统计')
    expect(container.textContent).toContain('抖音')
    expect(container.textContent).toContain('近 7 天真实生成')
    expect(container.textContent).toContain('3')
    expect(container.textContent).toContain('mock/占位节点触发返回 400 不入库')
    unmount()
  })
})

describe('api 编排接口', () => {
  it('fetchOrchestratorNodes / fetchOrchestratorStats / triggerOrchestratorNode 错误映射', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ detail: '选题 Agent 数据输入为 mock' }, 400)))
    await expect(fetchOrchestratorNodes()).rejects.toBeInstanceOf(ApiError)
    await expect(fetchOrchestratorStats('douyin', 7)).rejects.toBeInstanceOf(ApiError)
    await expect(triggerOrchestratorNode({ node: 'topic' })).rejects.toBeInstanceOf(ApiError)
    try {
      await triggerOrchestratorNode({ node: 'topic' })
    } catch (err) {
      expect(err instanceof ApiError && err.status).toBe(400)
      expect(err instanceof ApiError && err.message).toBe('选题 Agent 数据输入为 mock')
    }
  })
})

describe('路由 /orchestrator', () => {
  it('/orchestrator 渲染编排面板，/ 渲染数据看板，/workshop 不回归', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/platforms') return jsonResponse({ platforms: PLATFORMS })
      if (url === '/api/orchestrator/nodes') return jsonResponse({ nodes: NODES, edges: [] })
      if (url.startsWith('/api/orchestrator/stats')) return jsonResponse({ generated: 0 })
      if (url.startsWith('/api/overview')) return jsonResponse({ platform: 'douyin', plays: 1, likes: 1, comments: 1, followers: 1 })
      if (url.startsWith('/api/trend')) return jsonResponse({ points: [], total: 0 })
      if (url.startsWith('/api/contents')) return jsonResponse({ items: [] })
      if (url === '/api/briefs') return jsonResponse({ items: [], total: 0 })
      return jsonResponse({})
    })
    vi.stubGlobal('fetch', fetchMock)

    window.history.pushState({}, '', '/orchestrator')
    const { container: orch, unmount: unmountOrch } = render(<App />)
    await flushLoad()
    expect(orch.textContent).toContain('Agent 编排面板')
    expect(orch.textContent).toContain('文案 Agent')
    expect(orch.textContent).not.toContain('内容明细')
    unmountOrch()

    window.history.pushState({}, '', '/workshop')
    const { container: ws, unmount: unmountWs } = render(<App />)
    expect(ws.textContent).toContain('内容工作台')
    expect(ws.textContent).toContain('一键生成')
    unmountWs()

    window.history.pushState({}, '', '/')
    const { container: db, unmount: unmountDb } = render(<App />)
    expect(db.textContent).toContain('内容明细')
    expect(db.textContent).not.toContain('Agent 编排面板')
    unmountDb()
  })
})
