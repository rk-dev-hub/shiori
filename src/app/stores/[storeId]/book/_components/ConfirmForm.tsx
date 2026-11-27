'use client'

import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'
import { ShioriMark } from '@/components/ShioriMark'
import { SlotCards } from '@/components/SlotCards'
import { FormField, LinkButton, Notice, buttonClass, inputClass } from '@/components/ui'
import { postJson } from '@/lib/client-api'
import { loginHref } from '@/lib/navigation'
import { reservationCreateSchema } from '@/lib/schemas'

interface ConfirmFormProps {
  storeId: string
  /** +09:00 付きの開始日時 */
  startAt: string
  ticketPlanId: string
  /** 指名なしは null */
  staffId: string | null
  /** ご要望を整えるときに Shiori へ渡すチケット名 */
  planName: string
  /** Shiori（AI）が使えるか */
  shioriEnabled: boolean
  /** この確認画面の URL。ログインの有効期限が切れていたとき、ログイン後にここへ戻る */
  currentHref: string
  /** 日時の選び直し先 */
  reselectHref: string
}

export function ConfirmForm({
  storeId,
  startAt,
  ticketPlanId,
  staffId,
  planName,
  shioriEnabled,
  currentHref,
  reselectHref,
}: ConfirmFormProps) {
  const router = useRouter()
  const [notes, setNotes] = useState('')
  const [pending, setPending] = useState(false)
  // 「予約を確定する」を押したあと、もう一度確認してから確定する（誤操作で予約が入らないように）
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<{ message: string; status: number } | null>(null)
  const [alternatives, setAlternatives] = useState<{ startAt: string; href: string }[]>([])
  // Shiori が整えたご要望の案（置き換えるかはお客様が決める）
  const [polished, setPolished] = useState<string | null>(null)
  const [polishing, setPolishing] = useState(false)
  const [polishError, setPolishError] = useState('')

  async function handlePolish() {
    if (polishing || !notes.trim()) return
    setPolishing(true)
    setPolishError('')
    const result = await postJson<{ text: string }>('/api/shiori/polish-notes', { text: notes, planName })
    setPolishing(false)
    if (result.ok && result.data) setPolished(result.data.text)
    else setPolishError(result.message)
  }

  async function loadAlternatives() {
    const query = new URLSearchParams({ store: storeId, plan: ticketPlanId, near: startAt })
    if (staffId) query.set('staff', staffId)
    try {
      const response = await fetch(`/api/alternatives?${query.toString()}`)
      if (!response.ok) return
      const payload = (await response.json()) as { slots: { startAt: string; href: string }[] }
      setAlternatives(payload.slots)
    } catch {
      // 代わりの枠は補助なので、取れなくても選び直しの案内だけ出す
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return // 二重送信を防ぐ
    const parsed = reservationCreateSchema.safeParse({ storeId, startAt, ticketPlanId, staffId, notes })
    if (!parsed.success) {
      setConfirming(false)
      setError({ message: parsed.error.issues[0]?.message ?? 'ご入力内容をご確認ください', status: 400 })
      return
    }

    // 確認の前に確定はしない（Enter キーでの送信も、確認を出すだけ）
    if (!confirming) {
      setConfirming(true)
      return
    }

    setPending(true)
    setError(null)
    const result = await postJson<{ id: string }>('/api/reservations', parsed.data)

    if (result.ok && result.data) {
      // 成功したら送信中のままにして、画面が切り替わるまでボタンを押せないようにする
      router.push(`/reservations/${result.data.id}?done=1`)
      return
    }
    if (result.status === 401) {
      router.push(loginHref(currentHref))
      return
    }
    setPending(false)
    setConfirming(false)
    setError({ message: result.message, status: result.status })
    if (result.status === 409) void loadAlternatives()
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
      <FormField
        label="店舗へのご要望（任意）"
        hint="アレルギーやご希望などがあればご記入ください"
        htmlFor="notes"
      >
        <textarea
          id="notes"
          rows={3}
          maxLength={500}
          value={notes}
          onChange={(event) => {
            setNotes(event.target.value)
            setPolished(null)
          }}
          className={inputClass}
        />
      </FormField>

      {shioriEnabled && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={handlePolish}
            disabled={polishing || !notes.trim()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 text-sm font-semibold text-brand-800 hover:border-brand-700 disabled:opacity-50"
          >
            <ShioriMark className="h-4 w-4" />
            {polishing ? '整えています...' : 'Shiori で文章を整える'}
          </button>
          {polishError && <p className="text-sm text-rose-700">{polishError}</p>}
          {polished !== null && (
            <div className="animate-rise rounded-xl border border-brand-200 bg-surface p-3" aria-live="polite">
              <p className="text-xs font-bold text-stone-500">整えた文</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-900">{polished}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setPolished(null)} className={buttonClass('secondary')}>
                  元のままにする
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNotes(polished)
                    setPolished(null)
                  }}
                  className={buttonClass('primary')}
                >
                  この文にする
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <Notice tone="error">
          <p>{error.message}</p>
          {/* 枠が埋まっていた場合は、日時を選び直せるようにする */}
          {error.status === 409 && alternatives.length > 0 && (
            <div className="mt-3">
              <p className="mb-2 font-bold">近い日時の空き</p>
              <SlotCards slots={alternatives} label="近い日時の空き" />
            </div>
          )}
        </Notice>
      )}

      {confirming ? (
        <div role="alertdialog" aria-labelledby="confirm-title" className="animate-rise space-y-3 rounded-xl border border-brand-200 bg-brand-50 p-4">
          <p id="confirm-title" className="text-sm font-bold text-brand-900">
            この内容で予約を確定します。よろしいですか？
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirming(false)} disabled={pending} className={buttonClass('secondary')}>
              戻る
            </button>
            <button type="submit" disabled={pending} className={buttonClass('primary')}>
              {pending ? '予約しています...' : '確定する'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 枠が埋まっていたときは同じ日時で確定し直せないため、選び直しだけを出す */}
          {error?.status !== 409 && (
            <button type="submit" className={buttonClass('primary', true)}>
              予約を確定する
            </button>
          )}
          <LinkButton href={reselectHref} variant="secondary" block>
            日時を選び直す
          </LinkButton>
        </>
      )}
    </form>
  )
}
