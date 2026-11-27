import type { ShioriFeature } from './client'

/**
 * E2E テスト用のフェイク応答（SHIORI_FAKE=1 のときだけ）。実際の API は呼ばない。
 * 入力に応じて決まった形を返し、後処理と画面の流れを確かめられるようにする。
 */
export function fakeShioriResponse(feature: ShioriFeature, data: unknown, userText?: string): unknown {
  const input = data as Record<string, unknown>
  switch (feature) {
    case 'PARSE_REQUEST': {
      const tickets = (input.tickets as { key: string }[]) ?? []
      const today = (input.today as { date: string }).date
      const last = input.lastBookableDate as string
      if (userText?.includes('天気')) {
        return { result: { kind: 'UNSUPPORTED', message: 'ご予約のご希望を書いてください。' } }
      }
      if (tickets.length > 1 && !input.previousAnswer && !userText?.includes('チケット')) {
        return {
          result: {
            kind: 'CLARIFY',
            question: 'どのチケットでご予約しますか？',
            choices: (input.tickets as { name: string }[]).slice(0, 4).map((ticket) => ticket.name),
          },
        }
      }
      const answer = String(input.previousAnswer ?? '')
      const named = (input.tickets as { key: string; name: string }[]).find((ticket) => answer === ticket.name)
      return {
        result: {
          kind: 'CONDITIONS',
          planKey: named?.key ?? tickets[0]?.key ?? null,
          staffKey: 'ANY',
          dateFrom: today,
          dateTo: last,
          weekdays: null,
          timeFrom: userText?.includes('午後') ? '12:00' : null,
          timeTo: userText?.includes('午後') ? '17:00' : null,
          note: userText?.includes('午後') ? '午後・指名なし' : '指名なし',
        },
      }
    }
    case 'POLISH_NOTES':
      return { text: `（整えた文）${(userText ?? '').trim()}` }
    case 'PACE_COMMENT':
      return { text: '期限までに無理なく使い切れるペースです' }
  }
}
