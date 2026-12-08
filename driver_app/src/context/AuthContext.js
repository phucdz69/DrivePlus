import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, isSupabaseConfigured, getSupabaseUnavailableError } from '../services/supabaseClient';
import { getMyDriverRecord, registerDriverProfile } from '../services/authService';
import { getErrorMessage } from '../utils/errors';

const AuthContext = createContext(undefined);

const LEGACY_BIOMETRIC_KEY = 'driver_biometrics_enabled';
export const REMEMBER_LOGIN_KEY = 'driver_remember_login';
export const REMEMBERED_EMAIL_KEY = 'driver_remembered_email';

const authError = (message, code) => Object.assign(new Error(message), { code });

// Chỉ tài khoản có hồ sơ tài xế đã được duyệt mới vào được app.
// Quyền thật (nhận chuyến, cập nhật vị trí) vẫn do RLS/RPC phía server kiểm tra.
const assertApprovedDriver = async (user) => {
  let { data, error } = await getMyDriverRecord(user.id);
  if (error) throw error;

  // Tài khoản đã đăng ký từ driver_app nhưng chưa tạo được hồ sơ tài xế (ví dụ lỗi mạng,
  // hoặc đăng ký khi bật Confirm email): tạo lại từ thông tin đã lưu lúc đăng ký.
  if (!data) {
    const meta = user.user_metadata ?? {};
    if (meta.requested_role === 'driver' && meta.national_id && meta.vehicle_type) {
      const created = await registerDriverProfile({
        nationalId: meta.national_id,
        vehicleType: meta.vehicle_type,
        vehiclePlate: meta.vehicle_plate,
        vehicleMake: meta.vehicle_make,
        vehicleModel: meta.vehicle_model,
        licenseClass: meta.license_class,
      });
      if (created.error) {
        throw authError(getErrorMessage(created.error, created.error.message), 'REGISTER_FAILED');
      }
      ({ data, error } = await getMyDriverRecord(user.id));
      if (error) throw error;
    }
  }

  if (!data) throw authError('Tài khoản này không phải là tài xế.', 'NOT_DRIVER');
  if (data.status === 'pending') {
    throw authError('Hồ sơ của bạn đang chờ DrivePlus duyệt. Vui lòng quay lại sau.', 'DRIVER_PENDING_APPROVAL');
  }
  if (data.status !== 'approved') {
    throw authError('Hồ sơ tài xế đang bị tạm khóa. Vui lòng liên hệ DrivePlus.', 'DRIVER_NOT_APPROVED');
  }
  return data;
};

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [lastError, setLastError] = useState('');

  // Đăng xuất khi phiên không hợp lệ cho app tài xế.
  const rejectSession = async (reason) => {
    await supabase.auth.signOut();
    throw reason;
  };

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;

    let mounted = true;
    let subscription;

    const initializeAuth = async () => {
      try {
        AsyncStorage.removeItem(LEGACY_BIOMETRIC_KEY).catch(() => {});
        const rememberPref = await AsyncStorage.getItem(REMEMBER_LOGIN_KEY);
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;

        if (data.session) {
          if (rememberPref === 'false') {
            await supabase.auth.signOut();
          } else {
            try {
              await assertApprovedDriver(data.session.user);
              if (mounted) setSession(data.session);
            } catch (profileError) {
              await supabase.auth.signOut();
              if (mounted) setLastError(profileError.message);
            }
          }
        }
      } catch (error) {
        console.warn('Không khôi phục được phiên đăng nhập.', error.message);
        if (mounted) setLastError(error.message);
      } finally {
        if (mounted) setLoading(false);
      }

      if (!mounted) return;
      const listener = supabase.auth.onAuthStateChange((event, nextSession) => {
        if (!mounted) return;
        if (event === 'SIGNED_OUT') {
          setSession(null);
          return;
        }
        // SIGNED_IN do signInWithPassword tự xử lý sau khi kiểm tra hồ sơ tài xế.
        if (!nextSession || event === 'SIGNED_IN') return;
        if (event === 'TOKEN_REFRESHED') setSession(nextSession);
      });
      subscription = listener.data.subscription;
    };

    initializeAuth();

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      isAuthenticated: Boolean(session?.user),
      loading,
      authError: lastError,
      clearAuthError: () => setLastError(''),

      signInWithPassword: async ({ email, password, remember = true }) => {
        setLastError('');
        setSession(null);
        if (!supabase) throw getSupabaseUnavailableError('Đăng nhập');
        const trimmedEmail = email.trim();
        const { data, error } = await supabase.auth.signInWithPassword({ email: trimmedEmail, password });
        if (error) {
          setLastError(error.message);
          throw error;
        }
        try {
          await assertApprovedDriver(data.user);
        } catch (profileError) {
          try {
            await rejectSession(profileError);
          } catch (rejection) {
            setLastError(rejection.message);
            throw rejection;
          }
        }
        await AsyncStorage.setItem(REMEMBER_LOGIN_KEY, remember ? 'true' : 'false');
        if (remember) {
          await AsyncStorage.setItem(REMEMBERED_EMAIL_KEY, trimmedEmail);
        } else {
          await AsyncStorage.removeItem(REMEMBERED_EMAIL_KEY);
        }
        setSession(data.session);
        return data;
      },

      signOut: async () => {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      },
    }),
    [lastError, loading, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
};
