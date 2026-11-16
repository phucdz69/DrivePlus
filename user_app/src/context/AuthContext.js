import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../services/supabaseClient';
import { getCurrentProfile, getMyProfile, signOut } from '../services/authService';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState('user');
  const [profile, setProfile] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Cập nhật state theo session của Supabase
  const applySession = async (session) => {
    if (!session) {
      setIsAuthenticated(false);
      setUserRole('user');
      setProfile(null);
      setIsLoading(false);
      return;
    }
    const { data } = await getMyProfile(session.user.id);
    setProfile(data ?? null);
    setUserRole(data?.role ?? 'user');
    setIsAuthenticated(true);
    setIsLoading(false);
  };

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      (async () => {
        const { data } = await getCurrentProfile();
        if (data) {
          setProfile(data);
          setUserRole(data.role || 'user');
          setIsAuthenticated(true);
        }
        setIsLoading(false);
      })();
      return;
    }

    // Chạy khi mở app (khôi phục session cũ), đăng nhập, đăng xuất
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // setTimeout để tránh gọi Supabase ngay bên trong callback (có thể bị treo)
      setTimeout(() => applySession(session), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Đọc lại profile từ database (gọi sau khi sửa hồ sơ)
  const refreshProfile = async () => {
    if (!profile?.id) return;
    const { data } = await getMyProfile(profile.id);
    if (data) setProfile(data);
  };

  // Tạm giữ mock login để các màn cũ chưa bị vỡ, sẽ bỏ sau
  const login = (role = 'user', nextProfile = null) => {
    setUserRole(role);
    setProfile(nextProfile || { id: 'local-user', full_name: 'Người dùng', email: '', role });
    setIsAuthenticated(true);
    setIsLoading(false);
  };

  const logout = async () => {
    await signOut();
    setIsAuthenticated(false);
    setUserRole('user');
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{ isAuthenticated, userRole, profile, isLoading, login, logout, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
};