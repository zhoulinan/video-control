export type PlatformId = 'douyin' | 'channels' | 'xiaohongshu'
export type Range = 7 | 30 | 90
export type SortKey = 'plays'
export type SortDir = 'desc' | 'asc'

export interface PlatformInfo {
  id: PlatformId
  label: string
}

export interface Overview {
  platform: PlatformId
  label: string
  range: number
  plays: number
  likes: number
  comments: number
  followers: number
}

export interface TrendPoint {
  date: string
  plays: number
}

export interface Trend {
  platform: PlatformId
  range: number
  points: TrendPoint[]
  total: number
}

export interface ContentItem {
  title: string
  published_at: string
  plays: number
  likes: number
  comments: number
}

export interface Contents {
  platform: PlatformId
  range: number
  sort: string
  items: ContentItem[]
}

// V-003 内容工作台
export interface Brief {
  id: number
  topic: string
  platform: PlatformId
  style: string
  engine: string
  content: string
  created_at: string
  node: string
}

export interface BriefsResponse {
  items: Brief[]
  total: number
}

// V-004 Agent 编排面板
export type NodeKind = 'real' | 'mock' | 'placeholder'

export interface OrchestratorNode {
  id: string
  label: string
  kind: NodeKind
  badge: string
  hint: string
}

export interface OrchestratorEdge {
  from: string
  to: string
}

export interface OrchestratorNodesResponse {
  nodes: OrchestratorNode[]
  edges: OrchestratorEdge[]
}

export interface OrchestratorStats {
  platform: string
  label: string
  range: number
  generated: number
  window_start: string
  window_end: string
  mock_counted: boolean
  note: string
}
