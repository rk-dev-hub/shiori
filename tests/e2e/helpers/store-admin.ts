import { ADMIN, COURSE_EMAIL, STORE_API_URL } from './env'

/**
 * テストの前提データの取得と、店舗側の操作（電話予約の代理入力・取り消し）を Tsuzuri の API で行う。
 * 予約の可否の判定は Tsuzuri が持つので、テストでも空き枠は Tsuzuri の API から取る（独自に計算しない）。
 * 顧客向けの API はログインが必要なので、保存済みのログイン状態の顧客トークンを渡す。
 */

/**
 * Tsuzuri の顧客向けの店舗・空き枠 API は、アカウントごとに「1 分あたり 120 回」までに制限されている。
 * E2E を続けて実行すると上限に達することがあるため、429 のときは枠が空くまで待って再試行する
 * （この上限は製品の仕様なので、テストのために緩めない）。
 */
const RATE_LIMIT_RETRY_MS = 5_000
const RATE_LIMIT_MAX_RETRIES = 14 // 合計 70 秒 ≒ 制限の 1 分間を超える

async function call<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(`${STORE_API_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    })
    if (response.status === 429 && attempt < RATE_LIMIT_MAX_RETRIES) {
      await new Promise((resolve) => setTimeout(resolve, RATE_LIMIT_RETRY_MS))
      continue
    }
    if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} が ${response.status}: ${await response.text()}`)
    return (await response.json()) as T
  }
}

const jstDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' })

export function todayJst(now = new Date()): string {
  return jstDate.format(now)
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

/** 今日から数えて最初の水曜日（デモの新宿店は水曜が定休日）。 */
export function nextWednesday(from = todayJst()): string {
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(from, offset)
    const [year, month, day] = date.split('-').map(Number)
    if (new Date(Date.UTC(year, month - 1, day)).getUTCDay() === 3) return date
  }
  throw new Error('unreachable')
}

interface StoreInfo { id: string; name: string }
interface TicketInfo { ticket_plan_id: string; plan_name: string; duration_minutes: number }
interface StaffInfo { id: string; name: string }

export interface BookableSlot {
  storeId: string
  storeName: string
  /** 使うチケットのプラン */
  planId: string
  planName: string
  staffId: string | null
  staffName: string | null
  /** JST の日付 YYYY-MM-DD */
  date: string
  /** JST の時刻 HH:MM */
  time: string
  /** +09:00 付きの開始日時 */
  startAt: string
  durationMinutes: number
}

interface FindOptions {
  /** 顧客トークン（保存済みのログイン状態から取り出す） */
  token: string
  /** 店舗名に含まれる文字。省略すると渋谷店 */
  storeName?: string
  /** 使うチケットのプラン名。省略すると「パーソナルトレーニング1回」（顧客がその店舗で持っているチケットから探す） */
  planName?: string
  /** 指名するスタッフ名。省略すると指名なしの空き枠を探す。 */
  staffName?: string
  /** 何日後以降から探すか。キャンセル期限（24 時間前）に掛からないよう 2 日以上にする。 */
  minDaysAhead?: number
  /** 見つかった時刻のうち、先頭から何番目を使うか（テスト同士で枠が重ならないようにするため）。 */
  slotIndex?: number
}

/** ログイン中の顧客が使える店舗の一覧。 */
export async function myStores(token: string): Promise<StoreInfo[]> {
  return call<StoreInfo[]>('/api/customer/stores', {}, token)
}

/** Tsuzuri の顧客向け API から、予約できる枠を 1 つ探す。 */
export async function findBookableSlot(options: FindOptions): Promise<BookableSlot> {
  const { token, storeName = '渋谷', planName = 'パーソナルトレーニング1回', staffName, minDaysAhead = 2, slotIndex = 0 } = options

  const store = (await myStores(token)).find((item) => item.name.includes(storeName))
  if (!store) throw new Error(`「${storeName}」を含む店舗が、このアカウントで使えません。Tsuzuri の体験用データを入れ直してください`)

  const ticket = (await call<TicketInfo[]>(`/api/customer/tickets?store_id=${store.id}`, {}, token)).find(
    (item) => item.plan_name === planName,
  )
  if (!ticket) throw new Error(`このアカウントが持っているチケット「${planName}」がありません。Tsuzuri の体験用データを入れ直してください`)

  let staff: StaffInfo | undefined
  if (staffName) {
    staff = (await call<StaffInfo[]>(`/api/customer/stores/${store.id}/staff`, {}, token)).find((item) => item.name === staffName)
    if (!staff) throw new Error(`指名できるスタッフ「${staffName}」がいません`)
  }

  const targetQuery = new URLSearchParams({ ticket_plan_id: ticket.ticket_plan_id })
  if (staff) targetQuery.set('staff_id', staff.id)

  const from = addDays(todayJst(), minDaysAhead)
  const days = await call<{ days: { date: string; available: boolean }[] }>(
    `/api/customer/stores/${store.id}/availability/days?from=${from}&to=${addDays(from, 40)}&${targetQuery}`,
    {},
    token,
  )
  for (const day of days.days.filter((item) => item.available)) {
    const { slots } = await call<{ slots: string[] }>(
      `/api/customer/stores/${store.id}/availability?date=${day.date}&${targetQuery}`,
      {},
      token,
    )
    if (slots.length > slotIndex) {
      const startAt = slots[slotIndex]
      return {
        storeId: store.id,
        storeName: store.name,
        planId: ticket.ticket_plan_id,
        planName: ticket.plan_name,
        staffId: staff?.id ?? null,
        staffName: staff?.name ?? null,
        date: day.date,
        time: startAt.slice(11, 16),
        startAt,
        durationMinutes: ticket.duration_minutes,
      }
    }
  }
  throw new Error('予約できる枠が見つかりません。Tsuzuri の体験用データを入れ直してください')
}

// --- 店舗スタッフ側の操作 ---
// Tsuzuri のスタッフ用 API は Cookie のセッションと、ダブルサブミットの CSRF トークンで守られている。

/** Cookie を名前ごとに持つ（ログイン・パスワード変更のたびに新しい値で上書きする）。 */
class CookieJar {
  private readonly values = new Map<string, string>()

  store(response: Response): void {
    for (const header of response.headers.getSetCookie()) {
      const [pair] = header.split(';')
      const index = pair.indexOf('=')
      if (index > 0) this.values.set(pair.slice(0, index).trim(), pair.slice(index + 1))
    }
  }

  get(name: string): string {
    return this.values.get(name) ?? ''
  }

  header(): string {
    return [...this.values].map(([key, value]) => `${key}=${value}`).join('; ')
  }
}

/** 体験用の管理者は初回にパスワード変更が必要。E2E では一度だけこのパスワードに変える。 */
const E2E_ADMIN_NEW_PASSWORD = process.env.E2E_ADMIN_NEW_PASSWORD ?? 'Shiori-E2E-pass-2026'

let cachedJar: CookieJar | null = null

async function send(jar: CookieJar, path: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase()
  const isForm = init.body instanceof FormData
  const response = await fetch(`${STORE_API_URL}/api${path}`, {
    ...init,
    headers: {
      ...(isForm || !init.body ? {} : { 'Content-Type': 'application/json' }),
      Cookie: jar.header(),
      ...(method === 'GET' ? {} : { 'X-CSRF-Token': jar.get('tsuzuri_csrf') }),
      ...init.headers,
    },
  })
  jar.store(response)
  return response
}

async function login(jar: CookieJar, password: string): Promise<{ ok: boolean; mustChange: boolean }> {
  const response = await send(jar, '/auth/login', { method: 'POST', body: JSON.stringify({ email: ADMIN.email, password }) })
  if (!response.ok) return { ok: false, mustChange: false }
  const body = (await response.json()) as { mfa_required?: boolean; user?: { must_change_password?: boolean } }
  if (body.mfa_required) throw new Error('二段階認証が有効な管理者は E2E で使えません')
  return { ok: true, mustChange: Boolean(body.user?.must_change_password) }
}

/**
 * 管理者としてログインした Cookie を返す。前回の実行で変更した E2E 用のパスワードで入れないときは、
 * 体験用データの初期パスワードで入ってから E2E 用に変更する（ログイン失敗の回数制限があるため、試すのは最大 2 回）。
 */
async function staffSession(): Promise<CookieJar> {
  if (cachedJar) return cachedJar
  const jar = new CookieJar()
  const csrf = await send(jar, '/auth/csrf')
  if (!csrf.ok) throw new Error(`Tsuzuri に接続できません (${csrf.status})。Tsuzuri を起動していますか？`)

  // 変更済みのことが多いので E2E 用のパスワードから試す（失敗はロックの回数に数えられるため）
  let current = E2E_ADMIN_NEW_PASSWORD
  let result = await login(jar, current)
  if (!result.ok && ADMIN.password !== E2E_ADMIN_NEW_PASSWORD) {
    current = ADMIN.password
    result = await login(jar, current)
  }
  if (!result.ok) throw new Error('管理者でログインできません。E2E_ADMIN_PASSWORD を確認するか、Tsuzuri の体験用データを入れ直してください')
  if (result.mustChange) {
    const changed = await send(jar, '/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password: current, new_password: E2E_ADMIN_NEW_PASSWORD }),
    })
    if (!changed.ok) throw new Error(`管理者のパスワード変更に失敗しました (${changed.status})`)
  }
  cachedJar = jar
  return jar
}

async function staffCall<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await send(await staffSession(), path, init)
  if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} が ${response.status}: ${await response.text()}`)
  if (response.status === 204) return undefined as T
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}

interface StaffCustomer {
  id: string
  email?: string | null
  account_email?: string | null
}

async function findCustomer(storeId: string, email: string): Promise<StaffCustomer | undefined> {
  const customers = await staffCall<StaffCustomer[] | { items: StaffCustomer[] }>(
    `/customers?store_id=${storeId}&q=${encodeURIComponent(email)}`,
  )
  const list = Array.isArray(customers) ? customers : customers.items
  return list.find((item) => [item.email, item.account_email].some((value) => value?.toLowerCase() === email.toLowerCase()))
}

/**
 * 電話予約などを店舗側で代理入力する。顧客が画面を開いている間に同じ枠が埋まる状況を作るのに使う。
 * 予約はすべてチケットを使うため、チケットを持つ顧客（回数券つきのデモ顧客）の名前で入れる。
 */
export async function createStaffReservation(slot: BookableSlot): Promise<string> {
  if (!slot.staffId) throw new Error('担当スタッフを指定した枠が必要です')
  const customer = await findCustomer(slot.storeId, COURSE_EMAIL)
  if (!customer) throw new Error(`${COURSE_EMAIL} が店舗に登録されていません`)
  const tickets = await staffCall<{ id: string; ticket_plan_id: string; bookable_count: number }[]>(`/customers/${customer.id}/tickets`)
  const ticket = tickets.find((item) => item.ticket_plan_id === slot.planId && item.bookable_count > 0)
    ?? tickets.find((item) => item.bookable_count > 0)
  if (!ticket) throw new Error('予約に使えるチケットがありません。Tsuzuri の体験用データを入れ直してください')
  const reservation = await staffCall<{ id: string }>('/reservations', {
    method: 'POST',
    body: JSON.stringify({
      store_id: slot.storeId,
      customer_id: customer.id,
      staff_id: slot.staffId,
      customer_ticket_id: ticket.id,
      start_at: slot.startAt,
      source: 'phone',
    }),
  })
  return reservation.id
}

/** テストが作った店舗側の予約を取り消し、枠を空ける（次の実行に影響を残さない）。 */
export async function cancelStaffReservation(reservationId: string): Promise<void> {
  await staffCall(`/reservations/${reservationId}`, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) })
}

/**
 * 顧客（メールアドレス）が Web から入れた予約のうち、確定のままのものを、全店舗ですべて取り消す。
 * テストが途中で失敗しても、枠やチケットの使える回数を次の実行に残さないための後片付け。
 * 直前の予約は顧客自身ではキャンセルできないため、店舗側（管理者）の操作で取り消す。
 */
export async function cancelWebReservationsOf(email: string): Promise<void> {
  const stores = await staffCall<StoreInfo[]>('/stores')
  for (const store of stores) {
    const customer = await findCustomer(store.id, email)
    if (!customer) continue
    const reservations = await staffCall<{ id: string; status: string; source: string }[]>(`/reservations?customer_id=${customer.id}`)
    for (const reservation of reservations.filter((item) => item.source === 'web' && item.status === 'confirmed')) {
      await cancelStaffReservation(reservation.id)
    }
  }
}

/**
 * 店頭でチケットを購入した想定で、スタッフがシステムに反映する（店舗側の操作）。
 * 顧客（メールアドレス）に、その店舗のチケットプランを 1 枚付与する。
 */
export async function grantTicket(email: string, planName: string, storeName = '渋谷'): Promise<void> {
  const store = (await staffCall<StoreInfo[]>('/stores')).find((item) => item.name.includes(storeName))
  if (!store) throw new Error(`「${storeName}」を含む店舗がありません`)
  const customer = await findCustomer(store.id, email)
  if (!customer) throw new Error(`${email} は ${store.name} に顧客として登録されていません`)
  const plans = await staffCall<{ id: string; name: string }[]>(`/ticket-plans?store_id=${store.id}`)
  const plan = plans.find((item) => item.name === planName)
  if (!plan) throw new Error(`チケットプラン「${planName}」がありません`)
  await staffCall(`/customers/${customer.id}/tickets`, { method: 'POST', body: JSON.stringify({ ticket_plan_id: plan.id }) })
}

// --- 事業者設定（店舗管理者の操作） ---

export interface BusinessSettingsInput {
  business_name?: string | null
}

export async function updateBusinessSettings(input: BusinessSettingsInput): Promise<void> {
  await staffCall('/business-settings', { method: 'PUT', body: JSON.stringify(input) })
}

/** 1x1 の PNG（アイコンの表示確認用）。 */
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

export async function uploadBusinessIcon(): Promise<void> {
  const form = new FormData()
  form.append('file', new Blob([Buffer.from(TINY_PNG_BASE64, 'base64')], { type: 'image/png' }), 'icon.png')
  await staffCall('/business-settings/icon', { method: 'PUT', body: form })
}

/** 事業者名とアイコンを既定に戻す。 */
export async function resetBusinessSettings(): Promise<void> {
  await staffCall('/business-settings/icon', { method: 'DELETE' }).catch(() => undefined)
  await staffCall('/business-settings', { method: 'PUT', body: JSON.stringify({ business_name: null }) })
}
