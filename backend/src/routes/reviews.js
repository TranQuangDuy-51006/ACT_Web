const express = require('express');
const { getDb } = require('../db');
const { optionalAuth, requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const EDIT_WINDOW_DAYS = 7;

function formatReviewRow(row, currentUserId = null) {
  const createdAtMs = new Date(`${row.created_at.replace(' ', 'T')}Z`).getTime();
  const canEdit =
    Boolean(currentUserId) &&
    row.user_id === currentUserId &&
    Date.now() - createdAtMs <= EDIT_WINDOW_DAYS * 24 * 60 * 60 * 1000;

  return {
    id: row.id,
    roomId: row.room_id,
    userId: row.user_id,
    contractId: row.contract_id,
    rating: row.rating,
    comment: row.comment || '',
    isHidden: Boolean(row.is_hidden),
    canEdit,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    author: {
      id: row.user_id,
      fullName: row.author_name,
    },
  };
}

function getReviewEligibility(db, roomId, user) {
  if (!user) {
    return {
      canReview: false,
      reason: 'Vui lòng đăng nhập tài khoản Người thuê để đánh giá phòng.',
      eligibleContractId: null,
      existingReview: null,
    };
  }

  // Kiểm tra các hợp đồng của user tại phòng này (BR-02 / FR-U14 / FR-S04)
  const contracts = db
    .prepare('SELECT id, status FROM contracts WHERE room_id = ? AND tenant_id = ? ORDER BY id DESC')
    .all(roomId, user.id);

  if (contracts.length === 0) {
    return {
      canReview: false,
      reason: 'Chỉ người thuê đã có hợp đồng xác nhận tại phòng này mới có thể đánh giá.',
      eligibleContractId: null,
      existingReview: null,
    };
  }

  // Tìm hợp đồng chưa có đánh giá
  const existingReviews = db
    .prepare(`
      SELECT rr.*, u.full_name AS author_name
      FROM room_reviews rr
      JOIN users u ON u.id = rr.user_id
      WHERE rr.room_id = ? AND rr.user_id = ?
      ORDER BY rr.id DESC
    `)
    .all(roomId, user.id);

  const reviewedContractIds = new Set(existingReviews.map((r) => r.contract_id));
  const unreviewedContract = contracts.find((c) => !reviewedContractIds.has(c.id));

  if (unreviewedContract) {
    return {
      canReview: true,
      reason: null,
      eligibleContractId: unreviewedContract.id,
      existingReview: existingReviews[0] ? formatReviewRow(existingReviews[0], user.id) : null,
    };
  }

  const latestReview = existingReviews[0] ? formatReviewRow(existingReviews[0], user.id) : null;
  return {
    canReview: false,
    reason: latestReview?.canEdit
      ? 'Bạn đã đánh giá phòng này. Bạn có thể chỉnh sửa đánh giá trong vòng 7 ngày.'
      : 'Bạn đã đánh giá cho hợp đồng thuê phòng này.',
    eligibleContractId: null,
    existingReview: latestReview,
  };
}

// GET /api/reviews/room/:roomId — Danh sách đánh giá & điểm trung bình 1–5 sao
router.get('/room/:roomId', optionalAuth, (req, res) => {
  const roomId = Number(req.params.roomId);
  if (!Number.isInteger(roomId) || roomId <= 0) {
    return res.status(400).json({ error: 'Mã phòng không hợp lệ.' });
  }

  const db = getDb();
  const isAdmin = req.user?.role === 'ADMIN';
  const rows = db
    .prepare(`
      SELECT rr.*, u.full_name AS author_name
      FROM room_reviews rr
      JOIN users u ON u.id = rr.user_id
      WHERE rr.room_id = ? ${isAdmin ? '' : 'AND rr.is_hidden = 0'}
      ORDER BY rr.created_at DESC, rr.id DESC
    `)
    .all(roomId);

  const visibleRows = rows.filter((r) => !r.is_hidden);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  for (const r of visibleRows) {
    distribution[r.rating] = (distribution[r.rating] || 0) + 1;
    sum += r.rating;
  }
  const totalReviews = visibleRows.length;
  const averageRating = totalReviews > 0 ? Number((sum / totalReviews).toFixed(1)) : 0;

  const eligibility = getReviewEligibility(db, roomId, req.user);

  return res.json({
    items: rows.map((r) => formatReviewRow(r, req.user?.id || null)),
    summary: {
      averageRating,
      totalReviews,
      distribution,
    },
    eligibility,
  });
});

// POST /api/reviews/room/:roomId — Gửi đánh giá 1–5 sao (FR-U14, BR-02)
router.post('/room/:roomId', requireAuth, (req, res) => {
  const roomId = Number(req.params.roomId);
  if (!Number.isInteger(roomId) || roomId <= 0) {
    return res.status(400).json({ error: 'Mã phòng không hợp lệ.' });
  }

  const rating = Number(req.body?.rating);
  const comment = String(req.body?.comment || '').trim();

  const fieldErrors = {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    fieldErrors.rating = 'Vui lòng chọn số sao từ 1 đến 5.';
  }
  if (comment.length < 5) {
    fieldErrors.comment = 'Vui lòng nhập nhận xét tối thiểu 5 ký tự.';
  } else if (comment.length > 1000) {
    fieldErrors.comment = 'Nhận xét tối đa 1000 ký tự.';
  }
  if (Object.keys(fieldErrors).length > 0) {
    return res.status(400).json({ error: 'Thông tin đánh giá chưa hợp lệ.', fieldErrors });
  }

  const db = getDb();
  const eligibility = getReviewEligibility(db, roomId, req.user);
  if (!eligibility.canReview || !eligibility.eligibleContractId) {
    return res.status(403).json({
      error: eligibility.reason || 'Bạn chưa đủ điều kiện đánh giá phòng này.',
      code: 'REVIEW_NOT_ELIGIBLE',
    });
  }

  const insertRes = db.prepare(`
    INSERT INTO room_reviews (room_id, user_id, contract_id, rating, comment)
    VALUES (?, ?, ?, ?, ?)
  `).run(roomId, req.user.id, eligibility.eligibleContractId, rating, comment);

  const created = db
    .prepare(`
      SELECT rr.*, u.full_name AS author_name
      FROM room_reviews rr
      JOIN users u ON u.id = rr.user_id
      WHERE rr.id = ?
    `)
    .get(Number(insertRes.lastInsertRowid));

  return res.status(201).json({
    message: 'Cảm ơn bạn đã gửi đánh giá phòng trọ!',
    review: formatReviewRow(created, req.user.id),
  });
});

// PATCH /api/reviews/:reviewId — Sửa đánh giá trong vòng 7 ngày (FR-U14)
router.patch('/:reviewId', requireAuth, (req, res) => {
  const reviewId = Number(req.params.reviewId);
  const rating = Number(req.body?.rating);
  const comment = String(req.body?.comment || '').trim();

  const fieldErrors = {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    fieldErrors.rating = 'Vui lòng chọn số sao từ 1 đến 5.';
  }
  if (comment.length < 5) {
    fieldErrors.comment = 'Vui lòng nhập nhận xét tối thiểu 5 ký tự.';
  }
  if (Object.keys(fieldErrors).length > 0) {
    return res.status(400).json({ error: 'Thông tin đánh giá chưa hợp lệ.', fieldErrors });
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM room_reviews WHERE id = ?').get(reviewId);
  if (!existing) return res.status(404).json({ error: 'Không tìm thấy đánh giá.' });
  if (existing.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Bạn chỉ có thể chỉnh sửa đánh giá của chính mình.' });
  }

  const createdAtMs = new Date(`${existing.created_at.replace(' ', 'T')}Z`).getTime();
  if (Date.now() - createdAtMs > EDIT_WINDOW_DAYS * 24 * 60 * 60 * 1000) {
    return res.status(403).json({ error: 'Đã quá thời hạn 7 ngày kể từ khi đăng đánh giá.' });
  }

  db.prepare(`
    UPDATE room_reviews SET rating = ?, comment = ?, updated_at = datetime('now') WHERE id = ?
  `).run(rating, comment, reviewId);

  const updated = db
    .prepare(`
      SELECT rr.*, u.full_name AS author_name
      FROM room_reviews rr
      JOIN users u ON u.id = rr.user_id
      WHERE rr.id = ?
    `)
    .get(reviewId);

  return res.json({
    message: 'Đã cập nhật đánh giá thành công.',
    review: formatReviewRow(updated, req.user.id),
  });
});

// PATCH /api/reviews/:reviewId/moderate — Admin ẩn/hiện đánh giá vi phạm (FR-A05)
router.patch('/:reviewId/moderate', requireAuth, requireRole('ADMIN'), (req, res) => {
  const reviewId = Number(req.params.reviewId);
  const hide = Boolean(req.body?.hide);
  const db = getDb();
  const existing = db.prepare('SELECT id FROM room_reviews WHERE id = ?').get(reviewId);
  if (!existing) return res.status(404).json({ error: 'Không tìm thấy đánh giá.' });

  db.prepare(`UPDATE room_reviews SET is_hidden = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hide ? 1 : 0,
    reviewId
  );

  return res.json({
    message: hide ? 'Đã ẩn đánh giá vi phạm.' : 'Đã hiển thị lại đánh giá.',
    isHidden: hide,
  });
});

module.exports = router;
