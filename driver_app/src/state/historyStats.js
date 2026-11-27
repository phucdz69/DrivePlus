// Gộp và nhóm lịch sử làm việc của tài xế (chuyến đi + đơn bảo dưỡng/đăng kiểm). Hàm thuần để dễ kiểm thử.
import { SERVICE_LABEL } from '../constants/serviceLabels.js';

const sameDay = (a, b) => a.toDateString() === b.toDateString();

const pad = (n) => String(n).padStart(2, '0');
export const formatDate = (date) => `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
export const formatClock = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

// Chuyến đi: bookings đã hoàn thành hoặc bị hủy sau khi tài xế nhận.
export function tripToItem(trip) {
  const time = new Date(trip.completed_at || trip.updated_at || trip.created_at);
  return {
    key: `trip_${trip.id}`,
    id: trip.id,
    kind: 'trip',
    title: SERVICE_LABEL[trip.service_type] ?? trip.service_type,
    status: trip.status,
    time,
    amount: Number(trip.estimated_price || 0),
    from: trip.pickup_address,
    to: trip.dropoff_address,
    raw: trip,
  };
}

// Đơn bảo dưỡng/đăng kiểm tài xế đã làm: CHỈ tính hoàn thành & cộng thu nhập khi status = 'completed'
// (đồng nghĩa khách đã duyệt báo giá và hoàn tất bàn giao trả xe).
export function jobToItem(job) {
  const done = job.status === 'completed';
  const status = done ? 'completed' : job.status === 'cancelled' ? 'cancelled' : 'pending';
  const time = new Date(job.updated_at || job.scheduled_at || job.created_at);
  const negotiatedTotal = Number(job.repair_quote || 0) + Number(job.transport_fee || 0);
  return {
    key: `maint_${job.id}`,
    id: job.id,
    kind: 'maintenance',
    title: job.service_type === 'inspection' ? 'Đăng kiểm hộ' : 'Bảo dưỡng xe',
    status,
    time,
    amount: done ? (negotiatedTotal > 0 ? negotiatedTotal : Number(job.total_price || 0)) : 0,
    from: job.pickup_address,
    to: job.center_name,
    raw: job,
  };
}

export function mergeHistory(trips, jobs) {
  return [...trips.map(tripToItem), ...jobs.map(jobToItem)].sort((a, b) => b.time - a.time);
}

export function filterHistory(items, filter) {
  if (filter === 'completed') return items.filter((item) => item.status === 'completed');
  if (filter === 'cancelled') return items.filter((item) => item.status === 'cancelled');
  return items;
}

export function summarizeHistory(items) {
  const completed = items.filter((item) => item.status === 'completed');
  return {
    total: items.length,
    completed: completed.length,
    cancelled: items.length - completed.length,
    income: completed.reduce((sum, item) => sum + item.amount, 0),
  };
}

// Nhóm theo ngày: "Hôm nay", "Hôm qua", hoặc dd/mm/yyyy.
export function groupByDay(items, now = new Date()) {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const groups = [];
  items.forEach((item) => {
    const title = sameDay(item.time, now) ? 'Hôm nay' : sameDay(item.time, yesterday) ? 'Hôm qua' : formatDate(item.time);
    const last = groups[groups.length - 1];
    if (last && last.title === title) last.items.push(item);
    else groups.push({ title, items: [item] });
  });
  return groups;
}
