const assert = require("assert");
const { createApp } = require("../src/server");

async function runSmokeTests() {
  const app = await createApp();
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const suffix = Date.now();

  try {
    // 1. Health & Swagger
    const healthRes = await fetch(`${base}/api/health`);
    assert.strictEqual(healthRes.status, 200);
    const docsRes = await fetch(`${base}/api/docs/`);
    assert.strictEqual(docsRes.status, 200);

    // 2. Register DOCTOR & PACIENTE
    const docEmail = `doc_${suffix}@chronosmed.mx`;
    const patEmail = `pat_${suffix}@chronosmed.mx`;

    const docReg = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Dra. Elena Ríos",
        email: docEmail,
        password: "password123",
        role: "DOCTOR"
      })
    });
    assert.strictEqual(docReg.status, 201);
    const docAuth = await docReg.json();
    assert.ok(docAuth.token);

    const patReg = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Roberto Méndez",
        email: patEmail,
        password: "password123",
        role: "PACIENTE"
      })
    });
    assert.strictEqual(patReg.status, 201);
    const patAuth = await patReg.json();

    // 3. Unauthorized 401 & Forbidden 403 checks
    const unauth = await fetch(`${base}/api/users/me`);
    assert.strictEqual(unauth.status, 401);

    const forbiddenForPatient = await fetch(`${base}/api/patients/records`, {
      headers: { Authorization: `Bearer ${patAuth.token}` }
    });
    assert.strictEqual(forbiddenForPatient.status, 403);

    // 4. Register FCM device
    const devRes = await fetch(`${base}/api/devices`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${patAuth.token}`
      },
      body: JSON.stringify({ fcmToken: "fake-fcm-token-001", platform: "ANDROID" })
    });
    assert.strictEqual(devRes.status, 200);

    // 5. Doctor creates patient record -> Patient fetches my-record
    const recRes = await fetch(`${base}/api/patients/records`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${docAuth.token}`
      },
      body: JSON.stringify({
        id: `rec_${suffix}`,
        patientName: "Roberto Méndez",
        patientEmail: patEmail,
        condition: "Diabetes Tipo 2",
        targetRange: "70-130 mg/dL",
        medicationPlan: "Metformina 850 mg cada 12h",
        trackGlucose: true,
        trackBloodPressure: true
      })
    });
    assert.strictEqual(recRes.status, 201);

    const myPlanRes = await fetch(`${base}/api/patients/my-record`, {
      headers: { Authorization: `Bearer ${patAuth.token}` }
    });
    assert.strictEqual(myPlanRes.status, 200);
    const myPlan = await myPlanRes.json();
    assert.strictEqual(myPlan.condition, "Diabetes Tipo 2");

    // 6. Patient posts measurements -> Doctor fetches evolution
    for (const [idx, val] of [118, 124, 145, 132].entries()) {
      const mRes = await fetch(`${base}/api/measurements`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${patAuth.token}`
        },
        body: JSON.stringify({
          clientMeasurementId: `m_${suffix}_${idx}`,
          measurementType: "GLUCOSE",
          glucoseMgDl: val,
          note: "Ayunas",
          recordedAtEpochMs: Date.now() + idx * 1000
        })
      });
      assert.strictEqual(mRes.status, 201);
    }

    const evoRes = await fetch(`${base}/api/patients/rec_${suffix}/evolution`, {
      headers: { Authorization: `Bearer ${docAuth.token}` }
    });
    assert.strictEqual(evoRes.status, 200);
    const evo = await evoRes.json();
    assert.strictEqual(evo.current.length, 2);
    assert.strictEqual(evo.previous.length, 2);

    // 7. Contact endpoint
    const contactRes = await fetch(`${base}/api/contact`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${patAuth.token}`
      },
      body: JSON.stringify({ subject: "Duda dosis", message: "¿Puedo tomarla después de cenar?" })
    });
    assert.strictEqual(contactRes.status, 201);

    console.log("SMOKE_TEST_OK: 100% de endpoints verificados (401, 403, Auth, Devices, Doctor, Patient, Evolution, Contact, Swagger).");
  } finally {
    server.close();
  }
}

runSmokeTests().catch((err) => {
  console.error("SMOKE_TEST_FAILED:", err);
  process.exit(1);
});
