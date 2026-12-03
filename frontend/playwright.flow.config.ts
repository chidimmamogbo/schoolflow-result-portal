// The 38-step demo flow (SPEC section 16; Phase 9b, D-184, D-185), in its own
// config so a sweep run never builds these servers too. Playwright starts:
//   - the API on :8002 from `python -m app.cli.e2e --flow`: a fresh
//     schoolflow_flow_e2e holding only the super admin, emails written to
//     e2e/.mail/ (CHANGE J), the fake payment gateway (CHANGE K), and
//   - a production build on :3200 in .next-flow, sending /api to that API.
// Run: `bun run e2e:flow` (both looks) or add `--project=desktop-light`.
import { defineConfig, devices } from "@playwright/test";

const CI = !!process.env.CI;

export default defineConfig({
  testDir: "./e2e",
  testMatch: /flow\.e2e\.ts/,
  // One story on one database: its steps run in order, one look at a time.
  workers: 1,
  fullyParallel: false,
  // No retries: a step that half-ran has already changed the story.
  retries: 0,
  // Each group of steps is one test; a slow laptop needs room.
  timeout: 30 * 60_000,
  expect: { timeout: 90_000 },
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: "http://localhost:3200",
    // A click or fill that cannot happen fails in 2 minutes, not at the end
    // of the 30-minute group (a missing button once waited 29 minutes).
    actionTimeout: 120_000,
    trace: "retain-on-failure",
    navigationTimeout: 180_000,
    screenshot: "only-on-failure",
  },
  // D-184 (2A): the flow at desktop-light and phone-dark. The story creates
  // the schools, so each look is its own run on a fresh database:
  // `bun run e2e:flow --project=desktop-light`, then `--project=phone-dark`.
  projects: [
    {
      name: "desktop-light",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        colorScheme: "light",
      },
    },
    {
      name: "phone-dark",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 360, height: 740 },
        colorScheme: "dark",
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      command: "uv run python -m app.cli.e2e --flow",
      cwd: "../backend",
      url: "http://127.0.0.1:8002/api/v1/health",
      timeout: 45 * 60_000,
      // Always a fresh story: never reuse a running flow API.
      reuseExistingServer: false,
      stdout: "pipe",
    },
    {
      command: "bun run build && bun run start --port 3200",
      url: "http://localhost:3200/login",
      env: {
        E2E_API_URL: "http://127.0.0.1:8002",
        NEXT_DIST_DIR: ".next-flow",
      },
      timeout: 15 * 60_000,
      reuseExistingServer: !CI,
    },
  ],
});
