import { z } from 'zod'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/)

/** ひとこと予約: 自由文を空き枠の条件に直した結果。構造化出力の都合で、ルートはオブジェクトにする。 */
export const parseRequestSchema = z.object({
  result: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('CONDITIONS'),
      planKey: z.string().nullable(),
      /** 'ANY' は指名なし。null は指定なし（指名なしとして扱う） */
      staffKey: z.string().nullable(),
      dateFrom: isoDate,
      dateTo: isoDate,
      weekdays: z.array(z.number().int().min(0).max(6)).max(7).nullable(),
      timeFrom: hhmm.nullable(),
      timeTo: hhmm.nullable(),
      note: z.string().max(60),
    }),
    z.object({
      kind: z.literal('CLARIFY'),
      question: z.string().min(1).max(80),
      choices: z.array(z.string().min(1).max(30)).max(4),
    }),
    z.object({
      kind: z.literal('UNSUPPORTED'),
      message: z.string().min(1).max(100),
    }),
  ]),
})

export type ParseRequestOutput = z.infer<typeof parseRequestSchema>['result']

/** ご要望の整え。 */
export const polishNotesSchema = z.object({ text: z.string().max(500) })

/** チケットの使い切りの一言。 */
export const paceCommentSchema = z.object({ text: z.string().max(60) })
