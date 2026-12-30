const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!process.env.SMTP_HOST) return null;

  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false') === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  return transporter;
}

/**
 * Gửi email. Nếu chưa cấu hình SMTP (môi trường dev), nội dung được ghi ra console.
 * Không ném lỗi ra ngoài để luồng đăng ký không bị gián đoạn; trả về { delivered }.
 */
async function sendMail({ to, subject, text, html }) {
  const tx = getTransporter();
  if (!tx) {
    if (process.env.NODE_ENV !== 'test') {
      console.log(`[EMAIL DEV] To: ${to} | Subject: ${subject}\n${text}`);
    }
    return { delivered: false, mode: 'console' };
  }

  try {
    await tx.sendMail({
      from: process.env.SMTP_FROM || 'AnCư Trọ <no-reply@ancutro.vn>',
      to,
      subject,
      text,
      html,
    });
    return { delivered: true, mode: 'smtp' };
  } catch (err) {
    console.error('[EMAIL] Gửi email thất bại:', err.message);
    return { delivered: false, mode: 'smtp_error' };
  }
}

function otpEmailTemplate({ fullName, code, purpose }) {
  const title = purpose === 'RESET' ? 'Mã đặt lại mật khẩu' : 'Mã xác thực tài khoản';
  const text = `Xin chào ${fullName},\n\n${title} AnCư Trọ của bạn là: ${code}\nMã có hiệu lực trong 10 phút. Không chia sẻ mã này cho bất kỳ ai.\n\nAnCư Trọ`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px">
      <h2 style="color:#0f766e;margin-top:0">AnCư Trọ</h2>
      <p>Xin chào <strong>${fullName}</strong>,</p>
      <p>${title} của bạn là:</p>
      <div style="font-size:28px;font-weight:800;letter-spacing:6px;color:#0f172a;background:#f0fdfa;padding:14px;text-align:center;border-radius:10px">${code}</div>
      <p style="color:#64748b;font-size:13px">Mã có hiệu lực trong 10 phút. Không chia sẻ mã này cho bất kỳ ai.</p>
    </div>`;
  return { subject: `[AnCư Trọ] ${title}`, text, html };
}

module.exports = { sendMail, otpEmailTemplate };
