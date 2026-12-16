const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  workers: 1,
  timeout: 45000,
  expect: { timeout: 15000 },
  forbidOnly: true,
  use: {
    baseURL: 'http://127.0.0.1:3101',
    channel: process.env.CI ? 'chromium' : 'chrome',
    viewport: { width: 390, height: 844 },
    screenshot: 'only-on-failure',
  },
});
