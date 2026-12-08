import { Platform, Share } from 'react-native';

function copyWebFallback(text) {
  if (typeof document === 'undefined' || !document.body) return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

// Sao chép / chia sẻ một đoạn văn bản (ví dụ mã tài xế). Web: sao chép vào clipboard. Native: mở bảng chia sẻ.
// Trả về 'copied' | 'shared' | 'failed'.
export async function shareText(text) {
  try {
    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          return 'copied';
        } catch {
          // Rơi xuống fallback bên dưới khi chạy qua IP LAN không phải HTTPS
        }
      }
      return copyWebFallback(text) ? 'copied' : 'failed';
    }
    const result = await Share.share({ message: text });
    return result.action === Share.dismissedAction ? 'failed' : 'shared';
  } catch {
    return 'failed';
  }
}
