const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const UPLOAD_DIR = path.resolve(__dirname, '../../public/images/uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME.get(file.mimetype) || '.jpg';
    const unique = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // T09: tối đa 5 MB mỗi ảnh
    files: 6,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      const err = new Error('Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.');
      err.status = 400;
      return cb(err);
    }
    return cb(null, true);
  },
});

// POST /api/uploads/rooms (T09: Upload ảnh phòng JPG/PNG/WebP, tối đa 5 MB)
router.post('/rooms', requireAuth, requireRole('HOST', 'ADMIN'), (req, res) => {
  upload.array('images', 6)(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Mỗi ảnh không được vượt quá 5 MB.' });
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({ error: 'Chỉ được tải lên tối đa 6 ảnh mỗi lần.' });
      }
      return res.status(err.status || 400).json({ error: err.message || 'Lỗi tải ảnh lên.' });
    }

    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 tệp ảnh.' });
    }

    const urls = files.map((f) => `/images/uploads/${f.filename}`);
    return res.status(201).json({
      message: `Đã tải lên ${urls.length} ảnh thành công.`,
      urls,
    });
  });
});

module.exports = router;
