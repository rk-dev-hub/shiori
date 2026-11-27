import { defineConfig, devices } from "@playwright/test";
import { E2E_SESSION_SECRET } from "./tests/e2e/helpers/env";

/**
 * E2E は Tsuzuri（API・DB・Mailpit）を体験用データ入りで起動した状態で実行する。
 * AI はフェイク（SHIORI_FAKE=1）で動かし、外部の API は呼ばない。
 */
const baseURL = process.env.APP_URL ?? "http://localhost:3100";

export default defineConfig({
  testDir: "tests/e2e",
  // 同じデモデータ・同じ店舗の枠を使うため、テストは 1 本ずつ順に実行する
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    // 環境に入っている Chromium を使う場合はパスを渡す
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
  },
  // スマートフォン幅を基準にした設計のため、モバイルの端末で確認する
  projects: [
    // ログイン状態を先に作る（auth.setup.ts）
    { name: "setup", testMatch: /auth\.setup\.ts/, use: { ...devices["Pixel 7"] } },
    {
      name: "mobile-chromium",
      testIgnore: /auth\.setup\.ts/,
      use: { ...devices["Pixel 7"] },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    command: "pnpm dev",
    url: baseURL,
    // 起動済みのサーバーを使う場合も、SESSION_SECRET は同じ値にしておく
    reuseExistingServer: true,
    env: {
      STORE_API_URL: process.env.STORE_API_URL ?? "http://localhost:3500",
      SESSION_COOKIE_SECURE: "false",
      SESSION_SECRET: E2E_SESSION_SECRET,
      SHIORI_FAKE: "1",
      // 同じ会員で何度も試すため、1 日の利用回数の上限を広げる
      SHIORI_AI_DAILY_LIMIT: "1000",
      APP_URL: baseURL,
    },
  },
});
