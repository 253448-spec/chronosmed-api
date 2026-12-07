const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { queryOne, runWrite } = require("../db/database");
const { signAccessToken, requireAuth } = require("../middleware/auth");

const router = express.Router();

router.post("/auth/register", async (req, res) => {
  try {
    const fullName = String(req.body.fullName || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const role = String(req.body.role || "").trim().toUpperCase();

    if (fullName.length < 3) {
      return res.status(400).json({ message: "Ingresa tu nombre completo.", code: "INVALID_NAME" });
    }
    if (!email.includes("@")) {
      return res.status(400).json({ message: "Correo electrónico inválido.", code: "INVALID_EMAIL" });
    }
    if (password.length < 8) {
      return res.status(400).json({ message: "La contraseña debe tener mínimo 8 caracteres.", code: "WEAK_PASSWORD" });
    }
    if (role !== "DOCTOR" && role !== "PACIENTE") {
      return res.status(400).json({ message: "El rol debe ser DOCTOR o PACIENTE.", code: "INVALID_ROLE" });
    }

    const existing = queryOne("SELECT id FROM users WHERE email = ?", [email]);
    if (existing) {
      return res.status(409).json({ message: "Ya existe una cuenta con ese correo.", code: "EMAIL_EXISTS" });
    }

    const id = `usr_${crypto.randomUUID().slice(0, 8)}`;
    const passwordHash = await bcrypt.hash(password, 10);
    runWrite(
      "INSERT INTO users (id, full_name, email, password_hash, role, created_at_ms) VALUES (?, ?, ?, ?, ?, ?)",
      [id, fullName, email, passwordHash, role, Date.now()]
    );

    const user = { id, fullName, email, role };
    const token = signAccessToken(user);
    return res.status(201).json({ token, user });
  } catch (err) {
    return res.status(500).json({ message: "Error al registrar usuario.", code: "SERVER_ERROR" });
  }
});

router.post("/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    const row = queryOne("SELECT * FROM users WHERE email = ?", [email]);
    if (!row) {
      return res.status(401).json({ message: "Credenciales inválidas.", code: "INVALID_CREDENTIALS" });
    }

    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
      return res.status(401).json({ message: "Credenciales inválidas.", code: "INVALID_CREDENTIALS" });
    }

    const user = {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      role: row.role
    };
    const token = signAccessToken(user);
    return res.status(200).json({ token, user });
  } catch (err) {
    return res.status(500).json({ message: "Error al iniciar sesión.", code: "SERVER_ERROR" });
  }
});

router.get("/users/me", requireAuth, (req, res) => {
  const row = queryOne("SELECT id, full_name, email, role FROM users WHERE id = ?", [req.user.id]);
  if (!row) {
    return res.status(401).json({ message: "Usuario no encontrado.", code: "USER_NOT_FOUND" });
  }
  return res.status(200).json({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role
  });
});

router.post("/devices", requireAuth, (req, res) => {
  const fcmToken = String(req.body.fcmToken || "").trim();
  const platform = String(req.body.platform || "ANDROID").trim().toUpperCase();

  if (!fcmToken) {
    return res.status(400).json({ message: "fcmToken es obligatorio.", code: "INVALID_TOKEN" });
  }

  runWrite(
    "INSERT OR REPLACE INTO devices (user_id, fcm_token, platform, updated_at_ms) VALUES (?, ?, ?, ?)",
    [req.user.id, fcmToken, platform, Date.now()]
  );

  return res.status(200).json({ ok: true });
});

router.delete("/devices", requireAuth, (req, res) => {
  const fcmToken = String((req.body && req.body.fcmToken) || "").trim();
  if (fcmToken) {
    runWrite("DELETE FROM devices WHERE user_id = ? AND fcm_token = ?", [req.user.id, fcmToken]);
  } else {
    runWrite("DELETE FROM devices WHERE user_id = ?", [req.user.id]);
  }
  return res.status(200).json({ ok: true });
});

module.exports = router;
