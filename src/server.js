require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const path = require("path");
const swaggerUi = require("swagger-ui-express");
const { initDatabase } = require("./db/database");
const { initFcm } = require("./services/fcm");
const swaggerSpec = require("./docs/swaggerSpec");
const authRoutes = require("./routes/authRoutes");
const clinicalRoutes = require("./routes/clinicalRoutes");

async function createApp() {
  await initDatabase();
  initFcm();

  const app = express();
  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: "2mb" }));

  app.use("/uploads", express.static(path.join(__dirname, "..", "uploads")));
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok", service: "ChronosMed-API" });
  });

  app.use("/api", authRoutes);
  app.use("/api", clinicalRoutes);

  app.use((_req, res) => {
    res.status(404).json({ message: "Ruta no encontrada.", code: "NOT_FOUND" });
  });

  app.use((err, _req, res, _next) => {
    console.error("[API ERROR]", err);
    res.status(500).json({ message: "Error interno del servidor.", code: "INTERNAL_ERROR" });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createApp()
    .then((app) => {
      app.listen(port, () => {
        console.log(`ChronosMed-API escuchando en http://localhost:${port}`);
        console.log(`Swagger UI disponible en http://localhost:${port}/api/docs`);
      });
    })
    .catch((err) => {
      console.error("No se pudo iniciar ChronosMed-API:", err);
      process.exit(1);
    });
}

module.exports = { createApp };
