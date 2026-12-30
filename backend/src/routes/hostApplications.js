const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { normalizePhone } = require('../utils/auth');

const router = express.Router();

const KYC_DIR = path.resolve(__dirname, '../../uploads/kyc');
fs.mkdirSync(KYC_DIR, { recursive: true });

const ALLOWED_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

const kycStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(KYC_DIR, { recursive: true });
    cb(null, KYC_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME.get(file.mimetype) || '.jpg';
    cb(null, `kyc-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const uploadKyc = multer({
  storage: kycStorage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      const err = new Error('Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.');
      err.status = 400;
      return cb(err);
    }
    return cb(null, true);
  },
});

const VALID_GENDERS = new Set(['MALE', 'FEMALE', 'OTHER']);
const VALID_OWNERSHIP = new Set(['OWNER', 'SUBLEASE', 'AUTHORIZED']);
const CCCD_RE = /^\d{12}$/;
const PHONE_RE = /^0[0-9]{9,10}$/;

function formatApplication(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    fullName: row.full_name,
    dateOfBirth: row.date_of_birth,
    gender: row.gender,
    cccdNumber: row.cccd_number,
    cccdIssueDate: row.cccd_issue_date,
    cccdIssuePlace: row.cccd_issue_place,
    permanentAddress: row.permanent_address,
    contactPhone: row.contact_phone,
    propertyAddress: row.property_address,
    propertyDistrict: row.property_district,
    propertyRoomCount: row.property_room_count,
    ownershipType: row.ownership_type,
    cccdFrontFile: row.cccd_front_file,
    cccdBackFile: row.cccd_back_file,
    selfieFile: row.selfie_file,
    ownershipProofFile: row.ownership_proof_file,
    note: row.note || null,
    status: row.status,
    adminNote: row.admin_note || null,
    reviewedBy: row.reviewed_by || null,
    reviewedAt: row.reviewed_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    user: row.user_email !== undefined
      ? {
          id: row.user_id,
          email: row.user_email,
          phone: row.user_phone,
          fullName: row.user_full_name,
          role: row.user_role,
        }
      : undefined,
  };
}

function validateApplication(body) {
  const fieldErrors = {};
  const fullName = String(body?.fullName || '').trim();
  const dateOfBirth = String(body?.dateOfBirth || '').trim();
  const gender = String(body?.gender || '').toUpperCase();
  const cccdNumber = String(body?.cccdNumber || '').replace(/\s+/g, '');
  const cccdIssueDate = String(body?.cccdIssueDate || '').trim();
  const cccdIssuePlace = String(body?.cccdIssuePlace || '').trim();
  const permanentAddress = String(body?.permanentAddress || '').trim();
  const contactPhone = normalizePhone(body?.contactPhone);
  const propertyAddress = String(body?.propertyAddress || '').trim();
  const propertyDistrict = String(body?.propertyDistrict || '').trim();
  const propertyRoomCount = Number(body?.propertyRoomCount);
  const ownershipType = String(body?.ownershipType || '').toUpperCase();
  const cccdFrontFile = String(body?.cccdFrontFile || '').trim();
  const cccdBackFile = String(body?.cccdBackFile || '').trim();
  const selfieFile = String(body?.selfieFile || '').trim();
  const ownershipProofFile = String(body?.ownershipProofFile || '').trim();
  const note = String(body?.note || '').trim();

  if (fullName.length < 2) fieldErrors.fullName = 'Họ và tên trên CCCD phải có ít nhất 2 ký tự.';

  if (!dateOfBirth) {
    fieldErrors.dateOfBirth = 'Vui lòng chọn ngày sinh.';
  } else {
    const dob = new Date(dateOfBirth);
    const ageMs = Date.now() - dob.getTime();
    const ageYears = ageMs / (365.25 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(dob.getTime()) || ageYears < 18) {
      fieldErrors.dateOfBirth = 'Chủ trọ phải đủ 18 tuổi trở lên.';
    }
  }

  if (!VALID_GENDERS.has(gender)) fieldErrors.gender = 'Vui lòng chọn giới tính.';
  if (!CCCD_RE.test(cccdNumber)) fieldErrors.cccdNumber = 'Số CCCD phải gồm đúng 12 chữ số.';
  if (!cccdIssueDate) {
    fieldErrors.cccdIssueDate = 'Vui lòng chọn ngày cấp CCCD.';
  } else if (new Date(cccdIssueDate) > new Date()) {
    fieldErrors.cccdIssueDate = 'Ngày cấp CCCD không được lớn hơn ngày hiện tại.';
  }
  if (cccdIssuePlace.length < 3) fieldErrors.cccdIssuePlace = 'Vui lòng nhập nơi cấp CCCD.';
  if (permanentAddress.length < 8) fieldErrors.permanentAddress = 'Vui lòng nhập địa chỉ thường trú đầy đủ.';
  if (!PHONE_RE.test(contactPhone)) fieldErrors.contactPhone = 'Số điện thoại liên hệ không hợp lệ.';
  if (propertyAddress.length < 8) fieldErrors.propertyAddress = 'Vui lòng nhập địa chỉ nhà trọ cụ thể.';
  if (propertyDistrict.length < 2) fieldErrors.propertyDistrict = 'Vui lòng chọn quận/khu vực nhà trọ.';
  if (!Number.isInteger(propertyRoomCount) || propertyRoomCount < 1 || propertyRoomCount > 500) {
    fieldErrors.propertyRoomCount = 'Số lượng phòng dự kiến phải từ 1 đến 500.';
  }
  if (!VALID_OWNERSHIP.has(ownershipType)) fieldErrors.ownershipType = 'Vui lòng chọn hình thức sở hữu/quản lý.';
  if (!cccdFrontFile) fieldErrors.cccdFrontFile = 'Vui lòng tải lên ảnh CCCD mặt trước.';
  if (!cccdBackFile) fieldErrors.cccdBackFile = 'Vui lòng tải lên ảnh CCCD mặt sau.';
  if (!selfieFile) fieldErrors.selfieFile = 'Vui lòng tải lên ảnh chân dung cầm CCCD.';
  if (!ownershipProofFile) fieldErrors.ownershipProofFile = 'Vui lòng tải lên giấy tờ sở hữu/ủy quyền nhà trọ.';

  return {
    fieldErrors,
    data: {
      fullName,
      dateOfBirth,
      gender,
      cccdNumber,
      cccdIssueDate,
      cccdIssuePlace,
      permanentAddress,
      contactPhone,
      propertyAddress,
      propertyDistrict,
      propertyRoomCount,
      ownershipType,
      cccdFrontFile,
      cccdBackFile,
      selfieFile,
      ownershipProofFile,
      note: note || null,
    },
  };
}

// POST /api/host-applications/upload — Upload 1 tệp giấy tờ KYC (CCCD, chân dung, giấy tờ nhà)
router.post('/upload', requireAuth, (req, res) => {
  uploadKyc.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Ảnh không được vượt quá 5 MB.' });
      }
      return res.status(err.status || 400).json({ error: err.message || 'Lỗi tải ảnh lên.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Vui lòng chọn một tệp ảnh (JPG, PNG, WebP).' });
    }
    return res.status(201).json({
      message: 'Tải tệp thành công.',
      url: `/api/host-applications/files/${req.file.filename}`,
      filename: req.file.filename,
    });
  });
});

// GET /api/host-applications/files/:filename — Chỉ chủ hồ sơ hoặc ADMIN được xem giấy tờ CCCD (NFR-04)
router.get('/files/:filename', requireAuth, (req, res) => {
  const filename = path.basename(req.params.filename || '');
  if (!filename || filename.includes('..')) {
    return res.status(400).json({ error: 'Tên tệp không hợp lệ.' });
  }

  const db = getDb();
  const urlPath = `/api/host-applications/files/${filename}`;
  if (req.user.role !== 'ADMIN') {
    const owned = db
      .prepare(`
        SELECT id FROM host_applications
        WHERE user_id = ? AND (
          cccd_front_file = ? OR cccd_back_file = ? OR selfie_file = ? OR ownership_proof_file = ?
        )
      `)
      .get(req.user.id, urlPath, urlPath, urlPath, urlPath);
    // Cho phép user xem lại tệp vừa upload trước khi bấm nộp đơn (chưa gắn vào bảng)
    const anyOwnedByOther = db
      .prepare(`
        SELECT id FROM host_applications
        WHERE user_id != ? AND (
          cccd_front_file = ? OR cccd_back_file = ? OR selfie_file = ? OR ownership_proof_file = ?
        )
      `)
      .get(req.user.id, urlPath, urlPath, urlPath, urlPath);
    if (!owned && anyOwnedByOther) {
      return res.status(403).json({ error: 'Bạn không có quyền xem giấy tờ định danh này.' });
    }
  }

  const fullPath = path.join(KYC_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'Không tìm thấy tệp.' });
  }
  return res.sendFile(fullPath);
});

// GET /api/host-applications/me — User xem trạng thái hồ sơ đăng ký nâng cấp Chủ trọ
router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM host_applications WHERE user_id = ? ORDER BY id DESC')
    .all(req.user.id);
  const items = rows.map(formatApplication);
  return res.json({
    currentRole: req.user.role,
    hostVerificationStatus: req.user.host_verification_status,
    latest: items[0] || null,
    items,
  });
});

// POST /api/host-applications — User nộp hồ sơ nâng cấp lên Chủ trọ chờ Admin duyệt
router.post('/', requireAuth, (req, res) => {
  if (req.user.role === 'HOST') {
    return res.status(400).json({ error: 'Tài khoản của bạn đã có quyền Chủ trọ.' });
  }
  if (req.user.role === 'ADMIN') {
    return res.status(400).json({ error: 'Tài khoản Quản trị viên không cần đăng ký Chủ trọ.' });
  }

  const db = getDb();
  const pending = db
    .prepare("SELECT id FROM host_applications WHERE user_id = ? AND status = 'PENDING'")
    .get(req.user.id);
  if (pending) {
    return res.status(409).json({
      error: 'Bạn đã có một hồ sơ đăng ký Chủ trọ đang chờ Admin kiểm duyệt.',
    });
  }

  const { fieldErrors, data } = validateApplication(req.body);
  if (Object.keys(fieldErrors).length > 0) {
    return res.status(400).json({
      error: 'Vui lòng điền đầy đủ và chính xác các thông tin định danh.',
      fieldErrors,
    });
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const insertRes = db.prepare(`
      INSERT INTO host_applications (
        user_id, full_name, date_of_birth, gender, cccd_number, cccd_issue_date, cccd_issue_place,
        permanent_address, contact_phone, property_address, property_district, property_room_count,
        ownership_type, cccd_front_file, cccd_back_file, selfie_file, ownership_proof_file, note, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
    `).run(
      req.user.id,
      data.fullName,
      data.dateOfBirth,
      data.gender,
      data.cccdNumber,
      data.cccdIssueDate,
      data.cccdIssuePlace,
      data.permanentAddress,
      data.contactPhone,
      data.propertyAddress,
      data.propertyDistrict,
      data.propertyRoomCount,
      data.ownershipType,
      data.cccdFrontFile,
      data.cccdBackFile,
      data.selfieFile,
      data.ownershipProofFile,
      data.note
    );

    db.prepare(`
      UPDATE users
      SET host_verification_status = 'PENDING', host_verification_note = NULL, updated_at = datetime('now')
      WHERE id = ?
    `).run(req.user.id);

    db.exec('COMMIT');

    const created = db
      .prepare('SELECT * FROM host_applications WHERE id = ?')
      .get(Number(insertRes.lastInsertRowid));

    return res.status(201).json({
      message: 'Đã nộp hồ sơ đăng ký Chủ trọ thành công. Admin sẽ kiểm duyệt trong thời gian sớm nhất.',
      application: formatApplication(created),
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

module.exports = router;
module.exports.formatApplication = formatApplication;
