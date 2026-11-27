import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { supabase, getSupabaseUnavailableError } from './supabaseClient';

export const HANDOVER_ANGLES = ['front', 'rear', 'left', 'right'];
const BUCKET = 'booking-proofs';

// Chụp bằng camera (trên Web mở chọn ảnh nếu trình duyệt không hỗ trợ launchCameraAsync). Trả về { data: { uri }, error }.
export const captureHandoverPhoto = async () => {
  if (Platform.OS === 'web') {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets?.length) return { data: null, error: null };
    return { data: { uri: result.assets[0].uri }, error: null };
  }

  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    return { data: null, error: new Error('Cần cấp quyền camera để chụp ảnh bàn giao.') };
  }
  const result = await ImagePicker.launchCameraAsync({ quality: 1, allowsEditing: false });
  if (result.canceled || !result.assets?.length) return { data: null, error: null };
  return { data: { uri: result.assets[0].uri }, error: null };
};

// Nén xuống rộng 1280px, JPEG chất lượng 0.7 để giảm dung lượng upload.
const compress = async (uri) => {
  const result = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1280 } }], {
    compress: 0.7,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return result.uri;
};

// Đọc bytes an toàn trên cả Web (data:/blob:) lẫn Android/iOS (file://).
const readUriBytes = async (uri) => {
  if (Platform.OS === 'web' || uri.startsWith('blob:') || uri.startsWith('data:')) {
    const res = await fetch(uri);
    return res.arrayBuffer();
  }
  try {
    return await new File(uri).arrayBuffer();
  } catch {
    const res = await fetch(uri);
    return res.arrayBuffer();
  }
};

// Pipeline: nén, đọc ArrayBuffer (tương thích Web & Native), upload lên bucket booking-proofs.
export const uploadHandoverPhoto = async ({ bookingId, userId, phase, angle, uri }) => {
  if (!supabase) return { data: null, error: getSupabaseUnavailableError('Tải ảnh bàn giao') };

  try {
    let resolvedUserId = userId;
    if (!resolvedUserId) {
      const { data: authData } = await supabase.auth.getUser();
      resolvedUserId = authData?.user?.id ?? null;
    }
    if (!resolvedUserId) {
      return { data: null, error: new Error('Chưa xác định được tài khoản tài xế.') };
    }

    const compressedUri = await compress(uri);
    const bytes = await readUriBytes(compressedUri);
    if (!bytes || bytes.byteLength === 0) {
      return { data: null, error: new Error('Ảnh bị rỗng. Vui lòng chụp lại.') };
    }

    const path = `${bookingId}/${resolvedUserId}/${phase}-${angle}-${Date.now()}.jpg`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, {
      contentType: 'image/jpeg',
      upsert: false,
    });
    if (error) return { data: null, error };
    return { data: { path }, error: null };
  } catch (error) {
    return { data: null, error };
  }
};
