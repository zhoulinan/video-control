import type { OrchestratorNode } from '../types'

interface Props {
  nodes: OrchestratorNode[]
  selectedId: string | null
  onSelect: (node: OrchestratorNode) => void
}

/** 节点卡片：真实=实心（node--solid），mock/占位=空心+角标（node--hollow）。
 *  视觉区分是 mock 边界防稀释的机器可检项（L1）：类名 + 角标文案双通道。 */
function NodeCard({ node, selected, onSelect }: { node: OrchestratorNode; selected: boolean; onSelect: (n: OrchestratorNode) => void }) {
  const hollow = node.kind !== 'real'
  const statusText =
    node.kind === 'real' ? '真实能力' : node.kind === 'mock' ? 'mock 数据' : '占位'
  return (
    <button
      type="button"
      className={`node ${hollow ? 'node--hollow' : 'node--solid'}${selected ? ' node--selected' : ''}`}
      data-node={node.id}
      data-kind={node.kind}
      aria-label={`${node.label}：${statusText}${hollow ? `，${node.badge}` : ''}，点击查看状态或触发`}
      aria-pressed={selected}
      onClick={() => onSelect(node)}
    >
      <span className="node__dot" aria-hidden="true" />
      <span className="node__label">{node.label}</span>
      <span className={`node__badge ${hollow ? 'node__badge--hollow' : 'node__badge--solid'}`}>{node.badge}</span>
    </button>
  )
}

/** 五角色节点图：主链 选题→文案→口播 + 文案下游 分叉 数据分析/引流（可视化骨架，非自动 DAG）。 */
export function NodeGraph({ nodes, selectedId, onSelect }: Props) {
  const byId = (id: string) => nodes.find((n) => n.id === id)
  const topic = byId('topic')
  const brief = byId('brief')
  const spoken = byId('spoken')
  const analytics = byId('analytics')
  const traffic = byId('traffic')

  return (
    <section className="orch__graph" aria-label="五角色节点图">
      <div className="orch__chain">
        {topic && <NodeCard node={topic} selected={selectedId === topic.id} onSelect={onSelect} />}
        <span className="orch__edge" aria-hidden="true">→</span>
        {brief && <NodeCard node={brief} selected={selectedId === brief.id} onSelect={onSelect} />}
        <span className="orch__edge" aria-hidden="true">→</span>
        {spoken && <NodeCard node={spoken} selected={selectedId === spoken.id} onSelect={onSelect} />}
      </div>
      <div className="orch__branch">
        <span className="orch__edge orch__edge--down" aria-hidden="true">↓</span>
        <div className="orch__side">
          {analytics && <NodeCard node={analytics} selected={selectedId === analytics.id} onSelect={onSelect} />}
          {traffic && <NodeCard node={traffic} selected={selectedId === traffic.id} onSelect={onSelect} />}
        </div>
      </div>
    </section>
  )
}
