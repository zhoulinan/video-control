import type { PlatformInfo } from '../types'

interface Props {
  platforms: PlatformInfo[]
  active: string
  onChange: (id: string) => void
}

/** 区块 1：顶部平台 Tab（抖音/视频号/小红书）。 */
export function PlatformTabs({ platforms, active, onChange }: Props) {
  return (
    <nav className="tabs" aria-label="平台切换">
      {platforms.map((p) => (
        <button
          key={p.id}
          type="button"
          className={`tab${p.id === active ? ' tab--active' : ''}`}
          aria-current={p.id === active ? 'page' : undefined}
          onClick={() => onChange(p.id)}
        >
          {p.label}
        </button>
      ))}
    </nav>
  )
}
