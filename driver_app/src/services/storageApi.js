import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { supabase, getSupabaseUnavailableError } from './supabaseClient';

export const HANDOVER_ANGLES = ['front', 'rear', 'left', 'right'];
const BUCKET = 'booking-proofs';

// Chụp bằng camera (không cho chọn ảnh cũ trong thư viện). Trả về { data: { uri }, error }.
export const captureHandoverPhoto = async () => {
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

// Pipeline: nén, đọc ArrayBuffer (không dùng fetch().blob() vì có thể ra file 0 byte trên RN), upload.
export const uploadHandoverPhoto = async ({ bookingId, userId, phase, angle, uri }) => {
  if (!supabase) return { data: null, error: getSupabaseUnavailableError('Tải ảnh bàn giao') };

  try {
    const compressedUri = await compress(uri);
    const bytes = await new File(compressedUri).arrayBuffer();
    if (!bytes || bytes.byteLength === 0) {
      return { data: null, error: new Error('Ảnh bị rỗng. Vui lòng chụp lại.') };
    }

    const path = `${bookingId}/${userId}/${phase}-${angle}-${Date.now()}.jpg`;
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
