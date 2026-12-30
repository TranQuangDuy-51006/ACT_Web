import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BadgeCheck,
  CalendarCheck,
  Check,
  CheckCircle2,
  Droplets,
  Edit3,
  Heart,
  Lock,
  MapPin,
  Phone,
  ShieldAlert,
  Star,
  Users,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { AMENITY_LABELS, apiFetch, formatVnd } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const STAR_LABELS = {
  1: '1 sao — Rất tệ',
  2: '2 sao — Tệ',
  3: '3 sao — Bình thường',
  4: '4 sao — Tốt',
  5: '5 sao — Tuyệt vời',
};

function FieldError({ message }) {
  if (!message) return null;
  return (
    <div className="field-error" role="alert">
      <AlertCircle size={13} style={{ flexShrink: 0 }} />
      <span>{message}</span>
    </div>
  );
}

export default function RoomDetailModal({ roomId, onClose, onToggleFavorite }) {
  const { user, favoriteIds } = useAuth();
  const { showToast } = useToast();
  const [room, setRoom] = useState(null);
  const [activeImg, setActiveImg] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // F08: Form đặt lịch xem phòng / xin thuê
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestType, setRequestType] = useState('VIEWING');
  const [proposedDatetime, setProposedDatetime] = useState('');
  const [moveInDate, setMoveInDate] = useState('');
  const [note, setNote] = useState('');
  const [reqFieldErrors, setReqFieldErrors] = useState({});
  const [submittingReq, setSubmittingReq] = useState(false);
  const [reqSuccess, setReqSuccess] = useState('');
  const [reqError, setReqError] = useState('');

  // F16: Đánh giá phòng trọ 1–5 sao
  const [reviewsData, setReviewsData] = useState({
    items: [],
    summary: { averageRating: 0, totalReviews: 0, distribution: {} },
    eligibility: { canReview: false, reason: '', eligibleContractId: null, existingReview: null },
  });
  const [reviewRating, setReviewRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewErrors, setReviewErrors] = useState({});
  const [editingReviewId, setEditingReviewId] = useState(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadReviews = useCallback(async (id) => {
    try {
      const data = await apiFetch(`/api/reviews/room/${id}`);
      setReviewsData(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    setShowRequestForm(false);
    setReqSuccess('');
    setReqError('');
    setReqFieldErrors({});
    setReviewRating(0);
    setReviewComment('');
    setReviewErrors({});
    setEditingReviewId(null);
    setActiveImg(0);

    Promise.all([apiFetch(`/api/rooms/${roomId}`), apiFetch(`/api/reviews/room/${roomId}`)])
      .then(([roomRes, revRes]) => {
        if (!cancelled) {
          setRoom(roomRes.room);
          setReviewsData(revRes);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [roomId, user]);

  if (!roomId) return null;

  const isFav = favoriteIds.has(roomId);
  const isOwnRoom = Boolean(user && room && user.id === room.host?.id);

  const handleOpenRequest = () => {
    setReqError('');
    setReqSuccess('');
    setReqFieldErrors({});
    if (!user) {
      setReqError('Vui lòng đăng nhập tài khoản để đặt lịch xem phòng hoặc gửi yêu cầu thuê.');
      return;
    }
    setShowRequestForm((v) => !v);
  };

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    setReqError('');
    setReqSuccess('');
    const errs = {};
    if (requestType === 'VIEWING' && !proposedDatetime) {
      errs.proposedDatetime = 'Vui lòng chọn ngày giờ dự kiến xem phòng.';
    }
    if (requestType === 'RENTAL' && !moveInDate) {
      errs.moveInDate = 'Vui lòng chọn ngày dự kiến dọn vào.';
    }
    if (Object.keys(errs).length > 0) {
      setReqFieldErrors(errs);
      return;
    }
    setReqFieldErrors({});
    setSubmittingReq(true);
    try {
      const res = await apiFetch('/api/requests', {
        method: 'POST',
        body: {
          roomId: room.id,
          requestType,
          proposedDatetime: requestType === 'VIEWING' ? proposedDatetime : undefined,
          moveInDate: requestType === 'RENTAL' ? moveInDate : undefined,
          note,
        },
      });
      setReqSuccess(res.message);
      showToast({ type: 'success', title: 'Đã gửi yêu cầu', message: res.message });
      setShowRequestForm(false);
      setNote('');
    } catch (err) {
      setReqError(err.message);
      showToast({ type: 'error', title: 'Gửi yêu cầu thất bại', message: err.message });
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!reviewRating || reviewRating < 1 || reviewRating > 5) {
      errs.rating = 'Vui lòng chọn số sao đánh giá (1 đến 5 sao).';
    }
    if (reviewComment.trim().length < 5) {
      errs.comment = 'Vui lòng nhập nhận xét tối thiểu 5 ký tự.';
    }
    if (Object.keys(errs).length > 0) {
      setReviewErrors(errs);
      return;
    }

    setReviewErrors({});
    setSubmittingReview(true);
    try {
      const res = editingReviewId
        ? await apiFetch(`/api/reviews/${editingReviewId}`, {
            method: 'PATCH',
            body: { rating: reviewRating, comment: reviewComment.trim() },
          })
        : await apiFetch(`/api/reviews/room/${roomId}`, {
            method: 'POST',
            body: { rating: reviewRating, comment: reviewComment.trim() },
          });

      showToast({ type: 'success', title: 'Đánh giá phòng trọ', message: res.message });
      setReviewRating(0);
      setReviewComment('');
      setEditingReviewId(null);
      await loadReviews(roomId);
    } catch (err) {
      if (err.data?.fieldErrors) setReviewErrors(err.data.fieldErrors);
      showToast({ type: 'error', title: 'Không thể gửi đánh giá', message: err.message });
    } finally {
      setSubmittingReview(false);
    }
  };

  const startEditReview = (rev) => {
    setEditingReviewId(rev.id);
    setReviewRating(rev.rating);
    setReviewComment(rev.comment);
    setReviewErrors({});
  };

  const { summary, eligibility, items: reviewItems } = reviewsData;
  const showReviewForm = Boolean(eligibility.canReview || editingReviewId);

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top-bar">
          <button type="button" className="modal-close" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        {loading && (
          <div style={{ padding: 48, textAlign: 'center', color: '#64748b' }}>
            Đang tải thông tin phòng...
          </div>
        )}

        {error && !loading && (
          <div style={{ padding: 28 }}>
            <div className="alert alert-error">{error}</div>
          </div>
        )}

        {room && !loading && (
          <div className="modal-body-pad">
            <div style={{ borderRadius: 14, overflow: 'hidden', background: '#f1f5f9', marginBottom: 12 }}>
              <img
                src={(room.images && room.images[activeImg]) || room.thumbnailUrl}
                alt={room.title}
                style={{ width: '100%', maxHeight: 340, objectFit: 'cover', display: 'block' }}
              />
            </div>

            {room.images && room.images.length > 1 && (
              <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
                {room.images.map((img, idx) => (
                  <button
                    key={img + idx}
                    type="button"
                    onClick={() => setActiveImg(idx)}
                    style={{
                      padding: 0,
                      borderRadius: 8,
                      overflow: 'hidden',
                      border: idx === activeImg ? '2px solid #0f766e' : '2px solid transparent',
                      width: 76,
                      height: 52,
                    }}
                  >
                    <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10, alignItems: 'center' }}>
              <span className="status-pill available">Còn trống</span>
              <span className="amenity-tag">{room.roomTypeLabel}</span>
              {room.host?.isVerifiedHost && (
                <span className="status-pill verified" style={{ border: '1px solid #99f6e4' }}>
                  <BadgeCheck size={14} /> Chủ trọ đã xác minh
                </span>
              )}
              {summary.totalReviews > 0 && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '3px 9px',
                    borderRadius: 999,
                    background: '#fef3c7',
                    color: '#92400e',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                  }}
                >
                  <Star size={13} fill="#f59e0b" color="#f59e0b" />
                  {summary.averageRating.toFixed(1)} ({summary.totalReviews} đánh giá)
                </span>
              )}
            </div>

            <h2 style={{ margin: '0 0 8px', fontSize: '1.32rem', lineHeight: 1.35 }}>{room.title}</h2>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#475569', fontSize: '0.92rem', marginBottom: 16 }}>
              <MapPin size={16} color="#0f766e" />
              <span>
                {room.address}, {room.district}, {room.city}
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                gap: 10,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: 14,
                marginBottom: 18,
              }}
            >
              <div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Giá thuê / tháng</div>
                <div style={{ fontWeight: 800, fontSize: '1.08rem', color: '#0f766e' }}>{formatVnd(room.price)}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Tiền cọc</div>
                <div style={{ fontWeight: 700 }}>{formatVnd(room.deposit)}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Diện tích</div>
                <div style={{ fontWeight: 700 }}>{room.areaM2} m²</div>
              </div>
              <div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Ở tối đa</div>
                <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Users size={14} /> {room.maxOccupants} người
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Đơn giá điện</div>
                <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Zap size={14} color="#d97706" /> {formatVnd(room.electricityPrice)}/kWh
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Đơn giá nước</div>
                <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Droplets size={14} color="#0284c7" /> {formatVnd(room.waterPrice)}/{room.waterUnit}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Internet / Wifi</div>
                <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Wifi size={14} color="#0f766e" /> {room.internetPrice === 0 ? 'Miễn phí' : formatVnd(room.internetPrice)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Giữ xe</div>
                <div style={{ fontWeight: 600 }}>
                  {room.parkingPrice === 0 ? 'Miễn phí' : `${formatVnd(room.parkingPrice)}/tháng`}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 18 }}>
              <h3 style={{ fontSize: '0.96rem', margin: '0 0 8px' }}>Mô tả chi tiết</h3>
              <p style={{ margin: 0, color: '#334155', fontSize: '0.92rem', lineHeight: 1.65 }}>
                {room.description}
              </p>
            </div>

            <div style={{ marginBottom: 20 }}>
              <h3 style={{ fontSize: '0.96rem', margin: '0 0 8px' }}>Tiện nghi có sẵn</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {room.amenities.map((code) => (
                  <span
                    key={code}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '5px 11px',
                      borderRadius: 999,
                      background: '#f0fdfa',
                      border: '1px solid #99f6e4',
                      color: '#115e59',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                    }}
                  >
                    <Check size={13} />
                    {AMENITY_LABELS[code] || code}
                  </span>
                ))}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                padding: 16,
                borderRadius: 14,
                border: '1px solid #e2e8f0',
                background: '#f8fafc',
              }}
            >
              <div>
                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Chủ trọ đăng tin</div>
                <div style={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  {room.host?.fullName}
                  {room.host?.isVerifiedHost && <BadgeCheck size={16} color="#0f766e" />}
                </div>
                <div style={{ fontSize: '0.88rem', color: '#334155', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Phone size={14} color="#0f766e" />
                  <span>{room.host?.phone}</span>
                  {room.host?.phoneMasked && (
                    <Link to="/login" style={{ color: '#0f766e', fontWeight: 600, fontSize: '0.82rem' }}>
                      (<Lock size={11} style={{ verticalAlign: '-1px' }} /> Đăng nhập để xem đầy đủ)
                    </Link>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button type="button" className="btn btn-outline" onClick={() => onToggleFavorite(room.id)}>
                  <Heart size={16} fill={isFav ? '#e11d48' : 'none'} color={isFav ? '#e11d48' : 'currentColor'} />
                  {isFav ? 'Đã lưu' : 'Lưu yêu thích'}
                </button>
                {!isOwnRoom && (
                  <button type="button" className="btn btn-primary" onClick={handleOpenRequest}>
                    <CalendarCheck size={16} />
                    Đặt lịch xem / Xin thuê
                  </button>
                )}
              </div>
            </div>

            {reqError && (
              <div className="alert alert-error" style={{ marginTop: 14, marginBottom: 0 }}>
                <ShieldAlert size={18} style={{ flexShrink: 0 }} />
                <div>
                  {reqError}{' '}
                  {!user ? (
                    <Link to="/login" style={{ fontWeight: 700, textDecoration: 'underline' }}>
                      Đăng nhập ngay
                    </Link>
                  ) : (
                    <Link to="/requests" style={{ fontWeight: 700, textDecoration: 'underline' }}>
                      Xem lịch hẹn của tôi
                    </Link>
                  )}
                </div>
              </div>
            )}

            {reqSuccess && (
              <div className="alert alert-success" style={{ marginTop: 14, marginBottom: 0 }}>
                <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                <div>
                  {reqSuccess}{' '}
                  <Link to="/requests" style={{ fontWeight: 700, textDecoration: 'underline' }}>
                    Theo dõi trạng thái tại đây
                  </Link>
                </div>
              </div>
            )}

            {showRequestForm && user && !isOwnRoom && (
              <form
                onSubmit={handleSubmitRequest}
                noValidate
                style={{
                  marginTop: 16,
                  padding: 18,
                  borderRadius: 14,
                  border: '1px solid #99f6e4',
                  background: '#f0fdfa',
                }}
              >
                <h3 style={{ margin: '0 0 12px', fontSize: '1rem', color: '#115e59' }}>
                  Gửi yêu cầu tới Chủ trọ
                </h3>

                <div className="role-selector" style={{ marginBottom: 14 }}>
                  <button
                    type="button"
                    className={`role-card ${requestType === 'VIEWING' ? 'active' : ''}`}
                    onClick={() => {
                      setRequestType('VIEWING');
                      setReqFieldErrors({});
                    }}
                  >
                    <div className="role-card-title">Đặt lịch xem phòng</div>
                    <div className="role-card-desc">Hẹn ngày giờ qua xem phòng trực tiếp.</div>
                  </button>
                  <button
                    type="button"
                    className={`role-card ${requestType === 'RENTAL' ? 'active' : ''}`}
                    onClick={() => {
                      setRequestType('RENTAL');
                      setReqFieldErrors({});
                    }}
                  >
                    <div className="role-card-title">Xin thuê trực tiếp</div>
                    <div className="role-card-desc">Gửi đề nghị thuê và ngày dự kiến dọn vào.</div>
                  </button>
                </div>

                {requestType === 'VIEWING' ? (
                  <div className="form-field">
                    <label className="form-label" htmlFor="req-datetime">
                      Ngày giờ dự kiến xem phòng *
                    </label>
                    <input
                      id="req-datetime"
                      type="datetime-local"
                      className={`input-control ${reqFieldErrors.proposedDatetime ? 'input-error' : ''}`}
                      value={proposedDatetime}
                      onChange={(e) => {
                        setProposedDatetime(e.target.value);
                        setReqFieldErrors((p) => ({ ...p, proposedDatetime: undefined }));
                      }}
                    />
                    <FieldError message={reqFieldErrors.proposedDatetime} />
                  </div>
                ) : (
                  <div className="form-field">
                    <label className="form-label" htmlFor="req-movein">
                      Ngày dự kiến dọn vào *
                    </label>
                    <input
                      id="req-movein"
                      type="date"
                      className={`input-control ${reqFieldErrors.moveInDate ? 'input-error' : ''}`}
                      value={moveInDate}
                      onChange={(e) => {
                        setMoveInDate(e.target.value);
                        setReqFieldErrors((p) => ({ ...p, moveInDate: undefined }));
                      }}
                    />
                    <FieldError message={reqFieldErrors.moveInDate} />
                  </div>
                )}

                <div className="form-field">
                  <label className="form-label" htmlFor="req-note">
                    Lời nhắn cho Chủ trọ
                  </label>
                  <textarea
                    id="req-note"
                    rows={2}
                    className="input-control"
                    placeholder="VD: Mình ở 1 người, đi làm giờ hành chính, muốn xem phòng chiều thứ 7..."
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowRequestForm(false)}>
                    Hủy
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={submittingReq}>
                    {submittingReq ? 'Đang gửi...' : 'Gửi yêu cầu'}
                  </button>
                </div>
              </form>
            )}

            {/* PHẦN ĐÁNH GIÁ PHÒNG TRỌ 1–5 SAO (FR-U14, BR-02, AC-02) */}
            <section style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid #e2e8f0' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Star size={18} fill="#f59e0b" color="#f59e0b" />
                Đánh giá phòng trọ (1–5 sao)
              </h3>

              <div className="review-summary-box">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ fontSize: '2rem', fontWeight: 800, color: '#b45309', lineHeight: 1 }}>
                    {summary.totalReviews > 0 ? summary.averageRating.toFixed(1) : '—'}
                  </div>
                  <div>
                    <div className="star-rating-row" aria-label={`Trung bình ${summary.averageRating} trên 5 sao`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          size={16}
                          fill={n <= Math.round(summary.averageRating) ? '#f59e0b' : 'none'}
                          color={n <= Math.round(summary.averageRating) ? '#f59e0b' : '#cbd5e1'}
                        />
                      ))}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#78350f', marginTop: 2 }}>
                      {summary.totalReviews > 0
                        ? `Dựa trên ${summary.totalReviews} đánh giá đã xác thực thuê`
                        : 'Chưa có đánh giá nào cho phòng này'}
                    </div>
                  </div>
                </div>

                {!showReviewForm && (
                  <div style={{ fontSize: '0.82rem', color: '#92400e', maxWidth: 340 }}>
                    {eligibility.reason}
                  </div>
                )}
              </div>

              {/* Form viết / sửa đánh giá 1-5 sao */}
              {showReviewForm ? (
                <form
                  onSubmit={handleSubmitReview}
                  noValidate
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    marginBottom: 16,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', marginBottom: 10 }}>
                    {editingReviewId ? 'Chỉnh sửa đánh giá của bạn (trong vòng 7 ngày)' : 'Viết đánh giá của bạn'}
                  </div>

                  <div className="form-field">
                    <span className="form-label">Chọn mức sao (1–5 sao) *</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div className="star-rating-row" role="radiogroup" aria-label="Chọn số sao">
                        {[1, 2, 3, 4, 5].map((n) => {
                          const active = n <= (hoverRating || reviewRating);
                          return (
                            <button
                              key={n}
                              type="button"
                              className={`star-btn ${active ? 'filled' : ''}`}
                              aria-label={`${n} sao`}
                              onMouseEnter={() => setHoverRating(n)}
                              onMouseLeave={() => setHoverRating(0)}
                              onClick={() => {
                                setReviewRating(n);
                                setReviewErrors((p) => ({ ...p, rating: undefined }));
                              }}
                            >
                              <Star size={24} fill={active ? '#f59e0b' : 'none'} />
                            </button>
                          );
                        })}
                      </div>
                      {(hoverRating || reviewRating) > 0 && (
                        <span style={{ fontSize: '0.84rem', fontWeight: 600, color: '#b45309' }}>
                          {STAR_LABELS[hoverRating || reviewRating]}
                        </span>
                      )}
                    </div>
                    <FieldError message={reviewErrors.rating} />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="rev-comment">
                      Nhận xét chi tiết *
                    </label>
                    <textarea
                      id="rev-comment"
                      rows={3}
                      className={`input-control ${reviewErrors.comment ? 'input-error' : ''}`}
                      placeholder="Chia sẻ trải nghiệm thực tế về phòng, an ninh, điện nước và chủ trọ..."
                      value={reviewComment}
                      onChange={(e) => {
                        setReviewComment(e.target.value);
                        setReviewErrors((p) => ({ ...p, comment: undefined }));
                      }}
                    />
                    <FieldError message={reviewErrors.comment} />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    {editingReviewId && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => {
                          setEditingReviewId(null);
                          setReviewRating(0);
                          setReviewComment('');
                          setReviewErrors({});
                        }}
                      >
                        Hủy sửa
                      </button>
                    )}
                    <button type="submit" className="btn btn-primary btn-sm" disabled={submittingReview}>
                      {submittingReview ? 'Đang gửi...' : editingReviewId ? 'Lưu chỉnh sửa' : 'Gửi đánh giá'}
                    </button>
                  </div>
                </form>
              ) : (
                <div style={{ marginBottom: 16 }}>
                  <button type="button" className="btn btn-outline btn-sm" disabled title={eligibility.reason}>
                    <Star size={14} />
                    Viết đánh giá (Yêu cầu có hợp đồng thuê)
                  </button>
                </div>
              )}

              {/* Danh sách đánh giá */}
              {reviewItems.length > 0 && (
                <div style={{ display: 'grid', gap: 10 }}>
                  {reviewItems.map((rev) => (
                    <div key={rev.id} className="review-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <div>
                          <strong style={{ fontSize: '0.92rem' }}>{rev.author?.fullName}</strong>
                          <span style={{ fontSize: '0.78rem', color: '#64748b', marginLeft: 8 }}>
                            {rev.createdAt?.slice(0, 10)}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="star-rating-row">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                size={14}
                                fill={n <= rev.rating ? '#f59e0b' : 'none'}
                                color={n <= rev.rating ? '#f59e0b' : '#cbd5e1'}
                              />
                            ))}
                          </span>
                          {rev.canEdit && editingReviewId !== rev.id && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '2px 8px', fontSize: '0.78rem' }}
                              onClick={() => startEditReview(rev)}
                            >
                              <Edit3 size={13} />
                              Sửa
                            </button>
                          )}
                        </div>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.88rem', color: '#334155', lineHeight: 1.55 }}>
                        {rev.comment}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
