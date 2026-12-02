# DECISIONS.md

Every significant decision, with the reason and the alternatives we rejected. Decisions are made in Phase 2 rounds (BUILD_PROMPT section 6) and approved by Chidimma. To change one later, use the change protocol (BUILD_PROMPT section 10) and add a new entry that supersedes the old one; never rewrite history here.

Research behind these choices: `docs/RESEARCH_TECH.md`.

---

## D-000. Hosting preference: Vercel

| | |
|---|---|
| Date | 2026-10-08 |
| Status | Preference stated; final hosting decision in Round 13 |
| Decision | Deploy on Vercel rather than Render |
| Reason | Chidimma's preference; native home for Next.js; Services can serve Next.js and FastAPI on one domain |
| Alternatives rejected | Render (Chidimma prefers Vercel) |
| Consequences | Hobby plan is non-commercial only, so move to Pro ($20 per developer seat per month, checked 2026-10-08) before a school pays; Hobby cron runs only once a day; PDF system libraries need a container service |

## D-00A. Free resources only until real schools onboard

| | |
|---|---|
| Date | 2026-10-09 |
| Status | Approved (Chidimma) |
| Decision | Build, stage and demo entirely on free tiers: Vercel Hobby (including Hobby cron, Queues, Blob), Neon Free, Resend Free, Paystack test mode, and free tooling. Upgrade a resource only when we start onboarding real schools |
| Reason | MVP and capstone stage; no revenue yet |
| Consequences | Every design must work within free limits: daily-only cron (outbox drained by Queues, cron is just a daily safety sweep); Resend 100 emails per day (outbox stays queued and sends the rest next day); Neon 1 GB storage and 6-hour restore window (add our own `pg_dump` backups); Blob 1 GB; Hobby keeps 1 hour of runtime logs; one function region. Upgrade list kept in `docs/SERVICES.md` for onboarding day (Vercel Pro is required then anyway, since Hobby is non-commercial) |

---

## Round 1: Frontend (approved 2026-10-09)

### D-001. Framework: Next.js App Router
- **Reason:** current direction of Next.js; server components send less JavaScript to low-cost phones; nested layouts fit the dashboard shell; native on Vercel.
- **Rejected:** Pages Router (familiar, but new features and docs centre on the App Router); Vite + React SPA (everything in the browser, heavier on cheap phones).

### D-002. Language: TypeScript, strict mode
- **Reason:** catches type mistakes before runtime; on Chidimma's training path.
- **Rejected:** JavaScript.

### D-003. Styling: Tailwind CSS mapped to the design tokens
- **Reason:** Tailwind colour names point at the CSS variables in `design/design-system/tokens.css` (for example `bg-surface` is `var(--surface)`), so there are no hard-coded hex values and dark mode switches with `data-theme`. `tokens.css` stays the single source of design values.
- **Rejected:** plain CSS modules porting `sf.css` (all responsive and accessible patterns by hand); CSS-in-JS (awkward with server components).

### D-004. Components: shadcn/ui (Radix primitives), restyled to the design
- **Reason:** accessible sidebar, sheet (drawer), dialog, tabs, tooltip and menus; the code lives in our repo so it matches the screens exactly.
- **Icons:** lucide-react (shadcn's default set) first; **React Icons allowed where lucide lacks an icon the design needs** (Chidimma, 2026-10-09).
- **Rejected:** MUI (Material look to undo); Mantine (separate theming system beside our tokens).

### D-005. Theme: next-themes
- **Reason:** sets `data-theme` on `<html>` before first paint (no flash of the wrong theme), matching `tokens.css`; Light, Dark and System; only the non-sensitive theme choice is stored on the device. Print and PDFs always use light values.
- **Rejected:** a hand-written theme script; storing the theme on the server (not needed for the MVP).

### D-006. Fonts: next/font
- **Reason:** serves Inter from our own domain, so the Content Security Policy needs no Google Fonts exception and visitors avoid an extra request. Report card fonts (Inter, Merriweather, Nunito) are bundled with the PDF backend.
- **Rejected:** the Google Fonts `@import` in `tokens.css` (kept in the design file, not used by the app).

### D-007. Responsive strategy: mobile first
- Base styles for 320px phones, then Tailwind breakpoints `sm` 640, `md` 768, `lg` 1024, `xl` 1280.
- Wide tables become cards on phones (the `sf.css` `.rt` pattern); the score grid is one card per student on phones.
- Sidebar becomes a drawer and dialogs become bottom sheets on phones; touch targets at least 44px.
- Playwright checks 360, 768 and 1440px with no sideways page scroll.
- The prototype's `data-device` switch is a design-canvas device only; the app uses CSS breakpoints.

### D-008. Forms: React Hook Form + Zod, with FastAPI Pydantic as the authority
- **Reason:** fast with large forms (score grid, Create school); inline errors for user experience. The server's Pydantic validation is the real gate; the browser is never trusted. Zod schemas may later be generated from the OpenAPI schema to prevent drift.
- **Rejected:** plain React state (messy at grid scale); Server Actions only (would add a second backend layer beside FastAPI).

### D-009. State management: no global library
- Server data lives in the data-fetching cache; UI state in React state; the signed-in user from `/auth/me` in one React context.
- **Rejected:** Redux, Zustand (solve a problem we do not have yet).

### D-010. Data fetching and API client
- Server components for first load; **TanStack Query** in client components (caching, refetch, retries).
- One typed `apiClient`: sends the session cookie, adds the CSRF token on state-changing requests, maps FastAPI's error format to readable messages, redirects to `/login` on an expired session.
- Request and response types generated from FastAPI's OpenAPI schema with `openapi-typescript`.
- Same domain through Vercel Services (`/api/*`), so cookies are first-party and no CORS setup is needed.
- **Rejected:** `fetch` alone (no caching or retries on interactive screens); SWR (fewer mutation features).

### D-011. Route guards
- One `layout.tsx` per role area (`/platform`, `/school`, `/teacher`, `/review`, `/parent`, `/student`) checks `/auth/me` and redirects when the user does not belong there or must change their password first. This is for user experience only; the server is the real gate.

---

### D-012. Caching repeat requests: no Redis in the MVP (approved 2026-10-09, was P-001)
- **Raised by Chidimma:** "Can we use Redis to cache requests like get result that a user asks multiple times in one session?"
- **Decision:** three layers instead of Redis:
  1. TanStack Query cache in the browser (repeat views in one session never reach the server);
  2. `Cache-Control: private` plus an ETag (content hash) on immutable published reports, so repeat requests get a `304 Not Modified`;
  3. indexed Postgres lookups of precomputed published snapshots.
- **Why not Redis yet:** a cache outside Postgres sits outside row-level security, and one wrong cache key could leak a school's results to another school; cache invalidation is error-prone while sheets move through the workflow; an extra service and account (Upstash on the Vercel Marketplace; free tier not verified).
- **Revisit when:** a measured slow endpoint cannot be fixed with an index, or traffic grows; the first likely use is rate limiting rather than result caching. Review in Round 13.

---

## Round 2: Backend (approved 2026-10-09)

### D-013. Framework: FastAPI
- **Reason:** on Chidimma's training path; Pydantic validation built in; automatic OpenAPI; runs on Vercel.
- **Rejected:** Django + DRF (built-in auth does not fit school-code login; heavy); NestJS (new language for the backend; weaker PDF and data tooling).

### D-014. Language: Python 3.12 or newer
- Exact version pinned in Round 12 after checking library support (WeasyPrint needs 3.10+; Vercel offers 3.12 default, 3.13, 3.14).

### D-015. API architecture
- REST under `/api/v1`; same domain as the frontend through Vercel Services (no proxy through Next.js, no CORS, first-party cookies).
- One error format based on RFC 9457 Problem Details, with a stable `code` and field `errors`; no internal details or stack traces to clients.
- Lists use `page` and `page_size` with a fixed maximum; filter names follow the spec.
- Another school's records return 404, never 403 (AC01.2).
- Code organised by feature module (`router.py`, `service.py`, `schemas.py`, `models.py`); results and pricing engines are pure functions with no database or HTTP code.

### D-016. Validation: Pydantic everywhere, unknown fields rejected
- Every request model uses `extra="forbid"`; business rules live in the service layer with tests.

### D-017. Database access: SQLAlchemy 2.x, sync, psycopg 3, separate Pydantic schemas
- **Reason:** full SQL for row-level security, triggers and locking; database models and API shapes are separate classes so sensitive fields cannot leak; sync code is simpler to learn and keeps per-transaction `set_config` straightforward.
- **Rejected:** SQLModel (one class as table and schema makes leaks easier); async SQLAlchemy (more complexity than our scale needs).

### D-018. Authentication wiring: FastAPI dependency chain
- `current_session → current_user → school_membership → feature_enabled → level_enabled → permission → ownership/scope` on every protected route.
- A test fails if any non-public route lacks the authentication dependency. Public routes are an explicit list (login, school public info, activate, forgot and reset password, verify, payment webhook, health).
- The authentication method itself is decided in Round 4.

### D-019. Background work: Postgres outbox + Vercel Queues + daily cron sweep
- The outbox table is the source of truth, written in the same transaction as the triggering action; Vercel Queues (Python SDK `vercel-queue`) delivers; the Hobby daily cron sweeps anything left queued. Also used for bulk class PDFs.
- **Rejected:** FastAPI `BackgroundTasks` for email (serverless functions may be frozen after the response, losing work); Celery + Redis (adds Redis, see D-012).

### D-020. Configuration: pydantic-settings, fail fast
- The app refuses to start with missing or invalid settings; debug mode and `/docs` only in development.

### D-021. Logging and request basics
- Structured JSON logs with a redaction filter (passwords, tokens, scores, personal data); a request ID on every log line and error; security headers on every response; rate limits stored in Postgres (in-memory limits fail across serverless instances).

---

## Round 3: Database (approved 2026-10-09)

### D-022. Engine: PostgreSQL 17
- **Reason:** row-level security, triggers, transactions, rich constraints; same major version locally, in CI and on Neon. Version 18 considered later once library support is checked (Round 12).
- **Rejected:** MySQL (no row-level security); MongoDB (relational, transaction-heavy model).

### D-023. Migrations: Alembic
- Autogenerated table changes are reviewed by hand; RLS policies, roles and immutability triggers are hand-written SQL in migrations. A migration that has run is never edited; fixes are new migrations.
- **Rejected:** raw SQL files only (no diffing); Prisma Migrate (TypeScript backend).

### D-024. Hosting: Neon Free, then Neon Launch on onboarding day
- One Neon project with `production` and `staging` branches.
- **Reason:** plain Postgres (no lock-in), no expiry, scale to zero, branches, Vercel Marketplace integration.
- **Free limits (checked 2026-10-09):** 100 CU-hours a month (about 400 hours awake at 0.25 CU), then compute suspends until next month; 1 GB storage, then writes fail; 6-hour restore window.
- **Growth path:** Free is for build, staging and demo only. Before the first real school: Neon Launch (no minimum; $0.106 per CU-hour, $0.35 per GB-month, up to 7-day restore; roughly $5 to $25 a month for the first pilots), or move to any Postgres host with `pg_dump` and restore. Use no Neon-only features (no Neon serverless driver, no Neon Auth). To verify in Phase 3: whether upgrading keeps data in place.
- **Rejected:** Supabase Free (500 MB, paused after a week of inactivity, no automatic backups); Render Free Postgres (expires after 30 days and is deleted 14 days later, no backups, one per account, no pooling).

### D-025. Region: London
- Neon `aws-eu-west-2` with Vercel functions in `lhr1` (Hobby allows one region); Frankfurt (`aws-eu-central-1` + `fra1`) as the alternative. Neon offers no African region. Confirm with a latency test from Chidimma's connection in Phase 3, because a Neon project's region cannot be changed later.
- **Confirmed 2026-10-09:** TCP connect times from Chidimma's connection, 5 tries each: London 0.156 to 0.180 s (steady, about 0.165 s); Frankfurt 0.148 to 0.384 s (unsteady, median about 0.25 s). London chosen.

### D-026. Connections and roles
- Pooled connection string for the app; direct connection string for migrations.
- Roles: `owner` (migrations only), `app_user` (runtime; not table owner; no `BYPASSRLS`), optional `app_verifier` (public verification lookups only).

### D-027. Tenant context per transaction
- `set_config('app.school_id', :id, true)` inside every transaction; a test proves the setting never leaks between pooled connections.

### D-028. Primary keys: random UUIDs
- `gen_random_uuid()`; human-readable numbers (admission number, report ID) are separate columns.

### D-029. Immutability in the database
- Triggers reject `UPDATE` and `DELETE` on published snapshots and audit events, and `app_user` has no `UPDATE` or `DELETE` grant on them (AC11.1).

### D-030. Local and test database: PostgreSQL 17 in Docker
- Docker Desktop on Windows (WSL 2); a fresh database per test run; CI uses the same version; never SQLite.
- **Rejected:** native Windows installer (version drift, harder resets); a Neon branch for tests (needs internet, slower, uses free compute hours).

### D-031. Backups
- A `pg_dump` script and a restore test into a scratch database before the demo; automation decided in Round 13.

---

## Round 4: Authentication (approved 2026-10-09)

Sources checked 2026-10-09: OWASP Authentication, Password Storage, Session Management and CSRF cheat sheets; FastAPI security tutorial.

### D-032. Custom authentication in FastAPI
- **Reason:** per-school student usernames found by school code, no sign-up, role-dependent resets and "super admin resets school admins only" do not fit managed providers; keeps users inside our database and row-level security; free.
- **Rejected:** Clerk, Auth0, Supabase Auth.

### D-033. Usernames and identifier lookup
- Format: 3 to 30 characters, lowercase letters, numbers, dot, underscore, hyphen; no `@`; suggested from the name, editable.
- Unique: staff, parent and super admin usernames platform-wide; student usernames and admission numbers per school; emails platform-wide, case-insensitive.
- Staff and parents tab: identifier with `@` is looked up as email, otherwise username. Student tab: school code, then username or admission number inside that school only.

### D-034. Generic login errors with equal timing
- One message for wrong school code, username, password, deactivated or throttled account (wording from `design/NAVIGATION_AND_SETTINGS.md`). A dummy hash check runs when the account does not exist. The "school paused" message appears only after a correct password.

### D-035. Password hashing: Argon2id via pwdlib
- At least the OWASP minimum (19 MiB memory, 2 iterations, 1 degree of parallelism); pwdlib's recommended defaults are stronger and are kept if they run fast enough on Vercel (measured in Phase 7).
- **Rejected:** bcrypt (Argon2id is OWASP's first choice); passlib (pwdlib is FastAPI's current recommendation).

### D-036. Password rules: option C (Chidimma, 2026-10-09)
- Minimum **15 characters for staff and parents**, **10 for students**; maximum at least 64; no composition rules; a bundled list of common passwords is blocked (offline, free); passphrase hint on forms.
- **Accepted risk:** OWASP treats passwords under 15 characters as weak when there is no MFA. Students get 10 because younger pupils struggle with long passwords and student accounts hold only their own published results. Mitigations: common-password block, per-account throttling, generic errors, admin-issued temporary passwords as 4 words. Listed in `docs/SECURITY_AUDIT.md` as an accepted risk.
- **Rejected:** option A (15 for everyone); option B (12 for everyone).

### D-037. Sessions: server-side, opaque cookie
- 256-bit random token in `__Host-sf_session` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`); only its hash is stored in `user_sessions` with device label, IP, `last_seen_at`, `expires_at`, `revoked_at`.
- Lifetimes (editable later in Platform settings, Security): 12 hours idle and 7 days absolute; super admins 1 hour idle and 12 hours absolute.
- Sliding expiry; `POST /auth/refresh` rotates the token; rotation also on login and password change. Logout, sign out of all devices and deactivation delete session rows immediately.
- **Rejected:** JWTs in browser storage (cannot be revoked instantly; storage readable by scripts).

### D-038. CSRF
- Same origin + `SameSite=Lax` + double-submit CSRF token (`__Host-sf_csrf` cookie copied into `X-CSRF-Token`) on state-changing requests + `Origin` check. The payment webhook is exempt and protected by its signature instead.

### D-039. Activation links
- Random token, hash stored in `account_tokens`, single use, 72-hour expiry; resending cancels the previous link; setting the password verifies the email; `/activate` sends `Referrer-Policy: no-referrer`.

### D-040. Temporary passwords
- Server-generated 4-word passphrase, shown once and on the printable slip, hash stored, `must_change_password` set, unused temporary passwords expire after 7 days. Until changed, the session can reach only change-password, me and logout (enforced on the server).

### D-041. Password resets
- Forgot password: same confirmation for every input; a 1-hour single-use link sent only to existing, non-student accounts with a verified email.
- Students: no self-service; "Ask your school admin".
- School admins reset their reviewers, teachers, parents and students; the super admin resets school admins only and the server refuses any other role.
- Every reset ends other sessions, sends a "password changed" email when there is an address, and is audited. Passwords never appear in emails or logs.

### D-042. Throttling and lockout
- Per account: growing delays after 5 failures (30 s, 1 min, 5 min, up to 15 min), no permanent lockout (avoids attackers locking out real users). Per IP: a wider limit. Counters in Postgres. Same approach for forgot password, activation, reset and verification. Responses stay generic.

### D-043. Two-factor login for super admins (after the core)
- TOTP via `pyotp` with hashed one-time recovery codes; no external service. Session flow designed now so it slots in later.

### D-044. Accounts and schools: option A (Chidimma, 2026-10-09)
- **One school per account** in the MVP. A parent with wards in two SchoolFlow schools gets a separate account from each school (with different usernames, since usernames are platform-wide). The super admin has a platform role with no school.
- **Rejected for now:** one account across several schools with a school switcher (later, if needed).
- **Amended by D-138 (2026-10-12):** parent accounts can be linked to several schools, with the parent's consent.

---

## Round 5: Authorization (approved 2026-10-09)

### D-045. Fixed roles
- `super_admin` (platform), and per school membership: `school_admin`, `reviewer`, `teacher`, `parent`, `student`. The principal is a `school_admin` with `is_primary = true`. Form teacher, "teaches all subjects" and class teacher assistant are assignments, not roles. No custom roles in the MVP (roadmap).

### D-046. Permission names and seeding
- `area.action` names from spec section 5 (for example `scores.enter`, `sheets.approve`, `results.publish`, `attention.view`, `report_card_levels.toggle`, `school_admins.manage`). Seeded by migration from one Python file mirroring the spec matrix; a test compares the file with the spec. Admin management needs `school_admin` plus `is_primary`.
- **Built (2026-10-12):** names follow the SPEC section 5 rows exactly, so admin management is four names (`school_admins.create`, `.remove`, `.reset_login`, `.sign_out_all`) rather than the example `school_admins.manage`; a part without a dot takes the area before it (`sheets.review / return` gives `sheets.return`). 45 permissions in `backend/src/schoolflow_api/authz/permissions.py`. Migration 5 seeds a written-out copy (a migration must never change after it has run), and `tests/test_permissions.py` checks the file against the SPEC table and against the database, so a change needs SPEC, file and a new migration together.

### D-047. Nine-step check chain on every request
- Signed in; password change pending; school active; feature on; level on; permission; ownership or scope; workflow state; separation of duties. Other schools' and out-of-scope records return 404; a missing permission returns 403; a disabled feature returns 404 with a clear code.

### D-048. Provisioning rule
- Nobody creates or resets a role equal to or above their own, always inside their own school. CLI creates the super admin; the super admin creates schools and principals and resets school admins only; the principal manages additional admins up to the limit; school admins manage reviewers, teachers, parents and students.

### D-049. Ownership and scope
- Teachers: `teacher_assignments` per subject and arm; "teaches all subjects" is one row with a flag worked out at query time (covers subjects added later). Form teachers: own form arm only. Assistants: enter and save on their arm, never submit; every entry records its author. Reviewers: `reviewer_scopes`. Parents: `guardian_students` links, effective on the next request. Students: self, published only. Students needing attention: one scope function per role; parents and students refused.
- **Built (2026-10-13, migration 8):** the `teacher_subjects` view (security_invoker, so the caller's row-level security applies) lists every (teacher, arm, subject): subject rows plus, for a form teacher with "Teaches all subjects", every subject of the arm except one given to a specialist teacher (a specialist's assignment wins; one teacher per subject per arm). Assignments describe who teaches now, not per session; result sheets will record their own teacher, and changes go to the audit trail.

### D-050. Report card levels
- Only the super admin toggles levels; no school-side endpoint changes them; every level-bound endpoint (classes, templates, structures, sheets) refuses a level that is off; published reports of a level that is off stay readable and verifiable.

### D-051. School separation: two walls and least-privilege database roles
- Application filter by the signed-in membership plus row-level security with `app.school_id` set per transaction from the membership (never from the URL or body).
- `app_platform` role for `/platform/*` only: schools, admin accounts, billing, audit and email logs, and counts; it cannot read pupils' scores or report contents. `app_verifier` for public verification only.

### D-052. Separation of duties
- Anyone who submitted any revision of a sheet cannot review or approve it; reviewers have no score-editing permission.

### D-053. Proof
- Role × endpoint × status matrix test generated from the permission file; ID-swap tests across schools, wards, sheets and form classes; direct-SQL RLS tests; route coverage test for the auth chain.

---

## Round 6: File storage (approved 2026-10-09)

### D-054. External storage is required
- Vercel Functions have no lasting disk; uploads must live outside the function.

### D-055. One private Vercel Blob store
- Private stores require authentication for every read and write; files are delivered only through our routes. Python SDK `vercel` >= 0.5.0 with OIDC on Vercel (no long-lived key). Free on Hobby: 1 GB storage, 10 GB transfer (checked 2026-10-09).
- **Rejected:** Cloudflare R2 and Amazon S3 (extra accounts and keys); Supabase Storage (extra platform); Postgres `bytea` (uses Neon's 1 GB needed for results).

### D-056. Delivery
- `GET /api/v1/files/{id}` runs the full permission chain, then streams with `Cache-Control: private, no-cache`, `X-Content-Type-Options: nosniff` and an ETag. School logos only through the public school endpoint. Private files are never cached in Vercel's shared CDN.

### D-057. Upload rules
- PNG, JPEG, WebP for logos, signatures and stamps; PDF also allowed for correction attachments; SVG rejected. Type checked by content (magic bytes). Images re-saved with Pillow to strip metadata (including GPS) and resize. Limits: 1 MB images, 4 MB attachments (Vercel request limit 4.5 MB). Random storage paths under `schools/{school_id}/...`; the original name is a label only. A `files` table (school_id, owner, type, size, SHA-256) with row-level security. Tests for disguised, oversized, SVG and cross-school files.

### D-058. PDFs are regenerated, not stored (closes the spec's open question)
- The permanent record is the immutable published snapshot plus template version and the snapshot's SHA-256 hash. PDFs render on demand from those inputs. Bulk class prints are queued jobs that write a temporary merged PDF to Blob, deleted by the daily cron after 24 hours.
- **Reason:** storing every PDF (estimate about 225 MB per 500-student school per year) would fill the free 1 GB quickly; the snapshot is the real record.
- **Revisit when:** on-demand rendering measures too slow in Phase 7; then cache single PDFs in Blob on first download.

### D-059. FileStorage interface
- Local folder (`backend/.local-storage/`, git-ignored) for development and tests; Vercel Blob for staging and production; switched by configuration. Fonts, templates and default images ship inside the backend container.

---

## Round 7: PDF (approved 2026-10-09)

### D-060. Renderer: WeasyPrint in the FastAPI container
- **Reason:** HTML and CSS input matches the approved report card designs (already HTML in `design/screens/Report*.dc.html`); strong paged-media support; runs no scripts; light enough for the container (Python 3.10+, Pango 1.44+ via `apt-get`).
- **Fallback:** headless Chromium in the same container for any layout WeasyPrint cannot handle.
- **Rejected:** ReportLab (layout by coordinates); react-pdf (limited CSS, renders away from the snapshot data).

### D-061. Pipeline and template validation
- Published snapshot + template version JSON (validated by Pydantic; attempts to hide report ID, revision, date or QR are rejected, AC12.3) → one Jinja2 file per block, included in the template's block order (footer always last) → WeasyPrint.

### D-062. Two card types on one block engine
- Score report card and Skills report card share the engine; Skills cards never render totals, averages, grades or positions (AC26.3).

### D-063. Styles as CSS presets
- Modern, Classic, Compact, Early Years in the core; Bold Banner, Ink Saver, Cumulative after the core. Template settings map to CSS (`@page` paper size and margins, font, text size, accent colour, borders, watermark, grading key position). Variable assessment columns loop over the snapshot's components (1 to 8); Compact fits 15+ subjects with 5 components on A4.

### D-064. Safety and print rules
- Jinja2 autoescape on; cards always use light token values; fonts Inter, Merriweather, Nunito bundled in the container (SIL Open Font License); no network fetches during rendering.

### D-065. QR and footer
- QR generated with segno as inline SVG, holding only the verification URL; report ID, revision, publication date and QR always shown.

### D-066. One HTML for preview and print
- Template editor and form teacher previews render the same block HTML in an iframe, watermarked "Preview, not published". The parent's online view is a separate light HTML page built from the same snapshot.

### D-067. Repeatable output
- PDF metadata creation date set to the publication date, so the same snapshot and template version always give the same PDF.

### D-068. Bulk class printing
- Queued job renders the class into one merged PDF, stored temporarily in Blob (24 hours, D-058), with a notice when ready.

### D-069. PDF testing
- Text extraction with `pypdf` (names, scores, report ID; no totals or grades on Skills cards); visual snapshots of page 1 with `pypdfium2`; golden cases (two real-format templates AC12.1, Highest in class AC12.2, Compact 15 subjects × 5 components, Nursery Skills card, Primary A to F with Head teacher's comment); speed measured in Phase 7 for one card and a 30-student class.

### D-070. Windows development for PDFs
- Run the backend in Docker locally to match production (final call in Round 12); MSYS2 Pango is the alternative.

---

## Round 8: QR verification (approved 2026-10-09)

### D-071. Opaque random code with server lookup
- The QR holds only `https://<domain>/verify/<code>`; status is read live from the database. A QR proves the report exists in our records, not that every score is correct.
- **Rejected:** signed tokens (data inside the QR; revocation still needs a lookup; too long to type).

### D-072. Code format: option B, 12 characters (Chidimma, 2026-10-09)
- 12 characters of Crockford Base32 in three groups, for example `7KQ4-M2XD-P9QA` (about 60 bits), generated with Python `secrets`. Input is forgiving (lowercase, missing dashes and spaces accepted).
- **Design deviation:** the `Verify` and `VerifyAfter` screens show 8-character codes (`7KQ4-M2XD`). The layout and labels stay as designed; only the code is one group longer. Report this difference when the Verify screen is built.
- **Rejected:** option A, 8 characters (about 40 bits; relies on rate limiting alone).

### D-073. Code storage
- Only the SHA-256 hash of each code is stored in `verification_tokens`; each published revision gets its own code; publishing a new revision marks the previous one SUPERSEDED.
- **Note (2026-10-14, D-149):** the plain code is also kept on the report document itself, readable only by the school, so regenerated PDFs (D-058) can print the same QR code.

### D-074. Public page content (as designed)
- Status word and line, school, masked student name (first 4 letters of the first name + `***` + surname initial, for example `Chuk*** O.`), term, report ID (for example `GMC-2627-T1-JSS1A-014`), revision and date. Never scores or the full name.
- SUPERSEDED offers "Check the current version"; REVOKED shows "The school withdrew this report. Contact the school." and never the reason; NOT FOUND takes the same time as a real lookup. Status always shown with a word, not colour alone.

### D-075. Verification survives level and school changes
- Reports still verify when their level is turned off (AC25.4) or the school is suspended (a report already issued remains a real record).

### D-076. Abuse protection
- Postgres-backed rate limits (about 30 lookups per minute per IP, tighter for repeated NOT FOUND) plus one Vercel firewall rule; `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `noindex`; logs keep only the first 4 characters of a code; lookups run as `app_verifier`.

### D-077. Verification tests
- VALID, SUPERSEDED after correction (AC13.1), REVOKED, NOT FOUND; forgiving input; response contains no scores or full name; rate limit triggers; level-off reports still verify.

---

## Round 9: Email and notice board (approved 2026-10-09)

### D-078. Email provider: Resend Free behind an EmailProvider interface
- Free: 100 emails per day, 3,000 per month, 3 domains (checked 2026-10-08). Resend Pro ($20/month, no daily limit) on the onboarding-day upgrade list.
- **Rejected:** Brevo Free (adds Brevo branding; limits unverified); Amazon SES (paid, sandbox approval).

### D-079. Sending domain and sender identity
- Send from a subdomain, for example `SchoolFlow <no-reply@mail.meritiaa.com>`, so the main domain's reputation is protected. **Updated 2026-10-09 (Phase 3): the sending subdomain is `notify.meritiaa.com`**, because `mail.meritiaa.com` already exists as cPanel's mail server hostname for Chidimma's mailbox and must stay untouched. Resend sending region: Ireland (`eu-west-1`), the closest of Resend's four regions. SPF, DKIM and DMARC records set up in Phase 3 (ask where `meritiaa.com` DNS is managed).
- **Per-school identity (Chidimma asked 2026-10-09 "Can every school have its own email like admin@greenfield.com?"):** school emails use the school's name as the sender name and the School email as Reply-To, for example `Greenfield Model College <no-reply@mail.meritiaa.com>` with `Reply-To: admin@greenfield.com`. Free, no DNS work for schools, works with Gmail addresses. Platform emails use "SchoolFlow" and the support address from Platform settings.
- Never put a school's address in the From line without that domain verifying us (spoofing fails SPF, DKIM, DMARC checks); never store schools' mailbox passwords.
- **Roadmap (paid add-on):** custom sending domain per school (school owns the domain and adds DNS records; needs a higher Resend plan, since Free allows 3 domains and Pro 10). The From address is chosen in one place in `EmailProvider` so this slots in later.
- Mailbox hosting for schools (receiving mail) is out of scope; schools enter whatever address they already have.

### D-080. Outbox table
- `email_outbox` is the source of truth: `school_id` (null for platform), `type`, `to_address`, `template`, `template_data`, `priority`, `status` (QUEUED, SENT, FAILED), `attempts`, `next_attempt_at`, `last_error` (cleaned of personal data), unique `idempotency_key` (exactly one email per recipient per event, AC18.1), `provider_message_id`.

### D-081. Secret links created at send time
- Activation and reset tokens are created by the sender at the moment of sending; only the hash is stored; the raw token never sits in the outbox or anywhere else.

### D-082. Daily limit, priority and retries
- Stop at 95 sends a day; the rest stay QUEUED for the next day (Queues delay plus daily cron). Order: priority first (account emails before bulk result emails), then oldest. Temporary failures retry at growing gaps (1 min, 5 min, 30 min, 2 h, 12 h); after 5 attempts FAILED; super admin Retry button in the Email log.

### D-083. Email content and logs
- Plain, friendly text with a login link; never scores, report contents or passwords; activation emails include the username (and the school code for school admins). Jinja2 with autoescape, HTML and plain-text parts.
- Email logs show status only, never bodies: `/platform/emails` (all) and `/school/emails` (own school). Delivery webhooks (bounces) are not in the MVP; if added later they need signature checks.

### D-084. Notice board data model
- `notices` (school_id, title, plain-text body, kind manual or system, pinned, status, author, timestamps), `notice_audiences` (what the admin chose), `notice_recipients` (actual people, worked out when posted), `notice_reads`.
- Recipients are fixed at posting time (exact audience, honest record of who was told, supports system notices to specific people). Pinned notices for everyone also reach people added later.

### D-085. Unread counts and automatic notices
- Unread count in `/auth/me` and `GET /notices/unread-count`, refreshed every 60 seconds while the tab is visible (no WebSockets).
- Automatic notices (results published; invoice paid to school admins) are created in the same transaction as the triggering action and its outbox emails.

### D-086. Notice safety and permissions
- Bodies shown as plain text, never HTML; edits and archiving audited; only school admins post (form teachers cannot, F17); same-school only through the application and RLS; platform announcements after the core reuse the tables with `school_id` null.

---

## Round 10: Payments and subscription billing (approved 2026-10-09)

### D-087. Gateway: Paystack, test mode only
- **Reason:** local fees capped at ₦2,000 per payment (Paystack support; the 1.5% + ₦100 rate to confirm by hand), so a ₦290,000 invoice costs ₦2,000 versus about ₦5,800 plus VAT on Flutterwave (2%, no cap shown, checked 2026-10-08). Test mode needs no business documents. Going live (business activation) is post-MVP.
- **Rejected:** Flutterwave (not registered; one gateway only per BUILD_PROMPT).

### D-088. Volume pricing in integer kobo
- Defaults: Basic 1 to 499 at ₦1,000; Standard 500 to 1,000 at ₦500; Premium 1,001+ at ₦300. The student count picks the plan; every student pays that plan's price. Pricing engine is a pure function.

### D-089. Cliff protection and price check
- On by default: a bill never exceeds the cheapest possible bill on any higher plan (Basic cap ₦250,000; Standard cap ₦300,300); the invoice records `cliff_cap_applied`.
- Verified by script 2026-10-09: off 499 → ₦499,000, 500 → ₦250,000, 1,000 → ₦500,000, 1,001 → ₦300,300 (AC19.2); on 499 → ₦250,000 capped, 580 → ₦290,000, 642 → ₦300,300 capped, 1,000 → ₦300,300 capped, 1,001 → ₦300,300 (AC19.3); price check flags 251 to 499 and 601 to 1,000 (AC19.4).

### D-090. Plan rules and versions
- First plan starts at 1; inclusive ranges with no gaps or overlaps; only the last plan open-ended; prices whole kobo above zero; unique names (AC19.1). Every save creates a new pricing version; issued invoices keep theirs (AC19.5); changes audited; super admin only.

### D-091. Invoices
- One per school per term, generated by the super admin for one or all billable schools. Billable students: active enrolled students for the term at generation; later additions billed next term or by an adjustment invoice. Snapshot: term, student count, plan, rate, pricing version, `cliff_cap_applied`, `amount_kobo`, due date (generation + 14 days default), status UNPAID, PAID or VOID. Issued invoices never change; voiding needs a reason and is audited.

### D-092. Subscription status
- FREE_PILOT or ACTIVE → DUE (invoice issued) → ACTIVE (paid) or OVERDUE (due date + 14-day grace), calculated on read and refreshed by the daily cron. Suspension is always manual and never deletes data. Billing off: no invoices, prompts or billing card (AC19.9).

### D-093. Payment flow
- `POST /school/invoices/{id}/pay` takes the amount from the invoice on the server, creates a payment attempt with our own unique reference, calls Paystack initialize and returns the checkout URL. The callback page `/school/billing/callback` only shows "Confirming payment" and polls the invoice status; the redirect never marks an invoice paid.

### D-094. Webhook handling
- Raw-body HMAC-SHA512 with the secret key compared in constant time against `x-paystack-signature` (reject with 401, store nothing on mismatch, AC19.6); store the event under a unique key (duplicates ignored, AC19.7); respond 200 quickly; a queued worker calls Verify Transaction and checks success, amount equals `amount_kobo`, currency NGN and the reference belongs to the invoice; one transaction marks the invoice PAID, creates the payment (unique gateway reference) and receipt, posts a notice to school admins and queues the receipt email. The daily cron reprocesses pending events. Paystack IP allowlisting optional, never a replacement for the signature.

### D-095. Receipts
- Numbered (for example `SF-RCPT-2026-000123`); simple page plus PDF from the WeasyPrint pipeline, regenerated from the payment record; emailed to the school admin.

### D-096. Fees, manual payments, separation, keys
- Gateway fees paid by the platform by default (Platform settings, Billing). Manual payments and voids by the super admin with reference, note or reason, audited. Another school's invoice returns 404 (AC19.8). Secret keys only in backend environment variables.

### D-097. Billing tests
- Pricing engine rows above, plan-edge counts, overlap and gap validation, versioning; webhook valid, invalid, missing and replayed signatures, duplicate events, amount, currency and reference mismatches; redirect alone never marks paid; browser tampering changes nothing; Paystack test card end to end on staging.

---

## Round 11: Testing (approved 2026-10-09)

### D-098. Backend test stack
- pytest, FastAPI `TestClient`/httpx, pytest-cov, Hypothesis (property-based tests for the results and pricing engines), time-machine (expiry tests), respx (fake Paystack API). `FakeEmailProvider` records emails; local-folder storage for files.

### D-099. Real PostgreSQL in tests
- PostgreSQL 17 in Docker with the real `app_user` role; migrated once per run; each test in a rolled-back transaction; `app.school_id` set exactly as in production. Never SQLite.

### D-100. Test data
- Fictional factory functions with Nigerian names; two schools always present.

### D-101. Backend test kinds
- Unit (engines, validators), service (workflow, separation of duties, assistants, teaches-all-subjects), API with at least one denied or invalid case each, role × endpoint matrix, ID-swap, RLS and immutability in raw SQL, log redaction, PDF.

### D-102. Frontend component tests
- Vitest, React Testing Library, user-event, MSW. Priority components tested first: ScoreGrid, RatingGrid, AssessmentStructureEditor, LoginTabs, Sidebar, ThemeToggle, ReasonDialog, ApprovalActionBar, PricingTierEditor, ColorPicker, ResponsiveTable.

### D-103. End-to-end tests
- Playwright against the real app and seeded test database; 360, 768 and 1440px × light and dark; no sideways scroll check on every page; the 38 demo steps as test files; Chromium plus a WebKit smoke run.

### D-104. Accessibility testing
- @axe-core/playwright (WCAG 2.2 AA) on every page in both themes, failing on serious issues; eslint-plugin-jsx-a11y; keyboard tests (login, score grid arrows, sidebar, dialogs, visible focus ring); reduced-motion check; one manual Windows Narrator pass per screen in Phase 9.

### D-105. Coverage
- 95% branch coverage enforced on security-critical backend modules (auth, permissions, tenant context, provisioning, workflow, pricing engine, results engine, webhook, verification); 85% lines elsewhere in the backend; frontend priority components must have tests. The denied-case rule is checked in review.

### D-106. Test naming and running
- Test names are behaviour sentences (for example `test_teacher_cannot_approve_own_sheet`). Commands recorded in `AGENT.md` in Phase 4; CI set in Round 12.

---

## Round 12: Development tools (approved 2026-10-09)

Installed on Chidimma's laptop (checked 2026-10-09): Node 24.21.0, npm 11.19.0, Bun 1.4.2, Python 3.14.7, uv 0.12.16, Git 2.55.0, Docker 29.8.0, WSL Ubuntu, VS Code 1.139.1. Not installed: pnpm, GitHub CLI.

### D-107. Node.js 24 LTS
- Pinned with `"engines": { "node": "24.x" }` and `.nvmrc`. Vercel supports 24.x (default), 22.x and 20.x (checked 2026-10-09).

### D-108. JavaScript package manager: Bun (Chidimma's choice, 2026-10-09)
- Bun 1.4.2 installs packages and runs scripts (`bun install`, `bun run dev`, `bun run test`, `bun run e2e`); `bun.lock` is committed and Vercel detects it (Bun 1 supported, checked 2026-10-09).
- Node 24 remains the runtime for Next.js on Vercel; we do not use the Bun runtime for the app.
- Tests stay on Vitest: `bun run test` runs Vitest; Bun's own `bun test` runner is not used.
- Packages' install scripts run only when listed in `trustedDependencies`.
- CI uses `oven-sh/setup-bun`. To confirm in Phase 4: Dependabot support for `bun.lock` and `bun audit` coverage (fallback `npm audit`).
- **Rejected:** npm (my first recommendation; Chidimma prefers Bun and already knows it); pnpm (not installed, new commands).

### D-109. Python 3.14 managed by uv
- uv for dependencies, virtual environments and running tools; `uv.lock` committed; Vercel reads uv projects. Fallback to 3.13 (`uv python pin 3.13`) if a library fails to install on 3.14.

### D-110. Monorepo layout
- `frontend/` (Next.js), `backend/` (FastAPI + `Dockerfile.vercel` with Pango), `design/`, `docs/`, root `vercel.json` (Services) and `docker-compose.yml`, plus the root docs (`AGENT.md`, `CLAUDE.md`, `MEMORY.md`, `LOG.md`, `DECISIONS.md`, `CHANGES.md`, `README.md`).

### D-111. GitHub: public repository (Chidimma's choice, 2026-10-09)
- **Reason:** free unlimited Actions minutes on standard runners, branch protection on `main`, free secret scanning (checked 2026-10-09).
- Turn on secret scanning and push protection when creating the repo; protect `main` (merge only with green CI). gitleaks still runs locally and in CI. Nothing secret or real is ever committed.
- No open-source licence by default (code readable, not reusable); add an "All rights reserved" notice to the README in Phase 4 unless Chidimma decides otherwise.
- Branch per step (`feat/auth-login`), Vercel preview URL per branch, conventional commits, install GitHub CLI (`gh`) in Phase 4.
- **Rejected:** private repo (2,000 Actions minutes a month, no branch protection or secret scanning on Free).

### D-112. Docker usage
- Postgres 17 always in Docker; backend runs natively with uv for daily work; a Linux backend container (matching production) runs PDF tests (`docker compose run backend pytest -m pdf`), skipped locally outside the container; CI always runs them. Frontend runs natively.

### D-113. API exploration
- FastAPI `/docs` in development only, plus committed `.http` files for the VS Code REST Client (no secrets). No Postman.

### D-114. Editor
- VS Code with Python, Pylance, Ruff, ESLint, Prettier, Tailwind CSS IntelliSense, Docker, Playwright Test, Vitest, EditorConfig and REST Client, listed in `.vscode/extensions.json`.

### D-115. Lint, format, types
- Python: Ruff (lint and format), Pyright (types). TypeScript: ESLint (Next.js config + jsx-a11y), Prettier with the Tailwind class-sorting plugin, `tsc --noEmit` strict.

### D-116. Pre-commit hooks
- The pre-commit tool (`uv tool install pre-commit`): Ruff, Ruff format, Prettier and ESLint on changed frontend files (through Bun), gitleaks, block `.env` files and files over 1 MB, line-ending tidy.

### D-117. CI on GitHub Actions
- Every push: backend (Ruff, Pyright, pytest with coverage gates on a Postgres 17 service, PDF tests in the Linux image), frontend (ESLint, Prettier check, `tsc`, Vitest via Bun), security (gitleaks full history, `pip-audit`, Bun or npm audit), Docker build of `Dockerfile.vercel`, Playwright (6 combinations) with axe. Dependabot weekly.

### D-118. Environment files
- `backend/.env` and `frontend/.env.local` git-ignored; `.env.example` with names only; real values in Vercel environment settings and GitHub Actions secrets.

---

## Round 13: Deployment, logging and monitoring (approved 2026-10-09)

### D-119. Hosting (all free tiers, D-00A)
- One Vercel Hobby project with Services (Next.js + FastAPI container) in `lhr1`; Neon Free in London with `production` and `staging` branches; Vercel Blob private store; Resend Free; Paystack test mode.

### D-120. Cold starts accepted; no keep-alive pinging
- Pinging to keep functions warm would keep Neon awake and burn the 100 free compute-hours; demo day uses a warm-up checklist instead.

### D-121. Environments
- Local (Docker Postgres, git-ignored `.env`), staging (`staging` branch + Neon `staging`, public, fictional data, "Staging" banner, noindex), previews (feature branches + Neon `staging`), production (`main` + Neon `production`, Paystack still test mode). Separate secrets per environment. **Domain names confirmed 2026-10-09:** production `schoolflow.meritiaa.com`, staging `staging.schoolflow.meritiaa.com`, email sending `notify.meritiaa.com`. App CNAME records are added in Phase 4 with the values Vercel shows (never before the project claims the name, to avoid dangling records).

### D-122. Paystack test webhook URL
- Paystack has one test webhook URL per account: points at staging during development; switched to production before the demo (BUILD_PROMPT section 14).

### D-123. Deployment pipeline
- For `main` and `staging`, GitHub Actions runs CI, then Alembic migrations on that environment's Neon branch (owner role from GitHub secrets), then deploys with the Vercel CLI (token in GitHub secrets). `vercel.json` sets `git.deploymentEnabled` false for `main` and `staging`; feature-branch previews deploy automatically. Migrations never run on app startup and are backward-compatible (add first, remove later). The running app holds only `app_user` credentials.

### D-124. Logging
- JSON logs to standard output (time, level, request ID, route, status, duration, school ID, user ID) with a tested redaction filter (passwords, tokens, cookies, scores, emails, full names). Vercel Hobby keeps 1 hour of logs and has no log drains; lasting records live in the audit, email log and payment event tables.

### D-125. Error monitoring: Sentry Developer (free)
- Free plan (checked 2026-10-09): 5,000 errors, 1 user, 30-day lookback, 5M spans. Backend and frontend. `send_default_pii` off; `before_send` scrubber removes bodies, cookies, headers, emails, names and scores; user identified by internal ID only; light trace sampling. Listed in `docs/SERVICES.md`.

### D-126. Health checks
- `GET /api/v1/health` (no database, safe to call often) and `GET /api/v1/health/ready` (checks the database; used for warm-up and after deploys). No external uptime monitor in the MVP.

### D-127. Backups (completes D-031)
- Manual `pg_dump` script from Git Bash to Chidimma's laptop (outside the repo) and a restore test before the demo. Never stored as GitHub artifacts (public repo). Neon Launch scheduled backups and 7-day restore on onboarding day.

### D-128. Demo-day warm-up checklist
- Open the site and call `/health/ready`; check Neon compute-hours used; check Resend's daily count; send a test webhook from Paystack's dashboard; have the Paystack test card ready; confirm Sentry is quiet. Written in full in Phase 11.

### D-129. Onboarding-day upgrade list
- Vercel Pro ($20 per developer seat per month; Hobby is non-commercial), Neon Launch (pay as you go, no suspension, 7-day restore), Resend Pro ($20/month, no daily limit), Paystack go-live (business activation), Sentry stays free until errors outgrow 5,000. Kept in `docs/SERVICES.md`.

## Phase 4 decisions

### D-130. Dependency audit in CI ignores one unpatched dev-only advisory (Chidimma's choice, 2026-10-11)
- CI fails on any high or critical advisory (`uv audit --locked`, `bun run audit` = `bun audit --audit-level=high`), with exactly one exception: **GHSA-vfj7-8cjw-p6xm** (`braces` <= 3.0.3, denial of service through deeply nested glob patterns, published 2026-09-18, no patched version).
- **Reason:** `braces` comes in only through `eslint-config-next` > `@next/eslint-plugin-next` > `fast-glob` > `micromatch`. It runs at development time on our own file patterns, never on user input, and never ships to the browser or the server.
- **Remove the ignore** as soon as a patched `braces` (or a dependency path without it) is available; Dependabot alerts will flag it.
- **Rejected:** letting CI stay red until a fix exists (blocks every merge with no date); report-only audits (new real problems could slip through).
- **Updated 2026-11-18 (Chidimma: 1A, 2A):** GitHub withdrew GHSA-vfj7-8cjw-p6xm, so its ignore is removed. The one ignored advisory is now **GHSA-fc5q-39xc-vjpf** (`picomatch` <= 4.0.7, slow matching of repeated extglob patterns, published 2026-10-19, no patched release; 4.0.7 is the newest). Same reason: `picomatch` comes in only through development tools (Vite and Vitest through `tinyglobby` and `fdir`, ESLint through `typescript-eslint`), runs on our own config patterns, and never ships. Remove the ignore as soon as a patched `picomatch` is published.

### D-131. Staging deploy: project-scoped token, alias through the REST API (Chidimma's choice, 2026-10-11)
- The `deploy-staging` job in `.github/workflows/ci.yml` runs only on pushes to `staging`, after all five checks. It reads `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` from the GitHub environment **`staging`**, which only the `staging` branch may use.
- `VERCEL_TOKEN` is scoped to the **`schoolflow-result-portal` project only**, 30-day expiry (current one expires 2026-11-10), so it cannot reach the two other projects on the account.
- `vercel deploy --target=preview` (Vercel builds remotely; the `--prebuilt` path is not used because container-service support is unconfirmed), then the alias is assigned with **`POST https://api.vercel.com/v2/deployments/{url}/aliases?teamId=…`** via curl, then `/api/v1/health` on the staging domain must return `{"status":"ok"}`.
- **Why not the CLI alias:** `vercel alias set` and any command with `--scope` first load the user account, which a project-scoped token may not do ("User not found", tested 2026-10-11).
- Flow: features merge to `main` by pull request; `staging` is fast-forwarded to `main` (`git merge --ff-only origin/main`) to update staging.
- **Rejected:** team-wide token (reaches the other live projects); branch-domain assignment (CLI deploys are not full Git deployments per Vercel's guide, unverified).

## Phase 5 decisions

### D-132. Pages with no design are built from existing patterns (Chidimma's choice, 2026-10-12)
- The 13 demo pages without a board (activate; students list, add, import; teachers; parents; school audit; notices list and composer; notice board; notice bell; review queue; review sheet; child results) and the P2/P3 pages without one are built from the v0.5 pieces in `design/screens/sf.css` (shell, tables that become cards, dialogs, badges, the 4-step import pattern, the read-only score grid) and the content in design brief section 9. Chidimma reviews each in the browser in Phase 8. List in `docs/UI_REVIEW.md`.
- **Rejected:** a design-tool follow-up first (adds design time); text wireframes first (extra approval round).

### D-133. v0.3 boards get both themes from the tokens (Chidimma's choice, 2026-10-12)
- Verify, Approvals, Corrections, Parent home, Report view and Parent correction keep their approved layouts and get light and dark from the design tokens and the v0.5 shell. No redesign.

### D-134. Change password rule text follows D-036 (Chidimma's choice, 2026-10-12)
- The `ChangePassword` board shows "At least 8 characters" and "A letter and a number". The build shows the D-036 rules instead: at least 15 characters (10 on student accounts), no composition rules, common passwords blocked. Exact wording is settled with the section 5 labels. Recorded as an approved difference from the design.

### D-135. Report card gaps from Nigerian report card research (Chidimma, 2026-10-12)
- Research in `docs/REPORT_CARD_RESEARCH.md` (Ogun State CA report sheet, FCT UBEB termly report, two real school cards in summary, vendor and curriculum sources). Six complete real cards were not publicly available; real cards from known schools, with names covered, would complete UI_REVIEW item 8.
- Added (SPEC v0.5.1): optional student Department (Senior Secondary) and subject category, with report switches "Department" and "Group subjects by category"; summary switches "Marks obtainable", "Highest average in class", "Lowest average in class" (all off by default); written defaults for Secondary A1 to F9 bands, affective and psychomotor traits and the 1 to 5 key; nursery learning areas Pre-science and Handwriting.
- **Left out:** health block (sensitive data), next term fees (fee collection is roadmap), CA 30 and exam 70 as default (default stays CA1 20, CA2 20, Exam 60, editable). Cumulative third-term style stays after the core.

## Phase 7 decisions

### D-136. School levels: four rows per school, one Secondary toggle (option A, Chidimma, 2026-10-12)
- `school_levels` holds four rows per school (`nursery`, `primary`, `junior_secondary`, `senior_secondary`), each with its own `enabled`, `assessment_mode` and `head_title`. The single "Secondary report cards" toggle (F25) switches junior and senior secondary together.
- The database enforces it with a deferred constraint trigger checked at commit: all four rows exist, junior and senior secondary are on or off together, at least one level is on (AC25.5). Allowed values are text columns with CHECK rules built from Python `StrEnum`s (no PostgreSQL enum types, which are harder to change in later migrations).
- **Reason:** classes, assessment structures and grading bands later point at an exact level (a JSS class) without special cases.
- **Rejected:** three rows, one per toggle (JSS and SSS would share one assessment mode and head's title, and every later table would need another way to tell them apart).

### D-137. Row-level security and database roles arrive with each migration (Chidimma `ok`, 2026-10-12)
- Every migration that adds a school-owned table also adds its RLS policies, its grants for `app_user`, `app_platform` and `app_verifier`, and denied-case tests run as those roles. BUILD_PROMPT 9.1 item 12 becomes the final audit; a test already fails if any table with `school_id` lacks RLS or if any table grants anything to PUBLIC.
- The three roles are created by a migration with SQL (`NOLOGIN`, no superuser, no BYPASSRLS), and the migration refuses to run if any of them can bypass RLS. On Neon they must never be created in the Console: Console roles join `neon_superuser`, which has BYPASSRLS (Neon "Manage roles" docs, checked 2026-10-12). Login and passwords are added per environment, outside git.
- Each transaction sets `app.school_id` and `app.user_id` with `set_config(..., true)` from the signed-in session (D-027). Policies read them through `app_current_school_id()` and `app_current_user_id()`, which turn the empty string a reused connection returns into NULL (tested on PostgreSQL 17.11, 2026-10-12), so a connection without context sees nothing instead of failing.
- **Reason:** writing every module as a role that skips RLS and switching RLS on at the end would hide missing policies until the security gate.
- **Rejected:** RLS added only at item 12.

### D-138. One parent account across schools, with the parent's consent (Chidimma, 2026-10-12; amends D-044)
- A parent account can be linked to several schools, one membership per school. Every other account stays in one school at most: the super admin in none; school admins, reviewers, teachers and students in one.
- **Link request (option 2A):** when a school adds a parent whose email already belongs to a parent account, no second account is made. The school's request waits in its own link-request record, which holds only the email the school typed (built with the guardians table, migration 4), and the parent accepts or declines after signing in. The school gets the same response for every email, so it never learns whether someone already uses SchoolFlow, and it cannot see the account until the parent accepts. Requests expire after 14 days. The membership is created only when the parent accepts: the database lets only the parent add a parent membership for an account that is already linked to another school (memberships are `active` or `paused`; there is no `invited` membership, so a school's own data never hints that an email already had an account).
- **Shared accounts:** once an account has active or paused links in more than one school, only the parent changes its email, username and password (Forgot password). No school can reset it, issue a temporary password, sign it out of all devices or deactivate it; each school can pause or remove its own link. Enforced in the database as well as the API.
- **Each school sees only its own part:** RLS stays one school per transaction; the parent's pages read each linked school in turn and group children by school. Per-school guardian details (relationship, phone) live in each school's guardian record.
- **Notices and emails name the school:** a school label on every notice; the school name as sender (D-079) and at the start of the subject.
- **Staff who are also parents (option 3A):** not in the MVP. An email that belongs to a staff or student account cannot be linked as a parent. The schema allows switching it on later without moving data (one non-parent membership per account; the "parent or staff" rule is one database trigger). Kept in MEMORY.md as a possible future upgrade (option 3B).
- **Rejected:** telling a school "this email already has an account" (option 2B: any school could check whether a person, and so their children, uses another SchoolFlow school); one account across schools for every role with a school switcher (more work and new screens).

### D-139. Pupils' names: surname, first name, other names (Chidimma, 2026-10-13)
- The `students` table stores `surname`, `first_name` and `other_names` (optional). Class lists and broadsheets sort by surname, report cards can print the surname first, the verify page masks reliably ("Chuk*** O." from first name and surname), and it matches how Nigerian schools and WAEC/NECO record pupils. The CSV import template gets three name columns.
- Staff and parent accounts keep one `full_name` (the design's "Full name").
- **Rejected:** one "Name" box for pupils, as the Add student design shows (sorting and masking would have to guess the surname). Listed under approved differences from the design.

### D-140. Parents with an email are always added by link request (Chidimma, 2026-10-13; completes D-138 option 2A)
- When a school adds a parent with an email, the only login method is the link request: an existing account accepts after signing in, and a new person sets a password from the same emailed link. The school sees "Waiting for the parent" either way. A temporary password slip is offered only for parents without an email.
- **Reason:** a slip cannot be made for an email that already has an account, so offering slips to parents with an email would tell the school whether the email already uses SchoolFlow, which D-138 option 2A rules out.
- **Rejected:** slips for parents with an email.

### D-141. How the grading set-up is stored (2026-10-13; reading of SPEC F08)
- `grade_bands` (BUILD_PROMPT's "grading_scales"): one row per band per level (grade, minimum, maximum, remark). A level's bands cover 0 to 100 with no gaps or overlaps, checked at commit so a school can replace all bands in one save.
- `remark_bands`: suggested class teacher comments for an average range (F22 rule 3), per level, 1 to 3 comments per band ("2 or 3 suggestion chips"), also covering 0 to 100. The spec gives no default wording, so schools write their own until Chidimma approves defaults.
- `assessment_structures`: one per level per term, holding the assessment mode as well as `locked_at`, because AC08.6 makes a mode change wait for the next term like a structure change. Once locked (first score or rating saved), mode, components and the lock itself cannot change. `school_levels.assessment_mode` stays the school's choice for future terms.
- `school_settings`: a new one-row-per-school table for the pass mark (1 to 99, default 40) and later school-level settings, so the built `schools` table is not changed. A value like 40.5 is refused by the API's whole-number check (the database column would round it).
- Defaults from SPEC F08 live in `backend/src/schoolflow_api/grading/defaults.py`; a new school gets a copy during set-up (service layer, later).

### D-142. Approving a sheet nobody reviewed (Chidimma, 2026-10-13)
- A school admin (not the submitter) may approve a Submitted or Resubmitted sheet directly only when no reviewer's scope covers it (department, subject or class). Where a reviewer exists, review is never skipped. Fits small schools such as BSA (demo step 32) that have no HODs.
- **Rejected:** admins may always skip review; admins must mark reviewed first (two clicks for the same effect).

### D-143. When a changed score needs a reason (Chidimma, 2026-10-13)
- While a sheet is a first draft, teachers fix their own entries freely; the audit trail still keeps old and new values. Once the sheet has been submitted at least once (Returned for correction) or is a reopened revision, every change to a saved score needs a reason.
- **Rejected:** a reason for every change of a saved score, even in the first draft (many reasons for routine typing).
- **Built (migrations 11 to 13; approved CHANGE 2026-10-13):** the same rule applies to skill ratings. A reason counts only when the change gives it: the reason already stored, left out or repeated word for word, counts as none. A reason is never edited on its own, without a change.

### D-144. Staff who also teach: teaching comes from assignments (Chidimma, 2026-10-13)
- School admins and reviewers can also be given teacher assignments: subjects in an arm, a form class (with "Teaches all subjects") or a class assistant place. On those sheets they act as teachers; they have no power over other sheets. Separation of duties still applies (D-052), which is what AT-14.3 tests.
- Built as a CHANGE: the login rule for `teacher_assignments` and `class_assistants` accepts the roles teacher, school admin and reviewer; permission checks for teaching actions (9.2) use assignments, not only the teacher role.
- **Rejected:** strict roles, where a principal or HOD who teaches needs a separate teacher account.

### D-145. How skill ratings are stored (2026-10-13; reading of SPEC F26 and the approved CHANGE "Rating sheets join the sheet workflow")
- `learning_areas` per level (a name once per level, only for levels that are on) and `skills` per area (a name once per area, optional description, retired rather than deleted). Defaults live in `backend/src/schoolflow_api/ratings/defaults.py` and follow SPEC F26 rule 1 and AT-30.1: ten areas, including Pre-science and Handwriting. `design/NAVIGATION_AND_SETTINGS.md` lists eight; on behaviour the spec wins. No document gives sample skills for Pre-science or Handwriting, so schools add their own until Chidimma approves defaults.
- Areas are given to classes (`class_learning_areas`, the design's "Assign to classes"), only to classes of the area's level. An area stays with a class while the class has a rating sheet or a teacher for it, as a subject stays with an arm.
- One `rating_scales` row per school with its `rating_scale_points`, best point first, each with a word, a code shaped like a grade code (E, VG, NI) and an optional description. Exactly one point is the attention point, checked at commit so a school can move it in one save; "at or below" means that point and every point after it.
- Rating sheets are `result_sheets` rows for a learning area: one per area per arm per term, only for an area of the arm's class, on a Skill ratings structure. A teacher gets an area through a learning area row in `teacher_assignments`, or through "Teaches all subjects", which covers every area of the class except one given to a specialist.
- `skill_ratings` follow the score rules: locked once submitted, a reason after a return or reopen (D-143), removed only in the first draft, an author on each. Only active skills are rated, and submitting needs every pupil of the arm rated on every active skill of the area (AC26.2). The first rating locks the level's structure for the term (AT-30.2).
- `area_comments`: one optional comment per pupil per rating sheet, up to 300 characters, locked once submitted; no reason is asked for before then.
- Review: a reviewer scope that names only a class covers that class's rating sheets; department and subject scopes cover score sheets only. D-142 applies unchanged.

### D-146. Class sections after publication work like score sheets (Chidimma, 2026-10-14; SPEC v0.5.5)
- A class's form teacher sections become Published when the class is published. To correct them, a school admin reopens them with a reason, which starts a new revision; the form teacher edits and submits again, as with a reopened sheet. Every move (submit, return, publish, reopen) is kept in a history that never changes.
- **Rejected:** publication only locks the sections, with corrections designed later with the correction queue (item 8).

### D-147. Students needing attention entries are built with publication (Chidimma, 2026-10-14)
- `attention_entries` moves from BUILD_PROMPT 9.1 item 6b to item 7, next to `report_documents`: both are written inside the publish and republish transaction from the same snapshot (BUILD_PROMPT 9.2 j2), with the results engine's totals, grades and averages.
- **Rejected:** creating the table in 6b and filling it later (its shape depends on the snapshot that item 7 defines).

### D-148. How the form teacher's class sections are stored (2026-10-14; reading of SPEC F22, F10 and section 8)
- `class_report_sections`: one row per arm per term with the status (Open, Submitted, Returned, Published), the revision, the comment that came with the last move, and times school opened (once for the class, 1 to 366). Only the arm's form or class teacher submits, never an assistant; a return needs a comment; a reopen needs a reason. `class_section_actions` keeps every move and is written only by the database.
- `student_term_entries`: one row per pupil (enrolment) per section with the form or class teacher's comment, the head's comment (each up to 300 characters) and times present, which never exceeds times school opened (checked from both sides). Teacher fields change only while the sections are Open or Returned; the head's comment, entered on the publish screen (F10), changes until the class is published. Entries are never deleted; a field is cleared instead.
- `student_trait_ratings`: one rating per pupil per trait, linked to the school's own trait (new ratings only for active traits) and to its 1 to 5 key; locked with the teacher fields.
- Whether every pupil is complete depends on the blocks the active template shows (F10), so that check comes with templates (item 7) and the publish step. The database checks who moves the sections, the locks and the numbers, and records the author of every entry and rating from the signed-in user.

### D-149. A report's QR code is kept on the report document (Chidimma, 2026-10-14)
- PDFs are regenerated from the snapshot (D-058) and must print the same QR code each time, which its hash alone cannot give back. So the plain code is stored on the report document, which only that school's users can read (it is printed on the card anyway). `verification_tokens` keeps only the SHA-256 hash (D-073), and the verification role can only call the lookup function, never read the tables.
- **Rejected:** deriving the code from the server's secret key (never stored, but changing that key would make newly printed QR codes fail unless every old key were kept).

### D-150. How report templates, report documents, verification and attention entries are stored (2026-10-14; reading of SPEC F11 to F13, F23, D-058, D-061, D-071 to D-077, D-147)
- `report_templates`: each save is a new version for its level, numbered by the database; versions are never changed or deleted, so a published report keeps the version it was issued with; the newest version is the one in use. The style and the settings (JSON, checked against the API's schema, D-061) are stored per version; no templates for a level that is off.
- `report_documents`: one row per pupil (enrolment) per term per revision, with the snapshot (JSON), its SHA-256 hash (worked out by the database from the stored snapshot, so it always matches), the template version, the calculation version, the report ID, the verification code (D-149), the masked name for the verify page (D-074, worked out by the database from the pupil's names) and the status. A report is made only when every sheet of the class is published and its template is for the pupil's level. A new revision keeps the report ID and marks the previous Valid revision Superseded; revoking needs a reason; nothing else ever changes, and reports are never deleted (AC11.1).
- `verification_tokens`: written only by the database when a report is published: the code's SHA-256 hash, one per revision. `verify_report()` takes the code as typed (lowercase, spaces and missing dashes accepted, D-072) and returns only school, masked name, session, term, status, revision, report ID, publication date and whether a newer revision exists; it ignores level switches and school suspension (D-075). It is the only thing the verification role can use.
- `attention_entries`: written in the publish transaction, never changed: one row per finding, linked to the report revision it came from: a subject below the pass mark (score, grade, pass mark, subject teacher), a skill at or below the attention point (the rating word at publication), and one summary row per pupil (number failed, average) for the By student view. Lists read only the rows of each pupil's current Valid report, so a republish replaces them without deleting history (AT-23.1).
- The report ID rule (AT-16.2 shows `GMC-2627-T1-JSS1A-014`) is set with publication in 9.2; the database only checks its shape and keeps it the same across revisions.

### D-151. A correction ticket links to the report revision that fixed it (Chidimma, 2026-10-14)
- When the school resolves a ticket after a correction, the ticket links the pupil's newer report revision for that term, which is what the parent sees ("Revision 2 ... new code") and what AC15.1 asks the ticket to show. The reopen of the subject sheet stays as built; its reason can name the ticket ("Raised by parent in CR-0012", as the design shows).
- **Rejected:** also storing the ticket on the reopened sheet and its revision rows (a CHANGE to the item 6 tables for little gain).

### D-152. How correction requests and uploaded files are stored (2026-10-14; reading of SPEC F15, section 8, D-055 to D-057 and the Corrections and ReportView designs)
- `files` (D-057): one row per uploaded file with its school, purpose (logo, signature, stamp, correction attachment), type (PNG, JPEG or WebP; PDF only for attachments; never SVG), size (up to 1 MB for images, 4 MB for attachments), SHA-256, random storage path under `schools/{school_id}/`, original name (a label only) and uploader. Rows never change. Content checks (magic bytes, Pillow re-save) belong to the upload code. The platform role can store and read logos only (school creation sets the logo), never other files.
- `correction_requests`: numbered per school (shown as CR-0012), about one Valid published report and optionally one subject or learning area on it (none means the whole report), with an issue type (A score looks wrong, A name or detail is wrong, Something else) and an explanation. The requester is the signed-in user with a role the permission matrix allows (school admins, reviewers, teachers, parents; never students); a parent only for their own linked wards. Refused when the school's Correction queue is off.
- Statuses follow SPEC section 8: Open, Investigating, then Resolved, Rejected or Needs more information, which goes back to Investigating when the requester replies (only the requester). Rejecting, asking for more information, resolving and replying each need a message, which comes with the move and is never edited afterwards. Resolving may link the pupil's newer, Valid report revision (D-151). `correction_events` keeps the timeline and is written only by the database.
- `correction_attachments`: one optional attachment per request (F15: "optional attachment"), added by the requester while the request is Open or Needs more information; never changed, so the evidence stays as sent.

### D-153. A fourth database role, app_sender, sends the emails (Chidimma, 2026-10-14; adds to D-137)
- The background email sender logs in as `app_sender`, made by migration with SQL like the other three (no RLS bypass, checked). It reads the email outbox of every school, including the template data it needs to write each email, and marks emails sent, retried or failed. It reads no other table.
- **Rejected:** sending as `app_platform` (the platform role would then read every email's template data, which it otherwise never needs).

### D-154. How notices and the email outbox are stored (2026-10-14; reading of SPEC F17, F18, D-080 to D-086)
- `notices`: school, title, plain-text body, kind (manual or system), pinned, status (Published, Archived), author. Only a school admin posts or edits a manual notice; system notices (results published, invoice paid) may have no signed-in author (a payment webhook) and their text never changes; archiving is final. `notice_audiences` keeps what the admin chose (everyone, roles, classes); `notice_recipients` the people worked out at posting, each a member of the notice's school (AC17.2); `notice_reads` one mark per person, made only by that person. Audiences, recipients and reads never change.
- `email_outbox`: type, address, template, template data (no password, token, secret link or score keys, checked by the database), priority, status (Queued, Sent, Failed), up to 5 attempts, next attempt, cleaned last error, a unique idempotency key (one email per recipient per event, AC18.1), provider message id. Queued becomes Sent (with proof), is retried (one more attempt) or Failed; Failed can be queued again (the super admin's Retry); Sent is final; the content never changes. School users queue their school's emails and see status only; the platform queues platform emails and sees every email's status; only `app_sender` reads template data. `school_id` is empty for platform emails.
- The 95-a-day limit and the order of sending (priority, then oldest) belong to the sender (9.2); the database keeps each email's state honest.

### D-155. How billing is stored (2026-10-15; reading of SPEC F19, D-087 to D-097)
- `pricing_versions` and `pricing_tiers`: each save of the pricing table is a new version, numbered by the database, with its tiers (name, minimum, maximum or open-ended, price in kobo). At commit a version's tiers start at 1, follow on with no gaps or overlaps, and only the last is open-ended (AC19.1). Versions and tiers never change (AC19.5). Only the platform writes them; school users may read them (projected next-term cost).
- `school_subscriptions`: one per school: billing on or off (free pilot) and the status (Free pilot, Active, Due, Overdue, Suspended), written by the platform.
- `invoices`: one term invoice per school per term (plus adjustment invoices), with the snapshot of D-091 in kobo. The database checks the arithmetic: the amount is students times rate, or less exactly when the cliff cap applied. Only the status moves: Unpaid to Paid (only with a succeeded payment of exactly the invoice amount) or Void (with a reason); Paid and Void are final; nothing else changes.
- `payments`: a school admin starts a payment for an unpaid invoice of their school; the database copies the amount from the invoice (never from the request) and fixes the currency at NGN. Only the platform's worker marks it Succeeded (with the verified time and gateway reference, or a note for a manual payment) or Failed; one succeeded payment per invoice; a numbered receipt goes with success.
- `payment_events`: the raw log of signature-verified webhook events, one row per gateway event id (duplicates refused, AC19.7), platform only; only its processing columns change.

### D-156. The audit log and the final database audit (2026-10-15; reading of SPEC F11, BUILD_PROMPT 9.1 items 11 and 12)
- `audit_events`: actor, role at the time, action (`area.action`), target table and id, old and new values, reason, revision and time; school events carry the school, platform events none. Rows are written by the app in the same transaction as the change and never change or get deleted, even by the owner; they never hold password, token or hash keys.
- Item 12 is a test file that checks the whole database: every table has row-level security except the listed platform-level tables, no app role owns or can create tables, every function that runs as the owner fixes its search path and is not open to everyone, and no app role can delete from or rewrite the history and snapshot tables.

### D-157. Billing and audit defaults chosen while building migration 18 (2026-10-15; Chidimma asked for defaults instead of questions)
- A voided term invoice frees its term, so the super admin can issue a corrected one; only one live term invoice per school per term.
- An invoice's plan and rate must be a plan of the pricing version it names (same name and price), so a typo cannot invent a price.
- Receipt numbers are platform-wide and numbered by the database: `SF-RCPT-000001`. Our payment reference is 6 to 64 letters, digits or dashes; Paystack is the only gateway in the MVP.
- Subscriptions are written only by the platform role (grants), with the five SPEC statuses.
- `app_current_user_is_super_admin()` runs as the owner (search path fixed, not open to everyone) so the rules can read the super admin flag whatever the caller can see.
- Audit roles are the six membership roles plus `super_admin` and `system` (webhooks, scheduled jobs). Rows cannot be truncated either.
- `platform_settings` joins the pricing tables and the permission tables on the short list of platform-level tables without row-level security: they hold no school rows and grants keep them read-only for schools.

### D-158. The API core (2026-10-15; reading of BUILD_PROMPT 9.2a, D-015, D-016, D-020, D-021, D-042, D-124, D-126)
- Errors: RFC 9457 `application/problem+json` with `type`, `title`, `status`, `request_id`, and `detail`, `code` or `errors` when useful. Validation errors list only where and why (never the values sent). Database refusals log only the SQLSTATE and our rule name and answer 409 with that name as `code` (403 for a permission refusal, 503 when the database is unreachable, 500 otherwise). A crash answers a plain 500.
- Every request gets a fresh request ID (a caller's `X-Request-ID` is ignored). Headers on every response: `nosniff`, `DENY` framing, `no-referrer`, a `default-src 'none'` content security policy, same-origin resource policy, `no-store`, and HSTS outside local. No CORS at all (same domain, D-015).
- `/api/v1/docs` and `/api/v1/openapi.json` exist only when `APP_ENV=local`. If the settings cannot be read, the app treats itself as production (no docs, HSTS on) rather than crash at import; database routes then fail at request time. (The Docker smoke test starts the image without settings; making start-up fail fast there needs a CHANGE to CI, proposed separately.)
- Logs: one JSON line per event on standard output; keys for passwords, tokens, cookies, sessions, emails, phones, names and scores are redacted, emails inside text become `[email]`; exceptions are logged by type and stack, never by message; the access log records the route template, never the real path or query.
- Database session per request: one transaction, committed before the response (`Depends(get_db, scope="function")`, FastAPI docs checked 2026-10-15), rolled back on error.
- Rate limits: fixed windows counted by `rate_limit_hit()` (migration 19) on an HMAC of the key, each hit in its own short transaction so a failed request still counts; 429 with `Retry-After`. The client IP comes only from `x-vercel-forwarded-for` outside local (Vercel overwrites it to prevent spoofing; vercel.com/docs/headers/request-headers, checked 2026-10-15). `rate_limit_forget_old()` clears day-old buckets (daily cron).

### D-159. Login, sessions and passwords (2026-10-21; reading of BUILD_PROMPT 9.2b, D-033 to D-042, D-081; defaults chosen while building)
- Before anyone is signed in, row-level security shows `app_user` nothing. Migration 20 adds owner-run functions (search path fixed, callable only by `app_user`) that each do one job: find the account a login names (inactive and not-yet-activated accounts are not found), find a live session's account, use up a link, queue a reset email, queue the "password changed" email, show an active school's code, name and colour. `login_throttles` (keyed hashes only) has RLS on with no policies.
- **Argon2id cost:** OWASP's first setting (46 MiB, 1 pass, 1 lane) instead of pwdlib's defaults (64 MiB, 3 passes, 4 lanes), which took about 2 seconds a check on the development machine. Hashes upgrade at the next login if the cost is raised; measure on Vercel at the first staging deploy.
- **Common passwords:** the 9,126 entries of 10 or more characters from SecLists' `100k-most-used-passwords-NCSC.txt` (MIT licence, taken 2026-10-21), bundled in `auth/common_passwords.txt`. Maximum length 128. A new password must differ from the current one (D-134 "Different from your temporary password").
- **One generic answer:** wrong school code, name or password, deactivated, not activated, expired temporary password and throttled all answer 401 `login_failed` ("That login didn't work. Check your details and try again.") after exactly one password check (a dummy hash when no account matched). The paused message (403 `school_paused`) comes only after a correct password, for a suspended school or a paused link to the school.
- **Throttling:** 5 failures free, then 30 s, 1 min, 5 min and 15 min locks, counted per account (so the email and the username share one count) or per typed name when no account matched; cleared by a success; a day without failures starts again. Failed logins are answered as a response, not raised, so the count commits. Per IP: 300 logins per 15 minutes (a school computer lab shares one address), 30 link uses, 10 forgot requests per 15 minutes, 60 school-page lookups a minute; forgot password also sends at most 3 emails an hour per address (silently, same answer).
- **Cookies:** `__Host-sf_session` (HttpOnly) and `__Host-sf_csrf` (readable by our pages), both `Secure`, `SameSite=Lax`, `Path=/`, lasting the session's lifetime. The CSRF token is an HMAC of the session token with its own label, so a token from another session never matches; every state change needs it in `X-CSRF-Token`, and any request with an `Origin` from another site is refused (`csrf_failed`), login included. No CSRF endpoint is needed.
- **Sessions:** refresh swaps the token (absolute end unchanged); change password keeps this session with a new token and ends the others; activation and reset end every session and start a new one (the person is logged in); logout and logout-all delete rows. `last_seen_at` is written at most once a minute.
- **Forgot password** answers 202 with the same text for any input and queues `password_reset` (priority 1, template data `user_id` and `full_name` only) for an active, non-student account with a verified email; the sender makes the link at send time (D-081, sender module). Emails carry the school when the account has exactly one.
- **School login link:** `GET /auth/schools/{code}/public` returns code, name and colour of an active school (404 otherwise); `logo_url` stays empty until uploads (9.2e).
- **Audit:** a self-service password change writes `accounts.password_change` in the current school; the super admin's own change is logged in the JSON log only (`app_user` cannot write platform audit rows).

### D-160. The authorization chain (2026-10-21; reading of BUILD_PROMPT 9.2c, D-018, D-047, D-049 to D-052)
- Dependencies in `authz/deps.py`: `current_session` (cookie, CSRF and Origin on changes, live, not idle, account active; the database now works for the user), `current_principal` (membership chosen, membership and school active; the database now works for the school), `require(permission, feature=...)` (temporary password changed, 403 `password_change_required`; feature on, 404 `feature_disabled`; permission, 403 `permission_denied`). In routes: `ensure_level_enabled()` (404 `level_disabled`), `found()` (404 for a record the caller cannot see, the same as one that does not exist), `require_status()` (409 `wrong_status`) and `require_someone_else()` (403 `separation_of_duties`). The database checks scope, workflow and duties again.
- **Parents in several schools (D-138):** the first active membership by default; an `X-School-Id` header may name another of the person's own memberships, anything else is 404. The school id still comes from a membership, never from data the request supplies about other schools.
- **Public routes** are one explicit list (`PUBLIC_ROUTES`): health, ready, login, the school login page, activate, forgot and reset. Logout and logout-all need only a session (so a paused person can still log out); every other route needs the full chain. A test calls every route the app serves without a session and requires 401 `not_signed_in` from all but that list (FastAPI 0.143 keeps included routers nested, so the check reads the app's OpenAPI description instead of `app.routes`).


### D-161. The super admin's platform module (2026-10-22; reading of BUILD_PROMPT 9.2d, SPEC F03 rule 5, F24, F25, D-051; defaults chosen while building)
- **Two sessions per platform request:** the chain checks the super admin through `app_user` (the session cookie), then the work runs through a second connection as `app_platform` (`DATABASE_URL_PLATFORM`, `platform/deps.py`), which refuses anyone who is not the super admin even before the permission check. `DATABASE_URL_PLATFORM` is optional in settings for now, and the platform pages answer 503 without it; making it required outside local needs a CHANGE (an existing settings test builds staging settings without it).
- **Migration 21:** owner-run functions callable only by `app_platform`, returning numbers or names, never records: `platform_school_usage` (active pupils, active staff, parents, valid published reports, last audited activity), `platform_unpublished_classes` (F25 rule 5's confirmation), `platform_username_taken` and `platform_email_taken` (usernames and emails are platform-wide, D-033, but the platform role cannot see teachers, parents or pupils).
- **Create school** makes the school, six features, four level rows from the school type (Nursery on Skill ratings, the others on Scores; head's title "Head teacher" for Nursery and Primary, "Principal" for Secondary), the subscription (billing on is Active, otherwise Free pilot), the principal (id made in Python, no password) and two queued emails: `activation` (user id, name, username, school code and name) and `school_setup` (school name, code, login path). The sender makes the activation link at send time (D-081). A taken code, username or email answers 409 with a field error (`code_taken`, `username_taken`, `email_taken`) before anything is written. Codes are uppercased before the format check, so `gmc` means GMC. The logo arrives with uploads (9.2e) and the school's grading defaults with the grading module (D-141).
- **School events carry the school:** every platform action on a school writes an audit event with that school's id and `super_admin` as the role, so its Activity tab lists events by the super admin and the system; settings changes carry no school. A suspension's reason is stored in the audit event (`schools` has no reason column). Changing the code needs `confirm: true` (409 `confirmation_needed` first, with the warning text).
- **Levels:** the three toggles (Secondary sets Junior and Senior together); all off is refused (422 `at_least_one_level`, before the commit-time database rule); turning a level off while the active term has unpublished sheets at it needs `confirm: true`, and the 409 names the classes; the school type is worked out from the toggles (a preset or Custom).
- **Login support** finds the person among the school's admins first (404 otherwise) and reaches nobody else: a teacher, parent, pupil or another school's admin is not found (AT-29.2). Changing an admin's email clears `email_verified_at` (the next link verifies it). Temporary passwords are four words from EFF's short word list 1 (CC BY 3.0, `auth/temporary_words.txt`, about 41 bits), shown once, valid 7 days, end every session, and are never written to the audit. Make principal clears the old principal first (one per school).
- **Platform settings:** tabs General (platform name "SchoolFlow", support email and phone), Email (sender name, reply-to), Billing (grace 14 days, invoice due 14 days, fees paid by the platform, cliff protection on: SPEC section 12) and Security (additional admins 2, 0 to 10); stored per key in `platform_settings`, defaults for missing keys, a partial change validated as a whole, unknown keys refused, each change audited with before and after. School defaults, the logo, session length and two-factor login come with their own modules.
- **Logs:** audit log filtered by school, action and person; email log with status columns only (never template data, D-083); payments list; all newest first, 50 a page (at most 200).


### D-162. A school sets itself up (2026-10-22; reading of BUILD_PROMPT 9.2e first part, SPEC F03, F04, F08 rule 0, F12 rule 0, F25; defaults chosen while building)
- **9.2e is built in two parts:** this one (settings, levels, calendar, structure, additional admins, login support) and then people (staff, pupils with CSV import, parents and link requests, assignments, learning areas and skills, uploads).
- **Migration 22:** `app_user` may update `schools` email, phone, address, city, state, country, colour and logo, and `school_levels` assessment mode and head's title, in its own school only; a trigger requires the signed-in person to be an active school admin of that school (the platform role and the owner are not affected). Name, code, status, school type and `enabled` stay the super admin's.
- **Assessment mode:** any level that is on may use Scores or Skill ratings (F08 rule 0). Changing it updates the level's setting at once; the active term's structure takes the new mode only while it is unlocked, otherwise the answer says it applies from next term (AC08.6).
- **Calendar:** session names like 2026/2027 (two years in a row); sessions never overlap; terms 1 to 3 sit inside their session's dates (422 `term_outside_session`) and never overlap each other (409 `terms_overlap`); activating a term deactivates the previous one (AC04.1). Everyone in the school reads the calendar, classes, departments and subjects; school admins change them.
- **Names:** a name already used (classes, arms, departments, subjects, sessions, term numbers; compared without capitals) answers 409 `name_taken`. Deleting something still in use answers 409 with the database rule's name. Ids from another school are not found (404).
- **Additional admins:** only the principal adds (login method: activation email, which needs an email, or a temporary password slip shown once) and removes them; the limit comes from Platform settings (Security, default 2) and is refused with "You can add up to {n} school admins." (409 `admin_limit`). A taken username or email answers 409 `username_taken` or `email_taken`. Removing an admin ends their sessions and deletes their link to the school; the account stays.
- **Login support** (`/school/people/{id}/...`): any school admin for reviewers, teachers, parents and pupils; only the principal for additional admins; nobody in the school for the principal or for themselves (409 `own_account`); an account linked to another school is refused (403 `shared_account`, D-138). Audit actions are `school_admins.*` for admins and `users.*` for everyone else; temporary passwords are never audited.
- **Shared helpers:** `audit/log.write_audit()` and `emails/queue.queue_email()` for new modules. The platform module (D-161) still has its own copies; moving it onto these is a small refactor for a later CHANGE.


### D-163. Staff, assignments and uploads (2026-10-22; reading of BUILD_PROMPT 9.2e part 2a, SPEC F03, F06, D-055 to D-059, D-144; defaults chosen while building)
- **9.2e part 2 is split again:** 2a staff and uploads (this), 2b pupils and parents. Learning areas, skills and the rating scale move to 9.2f with the rest of the grading set-up.
- **Staff accounts:** `/school/staff` creates teachers and reviewers only (school admins on the admins page, parents and pupils on their own pages), by activation email or a slip shown once; names and emails are edited there too (a new email must be verified again). Everyone in the school can list staff and see who teaches what.
- **Assignments** (`assignments.manage`): one route for a subject, a learning area or the form teacher row (exactly one kind; "Teaches all subjects" only for the form teacher), assistants per arm, reviewer scopes (a department, or subjects and/or classes). Ids are looked up in the school first (404 for another school's), an arm at a level that is off is refused (404 `level_disabled`), and the database's own rules (one teacher per subject per arm, only subjects the arm takes, one form teacher per arm and per teacher, staff only, at most two assistants, reviewers only) come back as 409 with the rule's name.
- **Uploads** (`POST /school/files`, `school.settings`): logo, signature or stamp; the type comes from the first bytes (PNG, JPEG, WebP; SVG, PDF and renamed files refused with 415 `unsupported_file`), 1 MB at most (413 `file_too_large`), Pillow opens it (broken files and images over 40 million pixels refused), turns it upright, shrinks it to 1200 pixels on the longer side and saves a new image from the pixels only, so EXIF and GPS data are gone. The row is written first and the bytes stored after, so a storage failure rolls the row back. A logo becomes the school's logo at once; signatures and stamps are picked in the report template.
- **Downloads** (`GET /files/{id}`): the school's own people, full chain, `Cache-Control: private, no-cache` and an ETag (304 when unchanged). Correction attachments are not served here; the correction module serves them with its own rules.
- **Storage:** `FileStorage` with a local folder (`backend/.local-storage/`, now git-ignored) on your machine and in tests; outside local the upload and download routes answer 503 until the Vercel Blob store is connected with the first staging deploy of uploads. The public school logo for the login page (`/auth/schools/{code}/logo`) is a new public route, so it waits for a CHANGE (it adds to the public route list).


### D-164. Pupils, parents and link requests (2026-10-22; reading of BUILD_PROMPT 9.2e part 2b, SPEC F03 rules 4, 8 and 9, F05, F07, D-081, D-138 to D-140; defaults chosen while building)
- **Pupils:** three name fields (D-139), admission numbers unique in the school whatever the capitals (409 `admission_number_taken`). Enrolling uses the active term's session (409 `no_active_term` when no term is active; a pupil may be registered without an arm) and gives the arm's subjects, which can then be changed per pupil (only subjects the arm takes, refused by the database otherwise). Moving arms ends the current enrolment the same day and starts a new one with the new arm's subjects, so history stays. Status Active, Withdrawn or Graduated. Everyone in the school can search pupils (name, other names, admission number; arm; status); school admins change them.
- **Pupil logins:** a username unique in the school (another school may reuse it, D-033) and a four-word slip shown once; one login per pupil (409 `already_has_login`).
- **CSV import:** columns surname, first name, other names, admission number, gender, date of birth, house (any order; the template gives them), UTF-8, 1 MB and 1,000 rows at most, for one arm of the active session. The same file is previewed (each row's problems: field errors, an admission number already in the school, or twice in the file) and committed all or nothing (422 `import_has_errors`).
- **Parents:** a guardian record has one or more wards with the relationship. A parent with an email is always added by a link request (D-140); the school's side never looks the email up, so the answer is identical whether it is new, another school's parent or a teacher's (option 2A). The request is stored with a placeholder hash and a `parent_link_request` email is queued with only the request id, school name and guardian name; the sender (later module) makes the real link at send time (D-081) and decides what the email says (accept, set a password, or "please give the school another email" for a staff email). A slip is only for a parent without an email, and needs a username.
- **Migration 24:** the signed-in parent lists, accepts and declines requests sent to their own verified email through owner-run functions; accepting adds a parent membership made as the parent (the consent rule of migration 3) and links the guardian record. Staff, pupils, unverified or inactive accounts and anyone else's requests see nothing and get 404.
- **Not yet:** a brand-new person setting a password straight from the emailed link needs the sender and a new public route, so it comes with the email module as a CHANGE. Accepting is not written to the school's audit log (the request row records when).
- The school pauses, resumes or removes only its own parent link (removing unlinks the guardian record first; the account and other schools' links stay).


### D-165. The school's grading set-up (2026-10-22; reading of BUILD_PROMPT 9.2f, SPEC F08, F26 rules 1 and 2, D-141, D-145; defaults chosen while building)
- **Defaults are copied once, on first use:** the first request that opens a school's grading set-up (bands, traits, structures' suggestions aside, learning areas, the scale) copies the platform defaults in as the school's own rows: grading bands for all four levels (A1 to F9 for Secondary, A to F for Nursery and Primary), pass mark 40, the 13 traits and their 1 to 5 key, the five-point rating scale (attention point Needs improvement), and, when Nursery is on, the ten default learning areas with their sample skills. The `school_settings` row marks that the copy was made, so nothing deleted comes back. Audited as `grading.defaults`. (Copying at school creation would change the built platform module; this keeps it out of the way. Learning areas for a level switched on later are added by the school.)
- **Bands:** a level's grading bands are replaced as a whole set (unique grades) and must cover 0 to 100 with no gaps or overlaps (422 `bands_must_cover`, before the commit-time database rule); remark bands likewise, or none at all (D-141 has no default wording), 1 to 3 comments each. The pass mark is a whole number from 1 to 99.
- **Traits:** added (at the end of their domain), renamed, reordered, retired (never deleted here, because form teachers' ratings point at them); the 1 to 5 key is given whole.
- **Assessment structures:** read per level and term (the active term by default). An unsaved term shows a suggestion: the level's latest earlier structure, else CA1 20, CA2 20, Exam 60; a Skill ratings level has no components. Saving needs 1 to 8 components with unique labels adding up to exactly 100 (422 `structure_total` with the difference, AC08.2). If the term is locked (its first score or rating), the save goes into the next term (AC08.3), and with no next term the answer is 409 `no_next_term`. A structure takes the level's assessment mode when it is first saved.
- **Learning areas and skills:** per level (only levels that are on), unique names in a level and in an area; a rated skill is retired rather than deleted; classes take areas of their own level only (the database's rule name comes back as the code).
- **Rating scale:** one per school, 2 to 10 points, best first, unique codes, exactly one attention point (422 `one_attention_point`). Saving keeps existing points' ids position by position (ratings already given still point at them), adds new ones and removes surplus unused ones; each published report keeps the scale it was published with (AC26.4) through its snapshot.
### D-166. The results engine (2026-10-22; reading of BUILD_PROMPT 9.2g, SPEC F08 rule 7, F09, F16, AC08.1, AC08.5; defaults chosen while building)
- `results/engine.py` is pure Python (no database), version `CALCULATION_VERSION = "1.0"`, stored in each published snapshot (bump it when a rule changes a result).
- A subject total is the sum of the component scores (the maximums add up to 100, so this is the weighted total). It exists only when every column has a score within 0 and its maximum; otherwise the missing and out-of-range columns are listed by label and there is no total. Scores for columns outside the structure are ignored.
- Grades come from the level's bands (the first band containing the total). Positions are competition ranking: ties share a place and the next places are skipped (1st, 1st, 3rd); ties are judged on exact fractions, never on rounded averages. Averages are shown rounded half up to two places.
- Subject average, highest and lowest use complete totals only. A pupil's overall total, average and position need a total in every subject they take (they are listed as incomplete otherwise; publishing waits for complete sheets anyway). Pupils taking different numbers of subjects are compared by average. The class average is the average of the complete pupils' averages. "Below pass mark" means a total under the pass mark (the pass mark itself passes).
- `duplicates()` finds rows repeating the same key (ignoring capitals and spaces) for imports.
- Tests: worked examples from the spec, Hypothesis property tests (every total 0 to 100 has exactly one default grade; competition ranking for any class), 100% line and branch coverage.


### D-167. Score entry and import (2026-10-22; reading of BUILD_PROMPT 9.2h, SPEC F06 rule 3, F09, D-047, D-143, D-144; defaults chosen while building)
- **Assignments decide, not roles (D-144):** a person's sheets are the (arm, subject) pairs the `teacher_subjects` view gives them (subject assignments, and the form teacher who teaches all subjects) plus every subject of each arm they assist. Only school staff reach `/sheets` (parents and pupils get 403). Anyone else gets 404 for a sheet; school admins read every sheet of their school but enter scores only where they teach (403 `not_assigned`). Every route needs the Results feature (404 `feature_disabled`) and a level that is on (404 `level_disabled`).
- **My sheets** lists every pair in the active term, with its sheet's status or `not_started`; only levels on Scores (Skill ratings levels get rating sheets, 9.2h1). **Opening** (`POST /sheets`) makes the draft, or returns the existing one; when the term has no saved structure for the level, the suggested one (the latest earlier structure, else the platform default) is saved then (409 `use_rating_sheet` for a Skill ratings level).
- **The grid** shows the structure's columns and the arm's current pupils in the term's session who take the subject (pupils who moved out are no longer listed), each with total, grade, missing and out-of-range columns from the results engine, and counts (complete, missing, errors). Search and filters are on the page.
- **Saving** sends cells (pupil, column, whole number or none). Every cell is checked first (on the sheet, a column of the structure, 0 to the column's maximum; strings and decimals refused): any problem answers 422 `invalid_scores` with one error per cell and saves nothing. The same cell twice in one save: the last value wins. A change after a submission carries the save's reason (the database refuses one without, D-143); removing a score is only allowed in the first draft. Each save writes one `scores.save` audit event with the old and new value of every changed cell.
- **CSV:** the template has admission number, surname, first name and the column labels, filled with the current scores; an import uses exactly those columns, is previewed with each row's problems (not on the sheet, twice in the file, not a whole number, over the maximum) and committed all or nothing (422 `import_has_errors`); a blank cell leaves that score as it is; the error file returns the bad rows with an `errors` column; the export adds total and grade.
- Class names on sheets join the class and arm without a space ("JSS 1A"). (`/auth/me`'s form class joins them with a space; to align in a later tidy-up.)


### D-168. Rating sheets and the sheet workflow (2026-10-22; reading of BUILD_PROMPT 9.2h1 and 9.2i, SPEC F10, F26 rules 3 and 4, section 8, D-049, D-052, D-142; defaults chosen while building)
- **Split:** publishing needs the form teacher's class sections (9.2h2), so 9.2i is built in two parts: the moves now (submit, return, resubmit, review, approve), publication, reopen and revoke after 9.2h2.
- **Rating sheets** (`/rating-sheets`) mirror score sheets: one per learning area per arm per term, opened by the arm's teachers (the `teacher_subjects` view gives each teacher their areas; the class teacher who teaches all subjects gets every area the class takes) and assistants (every area of their arm's class); only levels on Skill ratings (409 `use_score_sheet` otherwise). The grid lists every current pupil of the arm against the area's active skills with the school's scale; saving ratings (a point per skill, or none to remove in the first draft) and comments (up to 300 characters) is checked first and all or nothing (422 `invalid_ratings`); after a submission a changed rating carries the save's reason.
- **Moves** (`/sheets/{id}/submit|return|review|approve`, for both kinds): submit by a teacher the sheet is assigned to (assistants 403 `assistants_cannot_submit`, school admins who do not teach it 403 `not_assigned`, anyone else 404; draft becomes submitted, returned becomes resubmitted; the database checks completeness). Return (comment required) and review by a reviewer whose scope covers the sheet, the same coverage rule as the database (a department covers its subjects; otherwise subject and class must match where given, so a class scope covers that class's rating sheets); outside the scope 404. Approve by a school admin (`sheets.approve`); the database refuses skipping a covering reviewer (D-142) and approving your own submission (D-052). Wrong status answers 409 `wrong_status`. Each move also writes an audit event (`sheets.<status>`) next to the database's approval action.
- **School admins do not return sheets** (SPEC section 8 and the permission matrix give returns to reviewers in scope); in a school with no reviewers, admins approve directly.
- **Queues:** `GET /reviews` lists the reviewer's sheets waiting for review in the active term (scope only); `GET /reviews/{id}` shows a sheet in scope, read only. `GET /school/sheets` (school admins) lists every sheet of the active term with its kind, status and whether a reviewer covers it.


### D-169. My class, the form teacher's tools (2026-10-22; reading of BUILD_PROMPT 9.2h2, SPEC F22, D-146, D-148; defaults chosen while building)
- **Who:** the arm's form (class) teacher and its assistants work in My class; school admins read any arm's My class and return submitted sections (`sheets.approve`), but enter nothing there (403 `not_assigned`); a teacher with no form class or assistant place gets 403 `not_form_teacher` for `/form-class` and 404 for an arm (AC22.1, AC22.2). Every route needs the Results feature and a level that is on.
- **Broadsheet:** for a Scores level, every current pupil of the arm against every subject the arm takes, with each sheet's status (`not_started` when there is none) and the results engine's subject totals, average and position, plus the class average; for a Skill ratings level, each learning area the class takes with its rating sheet's status.
- **Entries:** times school opened (1 to 366, never below a pupil's times present: 422 `opened_below_present`); per pupil a comment (up to 300 characters), times present (never above times opened, and opened must be set first: 422 `present_over_opened`) and trait ratings 1 to 5 on active traits only (422 `unknown_trait`); partial saves change only the fields sent. Suggested comments come from the remark band containing the pupil's average (from the current sheets). The section row is made on the first write. Each save writes an audit event; the database records the author on every entry and rating.
- **Submitting** the sections (the form teacher only; assistants 403 `assistants_cannot_submit`) does not check that every entry is complete: which blocks are required depends on the report template, so completeness is checked at publication (D-148). The class view reports counts (pupils, with a comment, with attendance) so the teacher can see what is missing. A school admin returns submitted sections with a comment (the database also refuses a return without one).
- **Preview** returns the pupil's report data (subjects with totals and grades, average, position, comment, traits, attendance with times absent) labelled "Preview, not published"; the rendered PDF comes with report templates.


### D-170. Report templates and publishing a class (2026-10-22; reading of BUILD_PROMPT 9.2i part 2 and 9.2k, SPEC F10, F12, F13, F17, F18, F23, D-058, D-061, D-072, D-148, D-149; defaults chosen while building)
- **Split:** publication is built in two pull requests: templates, readiness, the principal's comments, publish, revoke and the list of reports now; reopen and republish, the attention views and the audit timeline next.
- **Templates** (`/school/report-templates`): one versioned template per level that is on; each save is a new version (the database numbers it and keeps every version). The settings are checked against a fixed shape: the blocks in order with any hidden, every block listed once, the footer always last and never hidden; no setting can hide the report ID, revision, publication date or QR code, and unknown settings are refused (422). A Scores level gets a Score report card, a Skill ratings level a Skills report card; core styles only (Modern, Classic, Compact, Early Years). Until a school saves one, a level uses the defaults (Modern, or Early Years for Skills cards), and publishing saves the defaults as version 1 so every report points at a real version. Signature and stamp settings must name an uploaded file of the right kind (422 `unknown_file`). Saving needs `report_templates.manage` (school admins).
- **Readiness** (`GET /school/publications/{arm}`, `results.publish`): every subject someone in the arm takes (or every learning area of the class) has an approved sheet; for the blocks the template shows, the form teacher's sections are submitted and complete (comments, times school opened and times present, trait ratings for Score cards); the principal's comments are written for every pupil when the template shows them. Each problem is a plain sentence ("English Language: not started", "Principal's comments are missing for 3 students").
- **Principal's comments** (`PUT /school/publications/{arm}/principal-comments`, `results.principal_comments`): up to 300 characters each, pupils of that arm only (404 otherwise); the section row is made if needed.
- **Publishing** (`POST .../publish`) refuses with 409 `not_ready` and the problems; otherwise, in one transaction, the sheets and the section become Published and each pupil gets a report document whose snapshot freezes the school, term, class, pupil, template version and settings, calculation version, structure, grading bands and pass mark, subjects (scores by component, total, grade, remark, position, class average, highest, lowest), the summary, attendance, comments with the head's title, traits and the trait key (or, for Skills cards, the learning areas with ratings and comments and the rating scale).
- **Report ID:** school code, session years (2026/2027 gives 2627), term, class and arm without spaces, and the last part of the admission number, for example `GMC-2627-T1-JSS1A-014` (AT-16.2); if two pupils in the class share that last part, both use their full admission numbers. **No two pupils ever share a report ID** (Chidimma, 2026-10-23): if an ID is still in use, by a classmate or by another pupil of the school this term, it gets `-2`, `-3` and so on (IDs stay within 64 characters); a pupil who already has an ID this term keeps it in every revision, as the database requires. **Verification code:** 12 random Crockford Base32 characters as `XXXX-XXXX-XXXX` (D-072); the database stores only its hash for the public check.
- **Students needing attention** (F23) are recorded from the same snapshot: one entry per subject below the pass mark (with the subject teacher), one per skill at the scale's attention point or below, and one student entry with the number of such subjects or skills and the average.
- **Who is told:** one system notice for the class ("First Term results for JSS 1 are now available") with its recipients fixed at publication: the pupils' logins, their linked active parents, and the arm's teachers, assistants and covering reviewers; never other classes' families. When the Email notifications feature is on, one `results_published` email per pupil or parent with an email address, with the school, class, term and the login path only: no scores, grades or positions (F18).
- **Revoking** (`POST /school/reports/{id}/revoke`, `results.revoke`) needs a reason (1 to 500 characters), works only on a valid report (409 `wrong_status` otherwise) and writes an audit event. `GET /school/reports` lists reports, newest revision first, by arm or term.


### D-171. Reopening, republishing, Students needing attention and the audit timeline (2026-10-24; reading of BUILD_PROMPT 9.2i, 9.2j, 9.2j2, SPEC F10, F11, F23, section 8, D-147, D-170; defaults chosen while building)
- **Reopen** (`POST /school/publications/{arm}/reopen`, `results.reopen`, school admins): only after the class was published this term (409 `not_published`); the admin chooses sheets of that arm (each must be Published: 409 `wrong_status`; another arm's sheet 404) and/or the class sections, with a reason (1 to 500 characters); nothing chosen is 422 `nothing_to_reopen`. Each sheet becomes the next revision in Draft and the sections the next revision in Open; the database records the reason and history. An optional correction request must be one on a report of that arm and term (404 otherwise) that is still open, being investigated or waiting for information (409 otherwise); it is recorded in the audit event, and the corrections module resolves it later. Nothing tells teachers yet that their sheet was reopened (the notice board batch can add it).
- **Pupils keep their Valid reports** while a reopen is in progress: parents and the verify page see the old revision until the class is republished.
- **Republishing** uses the same publish route. Readiness lets parts that were not reopened stay Published; a reopened sheet must be approved again and reopened sections submitted again. A pupil gets a new revision only when their snapshot changed (for Score cards the class averages usually change everyone's); unchanged reports stay Valid with their verification codes, so printed QR codes keep working. The database supersedes the old revision and the report ID stays. When nothing changed, the sheets still become Published, no report, notice or email is made, and readiness then says "Already published". The notice reads "Updated First Term results for JSS 1 are now available" and goes to the pupils with new revisions, their active parents and the class's staff; emails carry `updated: true`. The audit action is `results.republish`.
- **Students needing attention** (`GET /attention`, `GET /attention/export.csv`; `attention.view`; Results feature): entries of Valid reports only. Views `by_subject` (default), `by_student`, `by_learning_area`; filters term (the active term by default), session, class, arm, subject, learning area, and teacher (school admins only: 403 `admins_only` for others). Scope: school admins everything; reviewers what their scope covers (the same rule as review); anyone who teaches their subjects or learning areas in their arms; form teachers and class assistants every entry of their arm. By student counts only the entries the viewer may see and shows the average and the "Average below pass mark" flag only to school admins and the arm's form teacher and assistants, so a subject teacher does not learn a pupil's overall result. CSV cells that start like a formula (`=`, `+`, `-`, `@`, tab, return) get a leading apostrophe. Dashboard counts come with the dashboard.
- **Audit timeline** (`GET /school/audit`, `audit.view`: school admins; the super admin gets 404 and uses `/platform/audit-log`): the school's events newest first with the actor's name and role, action, record, before and after values, reason and revision; filters area (the part before the dot), action, person, record and dates; pages of up to 200 with `has_more`. Events written in one transaction share a time, so their order within that moment is arbitrary.


### D-172. Report card HTML, public verification and the parent and student portal (2026-10-24; reading of BUILD_PROMPT 9.2k, 9.2l, 9.2m, SPEC F12, F13, F14, F26, D-058 to D-077, D-138; defaults chosen while building)
- **Report card HTML** (`reports/render.py`, `reports/html/`): built only from the snapshot and the report's own record (report ID, revision, publication date, verification code, status), with the template settings frozen in the snapshot, so a report always looks as issued. One Jinja2 file per block in the template's order, the footer always last. Autoescape on; light colours only; the accent must be a plain `#RRGGBB` (else the default); fonts named, never fetched; the QR is an inline segno SVG of `<APP_BASE_URL>/verify/<code>`; the logo, when the school has one, is an inline data URI. Skills cards have no totals, grades or positions (AC26.3). Labels follow NAVIGATION section 3 and the report card designs. The PDF is the same HTML through WeasyPrint (CHANGE 2026-10-24): `reports/pdf.py` loads it on first use, allows only `data:` resources, sets the creation date to the publication date and a fixed PDF identifier from the report ID and revision; downloads at `/me/reports/{id}/report.pdf` and `/school/reports/{id}/report.pdf`, named `<report ID>-revision-<n>.pdf`, never cached.
- **Staff:** `GET /school/reports/{id}/card.html` (`results.publish`) opens any report of the school, status in the footer; `GET /school/report-templates/{level}/preview.html` (`report_templates.manage`) shows the level's current template, or its defaults, with fictional data (the design's example pupil) marked "Preview, not published".
- **Public verification** (`GET /verify/{code}`, in `PUBLIC_ROUTES` and its pinned test): runs `verify_report()` on its own login (`DATABASE_URL_VERIFIER`, role `app_verifier`; 503 until set); returns status, school, masked name, session, term, report ID, revision, publication date and whether a newer revision exists; 404 `not_found` for an unknown code. 30 lookups per IP per minute, and 10 unknown codes per IP per minute; `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`; logs keep the first 4 characters only. The revoke reason is never shown.
- **Portal** (`/me/children`, `/me/students/{id}/reports`, `/me/reports/{id}`, `/me/reports/{id}/card.html`; parents and students only, others 403): a parent's children from every school where the link is active, the school is active and the Parent portal is on, grouped by school with name, code, colour and logo link, each with its class and latest Valid report (term, average, position, number in class, subjects); a student sees only themselves. To read another school's children the database context moves to that school (one the parent belongs to) for that query only; reports are read in the school chosen with `X-School-Id`. Reports list Valid and Superseded revisions; a revoked report is withdrawn (not listed, 404). The online view returns the snapshot's own data (without the logo's file id) plus status, revision, report ID and verification code. Report pages need the Parent portal switch (404 `feature_disabled` when off).


### D-173. Domain folders inside one `app/` package (Chidimma, 2026-10-25; CHANGE approved)
- **Why:** the backend had grown along two lines (tables grouped one way in 9.1, routes another way in 9.2), so a domain was often split across folders, and route files mixed HTTP, rules and SQL. Chidimma asked for the layout of her Paywork EscrowPro project.
- **Layout:** `backend/app/` holds `main.py`, `core/` (config, dependencies with the sign-in and permission chain, permissions, errors, middleware, rate limits, security, logs, schemas, the infrastructure tables), `db/` (base, session, the models list for Alembic), `platform/` (outside services: file storage, image cleaning, PDF, the email queue), `src/<domain>/` and `tests/` (`core/`, `database/`, `domains/`). Domains: health, auth, accounts, platform_admin (the super admin's pages, renamed so it does not clash with `app/platform`), schools, structure, staff, students, guardians, portal, grading, results, form_class, reports, publication, attention, verification, audit, files, emails, notices, corrections, billing. Each domain has `router.py` (thin), `services.py` (rules and SQL), `schemas.py`, `models.py` and `utils.py` where there is something to put in them, plus special files where needed (`results/engine.py`, `grading/defaults.py`, `reports/html/`).
- **Done in steps:** PR 1 moves every file (history kept with `git mv`) and changes imports only; later PRs split large route files into `router.py`, `services.py` and `schemas.py`. URLs, responses, the database and the migration history do not change, and the whole test suite proves it after each step. The package is `app` (`uvicorn app.main:app`); `uv_build` uses `module-name = "app"`, `module-root = ""`, and `source-exclude = ["app/tests"]` keeps tests out of the built package and the container.


### D-174. The correction queue (2026-10-25; reading of BUILD_PROMPT 9.2n, SPEC F15, section 8, AC15.1, D-151, D-152; defaults chosen while building)
- **Routes** (`/corrections`, all behind the Correction queue switch, 404 `feature_disabled` when off): `GET` (list), `POST` (raise, `corrections.create`), `GET /{id}`, `POST /{id}/move`, `POST /{id}/attachment` (`corrections.create`), `GET /{id}/attachment`. Requests show as `CR-0001` (the database's per-school number).
- **Who raises:** a parent for their own linked child; a teacher, class assistant or reviewer for a class they teach, assist in or review (any subject of the arm, its class, or its subjects' departments); a school admin for any class; pupils never (no `corrections.create`, 403). The report must be Valid (409 `report_not_valid`); a subject or learning area, when given, must be on the report (422 `not_on_report`); without one the request is about the whole report. Explanation 1 to 1000 characters; issue type score, detail or other.
- **Who sees:** the requester and school admins; anyone else gets 404. The list is newest first, filterable by status, with an `open` count (not yet resolved or rejected) for the Corrections badge.
- **Moves:** school admins (`corrections.manage`) move along SPEC section 8 (409 `wrong_status` otherwise); only the requester answers "Needs more information" (403 `requester_replies` for anyone else), with a message; asking, resolving and rejecting need a message (422 `message_required`). Each move is audited (`corrections.<status>`), and the database writes the timeline, shown with each step's actor name and message.
- **AC15.1:** while a request is open, if a reopen named it (D-171) and the pupil's newer Valid revision is published, the request shows that revision and old against new (the request's subject total and the average). The database allows the stored link only on a Resolved request (`ck_correction_requests_corrected_only_when_resolved`), so resolving stores the newest Valid revision, whatever prompted it. Publication itself is unchanged.
- **Email:** the requester (when not the one acting) is emailed `correction_updated` with the request number and the new status only: never scores, and never the school's message, which may quote them.
- **Attachment:** one per request, by the requester while it is Open or Needs more information (403 `requester_attaches`, 409 `wrong_status`, 409 `already_attached`); up to 4 MB (413 `file_too_large`); a PNG, JPEG or WebP image cleaned and re-saved without metadata (`clean_image` now takes a size limit), or a PDF that starts with `%PDF-`, ends with `%%EOF` and holds no `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/RichMedia` or `/XFA` (415 `unsafe_pdf`); anything else 415 `unsupported_file`. Stored under a random key; downloaded as `CR-0001-attachment.<ext>` with `Content-Disposition: attachment`, never shown inline. Known limit: a script hidden inside a compressed object stream is not found by this check; attachments are never opened by the app and are only downloaded by the school.


### D-175. The notice board (2026-10-25; reading of BUILD_PROMPT 9.2o, SPEC F17, AC17.1 to AC17.3, D-084 to D-086, D-153, D-154; defaults chosen while building)
- **Routes:** readers (`notices.read`, everyone signed in) use `GET /notices` (the board), `GET /notices/unread-count` and `POST /notices/{id}/read` (204, twice is fine). School admins (`notices.post`, Notice board switch on) use `GET /school/notices` (every notice with how many it reached and how many read it), `POST /school/notices`, `PATCH /school/notices/{id}` and `POST /school/notices/{id}/archive`.
- **Audience:** everyone, or chosen roles, or chosen classes, or roles within classes (422 `no_audience` for none, or for everyone together with roles or classes; an unknown class 404). A class reaches its current pupils with a login, their parents, its teachers and class assistants, and reviewers whose scope covers it (its class, or a subject or department it takes); "school admin" always means every school admin. Only active members are told. The recipients are fixed when posted; a pinned notice for everyone also reaches people who join later (D-084). Stored as one `notice_audiences` row per role and class pair (a single empty row for everyone).
- **Reading:** published notices addressed to the person, pinned first and then newest. A person in several schools (a parent, D-138) gets every school where their membership is active, the school is active and its Notice board is on, each notice labelled with the school's id, name and code, and one unread count across them; the database is switched to each school in turn (only schools the person belongs to), then back. A read mark works from any of those schools. One school's switch being off never hides another school's notices, so the readers' routes do not take the current school's switch.
- **Managing:** manual notices change title, text and pin; system notices only pin (409 `system_notice` for words), as the database also enforces; archiving is final (409 `wrong_status` after). Each post, edit and archive is audited (`notices.post`, `notices.edit`, `notices.archive`). Bodies are plain text, stored as typed, never HTML (the frontend shows them as text). Manual notices send no email (F18 lists none).
- **Not done here:** the unread count in `/auth/me` (D-085) would change a built route, so it is a CHANGE for later; the board offers `/notices/unread-count` meanwhile. The invoice-paid notice comes with billing.


### D-176. The email sender (2026-10-25; reading of SPEC F18, D-078 to D-083, D-153, D-154; defaults chosen while building)
- **Where it lives:** `app/platform/email/` (outside services, D-173): `provider.py` (the `EmailProvider` interface, `ResendProvider`, and `RecordingProvider` for tests and local runs), `sender.py` (`send_due`), `templates/email.html`, `worker.py` (`uv run python -m app.platform.email.worker`). It logs in as `app_sender` (`DATABASE_URL_SENDER`) and needs `RESEND_API_KEY`; without them nothing is sent and emails stay Queued.
- **Migration 26, `email_prepare(email, link_hash)`:** the only extra thing `app_sender` may call (owner-run, fixed search path, granted to `app_sender` alone). For a Queued email it returns the school's name and email (sender name and Reply-To, D-079; empty for platform emails, which come from "SchoolFlow" with no Reply-To) and, for a link request, whether the address belongs to a parent, to staff or a pupil, or to nobody. For activation and reset emails it cancels the account's live link of that kind and stores the new hash (72 hours or 1 hour); for a link request to an address with no account it stores the hash on the request.
- **Order and limits:** due Queued emails by priority (1 first; account emails are 1, bulk results 5), then oldest, locked with `skip locked` so two runs never send the same one; at most `EMAIL_DAILY_LIMIT` (95) sent per Lagos day; up to 50 per batch, each batch committed on its own.
- **Links:** made by the sender just before sending (D-081); only the hash is stored; the link puts the token after `#` (`/activate#token=…`, `/reset-password#token=…`, `/join#token=…`) so it never reaches a server log. A link request to an existing parent says to log in and accept; to a staff or pupil address it asks the school to use another email and makes no link; to nobody it carries a set-password link for `/join`, whose public route waits for its CHANGE.
- **Failures:** temporary ones (Resend 429 or 5xx, or no connection) retry after 1 min, 5 min, 30 min, 2 h and 12 h, then Failed after 5 attempts; permanent ones (any other 4xx, an unknown template) are Failed at once. Error notes are cut to 300 characters with any address replaced by `[address]`, and never hold the API key. Each try sends its own Idempotency-Key (`<outbox key>:<attempt>`), because a retry carries a new link and Resend refuses a reused key with a different body.
- **Content:** short plain English in HTML (escaped) and text: the greeting, what happened, what to do, one button and its address in full; never scores, report contents or passwords (D-083). The wording is a first draft for Chidimma to review.
- **Not done here:** how the sender runs on Vercel (D-079's "Queues delay plus daily cron"): a Vercel Queues consumer and a daily cron route would both be reachable without a session, so they come with a CHANGE. The `/join` public route for new parents also comes with its CHANGE.

### D-177. New parents join from a link; emails go out right after the request, plus a daily run (2026-10-29; Chidimma chose `/join` and option A; defaults chosen while building)
- **`POST /auth/join` (public, CHANGE 2026-10-29):** the body is the link's token and a password (at least 15 characters, D-036, checked first so a weak one leaves the link usable). Migration 27's `join_parent_link(link_hash, password_hash)` (owner-run, fixed search path, granted to `app_user` alone) takes an open, unexpired request of an active school whose guardian has no login yet, and in one step creates the account (the request's email, marked verified because only its owner could read the link; the guardian's name as typed by the school), the parent membership and the guardian's login link, and accepts the request. The parent is then logged in. Every other case gets the usual "This link has expired or was already used" answer, except an email that has gained an account since the email went out: 409 `email_has_account` ("log in, then accept"), and the request stays open. Same IP limit and Origin check as activation.
- **Username (default):** made from the guardian's name, lower case, other characters turned into dots (`Chiamaka Eze-Obi` becomes `chiamaka.eze.obi`), cut to 24 characters, numbered when taken (`chiamaka.eze.2`), `parent` when the name has no plain letters. Parents log in with their email anyway; the username can be shown on their profile.
- **Sending right after a request (option A):** whatever queues an email marks the request's database session (`note_queued`, called by `queue_email()` and by the auth routes whose database functions queue one; the platform session forwards its mark to the request's session). `DbSession` then adds one FastAPI background task, which runs after the response has gone and the transaction has committed; a failed request starts nothing. The task (`trigger.send_soon`) runs the whole sender and never raises: a failure is logged by its kind only, and the daily run tries again. Locally, without `DATABASE_URL_SENDER` and `RESEND_API_KEY`, it does nothing.
- **Daily run:** `vercel.json` `crons` calls `GET /api/v1/cron/emails` at 06:00 UTC (07:00 in Lagos; Hobby may start it any time in that hour, once a day, production only; Vercel docs, cron jobs, checked 2026-10-29). Vercel sends `Authorization: Bearer <CRON_SECRET>`; the route compares it in constant time and refuses anything else, including every call when no secret is set (401 `cron_refused`); without the sender's settings it answers 503. It answers the counts (sent, retried, failed, waiting), never addresses, with `Cache-Control: no-store`. Staging is a Preview deployment, so the cron does not run there; the background run covers staging.
- **One run at a time:** each batch takes `pg_try_advisory_xact_lock` first; a run that cannot get it sends nothing, so two runs together never go past the daily limit. The run that has the turn keeps going until nothing is due, and the daily run catches anything left.
- **Not chosen:** Vercel Queues (its Python push mode is set up at build time, and it is unclear for a container service); a second cron (Hobby allows one run a day).
- **To check at the first production deploy (Phase 11):** that Vercel reaches the cron path through the rewrite to the backend service, and that a background task finishes in the container after the response (if not, the daily run still sends everything, a day later).

### D-178. Billing and the Paystack webhook (2026-11-02; reading of SPEC F19, D-087 to D-097; Chidimma chose to keep the webhook; defaults chosen while building)
- **Webhook kept (Chidimma, 2026-11-02):** asked whether Paystack could run on Verify alone, and chose to keep the webhook. A Verify-only design would miss payments when the browser closes, would wait up to a day on Hobby's cron, and Paystack's docs need webhooks to confirm bank transfers.
- **Where it lives:** `app/src/billing/` (`pricing.py` the pure engine, `services.py`, `processing.py` what happens after a webhook, `router.py`, `schemas.py`, `render.py` and `html/receipt.html`, `utils.py`) and `app/platform/payments/gateway.py` (`PaystackGateway`, and `RecordingGateway` for tests).
- **Webhook:** `POST /webhooks/payments` checks HMAC SHA512 over the raw bytes in constant time before anything else (401 `signature_invalid`, nothing stored; also when no key is set), stores the event once and answers 200. Paystack's events have no id of their own, so the event's identity is its type plus the transaction id. A signed body that cannot be read is answered 200 and not stored.
- **Processing:** one event per transaction, as `app_platform`, in a background task after the response and again in the daily run. Only `charge.success` counts. The amount, currency, status and reference that count are those in Paystack's Verify answer, never the event's body. Any mismatch fails the payment and the invoice stays Unpaid. If Paystack cannot be reached the event stays Received. Money arriving for an invoice already paid or void fails that payment with "refund by hand", audited and logged, so it is never lost and never makes a second receipt.
- **The return from Paystack only reads (reading):** BUILD_PROMPT 9.2r says `GET /school/payments/verify` "checks with the gateway"; SPEC F19 rule 11, D-093 and AT-37.1 say only the webhook marks an invoice paid, and the spec wins on behaviour. The route reads our own records and calls nothing.
- **Term and billable count:** a school's active term; billable means distinct active pupils enrolled for its session who have not left. Terms belong to schools, so "generate for a term" means each school's active term.
- **Generating:** skips with a plain reason, never an error: billing off, suspended, no active term, no billable students, already invoiced. The first invoice saves the default prices as version 1 if the super admin never saved any.
- **Adjustment invoices (default):** `adjustment_students` with a school: that many pupils at the term invoice's own version and rate, no cliff cap, for the same term; refused without a live term invoice.
- **Status:** worked out on every read from the oldest unpaid invoice, the grace period and whether the school is suspended (suspension lives on `schools.status`, set by either the Suspend action or the subscription route); saved when something changes and by the daily run. A school's own grace period overrides the platform setting (migration 28).
- **Manual payments (migration 28):** a super admin may start a payment, with the amount still copied from the invoice; its reference is `MANUAL-...`, the typed bank reference is the gateway reference and the note goes in the audit event.
- **Paying twice:** each Pay now makes a new Pending payment with a new reference; a later success on a closed invoice takes the refund path above.
- **Notices and emails:** the paid notice goes to the school's active school admins through `platform_post_billing_notice()`; receipt emails go to those with an email when the school's Email notifications feature is on. Email wording is a first draft for Chidimma.
- **Daily runs:** `GET /cron/payments` at 05:00 UTC (events left over, then the status refresh) comes before `/cron/emails` at 06:00 UTC, so receipts it queues leave the same morning. Hobby allows 100 cron jobs, each once a day (Vercel docs, cron jobs usage and pricing, checked 2026-11-02). Production only, like the email run.
- **Keys:** `PAYSTACK_SECRET_KEY` must start with `sk_test_` or the app refuses to start; settings errors no longer repeat the refused value. Without the key, Pay now answers 503 and every webhook is refused.
- **Facts checked:** Paystack's Accept payments, Webhooks and Payment channels pages, read through Context7 on 2026-11-02 (paystack.com blocks automated reading). A real test-card payment on staging is still to do (D-097).

### D-179. The dashboards (2026-11-02; reading of BUILD_PROMPT 9.2u, SPEC F16, F23 rule 6; defaults chosen while building)
- **Where it lives:** `app/src/dashboard/` (`router.py`, `services.py`, `schemas.py`). Nothing is stored: every number is worked out on each read.
- **Two new read routes and one action:** `GET /dashboard/school` (school admins, permission `sheets.approve`), `GET /dashboard/staff` (anyone with `attention.view`: teachers, reviewers, and school admins who also teach, D-144) and `POST /dashboard/reminders`.
- **Other roles (default):** the parent and student dashboards use `/portal/children`, the report routes and `/notices`; the super admin's uses `/platform/billing/schools`, `/platform/billing/summary` and `/platform/payments`; latest notices on the school dashboard come from `/notices`. A new route would only repeat them. The frontend joins them in Phase 8.
- **Features and levels:** the school dashboard has no feature gate, so the billing card stays when Results is off (`results` is then empty); Correction queue off empties `corrections_open`. A level that is off disappears from every count (F25 rule 4). With no active term the dashboards answer with empty parts rather than an error.
- **Where a sheet waits:** not started, draft and returned await submission; submitted or resubmitted await review if a reviewer covers the sheet and approval if not (D-142); reviewed awaits approval. The total counts the sheets each class needs, using the same `needed_sheets()` as publishing, and form teacher sections still open come from `readiness()` itself, so the dashboard and the Publish button cannot disagree.
- **Missing scores (default):** only sheets already started and not yet approved, for current pupils. A sheet not started is shown once, under awaiting submission, not as hundreds of missing marks. Ratings are counted separately as `missing_ratings`.
- **Invalid scores (reading):** the database refuses a score above its column, so this normally stays at nought and the design's "Exam above 60" example cannot occur. The check stays as a safety net (F16), and a test proves it finds one if a trigger is ever bypassed.
- **Unusual score change (default; the documents give no definition):** a change made after submission, which always has a reason (D-143), of at least 25% of the column's maximum (`UNUSUAL_PERCENT`), read from the `scores.save` audit events; the newest 20. 5 marks in a CA of 20 counts, 4 does not; the design's 4 to 14 counts.
- **Averages (reading of the design):** approved and published sheets only, for the active term: overall, by subject, by class, and the pass rate from the school's pass mark. The trend covers the last 6 terms, oldest first. Skill ratings levels compute nothing (non-negotiable). Older terms keep pupils who have since left.
- **Students needing attention card:** published results only (F23 rule 7, a non-negotiable), scoped by role with the list's own rules; no card until the term has a Valid report. **The board's caption "From approved sheets only. Counts update as more sheets are approved." disagrees with the spec. The spec wins; Phase 8 needs new wording from Chidimma.**
- **Reminders (default):** NAVIGATION approves "Remind form teachers" and the board shows "Remind teachers", but no document says what they do. `POST /dashboard/reminders` with `form_teachers` or `teachers` posts a system notice to the active people who still owe the work and nobody else, with an audit entry. It sends no email, because F18 lists no reminder email. With nobody to remind it posts nothing. It needs Results and the Notice board on. The wording is a first draft for Chidimma.
- **Not stored, so not shown:** the Super dashboard board's "pilot ends 11 Dec 2026" has no column behind it. Raise it in Phase 8 if wanted.

### D-180. The super admin commands and how the demo seed is built (2026-11-11; reading of BUILD_PROMPT 9.2v, SPEC section 4; Chidimma chose the seed method and the demo password)
- **Commands:** `uv run python -m app.cli create-super-admin --username ... --full-name ... [--email ...]` and `reset-super-admin --username ...`, in `app/cli/` (argparse, no new dependency). They run on the owner connection (`DATABASE_URL_MIGRATIONS`), because no app role may set `users.is_super_admin`.
- **Passwords:** typed twice at a hidden prompt, or read from a variable named with `--password-env NAME`; never a command-line argument (it would stay in the shell history), never printed. The staff rules apply (15 characters, not common).
- **Reset:** super admins only, so the command line can never reset a school admin or anyone else. It sets the new password, clears any temporary password and deletes every session. It does not clear the login throttle: a locked-out super admin waits for the delay to pass.
- **Audit:** `platform.super_admin_created` and `platform.super_admin_reset`, actor role `system`, with the username only.
- **Exit codes:** 0 done, 1 refused (taken, badly formed or unknown username), 2 wrong input (weak password, typings differ, variable not set, no command).
- **Seed (Chidimma, 2026-11-11):** built through the app's own routes in the same process, signing in as each person, so every rule and database check runs. Every demo account uses one password from `SEED_PASSWORD`, which never goes in git, logs or the screen.
- **Seed command:** `SEED_PASSWORD=... uv run python -m app.cli.demo` (`app/cli/demo/`; its own entry point, so the merged `app/cli/__main__.py` is untouched). The password must meet the staff rules and is never printed; `platform.admin` is made with it if missing, an existing one is left alone. Outside local it refuses unless `--allow-outside-local`. It needs `DATABASE_URL_PLATFORM` and `DATABASE_URL_SENDER` (the app's own logins) and an empty database: it refuses if any school exists, because it reads every queued email.
- **How it works:** each step signs in as a person (`browser.py`: cookie, CSRF header, Origin) and calls the routes in the same process; a failed request stops the seed with the route and problem code, never the body. Steps: price list, schools and principals (`platform.py`); set-up and staff (`schools.py`); pupils and parents (`pupils.py`); results week and publishing (`results.py`); invoices (`run.py`).
- **Data (design brief section 12 and the acceptance fixtures):** GMC Secondary only, BSA Nursery and Primary (Correction queue off, free pilot), RCS all levels; session 2026/2027, First Term 8 Sep to 11 Dec, next term 5 Jan 2027; GMC's Sciences, Languages and Social Sciences; JSS CA1 20, CA2 20, Exam 60 and SS CA1, CA2, CA3, Project 10 each plus Exam 60; staff in every role on login slips (no email); 25 pupils in JSS 1A and 20 in every other demo class, the brief's names first and the rest invented from fixed lists (every first name and surname pair, so it always ends); Chukwuemeka Obi GMC/2026/014 and BSA's Kamsi Okafor 2026/014; Ikenna Obi joins from GMC's emailed link and accepts BSA's request; other parents on login slips.
- **Results:** JSS 1A, Primary 4A and Nursery 2 published through review, approval, form class entries and principal's comments; Students needing attention holds the brief's examples (Musa Ibrahim Mathematics 38; Halima Garba Basic Science 35 and Mathematics 39; Daniel Okon average 38.50 with six failed; Hauwa Sani "Counts 1 to 20" Needs improvement); everyone else passes with a steady total between 52 and 88. JSS 1B is left mid-week. Two templates (GMC Junior Secondary Classic, BSA Primary Modern), two notices (GMC's pinned sports notice, BSA's parents' evening). Invoices: GMC unpaid, RCS paid by a recorded bank transfer, BSA none.
- **Emails (reading; Chidimma had agreed to delete them):** the seed never starts a real email or payment run, and reads its own mail by running the app's sender into a mailbox inside the process, so nothing reaches Resend. The outbox is append-only (`email_outbox_append_only` refuses every delete, the owner's too), so the demo's emails stay, marked sent to the in-process mailbox. They count once towards that day's 95-email cap.
- **Tests:** seed tests use the brief's named pupils only (`demo.full = False`); a database-free test checks the full class sizes.

---

# Stack Summary (one page, for final approval)

| Layer | Choice | Decision |
|---|---|---|
| Budget rule | Free tiers only until real schools onboard; upgrade list ready | D-00A, D-129 |
| Hosting | One Vercel Hobby project with Services: Next.js at `/`, FastAPI container at `/api`, region London `lhr1` | D-000, D-119 |
| Frontend | Next.js App Router, TypeScript strict, Tailwind mapped to `tokens.css`, shadcn/ui (lucide-react, React Icons where needed), next-themes, next/font, mobile-first | D-001 to D-007 |
| Frontend data | React Hook Form + Zod (browser checks), no global store, server components + TanStack Query, typed client from OpenAPI, per-role layout guards; no Redis (browser cache + private ETags + indexed snapshots) | D-008 to D-012 |
| Backend | FastAPI on Python 3.14 (uv), REST `/api/v1`, RFC 9457 errors, Pydantic with unknown fields rejected, feature modules, pure engines | D-013 to D-016, D-109 |
| Database access | SQLAlchemy 2.x sync + psycopg 3, separate Pydantic schemas, Alembic migrations | D-017, D-023 |
| Database | PostgreSQL 17 on Neon Free (London; production and staging branches), roles owner / app_user / app_platform / app_verifier, RLS via `set_config` per transaction, random UUIDs, immutability triggers, Docker Postgres locally | D-022, D-024 to D-030, D-051 |
| Background work | Postgres outbox + Vercel Queues + daily cron sweep | D-019 |
| Authentication | Custom: Argon2id (pwdlib), passwords 15 (staff, parents) / 10 (students, accepted risk), opaque `__Host-` session cookies hashed in the database, CSRF double-submit, activation 72 h, reset 1 h, temporary 4-word passwords, growing-delay throttling, TOTP for super admins after the core, one school per account | D-032 to D-044 |
| Authorization | Six fixed roles, `area.action` permissions from one file, 9-step check chain (404 across schools), provisioning and scope rules, separation of duties, matrix and ID-swap tests | D-045 to D-053 |
| Files | One private Vercel Blob store behind authorised routes; strict upload rules; PDFs regenerated from immutable snapshots | D-054 to D-059 |
| PDF | WeasyPrint in the FastAPI container, Jinja2 block templates, CSS style presets, bundled fonts, segno QR, Chromium fallback | D-060 to D-070 |
| Verification | Opaque 12-character Crockford Base32 codes, SHA-256 stored, page as designed, rate limited | D-071 to D-077 |
| Email and notices | Resend Free from `notify.meritiaa.com` (Ireland region), school name + School email as Reply-To, outbox with priority, idempotency and 95/day cap; notices with recipients fixed at posting | D-078 to D-086 |
| Payments | Paystack test mode; volume pricing in kobo with cliff protection (verified numbers); versioned plans; invoice snapshots; signed, idempotent webhook + Verify Transaction | D-087 to D-097 |
| Testing | pytest (+ Hypothesis, time-machine, respx) on real Postgres; Vitest + RTL + MSW; Playwright 360/768/1440 × light/dark; axe WCAG 2.2 AA; 95% branch coverage on security-critical modules | D-098 to D-106 |
| Tools | Node 24, **Bun** (package manager and scripts; Node runtime; Vitest), uv, VS Code, Ruff + Pyright, ESLint + Prettier + tsc, pre-commit with gitleaks, Docker | D-107 to D-118 |
| Source control and CI | Public GitHub repo (branch protection, secret scanning, push protection), branch per step, GitHub Actions (all checks + Playwright every push), Dependabot | D-111, D-117 |
| Deploy pipeline | CI → migrations (owner role) → Vercel CLI deploy for `main` and `staging`; previews automatic | D-123 |
| Observability | JSON logs with redaction; Sentry Developer with scrubbing; health and ready endpoints; audit, email and payment tables as lasting records | D-124 to D-126 |
| Backups | Manual `pg_dump` + restore test; Neon Launch on onboarding day | D-031, D-127 |

**Status:** approved by Chidimma on 2026-10-09. Phase 2 complete; Phase 3 (services and accounts) started.

### D-181. How the frontend is built (2026-11-12; Phase 8; Chidimma asked for bulk batches to finish in one or two days; defaults chosen while building)
- **Batches:** four, one PR each: (1) foundations and public pages; (2) school admin set-up and people; (3) the results flow; (4) parent and student portal, billing and the super admin. Tests stay first but lean: shared pieces fully, each page a render test with its main action and one error or refusal; deliberate breaks for security behaviour only. Breakpoint and theme checks of every page are Phase 9's Playwright run.
- **Libraries (Round 1 stack):** next-themes, TanStack Query, openapi-fetch with types generated from the backend (`src/lib/api/openapi.json` and `schema.ts`), React Hook Form and zod where forms grow, Radix (`radix-ui`) for dialogs, menus, tabs and tooltips, class-variance-authority, clsx and tailwind-merge, sonner for toasts; MSW 3, Testing Library user-event and jest-dom for tests.
- **shadcn/ui (reading of D-005):** components are written in the shadcn way (our own files on Radix, styled with the tokens) instead of running the shadcn CLI, which is interactive and adds files we would restyle anyway. Same result, fewer moving parts.
- **Data fetching (reading of D-012):** pages are client components using TanStack Query against the same-domain API; the session cookie is `__Host-` and HttpOnly, so the browser sends it and server components would have to forward it. Layouts stay server components.
- **API types:** regenerate after any backend change: in `backend/`, dump `create_app(app_env="local").openapi()` to `frontend/src/lib/api/openapi.json`, then in `frontend/` run `bunx openapi-typescript src/lib/api/openapi.json -o src/lib/api/schema.ts`. A wrong path or field then fails `bun run typecheck`.
- **Guards:** `Protected` steers people (not signed in to `/login?next=...`, a temporary password to `/change-password`, the wrong role home); only a path on this site is followed after login. The server remains the gate.
- **Tests:** each test file imports `@/test/setup` (MSW server, fake router, matchMedia and ResizeObserver, 30-second test timeout for this laptop), so the Phase 4 Vitest config is unchanged. Run with `bun run test --maxWorkers=2` when memory is short.
- **Copy:** labels from NAVIGATION sections 1 to 5 (section 5 approved 2026-10-12); password rule text per D-036 and D-134. Pages without a board use plain sentences in the same voice (landing, privacy, verify, password pages); Chidimma may reword them.
- **Not yet:** running the frontend against the local API needs a dev proxy from `/api` to the backend and https for the `__Host-` cookies; both change built config (`next.config.ts`), so they come as a CHANGE when we first run it locally.

### D-182. Each school's own login page and the platform login (2026-11-17; CHANGE C; Chidimma's answers in three rounds of questions, then `confirmed`)
- **Pages:** `/login/{code}` per school (staff and parents tab, Student tab without a school code box); `/platform/login` for the super admin only; `/login` is Find your school (code only, never a name search: the list of schools is the client list).
- **Who may use which page:** a school page logs in only its staff, its students on the Student tab and parents linked to it (a parent of several schools on any of them, starting there). A right password on the wrong page gets the generic wrong-password answer and counts as a failure for the throttle (D-034, D-042). The super admin is refused on school pages; school accounts are refused on the platform page.
- **Lookups:** unknown code "We couldn't find that school"; a suspended school's page looks normal (status is private); an old code forwards for 30 days, then not found; logins accept only the current code. The code lookup's limit per connection is tighter (120 per 15 minutes) so guessing codes is slow.
- **Look:** two layouts the school chooses, Half and half (A, the default) and Picture behind (B), chosen from a prototype (branch `prototype/school-login`); pictures Pattern, People (drawn or from a library whose licence allows commercial use) or the school's own photo; no picture on phones (data costs); message up to 80 characters, default "Welcome to {School name}"; the same look on the password and activation pages.
- **Settings:** School settings > Login page for school admins; the super admin sets layout, picture and message on Create school and Edit details. Only the school uploads its own photo, after the public warning, so the school holds responsibility for it (the platform has no upload route of its own).
- **Devices** remember the last school code and tab (never names or passwords); signing out returns to the school's page.
- **Built with:** migration 29 (`login_*` columns, `school_code_changes`, `auth_login_school`, `auth_school_login_photo`, the wider `auth_school_public`), `POST /auth/platform/login`, `/school/login-page` and `/platform/schools/{id}/login-page`. Super admin two-factor login (D-043) follows as its own change before Phase 10.

### D-183. Two-factor login for the super admin (2026-11-20; CHANGE D; Chidimma: 1A 2A 3A 4A 5A, labels approved)
- **Required** for the super admin (no setting); the first login after this ships sets it up.
- **Library:** `pyotp` pinned to **2.10.0** (June 2026, MIT). Not 2.11 to 2.12.1: four releases in one week after three quiet years is a supply-chain warning sign. RFC 6238, 6 digits, 30-second steps, one step either way; the database keeps the last step used, so each code works once.
- **Secret:** encrypted with AES-GCM (`cryptography` 50.0.2, pinned, at least two weeks old) using a new server secret `TOTP_ENCRYPTION_KEY` (32 bytes, URL-safe base64; `.env.example`, SERVICES). Without the key the routes answer 503.
- **Recovery codes:** 10, like `7KQ4M-2XDP9` (50 random bits), HMAC hashes only, each once; shown once; new ones from the profile page after a fresh code.
- **No "remember this device"** (the super admin's session already ends after 12 hours).
- **The half-signed-in step:** a session row with `second_factor_pending`, 5 minutes; `current_principal` refuses it (`two_factor_required`), only `/auth/two-factor/*` and logout accept it; passing it gives a new token for a 12-hour session (D-037). Wrong codes count as failed logins (D-042) and are returned, not raised, so the count is kept.
- **Database:** migration 30; owner-run functions for the signed-in super admin only; the app roles cannot read the secret columns or `recovery_codes`. While building, migration 3's `grant select, update (columns) on users` turned out to give SELECT on the whole table (the column list belongs to UPDATE only); migration 30 makes read rights a column list of today's columns. **For Phase 10:** the app roles can still read `password_hash` (Argon2id hashes, never returned by a route); narrowing it is a separate change.
- **Seed and CLI:** `reset-super-admin` resets two-factor; the demo seed sets up its own authenticator to sign in and forgets it at the end, and refuses when the super admin already has two-factor on.

### D-184. How Phase 9 runs the app end to end (2026-11-20; Chidimma `1A, 2A, 3A`)
- **Tool:** Playwright 1.65.0 (Chromium; WebKit smoke later) with @axe-core/playwright 4.14.0, pinned at least two weeks old. Files `frontend/e2e/*.e2e.ts` (not `.spec.ts`, so Vitest never picks them up); `bun run e2e`.
- **Servers:** Playwright starts both: `uv run python -m app.cli.e2e` rebuilds and seeds a separate database `schoolflow_e2e` (name must end in `_e2e`, APP_ENV local only) and serves the API on :8001 (`--timeout-keep-alive 75`); a production build (`bun run build && bun run start`, CHANGE G, 2026-11-30: Turbopack's dev server crashed in three long runs here) on :3100 with its own build folder (`NEXT_DIST_DIR=.next-e2e`). `E2E_API_URL` turns on the `/api` proxy for that build only, and gives it a 2-minute wait instead of Next.js's 30 seconds (CHANGE H, 2026-12-01: a fully loaded laptop is 20 to 40 times slower).
- **Speed:** on this laptop the rebuild and seed took 28 minutes (waiting on the database, not the CPU), so locally `E2E_REUSE=1` keeps a seeded database and only forgets the super admin's authenticator. CI always rebuilds.
- **Signing in:** a `sign-in` project logs each role in once through the real pages (the super admin reads the key under the QR code and computes the code, RFC 6238) and saves browser state for the rest.
- **Coverage (2A):** the page sweep (loads, no sideways scroll, no serious or critical axe findings at WCAG 2.2 AA) at all six of 360, 768 and 1440 px × light and dark; the 38-step demo flow at desktop-light and phone-dark (batch 9b).
- **CI (1A):** a sixth job on every push, made a required check only after it has run reliably for a few PRs.
- **Data (3A):** `schoolflow_e2e`, never the demo database.
- **Steadiness (2026-12-01):** one retry everywhere (a test that passes on retry is reported as flaky, never as passed); the super admin is signed in again when the saved session is over 45 minutes old (1-hour idle limit, D-037); the axe check skips the report card frame (scripts are forbidden in it), which gets its own check in 9c.

### D-185. How the 38-step demo flow runs end to end (2026-12-02; Chidimma chose the three recommended options)
- **Data:** a second database, `schoolflow_flow_e2e`, holding only the super admin and the price list; the flow builds GMC, BSA and RCS through the real pages in the spec's order. The page sweep keeps its seeded `schoolflow_e2e`.
- **Emails:** in e2e runs the sender writes each email as a JSON file in the git-ignored `frontend/e2e/.mail/` (`E2E_MAIL_DIR`, CHANGE J); the test follows the link from the file, so links are still minted at send time.
- **Payments:** in e2e runs a fake gateway (`E2E_FAKE_GATEWAY`, CHANGE K) sends "Pay" straight back to the callback page; the test sends a webhook signed with a random per-run test secret, so the signature check, transaction check, receipt and notice run for real, and a forged webhook must be refused (step 38). The real Paystack test card stays a manual check on staging before the demo (Phase 11).
- **Safety:** both switches refuse to start the app anywhere but `APP_ENV=local`.
