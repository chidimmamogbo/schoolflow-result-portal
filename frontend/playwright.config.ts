// End-to-end tests (Phase 9, D-104, D-184): the real app against a fresh,
// seeded database. Playwright starts both servers itself:
//   - the API on :8001 from `python -m app.cli.e2e` (rebuilds and seeds
//     schoolflow_e2e, never your own demo database), and
//   - the frontend on :3100 with `next dev`, sending /api to that API.
// Run: `bun run e2e` (all projects) or `bun run e2e --project=desktop-light`.
// Pinned versions: @playwright/test 1.65.0, @axe-core/playwright 4.14.0.
import { defineConfig, devices } from "@playwright/test";

const CI = !!process.env.CI;

// D-104: phone, tablet and desktop, each in light and dark.
const SIZES = {
  phone: { width: 360, height: 740 },
  tablet: { width: 768, height: 1024 },
  desktop: { width: 1440, height: 900 },
} as const;

const looks = Object.entries(SIZES).flatMap(([size, viewport]) =>
  (["light", "dark"] as const).map((scheme) => ({
    name: `${size}-${scheme}`,
    testMatch: /sweep\.e2e\.ts/,
    dependencies: ["sign-in"],
    use: {
      ...devices["Desktop Chrome"],
      viewport,
      colorScheme: scheme,
      isMobile: size === "phone",
      hasTouch: size !== "desktop",
    },
  })),
);

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.e2e\.ts/,
  // One shared database: the read-only sweep could run in parallel, but this
  // laptop is slow; CI uses two workers.
  workers: CI ? 2 : 1,
  // One retry everywhere: Docker Desktop on Windows sometimes stalls the
  // database for a minute (2026-12-01). A test that passes on retry is
  // reported as "flaky", never as passed, so real problems stay visible.
  retries: 1,
  // Generous: a busy laptop can take a while on the first visit to a page.
  timeout: 240_000,
  expect: { timeout: 90_000 },
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: "http://localhost:3100",
    trace: "retain-on-failure",
    navigationTimeout: 180_000,
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "sign-in",
      testMatch: /sign-in\.e2e\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    ...looks,
  ],
  webServer: [
    {
      command: "uv run python -m app.cli.e2e",
      cwd: "../backend",
      url: "http://127.0.0.1:8001/api/v1/health",
      // Rebuilding and seeding takes a few minutes in CI but up to half an hour
      // on a slow laptop; locally an already seeded database is kept.
      timeout: 45 * 60_000,
      env: CI ? {} : { E2E_REUSE: "1" },
      reuseExistingServer: !CI,
      stdout: "pipe",
    },
    {
      // A production build, not `next dev`: Turbopack's dev server crashed in
      // three long runs here (2026-11-30, Chidimma chose this), and built pages
      // need no compiling on first visit. E2E_API_URL turns on the /api proxy
      // for this build only (CHANGE G).
      command: "bun run build && bun run start --port 3100",
      url: "http://localhost:3100/login",
      // Its own build folder, so it runs beside your own `bun run dev`.
      env: { E2E_API_URL: "http://127.0.0.1:8001", NEXT_DIST_DIR: ".next-e2e" },
      // The build takes a few minutes; 15 leaves room on a slow laptop.
      timeout: 15 * 60_000,
      reuseExistingServer: !CI,
    },
  ],
});
