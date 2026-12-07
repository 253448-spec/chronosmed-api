# ChronosMed-API

Backend REST en **Node.js + Express + SQLite (`sql.js`) + JWT + Firebase Admin SDK + Swagger UI**, alineado 100% con los DTOs de la app Android `ChronosMed`.

## Ejecución local rápida
```bash
npm install
cp .env.example .env
npm start
```
- Salud del servidor: `http://localhost:3000/api/health`
- Documentación Swagger: `http://localhost:3000/api/docs`

## Prueba automatizada de todos los endpoints
```bash
npm run test:smoke
```

## Despliegue con HTTPS (Render / Railway)
1. Sube esta carpeta a un repositorio o conéctala en **Render (Web Service)** o **Railway**.
2. Comando de inicio: `npm start` (usa automáticamente `process.env.PORT`).
3. Configura variables de entorno:
   - `JWT_SECRET`: clave secreta larga.
   - `FIREBASE_SERVICE_ACCOUNT_JSON`: contenido en una línea del JSON de cuenta de servicio de Firebase Admin SDK (para enviar notificaciones Push FCM reales).
4. Copia la URL HTTPS asignada (con `/` al final) y pégala en `API_BASE_URL` dentro de `ChronosMed/app/build.gradle.kts` y `ChronosMed/README.md`.
