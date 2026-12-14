import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, fetchOrchestratorNodes, fetchOrchestratorStats, triggerOrchestratorNode, updateBrief } from '../api'
import { ErrorBar } from '../components/States'
import type { Brief, OrchestratorNode, OrchestratorStats, PlatformInfo } from '../types'
import { BriefEditor } from '../workshop/BriefEditor'
import { BriefForm, type BriefPayload } from '../workshop/BriefForm'
import { briefErrorMessage } from '../workshop/briefErrors'
import { copyText } from '../workshop/Workshop'
import { NodeGraph } from './NodeGraph'

type LoadState = 'loading' | 'ready' | 'error'

/** V-004 Agent 编排面板：链路可视 + 手动触发（不做自动 DAG）。
 *  - 文案 Agent（真实）：点击 → 参数表单 → 「触发文案 Agent」→ 真实生成留痕（briefs 表）；
 *  - 选题/数据分析/引流等 mock/占位节点：点击 → 调触发接口 → 后端 400 + 明确文案 → 弹明确态，不流转；
 *  - 真实能力统计与看板同 platform+range 窗口口径，mock/占位触发不计入。 */
export function Orchestrator({ platforms }: { platforms: PlatformInfo[] }) {
  const [nodes, setNodes] = useState<OrchestratorNode[]>([])
  const [graphState, setGraphState] = useState<LoadState>('loading')
  const [graphError, setGraphError] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [triggering, setTriggering] = useState(false)
  const [triggerError, setTriggerError] = useState('')
  const [lastPayload, setLastPayload] = useState<BriefPayload | null>(null)
  const [notice, setNotice] = useState<{ node: OrchestratorNode; message: string } | null>(null)

  const [brief, setBrief] = useState<Brief | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const [stats, setStats] = useState<OrchestratorStats | null>(null)
  const [statsState, setStatsState] = useState<LoadState>('loading')
  const [statsError, setStatsError] = useState('')

  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const refreshNodes = useCallback(async () => {
    setGraphState('loading')
    setGraphError('')
    try {
      const res = await fetchOrchestratorNodes()
      if (!mountedRef.current) return
      setNodes(res.nodes)
      setGraphState('ready')
    } catch (err) {
      if (!mountedRef.current) return
      setGraphError(err instanceof ApiError ? err.message : '未知错误')
      setGraphState('error')
    }
  }, [])

  useEffect(() => {
    void refreshNodes()
  }, [refreshNodes, retryKey])

  const refreshStats = useCallback(async (platform: string) => {
    setStatsState('loading')
    setStatsError('')
    try {
      const res = await fetchOrchestratorStats(platform, 7)
      if (!mountedRef.current) return
      setStats(res)
      setStatsState('ready')
    } catch (err) {
      if (!mountedRef.current) return
      setStatsError(err instanceof ApiError ? err.message : '未知错误')
      setStatsState('error')
    }
  }, [])

  useEffect(() => {
    void refreshStats('douyin')
  }, [refreshStats])

  const nodeById = useCallback(
    (id: string) => nodes.find((n) => n.id === id) ?? null,
    [nodes],
  )

  /** 点击节点：真实节点展开触发表单；mock/占位节点调触发接口（后端 400 + 明确文案）后弹明确态。 */
  const handleNodeClick = useCallback(
    async (node: OrchestratorNode) => {
      setSelectedId(node.id)
      setTriggerError('')
      if (node.kind === 'real') {
        setNotice(null)
        return
      }
      try {
        // mock/占位触发：接口必须返回 400 + 明确文案（不静默忽略、不白屏）
        await triggerOrchestratorNode({ node: node.id })
        if (!mountedRef.current) return
        setNotice({ node, message: `${node.label}：${node.hint}` })
      } catch (err) {
        if (!mountedRef.current) return
        const message = err instanceof ApiError ? err.message : '未知错误'
        setNotice({ node, message })
      }
    },
    [],
  )

  /** 真实节点手动触发：参数前端实际传值 → 后端实际接收 → /api/briefs 同源管线真实生成留痕。 */
  const handleTrigger = useCallback(
    async (payload: BriefPayload) => {
      if (triggering) return // 触发中态：防重复触发
      setLastPayload(payload)
      setTriggering(true)
      setTriggerError('')
      try {
        const created = await triggerOrchestratorNode({ node: 'brief', ...payload })
        if (!mountedRef.current) return
        setBrief(created)
        setNotice(null)
        await refreshStats(created.platform)
      } catch (err) {
        if (!mountedRef.current) return
        setTriggerError(err instanceof ApiError ? briefErrorMessage(err.status, err.message) : '触发失败：网络错误')
      } finally {
        if (mountedRef.current) setTriggering(false)
      }
    },
    [triggering, refreshStats],
  )

  const handleSave = useCallback(
    async (content: string) => {
      if (!brief || saving) return
      setSaving(true)
      setSaveError('')
      try {
        const updated = await updateBrief(brief.id, content)
        if (!mountedRef.current) return
        setBrief(updated)
      } catch (err) {
        if (!mountedRef.current) return
        setSaveError(err instanceof ApiError ? err.message : '保存失败：网络错误')
      } finally {
        if (mountedRef.current) setSaving(false)
      }
    },
    [brief, saving],
  )

  const handleCopy = useCallback(async (text: string) => {
    await copyText(text)
  }, [])

  const selectedNode = selectedId ? nodeById(selectedId) : null
  const realSelected = selectedNode?.kind === 'real'

  return (
    <>
      <section className="panel orch" aria-label="Agent 编排面板">
        <header className="panel__head">
          <h2>Agent 编排面板</h2>
          <span className="workshop__hint">
            链路可视 + 手动触发（不做自动 DAG）：实心=真实能力，空心+角标=mock/占位，点击节点查看状态
          </span>
        </header>

        {graphState === 'error' ? (
          <ErrorBar
            message={`节点图加载失败：${graphError}`}
            onRetry={() => setRetryKey((k) => k + 1)}
          />
        ) : (
          <NodeGraph nodes={nodes} selectedId={selectedId} onSelect={(n) => void handleNodeClick(n)} />
        )}

        {statsState === 'error' ? (
          <ErrorBar message={`统计加载失败：${statsError}`} onRetry={() => void refreshStats(stats?.platform ?? 'douyin')} />
        ) : (
          <p className="orch__stats">
            {statsState === 'loading' ? (
              '真实能力统计加载中…'
            ) : stats ? (
              <>
                真实能力统计（文案 Agent）：{stats.label} · 近 {stats.range} 天真实生成{' '}
                <strong>{stats.generated}</strong> 篇（{stats.window_start} ~ {stats.window_end}，同看板窗口口径；
                {stats.note}）
              </>
            ) : (
              '真实能力统计暂无'
            )}
          </p>
        )}

        {realSelected && selectedNode ? (
          <section className="panel orch__trigger" aria-label="触发文案 Agent">
            <header className="panel__head">
              <h3>触发文案 Agent（真实生成）</h3>
              <span className="workshop__hint">点击触发即调生成管线真实出稿并留痕（briefs 表 node=brief）</span>
            </header>
            <BriefForm platforms={platforms} busy={triggering} onSubmit={handleTrigger} submitLabel="触发文案 Agent" />
            {triggerError && (
              <ErrorBar
                message={triggerError}
                onRetry={() => {
                  if (lastPayload) void handleTrigger(lastPayload)
                }}
              />
            )}
          </section>
        ) : null}

        {notice ? (
          <section className="orch__notice" role="status" aria-label={`${notice.node.label} 状态`}>
            <h3>
              {notice.node.label}：{notice.node.kind === 'mock' ? 'mock 态' : '占位态'}（不流转）
            </h3>
            <p className="orch__notice__msg">{notice.message}</p>
            <p className="orch__notice__hint">{notice.node.hint}</p>
          </section>
        ) : null}

        {brief ? (
          <>
            {saveError && <ErrorBar message={`保存失败：${saveError}`} onRetry={() => brief && void handleSave(brief.content)} />}
            <BriefEditor brief={brief} saving={saving} onSave={handleSave} onCopy={() => void handleCopy(brief.content)} />
          </>
        ) : null}
      </section>
    </>
  )
}
