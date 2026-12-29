import crypto from "crypto";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Resend } from "resend";
import pkg from "pg";
import { validateAssessment, validatePassword as isStrongPassword } from "./validation.js";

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
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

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
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({ limit: "256kb" }));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : false
});

const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('Admin', 'Teacher')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'revoked')),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS students (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      admission_no TEXT UNIQUE NOT NULL,
      class TEXT NOT NULL,
      gender TEXT,
      date_of_birth TEXT,
      guardian_name TEXT,
      guardian_phone TEXT,
      photo TEXT,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS scores (
      id SERIAL PRIMARY KEY,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class TEXT NOT NULL,
      term TEXT NOT NULL,
      subject TEXT NOT NULL,
      cat1 INTEGER NOT NULL DEFAULT 0,
      cat2 INTEGER NOT NULL DEFAULT 0,
      project INTEGER NOT NULL DEFAULT 0,
      exam INTEGER NOT NULL DEFAULT 0,
      UNIQUE (student_id, term, subject)
    );
    CREATE TABLE IF NOT EXISTS attendance (
      id SERIAL PRIMARY KEY,
      date TEXT NOT NULL,
      records JSONB NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      UNIQUE (date)
    );
    CREATE TABLE IF NOT EXISTS verification_codes (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      type TEXT NOT NULL,
      expires BIGINT NOT NULL,
      name TEXT
    );
    CREATE TABLE IF NOT EXISTS comments (
      id SERIAL PRIMARY KEY,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      term TEXT NOT NULL,
      teacher_comment TEXT,
      head_comment TEXT,
      attendance TEXT,
      conduct TEXT,
      attitude TEXT,
      reopening_date TEXT,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      UNIQUE (student_id, term)
    );
    CREATE TABLE IF NOT EXISTS fee_structures (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      term TEXT NOT NULL,
      class TEXT,
      amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS student_fees (
      id SERIAL PRIMARY KEY,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      fee_structure_id INTEGER NOT NULL REFERENCES fee_structures(id) ON DELETE CASCADE,
      amount_due NUMERIC(12,2) NOT NULL CHECK (amount_due >= 0),
      assigned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      UNIQUE (student_id, fee_structure_id)
    );
    CREATE TABLE IF NOT EXISTS fee_payments (
      id SERIAL PRIMARY KEY,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      fee_structure_id INTEGER REFERENCES fee_structures(id) ON DELETE SET NULL,
      amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
      payment_method TEXT NOT NULL,
      reference TEXT,
      receipt_no TEXT UNIQUE NOT NULL,
      paid_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      recorded_by INTEGER REFERENCES users(id)
    );
  `);
  await pool.query(`
    ALTER TABLE scores ADD COLUMN IF NOT EXISTS class_score INTEGER;
    ALTER TABLE scores ADD COLUMN IF NOT EXISTS exam_score INTEGER;
    ALTER TABLE scores ADD COLUMN IF NOT EXISTS legacy_assessment BOOLEAN NOT NULL DEFAULT FALSE;
    DO $$ BEGIN
      ALTER TABLE scores ADD CONSTRAINT scores_class_score_range CHECK (class_score IS NULL OR (class_score >= 0 AND class_score <= 30));
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
    DO $$ BEGIN
      ALTER TABLE scores ADD CONSTRAINT scores_exam_score_range CHECK (exam_score IS NULL OR (exam_score >= 0 AND exam_score <= 70));
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);
  await pool.query(`
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS attendance TEXT;
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS conduct TEXT;
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS attitude TEXT;
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS reopening_date TEXT;
  `);
  // Safe, proportional migration of the legacy 10/10/10/70 score fields.
  // Missing or unavailable components stay at zero and are never invented.
  await pool.query(`
    UPDATE scores
    SET
      class_score = CASE
        WHEN class_score IS NULL THEN LEAST(30, GREATEST(0, ROUND(((COALESCE(cat1,0) + COALESCE(cat2,0) + COALESCE(project,0)) * 30.0 / 30.0))))
        ELSE class_score
      END,
      exam_score = CASE
        WHEN exam_score IS NULL THEN LEAST(70, GREATEST(0, ROUND(COALESCE(exam,0) * 70.0 / 70.0)))
        ELSE exam_score
      END,
      legacy_assessment = TRUE
    WHERE class_score IS NULL OR exam_score IS NULL
  `);
}

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function requireString(value, field, max = 200) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${field} is required`);
  }
  if (value.trim().length > max) throw new Error(`${field} is too long`);
  return value.trim();
}

function validatePassword(password) {
  if (!isStrongPassword(password)) {
    throw new Error("Password must be 10+ characters with uppercase, lowercase, number and symbol");
  }
}

function generateCode() {
  return crypto.randomInt(100000, 1000000).toString();
}

function hashCode(code) {
  return crypto.createHash("sha256").update(code).digest("hex");
}

const loginAttempts = new Map();
const resetAttempts = new Map();
function isRateLimited(key) {
  const now = Date.now();
  const attempts = (loginAttempts.get(key) || []).filter((time) => now - time < 15 * 60 * 1000);
  loginAttempts.set(key, attempts);
  return attempts.length >= 5;
}
function recordAttempt(key) {
  const attempts = loginAttempts.get(key) || [];
  attempts.push(Date.now());
  loginAttempts.set(key, attempts);
}

function authenticateToken(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Authentication required" });
  }
  jwt.verify(
    token,
    jwtSecret,
    { algorithms: ["HS256"], issuer: "ghana-basic-school", audience: "school-management" },
    async (error, user) => {
      if (error) return res.status(401).json({ error: "Invalid or expired session" });
      try {
        const result = await pool.query(
          "SELECT id, name, email, role, status FROM users WHERE id = $1",
          [user.id]
        );
        const currentUser = result.rows[0];
        if (!currentUser || currentUser.status !== "approved") {
          return res.status(401).json({ error: "Account is revoked or no longer available" });
        }
        req.user = currentUser;
        next();
      } catch (databaseError) {
        next(databaseError);
      }
    }
  );
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    next();
  };
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.post("/api/send-verification", asyncRoute(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const name = typeof req.body.name === "string" ? req.body.name.trim().slice(0, 100) : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "A valid email is required" });
  }
  const code = generateCode();
  await pool.query("DELETE FROM verification_codes WHERE email = $1", [email]);
  await pool.query(
    "INSERT INTO verification_codes (email, code_hash, type, expires, name) VALUES ($1, $2, 'register', $3, $4)",
    [email, hashCode(code), Date.now() + 10 * 60 * 1000, name]
  );

  if (resend) {
    await resend.emails.send({
      from: process.env.RESEND_FROM || "Ghana Basic School <onboarding@resend.dev>",
      to: email,
      subject: "Your Ghana Basic School verification code",
      html: `<p>Hello ${name || "there"},</p><p>Your verification code is <strong>${code}</strong>. It expires in 10 minutes.</p>`
    }).catch((error) => console.error("Verification email failed:", error.message));
  }

  res.json({ message: "If email delivery is configured, a verification code has been sent." });
}));

app.post("/api/verify-and-register", asyncRoute(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const code = String(req.body.code || "").trim();
  const password = req.body.password;
  // Public registration is always restricted to Teacher. Admins must be
  // provisioned or approved by an existing administrator.
  const role = "Teacher";

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: "Valid email and 6-digit code are required" });
  }
  validatePassword(password);

  const result = await pool.query(
    "SELECT * FROM verification_codes WHERE email = $1 AND code_hash = $2 AND type = 'register'",
    [email, hashCode(code)]
  );
  const verification = result.rows[0];
  if (!verification || Date.now() > Number(verification.expires)) {
    attempts.push(Date.now());
    resetAttempts.set(email, attempts);
    if (attempts.length >= 5) {
      await pool.query("DELETE FROM verification_codes WHERE email = $1 AND type = 'reset'", [email]);
    }
    return res.status(400).json({ error: "Invalid or expired code" });
  }

  const existing = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
  if (existing.rows.length) return res.status(409).json({ error: "Email already registered" });

  const adminCount = await pool.query("SELECT COUNT(*) FROM users WHERE role = 'Admin' AND status = 'approved'");
  const status = role === "Admin" && Number(adminCount.rows[0].count) === 0 ? "approved" : "pending";
  const hashedPassword = await bcrypt.hash(password, 12);
  await pool.query(
    "INSERT INTO users (name, email, password, role, status) VALUES ($1, $2, $3, $4, $5)",
    [verification.name || "School User", email, hashedPassword, role, status]
  );
  await pool.query("DELETE FROM verification_codes WHERE email = $1", [email]);
  res.status(201).json({ message: "Account created successfully", status });
}));

app.post("/api/forgot-password", asyncRoute(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  if (!email) return res.status(400).json({ error: "Email is required" });
  resetAttempts.delete(email);

  const user = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
  if (user.rows.length) {
    const code = generateCode();
    await pool.query("DELETE FROM verification_codes WHERE email = $1", [email]);
    await pool.query(
      "INSERT INTO verification_codes (email, code_hash, type, expires) VALUES ($1, $2, 'reset', $3)",
      [email, hashCode(code), Date.now() + 10 * 60 * 1000]
    );
    if (resend) {
      await resend.emails.send({
        from: process.env.RESEND_FROM || "Ghana Basic School <onboarding@resend.dev>",
        to: email,
        subject: "Ghana Basic School password reset",
        html: `<p>Your password reset code is <strong>${code}</strong>. It expires in 10 minutes.</p>`
      }).catch((error) => console.error("Reset email failed:", error.message));
    }
  }
  res.json({ message: "If the account exists, a reset code has been sent." });
}));

app.post("/api/reset-password", asyncRoute(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const code = String(req.body.code || "").trim();
  validatePassword(req.body.newPassword);
  if (!email || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: "Valid email and 6-digit code are required" });
  }
  const now = Date.now();
  const attempts = (resetAttempts.get(email) || []).filter((time) => now - time < 15 * 60 * 1000);
  if (attempts.length >= 5) {
    return res.status(429).json({ error: "Too many reset attempts. Try again later." });
  }
  const result = await pool.query(
    "SELECT * FROM verification_codes WHERE email = $1 AND code_hash = $2 AND type = 'reset'",
    [email, hashCode(code)]
  );
  const verification = result.rows[0];
  if (!verification || Date.now() > Number(verification.expires)) {
    return res.status(400).json({ error: "Invalid or expired code" });
  }
  const hashedPassword = await bcrypt.hash(req.body.newPassword, 12);
  await pool.query("UPDATE users SET password = $1 WHERE email = $2", [hashedPassword, email]);
  await pool.query("DELETE FROM verification_codes WHERE email = $1", [email]);
  resetAttempts.delete(email);
  res.json({ message: "Password reset successfully" });
}));

app.post("/api/login", asyncRoute(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = typeof req.body.password === "string" ? req.body.password : "";
  if (!email || !password) return res.status(400).json({ error: "Email and password are required" });
  if (isRateLimited(email)) return res.status(429).json({ error: "Too many attempts. Try again later." });

  const result = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password))) {
    recordAttempt(email);
    return res.status(401).json({ error: "Invalid email or password" });
  }
  if (user.status !== "approved") {
    return res.status(403).json({ error: "Account is awaiting approval or has been revoked" });
  }

  loginAttempts.delete(email);
  const token = jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role },
    jwtSecret,
    { expiresIn: "8h", issuer: "ghana-basic-school", audience: "school-management" }
  );
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

app.use("/api", authenticateToken);

app.get("/api/pending-users", requireRole("Admin"), asyncRoute(async (req, res) => {
  const result = await pool.query("SELECT id, name, email, role, created_at FROM users WHERE status = 'pending' ORDER BY created_at DESC");
  res.json(result.rows);
}));
app.get("/api/all-users", requireRole("Admin"), asyncRoute(async (req, res) => {
  const result = await pool.query("SELECT id, name, email, role, status, created_at FROM users ORDER BY created_at DESC");
  res.json(result.rows);
}));
app.post("/api/approve-user", requireRole("Admin"), asyncRoute(async (req, res) => {
  const userId = Number(req.body.userId);
  if (!Number.isInteger(userId)) return res.status(400).json({ error: "Valid userId is required" });
  await pool.query("UPDATE users SET status = 'approved' WHERE id = $1", [userId]);
  res.json({ message: "User approved" });
}));
app.post("/api/revoke-user", requireRole("Admin"), asyncRoute(async (req, res) => {
  const userId = Number(req.body.userId);
  if (!Number.isInteger(userId)) return res.status(400).json({ error: "Valid userId is required" });
  if (userId === req.user.id) return res.status(400).json({ error: "You cannot revoke your own account" });
  await pool.query("UPDATE users SET status = 'revoked' WHERE id = $1", [userId]);
  res.json({ message: "User access revoked" });
}));
app.post("/api/delete-user", requireRole("Admin"), asyncRoute(async (req, res) => {
  const userId = Number(req.body.userId);
  if (!Number.isInteger(userId)) return res.status(400).json({ error: "Valid userId is required" });
  if (userId === req.user.id) return res.status(400).json({ error: "You cannot delete your own account" });
  await pool.query("DELETE FROM users WHERE id = $1", [userId]);
  res.json({ message: "User deleted" });
}));

app.get("/api/fee-structures", asyncRoute(async (req, res) => {
  const result = await pool.query(
    "SELECT id, name, academic_year AS \"academicYear\", term, class, amount, active, created_at AS \"createdAt\" FROM fee_structures ORDER BY created_at DESC"
  );
  res.json(result.rows);
}));
app.post("/api/fee-structures", requireRole("Admin"), asyncRoute(async (req, res) => {
  const name = requireString(req.body.name, "Fee name", 100);
  const academicYear = requireString(req.body.academicYear, "Academic year", 20);
  const term = requireString(req.body.term, "Term", 20);
  const amount = Number(req.body.amount);
  const className = req.body.class ? requireString(req.body.class, "Class", 30) : null;
  if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: "Amount must be a positive number" });
  const result = await pool.query(
    `INSERT INTO fee_structures (name, academic_year, term, class, amount)
     VALUES ($1,$2,$3,$4,$5)
     RETURNING id, name, academic_year AS "academicYear", term, class, amount, active`,
    [name, academicYear, term, className, amount]
  );
  res.status(201).json(result.rows[0]);
}));
app.post("/api/fees/assign", requireRole("Admin"), asyncRoute(async (req, res) => {
  const feeStructureId = Number(req.body.feeStructureId);
  if (!Number.isInteger(feeStructureId)) return res.status(400).json({ error: "Valid feeStructureId is required" });
  const structure = await pool.query("SELECT * FROM fee_structures WHERE id = $1 AND active = TRUE", [feeStructureId]);
  if (!structure.rows.length) return res.status(404).json({ error: "Fee structure not found" });

  let studentIds = Array.isArray(req.body.studentIds) ? req.body.studentIds.map(Number).filter(Number.isInteger) : [];
  if (!studentIds.length && req.body.class) {
    const students = await pool.query("SELECT id FROM students WHERE class = $1", [requireString(req.body.class, "Class", 30)]);
    studentIds = students.rows.map((row) => row.id);
  }
  if (!studentIds.length) return res.status(400).json({ error: "Select at least one student or class" });

  for (const studentId of studentIds) {
    const paid = await pool.query(
      "SELECT COALESCE(SUM(amount),0) AS paid FROM fee_payments WHERE student_id=$1 AND fee_structure_id=$2",
      [studentId, feeStructureId]
    );
    if (Number(paid.rows[0].paid) > Number(structure.rows[0].amount)) {
      return res.status(400).json({
        error: "Fee cannot be reassigned below the amount already paid"
      });
    }
    await pool.query(
      `INSERT INTO student_fees (student_id, fee_structure_id, amount_due)
       VALUES ($1,$2,$3)
       ON CONFLICT (student_id, fee_structure_id) DO UPDATE SET amount_due=EXCLUDED.amount_due`,
      [studentId, feeStructureId, structure.rows[0].amount]
    );
  }
  res.json({ message: `${studentIds.length} student fee assignment(s) saved` });
}));
app.get("/api/fees/statements", asyncRoute(async (req, res) => {
  const result = await pool.query(`
    SELECT s.id AS "studentId", s.name, s.admission_no AS "admissionNo", s.class,
      fs.id AS "feeStructureId", fs.name AS "feeName", fs.academic_year AS "academicYear", fs.term,
      sf.amount_due AS "amountDue",
      COALESCE((
        SELECT SUM(fp.amount) FROM fee_payments fp
        WHERE fp.student_id=s.id AND fp.fee_structure_id=fs.id
      ),0) AS "amountPaid",
      (sf.amount_due - COALESCE((
        SELECT SUM(fp.amount) FROM fee_payments fp
        WHERE fp.student_id=s.id AND fp.fee_structure_id=fs.id
      ),0)) AS "balance"
    FROM student_fees sf
    JOIN students s ON s.id=sf.student_id
    JOIN fee_structures fs ON fs.id=sf.fee_structure_id
    ORDER BY s.name, fs.academic_year DESC, fs.term
  `);
  res.json(result.rows);
}));
app.get("/api/fees/student/:studentId", asyncRoute(async (req, res) => {
  const studentId = Number(req.params.studentId);
  if (!Number.isInteger(studentId)) return res.status(400).json({ error: "Valid studentId is required" });
  const student = await pool.query(
    "SELECT id, name, admission_no AS \"admissionNo\", class FROM students WHERE id=$1",
    [studentId]
  );
  if (!student.rows.length) return res.status(404).json({ error: "Student not found" });
  const statement = await pool.query(`
    SELECT fs.id AS "feeStructureId", fs.name, fs.academic_year AS "academicYear", fs.term,
      sf.amount_due AS "amountDue",
      COALESCE((SELECT SUM(amount) FROM fee_payments WHERE student_id=$1 AND fee_structure_id=fs.id),0) AS "amountPaid",
      sf.amount_due - COALESCE((SELECT SUM(amount) FROM fee_payments WHERE student_id=$1 AND fee_structure_id=fs.id),0) AS balance
    FROM student_fees sf JOIN fee_structures fs ON fs.id=sf.fee_structure_id
    WHERE sf.student_id=$1
  `, [studentId]);
  const payments = await pool.query(`
    SELECT fp.id, fp.amount, fp.payment_method AS "paymentMethod", fp.reference,
      fp.receipt_no AS "receiptNo", fp.paid_at AS "paidAt", fs.name AS "feeName"
    FROM fee_payments fp LEFT JOIN fee_structures fs ON fs.id=fp.fee_structure_id
    WHERE fp.student_id=$1 ORDER BY fp.paid_at DESC
  `, [studentId]);
  res.json({ student: student.rows[0], statement: statement.rows, payments: payments.rows });
}));
app.get("/api/fees/payments", asyncRoute(async (req, res) => {
  const result = await pool.query(`
    SELECT fp.id, fp.amount, fp.payment_method AS "paymentMethod", fp.reference,
      fp.receipt_no AS "receiptNo", fp.paid_at AS "paidAt",
      s.id AS "studentId", s.name AS "studentName", s.admission_no AS "admissionNo",
      fs.name AS "feeName"
    FROM fee_payments fp
    JOIN students s ON s.id=fp.student_id
    LEFT JOIN fee_structures fs ON fs.id=fp.fee_structure_id
    ORDER BY fp.paid_at DESC
  `);
  res.json(result.rows);
}));
app.post("/api/fees/payments", requireRole("Admin"), asyncRoute(async (req, res) => {
  const studentId = Number(req.body.studentId);
  const feeStructureId = req.body.feeStructureId ? Number(req.body.feeStructureId) : null;
  const amount = Number(req.body.amount);
  const method = requireString(req.body.paymentMethod || "Cash", "Payment method", 30);
  if (!Number.isInteger(studentId) || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: "Valid student and payment amount are required" });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (feeStructureId) {
      const fee = await client.query(`
        SELECT sf.amount_due,
          COALESCE((SELECT SUM(amount) FROM fee_payments WHERE student_id=$1 AND fee_structure_id=$2),0) AS paid
        FROM student_fees sf
        WHERE sf.student_id=$1 AND sf.fee_structure_id=$2
        FOR UPDATE
      `, [studentId, feeStructureId]);
      if (!fee.rows.length) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Fee has not been assigned to this student" });
      }
      const balance = Number(fee.rows[0].amount_due) - Number(fee.rows[0].paid);
      if (amount > balance) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: `Payment exceeds outstanding balance of ${balance.toFixed(2)}` });
      }
    }
    const receiptNo = `RC-${new Date().getFullYear()}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
    const result = await client.query(
      `INSERT INTO fee_payments (student_id, fee_structure_id, amount, payment_method, reference, receipt_no, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id, amount, payment_method AS "paymentMethod", reference, receipt_no AS "receiptNo", paid_at AS "paidAt"`,
      [studentId, feeStructureId, amount, method, req.body.reference ? String(req.body.reference).slice(0,100) : null, receiptNo, req.user.id]
    );
    await client.query("COMMIT");
    res.status(201).json(result.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}));
app.get("/api/fees/summary", requireRole("Admin"), asyncRoute(async (req, res) => {
  const result = await pool.query(`
    SELECT
      (SELECT COALESCE(SUM(amount_due),0) FROM student_fees) AS "totalBilled",
      (SELECT COALESCE(SUM(amount),0) FROM fee_payments) AS "totalCollected",
      (SELECT COALESCE(SUM(amount_due),0) FROM student_fees -
        (SELECT COALESCE(SUM(amount),0) FROM fee_payments)) AS "totalOutstanding",
      (SELECT COUNT(*) FROM fee_payments) AS "paymentCount"
  `);
  res.json(result.rows[0]);
}));

app.get("/api/students", asyncRoute(async (req, res) => {
  const result = await pool.query("SELECT id, name, admission_no AS \"admissionNo\", class, gender, date_of_birth AS \"dateOfBirth\", guardian_name AS \"guardianName\", guardian_phone AS \"guardianPhone\", photo, created_at AS \"createdAt\" FROM students ORDER BY name");
  res.json(result.rows);
}));
app.post("/api/students", asyncRoute(async (req, res) => {
  const name = requireString(req.body.name, "Name", 100);
  const admissionNo = requireString(req.body.admissionNo, "Admission number", 50).toUpperCase();
  const className = requireString(req.body.class, "Class", 30);
  if (!["Basic 1","Basic 2","Basic 3","Basic 4","Basic 5","Basic 6","JHS 1","JHS 2","JHS 3"].includes(className)) {
    return res.status(400).json({ error: "Invalid class" });
  }
  const result = await pool.query(
    "INSERT INTO students (name, admission_no, class, gender, date_of_birth, guardian_name, guardian_phone, photo) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, name, admission_no AS \"admissionNo\", class, gender, date_of_birth AS \"dateOfBirth\", guardian_name AS \"guardianName\", guardian_phone AS \"guardianPhone\", photo",
    [name, admissionNo, className, req.body.gender || null, req.body.dateOfBirth || null, req.body.guardianName || null, req.body.guardianPhone || null, typeof req.body.photo === "string" ? req.body.photo.slice(0, 500000) : null]
  );
  res.status(201).json(result.rows[0]);
}));
app.delete("/api/students/:id", requireRole("Admin"), asyncRoute(async (req, res) => {
  await pool.query("DELETE FROM students WHERE id = $1", [req.params.id]);
  res.status(204).send();
}));

app.get("/api/scores", asyncRoute(async (req, res) => {
  const result = await pool.query(`
    SELECT id, student_id AS "studentId", class, term, subject,
           class_score AS "classScore", exam_score AS "examScore",
           (COALESCE(class_score,0) + COALESCE(exam_score,0)) AS "totalScore",
           legacy_assessment AS "legacyAssessment"
    FROM scores
  `);
  res.json(result.rows);
}));
app.post("/api/scores", asyncRoute(async (req, res) => {
  const scores = req.body.scores;
  if (!Array.isArray(scores) || scores.length > 200) return res.status(400).json({ error: "Scores must be an array" });
  for (const score of scores) {
    const classScore = Number(score.classScore);
    const examScore = Number(score.examScore);
    if (!validateAssessment(classScore, examScore)) {
      return res.status(400).json({ error: "Class Score must be 0-30 and Examination Score must be 0-70" });
    }
    const studentId = Number(score.studentId);
    if (!Number.isInteger(studentId)) return res.status(400).json({ error: "Valid studentId is required" });
    await pool.query(
      `INSERT INTO scores (student_id, class, term, subject, class_score, exam_score, legacy_assessment)
       VALUES ($1,$2,$3,$4,$5,$6,FALSE)
       ON CONFLICT (student_id, term, subject) DO UPDATE SET
         class=EXCLUDED.class,
         class_score=EXCLUDED.class_score,
         exam_score=EXCLUDED.exam_score,
         legacy_assessment=FALSE`,
      [studentId, requireString(score.class, "Class"), requireString(score.term, "Term"), requireString(score.subject, "Subject"), classScore, examScore]
    );
  }
  res.json({ message: "Scores saved" });
}));

app.get("/api/attendance", asyncRoute(async (req, res) => {
  const result = await pool.query("SELECT * FROM attendance ORDER BY date DESC");
  res.json(result.rows);
}));
app.post("/api/attendance", asyncRoute(async (req, res) => {
  const date = requireString(req.body.date, "Date", 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof req.body.records !== "object" || req.body.records === null) {
    return res.status(400).json({ error: "Valid date and attendance records are required" });
  }
  await pool.query(
    `INSERT INTO attendance (date, records) VALUES ($1,$2)
     ON CONFLICT (date) DO UPDATE SET records=EXCLUDED.records`,
    [date, req.body.records]
  );
  res.json({ message: "Attendance saved" });
}));

app.get("/api/comments", asyncRoute(async (req, res) => {
  const { studentId, term } = req.query;
  if (!studentId || !term) return res.status(400).json({ error: "studentId and term are required" });
  const result = await pool.query(
    "SELECT * FROM comments WHERE student_id = $1 AND term = $2",
    [Number(studentId), String(term)]
  );
  res.json(result.rows[0] || null);
}));
app.post("/api/comments", asyncRoute(async (req, res) => {
  const studentId = Number(req.body.studentId);
  const term = requireString(req.body.term, "Term", 20);
  if (!Number.isInteger(studentId)) return res.status(400).json({ error: "Valid studentId is required" });
  await pool.query(
    `INSERT INTO comments (student_id, term, teacher_comment, head_comment, attendance, conduct, attitude, reopening_date)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (student_id, term) DO UPDATE SET
       teacher_comment=EXCLUDED.teacher_comment,
       head_comment=EXCLUDED.head_comment,
       attendance=EXCLUDED.attendance,
       conduct=EXCLUDED.conduct,
       attitude=EXCLUDED.attitude,
       reopening_date=EXCLUDED.reopening_date,
       updated_at=NOW()`,
    [
      studentId,
      term,
      String(req.body.teacherComment || "").slice(0, 1000),
      String(req.body.headComment || "").slice(0, 1000),
      String(req.body.attendance || "").slice(0, 100),
      String(req.body.conduct || "").slice(0, 100),
      String(req.body.attitude || "").slice(0, 100),
      String(req.body.reopeningDate || "").slice(0, 20)
    ]
  );
  res.json({ message: "Comments saved" });
}));

app.use((error, req, res, next) => {
  if (error.message === "Origin not allowed") return res.status(403).json({ error: "Origin not allowed" });
  if (error.type === "entity.too.large") return res.status(413).json({ error: "Request too large" });
  console.error(error.message);
  res.status(500).json({ error: "An unexpected error occurred" });
});

initDB()
  .then(() => {
    app.listen(PORT, () => console.log(`Backend listening on port ${PORT}`));
  })
  .catch((error) => {
    console.error("Database initialization failed:", error.message);
    process.exit(1);
  });
