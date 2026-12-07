const fs = require("fs");
const path = require("path");
const initSqlJs = require("sql.js");

const DATA_DIR = path.join(__dirname, "..", "..", "data");
const DB_FILE = path.join(DATA_DIR, "chronosmed.sqlite");

let db = null;

function persistDatabase() {
  if (!db) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const binary = db.export();
  fs.writeFileSync(DB_FILE, Buffer.from(binary));
}

async function initDatabase() {
  if (db) return db;
  const SQL = await initSqlJs();
  fs.mkdirSync(DATA_DIR, { recursive: true });

  if (fs.existsSync(DB_FILE)) {
    const fileBuffer = fs.readFileSync(DB_FILE);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('DOCTOR', 'PACIENTE')),
      created_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS devices (
      user_id TEXT NOT NULL,
      fcm_token TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'ANDROID',
      updated_at_ms INTEGER NOT NULL,
      PRIMARY KEY (user_id, fcm_token)
    );

    CREATE TABLE IF NOT EXISTS patient_records (
      id TEXT PRIMARY KEY,
      doctor_id TEXT NOT NULL,
      doctor_name TEXT NOT NULL,
      doctor_email TEXT NOT NULL,
      doctor_phone TEXT NOT NULL DEFAULT '+529611234567',
      doctor_specialty TEXT NOT NULL DEFAULT 'Medicina General',
      patient_name TEXT NOT NULL,
      patient_email TEXT NOT NULL,
      condition TEXT NOT NULL,
      target_range TEXT NOT NULL,
      medication_plan TEXT NOT NULL,
      medication_name TEXT NOT NULL DEFAULT '',
      dosage TEXT NOT NULL DEFAULT '',
      schedule_label TEXT NOT NULL DEFAULT '',
      track_glucose INTEGER NOT NULL DEFAULT 1,
      track_blood_pressure INTEGER NOT NULL DEFAULT 1,
      track_heart_rate INTEGER NOT NULL DEFAULT 0,
      track_spo2 INTEGER NOT NULL DEFAULT 0,
      track_weight INTEGER NOT NULL DEFAULT 0,
      next_appointment_ms INTEGER,
      recipe_photo_data TEXT,
      latest_value_label TEXT NOT NULL DEFAULT 'Sin mediciones recientes',
      updated_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS measurements (
      id TEXT PRIMARY KEY,
      patient_email TEXT NOT NULL,
      patient_record_id TEXT,
      measurement_type TEXT NOT NULL,
      glucose_mg_dl REAL,
      systolic_mm_hg INTEGER,
      diastolic_mm_hg INTEGER,
      heart_rate_bpm INTEGER,
      spo2_percent INTEGER,
      weight_kg REAL,
      note TEXT NOT NULL DEFAULT '',
      recorded_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS medication_logs (
      id TEXT PRIMARY KEY,
      patient_email TEXT NOT NULL,
      medication_name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      photo_path TEXT NOT NULL,
      taken_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT NOT NULL,
      user_role TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recipe_history (
      id TEXT PRIMARY KEY,
      patient_record_id TEXT NOT NULL,
      photo_data TEXT NOT NULL,
      medication_summary TEXT NOT NULL DEFAULT '',
      created_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS share_requests (
      id TEXT PRIMARY KEY,
      patient_record_id TEXT NOT NULL,
      patient_email TEXT NOT NULL,
      owner_doctor_id TEXT NOT NULL,
      owner_doctor_name TEXT NOT NULL,
      target_doctor_id TEXT NOT NULL,
      target_doctor_name TEXT NOT NULL,
      target_doctor_email TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      created_at_ms INTEGER NOT NULL
    );
  `);

  const safeAlters = [
    "ALTER TABLE patient_records ADD COLUMN track_heart_rate INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE patient_records ADD COLUMN track_spo2 INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE patient_records ADD COLUMN track_weight INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE patient_records ADD COLUMN next_appointment_ms INTEGER",
    "ALTER TABLE patient_records ADD COLUMN doctor_specialty TEXT NOT NULL DEFAULT 'Medicina General'",
    "ALTER TABLE patient_records ADD COLUMN recipe_photo_data TEXT",
    "ALTER TABLE measurements ADD COLUMN heart_rate_bpm INTEGER",
    "ALTER TABLE measurements ADD COLUMN spo2_percent INTEGER",
    "ALTER TABLE measurements ADD COLUMN weight_kg REAL"
  ];
  for (const sql of safeAlters) {
    try {
      db.run(sql);
    } catch (_) {
      // Column already exists
    }
  }

  persistDatabase();
  return db;
}

function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

function runWrite(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  stmt.step();
  stmt.free();
  persistDatabase();
}

module.exports = {
  initDatabase,
  queryAll,
  queryOne,
  runWrite
};
