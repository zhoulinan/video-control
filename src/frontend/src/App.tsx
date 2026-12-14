import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, fetchContents, fetchOverview, fetchPlatforms, fetchTrend } from './api'
import { ContentTable } from './components/ContentTable'
import { EmptyState, ErrorBar } from './components/States'
import { OverviewCards } from './components/OverviewCards'
import { PlatformTabs } from './components/PlatformTabs'
import { TrendChart } from './components/TrendChart'
import { getPathname, navigate } from './router'
import type { Contents, Overview, PlatformInfo, Range, SortDir, Trend } from './types'
import { Orchestrator } from './orchestrator/Orchestrator'
import { Workshop } from './workshop/Workshop'

type LoadState = 'loading' | 'ready' | 'error'

interface UrlState {
  platform: string
  range: Range
  sortDir: SortDir
}

const DEFAULT_URL: UrlState = { platform: 'douyin', range: 7, sortDir: 'desc' }

function readUrl(): UrlState {
  const params = new URLSearchParams(window.location.search)
  const platform = params.get('platform') ?? DEFAULT_URL.platform
  const rangeParam = Number(params.get('range'))
  const range: Range = [7, 30, 90].includes(rangeParam) ? (rangeParam as Range) : DEFAULT_URL.range
  const sortDir: SortDir = params.get('sort') === 'plays_asc' ? 'asc' : 'desc'
  return { platform, range, sortDir }
}

function writeUrl(state: UrlState): void {
  const params = new URLSearchParams()
  params.set('platform', state.platform)
  params.set('range', String(state.range))
  params.set('sort', state.sortDir === 'asc' ? 'plays_asc' : 'plays')
  window.history.pushState(state, '', `?${params.toString()}`)
}

export function App() {
  const [platforms, setPlatforms] = useState<PlatformInfo[]>([])
  const [url, setUrl] = useState<UrlState>(readUrl)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [trend, setTrend] = useState<Trend | null>(null)
  const [contents, setContents] = useState<Contents | null>(null)
  const [state, setState] = useState<LoadState>('loading')
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [route, setRoute] = useState(getPathname())
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // 平台列表（一次性）
  useEffect(() => {
    const ctrl = new AbortController()
    fetchPlatforms(ctrl.signal)
      .then((res) => {
        if (mountedRef.current) setPlatforms(res.platforms)
      })
      .catch(() => {
        // 平台列表失败不阻断主视图，主数据失败会走错误条
      })
    return () => ctrl.abort()
  }, [])

  // 主数据：平台 + 时间范围 + 排序变化时加载（sort 透传后端；前端纯函数排序保持一致结果）
  useEffect(() => {
    const ctrl = new AbortController()
    setState('loading')
    setError('')
    const sort = url.sortDir === 'asc' ? 'plays_asc' : 'plays'
    Promise.all([
      fetchOverview(url.platform, url.range, ctrl.signal),
      fetchTrend(url.platform, url.range, ctrl.signal),
      fetchContents(url.platform, url.range, sort, ctrl.signal),
    ])
      .then(([ov, tr, co]) => {
        if (!mountedRef.current) return
        setOverview(ov)
        setTrend(tr)
        setContents(co)
        setState('ready')
      })
      .catch((err: unknown) => {
        if (!mountedRef.current) return
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof ApiError ? err.message : '未知错误')
        setState('error')
      })
    return () => ctrl.abort()
  }, [url.platform, url.range, url.sortDir, retryKey])

  // 浏览器前进/后退同步（含 / 与 /workshop 切换）
  useEffect(() => {
    const onPop = () => setRoute(getPathname())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const changeUrl = useCallback((next: Partial<UrlState>) => {
    setUrl((prev) => {
      const merged = { ...prev, ...next }
      writeUrl(merged)
      return merged
    })
  }, [])

  const isEmpty = state === 'ready' && contents !== null && contents.items.length === 0

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar__brand">
          <span className="topbar__logo">VC</span>
          <span className="topbar__name">短视频运营中控台</span>
        </div>
        <nav className="nav" aria-label="主导航">
          <button
            type="button"
            className={route === '/' ? 'nav__link nav__link--active' : 'nav__link'}
            onClick={() => navigate('/')}
          >
            数据看板
          </button>
          <button
            type="button"
            className={route === '/workshop' ? 'nav__link nav__link--active' : 'nav__link'}
            onClick={() => navigate('/workshop')}
          >
            内容工作台
          </button>
          <button
            type="button"
            className={route === '/orchestrator' ? 'nav__link nav__link--active' : 'nav__link'}
            onClick={() => navigate('/orchestrator')}
          >
            Agent 编排
          </button>
        </nav>
        {route === '/' && platforms.length > 0 && (
          <PlatformTabs
            platforms={platforms}
            active={url.platform}
            onChange={(id) => changeUrl({ platform: id })}
          />
        )}
        <div className="topbar__actions">
          {/* 区块 5/6 降级占位：账号选择器与导出按钮不实现 */}
          <span className="topbar__placeholder" title="跨账号对比：P1 占位">账号选择器（占位）</span>
          <span className="topbar__placeholder" title="数据导出：P1 占位">导出（占位）</span>
        </div>
      </header>

      <main className="main">
        {route === '/orchestrator' ? (
          <Orchestrator platforms={platforms} />
        ) : route === '/workshop' ? (
          <Workshop platforms={platforms} />
        ) : state === 'error' ? (
          <ErrorBar message={error} onRetry={() => setRetryKey((k) => k + 1)} />
        ) : (
          <>
            <OverviewCards overview={overview} loading={state === 'loading'} />
            {isEmpty ? (
              <EmptyState text="该平台暂无数据" />
            ) : (
              <>
                <TrendChart
                  trend={trend}
                  range={url.range}
                  loading={state === 'loading'}
                  onRangeChange={(range) => changeUrl({ range })}
                />
                <ContentTable
                  items={contents?.items ?? []}
                  sortDir={url.sortDir}
                  loading={state === 'loading'}
                  onSortToggle={() =>
                    changeUrl({ sortDir: url.sortDir === 'desc' ? 'asc' : 'desc' })
                  }
                />
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}
