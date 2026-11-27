import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { supabase, getSupabaseUnavailableError } from './supabaseClient';

export const HANDOVER_ANGLES = ['front', 'rear', 'left', 'right'];
const BUCKET = 'booking-proofs';

// Chọn ảnh trực tiếp từ <input type="file"> trên Web để hoạt động ổn định cả bên trong Modal.
const pickWebImageFile = () =>
  new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve({ data: null, error: null });
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';

    let settled = false;
    const cleanup = () => {
      if (input.parentNode) input.parentNode.removeChild(input);
    };
    const finish = (res) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(res);
    };

    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) {
        finish({ data: null, error: null });
        return;
      }
      if (typeof FileReader !== 'undefined') {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string' && reader.result.length > 0) {
            finish({ data: { uri: reader.result, file }, error: null });
          } else {
            finish({ data: { uri: URL.createObjectURL(file), file }, error: null });
          }
        };
        reader.onerror = () => {
          finish({ data: { uri: URL.createObjectURL(file), file }, error: null });
        };
        reader.readAsDataURL(file);
        return;
      }
      finish({ data: { uri: URL.createObjectURL(file), file }, error: null });
    };

    input.oncancel = () => finish({ data: null, error: null });

    const onWindowFocus = () => {
      setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) {
          finish({ data: null, error: null });
        }
      }, 450);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onWindowFocus, { once: true });
    }

    document.body.appendChild(input);
    input.click();
  });

// Chọn ảnh từ thư viện / tệp bên ngoài (Web & Mobile). Trả về { data: { uri, file? }, error }.
export const pickHandoverPhoto = async () => {
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      return pickWebImageFile();
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets?.length) return { data: null, error: null };
    return { data: { uri: result.assets[0].uri }, error: null };
  }

  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { data: null, error: new Error('Cần cấp quyền thư viện ảnh để chọn ảnh từ thiết bị.') };
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 1,
    allowsEditing: false,
  });
  if (result.canceled || !result.assets?.length) return { data: null, error: null };
  return { data: { uri: result.assets[0].uri }, error: null };
};

// Chụp bằng camera (trên Web chuyển sang chọn ảnh từ máy). Trả về { data: { uri }, error }.
export const captureHandoverPhoto = async () => {
  if (Platform.OS === 'web') {
    return pickHandoverPhoto();
  }

  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    return { data: null, error: new Error('Cần cấp quyền camera để chụp ảnh bàn giao.') };
  }
  const result = await ImagePicker.launchCameraAsync({ quality: 1, allowsEditing: false });
  if (result.canceled || !result.assets?.length) return { data: null, error: null };
  return { data: { uri: result.assets[0].uri }, error: null };
};

// Nén ảnh trên Web bằng Canvas thành đúng chuẩn image/jpeg (tương thích bucket booking-proofs).
const compressWebToJpegBlob = async (uri) => {
  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    const res = await fetch(uri);
    return res.blob();
  }
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxWidth = 1280;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Không khởi tạo được bộ nén ảnh trên trình duyệt.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (blob && blob.size > 0) resolve(blob);
            else reject(new Error('Không thể chuyển đổi ảnh sang JPEG.'));
          },
          'image/jpeg',
          0.75,
        );
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error('Không đọc được tệp ảnh đã chọn.'));
    img.src = uri;
  });
};

// Nén xuống rộng 1280px, JPEG chất lượng 0.7 để giảm dung lượng upload trên Mobile.
const compressNative = async (uri) => {
  const result = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1280 } }], {
    compress: 0.7,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return result.uri;
};

// Đọc bytes an toàn trên Android/iOS (file:// hoặc fallback fetch).
const readNativeBytes = async (uri) => {
  try {
    return await new File(uri).arrayBuffer();
  } catch {
    const res = await fetch(uri);
    return res.arrayBuffer();
  }
};

// Pipeline: nén đúng chuẩn JPEG, upload lên bucket booking-proofs.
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

    let uploadPayload;
    if (Platform.OS === 'web') {
      try {
        uploadPayload = await compressWebToJpegBlob(uri);
      } catch {
        const res = await fetch(uri);
        uploadPayload = await res.blob();
      }
      if (!uploadPayload || uploadPayload.size === 0) {
        return { data: null, error: new Error('Ảnh bị rỗng. Vui lòng chọn ảnh khác.') };
      }
    } else {
      const compressedUri = await compressNative(uri);
      const bytes = await readNativeBytes(compressedUri);
      if (!bytes || bytes.byteLength === 0) {
        return { data: null, error: new Error('Ảnh bị rỗng. Vui lòng chụp hoặc chọn lại.') };
      }
      uploadPayload = bytes;
    }

    const path = `${bookingId}/${resolvedUserId}/${phase}-${angle}-${Date.now()}.jpg`;
    const uploadPromise = supabase.storage.from(BUCKET).upload(path, uploadPayload, {
      contentType: 'image/jpeg',
      upsert: false,
    });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Quá thời gian tải ảnh (20s). Kiểm tra mạng và thử lại.')), 20000),
    );
    const { error } = await Promise.race([uploadPromise, timeoutPromise]);
    if (error) return { data: null, error };
    return { data: { path }, error: null };
  } catch (error) {
    return { data: null, error };
  }
};
