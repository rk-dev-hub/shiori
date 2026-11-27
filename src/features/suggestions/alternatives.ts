/** 代わりの枠として出す数。 */
export const ALTERNATIVE_COUNT = 3

/**
 * 選んだ枠（埋まっていた・キャンセルした）に近い空き枠を選ぶ。
 * 時刻の近さを優先し、同じ差なら後ろ（先の日時）を先にする。選んだ枠そのものと過去の枠は除く。
 */
export function pickAlternatives(slots: string[], around: string, now: Date, count = ALTERNATIVE_COUNT): string[] {
  const center = new Date(around).getTime()
  return [...new Set(slots)]
    .map((slot) => ({ slot, time: new Date(slot).getTime() }))
    .filter(({ time }) => time !== center && time > now.getTime())
    .sort((a, b) => {
      const diff = Math.abs(a.time - center) - Math.abs(b.time - center)
      return diff !== 0 ? diff : b.time - a.time
    })
    .slice(0, count)
    .map(({ slot }) => slot)
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
}
