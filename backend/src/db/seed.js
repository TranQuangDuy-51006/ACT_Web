const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { getDb } = require('./index');

const ROOM_THEMES = [
  { file: 'room-1.svg', bg1: '#E6F4F1', bg2: '#CCFBF1', accent: '#0F766E', wall: '#F8FAFC', wood: '#D97706', label: 'Studio Ban Công Sáng' },
  { file: 'room-2.svg', bg1: '#FEF3C7', bg2: '#FDE68A', accent: '#B45309', wall: '#FFFBEB', wood: '#92400E', label: 'Phòng Trọ Gác Xép' },
  { file: 'room-3.svg', bg1: '#E0F2FE', bg2: '#BAE6FD', accent: '#0369A1', wall: '#F0F9FF', wood: '#CA8A04', label: 'Chung Cư Mini Hiện Đại' },
  { file: 'room-4.svg', bg1: '#F1F5F9', bg2: '#E2E8F0', accent: '#334155', wall: '#FFFFFF', wood: '#B45309', label: 'Phòng Full Nội Thất' },
  { file: 'room-5.svg', bg1: '#ECFDF5', bg2: '#D1FAE5', accent: '#047857', wall: '#F8FAFC', wood: '#D97706', label: 'Phòng Cửa Sổ Thoáng' },
  { file: 'room-6.svg', bg1: '#FFF7ED', bg2: '#FFEDD5', accent: '#C2410C', wall: '#FFFBF5', wood: '#78350F', label: 'Nhà Nguyên Căn Nhỏ' },
  { file: 'room-7.svg', bg1: '#F0FDFA', bg2: '#99F6E4', accent: '#115E59', wall: '#FFFFFF', wood: '#B45309', label: 'Duplex Tiện Nghi' },
  { file: 'room-8.svg', bg1: '#EFF6FF', bg2: '#DBEAFE', accent: '#1D4ED8', wall: '#F8FAFC', wood: '#A16207', label: 'Ở Ghép Cao Cấp' },
];

function ensureRoomSvgs() {
  const dir = path.resolve(__dirname, '../../public/images/rooms');
  fs.mkdirSync(dir, { recursive: true });
  for (const [idx, t] of ROOM_THEMES.entries()) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 520" width="800" height="520">
  <defs>
    <linearGradient id="g${idx}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${t.bg1}"/>
      <stop offset="100%" stop-color="${t.bg2}"/>
    </linearGradient>
  </defs>
  <rect width="800" height="520" fill="url(#g${idx})"/>
  <!-- Floor -->
  <polygon points="0,390 800,390 800,520 0,520" fill="#E2E8F0" opacity="0.75"/>
  <line x1="0" y1="390" x2="800" y2="390" stroke="${t.accent}" stroke-opacity="0.2" stroke-width="2"/>
  <!-- Window -->
  <rect x="470" y="75" width="210" height="175" rx="10" fill="${t.wall}" stroke="${t.accent}" stroke-width="4" stroke-opacity="0.35"/>
  <rect x="486" y="91" width="84" height="143" rx="4" fill="#BAE6FD" opacity="0.65"/>
  <rect x="580" y="91" width="84" height="143" rx="4" fill="#BAE6FD" opacity="0.65"/>
  <!-- Sun rays -->
  <polygon points="486,234 664,234 590,390 380,390" fill="#FFFFFF" opacity="0.28"/>
  <!-- Bed / Sofa -->
  <rect x="95" y="295" width="285" height="95" rx="14" fill="${t.wall}" stroke="${t.accent}" stroke-opacity="0.25" stroke-width="3"/>
  <rect x="105" y="265" width="90" height="45" rx="10" fill="${t.accent}" opacity="0.85"/>
  <rect x="205" y="295" width="165" height="52" rx="8" fill="${t.accent}" opacity="0.22"/>
  <rect x="115" y="390" width="16" height="22" rx="4" fill="${t.wood}"/>
  <rect x="345" y="390" width="16" height="22" rx="4" fill="${t.wood}"/>
  <!-- Desk & Lamp -->
  <rect x="475" y="305" width="195" height="16" rx="6" fill="${t.wood}" opacity="0.85"/>
  <rect x="490" y="321" width="12" height="70" fill="${t.wood}" opacity="0.7"/>
  <rect x="642" y="321" width="12" height="70" fill="${t.wood}" opacity="0.7"/>
  <!-- Plant -->
  <rect x="695" y="335" width="38" height="55" rx="8" fill="${t.accent}" opacity="0.8"/>
  <circle cx="714" cy="312" r="24" fill="#10B981" opacity="0.85"/>
  <circle cx="697" cy="322" r="16" fill="#059669" opacity="0.8"/>
  <circle cx="732" cy="322" r="16" fill="#34D399" opacity="0.8"/>
  <!-- Subtle architectural frame -->
  <rect x="28" y="28" width="190" height="34" rx="17" fill="#FFFFFF" opacity="0.9"/>
  <text x="46" y="50" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="600" fill="${t.accent}">${t.label}</text>
</svg>`;
    fs.writeFileSync(path.join(dir, t.file), svg, 'utf8');
  }
}

function seedDatabase({ reset = false } = {}) {
  ensureRoomSvgs();
  const db = getDb();

  const existingUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
  if (!reset && existingUsers.cnt > 0) {
    return { seeded: false, reason: 'already_populated' };
  }

  db.exec('BEGIN');
  try {
    if (reset) {
      db.exec(`
        DELETE FROM room_reviews;
        DELETE FROM host_applications;
        DELETE FROM contracts;
        DELETE FROM rental_requests;
        DELETE FROM favorites;
        DELETE FROM rooms;
        DELETE FROM amenities;
        DELETE FROM areas;
        DELETE FROM users;
      `);
    }

    const passwordHash = bcrypt.hashSync('123456', 10);

    const insertUser = db.prepare(`
      INSERT INTO users (full_name, email, phone, password_hash, role, avatar_url, is_verified_phone, is_verified_email, host_verification_status, is_locked, locked_reason)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const userRes = insertUser.run('Nguyễn Minh Anh', 'user@phongtro.vn', '0901234567', passwordHash, 'USER', null, 1, 1, 'NONE', 0, null);
    const host1Res = insertUser.run('Trần Quốc Bảo', 'host@phongtro.vn', '0912345678', passwordHash, 'HOST', null, 1, 1, 'VERIFIED', 0, null);
    const host2Res = insertUser.run('Lê Thị Hồng', 'host2@phongtro.vn', '0987654321', passwordHash, 'HOST', null, 1, 1, 'PENDING', 0, null);
    insertUser.run('Quản Trị Viên', 'admin@phongtro.vn', '0909000111', passwordHash, 'ADMIN', null, 1, 1, 'NONE', 0, null);
    insertUser.run('Tài Khoản Vi Phạm', 'locked@phongtro.vn', '0909999888', passwordHash, 'USER', null, 1, 1, 'NONE', 1, 'Vi phạm quy định đăng tin spam');

    const userId = Number(userRes.lastInsertRowid);
    const host1Id = Number(host1Res.lastInsertRowid);
    const host2Id = Number(host2Res.lastInsertRowid);

    const areas = [
      ['Quận 1', 'TP. Hồ Chí Minh', 'quan-1'],
      ['Quận 3', 'TP. Hồ Chí Minh', 'quan-3'],
      ['Quận 7', 'TP. Hồ Chí Minh', 'quan-7'],
      ['Quận 10', 'TP. Hồ Chí Minh', 'quan-10'],
      ['Bình Thạnh', 'TP. Hồ Chí Minh', 'binh-thanh'],
      ['Phú Nhuận', 'TP. Hồ Chí Minh', 'phu-nhuan'],
      ['Tân Bình', 'TP. Hồ Chí Minh', 'tan-binh'],
      ['TP. Thủ Đức', 'TP. Hồ Chí Minh', 'thu-duc'],
      ['Gò Vấp', 'TP. Hồ Chí Minh', 'go-vap'],
    ];
    const insertArea = db.prepare('INSERT OR IGNORE INTO areas (name, city, slug) VALUES (?, ?, ?)');
    for (const a of areas) insertArea.run(...a);

    const amenities = [
      ['wifi', 'Wi-Fi tốc độ cao'],
      ['ac', 'Điều hòa'],
      ['loft', 'Gác xép'],
      ['private_wc', 'WC riêng'],
      ['parking', 'Giữ xe'],
      ['washing_machine', 'Máy giặt'],
      ['balcony', 'Ban công'],
      ['free_hours', 'Giờ giấc tự do'],
      ['pet_friendly', 'Nuôi thú cưng'],
      ['fridge', 'Tủ lạnh'],
    ];
    const insertAmenity = db.prepare('INSERT OR IGNORE INTO amenities (code, name) VALUES (?, ?)');
    for (const am of amenities) insertAmenity.run(...am);

    const sampleRooms = [
      {
        hostId: host1Id,
        title: 'Phòng trọ mới xây có gác xép, ban công thoáng gần ĐH Hutech',
        description: 'Phòng mới 100%, trang bị sẵn máy lạnh Inverter, kệ bếp đá hoa cương, WC riêng rộng rãi. Khu dân cư an ninh, khóa vân tay 2 lớp, giờ giấc tự do không chung chủ.',
        roomType: 'PHONG_TRO',
        price: 3800000,
        deposit: 3800000,
        areaM2: 26,
        electricityPrice: 3500,
        waterPrice: 100000,
        waterUnit: 'người',
        internetPrice: 100000,
        parkingPrice: 0,
        address: '145/12 Điện Biên Phủ, Phường 15',
        district: 'Bình Thạnh',
        maxOccupants: 2,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-2.svg',
        images: ['/images/rooms/room-2.svg', '/images/rooms/room-1.svg', '/images/rooms/room-5.svg'],
        amenities: ['wifi', 'ac', 'loft', 'private_wc', 'parking', 'free_hours'],
      },
      {
        hostId: host1Id,
        title: 'Căn hộ studio mini full nội thất đường Nguyễn Thị Thập',
        description: 'Studio cao cấp đầy đủ giường nệm, tủ quần áo, tủ lạnh, bàn làm việc và ban công đón nắng sáng. Cách Lotte Mart 5 phút, thuận tiện qua Quận 1, Quận 4.',
        roomType: 'CHUNG_CU_MINI',
        price: 5500000,
        deposit: 5500000,
        areaM2: 32,
        electricityPrice: 3800,
        waterPrice: 120000,
        waterUnit: 'người',
        internetPrice: 150000,
        parkingPrice: 100000,
        address: '284 Nguyễn Thị Thập, Tân Quy',
        district: 'Quận 7',
        maxOccupants: 2,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-3.svg',
        images: ['/images/rooms/room-3.svg', '/images/rooms/room-4.svg'],
        amenities: ['wifi', 'ac', 'private_wc', 'balcony', 'washing_machine', 'fridge', 'free_hours'],
      },
      {
        hostId: host2Id,
        title: 'Phòng trọ giá sinh viên sạch sẽ gần Làng Đại Học Thủ Đức',
        description: 'Phòng thoáng mát, có cửa sổ lớn và sân phơi chung. Phù hợp sinh viên hoặc nhân viên văn phòng mới đi làm, đường xe hơi tới tận cổng.',
        roomType: 'PHONG_TRO',
        price: 2400000,
        deposit: 2000000,
        areaM2: 20,
        electricityPrice: 3500,
        waterPrice: 15000,
        waterUnit: 'm3',
        internetPrice: 80000,
        parkingPrice: 0,
        address: '42 Đường số 8, Linh Trung',
        district: 'TP. Thủ Đức',
        maxOccupants: 2,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-5.svg',
        images: ['/images/rooms/room-5.svg', '/images/rooms/room-1.svg'],
        amenities: ['wifi', 'private_wc', 'parking', 'free_hours'],
      },
      {
        hostId: host1Id,
        title: 'Phòng duplex cao cấp có thang máy, hầm giữ xe tại Phú Nhuận',
        description: 'Thiết kế duplex trần cao 4.2m, nội thất gỗ ấm cúng, có máy giặt riêng trong phòng. Khu vực yên tĩnh ngay Phan Xích Long.',
        roomType: 'CHUNG_CU_MINI',
        price: 6200000,
        deposit: 6200000,
        areaM2: 36,
        electricityPrice: 4000,
        waterPrice: 100000,
        waterUnit: 'người',
        internetPrice: 100000,
        parkingPrice: 120000,
        address: '88 Hoa Sứ, Phường 7',
        district: 'Phú Nhuận',
        maxOccupants: 3,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-7.svg',
        images: ['/images/rooms/room-7.svg', '/images/rooms/room-4.svg'],
        amenities: ['wifi', 'ac', 'loft', 'private_wc', 'parking', 'washing_machine', 'fridge', 'free_hours'],
      },
      {
        hostId: host1Id,
        title: 'Phòng cửa sổ lớn trung tâm Quận 10 gần ĐH Bách Khoa',
        description: 'Chỉ 3 phút đi bộ tới ĐH Bách Khoa. Có sẵn máy lạnh, nước nóng năng lượng mặt trời, camera an ninh 24/7 và dọn vệ sinh hành lang mỗi tuần.',
        roomType: 'PHONG_TRO',
        price: 4200000,
        deposit: 4200000,
        areaM2: 24,
        electricityPrice: 3500,
        waterPrice: 100000,
        waterUnit: 'người',
        internetPrice: 100000,
        parkingPrice: 0,
        address: '312 Tô Hiến Thành, Phường 14',
        district: 'Quận 10',
        maxOccupants: 2,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-1.svg',
        images: ['/images/rooms/room-1.svg', '/images/rooms/room-3.svg'],
        amenities: ['wifi', 'ac', 'private_wc', 'parking', 'free_hours', 'washing_machine'],
      },
      {
        hostId: host2Id,
        title: 'Phòng trọ cho nuôi thú cưng có ban công rộng ở Gò Vấp',
        description: 'Cho phép nuôi mèo/chó nhỏ giữ vệ sinh chung. Có ban công riêng phơi đồ, gần Emart Phan Văn Trị, hẻm an ninh sạch đẹp.',
        roomType: 'PHONG_TRO',
        price: 3200000,
        deposit: 3200000,
        areaM2: 25,
        electricityPrice: 3500,
        waterPrice: 80000,
        waterUnit: 'người',
        internetPrice: 100000,
        parkingPrice: 0,
        address: '190/6 Quang Trung, Phường 10',
        district: 'Gò Vấp',
        maxOccupants: 2,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-5.svg',
        images: ['/images/rooms/room-5.svg', '/images/rooms/room-2.svg'],
        amenities: ['wifi', 'ac', 'private_wc', 'balcony', 'pet_friendly', 'free_hours'],
      },
      {
        hostId: host1Id,
        title: 'Nhà nguyên căn mini 1 trệt 1 lầu khu Cộng Hòa, Tân Bình',
        description: 'Phù hợp nhóm bạn 3-4 người hoặc gia đình trẻ. 2 phòng ngủ, 2 WC, phòng khách và bếp riêng, hẻm xe máy rộng rãi.',
        roomType: 'NGUYEN_CAN',
        price: 8500000,
        deposit: 8500000,
        areaM2: 52,
        electricityPrice: 3500,
        waterPrice: 18000,
        waterUnit: 'm3',
        internetPrice: 200000,
        parkingPrice: 0,
        address: '56/14 Cộng Hòa, Phường 4',
        district: 'Tân Bình',
        maxOccupants: 4,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-6.svg',
        images: ['/images/rooms/room-6.svg', '/images/rooms/room-4.svg'],
        amenities: ['wifi', 'ac', 'private_wc', 'balcony', 'washing_machine', 'fridge', 'pet_friendly', 'free_hours'],
      },
      {
        hostId: host1Id,
        title: 'Ký túc xá / Ở ghép cao cấp đầy đủ tiện nghi Quận 3',
        description: 'Giường tầng gỗ riêng tư có rèm che, đèn đọc sách, tủ khóa cá nhân. Bao gồm máy giặt sấy và khu sinh hoạt chung sạch sẽ.',
        roomType: 'O_GHEP',
        price: 1850000,
        deposit: 1850000,
        areaM2: 28,
        electricityPrice: 3500,
        waterPrice: 100000,
        waterUnit: 'người',
        internetPrice: 0,
        parkingPrice: 100000,
        address: '112 Võ Văn Tần, Phường 6',
        district: 'Quận 3',
        maxOccupants: 4,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-8.svg',
        images: ['/images/rooms/room-8.svg', '/images/rooms/room-1.svg'],
        amenities: ['wifi', 'ac', 'washing_machine', 'fridge', 'free_hours'],
      },
      {
        hostId: host1Id,
        title: 'Studio sáng đẹp trung tâm Quận 1 gần Công viên Lê Văn Tám',
        description: 'Vị trí đắc địa ngay trung tâm Quận 1, di chuyển thuận lợi, nội thất tinh tế chuẩn căn hộ dịch vụ, khóa từ vân tay.',
        roomType: 'CHUNG_CU_MINI',
        price: 7400000,
        deposit: 7400000,
        areaM2: 34,
        electricityPrice: 4000,
        waterPrice: 150000,
        waterUnit: 'tháng',
        internetPrice: 150000,
        parkingPrice: 150000,
        address: '29 Đinh Tiên Hoàng, Đa Kao',
        district: 'Quận 1',
        maxOccupants: 2,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-4.svg',
        images: ['/images/rooms/room-4.svg', '/images/rooms/room-3.svg'],
        amenities: ['wifi', 'ac', 'private_wc', 'balcony', 'washing_machine', 'fridge', 'free_hours'],
      },
      {
        hostId: host2Id,
        title: 'Phòng có gác rộng rãi gần cầu Sài Gòn, Bình Thạnh',
        description: 'Gác đúc chắc chắn, không gian tách biệt khu ngủ và làm việc. Gần tuyến Metro số 1, đi Quận 1 chỉ 7 phút.',
        roomType: 'PHONG_TRO',
        price: 4500000,
        deposit: 4500000,
        areaM2: 28,
        electricityPrice: 3500,
        waterPrice: 100000,
        waterUnit: 'người',
        internetPrice: 100000,
        parkingPrice: 0,
        address: '620 Xô Viết Nghệ Tĩnh, Phường 25',
        district: 'Bình Thạnh',
        maxOccupants: 2,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-2.svg',
        images: ['/images/rooms/room-2.svg', '/images/rooms/room-7.svg'],
        amenities: ['wifi', 'ac', 'loft', 'private_wc', 'parking', 'free_hours'],
      },
      {
        hostId: host1Id,
        title: 'Phòng trọ mới sơn sửa gần ĐH Tôn Đức Thắng, Quận 7',
        description: 'Khu vực yên tĩnh, nhiều cây xanh, bảo vệ 24/24. Thích hợp sinh viên ĐH Tôn Đức Thắng và RMIT.',
        roomType: 'PHONG_TRO',
        price: 3600000,
        deposit: 3600000,
        areaM2: 22,
        electricityPrice: 3500,
        waterPrice: 100000,
        waterUnit: 'người',
        internetPrice: 100000,
        parkingPrice: 0,
        address: '104 Lê Văn Lương, Tân Hưng',
        district: 'Quận 7',
        maxOccupants: 2,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-1.svg',
        images: ['/images/rooms/room-1.svg'],
        amenities: ['wifi', 'ac', 'private_wc', 'parking', 'washing_machine', 'free_hours'],
      },
      {
        hostId: host2Id,
        title: 'Phòng ở ghép nữ văn phòng gần Ngã Tư Hàng Xanh',
        description: 'Tìm thêm 1 bạn nữ văn phòng ở ghép phòng 30m² có ban công, sẵn máy lạnh, tủ lạnh, bếp nấu ăn riêng.',
        roomType: 'O_GHEP',
        price: 2100000,
        deposit: 2100000,
        areaM2: 30,
        electricityPrice: 3500,
        waterPrice: 90000,
        waterUnit: 'người',
        internetPrice: 80000,
        parkingPrice: 0,
        address: '15 Bạch Đằng, Phường 15',
        district: 'Bình Thạnh',
        maxOccupants: 2,
        listingStatus: 'APPROVED',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-8.svg',
        images: ['/images/rooms/room-8.svg'],
        amenities: ['wifi', 'ac', 'private_wc', 'balcony', 'fridge', 'free_hours'],
      },
      // Bản ghi dùng để kiểm thử quy tắc BR-01 / T16 (không được hiện trên Home công khai)
      {
        hostId: host2Id,
        title: '[CHỜ DUYỆT] Phòng đang chờ Admin duyệt tin',
        description: 'Tin đăng ở trạng thái PENDING, không được hiển thị công khai trên Home.',
        roomType: 'PHONG_TRO',
        price: 2900000,
        deposit: 2900000,
        areaM2: 20,
        electricityPrice: 3500,
        waterPrice: 100000,
        waterUnit: 'người',
        internetPrice: 100000,
        parkingPrice: 0,
        address: '12 Đường 10, Hiệp Bình Chánh',
        district: 'TP. Thủ Đức',
        maxOccupants: 2,
        listingStatus: 'PENDING',
        roomStatus: 'AVAILABLE',
        thumb: '/images/rooms/room-1.svg',
        images: ['/images/rooms/room-1.svg'],
        amenities: ['wifi', 'private_wc'],
      },
      {
        hostId: host1Id,
        title: '[ĐÃ THUÊ] Phòng đã có người thuê theo hợp đồng',
        description: 'Phòng đang ở trạng thái RENTED, không hiển thị trong danh sách tìm kiếm Còn trống.',
        roomType: 'PHONG_TRO',
        price: 3900000,
        deposit: 3900000,
        areaM2: 25,
        electricityPrice: 3500,
        waterPrice: 100000,
        waterUnit: 'người',
        internetPrice: 100000,
        parkingPrice: 0,
        address: '77 Hoàng Hoa Thám, Phường 13',
        district: 'Tân Bình',
        maxOccupants: 2,
        listingStatus: 'APPROVED',
        roomStatus: 'RENTED',
        thumb: '/images/rooms/room-4.svg',
        images: ['/images/rooms/room-4.svg'],
        amenities: ['wifi', 'ac', 'private_wc'],
      },
    ];

    const insertRoom = db.prepare(`
      INSERT INTO rooms (
        host_id, title, description, room_type, price, deposit, area_m2,
        electricity_price, water_price, water_unit, internet_price, parking_price,
        address, district, max_occupants, listing_status, room_status,
        thumbnail_url, images_json, amenities_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const roomIds = [];
    for (const r of sampleRooms) {
      const res = insertRoom.run(
        r.hostId,
        r.title,
        r.description,
        r.roomType,
        r.price,
        r.deposit,
        r.areaM2,
        r.electricityPrice,
        r.waterPrice,
        r.waterUnit,
        r.internetPrice,
        r.parkingPrice,
        r.address,
        r.district,
        r.maxOccupants,
        r.listingStatus,
        r.roomStatus,
        r.thumb,
        JSON.stringify(r.images),
        JSON.stringify(r.amenities)
      );
      roomIds.push(Number(res.lastInsertRowid));
    }

    // Yêu thích mẫu cho tài khoản User demo
    const insertFav = db.prepare('INSERT OR IGNORE INTO favorites (user_id, room_id) VALUES (?, ?)');
    insertFav.run(userId, roomIds[0]);
    insertFav.run(userId, roomIds[1]);

    // Hợp đồng đã thanh lý & đánh giá mẫu (FR-U14: mỗi hợp đồng 1 đánh giá 1-5 sao)
    // Phòng 1: đã có đánh giá 5 sao từ user demo
    const c1 = db.prepare(`
      INSERT INTO contracts (room_id, tenant_id, host_id, start_date, end_date, monthly_rent, deposit_amount, status, note, terminated_at)
      VALUES (?, ?, ?, '2025-06-01', '2026-06-01', 3800000, 3800000, 'TERMINATED', 'Hợp đồng cũ đã hoàn tất', datetime('now', '-30 days'))
    `).run(roomIds[0], userId, host1Id);

    db.prepare(`
      INSERT INTO room_reviews (room_id, user_id, contract_id, rating, comment)
      VALUES (?, ?, ?, 5, 'Phòng rất thoáng sáng, đúng như ảnh. Chủ trọ nhiệt tình, điện nước tính rõ ràng mỗi tháng.')
    `).run(roomIds[0], userId, Number(c1.lastInsertRowid));

    // Phòng 2: hợp đồng đã thanh lý nhưng CHƯA đánh giá — để User demo thử gửi đánh giá 1-5 sao ngay
    db.prepare(`
      INSERT INTO contracts (room_id, tenant_id, host_id, start_date, end_date, monthly_rent, deposit_amount, status, note, terminated_at)
      VALUES (?, ?, ?, '2025-09-01', '2026-09-01', 5500000, 5500000, 'TERMINATED', 'Hợp đồng mẫu sẵn sàng đánh giá', datetime('now', '-10 days'))
    `).run(roomIds[1], userId, host1Id);

    db.exec('COMMIT');
    return { seeded: true, roomsCount: roomIds.length };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

if (require.main === module) {
  const reset = process.argv.includes('--reset');
  const result = seedDatabase({ reset });
  console.log('Seed result:', result);
}

module.exports = { seedDatabase, ensureRoomSvgs };
