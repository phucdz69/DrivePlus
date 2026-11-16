const BASE_FARE = 30500; // 2 km đầu
const BASE_KM = 2;
const TIERS = [
  { untilKm: 12, perKm: 15200 }, // km 3 -> 12
  { untilKm: 25, perKm: 14700 }, // km 13 -> 25
  { untilKm: Infinity, perKm: 13300 }, // km 26 trở đi
];

// Hệ số theo loại xe (số mẫu, không phải giá chính thức)
const CAR_MULTIPLIER = {
  '4seats': 1,
  '7seats': 1.2,
  '16seats': 1.8,
  luxury: 1.6,
};

export const calculateFare = (distanceKm, carType = '4seats') => {
  let fare = BASE_FARE;
  let from = BASE_KM;

  for (const tier of TIERS) {
    if (distanceKm <= from) break;
    const km = Math.min(distanceKm, tier.untilKm) - from;
    fare += km * tier.perKm;
    from = tier.untilKm;
  }

  fare *= CAR_MULTIPLIER[carType] ?? 1;
  return Math.round(fare / 1000) * 1000; // làm tròn đến nghìn đồng
};

export const formatPrice = (n) =>
  n == null ? '' : `${Number(n).toLocaleString('vi-VN')}đ`;