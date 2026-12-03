import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "/tmp/point-playwright-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "line",
  use: {
    baseURL: process.env.POINT_TEST_BASE_URL || "http://127.0.0.1:3100",
    ...devices["iPhone 13 Mini"],
    browserName: "chromium",
    viewport: { width: 375, height: 812 },
    locale: "ko-KR",
    screenshot: "only-on-failure",
  },
});
