import { AppLink, Card, SectionTitle } from '@/components/ui'
import { type BookingSelection, STAFF_ANY, bookingHref, changeTargetHref } from '@/lib/booking'
import { addMonths, bookableRangeInMonth, monthOf, navigableMonths } from '@/lib/calendar'
import { TIME_BANDS, type TimeBand, timeBandOf } from '@/features/suggestions/conditions'
import { addDaysIso, dateParts, dateRange, formatJstTime, formatShortDate, todayJst } from '@/lib/datetime'
import { getAvailability, getAvailabilityDays, getStoreStaff } from '@/lib/store-api'
import type { StoreDetail } from '@/lib/types'
import type { BookingTarget } from '../_lib/target'
import { Calendar } from './Calendar'

/** 日付タブに並べる日数。それより先はカレンダーで選ぶ。 */
const DATE_TAB_DAYS = 14

/**
 * ステップ 2: 日時（と担当）を選ぶ。
 * 空き枠かどうかは Tsuzuri の API の結果だけで決める（ここでは営業時間やシフトを判定しない）。
 * 予約できる時刻がない場合も、理由（休日か埋まりか）は出さず「予約できる時刻がありません」とだけ示す。
 * チケットなら所要時間が決まっているので、選ぶものはなく、ここから始められる。
 */
export async function DateTimeStep({
  token,
  store,
  selection,
  target,
}: {
  token: string
  store: StoreDetail
  selection: BookingSelection
  target: BookingTarget
}) {
  const staffChoice = selection.staff ?? STAFF_ANY
  const availabilityTarget = {
    ticketPlanId: target.ticketPlanId,
    staffId: staffChoice === STAFF_ANY ? undefined : staffChoice,
  }

  const today = todayJst()
  const maxAdvanceDays = store.booking_settings.max_advance_days
  const lastBookableDate = addDaysIso(today, maxAdvanceDays)

  // 予約できる先の期間（店舗設定）を超えないようにする
  const tabDates = dateRange(today, Math.min(DATE_TAB_DAYS, maxAdvanceDays + 1))
  const [staff, tabDays] = await Promise.all([
    getStoreStaff(token, store.id),
    getAvailabilityDays(token, store.id, { from: tabDates[0], to: tabDates[tabDates.length - 1] }, availabilityTarget),
  ])
  const tabAvailable = new Set(tabDays.days.filter((day) => day.available).map((day) => day.date))

  // 日付が未選択なら、最初に予約できる日を表示する
  const selectedDate = selection.date ?? tabDates.find((date) => tabAvailable.has(date))
  const slots = selectedDate
    ? (await getAvailability(token, store.id, selectedDate, availabilityTarget)).slots
    : []

  // --- カレンダー（先の日付） ---
  const months = navigableMonths(today, maxAdvanceDays)
  const calendarMonth = selection.cal && selection.cal >= months.first && selection.cal <= months.last ? selection.cal : undefined
  let calendarAvailable = new Set<string>()
  if (calendarMonth) {
    const range = bookableRangeInMonth(calendarMonth, today, maxAdvanceDays)
    if (range) {
      const monthDays = await getAvailabilityDays(token, store.id, range, availabilityTarget)
      calendarAvailable = new Set(monthDays.days.filter((day) => day.available).map((day) => day.date))
    }
  }

  const withoutCalendar = { ...selection, cal: undefined }
  const openCalendarHref = bookingHref(store.id, { ...selection, cal: monthOf(selectedDate ?? today) })
  const selectedIsBeyondTabs = Boolean(selectedDate && !tabDates.includes(selectedDate))

  return (
    <div>
      {/* 使うチケット。所要時間が決まっているので、日時からそのまま選べる */}
      <Card className="mb-1">
        <p className="text-xs font-semibold text-stone-500">ご利用のチケット</p>
        <p className="break-words font-bold text-stone-900">{target.label}</p>
        <AppLink
          href={changeTargetHref(store.id, selection)}
          className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-stone-300 px-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
        >
          チケット変更
        </AppLink>
      </Card>

      <SectionTitle>担当</SectionTitle>
      <ul className="flex flex-wrap gap-2" aria-label="担当">
        {[{ id: STAFF_ANY, name: '指名なし' }, ...staff].map((member) => {
          const selected = member.id === staffChoice
          return (
            <li key={member.id}>
              <AppLink
                href={bookingHref(store.id, { ...withoutCalendar, staff: member.id, time: undefined })}
                scroll={false}
                aria-current={selected ? 'true' : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold ${
                  selected
                    ? 'border-brand-700 brand-gradient text-white'
                    : 'border-stone-300 bg-surface text-stone-800 hover:border-brand-700'
                }`}
              >
                {selected && <span aria-hidden="true">✓&nbsp;</span>}
                {member.name}
              </AppLink>
            </li>
          )
        })}
      </ul>

      <SectionTitle>日付を選ぶ</SectionTitle>
      <nav aria-label="日付">
        {/* relative: 中の sr-only（絶対配置）がこの横スクロール領域の外へはみ出してページ幅を広げないようにする */}
        <ul className="relative -mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2 [scroll-padding-inline:1rem]">
          {tabDates.map((date) => {
            const selected = date === selectedDate
            const available = tabAvailable.has(date)
            const { monthDay, weekday, weekdayIndex } = dateParts(date)
            const weekdayTone = weekdayIndex === 0 ? 'text-shu-600' : weekdayIndex === 6 ? 'text-brand-600' : 'text-stone-500'
            const base = 'flex min-h-16 w-16 flex-col items-center justify-center rounded-2xl border text-sm font-semibold'
            const label = (
              <>
                <span className={`text-xs ${selected ? 'text-white/80' : weekdayTone}`}>{weekday}</span>
                <span className="text-base font-bold tabular-nums">{monthDay}</span>
              </>
            )

            return (
              <li key={date} className="shrink-0 snap-start">
                {available ? (
                  <AppLink
                    href={bookingHref(store.id, { ...withoutCalendar, date, time: undefined })}
                    scroll={false}
                    aria-current={selected ? 'date' : undefined}
                    aria-label={`${formatShortDate(date)}${selected ? '（選択中）' : ''}`}
                    className={`${base} ${
                      selected
                        ? 'border-transparent brand-gradient text-white shadow-md shadow-brand-900/30'
                        : 'border-stone-200 bg-surface text-stone-800 hover:border-brand-700'
                    }`}
                  >
                    {label}
                  </AppLink>
                ) : (
                  // 予約できる時刻がない日は選べない（理由は出さない）。色だけでなく × でも示す
                  <span
                    aria-disabled="true"
                    aria-label={`${formatShortDate(date)}（予約できる時刻がありません）`}
                    className={`${base} cursor-not-allowed border-dashed border-stone-200 bg-stone-100 text-stone-400`}
                  >
                    <span className="text-xs">{weekday}</span>
                    <span className="text-base tabular-nums line-through decoration-1">{monthDay}</span>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </nav>

      {calendarMonth ? (
        <Calendar
          month={calendarMonth}
          isBookableDate={(date) => date >= today && date <= lastBookableDate}
          availableDates={calendarAvailable}
          selectedDate={selectedDate}
          hrefForDate={(date) => bookingHref(store.id, { ...withoutCalendar, date, time: undefined })}
          prevHref={
            calendarMonth > months.first
              ? bookingHref(store.id, { ...selection, cal: addMonths(calendarMonth, -1) })
              : undefined
          }
          nextHref={
            calendarMonth < months.last
              ? bookingHref(store.id, { ...selection, cal: addMonths(calendarMonth, 1) })
              : undefined
          }
          closeHref={bookingHref(store.id, withoutCalendar)}
        />
      ) : (
        <div className="mt-1">
          <AppLink
            href={openCalendarHref}
            scroll={false}
            className="inline-flex min-h-11 items-center rounded-xl border border-stone-300 bg-surface px-4 text-sm font-semibold text-stone-800 hover:border-brand-700"
          >
            カレンダーで先の日付を選ぶ
          </AppLink>
        </div>
      )}

      <SectionTitle>
        時刻を選ぶ
        {selectedDate && <span className="ml-2 text-sm font-semibold text-stone-600">{formatShortDate(selectedDate)}</span>}
      </SectionTitle>
      {selectedIsBeyondTabs && (
        <p className="mb-2 text-xs text-stone-500">カレンダーで選んだ日の時刻を表示しています。</p>
      )}
      {slots.length === 0 ? (
        <p className="rounded-xl border border-dashed border-stone-300 bg-surface px-4 py-6 text-center text-sm text-stone-600">
          予約できる時刻がありません
        </p>
      ) : (
        <div className="space-y-4">
          {(Object.keys(TIME_BANDS) as TimeBand[]).map((band) => {
            const bandSlots = slots.filter((slot) => timeBandOf(formatJstTime(slot)) === band)
            if (bandSlots.length === 0) return null
            return (
              <section key={band} aria-label={TIME_BANDS[band].label}>
                <h3 className="mb-2 text-xs font-bold tracking-wider text-stone-500">{TIME_BANDS[band].label}</h3>
                <ul className="grid grid-cols-3 gap-2">
                  {bandSlots.map((slot) => {
                    const time = formatJstTime(slot)
                    return (
                      <li key={slot}>
                        <AppLink
                          href={bookingHref(store.id, { ...withoutCalendar, date: selectedDate, time })}
                          className="flex min-h-12 items-center justify-center rounded-xl border border-stone-200 bg-surface text-base font-semibold tabular-nums text-stone-900 shadow-sm transition-colors hover:border-brand-700 hover:bg-brand-50"
                        >
                          {time}
                        </AppLink>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
