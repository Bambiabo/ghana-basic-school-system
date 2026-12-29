# Phase 0 Audit Report

**Repository:** `Bambiabo/ghana-basic-school-system`
**Branch:** `copilot/production-security-readiness`
**Audit mode:** Read-only repository inspection
**Production data touched:** No

## Executive Summary

The repository is a currently single-school, PostgreSQL-backed school management application. It has an Express API, a Next.js frontend, JWT authentication, and basic role checks for `Admin` and `Teacher`.

It is **not** currently a Firebase/Firestore application. The database is PostgreSQL, the main runtime is `backend/src/index.js`, and there are no Firestore rules or Firebase emulator configuration in the repository.

The application should not be deployed or migrated to production in its current state. It lacks tenant isolation, has cross-tenant design-breaking gaps once more than one school exists, and does not contain the required sensitive audit trail or plan enforcement.

## Current Technology

- Frontend: Next.js 16, React 19
- Backend: Express 4, plain JavaScript
- Database: PostgreSQL through `pg`
- Authentication: bcrypt password hashing and JWT bearer sessions
- Email: optional Resend integration
- Deployment assumption: frontend calls a hard-coded Render URL when `NEXT_PUBLIC_API_URL` is unset
- Security headers: basic headers and restricted CORS

## Current Data Model

| Collection/table | Purpose | Tenant field | Main risk |
|---|---|---|---|
| `users` | Staff accounts, role and approval status | None | No school ownership |
| `students` | Student demographics and admission number | None | Cross-school access and cross-school uniqueness |
| `scores` | Per-student class and exam scores | None | No school ownership or authorization |
| `attendance` | One JSONB attendance document per date | None | No class or school ownership |
| `verification_codes` | Registration and password-reset codes | None | Incomplete attempt controls; no cleanup/index audit |
| `comments` | Report-card comments and legacy attendance text | None | No school ownership |
| `fee_structures` | Fees by year, term and optional class | None | Shared globally |
| `student_fees` | Student fee assignments | None | Shared globally through IDs |
| `fee_payments` | Payments and receipts | None | Shared globally |

The PostgreSQL schema is created or altered at application startup in `backend/src/index.js`. There are no formal migrations, rollback migrations, migration history, or separate staging database configuration.

The app currently has only:

- `Admin`
- `Teacher`

It does not have:

- `Head/Proprietor`
- `Accountant`
- `Parent`
- `platformAdmin`
- support-access workflow
- school suspension state
- plan configuration or plan limits
- staff-to-class/subject assignments
- parent-to-child links
- audit log

## Current Authentication and Authorization

- Registration endpoints publicly create `Teacher` users only.
- Passwords are bcrypt-hashed.
- JWTs expire after eight hours and require issuer and audience values.
- Authenticated users are reloaded from PostgreSQL on every protected request.
- Protected endpoints verify an approved account and a limited role.
- The JWT secret is required in production.
- Login and reset attempts are stored in memory and are therefore ineffective across instances/restarts.
- Session state is stored in browser `localStorage`.
- Frontend route guards are based on a cached role and are not a security boundary.

## High-Priority Risks

### Critical

1. **No tenant isolation**
   - Every central table is global.
   - API queries do not include a school identifier.
   - Any approved user can query and potentially mutate records they are not entitled to.
   - There is no isolation mechanism that can safely support hundreds of schools.

2. **No server-side object-level authorization**
   - Some mutations check only `Admin`.
   - Teachers can read all students, scores, attendance and comments.
   - No assigned-class or assigned-subject restrictions exist.
   - Parent accounts do not exist.
   - Student, score, attendance and fee mutations do not verify ownership against the user's school.

3. **No audit trail**
   - No audit table or append-only sensitive-action log exists.
   - Marks, payments, attendance, role changes and suspension changes are not attributable.

4. **Destructive startup schema behavior**
   - Schema changes run automatically during startup.
   - This is not a formal migration system and is unsafe for controlled production migration and rollback.

### High

5. **Administrative account and public registration gaps**
   - Public registration creates teachers and requires existing approval.
   - It does not create a school or bind an administrator to a permanent school.
   - There is no tenant-aware setup wizard or email-verification anti-abuse protection.

6. **Admission number behavior**
   - Admission numbers are globally unique in `students`, but the app does not generate them.
   - The caller supplies the number.
   - No per-school permanent counter, transaction or no-reuse guarantee exists.

7. **Insecure or incomplete browser-session practices**
   - `localStorage` exposes bearer tokens to XSS.
   - No CSRF design is applicable because JWT bearer auth is used, but cookie-and-CSRF or rotating secure session design would be safer.
   - Cached user data can become stale until the API revalidates; the API does revalidate status.

8. **Weak distributed rate limiting**
   - Login/reset rate limits are process-local `Map` state.
   - Resend is optional and failures are swallowed, with generic responses.

9. **No plan or suspension enforcement**
   - No subscription, trial, plan, billing status or school status exists.
   - Suspended schools cannot be blocked server-side.

10. **No isolation at the database layer**
    - PostgreSQL RLS is not configured.
    - Application bugs would be able to read or write another tenant's data.
    - Tenant identity must be an explicit database column and enforced in all SQL, ideally with RLS.

### Medium

11. **Attendance is only a JSONB snapshot**
    - It is keyed once per date.
    - It cannot independently authorize a pupil/class.
    - No term summary, manual override, override audit, holidays or past-edit time limit exists.

12. **Legacy score migration is approximate**
    - Existing `cat1`, `cat2`, `project` and `exam` fields are proportionally converted to 30/70 scales.
    - The migration comment does not provide a historical verification report.
    - This conversion is not inherently a lossless migration and must be reviewed before production.

13. **Limited validation**
    - Several free-text fields are not normalized or length-checked.
    - JSONB attendance records are not schema-validated.
    - Numeric and ownership validation is inconsistent.

14. **Frontend quality and maintainability**
    - Shared layout is basic and lacks an authenticated shell abstraction.
    - Many pages are role-gated only by local state.
    - Error/loading states are inconsistent.
    - Dependencies are not currently installed, so frontend lint/build could not run in this audit.

15. **Testing gap**
    - Backend unit tests pass for 30/70 score validation and password strength.
    - There are no tenant isolation tests.
    - No Postgres integration tests or Firestore emulator tests exist.
    - The NestJS starter e2e test is unrelated to the Express application.
    - Frontend lint/build could not run because dependencies are absent in the worktree.

## Data Inventory and Preservation Notes

No production database was accessed, so exact counts cannot be reported at Phase 0.

Before migration, Phase 2 must export:

- `users`
- `students`
- `scores`
- `attendance`
- `verification_codes` (optionally exclude secrets and reset codes)
- `comments`
- `fee_structures`
- `student_fees`
- `fee_payments`

Existing ID, admission number, score, comment, fee and payment values must be preserved. The migration must be idempotent and sample-compare every collection/table.

## Recommended Platform Decision

### Recommended for this repository: PostgreSQL row-level multi-tenancy

Keep PostgreSQL because it is the established stack and data store. Implement:

- `schoolId`/`school_id` on every tenant-owned table
- PostgreSQL Row-Level Security with session or transaction tenant context
- Server-side JWT claims containing `schoolId`, school role and `platformAdmin`
- Separate platform admin authentication/route surface
- Transactional school-scoped SQL and explicit ownership checks
- A formal migration framework
- Per-school sequence/counter tables
- Append-only audit tables

### Alternative only if explicitly approved

Migrate the application to Firebase/Firestore and reimplement the entire backend and Postgres data model. That is a major platform migration with a high risk of data loss and is not required to achieve the stated SaaS isolation goal.

**This audit does not assume an automatic database migration.**

## Migration Plan

### Phase 1 – Dev/staging implementation

1. Add a formal SQL migration system and staging database.
2. Add:
   - `schools`
   - `school_settings`
   - `plans`
   - `school_subscriptions`
   - `user_school_memberships`
   - `staff_assignments`
   - `parent_student_links`
   - `audit_logs`
   - `admission_counters`
   - `attendance_overrides`
   - `academic_years`, `terms`, `classes`, `subjects` and grading settings
3. Add `school_id` and constraints to every tenant-owned table.
4. Backfill all rows with the Vibrant permanent tenant ID only in a dry-run copy.
5. Add PostgreSQL RLS and server-side tenant context.
6. Separate platform roles and support-access routes from school roles.
7. Implement secure registration and setup wizard.
8. Replace public-data-wide queries with school-scoped repository functions.
9. Implement plan-limit enforcement, suspension blocking and audit logs.
10. Upgrade attendance and report-card behavior.
11. Replace localStorage JWT usage with a safer session design or minimize token exposure.
12. Add integration, concurrency, isolation and role tests.

### Phase 2 – Data copy dry run

1. Obtain written approval to access a copy of the data.
2. Export and checksum all current data before the copy migration.
3. Create the staging migration database.
4. Insert exactly one Vibrant school record under a permanent non-guessable ID.
5. Run idempotent migrations repeatedly on the copy.
6. Verify:
   - before/after counts for every table
   - no tenant-owned row lacks `school_id`
   - no duplicate Vibrant school record
   - original IDs and admission numbers preserved
   - historical scores, payments and balances preserved
   - no duplicate or reused admission numbers
   - cross-school isolation with at least School A and School B
7. Provide a clean verification report and stop for approval.

### Phase 3 – Production migration

1. Do not start until written approval is received.
2. Take a timestamped backup/export first.
3. Record pre-migration counts and checksums.
4. Put Vibrant in maintenance mode if required.
5. Run migrations transactionally where possible.
6. Create/verify the separate Super Admin account.
7. Run post-migration verification.
8. Keep the pre-migration backup and tested rollback procedure for the rollback window.
9. Only remove legacy compatibility fields after verification and approval.

## Rollback Outline

- Take a complete PostgreSQL backup immediately before migration.
- Preserve original schema and data in a separate recovery database/schema.
- Keep migration scripts paired with reversible down scripts.
- Prohibit reusing production data to create a new school before the migration is verified.
- On failure, stop writes, restore the backup or restore the legacy-compatible schema copy, and verify record counts and payment totals.
- Do not alter existing data as a "quick rollback"; restore or reverse with an audited transaction.

## Baseline Test Results

| Check | Result |
|---|---|
| Backend unit tests | 3 passed |
| Frontend lint | Not run: `eslint` package/binary unavailable in current worktree |
| Frontend production build | Not run: `next` package/binary unavailable in current worktree |
| Tenant isolation tests | Not present |
| PostgreSQL migration tests | Not present |
| Firebase/Firestore emulator tests | Not applicable; Firebase is not used |

## Required Approval Before Implementation

Phase 1 is not started. Please approve in writing:

1. **Database architecture:** continue with PostgreSQL and add RLS/tenant context, or explicitly change the stack to Firebase/Firestore.
2. **Vibrant tenant identity:** confirm the permanent, non-guessable `schoolId` format will be generated once and never changed.
3. **Deployment/staging:** confirm the authorized staging database and hosting environments.
4. **Preserved historical behavior:** confirm the proportional legacy 30/70 score conversion is acceptable or provide source rules.
5. **Super Admin account:** confirm the intended email/account identity and who may create it.
