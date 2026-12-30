# Hệ thống tìm kiếm, thuê và quản lý phòng trọ (AnCư Trọ — MVP)

Dự án web xây dựng theo kế hoạch trong [Quan_ly_du_an_he_thong_phong_tro.xlsx](./Quan_ly_du_an_he_thong_phong_tro.xlsx).

## Cấu trúc thư mục

- `backend/` — Express + Node.js (`node:sqlite`), JWT + `bcryptjs`, schema CSDL (`src/db/schema.sql`) và script seed dữ liệu mẫu (`src/db/seed.js`).
- `frontend/` — React + Vite giao diện Trang chủ (`/`), Đăng nhập (`/login`), Đăng ký (`/register`), Phòng đã lưu (`/favorites`), Hồ sơ cá nhân (`/profile`) và kiểm chứng phân quyền (`/host`, `/admin`).

## Cách chạy cục bộ

> Lưu ý: Backend sử dụng `node:sqlite` có sẵn từ Node.js v22+.

### 1. Chạy Backend (port 4000)

```bash
cd backend
npm install
npm start
```

CSDL SQLite (`backend/data/phongtro.db`) sẽ tự động được khởi tạo và nạp dữ liệu mẫu khi chạy lần đầu. Để nạp lại dữ liệu mẫu:

```bash
npm run seed -- --reset
```

Chạy kiểm thử backend:

```bash
npm test
```

### 2. Chạy Frontend (port 5173)

```bash
cd frontend
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:5173`.

## Tài khoản Demo (mật khẩu: `123456`)

- **Người thuê (USER):** `user@phongtro.vn`
- **Chủ trọ đã xác minh (HOST):** `host@phongtro.vn`
- **Quản trị viên (ADMIN):** `admin@phongtro.vn`
- **Tài khoản bị khóa (kiểm thử BR-07):** `locked@phongtro.vn`
