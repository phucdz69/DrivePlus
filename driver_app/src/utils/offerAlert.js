import { Platform, Vibration } from 'react-native';

// Báo có lời mời chuyến: rung (native), âm thanh + rung + thông báo hệ thống (web).
// Không cần cài thêm gói; native chưa phát âm thanh (cần expo-audio) nên dùng rung.

let audioContext = null;

// Gọi ngay trong lúc người dùng bấm nút (ví dụ "Bắt đầu trực tuyến"): trình duyệt chỉ cho phát âm thanh
// sau một thao tác của người dùng, và cũng cần lúc đó để xin quyền thông báo.
export function primeOfferAlerts() {
  if (Platform.OS !== 'web') return;
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (Context && !audioContext) audioContext = new Context();
    audioContext?.resume?.();
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  } catch {
    // Trình duyệt không hỗ trợ: bỏ qua, lời mời vẫn hiện trên màn hình.
  }
}

function beep(startAt, frequency, duration) {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(0.4, startAt + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.05);
}

export function playOfferAlert() {
  if (Platform.OS === 'web') {
    try {
      if (audioContext) {
        const t = audioContext.currentTime;
        beep(t, 880, 0.18);
        beep(t + 0.25, 1175, 0.18);
        beep(t + 0.5, 880, 0.18);
        beep(t + 0.75, 1175, 0.28);
      }
      if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
    } catch {
      // Bỏ qua lỗi âm thanh.
    }
    return;
  }
  Vibration.vibrate([0, 400, 200, 400, 200, 400]);
}

// Thông báo hệ thống khi tab đang ẩn (chỉ web, cần người dùng đã cho phép thông báo).
export function showOfferNotification(title, body) {
  if (Platform.OS !== 'web') return;
  try {
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      const notification = new Notification(title, { body, tag: 'driveplus-offer' });
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    }
  } catch {
    // Bỏ qua.
  }
}

export function stopOfferAlert() {
  if (Platform.OS !== 'web') Vibration.cancel();
}
