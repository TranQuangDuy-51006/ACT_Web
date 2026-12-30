const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'phongtro_mvp_dev_secret_key_change_in_production_2026';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      phone: user.phone,
      email: user.email || null,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function verifyAuthToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

function generateSixDigitCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function normalizePhone(rawPhone) {
  let clean = String(rawPhone || '').replace(/[\s.\-()]/g, '');
  if (clean.startsWith('+84')) {
    clean = `0${clean.slice(3)}`;
  } else if (clean.startsWith('84') && clean.length >= 11) {
    clean = `0${clean.slice(2)}`;
  }
  return clean;
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email || null,
    phone: row.phone,
    role: row.role,
    avatarUrl: row.avatar_url || null,
    isVerifiedPhone: Boolean(row.is_verified_phone),
    isVerifiedEmail: Boolean(row.is_verified_email),
    hostVerificationStatus: row.host_verification_status,
    hostVerificationNote: row.host_verification_note || null,
    isLocked: Boolean(row.is_locked),
    createdAt: row.created_at,
  };
}

function maskPhone(phone) {
  if (!phone || phone.length < 7) return '***';
  return `${phone.slice(0, 3)}****${phone.slice(-3)}`;
}

module.exports = {
  signAuthToken,
  verifyAuthToken,
  generateSixDigitCode,
  normalizePhone,
  sanitizeUser,
  maskPhone,
};
