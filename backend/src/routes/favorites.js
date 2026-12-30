const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { formatRoomRow } = require('./rooms');

const router = express.Router();

// GET /api/favorites (F06: Danh sách phòng đã lưu)
router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT
      r.*,
      u.full_name AS host_name,
      u.phone AS host_phone,
      u.host_verification_status
    FROM favorites f
    JOIN rooms r ON r.id = f.room_id
    JOIN users u ON u.id = r.host_id
    WHERE f.user_id = ?
      AND r.listing_status = 'APPROVED'
      AND u.is_locked = 0
    ORDER BY f.created_at DESC
  `).all(req.user.id);

  const favoriteIds = new Set(rows.map((r) => r.id));
  res.json({
    items: rows.map((row) => formatRoomRow(row, { favoriteIds, isAuthenticated: true })),
  });
});

// POST /api/favorites/:roomId (F06: Lưu yêu thích)
router.post('/:roomId', requireAuth, (req, res) => {
  const roomId = Number(req.params.roomId);
  if (!Number.isInteger(roomId) || roomId <= 0) {
    return res.status(400).json({ error: 'Mã phòng không hợp lệ.' });
  }

  const db = getDb();
  const room = db.prepare("SELECT id FROM rooms WHERE id = ? AND listing_status = 'APPROVED'").get(roomId);
  if (!room) {
    return res.status(404).json({ error: 'Không tìm thấy tin đăng hợp lệ.' });
  }

  db.prepare('INSERT OR IGNORE INTO favorites (user_id, room_id) VALUES (?, ?)').run(req.user.id, roomId);
  return res.status(201).json({ message: 'Đã lưu vào danh sách yêu thích.', roomId, isFavorite: true });
});

// DELETE /api/favorites/:roomId (F06: Bỏ lưu yêu thích)
router.delete('/:roomId', requireAuth, (req, res) => {
  const roomId = Number(req.params.roomId);
  if (!Number.isInteger(roomId) || roomId <= 0) {
    return res.status(400).json({ error: 'Mã phòng không hợp lệ.' });
  }

  const db = getDb();
  db.prepare('DELETE FROM favorites WHERE user_id = ? AND room_id = ?').run(req.user.id, roomId);
  return res.json({ message: 'Đã bỏ lưu khỏi danh sách yêu thích.', roomId, isFavorite: false });
});

module.exports = router;
