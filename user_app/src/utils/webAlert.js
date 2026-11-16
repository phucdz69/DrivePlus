import { Alert, Platform } from 'react-native';

// Alert.alert không làm gì trên web (react-native-web), nên mọi thông báo và hộp xác nhận bị nuốt:
// khách bấm Đặt xe mà không thấy kết quả, nút xác nhận không chạy. Trên web thay bằng hộp thoại của trình duyệt;
// native giữ nguyên. Nhập file này một lần ở App.js.
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  Alert.alert = (title, message, buttons) => {
    const text = message ? `${title}\n\n${message}` : String(title ?? '');
    const list = Array.isArray(buttons) ? buttons : [];
    const cancel = list.find((button) => button.style === 'cancel');
    const actions = list.filter((button) => button !== cancel);

    // Không có nút hủy: chỉ là thông báo. Hiện rồi chạy hành động của nút đầu tiên (nếu có).
    if (!cancel) {
      window.alert(text);
      actions[0]?.onPress?.();
      return;
    }

    // Có nút hủy: hỏi xác nhận. Đồng ý chạy nút đầu tiên không phải hủy, từ chối chạy nút hủy.
    const confirmed = window.confirm(text);
    (confirmed ? actions[0] : cancel)?.onPress?.();
  };
}
