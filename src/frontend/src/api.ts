import type { Brief, BriefsResponse, Contents, OrchestratorNodesResponse, OrchestratorStats, Overview, PlatformInfo, Trend } from './types'

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function requestJSON<T>(
  path: string,
  options?: { method?: string; body?: unknown; signal?: AbortSignal },
): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: options?.method ?? 'GET',
      headers: options?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options?.signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError('网络请求失败，请检查后端服务是否启动')
  }
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const body = await res.json() as { detail?: string }
      if (body.detail) detail = body.detail
    } catch {
      // 非 JSON 错误体：保留状态码
    }
    throw new ApiError(detail, res.status)
  }
  return (await res.json()) as T
}

export function fetchPlatforms(signal?: AbortSignal): Promise<{ platforms: PlatformInfo[] }> {
  return requestJSON('/api/platforms', { signal })
}

export function fetchOverview(platform: string, range: number, signal?: AbortSignal): Promise<Overview> {
  // 与 trend/contents 同 range 时间窗口口径（后端 date_window 过滤）
  return requestJSON(`/api/overview?platform=${encodeURIComponent(platform)}&range=${range}`, { signal })
}

export function fetchTrend(platform: string, range: number, signal?: AbortSignal): Promise<Trend> {
  return requestJSON(`/api/trend?platform=${encodeURIComponent(platform)}&range=${range}`, { signal })
}

export function fetchContents(platform: string, range: number, sort: string, signal?: AbortSignal): Promise<Contents> {
  // sort 透传后端（plays | plays_asc），后端 ORDER BY 分支均可达
  return requestJSON(`/api/contents?platform=${encodeURIComponent(platform)}&range=${range}&sort=${encodeURIComponent(sort)}`, { signal })
}

// V-003 内容工作台
export function fetchBriefs(signal?: AbortSignal): Promise<BriefsResponse> {
  return requestJSON('/api/briefs', { signal })
}

export function createBrief(
  payload: { topic: string; platform: PlatformInfo['id']; style: string },
  signal?: AbortSignal,
): Promise<Brief> {
  return requestJSON('/api/briefs', { method: 'POST', body: payload, signal })
}

export function updateBrief(id: number, content: string, signal?: AbortSignal): Promise<Brief> {
  return requestJSON(`/api/briefs/${id}`, { method: 'PUT', body: { content }, signal })
}

// V-004 Agent 编排面板
export function fetchOrchestratorNodes(signal?: AbortSignal): Promise<OrchestratorNodesResponse> {
  return requestJSON('/api/orchestrator/nodes', { signal })
}

export function triggerOrchestratorNode(
  payload: { node: string; topic?: string; platform?: string; style?: string },
  signal?: AbortSignal,
): Promise<Brief> {
  return requestJSON('/api/orchestrator/trigger', { method: 'POST', body: payload, signal })
}

export function fetchOrchestratorStats(platform: string, range: number, signal?: AbortSignal): Promise<OrchestratorStats> {
  // 与看板 overview 同 platform + range 窗口口径（后端 date_window 同源）
  return requestJSON(
    `/api/orchestrator/stats?platform=${encodeURIComponent(platform)}&range=${range}`,
    { signal },
  )
}
