import { useState } from 'react'
import type { PlatformId, PlatformInfo } from '../types'

export interface BriefPayload {
  topic: string
  platform: PlatformId
  style: string
}

interface Props {
  platforms: PlatformInfo[]
  busy: boolean
  onSubmit: (payload: BriefPayload) => void
  /** 提交按钮文案（V-004 编排面板用「触发文案 Agent」，默认「一键生成」）。 */
  submitLabel?: string
}

/** 选题卡表单：选题标题 + 平台 + 风格 三字段 → 一键生成。 */
export function BriefForm({ platforms, busy, onSubmit, submitLabel = '一键生成' }: Props) {
  const [topic, setTopic] = useState('')
  const [platform, setPlatform] = useState<PlatformId>('douyin')
  const [style, setStyle] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (busy || !topic.trim()) return
    onSubmit({ topic: topic.trim(), platform, style: style.trim() })
  }

  return (
    <form className="briefform" onSubmit={handleSubmit} aria-label="选题卡">
      <div className="briefform__row">
        <label className="briefform__field">
          <span className="briefform__label">选题标题</span>
          <input
            className="briefform__input"
            type="text"
            aria-label="选题标题"
            placeholder="例如：小户型收纳改造全记录"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={200}
          />
        </label>
        <label className="briefform__field">
          <span className="briefform__label">平台</span>
          <select
            className="briefform__select"
            aria-label="平台"
            value={platform}
            onChange={(e) => setPlatform(e.target.value as PlatformId)}
          >
            {platforms.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="briefform__field">
          <span className="briefform__label">风格</span>
          <input
            className="briefform__input"
            type="text"
            aria-label="风格"
            placeholder="种草 / 干货 / 剧情"
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            maxLength={100}
          />
        </label>
      </div>
      <button type="submit" className="btn btn--primary" disabled={busy || !topic.trim()}>
        {busy ? '生成中…' : submitLabel}
      </button>
    </form>
  )
}
