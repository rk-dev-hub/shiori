'use client'

import { type FormEvent, useState } from 'react'
import { postJson } from '@/lib/client-api'
import { SlotCards } from './SlotCards'
import { ShioriMark } from './ShioriMark'
import { Notice, buttonClass, inputClass } from './ui'

type QuickBookResponse =
  | {
      kind: 'CANDIDATES'
      note: string
      planName: string
      staffName: string
      widened: boolean
      candidates: { startAt: string; href: string }[]
    }
  | { kind: 'CLARIFY'; question: string; choices: string[] }
  | { kind: 'MESSAGE'; message: string }
  | { kind: 'UNAVAILABLE'; reason: string }

const UNAVAILABLE = '今は Shiori が使えません。「予約する」から日時をお選びください。'

/**
 * Shiori のひとこと予約。「来週の平日の夜、指名なしで」のように書くと、空き枠の候補が並ぶ。
 * 候補を押すと確認画面へ進むだけで、ここでは予約しない（確定はいつもの確認を通る）。
 */
export function QuickBook({ storeId, compact = false }: { storeId: string; compact?: boolean }) {
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<QuickBookResponse | null>(null)
  const [error, setError] = useState('')
  const [question, setQuestion] = useState<{ text: string; original: string } | null>(null)

  async function ask(body: { text: string; previousQuestion?: string; previousAnswer?: string }) {
    setPending(true)
    setError('')
    const response = await postJson<QuickBookResponse>('/api/shiori/quick-book', { storeId, ...body })
    setPending(false)
    if (!response.ok || !response.data) {
      setResult(null)
      setError(response.status === 401 ? 'ログインの有効期限が切れました。ページを読み込み直してください。' : response.message)
      return
    }
    const data = response.data
    setResult(data)
    setQuestion(data.kind === 'CLARIFY' ? { text: data.question, original: body.text } : null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = text.trim()
    if (!value || pending) return
    await ask({ text: value })
  }

  return (
    <section
      aria-labelledby="quick-book-title"
      className={`rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-surface p-4 shadow-sm ${compact ? '' : 'mt-5'}`}
    >
      <h2 id="quick-book-title" className="flex items-center gap-2 text-sm font-bold text-brand-900">
        <ShioriMark className="h-5 w-5" />
        Shiori にひとことで探してもらう
      </h2>
      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <label htmlFor="quick-book-text" className="sr-only">
          ご希望の日時・担当
        </label>
        <input
          id="quick-book-text"
          value={text}
          maxLength={200}
          onChange={(event) => setText(event.target.value)}
          placeholder="例: 来週の平日の夜"
          className={`${inputClass} flex-1`}
          enterKeyHint="search"
          autoComplete="off"
        />
        <button type="submit" disabled={pending || !text.trim()} className={`${buttonClass('primary')} shrink-0`}>
          {pending ? '探しています' : '探す'}
        </button>
      </form>

      <div aria-live="polite" className="mt-3 space-y-3 empty:hidden">
        {error && <Notice tone="error">{error}</Notice>}
        {result?.kind === 'UNAVAILABLE' && <Notice>{UNAVAILABLE}</Notice>}
        {result?.kind === 'MESSAGE' && <Notice>{result.message}</Notice>}
        {result?.kind === 'CLARIFY' && question && (
          <div className="animate-rise">
            <p className="text-sm font-semibold text-stone-800">{result.question}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {result.choices.map((choice) => (
                <li key={choice}>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => ask({ text: question.original, previousQuestion: question.text, previousAnswer: choice })}
                    className="inline-flex min-h-11 items-center rounded-full border border-stone-300 bg-surface px-4 text-sm font-semibold text-stone-800 hover:border-brand-700"
                  >
                    {choice}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {result?.kind === 'CANDIDATES' && (
          <div className="animate-rise space-y-2">
            <p className="text-xs text-stone-600">
              {result.planName}・{result.staffName}
              {result.note ? `（${result.note}）` : ''}
            </p>
            {result.candidates.length === 0 ? (
              <Notice>条件に合う空きが見つかりませんでした。「予約する」から日時をお選びください。</Notice>
            ) : (
              <>
                {result.widened && <p className="text-sm font-semibold text-shu-700">条件を少し広げた候補です</p>}
                <SlotCards slots={result.candidates} label="Shiori が見つけた空き枠" />
              </>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
