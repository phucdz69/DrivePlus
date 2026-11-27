// Bảng giá và phụ phí mặc định (dùng làm fallback khi DB chưa có hoặc lỗi kết nối)
export const DEFAULT_RULES = {
  'motorbike': {
    car_type: 'motorbike',
    base_price: 12000,
    base_km: 2,
    tiers: [
      { from_km: 3, to_km: 12, per_km: 5000 },
      { from_km: 13, to_km: 25, per_km: 4500 },
      { from_km: 26, to_km: null, per_km: 4000 },
    ],
    min_fare: 12000,
    waiting_per_hour: 30000,
    rounding: 1000,
    stop_fee: 3000,
    is_active: true,
  },
  '4seats': {
    car_type: '4seats',
    base_price: 30500,
    base_km: 2,
    tiers: [
      { from_km: 3, to_km: 12, per_km: 15500 },
      { from_km: 13, to_km: 25, per_km: 14500 },
      { from_km: 26, to_km: null, per_km: 12500 },
    ],
    min_fare: 30500,
    waiting_per_hour: 60000,
    rounding: 1000,
    stop_fee: 5000,
    is_active: true,
  },
  '7seats': {
    car_type: '7seats',
    base_price: 38000,
    base_km: 2,
    tiers: [
      { from_km: 3, to_km: 12, per_km: 19500 },
      { from_km: 13, to_km: 25, per_km: 18000 },
      { from_km: 26, to_km: null, per_km: 15500 },
    ],
    min_fare: 38000,
    waiting_per_hour: 60000,
    rounding: 1000,
    stop_fee: 5000,
    is_active: true,
  },
};

export const DEFAULT_SURGES = [
  { name: 'Giờ cao điểm sáng', multiplier: 1.2, start_time: '06:30', end_time: '09:00', is_manual: false, is_active: true },
  { name: 'Giờ cao điểm chiều', multiplier: 1.2, start_time: '16:30', end_time: '19:30', is_manual: false, is_active: true },
  { name: 'Ban đêm', multiplier: 1.15, start_time: '22:00', end_time: '05:00', is_manual: false, is_active: true },
  { name: 'Thời tiết xấu', multiplier: 1.1, start_time: null, end_time: null, is_manual: true, is_active: false },
];

export const DEFAULT_HIRE_RULE = {
  id: 'default',
  per_hour: 120000,
  min_hours: 0.5,
  extra_step_minutes: 30,
  base_km: 2,
  base_distance_price: 60000,
  per_km: 12000,
  rounding: 1000,
  is_active: true,
};

/**
 * Lấy các thành phần thời gian theo múi giờ Việt Nam (Asia/Ho_Chi_Minh).
 * @param {Date|string|number} now
 * @returns {{ timeStr: string, hour: number, minute: number, dayOfWeek: number }}
 */
export function getVietnamTimeParts(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(d);
  const map = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  const hour = parseInt(map.hour, 10);
  const minute = parseInt(map.minute, 10);
  const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  const year = parseInt(map.year, 10);
  const month = parseInt(map.month, 10) - 1;
  const day = parseInt(map.day, 10);
  const dayOfWeek = new Date(Date.UTC(year, month, day)).getUTCDay();

  return { timeStr, hour, minute, dayOfWeek };
}

/**
 * Kiểm tra xem một phụ phí (surge) có đang áp dụng tại thời điểm `now` hay không.
 * Xử lý khung giờ qua nửa đêm (ví dụ: 22:00 -> 05:00).
 * @param {object} surge
 * @param {Date|string|number} now
 * @returns {boolean}
 */
export function isSurgeActive(surge, now = new Date()) {
  if (!surge || !surge.is_active) return false;

  // Surge thủ công bật tắt trực tiếp, không phụ thuộc giờ
  if (surge.is_manual && !surge.start_time && !surge.end_time) {
    return true;
  }

  // Surge theo khung giờ
  if (surge.start_time && surge.end_time) {
    const { timeStr, dayOfWeek } = getVietnamTimeParts(now);

    if (Array.isArray(surge.days) && surge.days.length > 0) {
      if (!surge.days.includes(dayOfWeek)) {
        return false;
      }
    }

    const start = surge.start_time.slice(0, 5);
    const end = surge.end_time.slice(0, 5);

    if (start <= end) {
      return timeStr >= start && timeStr < end;
    } else {
      // Khung giờ qua nửa đêm (vd: 22:00 -> 05:00)
      return timeStr >= start || timeStr < end;
    }
  }

  return true;
}

/**
 * Hàm thuần tính giá cước theo bậc và phụ phí.
 *
 * @param {object|Array|string} rules Quy tắc tính giá (Map, Array hoặc 1 rule object)
 * @param {number} distanceKm Quãng đường (km)
 * @param {Array} [surges=[]] Danh sách phụ phí
 * @param {Date|string|number} [now=new Date()] Thời điểm tính giá (múi giờ Asia/Ho_Chi_Minh)
 * @param {string} [carType=null] Mã loại xe (ví dụ: '4seats', '7seats')
 * @param {number} [stopCount=0] Số điểm dừng (mỗi điểm dừng tính thêm stop_fee của rule, không nhân surge)
 * @returns {{ baseFare: number, multiplier: number, fare: number, surgeNames: string[], breakdown: Array, stopFeePerStop: number, stopFeeTotal: number }}
 */
export function calcFare(rules, distanceKm, surges = [], now = new Date(), carType = null, stopCount = 0) {
  if (typeof distanceKm !== 'number' || isNaN(distanceKm) || distanceKm < 0) {
    throw new Error('Quãng đường không hợp lệ');
  }

  // 1. Phân giải rule áp dụng cho loại xe
  let rule = null;

  if (typeof rules === 'string') {
    // Trường hợp gọi dạng cũ hoặc truyền carType làm tham số 1
    const targetType = rules;
    rule = DEFAULT_RULES[targetType];
  } else if (Array.isArray(rules)) {
    const targetType = carType || '4seats';
    rule = rules.find((r) => r.car_type === targetType && r.is_active !== false);
  } else if (rules && typeof rules === 'object') {
    if (rules.tiers && rules.base_price !== undefined) {
      // Single rule object
      if (carType && rules.car_type && rules.car_type !== carType) {
        throw new Error('Loại xe không hợp lệ');
      }
      rule = rules;
    } else {
      // Map of rules keyed by car_type
      const targetType = carType || '4seats';
      rule = rules[targetType];
    }
  }

  if (!rule) {
    throw new Error('Loại xe không hợp lệ');
  }

  // 2. Tính giá theo bậc (Tiered Pricing)
  const baseKm = Number(rule.base_km || 2);
  const basePrice = Number(rule.base_price || 0);
  const minFare = Number(rule.min_fare || basePrice);
  const rounding = Number(rule.rounding || 1000);
  const stopFeePerStop = Number(rule.stop_fee != null ? rule.stop_fee : 5000);
  const validStopCount = typeof stopCount === 'number' && !isNaN(stopCount) && stopCount > 0 ? Math.floor(stopCount) : 0;
  const stopFeeTotal = stopFeePerStop * validStopCount;
  const tiers = Array.isArray(rule.tiers) ? rule.tiers : [];

  let accumulatedFare = basePrice;
  const breakdown = [
    {
      tier: `0 - ${baseKm} km`,
      distanceKm: Math.min(distanceKm, baseKm),
      ratePerKm: 0,
      fare: basePrice,
    },
  ];

  let prevKm = baseKm;
  for (const tier of tiers) {
    if (distanceKm <= prevKm) break;

    const upperLimit = tier.to_km != null ? Number(tier.to_km) : Infinity;
    const kmInTier = Math.min(distanceKm, upperLimit) - prevKm;

    if (kmInTier > 0) {
      const rate = Number(tier.per_km || 0);
      const tierFare = kmInTier * rate;
      accumulatedFare += tierFare;

      breakdown.push({
        tier: `${tier.from_km} - ${tier.to_km ?? '∞'} km`,
        distanceKm: kmInTier,
        ratePerKm: rate,
        fare: tierFare,
      });

      prevKm = upperLimit;
    }
  }

  // Áp dụng giá tối thiểu (min_fare)
  const baseFare = Math.max(accumulatedFare, minFare);

  // 3. Tính hệ số surge
  const activeSurges = (surges || []).filter((s) => isSurgeActive(s, now));
  const surgeNames = activeSurges.map((s) => s.name);

  let multiplier = 1.0;
  if (activeSurges.length > 0) {
    multiplier = Math.max(1.0, ...activeSurges.map((s) => Number(s.multiplier)));
  }

  // 4. Nhân hệ số surge cho giá chặng, cộng phí điểm dừng (không nhân surge), rồi làm tròn theo rounding
  const rawFare = baseFare * multiplier + stopFeeTotal;
  const fare = Math.round(rawFare / rounding) * rounding;

  return {
    baseFare,
    multiplier,
    fare,
    surgeNames,
    breakdown,
    stopFeePerStop,
    stopFeeTotal,
  };
}

/**
 * Hàm thuần tính giá cước thuê tài xế theo giờ kết hợp sàn tối thiểu theo quãng đường.
 * Tránh trường hợp khách thuê 0.5h nhưng đi đường dài dẫn đến đơn giá/km quá thấp (~1.500đ/km).
 *
 * @param {object} rule Quy tắc giá thuê (min_hours, per_hour, extra_step_minutes, rounding, base_km, base_distance_price, per_km)
 * @param {number} hours Số giờ thuê (số dương)
 * @param {Array} [surges=[]] Danh sách phụ phí
 * @param {Date|string|number} [now=new Date()] Thời điểm bắt đầu thuê (múi giờ Asia/Ho_Chi_Minh)
 * @param {number|null} [distanceKm=null] Quãng đường chuyến đi (km) để áp dụng giá sàn theo km
 * @returns {{ hours: number, timeFare: number, distanceFloor: number, baseFare: number, multiplier: number, surgeNames: string[], fare: number }}
 */
export function calcHireFare(rule, hours, surges = [], now = new Date(), distanceKm = null) {
  if (typeof hours !== 'number' || isNaN(hours) || hours <= 0) {
    throw new Error('Số giờ thuê không hợp lệ');
  }

  if (!rule || typeof rule !== 'object') {
    throw new Error('Quy tắc giá thuê tài xế không hợp lệ');
  }

  const minHours = Number(rule.min_hours);
  const perHour = Number(rule.per_hour);
  const extraStepMinutes = Number(rule.extra_step_minutes);
  const rounding = Number(rule.rounding || 1);
  const stepHours = extraStepMinutes / 60;

  if (isNaN(minHours) || isNaN(perHour) || isNaN(stepHours) || stepHours <= 0) {
    throw new Error('Quy tắc giá thuê tài xế không hợp lệ');
  }

  // Giờ tối thiểu từ database rule
  if (hours < minHours) {
    throw new Error(`Số giờ thuê tối thiểu là ${minHours} giờ`);
  }

  // Bội số của bước extra_step_minutes
  const steps = (hours - minHours) / stepHours;
  if (Math.abs(steps - Math.round(steps)) > 1e-6) {
    throw new Error(`Số giờ thuê phải là bội số của ${stepHours} giờ`);
  }

  const chargedHours = hours;

  // 2. Giá theo giờ & giá sàn theo quãng đường (lấy mức cao hơn)
  const timeFare = Math.round(chargedHours * perHour);
  let distanceFloor = 0;
  if (typeof distanceKm === 'number' && !isNaN(distanceKm) && distanceKm > 0) {
    const baseKm = Number(rule.base_km ?? DEFAULT_HIRE_RULE.base_km ?? 2);
    const baseDistancePrice = Number(rule.base_distance_price ?? DEFAULT_HIRE_RULE.base_distance_price ?? 60000);
    const perKm = Number(rule.per_km ?? DEFAULT_HIRE_RULE.per_km ?? 12000);
    distanceFloor = Math.round(baseDistancePrice + Math.max(0, distanceKm - baseKm) * perKm);
  }
  const baseFare = Math.max(timeFare, distanceFloor);

  // 3. Hệ số surge lớn nhất tại thời điểm bắt đầu thuê
  const activeSurges = (surges || []).filter((s) => isSurgeActive(s, now));
  const surgeNames = activeSurges.map((s) => s.name);

  let multiplier = 1.0;
  if (activeSurges.length > 0) {
    multiplier = Math.max(1.0, ...activeSurges.map((s) => Number(s.multiplier)));
  }

  // 4. Áp dụng surge và làm tròn theo rounding
  const rawFare = baseFare * multiplier;
  const fare = Math.round(rawFare / rounding) * rounding;

  return {
    hours: chargedHours,
    timeFare,
    distanceFloor,
    baseFare,
    multiplier,
    surgeNames,
    fare,
  };
}

/**
 * Gói thuê tài xế đi 1 chuyến (A -> B), khách không cần ước lượng số giờ.
 * Mở cửa 2 km đầu 90.000đ, km 3-15 tính 15.000đ/km, từ km 16 tính 12.000đ/km.
 *
 * @param {number|null} distanceKm
 * @param {Array} [surges=[]]
 * @param {Date|string|number} [now=new Date()]
 * @returns {{ distanceKm: number, baseFare: number, multiplier: number, surgeNames: string[], fare: number }}
 */
export function calcHireTripFare(distanceKm, surges = [], now = new Date()) {
  const validKm = typeof distanceKm === 'number' && !isNaN(distanceKm) && distanceKm > 0 ? distanceKm : 0;
  let baseFare = 90000;
  if (validKm > 2) {
    const midKm = Math.min(validKm, 15) - 2;
    const farKm = Math.max(0, validKm - 15);
    baseFare += midKm * 15000 + farKm * 12000;
  }
  baseFare = Math.round(baseFare);

  const activeSurges = (surges || []).filter((s) => isSurgeActive(s, now));
  const surgeNames = activeSurges.map((s) => s.name);
  let multiplier = 1.0;
  if (activeSurges.length > 0) {
    multiplier = Math.max(1.0, ...activeSurges.map((s) => Number(s.multiplier)));
  }

  const fare = Math.round((baseFare * multiplier) / 1000) * 1000;
  return {
    distanceKm: validKm,
    baseFare,
    multiplier,
    surgeNames,
    fare,
  };
}

// ============================================================================
// LỚP ĐỌC CẤU HÌNH DB VỚI CACHE 60 GIÂY
// ============================================================================

let pricingCache = {
  rules: null,
  surges: null,
  cachedAt: 0,
};

const CACHE_TTL_MS = 60 * 1000; // 60 giây

/**
 * Xóa cache giá (hữu ích cho unit test hoặc cập nhật admin).
 */
export function clearPricingCache() {
  pricingCache = {
    rules: null,
    surges: null,
    cachedAt: 0,
  };
}

/**
 * Đọc bảng giá và phụ phí từ Supabase DB với cache bộ nhớ 60s.
 * @param {object} admin Supabase Admin client
 * @param {boolean} [forceRefresh=false]
 * @returns {Promise<{ rules: Record<string, object>, surges: Array }>}
 */
export async function getPricingConfig(admin, forceRefresh = false) {
  const now = Date.now();
  if (
    !forceRefresh &&
    pricingCache.rules &&
    pricingCache.surges &&
    now - pricingCache.cachedAt < CACHE_TTL_MS
  ) {
    return { rules: pricingCache.rules, surges: pricingCache.surges };
  }

  if (!admin) {
    return { rules: DEFAULT_RULES, surges: DEFAULT_SURGES };
  }

  try {
    const [rulesRes, surgesRes] = await Promise.all([
      admin.from('pricing_rules').select('*').eq('is_active', true),
      admin.from('pricing_surges').select('*').eq('is_active', true),
    ]);

    let rulesMap = {};
    if (rulesRes.data && rulesRes.data.length > 0) {
      for (const r of rulesRes.data) {
        rulesMap[r.car_type] = r;
      }
    } else {
      rulesMap = { ...DEFAULT_RULES };
    }

    const surgesList =
      surgesRes.data && surgesRes.data.length > 0
        ? surgesRes.data
        : [...DEFAULT_SURGES];

    pricingCache = {
      rules: rulesMap,
      surges: surgesList,
      cachedAt: now,
    };

    return { rules: pricingCache.rules, surges: pricingCache.surges };
  } catch (err) {
    console.warn('[Pricing] Lỗi đọc bảng giá từ DB, dùng cache/fallback:', err?.message || err);
    return {
      rules: pricingCache.rules || DEFAULT_RULES,
      surges: pricingCache.surges || DEFAULT_SURGES,
    };
  }
}

// Cache cấu hình giá thuê tài xế
let hirePricingCache = {
  rule: null,
  cachedAt: 0,
};

export function clearHirePricingCache() {
  hirePricingCache = {
    rule: null,
    cachedAt: 0,
  };
}

export async function getHirePricingConfig(admin, forceRefresh = false) {
  const now = Date.now();
  if (
    !forceRefresh &&
    hirePricingCache.rule &&
    now - hirePricingCache.cachedAt < CACHE_TTL_MS
  ) {
    return hirePricingCache.rule;
  }

  if (!admin) {
    return DEFAULT_HIRE_RULE;
  }

  try {
    const { data } = await admin
      .from('hire_pricing_rules')
      .select('*')
      .eq('id', 'default')
      .eq('is_active', true)
      .maybeSingle();

    hirePricingCache = {
      rule: data || DEFAULT_HIRE_RULE,
      cachedAt: now,
    };
    return hirePricingCache.rule;
  } catch (err) {
    console.warn('[HirePricing] Lỗi đọc quy tắc thuê lái từ DB, dùng cache/fallback:', err?.message || err);
    return hirePricingCache.rule || DEFAULT_HIRE_RULE;
  }
}
