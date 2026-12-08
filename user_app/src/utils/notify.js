import { Alert, Platform } from 'react-native';

const COOLDOWN_MS = 3000;
const STALE_MS = 10000;
const recentAlerts = new Map();

const pruneRecentAlerts = (now) => {
  for (const [k, ts] of recentAlerts.entries()) {
    if (now - ts > STALE_MS) recentAlerts.delete(k);
  }
};

// Trên Web (react-native-web), Alert.alert là no-op nên dùng window.alert/window.confirm.
export const showAlert = (title, message, onOk) => {
  const now = Date.now();
  pruneRecentAlerts(now);
  const key = `${title || ''}::${message || ''}`;
  const prev = recentAlerts.get(key);
  if (!onOk && prev != null && now - prev < COOLDOWN_MS) {
    return;
  }
  recentAlerts.set(key, now);

  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
    onOk?.();
    return;
  }
  Alert.alert(title, message, onOk ? [{ text: 'OK', onPress: onOk }] : undefined);
};

export const confirmAction = ({
  title,
  message,
  confirmText = 'Đồng ý',
  cancelText = 'Hủy',
  destructive = false,
  onConfirm,
}) => {
  if (Platform.OS === 'web') {
    if (window.confirm(message ? `${title}\n\n${message}` : title)) {
      onConfirm?.();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: cancelText, style: 'cancel' },
    { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ]);
};
