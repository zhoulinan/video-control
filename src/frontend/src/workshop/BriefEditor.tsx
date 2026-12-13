import { useState } from 'react'
import type { Brief } from '../types'

interface Props {
  brief: Brief
  saving: boolean
  onSave: (content: string) => void
  onCopy: () => void
}

/** 稿面编辑器：textarea 可编辑，保存 / 复制按钮。 */
export function BriefEditor({ brief, saving, onSave, onCopy }: Props) {
  const [content, setContent] = useState(brief.content)

  return (
    <section className="panel briefeditor" aria-label="稿面编辑">
      <header className="panel__head">
        <h2>稿面编辑</h2>
        <span className="briefeditor__meta">
          {brief.topic} · {brief.engine} · {brief.created_at}
        </span>
      </header>
      <textarea
        className="briefeditor__area"
        aria-label="稿面编辑"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        rows={8}
      />
      <div className="briefeditor__actions">
        <button type="button" className="btn btn--primary" onClick={() => onSave(content)} disabled={saving}>
          {saving ? '保存中…' : '保存'}
        </button>
        <button type="button" className="btn" onClick={onCopy}>
          复制全文
        </button>
      </div>
    </section>
  )
}
