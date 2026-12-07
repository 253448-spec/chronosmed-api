const swaggerSpec = {
  openapi: "3.0.3",
  info: {
    title: "ChronosMed API REST",
    version: "1.0.0",
    description:
      "Backend oficial de ChronosMed (JWT, roles DOCTOR / PACIENTE, SQLite, evidencia fotográfica multipart y notificaciones Push FCM)."
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT"
      }
    }
  },
  paths: {
    "/api/health": {
      get: { summary: "Estado del servidor", responses: { "200": { description: "OK" } } }
    },
    "/api/auth/register": {
      post: {
        summary: "Registrar usuario DOCTOR o PACIENTE",
        responses: { "201": { description: "Token JWT + perfil" }, "409": { description: "Correo duplicado" } }
      }
    },
    "/api/auth/login": {
      post: {
        summary: "Iniciar sesión y obtener JWT",
        responses: { "200": { description: "Token JWT + perfil" }, "401": { description: "Credenciales inválidas" } }
      }
    },
    "/api/users/me": {
      get: {
        summary: "Perfil autenticado actual",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Perfil" }, "401": { description: "No autenticado" } }
      }
    },
    "/api/devices": {
      post: {
        summary: "Registrar token FCM del dispositivo",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Registrado" } }
      },
      delete: {
        summary: "Desasociar token FCM al cerrar sesión",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Eliminado" } }
      }
    },
    "/api/patients/records": {
      get: {
        summary: "Listar expedientes del DOCTOR",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Lista de expedientes" }, "403": { description: "Solo DOCTOR" } }
      },
      post: {
        summary: "Crear expediente y notificar al PACIENTE vía FCM",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Creado" }, "403": { description: "Solo DOCTOR" } }
      }
    },
    "/api/patients/records/{id}": {
      put: {
        summary: "Actualizar expediente médico y notificar vía FCM",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Actualizado" }, "403": { description: "Solo DOCTOR" } }
      }
    },
    "/api/patients/{id}/evolution": {
      get: {
        summary: "Serie histórica (current/previous) para gráfica de evolución",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Evolución clínica" }, "403": { description: "Solo DOCTOR" } }
      }
    },
    "/api/patients/my-record": {
      get: {
        summary: "Consultar plan médico vigente del PACIENTE",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Plan médico" }, "403": { description: "Solo PACIENTE" } }
      }
    },
    "/api/measurements": {
      post: {
        summary: "Registrar medición de glucosa/presión y alertar FCM al DOCTOR si rebasa meta",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Guardado" }, "403": { description: "Solo PACIENTE" } }
      }
    },
    "/api/medications/logs": {
      post: {
        summary: "Registrar toma de medicamento con fotografía (multipart/form-data)",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Guardado" }, "403": { description: "Solo PACIENTE" } }
      }
    },
    "/api/contact": {
      post: {
        summary: "Enviar mensaje desde Contáctame",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Enviado" } }
      }
    }
  }
};

module.exports = swaggerSpec;
