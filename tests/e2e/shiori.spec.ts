import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { COURSE_EMAIL } from './helpers/env'
import { COURSE_STATE, readSessionToken } from './helpers/state'
import { cancelWebReservationsOf, findBookableSlot } from './helpers/store-admin'

/**
 * Shiori の AI 機能の画面の流れ。E2E では AI をフェイク（SHIORI_FAKE=1）にしているので、
 * 決まった応答に対して、空き枠の絞り込み・確認画面への受け渡し・後処理が正しく動くかを確かめる。
 * 応答の質そのものは AI の評価セットで確かめる。
 */
test.use({ storageState: COURSE_STATE })

test.describe('ひとこと予約', () => {
  test('チケットを聞き返され、答えると空き枠の候補が並び、押すと確認画面へ進む', async ({ page }) => {
    await page.goto('/')
    const box = page.getByRole('region', { name: 'Shiori にひとことで探してもらう' })
    await box.getByLabel('ご希望の日時・担当').fill('午後で')
    await box.getByRole('button', { name: '探す' }).click()

    // チケットを複数持っているので、どれで予約するかを 1 回だけ聞き返す
    await expect(box.getByText('どのチケットでご予約しますか？')).toBeVisible()
    await box.getByRole('listitem').getByRole('button').first().click()

    const candidates = box.getByRole('list', { name: 'Shiori が見つけた空き枠' }).getByRole('link')
    await expect(candidates.first()).toBeVisible()
    expect(await candidates.count()).toBeLessThanOrEqual(5)
    // 午後（12〜17 時）の枠だけが候補になる
    for (const text of await candidates.allTextContents()) {
      const hour = Number(text.match(/(\d{2}):\d{2}〜/)?.[1])
      expect(hour).toBeGreaterThanOrEqual(12)
      expect(hour).toBeLessThan(17)
    }

    await candidates.first().click()
    await expect(page.getByRole('heading', { name: '予約内容の確認' })).toBeVisible()
    await expect(page.getByRole('button', { name: '予約を確定する' })).toBeVisible()
  })

  test('予約と関係のない入力には、候補を出さずに案内だけを返す', async ({ page }) => {
    await page.goto('/')
    const box = page.getByRole('region', { name: 'Shiori にひとことで探してもらう' })
    await box.getByLabel('ご希望の日時・担当').fill('明日の天気は？')
    await box.getByRole('button', { name: '探す' }).click()
    await expect(box.getByText('ご予約のご希望を書いてください。')).toBeVisible()
    await expect(box.getByRole('link')).toHaveCount(0)
  })
})

test('ご要望を Shiori で整え、選んだときだけ入力欄に反映される', async ({ page }) => {
  const slot = await findBookableSlot({ token: readSessionToken(COURSE_STATE), planName: 'ダイエット1ヶ月コース' })
  await page.goto(`/stores/${slot.storeId}/book?plan=${slot.planId}&staff=any&date=${slot.date}&time=${slot.time}`)
  await expect(page.getByRole('heading', { name: '予約内容の確認' })).toBeVisible()

  const notes = page.getByLabel(/店舗へのご要望/)
  await notes.fill('ひざが少し痛いので軽めでおねがいします')
  await page.getByRole('button', { name: 'Shiori で文章を整える' }).click()
  await expect(page.getByText('整えた文', { exact: true })).toBeVisible()

  // 「元のままにする」では入力は変わらない
  await page.getByRole('button', { name: '元のままにする' }).click()
  await expect(notes).toHaveValue('ひざが少し痛いので軽めでおねがいします')

  await page.getByRole('button', { name: 'Shiori で文章を整える' }).click()
  await page.getByRole('button', { name: 'この文にする' }).click()
  await expect(notes).toHaveValue(/^（整えた文）ひざが少し痛い/)
})

test('予約の詳細から、カレンダーに追加する .ics を受け取れる', async ({ page }) => {
  const slot = await findBookableSlot({ token: readSessionToken(COURSE_STATE), planName: 'ダイエット1ヶ月コース', slotIndex: 2 })
  try {
    await page.goto(`/stores/${slot.storeId}/book?plan=${slot.planId}&staff=any&date=${slot.date}&time=${slot.time}`)
    await page.getByRole('button', { name: '予約を確定する' }).click()
    await page.getByRole('button', { name: '確定する', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'ご予約の詳細' })).toBeVisible()

    const href = await page.getByRole('link', { name: 'カレンダーに追加' }).getAttribute('href')
    expect(href).toMatch(/^\/api\/reservations\/[0-9a-f-]+\/ics$/)
    const response = await page.request.get(href!)
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toContain('text/calendar')
    const body = await response.text()
    expect(body).toContain('BEGIN:VEVENT')
    expect(body).toContain(slot.planName)

    // 他人の予約 ID では受け取れない（存在しない ID と区別しない）
    const other = await page.request.get('/api/reservations/00000000-0000-4000-8000-000000000000/ics')
    expect(other.status()).toBe(404)
  } finally {
    await cancelWebReservationsOf(COURSE_EMAIL)
  }
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`アクセシビリティ（${colorScheme === 'light' ? 'ライト' : 'ダーク'}）: 主な画面に重大な問題がない`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    const slot = await findBookableSlot({ token: readSessionToken(COURSE_STATE), planName: 'ダイエット1ヶ月コース' })
    for (const path of ['/', `/stores/${slot.storeId}/book?plan=${slot.planId}&staff=any&date=${slot.date}`]) {
      await page.goto(path)
      await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
      const serious = results.violations.filter((item) => item.impact === 'serious' || item.impact === 'critical')
      expect(serious.map((item) => `${item.id}: ${item.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([])
    }
  })
}
