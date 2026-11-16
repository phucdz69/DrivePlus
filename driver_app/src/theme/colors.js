// Bảng màu DrivePlus (gom từ các file *.styles.js của user_app để hai app đồng bộ).
export const colors = {
  // Xanh thương hiệu
  velocityBlue: '#0047FF', // CTA chính (nút "Đặt xe ngay" của user_app)
  blue600: '#2563EB', // tab đang chọn, link, tuyến đường trên bản đồ
  blue700: '#1D4ED8', // nút ở màn đăng nhập/đăng ký
  blue800: '#1E40AF',
  blue50: '#EFF6FF',
  blue100: '#DBEAFE',
  blue200: '#BFDBFE',

  // Trung tính (Tailwind slate)
  slate900: '#0F172A',
  slate800: '#1E293B',
  slate700: '#334155',
  slate600: '#475569',
  slate500: '#64748B',
  slate400: '#94A3B8',
  slate300: '#CBD5E1',
  slate200: '#E2E8F0',
  slate100: '#F1F5F9',
  slate50: '#F8FAFC',
  white: '#FFFFFF',

  // Trung tính (Tailwind gray, dùng ở màn auth/card)
  gray900: '#111827',
  gray800: '#1F2937',
  gray700: '#374151',
  gray500: '#6B7280',
  gray400: '#9CA3AF',
  gray300: '#D1D5DB',
  gray200: '#E5E7EB',
  gray100: '#F3F4F6',
  gray50: '#F9FAFB',

  // Trạng thái
  success: '#16A34A',
  successBg: '#DCFCE7',
  warning: '#D97706',
  warningBg: '#FEF3C7',
  amber: '#F59E0B',
  danger: '#DC2626',
  dangerBg: '#FEE2E2',
  dangerBorder: '#FCA5A5',
  violet: '#7C3AED',
  violetBg: '#EDE9FE',
  orange: '#EA580C',

  overlay: 'rgba(0,0,0,0.4)',
};

// Bí danh cho các màn hình cũ (Login, Register, Support, Notification) chưa tách style sang token.
// Khi chuyển từng màn sang `colors`, hãy bỏ dần bí danh này.
export const driverColors = {
  primary: colors.velocityBlue,
  primaryDark: colors.blue800,
  primaryLight: colors.blue50,
  background: colors.slate50,
  surface: colors.white,
  border: colors.gray200,
  text: colors.gray900,
  textSecondary: colors.slate600,
  muted: colors.gray400,
  success: colors.success,
  danger: colors.danger,
};
