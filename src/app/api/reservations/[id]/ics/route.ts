import { z } from 'zod'
import { jsonError } from '@/lib/bff'
import { getEnv } from '@/lib/env'
import { buildIcs } from '@/lib/ics'
import { reservationLabel, reservationNumber } from '@/lib/reservations'
import { getSessionToken } from '@/lib/session'
import { StoreApiError, getMyReservations, getMyStores } from '@/lib/store-api'

const NOT_FOUND = '予約が見つかりません'

/** 本人の確定済みの予約だけを、カレンダーに追加できる .ics で返す。 */
export async function GET(_request: Request, context: RouteContext<'/api/reservations/[id]/ics'>) {
  const { id } = await context.params
  const token = await getSessionToken()
  if (!token) return jsonError('ログインしてください', 401)
  if (!z.uuid().safeParse(id).success) return jsonError(NOT_FOUND, 404)

  try {
    const [reservations, stores] = await Promise.all([getMyReservations(token), getMyStores(token)])
    const reservation = reservations.find((item) => item.id === id && item.status === 'confirmed')
    if (!reservation) return jsonError(NOT_FOUND, 404)
    const store = stores.find((item) => item.id === reservation.store_id)

    const body = buildIcs({
      uid: `${reservation.id}@shiori`,
      start: reservation.start_at,
      end: reservation.end_at,
      summary: `${reservation.store_name} ${reservationLabel(reservation)}`,
      location: store?.address ?? null,
      description: `予約番号 ${reservationNumber(reservation.id)}${reservation.store_phone ? `\n店舗の電話番号 ${reservation.store_phone}` : ''}`,
      url: new URL(`/reservations/${reservation.id}`, getEnv().APP_URL).toString(),
    })
    return new Response(body, {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="reservation-${reservationNumber(reservation.id)}.ics"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (error) {
    if (error instanceof StoreApiError) return jsonError(error.isUnauthorized ? 'ログインしてください' : NOT_FOUND, error.isUnauthorized ? 401 : 404)
    throw error
  }
}
