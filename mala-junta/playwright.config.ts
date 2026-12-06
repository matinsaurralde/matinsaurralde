import { defineConfig } from "@playwright/test";

const PORT = 3100;
// E2E_BASE_URL=https://... runs the suite against a deployed site instead of a local server.
const REMOTE = process.env.E2E_BASE_URL;
export default defineConfig({
  testDir: "e2e",
  timeout: 240_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: REMOTE ?? `http://127.0.0.1:${PORT}`, trace: "off" },
  webServer: REMOTE ? undefined : {
    command: `npx next start -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? "",
      MJ_ONLINE_MS: "8000",
      MJ_HOST_TIMEOUT_MS: "12000",
    },
  },
});
