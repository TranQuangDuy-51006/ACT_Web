const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';

const { createApp } = require('../src/app');
const { getDb, closeDb } = require('../src/db');
const { seedDatabase } = require('../src/db/seed');

let server;
let baseUrl;

test.before(async () => {
  seedDatabase({ reset: true });
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  closeDb();
});

async function api(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('GET /api/health trả về ok', async () => {
  const { status, data } = await api('/api/health');
  assert.equal(status, 200);
  assert.equal(data.status, 'ok');
});

test('F01: Đăng ký luôn tạo USER, trả fieldErrors chi tiết, xác thực qua EMAIL OTP, băm mật khẩu', async () => {
  // Validate inline fieldErrors
  const bad = await api('/api/auth/register', {
    method: 'POST',
    body: { fullName: 'A', email: 'not-an-email', phone: '123', password: '123', confirmPassword: '456' },
  });
  assert.equal(bad.status, 400);
  assert.ok(bad.data.fieldErrors.fullName);
  assert.ok(bad.data.fieldErrors.email);
  assert.ok(bad.data.fieldErrors.phone);
  assert.ok(bad.data.fieldErrors.password);
  assert.ok(bad.data.fieldErrors.confirmPassword);

  // Đăng ký hợp lệ (dù có gửi role: HOST hay ADMIN cũng luôn tạo USER)
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Phạm Văn Nam',
      email: 'nam.user@phongtro.vn',
      phone: '+84 918 887 776',
      password: 'secret123',
      confirmPassword: 'secret123',
      role: 'HOST',
    },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.verificationChannel, 'EMAIL');
  assert.equal(reg.data.email, 'nam.user@phongtro.vn');
  assert.equal(reg.data.user.role, 'USER');
  assert.equal(reg.data.user.isVerifiedEmail, false);
  assert.ok(reg.data.devOtpCode);

  const dbRow = getDb().prepare('SELECT password_hash FROM users WHERE email = ?').get('nam.user@phongtro.vn');
  assert.notEqual(dbRow.password_hash, 'secret123');

  // Chưa xác thực email không đăng nhập được
  const unverifiedLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'nam.user@phongtro.vn', password: 'secret123' },
  });
  assert.equal(unverifiedLogin.status, 403);
  assert.equal(unverifiedLogin.data.code, 'EMAIL_NOT_VERIFIED');

  // Xác thực email OTP
  const verify = await api('/api/auth/verify-email', {
    method: 'POST',
    body: { email: 'nam.user@phongtro.vn', code: reg.data.devOtpCode },
  });
  assert.equal(verify.status, 200);
  assert.ok(verify.data.token);
  assert.equal(verify.data.user.isVerifiedEmail, true);
  assert.equal(verify.data.user.role, 'USER');
});

test('Nâng cấp quyền Chủ trọ từ USER: nộp hồ sơ CCCD (validate fieldErrors) -> Admin kiểm duyệt -> nâng cấp HOST', async () => {
  const userLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'nam.user@phongtro.vn', password: 'secret123' },
  });
  const userToken = userLogin.data.token;

  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'admin@phongtro.vn', password: '123456' },
  });
  const adminToken = adminLogin.data.token;

  // Trước khi duyệt, USER không truy cập được /api/host/overview
  assert.equal((await api('/api/host/overview', { token: userToken })).status, 403);

  // Nộp hồ sơ thiếu / sai CCCD -> trả 400 + fieldErrors
  const badApp = await api('/api/host-applications', {
    method: 'POST',
    token: userToken,
    body: { fullName: 'A', cccdNumber: '12345', dateOfBirth: '2015-01-01' },
  });
  assert.equal(badApp.status, 400);
  assert.ok(badApp.data.fieldErrors.cccdNumber);
  assert.ok(badApp.data.fieldErrors.dateOfBirth);
  assert.ok(badApp.data.fieldErrors.cccdFrontFile);

  // Upload 1 ảnh giấy tờ KYC hợp lệ
  const kycForm = new FormData();
  const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  kycForm.append('file', new Blob([pngBytes], { type: 'image/png' }), 'cccd.png');
  const uploadRes = await fetch(`${baseUrl}/api/host-applications/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${userToken}` },
    body: kycForm,
  });
  const uploadData = await uploadRes.json();
  assert.equal(uploadRes.status, 201);
  assert.ok(uploadData.url.startsWith('/api/host-applications/files/'));

  // Nộp hồ sơ đầy đủ
  const appRes = await api('/api/host-applications', {
    method: 'POST',
    token: userToken,
    body: {
      fullName: 'Phạm Văn Nam',
      dateOfBirth: '1995-05-12',
      gender: 'MALE',
      cccdNumber: '079095001234',
      cccdIssueDate: '2022-04-10',
      cccdIssuePlace: 'Cục Cảnh sát QLHC về TTXH',
      permanentAddress: '123 Lê Lợi, Phường Bến Nghé, Quận 1, TP.HCM',
      contactPhone: '0918887776',
      propertyAddress: '69/12 Đặng Thùy Trâm, Phường 13',
      propertyDistrict: 'Bình Thạnh',
      propertyRoomCount: 10,
      ownershipType: 'OWNER',
      cccdFrontFile: uploadData.url,
      cccdBackFile: uploadData.url,
      selfieFile: uploadData.url,
      ownershipProofFile: uploadData.url,
    },
  });
  assert.equal(appRes.status, 201);
  const appId = appRes.data.application.id;
  assert.equal(appRes.data.application.status, 'PENDING');

  // Admin xem hàng đợi & phê duyệt nâng cấp lên HOST
  const queue = await api('/api/admin/host-applications?status=PENDING', { token: adminToken });
  assert.equal(queue.status, 200);
  assert.ok(queue.data.items.some((a) => a.id === appId));

  const approve = await api(`/api/admin/host-applications/${appId}/review`, {
    method: 'PATCH',
    token: adminToken,
    body: { action: 'APPROVE', adminNote: 'CCCD và sổ hồng hợp lệ' },
  });
  assert.equal(approve.status, 200);
  assert.equal(approve.data.application.status, 'APPROVED');

  // Sau khi Admin duyệt, tài khoản tự động có quyền HOST & truy cập được /api/host/overview
  const hostOverview = await api('/api/host/overview', { token: userToken });
  assert.equal(hostOverview.status, 200);
  assert.equal(hostOverview.data.role, 'HOST');
  assert.equal(hostOverview.data.hostVerificationStatus, 'VERIFIED');
});

test('F16 (FR-U14 / BR-02): Đánh giá phòng trọ 1–5 sao theo hợp đồng, chặn user chưa thuê, cho sửa trong 7 ngày', async () => {
  const roomsRes = await api('/api/rooms?limit=24');
  assert.equal(roomsRes.status, 200);

  // Tìm phòng số 2 (đã seed hợp đồng TERMINATED cho user@phongtro.vn nhưng chưa đánh giá)
  const room2 = roomsRes.data.items.find((r) => r.title.includes('Nguyễn Thị Thập'));
  const room3 = roomsRes.data.items.find((r) => r.title.includes('Làng Đại Học'));
  assert.ok(room2 && room3);

  const userLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'user@phongtro.vn', password: '123456' },
  });
  const userToken = userLogin.data.token;

  // User chưa thuê room3 -> không đủ điều kiện đánh giá (403)
  const blocked = await api(`/api/reviews/room/${room3.id}`, {
    method: 'POST',
    token: userToken,
    body: { rating: 4, comment: 'Chưa ở thử nhưng muốn đánh giá' },
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.code, 'REVIEW_NOT_ELIGIBLE');

  // Validate inline rating 1-5 & comment
  const invalidReview = await api(`/api/reviews/room/${room2.id}`, {
    method: 'POST',
    token: userToken,
    body: { rating: 6, comment: 'Ngắn' },
  });
  assert.equal(invalidReview.status, 400);
  assert.ok(invalidReview.data.fieldErrors.rating);
  assert.ok(invalidReview.data.fieldErrors.comment);

  // Gửi đánh giá 4 sao hợp lệ cho room2
  const created = await api(`/api/reviews/room/${room2.id}`, {
    method: 'POST',
    token: userToken,
    body: { rating: 4, comment: 'Studio sạch sẽ, tiện nghi đầy đủ, gần siêu thị.' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.review.rating, 4);
  const reviewId = created.data.review.id;

  // Không được gửi trùng cho cùng hợp đồng
  const dup = await api(`/api/reviews/room/${room2.id}`, {
    method: 'POST',
    token: userToken,
    body: { rating: 5, comment: 'Đánh giá lần 2 cho cùng hợp đồng' },
  });
  assert.equal(dup.status, 403);

  // Sửa đánh giá trong vòng 7 ngày từ 4 sao -> 5 sao
  const edited = await api(`/api/reviews/${reviewId}`, {
    method: 'PATCH',
    token: userToken,
    body: { rating: 5, comment: 'Sau khi ở thêm thấy rất hài lòng, 5 sao!' },
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.review.rating, 5);

  // Điểm trung bình trên GET /api/rooms/:id cập nhật thành 5.0
  const roomDetail = await api(`/api/rooms/${room2.id}`);
  assert.equal(roomDetail.data.room.averageRating, 5);
  assert.equal(roomDetail.data.room.reviewsCount, 1);
});

test('F01 & BR-07: Tài khoản bị khóa & phân quyền RBAC', async () => {
  const lockedLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'locked@phongtro.vn', password: '123456' },
  });
  assert.equal(lockedLogin.status, 403);
  assert.equal(lockedLogin.data.code, 'ACCOUNT_LOCKED');

  const userLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'user@phongtro.vn', password: '123456' },
  });
  assert.equal((await api('/api/host/overview', { token: userLogin.data.token })).status, 403);
  assert.equal((await api('/api/admin/overview', { token: userLogin.data.token })).status, 403);
});

test('F02: Cập nhật hồ sơ và đặt lại mật khẩu qua Email OTP', async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'user@phongtro.vn', password: '123456' },
  });
  const patch = await api('/api/auth/profile', {
    method: 'PATCH',
    token: login.data.token,
    body: { fullName: 'Nguyễn Minh Anh Updated', phone: '0901234567' },
  });
  assert.equal(patch.status, 200);

  const forgot = await api('/api/auth/forgot-password', {
    method: 'POST',
    body: { identifier: 'user@phongtro.vn' },
  });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.data.devResetCode);

  const reset = await api('/api/auth/reset-password', {
    method: 'POST',
    body: { identifier: 'user@phongtro.vn', code: forgot.data.devResetCode, newPassword: 'newpassword123' },
  });
  assert.equal(reset.status, 200);

  const loginNew = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'user@phongtro.vn', password: 'newpassword123' },
  });
  assert.equal(loginNew.status, 200);
});

test('Luồng MVP: F03 (Host đăng/sửa/ẩn) → F05 (Admin duyệt) → F08 (Yêu cầu thuê) → F09 (Hợp đồng & trạng thái phòng tự động)', async () => {
  const hostLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'nam.user@phongtro.vn', password: 'secret123' }, // Đã được Admin nâng cấp lên HOST ở test trên
  });
  const hostToken = hostLogin.data.token;

  const userLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'user@phongtro.vn', password: 'newpassword123' },
  });
  const userToken = userLogin.data.token;

  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'admin@phongtro.vn', password: '123456' },
  });
  const adminToken = adminLogin.data.token;

  // Host tạo tin -> Admin duyệt
  const created = await api('/api/host/rooms', {
    method: 'POST',
    token: hostToken,
    body: {
      title: 'Phòng mới xây gần ĐH Văn Lang cơ sở 3',
      description: 'Phòng mới tinh, có ban công thoáng mát, an ninh khóa vân tay 24/7.',
      roomType: 'PHONG_TRO',
      price: 3400000,
      deposit: 3400000,
      areaM2: 24,
      electricityPrice: 3500,
      waterPrice: 100000,
      waterUnit: 'người',
      address: '69/12 Đặng Thùy Trâm, P.13',
      district: 'Bình Thạnh',
      amenities: ['wifi', 'ac', 'private_wc'],
      submitAction: 'SUBMIT',
    },
  });
  assert.equal(created.status, 201);
  const roomId = created.data.room.id;

  const approve = await api(`/api/admin/listings/${roomId}/review`, {
    method: 'PATCH',
    token: adminToken,
    body: { action: 'APPROVE' },
  });
  assert.equal(approve.status, 200);

  // User gửi yêu cầu xem phòng -> Host duyệt -> Tạo hợp đồng -> Phòng chuyển RENTED -> Thanh lý mở lại AVAILABLE
  const req1 = await api('/api/requests', {
    method: 'POST',
    token: userToken,
    body: { roomId, requestType: 'VIEWING', proposedDatetime: '2026-12-20T14:00', note: 'Xin xem phòng' },
  });
  assert.equal(req1.status, 201);

  const contractRes = await api('/api/contracts', {
    method: 'POST',
    token: hostToken,
    body: {
      roomId,
      tenantIdentifier: 'user@phongtro.vn',
      requestId: req1.data.request.id,
      startDate: '2026-12-21',
      endDate: '2027-12-21',
      monthlyRent: 3400000,
      depositAmount: 3400000,
    },
  });
  assert.equal(contractRes.status, 201);
  assert.equal(contractRes.data.contract.room.roomStatus, 'RENTED');
  assert.equal((await api(`/api/rooms/${roomId}`)).status, 404);

  const term = await api(`/api/contracts/${contractRes.data.contract.id}/terminate`, {
    method: 'PATCH',
    token: hostToken,
    body: { note: 'Trả phòng đúng hạn' },
  });
  assert.equal(term.status, 200);
  assert.equal(term.data.contract.room.roomStatus, 'AVAILABLE');
  assert.equal((await api(`/api/rooms/${roomId}`)).status, 200);
});
