const { getDb } = require('../db');
const { verifyAuthToken } = require('../utils/auth');

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.phongtro_token) {
    return req.cookies.phongtro_token;
  }
  return null;
}

function loadUserFromRequest(req) {
  const token = extractToken(req);
  if (!token) return null;

  try {
    const payload = verifyAuthToken(token);
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user || user.is_locked) return null;
    return user;
  } catch {
    return null;
  }
}

function optionalAuth(req, _res, next) {
  req.user = loadUserFromRequest(req);
  next();
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({
      error: 'Vui lòng đăng nhập để tiếp tục.',
      code: 'UNAUTHORIZED',
    });
  }

  try {
    const payload = verifyAuthToken(token);
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.', code: 'INVALID_SESSION' });
    }
    if (user.is_locked) {
      return res.status(403).json({
        error: 'Tài khoản của bạn đã bị khóa.',
        code: 'ACCOUNT_LOCKED',
        reason: user.locked_reason || 'Vi phạm quy định hệ thống',
      });
    }
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({
      error: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.',
      code: 'INVALID_TOKEN',
    });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập.', code: 'UNAUTHORIZED' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Bạn không có quyền truy cập chức năng này.',
        code: 'FORBIDDEN_ROLE',
        requiredRoles: allowedRoles,
        currentRole: req.user.role,
      });
    }
    return next();
  };
}

module.exports = {
  optionalAuth,
  requireAuth,
  requireRole,
};
