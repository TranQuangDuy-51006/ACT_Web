const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { normalizePhone } = require('../utils/auth');

const router = express.Router();

function formatContractRow(row) {
  return {
    id: row.id,
    roomId: row.room_id,
    tenantId: row.tenant_id,
    hostId: row.host_id,
    startDate: row.start_date,
    endDate: row.end_date,
    monthlyRent: row.monthly_rent,
    depositAmount: row.deposit_amount,
    status: row.status,
    note: row.note || null,
    createdAt: row.created_at,
    terminatedAt: row.terminated_at || null,
    room: {
      id: row.room_id,
      title: row.room_title,
      district: row.room_district,
      address: row.room_address,
      roomStatus: row.room_status,
      listingStatus: row.listing_status,
      thumbnailUrl: row.room_thumbnail,
    },
    tenant: {
      id: row.tenant_id,
      fullName: row.tenant_name,
      phone: row.tenant_phone,
      email: row.tenant_email || null,
    },
    host: {
      id: row.host_id,
      fullName: row.host_name,
      phone: row.host_phone,
    },
  };
}

const CONTRACT_SELECT = `
  SELECT
    c.*,
    r.title AS room_title,
    r.district AS room_district,
    r.address AS room_address,
    r.room_status,
    r.listing_status,
    r.thumbnail_url AS room_thumbnail,
    tu.full_name AS tenant_name,
    tu.phone AS tenant_phone,
    tu.email AS tenant_email,
    hu.full_name AS host_name,
    hu.phone AS host_phone
  FROM contracts c
  JOIN rooms r ON r.id = c.room_id
  JOIN users tu ON tu.id = c.tenant_id
  JOIN users hu ON hu.id = c.host_id
`;

// GET /api/contracts — Host, Tenant hoặc Admin xem danh sách hợp đồng liên quan
router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  let rows;
  if (req.user.role === 'ADMIN') {
    rows = db.prepare(`${CONTRACT_SELECT} ORDER BY c.id DESC`).all();
  } else {
    rows = db.prepare(`
      ${CONTRACT_SELECT}
      WHERE c.host_id = ? OR c.tenant_id = ?
      ORDER BY
        CASE WHEN c.status = 'ACTIVE' THEN 0 ELSE 1 END,
        c.id DESC
    `).all(req.user.id, req.user.id);
  }

  res.json({ items: rows.map(formatContractRow) });
});

// POST /api/contracts — Tạo hợp đồng & tự động chuyển phòng Còn trống -> Đã thuê (T24, T25, R03)
router.post('/', requireAuth, requireRole('HOST', 'ADMIN'), (req, res) => {
  const {
    roomId,
    tenantId,
    tenantIdentifier,
    requestId,
    startDate,
    endDate,
    monthlyRent,
    depositAmount = 0,
    note = '',
  } = req.body || {};

  const numRoomId = Number(roomId);
  if (!Number.isInteger(numRoomId) || numRoomId <= 0) {
    return res.status(400).json({ error: 'Vui lòng chọn phòng hợp lệ.' });
  }
  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Vui lòng nhập ngày bắt đầu và ngày kết thúc hợp đồng.' });
  }
  if (new Date(endDate) <= new Date(startDate)) {
    return res.status(400).json({ error: 'Ngày kết thúc hợp đồng phải sau ngày bắt đầu.' });
  }

  const numRent = Number(monthlyRent);
  const numDeposit = Number(depositAmount);
  if (!Number.isFinite(numRent) || numRent <= 0) {
    return res.status(400).json({ error: 'Giá thuê chốt phải lớn hơn 0.' });
  }
  if (!Number.isFinite(numDeposit) || numDeposit < 0) {
    return res.status(400).json({ error: 'Tiền cọc không được âm.' });
  }

  const db = getDb();

  // Tìm người thuê theo tenantId hoặc SĐT / Email
  let tenant = null;
  if (tenantId) {
    tenant = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(tenantId));
  } else if (tenantIdentifier) {
    const raw = String(tenantIdentifier).trim();
    if (raw.includes('@')) {
      tenant = db.prepare('SELECT * FROM users WHERE email = ?').get(raw.toLowerCase());
    } else {
      tenant = db.prepare('SELECT * FROM users WHERE phone = ?').get(normalizePhone(raw));
    }
  }

  if (!tenant) {
    return res.status(404).json({ error: 'Không tìm thấy tài khoản người thuê theo SĐT hoặc Email đã nhập.' });
  }
  if (tenant.is_locked) {
    return res.status(400).json({ error: 'Tài khoản người thuê hiện đang bị khóa.' });
  }

  // Thực thi trong một giao dịch CSDL duy nhất (R03, T25)
  db.exec('BEGIN IMMEDIATE');
  try {
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(numRoomId);
    if (!room) {
      db.exec('ROLLBACK');
      return res.status(404).json({ error: 'Không tìm thấy phòng trọ.' });
    }
    if (room.host_id !== req.user.id && req.user.role !== 'ADMIN') {
      db.exec('ROLLBACK');
      return res.status(403).json({ error: 'Bạn không có quyền lập hợp đồng cho phòng của chủ trọ khác.' });
    }
    if (tenant.id === room.host_id) {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'Chủ trọ không thể tự làm người thuê trên phòng của chính mình.' });
    }
    if (room.listing_status !== 'APPROVED') {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'Chỉ có thể lập hợp đồng cho tin đăng đã được duyệt.' });
    }
    if (room.room_status !== 'AVAILABLE') {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: 'Phòng này hiện đang ở trạng thái Đã thuê.' });
    }

    const activeContract = db
      .prepare("SELECT id FROM contracts WHERE room_id = ? AND status = 'ACTIVE'")
      .get(numRoomId);
    if (activeContract) {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: 'Phòng này đã có một hợp đồng đang hiệu lực.' });
    }

    const insertRes = db.prepare(`
      INSERT INTO contracts (room_id, tenant_id, host_id, start_date, end_date, monthly_rent, deposit_amount, status, note)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)
    `).run(
      numRoomId,
      tenant.id,
      room.host_id,
      startDate,
      endDate,
      Math.round(numRent),
      Math.round(numDeposit),
      String(note || '').trim() || null
    );

    // Tự động chuyển trạng thái phòng Còn trống -> Đã thuê (T25)
    db.prepare(`
      UPDATE rooms
      SET room_status = 'RENTED', updated_at = datetime('now')
      WHERE id = ?
    `).run(numRoomId);

    if (requestId) {
      db.prepare(`
        UPDATE rental_requests
        SET status = 'APPROVED', updated_at = datetime('now')
        WHERE id = ? AND room_id = ? AND status IN ('PENDING', 'RESCHEDULED')
      `).run(Number(requestId), numRoomId);
    }

    db.exec('COMMIT');

    const created = db.prepare(`${CONTRACT_SELECT} WHERE c.id = ?`).get(Number(insertRes.lastInsertRowid));
    return res.status(201).json({
      message: 'Đã tạo hợp đồng thuê thành công và tự động chuyển trạng thái phòng sang Đã thuê.',
      contract: formatContractRow(created),
    });
  } catch (err) {
    db.exec('ROLLBACK');
    if (String(err.message || '').includes('UNIQUE')) {
      return res.status(409).json({ error: 'Mỗi phòng chỉ được có tối đa một hợp đồng đang hiệu lực.' });
    }
    throw err;
  }
});

// PATCH /api/contracts/:id/extend — Gia hạn hợp đồng (T26)
router.patch('/:id/extend', requireAuth, requireRole('HOST', 'ADMIN'), (req, res) => {
  const contractId = Number(req.params.id);
  const { newEndDate, note } = req.body || {};

  if (!newEndDate) {
    return res.status(400).json({ error: 'Vui lòng chọn ngày kết thúc mới.' });
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM contracts WHERE id = ?').get(contractId);
  if (!existing) {
    return res.status(404).json({ error: 'Không tìm thấy hợp đồng.' });
  }
  if (existing.host_id !== req.user.id && req.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Bạn không có quyền gia hạn hợp đồng này.' });
  }
  if (existing.status !== 'ACTIVE') {
    return res.status(400).json({ error: 'Chỉ gia hạn được hợp đồng đang hiệu lực.' });
  }
  if (new Date(newEndDate) <= new Date(existing.end_date)) {
    return res.status(400).json({ error: 'Ngày kết thúc mới phải sau ngày kết thúc hiện tại.' });
  }

  db.prepare(`
    UPDATE contracts
    SET end_date = ?, note = COALESCE(?, note)
    WHERE id = ?
  `).run(newEndDate, note ? String(note).trim() : null, contractId);

  const updated = db.prepare(`${CONTRACT_SELECT} WHERE c.id = ?`).get(contractId);
  return res.json({
    message: 'Đã gia hạn hợp đồng thành công.',
    contract: formatContractRow(updated),
  });
});

// PATCH /api/contracts/:id/terminate — Thanh lý hợp đồng & tự động mở lại phòng Còn trống (T26, T25)
router.patch('/:id/terminate', requireAuth, requireRole('HOST', 'ADMIN'), (req, res) => {
  const contractId = Number(req.params.id);
  const note = String(req.body?.note || '').trim();

  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db.prepare('SELECT * FROM contracts WHERE id = ?').get(contractId);
    if (!existing) {
      db.exec('ROLLBACK');
      return res.status(404).json({ error: 'Không tìm thấy hợp đồng.' });
    }
    if (existing.host_id !== req.user.id && req.user.role !== 'ADMIN') {
      db.exec('ROLLBACK');
      return res.status(403).json({ error: 'Bạn không có quyền thanh lý hợp đồng này.' });
    }
    if (existing.status !== 'ACTIVE') {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'Hợp đồng này đã kết thúc trước đó.' });
    }

    db.prepare(`
      UPDATE contracts
      SET status = 'TERMINATED',
          terminated_at = datetime('now'),
          note = CASE WHEN ? != '' THEN ? ELSE note END
      WHERE id = ?
    `).run(note, note, contractId);

    // Mở lại trạng thái phòng Còn trống (giữ nguyên dữ liệu tin đăng & lịch sử hợp đồng cũ)
    db.prepare(`
      UPDATE rooms
      SET room_status = 'AVAILABLE', updated_at = datetime('now')
      WHERE id = ?
    `).run(existing.room_id);

    db.exec('COMMIT');

    const updated = db.prepare(`${CONTRACT_SELECT} WHERE c.id = ?`).get(contractId);
    return res.json({
      message: 'Đã thanh lý hợp đồng và mở lại trạng thái phòng Còn trống.',
      contract: formatContractRow(updated),
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

module.exports = router;
