import { Alert, Platform } from 'react-native';

// Alert.alert không làm gì trên web (react-native-web), nên người dùng không thấy thông báo lỗi.
// Hai hàm dưới đây dùng hộp thoại của trình duyệt khi chạy trên web.

export const notify = (title, message) => {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
};

// Hộp thoại xác nhận; onConfirm chạy khi người dùng đồng ý.
export const confirmAction = ({
  title,
  message,
  confirmText = 'Đồng ý',
  cancelText = 'Không',
  destructive = false,
  onConfirm,
}) => {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: cancelText, style: 'cancel' },
    { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ]);
};
