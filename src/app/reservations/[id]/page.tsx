import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CancelReservation } from '@/components/CancelReservation'
import { PageShell } from '@/components/PageShell'
import { StatusBadge } from '@/components/ReservationCard'
import { Card, LinkButton, Notice, PageTitle, buttonClass } from '@/components/ui'
import { requireAccount } from '@/lib/auth'
import { cancelDeadline, formatJstMoment, formatJstSlot } from '@/lib/datetime'
import { SlotCards } from '@/components/SlotCards'
import { ShioriMark } from '@/components/ShioriMark'
import { findTicketByName, loadAlternatives } from '@/features/suggestions/load'
import { STAFF_ANY, bookingHref } from '@/lib/booking'
import { StoreApiError, getMyReservations, getMyTickets, getStore } from '@/lib/store-api'
import { isUuid, loadCancelDeadlineHours } from '@/lib/loaders'
import { isFutureReservation, reservationLabel, reservationNumber } from '@/lib/reservations'

export const metadata: Metadata = { title: 'ご予約の詳細' }

export default async function ReservationDetailPage(props: PageProps<'/reservations/[id]'>) {
  const { id } = await props.params
  const { done } = await props.searchParams
  if (!isUuid(id)) notFound()

  const { token } = await requireAccount(`/reservations/${id}`)
  // 他人の予約・存在しない予約はどちらも「見つかりません」にする（一覧に無ければ同じ扱い）
  const reservation = (await getMyReservations(token)).find((item) => item.id === id)
  if (!reservation) notFound()

  const deadlineHours = (await loadCancelDeadlineHours(token, [reservation.store_id])).get(reservation.store_id)
  const isConfirmed = reservation.status === 'confirmed'
  const isFuture = isFutureReservation(reservation)

  // 同じチケットでもう一度予約する・キャンセルした枠の近くを取り直すための情報。
  // 店舗が使えなくなっているなど、取れなくても詳細は表示する
  let rebookHref: string | null = null
  let alternatives: { startAt: string; href: string }[] = []
  try {
    const ticket = findTicketByName(await getMyTickets(token, reservation.store_id), reservation.ticket_plan_name)
    if (ticket) {
      rebookHref = bookingHref(reservation.store_id, { planId: ticket.ticket_plan_id, staff: STAFF_ANY })
      if (reservation.status === 'cancelled' && isFuture) {
        const store = await getStore(token, reservation.store_id)
        alternatives = await loadAlternatives({
          token,
          store,
          ticketPlanId: ticket.ticket_plan_id,
          staffId: null,
          around: reservation.start_at,
        })
      }
    }
  } catch (error) {
    if (!(error instanceof StoreApiError)) throw error
  }

  return (
    <PageShell>
      {/* 予約直後の案内。同じ URL のままキャンセルした場合に、確定したかのように見せない */}
      {done === '1' && isConfirmed && (
        <div role="status" className="ribbon animate-ribbon mb-5 overflow-hidden rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-surface px-5 pb-4 pt-7">
          <p className="flex items-center gap-2 text-base font-bold text-brand-900">
            <ShioriMark className="h-5 w-5" />
            ご予約が確定しました
          </p>
          <p className="mt-1 text-sm text-stone-700">確認メールを送信しました。当日お待ちしております。</p>
        </div>
      )}

      <PageTitle>ご予約の詳細</PageTitle>
      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-sm text-stone-600">
            予約番号 <span className="font-mono font-bold text-stone-900">{reservationNumber(reservation.id)}</span>
          </p>
          <StatusBadge status={reservation.status} />
        </div>
        <dl className="space-y-3 text-sm">
          <Row label="日時" value={formatJstSlot(reservation.start_at, reservation.end_at)} />
          <Row label="店舗" value={reservation.store_name} />
          <Row label="内容" value={reservationLabel(reservation)} />
          <Row label="担当" value={reservation.staff_name ?? '-'} />
          {isConfirmed && deadlineHours !== undefined && (
            <Row
              label="キャンセル期限"
              value={`${formatJstMoment(cancelDeadline(reservation.start_at, deadlineHours))}まで`}
            />
          )}
        </dl>
      </Card>

      <div className="mt-6 space-y-3">
        {isConfirmed && isFuture && (
          // ダウンロードなので通常のリンク（先読み・画面遷移の対象にしない）
          <a href={`/api/reservations/${reservation.id}/ics`} download className={buttonClass('secondary', true)}>
            カレンダーに追加
          </a>
        )}
        {isConfirmed && isFuture && reservation.cancellable && <CancelReservation reservationId={reservation.id} />}
        {isConfirmed && isFuture && !reservation.cancellable && (
          <Notice title="キャンセル期限を過ぎています">
            キャンセルは店舗へお電話ください。
            {reservation.store_phone && (
              <>
                {' '}
                <a href={`tel:${reservation.store_phone}`} className="font-bold underline">
                  {reservation.store_phone}
                </a>
              </>
            )}
          </Notice>
        )}
        {alternatives.length > 0 && (
          <div className="pt-2">
            <p className="mb-2 text-sm font-bold text-stone-800">近い日時で取り直す</p>
            <SlotCards slots={alternatives} label="近い日時の空き" />
          </div>
        )}
        {rebookHref && (
          <LinkButton href={rebookHref} block>
            同じチケットでもう一度予約
          </LinkButton>
        )}
        <LinkButton href={`/?store=${reservation.store_id}`} variant="secondary" block>
          予約トップに戻る
        </LinkButton>
      </div>
    </PageShell>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 font-semibold text-stone-500">{label}</dt>
      <dd className="min-w-0 flex-1 text-stone-900">{value}</dd>
    </div>
  )
}
