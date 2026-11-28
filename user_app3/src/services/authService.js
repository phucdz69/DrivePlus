import { supabase } from './supabaseClient';

// Đăng nhập bằng email + mật khẩu
export const signInWithPassword = (email, password) =>
  supabase.auth.signInWithPassword({ email: email.trim(), password });

// Đăng xuất
export const signOut = () => supabase.auth.signOut();

// Lấy profile (họ tên, sđt, role...) của user đang đăng nhập
export const getMyProfile = (userId) =>
  supabase
    .from('profiles')
    .select('id, full_name, email, phone, avatar_url, role')
    .eq('id', userId)
    .single();

// Đăng ký bằng email + mật khẩu, kèm họ tên và số điện thoại
export const signUpWithEmail = ({ fullName, phone, email, password }) =>
  supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: { full_name: fullName.trim(), phone: phone.trim() },
    },
  });

// Cập nhật họ tên và số điện thoại của chính mình (RLS + grant giới hạn cột)
export const updateMyProfile = (userId, { fullName, phone }) =>
  supabase
    .from('profiles')
    .update({ full_name: fullName.trim(), phone: phone.trim() })
    .eq('id', userId)
    .select('id, full_name, email, phone, avatar_url, role')
    .single();

// Gửi email đặt lại mật khẩu
export const sendPasswordResetEmail = (email) =>
  supabase.auth.resetPasswordForEmail(email.trim());