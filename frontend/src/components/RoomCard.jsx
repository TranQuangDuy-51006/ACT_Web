import React from 'react';
import { BadgeCheck, Heart, MapPin, Star, Users, Zap } from 'lucide-react';
import { AMENITY_LABELS, formatShortPrice, formatVnd } from '../lib/api';

export default function RoomCard({ room, isFavorite, onToggleFavorite, onSelect }) {
  const handleFavClick = (e) => {
    e.stopPropagation();
    onToggleFavorite(room.id);
  };

  return (
    <article className="room-card">
      <div className="room-thumb-wrap" onClick={() => onSelect(room.id)}>
        <img src={room.thumbnailUrl} alt={room.title} className="room-thumb" loading="lazy" />

        <div className="room-badges-top">
          <span className="status-pill available">Còn trống</span>
          {room.host?.isVerifiedHost && (
            <span className="status-pill verified">
              <BadgeCheck size={13} />
              Đã xác minh
            </span>
          )}
        </div>

        <button
          type="button"
          className={`fav-btn ${isFavorite ? 'active' : ''}`}
          onClick={handleFavClick}
          aria-label={isFavorite ? 'Bỏ lưu phòng yêu thích' : 'Lưu phòng yêu thích'}
          title={isFavorite ? 'Bỏ lưu' : 'Lưu yêu thích'}
        >
          <Heart size={17} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="room-body">
        <div className="room-price-row">
          <div className="room-price">
            {formatVnd(room.price)} <span>/tháng</span>
          </div>
          <span className="room-area-tag">{room.areaM2} m²</span>
        </div>

        <h3 className="room-title" onClick={() => onSelect(room.id)}>
          {room.title}
        </h3>

        <div className="room-location">
          <MapPin size={14} style={{ flexShrink: 0, color: '#0f766e' }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {room.district} • {room.address}
          </span>
        </div>

        <div className="room-utilities">
          <Zap size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />
          Điện {formatShortPrice(room.electricityPrice)}/kWh • Nước {formatShortPrice(room.waterPrice)}/{room.waterUnit} • Cọc{' '}
          {formatShortPrice(room.deposit)}
        </div>

        <div className="room-amenities">
          <span className="amenity-tag">{room.roomTypeLabel}</span>
          {room.amenities.slice(0, 3).map((code) => (
            <span key={code} className="amenity-tag">
              {AMENITY_LABELS[code] || code}
            </span>
          ))}
          {room.amenities.length > 3 && (
            <span className="amenity-tag">+{room.amenities.length - 3}</span>
          )}
        </div>

        <div className="room-footer">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Users size={14} />
            Tối đa {room.maxOccupants} người
          </span>
          {room.reviewsCount > 0 ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, color: '#b45309' }}>
              <Star size={14} fill="#f59e0b" color="#f59e0b" />
              {room.averageRating.toFixed(1)} ({room.reviewsCount})
            </span>
          ) : (
            <span style={{ fontWeight: 600, color: '#0f172a' }}>{room.host?.fullName}</span>
          )}
        </div>
      </div>
    </article>
  );
}
