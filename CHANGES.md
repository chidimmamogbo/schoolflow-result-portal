# CHANGES.md

Every approved change to something already built: code, configuration, schema or a decision. The block is written and approved **before** the change is made (BUILD_PROMPT section 10). Newest at the bottom. Decisions themselves live in `DECISIONS.md`; the diary in `LOG.md`.

```
### CHANGE: <short title>
- Before: what existed and how it behaved
- Why it must change: the problem, bug, new requirement or risk
- When: why now (or the trigger that should make us change it later)
- What changes: files, functions, tables, migrations affected
- After: how it behaves once changed
- Proof: which tests cover it (new or updated) and the command to run them
```

---

## Recorded retroactively on 2026-10-12

These seven changes were made during Phase 4 (2026-10-11 to 2026-10-12). Chidimma approved each one in the session (step by step, option choices and the banner wording) and each passed tests and CI, but the block was not written and approved **before** the change, as the protocol requires. They are recorded here after the fact so the history is complete. From 2026-10-12 every change gets its block first.

### CHANGE: CI typecheck generates Next.js route types first (PR #4, before merge)
- Before: `bun run typecheck` ran `tsc --noEmit` only.
- Why it must change: CI failed with `Cannot find name 'LayoutProps'`; Next.js generates that type into `.next/types`, which a fresh CI machine does not have. It passed locally only because of a leftover `.next` folder.
- When: on the first CI run.
- What changes: `frontend/package.json` script `typecheck`.
- After: `next typegen && tsc --noEmit`, as the Next.js 16.4 CLI docs recommend; same result locally and in CI.
- Proof: `bun run typecheck` from a clean folder (no `.next`); CI job "Frontend".

### CHANGE: CI builds and smoke-tests the backend container (PR #5)
- Before: CI had four jobs; the `Dockerfile.vercel` image was not built in CI.
- Why it must change: D-117 requires a Docker build of `Dockerfile.vercel`; the image is what Vercel runs.
- When: when the Dockerfile was added for the staging deploy.
- What changes: `.github/workflows/ci.yml` new job "Backend image (Docker build and smoke test)".
- After: CI builds the image, checks `/api/v1/health` returns `{"status":"ok"}` and that the container is not running as root.
- Proof: CI job "Backend image".

### CHANGE: Required checks on main go from four to five (after PR #5)
- Before: branch protection on `main` required four checks.
- Why it must change: the new Backend image job must also block merges.
- When: right after the job first passed.
- What changes: GitHub branch protection, `required_status_checks` (all pinned to GitHub Actions, app 15368).
- After: five required checks, strict (branch up to date before merge).
- Proof: `gh api repos/chidimmamogbo/schoolflow-result-portal/branches/main/protection --jq '.required_status_checks'`.

### CHANGE: CI deploys the staging branch (PR #7)
- Before: CI only checked code; nothing deployed.
- Why it must change: BUILD_PROMPT Phase 4 step 6 and D-123 (deploy the skeleton to staging after CI).
- When: Phase 4, once the Vercel project and staging domain existed.
- What changes: `.github/workflows/ci.yml` new job "Deploy to staging" (pushes to `staging` only, GitHub environment `staging`).
- After: a push to `staging` runs all checks, then deploys, aliases `staging.schoolflow.meritiaa.com` and checks health.
- Proof: CI run on `staging`; `curl https://staging.schoolflow.meritiaa.com/api/v1/health`.

### CHANGE: Deploy job guards empty secrets and fixes the uv cache path (PR #8)
- Before: an empty `VERCEL_TOKEN` failed with a confusing CLI error; the uv cache path was doubled (`backend/backend/uv.lock`).
- Why it must change: the token secret was saved empty twice (Git Bash `< /dev/clipboard` gives Windows programs nothing); the cache warning hid a real misconfiguration.
- When: during the first staging runs.
- What changes: `.github/workflows/ci.yml`: new step "Check the deploy secrets are set"; `cache-dependency-glob: uv.lock`. (This PR also added `--scope` to the Vercel commands, which failed and was removed in PR #9.)
- After: an empty secret stops the job with a clear message; the uv cache works.
- Proof: CI run on `staging` ("Check the deploy secrets are set" passes); no cache warning in the Backend job.

### CHANGE: Staging alias assigned through Vercel's REST API (PR #9)
- Before: `vercel alias set` (and, briefly, `--scope`) in the deploy job.
- Why it must change: with the project-scoped token those commands fail with "User not found"; widening the token would let it reach the other projects on the account.
- When: first staging runs, 2026-10-11 (D-131).
- What changes: `.github/workflows/ci.yml`: `--scope` removed; alias step calls `POST https://api.vercel.com/v2/deployments/{url}/aliases?teamId=...` with curl.
- After: the narrow token deploys and aliases staging.
- Proof: CI run on `staging`, steps "Point the staging address at this deployment" and the health check.

### CHANGE: Staging banner and noindex (PR #12)
- Before: staging looked exactly like production and could be indexed by search engines.
- Why it must change: D-121 ("Staging" banner, noindex).
- When: Phase 4, once staging was live.
- What changes: new `frontend/src/components/staging-banner.tsx`; `frontend/src/app/layout.tsx` renders it; `frontend/src/app/globals.css` gains the two warning colour tokens; `vercel.json` gains an `X-Robots-Tag: noindex, nofollow` header for the staging host only; `ci.yml` checks both on live staging; Vercel env `APP_ENV` (Preview `staging`, Production `production`).
- After: staging shows "Staging site: test data only" (wording approved 2026-10-12) and is not indexed; production shows neither.
- Proof: `bun run test` (4 banner tests incl. never in production); CI step "Staging is marked as staging".

---

## 2026-10-12

### CHANGE: Report card template: gaps from the Nigerian report card research (approved by Chidimma, `ok`)
- Before: no Department for SSS students and no subject grouping on the report card; no Marks obtainable or highest and lowest average in class in the summary; default grade bands, affective and psychomotor traits and the trait key described but not written down; default nursery learning areas without Pre-science and Handwriting.
- Why it must change: the Ogun State and FCT UBEB formats and the vendor templates show these items; Phase 5 item 8 and AC12.1 need real formats to be reproducible (`docs/REPORT_CARD_RESEARCH.md`).
- When: before Phase 6 acceptance tests and the Phase 7 data model, so no migration is needed later.
- What changes: `docs/SPEC.md` and `design/docs/SPEC.md` (v0.5.1: F04, F05, F08 rules 5 and 6, F12 block settings, F26 rule 1, section 9 data model, section 12), `design/docs/DESIGN_BRIEF.md` 10.2, `design/NAVIGATION_AND_SETTINGS.md` (template editor switches), `DECISIONS.md` (D-135), `docs/UI_REVIEW.md` item 8.
- After: switches "Department", "Group subjects by category", "Marks obtainable", "Highest average in class", "Lowest average in class" (all off by default, so existing boards are unchanged); new schools get the written Nigerian defaults; the Ogun and FCT layouts can be reproduced with switches alone.
- Proof: AC12.1 (Phase 6) previews an Ogun-style JSS card and an FCT-style primary card with seeded fictional data; Phase 7 unit tests for summary maths and default seeds (`uv run pytest`, `bun run test`).

### CHANGE: Working pace in AGENT.md rule 1 (requested by Chidimma, 2026-10-12)
- Before: "One step at a time."
- Why it must change: Chidimma: "we are wasting lots of time so let's try to do two or three things at a time instead of our usual one" and "move to building code".
- When: from Phase 5 on; written into AGENT.md at the end of Session 4 so new sessions follow it.
- What changes: `AGENT.md` working rule 1; `MEMORY.md` fact "Pace".
- After: two or three related steps per turn; still stops for decisions, change protocol approvals, secrets and outward-facing actions.
- Proof: not code; reviewed in the session handover.

### CHANGE: Pass mark error label follows the spec (Chidimma, 2026-10-12)
- Before: approved label "Pass mark must be a whole number from 0 to 100." (NAVIGATION section 5).
- Why it must change: SPEC section 12 says 1 to 99.
- When: found while writing AT-07.5.
- What changes: `docs/UI_REVIEW.md` section 4; `docs/ACCEPTANCE_TESTS.md` AT-07.5.
- After: "Pass mark must be a whole number from 1 to 99."
- Proof: AT-07.5 (Phase 7 API test).

## Phase 7

### CHANGE: Backend gets database libraries, CI gets a Postgres 17 service, env names for migrations and tests (Chidimma `ok`, 2026-10-12)
- Before: `backend/pyproject.toml` depends only on `fastapi[standard]`; the CI "Backend" job runs pytest with no database; `backend/.env.example` lists `DATABASE_URL`, `DATABASE_URL_PLATFORM`, `DATABASE_URL_VERIFIER` and says migration credentials live only in GitHub secrets.
- Why it must change: Phase 7 step 1 needs fail-fast settings (D-020), SQLAlchemy 2 + psycopg 3 (D-017), Alembic (D-023) and tests on real Postgres in CI (D-030). Without a database in CI the first database test fails every pull request.
- When: now, the first database code.
- What changes: (1) `backend/pyproject.toml` and `uv.lock`: pydantic-settings>=2.15.0, sqlalchemy>=2.1.4, psycopg[binary]>=3.3.6, alembic>=1.20.0 (PyPI, checked 2026-10-12); (2) `.github/workflows/ci.yml` "Backend" job: a `postgres:17.11-trixie` service with a health check and throwaway CI-only env values; (3) `backend/.env.example`: `DATABASE_URL_MIGRATIONS` (owner role, Alembic only, local and CI/deploy, never on Vercel) and `TEST_DATABASE_URL`, comment reworded.
- After: `uv sync` installs the database stack; `uv run pytest` runs against real Postgres locally and in CI; still five required checks.
- Proof: `uv run pytest` (settings and database fixture tests, red then green); CI "Backend" job green on the PR.

### CHANGE: Row-level security and least-privilege roles are built with each migration, starting now (Chidimma `ok`, 2026-10-12)
- Before: BUILD_PROMPT 9.1 puts RLS, the app database role and immutability last (item 12). Migration 1's tables have no RLS; `db.py` has no tenant setting; tests run as the owner (a superuser), which skips RLS.
- Why it must change: if RLS waits until item 12, every module is written and tested as a role that skips RLS; switching it on at the end would break untested queries and hide missing policies.
- When: now, before the first accounts table exists.
- What changes: a new migration creates the roles `app_user`, `app_platform` and `app_verifier`, the `app_current_school_id()` helper, and RLS policies and grants on `schools`, `school_features`, `school_levels` and `platform_settings`; `db.py` gets a per-transaction hook that sets `app.school_id` from the session; `tests/db_support.py` gets a helper to run test queries as `app_user` or `app_platform`. Item 12 becomes the final audit, with a test that fails if any table with `school_id` lacks RLS (D-137).
- After: every new school table ships with its RLS policies and denied-case tests; a connection with no school sees nothing.
- Proof: `tests/test_tenant_isolation.py` (role attributes, own school only, no leak between pooled connections, school users cannot write platform data, RLS inventory); `uv run pytest`.

### CHANGE: Parent accounts can be linked to several schools with the parent's consent (amends D-044) (Chidimma `ok`, 2026-10-12, options 2A and 3A)
- Before: D-044 option A, one school per account. With D-033 (emails unique across the platform), a parent with children in two SchoolFlow schools needs a second account with another email, or none.
- Why it must change: Chidimma, 2026-10-12: one email and one login per parent, all their children visible across SchoolFlow schools, and every notice and email shows which school sent it.
- When: now, before the account tables (migration 2) and login (9.2b) are built.
- What changes: D-138 amends D-044 (parents only, consent, shared-account protections); D-033 stays. SPEC v0.5.2: sections 4, 8, 9, 12, 14, 16 and 19, F03 (rules 8 and 9, AC03.7 to AC03.10), F07, F14 (AC14.2), F17 (AC17.3), F18 (AC18.2); `design/docs/SPEC.md` copied. Acceptance tests AT-31.4 to AT-31.7 and AT-33.4, with Ikenna Obi also linked by BSA to Kosi Obi. Step 2 schema: memberships with a status, one per school per account; non-parents limited to one school; the per-transaction hook also sets `app.user_id`.
- After: one parent account shows every linked child, grouped by school. Each school sees and manages only its own link. Once an account is shared, only the parent manages its login details.
- Proof: step 2 database tests run as `app_user` (memberships, consent, shared-account protections, isolation); auth and provisioning API tests later; the new acceptance tests.

### CHANGE: Pupil name fields and the parent login method (Chidimma, 2026-10-13, D-139 and D-140)
- Before: the Add student design has one "Name" box; SPEC F03 rule 4 lets every create form offer an activation email or a temporary password, parents included.
- Why it must change: Nigerian records sort by surname and the verify page masks the first name and surname separately (D-139); under D-138 option 2A a slip for a parent with an email would reveal whether that email already uses SchoolFlow (D-140).
- When: now, before the `students` and `guardians` tables are built (BUILD_PROMPT 9.1 item 4).
- What changes: SPEC v0.5.3 (F03 rule 4, F05, section 9) and its design copy; DECISIONS D-139 and D-140; MEMORY lists the Add student form as an approved difference from the design; the `students` table gets `surname`, `first_name`, `other_names`.
- After: pupils have three name fields; a parent with an email is always added through the link request, and slips are only for parents without an email.
- Proof: `tests/test_pupils_and_parents.py` (name fields, link requests); provisioning API tests when F03 is built.

### CHANGE: The test database connection gives up after 10 seconds (Chidimma `ok`, 2026-10-13)
- Before: `tests/conftest.py` connected to the test database with no time limit; with Docker Desktop's engine stopped, `uv run pytest` hung for minutes.
- Why it must change: a stopped database should fail at once with the existing message ("Start it from the repo root with: docker compose up -d --wait").
- When: 2026-10-13, after the engine stopped overnight; done at the start of step 4b.
- What changes: `tests/conftest.py` only: the test connection gets `connect_timeout=10`.
- After: with the database unreachable, pytest stops after about 20 seconds (libpq tries twice) and prints how to start it.
- Proof: a run against an unreachable address printed the message after 22 seconds; the normal suite stays green.

### CHANGE: Staff who also teach, approving without a reviewer, and when a score change needs a reason (Chidimma, 2026-10-13, D-142 to D-144)
- Before: only accounts with the teacher role could hold teacher assignments or assistant places (migration 8); SPEC section 8 let a school admin approve only Reviewed sheets; F09 rule 4 asked for a reason for every change of a saved score.
- Why it must change: principals, vice principals and HODs often teach (AT-14.3 expects "a school admin who also teaches"); BSA has no reviewers yet demo step 32 has its head teacher approve submitted sheets; a reason for every draft edit is heavy for teachers entering marks over several days.
- When: now, before result sheets and scores are built (BUILD_PROMPT 9.1 item 6).
- What changes: a new migration lets `check_member_role()` accept a list of roles and makes the assignment and assistant login rules accept teacher, school admin and reviewer (constraint names `teacher_assignments_teacher_id_is_staff`, `class_assistants_assistant_id_is_staff`); `tests/test_staff_assignments.py` updated to match (denied cases now use a parent's login); SPEC v0.5.4 (section 5 note, F06 rule 1, F09 rule 4, section 8, section 19) and its design copy; DECISIONS D-142 to D-144.
- After: school admins and reviewers can be given subjects, form classes or assistant places and act as teachers on those sheets only; separation of duties still stops them reviewing or approving what they submitted; a sheet no reviewer covers can be approved straight from Submitted; reasons are required once a sheet has been submitted at least once.
- Proof: updated `tests/test_staff_assignments.py`; new tests for result sheets and scores (approval without review, separation of duties, reasons).

### CHANGE: Rating sheets join the sheet workflow (Chidimma `ok`, 2026-10-13, item 6a)
- Before: `result_sheets` had a `learning_area_id` column with no link and no rating checks (migration 11 planned it for 6a); `teacher_assignments` held subject rows and form teacher rows only (migration 8); the `teacher_subjects` view and the submit checks in `check_sheet_transition()` covered subjects only.
- Why it must change: F26 rules 3 and 4: one rating sheet per learning area per class or arm, "assigned like subjects (usually to the class teacher)", on the same workflow, review, approval and revisions as score sheets; submission needs every skill rated (AC26.2).
- When: now, with the skill rating tables (BUILD_PROMPT 9.1 item 6a).
- What changes (one new migration, nothing that has run is edited): `result_sheets.learning_area_id` gets its same-school link and a rating sheet's area must be assigned to the arm's class; `teacher_assignments` gets a third kind of row, a learning area in an arm (exactly one kind per row; one teacher per area per arm); the `teacher_subjects` view gains `learning_area_id`, and "Teaches all subjects" also covers the class's learning areas except an area given to a specialist; `check_sheet_transition()` checks the assigned teacher and that every pupil of the arm has a rating for every skill before a rating sheet is submitted. `tests/test_staff_assignments.py` follows the renamed row-kind rule.
- After: rating sheets follow exactly the same moves, comments, separation of duties and revisions as score sheets; skill ratings follow the score rules (locked once submitted, a reason after a return or reopen, an author on each).
- Proof: `tests/test_skill_ratings.py`; `tests/test_result_sheets.py` and `tests/test_staff_assignments.py` stay green.

### CHANGE: Each score or rating change brings its own reason (Chidimma `ok`, 2026-10-13, before item 6b)
- Before: once a sheet has been submitted, `check_score()` (migration 11) and `check_skill_rating()` (migration 12) refused a change with no reason (D-143), but accepted whatever reason was already on the row. A probe on 2026-10-13: after Musa's CA2 went from 12 to 14 with "Corrected transcription error", a second change to 15 with no reason of its own was accepted under the old reason, and the reason was then rewritten on its own ("Rewritten later") with the score unchanged.
- Why it must change: the audit trail would show a reason nobody gave for that change, or a reason edited after the fact; corrections are what head teachers and parents need to trust.
- When: now, before the results API (9.2) writes scores and before the audit trail (item 11) reads reasons.
- What changes: new migration 13 replaces `check_score()` and `check_skill_rating()`: a reason counts only if it comes with the change (repeating the stored reason counts as giving none), and a reason cannot change on its own (new rules `scores_reason_comes_with_a_change` and `skill_ratings_reason_comes_with_a_change`). First-draft changes still need no reason. Area comments are not affected.
- After: every change after a submission carries the reason given with it, and reasons cannot be edited later. Trade-off (the same as reviewer comments): the same words twice in a row for the same cell are refused, so the teacher rewords them.
- Proof: new tests in `tests/test_result_sheets.py` and `tests/test_skill_ratings.py` (a second change without its own reason, a reason edited on its own, first draft still free), red first: `cd backend && uv run pytest tests/test_result_sheets.py tests/test_skill_ratings.py -q`.

### CHANGE: A class keeps its level once results work has started (Chidimma `ok`, 2026-10-13, before item 6b)
- Before: a school could change a class's level; migration 6 only checks that the new level is switched on. The rules that match sheets and learning areas to a level run only when those rows are added. A probe on 2026-10-13 moved JSS 1 to Senior Secondary while it had 3 JSS score sheets.
- Why it must change: a moved class's sheets keep the old level's structure and grading, and its learning areas belong to another level, with nothing to flag it.
- When: now, while the result tables are new and before any screen offers a level change.
- What changes: migration 13 adds a trigger on `classes`, rule `classes_level_fixed_once_used`: the level can change only while no arm of the class has a result sheet and the class has no learning areas.
- After: JSS 1 cannot move once it has a sheet; Nursery 2 cannot move once it has a learning area; a class set up on the wrong level can still be fixed before results work starts.
- Proof: new tests in `tests/test_result_sheets.py` (a class with sheets keeps its level) and `tests/test_skill_ratings.py` (a class with learning areas keeps its level; a class nothing uses can still move), red first; same command as above.

### CHANGE: Rating traits get a same-school key (Chidimma `ok`, 2026-10-14, item 6b)
- Before: `rating_traits` (migration 9) had no `UNIQUE (id, school_id)`, so other tables could link to a trait only by its id.
- Why it must change: a pupil's trait ratings must point at a trait of the same school; the project's pattern is the two-column link `(trait_id, school_id)`, which needs that unique pair.
- When: now, with the trait ratings table (BUILD_PROMPT 9.1 item 6b).
- What changes: migration 14 adds `UNIQUE (id, school_id)` to `rating_traits` (and the same line in `grading/models.py`); nothing else.
- After: no change in behaviour (ids were already unique); trait ratings can only point at their own school's traits.
- Proof: `tests/test_class_sections.py` (a rating that points at another school's trait is refused); `tests/test_grading_and_assessment.py` stays green.

### CHANGE: The school logo links to the files table (Chidimma `ok`, 2026-10-14, item 8)
- Before: `schools.logo_file_id` (migration 1) had no link; its comment said the files table and its link would arrive with file storage.
- Why it must change: a logo must point at a real file of the same school, never another school's file.
- When: now, as the `files` table arrives (BUILD_PROMPT 9.1 item 8, D-057).
- What changes: migration 16 adds a foreign key from `(logo_file_id, id)` to `files(id, school_id)` (and the same line in `schools/models.py`); nothing else.
- After: a school's logo can only be one of that school's own files, and a file in use as a logo cannot be deleted.
- Proof: `tests/test_corrections.py` (a school pointing its logo at another school's file is refused); `tests/test_schools_schema.py` stays green.

### CHANGE: A public route serves the school's logo for the login page (Chidimma `ok`, 2026-10-22, 9.2e part 2b)
- Before: `GET /auth/schools/{code}/public` returned code, name and colour with `logo_url` always empty (D-159), and logos were served only to signed-in members through `GET /files/{id}` (D-163). `PUBLIC_ROUTES` (D-160) listed seven routes.
- Why it must change: F02 rule 2 and AT-09.6: the school's own login link (`/login/GMC`) shows the school's name and logo before anyone signs in; D-056 already planned "School logos only through the public school endpoint".
- When: now, with the first uploads merged (PR #37).
- What changes: migration 23 adds `auth_school_logo(code)` (owner-run, callable only by `app_user`), which returns the storage key, type and hash of an active school's logo and nothing else; a new public route `GET /auth/schools/{code}/logo` (rate limited per IP like the school page) serves it with `Cache-Control: public, max-age=3600` and an ETag; `school_public` fills `logo_url` when a logo exists; `PUBLIC_ROUTES` and its test gain this eighth route. Signatures, stamps and attachments stay private.
- After: the login page can show the logo of an active school to anyone who knows its code (the code is printed on login slips, and the name is already public on that page); a suspended or unknown school, or a school without a logo, answers 404.
- Proof: new tests in `tests/test_auth.py` (logo served, 304 with the ETag, no logo, suspended, unknown, a signature is never served here) and the updated public-route test in `tests/test_authz.py`.

### CHANGE: Upgrade Next.js to 16.4.2 for three security advisories (Chidimma `ok`, 2026-10-23)
- Before: `frontend/package.json` pinned `next` and `eslint-config-next` at 16.4.0.
- Why it must change: advisories published 2026-10-22 affect Next.js 16.0.0 to 16.4.0: GHSA-2464-fhr4-w9xw and GHSA-673q-mjm6-r5xr (critical, unauthenticated remote code execution) and GHSA-p3m5-59mp-jv5r (high, denial of service with Server Actions). CI's `bun audit` failed on PR #44 and would fail every PR.
- When: now, before merging anything else.
- What changes: `next` and `eslint-config-next` move to 16.4.2 (16.4.1 is the first patched release; 16.4.2 was the latest patch, released 2026-10-15); `bun.lock` updated; nothing else.
- After: `bun audit` finds no vulnerabilities (one documented ignore, D-130); the frontend skeleton behaves the same.
- Proof: `bun run format:check`, `lint`, `typecheck`, `test` (6 passed), `build` and `audit` locally, then the five required checks in CI.

### CHANGE: Refresh zod and undici for two high advisories (Chidimma `ok`, 2026-10-24)
- Before: `frontend/bun.lock` held zod 4.6.5 (through `eslint-config-next` > `eslint-plugin-react-hooks`) and undici 8.11.2 (through `jsdom`), both development tools only.
- Why it must change: GHSA-mrhx-c7xc-m3w5 (zod, high: memory exhaustion on oversized constrained collections, fixed in 4.6.6) and GHSA-xjj6-f33q-929c (undici, high: denial of service through too many content encodings, fixed in 8.12.2, published 2026-10-23). CI's `bun audit` failed on PR #46.
- When: now, before merging PR #46.
- What changes: `bun audit fix` moved zod to 4.6.6 and undici to 8.12.2 inside the ranges already allowed; only `bun.lock` changes.
- After: `bun audit` finds no vulnerabilities (with the documented D-130 ignore); nothing shipped to users changes.
- Proof: `bun run format:check`, `lint`, `typecheck`, `test` (6 passed), `build` and `audit` locally, then the five required checks in CI.

### CHANGE: Report template defaults follow the approved labels file (Chidimma `ok`, 2026-10-24)
- Before: PR #44 (D-170) chose some defaults that differ from `design/NAVIGATION_AND_SETTINGS.md` section 3: Attendance shown, class average per subject off, scores below the pass mark highlighted, number of subjects in the summary, and on the Skills report card the pupil's photo on and ratings as words and codes. The head's title was editable only in the level settings.
- Why it must change: the labels file is the source of exact labels and defaults (AGENT.md design rules).
- When: now, before any screen or PDF uses the defaults.
- What changes: in `reports/templates.py`, Score report card: Attendance hidden, class average on, highlight off, number of subjects off; Skills report card: photo off, ratings as words. Templates show the level's head's title, and saving a template may change it (written to `school_levels.head_title`, audited as `school_levels.update`). Templates already saved keep their settings.
- After: a school that never saved a template publishes without times present unless it shows the Attendance block.
- Proof: `tests/test_template_defaults.py` (red on the old code, green now); the publication tests stay green.

### CHANGE: Score sheet CSV exports show formula-like cells as text (Chidimma `ok`, 2026-10-24)
- Before: `results/sheets.csv_text` (score sheet export, template and import error files) wrote cells as they were; a surname such as `=cmd|calc` would run as a formula when a teacher opened the file in a spreadsheet.
- Why it must change: names and comments come from school data, and the attention export already guards against this (D-171).
- When: now.
- What changes: `csv_text` puts an apostrophe before any cell that starts with `=`, `+`, `-`, `@`, a tab or a return; the attention export uses the same function.
- After: every CSV the API writes is safe to open in a spreadsheet; ordinary cells are unchanged.
- Proof: `tests/test_template_defaults.py::test_score_sheet_exports_show_formulas_as_text` and the attention CSV tests.

### CHANGE: No automatic Vercel builds for branch pushes, and old images cleared (Chidimma `ok`, 2026-10-24)
- Before: `vercel.json` turned off Git deployments only for `main` and `staging`, so every push to any other branch built a preview, each with a backend container image. Vercel Hobby keeps 50 images per project; on 2026-10-24 all 50 were used (3.8 GB), so preview builds failed at the image push and the next staging deploy would too.
- Why it must change: free tier only (D-00A); CI already builds and smoke-tests the backend image on every PR, and staging deploys through the CI job with the Vercel CLI (D-131), which this setting does not affect.
- When: now.
- What changes: `"git": {"deploymentEnabled": false}` in `vercel.json` (Vercel docs, git configuration, checked 2026-10-24); once this is merged, old images are deleted with `vercel vcr image rm backend <imageId>`, keeping staging's image (`154f10e13ec3`) and the newest five.
- After: pull requests no longer get a Vercel preview link or the non-required "Vercel" check; to turn previews back on in Phase 8, list the branches again or remove the setting.
- Proof: the next PR shows no Vercel build; `vercel vcr image ls backend` shows the images that are left; the staging page still loads.

### CHANGE: WeasyPrint PDFs in the backend container and CI (Chidimma `ok`, 2026-10-24)
- Before: report cards existed only as HTML (D-172); `Dockerfile.vercel` and the CI Backend job had no Pango, so WeasyPrint could not run.
- Why it must change: F12 and F14 need PDF downloads; D-060 chose WeasyPrint in the container and D-064 bundled fonts with no network fetches.
- When: now, after the card HTML (PR #50).
- What changes: WeasyPrint 70.0 (and pypdf 6.21.2, pypdfium2 5.14.0 for tests) in `pyproject.toml`; `Dockerfile.vercel` installs `libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-dejavu-core fontconfig` (WeasyPrint's Debian guide, checked 2026-10-24), builds the font cache with `fc-cache -f` and sets `XDG_CACHE_HOME=/tmp` (the app user has no home folder, and Fontconfig otherwise warns on every render) and copies Inter, Merriweather and Nunito (SIL Open Font License) downloaded by `backend/docker/fetch_fonts.py` from Google Fonts at commit `e7db6ca`, each checked by SHA-256 (fonts are not kept in git); CI's Backend job installs the same three Pango libraries. New routes `/me/reports/{id}/report.pdf` and `/school/reports/{id}/report.pdf`; WeasyPrint is loaded on first use, so the app still starts without Pango (downloads then answer 503).
- Size: measured locally on 2026-10-24, the image is 506 MB; PDF support accounts for about 68 MB (Python libraries 44 MB, system packages 18 MB, fonts 6 MB). The container renders all three fonts and `/api/v1/health` answers.
- After: PDFs are made again from the card HTML on each download (D-058), the same report giving the same bytes (D-067); the PDF tests skip on Windows and must run in CI (`test_ci_can_make_pdfs`).
- Proof: `tests/test_pdf.py` in CI; the Docker build and smoke test in CI.

### CHANGE: Published snapshots keep the term dates (Chidimma `ok`, 2026-10-24)
- Before: the snapshot's `term` held the number, name, session and next term date only, but the report card design prints "Term dates 8 Sep to 11 Dec 2026".
- Why it must change: the card is built from the snapshot alone (D-172).
- When: now, before real reports exist.
- What changes: `reports/publication.py` adds `starts_on` and `ends_on` to `term` in new snapshots; the card shows the line when both are there.
- After: reports published earlier keep their snapshots (no line); republishing a class published before this change gives every pupil a new revision, because their snapshots now differ.
- Proof: `tests/test_report_cards.py::test_published_snapshots_keep_the_term_dates`.

### CHANGE: Verification names the newer revision (Chidimma `ok`, 2026-10-24)
- Before: `verify_report()` (migration 15) said only whether a newer revision exists.
- Why it must change: the VerifyAfter design says "A newer version exists (revision 2, 10 Dec 2026)".
- When: now, with the verify page's API.
- What changes: migration 25 drops and recreates `verify_report()` with two more columns, `newer_revision` and `newer_published_at` (the newest revision's number and date), same owner-run settings and single grant to `app_verifier`; `/verify/{code}` returns them. It still never returns another revision's code, the full name or any score.
- After: the SUPERSEDED page can name the newer revision and its date.
- Proof: `tests/test_verify_and_portal.py::test_superseded_and_revoked_reports`; `tests/test_migrations.py` (upgrade and downgrade).

### CHANGE: Domain folders inside one app/ package, step 1 of the move (Chidimma `ok`, 2026-10-25)
- Before: `backend/src/schoolflow_api/` with models grouped by table and routes grouped by user, and `backend/tests/` flat.
- Why it must change: one folder per domain, as in Chidimma's Paywork EscrowPro, is easier to find things in and to grow (D-173).
- When: now, before corrections and the notice board.
- What changes: every file moves with `git mv` to the approved map (`app/core`, `app/db`, `app/platform`, `app/src/<domain>`, `app/tests/{core,database,domains}`); five small merges (`core/dependencies.py` takes the authorization chain, `core/models.py` the role and permission tables, `core/security.py` the password, token and temporary password helpers, `grading/models.py` and `grading/defaults.py` the rating ones) and one split (`db/base.py` out of `db/session.py`); imports rewritten; `pyproject.toml` (build module `app`, test, Pyright and Ruff paths), `Dockerfile.vercel` (`COPY app`, `uvicorn app.main:app`), `.dockerignore`, `migrations/env.py` and three migrations' import lines, two test path helpers, the local storage path, `AGENT.md`.
- After: same URLs, responses, database and migrations; the large route files are split in the next PRs.
- Proof: the full backend suite, Ruff, format and strict Pyright, and the Docker build and smoke test in CI.

### CHANGE: A public route for new parents to join from a link (Chidimma `ok`, 2026-10-29)
- Before: a link request to an email with no SchoolFlow account carried a `/join` link (D-176), but no route could use it.
- Why it must change: SPEC F03 rule 8 covers both a new and an existing parent; a new parent needs a way to set a password.
- When: now, with the sender's trigger.
- What changes: `POST /api/v1/auth/join` joins `PUBLIC_ROUTES` (and the pinned list in `tests/core/test_authz.py`); migration 27 adds `join_parent_link()`, owner-run and granted to `app_user` alone; the route checks the password, creates the parent account from the request, links it to the school and the guardian record, accepts the request and logs the parent in (D-177). Same IP limit and Origin check as activation.
- After: a wrong, used, expired, cancelled or declined link, a paused school or a guardian who already has a login gets the usual "link expired" answer; an email that has gained an account is told to log in and accept.
- Proof: `app/tests/domains/test_join.py`; `tests/core/test_authz.py`; the deliberate breaks listed in LOG.md.

### CHANGE: Emails go out right after the request, plus a daily cron route (Chidimma chose option A, 2026-10-29)
- Before: queued emails left only when someone ran `uv run python -m app.platform.email.worker` by hand.
- Why it must change: activation, reset and link emails must arrive within seconds (D-019, D-079), on Vercel Hobby, which allows one cron run a day.
- When: now.
- What changes: `DbSession` (in `core/dependencies.py`) wraps `get_db` and, when the route queued an email, starts one background sender run after the response (`app/platform/email/trigger.py`); `queue_email()` marks the session, and so do the password reset, password changed and forgot password routes; `platform_db` forwards its mark; the platform module uses the shared `queue_email()` instead of its own copy. `send_due` takes an advisory lock per batch. New public route `GET /api/v1/cron/emails` (in `PUBLIC_ROUTES` and the pinned test) checks `Authorization: Bearer <CRON_SECRET>`; new optional setting `CRON_SECRET` (at least 16 characters, in `.env.example`); `vercel.json` gains `"crons": [{"path": "/api/v1/cron/emails", "schedule": "0 6 * * *"}]`. The worker command now uses the same run.
- After: emails leave seconds after the request that queued them; the cron (production only) sends what is left once a day. Staging needs `DATABASE_URL_SENDER` and `RESEND_API_KEY`; production also needs `CRON_SECRET`.
- Proof: `app/tests/domains/test_email_trigger.py`; `tests/core/test_authz.py`; the email sender tests.

### CHANGE: A manual payment may be started by the super admin (Chidimma `ok`, 2026-11-02)
- Before: `check_payment()` (migration 18) let only a school admin start a payment, and `app_platform` could not insert payments, so F19 rule 12's manual payment could not be recorded.
- Why it must change: the super admin records manual payments (SPEC F19 rule 12, D-096).
- When: now, with billing.
- What changes: migration 28 replaces `check_payment()` to accept a super admin as well and grants `app_platform` the same insert columns a school admin has. The amount is still copied from the invoice and the invoice must still be unpaid.
- After: `POST /platform/invoices/{id}/manual-payment` works; schools are not affected.
- Proof: `test_billing_api.py::test_a_manual_payment_pays_the_invoice_with_a_receipt_and_a_note`; `tests/database/test_billing.py`.

### CHANGE: A daily payment run, a second cron and a public route (Chidimma `ok`, 2026-11-02)
- Before: `vercel.json` had one cron (emails); `PUBLIC_ROUTES` did not list the payment routes.
- Why it must change: D-094 says the daily cron reprocesses pending events, and D-092 says it refreshes statuses.
- When: now, with billing.
- What changes: `POST /webhooks/payments` (planned in BUILD_PROMPT 9.2s) and `GET /cron/payments` (same `CRON_SECRET` check as the email run) join `PUBLIC_ROUTES` and the pinned test; `vercel.json` gains `/api/v1/cron/payments` at 05:00 UTC. `/cron/*`'s 503 message no longer says "email".
- After: leftover events and overdue statuses are handled once a day, production only.
- Proof: `test_billing_api.py` (the daily run section); `tests/core/test_authz.py`.

### CHANGE: Settings errors never repeat the refused value (Chidimma `ok`, 2026-11-02)
- Before: when a setting was refused, Pydantic's error text included its value, so a mistaken live key or a database address with its password could reach the logs at start-up.
- Why it must change: secrets stay out of logs (non-negotiable). The billing test for live keys found it.
- When: now.
- What changes: `hide_input_in_errors=True` on the settings in `core/config.py`.
- After: the error names the setting and the rule, never the value.
- Proof: `test_billing_api.py::test_only_test_keys_are_accepted`; `tests/core/test_settings.py`.

### CHANGE: pypdf 6.21.2 to 6.21.4 (Chidimma `ok`, 2026-11-02)
- Before: `uv.lock` held pypdf 6.21.2, a dev dependency used only by `app/tests/domains/test_pdf.py`; the running app does not use it.
- Why it must change: seven advisories were published against 6.21.2 (GHSA-x3rh-gjgm-fmqc, GHSA-62m5-6wh8-28x7, GHSA-42gh-23hr-vphw, GHSA-4vqv-7265-gm2w, GHSA-5849-834g-hvw5, GHSA-cggf-277g-3q54, GHSA-mfr5-77xh-9j7h), and they fail CI's audit step on every PR.
- When: now.
- What changes: `uv.lock` only, with `uv lock --upgrade-package pypdf`.
- After: `uv audit` finds no known vulnerabilities.
- Proof: the audit step in CI; the PDF tests, which run in CI.

### CHANGE: The verify test no longer searches the time (Chidimma `ok`, 2026-11-02)
- Before: `test_anyone_can_verify_a_published_report` checked that the score "78" was not anywhere in the response, including `published_at`, whose fractions of a second can contain "78" (about 1 run in 20).
- Why it must change: it fails at random when nothing is wrong, which teaches everyone to ignore a test about score privacy.
- When: now.
- What changes: the search covers every field except `published_at`. The time holds only a time; the same test still compares all the other fields exactly.
- After: the score check still fails if a score appears in any other field.
- Proof: the test file, run repeatedly.

### CHANGE A: Run the frontend against the local API (Chidimma `ok`, 2026-11-12)
- Before: `frontend/next.config.ts` set only the CSS loader, so locally every `/api` call answered 404 (only Vercel routes `/api` to the backend).
- Why it must change: nobody could click through the pages on a laptop.
- When: now.
- What changes: `next.config.ts` adds `rewrites` from `/api/:path*` to `http://127.0.0.1:8000/api/:path*` in development only (`API_DEV_URL` overrides the address); production and staging keep `vercel.json`. `package.json` adds `dev:https` (`next dev --experimental-https`, a locally trusted certificate from mkcert; Next.js CLI reference, checked 2026-11-12) in case a browser refuses `__Host-` cookies on `http://localhost`.
- After: backend on port 8000 and `bun run dev` let you log in at `http://localhost:3000` with the demo accounts.
- Proof: `src/app/__tests__/local-and-gaps.test.tsx` (only development rewrites).

### CHANGE B: Four small school reads (Chidimma `ok`, 2026-11-12)
- Before: nothing returned an arm's subjects, a pupil's subjects, a student's account id or the school's email status.
- Why it must change: the class page saved a fresh subject list without showing the current one, the student page could not reset a student's login, and `/school/emails` had nothing to show.
- When: now.
- What changes: `GET /school/arms/{arm_id}/subjects` and `GET /school/students/{student_id}/subjects` (school admins; another school's id answers 404); `PupilRow.user_id` (None without a login); `GET /school/emails` in `app/src/emails/router.py` (school admins; type, address, status, tries and times only, never content or error text; row-level security keeps it to the school). No migration. The class page, student page and Emails page use them.
- After: the class page starts from each arm's subjects, a student's login can get a temporary password from their page (students still never reset their own), and Emails lists real statuses.
- Proof: `app/tests/domains/test_school_reads.py` (with refusals for another school, a teacher and a parent), deliberate breaks on the refusals, and the frontend test above.

### CHANGE C: Each school's own login page and the platform login (Chidimma `ok`, 2026-11-17)
- Before: one `/login` for everyone; `/login/{code}` only filled in the code and showed the logo, and accepted any account.
- Why it must change: every school should have its own branded login that only its own people can use, and the super admin a separate page.
- When: now, before Phase 9.
- What changes: SPEC v0.5.6 (F02 rules 1, 2, 11 to 14; AC02.9 to AC02.11; AC24.4); D-182; migration 29; the login now needs the school code and a tab, and refuses the wrong page with the generic error (counted as a failure); `POST /auth/platform/login`; page details with layout, picture, message and photo, also for suspended schools and old codes within 30 days; `/school/login-page` (with the photo upload) and `/platform/schools/{id}/login-page`; Create school takes the same choices; emails and slips link to the school's page; the new pages and settings in the frontend; the demo seed signs in on each person's own page; labels approved by Chidimma.
- After: `/login/GMC` logs in only Greenfield's people, in Greenfield's look; the super admin uses only `/platform/login`.
- Proof: `test_school_login_pages.py` and `test_login_page_settings.py` (each wrong page refused, suspended, unknown and old codes, settings refusals), deliberate breaks, the frontend tests, and the prototype's screens at three sizes in both themes.

### CHANGE: Refresh dnspython and opentelemetry for new advisories (Chidimma `ok`, 2026-11-17)
- Before: `backend/uv.lock` had dnspython 2.9.0 (GHSA-vvf4-9x63-8xvv) and opentelemetry-api 1.45.1 (GHSA-mf5v-w3w3-f6cg); the Python audit failed on every PR.
- What changes: lock file only, `uv lock --upgrade-package dnspython --upgrade-package opentelemetry-api`: dnspython 2.9.2, opentelemetry-api, -sdk 1.45.2 and -semantic-conventions 0.66b2 (released together).
- Proof: `uv audit` finds no known vulnerabilities; CI.
- Not done: picomatch (GHSA-fc5q-39xc-vjpf) has no fixed release yet (4.0.7 is the newest), so a refresh cannot help; decision asked of Chidimma.

### CHANGE: Swap the frontend audit ignore (Chidimma `1A, 2A`, 2026-11-18)
- Before: `bun run audit` ignored GHSA-vfj7-8cjw-p6xm (`braces`), now withdrawn by GitHub; a new high advisory, GHSA-fc5q-39xc-vjpf (`picomatch` <= 4.0.7, dev tools only), has no patched release, so every PR failed.
- What changes: `frontend/package.json` `audit` script ignores GHSA-fc5q-39xc-vjpf instead; D-130 updated with the reason and "remove once patched".
- Proof: `bun run audit` passes; CI.
- Next (Chidimma `3A`): Next.js 16.4.2 to 16.4.5 for two moderate advisories, as its own CHANGE after this PR.

### CHANGE: Next.js 16.4.2 to 16.4.5 (Chidimma `3A`, 2026-11-18)
- Before: Next.js 16.4.2 had two moderate advisories, GHSA-mfr8-8qww-v76h and GHSA-vc7v-qv4w-wrv8 (both about `'use cache'` functions leaking data across root params; the app does not use `'use cache'` or `unstable_cache`).
- What changes: `frontend/package.json` and `bun.lock`, `next` 16.4.5 exactly (patch release). `eslint-config-next` stays 16.4.2 (lint settings only, no advisory).
- Proof: `bun audit` shows no Next.js advisory; types, lint, format, the 83 tests and the production build pass; CI.

### CHANGE D: Two-factor login for the super admin (Chidimma `ok, 1A 2A 3A 4A 5A`, labels approved, 2026-11-20)
- Before: `/platform/login` asked for a password only; D-043 planned two-factor "after the core".
- Why: the super admin reaches every school's settings and billing; a stolen password alone should not be enough. The Phase 10 gate expects it.
- What changes: SPEC v0.5.7 (F02 rule 11a, AC02.12, AC02.13); D-183; migration 30; `pyotp` 2.10.0 and `cryptography` 50.0.2 (pinned); `TOTP_ENCRYPTION_KEY`; `/auth/two-factor/*`; the platform login waits for the code; the set-up, code, recovery and profile screens; `reset-super-admin` and the demo seed; read rights on `users` become a column list.
- Proof: `test_two_factor.py` (17), seed command tests, deliberate breaks, frontend `two-factor.test.tsx` (6).

### CHANGE: Playwright end-to-end tests in CI, not yet required (Chidimma `1A, 2A, 3A`, 2026-11-20)
- Before: five CI checks; no browser tests (Phase 8 left breakpoints and themes to Phase 9).
- What changes: a sixth job, **End-to-end (Playwright)**, on every push and PR, **not** a required check until it has run reliably for a few PRs, and not needed by the staging deploy. Its own throwaway Postgres; the app's roles get CI-only logins; a random `TOTP_ENCRYPTION_KEY` per run. `next.config.ts` reads an optional `NEXT_DIST_DIR` so the tests' `next dev` runs beside yours (`.next-e2e`, git-ignored). New `backend/app/cli/e2e.py` (rebuild and seed `schoolflow_e2e`, never your demo database; `E2E_REUSE=1` locally keeps a seeded one). `@playwright/test` 1.65.0 and `@axe-core/playwright` 4.14.0, pinned.
- Proof: the e2e run itself; it found CHANGE E.

### CHANGE E: One authenticator secret, even when set-up runs twice (Chidimma `ok`, 2026-11-30)
- Before: `auth_totp_start()` (migration 30) replaced an unconfirmed secret, so two set-up requests close together (React runs effects twice in development; a double click or slow network can do it in production) left the page and the database with different secrets, and the first code never matched. Found by the Phase 9 sign-in test.
- What changes: migration 31 (`auth_totp_start()` stores a secret only when none is stored; the service reads the secret that won); the set-up screen sends one request even when its effect runs twice.
- Proof: `test_two_set_ups_at_once_keep_one_secret`, the strict-mode test in `two-factor.test.tsx`, a deliberate break of each, and the e2e sign-in.

### CHANGE F: The profile menu answers to the name it shows (Chidimma `ok`, 2026-11-30)
- Before: the profile menu button showed the person's name and role on tablet and desktop, but its accessible name was only "Profile menu" (`aria-label`), so voice control users saying "click Ngozi Okeke" reached nothing. Axe rated it serious (WCAG 2.5.3, Label in Name) on every signed-in page of the Phase 9 sweep.
- What changes: `app-shell.tsx` drops the `aria-label` and adds "Profile menu" as screen-reader-only text after the visible name. No visual change, no new labels.
- Proof: a shell test (red before, green after) that the button's name holds the visible name and "Profile menu", and the desktop-light sweep.

### CHANGE G: End-to-end tests run a production build (Chidimma chose "Production build", 2026-11-30)
- Before: Playwright ran `next dev` (Turbopack). On this laptop it crashed with an internal Turbopack error in three long runs, once from a clean cache, and pages compiled slowly on first visit. `next.config.ts` turned the `/api` proxy on only in development.
- What changes: Playwright runs `bun run build && bun run start --port 3100` into `.next-e2e`. `devRewrites()` also sends `/api` to `E2E_API_URL` when that variable is set at build time (only the e2e set-up sets it; never on Vercel, where `vercel.json` routes `/api`). Without it, a production build still has no proxy.
- Also (new on this branch, no CHANGE needed): the e2e API keeps idle connections for 75 seconds (`--timeout-keep-alive 75`). The guess behind it (uvicorn's 5-second keep-alive racing the proxy) turned out wrong: the "socket hang up" errors were the proxy's 30-second limit (CHANGE H). It is harmless and stays.
- Proof: `local-and-gaps.test.tsx` (red before, green after; the production build with no variable still gets no proxy) and the desktop-light sweep.

### CHANGE H: The end-to-end build waits longer for the API (Chidimma chose "Longer wait, e2e only", 2026-12-01)
- Before: the Next.js `/api` proxy gives up after 30 seconds (Next.js 16.4.5, `proxy-request.js`). During the sweep this laptop runs the browser, Next.js, the API and Docker at once and every request is 20 to 40 times slower (`/auth/me` 8.8 s instead of 0.2 s), so My class (31 s under load) and a few others failed with "socket hang up".
- Measured first: My class takes 0.4 to 1.7 seconds on a quiet laptop, the database logged no statement over 1 second, and its query count does not grow with the class (27 and 24 queries for 2 or 8 pupils; `test_form_class_queries.py` keeps it that way). Nothing to fix in the route.
- What changes: `next.config.ts` sets `experimental.proxyTimeout` to 2 minutes only when `E2E_API_URL` is set (the e2e build); everywhere else it stays undefined, so Next.js keeps its default.
- Proof: `local-and-gaps.test.tsx` (red before, green after, including the default kept without the variable) and the desktop-light sweep.

### CHANGE: Refresh cross-spawn for a critical advisory (Chidimma chose "Update now", 2026-12-01)
- Before: `frontend/bun.lock` held cross-spawn 7.0.6, through ESLint only (a development tool, never shipped).
- Why it must change: GHSA-ghv9-86vm-4v8m (critical: command injection on Windows when spawning batch files, fixed in 7.1.0, published 2026-12-01). CI's `bun audit` failed on PR #73. ESLint runs on this Windows machine, where the bug applies.
- Exception to the two-week rule: 7.1.0 came out on 2026-11-28; a critical security fix goes in now, as with Next.js before.
- What changes: `bun audit fix` moved cross-spawn to 7.1.0 inside the range ESLint allows; only one line of `bun.lock` changes.
- Proof: `bun run audit` finds no vulnerabilities (with the documented D-130 ignore); `bun run lint` runs; the required checks in CI.

### CHANGE I: Dark-mode contrast and keyboard reach for scrolling tables (Chidimma: "ok", 2026-12-02)
- Before: CI's e2e job (PR #73) found 19 dark-mode contrast failures. The platform logo square ("SF") set white letters on dark mode's primary blue (3.08:1), and the danger fill (destructive buttons, the unread count) set white on dark mode's red (2.77:1); both need 4.5:1. axe also found that a table wider than its box could not be scrolled with a keyboard (scrollable-region-focusable).
- What changes:
  1. Without a school colour, the logo square is `bg-primary text-on-primary` (deep navy on blue in dark, 6.06:1), as the design README asks of a primary fill.
  2. A new design token `--on-danger` (white in light, 5.74:1; `#0b1220` in dark, 6.77:1), added to `design/design-system/tokens.css` and `tokens.json` (whose danger note already said "bg label in dark") and to the app; the danger button and the unread count use it. Light mode looks the same.
  3. The scroll box of `DataTable` and of the score grid is a region named by the table's caption, with `tabIndex={0}`; the global 2px focus ring shows when it is focused. No new label; nothing changes until someone tabs to it.
- Not a CHANGE: the 4 phone and tablet failures were the sweep pressing "Open menu" for "Open"; the sweep now matches the exact name and names each failing element with axe's reason.
- Still open: a school's own colour keeps white letters (shell logo, login page). A light school colour would fail; the demo colours pass. To look at in Phase 10 or when a school saves its colour.
- Proof: four new tests, red before and green after (`ui.test.tsx`: the region, the danger label; `shell.test.tsx`: logo and count; `results.test.tsx`: the score grid region), then the dark, phone and tablet sweeps.

### CHANGE J: The e2e API writes emails to a folder instead of sending them (Chidimma: "ok", 2026-12-02)
- Before: the sender always used Resend (`runner_for()` in `platform/email/trigger.py`), and did nothing without a Resend key. A browser test could not reach activation or reset links: only the email holds them (the database keeps a hash).
- What changes: a setting `E2E_MAIL_DIR`; when set, the sender uses a new `FolderProvider` that writes each email as a JSON file (to, subject, text, html, reply-to) in that folder, git-ignored as `frontend/e2e/.mail/`. Settings refuse it unless `APP_ENV=local`. Only `app.cli.e2e` sets it. Links are still minted at send time; outbox, retries, daily cap and wording unchanged; emails never contain scores.
- Proof: `test_e2e_switches.py` (one file per email, the folder is made, the runner chooses it, without it the Resend key is still needed) and `test_settings.py` (refused in staging and production, off by default). Red before, green after.

### CHANGE K: The e2e API uses a fake payment gateway (Chidimma: "ok", 2026-12-02)
- Before: `real_gateway()` in `src/billing/processing.py` was always Paystack, which needs the network and its hosted checkout page; Paystack's webhook cannot reach a laptop or CI.
- What changes: a setting `E2E_FAKE_GATEWAY`; when on, `real_gateway()` returns one `FakeGateway` per process: "Pay" returns straight to our callback page with `reference` and `trxref`, and its check confirms only the amount and reference it was started with (unknown references are refused). The webhook secret is a random `sk_test_` value per e2e run, saved git-ignored for the test to sign with. The HMAC check, event de-duplication, server-side transaction check, receipt and notice run unchanged. Settings refuse it unless `APP_ENV=local`. Staging and production keep Paystack test mode; the real test card is a manual check before the demo (Phase 11).
- Proof: `test_e2e_switches.py` (pay returns to the callback, the check confirms only what was started, an unknown payment is refused, one gateway per process, off unless switched on) and `test_settings.py`. Red before, green after.

### CHANGE L: CI runs the 38-step demo flow (Chidimma: "ok", 2026-12-03, after choosing "Run it in CI")
- Before: CI's End-to-end job ran only the page sweep. Locally, the Docker Postgres crashed during long flow runs (a database worker exited with code 2, four times in two days, at whatever step was running; Docker reported no memory kill), so local flow runs were not dependable.
- What changes: a seventh job, "End-to-end demo flow (Playwright)", beside the sweep job, on Ubuntu with the same throwaway Postgres 17.11 service and CI-only values. It runs `bun run e2e:flow --project=desktop-light`, then `--project=phone-dark`, each on a fresh `schoolflow_flow_e2e`. 60-minute limit. On failure it uploads the report and traces for 7 days (`actions/upload-artifact` v7.0.2, published 2026-10-07, pinned to `cf430e0`, GitHub releases API checked 2026-12-03); a trace can show that run's random passwords, which die with the throwaway database. Not a required check until it runs reliably (D-184).
- Unchanged: the five required checks, the sweep job, the staging deploy.
- Proof: the job's first runs on PR for 9b.
