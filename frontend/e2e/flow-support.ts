// Shared pieces for the 38-step demo flow (D-185): each person's own browser,
// the emails the flow API writes to e2e/.mail/ (CHANGE J), calls to the API as
// the signed-in person (for the steps that prove a refusal), and the checks
// every step makes (no sideways scroll at any size, AC20.1).
import fs from "node:fs";
import path from "node:path";

import {
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type TestInfo,
  expect,
} from "@playwright/test";

import { totp } from "./support";

const AUTH = path.join(__dirname, ".auth");
const MAIL = path.join(__dirname, ".mail");

function read(file: string): string {
  return fs.readFileSync(path.join(AUTH, file), "utf-8").trim();
}

// The super admin's password, made fresh for each flow database
// (backend/app/cli/e2e.py); every account the flow activates uses it too.
export function flowPassword(): string {
  return read("flow-password.txt");
}

// The flow API's random test webhook secret (CHANGE K).
export function webhookSecret(): string {
  return read("flow-webhook-secret.txt");
}

// A new browser for one person, at this run's size and theme. (A context made
// by hand does not take the project's settings on its own.)
export async function browserFor(
  browser: Browser,
  info: TestInfo,
): Promise<BrowserContext> {
  const use = info.project.use;
  return browser.newContext({
    baseURL: use.baseURL,
    viewport: use.viewport,
    colorScheme: use.colorScheme,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
  });
}

type Email = { to: string; subject: string; text: string; html: string };

function emails(): Email[] {
  if (!fs.existsSync(MAIL)) return [];
  return fs
    .readdirSync(MAIL)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .flatMap((name) => {
      try {
        return [JSON.parse(fs.readFileSync(path.join(MAIL, name), "utf-8"))];
      } catch {
        return []; // not readable yet: the next look finds it
      }
    });
}

// The newest email to this address whose subject matches, waiting for the
// sender (it runs just after the request that queued the email).
export async function emailTo(to: string, subject: RegExp): Promise<Email> {
  let found: Email | undefined;
  await expect
    .poll(
      () => {
        found = emails()
          .filter((e) => e.to === to && subject.test(e.subject))
          .at(-1);
        return Boolean(found);
      },
      { message: `an email to ${to} about ${subject}`, timeout: 120_000 },
    )
    .toBe(true);
  return found as Email;
}

// The link in an email (its token sits after "#"), as a path on this site.
export function linkIn(email: Email): string {
  const match = /https?:\/\/[^/\s]+(\/[^\s"<]*#token=[A-Za-z0-9_-]+)/.exec(
    email.text,
  );
  expect(match, `a link in "${email.subject}"`).toBeTruthy();
  return (match as RegExpExecArray)[1] as string;
}

// Opens an emailed activation or reset link and chooses the password.
export async function setPasswordFrom(page: Page, link: string) {
  await page.goto(link);
  // The button turns on once the page has read the link's token, which is
  // after React has taken over the page: typing earlier is wiped out.
  await expect(
    page.getByRole("button", { name: "Save password" }),
  ).toBeEnabled();
  await page.getByLabel("New password", { exact: true }).fill(flowPassword());
  await page.getByLabel("Confirm new password").fill(flowPassword());
  await page.getByRole("button", { name: "Save password" }).click();
  await page.waitForURL(
    (url) => !/\/(activate|reset-password|join)/.test(url.pathname),
  );
}

// A call to the API as the signed-in person, with the CSRF header and our own
// Origin, as the app's own pages send them. For the refusal steps only.
export async function callApi(
  page: Page,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  data?: unknown,
) {
  const cookies = await page.context().cookies();
  const csrf = cookies.find((c) => c.name === "__Host-sf_csrf")?.value ?? "";
  const origin = new URL(page.url()).origin;
  return page.request.fetch(url, {
    method,
    data,
    headers: { "X-CSRF-Token": csrf, Origin: origin },
  });
}

// The problem code of a refused API answer (RFC 9457, D-158).
export async function refusedWith(
  answer: Awaited<ReturnType<typeof callApi>>,
  status: number,
  code: string,
) {
  expect(answer.status(), await answer.text()).toBe(status);
  expect((await answer.json()).code).toBe(code);
}

// Every step: the page shows a heading and never scrolls sideways (AC20.1).
export async function looksRight(page: Page) {
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  const sideways = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(sideways, `${page.url()} scrolls sideways`).toBeLessThanOrEqual(0);
}

// The super admin's first sign-in on a fresh flow database sets up two-factor
// login; the key under the QR code is kept for any later sign-in.
const OWNER_KEY = path.join(AUTH, "flow-owner-secret.txt");

export async function signInSuperAdmin(page: Page) {
  await page.goto("/platform/login");
  await page.getByLabel("Email or username").fill("platform.admin");
  await page.getByLabel("Password").fill(flowPassword());
  await page.getByRole("button", { name: "Log in" }).click();
  const setUp = page.getByRole("button", { name: "Turn on two-factor login" });
  const proceed = page.getByRole("button", { name: "Continue" });
  await expect(setUp.or(proceed)).toBeVisible();
  if (await setUp.isVisible()) {
    const secret = (await page.locator("code").first().innerText()).trim();
    fs.writeFileSync(OWNER_KEY, secret);
    await page.getByLabel("6-digit code").fill(totp(secret));
    await setUp.click();
    await page.getByRole("button", { name: "I've saved them" }).click();
  } else {
    const secret = fs.readFileSync(OWNER_KEY, "utf-8").trim();
    await page.getByLabel("6-digit code").fill(totp(secret));
    await proceed.click();
  }
  await page.waitForURL((url) => !url.pathname.includes("/login"), {
    waitUntil: "commit",
  });
}

// Signs a person in on their school's own login page.
export async function signIn(
  page: Page,
  school: string,
  identifier: string,
  options: { student?: boolean; password?: string } = {},
) {
  await page.goto(`/login/${school}`);
  // The page's scripts must be running first: typing earlier is wiped out
  // when React takes over the page.
  await page.waitForLoadState("networkidle");
  const tabName = options.student ? "Student" : "Staff and parents";
  await page.getByRole("tab", { name: tabName }).click();
  await expect(page.getByRole("tab", { name: tabName })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await typeInto(
    page.getByLabel(
      options.student ? "Username or admission number" : "Email or username",
    ),
    identifier,
  );
  await typeInto(
    page.getByLabel("Password"),
    options.password ?? flowPassword(),
  );
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((url) => !url.pathname.includes("/login"), {
    waitUntil: "commit",
  });
}

// Types into a box and checks it kept the text.
async function typeInto(box: Locator, value: string) {
  await expect(async () => {
    await box.fill(value);
    await expect(box).toHaveValue(value, { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
}
