import crypto from "crypto";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Resend } from "resend";
import pkg from "pg";
import {
  hasExactAttendanceRoster,
  isValidCalendarDate,
  normalizeAcademicTerm,
  normalizeAcademicYear,
  validateAssessment,
  validatePassword as isStrongPassword,
} from "./validation.js";

const { Pool } = pkg;
const app = express();
const PORT = Number(process.env.PORT || 5000);
const NODE_ENV = process.env.NODE_ENV || "development";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET && NODE_ENV === "production") {
  console.error("JWT_SECRET is required in production");
  process.exit(1);
}
const jwtSecret = JWT_SECRET || crypto.randomBytes(32).toString("hex");

const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:3000")
  .split(",").map((origin) => origin.trim()).filter(Boolean);

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin not allowed"));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({ limit: "256kb" }));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : false
});
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const SCHOOL_ROLES = ["School Admin", "Head/Proprietor", "Accountant", "Teacher", "Parent"];
const ADMIN_ROLES = ["School Admin", "Head/Proprietor"];
const FINANCE_ROLES = ["School Admin", "Head/Proprietor", "Accountant"];
const LEGACY_ROLE_MAP = { Admin: "School Admin", Teacher: "Teacher" };

async function initDB() {
  await pool.query(`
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
    INSERT INTO plans (code,name,student_limit,staff_limit,parent_portal,sms,online_payments,advanced_reports)
    VALUES
      ('FREE_TRIAL','Free Trial',50,10,false,false,false,false),
      ('BASIC','Basic',150,25,true,false,false,false),
      ('STANDARD','Standard',500,100,true,true,false,true),
      ('PREMIUM','Premium',NULL,NULL,true,true,true,true)
    ON CONFLICT (code) DO NOTHING;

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
      status TEXT NOT NULL DEFAULT 'trial' CHECK (status IN ('trial','active','suspended')),
      plan_code TEXT NOT NULL REFERENCES plans(code) DEFAULT 'FREE_TRIAL',
      trial_ends_at TIMESTAMPTZ,
      admission_prefix TEXT NOT NULL DEFAULT 'VEC',
      academic_year TEXT,
      setup_progress INTEGER NOT NULL DEFAULT 0,
      setup_complete BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      school_id UUID REFERENCES schools(id),
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','revoked')),
      platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS school_id UUID REFERENCES schools(id);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS platform_admin BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('Admin','Teacher','School Admin','Head/Proprietor','Accountant','Parent'));

    CREATE TABLE IF NOT EXISTS students (
      id SERIAL PRIMARY KEY,
      school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      admission_no TEXT NOT NULL,
      class TEXT NOT NULL,
      gender TEXT,
      date_of_birth TEXT,
      guardian_name TEXT,
      guardian_phone TEXT,
      photo TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (school_id, id),
      UNIQUE (school_id, admission_no)
    );
    CREATE TABLE IF NOT EXISTS scores (
      id SERIAL PRIMARY KEY,
      school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL,
      class TEXT NOT NULL,
      academic_year TEXT,
      term TEXT NOT NULL,
      subject TEXT NOT NULL,
      cat1 INTEGER NOT NULL DEFAULT 0,
      cat2 INTEGER NOT NULL DEFAULT 0,
      project INTEGER NOT NULL DEFAULT 0,
      exam INTEGER NOT NULL DEFAULT 0,
      class_score INTEGER,
      exam_score INTEGER,
      legacy_assessment BOOLEAN NOT NULL DEFAULT FALSE,
      FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id)
    );
    CREATE TABLE IF NOT EXISTS attendance (
      id SERIAL PRIMARY KEY,
      school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      class TEXT NOT NULL,
      date TEXT NOT NULL,
      academic_year TEXT,
      term TEXT,
      records JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (school_id, class, date)
    );
    CREATE TABLE IF NOT EXISTS comments (
      id SERIAL PRIMARY KEY,
      school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL,
      academic_year TEXT,
      term TEXT NOT NULL,
      teacher_comment TEXT,
      head_comment TEXT,
      attendance TEXT,
      conduct TEXT,
      attitude TEXT,
      reopening_date TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS fee_structures (
      id SERIAL PRIMARY KEY,
      school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      term TEXT NOT NULL,
      class TEXT,
      amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS student_fees (
      id SERIAL PRIMARY KEY,
      school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL,
      fee_structure_id INTEGER NOT NULL,
      amount_due NUMERIC(12,2) NOT NULL CHECK (amount_due >= 0),
      assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (school_id, student_id, fee_structure_id)
    );
    CREATE TABLE IF NOT EXISTS fee_payments (
      id SERIAL PRIMARY KEY,
      school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL,
      fee_structure_id INTEGER,
      amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
      payment_method TEXT NOT NULL,
      reference TEXT,
      receipt_no TEXT NOT NULL,
      paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      recorded_by INTEGER REFERENCES users(id),
      UNIQUE (school_id, receipt_no)
    );
    ALTER TABLE students ADD COLUMN IF NOT EXISTS school_id UUID;
    ALTER TABLE scores ADD COLUMN IF NOT EXISTS school_id UUID;
    ALTER TABLE attendance ADD COLUMN IF NOT EXISTS school_id UUID;
    ALTER TABLE scores ADD COLUMN IF NOT EXISTS academic_year TEXT;
    ALTER TABLE attendance ADD COLUMN IF NOT EXISTS academic_year TEXT;
    ALTER TABLE attendance ADD COLUMN IF NOT EXISTS term TEXT;
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS academic_year TEXT;
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS school_id UUID;
    ALTER TABLE fee_structures ADD COLUMN IF NOT EXISTS school_id UUID;
    ALTER TABLE student_fees ADD COLUMN IF NOT EXISTS school_id UUID;
    ALTER TABLE fee_payments ADD COLUMN IF NOT EXISTS school_id UUID;
    UPDATE scores sc SET academic_year=sh.academic_year
      FROM schools sh WHERE sc.school_id=sh.id AND sc.academic_year IS NULL AND sh.academic_year IS NOT NULL;
    UPDATE comments c SET academic_year=sh.academic_year
      FROM schools sh WHERE c.school_id=sh.id AND c.academic_year IS NULL AND sh.academic_year IS NOT NULL;
    ALTER TABLE scores DROP CONSTRAINT IF EXISTS scores_school_id_student_id_term_subject_key;
    ALTER TABLE comments DROP CONSTRAINT IF EXISTS comments_school_id_student_id_term_key;
    CREATE UNIQUE INDEX IF NOT EXISTS scores_school_student_year_term_subject_key
      ON scores(school_id,student_id,academic_year,term,subject);
    CREATE UNIQUE INDEX IF NOT EXISTS comments_school_student_year_term_key
      ON comments(school_id,student_id,academic_year,term);
    CREATE TABLE IF NOT EXISTS verification_codes (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      type TEXT NOT NULL,
      expires BIGINT NOT NULL,
      name TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS admission_counters (
      school_id UUID PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
      prefix TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      next_number BIGINT NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS attendance_overrides (
      id SERIAL PRIMARY KEY,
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
      id SERIAL PRIMARY KEY,
      school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_name TEXT,
      subject TEXT,
      UNIQUE (school_id, user_id, class_name, subject)
    );
    CREATE TABLE IF NOT EXISTS parent_student_links (
      id SERIAL PRIMARY KEY,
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
  `);

  await pool.query(`
    UPDATE users SET role='School Admin' WHERE role='Admin';
    UPDATE users SET role='Teacher' WHERE role='Teacher';
  `);
}

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}
function requireString(value, field, max = 200) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field} is required`);
  if (value.trim().length > max) throw new Error(`${field} is too long`);
  return value.trim();
}
function validatePassword(password) {
  if (!isStrongPassword(password)) throw new Error("Password must be 10+ characters with uppercase, lowercase, number and symbol");
}
function generateCode() { return crypto.randomInt(100000, 1000000).toString(); }
function hashCode(code) { return crypto.createHash("sha256").update(code).digest("hex"); }
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
  })[character]);
}
function asyncRoute(handler) { return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next); }

const loginAttempts = new Map();
const resetAttempts = new Map();
function isRateLimited(key, store) {
  const now = Date.now();
  const attempts = (store.get(key) || []).filter((time) => now - time < 15 * 60 * 1000);
  store.set(key, attempts);
  return attempts.length >= 5;
}
function recordAttempt(key, store) {
  const attempts = (store.get(key) || []).filter((time) => Date.now() - time < 15 * 60 * 1000);
  attempts.push(Date.now());
  store.set(key, attempts);
}

async function authenticateToken(req, res, next) {
  const [scheme, bearerToken] = (req.headers.authorization || "").split(" ");
  const cookieToken = (req.headers.cookie || "").split(";").map((part) => part.trim())
    .find((part) => part.startsWith("school_session="))?.slice("school_session=".length);
  const token = scheme === "Bearer" && bearerToken ? bearerToken : cookieToken;
  if (!token) return res.status(401).json({ error: "Authentication required" });
  try {
    const claims = jwt.verify(token, jwtSecret, {
      algorithms: ["HS256"], issuer: "ghana-basic-school", audience: "school-management"
    });
    const result = await pool.query(
      "SELECT u.id,u.name,u.email,u.role,u.status,u.platform_admin,u.school_id,s.status AS school_status,s.plan_code,s.trial_ends_at FROM users u LEFT JOIN schools s ON s.id=u.school_id WHERE u.id=$1",
      [claims.id]
    );
    const user = result.rows[0];
    if (!user || user.status !== "approved") return res.status(401).json({ error: "Account is revoked or no longer available" });
    if (user.platform_admin) req.platformAdmin = true;
    req.user = user;
    req.schoolId = user.school_id;
    next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return res.status(401).json({ error: "Invalid or expired session" });
    }
    next(error);
  }
}
function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role) && !(req.platformAdmin && roles.includes("Platform Admin"))) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    next();
  };
}
function requirePlatformAdmin(req, res, next) {
  if (!req.platformAdmin) return res.status(403).json({ error: "Platform administrator access required" });
  next();
}
function requireActiveSchool(req, res, next) {
  if (req.user.school_status === "suspended") return res.status(403).json({ error: "This school is suspended. Contact platform support." });
  if (req.user.school_status === "trial" && req.user.trial_ends_at && new Date(req.user.trial_ends_at).getTime() < Date.now()) {
    return res.status(402).json({ error: "The school trial has expired. Contact platform support." });
  }
  next();
}

async function audit({ schoolId, actorId, action, entityType, entityId, reason, metadata = {} }) {
  await pool.query(
    "INSERT INTO audit_logs (school_id,actor_user_id,action,entity_type,entity_id,reason,metadata) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [schoolId, actorId, action, entityType, entityId ? String(entityId) : null, reason || null, JSON.stringify(metadata)]
  );
}

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.post("/api/send-verification", asyncRoute(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const name = typeof req.body.name === "string" ? req.body.name.trim().slice(0, 100) : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "A valid email is required" });
  if (isRateLimited(email, resetAttempts)) return res.status(429).json({ error: "Too many verification requests. Try again later." });
  recordAttempt(email, resetAttempts);
  const code = generateCode();
  await pool.query("DELETE FROM verification_codes WHERE email=$1",[email]);
  await pool.query("INSERT INTO verification_codes (email,code_hash,type,expires,name) VALUES ($1,$2,'register',$3,$4)",
    [email, hashCode(code), Date.now()+10*60*1000, name]);
  if (resend) {
    await resend.emails.send({
      from: process.env.RESEND_FROM || "Ghana Basic School <onboarding@resend.dev>",
      to: email,
      subject: "Your Ghana Basic School verification code",
      html: `<p>Hello ${escapeHtml(name || "there")},</p><p>Your verification code is <strong>${code}</strong>. It expires in 10 minutes.</p>`
    }).catch((error) => console.error("Verification email failed:", error.message));
  }
  res.json({ message: "If email delivery is configured, a verification code has been sent." });
}));

app.post("/api/register-school", asyncRoute(async (req, res) => {
  if (req.body.website) return res.status(400).json({ error: "Registration could not be completed" });
  const schoolName = requireString(req.body.schoolName, "School name", 150);
  const email = normalizeEmail(req.body.email);
  const name = requireString(req.body.adminName, "Administrator name", 100);
  const academicYear = normalizeAcademicYear(req.body.academicYear || "2026/2027");
  const password = req.body.password;
  const code = String(req.body.code || "").trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code) || !academicYear) {
    return res.status(400).json({ error: "Valid email, 6-digit code, and academic year are required" });
  }
  validatePassword(password);
  const verification = await pool.query(
    "SELECT * FROM verification_codes WHERE email=$1 AND code_hash=$2 AND type='register' AND expires>$3",
    [email, hashCode(code), Date.now()]
  );
  if (!verification.rows.length) return res.status(400).json({ error: "Invalid or expired verification code" });
  const existing = await pool.query("SELECT id FROM users WHERE email=$1",[email]);
  if (existing.rows.length) return res.status(409).json({ error: "Email already registered" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const schoolId = crypto.randomUUID();
    const slug = `${schoolName.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,80)}-${crypto.randomBytes(3).toString("hex")}`;
    const school = await client.query(
      `INSERT INTO schools (id,name,slug,school_type,levels,region,district,contact_email,contact_phone,status,plan_code,academic_year,trial_ends_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'trial','FREE_TRIAL',$10,NOW()+INTERVAL '30 days') RETURNING id,name,slug`,
      [schoolId, schoolName, slug, req.body.schoolType || "Basic", Array.isArray(req.body.levels) ? req.body.levels : [],
       req.body.region || null, req.body.district || null, email, req.body.phone || null, academicYear]
    );
    const hashedPassword = await bcrypt.hash(password, 12);
    const admin = await client.query(
      "INSERT INTO users (school_id,name,email,password,role,status) VALUES ($1,$2,$3,$4,'School Admin','approved') RETURNING id,name,email,role",
      [schoolId,name,email,hashedPassword]
    );
    await client.query("INSERT INTO admission_counters (school_id,prefix,academic_year,next_number) VALUES ($1,$2,$3,1)",
      [schoolId, req.body.admissionPrefix || "VEC", academicYear]);
    await client.query("DELETE FROM verification_codes WHERE email=$1",[email]);
    await client.query("INSERT INTO audit_logs (school_id,actor_user_id,action,entity_type,entity_id) VALUES ($1,$2,'school.register','school',$1)",
      [schoolId,admin.rows[0].id]);
    await client.query("COMMIT");
    res.status(201).json({ school: school.rows[0], admin: admin.rows[0], status:"approved" });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}));

app.post("/api/forgot-password", asyncRoute(async (req,res) => {
  const email=normalizeEmail(req.body.email);
  if (!email) return res.status(400).json({error:"Email is required"});
  const user=await pool.query("SELECT id FROM users WHERE email=$1",[email]);
  if (user.rows.length) {
    const code=generateCode();
    await pool.query("DELETE FROM verification_codes WHERE email=$1 AND type='reset'",[email]);
    await pool.query("INSERT INTO verification_codes (email,code_hash,type,expires) VALUES ($1,$2,'reset',$3)",
      [email,hashCode(code),Date.now()+10*60*1000]);
    if (resend) {
      await resend.emails.send({
        from: process.env.RESEND_FROM || "Ghana Basic School <onboarding@resend.dev>",
        to:email,subject:"Ghana Basic School password reset",
        html:`<p>Your password reset code is <strong>${code}</strong>. It expires in 10 minutes.</p>`
      }).catch((error)=>console.error("Reset email failed:",error.message));
    }
  }
  res.json({message:"If the account exists, a reset code has been sent."});
}));

app.post("/api/reset-password", asyncRoute(async (req,res) => {
  const email=normalizeEmail(req.body.email);
  const code=String(req.body.code||"").trim();
  validatePassword(req.body.newPassword);
  if (!email || !/^\d{6}$/.test(code)) return res.status(400).json({error:"Valid email and 6-digit code are required"});
  if (isRateLimited(email,resetAttempts)) return res.status(429).json({error:"Too many reset attempts. Try again later."});
  recordAttempt(email,resetAttempts);
  const result=await pool.query("SELECT * FROM verification_codes WHERE email=$1 AND code_hash=$2 AND type='reset' AND expires>$3",
    [email,hashCode(code),Date.now()]);
  if (!result.rows.length) return res.status(400).json({error:"Invalid or expired code"});
  const hashedPassword=await bcrypt.hash(req.body.newPassword,12);
  await pool.query("UPDATE users SET password=$1 WHERE email=$2",[hashedPassword,email]);
  await pool.query("DELETE FROM verification_codes WHERE email=$1",[email]);
  resetAttempts.delete(email);
  res.json({message:"Password reset successfully"});
}));

app.post("/api/login", asyncRoute(async (req,res) => {
  const email=normalizeEmail(req.body.email);
  const password=typeof req.body.password==="string"?req.body.password:"";
  if (!email || !password) return res.status(400).json({error:"Email and password are required"});
  if (isRateLimited(email,loginAttempts)) return res.status(429).json({error:"Too many attempts. Try again later."});
  const result=await pool.query(
    "SELECT u.*,s.status AS school_status FROM users u LEFT JOIN schools s ON s.id=u.school_id WHERE u.email=$1",[email]);
  const user=result.rows[0];
  if (!user || !(await bcrypt.compare(password,user.password))) {
    recordAttempt(email,loginAttempts);
    return res.status(401).json({error:"Invalid email or password"});
  }
  if (user.status !== "approved") return res.status(403).json({error:"Account is awaiting approval or has been revoked"});
  if (!user.platform_admin && user.school_status==="suspended") return res.status(403).json({error:"This school is suspended"});
  loginAttempts.delete(email);
  const role=LEGACY_ROLE_MAP[user.role] || user.role;
  const token=jwt.sign(
    {id:user.id,email:user.email,name:user.name,role,schoolId:user.school_id,platformAdmin:user.platform_admin},
    jwtSecret,{expiresIn:"8h",issuer:"ghana-basic-school",audience:"school-management"});
  res.setHeader("Set-Cookie", `school_session=${encodeURIComponent(token)}; HttpOnly; ${NODE_ENV === "production" ? "Secure; " : ""}SameSite=Strict; Path=/; Max-Age=28800`);
  res.json({token,user:{id:user.id,name:user.name,email:user.email,role,schoolId:user.school_id,platformAdmin:user.platform_admin}});
}));

app.use("/api", authenticateToken);
app.use("/api",(req,res,next)=>{
  if (req.path.startsWith("/platform")) return next();
  if (req.path === "/logout") return next();
  if (req.platformAdmin) return next();
  return requireActiveSchool(req,res,next);
});

app.get("/api/me", asyncRoute(async (req, res) => {
  const assignment = req.user.role === "Teacher"
    ? await pool.query(
      "SELECT class_name FROM staff_assignments WHERE school_id=$1 AND user_id=$2 AND class_name IS NOT NULL ORDER BY class_name LIMIT 1",
      [req.schoolId, req.user.id]
    )
    : { rows: [] };
  res.json({
    id: req.user.id,
    name: req.user.name,
    email: req.user.email,
    role: LEGACY_ROLE_MAP[req.user.role] || req.user.role,
    schoolId: req.user.school_id,
    platformAdmin: req.platform_admin || req.user.platform_admin,
    ...(assignment.rows[0] ? { assignedClass: assignment.rows[0].class_name } : {}),
  });
}));
app.post("/api/logout", (req, res) => {
  res.setHeader("Set-Cookie", `school_session=; HttpOnly; ${NODE_ENV === "production" ? "Secure; " : ""}SameSite=Strict; Path=/; Max-Age=0`);
  res.json({ message: "Logged out" });
});

app.get("/api/pending-users",requireRole("School Admin","Head/Proprietor"),asyncRoute(async(req,res)=>{
  const result=await pool.query("SELECT id,name,email,role,created_at FROM users WHERE school_id=$1 AND status='pending' ORDER BY created_at DESC",[req.schoolId]);
  res.json(result.rows);
}));
app.get("/api/all-users",requireRole("School Admin","Head/Proprietor"),asyncRoute(async(req,res)=>{
  const result=await pool.query("SELECT id,name,email,role,status,created_at FROM users WHERE school_id=$1 ORDER BY created_at DESC",[req.schoolId]);
  res.json(result.rows);
}));
app.get("/api/staff-assignments",requireRole("School Admin","Head/Proprietor","Teacher"),asyncRoute(async(req,res)=>{
  const userId=req.user.role==="Teacher"?req.user.id:Number(req.query.userId||req.user.id);
  if (!Number.isInteger(userId)) return res.status(400).json({error:"Valid userId is required"});
  if (userId!==req.user.id&&!canManageAcademicRecords(req.user)) return res.status(403).json({error:"You may only view your own assignments"});
  const result=await pool.query(`
    SELECT a.id,a.user_id AS "userId",a.class_name AS "className",a.subject
    FROM staff_assignments a
    JOIN users u ON u.id=a.user_id AND u.school_id=a.school_id
    WHERE a.school_id=$1 AND a.user_id=$2 AND u.role='Teacher'
    ORDER BY a.class_name,a.subject`,[req.schoolId,userId]);
  res.json(result.rows);
}));
app.post("/api/staff-assignments",requireRole("School Admin","Head/Proprietor"),asyncRoute(async(req,res)=>{
  const userId=Number(req.body.userId);
  const className=requireString(req.body.className,"Class",30);
  const subject=req.body.subject?requireString(req.body.subject,"Subject",100):null;
  if (!Number.isInteger(userId)) return res.status(400).json({error:"Valid userId is required"});
  const teacher=await pool.query("SELECT id FROM users WHERE id=$1 AND school_id=$2 AND role='Teacher' AND status='approved'",[userId,req.schoolId]);
  if (!teacher.rows.length) return res.status(404).json({error:"Approved teacher not found"});
  const existing=await pool.query(`
    SELECT id FROM staff_assignments
    WHERE school_id=$1 AND user_id=$2 AND class_name=$3 AND subject IS NOT DISTINCT FROM $4`,
  [req.schoolId,userId,className,subject]);
  if (existing.rows.length) return res.status(409).json({error:"This assignment already exists"});
  const result=await pool.query(`
    INSERT INTO staff_assignments (school_id,user_id,class_name,subject)
    VALUES ($1,$2,$3,$4)
    RETURNING id,user_id AS "userId",class_name AS "className",subject`,
  [req.schoolId,userId,className,subject]);
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"staff.assignment_created",entityType:"staff_assignment",entityId:result.rows[0].id,metadata:{userId,className,subject}});
  res.status(201).json(result.rows[0]);
}));
app.delete("/api/staff-assignments/:id",requireRole("School Admin","Head/Proprietor"),asyncRoute(async(req,res)=>{
  const assignmentId=Number(req.params.id);
  if (!Number.isInteger(assignmentId)) return res.status(400).json({error:"Valid assignmentId is required"});
  const result=await pool.query("DELETE FROM staff_assignments WHERE id=$1 AND school_id=$2 RETURNING id,user_id,class_name,subject",[assignmentId,req.schoolId]);
  if (!result.rows.length) return res.status(404).json({error:"Assignment not found"});
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"staff.assignment_deleted",entityType:"staff_assignment",entityId:assignmentId,metadata:result.rows[0]});
  res.status(204).send();
}));
app.post("/api/approve-user",requireRole("School Admin","Head/Proprietor"),asyncRoute(async(req,res)=>{
  const userId=Number(req.body.userId);
  if (!Number.isInteger(userId)) return res.status(400).json({error:"Valid userId is required"});
  await pool.query("UPDATE users SET status='approved' WHERE id=$1 AND school_id=$2",[userId,req.schoolId]);
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"role.approved",entityType:"user",entityId:userId});
  res.json({message:"User approved"});
}));
app.post("/api/revoke-user",requireRole("School Admin","Head/Proprietor"),asyncRoute(async(req,res)=>{
  const userId=Number(req.body.userId);
  if (!Number.isInteger(userId)) return res.status(400).json({error:"Valid userId is required"});
  if (userId===req.user.id) return res.status(400).json({error:"You cannot revoke your own account"});
  await pool.query("UPDATE users SET status='revoked' WHERE id=$1 AND school_id=$2",[userId,req.schoolId]);
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"role.revoked",entityType:"user",entityId:userId});
  res.json({message:"User access revoked"});
}));
app.post("/api/delete-user",requireRole("School Admin","Head/Proprietor"),asyncRoute(async(req,res)=>{
  const userId=Number(req.body.userId);
  if (!Number.isInteger(userId)) return res.status(400).json({error:"Valid userId is required"});
  if (userId===req.user.id) return res.status(400).json({error:"You cannot delete your own account"});
  await pool.query("DELETE FROM users WHERE id=$1 AND school_id=$2",[userId,req.schoolId]);
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"role.deleted",entityType:"user",entityId:userId});
  res.json({message:"User deleted"});
}));

app.get("/api/platform/schools",requirePlatformAdmin,asyncRoute(async(req,res)=>{
  const result=await pool.query(`
    SELECT s.*,p.name AS plan_name,
      (SELECT COUNT(*) FROM students st WHERE st.school_id=s.id) AS student_count,
      (SELECT COUNT(*) FROM users u WHERE u.school_id=s.id AND u.status='approved') AS staff_count
    FROM schools s JOIN plans p ON p.code=s.plan_code ORDER BY s.created_at DESC`);
  res.json(result.rows);
}));
app.post("/api/platform/schools/:id/suspend",requirePlatformAdmin,asyncRoute(async(req,res)=>{
  await pool.query("UPDATE schools SET status='suspended' WHERE id=$1",[req.params.id]);
  await audit({schoolId:req.params.id,actorId:req.user.id,action:"school.suspended",entityType:"school",entityId:req.params.id,reason:req.body.reason});
  res.json({message:"School suspended"});
}));
app.post("/api/platform/schools/:id/reactivate",requirePlatformAdmin,asyncRoute(async(req,res)=>{
  await pool.query("UPDATE schools SET status='active' WHERE id=$1",[req.params.id]);
  await audit({schoolId:req.params.id,actorId:req.user.id,action:"school.reactivated",entityType:"school",entityId:req.params.id});
  res.json({message:"School reactivated"});
}));
app.post("/api/platform/schools/:id/plan",requirePlatformAdmin,asyncRoute(async(req,res)=>{
  const plan=String(req.body.planCode||"");
  const exists=await pool.query("SELECT code FROM plans WHERE code=$1",[plan]);
  if (!exists.rows.length) return res.status(400).json({error:"Unknown plan"});
  await pool.query("UPDATE schools SET plan_code=$1 WHERE id=$2",[plan,req.params.id]);
  await audit({schoolId:req.params.id,actorId:req.user.id,action:"school.plan_changed",entityType:"school",entityId:req.params.id,metadata:{plan}});
  res.json({message:"Plan updated"});
}));
app.post("/api/platform/support-access",requirePlatformAdmin,asyncRoute(async(req,res)=>{
  const schoolId=requireString(req.body.schoolId,"School ID");
  await audit({schoolId,actorId:req.user.id,action:"support.access_requested",entityType:"school",entityId:schoolId,reason:req.body.reason,metadata:{expiresInMinutes:30}});
  res.status(201).json({message:"Support access logged"});
}));

async function enforcePlanLimit(schoolId, type) {
  const result = await pool.query(`
    SELECT s.plan_code,p.student_limit,p.staff_limit,
      (SELECT COUNT(*) FROM students WHERE school_id=$1) AS students,
      (SELECT COUNT(*) FROM users WHERE school_id=$1 AND status='approved') AS staff
    FROM schools s JOIN plans p ON p.code=s.plan_code
    WHERE s.id=$1`,
    [schoolId]);
  if (!result.rows.length) throw new Error("School not found");
  const row=result.rows[0];
  if (type==="student" && row.student_limit !== null && Number(row.students)>=Number(row.student_limit)) {
    const error=new Error("Your plan has reached the student limit. Upgrade to add more students.");
    error.statusCode=402;
    throw error;
  }
  if (type==="staff" && row.staff_limit !== null && Number(row.staff)<Number(row.staff_limit)) return;
  if (type==="staff" && row.staff_limit !== null) {
    const error=new Error("Your plan has reached the staff limit. Upgrade to add more staff.");
    error.statusCode=402;
    throw error;
  }
}

function canManageAcademicRecords(user) {
  return ["School Admin", "Head/Proprietor"].includes(user.role);
}

async function hasClassAssignment(user, className, subject) {
  if (canManageAcademicRecords(user)) return true;
  if (user.role !== "Teacher") return false;
  const result = await pool.query(`
    SELECT 1 FROM staff_assignments
    WHERE school_id=$1 AND user_id=$2 AND class_name=$3
      AND ($4::text IS NULL OR subject IS NULL OR subject=$4)
    LIMIT 1`,
  [user.school_id, user.id, className, subject || null]);
  return result.rows.length > 0;
}

app.get("/api/school",asyncRoute(async(req,res)=>{
  const result=await pool.query("SELECT id,name,slug,school_type,levels,region,district,contact_email,contact_phone,address,logo_url,status,plan_code,trial_ends_at,admission_prefix,academic_year,setup_progress,setup_complete FROM schools WHERE id=$1",[req.schoolId]);
  res.json(result.rows[0]||null);
}));
app.post("/api/school/setup",requireRole("School Admin","Head/Proprietor"),asyncRoute(async(req,res)=>{
  const progress=Math.min(100,Math.max(0,Number(req.body.progress)||0));
  const academicYear=req.body.academicYear===undefined?null:normalizeAcademicYear(req.body.academicYear);
  if (req.body.academicYear!==undefined&&!academicYear) return res.status(400).json({error:"Use a valid academic year in the format YYYY/YYYY"});
  const update=await pool.query(`
    UPDATE schools SET
      name=COALESCE(NULLIF($2,''),name),
      region=COALESCE($3,region),
      district=COALESCE($4,district),
      contact_email=COALESCE($5,contact_email),
      contact_phone=COALESCE($6,contact_phone),
      address=COALESCE($7,address),
      logo_url=COALESCE($8,logo_url),
      academic_year=COALESCE($9,academic_year),
      admission_prefix=COALESCE($10,admission_prefix),
      setup_progress=$11,
      setup_complete=$11>=100
    WHERE id=$1
    RETURNING id,name,setup_progress,setup_complete`,
    [req.schoolId,
     typeof req.body.name==="string"?req.body.name.slice(0,150):null,
     req.body.region||null,req.body.district||null,req.body.contactEmail||null,
     req.body.contactPhone||null,req.body.address||null,req.body.logoUrl||null,
     academicYear,req.body.admissionPrefix||null,progress]);
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"school.setup_updated",entityType:"school",entityId:req.schoolId,metadata:{progress}});
  res.json(update.rows[0]);
}));

app.get("/api/fee-structures",requireRole("School Admin","Head/Proprietor","Accountant"),asyncRoute(async(req,res)=>{
  const result=await pool.query(`
    SELECT id,name,academic_year AS "academicYear",term,class,amount,active,created_at AS "createdAt"
    FROM fee_structures WHERE school_id=$1 ORDER BY created_at DESC`,[req.schoolId]);
  res.json(result.rows);
}));
app.post("/api/fee-structures",requireRole("School Admin","Head/Proprietor","Accountant"),asyncRoute(async(req,res)=>{
  const name=requireString(req.body.name,"Fee name",100);
  const academicYear=normalizeAcademicYear(req.body.academicYear);
  const term=normalizeAcademicTerm(req.body.term);
  const amount=Number(req.body.amount);
  const className=req.body.class?requireString(req.body.class,"Class",30):null;
  if (!academicYear) return res.status(400).json({error:"Use a valid academic year in the format YYYY/YYYY"});
  if (!term) return res.status(400).json({error:"Select a valid academic term"});
  if (!Number.isFinite(amount)||amount<0) return res.status(400).json({error:"Amount must be a positive number"});
  const result=await pool.query(`
    INSERT INTO fee_structures (school_id,name,academic_year,term,class,amount)
    VALUES ($1,$2,$3,$4,$5,$6)
    RETURNING id,name,academic_year AS "academicYear",term,class,amount,active`,
    [req.schoolId,name,academicYear,term,className,amount]);
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"fee.structure_created",entityType:"fee_structure",entityId:result.rows[0].id});
  res.status(201).json(result.rows[0]);
}));

app.post("/api/fees/assign",requireRole("School Admin","Head/Proprietor","Accountant"),asyncRoute(async(req,res)=>{
  const feeStructureId=Number(req.body.feeStructureId);
  if (!Number.isInteger(feeStructureId)) return res.status(400).json({error:"Valid feeStructureId is required"});
  const structure=await pool.query("SELECT * FROM fee_structures WHERE id=$1 AND school_id=$2 AND active=TRUE",[feeStructureId,req.schoolId]);
  if (!structure.rows.length) return res.status(404).json({error:"Fee structure not found"});
  let studentIds=Array.isArray(req.body.studentIds)?req.body.studentIds.map(Number).filter(Number.isInteger):[];
  if (!studentIds.length&&req.body.class) {
    const students=await pool.query("SELECT id FROM students WHERE school_id=$1 AND class=$2",[req.schoolId,requireString(req.body.class,"Class",30)]);
    studentIds=students.rows.map((row)=>row.id);
  }
  if (!studentIds.length) return res.status(400).json({error:"Select at least one student or class"});
  for (const studentId of studentIds) {
    const paid=await pool.query("SELECT COALESCE(SUM(amount),0) AS paid FROM fee_payments WHERE school_id=$1 AND student_id=$2 AND fee_structure_id=$3",[req.schoolId,studentId,feeStructureId]);
    if (Number(paid.rows[0].paid)>Number(structure.rows[0].amount)) return res.status(400).json({error:"Fee cannot be reassigned below the amount already paid"});
    await pool.query(`
      INSERT INTO student_fees (school_id,student_id,fee_structure_id,amount_due)
      VALUES ($1,$2,$3,$4)
      ON CONFLICT (school_id,student_id,fee_structure_id) DO UPDATE SET amount_due=EXCLUDED.amount_due`,
      [req.schoolId,studentId,feeStructureId,structure.rows[0].amount]);
  }
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"fee.assigned",entityType:"fee_structure",entityId:feeStructureId,metadata:{studentIds}});
  res.json({message:`${studentIds.length} student fee assignment(s) saved`});
}));

app.get("/api/fees/statements",requireRole("School Admin","Head/Proprietor","Accountant"),asyncRoute(async(req,res)=>{
  const result=await pool.query(`
    SELECT s.id AS "studentId",s.name,s.admission_no AS "admissionNo",s.class,
      fs.id AS "feeStructureId",fs.name AS "feeName",fs.academic_year AS "academicYear",fs.term,
      sf.amount_due AS "amountDue",
      COALESCE((SELECT SUM(fp.amount) FROM fee_payments fp WHERE fp.school_id=$1 AND fp.student_id=s.id AND fp.fee_structure_id=fs.id),0) AS "amountPaid",
      sf.amount_due-COALESCE((SELECT SUM(fp.amount) FROM fee_payments fp WHERE fp.school_id=$1 AND fp.student_id=s.id AND fp.fee_structure_id=fs.id),0) AS balance
    FROM student_fees sf
    JOIN students s ON s.school_id=sf.school_id AND s.id=sf.student_id
    JOIN fee_structures fs ON fs.school_id=sf.school_id AND fs.id=sf.fee_structure_id
    WHERE sf.school_id=$1 ORDER BY s.name,fs.academic_year DESC,fs.term`,[req.schoolId]);
  res.json(result.rows);
}));

app.get("/api/fees/payments",requireRole("School Admin","Head/Proprietor","Accountant"),asyncRoute(async(req,res)=>{
  const result=await pool.query(`
    SELECT fp.id,fp.amount,fp.payment_method AS "paymentMethod",fp.reference,fp.receipt_no AS "receiptNo",fp.paid_at AS "paidAt",
      s.id AS "studentId",s.name AS "studentName",s.admission_no AS "admissionNo",fs.name AS "feeName"
    FROM fee_payments fp
    JOIN students s ON s.school_id=fp.school_id AND s.id=fp.student_id
    LEFT JOIN fee_structures fs ON fs.school_id=fp.school_id AND fs.id=fp.fee_structure_id
    WHERE fp.school_id=$1 ORDER BY fp.paid_at DESC`,[req.schoolId]);
  res.json(result.rows);
}));

app.post("/api/fees/payments",requireRole("School Admin","Head/Proprietor","Accountant"),asyncRoute(async(req,res)=>{
  const studentId=Number(req.body.studentId);
  const feeStructureId=req.body.feeStructureId?Number(req.body.feeStructureId):null;
  const amount=Number(req.body.amount);
  const method=requireString(req.body.paymentMethod||"Cash","Payment method",30);
  if (!Number.isInteger(studentId)||!Number.isFinite(amount)||amount<=0) return res.status(400).json({error:"Valid student and payment amount are required"});
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    const student=await client.query("SELECT id FROM students WHERE school_id=$1 AND id=$2",[req.schoolId,studentId]);
    if (!student.rows.length) {await client.query("ROLLBACK");return res.status(404).json({error:"Student not found"});}
    if (feeStructureId) {
      const fee=await client.query(`
        SELECT sf.amount_due,
          COALESCE((SELECT SUM(amount) FROM fee_payments WHERE school_id=$1 AND student_id=$2 AND fee_structure_id=$3),0) AS paid
        FROM student_fees sf WHERE sf.school_id=$1 AND sf.student_id=$2 AND sf.fee_structure_id=$3 FOR UPDATE`,
        [req.schoolId,studentId,feeStructureId]);
      if (!fee.rows.length) {await client.query("ROLLBACK");return res.status(404).json({error:"Fee has not been assigned to this student"});}
      const balance=Number(fee.rows[0].amount_due)-Number(fee.rows[0].paid);
      if (amount>balance) {await client.query("ROLLBACK");return res.status(400).json({error:`Payment exceeds outstanding balance of ${balance.toFixed(2)}`});}
    }
    const receiptNo=`${req.schoolId.slice(0,8).toUpperCase()}-${new Date().getFullYear()}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
    const result=await client.query(`
      INSERT INTO fee_payments (school_id,student_id,fee_structure_id,amount,payment_method,reference,receipt_no,recorded_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      RETURNING id,amount,payment_method AS "paymentMethod",reference,receipt_no AS "receiptNo",paid_at AS "paidAt"`,
      [req.schoolId,studentId,feeStructureId,amount,method,req.body.reference?String(req.body.reference).slice(0,100):null,receiptNo,req.user.id]);
    await client.query("COMMIT");
    await audit({schoolId:req.schoolId,actorId:req.user.id,action:"payment.recorded",entityType:"payment",entityId:result.rows[0].id,metadata:{amount,studentId}});
    res.status(201).json(result.rows[0]);
  } catch(error) {
    await client.query("ROLLBACK").catch(()=>{});
    throw error;
  } finally {
    client.release();
  }
}));

app.get("/api/fees/summary",requireRole("School Admin","Head/Proprietor","Accountant"),asyncRoute(async(req,res)=>{
  const result=await pool.query(`
    SELECT
      (SELECT COALESCE(SUM(amount_due),0) FROM student_fees WHERE school_id=$1) AS "totalBilled",
      (SELECT COALESCE(SUM(amount),0) FROM fee_payments WHERE school_id=$1) AS "totalCollected",
      (SELECT COALESCE(SUM(amount_due),0) FROM student_fees WHERE school_id=$1 -
        (SELECT COALESCE(SUM(amount),0) FROM fee_payments WHERE school_id=$1)) AS "totalOutstanding",
      (SELECT COUNT(*) FROM fee_payments WHERE school_id=$1) AS "paymentCount"`,
    [req.schoolId]);
  res.json(result.rows[0]);
}));

app.get("/api/students",asyncRoute(async(req,res)=>{
  let query="SELECT id,name,admission_no AS \"admissionNo\",class,gender,date_of_birth AS \"dateOfBirth\",guardian_name AS \"guardianName\",guardian_phone AS \"guardianPhone\",photo,created_at AS \"createdAt\" FROM students WHERE school_id=$1";
  const params=[req.schoolId];
  if (req.user.role==="Parent") {
    query="SELECT s.id,s.name,s.admission_no AS \"admissionNo\",s.class,s.gender,s.date_of_birth AS \"dateOfBirth\",s.guardian_name AS \"guardianName\",s.guardian_phone AS \"guardianPhone\",s.photo,s.created_at AS \"createdAt\" FROM students s JOIN parent_student_links p ON p.school_id=s.school_id AND p.student_id=s.id WHERE s.school_id=$1 AND p.parent_user_id=$2";
    params.push(req.user.id);
  } else if (req.user.role==="Teacher") {
    query=`SELECT DISTINCT s.id,s.name,s.admission_no AS "admissionNo",s.class,s.gender,s.date_of_birth AS "dateOfBirth",s.guardian_name AS "guardianName",s.guardian_phone AS "guardianPhone",s.photo,s.created_at AS "createdAt"
      FROM students s JOIN staff_assignments a ON a.school_id=s.school_id AND a.class_name=s.class
      WHERE s.school_id=$1 AND a.user_id=$2`;
    params.push(req.user.id);
  }
  query+=" ORDER BY name";
  const result=await pool.query(query,params);
  res.json(result.rows);
}));

app.post("/api/students",requireRole("School Admin","Head/Proprietor","Teacher"),asyncRoute(async(req,res)=>{
  await enforcePlanLimit(req.schoolId,"student");
  const name=requireString(req.body.name,"Name",100);
  const className=requireString(req.body.class,"Class",30);
  if (!["Nursery","KG 1","KG 2","Basic 1","Basic 2","Basic 3","Basic 4","Basic 5","Basic 6","JHS 1","JHS 2","JHS 3"].includes(className)) return res.status(400).json({error:"Invalid class"});

  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[req.schoolId]);
    const counter=await client.query("SELECT prefix,academic_year,next_number FROM admission_counters WHERE school_id=$1 FOR UPDATE",[req.schoolId]);
    if (!counter.rows.length) throw new Error("Admission number counter is not configured");
    let admissionNo=req.body.admissionNo?String(req.body.admissionNo).trim().toUpperCase().slice(0,50):null;
    if (!admissionNo) {
      const row=counter.rows[0];
      const admissionYear=String(row.academic_year).split("/")[0];
      admissionNo=`${row.prefix}/${admissionYear}/${String(row.next_number).padStart(4,"0")}`;
      await client.query("UPDATE admission_counters SET next_number=next_number+1 WHERE school_id=$1",[req.schoolId]);
    }
    const result=await client.query(`
      INSERT INTO students (school_id,name,admission_no,class,gender,date_of_birth,guardian_name,guardian_phone,photo)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      RETURNING id,name,admission_no AS "admissionNo",class,gender,date_of_birth AS "dateOfBirth",guardian_name AS "guardianName",guardian_phone AS "guardianPhone",photo`,
      [req.schoolId,name,admissionNo,className,req.body.gender||null,req.body.dateOfBirth||null,req.body.guardianName||null,req.body.guardianPhone||null,typeof req.body.photo==="string"?req.body.photo.slice(0,500000):null]);
    await client.query("COMMIT");
    await audit({schoolId:req.schoolId,actorId:req.user.id,action:"student.created",entityType:"student",entityId:result.rows[0].id});
    res.status(201).json(result.rows[0]);
  } catch(error) {
    await client.query("ROLLBACK").catch(()=>{});
    throw error;
  } finally {
    client.release();
  }
}));

app.delete("/api/students/:id",requireRole("School Admin","Head/Proprietor"),asyncRoute(async(req,res)=>{
  const studentId=Number(req.params.id);
  if (!Number.isInteger(studentId)) return res.status(400).json({error:"Valid studentId is required"});
  const result=await pool.query("DELETE FROM students WHERE id=$1 AND school_id=$2",[studentId,req.schoolId]);
  if (!result.rowCount) return res.status(404).json({error:"Student not found"});
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"student.deleted",entityType:"student",entityId:studentId});
  res.status(204).send();
}));

app.get("/api/scores",requireRole("School Admin","Head/Proprietor","Teacher","Parent"),asyncRoute(async(req,res)=>{
  if (Boolean(req.query.academicYear)!==Boolean(req.query.term)) {
    return res.status(400).json({error:"academicYear and term must be provided together"});
  }
  const academicYear=req.query.academicYear?normalizeAcademicYear(String(req.query.academicYear)):null;
  const term=req.query.term?normalizeAcademicTerm(String(req.query.term)):null;
  if (req.query.academicYear&&!academicYear) return res.status(400).json({error:"Use a valid academic year in the format YYYY/YYYY"});
  if (req.query.term&&!term) return res.status(400).json({error:"Select a valid academic term"});
  let sql=`
    SELECT id,student_id AS "studentId",class,academic_year AS "academicYear",term,subject,class_score AS "classScore",exam_score AS "examScore",
      (COALESCE(class_score,0)+COALESCE(exam_score,0)) AS "totalScore",legacy_assessment AS "legacyAssessment"
    FROM scores WHERE school_id=$1`;
  const params=[req.schoolId];
  if (academicYear&&term) {
    params.push(academicYear,term);
    sql+=" AND academic_year=$2 AND term=$3";
  }
  if (req.user.role==="Teacher") {
    sql+=` AND EXISTS (
      SELECT 1 FROM staff_assignments a
      WHERE a.school_id=scores.school_id AND a.user_id=$${params.length+1} AND a.class_name=scores.class
        AND (a.subject IS NULL OR a.subject=scores.subject)
    )`;
    params.push(req.user.id);
  } else if (req.user.role==="Parent") {
    sql+=` AND EXISTS (
      SELECT 1 FROM parent_student_links p
      WHERE p.school_id=scores.school_id AND p.parent_user_id=$${params.length+1} AND p.student_id=scores.student_id
    )`;
    params.push(req.user.id);
  }
  const result=await pool.query(sql,params);
  res.json(result.rows);
}));

app.post("/api/scores",requireRole("School Admin","Head/Proprietor","Teacher"),asyncRoute(async(req,res)=>{
  const scores=req.body.scores;
  if (!Array.isArray(scores)||scores.length>200) return res.status(400).json({error:"Scores must be an array"});
  for (const score of scores) {
    if (!score||typeof score!=="object"||Array.isArray(score)) return res.status(400).json({error:"Each score must be an object"});
    const classScore=Number(score.classScore);
    const examScore=Number(score.examScore);
    if (!validateAssessment(classScore,examScore)) return res.status(400).json({error:"Class Score must be 0-30 and Examination Score must be 0-70"});
    const studentId=Number(score.studentId);
    if (!Number.isInteger(studentId)) return res.status(400).json({error:"Valid studentId is required"});
    const className=requireString(score.class,"Class",30);
    const subject=requireString(score.subject,"Subject",100);
    const academicYear=normalizeAcademicYear(score.academicYear||req.body.academicYear);
    const term=normalizeAcademicTerm(score.term||req.body.term);
    if (!academicYear) return res.status(400).json({error:"Each score requires a valid academic year"});
    if (!term) return res.status(400).json({error:"Each score requires a valid academic term"});
    const student=await pool.query("SELECT id,class FROM students WHERE id=$1 AND school_id=$2",[studentId,req.schoolId]);
    if (!student.rows.length) return res.status(404).json({error:"Student not found"});
    if (student.rows[0].class!==className) return res.status(400).json({error:"The score class must match the student's current class"});
    if (!await hasClassAssignment(req.user,className,subject)) return res.status(403).json({error:"You are not assigned to this class and subject"});
    await pool.query(`
      INSERT INTO scores (school_id,student_id,class,academic_year,term,subject,class_score,exam_score,legacy_assessment)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,FALSE)
      ON CONFLICT (school_id,student_id,academic_year,term,subject)
      DO UPDATE SET class=EXCLUDED.class,class_score=EXCLUDED.class_score,exam_score=EXCLUDED.exam_score,legacy_assessment=FALSE`,
      [req.schoolId,studentId,className,academicYear,term,subject,classScore,examScore]);
  }
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"marks.changed",entityType:"scores",metadata:{count:scores.length}});
  res.json({message:"Scores saved"});
}));

app.get("/api/attendance",requireRole("School Admin","Head/Proprietor","Teacher","Parent"),asyncRoute(async(req,res)=>{
  if (Boolean(req.query.academicYear)!==Boolean(req.query.term)) {
    return res.status(400).json({error:"academicYear and term must be provided together"});
  }
  const academicYear=req.query.academicYear?normalizeAcademicYear(String(req.query.academicYear)):null;
  const term=req.query.term?normalizeAcademicTerm(String(req.query.term)):null;
  if (req.query.academicYear&&!academicYear) return res.status(400).json({error:"Use a valid academic year in the format YYYY/YYYY"});
  if (req.query.term&&!term) return res.status(400).json({error:"Select a valid academic term"});
  let sql="SELECT * FROM attendance WHERE school_id=$1";
  const params=[req.schoolId];
  if (academicYear&&term) {
    params.push(academicYear,term);
    sql+=" AND academic_year=$2 AND term=$3";
  }
  if (req.user.role==="Teacher") {
    sql+=` AND EXISTS (SELECT 1 FROM staff_assignments a WHERE a.school_id=attendance.school_id AND a.user_id=$${params.length+1} AND a.class_name=attendance.class)`;
    params.push(req.user.id);
  } else if (req.user.role==="Parent") {
    sql+=` AND class IN (SELECT DISTINCT s.class FROM students s JOIN parent_student_links p ON p.school_id=s.school_id AND p.student_id=s.id WHERE s.school_id=$1 AND p.parent_user_id=$${params.length+1})`;
    params.push(req.user.id);
  }
  const result=await pool.query(`${sql} ORDER BY date DESC`,params);
  if (req.user.role!=="Parent") return res.json(result.rows);
  const links=await pool.query("SELECT student_id FROM parent_student_links WHERE school_id=$1 AND parent_user_id=$2",[req.schoolId,req.user.id]);
  const studentIds=new Set(links.rows.map((row)=>String(row.student_id)));
  res.json(result.rows.map((row)=>({
    ...row,
    records:Object.fromEntries(Object.entries(row.records || {}).filter(([studentId])=>studentIds.has(studentId)))
  })));
}));
app.post("/api/attendance",requireRole("School Admin","Head/Proprietor","Teacher"),asyncRoute(async(req,res)=>{
  const date=requireString(req.body.date,"Date",10);
  const className=requireString(req.body.class,"Class",30);
  const academicYear=normalizeAcademicYear(req.body.academicYear);
  const term=normalizeAcademicTerm(req.body.term);
  if (!academicYear) return res.status(400).json({error:"A valid academic year is required"});
  if (!term) return res.status(400).json({error:"A valid academic term is required"});
  if (!isValidCalendarDate(date) || !req.body.records || typeof req.body.records!=="object" || Array.isArray(req.body.records)) {
    return res.status(400).json({error:"Valid date, class and attendance records are required"});
  }
  if (!await hasClassAssignment(req.user,className)) return res.status(403).json({error:"You are not assigned to this class"});
  const roster=await pool.query("SELECT id FROM students WHERE school_id=$1 AND class=$2 ORDER BY id",[req.schoolId,className]);
  const rosterIds=roster.rows.map((student)=>String(student.id));
  if (!hasExactAttendanceRoster(req.body.records,rosterIds)) {
    return res.status(400).json({error:"Attendance must include each student in the selected class exactly once"});
  }
  await pool.query(`
    INSERT INTO attendance (school_id,class,date,academic_year,term,records) VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (school_id,class,date) DO UPDATE SET academic_year=EXCLUDED.academic_year,term=EXCLUDED.term,records=EXCLUDED.records`,
    [req.schoolId,className,date,academicYear,term,req.body.records]);
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"attendance.changed",entityType:"attendance",entityId:`${className}:${date}`,metadata:{className,date,academicYear,term,studentCount:Object.keys(req.body.records).length}});
  res.json({message:"Attendance saved"});
}));

app.get("/api/comments",requireRole("School Admin","Head/Proprietor","Teacher","Parent"),asyncRoute(async(req,res)=>{
  const {studentId}=req.query;
  if (!studentId||!req.query.academicYear||!req.query.term) return res.status(400).json({error:"studentId, academicYear and term are required"});
  const id=Number(studentId);
  if (!Number.isInteger(id)) return res.status(400).json({error:"Valid studentId is required"});
  const academicYear=normalizeAcademicYear(String(req.query.academicYear));
  const term=normalizeAcademicTerm(String(req.query.term));
  if (!academicYear) return res.status(400).json({error:"Use a valid academic year in the format YYYY/YYYY"});
  if (!term) return res.status(400).json({error:"Select a valid academic term"});
  let sql="SELECT c.* FROM comments c JOIN students s ON s.school_id=c.school_id AND s.id=c.student_id WHERE c.school_id=$1 AND c.student_id=$2 AND c.academic_year=$3 AND c.term=$4";
  const params=[req.schoolId,id,academicYear,term];
  if (req.user.role==="Teacher") {
    sql+=" AND EXISTS (SELECT 1 FROM staff_assignments a WHERE a.school_id=s.school_id AND a.user_id=$5 AND a.class_name=s.class)";
    params.push(req.user.id);
  } else if (req.user.role==="Parent") {
    sql+=" AND EXISTS (SELECT 1 FROM parent_student_links p WHERE p.school_id=s.school_id AND p.parent_user_id=$5 AND p.student_id=s.id)";
    params.push(req.user.id);
  }
  const result=await pool.query(sql,params);
  res.json(result.rows[0]||null);
}));
app.post("/api/comments",requireRole("School Admin","Head/Proprietor","Teacher"),asyncRoute(async(req,res)=>{
  const studentId=Number(req.body.studentId);
  const academicYear=normalizeAcademicYear(req.body.academicYear);
  const term=normalizeAcademicTerm(req.body.term);
  if (!academicYear) return res.status(400).json({error:"A valid academic year is required"});
  if (!term) return res.status(400).json({error:"A valid academic term is required"});
  if (!Number.isInteger(studentId)) return res.status(400).json({error:"Valid studentId is required"});
  const student=await pool.query("SELECT id,class FROM students WHERE school_id=$1 AND id=$2",[req.schoolId,studentId]);
  if (!student.rows.length) return res.status(404).json({error:"Student not found"});
  if (!await hasClassAssignment(req.user,student.rows[0].class)) return res.status(403).json({error:"You are not assigned to this class"});
  if (req.user.role==="Teacher") {
    await pool.query(`
      INSERT INTO comments (school_id,student_id,academic_year,term,teacher_comment,conduct,attitude)
      VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (school_id,student_id,academic_year,term) DO UPDATE SET teacher_comment=EXCLUDED.teacher_comment,
        conduct=EXCLUDED.conduct,attitude=EXCLUDED.attitude,updated_at=NOW()`,
    [req.schoolId,studentId,academicYear,term,String(req.body.teacherComment||"").slice(0,1000),
      String(req.body.conduct||"").slice(0,100),String(req.body.attitude||"").slice(0,100)]);
  } else {
    await pool.query(`
      INSERT INTO comments (school_id,student_id,academic_year,term,teacher_comment,head_comment,attendance,conduct,attitude,reopening_date)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (school_id,student_id,academic_year,term) DO UPDATE SET teacher_comment=EXCLUDED.teacher_comment,head_comment=EXCLUDED.head_comment,
        attendance=EXCLUDED.attendance,conduct=EXCLUDED.conduct,attitude=EXCLUDED.attitude,reopening_date=EXCLUDED.reopening_date,updated_at=NOW()`,
      [req.schoolId,studentId,academicYear,term,String(req.body.teacherComment||"").slice(0,1000),String(req.body.headComment||"").slice(0,1000),
       String(req.body.attendance||"").slice(0,100),String(req.body.conduct||"").slice(0,100),String(req.body.attitude||"").slice(0,100),String(req.body.reopeningDate||"").slice(0,20)]);
  }
  await audit({schoolId:req.schoolId,actorId:req.user.id,action:"report.comments_changed",entityType:"comment",entityId:`${studentId}:${academicYear}:${term}`});
  res.json({message:"Comments saved"});
}));

app.use((error,req,res,next)=>{
  if (error.message==="Origin not allowed") return res.status(403).json({error:"Origin not allowed"});
  if (error.type==="entity.too.large") return res.status(413).json({error:"Request too large"});
  if (error.statusCode) return res.status(error.statusCode).json({error:error.message});
  if (error.code==="23505") return res.status(409).json({error:"This record already exists"});
  console.error(error.message);
  res.status(500).json({error:"An unexpected error occurred"});
});

initDB().then(()=>{
  app.listen(PORT,()=>console.log(`Backend listening on port ${PORT}`));
}).catch((error)=>{
  console.error("Database initialization failed:",error.message);
  process.exit(1);
});
