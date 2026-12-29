import crypto from "crypto";
import pkg from "pg";

const { Pool } = pkg;

if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing migration in NODE_ENV=production");
}
if (process.env.ALLOW_STAGING_MIGRATION !== "true") {
  throw new Error("Set ALLOW_STAGING_MIGRATION=true to run this copy-only migration");
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : false
});

async function count(table) {
  const result = await pool.query(`SELECT COUNT(*)::int AS count FROM ${table}`);
  return result.rows[0].count;
}

async function run() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const schoolId = process.env.VIBRANT_SCHOOL_ID || crypto.randomUUID();
    const before = Object.fromEntries(await Promise.all(
      ["users","students","scores","attendance","comments","fee_structures","student_fees","fee_payments"]
        .map(async (table) => [table, await count(table)])
    ));

    await client.query(`
      INSERT INTO schools (id,name,slug,school_type,levels,region,district,contact_email,contact_phone,status,plan_code,trial_ends_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active','PREMIUM',NULL)
      ON CONFLICT (id) DO NOTHING`,
      [schoolId,"Vibrant Educational Complex","vibrant-educational-complex","Basic",
       ["Nursery","KG 1","KG 2","Basic 1","Basic 2","Basic 3","Basic 4","Basic 5","Basic 6","JHS 1","JHS 2","JHS 3"],
       null,null,null,null]);

    for (const table of ["users","students","scores","attendance","comments","fee_structures","student_fees","fee_payments"]) {
      await client.query(`UPDATE ${table} SET school_id=$1 WHERE school_id IS NULL`,[schoolId]);
    }
    await client.query(`
      INSERT INTO admission_counters (school_id,prefix,academic_year,next_number)
      VALUES ($1,'VEC','2026/2027',1)
      ON CONFLICT (school_id) DO NOTHING`,
      [schoolId]);

    await client.query("COMMIT");

    const after = Object.fromEntries(await Promise.all(
      ["users","students","scores","attendance","comments","fee_structures","student_fees","fee_payments"]
        .map(async (table) => [table, await count(table)])
    ));
    const orphan = {};
    for (const table of ["students","scores","attendance","comments","fee_structures","student_fees","fee_payments"]) {
      const result=await pool.query(`SELECT COUNT(*)::int AS count FROM ${table} WHERE school_id IS NULL`);
      orphan[table]=result.rows[0].count;
    }
    const payments=await pool.query("SELECT COALESCE(SUM(amount),0) AS total,COUNT(*)::int AS count FROM fee_payments");
    const admissionDuplicate=await pool.query(`
      SELECT COUNT(*)::int AS count FROM (
        SELECT school_id,admission_no FROM students GROUP BY school_id,admission_no HAVING COUNT(*)>1
      ) duplicates`);

    console.log(JSON.stringify({
      schoolId,
      before,
      after,
      orphan,
      payments:payments.rows[0],
      duplicateAdmissionNumbers:admissionDuplicate.rows[0].count,
      clean:Object.values(orphan).every((value)=>value===0) && admissionDuplicate.rows[0].count===0
    },null,2));
  } catch (error) {
    await client.query("ROLLBACK").catch(()=>{});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((error)=>{
  console.error(error.message);
  process.exit(1);
});
