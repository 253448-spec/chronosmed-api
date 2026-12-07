const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const { queryAll, queryOne, runWrite } = require("../db/database");
const { requireAuth, requireRole } = require("../middleware/auth");
const { sendPushToUser } = require("../services/fcm");

const router = express.Router();

const UPLOADS_DIR = path.join(__dirname, "..", "..", "uploads");
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || ".jpg") || ".jpg";
    cb(null, `med_${Date.now()}_${crypto.randomUUID().slice(0, 6)}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 }
});

function mapPatientRecordDto(row) {
  return {
    id: row.id,
    patientName: row.patient_name,
    patientEmail: row.patient_email,
    condition: row.condition,
    targetRange: row.target_range,
    medicationPlan: row.medication_plan,
    trackGlucose: Boolean(row.track_glucose),
    trackBloodPressure: Boolean(row.track_blood_pressure),
    trackHeartRate: Boolean(row.track_heart_rate),
    trackSpo2: Boolean(row.track_spo2),
    trackWeight: Boolean(row.track_weight),
    nextAppointmentEpochMs: row.next_appointment_ms ? Number(row.next_appointment_ms) : null,
    recipePhotoData: row.recipe_photo_data || null,
    latestValueLabel: row.latest_value_label
  };
}

function formatTimestampLabel(epochMs) {
  const date = new Date(Number(epochMs) || Date.now());
  const day = String(date.getDate()).padStart(2, "0");
  const months = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${day} ${months[date.getMonth()]} · ${hh}:${mm}`;
}

// ==================== DOCTOR (PROCESO 1 & 3) ====================

router.get("/patients/records", requireAuth, requireRole("DOCTOR"), (req, res) => {
  const rows = queryAll(
    "SELECT * FROM patient_records WHERE doctor_id = ? ORDER BY updated_at_ms DESC",
    [req.user.id]
  );
  return res.status(200).json(rows.map(mapPatientRecordDto));
});

router.post("/patients/records", requireAuth, requireRole("DOCTOR"), async (req, res) => {
  const id = String(req.body.id || `rec_${crypto.randomUUID().slice(0, 8)}`).trim();
  const patientName = String(req.body.patientName || "").trim();
  const patientEmail = String(req.body.patientEmail || "").trim().toLowerCase();
  const condition = String(req.body.condition || "").trim();
  const targetRange = String(req.body.targetRange || "70-130 mg/dL").trim();
  const medicationPlan = String(req.body.medicationPlan || "").trim();
  const trackGlucose = req.body.trackGlucose !== false ? 1 : 0;
  const trackBloodPressure = req.body.trackBloodPressure !== false ? 1 : 0;
  const trackHeartRate = req.body.trackHeartRate ? 1 : 0;
  const trackSpo2 = req.body.trackSpo2 ? 1 : 0;
  const trackWeight = req.body.trackWeight ? 1 : 0;
  const nextAppointmentMs =
    req.body.nextAppointmentEpochMs !== undefined && req.body.nextAppointmentEpochMs !== null
      ? Number(req.body.nextAppointmentEpochMs)
      : null;
  const recipePhotoData = req.body.recipePhotoData ? String(req.body.recipePhotoData) : null;

  if (!patientName || !patientEmail.includes("@") || !condition || !medicationPlan) {
    return res.status(400).json({
      message: "Faltan campos obligatorios del expediente clínico.",
      code: "INVALID_RECORD"
    });
  }

  runWrite(
    `INSERT OR REPLACE INTO patient_records (
      id, doctor_id, doctor_name, doctor_email, doctor_phone,
      patient_name, patient_email, condition, target_range, medication_plan,
      medication_name, dosage, schedule_label, track_glucose, track_blood_pressure,
      track_heart_rate, track_spo2, track_weight, next_appointment_ms, recipe_photo_data,
      latest_value_label, updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      req.user.id,
      req.user.fullName,
      req.user.email,
      "+529611234567",
      patientName,
      patientEmail,
      condition,
      targetRange,
      medicationPlan,
      medicationPlan.split("·")[0].trim(),
      targetRange,
      "Según indicación médica",
      trackGlucose,
      trackBloodPressure,
      trackHeartRate,
      trackSpo2,
      trackWeight,
      nextAppointmentMs,
      recipePhotoData,
      "Sin mediciones recientes",
      Date.now()
    ]
  );

  if (recipePhotoData) {
    runWrite(
      "INSERT INTO recipe_history (id, patient_record_id, photo_data, medication_summary, created_at_ms) VALUES (?, ?, ?, ?, ?)",
      [`rcp_${crypto.randomUUID().slice(0, 8)}`, id, recipePhotoData, medicationPlan, Date.now()]
    );
  }

  const patientUser = queryOne("SELECT id FROM users WHERE email = ? AND role = 'PACIENTE'", [patientEmail]);
  if (patientUser) {
    await sendPushToUser(
      patientUser.id,
      "Plan médico actualizado",
      `${req.user.fullName} actualizó tu control de ${condition}.`,
      { screen: "patient_plan", recordId: id }
    );
  }

  const saved = queryOne("SELECT * FROM patient_records WHERE id = ?", [id]);
  return res.status(201).json(mapPatientRecordDto(saved));
});

router.put("/patients/records/:id", requireAuth, requireRole("DOCTOR"), async (req, res) => {
  const recordId = req.params.id;
  const existing = queryOne(
    "SELECT * FROM patient_records WHERE id = ? AND doctor_id = ?",
    [recordId, req.user.id]
  );

  if (!existing) {
    return res.status(404).json({ message: "Expediente no encontrado.", code: "RECORD_NOT_FOUND" });
  }

  const patientName = String(req.body.patientName || existing.patient_name).trim();
  const patientEmail = String(req.body.patientEmail || existing.patient_email).trim().toLowerCase();
  const condition = String(req.body.condition || existing.condition).trim();
  const targetRange = String(req.body.targetRange || existing.target_range).trim();
  const medicationPlan = String(req.body.medicationPlan || existing.medication_plan).trim();
  const trackGlucose = req.body.trackGlucose !== undefined ? (req.body.trackGlucose ? 1 : 0) : existing.track_glucose;
  const trackBloodPressure =
    req.body.trackBloodPressure !== undefined ? (req.body.trackBloodPressure ? 1 : 0) : existing.track_blood_pressure;
  const trackHeartRate =
    req.body.trackHeartRate !== undefined ? (req.body.trackHeartRate ? 1 : 0) : existing.track_heart_rate;
  const trackSpo2 =
    req.body.trackSpo2 !== undefined ? (req.body.trackSpo2 ? 1 : 0) : existing.track_spo2;
  const trackWeight =
    req.body.trackWeight !== undefined ? (req.body.trackWeight ? 1 : 0) : existing.track_weight;
  const nextAppointmentMs =
    req.body.nextAppointmentEpochMs !== undefined
      ? (req.body.nextAppointmentEpochMs !== null ? Number(req.body.nextAppointmentEpochMs) : null)
      : existing.next_appointment_ms;
  const recipePhotoData =
    req.body.recipePhotoData !== undefined
      ? (req.body.recipePhotoData ? String(req.body.recipePhotoData) : null)
      : existing.recipe_photo_data;

  runWrite(
    `UPDATE patient_records
     SET patient_name = ?, patient_email = ?, condition = ?, target_range = ?,
         medication_plan = ?, medication_name = ?, track_glucose = ?,
         track_blood_pressure = ?, track_heart_rate = ?, track_spo2 = ?, track_weight = ?,
         next_appointment_ms = ?, recipe_photo_data = ?, updated_at_ms = ?
     WHERE id = ? AND doctor_id = ?`,
    [
      patientName,
      patientEmail,
      condition,
      targetRange,
      medicationPlan,
      medicationPlan.split("·")[0].trim(),
      trackGlucose,
      trackBloodPressure,
      trackHeartRate,
      trackSpo2,
      trackWeight,
      nextAppointmentMs,
      recipePhotoData,
      Date.now(),
      recordId,
      req.user.id
    ]
  );

  if (req.body.recipePhotoData && String(req.body.recipePhotoData) !== String(existing.recipe_photo_data || "")) {
    runWrite(
      "INSERT INTO recipe_history (id, patient_record_id, photo_data, medication_summary, created_at_ms) VALUES (?, ?, ?, ?, ?)",
      [`rcp_${crypto.randomUUID().slice(0, 8)}`, recordId, String(req.body.recipePhotoData), medicationPlan, Date.now()]
    );
  }

  const patientUser = queryOne("SELECT id FROM users WHERE email = ? AND role = 'PACIENTE'", [patientEmail]);
  if (patientUser) {
    await sendPushToUser(
      patientUser.id,
      "Cambio en tu tratamiento",
      `${req.user.fullName} ajustó tu plan: ${medicationPlan}.`,
      { screen: "patient_plan", recordId }
    );
  }

  const updated = queryOne("SELECT * FROM patient_records WHERE id = ?", [recordId]);
  return res.status(200).json(mapPatientRecordDto(updated));
});

router.get("/patients/:id/evolution", requireAuth, requireRole("DOCTOR"), (req, res) => {
  const record = queryOne(
    "SELECT * FROM patient_records WHERE id = ? AND doctor_id = ?",
    [req.params.id, req.user.id]
  );

  if (!record) {
    return res.status(404).json({ message: "Expediente no encontrado.", code: "RECORD_NOT_FOUND" });
  }

  const rows = queryAll(
    "SELECT * FROM measurements WHERE patient_email = ? ORDER BY recorded_at_ms ASC",
    [record.patient_email]
  );

  const entries = rows.map((row) => {
    let value = 0;
    let unit = "mg/dL";
    if (row.measurement_type === "GLUCOSE" || row.glucose_mg_dl !== null) {
      value = Number(row.glucose_mg_dl || 0);
      unit = "mg/dL";
    } else if (row.measurement_type === "HEART_RATE" || row.heart_rate_bpm !== null) {
      value = Number(row.heart_rate_bpm || 0);
      unit = "lpm";
    } else if (row.measurement_type === "SPO2" || row.spo2_percent !== null) {
      value = Number(row.spo2_percent || 0);
      unit = "%";
    } else if (row.measurement_type === "WEIGHT" || row.weight_kg !== null) {
      value = Number(row.weight_kg || 0);
      unit = "kg";
    } else {
      value = Number(row.systolic_mm_hg || 0);
      unit = "mmHg";
    }
    return {
      id: row.id,
      value,
      unit,
      timestampLabel: formatTimestampLabel(row.recorded_at_ms),
      note: row.note || ""
    };
  });

  const medLogRows = queryAll(
    "SELECT * FROM medication_logs WHERE patient_email = ? ORDER BY taken_at_ms DESC",
    [record.patient_email]
  );
  const medicationLogs = medLogRows.map((row) => ({
    id: row.id,
    medicationName: row.medication_name,
    dosage: row.dosage || "",
    note: row.note || "",
    photoPath: row.photo_path || "",
    takenAtEpochMs: Number(row.taken_at_ms) || 0
  }));

  const recipeRows = queryAll(
    "SELECT * FROM recipe_history WHERE patient_record_id = ? ORDER BY created_at_ms DESC",
    [record.id]
  );
  const recipes = recipeRows.map((row) => ({
    id: row.id,
    photoData: row.photo_data,
    medicationSummary: row.medication_summary || "",
    createdAtEpochMs: Number(row.created_at_ms) || 0
  }));

  if (entries.length <= 2) {
    return res.status(200).json({ current: entries, previous: [], medicationLogs, recipes });
  }

  const splitIndex = Math.floor(entries.length / 2);
  return res.status(200).json({
    previous: entries.slice(0, splitIndex),
    current: entries.slice(splitIndex),
    medicationLogs,
    recipes
  });
});

router.post("/patients/records/:id/share", requireAuth, requireRole("DOCTOR"), async (req, res) => {
  const recordId = req.params.id;
  const targetDoctorEmail = String(req.body.targetDoctorEmail || "").trim().toLowerCase();
  if (!targetDoctorEmail.includes("@")) {
    return res.status(400).json({ message: "Correo del médico destino inválido.", code: "INVALID_EMAIL" });
  }

  const record = queryOne(
    "SELECT * FROM patient_records WHERE id = ? AND doctor_id = ?",
    [recordId, req.user.id]
  );
  if (!record) {
    return res.status(404).json({ message: "Expediente no encontrado.", code: "RECORD_NOT_FOUND" });
  }

  const targetDoctor = queryOne(
    "SELECT id, full_name, email FROM users WHERE email = ? AND role = 'DOCTOR'",
    [targetDoctorEmail]
  );
  if (!targetDoctor) {
    return res.status(404).json({ message: "Médico destino no encontrado.", code: "DOCTOR_NOT_FOUND" });
  }

  const shareId = `shr_${crypto.randomUUID().slice(0, 8)}`;
  runWrite(
    `INSERT INTO share_requests (
      id, patient_record_id, patient_email, owner_doctor_id, owner_doctor_name,
      target_doctor_id, target_doctor_name, target_doctor_email, status, created_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
    [
      shareId,
      recordId,
      record.patient_email,
      req.user.id,
      req.user.fullName,
      targetDoctor.id,
      targetDoctor.full_name,
      targetDoctor.email,
      Date.now()
    ]
  );

  const patientUser = queryOne("SELECT id FROM users WHERE email = ? AND role = 'PACIENTE'", [record.patient_email]);
  if (patientUser) {
    await sendPushToUser(
      patientUser.id,
      "Solicitud para compartir expediente",
      `${req.user.fullName} solicita tu autorización para compartir tu expediente con ${targetDoctor.full_name}.`,
      { screen: "patient_plan", recordId }
    );
  }

  return res.status(201).json({
    ok: true,
    id: shareId,
    status: "PENDING",
    message: "Solicitud enviada al paciente para su autorización."
  });
});

// ==================== PACIENTE (PROCESO 2) ====================

router.get("/patients/my-share-requests", requireAuth, requireRole("PACIENTE"), (req, res) => {
  const rows = queryAll(
    "SELECT * FROM share_requests WHERE patient_email = ? AND status = 'PENDING' ORDER BY created_at_ms DESC",
    [req.user.email]
  );
  return res.status(200).json(
    rows.map((row) => ({
      id: row.id,
      patientRecordId: row.patient_record_id,
      ownerDoctorName: row.owner_doctor_name,
      targetDoctorName: row.target_doctor_name,
      targetDoctorEmail: row.target_doctor_email,
      status: row.status,
      createdAtEpochMs: Number(row.created_at_ms) || 0
    }))
  );
});

router.post("/patients/my-share-requests/:shareId/respond", requireAuth, requireRole("PACIENTE"), (req, res) => {
  const shareId = req.params.shareId;
  const accept = Boolean(req.body.accept);
  const shareRow = queryOne(
    "SELECT * FROM share_requests WHERE id = ? AND patient_email = ?",
    [shareId, req.user.email]
  );
  if (!shareRow) {
    return res.status(404).json({ message: "Solicitud no encontrada.", code: "SHARE_NOT_FOUND" });
  }

  const newStatus = accept ? "ACCEPTED" : "REJECTED";
  runWrite("UPDATE share_requests SET status = ? WHERE id = ?", [newStatus, shareId]);

  if (accept) {
    const sourceRecord = queryOne("SELECT * FROM patient_records WHERE id = ?", [shareRow.patient_record_id]);
    if (sourceRecord) {
      const sharedId = `rec_shr_${crypto.randomUUID().slice(0, 8)}`;
      runWrite(
        `INSERT OR REPLACE INTO patient_records (
          id, doctor_id, doctor_name, doctor_email, doctor_phone, doctor_specialty,
          patient_name, patient_email, condition, target_range, medication_plan,
          medication_name, dosage, schedule_label, track_glucose, track_blood_pressure,
          track_heart_rate, track_spo2, track_weight, next_appointment_ms, recipe_photo_data,
          latest_value_label, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sharedId,
          shareRow.target_doctor_id,
          shareRow.target_doctor_name,
          shareRow.target_doctor_email,
          sourceRecord.doctor_phone,
          sourceRecord.doctor_specialty || "Medicina General",
          sourceRecord.patient_name,
          sourceRecord.patient_email,
          sourceRecord.condition,
          sourceRecord.target_range,
          sourceRecord.medication_plan,
          sourceRecord.medication_name,
          sourceRecord.dosage,
          sourceRecord.schedule_label,
          sourceRecord.track_glucose,
          sourceRecord.track_blood_pressure,
          sourceRecord.track_heart_rate,
          sourceRecord.track_spo2,
          sourceRecord.track_weight,
          sourceRecord.next_appointment_ms,
          sourceRecord.recipe_photo_data,
          sourceRecord.latest_value_label,
          Date.now()
        ]
      );
    }
  }

  return res.status(200).json({ ok: true, id: shareId, status: newStatus });
});

router.get("/patients/my-record", requireAuth, requireRole("PACIENTE"), (req, res) => {
  const row = queryOne(
    "SELECT * FROM patient_records WHERE patient_email = ? ORDER BY updated_at_ms DESC LIMIT 1",
    [req.user.email]
  );

  if (!row) {
    return res.status(404).json({
      message: "Aún no tienes un expediente clínico asignado por tu médico.",
      code: "PLAN_NOT_FOUND"
    });
  }

  return res.status(200).json({
    id: row.id,
    patientName: row.patient_name,
    condition: row.condition,
    targetRange: row.target_range,
    medicationPlan: row.medication_plan,
    medicationName: row.medication_name || row.medication_plan,
    dosage: row.dosage || row.target_range,
    scheduleLabel: row.schedule_label || "Según indicación médica",
    trackGlucose: Boolean(row.track_glucose),
    trackBloodPressure: Boolean(row.track_blood_pressure),
    trackHeartRate: Boolean(row.track_heart_rate),
    trackSpo2: Boolean(row.track_spo2),
    trackWeight: Boolean(row.track_weight),
    nextAppointmentEpochMs: row.next_appointment_ms ? Number(row.next_appointment_ms) : null,
    recipePhotoData: row.recipe_photo_data || null,
    doctorName: row.doctor_name,
    doctorSpecialty: row.doctor_specialty || "Medicina General",
    doctorPhone: row.doctor_phone,
    doctorEmail: row.doctor_email
  });
});

router.post("/measurements", requireAuth, requireRole("PACIENTE"), async (req, res) => {
  const id = String(req.body.clientMeasurementId || `meas_${crypto.randomUUID().slice(0, 8)}`).trim();
  const measurementType = String(req.body.measurementType || "GLUCOSE").trim().toUpperCase();
  const glucoseMgDl = req.body.glucoseMgDl !== undefined && req.body.glucoseMgDl !== null ? Number(req.body.glucoseMgDl) : null;
  const systolicMmHg = req.body.systolicMmHg !== undefined && req.body.systolicMmHg !== null ? Number(req.body.systolicMmHg) : null;
  const diastolicMmHg = req.body.diastolicMmHg !== undefined && req.body.diastolicMmHg !== null ? Number(req.body.diastolicMmHg) : null;
  const heartRateBpm = req.body.heartRateBpm !== undefined && req.body.heartRateBpm !== null ? Number(req.body.heartRateBpm) : null;
  const spo2Percent = req.body.spo2Percent !== undefined && req.body.spo2Percent !== null ? Number(req.body.spo2Percent) : null;
  const weightKg = req.body.weightKg !== undefined && req.body.weightKg !== null ? Number(req.body.weightKg) : null;
  const note = String(req.body.note || "").trim();
  const recordedAtMs = Number(req.body.recordedAtEpochMs) || Date.now();

  const linkedRecord = queryOne(
    "SELECT * FROM patient_records WHERE patient_email = ? ORDER BY updated_at_ms DESC LIMIT 1",
    [req.user.email]
  );

  runWrite(
    `INSERT OR REPLACE INTO measurements (
      id, patient_email, patient_record_id, measurement_type,
      glucose_mg_dl, systolic_mm_hg, diastolic_mm_hg,
      heart_rate_bpm, spo2_percent, weight_kg, note, recorded_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      req.user.email,
      linkedRecord ? linkedRecord.id : null,
      measurementType,
      glucoseMgDl,
      systolicMmHg,
      diastolicMmHg,
      heartRateBpm,
      spo2Percent,
      weightKg,
      note,
      recordedAtMs
    ]
  );

  if (linkedRecord) {
    const label =
      glucoseMgDl !== null
        ? `Última glucosa: ${glucoseMgDl} mg/dL`
        : heartRateBpm !== null
          ? `Última frec. cardíaca: ${heartRateBpm} lpm`
          : spo2Percent !== null
            ? `Última SpO₂: ${spo2Percent}%`
            : weightKg !== null
              ? `Último peso: ${weightKg} kg`
              : `Última presión: ${systolicMmHg}/${diastolicMmHg} mmHg`;

    runWrite(
      "UPDATE patient_records SET latest_value_label = ?, updated_at_ms = ? WHERE id = ?",
      [label, Date.now(), linkedRecord.id]
    );

    const outOfRangeGlucose = glucoseMgDl !== null && (glucoseMgDl > 130 || glucoseMgDl < 70);
    const outOfRangeBp =
      (systolicMmHg !== null && (systolicMmHg > 130 || systolicMmHg < 90)) ||
      (diastolicMmHg !== null && (diastolicMmHg > 85 || diastolicMmHg < 60));
    const outOfRangeHr = heartRateBpm !== null && (heartRateBpm > 120 || heartRateBpm < 50);
    const outOfRangeSpo2 = spo2Percent !== null && spo2Percent < 90;

    if (outOfRangeGlucose || outOfRangeBp || outOfRangeHr || outOfRangeSpo2) {
      await sendPushToUser(
        linkedRecord.doctor_id,
        "Alerta clínica fuera de meta",
        `${linkedRecord.patient_name} registró ${label}.`,
        { screen: "doctor_evolution", patientId: linkedRecord.id }
      );
    }
  }

  return res.status(201).json({ ok: true, id });
});

router.post(
  "/medications/logs",
  requireAuth,
  requireRole("PACIENTE"),
  upload.single("photo"),
  (req, res) => {
    const id = String(req.body.clientLogId || `log_${crypto.randomUUID().slice(0, 8)}`).trim();
    const medicationName = String(req.body.medicationName || "").trim();
    const dosage = String(req.body.dosage || "").trim();
    const note = String(req.body.note || "").trim();
    const takenAtMs = Number(req.body.takenAtEpochMs) || Date.now();
    const photoPath = req.file ? `/uploads/${req.file.filename}` : "";

    if (!medicationName) {
      return res.status(400).json({ message: "medicationName es obligatorio.", code: "INVALID_LOG" });
    }

    runWrite(
      `INSERT OR REPLACE INTO medication_logs (
        id, patient_email, medication_name, dosage, note, photo_path, taken_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, req.user.email, medicationName, dosage, note, photoPath, takenAtMs]
    );

    return res.status(201).json({ ok: true, id, photoPath });
  }
);

// ==================== CONTÁCTAME (AMBOS ROLES) ====================

router.post("/contact", requireAuth, requireRole("DOCTOR", "PACIENTE"), (req, res) => {
  const subject = String(req.body.subject || "").trim();
  const message = String(req.body.message || "").trim();

  if (subject.length < 3 || message.length < 5) {
    return res.status(400).json({
      message: "Asunto y mensaje son obligatorios.",
      code: "INVALID_CONTACT"
    });
  }

  const id = `msg_${crypto.randomUUID().slice(0, 8)}`;
  runWrite(
    "INSERT INTO contact_messages (id, user_id, user_email, user_role, subject, message, created_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, req.user.id, req.user.email, req.user.role, subject, message, Date.now()]
  );

  return res.status(201).json({ ok: true, id });
});

module.exports = router;
