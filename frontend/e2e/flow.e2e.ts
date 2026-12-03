// The 38-step demo flow (SPEC section 16, AC20.1; Phase 9b, D-184, D-185),
// through the real pages, on a database holding only the super admin. Each
// group of steps is one test, in order (serial): a failure names its steps,
// and everything after it is skipped, because the story depends on it.
// All names and addresses are fictional (the demo seed's own, app/cli/demo).
import {
  type BrowserContext,
  type Locator,
  type Page,
  expect,
  test,
} from "@playwright/test";

import {
  browserFor,
  callApi,
  emailTo,
  flowPassword,
  linkIn,
  looksRight,
  refusedWith,
  setPasswordFrom,
  signIn,
  signInSuperAdmin,
} from "./flow-support";

test.describe.configure({ mode: "serial" });

type School = {
  name: string;
  code: string;
  type:
    "Secondary only" | "Nursery and Primary" | "Nursery, Primary and Secondary";
  email: string;
  phone: string;
  address: string;
  city: string;
  colour: string;
  correctionQueue: boolean;
  billing: "On" | "Off (free pilot)";
  principal: { name: string; username: string; email: string };
};

const GMC: School = {
  name: "Greenfield Model College",
  code: "GMC",
  type: "Secondary only",
  email: "office@gmc.example",
  phone: "08030001122",
  address: "14 Chime Avenue, Independence Layout",
  city: "Enugu",
  colour: "#1e6b45",
  correctionQueue: true,
  billing: "On",
  principal: {
    name: "Ngozi Okeke",
    username: "ngozi.okeke",
    email: "ngozi.okeke@gmc.example",
  },
};

const BSA: School = {
  name: "Bright Stars Academy",
  code: "BSA",
  type: "Nursery and Primary",
  email: "office@bsa.example",
  phone: "08010000002",
  address: "3 University Road",
  city: "Nsukka",
  colour: "#7a1f2b",
  correctionQueue: false,
  billing: "Off (free pilot)",
  principal: {
    name: "Chiamaka Nwafor",
    username: "chiamaka.nwafor",
    email: "chiamaka.nwafor@bsa.example",
  },
};

const RCS: School = {
  name: "Royal Crest Schools",
  code: "RCS",
  type: "Nursery, Primary and Secondary",
  email: "office@rcs.example",
  phone: "08010000003",
  address: "Trans-Ekulu",
  city: "Enugu",
  colour: "#1d3a6e",
  correctionQueue: true,
  billing: "On",
  principal: {
    name: "Femi Adeyemi",
    username: "femi.adeyemi",
    email: "femi.adeyemi@rcs.example",
  },
};

// Everyone's browser, kept across the steps (one worker, in order).
const people = new Map<string, Page>();
const contexts: BrowserContext[] = [];

async function as(
  name: string,
  make: { browser: import("@playwright/test").Browser },
  info: import("@playwright/test").TestInfo,
): Promise<Page> {
  const known = people.get(name);
  if (known) return known;
  const context = await browserFor(make.browser, info);
  contexts.push(context);
  const page = await context.newPage();
  people.set(name, page);
  return page;
}

test.afterAll(async () => {
  for (const context of contexts) await context.close();
});

async function createSchool(page: Page, school: School) {
  await page.goto("/platform/schools/new");
  await looksRight(page);
  await page.getByLabel("School name").fill(school.name);
  await page.getByLabel("School code").fill(school.code);
  await page.getByLabel("School type").selectOption({ label: school.type });
  await page.getByLabel("School email").fill(school.email);
  await page.getByLabel("Phone").fill(school.phone);
  await page.getByLabel("Address").fill(school.address);
  await page.getByLabel("Town or city").fill(school.city);
  await page.getByLabel("State").fill("Enugu");
  // A custom colour from the picker (step 1).
  await page.getByLabel("School colour").fill(school.colour);
  const queue = page.getByRole("checkbox", { name: "Correction queue" });
  if (school.correctionQueue) await queue.check();
  else await queue.uncheck();
  await page.getByLabel("Billing").selectOption({ label: school.billing });
  await page.getByLabel("Full name").fill(school.principal.name);
  await page.getByLabel("Username").fill(school.principal.username);
  await page.getByLabel("Email", { exact: true }).fill(school.principal.email);
  await page.getByRole("button", { name: "Create school" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "The school is ready." }),
  ).toBeVisible();
  await looksRight(page);
  // The principal's activation email and the school's set-up confirmation.
  const activation = await emailTo(
    school.principal.email,
    /^Set up your .* account$/,
  );
  expect(activation.text).toContain(school.principal.username);
  expect(activation.text).toContain(school.code);
  const setup = await emailTo(school.email, /is set up on SchoolFlow$/);
  expect(setup.subject).toBe(`${school.name} is set up on SchoolFlow`);
}

test("steps 1 to 3: the super admin creates GMC, BSA and RCS", async ({
  browser,
}, info) => {
  const owner = await as("super admin", { browser }, info);
  await signInSuperAdmin(owner);
  await createSchool(owner, GMC);
  await createSchool(owner, BSA);
  await createSchool(owner, RCS);
  await owner.goto("/platform/schools");
  await looksRight(owner);
  for (const school of [GMC, BSA, RCS]) {
    await expect(
      owner.getByText(school.name).filter({ visible: true }).first(),
    ).toBeVisible();
  }
});

test("step 4: BSA refuses a correction request and a JSS class", async ({
  browser,
}, info) => {
  const head = await as(BSA.principal.username, { browser }, info);
  await setPasswordFrom(
    head,
    linkIn(await emailTo(BSA.principal.email, /^Set up your .* account$/)),
  );
  await looksRight(head);
  // Correction queue is off: the request is refused before anything else.
  await refusedWith(
    await callApi(head, "POST", "/api/v1/corrections", {}),
    404,
    "feature_disabled",
  );
  // Secondary report cards are off: the Classes tab offers no secondary level,
  // and the server refuses one anyway.
  await head.goto("/school/setup?tab=classes");
  await looksRight(head);
  const level = head.getByLabel("Level", { exact: true });
  await expect(level.locator("option", { hasText: "Primary" })).toHaveCount(1);
  await expect(
    level.locator("option", { hasText: "Junior Secondary" }),
  ).toHaveCount(0);
  await refusedWith(
    await callApi(head, "POST", "/api/v1/school/classes", {
      level: "junior_secondary",
      name: "JSS 1",
    }),
    404,
    "level_disabled",
  );
});

test("step 5: there is no register page, only login pages", async ({
  browser,
}, info) => {
  const visitor = await as("visitor", { browser }, info);
  for (const path of ["/register", "/signup"]) {
    const answer = await visitor.goto(path);
    expect(answer?.status(), path).toBe(404);
  }
  for (const path of ["/login", "/login/GMC", "/platform/login"]) {
    await visitor.goto(path);
    await looksRight(visitor);
    await expect(
      visitor.getByRole("link", { name: /register|sign up/i }),
    ).toHaveCount(0);
    await expect(
      visitor.getByRole("button", { name: /register|sign up/i }),
    ).toHaveCount(0);
  }
});

// --- Steps 6 to 9: GMC sets itself up --------------------------------------------

const ACTIVATION = /^Set up your .* account$/;
const PARENT = "ikenna.obi@home.example";

// A toast or status line confirming a save.
// Clicks a button that saves, and waits until it is no longer busy: that save
// has finished. (Waiting for a message is not enough when the same message is
// still on screen from the save before.)
async function press(where: Page | Locator, name: string) {
  const button = where.getByRole("button", { name, exact: true });
  await button.click();
  await expect(button).not.toHaveAttribute("aria-busy", "true");
}

async function saved(page: Page, words: string) {
  await expect(
    page.getByText(words).filter({ visible: true }).first(),
  ).toBeVisible();
}

async function tab(page: Page, name: string) {
  await page.getByRole("tab", { name, exact: true }).click();
}

test("step 6: the GMC principal activates and adds a vice principal", async ({
  browser,
}, info) => {
  const head = await as(GMC.principal.username, { browser }, info);
  await setPasswordFrom(
    head,
    linkIn(await emailTo(GMC.principal.email, ACTIVATION)),
  );
  await looksRight(head);
  await head.goto("/school/admins");
  await looksRight(head);
  await head.getByLabel("Full name").fill("Chukwudi Eze");
  await head.getByLabel("Username").fill("chukwudi.eze");
  await head.getByLabel("Email").fill("chukwudi.eze@gmc.example");
  await head
    .getByLabel("Login method")
    .selectOption({ label: "Activation email" });
  await head.getByRole("button", { name: "Add school admin" }).click();
  await expect(
    head.getByText("Chukwudi Eze").filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    head.getByText("1 of 2 school admin places left."),
  ).toBeVisible();
  await emailTo("chukwudi.eze@gmc.example", ACTIVATION);
});

test("step 7: GMC's assessment structures and pass mark", async ({
  browser,
}, info) => {
  const head = await as(GMC.principal.username, { browser }, info);
  // The school year and its first term come first: structures are per term.
  await head.goto("/school/setup?tab=sessions");
  await looksRight(head);
  await head.getByLabel("Session", { exact: true }).fill("2026/2027");
  await head.getByLabel("Starts", { exact: true }).fill("2026-09-08");
  await head.getByLabel("Ends", { exact: true }).fill("2027-07-23");
  await head.getByRole("button", { name: "Add session" }).click();
  await saved(head, "Session added.");
  await head.getByLabel("Starts", { exact: true }).first().fill("2026-09-08");
  await head.getByLabel("Ends", { exact: true }).first().fill("2026-12-11");
  await head.getByLabel("Next term begins").fill("2027-01-05");
  await head.getByRole("button", { name: "Add term" }).click();
  await saved(head, "Term added.");
  await head.getByRole("button", { name: "Make active" }).click();
  await saved(head, "Active term changed.");

  // Senior Secondary: CA1, CA2, CA3, Project and Exam, adding up to 100.
  await tab(head, "Assessment");
  await tab(head, "Senior Secondary");
  const wanted = [
    ["Continuous assessment 1", "CA1", "10"],
    ["Continuous assessment 2", "CA2", "10"],
    ["Continuous assessment 3", "CA3", "10"],
    ["Project", "Project", "10"],
    ["Examination", "Exam", "60"],
  ] as const;
  const panel = head.getByRole("tabpanel", { name: "Senior Secondary" });
  for (let i = 3; i < wanted.length; i += 1) {
    await panel.getByRole("button", { name: "Add component" }).click();
  }
  for (const [i, [name, label, max]] of wanted.entries()) {
    await panel.getByLabel("Name", { exact: true }).nth(i).fill(name);
    await panel.getByLabel("Short label").nth(i).fill(label);
    await panel.getByLabel("Max score").nth(i).fill(max);
  }
  await expect(panel.getByRole("status")).toHaveText("Total 100");
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await saved(head, "Assessment structure saved.");

  // Junior Secondary keeps CA1, CA2 and Exam.
  await tab(head, "Junior Secondary");
  const junior = head.getByRole("tabpanel", { name: "Junior Secondary" });
  await expect(junior.getByLabel("Short label")).toHaveCount(3);
  for (const [i, label] of ["CA1", "CA2", "Exam"].entries()) {
    await expect(junior.getByLabel("Short label").nth(i)).toHaveValue(label);
  }
  await expect(junior.getByRole("status")).toHaveText("Total 100");

  await tab(head, "Grading");
  // The default is already 40: clear it first, so the page sees a change
  // (typing the same value is no change, and Save stays off).
  await head.getByLabel("Pass mark").fill("");
  await head.getByLabel("Pass mark").fill("40");
  await head.getByRole("button", { name: "Save", exact: true }).first().click();
  await saved(head, "Pass mark saved.");
  await looksRight(head);
});

// JSS 1A by CSV (fictional pupils, the seed's own names). Chukwuemeka and
// Chiamaka Obi are the parent's two children.
const JSS1A = [
  ["Obi", "Chukwuemeka", "GMC/2026/014", "male"],
  ["Obi", "Chiamaka", "GMC/2026/015", "female"],
  ["Bello", "Amina", "GMC/2026/016", "female"],
  ["Adeyemi", "Tobi", "GMC/2026/017", "male"],
  ["Nwankwo", "Ifeoma", "GMC/2026/018", "female"],
  ["Ibrahim", "Musa", "GMC/2026/019", "male"],
] as const;

function jss1aCsv(): string {
  const header =
    "surname,first_name,other_names,admission_number,gender,date_of_birth,house";
  const rows = JSS1A.map(
    ([surname, first, number, gender]) =>
      `${surname},${first},,${number},${gender},,`,
  );
  return [header, ...rows].join("\n") + "\n";
}

async function addStaff(
  head: Page,
  kind: "teachers" | "reviewers",
  name: string,
  username: string,
) {
  await head.goto(`/school/${kind}/new`);
  await looksRight(head);
  await head.getByLabel("Full name").fill(name);
  await head.getByLabel("Username").fill(username);
  await head.getByLabel("Email").fill(`${username}@gmc.example`);
  await head
    .getByLabel("Login method")
    .selectOption({ label: "Activation email" });
  await head
    .getByRole("button", {
      name: kind === "teachers" ? "Add teacher" : "Add reviewer",
    })
    .click();
  await head.waitForURL(new RegExp(`/school/${kind}/[0-9a-f-]{36}`));
  await looksRight(head);
}

test("step 8: GMC registers its teacher, reviewer, pupils and a parent", async ({
  browser,
}, info) => {
  const head = await as(GMC.principal.username, { browser }, info);
  await head.goto("/school/setup?tab=departments");
  await head.getByLabel("Department", { exact: true }).fill("Sciences");
  await head.getByRole("button", { name: "Add department" }).click();
  await saved(head, "Department added.");

  await tab(head, "Subjects");
  for (const [subject, department] of [
    ["Mathematics", "Sciences"],
    ["English Language", "None"],
    ["Basic Science", "Sciences"],
  ] as const) {
    await head.getByLabel("Subject", { exact: true }).fill(subject);
    await head
      .getByLabel("Department", { exact: true })
      .selectOption({ label: department });
    await press(head, "Add subject");
    await expect(
      head.getByText(subject).filter({ visible: true }).first(),
    ).toBeVisible();
  }

  await tab(head, "Classes");
  await head
    .getByLabel("Level", { exact: true })
    .selectOption({ label: "Junior Secondary" });
  await head.getByLabel("Class name").fill("JSS 1");
  await head.getByRole("button", { name: "Add class" }).click();
  await head.getByRole("link", { name: "JSS 1", exact: true }).click();
  await looksRight(head);
  for (const arm of ["A", "B"]) {
    await head.getByLabel("Arm", { exact: true }).fill(arm);
    await press(head, "Add arm");
    await saved(head, "Arm added.");
  }
  await tab(head, "Subjects");
  for (const [arm, subjects] of [
    ["JSS 1A", ["Mathematics", "English Language", "Basic Science"]],
    ["JSS 1B", ["Mathematics"]],
  ] as const) {
    // The card is the heading's own parent (Card > h3, then the boxes).
    const card = head
      .getByRole("heading", { name: arm, exact: true })
      .locator("..");
    for (const subject of subjects) {
      await card.getByRole("checkbox", { name: subject }).check();
    }
    await press(card, "Save subjects");
    await saved(head, "Subjects saved.");
  }

  // The teacher: Mathematics in JSS 1A and 1B, form teacher of JSS 1A.
  await addStaff(head, "teachers", "Tunde Adebayo", "tunde.adebayo");
  for (const [arm, what] of [
    ["JSS 1A", "Mathematics"],
    ["JSS 1B", "Mathematics"],
    ["JSS 1A", "Form teacher (class teacher)"],
  ] as const) {
    await head
      .getByLabel("Class", { exact: true })
      .selectOption({ label: arm });
    await head
      .getByLabel("Subject", { exact: true })
      .selectOption({ label: what });
    await press(head, "Add assignment");
    await saved(head, "Assignment added.");
    await expect(
      head
        .getByText(
          what === "Mathematics"
            ? `Mathematics in ${arm}`
            : `Form teacher of ${arm}`,
        )
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
  }
  await expect(
    head.getByText("Form teacher of JSS 1A").filter({ visible: true }).first(),
  ).toBeVisible();

  // The reviewer (HOD) for Sciences.
  await addStaff(head, "reviewers", "Emeka Nwosu", "emeka.nwosu");
  await head
    .getByLabel("Department", { exact: true })
    .selectOption({ label: "Sciences" });
  await head.getByRole("button", { name: "Add scope" }).click();
  await expect(
    head.getByText("All of Sciences").filter({ visible: true }).first(),
  ).toBeVisible();

  // JSS 1A by CSV: check the file, then import.
  await head.goto("/school/students/import");
  await looksRight(head);
  await head
    .getByLabel("Class", { exact: true })
    .selectOption({ label: "JSS 1A" });
  await head.getByLabel("CSV file").setInputFiles({
    name: "jss1a.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(jss1aCsv()),
  });
  await head.getByRole("button", { name: "Check file" }).click();
  await expect(
    head.getByText(`${JSS1A.length} ready to import, 0 with problems.`),
  ).toBeVisible();
  await head
    .getByRole("button", { name: `Import ${JSS1A.length} students` })
    .click();
  await saved(head, `${JSS1A.length} students imported.`);

  // A parent with an email, linked to two children; he joins from the link.
  await head.goto("/school/parents/new");
  await looksRight(head);
  await head.getByLabel("Full name").fill("Ikenna Obi");
  await head.getByLabel("Phone").fill("08030004455");
  await head.getByLabel("Email").fill(PARENT);
  for (const [first, number] of [
    ["Chukwuemeka", "GMC/2026/014"],
    ["Chiamaka", "GMC/2026/015"],
  ]) {
    await head
      .getByLabel("Child", { exact: true })
      .selectOption({ label: `${first} Obi (${number})` });
    await head
      .getByLabel("Relationship", { exact: true })
      .selectOption("Father");
    await head.getByRole("button", { name: "Add child" }).click();
  }
  await head.getByRole("button", { name: "Add parent" }).click();
  await head.waitForURL(/\/school\/parents\/[0-9a-f-]{36}/);
  await looksRight(head);

  const parent = await as(PARENT, { browser }, info);
  await setPasswordFrom(
    parent,
    linkIn(await emailTo(PARENT, /would like to link your account$/)),
  );
  await looksRight(parent);
  for (const child of ["Chukwuemeka Obi", "Chiamaka Obi"]) {
    await expect(
      parent.getByText(child).filter({ visible: true }).first(),
    ).toBeVisible();
  }
});

test("step 9: the teacher activates; a student changes a temporary password", async ({
  browser,
}, info) => {
  // The teacher sets a password from the email, then logs in with the username.
  const activating = await as("tunde (activation)", { browser }, info);
  await setPasswordFrom(
    activating,
    linkIn(await emailTo("tunde.adebayo@gmc.example", ACTIVATION)),
  );
  const teacher = await as("tunde.adebayo", { browser }, info);
  await signIn(teacher, "GMC", "tunde.adebayo");
  await looksRight(teacher);
  // The reviewer activates too (used from step 13).
  const reviewer = await as("emeka.nwosu", { browser }, info);
  await setPasswordFrom(
    reviewer,
    linkIn(await emailTo("emeka.nwosu@gmc.example", ACTIVATION)),
  );

  // The principal gives Chukwuemeka a login: a temporary password on a slip.
  const head = await as(GMC.principal.username, { browser }, info);
  await head.goto("/school/students");
  await head.getByRole("link", { name: "Chukwuemeka Obi" }).first().click();
  await looksRight(head);
  await tab(head, "Login");
  await head.getByLabel("Username", { exact: true }).fill("chukwuemeka.obi");
  await head.getByRole("button", { name: "Give login" }).click();
  const slip = head.getByRole("region", { name: "Student login slip" });
  const temporary = (await slip.locator("dd.font-mono").innerText()).trim();
  expect(temporary.length).toBeGreaterThanOrEqual(10);
  await head.keyboard.press("Escape");

  // The student logs in on the Student tab with the admission number and must
  // choose a new password first.
  const student = await as("chukwuemeka", { browser }, info);
  await signIn(student, "GMC", "GMC/2026/014", {
    student: true,
    password: temporary,
  });
  await student.waitForURL(/\/change-password/);
  await looksRight(student);
  await student.getByLabel("Temporary password").fill(temporary);
  await student
    .getByLabel("New password", { exact: true })
    .fill(flowPassword());
  await student.getByLabel("Confirm new password").fill(flowPassword());
  await student.getByRole("button", { name: "Save password" }).click();
  await expect(student.getByText("Your password is changed.")).toBeVisible();
  await student.getByRole("button", { name: "Continue" }).click();
  await student.waitForURL((url) => !url.pathname.includes("change-password"));
  await looksRight(student);
});
