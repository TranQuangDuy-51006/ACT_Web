const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { formatApplication } = require('./hostApplications');

const router = express.Router();

const ROOM_TYPE_LABELS = {
  PHONG_TRO: 'Phòng trọ',
  CHUNG_CU_MINI: 'Chung cư mini / Studio',
  NGUYEN_CAN: 'Nhà nguyên căn',
  O_GHEP: 'Ở ghép / KTX',
};

router.use(requireAuth, requireRole('ADMIN'));

// GET /api/admin/overview
router.get('/overview', (_req, res) => {
  const db = getDb();
  const summary = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM users) AS totalUsers,
      (SELECT COUNT(*) FROM rooms WHERE listing_status = 'PENDING') AS pendingListings,
      (SELECT COUNT(*) FROM rooms WHERE listing_status = 'APPROVED') AS approvedListings,
      (SELECT COUNT(*) FROM users WHERE role = 'HOST' AND host_verification_status = 'PENDING') AS pendingHosts,
      (SELECT COUNT(*) FROM host_applications WHERE status = 'PENDING') AS pendingHostApplications,
      (SELECT COUNT(*) FROM contracts WHERE status = 'ACTIVE') AS activeContracts
  `).get();

  res.json({
    role: 'ADMIN',
    stats: summary,
  });
});

// GET /api/admin/listings — Hàng đợi duyệt tin (T17)
router.get('/listings', (req, res) => {
  const { status = 'PENDING' } = req.query;
  const db = getDb();

  const where = status && status !== 'ALL' ? 'WHERE r.listing_status = ?' : '';
  const params = status && status !== 'ALL' ? [status] : [];

  const rows = db.prepare(`
    SELECT
      r.*,
      u.full_name AS host_name,
      u.phone AS host_phone,
      u.email AS host_email,
      u.host_verification_status
    FROM rooms r
    JOIN users u ON u.id = r.host_id
    ${where}
    ORDER BY
      CASE WHEN r.listing_status = 'PENDING' THEN 0 ELSE 1 END,
      r.updated_at DESC,
      r.id DESC
  `).all(...params);

  res.json({
    items: rows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      roomType: row.room_type,
      roomTypeLabel: ROOM_TYPE_LABELS[row.room_type] || row.room_type,
      price: row.price,
      deposit: row.deposit,
      areaM2: row.area_m2,
      electricityPrice: row.electricity_price,
      waterPrice: row.water_price,
      waterUnit: row.water_unit,
      address: row.address,
      district: row.district,
      listingStatus: row.listing_status,
      rejectionReason: row.rejection_reason || null,
      roomStatus: row.room_status,
      thumbnailUrl: row.thumbnail_url,
      images: JSON.parse(row.images_json || '[]'),
      amenities: JSON.parse(row.amenities_json || '[]'),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      host: {
        id: row.host_id,
        fullName: row.host_name,
        phone: row.host_phone,
        email: row.host_email,
        isVerifiedHost: row.host_verification_status === 'VERIFIED',
        verificationStatus: row.host_verification_status,
      },
    })),
  });
});

// PATCH /api/admin/listings/:id/review — Phê duyệt / Từ chối kèm lý do (T17)
router.patch('/listings/:id/review', (req, res) => {
  const roomId = Number(req.params.id);
  const action = String(req.body?.action || '').toUpperCase();
  const reason = String(req.body?.reason || '').trim();

  if (!['APPROVE', 'REJECT'].includes(action)) {
    return res.status(400).json({ error: 'Hành động phải là APPROVE hoặc REJECT.' });
  }
  if (action === 'REJECT' && reason.length < 5) {
    return res.status(400).json({ error: 'Vui lòng nhập lý do từ chối (tối thiểu 5 ký tự).' });
  }

  const db = getDb();
  const room = db.prepare('SELECT id FROM rooms WHERE id = ?').get(roomId);
  if (!room) {
    return res.status(404).json({ error: 'Không tìm thấy tin đăng.' });
  }

  const nextStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
  const nextReason = action === 'APPROVE' ? null : reason;

  db.prepare(`
    UPDATE rooms
    SET listing_status = ?, rejection_reason = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextStatus, nextReason, roomId);

  return res.json({
    message: action === 'APPROVE' ? 'Đã phê duyệt tin đăng.' : 'Đã từ chối tin đăng.',
    listingStatus: nextStatus,
    rejectionReason: nextReason,
  });
});

// GET /api/admin/hosts — Danh sách Chủ trọ cần xác minh (T18)
router.get('/hosts', (req, res) => {
  const { status = 'ALL' } = req.query;
  const db = getDb();

  const conditions = ["u.role = 'HOST'"];
  const params = [];
  if (status && status !== 'ALL') {
    conditions.push('u.host_verification_status = ?');
    params.push(status);
  }

  const rows = db.prepare(`
    SELECT
      u.id, u.full_name, u.phone, u.email, u.host_verification_status, u.host_verification_note,
      u.is_verified_phone, u.is_locked, u.created_at,
      COUNT(r.id) AS totalListings,
      SUM(CASE WHEN r.listing_status = 'APPROVED' THEN 1 ELSE 0 END) AS approvedListings
    FROM users u
    LEFT JOIN rooms r ON r.host_id = u.id
    WHERE ${conditions.join(' AND ')}
    GROUP BY u.id
    ORDER BY
      CASE WHEN u.host_verification_status = 'PENDING' THEN 0 ELSE 1 END,
      u.id DESC
  `).all(...params);

  res.json({
    items: rows.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      phone: r.phone,
      email: r.email,
      verificationStatus: r.host_verification_status,
      verificationNote: r.host_verification_note || null,
      isVerifiedPhone: Boolean(r.is_verified_phone),
      isLocked: Boolean(r.is_locked),
      totalListings: r.totalListings || 0,
      approvedListings: r.approvedListings || 0,
      createdAt: r.created_at,
    })),
  });
});

// PATCH /api/admin/hosts/:id/verify — Xác minh / Từ chối xác minh Host (T18)
router.patch('/hosts/:id/verify', (req, res) => {
  const hostId = Number(req.params.id);
  const action = String(req.body?.action || '').toUpperCase();
  const note = String(req.body?.note || '').trim();

  if (!['VERIFY', 'REJECT'].includes(action)) {
    return res.status(400).json({ error: 'Hành động phải là VERIFY hoặc REJECT.' });
  }
  if (action === 'REJECT' && note.length < 4) {
    return res.status(400).json({ error: 'Vui lòng nhập lý do từ chối xác minh Host.' });
  }

  const db = getDb();
  const host = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'HOST'").get(hostId);
  if (!host) {
    return res.status(404).json({ error: 'Không tìm thấy tài khoản Chủ trọ.' });
  }

  const nextStatus = action === 'VERIFY' ? 'VERIFIED' : 'REJECTED';
  db.prepare(`
    UPDATE users
    SET host_verification_status = ?, host_verification_note = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextStatus, note || null, hostId);

  return res.json({
    message: action === 'VERIFY' ? 'Đã gắn nhãn Đã xác minh cho Chủ trọ.' : 'Đã từ chối xác minh Chủ trọ.',
    hostVerificationStatus: nextStatus,
  });
});

// GET /api/admin/users — Quản lý & khóa người dùng (F07, BR-07)
router.get('/users', (req, res) => {
  const q = String(req.query?.q || '').trim().toLowerCase();
  const db = getDb();
  const params = [];
  let where = '';
  if (q) {
    where = 'WHERE LOWER(full_name) LIKE ? OR phone LIKE ? OR LOWER(COALESCE(email, "")) LIKE ?';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }

  const rows = db.prepare(`
    SELECT id, full_name, phone, email, role, is_verified_phone, host_verification_status, is_locked, locked_reason, created_at
    FROM users
    ${where}
    ORDER BY id DESC
  `).all(...params);

  res.json({
    items: rows.map((u) => ({
      id: u.id,
      fullName: u.full_name,
      phone: u.phone,
      email: u.email,
      role: u.role,
      isVerifiedPhone: Boolean(u.is_verified_phone),
      hostVerificationStatus: u.host_verification_status,
      isLocked: Boolean(u.is_locked),
      lockedReason: u.locked_reason || null,
      createdAt: u.created_at,
    })),
  });
});

// PATCH /api/admin/users/:id/lock — Khóa / mở khóa tài khoản (F07, BR-07)
router.patch('/users/:id/lock', (req, res) => {
  const targetId = Number(req.params.id);
  const lock = Boolean(req.body?.lock);
  const reason = String(req.body?.reason || '').trim();

  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'Không thể tự khóa tài khoản của chính mình.' });
  }
  if (lock && reason.length < 4) {
    return res.status(400).json({ error: 'Vui lòng nhập lý do khóa tài khoản.' });
  }

  const db = getDb();
  const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(targetId);
  if (!target) {
    return res.status(404).json({ error: 'Không tìm thấy người dùng.' });
  }

  db.prepare(`
    UPDATE users
    SET is_locked = ?, locked_reason = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(lock ? 1 : 0, lock ? reason : null, targetId);

  return res.json({
    message: lock ? 'Đã khóa tài khoản người dùng.' : 'Đã mở khóa tài khoản người dùng.',
    isLocked: lock,
  });
});

// GET /api/admin/host-applications — Hàng đợi kiểm duyệt hồ sơ nâng cấp lên Chủ trọ (CCCD + thông tin cá nhân)
router.get('/host-applications', (req, res) => {
  const { status = 'PENDING' } = req.query;
  const db = getDb();

  const where = status && status !== 'ALL' ? 'WHERE ha.status = ?' : '';
  const params = status && status !== 'ALL' ? [status] : [];

  const rows = db.prepare(`
    SELECT
      ha.*,
      u.email AS user_email,
      u.phone AS user_phone,
      u.full_name AS user_full_name,
      u.role AS user_role
    FROM host_applications ha
    JOIN users u ON u.id = ha.user_id
    ${where}
    ORDER BY
      CASE WHEN ha.status = 'PENDING' THEN 0 ELSE 1 END,
      ha.created_at DESC,
      ha.id DESC
  `).all(...params);

  return res.json({ items: rows.map(formatApplication) });
});

// PATCH /api/admin/host-applications/:id/review — Duyệt (nâng cấp USER -> HOST) hoặc Từ chối kèm lý do
router.patch('/host-applications/:id/review', (req, res) => {
  const appId = Number(req.params.id);
  const action = String(req.body?.action || '').toUpperCase();
  const adminNote = String(req.body?.adminNote || '').trim();

  if (!['APPROVE', 'REJECT'].includes(action)) {
    return res.status(400).json({ error: 'Hành động phải là APPROVE hoặc REJECT.' });
  }
  if (action === 'REJECT' && adminNote.length < 5) {
    return res.status(400).json({
      error: 'Vui lòng nhập lý do từ chối (tối thiểu 5 ký tự).',
      fieldErrors: { adminNote: 'Lý do từ chối tối thiểu 5 ký tự.' },
    });
  }

  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db.prepare('SELECT * FROM host_applications WHERE id = ?').get(appId);
    if (!existing) {
      db.exec('ROLLBACK');
      return res.status(404).json({ error: 'Không tìm thấy hồ sơ đăng ký Chủ trọ.' });
    }
    if (existing.status !== 'PENDING') {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'Hồ sơ này đã được xử lý trước đó.' });
    }

    const nextStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    db.prepare(`
      UPDATE host_applications
      SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `).run(nextStatus, adminNote || null, req.user.id, appId);

    if (action === 'APPROVE') {
      db.prepare(`
        UPDATE users
        SET role = 'HOST',
            host_verification_status = 'VERIFIED',
            host_verification_note = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(adminNote || 'Đã xác minh CCCD và quyền sở hữu nhà trọ', existing.user_id);
    } else {
      db.prepare(`
        UPDATE users
        SET host_verification_status = 'REJECTED',
            host_verification_note = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(adminNote, existing.user_id);
    }

    db.exec('COMMIT');

    const updated = db.prepare(`
      SELECT ha.*, u.email AS user_email, u.phone AS user_phone, u.full_name AS user_full_name, u.role AS user_role
      FROM host_applications ha
      JOIN users u ON u.id = ha.user_id
      WHERE ha.id = ?
    `).get(appId);

    return res.json({
      message:
        action === 'APPROVE'
          ? 'Đã duyệt hồ sơ và nâng cấp tài khoản lên Chủ trọ (Đã xác minh).'
          : 'Đã từ chối hồ sơ đăng ký Chủ trọ.',
      application: formatApplication(updated),
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

module.exports = router;
