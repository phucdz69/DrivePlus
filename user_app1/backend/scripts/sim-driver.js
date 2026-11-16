// Chỉ dùng để kiểm thử khi chưa có app tài xế thật. Không dùng trong sản xuất.
import { loadConfig } from '../src/config.js';
import { makeAdminClient } from '../src/supabase.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const VALID_ACTIONS = [
  'online',
  'move',
  'offers',
  'accept',
  'auto-accept',
  'decline',
  'arrive',
  'start',
  'complete',
  'cancel',
  'offline',
  'status',
];

const VALID_CANCEL_REASONS = [
  'vehicle_issue',
  'customer_no_show',
  'customer_unreachable',
  'emergency',
  'other',
];

async function countdown(seconds, warningMessage) {
  console.log(`\n⚠️  ${warningMessage}`);
  for (let i = seconds; i > 0; i--) {
    process.stdout.write(`   Thực hiện sau ${i}s... (Ctrl+C để hủy)\r`);
    await sleep(1000);
  }
  process.stdout.write('                                        \r');
}

async function findDriverByEmail(admin, email) {
  const { data: profile, error: pErr } = await admin
    .from('profiles')
    .select('id, email, full_name, phone, role')
    .ilike('email', email)
    .maybeSingle();

  if (pErr) throw new Error(`Lỗi tra cứu profiles: ${pErr.message}`);
  if (!profile) {
    throw new Error(`Không tìm thấy hồ sơ người dùng với email: ${email}`);
  }

  const { data: driver, error: dErr } = await admin
    .from('drivers')
    .select('*')
    .eq('id', profile.id)
    .maybeSingle();

  if (dErr) throw new Error(`Lỗi tra cứu drivers: ${dErr.message}`);
  if (!driver) {
    throw new Error(`Người dùng ${email} (ID: ${profile.id}) chưa được cấu hình là tài xế trong bảng drivers.`);
  }

  return { profile, driver };
}

async function getCurrentTrip(admin, driverId) {
  const { data, error } = await admin
    .from('bookings')
    .select('id, status, service_type, car_type, pickup_address, dropoff_address, estimated_price, payment_method, arrived_at, started_at, user_id')
    .eq('driver_id', driverId)
    .in('status', ['accepted', 'arrived', 'in_progress'])
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(`Lỗi lấy chuyến hiện tại: ${error.message}`);
  return data;
}

async function getActiveOffers(admin, driverId) {
  const nowIso = new Date().toISOString();
  const { data, error } = await admin
    .from('booking_offers')
    .select('id, booking_id, status, attempt, distance_km, score, offered_at, expires_at')
    .eq('driver_id', driverId)
    .eq('status', 'offered')
    .gt('expires_at', nowIso)
    .order('offered_at', { ascending: false });

  if (error) throw new Error(`Lỗi lấy lời mời chuyến: ${error.message}`);
  return data || [];
}

async function main() {
  const args = process.argv.slice(2);
  const [driverEmail, action, ...params] = args;

  if (!driverEmail || !action) {
    console.log(`
Cú pháp sử dụng:
  node --env-file=.env scripts/sim-driver.js <driver_email> <hành động> [tham số]

Các hành động hỗ trợ:
  online <lat> <lng>     Bật online và cập nhật tọa độ GPS
  move <lat> <lng>       Cập nhật tọa độ GPS tài xế
  offers                 Xem danh sách các lời mời chuyến đi đang chờ (còn hạn)
  accept [offer_id]      Nhận lời mời chuyến đi (mặc định lấy lời mời mới nhất)
  auto-accept [số_giây]  Tự động chờ và nhận ngay lời mời chuyến đi mới (mặc định 90s)
  decline [offer_id]     Từ chối lời mời chuyến đi (mặc định lấy lời mời mới nhất)
  arrive [booking_id]    Báo đã đến điểm đón (accepted -> arrived)
  start [booking_id]     Báo bắt đầu chuyến đi chở khách (arrived -> in_progress)
  complete [booking_id]  Báo hoàn thành chuyến đi (in_progress -> completed, trừ tiền ví)
  cancel [lý do] [b_id]  Tài xế hủy chuyến (lý do: vehicle_issue, customer_no_show, emergency, other)
  offline                Tắt trạng thái online
  status                 Xem thông tin, tọa độ và trạng thái chuyến của tài xế

Ví dụ sử dụng:
  node --env-file=.env scripts/sim-driver.js taixe1@driveplus.vn auto-accept 60
  node --env-file=.env scripts/sim-driver.js taixe1@driveplus.vn online 21.0285 105.8542
  node --env-file=.env scripts/sim-driver.js taixe1@driveplus.vn status
`);
    process.exit(1);
  }

  const act = action.toLowerCase();
  if (!VALID_ACTIONS.includes(act)) {
    console.error(`❌ Hành động không hợp lệ: "${action}". Các hành động cho phép: ${VALID_ACTIONS.join(', ')}`);
    process.exit(1);
  }

  const cfg = loadConfig();
  const admin = makeAdminClient(cfg);

  const { profile, driver } = await findDriverByEmail(admin, driverEmail);
  const driverId = driver.id;

  console.log(`\n======================================================`);
  console.log(`🚗 SIMULATOR TÀI XẾ: ${profile.full_name || 'Chưa đặt tên'} (${profile.email})`);
  console.log(`   Driver ID: ${driverId} | Biển số: ${driver.vehicle_plate || 'N/A'}`);
  console.log(`   Hành động: ${act.toUpperCase()}`);
  console.log(`======================================================`);

  switch (act) {
    case 'status': {
      console.log(`\nThông tin tài xế hiện tại:`);
      console.log(`- Trạng thái hoạt động: ${driver.status}`);
      console.log(`- Online: ${driver.is_online ? '🟢 BẬT (Đang online)' : '⚪ TẮT (Ngoại tuyến)'}`);
      console.log(`- Vị trí GPS: ${driver.lat ?? 'Chưa có'}, ${driver.lng ?? 'Chưa có'}`);
      console.log(`- Cập nhật GPS lần cuối: ${driver.location_updated_at || 'Chưa cập nhật'}`);

      const offers = await getActiveOffers(admin, driverId);
      console.log(`- Lời mời đang chờ phản hồi (${offers.length}):`);
      offers.forEach((o, i) => {
        console.log(`  [${i + 1}] Offer ID: ${o.id} | Booking ID: ${o.booking_id} | Hết hạn: ${o.expires_at} | Khoảng cách: ${o.distance_km}km`);
      });

      const currentTrip = await getCurrentTrip(admin, driverId);
      if (currentTrip) {
        console.log(`- Chuyến xe đang chạy:`);
        console.log(`  * Booking ID: ${currentTrip.id}`);
        console.log(`  * Trạng thái: ${currentTrip.status}`);
        console.log(`  * Dịch vụ: ${currentTrip.service_type} (${currentTrip.car_type || 'N/A'})`);
        console.log(`  * Đón: ${currentTrip.pickup_address}`);
        console.log(`  * Đến: ${currentTrip.dropoff_address}`);
        console.log(`  * Giá cước: ${Number(currentTrip.estimated_price).toLocaleString('vi-VN')}đ (${currentTrip.payment_method})`);
      } else {
        console.log(`- Chuyến xe đang chạy: (Không có chuyến nào đang xử lý)`);
      }
      break;
    }

    case 'offers': {
      const offers = await getActiveOffers(admin, driverId);
      if (offers.length === 0) {
        console.log(`\nKhông có lời mời chuyến đi nào đang chờ.`);
      } else {
        console.log(`\nDanh sách ${offers.length} lời mời chuyến đi:`);
        for (const o of offers) {
          const { data: b } = await admin
            .from('bookings')
            .select('pickup_address, dropoff_address, estimated_price, service_type')
            .eq('id', o.booking_id)
            .maybeSingle();
          console.log(`------------------------------------------------------`);
          console.log(`Offer ID:   ${o.id}`);
          console.log(`Booking ID: ${o.booking_id}`);
          console.log(`Hết hạn:    ${o.expires_at}`);
          console.log(`Khoảng cách:${o.distance_km} km`);
          if (b) {
            console.log(`Chuyến đi:  ${b.service_type} | ${Number(b.estimated_price).toLocaleString('vi-VN')}đ`);
            console.log(`Đón:        ${b.pickup_address}`);
            console.log(`Trả:        ${b.dropoff_address}`);
          }
        }
      }
      break;
    }

    case 'online': {
      const lat = parseFloat(params[0]);
      const lng = parseFloat(params[1]);
      if (isNaN(lat) || isNaN(lng)) {
        console.error(`❌ Cú pháp: online <lat> <lng>. Ví dụ: online 21.0285 105.8542`);
        process.exit(1);
      }
      await countdown(3, `Bật Online cho tài xế với tọa độ (${lat}, ${lng})`);
      const { error } = await admin
        .from('drivers')
        .update({
          is_online: true,
          lat,
          lng,
          location_updated_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', driverId);

      if (error) throw new Error(`Lỗi cập nhật online: ${error.message}`);
      console.log(`✅ Đã bật Online thành công cho tài xế tại (${lat}, ${lng}).`);
      break;
    }

    case 'move': {
      const lat = parseFloat(params[0]);
      const lng = parseFloat(params[1]);
      if (isNaN(lat) || isNaN(lng)) {
        console.error(`❌ Cú pháp: move <lat> <lng>. Ví dụ: move 21.0290 105.8550`);
        process.exit(1);
      }
      await countdown(3, `Cập nhật tọa độ di chuyển đến (${lat}, ${lng})`);
      const { error } = await admin
        .from('drivers')
        .update({
          lat,
          lng,
          location_updated_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', driverId);

      if (error) throw new Error(`Lỗi cập nhật vị trí: ${error.message}`);
      console.log(`✅ Đã cập nhật tọa độ mới: (${lat}, ${lng}).`);
      break;
    }

    case 'offline': {
      await countdown(3, `Tắt trạng thái Online`);
      const { error } = await admin
        .from('drivers')
        .update({
          is_online: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', driverId);

      if (error) throw new Error(`Lỗi tắt online: ${error.message}`);
      console.log(`✅ Đã chuyển tài xế sang trạng thái Ngoại tuyến (offline).`);
      break;
    }

    case 'accept': {
      let offerId = params[0];
      if (!offerId) {
        const offers = await getActiveOffers(admin, driverId);
        if (offers.length === 0) {
          console.error(`❌ Không tìm thấy lời mời nào đang chờ để nhận.`);
          process.exit(1);
        }
        offerId = offers[0].id;
        console.log(`ℹ️ Tự động chọn lời mời mới nhất: ${offerId}`);
      }
      await countdown(3, `Chấp nhận lời mời chuyến đi ${offerId}`);
      const { data: bookingId, error } = await admin.rpc('accept_offer_for_driver', {
        p_offer: offerId,
        p_driver: driverId,
      });

      if (error) throw new Error(`Lỗi gọi accept_offer_for_driver: ${error.message}`);
      if (!bookingId) {
        console.error(`❌ Không thể nhận chuyến (lời mời có thể đã hết hạn hoặc tài xế đang bận chuyến khác).`);
        process.exit(1);
      }
      console.log(`✅ Nhận chuyến thành công! Booking ID: ${bookingId}`);
      break;
    }

    case 'auto-accept': {
      const rawSec = params[0];
      const durationSeconds = rawSec ? parseInt(rawSec, 10) : 90;
      if (isNaN(durationSeconds) || durationSeconds <= 0) {
        console.error(`❌ Số giây không hợp lệ: "${rawSec}". Vui lòng nhập số nguyên dương (mặc định: 90).`);
        process.exit(1);
      }

      await countdown(3, `Bật chế độ tự động nhận lời mời (auto-accept) trong tối đa ${durationSeconds} giây`);

      let stopped = false;
      const onSigInt = () => {
        stopped = true;
        process.stdout.write('\n\n🛑 Đã dừng chế độ auto-accept theo yêu cầu (Ctrl+C).\n\n');
        process.exit(0);
      };
      process.on('SIGINT', onSigInt);

      console.log(`\n⏳ Đang lắng nghe lời mời chuyến đi mới (tối đa ${durationSeconds}s)... (Bấm Ctrl+C để thoát)\n`);

      let elapsed = 0;
      let accepted = false;

      while (elapsed < durationSeconds && !stopped) {
        const offers = await getActiveOffers(admin, driverId);
        if (offers.length > 0) {
          const targetOffer = offers[0];
          const { data: bookingId, error } = await admin.rpc('accept_offer_for_driver', {
            p_offer: targetOffer.id,
            p_driver: driverId,
          });

          if (error) {
            console.error(`\n❌ Lỗi khi nhận lời mời ${targetOffer.id}: ${error.message}`);
          } else if (bookingId) {
            accepted = true;
            const acceptedAt = new Date().toLocaleString('vi-VN');

            const { data: b } = await admin
              .from('bookings')
              .select('pickup_address, dropoff_address, estimated_price, service_type')
              .eq('id', bookingId)
              .maybeSingle();

            const priceStr =
              b?.estimated_price != null
                ? `${Number(b.estimated_price).toLocaleString('vi-VN')}đ`
                : 'N/A';

            process.stdout.write('                                                                \r');
            console.log(`======================================================`);
            console.log(`🎉 TỰ ĐỘNG NHẬN CHUYẾN THÀNH CÔNG!`);
            console.log(`- Booking ID:     ${bookingId}`);
            console.log(`- Giá cước:       ${priceStr}`);
            console.log(`- Điểm đón:       ${b?.pickup_address || 'N/A'}`);
            console.log(`- Điểm trả:       ${b?.dropoff_address || 'N/A'}`);
            console.log(`- Thời điểm nhận: ${acceptedAt}`);
            console.log(`======================================================\n`);

            process.removeListener('SIGINT', onSigInt);
            process.exit(0);
          }
        }

        elapsed++;
        process.stdout.write(`   [${elapsed}/${durationSeconds}s] Đang chờ lời mời chuyến đi mới...\r`);
        await sleep(1000);
      }

      process.removeListener('SIGINT', onSigInt);

      if (!accepted && !stopped) {
        process.stdout.write('                                                                \r');
        console.log(`Không có lời mời nào trong ${durationSeconds} giây.\n`);
        process.exit(0);
      }
      break;
    }

    case 'decline': {
      let offerId = params[0];
      if (!offerId) {
        const offers = await getActiveOffers(admin, driverId);
        if (offers.length === 0) {
          console.error(`❌ Không tìm thấy lời mời nào đang chờ để từ chối.`);
          process.exit(1);
        }
        offerId = offers[0].id;
        console.log(`ℹ️ Tự động chọn lời mời mới nhất: ${offerId}`);
      }
      await countdown(3, `Từ chối lời mời chuyến đi ${offerId}`);
      const { data: success, error } = await admin.rpc('decline_offer_for_driver', {
        p_offer: offerId,
        p_driver: driverId,
      });

      if (error) throw new Error(`Lỗi gọi decline_offer_for_driver: ${error.message}`);
      if (!success) {
        console.error(`❌ Không thể từ chối lời mời (lời mời không tồn tại hoặc đã xử lý).`);
        process.exit(1);
      }
      console.log(`✅ Đã từ chối lời mời ${offerId}. Hệ thống sẽ điều phối tiếp.`);
      break;
    }

    case 'arrive': {
      let bookingId = params[0];
      if (!bookingId) {
        const trip = await getCurrentTrip(admin, driverId);
        if (!trip || trip.status !== 'accepted') {
          console.error(`❌ Không tìm thấy chuyến ở trạng thái 'accepted' để báo đến.`);
          process.exit(1);
        }
        bookingId = trip.id;
      }
      await countdown(3, `Báo tài xế ĐÃ ĐẾN điểm đón cho chuyến ${bookingId}`);
      const { data: ok, error } = await admin.rpc('advance_trip_for_driver', {
        p_booking: bookingId,
        p_driver: driverId,
        p_from: 'accepted',
        p_to: 'arrived',
      });

      if (error) throw new Error(`Lỗi cập nhật arrived: ${error.message}`);
      if (!ok) {
        console.error(`❌ Cập nhật thất bại. Chuyến không ở trạng thái 'accepted' hoặc không thuộc tài xế này.`);
        process.exit(1);
      }
      console.log(`✅ Đã chuyển chuyến sang 'arrived' (Đã đến điểm đón).`);
      break;
    }

    case 'start': {
      let bookingId = params[0];
      if (!bookingId) {
        const trip = await getCurrentTrip(admin, driverId);
        if (!trip || trip.status !== 'arrived') {
          console.error(`❌ Không tìm thấy chuyến ở trạng thái 'arrived' để bắt đầu.`);
          process.exit(1);
        }
        bookingId = trip.id;
      }
      await countdown(3, `Bắt đầu chở khách (in_progress) cho chuyến ${bookingId}`);
      const { data: ok, error } = await admin.rpc('advance_trip_for_driver', {
        p_booking: bookingId,
        p_driver: driverId,
        p_from: 'arrived',
        p_to: 'in_progress',
      });

      if (error) throw new Error(`Lỗi cập nhật start: ${error.message}`);
      if (!ok) {
        console.error(`❌ Cập nhật thất bại. Chuyến không ở trạng thái 'arrived' hoặc không thuộc tài xế này.`);
        process.exit(1);
      }
      console.log(`✅ Đã chuyển chuyến sang 'in_progress' (Đang chở khách).`);
      break;
    }

    case 'complete': {
      let bookingId = params[0];
      if (!bookingId) {
        const trip = await getCurrentTrip(admin, driverId);
        if (!trip || trip.status !== 'in_progress') {
          console.error(`❌ Không tìm thấy chuyến ở trạng thái 'in_progress' để hoàn thành.`);
          process.exit(1);
        }
        bookingId = trip.id;
      }
      await countdown(
        3,
        `CẢNH BÁO THANH TOÁN: Hoàn thành chuyến ${bookingId} sẽ KÍCH HOẠT TRIGGER THANH TOÁN (trừ tiền ví của khách nếu thanh toán qua ví)!`
      );
      const { data: ok, error } = await admin.rpc('advance_trip_for_driver', {
        p_booking: bookingId,
        p_driver: driverId,
        p_from: 'in_progress',
        p_to: 'completed',
      });

      if (error) throw new Error(`Lỗi cập nhật complete: ${error.message}`);
      if (!ok) {
        console.error(`❌ Cập nhật thất bại. Chuyến không ở trạng thái 'in_progress' hoặc không thuộc tài xế này.`);
        process.exit(1);
      }
      console.log(`✅ Hoàn thành chuyến đi thành công! Đã kích hoạt trigger thanh toán.`);
      break;
    }

    case 'cancel': {
      let reason = params[0] || 'other';
      let bookingId = params[1];

      // Nếu param[0] trông giống UUID thì param[0] là bookingId
      if (params[0] && params[0].includes('-') && params[0].length === 36) {
        bookingId = params[0];
        reason = params[1] || 'other';
      }

      if (!VALID_CANCEL_REASONS.includes(reason)) {
        console.error(`❌ Lý do hủy không hợp lệ: "${reason}". Cho phép: ${VALID_CANCEL_REASONS.join(', ')}`);
        process.exit(1);
      }

      if (!bookingId) {
        const trip = await getCurrentTrip(admin, driverId);
        if (!trip || !['accepted', 'arrived'].includes(trip.status)) {
          console.error(`❌ Không tìm thấy chuyến ở trạng thái 'accepted' hoặc 'arrived' để hủy.`);
          process.exit(1);
        }
        bookingId = trip.id;
      }

      await countdown(3, `Hủy chuyến ${bookingId} với lý do: "${reason}"`);
      const { data: res, error } = await admin.rpc('cancel_trip_by_driver_for_driver', {
        p_booking: bookingId,
        p_driver: driverId,
        p_reason: reason,
        p_note: 'Hủy qua sim-driver simulator',
      });

      if (error) throw new Error(`Lỗi hủy chuyến: ${error.message}`);
      console.log(`✅ Tài xế đã hủy chuyến thành công:`, res);
      break;
    }
  }

  console.log(`\nHoàn tất.\n`);
}

main().catch((err) => {
  console.error(`\n❌ LỖI: ${err.message}\n`);
  process.exit(1);
});

