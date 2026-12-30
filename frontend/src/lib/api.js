const TOKEN_KEY = 'phongtro_token';

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function apiFetch(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  const authToken = token ?? getStoredToken();
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Yêu cầu thất bại.');
    err.status = res.status;
    err.code = data.code;
    err.data = data;
    throw err;
  }
  return data;
}

export async function apiUpload(path, formData) {
  const headers = {};
  const authToken = getStoredToken();
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(path, {
    method: 'POST',
    headers,
    credentials: 'include',
    body: formData,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Tải tệp thất bại.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export function formatVnd(amount) {
  if (amount === null || amount === undefined) return '0 đ';
  return `${Number(amount).toLocaleString('vi-VN')} đ`;
}

export function formatShortPrice(amount) {
  if (!amount) return '0đ';
  if (amount >= 1000000) {
    const m = amount / 1000000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)} triệu`;
  }
  if (amount >= 1000) {
    return `${Math.round(amount / 1000)}k`;
  }
  return `${amount}đ`;
}

export const AMENITY_LABELS = {
  wifi: 'Wi-Fi',
  ac: 'Điều hòa',
  loft: 'Gác xép',
  private_wc: 'WC riêng',
  parking: 'Giữ xe',
  washing_machine: 'Máy giặt',
  balcony: 'Ban công',
  free_hours: 'Giờ tự do',
  pet_friendly: 'Thú cưng',
  fridge: 'Tủ lạnh',
};

export const ROLE_LABELS = {
  USER: 'Người thuê',
  HOST: 'Chủ trọ',
  ADMIN: 'Quản trị viên',
};

export const LISTING_STATUS_META = {
  DRAFT: { label: 'Bản nháp', bg: '#f1f5f9', color: '#475569' },
  PENDING: { label: 'Chờ duyệt', bg: '#fef3c7', color: '#92400e' },
  APPROVED: { label: 'Đã duyệt', bg: '#d1fae5', color: '#065f46' },
  REJECTED: { label: 'Từ chối', bg: '#fee2e2', color: '#991b1b' },
  HIDDEN: { label: 'Đang ẩn', bg: '#e2e8f0', color: '#334155' },
};

export const ROOM_STATUS_META = {
  AVAILABLE: { label: 'Còn trống', bg: '#d1fae5', color: '#065f46' },
  RENTED: { label: 'Đã thuê', bg: '#dbeafe', color: '#1e40af' },
};

export const REQUEST_STATUS_META = {
  PENDING: { label: 'Chờ Host duyệt', bg: '#fef3c7', color: '#92400e' },
  APPROVED: { label: 'Đã duyệt', bg: '#d1fae5', color: '#065f46' },
  RESCHEDULED: { label: 'Đề xuất giờ khác', bg: '#e0f2fe', color: '#075985' },
  REJECTED: { label: 'Từ chối', bg: '#fee2e2', color: '#991b1b' },
  CANCELLED: { label: 'Đã hủy', bg: '#f1f5f9', color: '#64748b' },
};

export const CONTRACT_STATUS_META = {
  ACTIVE: { label: 'Đang hiệu lực', bg: '#d1fae5', color: '#065f46' },
  TERMINATED: { label: 'Đã thanh lý', bg: '#f1f5f9', color: '#475569' },
  EXPIRED: { label: 'Hết hạn', bg: '#fee2e2', color: '#991b1b' },
};
