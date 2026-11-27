import { formatJstTime, formatShortDate, toJstIsoDate } from '@/lib/datetime'
import { AppLink } from './ui'

/** 空き枠の候補（ひとこと予約・代わりの枠）。押すと、その枠が選ばれた状態で「予約内容の確認」へ進む。 */
export function SlotCards({ slots, label }: { slots: { startAt: string; href: string }[]; label: string }) {
  return (
    <ul aria-label={label} className="grid gap-2 sm:grid-cols-2">
      {slots.map((slot) => (
        <li key={slot.startAt} className="animate-rise">
          <AppLink
            href={slot.href}
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-stone-200 bg-surface px-4 py-2 shadow-sm transition-colors hover:border-brand-700"
          >
            <span>
              <span className="block text-sm font-semibold text-stone-600">{formatShortDate(toJstIsoDate(slot.startAt))}</span>
              <span className="block text-lg font-bold tabular-nums text-stone-900">{formatJstTime(slot.startAt)}〜</span>
            </span>
            <span aria-hidden="true" className="rounded-full border border-brand-700 px-3 py-1 text-xs font-bold text-brand-800">
              この日時で進む ›
            </span>
          </AppLink>
        </li>
      ))}
    </ul>
  )
}
