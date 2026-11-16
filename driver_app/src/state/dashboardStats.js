// Số liệu cho trang Điều phối. Hàm thuần (không import React/Supabase) để dễ kiểm thử.

const WEEKDAY = new Intl.DateTimeFormat('vi-VN', { weekday: 'short' });

export const completedTime = (booking) => new Date(booking.completed_at || booking.updated_at || booking.created_at);
export const priceOf = (booking) => Number(booking.estimated_price || 0);

const sameDay = (a, b) => a.toDateString() === b.toDateString();

// Số chuyến và thu nhập trong ngày.
export function summarizeToday(bookings, now = new Date()) {
  return bookings.reduce(
    (total, booking) => {
      if (!sameDay(completedTime(booking), now)) return total;
      return { trips: total.trips + 1, income: total.income + priceOf(booking) };
    },
    { trips: 0, income: 0 },
  );
}

// Thu nhập 7 ngày gần nhất (cũ nhất trước, hôm nay cuối cùng).
export function lastSevenDays(bookings, now = new Date()) {
  return Array.from({ length: 7 }, (_unused, index) => {
    const date = new Date(now);
    date.setDate(date.getDate() - (6 - index));
    return {
      key: date.toDateString(),
      label: WEEKDAY.format(date),
      isToday: sameDay(date, now),
      amount: bookings.filter((b) => sameDay(completedTime(b), date)).reduce((sum, b) => sum + priceOf(b), 0),
    };
  });
}

// Tỷ lệ nhận cuốc = lời mời đã nhận / (đã nhận + bỏ qua + hết hạn).
// Lời mời đang chờ hoặc bị hủy do khách không tính vào tỷ lệ.
export function acceptanceRate(offers) {
  const counted = offers.filter((offer) => ['accepted', 'declined', 'expired'].includes(offer.status));
  const accepted = counted.filter((offer) => offer.status === 'accepted').length;
  return { accepted, total: counted.length, rate: counted.length ? accepted / counted.length : null };
}

// Gợi ý ngắn dựa trên tình trạng hiện tại của tài xế.
export function buildInsights({
  services = [],
  vehicleType = null,
  acceptance = null,
  openMaintenance = 0,
  pendingPrivate = 0,
  isOnline = false,
  hasLocation = true,
}) {
  const insights = [];

  if (pendingPrivate > 0) {
    insights.push({
      id: 'private-waiting',
      tone: 'success',
      icon: 'heart',
      text: isOnline
        ? `Có ${pendingPrivate} yêu cầu riêng từ khách quen đang chờ bạn trả lời.`
        : `Có ${pendingPrivate} yêu cầu riêng từ khách quen đang chờ. Bật trực tuyến để nhận.`,
    });
  }

  if (!services.length) {
    insights.push({
      id: 'no-services',
      tone: 'warning',
      icon: 'alert-circle',
      text: 'Bạn chưa bật dịch vụ nào nên sẽ không nhận được đơn. Bật ít nhất một dịch vụ ở phần bên dưới.',
    });
  }

  if (vehicleType === 'motorbike') {
    insights.push({
      id: 'motorbike',
      tone: 'info',
      icon: 'bicycle',
      text: 'Xe máy hiện chỉ nhận chuyến “Thuê tài xế” và đơn bảo dưỡng, đăng kiểm.',
    });
  }

  const wantsMaintenance = services.includes('maintenance') || services.includes('inspection');
  if (openMaintenance > 0 && wantsMaintenance) {
    insights.push({
      id: 'open-maintenance',
      tone: 'success',
      icon: 'construct',
      text: `Có ${openMaintenance} đơn bảo dưỡng / đăng kiểm đang chờ quanh bạn. Mở tab Bảo dưỡng để nhận.`,
    });
  }

  if (acceptance && acceptance.total >= 5 && acceptance.rate < 0.5) {
    insights.push({
      id: 'low-acceptance',
      tone: 'warning',
      icon: 'trending-down',
      text: `Bạn mới nhận ${Math.round(acceptance.rate * 100)}% lời mời gần đây. Nhận nhiều hơn giúp được ưu tiên.`,
    });
  }

  if (isOnline && !hasLocation) {
    insights.push({
      id: 'no-location',
      tone: 'warning',
      icon: 'location',
      text: 'Chưa có vị trí của bạn nên hệ thống chưa gửi được lời mời. Kiểm tra GPS hoặc đặt vị trí thủ công.',
    });
  }

  return insights;
}
