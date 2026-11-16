import { Router } from 'express';
import { calcFare, calcHireFare, getPricingConfig, getHirePricingConfig } from '../services/pricing.js';

// Giới hạn thời gian thuê tài xế tối đa (giờ)
export const MAX_HIRE_HOURS = 24;

const FIVE_MINUTES_MS = 5 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// Kiểm tra thời điểm đặt chuyến (hoặc bắt đầu thuê)
function validateScheduleTime(timeInput, label = 'Thời gian đặt chuyến') {
  if (timeInput == null || timeInput === '') {
    return { valid: true, time: new Date() };
  }
  const d = new Date(timeInput);
  if (isNaN(d.getTime())) {
    return { valid: false, error: `${label} không hợp lệ` };
  }
  const now = Date.now();
  if (d.getTime() < now - FIVE_MINUTES_MS) {
    return { valid: false, error: `${label} không được sớm hơn hiện tại quá 5 phút` };
  }
  if (d.getTime() > now + THIRTY_DAYS_MS) {
    return { valid: false, error: `${label} không được xa quá 30 ngày` };
  }
  return { valid: true, time: d };
}

// Kiểm tra toạ độ hợp lệ và nằm trong lãnh thổ Việt Nam
function isValidVietnamCoord(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    !isNaN(lat) &&
    !isNaN(lng) &&
    lat >= 8.0 &&
    lat <= 24.0 &&
    lng >= 102.0 &&
    lng <= 110.0
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Danh sách các trường phụ (details) được phép nhận từ client
const ALLOWED_DETAIL_KEYS = [
  'airport_code',
  'airport_name',
  'airport_city',
  'direction',
  'flight_number',
  'bulky_luggage',
  'parking_fee_included',
  'hours',
  'mock_driver_id',
  'driver_name',
  'driver_license',
  'support',
];

export function bookingsRouter(goong, admin) {
  const r = Router();

  // Tạo chuyến đi mới (đã qua requireAuth)
  r.post('/', async (req, res) => {
    try {
      if (!req.user?.id) {
        return res.status(401).json({ error: 'Yêu cầu đăng nhập' });
      }

      // 1. Phân giải & chuẩn hóa service_type
      let serviceType = req.body?.service_type;
      if (serviceType === 'hire') {
        serviceType = 'hire_driver';
      }
      if (!['car', 'airport', 'hire_driver'].includes(serviceType)) {
        return res.status(400).json({ error: 'Loại dịch vụ không hợp lệ (hỗ trợ: car, airport, hire)' });
      }

      // 2. Điểm đón & điểm đến
      const pickupAddress = (req.body?.pickup_address || req.body?.pickup?.address || '').trim();
      const pickupLat =
        req.body?.pickup_lat != null
          ? Number(req.body.pickup_lat)
          : req.body?.pickup?.lat != null
          ? Number(req.body.pickup.lat)
          : NaN;
      const pickupLng =
        req.body?.pickup_lng != null
          ? Number(req.body.pickup_lng)
          : req.body?.pickup?.lng != null
          ? Number(req.body.pickup.lng)
          : NaN;

      const dropoffAddress = (
        req.body?.dropoff_address ||
        req.body?.dropoff?.address ||
        req.body?.destination_address ||
        ''
      ).trim();
      const dropoffLat =
        req.body?.dropoff_lat != null
          ? Number(req.body.dropoff_lat)
          : req.body?.dropoff?.lat != null
          ? Number(req.body.dropoff.lat)
          : NaN;
      const dropoffLng =
        req.body?.dropoff_lng != null
          ? Number(req.body.dropoff_lng)
          : req.body?.dropoff?.lng != null
          ? Number(req.body.dropoff.lng)
          : NaN;

      if (!pickupAddress) {
        return res.status(400).json({ error: 'Thiếu địa chỉ điểm đón' });
      }
      if (!isValidVietnamCoord(pickupLat, pickupLng)) {
        return res.status(400).json({
          error: 'Tọa độ điểm đón không hợp lệ hoặc nằm ngoài phạm vi Việt Nam',
        });
      }

      if (!dropoffAddress) {
        return res.status(400).json({ error: 'Thiếu địa chỉ điểm đến' });
      }
      if (!isValidVietnamCoord(dropoffLat, dropoffLng)) {
        return res.status(400).json({
          error: 'Tọa độ điểm đến không hợp lệ hoặc nằm ngoài phạm vi Việt Nam',
        });
      }

      // 3. Phương thức thanh toán
      const paymentMethod = req.body?.payment_method || 'cash';
      if (!['cash', 'wallet'].includes(paymentMethod)) {
        return res.status(400).json({ error: 'Phương thức thanh toán không hợp lệ (hỗ trợ: cash, wallet)' });
      }

      // 4. Loại xe (car_type)
      const carType = req.body?.car_type || req.body?.vehicleType;
      if (serviceType === 'car' || serviceType === 'airport') {
        if (!carType) {
          return res.status(400).json({ error: 'Thiếu loại xe (car_type)' });
        }
      }

      // 5. Tính giá cước tự động phía server
      let estimatedPrice = 0;
      let multiplier = 1.0;
      let surgeNames = [];
      let distanceKm = null;
      let durationMin = null;
      let scheduleTime = new Date();

      if (serviceType === 'hire_driver') {
        const rawHours = req.body?.hours ?? req.body?.details?.hours;
        const parsedHours = Number(rawHours);
        if (rawHours == null || isNaN(parsedHours) || parsedHours <= 0) {
          return res.status(400).json({ error: 'Số giờ thuê không hợp lệ (phải là số > 0)' });
        }

        if (parsedHours > MAX_HIRE_HOURS) {
          return res.status(400).json({ error: 'Thời gian thuê tối đa 24 giờ' });
        }

        const startAt = req.body?.startAt || req.body?.scheduled_at;
        const timeValidation = validateScheduleTime(startAt, 'Thời gian bắt đầu');
        if (!timeValidation.valid) {
          return res.status(400).json({ error: timeValidation.error });
        }
        scheduleTime = timeValidation.time;

        const [hireRule, pricingConfig] = await Promise.all([
          getHirePricingConfig(admin),
          getPricingConfig(admin),
        ]);

        const minHours = Number(hireRule.min_hours);
        const stepMinutes = Number(hireRule.extra_step_minutes);
        const stepHours = stepMinutes / 60;

        if (parsedHours < minHours) {
          return res.status(400).json({
            error: `Số giờ thuê tối thiểu là ${minHours} giờ (${Math.round(minHours * 60)} phút)`,
          });
        }

        const steps = (parsedHours - minHours) / stepHours;
        if (Math.abs(steps - Math.round(steps)) > 1e-6) {
          return res.status(400).json({
            error: `Số giờ thuê phải là bội số của ${stepHours} giờ (${stepMinutes} phút)`,
          });
        }

        const hireResult = calcHireFare(hireRule, parsedHours, pricingConfig.surges, scheduleTime);
        estimatedPrice = hireResult.fare;
        multiplier = hireResult.multiplier;
        surgeNames = hireResult.surgeNames;

        if (goong?.direction) {
          try {
            const d = await goong.direction(`${pickupLat},${pickupLng}`, `${dropoffLat},${dropoffLng}`);
            const leg = d.routes?.[0]?.legs?.[0];
            if (leg) {
              distanceKm = leg.distance.value / 1000;
              if (leg.duration?.value != null) {
                durationMin = Math.round(leg.duration.value / 60);
              }
            }
          } catch {
            // Quãng đường Goong là tùy chọn đối với thuê tài xế
          }
        }
      } else {
        // car hoặc airport
        const scheduledAt = req.body?.scheduled_at || req.body?.startAt;
        const timeValidation = validateScheduleTime(scheduledAt, 'Thời gian đặt chuyến');
        if (!timeValidation.valid) {
          return res.status(400).json({ error: timeValidation.error });
        }
        scheduleTime = timeValidation.time;

        if (goong?.direction) {
          try {
            const d = await goong.direction(`${pickupLat},${pickupLng}`, `${dropoffLat},${dropoffLng}`);
            const leg = d.routes?.[0]?.legs?.[0];
            if (leg) {
              distanceKm = leg.distance.value / 1000;
              if (leg.duration?.value != null) {
                durationMin = Math.round(leg.duration.value / 60);
              }
            }
          } catch (goongErr) {
            console.warn('[POST /bookings] Lỗi Goong direction:', goongErr.message);
          }
        }

        if (distanceKm == null) {
          return res.status(400).json({
            error: 'Không tìm thấy tuyến đường hợp lệ giữa điểm đón và điểm đến',
          });
        }

        const pricingConfig = await getPricingConfig(admin);
        if (!pricingConfig.rules[carType]) {
          return res.status(400).json({
            error: `Loại xe "${carType}" không hợp lệ hoặc chưa có bảng giá`,
          });
        }

        const fareResult = calcFare(
          pricingConfig.rules,
          distanceKm,
          pricingConfig.surges,
          scheduleTime,
          carType
        );

        estimatedPrice = fareResult.fare;
        multiplier = fareResult.multiplier;
        surgeNames = fareResult.surgeNames;
      }

      // 6. Xử lý details theo whitelist
      const clientDetails =
        req.body?.details && typeof req.body.details === 'object' ? req.body.details : {};
      const details = {};
      for (const key of ALLOWED_DETAIL_KEYS) {
        if (clientDetails[key] !== undefined) {
          details[key] = clientDetails[key];
        }
      }

      if (serviceType === 'hire_driver') {
        const rawHours = req.body?.hours ?? req.body?.details?.hours;
        details.hours = Number(rawHours);
      }

      details.multiplier = multiplier;
      details.surge_names = surgeNames;
      if (distanceKm != null) {
        details.distance_km = Math.round(distanceKm * 100) / 100;
      }
      if (durationMin != null) {
        details.duration_min = durationMin;
      }

      const rawPreferred = req.body?.preferred_driver_id;
      const preferredDriverId = typeof rawPreferred === 'string' && rawPreferred.trim() ? rawPreferred.trim() : null;
      if (preferredDriverId && !UUID_RE.test(preferredDriverId)) {
        return res.status(400).json({ error: 'Mã tài xế quen không hợp lệ' });
      }

      // 7. Tạo bản ghi booking (user_id lấy từ token req.user.id, status luôn 'pending')
      const bookingRow = {
        user_id: req.user.id,
        service_type: serviceType,
        status: 'pending',
        pickup_address: pickupAddress,
        pickup_lat: pickupLat,
        pickup_lng: pickupLng,
        dropoff_address: dropoffAddress,
        dropoff_lat: dropoffLat,
        dropoff_lng: dropoffLng,
        scheduled_at: scheduleTime.toISOString(),
        car_type: serviceType === 'hire_driver' ? (carType || null) : carType,
        payment_method: paymentMethod,
        estimated_price: estimatedPrice,
        distance_km: distanceKm != null ? Math.round(distanceKm * 100) / 100 : null,
        note: typeof req.body?.note === 'string' ? req.body.note.trim() : null,
        passenger_count: req.body?.passenger_count ? Number(req.body.passenger_count) : null,
        promo_code: typeof req.body?.promo_code === 'string' ? req.body.promo_code.trim() : null,
        // Đặt riêng tài xế quen: trigger bookings_before_insert_preferred (015) kiểm tài xế có trong danh sách yêu thích
        preferred_driver_id: preferredDriverId,
        details,
      };

      // 8. Ghi vào database bằng client admin (service role), user_id lấy từ token req.user.id
      const { data: newBooking, error: insertError } = await admin
        .from('bookings')
        .insert(bookingRow)
        .select(
          'id, user_id, driver_id, service_type, status, pickup_address, dropoff_address, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, scheduled_at, car_type, estimated_price, distance_km, payment_method, note, details, created_at'
        )
        .single();

      if (insertError) {
        console.warn('[POST /bookings] Lỗi insert:', insertError.message || insertError);
        const isInsufficient =
          insertError.code === 'P0001' ||
          insertError.message?.includes('INSUFFICIENT_WALLET_BALANCE') ||
          insertError.details?.includes('INSUFFICIENT_WALLET_BALANCE') ||
          insertError.message?.includes('Số dư ví');

        if (isInsufficient) {
          return res.status(400).json({
            error:
              insertError.message ||
              'Số dư ví không đủ để đặt chuyến. Vui lòng nạp thêm tiền hoặc chọn thanh toán tiền mặt.',
            code: 'INSUFFICIENT_WALLET_BALANCE',
          });
        }

        if (insertError.message?.includes('PREFERRED_DRIVER_NOT_FAVORITE')) {
          return res.status(400).json({
            error: 'Tài xế này chưa có trong danh sách Tài xế quen của bạn.',
            code: 'PREFERRED_DRIVER_NOT_FAVORITE',
          });
        }

        return res.status(400).json({
          error: insertError.message || 'Không thể tạo chuyến đi',
        });
      }

      return res.status(201).json(newBooking);
    } catch (err) {
      console.error('[POST /bookings] Ngoại lệ không mong muốn:', err);
      return res.status(400).json({ error: err.message || 'Lỗi xử lý đặt chuyến' });
    }
  });

  // Báo giá do SERVER tính từ quãng đường Goong và bảng giá Supabase
  r.post('/quote', async (req, res) => {
    try {
      const { pickup, dropoff, vehicleType, carType, distanceKm: bodyDistanceKm } = req.body ?? {};
      const targetCarType = carType || vehicleType;

      if (!targetCarType) {
        return res.status(400).json({ error: 'Thiếu loại xe (carType hoặc vehicleType)' });
      }

      if (!pickup && !dropoff && bodyDistanceKm == null) {
        return res.status(400).json({ error: 'Thiếu dữ liệu điểm đón/đến hoặc quãng đường' });
      }

      let distanceKm = null;
      let durationMin = null;

      // 1. Nếu có toạ độ điểm đón và điểm đến, gọi Goong để lấy quãng đường và thời gian thực
      if (
        pickup?.lat != null &&
        pickup?.lng != null &&
        dropoff?.lat != null &&
        dropoff?.lng != null &&
        goong?.direction
      ) {
        try {
          const d = await goong.direction(
            `${pickup.lat},${pickup.lng}`,
            `${dropoff.lat},${dropoff.lng}`
          );
          const leg = d.routes?.[0]?.legs?.[0];
          if (leg) {
            distanceKm = leg.distance.value / 1000;
            if (leg.duration?.value != null) {
              durationMin = Math.round(leg.duration.value / 60);
            }
          }
        } catch (goongErr) {
          console.warn('[Quote] Lỗi Goong direction:', goongErr.message);
        }
      }

      // 2. Dự phòng: dùng distanceKm gửi kèm nếu Goong không phản hồi
      if (distanceKm == null && typeof bodyDistanceKm === 'number' && bodyDistanceKm >= 0) {
        distanceKm = bodyDistanceKm;
      }

      if (distanceKm == null) {
        return res.status(422).json({ error: 'Không tìm thấy tuyến đường hợp lệ' });
      }

      // 3. Lấy cấu hình giá từ DB (có cache 60s) và tính toán
      const { rules, surges } = await getPricingConfig(admin);
      const { baseFare, multiplier, surgeNames, fare } = calcFare(
        rules,
        distanceKm,
        surges,
        new Date(),
        targetCarType
      );

      return res.json({
        distanceKm,
        durationMin,
        baseFare,
        multiplier,
        surgeNames,
        fare,
      });
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
  });

  // Báo giá thuê tài xế theo giờ
  r.post('/quote-hire', async (req, res) => {
    try {
      const { hours, startAt } = req.body ?? {};

      const parsedHours = Number(hours);
      if (hours == null || isNaN(parsedHours) || parsedHours <= 0) {
        return res.status(400).json({ error: 'Số giờ thuê không hợp lệ (phải là số > 0)' });
      }

      const startTime = startAt ? new Date(startAt) : new Date();
      if (isNaN(startTime.getTime())) {
        return res.status(400).json({ error: 'Thời gian bắt đầu không hợp lệ' });
      }

      const [rule, pricingConfig] = await Promise.all([
        getHirePricingConfig(admin),
        getPricingConfig(admin),
      ]);

      const minHours = Number(rule.min_hours);
      const stepMinutes = Number(rule.extra_step_minutes);
      const stepHours = stepMinutes / 60;

      if (parsedHours < minHours) {
        return res.status(400).json({
          error: `Số giờ thuê tối thiểu là ${minHours} giờ (${Math.round(minHours * 60)} phút)`,
        });
      }

      const steps = (parsedHours - minHours) / stepHours;
      if (Math.abs(steps - Math.round(steps)) > 1e-6) {
        return res.status(400).json({
          error: `Số giờ thuê phải là bội số của ${stepHours} giờ (${stepMinutes} phút)`,
        });
      }

      const result = calcHireFare(rule, parsedHours, pricingConfig.surges, startTime);

      return res.json({
        hours: result.hours,
        baseFare: result.baseFare,
        multiplier: result.multiplier,
        surgeNames: result.surgeNames,
        fare: result.fare,
      });
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
  });

  // TODO: POST /:id/cancel với lý do và phí hủy (cần chốt quy tắc).
  return r;
}
