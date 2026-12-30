import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  Heart,
  Home,
  LogIn,
  LogOut,
  Menu,
  ShieldCheck,
  UserPlus,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ROLE_LABELS } from '../lib/api';

export default function Navbar() {
  const { user, favoriteIds, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!logoutConfirmOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !loggingOut) setLogoutConfirmOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [logoutConfirmOpen, loggingOut]);

  const requestLogout = () => {
    setMenuOpen(false);
    setLogoutConfirmOpen(true);
  };

  const confirmLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      setLogoutConfirmOpen(false);
      showToast({
        type: 'info',
        title: 'Đã đăng xuất',
        message: 'Bạn đã đăng xuất khỏi tài khoản thành công.',
      });
      navigate('/');
    } finally {
      setLoggingOut(false);
    }
  };

  const closeMenu = () => setMenuOpen(false);

  const initials = user?.fullName
    ? user.fullName
        .split(' ')
        .slice(-2)
        .map((p) => p[0])
        .join('')
        .toUpperCase()
    : 'U';

  return (
    <>
      <header className="navbar">
        <div className="container navbar-inner">
          <Link to="/" className="brand-link" onClick={closeMenu}>
            <span className="brand-mark">
              <Home size={19} />
            </span>
            <span>AnCư Trọ</span>
          </Link>

          <nav className="nav-links" aria-label="Điều hướng chính">
            <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Home size={16} />
              Trang chủ
            </NavLink>

            <NavLink to="/favorites" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Heart size={16} />
              Đã lưu
              {user && favoriteIds.size > 0 && <span className="badge-count">{favoriteIds.size}</span>}
            </NavLink>

            {user && (
              <NavLink to="/requests" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <CalendarClock size={16} />
                Lịch hẹn & HĐ
              </NavLink>
            )}

            {user?.role === 'USER' && (
              <NavLink to="/become-host" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <Building2 size={16} />
                Đăng ký Chủ trọ
              </NavLink>
            )}

            {user?.role === 'HOST' && (
              <NavLink to="/host" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <Building2 size={16} />
                Kênh Chủ trọ
              </NavLink>
            )}

            {user?.role === 'ADMIN' && (
              <NavLink to="/admin" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <ShieldCheck size={16} />
                Quản trị
              </NavLink>
            )}
          </nav>

          <div className="nav-actions">
            {!user ? (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm" onClick={closeMenu}>
                  <LogIn size={16} />
                  Đăng nhập
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm" onClick={closeMenu}>
                  <UserPlus size={16} />
                  Đăng ký
                </Link>
              </>
            ) : (
              <>
                <Link to="/profile" className="user-pill" title="Hồ sơ cá nhân" onClick={closeMenu}>
                  <span className="user-avatar">{initials}</span>
                  <span className="user-pill-name">{user.fullName}</span>
                  <span className={`role-chip ${user.role}`}>{ROLE_LABELS[user.role] || user.role}</span>
                </Link>
                <Link to="/profile" className="btn btn-ghost btn-sm nav-profile-icon" title="Hồ sơ cá nhân" onClick={closeMenu}>
                  <User size={16} />
                </Link>
                <button type="button" onClick={requestLogout} className="btn btn-outline btn-sm nav-profile-icon">
                  <LogOut size={15} />
                  Đăng xuất
                </button>
              </>
            )}

            <button
              type="button"
              className="mobile-menu-btn"
              aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Navigation Drawer */}
        <div className={`mobile-drawer ${menuOpen ? 'open' : ''}`}>
          <div className="mobile-drawer-links">
            <NavLink to="/" end onClick={closeMenu} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Home size={16} />
              Trang chủ
            </NavLink>

            <NavLink to="/favorites" onClick={closeMenu} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Heart size={16} />
              Phòng đã lưu
              {user && favoriteIds.size > 0 && <span className="badge-count">{favoriteIds.size}</span>}
            </NavLink>

            {user && (
              <NavLink to="/requests" onClick={closeMenu} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <CalendarClock size={16} />
                Lịch hẹn & Hợp đồng
              </NavLink>
            )}

            {user?.role === 'USER' && (
              <NavLink to="/become-host" onClick={closeMenu} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <Building2 size={16} />
                Đăng ký làm Chủ trọ
              </NavLink>
            )}

            {user?.role === 'HOST' && (
              <NavLink to="/host" onClick={closeMenu} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <Building2 size={16} />
                Kênh Chủ trọ
              </NavLink>
            )}

            {user?.role === 'ADMIN' && (
              <NavLink to="/admin" onClick={closeMenu} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <ShieldCheck size={16} />
                Quản trị
              </NavLink>
            )}

            {user && (
              <NavLink to="/profile" onClick={closeMenu} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <User size={16} />
                Hồ sơ cá nhân ({user.fullName})
              </NavLink>
            )}
          </div>

          {user && (
            <div className="mobile-drawer-user">
              <span className={`role-chip ${user.role}`}>{ROLE_LABELS[user.role] || user.role}</span>
              <button type="button" onClick={requestLogout} className="btn btn-outline btn-sm">
                <LogOut size={15} />
                Đăng xuất
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Modal xác nhận đăng xuất */}
      {logoutConfirmOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-confirm-title"
          onClick={() => !loggingOut && setLogoutConfirmOpen(false)}
        >
          <div
            className="modal-card confirm-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="confirm-modal-header">
              <span className="confirm-modal-icon">
                <LogOut size={20} />
              </span>
              <div>
                <h2 id="logout-confirm-title" className="confirm-modal-title">
                  Xác nhận đăng xuất
                </h2>
                <p className="confirm-modal-desc">
                  Bạn có chắc chắn muốn đăng xuất khỏi tài khoản{' '}
                  <strong>{user?.fullName}</strong> không?
                </p>
              </div>
            </div>

            <div className="confirm-modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                disabled={loggingOut}
                onClick={() => setLogoutConfirmOpen(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={loggingOut}
                onClick={confirmLogout}
              >
                <LogOut size={16} />
                {loggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
