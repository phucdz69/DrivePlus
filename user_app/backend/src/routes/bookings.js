import { Router } from 'express';
import { calcFare, calcHireFare, calcHireTripFare, getPricingConfig, getHirePricingConfig } from '../services/pricing.js';

// Giới hạn thời gian thuê tài xế tối đa (giờ)
export const MAX_HIRE_HOURS = 24;

// Số điểm dừng tối đa giữa điểm đón chính và điểm đến cuối (chỉ áp dụng service_type = car)
// Luôn đồng bộ với frontend src/constants/booking.js:
// MAX_PICKUP_STOPS = MAX_PICKUPS - 1 = 1
// MAX_DROPOFF_STOPS = MAX_DESTINATIONS - 1 = 1
// MAX_STOPS = MAX_PICKUP_STOPS + MAX_DROPOFF_STOPS = 2
export const MAX_PICKUP_STOPS = 1;
export const MAX_DROPOFF_STOPS = 1;
export const MAX_STOPS = MAX_PICKUP_STOPS + MAX_DROPOFF_STOPS; // 2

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

// Tính khoảng cách Haversine (km) giữa 2 toạ độ (đơn giản, dùng để kiểm tra cận 100m)
function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Validate và làm sạch mảng stops từ request.
 * Trả về { ok: true, stops } hoặc { ok: false, status, code, error }.
 * adjacentPoints: mảng {lat, lng} theo thứ tự [pickup, ...stops_before, dropoff].
 */
function validateAndCleanStops(rawStops, pickupLat, pickupLng, dropoffLat, dropoffLng) {
  if (!Array.isArray(rawStops) || rawStops.length === 0) {
    return { ok: true, stops: [] };
  }

  if (rawStops.length > MAX_STOPS) {
    return {
      ok: false,
      status: 400,
      code: 'STOPS_TOO_MANY',
      error: `Tối đa ${MAX_STOPS} điểm dừng (hiện tại: ${rawStops.length})`,
    };
  }

  const cleaned = [];
  const hasReferenceCoords =
    typeof pickupLat === 'number' && !isNaN(pickupLat) &&
    typeof pickupLng === 'number' && !isNaN(pickupLng) &&
    typeof dropoffLat === 'number' && !isNaN(dropoffLat) &&
    typeof dropoffLng === 'number' && !isNaN(dropoffLng);

  const points = hasReferenceCoords ? [{ lat: pickupLat, lng: pickupLng }] : [];

  let pickupCount = 0;
  let dropoffCount = 0;
  let seenDropoff = false;

  for (let i = 0; i < rawStops.length; i++) {
    const s = rawStops[i];

    // Chỉ giữ 4 khóa address, lat, lng, type
    const address = typeof s?.address === 'string' ? s.address.trim() : '';
    const lat = typeof s?.lat === 'number' ? s.lat : NaN;
    const lng = typeof s?.lng === 'number' ? s.lng : NaN;
    const type = s?.type == null || s?.type === '' ? 'dropoff' : s.type;

    if (type !== 'pickup' && type !== 'dropoff') {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_STOP',
        error: `Điểm dừng ${i + 1}: loại điểm dừng không hợp lệ (chỉ nhận pickup hoặc dropoff)`,
      };
    }

    if (type === 'dropoff') {
      seenDropoff = true;
      dropoffCount++;
    } else if (type === 'pickup') {
      if (seenDropoff) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_STOP',
          error: 'Điểm đón thêm phải đứng trước các điểm trả',
        };
      }
      pickupCount++;
    }

    if (pickupCount > MAX_PICKUP_STOPS) {
      return {
        ok: false,
        status: 400,
        code: 'STOPS_TOO_MANY',
        error: `Tối đa ${MAX_PICKUP_STOPS} điểm đón thêm`,
      };
    }

    if (dropoffCount > MAX_DROPOFF_STOPS) {
      return {
        ok: false,
        status: 400,
        code: 'STOPS_TOO_MANY',
        error: `Tối đa ${MAX_DROPOFF_STOPS} điểm trả giữa đường`,
      };
    }

    if (!address || address.length < 1 || address.length > 200) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_STOP',
        error: `Điểm dừng ${i + 1}: địa chỉ không hợp lệ (1–200 ký tự)`,
      };
    }

    if (!isValidVietnamCoord(lat, lng)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_STOP',
        error: `Điểm dừng ${i + 1}: tọa độ không hợp lệ hoặc nằm ngoài phạm vi Việt Nam`,
      };
    }

    if (hasReferenceCoords) {
      // Kiểm tra khoảng cách với điểm liền trước (< 100m = 0.1km)
      const prev = points[points.length - 1];
      const distToPrev = haversineKm(prev.lat, prev.lng, lat, lng);
      if (distToPrev < 0.1) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_STOP',
          error: `Điểm dừng ${i + 1} quá gần điểm liền kề (dưới 100 mét)`,
        };
      }
      points.push({ lat, lng });
    }

    cleaned.push({ address, lat, lng, type });
  }

  if (hasReferenceCoords && points.length > 0) {
    // Kiểm tra điểm dừng cuối với điểm đến
    const lastStop = points[points.length - 1];
    const distToDropoff = haversineKm(lastStop.lat, lastStop.lng, dropoffLat, dropoffLng);
    if (distToDropoff < 0.1) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_STOP',
        error: 'Điểm dừng cuối quá gần điểm đến (dưới 100 mét)',
      };
    }
  }

  return { ok: true, stops: cleaned };
}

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
  'hire_mode',
  'mock_driver_id',
  'driver_name',
  'driver_license',
  'support',
];

const ACTIVE_BOOKING_STATUSES = ['pending', 'accepted', 'arrived', 'in_progress'];

export function bookingsRouter(goong, admin) {
  const r = Router();
  const inFlightBookingUsers = new Set();

  // Tạo chuyến đi mới (đã qua requireAuth)
  r.post('/', async (req, res) => {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Yêu cầu đăng nhập' });
    }
    if (inFlightBookingUsers.has(userId)) {
      return res.status(409).json({
        error: 'Yêu cầu đặt xe của bạn đang được xử lý, vui lòng đợi vài giây.',
        code: 'BOOKING_IN_PROGRESS',
      });
    }

    inFlightBookingUsers.add(userId);
    try {
      // 0. Kiểm tra người dùng có đang có chuyến chưa hoàn thành không (chống spam nhiều cuốc / nhiều thiết bị)
      const bookingsTable = admin?.from?.('bookings');
      if (typeof bookingsTable?.select === 'function') {
        const { data: activeRows, error: activeErr } = await bookingsTable
          .select('id, status, service_type, created_at')
          .eq('user_id', userId)
          .in('status', ACTIVE_BOOKING_STATUSES)
          .limit(1);

        if (activeErr) {
          console.warn('[POST /bookings] Không kiểm tra được chuyến đang chạy:', activeErr.message || activeErr);
        } else if (Array.isArray(activeRows) && activeRows.length > 0) {
          const existing = activeRows[0];
          return res.status(409).json({
            error:
              'Bạn đang có một chuyến đi chưa hoàn thành. Vui lòng hoàn tất hoặc hủy chuyến hiện tại trước khi đặt chuyến mới.',
            code: 'ACTIVE_BOOKING_EXISTS',
            active_booking_id: existing.id,
            active_booking_status: existing.status,
          });
        }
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

      // 3b. Validate stops – chỉ hợp lệ với service_type = car; airport/hire_driver phải rỗng
      const rawStops = Array.isArray(req.body?.stops) ? req.body.stops : [];
      if (rawStops.length > 0 && serviceType !== 'car') {
        return res.status(400).json({
          error: 'Điểm dừng chỉ hỗ trợ cho dịch vụ đặt xe (car)',
          code: 'STOPS_NOT_SUPPORTED',
        });
      }
      const stopsResult = serviceType === 'car'
        ? validateAndCleanStops(rawStops, pickupLat, pickupLng, dropoffLat, dropoffLng)
        : { ok: true, stops: [] };
      if (!stopsResult.ok) {
        return res.status(stopsResult.status).json({ error: stopsResult.error, code: stopsResult.code });
      }
      const cleanStops = stopsResult.stops;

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
      let stopFeeTotal = 0;
      let scheduleTime = new Date();

      if (serviceType === 'hire_driver') {
        const hireMode = (req.body?.hire_mode || req.body?.details?.hire_mode) === 'trip' ? 'trip' : 'hourly';
        const rawHours = req.body?.hours ?? req.body?.details?.hours ?? (hireMode === 'trip' ? 0.5 : null);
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

        if (hireMode === 'hourly') {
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
        }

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
            // Sẽ dự phòng bằng ước lượng Haversine bên dưới nếu Goong lỗi
          }
        }
        if (distanceKm == null && isValidVietnamCoord(pickupLat, pickupLng) && isValidVietnamCoord(dropoffLat, dropoffLng)) {
          const straightKm = haversineKm(pickupLat, pickupLng, dropoffLat, dropoffLng);
          if (straightKm > 0) distanceKm = Math.round(straightKm * 1.25 * 10) / 10;
        }

        const hireResult = hireMode === 'trip'
          ? calcHireTripFare(distanceKm, pricingConfig.surges, scheduleTime)
          : calcHireFare(hireRule, parsedHours, pricingConfig.surges, scheduleTime, distanceKm);
        estimatedPrice = hireResult.fare;
        multiplier = hireResult.multiplier;
        surgeNames = hireResult.surgeNames;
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
            // Tính quãng đường theo từng chặng song song: pickup -> stop1 -> stop2 -> dropoff
            // Xây danh sách các chặng cần gọi Goong
            const waypoints = [{ lat: pickupLat, lng: pickupLng }, ...cleanStops, { lat: dropoffLat, lng: dropoffLng }];
            const legPromises = [];
            for (let i = 0; i < waypoints.length - 1; i++) {
              const from = waypoints[i];
              const to = waypoints[i + 1];
              legPromises.push(goong.direction(`${from.lat},${from.lng}`, `${to.lat},${to.lng}`));
            }
            const legResults = await Promise.all(legPromises);
            let totalDistM = 0;
            let totalDurS = 0;
            let allLegsValid = true;
            let allLegsHaveDuration = true;
            for (const d of legResults) {
              const leg = d?.routes?.[0]?.legs?.[0];
              if (!leg || typeof leg.distance?.value !== 'number') {
                allLegsValid = false;
                break;
              }
              totalDistM += leg.distance.value;
              if (leg.duration?.value != null) {
                totalDurS += leg.duration.value;
              } else {
                allLegsHaveDuration = false;
              }
            }
            if (allLegsValid && totalDistM > 0) {
              distanceKm = totalDistM / 1000;
              if (allLegsHaveDuration) {
                durationMin = Math.ceil(totalDurS / 60);
              }
            }
          } catch (goongErr) {
            console.warn('[POST /bookings] Lỗi Goong direction:', goongErr.message);
          }
        }

        if (distanceKm == null) {
          return res.status(400).json({
            error: 'Không tìm thấy tuyến đường hợp lệ giữa các điểm',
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
          carType,
          cleanStops.length
        );

        estimatedPrice = fareResult.fare;
        multiplier = fareResult.multiplier;
        surgeNames = fareResult.surgeNames;
        stopFeeTotal = fareResult.stopFeeTotal;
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
        const hireMode = (req.body?.hire_mode || req.body?.details?.hire_mode) === 'trip' ? 'trip' : 'hourly';
        const rawHours = req.body?.hours ?? req.body?.details?.hours ?? (hireMode === 'trip' ? 0.5 : 0.5);
        details.hours = Number(rawHours);
        details.hire_mode = hireMode;
      }

      details.multiplier = multiplier;
      details.surge_names = surgeNames;
      if (distanceKm != null) {
        details.distance_km = Math.round(distanceKm * 100) / 100;
      }
      if (durationMin != null) {
        details.duration_min = durationMin;
      }

      // 7. Tạo bản ghi booking (user_id lấy từ token req.user.id, status luôn 'pending')
      const stopsCount = cleanStops.length;

      const preferredDriverId =
        typeof req.body?.preferred_driver_id === 'string' && req.body.preferred_driver_id.trim()
          ? req.body.preferred_driver_id.trim()
          : null;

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
        stops: cleanStops,
        details,
        ...(preferredDriverId ? { preferred_driver_id: preferredDriverId } : {}),
      };

      // 8. Ghi vào database bằng client admin (service role), user_id lấy từ token req.user.id
      let insertPayload = { ...bookingRow };
      let { data: newBooking, error: insertError } = await admin
        .from('bookings')
        .insert(insertPayload)
        .select(
          'id, user_id, driver_id, service_type, status, pickup_address, dropoff_address, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, scheduled_at, car_type, estimated_price, distance_km, payment_method, note, stops, details, created_at'
        )
        .single();

      // Nếu lỗi do database chưa chạy migration 024 (chưa có cột stops), tự động fallback insert không kèm cột stops
      if (insertError && (insertError.message?.includes('stops') || insertError.details?.includes('stops'))) {
        console.warn('[POST /bookings] Cột stops chưa có trong DB (cần chạy migration 024), insert fallback không kèm cột stops');
        const { stops: _omitStops, ...fallbackRow } = insertPayload;
        const fallbackRes = await admin
          .from('bookings')
          .insert(fallbackRow)
          .select(
            'id, user_id, driver_id, service_type, status, pickup_address, dropoff_address, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, scheduled_at, car_type, estimated_price, distance_km, payment_method, note, details, created_at'
          )
          .single();
        if (!fallbackRes.error && fallbackRes.data) {
          newBooking = { ...fallbackRes.data, stops: cleanStops };
          insertError = null;
        }
      }

      if (insertError) {
        console.warn('[POST /bookings] Lỗi insert:', insertError.message || insertError);
        const isActiveExists =
          insertError.message?.includes('ACTIVE_BOOKING_EXISTS') ||
          insertError.details?.includes('ACTIVE_BOOKING_EXISTS');

        if (isActiveExists) {
          return res.status(409).json({
            error:
              'Bạn đang có một chuyến đi chưa hoàn thành. Vui lòng hoàn tất hoặc hủy chuyến hiện tại trước khi đặt chuyến mới.',
            code: 'ACTIVE_BOOKING_EXISTS',
          });
        }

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

        return res.status(400).json({
          error: insertError.message || 'Không thể tạo chuyến đi',
        });
      }

      return res.status(201).json({
        ...newBooking,
        distance_km: bookingRow.distance_km,
        stops_count: stopsCount,
        stop_fee_total: stopFeeTotal,
        duration_minutes: durationMin,
      });
    } catch (err) {
      console.error('[POST /bookings] Ngoại lệ không mong muốn:', err);
      return res.status(400).json({ error: err.message || 'Lỗi xử lý đặt chuyến' });
    } finally {
      inFlightBookingUsers.delete(userId);
    }
  });

  // Báo giá do SERVER tính từ quãng đường Goong và bảng giá Supabase
  r.post('/quote', async (req, res) => {
    try {
      const { pickup, dropoff, stops: rawStops, vehicleType, carType, distanceKm: bodyDistanceKm } = req.body ?? {};
      const targetCarType = carType || vehicleType;

      if (!targetCarType) {
        return res.status(400).json({ error: 'Thiếu loại xe (carType hoặc vehicleType)' });
      }

      if (!pickup && !dropoff && bodyDistanceKm == null) {
        return res.status(400).json({ error: 'Thiếu dữ liệu điểm đón/đến hoặc quãng đường' });
      }

      // Validate stops cho quote (dùng chung validateAndCleanStops)
      const stopsArr = Array.isArray(rawStops) ? rawStops : [];
      let cleanQuoteStops = [];
      if (stopsArr.length > 0) {
        const sv = validateAndCleanStops(stopsArr, pickup?.lat, pickup?.lng, dropoff?.lat, dropoff?.lng);
        if (!sv.ok) {
          return res.status(sv.status).json({ error: sv.error, code: sv.code });
        }
        cleanQuoteStops = sv.stops;
      }

      let distanceKm = null;
      let durationMin = null;
      let routePolylines = [];
      let goongAttempted = false;

      // 1. Nếu có toạ độ điểm đón và điểm đến, gọi Goong để lấy quãng đường và thời gian thực
      if (
        pickup?.lat != null &&
        pickup?.lng != null &&
        dropoff?.lat != null &&
        dropoff?.lng != null &&
        goong?.direction
      ) {
        goongAttempted = true;
        try {
          // Gọi từng chặng song song
          const waypoints = [{ lat: pickup.lat, lng: pickup.lng }, ...cleanQuoteStops, { lat: dropoff.lat, lng: dropoff.lng }];
          const legPromises = [];
          for (let i = 0; i < waypoints.length - 1; i++) {
            const from = waypoints[i];
            const to = waypoints[i + 1];
            legPromises.push(goong.direction(`${from.lat},${from.lng}`, `${to.lat},${to.lng}`));
          }
          const legResults = await Promise.all(legPromises);
          let totalDistM = 0;
          let totalDurS = 0;
          let allLegsValid = true;
          let allLegsHaveDuration = true;
          const polylines = [];
          let hasMissingPolyline = false;

          for (const d of legResults) {
            const leg = d?.routes?.[0]?.legs?.[0];
            if (!leg || typeof leg.distance?.value !== 'number') {
              allLegsValid = false;
              break;
            }
            totalDistM += leg.distance.value;
            if (leg.duration?.value != null) {
              totalDurS += leg.duration.value;
            } else {
              allLegsHaveDuration = false;
            }

            const poly = d?.routes?.[0]?.overview_polyline?.points;
            if (typeof poly === 'string' && poly.length > 0) {
              polylines.push(poly);
            } else {
              hasMissingPolyline = true;
            }
          }

          if (allLegsValid && totalDistM > 0) {
            distanceKm = totalDistM / 1000;
            if (allLegsHaveDuration) {
              durationMin = Math.ceil(totalDurS / 60);
            }
            routePolylines = hasMissingPolyline ? [] : polylines;
          }
        } catch (goongErr) {
          console.warn('[Quote] Lỗi Goong direction:', goongErr.message);
          // Goong lỗi hẳn (network/exception) -> cho phép fallback sang distanceKm gửi kèm bên dưới
          goongAttempted = false;
        }
      }

      // 2. Dự phòng: CHỈ dùng distanceKm gửi kèm nếu không gọi Goong hoặc Goong bị lỗi hẳn (exception)
      if (distanceKm == null && !goongAttempted && typeof bodyDistanceKm === 'number' && bodyDistanceKm >= 0) {
        distanceKm = bodyDistanceKm;
      }

      if (distanceKm == null) {
        return res.status(422).json({ error: 'Không tìm thấy tuyến đường hợp lệ giữa các điểm' });
      }

      // 3. Lấy cấu hình giá từ DB (có cache 60s) và tính toán
      const { rules, surges } = await getPricingConfig(admin);
      const stopsCount = cleanQuoteStops.length;
      const { baseFare, multiplier, surgeNames, fare, stopFeeTotal } = calcFare(
        rules,
        distanceKm,
        surges,
        new Date(),
        targetCarType,
        stopsCount
      );

      return res.json({
        distanceKm,
        durationMin,
        baseFare,
        multiplier,
        surgeNames,
        fare,
        stopsCount,
        stopFeeTotal,
        duration_minutes: durationMin,
        routePolylines,
      });
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
  });

  // Báo giá thuê tài xế theo giờ (Plan 1 Hybrid) hoặc theo chuyến A->B (Plan 2)
  r.post('/quote-hire', async (req, res) => {
    try {
      const { hours, startAt, pickup, dropoff, distanceKm: bodyDistanceKm, hireMode: rawHireMode } = req.body ?? {};
      const hireMode = rawHireMode === 'trip' ? 'trip' : 'hourly';

      const parsedHours = Number(hours ?? (hireMode === 'trip' ? 0.5 : NaN));
      if (isNaN(parsedHours) || parsedHours <= 0) {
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

      if (hireMode === 'hourly') {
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
      }

      let distanceKm = typeof bodyDistanceKm === 'number' && !isNaN(bodyDistanceKm) && bodyDistanceKm > 0
        ? bodyDistanceKm
        : null;
      let durationMin = null;

      if (
        pickup?.lat != null &&
        pickup?.lng != null &&
        dropoff?.lat != null &&
        dropoff?.lng != null
      ) {
        if (goong?.direction) {
          try {
            const d = await goong.direction(`${pickup.lat},${pickup.lng}`, `${dropoff.lat},${dropoff.lng}`);
            const leg = d?.routes?.[0]?.legs?.[0];
            if (leg && typeof leg.distance?.value === 'number') {
              distanceKm = leg.distance.value / 1000;
              if (leg.duration?.value != null) {
                durationMin = Math.ceil(leg.duration.value / 60);
              }
            }
          } catch {
            // Giữ fallback bên dưới
          }
        }
        if (distanceKm == null) {
          const straightKm = haversineKm(Number(pickup.lat), Number(pickup.lng), Number(dropoff.lat), Number(dropoff.lng));
          if (straightKm > 0) distanceKm = Math.round(straightKm * 1.25 * 10) / 10;
        }
      }

      if (hireMode === 'trip') {
        const result = calcHireTripFare(distanceKm, pricingConfig.surges, startTime);
        return res.json({
          hireMode: 'trip',
          hours: 0.5,
          distanceKm: result.distanceKm,
          durationMin,
          timeFare: 0,
          distanceFloor: result.baseFare,
          baseFare: result.baseFare,
          multiplier: result.multiplier,
          surgeNames: result.surgeNames,
          fare: result.fare,
        });
      }

      const result = calcHireFare(rule, parsedHours, pricingConfig.surges, startTime, distanceKm);

      return res.json({
        hireMode: 'hourly',
        hours: result.hours,
        distanceKm,
        durationMin,
        timeFare: result.timeFare,
        distanceFloor: result.distanceFloor,
        baseFare: result.baseFare,
        multiplier: result.multiplier,
        surgeNames: result.surgeNames,
        fare: result.fare,
      });
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
  });

  // POST /:id/stop - Tài xế cập nhật trạng thái điểm dừng (đã đến nơi / đã trả khách)
  r.post('/:id/stop', async (req, res) => {
    try {
      const user = req.user;
      if (!user?.id) {
        return res.status(401).json({ error: 'Thiếu token xác thực' });
      }

      const { id } = req.params;
      const { stopIndex, action } = req.body ?? {};

      if (stopIndex == null || isNaN(Number(stopIndex)) || !['arrive', 'complete'].includes(action)) {
        return res.status(400).json({ error: 'stopIndex hoặc action không hợp lệ' });
      }

      const { data: booking, error: bErr } = await admin
        .from('bookings')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (bErr || !booking) {
        return res.status(404).json({ error: 'Không tìm thấy chuyến đi' });
      }

      if (booking.driver_id !== user.id) {
        return res.status(403).json({ error: 'Chuyến đi này không thuộc về bạn' });
      }

      const stops = Array.isArray(booking.stops) ? [...booking.stops] : [];
      const idx = Number(stopIndex);
      if (idx < 0 || idx >= stops.length) {
        return res.status(400).json({ error: 'Chỉ số điểm dừng không hợp lệ' });
      }

      const targetStop = { ...stops[idx] };
      if (action === 'arrive') {
        targetStop.status = 'arrived';
        targetStop.arrived_at = new Date().toISOString();
      } else if (action === 'complete') {
        targetStop.status = 'completed';
        targetStop.completed_at = new Date().toISOString();
      }
      stops[idx] = targetStop;

      const { data: updated, error: uErr } = await admin
        .from('bookings')
        .update({ stops, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single();

      if (uErr) {
        return res.status(500).json({ error: uErr.message });
      }

      return res.json({ data: updated, success: true });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  });

  // TODO: POST /:id/cancel với lý do và phí hủy (cần chốt quy tắc).
  return r;
}
