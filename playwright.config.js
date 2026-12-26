"use strict";

const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: ".",
  testMatch: "test_command_center_browser.js",

  // Tests do not depend on each other; CI needs this to split them over machines.
  fullyParallel: true,
  workers: 1,
  retries: 0,

  timeout: 30000,

  expect: {
    timeout: 10000
  },

  reporter: [
    ["list"],
    ["html", {
      outputFolder: "playwright-report",
      open: "never"
    }]
  ],

  use: {
    browserName: "chromium",
    headless: true,
    locale: "en-US",
    timezoneId: "America/Chicago",
    screenshot: "only-on-failure",
    trace: "retain-on-failure"
  },

  webServer: {
    command: "python -m http.server 8000 --bind 127.0.0.1",
    url: "http://localhost:8000/",
    timeout: 30000,
    reuseExistingServer: false
  }
});
