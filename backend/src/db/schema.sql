-- Schema CSDL cho Hệ thống tìm kiếm, thuê và quản lý phòng trọ (MVP)
-- Tương thích SQLite (node:sqlite), hỗ trợ đầy đủ F01-F09 theo SRS & file quản lý dự án.

PRAGMA foreign_keys = ON;

-- 1. Người dùng & phân quyền (F01, F02, F05, F07) - Hỗ trợ xác thực OTP theo SĐT
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('USER', 'HOST', 'ADMIN')) DEFAULT 'USER',
  avatar_url TEXT,
  is_verified_phone INTEGER NOT NULL DEFAULT 0,
  phone_verification_code TEXT,
  phone_verification_expires_at TEXT,
  is_verified_email INTEGER NOT NULL DEFAULT 0,
  email_verification_code TEXT,
  email_verification_expires_at TEXT,
  email_otp_attempts INTEGER NOT NULL DEFAULT 0,
  reset_password_code TEXT,
  reset_password_expires_at TEXT,
  host_verification_status TEXT NOT NULL CHECK (host_verification_status IN ('NONE', 'PENDING', 'VERIFIED', 'REJECTED')) DEFAULT 'NONE',
  host_verification_note TEXT,
  is_locked INTEGER NOT NULL DEFAULT 0,
  locked_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Danh mục khu vực (F04, F21)
CREATE TABLE IF NOT EXISTS areas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE
);

-- 3. Danh mục tiện nghi (F04, F21)
CREATE TABLE IF NOT EXISTS amenities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

-- 4. Tin đăng & Phòng trọ (F03, F04, F05)
CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  room_type TEXT NOT NULL CHECK (room_type IN ('PHONG_TRO', 'CHUNG_CU_MINI', 'NGUYEN_CAN', 'O_GHEP')),
  price INTEGER NOT NULL CHECK (price >= 0),
  deposit INTEGER NOT NULL DEFAULT 0 CHECK (deposit >= 0),
  area_m2 REAL NOT NULL CHECK (area_m2 > 0),
  electricity_price INTEGER NOT NULL DEFAULT 3500,
  water_price INTEGER NOT NULL DEFAULT 100000,
  water_unit TEXT NOT NULL DEFAULT 'tháng' CHECK (water_unit IN ('tháng', 'm3', 'người')),
  internet_price INTEGER NOT NULL DEFAULT 100000,
  parking_price INTEGER NOT NULL DEFAULT 0,
  address TEXT NOT NULL,
  district TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'TP. Hồ Chí Minh',
  max_occupants INTEGER NOT NULL DEFAULT 2,
  listing_status TEXT NOT NULL CHECK (listing_status IN ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'HIDDEN')) DEFAULT 'PENDING',
  rejection_reason TEXT,
  room_status TEXT NOT NULL CHECK (room_status IN ('AVAILABLE', 'RENTED')) DEFAULT 'AVAILABLE',
  thumbnail_url TEXT NOT NULL,
  images_json TEXT NOT NULL DEFAULT '[]',
  amenities_json TEXT NOT NULL DEFAULT '[]',
  views_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rooms_public_search
  ON rooms (listing_status, room_status, district, price, area_m2);

-- 5. Lưu tin yêu thích (F06)
CREATE TABLE IF NOT EXISTS favorites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, room_id)
);

-- 6. Yêu cầu xem phòng / xin thuê (F08)
CREATE TABLE IF NOT EXISTS rental_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN ('VIEWING', 'RENTAL')) DEFAULT 'VIEWING',
  proposed_datetime TEXT,
  move_in_date TEXT,
  note TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'RESCHEDULED', 'CANCELLED')) DEFAULT 'PENDING',
  host_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 7. Hợp đồng thuê phòng (F09 - mỗi phòng tối đa 1 hợp đồng ACTIVE)
CREATE TABLE IF NOT EXISTS contracts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  tenant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  monthly_rent INTEGER NOT NULL,
  deposit_amount INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'TERMINATED', 'EXPIRED')) DEFAULT 'ACTIVE',
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  terminated_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_contracts_one_active_per_room
  ON contracts (room_id) WHERE status = 'ACTIVE';

-- 8. Hồ sơ đăng ký quyền Chủ trọ (FR-A02: xác minh định danh CCCD & quyền sở hữu/sử dụng nhà trọ)
CREATE TABLE IF NOT EXISTS host_applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  date_of_birth TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('MALE', 'FEMALE', 'OTHER')),
  cccd_number TEXT NOT NULL,
  cccd_issue_date TEXT NOT NULL,
  cccd_issue_place TEXT NOT NULL,
  permanent_address TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  property_address TEXT NOT NULL,
  property_district TEXT NOT NULL,
  property_room_count INTEGER NOT NULL DEFAULT 1,
  ownership_type TEXT NOT NULL CHECK (ownership_type IN ('OWNER', 'SUBLEASE', 'AUTHORIZED')),
  cccd_front_file TEXT NOT NULL,
  cccd_back_file TEXT NOT NULL,
  selfie_file TEXT NOT NULL,
  ownership_proof_file TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')) DEFAULT 'PENDING',
  admin_note TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_host_applications_status ON host_applications (status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_host_applications_one_pending
  ON host_applications (user_id) WHERE status = 'PENDING';

-- 9. Đánh giá phòng trọ 1–5 sao (FR-U14, FR-S04, BR-02: mỗi hợp đồng một đánh giá, sửa trong 7 ngày)
CREATE TABLE IF NOT EXISTS room_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contract_id INTEGER NOT NULL UNIQUE REFERENCES contracts(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  is_hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_room_reviews_room ON room_reviews (room_id, is_hidden);
