const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const {
  signAuthToken,
  generateSixDigitCode,
  normalizePhone,
  sanitizeUser,
} = require('../utils/auth');
const { sendMail, otpEmailTemplate } = require('../utils/mailer');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^0[0-9]{9,10}$/;
const OTP_TTL_MS = 10 * 60 * 1000; // Mã OTP email hiệu lực 10 phút
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

function fail(res, status, error, fieldErrors, extra = {}) {
  return res.status(status).json({ error, ...(fieldErrors ? { fieldErrors } : {}), ...extra });
}

function setAuthCookie(res, token) {
  res.cookie('phongtro_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function findUserByIdentifier(db, identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) return null;
  if (raw.includes('@')) {
    return db.prepare('SELECT * FROM users WHERE email = ?').get(raw.toLowerCase());
  }
  return db.prepare('SELECT * FROM users WHERE phone = ?').get(normalizePhone(raw));
}

function devPayload(key, code) {
  return process.env.NODE_ENV !== 'production' ? { [key]: code } : {};
}

async function issueEmailOtp(db, user) {
  const code = generateSixDigitCode();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
  db.prepare(`
    UPDATE users
    SET email_verification_code = ?, email_verification_expires_at = ?, email_otp_attempts = 0,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(code, expiresAt, user.id);

  const mail = otpEmailTemplate({ fullName: user.full_name, code, purpose: 'VERIFY' });
  await sendMail({ to: user.email, ...mail });
  return code;
}

function validateRegisterBody(body) {
  const { fullName, phone, email, password, confirmPassword } = body || {};
  const fieldErrors = {};

  const name = String(fullName || '').trim();
  if (name.length < 2) fieldErrors.fullName = 'Họ và tên phải có ít nhất 2 ký tự.';
  else if (name.length > 80) fieldErrors.fullName = 'Họ và tên tối đa 80 ký tự.';

  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) fieldErrors.email = 'Vui lòng nhập email để nhận mã xác thực.';
  else if (!EMAIL_RE.test(normalizedEmail)) fieldErrors.email = 'Email không đúng định dạng.';

  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) fieldErrors.phone = 'Vui lòng nhập số điện thoại liên hệ.';
  else if (!PHONE_RE.test(normalizedPhone)) fieldErrors.phone = 'Số điện thoại không hợp lệ (VD: 0901234567).';

  const pwd = String(password || '');
  if (pwd.length < 6) fieldErrors.password = 'Mật khẩu phải có ít nhất 6 ký tự.';
  if (confirmPassword !== undefined && String(confirmPassword) !== pwd) {
    fieldErrors.confirmPassword = 'Mật khẩu xác nhận không khớp.';
  }

  return { fieldErrors, data: { name, normalizedEmail, normalizedPhone, pwd } };
}

// POST /api/auth/register — Đăng ký tài khoản USER, xác thực qua EMAIL (FR-001)
// Quyền Chủ trọ (HOST) không đăng ký riêng mà nâng cấp từ USER thông qua hồ sơ xác minh CCCD do Admin duyệt.
router.post('/register', async (req, res, next) => {
  try {
    const { fieldErrors, data } = validateRegisterBody(req.body);
    if (Object.keys(fieldErrors).length > 0) {
      return fail(res, 400, 'Vui lòng kiểm tra lại các trường thông tin.', fieldErrors);
    }

    const db = getDb();
    const dupErrors = {};
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(data.normalizedEmail)) {
      dupErrors.email = 'Email này đã được đăng ký.';
    }
    if (db.prepare('SELECT id FROM users WHERE phone = ?').get(data.normalizedPhone)) {
      dupErrors.phone = 'Số điện thoại này đã được đăng ký.';
    }
    if (Object.keys(dupErrors).length > 0) {
      return fail(res, 409, 'Thông tin đăng ký đã tồn tại.', dupErrors);
    }

    const result = db.prepare(`
      INSERT INTO users (
        full_name, email, phone, password_hash, role,
        is_verified_email, is_verified_phone, host_verification_status
      ) VALUES (?, ?, ?, ?, 'USER', 0, 0, 'NONE')
    `).run(
      data.name,
      data.normalizedEmail,
      data.normalizedPhone,
      bcrypt.hashSync(data.pwd, 10)
    );

    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(result.lastInsertRowid));
    const code = await issueEmailOtp(db, created);

    return res.status(201).json({
      message: `Đăng ký thành công. Mã xác thực đã được gửi tới email ${data.normalizedEmail}.`,
      requiresVerification: true,
      verificationChannel: 'EMAIL',
      email: data.normalizedEmail,
      user: sanitizeUser(created),
      ...devPayload('devOtpCode', code),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/verify-email — Nhập mã OTP gửi qua email
router.post('/verify-email', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();

  const fieldErrors = {};
  if (!EMAIL_RE.test(email)) fieldErrors.email = 'Email không hợp lệ.';
  if (!/^\d{6}$/.test(code)) fieldErrors.code = 'Mã xác thực gồm 6 chữ số.';
  if (Object.keys(fieldErrors).length) return fail(res, 400, 'Thông tin xác thực không hợp lệ.', fieldErrors);

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) return fail(res, 404, 'Không tìm thấy tài khoản với email này.', { email: 'Email chưa được đăng ký.' });

  if (user.is_verified_email) {
    const token = signAuthToken(user);
    setAuthCookie(res, token);
    return res.json({ message: 'Email đã được xác thực trước đó.', token, user: sanitizeUser(user) });
  }

  if ((user.email_otp_attempts || 0) >= OTP_MAX_ATTEMPTS) {
    return fail(res, 429, 'Bạn đã nhập sai quá nhiều lần. Vui lòng gửi lại mã mới.', {
      code: 'Đã vượt quá số lần thử. Hãy bấm "Gửi lại mã".',
    });
  }

  if (!user.email_verification_expires_at || new Date(user.email_verification_expires_at) < new Date()) {
    return fail(res, 400, 'Mã xác thực đã hết hạn.', { code: 'Mã đã hết hạn, vui lòng gửi lại mã mới.' });
  }

  if (user.email_verification_code !== code) {
    db.prepare('UPDATE users SET email_otp_attempts = email_otp_attempts + 1 WHERE id = ?').run(user.id);
    const remain = OTP_MAX_ATTEMPTS - (user.email_otp_attempts || 0) - 1;
    return fail(res, 400, 'Mã xác thực không chính xác.', {
      code: `Mã không chính xác. Còn ${Math.max(0, remain)} lần thử.`,
    });
  }

  db.prepare(`
    UPDATE users
    SET is_verified_email = 1, email_verification_code = NULL, email_verification_expires_at = NULL,
        email_otp_attempts = 0, updated_at = datetime('now')
    WHERE id = ?
  `).run(user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  const token = signAuthToken(updated);
  setAuthCookie(res, token);
  return res.json({ message: 'Xác thực email thành công!', token, user: sanitizeUser(updated) });
});

// POST /api/auth/resend-email-otp — Gửi lại mã (giới hạn 60 giây/lần)
router.post('/resend-email-otp', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return fail(res, 400, 'Email không hợp lệ.', { email: 'Email không hợp lệ.' });

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) return fail(res, 404, 'Không tìm thấy tài khoản với email này.', { email: 'Email chưa được đăng ký.' });
    if (user.is_verified_email) return fail(res, 400, 'Email này đã được xác thực.');

    if (user.email_verification_expires_at) {
      const sentAt = new Date(user.email_verification_expires_at).getTime() - OTP_TTL_MS;
      const waitMs = sentAt + OTP_RESEND_COOLDOWN_MS - Date.now();
      if (waitMs > 0) {
        return fail(res, 429, `Vui lòng đợi ${Math.ceil(waitMs / 1000)} giây trước khi gửi lại mã.`, null, {
          retryAfter: Math.ceil(waitMs / 1000),
        });
      }
    }

    const code = await issueEmailOtp(db, user);
    return res.json({
      message: `Đã gửi lại mã xác thực tới ${email}.`,
      email,
      ...devPayload('devOtpCode', code),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/login — Đăng nhập bằng Email hoặc Số điện thoại
router.post('/login', (req, res) => {
  const { identifier, email, phone, password } = req.body || {};
  const loginKey = String(identifier || email || phone || '').trim();

  const fieldErrors = {};
  if (!loginKey) fieldErrors.identifier = 'Vui lòng nhập email hoặc số điện thoại.';
  if (!password) fieldErrors.password = 'Vui lòng nhập mật khẩu.';
  if (Object.keys(fieldErrors).length) return fail(res, 400, 'Vui lòng nhập đầy đủ thông tin.', fieldErrors);

  const db = getDb();
  const user = findUserByIdentifier(db, loginKey);
  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    return fail(res, 401, 'Thông tin đăng nhập hoặc mật khẩu không đúng.', {
      password: 'Email/SĐT hoặc mật khẩu không đúng.',
    });
  }

  if (user.is_locked) {
    return fail(res, 403, 'Tài khoản của bạn đã bị khóa.', null, {
      code: 'ACCOUNT_LOCKED',
      reason: user.locked_reason || 'Vi phạm quy định hệ thống',
    });
  }

  if (!user.is_verified_email) {
    return fail(res, 403, 'Email chưa được xác thực. Vui lòng nhập mã xác thực đã gửi tới email.', null, {
      code: 'EMAIL_NOT_VERIFIED',
      email: user.email,
    });
  }

  const token = signAuthToken(user);
  setAuthCookie(res, token);
  return res.json({ message: 'Đăng nhập thành công.', token, user: sanitizeUser(user) });
});

// POST /api/auth/logout
router.post('/logout', (_req, res) => {
  res.clearCookie('phongtro_token');
  return res.json({ message: 'Đã đăng xuất.' });
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: sanitizeUser(req.user) });
});

// PATCH /api/auth/profile (FR-003) — Email là định danh đã xác thực nên không sửa tại đây
router.patch('/profile', requireAuth, (req, res) => {
  const { fullName, phone, avatarUrl } = req.body || {};
  const nextName = fullName !== undefined ? String(fullName).trim() : req.user.full_name;
  const nextPhone = phone !== undefined ? normalizePhone(phone) : req.user.phone;
  const nextAvatar = avatarUrl !== undefined ? (avatarUrl ? String(avatarUrl).trim() : null) : req.user.avatar_url;

  const fieldErrors = {};
  if (nextName.length < 2) fieldErrors.fullName = 'Họ và tên phải có ít nhất 2 ký tự.';
  if (!PHONE_RE.test(nextPhone)) fieldErrors.phone = 'Số điện thoại không hợp lệ (VD: 0901234567).';
  if (Object.keys(fieldErrors).length) return fail(res, 400, 'Vui lòng kiểm tra lại thông tin.', fieldErrors);

  const db = getDb();
  if (nextPhone !== req.user.phone) {
    const dup = db.prepare('SELECT id FROM users WHERE phone = ? AND id != ?').get(nextPhone, req.user.id);
    if (dup) return fail(res, 409, 'Số điện thoại đã được sử dụng.', { phone: 'Số điện thoại đã được tài khoản khác sử dụng.' });
  }

  db.prepare(`
    UPDATE users SET full_name = ?, phone = ?, avatar_url = ?, updated_at = datetime('now') WHERE id = ?
  `).run(nextName, nextPhone, nextAvatar, req.user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  return res.json({ message: 'Cập nhật hồ sơ thành công.', user: sanitizeUser(updated) });
});

// POST /api/auth/change-password
router.post('/change-password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const fieldErrors = {};
  if (!currentPassword) fieldErrors.currentPassword = 'Vui lòng nhập mật khẩu hiện tại.';
  if (!newPassword || String(newPassword).length < 6) fieldErrors.newPassword = 'Mật khẩu mới phải có ít nhất 6 ký tự.';
  if (Object.keys(fieldErrors).length) return fail(res, 400, 'Vui lòng kiểm tra lại thông tin.', fieldErrors);

  if (!bcrypt.compareSync(String(currentPassword), req.user.password_hash)) {
    return fail(res, 400, 'Mật khẩu hiện tại không đúng.', { currentPassword: 'Mật khẩu hiện tại không đúng.' });
  }

  getDb()
    .prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(bcrypt.hashSync(String(newPassword), 10), req.user.id);
  return res.json({ message: 'Đổi mật khẩu thành công.' });
});

// POST /api/auth/forgot-password — Gửi mã đặt lại mật khẩu qua EMAIL (FR-002)
router.post('/forgot-password', async (req, res, next) => {
  try {
    const loginKey = String(req.body?.identifier || req.body?.email || req.body?.phone || '').trim();
    if (!loginKey) {
      return fail(res, 400, 'Vui lòng nhập email hoặc số điện thoại.', {
        identifier: 'Vui lòng nhập email hoặc số điện thoại đã đăng ký.',
      });
    }

    const db = getDb();
    const user = findUserByIdentifier(db, loginKey);
    // Trả thông báo chung để tránh dò tài khoản
    const genericMessage = 'Nếu tài khoản tồn tại, mã đặt lại mật khẩu đã được gửi tới email đăng ký.';
    if (!user || !user.email) return res.json({ message: genericMessage });

    const resetCode = generateSixDigitCode();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
    db.prepare(`
      UPDATE users SET reset_password_code = ?, reset_password_expires_at = ?, updated_at = datetime('now') WHERE id = ?
    `).run(resetCode, expiresAt, user.id);

    const mail = otpEmailTemplate({ fullName: user.full_name, code: resetCode, purpose: 'RESET' });
    await sendMail({ to: user.email, ...mail });

    return res.json({ message: genericMessage, ...devPayload('devResetCode', resetCode) });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', (req, res) => {
  const { identifier, email, phone, code, newPassword } = req.body || {};
  const loginKey = identifier || email || phone;
  const cleanCode = String(code || '').trim();

  const fieldErrors = {};
  if (!loginKey) fieldErrors.identifier = 'Thiếu email hoặc số điện thoại.';
  if (!/^\d{6}$/.test(cleanCode)) fieldErrors.code = 'Mã xác nhận gồm 6 chữ số.';
  if (!newPassword || String(newPassword).length < 6) fieldErrors.newPassword = 'Mật khẩu mới phải có ít nhất 6 ký tự.';
  if (Object.keys(fieldErrors).length) return fail(res, 400, 'Vui lòng kiểm tra lại thông tin.', fieldErrors);

  const db = getDb();
  const user = findUserByIdentifier(db, loginKey);
  if (!user || !user.reset_password_code || user.reset_password_code !== cleanCode) {
    return fail(res, 400, 'Mã đặt lại mật khẩu không hợp lệ.', { code: 'Mã xác nhận không chính xác.' });
  }
  if (user.reset_password_expires_at && new Date(user.reset_password_expires_at) < new Date()) {
    return fail(res, 400, 'Mã đặt lại mật khẩu đã hết hạn.', { code: 'Mã đã hết hạn, vui lòng gửi lại.' });
  }

  db.prepare(`
    UPDATE users
    SET password_hash = ?, reset_password_code = NULL, reset_password_expires_at = NULL, updated_at = datetime('now')
    WHERE id = ?
  `).run(bcrypt.hashSync(String(newPassword), 10), user.id);

  return res.json({ message: 'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập ngay.' });
});

module.exports = router;
