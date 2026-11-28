import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { supabase, isSupabaseConfigured, getSupabaseUnavailableError } from '../services/supabaseClient';
import { getMyDriverRecord, registerDriverProfile } from '../services/authService';
import { getErrorMessage } from '../utils/errors';

const AuthContext = createContext(undefined);

const BIOMETRIC_KEY = 'driver_biometrics_enabled';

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
  const [biometricSession, setBiometricSession] = useState(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [lastError, setLastError] = useState('');
  const biometricUnlocked = useRef(false);

  // Đăng xuất và xóa thiết lập sinh trắc học khi phiên không hợp lệ cho app tài xế.
  const rejectSession = async (reason) => {
    await supabase.auth.signOut();
    await AsyncStorage.removeItem(BIOMETRIC_KEY);
    throw reason;
  };

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;

    let mounted = true;
    let biometricRequired = false;
    let subscription;

    const initializeAuth = async () => {
      try {
        biometricRequired = (await AsyncStorage.getItem(BIOMETRIC_KEY)) === 'true';
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;

        if (biometricRequired && data.session) {
          setBiometricSession(data.session);
          setSession(null);
        } else if (data.session) {
          try {
            await assertApprovedDriver(data.session.user);
            if (mounted) setSession(data.session);
          } catch (profileError) {
            await supabase.auth.signOut();
            await AsyncStorage.removeItem(BIOMETRIC_KEY);
            if (mounted) setLastError(profileError.message);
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
          setBiometricSession(null);
          return;
        }
        // SIGNED_IN do signInWithPassword tự xử lý sau khi kiểm tra hồ sơ tài xế.
        if (!nextSession || event === 'SIGNED_IN') return;
        if (biometricRequired && !biometricUnlocked.current) {
          setBiometricSession(nextSession);
          setSession(null);
          return;
        }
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
      biometricRequired: Boolean(biometricSession),
      loading,
      authError: lastError,
      clearAuthError: () => setLastError(''),

      signInWithPassword: async ({ email, password }) => {
        setLastError('');
        setSession(null);
        if (!supabase) throw getSupabaseUnavailableError('Đăng nhập');
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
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
        biometricUnlocked.current = true;
        setBiometricSession(null);
        setSession(data.session);
        return data;
      },

      signOut: async () => {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
        await AsyncStorage.removeItem(BIOMETRIC_KEY);
      },

      enableBiometrics: () => AsyncStorage.setItem(BIOMETRIC_KEY, 'true'),
      disableBiometrics: () => AsyncStorage.removeItem(BIOMETRIC_KEY),

      authenticateBiometrically: async () => {
        const [hasHardware, isEnrolled] = await Promise.all([
          LocalAuthentication.hasHardwareAsync(),
          LocalAuthentication.isEnrolledAsync(),
        ]);
        if (!hasHardware || !isEnrolled) {
          throw new Error('Thiết bị chưa cài đặt vân tay hoặc Face ID.');
        }
        const result = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Xác thực tài xế DrivePlus',
          cancelLabel: 'Hủy',
        });
        if (!result.success) throw new Error('Xác thực sinh trắc học không thành công.');

        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        const restored = data.session || biometricSession;
        if (!restored) {
          throw new Error('Không tìm thấy phiên đăng nhập đã lưu. Vui lòng đăng nhập bằng mật khẩu.');
        }
        try {
          await assertApprovedDriver(restored.user);
        } catch (profileError) {
          await rejectSession(profileError);
        }
        biometricUnlocked.current = true;
        setSession(restored);
        setBiometricSession(null);
        return restored;
      },
    }),
    [biometricSession, lastError, loading, session],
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
