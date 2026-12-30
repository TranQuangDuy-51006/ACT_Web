require('dotenv').config();
const { createApp } = require('./app');
const { seedDatabase } = require('./db/seed');

const PORT = Number(process.env.PORT || 4000);

// Tự động khởi tạo dữ liệu mẫu nếu CSDL còn trống
const seedStatus = seedDatabase({ reset: false });
if (seedStatus.seeded) {
  console.log(`Seeded database with ${seedStatus.roomsCount} sample rooms.`);
}

const app = createApp();
app.listen(PORT, () => {
  console.log(`PhongTro Backend API listening on http://localhost:${PORT}`);
});
