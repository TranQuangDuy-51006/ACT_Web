const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const VALID_ROOM_TYPES = new Set(['PHONG_TRO', 'CHUNG_CU_MINI', 'NGUYEN_CAN', 'O_GHEP']);
const VALID_WATER_UNITS = new Set(['tháng', 'm3', 'người']);

const ROOM_TYPE_LABELS = {
  PHONG_TRO: 'Phòng trọ',
  CHUNG_CU_MINI: 'Chung cư mini / Studio',
  NGUYEN_CAN: 'Nhà nguyên căn',
  O_GHEP: 'Ở ghép / KTX',
};

function formatHostRoom(row) {
  return {
    id: row.id,
    hostId: row.host_id,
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
    internetPrice: row.internet_price,
    parkingPrice: row.parking_price,
    address: row.address,
    district: row.district,
    city: row.city,
    maxOccupants: row.max_occupants,
    listingStatus: row.listing_status,
    rejectionReason: row.rejection_reason || null,
    roomStatus: row.room_status,
    thumbnailUrl: row.thumbnail_url,
    images: JSON.parse(row.images_json || '[]'),
    amenities: JSON.parse(row.amenities_json || '[]'),
    viewsCount: row.views_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validateRoomPayload(body) {
  const {
    title,
    description,
    roomType,
    price,
    deposit = 0,
    areaM2,
    electricityPrice = 3500,
    waterPrice = 100000,
    waterUnit = 'người',
    internetPrice = 100000,
    parkingPrice = 0,
    address,
    district,
    maxOccupants = 2,
    amenities = [],
    images = [],
  } = body || {};

  if (!title || String(title).trim().length < 8) {
    return { error: 'Tiêu đề tin đăng phải có ít nhất 8 ký tự.' };
  }
  if (!description || String(description).trim().length < 15) {
    return { error: 'Mô tả phòng trọ phải có ít nhất 15 ký tự.' };
  }
  if (!VALID_ROOM_TYPES.has(roomType)) {
    return { error: 'Loại hình phòng không hợp lệ.' };
  }
  const numPrice = Number(price);
  const numDeposit = Number(deposit);
  const numArea = Number(areaM2);
  if (!Number.isFinite(numPrice) || numPrice <= 0) {
    return { error: 'Giá thuê phải lớn hơn 0.' };
  }
  if (!Number.isFinite(numDeposit) || numDeposit < 0) {
    return { error: 'Tiền cọc không được âm.' };
  }
  if (!Number.isFinite(numArea) || numArea <= 0) {
    return { error: 'Diện tích phòng phải lớn hơn 0 m².' };
  }
  if (!VALID_WATER_UNITS.has(waterUnit)) {
    return { error: 'Đơn vị tính nước không hợp lệ.' };
  }
  if (!address || String(address).trim().length < 5) {
    return { error: 'Vui lòng nhập địa chỉ chi tiết.' };
  }
  if (!district || String(district).trim().length < 2) {
    return { error: 'Vui lòng chọn quận / khu vực.' };
  }

  const cleanImages = Array.isArray(images)
    ? images.map((u) => String(u).trim()).filter(Boolean)
    : [];
  const finalImages = cleanImages.length > 0 ? cleanImages : ['/images/rooms/room-1.svg'];

  const cleanAmenities = Array.isArray(amenities)
    ? amenities.map((a) => String(a).trim()).filter(Boolean)
    : [];

  return {
    data: {
      title: String(title).trim(),
      description: String(description).trim(),
      roomType,
      price: Math.round(numPrice),
      deposit: Math.round(numDeposit),
      areaM2: Number(numArea),
      electricityPrice: Math.max(0, Math.round(Number(electricityPrice) || 0)),
      waterPrice: Math.max(0, Math.round(Number(waterPrice) || 0)),
      waterUnit,
      internetPrice: Math.max(0, Math.round(Number(internetPrice) || 0)),
      parkingPrice: Math.max(0, Math.round(Number(parkingPrice) || 0)),
      address: String(address).trim(),
      district: String(district).trim(),
      maxOccupants: Math.max(1, parseInt(maxOccupants, 10) || 2),
      thumbnailUrl: finalImages[0],
      images: finalImages,
      amenities: cleanAmenities,
    },
  };
}

router.use(requireAuth, requireRole('HOST', 'ADMIN'));

// GET /api/host/overview (F03, F08, F09 summary)
router.get('/overview', (req, res) => {
  const db = getDb();
  const counts = db.prepare(`
    SELECT
      COUNT(*) AS totalListings,
      SUM(CASE WHEN listing_status = 'APPROVED' THEN 1 ELSE 0 END) AS approvedCount,
      SUM(CASE WHEN listing_status = 'PENDING' THEN 1 ELSE 0 END) AS pendingCount,
      SUM(CASE WHEN listing_status = 'DRAFT' THEN 1 ELSE 0 END) AS draftCount,
      SUM(CASE WHEN listing_status = 'REJECTED' THEN 1 ELSE 0 END) AS rejectedCount,
      SUM(CASE WHEN listing_status = 'HIDDEN' THEN 1 ELSE 0 END) AS hiddenCount,
      SUM(CASE WHEN room_status = 'AVAILABLE' THEN 1 ELSE 0 END) AS availableCount,
      SUM(CASE WHEN room_status = 'RENTED' THEN 1 ELSE 0 END) AS rentedCount
    FROM rooms
    WHERE host_id = ?
  `).get(req.user.id);

  const reqCounts = db.prepare(`
    SELECT COUNT(*) AS pendingRequestsCount
    FROM rental_requests rr
    JOIN rooms r ON r.id = rr.room_id
    WHERE r.host_id = ? AND rr.status IN ('PENDING', 'RESCHEDULED')
  `).get(req.user.id);

  const contractCounts = db.prepare(`
    SELECT COUNT(*) AS activeContractsCount
    FROM contracts
    WHERE host_id = ? AND status = 'ACTIVE'
  `).get(req.user.id);

  res.json({
    role: req.user.role,
    hostVerificationStatus: req.user.host_verification_status,
    hostVerificationNote: req.user.host_verification_note || null,
    stats: {
      totalListings: counts?.totalListings || 0,
      approvedCount: counts?.approvedCount || 0,
      pendingCount: counts?.pendingCount || 0,
      draftCount: counts?.draftCount || 0,
      rejectedCount: counts?.rejectedCount || 0,
      hiddenCount: counts?.hiddenCount || 0,
      availableCount: counts?.availableCount || 0,
      rentedCount: counts?.rentedCount || 0,
      pendingRequestsCount: reqCounts?.pendingRequestsCount || 0,
      activeContractsCount: contractCounts?.activeContractsCount || 0,
    },
  });
});

// GET /api/host/rooms — Danh sách phòng của Host theo trạng thái (T11)
router.get('/rooms', (req, res) => {
  const { status = 'ALL' } = req.query;
  const db = getDb();

  const conditions = ['host_id = ?'];
  const params = [req.user.id];

  if (status && status !== 'ALL') {
    if (status === 'AVAILABLE' || status === 'RENTED') {
      conditions.push('room_status = ?');
      params.push(status);
    } else {
      conditions.push('listing_status = ?');
      params.push(status);
    }
  }

  const rows = db.prepare(`
    SELECT * FROM rooms
    WHERE ${conditions.join(' AND ')}
    ORDER BY updated_at DESC, id DESC
  `).all(...params);

  res.json({ items: rows.map(formatHostRoom) });
});

// POST /api/host/rooms — Tạo tin đăng mới (Nháp hoặc Chờ duyệt) (T08, T10, T12)
router.post('/rooms', (req, res) => {
  const parsed = validateRoomPayload(req.body);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const d = parsed.data;
  const submitAction = String(req.body?.submitAction || 'SUBMIT').toUpperCase();
  const listingStatus = submitAction === 'DRAFT' ? 'DRAFT' : 'PENDING';

  const db = getDb();
  const result = db.prepare(`
    INSERT INTO rooms (
      host_id, title, description, room_type, price, deposit, area_m2,
      electricity_price, water_price, water_unit, internet_price, parking_price,
      address, district, max_occupants, listing_status, room_status,
      thumbnail_url, images_json, amenities_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AVAILABLE', ?, ?, ?)
  `).run(
    req.user.id,
    d.title,
    d.description,
    d.roomType,
    d.price,
    d.deposit,
    d.areaM2,
    d.electricityPrice,
    d.waterPrice,
    d.waterUnit,
    d.internetPrice,
    d.parkingPrice,
    d.address,
    d.district,
    d.maxOccupants,
    listingStatus,
    d.thumbnailUrl,
    JSON.stringify(d.images),
    JSON.stringify(d.amenities)
  );

  const created = db.prepare('SELECT * FROM rooms WHERE id = ?').get(Number(result.lastInsertRowid));
  return res.status(201).json({
    message:
      listingStatus === 'DRAFT'
        ? 'Đã lưu bản nháp tin đăng.'
        : 'Đã gửi tin đăng thành công. Tin đang ở trạng thái Chờ duyệt.',
    room: formatHostRoom(created),
  });
});

// PATCH /api/host/rooms/:id — Sửa tin đăng (T08, T12: sửa lớn từ APPROVED quay lại PENDING)
router.patch('/rooms/:id', (req, res) => {
  const roomId = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  if (!existing) {
    return res.status(404).json({ error: 'Không tìm thấy tin đăng.' });
  }
  if (existing.host_id !== req.user.id && req.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Bạn không có quyền chỉnh sửa tin đăng của chủ trọ khác.' });
  }

  const parsed = validateRoomPayload(req.body);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }
  const d = parsed.data;
  const submitAction = String(req.body?.submitAction || '').toUpperCase();

  // Phát hiện sửa lớn đối với tin Đã duyệt (T12)
  const isMajorEdit =
    existing.title !== d.title ||
    existing.description !== d.description ||
    existing.room_type !== d.roomType ||
    existing.price !== d.price ||
    existing.deposit !== d.deposit ||
    existing.area_m2 !== d.areaM2 ||
    existing.address !== d.address ||
    existing.district !== d.district ||
    existing.images_json !== JSON.stringify(d.images);

  let nextStatus = existing.listing_status;
  let nextReason = existing.rejection_reason;

  if (submitAction === 'DRAFT') {
    nextStatus = 'DRAFT';
  } else if (submitAction === 'SUBMIT') {
    nextStatus = 'PENDING';
    nextReason = null;
  } else if (existing.listing_status === 'APPROVED' && isMajorEdit) {
    nextStatus = 'PENDING';
    nextReason = null;
  } else if (existing.listing_status === 'REJECTED') {
    nextStatus = 'PENDING';
    nextReason = null;
  }

  db.prepare(`
    UPDATE rooms
    SET title = ?, description = ?, room_type = ?, price = ?, deposit = ?, area_m2 = ?,
        electricity_price = ?, water_price = ?, water_unit = ?, internet_price = ?, parking_price = ?,
        address = ?, district = ?, max_occupants = ?,
        listing_status = ?, rejection_reason = ?,
        thumbnail_url = ?, images_json = ?, amenities_json = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    d.title,
    d.description,
    d.roomType,
    d.price,
    d.deposit,
    d.areaM2,
    d.electricityPrice,
    d.waterPrice,
    d.waterUnit,
    d.internetPrice,
    d.parkingPrice,
    d.address,
    d.district,
    d.maxOccupants,
    nextStatus,
    nextReason,
    d.thumbnailUrl,
    JSON.stringify(d.images),
    JSON.stringify(d.amenities),
    roomId
  );

  const updated = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  return res.json({
    message:
      existing.listing_status === 'APPROVED' && nextStatus === 'PENDING'
        ? 'Đã cập nhật tin đăng. Do có thay đổi nội dung chính, tin được chuyển về Chờ duyệt lại.'
        : 'Đã cập nhật tin đăng thành công.',
    room: formatHostRoom(updated),
  });
});

// PATCH /api/host/rooms/:id/visibility — Ẩn hoặc gửi mở lại tin (T08, T12)
router.patch('/rooms/:id/visibility', (req, res) => {
  const roomId = Number(req.params.id);
  const action = String(req.body?.action || '').toUpperCase();
  if (!['HIDE', 'UNHIDE', 'SUBMIT'].includes(action)) {
    return res.status(400).json({ error: 'Hành động không hợp lệ (HIDE | UNHIDE | SUBMIT).' });
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  if (!existing) {
    return res.status(404).json({ error: 'Không tìm thấy tin đăng.' });
  }
  if (existing.host_id !== req.user.id && req.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Bạn không có quyền thao tác trên tin đăng này.' });
  }

  let nextStatus = existing.listing_status;
  if (action === 'HIDE') {
    nextStatus = 'HIDDEN';
  } else if (action === 'UNHIDE' || action === 'SUBMIT') {
    nextStatus = 'PENDING';
  }

  db.prepare(`
    UPDATE rooms
    SET listing_status = ?, rejection_reason = NULL, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextStatus, roomId);

  const updated = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  return res.json({
    message:
      nextStatus === 'HIDDEN'
        ? 'Đã ẩn tin đăng khỏi danh sách công khai.'
        : 'Đã gửi tin đăng vào hàng đợi Chờ duyệt.',
    room: formatHostRoom(updated),
  });
});

// POST /api/host/request-verification — Host gửi yêu cầu xác minh lại nếu bị từ chối
router.post('/request-verification', (req, res) => {
  if (req.user.host_verification_status === 'VERIFIED') {
    return res.status(400).json({ error: 'Tài khoản Chủ trọ của bạn đã được xác minh.' });
  }

  const db = getDb();
  db.prepare(`
    UPDATE users
    SET host_verification_status = 'PENDING', host_verification_note = NULL, updated_at = datetime('now')
    WHERE id = ?
  `).run(req.user.id);

  return res.json({
    message: 'Đã gửi yêu cầu xác minh Chủ trọ tới Admin.',
    hostVerificationStatus: 'PENDING',
  });
});

module.exports = router;
