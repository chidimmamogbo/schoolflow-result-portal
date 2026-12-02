// Every page, as the person who uses it, at each size and theme (Phase 9,
// D-104, D-105): the page loads, nothing scrolls sideways, and axe finds no
// serious or critical accessibility problem (WCAG 2.2 AA). The pages with an
// id in the path are reached by following the first link on their list page.
import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

import { keepFresh, type Role, stateFile } from "./support";

const PUBLIC = [
  "/login",
  "/login/GMC",
  "/login/NOPE",
  "/platform/login",
  "/forgot-password?school=GMC",
  "/verify",
  "/privacy",
];

const PAGES: Record<Role, string[]> = {
  principal: [
    "/school/dashboard",
    "/school/setup",
    "/school/settings",
    "/school/admins",
    "/school/teachers",
    "/school/teachers/new",
    "/school/reviewers",
    "/school/students",
    "/school/students/new",
    "/school/students/import",
    "/school/parents",
    "/school/parents/new",
    "/school/approvals",
    "/school/publish",
    "/school/attention",
    "/school/report-templates",
    "/school/corrections",
    "/school/notices",
    "/school/notices/new",
    "/school/emails",
    "/school/audit",
    "/school/billing",
    "/notices",
    "/profile",
    "/change-password",
  ],
  reviewer: ["/review", "/review/queue", "/review/attention"],
  teacher: [
    "/teacher",
    "/teacher/sheets",
    "/teacher/my-class",
    "/teacher/attention",
  ],
  parent: [
    "/parent",
    "/parent/results",
    "/parent/corrections",
    "/parent/corrections/new",
  ],
  student: ["/student", "/student/results"],
  owner: [
    "/platform",
    "/platform/schools",
    "/platform/schools/new",
    "/platform/pricing",
    "/platform/billing",
    "/platform/payments",
    "/platform/emails",
    "/platform/audit",
    "/platform/settings",
    "/profile",
  ],
};

// List pages whose first row opens a detail page with an id in its path.
// `tab`: the links sit on that tab, not the first one. `button`: the row opens
// with a button (it may prepare the item first), not a plain link.
type Detail = { list: string; link: RegExp; tab?: string; button?: string };
const DETAILS: Partial<Record<Role, Detail[]>> = {
  principal: [
    { list: "/school/students", link: /\/school\/students\/[0-9a-f-]{36}$/ },
    { list: "/school/teachers", link: /\/school\/teachers\/[0-9a-f-]{36}$/ },
    { list: "/school/parents", link: /\/school\/parents\/[0-9a-f-]{36}$/ },
    {
      list: "/school/setup",
      link: /\/school\/setup\/classes\/[0-9a-f-]{36}$/,
      tab: "Classes",
    },
  ],
  teacher: [
    {
      list: "/teacher/sheets",
      link: /\/teacher\/sheets\/[0-9a-f-]{36}(\?|$)/,
      button: "Open",
    },
  ],
  // Parents' links carry the child's school (?school=...).
  parent: [
    { list: "/parent", link: /\/parent\/children\/[0-9a-f-]{36}(\?|$)/ },
    { list: "/parent", link: /\/parent\/reports\/[0-9a-f-]{36}(\?|$)/ },
  ],
  owner: [
    { list: "/platform/schools", link: /\/platform\/schools\/[0-9a-f-]{36}$/ },
  ],
};

async function check(page: Page, path: string) {
  // Let the page's data arrive: no loading spinner left, a main heading shown.
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.getByText(/^Loading/)).toHaveCount(0);

  const sideways = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(
    sideways,
    `${path} scrolls sideways by ${sideways}px`,
  ).toBeLessThanOrEqual(0);

  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    // The report card sits in a frame that forbids scripts (the school's own
    // HTML), so axe cannot run inside it and waits until the test times out.
    // The card gets its own check in batch 9c.
    .exclude('iframe[title="Report card"]')
    .analyze();
  // Each finding names its elements and axe's reason (for contrast: the two
  // colours and the ratio), so a CI log is enough to find the cause.
  const serious = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => {
      const where = v.nodes
        .map((n) => {
          const why = [...n.any, ...n.all, ...n.none]
            .map((c) => c.message)
            .join("; ");
          return `    ${n.target.join(" ")}: ${n.html.slice(0, 160)}\n      ${why}`;
        })
        .join("\n");
      return `${v.id} (${v.nodes.length}): ${v.help}\n${where}`;
    });
  expect(serious, `${path} accessibility`).toEqual([]);
}

test.describe("public pages", () => {
  for (const path of PUBLIC) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await check(page, path);
    });
  }
});

for (const role of Object.keys(PAGES) as Role[]) {
  test.describe(role, () => {
    test.use({ storageState: stateFile(role) });
    test.beforeAll(async ({ browser }) => keepFresh(browser, role));

    for (const path of PAGES[role]) {
      test(path, async ({ page }) => {
        await page.goto(path);
        await expect(page).toHaveURL(new RegExp(`${path.split("?")[0]}`));
        await check(page, path);
      });
    }

    for (const { list, link, tab, button } of DETAILS[role] ?? []) {
      // Named by the detail page it opens, e.g. "/parent → /parent/reports".
      const opens = link.source.replaceAll("\\/", "/").split("/[0-9a-f")[0];
      test(`${list} → ${opens}`, async ({ page }) => {
        await page.goto(list);
        if (tab) await page.getByRole("tab", { name: tab }).click();
        if (button) {
          // Exact: on phones and tablets "Open menu" would match "Open" first.
          await page
            .getByRole("button", { name: button, exact: true })
            .first()
            .click();
          await page.waitForURL(link);
          await check(page, new URL(page.url()).pathname);
          return;
        }
        // The list loads after the page: wait for a link to a detail page.
        await page.waitForFunction(
          (source) =>
            [...document.querySelectorAll("a[href]")].some((a) =>
              new RegExp(source).test(a.getAttribute("href") ?? ""),
            ),
          link.source,
        );
        const hrefs = await page
          .locator("a[href]")
          .evaluateAll((links) =>
            links.map((a) => a.getAttribute("href") ?? ""),
          );
        const target = hrefs.find((href) => link.test(href));
        expect(target, `a detail link on ${list}`).toBeTruthy();
        await page.goto(target as string);
        await check(page, target as string);
      });
    }
  });
}
