interface Props {
  message: string
  onRetry: () => void
}

/** 错误态：接口失败显示错误条 + 重试按钮，不白屏。 */
export function ErrorBar({ message, onRetry }: Props) {
  return (
    <div className="errorbar" role="alert">
      <span className="errorbar__msg">数据加载失败：{message}</span>
      <button type="button" className="errorbar__retry" onClick={onRetry}>
        重试
      </button>
    </div>
  )
}

/** 空态：插画 + 文案，不渲染空表格。 */
export function EmptyState({ text }: { text: string }) {
  return (
    <section className="empty" aria-label="空态">
      <svg className="empty__art" viewBox="0 0 160 120" role="img" aria-label="空态插画">
        <rect x="30" y="26" width="100" height="68" rx="6" className="empty__monitor" />
        <rect x="40" y="36" width="80" height="48" rx="3" className="empty__screen" />
        <line x1="52" y1="48" x2="108" y2="48" className="empty__line" />
        <line x1="52" y1="60" x2="92" y2="60" className="empty__line" />
        <line x1="52" y1="72" x2="100" y2="72" className="empty__line" />
        <rect x="70" y="94" width="20" height="8" className="empty__stand" />
        <circle cx="128" cy="30" r="12" className="empty__cloud" />
        <circle cx="118" cy="34" r="9" className="empty__cloud" />
      </svg>
      <p className="empty__text">{text}</p>
    </section>
  )
}
