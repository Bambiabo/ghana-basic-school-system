-- Multi-tenant PostgreSQL foundation
-- Run against a staging/copy database first.

BEGIN;

CREATE TABLE IF NOT EXISTS plans (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  student_limit INTEGER,
  staff_limit INTEGER,
  parent_portal BOOLEAN NOT NULL DEFAULT FALSE,
  sms BOOLEAN NOT NULL DEFAULT FALSE,
  online_payments BOOLEAN NOT NULL DEFAULT FALSE,
  advanced_reports BOOLEAN NOT NULL DEFAULT FALSE
);

INSERT INTO plans (
  code,name,student_limit,staff_limit,parent_portal,sms,online_payments,advanced_reports
) VALUES
  ('FREE_TRIAL','Free Trial',50,10,FALSE,FALSE,FALSE,FALSE),
  ('BASIC','Basic',150,25,TRUE,FALSE,FALSE,FALSE),
  ('STANDARD','Standard',500,100,TRUE,TRUE,FALSE,TRUE),
  ('PREMIUM','Premium',NULL,NULL,TRUE,TRUE,TRUE,TRUE)
ON CONFLICT (code) DO UPDATE SET
  name=EXCLUDED.name,
  student_limit=EXCLUDED.student_limit,
  staff_limit=EXCLUDED.staff_limit,
  parent_portal=EXCLUDED.parent_portal,
  sms=EXCLUDED.sms,
  online_payments=EXCLUDED.online_payments,
  advanced_reports=EXCLUDED.advanced_reports;

ALTER TABLE users ADD COLUMN IF NOT EXISTS school_id UUID;
ALTER TABLE users ADD COLUMN IF NOT EXISTS platform_admin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS school_id UUID;
ALTER TABLE scores ADD COLUMN IF NOT EXISTS school_id UUID;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS school_id UUID;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS school_id UUID;
ALTER TABLE fee_structures ADD COLUMN IF NOT EXISTS school_id UUID;
ALTER TABLE student_fees ADD COLUMN IF NOT EXISTS school_id UUID;
ALTER TABLE fee_payments ADD COLUMN IF NOT EXISTS school_id UUID;

CREATE TABLE IF NOT EXISTS schools (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  school_type TEXT NOT NULL,
  levels TEXT[] NOT NULL DEFAULT '{}',
  region TEXT,
  district TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  address TEXT,
  logo_url TEXT,
  status TEXT NOT NULL DEFAULT 'trial',
  plan_code TEXT NOT NULL REFERENCES plans(code) DEFAULT 'FREE_TRIAL',
  trial_ends_at TIMESTAMPTZ,
  admission_prefix TEXT NOT NULL DEFAULT 'VEC',
  academic_year TEXT,
  setup_progress INTEGER NOT NULL DEFAULT 0,
  setup_complete BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admission_counters (
  school_id UUID PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
  prefix TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  next_number BIGINT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS attendance_overrides (
  id BIGSERIAL PRIMARY KEY,
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL,
  term TEXT NOT NULL,
  calculated_days INTEGER NOT NULL,
  calculated_present INTEGER NOT NULL,
  calculated_absent INTEGER NOT NULL,
  calculated_late INTEGER NOT NULL,
  manual_present INTEGER,
  manual_absent INTEGER,
  manual_late INTEGER,
  reason TEXT NOT NULL,
  edited_by INTEGER REFERENCES users(id),
  edited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, student_id, term)
);

CREATE TABLE IF NOT EXISTS staff_assignments (
  id BIGSERIAL PRIMARY KEY,
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_name TEXT,
  subject TEXT,
  UNIQUE (school_id, user_id, class_name, subject)
);

CREATE TABLE IF NOT EXISTS parent_student_links (
  id BIGSERIAL PRIMARY KEY,
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  parent_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL,
  UNIQUE (school_id, parent_user_id, student_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  school_id UUID REFERENCES schools(id),
  actor_user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
