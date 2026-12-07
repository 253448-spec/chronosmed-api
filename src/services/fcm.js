const fs = require("fs");
const admin = require("firebase-admin");
const { queryAll } = require("../db/database");

let fcmEnabled = false;

function initFcm() {
  if (admin.apps.length > 0) {
    fcmEnabled = true;
    return;
  }

  try {
    const inlineJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const keyPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;

    if (inlineJson && inlineJson.trim().startsWith("{")) {
      const credentialObj = JSON.parse(inlineJson);
      admin.initializeApp({
        credential: admin.credential.cert(credentialObj)
      });
      fcmEnabled = true;
      console.log("[FCM] Firebase Admin SDK inicializado desde FIREBASE_SERVICE_ACCOUNT_JSON.");
    } else if (keyPath && fs.existsSync(keyPath)) {
      const raw = fs.readFileSync(keyPath, "utf8");
      admin.initializeApp({
        credential: admin.credential.cert(JSON.parse(raw))
      });
      fcmEnabled = true;
      console.log("[FCM] Firebase Admin SDK inicializado desde archivo local.");
    } else {
      console.log("[FCM] Sin credenciales Firebase Admin configuradas (modo simulado en log).");
    }
  } catch (err) {
    console.warn("[FCM] No se pudo inicializar Firebase Admin SDK:", err.message);
  }
}

async function sendPushToUser(userId, title, body, data = {}) {
  const rows = queryAll("SELECT fcm_token FROM devices WHERE user_id = ?", [userId]);
  const tokens = rows.map((r) => r.fcm_token).filter(Boolean);
  if (tokens.length === 0) {
    return { sent: 0, simulated: true };
  }

  if (!fcmEnabled) {
    console.log(`[FCM SIMULADO] -> user=${userId} tokens=${tokens.length} | ${title}: ${body}`);
    return { sent: tokens.length, simulated: true };
  }

  const stringData = Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, String(v)])
  );

  const response = await admin.messaging().sendEachForMulticast({
    tokens,
    notification: { title, body },
    data: stringData
  });

  return {
    sent: response.successCount,
    failed: response.failureCount,
    simulated: false
  };
}

module.exports = {
  initFcm,
  sendPushToUser
};
