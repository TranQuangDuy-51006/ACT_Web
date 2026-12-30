import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [favoriteIds, setFavoriteIds] = useState(new Set());

  const loadFavorites = useCallback(async (hasUser) => {
    if (!hasUser) {
      setFavoriteIds(new Set());
      return;
    }
    try {
      const data = await apiFetch('/api/favorites');
      setFavoriteIds(new Set((data.items || []).map((r) => r.id)));
    } catch {
      setFavoriteIds(new Set());
    }
  }, []);

  const refreshMe = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setFavoriteIds(new Set());
      setLoading(false);
      return null;
    }
    try {
      const data = await apiFetch('/api/auth/me');
      setUser(data.user);
      await loadFavorites(true);
      return data.user;
    } catch {
      setStoredToken(null);
      setUser(null);
      setFavoriteIds(new Set());
      return null;
    } finally {
      setLoading(false);
    }
  }, [loadFavorites]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (identifier, password) => {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { identifier, password },
    });
    setStoredToken(data.token);
    setUser(data.user);
    await loadFavorites(true);
    return data;
  };

  const register = async (payload) => {
    return apiFetch('/api/auth/register', {
      method: 'POST',
      body: payload,
    });
  };

  const verifyEmail = async (email, code) => {
    const data = await apiFetch('/api/auth/verify-email', {
      method: 'POST',
      body: { email, code },
    });
    if (data.token) {
      setStoredToken(data.token);
      setUser(data.user);
      await loadFavorites(true);
    }
    return data;
  };

  const resendEmailOtp = async (email) => {
    return apiFetch('/api/auth/resend-email-otp', {
      method: 'POST',
      body: { email },
    });
  };

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network issues on logout
    }
    setStoredToken(null);
    setUser(null);
    setFavoriteIds(new Set());
  };

  const toggleFavorite = async (roomId) => {
    if (!user) {
      const err = new Error('Vui lòng đăng nhập để lưu phòng yêu thích.');
      err.code = 'AUTH_REQUIRED';
      throw err;
    }
    const currentlyFav = favoriteIds.has(roomId);
    if (currentlyFav) {
      await apiFetch(`/api/favorites/${roomId}`, { method: 'DELETE' });
      setFavoriteIds((prev) => {
        const next = new Set(prev);
        next.delete(roomId);
        return next;
      });
      return false;
    }
    await apiFetch(`/api/favorites/${roomId}`, { method: 'POST' });
    setFavoriteIds((prev) => new Set(prev).add(roomId));
    return true;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        favoriteIds,
        login,
        register,
        verifyEmail,
        resendEmailOtp,
        logout,
        refreshMe,
        toggleFavorite,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
