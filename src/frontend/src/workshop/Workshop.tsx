import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, createBrief, fetchBriefs, updateBrief } from '../api'
import { ErrorBar } from '../components/States'
import type { Brief, PlatformInfo } from '../types'
import { BriefEditor } from './BriefEditor'
import { BriefForm, type BriefPayload } from './BriefForm'
import { BriefList } from './BriefList'
import { briefErrorMessage } from './briefErrors'

type LoadState = 'loading' | 'ready' | 'error'

/** 复制到剪贴板：优先 Clipboard API，失败回退选区复制。 */
export async function copyText(text: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return
    }
  } catch {
    // 回退到选区复制
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  document.execCommand('copy')
  textarea.remove()
}

/** 内容工作台：选题卡 → 一键生成 → 稿面编辑/复制/存稿；存量稿时间倒序。 */
export function Workshop({ platforms }: { platforms: PlatformInfo[] }) {
  const [items, setItems] = useState<Brief[]>([])
  const [listState, setListState] = useState<LoadState>('loading')
  const [listError, setListError] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState('')
  const [lastPayload, setLastPayload] = useState<BriefPayload | null>(null)

  const [editor, setEditor] = useState<Brief | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const refresh = useCallback(async () => {
    setListState('loading')
    setListError('')
    try {
      const res = await fetchBriefs()
      if (!mountedRef.current) return
      setItems(res.items)
      setListState('ready')
    } catch (err) {
      if (!mountedRef.current) return
      setListError(err instanceof ApiError ? err.message : '未知错误')
      setListState('error')
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh, retryKey])

  const handleGenerate = useCallback(
    async (payload: BriefPayload) => {
      if (generating) return // 生成中态：防重复触发
      setLastPayload(payload)
      setGenerating(true)
      setGenerateError('')
      try {
        const brief = await createBrief(payload)
        if (!mountedRef.current) return
        setEditor(brief)
        await refresh()
      } catch (err) {
        if (!mountedRef.current) return
        const message =
          err instanceof ApiError
            ? briefErrorMessage(err.status, err.message)
            : '生成失败：网络错误'
        setGenerateError(message)
      } finally {
        if (mountedRef.current) setGenerating(false)
      }
    },
    [generating, refresh],
  )

  const handleSave = useCallback(
    async (content: string) => {
      if (!editor || saving) return
      setSaving(true)
      setSaveError('')
      try {
        const updated = await updateBrief(editor.id, content)
        if (!mountedRef.current) return
        setEditor(updated)
        await refresh()
      } catch (err) {
        if (!mountedRef.current) return
        setSaveError(err instanceof ApiError ? err.message : '保存失败：网络错误')
      } finally {
        if (mountedRef.current) setSaving(false)
      }
    },
    [editor, saving],
  )

  const handleCopy = useCallback(async (text: string) => {
    await copyText(text)
  }, [])

  return (
    <>
      <section className="panel workshop" aria-label="选题卡">
        <header className="panel__head">
          <h2>选题卡</h2>
          <span className="workshop__hint">填写选题 → 一键生成口播稿（引用看板实时数据）</span>
        </header>
        <BriefForm platforms={platforms} busy={generating} onSubmit={handleGenerate} />
        {generateError && (
          <ErrorBar
            message={generateError}
            onRetry={() => {
              if (lastPayload) void handleGenerate(lastPayload)
            }}
          />
        )}
      </section>

      {editor && (
        <>
          {saveError && <ErrorBar message={`保存失败：${saveError}`} onRetry={() => editor && void handleSave(editor.content)} />}
          <BriefEditor
            brief={editor}
            saving={saving}
            onSave={handleSave}
            onCopy={() => void handleCopy(editor.content)}
          />
        </>
      )}

      {listState === 'error' ? (
        <ErrorBar message={`稿件列表加载失败：${listError}`} onRetry={() => setRetryKey((k) => k + 1)} />
      ) : (
        <BriefList
          items={items}
          loading={listState === 'loading'}
          onView={setEditor}
          onCopy={(brief) => void handleCopy(brief.content)}
        />
      )}
    </>
  )
}
