import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, getSupabaseUnavailableError } from './supabaseClient';

const USERS_KEY = 'driveplus_local_users';
const CURRENT_USER_KEY = 'driveplus_local_current_user';

const unavailable = (operation) => ({
  data: null,
  error: getSupabaseUnavailableError(operation),
});

const readLocalUsers = async () => {
  try {
    const raw = await AsyncStorage.getItem(USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (error) {
    return [];
  }
};

const writeLocalUsers = async (users) => {
  await AsyncStorage.setItem(USERS_KEY, JSON.stringify(users));
};

const buildProfile = (user) => ({
  id: user.id,
  full_name: user.full_name || user.fullName || 'Người dùng',
  email: user.email || '',
  phone: user.phone || '',
  avatar_url: user.avatar_url || null,
  role: user.role || 'user',
});

const setCurrentLocalUser = async (profile) => {
  if (!profile) return;
  await AsyncStorage.setItem(CURRENT_USER_KEY, JSON.stringify(profile));
};

const getCurrentLocalProfile = async () => {
  try {
    const raw = await AsyncStorage.getItem(CURRENT_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
};

export const getCurrentProfile = async () => {
  if (supabase) {
    return { data: null, error: null };
  }

  const profile = await getCurrentLocalProfile();
  return { data: profile, error: null };
};

// Đăng nhập bằng email + mật khẩu
export const signInWithPassword = async (email, password) => {
  if (supabase) {
    return supabase.auth.signInWithPassword({ email: email.trim(), password });
  }

  const users = await readLocalUsers();
  const normalizedEmail = (email || '').trim().toLowerCase();
  const user = users.find(
    (item) =>
      (item.email || '').trim().toLowerCase() === normalizedEmail &&
      String(item.password || '') === String(password || '')
  );

  if (!user) {
    return { data: null, error: { message: 'Email hoặc mật khẩu không đúng.' } };
  }

  const profile = buildProfile(user);
  await setCurrentLocalUser(profile);

  return {
    data: {
      user: { id: profile.id },
      session: { user: { id: profile.id } },
      profile,
    },
    error: null,
  };
};

// Đăng xuất
export const signOut = async () => {
  if (supabase) {
    return supabase.auth.signOut();
  }

  await AsyncStorage.removeItem(CURRENT_USER_KEY);
  return { data: null, error: null };
};

// Lấy profile (họ tên, sđt, role...) của user đang đăng nhập
export const getMyProfile = async (userId) => {
  if (supabase) {
    return supabase
      .from('profiles')
      .select('id, full_name, email, phone, avatar_url, role')
      .eq('id', userId)
      .single();
  }

  const users = await readLocalUsers();
  const matched = users.find((item) => item.id === userId);
  const profile = matched ? buildProfile(matched) : await getCurrentLocalProfile();

  return {
    data: profile || null,
    error: null,
  };
};

// Đăng ký bằng email + mật khẩu, kèm họ tên và số điện thoại
export const signUpWithEmail = async ({ fullName, phone, email, password }) => {
  if (supabase) {
    return supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim(), phone: phone.trim() },
      },
    });
  }

  const users = await readLocalUsers();
  const normalizedEmail = (email || '').trim().toLowerCase();
  const existed = users.some((item) => (item.email || '').trim().toLowerCase() === normalizedEmail);

  if (existed) {
    return { data: null, error: { message: 'Email này đã được đăng ký.' } };
  }

  const profile = buildProfile({
    id: `local-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    full_name: fullName.trim(),
    phone: phone.trim(),
    email: email.trim(),
    password,
    role: 'user',
  });

  const nextUsers = [...users, { ...profile, password }];
  await writeLocalUsers(nextUsers);
  await setCurrentLocalUser(profile);

  return {
    data: {
      user: { id: profile.id },
      session: { user: { id: profile.id } },
      profile,
    },
    error: null,
  };
};

// Cập nhật họ tên và số điện thoại của chính mình (RLS + grant giới hạn cột)
export const updateMyProfile = async (userId, { fullName, phone }) => {
  if (supabase) {
    return supabase
      .from('profiles')
      .update({ full_name: fullName.trim(), phone: phone.trim() })
      .eq('id', userId)
      .select('id, full_name, email, phone, avatar_url, role')
      .single();
  }

  const users = await readLocalUsers();
  const nextUsers = users.map((user) => {
    if (user.id !== userId) return user;
    const updated = {
      ...user,
      full_name: fullName.trim(),
      phone: phone.trim(),
    };
    return updated;
  });

  await writeLocalUsers(nextUsers);
  const updated = nextUsers.find((user) => user.id === userId);
  const profile = buildProfile(updated);
  await setCurrentLocalUser(profile);

  return { data: profile, error: null };
};