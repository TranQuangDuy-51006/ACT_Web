const path = require('path');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const authRoutes = require('./routes/auth');
const roomRoutes = require('./routes/rooms');
const favoriteRoutes = require('./routes/favorites');
const uploadRoutes = require('./routes/uploads');
const hostRoutes = require('./routes/host');
const adminRoutes = require('./routes/admin');
const requestRoutes = require('./routes/requests');
const contractRoutes = require('./routes/contracts');
const hostApplicationRoutes = require('./routes/hostApplications');
const reviewRoutes = require('./routes/reviews');

function createApp() {
  const app = express();

  const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
  app.use(
    cors({
      origin: [clientOrigin, 'http://127.0.0.1:5173'],
      credentials: true,
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Phục vụ ảnh phòng mẫu & upload cục bộ
  app.use('/images', express.static(path.resolve(__dirname, '../public/images')));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'phongtro-backend' });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/rooms', roomRoutes);
  app.use('/api/favorites', favoriteRoutes);
  app.use('/api/uploads', uploadRoutes);
  app.use('/api/host', hostRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/requests', requestRoutes);
  app.use('/api/contracts', contractRoutes);
  app.use('/api/host-applications', hostApplicationRoutes);
  app.use('/api/reviews', reviewRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Không tìm thấy endpoint yêu cầu.' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Đã có lỗi hệ thống xảy ra.' });
  });

  return app;
}

module.exports = { createApp };
