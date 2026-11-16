import { Platform, Share } from 'react-native';

// Chia sẻ một đoạn văn bản (ví dụ mã tài xế). Web: sao chép vào clipboard. Native: mở bảng chia sẻ của hệ điều hành.
// Trả về 'copied' | 'shared' | 'failed'.
export async function shareText(text) {
  try {
    if (Platform.OS === 'web') {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return 'copied';
      }
      return 'failed';
    }
    const result = await Share.share({ message: text });
    return result.action === Share.dismissedAction ? 'failed' : 'shared';
  } catch {
    return 'failed';
  }
}
