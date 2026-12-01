// Shared pieces for the end-to-end tests: the demo accounts the seed makes,
// where each role's signed-in browser state is saved, and the authenticator
// code for the super admin (RFC 6238, the same maths as the phone app).
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { type Browser, expect, type Page } from "@playwright/test";

// The password every demo account was seeded with. The e2e command makes a new
// random one for each fresh database and saves it here (git-ignored), so no
// password is in the code (backend/app/cli/e2e.py).
export function seedPassword(): string {
  return fs
    .readFileSync(path.join(__dirname, ".auth", "seed-password.txt"), "utf-8")
    .trim();
}

export type Role =
  "principal" | "reviewer" | "teacher" | "parent" | "student" | "owner";

// Who signs in for each role, on which page (seed: app/cli/demo).
export const ACCOUNTS: Record<
  Role,
  { page: string; tab?: "Staff and parents" | "Student"; identifier: string }
> = {
  principal: {
    page: "/login/GMC",
    tab: "Staff and parents",
    identifier: "ngozi.okeke",
  },
  reviewer: {
    page: "/login/GMC",
    tab: "Staff and parents",
    identifier: "emeka.nwosu",
  },
  teacher: {
    page: "/login/GMC",
    tab: "Staff and parents",
    identifier: "tunde.adebayo",
  },
  parent: {
    page: "/login/GMC",
    tab: "Staff and parents",
    identifier: "ikenna.obi@home.example",
  },
  student: {
    page: "/login/GMC",
    tab: "Student",
    identifier: "chukwuemeka.obi",
  },
  owner: { page: "/platform/login", identifier: "platform.admin" },
};

export const AUTH_DIR = path.join(__dirname, ".auth");

export function stateFile(role: Role): string {
  return path.join(AUTH_DIR, `${role}.json`);
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32(secret: string): Buffer {
  let bits = "";
  for (const char of secret.replace(/=+$/, "").toUpperCase()) {
    const value = BASE32.indexOf(char);
    if (value < 0) throw new Error("not a base32 secret");
    bits += value.toString(2).padStart(5, "0");
  }
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((byte) => parseInt(byte, 2)));
}

// The 6-digit code an authenticator app would show for this secret now.
export function totp(secret: string, now = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
  const digest = createHmac("sha1", base32(secret)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return value.toString().padStart(6, "0");
}

// The super admin's authenticator key, kept so a later sign-in can make codes.
const SECRET_FILE = path.join(AUTH_DIR, "owner-secret.txt");

// Signs one role in through the real login page and saves its browser state.
// The super admin's first sign-in sets up two-factor login (reads the key under
// the QR code); later ones type a code made from the kept key.
export async function signIn(page: Page, role: Role): Promise<void> {
  const account = ACCOUNTS[role];
  await page.goto(account.page);
  if (account.tab) {
    await page.getByRole("tab", { name: account.tab }).click();
  }
  await page
    .getByLabel(
      account.tab === "Student"
        ? "Username or admission number"
        : "Email or username",
    )
    .fill(account.identifier);
  await page.getByLabel("Password").fill(seedPassword());
  await page.getByRole("button", { name: "Log in" }).click();

  if (role === "owner") {
    const setUp = page.getByRole("heading", {
      name: "Set up two-factor login",
    });
    const turnOn = page.getByRole("button", {
      name: "Turn on two-factor login",
    });
    const proceed = page.getByRole("button", { name: "Continue" });
    await expect(turnOn.or(proceed)).toBeVisible();
    if (await setUp.isVisible()) {
      const secret = (await page.locator("code").first().innerText()).trim();
      fs.writeFileSync(SECRET_FILE, secret);
      await page.getByLabel("6-digit code").fill(totp(secret));
      await turnOn.click();
      await expect(
        page.getByRole("heading", { name: "Save your recovery codes" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "I've saved them" }).click();
    } else {
      const secret = fs.readFileSync(SECRET_FILE, "utf-8").trim();
      await page.getByLabel("6-digit code").fill(totp(secret));
      await proceed.click();
      // A code counts once: if another worker just used this one, the next
      // 30-second code is still accepted (the server allows one step ahead).
      const refused = page.getByText("That code didn't work.");
      if (await refused.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await page
          .getByLabel("6-digit code")
          .fill(totp(secret, Date.now() + 30_000));
        await proceed.click();
      }
    }
  }
  // Signed in: the browser has left the login page for the person's home page.
  // "commit" is enough (the session cookie is set by then); waiting for the
  // home page to finish loading only waits for its first compile.
  await page.waitForURL((url) => !url.pathname.includes("/login"), {
    timeout: 180_000,
    waitUntil: "commit",
  });
  await page.context().storageState({ path: stateFile(role) });
}

// The super admin's session ends after an hour without use (D-037), so a long
// run signs them in again before their pages when the saved state is older
// than 45 minutes.
const FRESH_MS = 45 * 60 * 1000;

export async function keepFresh(browser: Browser, role: Role): Promise<void> {
  if (role !== "owner") return;
  const age = Date.now() - fs.statSync(stateFile(role)).mtimeMs;
  if (age < FRESH_MS) return;
  const context = await browser.newContext();
  try {
    await signIn(await context.newPage(), role);
  } finally {
    await context.close();
  }
}
