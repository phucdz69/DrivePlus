import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { supabase } from './supabaseClient';
import { getDistanceKm } from './locationService';
import { resolveHeading } from '../utils/geo';

export const DRIVER_LOCATION_TASK = 'driveplus-driver-location';

const CONTEXT_KEY = 'driveplus_tracking_ctx';
const MANUAL_KEY = 'driveplus_manual_location';
// Đang có chuyến thì ghi dày hơn để khách thấy tài xế di chuyển mượt (đường dự phòng khi Broadcast không tới).
const DB_WRITE_MIN_INTERVAL_MS = { idle: 20000, trip: 5000 };
const DB_WRITE_MIN_DISTANCE_KM = 0.1;
const HEARTBEAT_MS = { idle: 25000, trip: 5000 };

// Hai chế độ: idle (online, chưa có chuyến) tiết kiệm pin, trip (đang có chuyến) cập nhật dày.
const MODE_OPTIONS = {
  idle: { accuracy: Location.Accuracy.Balanced, timeInterval: 15000, distanceInterval: 50 },
  trip: { accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 10 },
};

let ctx = null; // { driverId, mode, bookingId }
let lastDbWrite = { at: 0, coords: null };
let lastLocation = null;
let trackingChannel = null; // { bookingId, channel }
let foregroundWatcher = null;
let heartbeat = null;
let headingColumn = true; // false nếu DB chưa có cột drivers.heading (migration 016)
let manual = null; // { latitude, longitude, label } khi tài xế đặt vị trí thủ công
let manualLoaded = false;
const listeners = new Set();

// ---- Lưu trữ nhỏ -------------------------------------------------------------------------------
const loadContext = async () => {
  if (ctx) return ctx;
  try {
    const raw = await AsyncStorage.getItem(CONTEXT_KEY);
    ctx = raw ? JSON.parse(raw) : null;
  } catch {
    ctx = null;
  }
  return ctx;
};

const saveContext = async (next) => {
  ctx = next;
  if (next) await AsyncStorage.setItem(CONTEXT_KEY, JSON.stringify(next));
  else await AsyncStorage.removeItem(CONTEXT_KEY);
};

export const loadManualLocation = async () => {
  if (manualLoaded) return manual;
  manualLoaded = true;
  try {
    const raw = await AsyncStorage.getItem(MANUAL_KEY);
    manual = raw ? JSON.parse(raw) : null;
  } catch {
    manual = null;
  }
  return manual;
};

export const getManualLocation = () => manual;

// ---- Lấy vị trí thiết bị -----------------------------------------------------------------------
const toLocation = (position) => ({
  coords: {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    heading: position.coords.heading ?? null,
    speed: position.coords.speed ?? null,
  },
  timestamp: position.timestamp ?? Date.now(),
});

const MESSAGES = {
  DENIED_WEB:
    'Trình duyệt đang chặn vị trí của trang này. Bấm biểu tượng ổ khóa cạnh thanh địa chỉ, chọn Cho phép "Vị trí", tải lại trang rồi bật trực tuyến lại. Hoặc dùng "Đặt vị trí thủ công".',
  DENIED_NATIVE: 'Cần cấp quyền vị trí để nhận chuyến. Vào Cài đặt > DrivePlus > Vị trí và cho phép.',
  UNAVAILABLE:
    'Không xác định được vị trí của thiết bị dù đã cho phép. Hãy bật dịch vụ vị trí (Windows: Cài đặt > Quyền riêng tư > Vị trí) và kết nối mạng, hoặc dùng "Đặt vị trí thủ công".',
  TIMEOUT:
    'Hết thời gian chờ khi lấy vị trí. Kiểm tra dịch vụ vị trí và mạng rồi thử lại, hoặc dùng "Đặt vị trí thủ công".',
  INSECURE: 'Trình duyệt chỉ cho dùng vị trí trên localhost hoặc https. Hãy mở app bằng localhost hoặc dùng "Đặt vị trí thủ công".',
  UNSUPPORTED: 'Thiết bị này không hỗ trợ định vị. Hãy dùng "Đặt vị trí thủ công".',
};

const deviceError = (code, message) => ({ code, message: message ?? MESSAGES[code] });

// Trên web gọi thẳng API của trình duyệt để phân biệt: bị chặn, không xác định được vị trí, hết thời gian.
// (expo-location trên web gộp mọi lỗi này thành "chưa cấp quyền".)
function getWebPosition() {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ error: deviceError('UNSUPPORTED') });
      return;
    }
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      resolve({ error: deviceError('INSECURE') });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ position: toLocation(position) }),
      (error) => {
        const code = error.code === 1 ? 'DENIED_WEB' : error.code === 2 ? 'UNAVAILABLE' : 'TIMEOUT';
        resolve({ error: deviceError(code) });
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 },
    );
  });
}

async function getNativePosition() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return { error: deviceError('DENIED_NATIVE') };
  try {
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { position: toLocation(position) };
  } catch {
    return { error: deviceError('UNAVAILABLE') };
  }
}

const getDevicePosition = () => (Platform.OS === 'web' ? getWebPosition() : getNativePosition());

const asError = ({ code, message }) => Object.assign(new Error(message), { code });

// ---- Kênh phát vị trí ----------------------------------------------------------------------------
const getTrackingChannel = (bookingId) => {
  if (trackingChannel?.bookingId === bookingId) return trackingChannel.channel;
  if (trackingChannel) supabase.removeChannel(trackingChannel.channel);
  const channel = supabase.channel(`driver_tracking_${bookingId}`, { config: { private: true } });
  trackingChannel = { bookingId, channel };
  return channel;
};

const closeTrackingChannel = () => {
  if (trackingChannel && supabase) supabase.removeChannel(trackingChannel.channel);
  trackingChannel = null;
};

// Xử lý một điểm GPS: báo cho UI, ghi DB có throttle, phát Broadcast khi đang có chuyến.
async function handleLocation(location) {
  const coords = { latitude: location.coords.latitude, longitude: location.coords.longitude };
  const heading = resolveHeading(location.coords.heading, lastLocation, coords);
  lastLocation = {
    ...coords,
    heading,
    speed: location.coords.speed ?? null,
    timestamp: location.timestamp,
  };
  listeners.forEach((listener) => listener(lastLocation));

  const current = await loadContext();
  if (!current?.driverId || !supabase) return;

  try {
    const now = Date.now();
    const moved = lastDbWrite.coords ? getDistanceKm(lastDbWrite.coords, coords) : Infinity;
    const minInterval = DB_WRITE_MIN_INTERVAL_MS[current.mode] ?? DB_WRITE_MIN_INTERVAL_MS.idle;
    if (now - lastDbWrite.at >= minInterval || moved >= DB_WRITE_MIN_DISTANCE_KM) {
      lastDbWrite = { at: now, coords };
      const patch = { lat: coords.latitude, lng: coords.longitude };
      if (headingColumn && heading != null) patch.heading = heading;
      let { error } = await supabase.from('drivers').update(patch).eq('id', current.driverId);
      if (
        error &&
        'heading' in patch &&
        (String(error.message).includes('heading') || String(error.message).toLowerCase().includes('permission'))
      ) {
        // Chưa chạy migration 016 hoặc bị thiếu quyền cột heading: ghi lại không kèm hướng và thôi gửi cột này.
        headingColumn = false;
        delete patch.heading;
        ({ error } = await supabase.from('drivers').update(patch).eq('id', current.driverId));
      }
      if (error) console.warn('Không ghi được vị trí tài xế.', error.message);
    }

    if (current.mode === 'trip' && current.bookingId) {
      // Gửi qua HTTP nên không cần giữ websocket trong task nền. Lỗi mạng thì bỏ qua tick này.
      const result = await getTrackingChannel(current.bookingId).httpSend('location_update', {
        lat: coords.latitude,
        lng: coords.longitude,
        heading,
        speed: lastLocation.speed,
        ts: location.timestamp,
      });
      if (!result.success) console.warn('Không phát được vị trí.', result.error);
    }
  } catch (taskError) {
    console.warn('Không đồng bộ được vị trí.', taskError?.message ?? taskError);
  }
}

// Task phải được định nghĩa ở module scope (App.js import file này).
if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(DRIVER_LOCATION_TASK)) {
  TaskManager.defineTask(DRIVER_LOCATION_TASK, async ({ data, error }) => {
    if (error) {
      console.warn('Task vị trí nền lỗi.', error.message);
      return;
    }
    const location = data?.locations?.[data.locations.length - 1];
    if (location) await handleLocation(location);
  });
}

export const subscribeToLocation = (listener) => {
  listeners.add(listener);
  if (lastLocation) listener(lastLocation);
  return () => listeners.delete(listener);
};

export const getLastLocation = () => lastLocation;

// ---- Cập nhật liên tục --------------------------------------------------------------------------
const stopForegroundWatcher = () => {
  foregroundWatcher?.remove();
  foregroundWatcher = null;
};

const stopHeartbeat = () => {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
};

// Đẩy lại vị trí cuối cùng đều đặn. Thiết bị đứng yên (hoặc vị trí thủ công) không phát sự kiện mới,
// nếu không đẩy thì server thấy vị trí "cũ quá 2 phút" và ngừng gửi lời mời.
const startHeartbeat = (mode) => {
  stopHeartbeat();
  heartbeat = setInterval(() => {
    const source = manual ?? lastLocation;
    if (!source || !ctx) return;
    handleLocation({
      coords: {
        latitude: source.latitude,
        longitude: source.longitude,
        heading: manual ? null : (source.heading ?? null),
        speed: manual ? null : (source.speed ?? null),
      },
      timestamp: Date.now(),
    });
  }, HEARTBEAT_MS[mode]);
};

async function stopBackgroundTask() {
  if (Platform.OS === 'web') return;
  try {
    if (await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK)) {
      await Location.stopLocationUpdatesAsync(DRIVER_LOCATION_TASK);
    }
  } catch (error) {
    console.warn('Không dừng được theo dõi vị trí.', error?.message ?? error);
  }
}

async function startUpdates(mode) {
  const options = MODE_OPTIONS[mode];
  stopForegroundWatcher();
  startHeartbeat(mode);

  // Vị trí thủ công: không cần GPS, chỉ giữ nhịp đẩy vị trí.
  if (manual) {
    await stopBackgroundTask();
    return false;
  }

  try {
    const canUseBackground =
      Platform.OS !== 'web' &&
      (await TaskManager.isAvailableAsync()) &&
      (await Location.getBackgroundPermissionsAsync()).granted;

    if (canUseBackground) {
      await stopBackgroundTask();
      await Location.startLocationUpdatesAsync(DRIVER_LOCATION_TASK, {
        ...options,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: 'DrivePlus đang chia sẻ vị trí',
          notificationBody: 'Bạn đang trực tuyến để nhận chuyến.',
        },
      });
      return true;
    }

    // Không có quyền nền (hoặc đang chạy Expo Go / web): chỉ cập nhật khi app đang mở.
    foregroundWatcher = await Location.watchPositionAsync(options, handleLocation);
  } catch (error) {
    // Vẫn trực tuyến được nhờ nhịp đẩy vị trí; chỉ mất cập nhật liên tục.
    console.warn('Không bật được theo dõi liên tục.', error?.message ?? error);
  }
  return false;
}

// ---- API công khai --------------------------------------------------------------------------------
// Trả về { data: { coords, background, source }, error }. error.code: DENIED_WEB, DENIED_NATIVE, UNAVAILABLE, TIMEOUT...
export async function startDriverLocationTracking(driverId) {
  try {
    await loadManualLocation();

    if (manual) {
      await saveContext({ driverId, mode: 'idle', bookingId: null });
      lastDbWrite = { at: 0, coords: null };
      await handleLocation({ coords: { ...manual, heading: null, speed: null }, timestamp: Date.now() });
      await startUpdates('idle');
      return { data: { coords: { latitude: manual.latitude, longitude: manual.longitude }, background: false, source: 'manual' }, error: null };
    }

    const { position, error } = await getDevicePosition();
    if (error) return { data: null, error: asError(error) };

    if (Platform.OS !== 'web') await Location.requestBackgroundPermissionsAsync();

    await handleLocation(position);
    await saveContext({ driverId, mode: 'idle', bookingId: null });
    const background = await startUpdates('idle');
    return {
      data: {
        coords: { latitude: position.coords.latitude, longitude: position.coords.longitude },
        background,
        source: 'gps',
      },
      error: null,
    };
  } catch (error) {
    return { data: null, error };
  }
}

// Đặt vị trí thủ công (dùng khi máy không có GPS, ví dụ máy tính để bàn). Áp dụng ngay nếu đang trực tuyến.
export async function setManualLocation({ latitude, longitude, label }) {
  manual = { latitude, longitude, label: label ?? null };
  manualLoaded = true;
  await AsyncStorage.setItem(MANUAL_KEY, JSON.stringify(manual));
  lastDbWrite = { at: 0, coords: null };
  await handleLocation({ coords: { latitude, longitude, heading: null, speed: null }, timestamp: Date.now() });
  const current = await loadContext();
  if (current) await startUpdates(current.mode);
  return manual;
}

// Quay lại dùng GPS. Chỉ bỏ vị trí thủ công khi lấy được vị trí thiết bị.
export async function switchToGps() {
  const { position, error } = await getDevicePosition();
  if (error) return { data: null, error: asError(error) };

  manual = null;
  manualLoaded = true;
  await AsyncStorage.removeItem(MANUAL_KEY);
  lastDbWrite = { at: 0, coords: null };
  await handleLocation(position);
  const current = await loadContext();
  if (current) await startUpdates(current.mode);
  return { data: { coords: position.coords }, error: null };
}

// Gọi khi bắt đầu/kết thúc chuyến để đổi tần suất và bật/tắt Broadcast.
export async function setTrackingMode(mode, bookingId = null) {
  const current = await loadContext();
  if (!current) return;
  if (current.mode === mode && current.bookingId === bookingId) return;
  await saveContext({ ...current, mode, bookingId });
  if (mode !== 'trip') closeTrackingChannel();
  await startUpdates(mode);
}

export async function stopDriverLocationTracking() {
  stopForegroundWatcher();
  stopHeartbeat();
  closeTrackingChannel();
  lastDbWrite = { at: 0, coords: null };
  await saveContext(null);
  await stopBackgroundTask();
}
