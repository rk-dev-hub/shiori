import { expect, test } from '@playwright/test'
import { resetBusinessSettings, updateBusinessSettings, uploadBusinessIcon } from './helpers/store-admin'

/**
 * 導入先の事業者の設定（Tsuzuri の「事業者設定」）が、ヘッダーとタブのタイトルに反映される。
 * メールの送信者・文面の差し込みは Tsuzuri 側のテストで確かめる。
 */
test('事業者名とアイコンがログイン前の画面にも反映され、既定に戻すと Shiori に戻る', async ({ page }) => {
  try {
    await updateBusinessSettings({ business_name: 'フィットラボ東京' })
    await uploadBusinessIcon()

    await page.goto('/login')
    const header = page.getByRole('banner')
    await expect(header.getByText('フィットラボ東京', { exact: true })).toBeVisible()
    await expect(header.getByText('Shiori', { exact: true })).toHaveCount(0)
    const icon = header.locator('img')
    await expect(icon).toBeVisible()
    await expect.poll(() => icon.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    await expect(page).toHaveTitle(/フィットラボ東京/)

    // アイコンは画像として中継され、中で何も実行できない
    const response = await page.request.get(await icon.getAttribute('src') ?? '/branding/icon')
    expect(response.headers()['content-type']).toBe('image/png')
    expect(response.headers()['content-security-policy']).toContain('sandbox')
  } finally {
    await resetBusinessSettings()
  }

  await page.goto('/login')
  await expect(page.getByRole('banner').getByText('Shiori', { exact: true })).toBeVisible()
  await expect(page.getByRole('banner').locator('img')).toHaveCount(0)
})
