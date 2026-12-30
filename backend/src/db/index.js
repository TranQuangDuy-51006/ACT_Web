const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.resolve(__dirname, '../../data');
const DEFAULT_DB_PATH = path.join(DATA_DIR, 'phongtro.db');

let dbInstance = null;

function ensurePhoneOtpColumns(db) {
  const cols = db.prepare('PRAGMA table_info(users)').all();
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('is_verified_phone')) {
    db.exec(`
      ALTER TABLE users ADD COLUMN is_verified_phone INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN phone_verification_code TEXT;
      ALTER TABLE users ADD COLUMN phone_verification_expires_at TEXT;
      UPDATE users SET is_verified_phone = 1 WHERE is_verified_email = 1;
    `);
  }
  if (!names.has('host_verification_note')) {
    db.exec(`ALTER TABLE users ADD COLUMN host_verification_note TEXT;`);
  }
  if (!names.has('email_otp_attempts')) {
    db.exec(`ALTER TABLE users ADD COLUMN email_otp_attempts INTEGER NOT NULL DEFAULT 0;`);
  }
}

/**
 * Khởi tạo và trả về kết nối SQLite dùng chung.
 * Hỗ trợ DB_PATH=":memory:" cho kiểm thử tự động.
 */
function getDb() {
  if (dbInstance) return dbInstance;

  const dbPath = process.env.DB_PATH || DEFAULT_DB_PATH;
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  dbInstance = new DatabaseSync(dbPath);
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  dbInstance.exec(schemaSql);
  ensurePhoneOtpColumns(dbInstance);

  return dbInstance;
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

module.exports = { getDb, closeDb };
