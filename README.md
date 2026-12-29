# Ghana Basic School System

A multi-school school management SaaS for Nursery, KG, Basic 1-6 and JHS.

## Stack

- Next.js frontend
- Express/PostgreSQL backend
- PostgreSQL tenant isolation by `school_id`
- JWT bearer sessions
- Optional Resend email delivery

## Local development

Backend:

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

Set `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS` and optionally Resend values in `backend/.env`.

Frontend:

```bash
cd frontend
npm install
npm run dev
```

Set `NEXT_PUBLIC_API_URL=http://localhost:5000` when running the backend locally.

## Tests

```bash
cd backend
npm test

cd ../frontend
npm run lint
npm run build
```

## Tenant security

- Every tenant-owned record carries `school_id`.
- JWTs contain `schoolId`, role and `platformAdmin`.
- Protected API queries must include `schoolId`.
- School roles are separate from platform administration.
- Sensitive actions are written to `audit_logs`.
- Suspended schools are blocked by authentication and API middleware.

## Register a school manually

Use `POST /api/register-school` only in an authorized staging environment, after sending a verification code with `POST /api/send-verification`.

Required fields:

- `schoolName`
- `schoolType`
- `region`
- `district`
- `phone`
- `adminName`
- `email`
- `password`
- `code`

The request creates one permanent UUID `schoolId` and the first approved `School Admin`.

## Platform administration

Create a separate platform administrator directly in PostgreSQL or by an approved provisioning script. The account must have `platform_admin=true` and should not be assigned as a regular school administrator.

The platform route is `/platform`.

Platform actions:

- View all schools and usage totals
- Suspend/reactivate schools
- Change plans
- Record support access
- Review audit logs

## Migration approval process

1. Use a staging or copy database only.
2. Take a timestamped backup/export.
3. Run `npm run migrate:vibrant`.
4. Review the JSON verification report.
5. Stop and wait for written approval if any count or orphan check is not clean.
6. Production migration requires a separately approved, backed-up run.

The migration refuses `NODE_ENV=production` and requires `ALLOW_STAGING_MIGRATION=true`.

```bash
cd backend
ALLOW_STAGING_MIGRATION=true VIBRANT_SCHOOL_ID=<uuid> npm run migrate:vibrant
```
