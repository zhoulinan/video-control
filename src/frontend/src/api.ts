import type { Contents, Overview, PlatformInfo, Trend } from './types'

export class ApiError extends Error {}

async function getJSON<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, { signal })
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
    throw new ApiError(detail)
  }
  return (await res.json()) as T
}

export function fetchPlatforms(signal?: AbortSignal): Promise<{ platforms: PlatformInfo[] }> {
  return getJSON('/api/platforms', signal)
}

export function fetchOverview(platform: string, signal?: AbortSignal): Promise<Overview> {
  return getJSON(`/api/overview?platform=${encodeURIComponent(platform)}`, signal)
}

export function fetchTrend(platform: string, range: number, signal?: AbortSignal): Promise<Trend> {
  return getJSON(`/api/trend?platform=${encodeURIComponent(platform)}&range=${range}`, signal)
}

export function fetchContents(platform: string, range: number, signal?: AbortSignal): Promise<Contents> {
  return getJSON(`/api/contents?platform=${encodeURIComponent(platform)}&range=${range}&sort=plays`, signal)
}
