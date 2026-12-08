#!/usr/bin/env node
import { loadConfig } from '../src/config.js';
import { makeAdminClient } from '../src/supabase.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const results = [];

function recordResult(scenario, status, detail) {
  results.push({ scenario, status, detail });
  const icon = status === 'PASS' ? '✅ PASS' : status === 'FAIL' ? '❌ FAIL' : '⚠️ SKIP';
  console.log(`\n${icon} [${scenario}]: ${detail}\n`);
}

function formatVND(amount) {
  return `${Number(amount || 0).toLocaleString('vi-VN')}đ`;
}

async function findUserByEmail(admin, email) {
  const { data: profile } = await admin
    .from('profiles')
    .select('id, email, full_name, role')
    .ilike('email', email)
    .maybeSingle();

  if (profile) return profile;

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

async function getWalletBalance(admin, userId) {
  const { data, error } = await admin
    .from('wallets')
    .select('balance')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(`Lỗi đọc ví: ${error.message}`);
  return data ? Number(data.balance) : 0;
}

async function setWalletBalance(admin, userId, balance) {
  const { error } = await admin
    .from('wallets')
    .upsert(
      { user_id: userId, balance, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    );

  if (error) throw new Error(`Lỗi cập nhật ví: ${error.message}`);
}

async function ensureDriverNotBusy(admin, driverId) {
  const { data: busyTrips, error } = await admin
    .from('bookings')
    .select('id, status')
    .eq('driver_id', driverId)
    .in('status', ['accepted', 'arrived', 'in_progress']);

  if (error) {
    console.warn('  ⚠️  Lỗi kiểm tra chuyến bận của tài xế:', error.message);
    return;
  }

  if (busyTrips?.length > 0) {
    console.log(`  ℹ️  Dọn dẹp ${busyTrips.length} chuyến chưa hoàn thành của tài xế (${busyTrips.map((t) => `${t.id}:${t.status}`).join(', ')})...`);
    for (const t of busyTrips) {
      await admin.from('bookings').update({ status: 'cancelled' }).eq('id', t.id);
    }
  }
}

async function offerBookingToDriverChecked(admin, bookingId, expectedDriverId) {
  const { data: offerId, error: errOffer } = await admin.rpc('offer_booking_to_best_driver', {
    p_booking: bookingId,
  });

  if (errOffer) {
    throw new Error(`Chuẩn bị dữ liệu thất bại: offer_booking_to_best_driver lỗi (${errOffer.message})`);
  }
  if (!offerId) {
    throw new Error('Chuẩn bị dữ liệu thất bại: không tạo được lời mời (tài xế không online hoặc đang bận)');
  }

  const { data: offRow } = await admin.from('booking_offers').select('driver_id').eq('id', offerId).single();
  if (offRow?.driver_id !== expectedDriverId) {
    throw new Error(`Chuẩn bị dữ liệu thất bại: lời mời được gửi cho tài xế khác (${offRow?.driver_id} !== ${expectedDriverId})`);
  }

  return offerId;
}

async function acceptOfferForDriverChecked(admin, offerId, driverId, expectedBookingId) {
  const { data: accRes, error: errAcc } = await admin.rpc('accept_offer_for_driver', {
    p_offer: offerId,
    p_driver: driverId,
  });

  if (errAcc) {
    throw new Error(`Chuẩn bị dữ liệu thất bại: accept_offer lỗi (${errAcc.message})`);
  }
  if (!accRes || accRes !== expectedBookingId) {
    throw new Error('Chuẩn bị dữ liệu thất bại: accept_offer trả null (tài xế đang bận hoặc lời mời hết hạn)');
  }

  return accRes;
}

async function createTestBooking(admin, {
  userId,
  driverId = null,
  status = 'pending',
  estimatedPrice = 50000,
  tag = 'TEST',
  pickupLat = 10.7769,
  pickupLng = 106.7009,
}) {
  const { data, error } = await admin
    .from('bookings')
    .insert({
      user_id: userId,
      driver_id: driverId,
      service_type: 'car',
      car_type: '4seats',
      status,
      pickup_address: `[E2E TEST] ${tag} - Điểm đón`,
      pickup_lat: pickupLat,
      pickup_lng: pickupLng,
      dropoff_address: `[E2E TEST] ${tag} - Điểm đến`,
      dropoff_lat: 10.7831,
      dropoff_lng: 106.6980,
      passenger_count: 1,
      distance_km: 3.5,
      estimated_price: estimatedPrice,
    })
    .select()
    .single();

  if (error) throw new Error(`Không tạo được chuyến test: ${error.message}`);
  return data;
}

async function main() {
  const customerEmail = process.argv[2]?.trim();
  const driverEmail = process.argv[3]?.trim();

  if (!customerEmail || !driverEmail) {
    console.error('\n❌ Lỗi: Thiếu tham số dòng lệnh!');
    console.error('Cách dùng: node --env-file=.env scripts/e2e-cancel.js <customer_email> <driver_email>\n');
    process.exit(1);
  }

  console.log('='.repeat(75));
  console.log('🛑 DRIVEPLUS - E2E CANCELLATION & TRIP DRIVER VIEW TEST RUNNER');
  console.log('='.repeat(75));
  console.log(`Khách hàng : ${customerEmail}`);
  console.log(`Tài xế     : ${driverEmail}`);
  console.log('Phạm vi    : Kịch bản C1 -> C10 (Migration 019 & 020)');
  console.log('='.repeat(75));

  console.log('\n⚠️  CẢNH BÁO: Script này sẽ ghi trực tiếp vào Supabase database thật!');
  console.log('Đang chuẩn bị chạy trong 5 giây (nhấn Ctrl+C để hủy)...');
  for (let i = 5; i > 0; i--) {
    process.stdout.write(`${i}... `);
    await sleep(1000);
  }
  console.log('Bắt đầu chạy kiểm tra!\n');

  let cfg;
  try {
    cfg = loadConfig();
  } catch (e) {
    console.error('❌ Lỗi tải cấu hình biến môi trường:', e.message);
    process.exit(1);
  }

  const admin = makeAdminClient(cfg);
  const createdBookingIds = [];
  let customerUser = null;
  let driverUser = null;
  let initialCustomerBalance = 0;

  try {
    customerUser = await findUserByEmail(admin, customerEmail);
    if (!customerUser) throw new Error(`Không tìm thấy khách hàng: ${customerEmail}`);
    console.log(`  ✓ Khách hàng: ${customerUser.full_name || customerEmail} (ID: ${customerUser.id})`);

    driverUser = await findUserByEmail(admin, driverEmail);
    if (!driverUser) throw new Error(`Không tìm thấy tài xế: ${driverEmail}`);
    console.log(`  ✓ Tài xế: ${driverUser.full_name || driverEmail} (ID: ${driverUser.id})`);

    // Lưu số dư ví ban đầu để hoàn trả ở finally
    initialCustomerBalance = await getWalletBalance(admin, customerUser.id);
    console.log(`  ℹ️  Số dư ví ban đầu của khách: ${formatVND(initialCustomerBalance)}`);

    // Đảm bảo tài xế có status approved và vị trí sẵn sàng
    await admin.from('drivers').update({
      status: 'approved',
      is_online: true,
      lat: 10.7769,
      lng: 106.7009,
      location_updated_at: new Date().toISOString(),
    }).eq('id', driverUser.id);

    // Dọn dẹp chuyến bận tồn đọng ban đầu nếu có
    await ensureDriverNotBusy(admin, driverUser.id);

    // =========================================================================
    // C1: Khách hủy chuyến pending: fee 0, status cancelled
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  C1: Khách hủy chuyến pending (fee 0, status cancelled)');
    console.log('-'.repeat(75));
    let b1 = null;
    try {
      b1 = await createTestBooking(admin, {
        userId: customerUser.id,
        status: 'pending',
        tag: 'C1',
      });
      createdBookingIds.push(b1.id);

      // Xem trước phí
      const { data: prev1, error: errPrev1 } = await admin.rpc('cancel_fee_preview_for_user', {
        p_booking: b1.id,
        p_user: customerUser.id,
      });
      if (errPrev1) throw new Error(`preview lỗi: ${errPrev1.message}`);
      if (prev1.fee !== 0 || prev1.free !== true) {
        throw new Error(`preview sai kỳ vọng: fee=${prev1.fee}, free=${prev1.free}`);
      }

      // Khách thực hiện hủy
      const { data: res1, error: err1 } = await admin.rpc('cancel_booking_by_customer_for_user', {
        p_booking: b1.id,
        p_user: customerUser.id,
        p_reason: 'changed_mind',
        p_note: 'Đổi ý không đi nữa',
      });
      if (err1) throw new Error(`cancel lỗi: ${err1.message}`);
      if (!res1.ok || res1.status !== 'cancelled' || res1.fee !== 0 || res1.fee_paid !== 0) {
        throw new Error(`Kết quả hủy sai: ${JSON.stringify(res1)}`);
      }

      // Kiểm tra DB
      const { data: bCheck1 } = await admin.from('bookings').select('status').eq('id', b1.id).single();
      if (bCheck1.status !== 'cancelled') throw new Error(`Status trong DB không là cancelled: ${bCheck1.status}`);

      const { data: cancelLogs1 } = await admin.from('booking_cancellations').select('*').eq('booking_id', b1.id);
      if (cancelLogs1?.length !== 1 || cancelLogs1[0].fee !== 0 || cancelLogs1[0].fee_paid !== 0) {
        throw new Error(`Nhật ký booking_cancellations sai: ${JSON.stringify(cancelLogs1)}`);
      }

      recordResult('C1', 'PASS', 'Khách hủy chuyến pending: fee = 0đ, status = cancelled, nhật ký chính xác');
    } catch (errC1) {
      recordResult('C1', 'FAIL', errC1.message);
    } finally {
      if (b1?.id) {
        await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b1.id);
      }
    }

    // =========================================================================
    // C2: Khách hủy khi vừa được nhận (trong 120s): fee 0
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  C2: Khách hủy khi vừa được nhận (trong 120s): fee 0');
    console.log('-'.repeat(75));
    let b2 = null;
    try {
      b2 = await createTestBooking(admin, {
        userId: customerUser.id,
        status: 'pending',
        tag: 'C2',
      });
      createdBookingIds.push(b2.id);

      // Tạo offer và nhận chuyến
      const offerId2 = await offerBookingToDriverChecked(admin, b2.id, driverUser.id);
      await acceptOfferForDriverChecked(admin, offerId2, driverUser.id, b2.id);

      // Xem trước phí trong thời gian miễn phí
      const { data: prev2, error: errPrev2 } = await admin.rpc('cancel_fee_preview_for_user', {
        p_booking: b2.id,
        p_user: customerUser.id,
      });
      if (errPrev2) throw new Error(`preview lỗi: ${errPrev2.message}`);
      if (prev2.fee !== 0 || prev2.free !== true || !prev2.free_until) {
        throw new Error(`preview C2 sai: fee=${prev2.fee}, free=${prev2.free}, free_until=${prev2.free_until}`);
      }

      // Khách hủy
      const { data: res2, error: err2 } = await admin.rpc('cancel_booking_by_customer_for_user', {
        p_booking: b2.id,
        p_user: customerUser.id,
        p_reason: 'driver_too_far',
      });
      if (err2) throw new Error(`cancel C2 lỗi: ${err2.message}`);
      if (res2.fee !== 0 || res2.fee_paid !== 0) throw new Error(`C2 phải miễn phí, nhận: ${JSON.stringify(res2)}`);

      recordResult('C2', 'PASS', 'Khách hủy trong 120s kể từ lúc nhận: fee = 0đ, có free_until');
    } catch (errC2) {
      recordResult('C2', 'FAIL', errC2.message);
    } finally {
      if (b2?.id) {
        await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b2.id);
      }
    }

    // =========================================================================
    // C3: Lùi responded_at về 3 phút trước rồi khách hủy: fee 10.000đ, trừ ví 10.000đ
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  C3: Lùi responded_at về 3 phút trước (quá hạn miễn phí): fee 10.000đ, trừ ví đúng 10.000đ');
    console.log('-'.repeat(75));
    let b3 = null;
    try {
      await setWalletBalance(admin, customerUser.id, 50000);

      b3 = await createTestBooking(admin, {
        userId: customerUser.id,
        status: 'pending',
        tag: 'C3',
      });
      createdBookingIds.push(b3.id);

      const offerId3 = await offerBookingToDriverChecked(admin, b3.id, driverUser.id);
      await acceptOfferForDriverChecked(admin, offerId3, driverUser.id, b3.id);

      // Lùi responded_at về 3 phút trước
      const threeMinAgo = new Date(Date.now() - 3 * 60 * 1000).toISOString();
      await admin.from('booking_offers').update({ responded_at: threeMinAgo }).eq('id', offerId3);

      const balBefore3 = await getWalletBalance(admin, customerUser.id);

      // Xem trước phí
      const { data: prev3 } = await admin.rpc('cancel_fee_preview_for_user', {
        p_booking: b3.id,
        p_user: customerUser.id,
      });
      if (prev3.fee !== 10000 || prev3.free !== false) {
        throw new Error(`Preview C3 sai: fee=${prev3?.fee}, free=${prev3?.free}`);
      }

      // Khách hủy
      const { data: res3, error: err3 } = await admin.rpc('cancel_booking_by_customer_for_user', {
        p_booking: b3.id,
        p_user: customerUser.id,
        p_reason: 'wrong_address',
      });
      if (err3) throw new Error(`Cancel C3 lỗi: ${err3.message}`);
      if (res3.fee !== 10000 || res3.fee_paid !== 10000) {
        throw new Error(`C3 kết quả sai: ${JSON.stringify(res3)}`);
      }

      const balAfter3 = await getWalletBalance(admin, customerUser.id);
      if (balBefore3 - balAfter3 !== 10000) {
        throw new Error(`Ví giảm sai: trước ${balBefore3}, sau ${balAfter3}`);
      }

      // Kiểm tra wallet_transactions
      const { data: tx3 } = await admin
        .from('wallet_transactions')
        .select('*')
        .eq('ref_type', 'cancel_fee')
        .eq('ref_id', b3.id)
        .single();

      if (!tx3 || Number(tx3.amount) !== -10000) {
        throw new Error(`wallet_transactions sai: ${JSON.stringify(tx3)}`);
      }

      recordResult('C3', 'PASS', 'Quá 120s: fee = 10.000đ, trừ ví 10.000đ, ghi wallet_transactions cancel_fee');
    } catch (errC3) {
      recordResult('C3', 'FAIL', errC3.message);
    } finally {
      if (b3?.id) {
        await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b3.id);
      }
    }

    // =========================================================================
    // C4: Tài xế đã đến (arrived): 100.000đ -> fee 30.000đ; 20.000đ -> fee 10.000đ
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  C4: Tài xế đã arrived: 100k -> 30k (30%); 20k -> 10k (tối thiểu)');
    console.log('-'.repeat(75));
    let b4a = null;
    let b4b = null;
    try {
      await setWalletBalance(admin, customerUser.id, 100000);

      // C4a: chuyến 100.000đ
      b4a = await createTestBooking(admin, {
        userId: customerUser.id,
        estimatedPrice: 100000,
        tag: 'C4a-100k',
      });
      createdBookingIds.push(b4a.id);

      const off4a = await offerBookingToDriverChecked(admin, b4a.id, driverUser.id);
      await acceptOfferForDriverChecked(admin, off4a, driverUser.id, b4a.id);
      await admin.rpc('advance_trip_for_driver', {
        p_booking: b4a.id,
        p_driver: driverUser.id,
        p_from: 'accepted',
        p_to: 'arrived',
      });

      const { data: res4a, error: err4a } = await admin.rpc('cancel_booking_by_customer_for_user', {
        p_booking: b4a.id,
        p_user: customerUser.id,
        p_reason: 'driver_asked',
      });
      if (err4a) throw new Error(`C4a lỗi: ${err4a.message}`);
      if (res4a.fee !== 30000 || res4a.fee_paid !== 30000) {
        throw new Error(`C4a sai phí 30%: ${JSON.stringify(res4a)}`);
      }

      // C4b: chuyến 20.000đ (30% = 6.000đ < 10.000đ -> lấy tối thiểu 10.000đ)
      b4b = await createTestBooking(admin, {
        userId: customerUser.id,
        estimatedPrice: 20000,
        tag: 'C4b-20k',
      });
      createdBookingIds.push(b4b.id);

      const off4b = await offerBookingToDriverChecked(admin, b4b.id, driverUser.id);
      await acceptOfferForDriverChecked(admin, off4b, driverUser.id, b4b.id);
      await admin.rpc('advance_trip_for_driver', {
        p_booking: b4b.id,
        p_driver: driverUser.id,
        p_from: 'accepted',
        p_to: 'arrived',
      });

      const { data: res4b, error: err4b } = await admin.rpc('cancel_booking_by_customer_for_user', {
        p_booking: b4b.id,
        p_user: customerUser.id,
        p_reason: 'booked_by_mistake',
      });
      if (err4b) throw new Error(`C4b lỗi: ${err4b.message}`);
      if (res4b.fee !== 10000 || res4b.fee_paid !== 10000) {
        throw new Error(`C4b sai phí tối thiểu 10k: ${JSON.stringify(res4b)}`);
      }

      recordResult('C4', 'PASS', 'Tài xế đã đến: chuyến 100k tính fee 30.000đ, chuyến 20k tính fee 10.000đ (min)');
    } catch (errC4) {
      recordResult('C4', 'FAIL', errC4.message);
    } finally {
      if (b4a?.id) await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b4a.id);
      if (b4b?.id) await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b4b.id);
    }

    // =========================================================================
    // C5: Ví chỉ còn 4.000đ: fee 10.000đ, fee_paid 4.000đ, ví về 0đ (không âm)
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  C5: Ví chỉ có 4.000đ khi phí là 10.000đ: fee_paid 4.000đ, ví về 0đ (không âm)');
    console.log('-'.repeat(75));
    let b5 = null;
    try {
      await setWalletBalance(admin, customerUser.id, 4000);

      b5 = await createTestBooking(admin, {
        userId: customerUser.id,
        tag: 'C5',
      });
      createdBookingIds.push(b5.id);

      const off5 = await offerBookingToDriverChecked(admin, b5.id, driverUser.id);
      await acceptOfferForDriverChecked(admin, off5, driverUser.id, b5.id);

      // Lùi thời gian nhận để tính fee_flat 10.000đ
      const threeMinAgo = new Date(Date.now() - 180000).toISOString();
      await admin.from('booking_offers').update({ responded_at: threeMinAgo }).eq('id', off5);

      const { data: res5, error: err5 } = await admin.rpc('cancel_booking_by_customer_for_user', {
        p_booking: b5.id,
        p_user: customerUser.id,
        p_reason: 'other',
        p_note: 'Ví không đủ tiền',
      });
      if (err5) throw new Error(`C5 lỗi: ${err5.message}`);
      if (res5.fee !== 10000 || res5.fee_paid !== 4000) {
        throw new Error(`C5 trả về sai: ${JSON.stringify(res5)}`);
      }

      const balAfter5 = await getWalletBalance(admin, customerUser.id);
      if (balAfter5 !== 0) throw new Error(`Số dư ví sau trừ phải là 0đ, thực tế: ${balAfter5}`);

      const { data: log5 } = await admin.from('booking_cancellations').select('*').eq('booking_id', b5.id).single();
      if (log5.fee !== 10000 || log5.fee_paid !== 4000) {
        throw new Error(`Nhật ký C5 sai: ${JSON.stringify(log5)}`);
      }

      recordResult('C5', 'PASS', 'Ví thiếu: fee = 10.000đ, fee_paid = 4.000đ, ví về 0đ không âm');
    } catch (errC5) {
      recordResult('C5', 'FAIL', errC5.message);
    } finally {
      if (b5?.id) {
        await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b5.id);
      }
    }

    // =========================================================================
    // C6: Hủy hai lần liên tiếp: lần hai trả already_cancelled, ví không trừ thêm
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  C6: Hủy hai lần liên tiếp: lần hai báo lỗi already_cancelled, ví không trừ thêm');
    console.log('-'.repeat(75));
    let b6 = null;
    try {
      await setWalletBalance(admin, customerUser.id, 50000);

      b6 = await createTestBooking(admin, {
        userId: customerUser.id,
        tag: 'C6',
      });
      createdBookingIds.push(b6.id);

      const off6 = await offerBookingToDriverChecked(admin, b6.id, driverUser.id);
      await acceptOfferForDriverChecked(admin, off6, driverUser.id, b6.id);
      await admin.from('booking_offers').update({ responded_at: new Date(Date.now() - 180000).toISOString() }).eq('id', off6);

      // Lần 1: Thành công
      const { data: res6a } = await admin.rpc('cancel_booking_by_customer_for_user', {
        p_booking: b6.id,
        p_user: customerUser.id,
        p_reason: 'changed_mind',
      });
      if (!res6a?.ok) throw new Error(`Lần 1 hủy thất bại: ${JSON.stringify(res6a)}`);

      const balAfterFirst = await getWalletBalance(admin, customerUser.id);

      // Lần 2: Phải ném lỗi already_cancelled
      let errSecond = null;
      try {
        const { data: res6b, error: err6b } = await admin.rpc('cancel_booking_by_customer_for_user', {
          p_booking: b6.id,
          p_user: customerUser.id,
          p_reason: 'changed_mind',
        });
        if (err6b) throw err6b;
        if (res6b) throw new Error(`Lần 2 không báo lỗi mà trả: ${JSON.stringify(res6b)}`);
      } catch (e) {
        errSecond = e;
      }

      if (!errSecond) throw new Error('Lần 2 hủy không ném lỗi!');
      const isAlreadyCancelled =
        /already_cancelled/i.test(errSecond.message || '') ||
        /already_cancelled/i.test(errSecond.details || '');

      if (!isAlreadyCancelled) {
        throw new Error(`Lỗi không chứa already_cancelled: ${errSecond.message}`);
      }

      const balAfterSecond = await getWalletBalance(admin, customerUser.id);
      if (balAfterSecond !== balAfterFirst) {
        throw new Error(`Ví bị trừ thêm ở lần 2! (${balAfterFirst} -> ${balAfterSecond})`);
      }

      recordResult('C6', 'PASS', 'Hủy lần 2 báo lỗi already_cancelled, ví giữ nguyên không bị trừ thêm');
    } catch (errC6) {
      recordResult('C6', 'FAIL', errC6.message);
    } finally {
      if (b6?.id) {
        await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b6.id);
      }
    }

    // =========================================================================
    // C7: Chuyến in_progress không hủy được (cả khách và tài xế)
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  C7: Chuyến in_progress: cả khách và tài xế đều không thể hủy');
    console.log('-'.repeat(75));
    let b7 = null;
    try {
      b7 = await createTestBooking(admin, {
        userId: customerUser.id,
        tag: 'C7',
      });
      createdBookingIds.push(b7.id);

      const off7 = await offerBookingToDriverChecked(admin, b7.id, driverUser.id);
      await acceptOfferForDriverChecked(admin, off7, driverUser.id, b7.id);
      await admin.rpc('advance_trip_for_driver', { p_booking: b7.id, p_driver: driverUser.id, p_from: 'accepted', p_to: 'arrived' });
      await admin.rpc('advance_trip_for_driver', { p_booking: b7.id, p_driver: driverUser.id, p_from: 'arrived', p_to: 'in_progress' });

      // Khách thử hủy
      let errCust7 = null;
      try {
        const { error: eCust } = await admin.rpc('cancel_booking_by_customer_for_user', {
          p_booking: b7.id,
          p_user: customerUser.id,
          p_reason: 'changed_mind',
        });
        if (eCust) throw eCust;
      } catch (e) {
        errCust7 = e;
      }
      if (!errCust7 || !/cannot_cancel_in_progress/i.test(errCust7.message + (errCust7.details || ''))) {
        throw new Error(`Khách hủy in_progress không báo lỗi cannot_cancel_in_progress (${errCust7?.message})`);
      }

      // Tài xế thử hủy
      let errDrv7 = null;
      try {
        const { error: eDrv } = await admin.rpc('cancel_trip_by_driver_for_driver', {
          p_booking: b7.id,
          p_driver: driverUser.id,
          p_reason: 'vehicle_issue',
        });
        if (eDrv) throw eDrv;
      } catch (e) {
        errDrv7 = e;
      }
      if (!errDrv7 || !/cannot_cancel_in_progress/i.test(errDrv7.message + (errDrv7.details || ''))) {
        throw new Error(`Tài xế hủy in_progress không báo lỗi cannot_cancel_in_progress (${errDrv7?.message})`);
      }

      const { data: bCheck7 } = await admin.from('bookings').select('status').eq('id', b7.id).single();
      if (bCheck7.status !== 'in_progress') throw new Error(`Trạng thái bị đổi khỏi in_progress: ${bCheck7.status}`);

      // Đóng chuyến in_progress bằng cách đặt thẳng status về cancelled bằng service role (không gọi complete_trip để không trừ ví)
      await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b7.id);

      recordResult('C7', 'PASS', 'Chuyến in_progress: cả khách và tài xế bị từ chối với cannot_cancel_in_progress');
    } catch (errC7) {
      recordResult('C7', 'FAIL', errC7.message);
    } finally {
      // Đảm bảo dọn dẹp b7 kể cả khi có ngoại lệ
      if (b7?.id) {
        await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b7.id);
      }
    }

    // =========================================================================
    // C8: Người dùng khác gọi cancel, preview, my_trip_driver: bị từ chối
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  C8: Người dùng khác gọi cancel, preview, my_trip_driver: bị từ chối (42501 / 0 dòng)');
    console.log('-'.repeat(75));
    let b8 = null;
    try {
      b8 = await createTestBooking(admin, {
        userId: customerUser.id,
        tag: 'C8',
      });
      createdBookingIds.push(b8.id);

      // Tài xế gọi cancel_booking_by_customer (không phải chủ chuyến)
      let errC8Cancel = null;
      try {
        const { error: e } = await admin.rpc('cancel_booking_by_customer_for_user', {
          p_booking: b8.id,
          p_user: driverUser.id, // dùng ID tài xế thay vì khách
          p_reason: 'changed_mind',
        });
        if (e) throw e;
      } catch (e) {
        errC8Cancel = e;
      }
      if (!errC8Cancel || !/permission_denied|Không có quyền/i.test(errC8Cancel.message + (errC8Cancel.details || ''))) {
        throw new Error(`Người lạ cancel không bị từ chối (${errC8Cancel?.message})`);
      }

      // Tài xế gọi preview chuyến của khách
      let errC8Prev = null;
      try {
        const { error: e } = await admin.rpc('cancel_fee_preview_for_user', {
          p_booking: b8.id,
          p_user: driverUser.id,
        });
        if (e) throw e;
      } catch (e) {
        errC8Prev = e;
      }
      if (!errC8Prev || !/permission_denied|Không có quyền/i.test(errC8Prev.message + (errC8Prev.details || ''))) {
        throw new Error(`Người lạ preview không bị từ chối (${errC8Prev?.message})`);
      }

      // Người lạ gọi my_trip_driver: trả về 0 dòng
      const { data: driverView8 } = await admin.rpc('my_trip_driver_for_user', {
        p_booking: b8.id,
        p_user: driverUser.id,
      });
      if (driverView8?.length !== 0) throw new Error(`my_trip_driver người lạ không trả 0 dòng: ${JSON.stringify(driverView8)}`);

      recordResult('C8', 'PASS', 'Người lạ không phải chủ chuyến bị từ chối khi gọi cancel, preview, và view driver');
    } catch (errC8) {
      recordResult('C8', 'FAIL', errC8.message);
    } finally {
      if (b8?.id) {
        await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b8.id);
      }
    }

    // =========================================================================
    // C9: Tài xế hủy chuyến accepted: về pending, driver_id null, requeued_at có giá trị
    //     cancel_unmatched_bookings không hủy dù created_at cũ; không mời lại cùng tài xế
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  C9: Tài xế hủy chuyến accepted -> pending, requeued_at mới; không hủy timeout, không mời lại');
    console.log('-'.repeat(75));
    let b9 = null;
    try {
      // Đảm bảo tài xế không bị kẹt chuyến
      await ensureDriverNotBusy(admin, driverUser.id);

      b9 = await createTestBooking(admin, {
        userId: customerUser.id,
        tag: 'C9',
      });
      createdBookingIds.push(b9.id);

      // Giả lập chuyến đã tạo từ 10 phút trước
      const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      await admin.from('bookings').update({ created_at: tenMinAgo }).eq('id', b9.id);

      const off9 = await offerBookingToDriverChecked(admin, b9.id, driverUser.id);
      await acceptOfferForDriverChecked(admin, off9, driverUser.id, b9.id);

      // Tài xế hủy chuyến
      const { data: res9, error: err9 } = await admin.rpc('cancel_trip_by_driver_for_driver', {
        p_booking: b9.id,
        p_driver: driverUser.id,
        p_reason: 'vehicle_issue',
        p_note: 'Xe bị cán đinh thủng lốp',
      });
      if (err9) throw new Error(`Tài xế hủy lỗi: ${err9.message}`);
      if (!res9.ok || !res9.requeued) throw new Error(`Kết quả tài xế hủy sai: ${JSON.stringify(res9)}`);

      // Kiểm tra DB: status=pending, driver_id=null, requeued_at có giá trị
      const { data: bCheck9 } = await admin.from('bookings').select('*').eq('id', b9.id).single();
      if (bCheck9.status !== 'pending' || bCheck9.driver_id !== null || !bCheck9.requeued_at) {
        throw new Error(`Chuyến sau khi tài xế hủy không đúng: status=${bCheck9.status}, driver=${bCheck9.driver_id}, requeued_at=${bCheck9.requeued_at}`);
      }

      // Kiểm tra cancel_unmatched_bookings (timeout 3 phút) KHÔNG hủy chuyến này vì requeued_at mới tinh
      await admin.rpc('cancel_unmatched_bookings', { p_after: '3 minutes' });
      const { data: bCheckAfterTimeout } = await admin.from('bookings').select('status').eq('id', b9.id).single();
      if (bCheckAfterTimeout.status !== 'pending') {
        throw new Error(`cancel_unmatched_bookings đã hủy nhầm chuyến vừa requeued! (${bCheckAfterTimeout.status})`);
      }

      // Kiểm tra không mời lại chính tài xế vừa hủy
      const { data: reOffer9 } = await admin.rpc('offer_booking_to_best_driver', { p_booking: b9.id });
      if (reOffer9) {
        const { data: offRow } = await admin.from('booking_offers').select('driver_id').eq('id', reOffer9).single();
        if (offRow?.driver_id === driverUser.id) {
          throw new Error('Hệ thống đã mời lại chính tài xế vừa hủy chuyến!');
        }
      }

      recordResult('C9', 'PASS', 'Tài xế hủy: chuyến về pending, có requeued_at, không bị hủy timeout, không mời lại tài xế cũ');
    } catch (errC9) {
      recordResult('C9', 'FAIL', errC9.message);
    } finally {
      if (b9?.id) {
        await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b9.id);
      }
    }

    // =========================================================================
    // C10: my_trip_driver trả 1 dòng khi accepted/arrived/in_progress; 0 dòng khi completed/cancelled
    //      không có cột license_number
    // =========================================================================
    console.log('\n' + '-'.repeat(75));
    console.log('▶️  C10: my_trip_driver trả đúng thông tin tài xế khi chuyến active; 0 dòng khi kết thúc; không lộ license_number');
    console.log('-'.repeat(75));
    let b10 = null;
    try {
      // Đảm bảo tài xế không bị kẹt chuyến
      await ensureDriverNotBusy(admin, driverUser.id);

      b10 = await createTestBooking(admin, {
        userId: customerUser.id,
        tag: 'C10',
      });
      createdBookingIds.push(b10.id);

      // Khi pending: chưa có tài xế -> trả 0 dòng
      const { data: vPending } = await admin.rpc('my_trip_driver_for_user', { p_booking: b10.id, p_user: customerUser.id });
      if (vPending?.length !== 0) throw new Error('Pending không được trả thông tin tài xế');

      // Khi accepted
      const off10 = await offerBookingToDriverChecked(admin, b10.id, driverUser.id);
      await acceptOfferForDriverChecked(admin, off10, driverUser.id, b10.id);

      const { data: vAccepted } = await admin.rpc('my_trip_driver_for_user', { p_booking: b10.id, p_user: customerUser.id });
      if (vAccepted?.length !== 1) throw new Error(`Accepted phải trả 1 dòng, thực tế: ${vAccepted?.length}`);
      const row = vAccepted[0];
      if (!row.driver_name || !row.driver_phone || !row.vehicle_plate || !row.lat || !row.lng) {
        throw new Error(`Dữ liệu tài xế thiếu trường: ${JSON.stringify(row)}`);
      }
      if (row.license_number !== undefined || row.license_class !== undefined) {
        throw new Error('Lộ cột bảo mật license_number hoặc license_class!');
      }

      // Khi completed: trả 0 dòng (tránh lộ GPS sau chuyến)
      await admin.rpc('advance_trip_for_driver', { p_booking: b10.id, p_driver: driverUser.id, p_from: 'accepted', p_to: 'arrived' });
      await admin.rpc('advance_trip_for_driver', { p_booking: b10.id, p_driver: driverUser.id, p_from: 'arrived', p_to: 'in_progress' });
      await admin.rpc('advance_trip_for_driver', { p_booking: b10.id, p_driver: driverUser.id, p_from: 'in_progress', p_to: 'completed' });

      const { data: vCompleted } = await admin.rpc('my_trip_driver_for_user', { p_booking: b10.id, p_user: customerUser.id });
      if (vCompleted?.length !== 0) {
        throw new Error(`Completed không được lộ vị trí tài xế, nhưng trả: ${vCompleted?.length} dòng`);
      }

      recordResult('C10', 'PASS', 'my_trip_driver trả đủ info khi active, giấu vị trí khi completed, không lộ license_number');
    } catch (errC10) {
      recordResult('C10', 'FAIL', errC10.message);
    } finally {
      if (b10?.id) {
        await admin.from('bookings').update({ status: 'cancelled' }).eq('id', b10.id);
      }
    }

  } finally {
    console.log('\n' + '='.repeat(75));
    console.log('🧹 BƯỚC DỌN DẸP DỮ LIỆU & KHÔI PHỤC TRẠNG THÁI...');
    console.log('='.repeat(75));

    // 1. Khôi phục số dư ví ban đầu cho khách hàng
    if (customerUser) {
      try {
        await setWalletBalance(admin, customerUser.id, initialCustomerBalance);
        console.log(`  ✓ Đã khôi phục số dư ví khách về: ${formatVND(initialCustomerBalance)}`);
      } catch (e) {
        console.warn(`  ⚠️  Lỗi khôi phục ví: ${e.message}`);
      }
    }

    // 2. Dọn dẹp / Chuyển cancelled các chuyến test đã tạo
    if (createdBookingIds.length > 0) {
      try {
        await admin
          .from('bookings')
          .update({ status: 'cancelled' })
          .in('id', createdBookingIds)
          .neq('status', 'completed');
        console.log(`  ✓ Đã cập nhật cancelled cho ${createdBookingIds.length} chuyến test`);
      } catch (e) {
        console.warn(`  ⚠️  Lỗi dọn dẹp booking: ${e.message}`);
      }
    }

    // 3. In bảng tổng kết kịch bản
    console.log('\n' + '='.repeat(75));
    console.log('📊 BẢNG TỔNG KẾT KẾT QUẢ KIỂM THỬ E2E CANCELLATION (C1 - C10)');
    console.log('='.repeat(75));
    console.table(results);
    console.log('='.repeat(75) + '\n');
  }
}

main().catch((err) => {
  console.error('\n❌ Lỗi nghiêm trọng:', err);
  process.exit(1);
});
