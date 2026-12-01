// Signs each demo role in once, through the real login pages, and saves the
// browser state for the other tests (Phase 9). The super admin sets up
// two-factor login the way a person would: reads the key under the QR code
// and types the code an authenticator app would show (support.ts, signIn).
import { test } from "@playwright/test";

import { ACCOUNTS, type Role, signIn } from "./support";

for (const role of Object.keys(ACCOUNTS) as Role[]) {
  test(`${role} signs in`, async ({ page }) => {
    await signIn(page, role);
  });
}
