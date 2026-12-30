const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const VALID_TYPES = new Set(['VIEWING', 'RENTAL']);

function formatRequestRow(row) {
  return {
    id: row.id,
    roomId: row.room_id,
    userId: row.user_id,
    requestType: row.request_type,
    proposedDatetime: row.proposed_datetime || null,
    moveInDate: row.move_in_date || null,
    note: row.note || null,
    status: row.status,
    hostNote: row.host_note || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    room: {
      id: row.room_id,
      title: row.room_title,
      price: row.room_price,
      deposit: row.room_deposit,
      district: row.room_district,
      address: row.room_address,
      thumbnailUrl: row.room_thumbnail,
      roomStatus: row.room_status,
      listingStatus: row.listing_status,
    },
    tenant: {
      id: row.user_id,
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

const BASE_SELECT = `
  SELECT
    rr.*,
    r.title AS room_title,
    r.price AS room_price,
    r.deposit AS room_deposit,
    r.district AS room_district,
    r.address AS room_address,
    r.thumbnail_url AS room_thumbnail,
    r.room_status,
    r.listing_status,
    r.host_id,
    tu.full_name AS tenant_name,
    tu.phone AS tenant_phone,
    tu.email AS tenant_email,
    hu.full_name AS host_name,
    hu.phone AS host_phone
  FROM rental_requests rr
  JOIN rooms r ON r.id = rr.room_id
  JOIN users tu ON tu.id = rr.user_id
  JOIN users hu ON hu.id = r.host_id
`;

// POST /api/requests — User đặt lịch xem phòng / xin thuê (T21, T22)
router.post('/', requireAuth, (req, res) => {
  const {
    roomId,
    requestType = 'VIEWING',
    proposedDatetime = '',
    moveInDate = '',
    note = '',
  } = req.body || {};

  const numRoomId = Number(roomId);
  if (!Number.isInteger(numRoomId) || numRoomId <= 0) {
    return res.status(400).json({ error: 'Mã phòng không hợp lệ.' });
  }
  const type = String(requestType).toUpperCase();
  if (!VALID_TYPES.has(type)) {
    return res.status(400).json({ error: 'Loại yêu cầu phải là VIEWING (Xem phòng) hoặc RENTAL (Xin thuê).' });
  }
  if (type === 'VIEWING' && !String(proposedDatetime).trim()) {
    return res.status(400).json({ error: 'Vui lòng chọn ngày giờ dự kiến xem phòng.' });
  }
  if (type === 'RENTAL' && !String(moveInDate).trim()) {
    return res.status(400).json({ error: 'Vui lòng chọn ngày dự kiến dọn vào.' });
  }

  const db = getDb();
  const room = db.prepare(`
    SELECT r.*, u.is_locked AS host_locked
    FROM rooms r
    JOIN users u ON u.id = r.host_id
    WHERE r.id = ?
  `).get(numRoomId);

  if (!room || room.host_locked || room.listing_status !== 'APPROVED') {
    return res.status(404).json({ error: 'Tin đăng phòng trọ không tồn tại hoặc chưa được duyệt.' });
  }
  if (room.room_status !== 'AVAILABLE') {
    return res.status(400).json({ error: 'Phòng này đã được thuê, không thể gửi yêu cầu.' });
  }
  if (room.host_id === req.user.id) {
    return res.status(400).json({ error: 'Bạn không thể tự gửi yêu cầu xem/thuê cho phòng của chính mình.' });
  }

  // Chặn gửi trùng yêu cầu đang mở cho cùng 1 phòng (T21)
  const duplicate = db.prepare(`
    SELECT id FROM rental_requests
    WHERE room_id = ? AND user_id = ? AND status IN ('PENDING', 'RESCHEDULED')
  `).get(numRoomId, req.user.id);

  if (duplicate) {
    return res.status(409).json({
      error: 'Bạn đã có một yêu cầu đang chờ xử lý cho phòng này. Vui lòng theo dõi hoặc hủy yêu cầu cũ trước.',
      code: 'DUPLICATE_REQUEST',
    });
  }

  const resInsert = db.prepare(`
    INSERT INTO rental_requests (room_id, user_id, request_type, proposed_datetime, move_in_date, note, status)
    VALUES (?, ?, ?, ?, ?, ?, 'PENDING')
  `).run(
    numRoomId,
    req.user.id,
    type,
    String(proposedDatetime || '').trim() || null,
    String(moveInDate || '').trim() || null,
    String(note || '').trim() || null
  );

  const created = db.prepare(`${BASE_SELECT} WHERE rr.id = ?`).get(Number(resInsert.lastInsertRowid));
  return res.status(201).json({
    message: type === 'VIEWING' ? 'Đã gửi lịch hẹn xem phòng tới Chủ trọ.' : 'Đã gửi yêu cầu xin thuê tới Chủ trọ.',
    request: formatRequestRow(created),
  });
});

// GET /api/requests/my — User theo dõi trạng thái yêu cầu đã gửi (T22)
router.get('/my', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    ${BASE_SELECT}
    WHERE rr.user_id = ?
    ORDER BY rr.updated_at DESC, rr.id DESC
  `).all(req.user.id);

  res.json({ items: rows.map(formatRequestRow) });
});

// PATCH /api/requests/:id/cancel — User hủy yêu cầu đang chờ
router.patch('/:id/cancel', requireAuth, (req, res) => {
  const reqId = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM rental_requests WHERE id = ?').get(reqId);
  if (!existing) {
    return res.status(404).json({ error: 'Không tìm thấy yêu cầu.' });
  }
  if (existing.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Bạn không có quyền hủy yêu cầu này.' });
  }
  if (!['PENDING', 'RESCHEDULED', 'APPROVED'].includes(existing.status)) {
    return res.status(400).json({ error: 'Không thể hủy yêu cầu ở trạng thái hiện tại.' });
  }

  db.prepare(`
    UPDATE rental_requests
    SET status = 'CANCELLED', updated_at = datetime('now')
    WHERE id = ?
  `).run(reqId);

  return res.json({ message: 'Đã hủy yêu cầu.', status: 'CANCELLED' });
});

// GET /api/requests/host — Host xem các yêu cầu gửi tới phòng của mình (T23)
router.get('/host', requireAuth, requireRole('HOST', 'ADMIN'), (req, res) => {
  const { status = 'ALL' } = req.query;
  const db = getDb();

  const conditions = ['r.host_id = ?'];
  const params = [req.user.id];

  if (status && status !== 'ALL') {
    conditions.push('rr.status = ?');
    params.push(status);
  }

  const rows = db.prepare(`
    ${BASE_SELECT}
    WHERE ${conditions.join(' AND ')}
    ORDER BY
      CASE WHEN rr.status IN ('PENDING', 'RESCHEDULED') THEN 0 ELSE 1 END,
      rr.updated_at DESC,
      rr.id DESC
  `).all(...params);

  res.json({ items: rows.map(formatRequestRow) });
});

// PATCH /api/requests/:id/respond — Host duyệt / từ chối / đề xuất giờ khác (T23)
router.patch('/:id/respond', requireAuth, requireRole('HOST', 'ADMIN'), (req, res) => {
  const reqId = Number(req.params.id);
  const action = String(req.body?.action || '').toUpperCase();
  const hostNote = String(req.body?.hostNote || '').trim();
  const proposedDatetime = String(req.body?.proposedDatetime || '').trim();

  if (!['APPROVE', 'REJECT', 'RESCHEDULE'].includes(action)) {
    return res.status(400).json({ error: 'Hành động phải là APPROVE, REJECT hoặc RESCHEDULE.' });
  }
  if (action === 'REJECT' && hostNote.length < 3) {
    return res.status(400).json({ error: 'Vui lòng nhập lý do từ chối.' });
  }
  if (action === 'RESCHEDULE' && !proposedDatetime) {
    return res.status(400).json({ error: 'Vui lòng chọn thời gian đề xuất mới.' });
  }

  const db = getDb();
  const existing = db.prepare(`
    SELECT rr.*, r.host_id
    FROM rental_requests rr
    JOIN rooms r ON r.id = rr.room_id
    WHERE rr.id = ?
  `).get(reqId);

  if (!existing) {
    return res.status(404).json({ error: 'Không tìm thấy yêu cầu.' });
  }
  if (existing.host_id !== req.user.id && req.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Bạn không có quyền xử lý yêu cầu của phòng khác.' });
  }
  if (['CANCELLED', 'REJECTED'].includes(existing.status)) {
    return res.status(400).json({ error: 'Yêu cầu này đã kết thúc, không thể cập nhật thêm.' });
  }

  let nextStatus = existing.status;
  let nextProposed = existing.proposed_datetime;

  if (action === 'APPROVE') {
    nextStatus = 'APPROVED';
  } else if (action === 'REJECT') {
    nextStatus = 'REJECTED';
  } else if (action === 'RESCHEDULE') {
    nextStatus = 'RESCHEDULED';
    nextProposed = proposedDatetime;
  }

  db.prepare(`
    UPDATE rental_requests
    SET status = ?, host_note = ?, proposed_datetime = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextStatus, hostNote || existing.host_note, nextProposed, reqId);

  const updated = db.prepare(`${BASE_SELECT} WHERE rr.id = ?`).get(reqId);
  return res.json({
    message:
      action === 'APPROVE'
        ? 'Đã duyệt yêu cầu.'
        : action === 'REJECT'
          ? 'Đã từ chối yêu cầu.'
          : 'Đã gửi đề xuất thời gian mới tới người thuê.',
    request: formatRequestRow(updated),
  });
});

module.exports = router;
