#!/usr/bin/env node
import { loadConfig } from '../src/config.js';
import { makeAdminClient } from '../src/supabase.js';
import { startDispatchWorker } from '../src/services/dispatch.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const results = [];

function recordResult(scenario, status, detail) {
  results.push({ scenario, status, detail });
  const icon = status === 'PASS' ? '✅ PASS' : status === 'FAIL' ? '❌ FAIL' : '⚠️ SKIP';
  console.log(`\n${icon} [${scenario}]: ${detail}\n`);
}

function isFunctionNotFoundError(err) {
  if (!err) return false;
  const code = err.code || '';
  const msg = err.message || String(err);
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    /could not find the function/i.test(msg) ||
    /does not exist/i.test(msg)
  );
}

async function findUserByEmail(admin, email) {
  // 1. Tìm trong bảng profiles
  const { data: profile, error } = await admin
    .from('profiles')
    .select('id, email, full_name, role')
    .ilike('email', email)
    .maybeSingle();

  if (profile) return profile;

  // 2. Dự phòng: tìm trong auth.users
  const { data: authData } = await admin.auth.admin.listUsers();
  const user = authData?.users?.find(
    (u) => u.email?.toLowerCase() === email.toLowerCase()
  );

  if (!user) return null;

  const { data: prof2 } = await admin
    .from('profiles')
    .select('id, email, full_name, role')
    .eq('id', user.id)
    .maybeSingle();

  return prof2 || { id: user.id, email: user.email, full_name: user.user_metadata?.full_name, role: 'user' };
}

async function main() {
  // 1. Đọc email từ tham số dòng lệnh
  const customerEmail = process.argv[2]?.trim();
  const driverEmail = process.argv[3]?.trim();

  if (!customerEmail || !driverEmail) {
    console.error('\n❌ Lỗi: Thiếu tham số dòng lệnh!');
    console.error('Cách dùng: node --env-file=.env scripts/e2e-dispatch.js <customer_email> <driver_email>\n');
    process.exit(1);
  }

  console.log('='.repeat(75));
  console.log('🚗 DRIVEPLUS - E2E DISPATCH TEST RUNNER');
  console.log('='.repeat(75));
  console.log(`Khách hàng : ${customerEmail}`);
  console.log(`Tài xế     : ${driverEmail}`);
  console.log('='.repeat(75));

  // 2. Cảnh báo ghi vào DB thật và chờ 5 giây
  console.log('\n⚠️  CẢNH BÁO: Script này sẽ ghi vào database thật!');
  console.log('Đang chuẩn bị chạy trong 5 giây (nhấn Ctrl+C để hủy)...');
  for (let i = 5; i > 0; i--) {
    process.stdout.write(`${i}... `);
    await sleep(1000);
  }
  console.log('Bắt đầu chạy kiểm tra!\n');

  // 3. Khởi tạo Supabase Admin client
  let cfg;
  try {
    cfg = loadConfig();
  } catch (e) {
    console.error('❌ Lỗi tải cấu hình biến môi trường:', e.message);
    console.error('Hãy chắc chắn bạn đã truyền --env-file=.env khi chạy lệnh.');
    process.exit(1);
  }

  const admin = makeAdminClient(cfg);
  const createdBookingIds = [];
  let customerUser = null;
  let driverUser = null;

  try {
    // 4. Pre-flight checks: xác minh 2 tài khoản
    console.log('🔍 Bước chuẩn bị: Xác minh tài khoản khách và tài xế...');
    customerUser = await findUserByEmail(admin, customerEmail);
    if (!customerUser) {
      throw new Error(`Không tìm thấy tài khoản khách hàng với email: ${customerEmail}`);
    }
    console.log(`  ✓ Khách hàng: ${customerUser.full_name || customerEmail} (ID: ${customerUser.id})`);

    driverUser = await findUserByEmail(admin, driverEmail);
    if (!driverUser) {
      throw new Error(`Không tìm thấy tài khoản tài xế với email: ${driverEmail}`);
    }
    console.log(`  ✓ Tài xế: ${driverUser.full_name || driverEmail} (ID: ${driverUser.id})`);

    // Kiểm tra hồ sơ trong bảng drivers
    const { data: driverRow, error: errDriverRow } = await admin
      .from('drivers')
      .select('*')
      .eq('id', driverUser.id)
      .maybeSingle();

    if (!driverRow) {
      throw new Error(`Tài xế ${driverEmail} chưa có hồ sơ trong bảng 'drivers'.`);
    }

    if (driverRow.status !== 'approved') {
      console.log(`  ℹ️  Hồ sơ tài xế đang là '${driverRow.status}', cập nhật sang 'approved' để phục vụ test...`);
      await admin.from('drivers').update({ status: 'approved', vehicle_seats: driverRow.vehicle_seats || 4 }).eq('id', driverUser.id);
    } else {
      console.log(`  ✓ Hồ sơ tài xế: approved (xe ${driverRow.vehicle_seats || 4} chỗ)`);
    }

    // Dọn dẹp các chuyến test cũ nếu tài xế đang bị kẹt chuyến
    const { data: hangingTrips } = await admin
      .from('bookings')
      .select('id, status, pickup_address')
      .eq('driver_id', driverUser.id)
      .in('status', ['accepted', 'arrived', 'in_progress']);

    if (hangingTrips?.length) {
      console.log(`  ℹ️  Phát hiện ${hangingTrips.length} chuyến chưa hoàn thành của tài xế:`);
      for (const t of hangingTrips) {
        if (t.pickup_address?.includes('[E2E TEST]')) {
          await admin.from('bookings').update({ status: 'cancelled' }).eq('id', t.id);
          console.log(`    - Đã hủy chuyến test tồn đọng ${t.id}`);
        } else {
          console.warn(`    ⚠️  Chuyến ${t.id} không phải chuyến test, có thể ảnh hưởng điều phối!`);
        }
      }
    }

    const pickupLat = 10.7769;
    const pickupLng = 106.7009;

    // =========================================================================
    // KỊCH BẢN A: Luồng thành công (Happy Path)
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  KỊCH BẢN A: Luồng thành công (Đặt -> Nhận -> Đến -> Bắt đầu -> Hoàn thành)');
    console.log('-'.repeat(75));
    try {
      // A1. Tạo chuyến pending cho khách
      const { data: bA, error: errCreateA } = await admin
        .from('bookings')
        .insert({
          user_id: customerUser.id,
          service_type: 'car',
          car_type: '4seats',
          status: 'pending',
          pickup_address: '[E2E TEST] Kịch bản A - 123 Nguyễn Huệ, Quận 1',
          pickup_lat: pickupLat,
          pickup_lng: pickupLng,
          dropoff_address: '[E2E TEST] Kịch bản A - 456 Lê Duẩn, Quận 1',
          dropoff_lat: 10.7831,
          dropoff_lng: 106.6980,
          passenger_count: 1,
          distance_km: 2.5,
          estimated_price: 35000,
        })
        .select()
        .single();

      if (errCreateA) throw new Error(`Không tạo được chuyến: ${errCreateA.message}`);
      createdBookingIds.push(bA.id);
      console.log(`  1. Đã tạo chuyến pending ID: ${bA.id}`);

      // A2. Đưa tài xế online sát điểm đón (~0.55km, vị trí mới)
      await admin.from('drivers').update({
        is_online: true,
        lat: pickupLat + 0.005,
        lng: pickupLng,
        location_updated_at: new Date().toISOString(),
      }).eq('id', driverUser.id);
      console.log('  2. Đã đưa tài xế online sát điểm đón');

      // A3. Kiểm tra worker và điều phối
      await sleep(300);
      const { data: preOffersA } = await admin
        .from('booking_offers')
        .select('id, status')
        .eq('booking_id', bA.id);

      let offerIdA = preOffersA?.[0]?.id;
      if (offerIdA) {
        console.log('  ⚠️  CẢNH BÁO: Lời mời xuất hiện tự động (worker backend có thể đang chạy song song)');
      } else {
        const { data: rpcOffer, error: rpcErr } = await admin.rpc('offer_booking_to_best_driver', {
          p_booking: bA.id,
        });
        if (rpcErr) throw new Error(`RPC offer_booking_to_best_driver lỗi: ${rpcErr.message}`);
        offerIdA = rpcOffer;
      }

      if (!offerIdA) throw new Error('Không tạo được lời mời (hàm trả về null)');
      console.log(`  3. Đã mời tài xế thành công (offer ID: ${offerIdA})`);

      const { data: offerAData } = await admin.from('booking_offers').select('*').eq('id', offerIdA).single();
      if (!offerAData || offerAData.driver_id !== driverUser.id || offerAData.status !== 'offered') {
        throw new Error(`Dữ liệu lời mời không khớp: driver=${offerAData?.driver_id}, status=${offerAData?.status}`);
      }

      // A4. Tài xế nhận chuyến (accept_offer_for_driver)
      const { data: acceptRes, error: errAccept } = await admin.rpc('accept_offer_for_driver', {
        p_offer: offerIdA,
        p_driver: driverUser.id,
      });
      if (errAccept) throw new Error(`accept_offer_for_driver lỗi: ${errAccept.message}`);
      if (acceptRes !== bA.id) throw new Error(`accept_offer_for_driver trả về ${acceptRes}, kỳ vọng ${bA.id}`);

      const { data: bAfterAccept } = await admin.from('bookings').select('status, driver_id').eq('id', bA.id).single();
      if (bAfterAccept.status !== 'accepted' || bAfterAccept.driver_id !== driverUser.id) {
        throw new Error(`Booking sau khi nhận không đúng: status=${bAfterAccept.status}, driver_id=${bAfterAccept.driver_id}`);
      }
      console.log('  4. Tài xế đã nhận chuyến: bookings.status = accepted, driver_id khớp');

      // A5. accepted -> arrived
      const { data: r1, error: e1 } = await admin.rpc('advance_trip_for_driver', {
        p_booking: bA.id,
        p_driver: driverUser.id,
        p_from: 'accepted',
        p_to: 'arrived',
      });
      if (e1 || r1 !== true) throw new Error(`advance_trip accepted->arrived không trả về true (${e1?.message || r1})`);
      console.log('  5. Bước accepted -> arrived: trả về true');

      // A6. arrived -> in_progress
      const { data: r2, error: e2 } = await admin.rpc('advance_trip_for_driver', {
        p_booking: bA.id,
        p_driver: driverUser.id,
        p_from: 'arrived',
        p_to: 'in_progress',
      });
      if (e2 || r2 !== true) throw new Error(`advance_trip arrived->in_progress không trả về true (${e2?.message || r2})`);
      console.log('  6. Bước arrived -> in_progress: trả về true');

      // A7. Kiểm tra bước nhảy cóc: khi đang in_progress, gọi accepted -> arrived phải trả false
      const { data: rJump } = await admin.rpc('advance_trip_for_driver', {
        p_booking: bA.id,
        p_driver: driverUser.id,
        p_from: 'accepted',
        p_to: 'arrived',
      });
      if (rJump !== false) throw new Error(`Nhảy cóc trạng thái không trả về false (trả về: ${rJump})`);
      console.log('  7. Kiểm tra nhảy cóc trạng thái: bị từ chối chính xác (trả về false)');

      // A8. in_progress -> completed
      const { data: r3, error: e3 } = await admin.rpc('advance_trip_for_driver', {
        p_booking: bA.id,
        p_driver: driverUser.id,
        p_from: 'in_progress',
        p_to: 'completed',
      });
      if (e3 || r3 !== true) throw new Error(`advance_trip in_progress->completed không trả về true (${e3?.message || r3})`);
      console.log('  8. Bước in_progress -> completed: trả về true');

      recordResult('Kịch bản A (Happy Path)', 'PASS', 'Luồng đặt xe, nhận chuyến, chuyển trạng thái tuần tự và chặn nhảy cóc thành công');
    } catch (errA) {
      recordResult('Kịch bản A (Happy Path)', 'FAIL', errA.message);
    }

    // =========================================================================
    // KỊCH BẢN B: Từ chối chuyến (Decline)
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  KỊCH BẢN B: Từ chối chuyến (Decline & không mời lại)');
    console.log('-'.repeat(75));
    try {
      const { data: bB, error: errCreateB } = await admin
        .from('bookings')
        .insert({
          user_id: customerUser.id,
          service_type: 'car',
          car_type: '4seats',
          status: 'pending',
          pickup_address: '[E2E TEST] Kịch bản B - Điểm đón từ chối',
          pickup_lat: pickupLat,
          pickup_lng: pickupLng,
          dropoff_address: '[E2E TEST] Kịch bản B - Điểm đến',
          dropoff_lat: 10.7831,
          dropoff_lng: 106.6980,
          passenger_count: 1,
          distance_km: 2.5,
          estimated_price: 35000,
        })
        .select()
        .single();

      if (errCreateB) throw new Error(`Không tạo được chuyến: ${errCreateB.message}`);
      createdBookingIds.push(bB.id);
      console.log(`  1. Đã tạo chuyến pending ID: ${bB.id}`);

      // Đưa tài xế online
      await admin.from('drivers').update({
        is_online: true,
        lat: pickupLat + 0.005,
        lng: pickupLng,
        location_updated_at: new Date().toISOString(),
      }).eq('id', driverUser.id);

      // Mời tài xế
      const { data: offerIdB, error: errOfferB } = await admin.rpc('offer_booking_to_best_driver', {
        p_booking: bB.id,
      });
      if (errOfferB || !offerIdB) throw new Error(`Không tạo được lời mời: ${errOfferB?.message}`);
      console.log(`  2. Đã tạo lời mời ID: ${offerIdB}`);

      // Tài xế từ chối
      const { data: decRes, error: errDec } = await admin.rpc('decline_offer_for_driver', {
        p_offer: offerIdB,
        p_driver: driverUser.id,
      });
      if (errDec) throw new Error(`decline_offer_for_driver lỗi: ${errDec.message}`);
      if (decRes !== true) throw new Error(`decline_offer_for_driver không trả về true (trả về: ${decRes})`);
      console.log('  3. Tài xế đã từ chối lời mời: trả về true');

      // Kiểm tra trạng thái lời mời đã thành declined
      const { data: offerBData } = await admin.from('booking_offers').select('status').eq('id', offerIdB).single();
      if (offerBData.status !== 'declined') throw new Error(`Trạng thái lời mời là ${offerBData.status}, kỳ vọng 'declined'`);

      // Kiểm tra chuyến vẫn pending
      const { data: bCheckB } = await admin.from('bookings').select('status, driver_id').eq('id', bB.id).single();
      if (bCheckB.status !== 'pending' || bCheckB.driver_id !== null) {
        throw new Error(`Chuyến không còn pending: status=${bCheckB.status}, driver_id=${bCheckB.driver_id}`);
      }

      // Kiểm tra không mời lại chính tài xế đó
      const { data: reOffer } = await admin.rpc('offer_booking_to_best_driver', {
        p_booking: bB.id,
      });
      if (reOffer !== null) {
        throw new Error(`Đã mời lại tài xế vừa từ chối (offerId: ${reOffer})`);
      }
      console.log('  4. Chuyến vẫn pending và không mời lại chính tài xế đã từ chối: OK');

      recordResult('Kịch bản B (Từ chối)', 'PASS', 'Từ chối thành công, lời mời chuyển declined, chuyến vẫn pending và không mời lại cùng tài xế');
    } catch (errB) {
      recordResult('Kịch bản B (Từ chối)', 'FAIL', errB.message);
    }

    // =========================================================================
    // KỊCH BẢN C: Hết hạn lời mời (Expire)
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  KỊCH BẢN C: Hết hạn lời mời (Sleep 16s & expire_stale_offers)');
    console.log('-'.repeat(75));
    try {
      const { data: bC, error: errCreateC } = await admin
        .from('bookings')
        .insert({
          user_id: customerUser.id,
          service_type: 'car',
          car_type: '4seats',
          status: 'pending',
          pickup_address: '[E2E TEST] Kịch bản C - Điểm đón hết hạn',
          pickup_lat: pickupLat,
          pickup_lng: pickupLng,
          dropoff_address: '[E2E TEST] Kịch bản C - Điểm đến',
          dropoff_lat: 10.7831,
          dropoff_lng: 106.6980,
          passenger_count: 1,
          distance_km: 2.5,
          estimated_price: 35000,
        })
        .select()
        .single();

      if (errCreateC) throw new Error(`Không tạo được chuyến: ${errCreateC.message}`);
      createdBookingIds.push(bC.id);
      console.log(`  1. Đã tạo chuyến pending ID: ${bC.id}`);

      await admin.from('drivers').update({
        is_online: true,
        lat: pickupLat + 0.005,
        lng: pickupLng,
        location_updated_at: new Date().toISOString(),
      }).eq('id', driverUser.id);

      const { data: offerIdC, error: errOfferC } = await admin.rpc('offer_booking_to_best_driver', {
        p_booking: bC.id,
      });
      if (errOfferC || !offerIdC) throw new Error(`Không tạo được lời mời: ${errOfferC?.message}`);
      console.log(`  2. Đã tạo lời mời ID: ${offerIdC} (thời hạn 15s)`);

      // Chờ 16 giây
      console.log('  3. Đang chờ 16 giây để lời mời quá hạn...');
      for (let s = 16; s > 0; s--) {
        process.stdout.write(`${s}... `);
        await sleep(1000);
      }
      console.log('Đã qua 16 giây!');

      // Gọi expire_stale_offers
      const { error: errExp } = await admin.rpc('expire_stale_offers');
      if (errExp) throw new Error(`expire_stale_offers lỗi: ${errExp.message}`);

      // Kiểm tra trạng thái lời mời đã thành expired
      const { data: offerCData } = await admin.from('booking_offers').select('status').eq('id', offerIdC).single();
      if (offerCData.status !== 'expired') {
        throw new Error(`Trạng thái lời mời là ${offerCData.status}, kỳ vọng 'expired'`);
      }
      console.log('  4. Lời mời đã được cập nhật sang status = expired');

      // Thử accept sau khi expired
      const { data: accExpRes } = await admin.rpc('accept_offer_for_driver', {
        p_offer: offerIdC,
        p_driver: driverUser.id,
      });
      if (accExpRes !== null) {
        throw new Error(`Chấp nhận lời mời quá hạn không trả về null (trả về: ${accExpRes})`);
      }

      const { data: bCheckC } = await admin.from('bookings').select('status, driver_id').eq('id', bC.id).single();
      if (bCheckC.status !== 'pending' || bCheckC.driver_id !== null) {
        throw new Error(`Chuyến bị thay đổi trạng thái sau khi accept lời mời hết hạn: status=${bCheckC.status}`);
      }
      console.log('  5. Thử accept lời mời hết hạn: bị từ chối chính xác (trả về null)');

      recordResult('Kịch bản C (Hết hạn)', 'PASS', 'Lời mời quá 15s được expire_stale_offers đổi sang expired, accept sau đó bị từ chối');
    } catch (errC) {
      recordResult('Kịch bản C (Hết hạn)', 'FAIL', errC.message);
    }

    // =========================================================================
    // KỊCH BẢN D: Tài xế không đủ điều kiện (Offline / Vị trí cũ > 2 phút)
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  KỊCH BẢN D: Không đủ điều kiện (Offline hoặc Vị trí cũ > 2 phút)');
    console.log('-'.repeat(75));
    try {
      const { data: bD, error: errCreateD } = await admin
        .from('bookings')
        .insert({
          user_id: customerUser.id,
          service_type: 'car',
          car_type: '4seats',
          status: 'pending',
          pickup_address: '[E2E TEST] Kịch bản D - Không đủ điều kiện',
          pickup_lat: pickupLat,
          pickup_lng: pickupLng,
          dropoff_address: '[E2E TEST] Kịch bản D - Điểm đến',
          dropoff_lat: 10.7831,
          dropoff_lng: 106.6980,
          passenger_count: 1,
          distance_km: 2.5,
          estimated_price: 35000,
        })
        .select()
        .single();

      if (errCreateD) throw new Error(`Không tạo được chuyến: ${errCreateD.message}`);
      createdBookingIds.push(bD.id);
      console.log(`  1. Đã tạo chuyến pending ID: ${bD.id}`);

      // D1. Thử khi tài xế Offline
      await admin.from('drivers').update({ is_online: false }).eq('id', driverUser.id);
      const { data: off1 } = await admin.rpc('offer_booking_to_best_driver', {
        p_booking: bD.id,
      });
      if (off1 !== null) throw new Error(`Tài xế offline nhưng vẫn được tạo lời mời: ${off1}`);
      console.log('  2. Tài xế offline: không nhận được lời mời (OK)');

      // D2. Thử khi tài xế Online nhưng vị trí cũ hơn 2 phút (5 phút trước)
      const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      await admin.from('drivers').update({
        is_online: true,
        lat: pickupLat + 0.005,
        lng: pickupLng,
      }).eq('id', driverUser.id);

      // Cập nhật location_updated_at mà không thay đổi lat, lng để trigger không đè
      await admin.from('drivers').update({
        location_updated_at: fiveMinsAgo,
      }).eq('id', driverUser.id);

      const { data: off2 } = await admin.rpc('offer_booking_to_best_driver', {
        p_booking: bD.id,
      });
      if (off2 !== null) throw new Error(`Vị trí cũ hơn 2 phút nhưng vẫn được tạo lời mời: ${off2}`);
      console.log('  3. Tài xế vị trí cũ hơn 2 phút: không nhận được lời mời (OK)');

      recordResult('Kịch bản D (Không đủ điều kiện)', 'PASS', 'Tài xế offline hoặc vị trí cũ hơn 2 phút đều không được gửi lời mời');
    } catch (errD) {
      recordResult('Kịch bản D (Không đủ điều kiện)', 'FAIL', errD.message);
    }

    // =========================================================================
    // KỊCH BẢN E: Hủy chuyến pending quá hạn (nếu migration 013 tồn tại)
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  KỊCH BẢN E: Hủy chuyến pending quá hạn (Migration 013)');
    console.log('-'.repeat(75));
    try {
      const { data: _probeData, error: errProbe } = await admin.rpc('cancel_unmatched_bookings');

      if (errProbe) {
        if (isFunctionNotFoundError(errProbe)) {
          console.log('  ⚠️  Hàm cancel_unmatched_bookings chưa tồn tại trên database (mã lỗi PGRST202 / function not found)');
          recordResult(
            'Kịch bản E (Hủy chuyến quá hạn)',
            'SKIP',
            'Migration 013 (cancel_unmatched_bookings) chưa được tạo trên database (báo lỗi PGRST202)'
          );
        } else {
          // Lỗi khác không phải do thiếu hàm -> Báo FAIL
          throw new Error(`Gọi cancel_unmatched_bookings gặp lỗi: ${errProbe.message} (mã: ${errProbe.code || 'không rõ'})`);
        }
      } else {
        // Hàm đã tồn tại -> thực hiện kiểm tra thật
        console.log('  ✓ Đã phát hiện hàm cancel_unmatched_bookings trên database. Bắt đầu test luồng tự hủy...');

        const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
        const { data: bE, error: errCreateE } = await admin
          .from('bookings')
          .insert({
            user_id: customerUser.id,
            service_type: 'car',
            car_type: '4seats',
            status: 'pending',
            pickup_address: '[E2E TEST] Kịch bản E - Chuyến quá hạn',
            pickup_lat: pickupLat,
            pickup_lng: pickupLng,
            created_at: tenMinsAgo,
          })
          .select()
          .single();

        if (errCreateE) throw new Error(`Không tạo được chuyến: ${errCreateE.message}`);
        createdBookingIds.push(bE.id);
        console.log(`  1. Đã tạo chuyến pending quá hạn ID: ${bE.id} (created_at: 10 phút trước)`);

        const { data: countCancelled, error: errCancelE } = await admin.rpc('cancel_unmatched_bookings');
        if (errCancelE) throw new Error(`Lỗi khi gọi cancel_unmatched_bookings: ${errCancelE.message}`);
        console.log(`  2. cancel_unmatched_bookings đã chạy, số chuyến hủy: ${countCancelled}`);

        const { data: bCheckE, error: errCheckE } = await admin.from('bookings').select('status').eq('id', bE.id).single();
        if (errCheckE) throw new Error(`Không kiểm tra được chuyến: ${errCheckE.message}`);
        if (bCheckE.status === 'cancelled') {
          console.log('  3. Chuyến test quá hạn đã được chuyển sang status = cancelled: OK');
          recordResult('Kịch bản E (Hủy chuyến quá hạn)', 'PASS', 'Chuyến pending không có tài xế đã được tự động chuyển sang cancelled');
        } else {
          recordResult('Kịch bản E (Hủy chuyến quá hạn)', 'FAIL', `Chuyến chưa chuyển cancelled, trạng thái hiện tại: ${bCheckE.status}`);
        }
      }
    } catch (errE) {
      recordResult('Kịch bản E (Hủy chuyến quá hạn)', 'FAIL', errE.message);
    }

    // =========================================================================
    // KỊCH BẢN F: Kiểm tra worker Node thật (startDispatchWorker & tick())
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  KỊCH BẢN F: Kiểm tra worker Node thật (startDispatchWorker & tick())');
    console.log('-'.repeat(75));
    let workerF = null;
    try {
      // 1. Cô lập kịch bản F: Hủy các chuyến test cũ (B, C, D...) còn pending để worker không duyệt nhầm
      console.log('  0. Dọn dẹp các chuyến test cũ (B, C, D...) trước khi bắt đầu F...');
      if (createdBookingIds.length > 0) {
        const { data: cancelledList } = await admin
          .from('bookings')
          .update({ status: 'cancelled' })
          .in('id', createdBookingIds)
          .eq('status', 'pending')
          .select('id');

        if (cancelledList?.length) {
          console.log(`    ✓ Đã hủy ${cancelledList.length} chuyến pending cũ:`, cancelledList.map((b) => b.id).join(', '));
        }

        // Hủy các lời mời 'offered' còn sót lại của các chuyến test này
        const { data: cancelledOffers } = await admin
          .from('booking_offers')
          .update({ status: 'cancelled', responded_at: new Date().toISOString() })
          .in('booking_id', createdBookingIds)
          .eq('status', 'offered')
          .select('id');

        if (cancelledOffers?.length) {
          console.log(`    ✓ Đã hủy ${cancelledOffers.length} lời mời 'offered' còn sót của các chuyến test cũ.`);
        }
      }

      // Đảm bảo quét sạch lời mời hết hạn trên toàn hệ thống
      await admin.rpc('expire_stale_offers');

      // Kiểm tra tài xế có còn bị kẹt lời mời nào khác không
      const { data: activeOffers } = await admin
        .from('booking_offers')
        .select('id, booking_id, status, expires_at')
        .eq('driver_id', driverUser.id)
        .eq('status', 'offered')
        .gt('expires_at', new Date().toISOString());

      if (activeOffers?.length) {
        console.warn(`    ⚠️  Cảnh báo: Tài xế đang giữ ${activeOffers.length} lời mời 'offered' còn hạn từ chuyến khác:`, activeOffers);
      }

      // 2. Tạo chuyến pending cho khách
      const { data: bF, error: errCreateF } = await admin
        .from('bookings')
        .insert({
          user_id: customerUser.id,
          service_type: 'car',
          car_type: '4seats',
          status: 'pending',
          pickup_address: '[E2E TEST] Kịch bản F - Kiểm tra worker Node thật',
          pickup_lat: pickupLat,
          pickup_lng: pickupLng,
          dropoff_address: '[E2E TEST] Kịch bản F - Điểm đến',
          dropoff_lat: 10.7831,
          dropoff_lng: 106.6980,
          passenger_count: 1,
          distance_km: 2.5,
          estimated_price: 35000,
        })
        .select()
        .single();

      if (errCreateF) throw new Error(`Không tạo được chuyến test F: ${errCreateF.message}`);
      createdBookingIds.push(bF.id);
      console.log(`  1. Đã tạo chuyến pending ID: ${bF.id}`);

      // 3. Đưa tài xế online sát điểm đón (~0.55km, vị trí mới < 2 phút)
      await admin.from('drivers').update({
        is_online: true,
        lat: pickupLat + 0.005,
        lng: pickupLng,
        location_updated_at: new Date().toISOString(),
      }).eq('id', driverUser.id);
      console.log('  2. Đã đưa tài xế online sát điểm đón');

      // 4. Khởi tạo worker với autoStart: false để gọi tick() thủ công
      workerF = startDispatchWorker(admin, {
        autoStart: false,
        log: {
          error: (...args) => console.log('    [Worker Error]', ...args),
          warn: (...args) => console.log('    [Worker Warn]', ...args),
          info: (...args) => console.log('    [Worker Info]', ...args),
        },
      });

      // 5. Gọi tick() lần 1: tự động tìm chuyến pending và gửi offer
      console.log('  3. Gọi worker.tick() lần 1...');
      await workerF.tick();

      // Kiểm tra có đúng 1 lời mời 'offered' theo ĐÚNG booking_id của chuyến F
      const { data: offersF, error: errOffersF } = await admin
        .from('booking_offers')
        .select('*')
        .eq('booking_id', bF.id);

      if (errOffersF) throw new Error(`Lỗi truy vấn booking_offers: ${errOffersF.message}`);

      // Nếu không có lời mời cho chuyến F, truy vấn thêm các lời mời khác của tài xế để chẩn đoán
      if (!offersF || offersF.length === 0) {
        const { data: driverOtherOffers } = await admin
          .from('booking_offers')
          .select('id, booking_id, status, expires_at, created_at, offered_at')
          .eq('driver_id', driverUser.id)
          .eq('status', 'offered');

        console.error('    ❌ Không tìm thấy lời mời nào cho chuyến F!');
        if (driverOtherOffers?.length) {
          console.error(`    ℹ️  Chẩn đoán: Tài xế đang bị giữ ${driverOtherOffers.length} lời mời 'offered' ở chuyến khác:`, driverOtherOffers);
        } else {
          console.error('    ℹ️  Chẩn đoán: Tài xế không có lời mời nào. Có thể vị trí tài xế không đủ gần hoặc worker không duyệt tới chuyến F.');
        }

        throw new Error(`Kỳ vọng đúng 1 lời mời cho chuyến F (${bF.id}), nhưng không tìm thấy lời mời nào`);
      }

      if (offersF.length > 1) {
        throw new Error(`Kỳ vọng đúng 1 lời mời cho chuyến F nhưng tìm thấy ${offersF.length}`);
      }

      const offerF = offersF[0];
      if (offerF.driver_id !== driverUser.id) {
        throw new Error(`Lời mời gửi cho tài xế ${offerF.driver_id}, không phải tài xế test ${driverUser.id}`);
      }
      if (offerF.status !== 'offered') {
        throw new Error(`Trạng thái lời mời của chuyến F là '${offerF.status}', kỳ vọng 'offered'`);
      }
      console.log(`  4. Đã tạo đúng 1 lời mời (ID: ${offerF.id}, status: 'offered') cho tài xế trên chuyến F`);

      // 6. Chờ quá 15 giây (16 giây)
      console.log('  5. Đang chờ 16 giây để lời mời quá hạn (expires_at = 15s)...');
      for (let s = 16; s > 0; s--) {
        process.stdout.write(`${s}... `);
        await sleep(1000);
      }
      console.log('Đã qua 16 giây!');

      // 7. Gọi tick() lần 2: quét dọn expire_stale_offers
      console.log('  6. Gọi worker.tick() lần 2 để quét hết hạn...');
      await workerF.tick();

      // Kiểm tra lời mời của chuyến F đã thành 'expired'
      const { data: offerFAfter, error: errOfferAfter } = await admin
        .from('booking_offers')
        .select('*')
        .eq('id', offerF.id)
        .single();

      if (errOfferAfter) throw new Error(`Lỗi truy vấn lại lời mời: ${errOfferAfter.message}`);
      if (offerFAfter.status !== 'expired') {
        throw new Error(`Trạng thái lời mời của chuyến F là '${offerFAfter.status}', kỳ vọng 'expired'`);
      }
      console.log(`  7. Lời mời của chuyến F đã được chuyển sang status = 'expired': OK`);

      recordResult(
        'Kịch bản F (Worker Node thật)',
        'PASS',
        'startDispatchWorker.tick() tạo lời mời offered cho chuyến F thành công, sau 16s tick() quét lời mời thành expired'
      );
    } catch (errF) {
      recordResult('Kịch bản F (Worker Node thật)', 'FAIL', errF.message);
    } finally {
      if (workerF?.stop) {
        workerF.stop();
      }
    }
  } finally {
    // =========================================================================
    // DỌN DẸP DỮ LIỆU TEST (Try/Finally luôn chạy)
    // =========================================================================
    console.log('\n' + '='.repeat(75));
    console.log('🧹 TIẾN HÀNH DỌN DẸP DỮ LIỆU TEST');
    console.log('='.repeat(75));

    // 1. Đưa tài xế về offline
    if (driverUser?.id) {
      try {
        await admin.from('drivers').update({ is_online: false }).eq('id', driverUser.id);
        console.log(`✓ Đã đưa tài xế ${driverEmail} về offline.`);
      } catch (e) {
        console.warn(`⚠️  Cảnh báo: Không thể đưa tài xế về offline: ${e.message}`);
      }
    }

    // 2. Chuyển các chuyến test chưa hoàn thành sang cancelled
    const uncancelled = [];
    for (const bId of createdBookingIds) {
      try {
        const { data: b } = await admin.from('bookings').select('status').eq('id', bId).single();
        if (b && ['pending', 'accepted', 'arrived', 'in_progress'].includes(b.status)) {
          const { error: cancelErr } = await admin.from('bookings').update({ status: 'cancelled' }).eq('id', bId);
          if (cancelErr) {
            uncancelled.push({ id: bId, status: b.status, error: cancelErr.message });
          } else {
            console.log(`✓ Đã hủy chuyến test ${bId} (trạng thái trước đó: ${b.status}).`);
          }
        }
      } catch (e) {
        uncancelled.push({ id: bId, error: e.message });
      }
    }

    if (uncancelled.length > 0) {
      console.warn('\n⚠️  CÁC CHUYẾN TEST CẦN XỬ LÝ TAY DO KHÔNG THỂ TỰ ĐỘNG HỦY:');
      console.table(uncancelled);
    }

    // 3. In bảng tổng kết
    console.log('\n' + '='.repeat(75));
    console.log('📊 BẢNG TỔNG KẾT KẾT QUẢ KIỂM TRA');
    console.log('='.repeat(75));
    console.table(
      results.map((r) => ({
        'Kịch bản': r.scenario,
        'Kết quả': r.status,
        'Chi tiết': r.detail,
      }))
    );
    console.log('='.repeat(75) + '\n');
  }
}

main().catch((err) => {
  console.error('\n💥 Lỗi thực thi không mong muốn:', err);
  process.exit(1);
});

