import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    // server-only はサーバーの外で読み込むと例外を投げるため、テストでは空のモジュールにする
    alias: { 'server-only': new URL('./tests/unit/stubs/server-only.ts', import.meta.url).pathname },
  },
  test: {
    environment: 'node',
    env: {
      STORE_API_URL: 'http://store.test',
      APP_URL: 'http://localhost:3100',
      SESSION_SECRET: 'unit-test-only-secret-0123456789abcdef',
      SESSION_COOKIE_SECURE: 'false',
      ANTHROPIC_API_KEY: '',
      SHIORI_FAKE: '0',
    },
    include: ['tests/unit/**/*.test.ts'],
  },
})
