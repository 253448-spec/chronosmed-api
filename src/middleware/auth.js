const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "chronosmed_dev_secret_change_me";

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      fullName: user.full_name || user.fullName,
      role: user.role
    },
    JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Token de autenticación requerido.",
      code: "UNAUTHORIZED"
    });
  }

  const token = header.slice("Bearer ".length).trim();
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = {
      id: payload.sub,
      email: payload.email,
      fullName: payload.fullName,
      role: payload.role
    };
    return next();
  } catch (err) {
    return res.status(401).json({
      message: "Tu sesión expiró o el token es inválido.",
      code: "TOKEN_INVALID"
    });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Acceso denegado. Rol requerido: ${allowedRoles.join(" o ")}.`,
        code: "ROLE_FORBIDDEN"
      });
    }
    return next();
  };
}

module.exports = {
  signAccessToken,
  requireAuth,
  requireRole
};
