const express = require('express');
const { getDb } = require('../db');
const { optionalAuth } = require('../middleware/auth');
const { maskPhone } = require('../utils/auth');

const router = express.Router();

const ROOM_TYPES = [
  { code: 'PHONG_TRO', label: 'Phòng trọ' },
  { code: 'CHUNG_CU_MINI', label: 'Chung cư mini / Studio' },
  { code: 'NGUYEN_CAN', label: 'Nhà nguyên căn' },
  { code: 'O_GHEP', label: 'Ở ghép / KTX' },
];

const ROOM_TYPE_LABELS = Object.fromEntries(ROOM_TYPES.map((t) => [t.code, t.label]));

function formatRoomRow(row, { favoriteIds = new Set(), isAuthenticated = false } = {}) {
  const amenities = JSON.parse(row.amenities_json || '[]');
  const images = JSON.parse(row.images_json || '[]');
  return {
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
    internetPrice: row.internet_price,
    parkingPrice: row.parking_price,
    address: row.address,
    district: row.district,
    city: row.city,
    maxOccupants: row.max_occupants,
    listingStatus: row.listing_status,
    roomStatus: row.room_status,
    thumbnailUrl: row.thumbnail_url,
    images,
    amenities,
    viewsCount: row.views_count,
    averageRating: row.avg_rating ? Number(Number(row.avg_rating).toFixed(1)) : 0,
    reviewsCount: Number(row.reviews_count || 0),
    isFavorite: favoriteIds.has(row.id),
    createdAt: row.created_at,
    host: {
      id: row.host_id,
      fullName: row.host_name,
      isVerifiedHost: row.host_verification_status === 'VERIFIED',
      verificationStatus: row.host_verification_status,
      phone: isAuthenticated ? row.host_phone : maskPhone(row.host_phone),
      phoneMasked: !isAuthenticated,
    },
  };
}

// GET /api/rooms/meta — dữ liệu bộ lọc và thống kê cho trang Home
router.get('/meta', (_req, res) => {
  const db = getDb();
  const areas = db.prepare('SELECT id, name, city, slug FROM areas ORDER BY name ASC').all();
  const amenities = db.prepare('SELECT id, code, name FROM amenities ORDER BY id ASC').all();
  const stats = db.prepare(`
    SELECT
      COUNT(*) AS availableCount,
      MIN(r.price) AS minPrice,
      MAX(r.price) AS maxPrice,
      COUNT(DISTINCT CASE WHEN u.host_verification_status = 'VERIFIED' THEN u.id END) AS verifiedHostCount
    FROM rooms r
    JOIN users u ON u.id = r.host_id
    WHERE r.listing_status = 'APPROVED'
      AND r.room_status = 'AVAILABLE'
      AND u.is_locked = 0
  `).get();

  res.json({
    areas,
    amenities,
    roomTypes: ROOM_TYPES,
    stats: {
      availableCount: stats?.availableCount || 0,
      minPrice: stats?.minPrice || 0,
      maxPrice: stats?.maxPrice || 0,
      verifiedHostCount: stats?.verifiedHostCount || 0,
    },
  });
});

// GET /api/rooms — Tìm kiếm & lọc phòng công khai cho Trang Home (F04, BR-01, T16)
router.get('/', optionalAuth, (req, res) => {
  const {
    q = '',
    district = '',
    roomType = '',
    minPrice,
    maxPrice,
    minArea,
    maxArea,
    amenities = '',
    verifiedHostOnly = 'false',
    sort = 'newest',
    page = '1',
    limit = '9',
  } = req.query;

  const db = getDb();

  // Quy tắc bắt buộc (T16 / BR-01 / BR-07): Chỉ hiển thị tin APPROVED, phòng AVAILABLE, Host không bị khóa
  const conditions = [
    "r.listing_status = 'APPROVED'",
    "r.room_status = 'AVAILABLE'",
    'u.is_locked = 0',
  ];
  const params = [];

  if (q && String(q).trim()) {
    const keyword = `%${String(q).trim().toLowerCase()}%`;
    conditions.push('(LOWER(r.title) LIKE ? OR LOWER(r.address) LIKE ? OR LOWER(r.district) LIKE ? OR LOWER(r.description) LIKE ?)');
    params.push(keyword, keyword, keyword, keyword);
  }

  if (district && String(district).trim()) {
    conditions.push('r.district = ?');
    params.push(String(district).trim());
  }

  if (roomType && String(roomType).trim()) {
    conditions.push('r.room_type = ?');
    params.push(String(roomType).trim());
  }

  if (minPrice !== undefined && minPrice !== '' && Number.isFinite(Number(minPrice))) {
    conditions.push('r.price >= ?');
    params.push(Number(minPrice));
  }

  if (maxPrice !== undefined && maxPrice !== '' && Number.isFinite(Number(maxPrice))) {
    conditions.push('r.price <= ?');
    params.push(Number(maxPrice));
  }

  if (minArea !== undefined && minArea !== '' && Number.isFinite(Number(minArea))) {
    conditions.push('r.area_m2 >= ?');
    params.push(Number(minArea));
  }

  if (maxArea !== undefined && maxArea !== '' && Number.isFinite(Number(maxArea))) {
    conditions.push('r.area_m2 <= ?');
    params.push(Number(maxArea));
  }

  if (String(verifiedHostOnly) === 'true') {
    conditions.push("u.host_verification_status = 'VERIFIED'");
  }

  const requiredAmenities = String(amenities || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const code of requiredAmenities) {
    conditions.push('r.amenities_json LIKE ?');
    params.push(`%"${code}"%`);
  }

  const whereClause = conditions.join(' AND ');

  let orderBy = 'r.created_at DESC, r.id DESC';
  if (sort === 'price_asc') orderBy = 'r.price ASC, r.id DESC';
  else if (sort === 'price_desc') orderBy = 'r.price DESC, r.id DESC';
  else if (sort === 'area_desc') orderBy = 'r.area_m2 DESC, r.id DESC';

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const pageSize = Math.min(24, Math.max(1, parseInt(limit, 10) || 9));
  const offset = (pageNum - 1) * pageSize;

  const totalRow = db.prepare(`
    SELECT COUNT(*) AS total
    FROM rooms r
    JOIN users u ON u.id = r.host_id
    WHERE ${whereClause}
  `).get(...params);

  const rows = db.prepare(`
    SELECT
      r.*,
      u.full_name AS host_name,
      u.phone AS host_phone,
      u.host_verification_status,
      (SELECT AVG(rr.rating) FROM room_reviews rr WHERE rr.room_id = r.id AND rr.is_hidden = 0) AS avg_rating,
      (SELECT COUNT(*) FROM room_reviews rr WHERE rr.room_id = r.id AND rr.is_hidden = 0) AS reviews_count
    FROM rooms r
    JOIN users u ON u.id = r.host_id
    WHERE ${whereClause}
    ORDER BY ${orderBy}
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  const favoriteIds = new Set();
  if (req.user) {
    const favRows = db.prepare('SELECT room_id FROM favorites WHERE user_id = ?').all(req.user.id);
    for (const f of favRows) favoriteIds.add(f.room_id);
  }

  const total = totalRow?.total || 0;
  res.json({
    items: rows.map((row) => formatRoomRow(row, { favoriteIds, isAuthenticated: Boolean(req.user) })),
    pagination: {
      page: pageNum,
      limit: pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
});

// GET /api/rooms/:id — Chi tiết tin đăng công khai (F04, T13)
router.get('/:id', optionalAuth, (req, res) => {
  const roomId = Number(req.params.id);
  if (!Number.isInteger(roomId) || roomId <= 0) {
    return res.status(400).json({ error: 'Mã phòng không hợp lệ.' });
  }

  const db = getDb();
  const row = db.prepare(`
    SELECT
      r.*,
      u.full_name AS host_name,
      u.phone AS host_phone,
      u.host_verification_status,
      u.is_locked AS host_is_locked,
      (SELECT AVG(rr.rating) FROM room_reviews rr WHERE rr.room_id = r.id AND rr.is_hidden = 0) AS avg_rating,
      (SELECT COUNT(*) FROM room_reviews rr WHERE rr.room_id = r.id AND rr.is_hidden = 0) AS reviews_count
    FROM rooms r
    JOIN users u ON u.id = r.host_id
    WHERE r.id = ?
  `).get(roomId);

  if (!row || row.host_is_locked) {
    return res.status(404).json({ error: 'Không tìm thấy phòng trọ.' });
  }

  const isOwnerOrAdmin = req.user && (req.user.role === 'ADMIN' || req.user.id === row.host_id);
  if (!isOwnerOrAdmin && (row.listing_status !== 'APPROVED' || row.room_status !== 'AVAILABLE')) {
    return res.status(404).json({ error: 'Tin đăng hiện không khả dụng.' });
  }

  db.prepare('UPDATE rooms SET views_count = views_count + 1 WHERE id = ?').run(roomId);
  row.views_count += 1;

  const favoriteIds = new Set();
  if (req.user) {
    const fav = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND room_id = ?').get(req.user.id, roomId);
    if (fav) favoriteIds.add(roomId);
  }

  return res.json({
    room: formatRoomRow(row, { favoriteIds, isAuthenticated: Boolean(req.user) }),
  });
});

module.exports = router;
module.exports.formatRoomRow = formatRoomRow;
