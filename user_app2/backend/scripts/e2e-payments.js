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
  // 1. Tìm trong bảng profiles
  const { data: profile } = await admin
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

async function getWalletBalance(admin, userId) {
  const { data, error } = await admin
    .from('wallets')
    .select('balance')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Lỗi đọc số dư ví: ${error.message}`);
  }
  return data ? Number(data.balance) : 0;
}

async function setWalletBalance(admin, userId, balance) {
  const { error } = await admin
    .from('wallets')
    .upsert(
      { user_id: userId, balance, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    );

  if (error) {
    throw new Error(`Lỗi cập nhật số dư ví: ${error.message}`);
  }
}

async function main() {
  // 1. Đọc email khách hàng từ tham số dòng lệnh
  const customerEmail = process.argv[2]?.trim();

  if (!customerEmail) {
    console.error('\n❌ Lỗi: Thiếu tham số dòng lệnh!');
    console.error('Cách dùng: node --env-file=.env scripts/e2e-payments.js <customer_email>\n');
    process.exit(1);
  }

  console.log('='.repeat(75));
  console.log('💳 DRIVEPLUS - E2E PAYMENTS & WALLET TEST RUNNER');
  console.log('='.repeat(75));
  console.log(`Tài khoản khách test : ${customerEmail}`);
  console.log('Phạm vi kiểm thử     : Kịch bản P1 -> P7 (Migration 014)');
  console.log('Cơ chế nạp tiền test : Ghi trực tiếp bảng wallets bằng Service Role');
  console.log('                       (Không kiểm tra RPC wallet_topup_demo vì thiếu auth.uid)');
  console.log('='.repeat(75));

  // 2. Cảnh báo ghi vào DB thật và đếm ngược 5 giây
  console.log('\n⚠️  CẢNH BÁO: Script này sẽ ghi trực tiếp vào Supabase database thật!');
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
  const createdMaintenanceIds = [];
  let customerUser = null;
  let initialBalance = null;

  try {
    // 4. Pre-flight checks: xác minh tài khoản khách hàng
    console.log('🔍 Bước 1: Xác minh tài khoản khách hàng...');
    customerUser = await findUserByEmail(admin, customerEmail);
    if (!customerUser) {
      throw new Error(`Không tìm thấy tài khoản khách hàng với email: ${customerEmail}`);
    }
    console.log(`  ✓ Khách hàng: ${customerUser.full_name || customerEmail} (ID: ${customerUser.id})`);

    // Kiểm tra & lưu số dư ví ban đầu
    const { data: existingWallet } = await admin
      .from('wallets')
      .select('balance')
      .eq('user_id', customerUser.id)
      .maybeSingle();

    if (!existingWallet) {
      console.log('  ℹ Chưa có bản ghi ví, tạo mới ví với số dư 0đ...');
      await admin.from('wallets').insert({ user_id: customerUser.id, balance: 0 });
      initialBalance = 0;
    } else {
      initialBalance = Number(existingWallet.balance);
    }
    console.log(`  ✓ Số dư ví ban đầu: ${formatVND(initialBalance)}`);

    // Lưu bookingId của P2 để dùng kiểm tra idempotency ở P6
    let p2BookingId = null;

    // =========================================================================
    // KỊCH BẢN P1: Thanh toán tiền mặt (Cash)
    // =========================================================================
    try {
      console.log('\n' + '-'.repeat(70));
      console.log('🧪 [P1] Thanh toán tiền mặt (Cash)');
      console.log('-'.repeat(70));

      const p1Balance = 500000;
      await setWalletBalance(admin, customerUser.id, p1Balance);
      console.log(`  • Thiết lập số dư ví: ${formatVND(p1Balance)}`);

      const p1Price = 60000;
      const { data: b1, error: errB1 } = await admin
        .from('bookings')
        .insert({
          user_id: customerUser.id,
          service_type: 'car',
          status: 'pending',
          pickup_address: '123 Phố Test E2E, Hà Nội',
          dropoff_address: '456 Phố Test E2E, Hà Nội',
          estimated_price: p1Price,
          payment_method: 'cash',
          note: '[E2E TEST] P1 - Cash payment',
        })
        .select()
        .single();

      if (errB1) throw new Error(`Lỗi tạo chuyến P1: ${errB1.message}`);
      createdBookingIds.push(b1.id);
      console.log(`  • Đã tạo chuyến P1 (ID: ${b1.id}, giá: ${formatVND(p1Price)}, phương thức: cash)`);

      // Hoàn thành chuyến đi
      const { error: updErr1 } = await admin
        .from('bookings')
        .update({ status: 'completed' })
        .eq('id', b1.id);
      if (updErr1) throw new Error(`Lỗi hoàn thành chuyến P1: ${updErr1.message}`);
      console.log('  • Đã cập nhật chuyến sang completed');

      // Kiểm tra số dư ví không đổi
      const balAfterP1 = await getWalletBalance(admin, customerUser.id);
      if (balAfterP1 !== p1Balance) {
        throw new Error(`Số dư ví bị thay đổi: kỳ vọng ${formatVND(p1Balance)}, thực tế ${formatVND(balAfterP1)}`);
      }

      // Kiểm tra bảng payments
      const { data: pay1, error: payErr1 } = await admin
        .from('payments')
        .select('*')
        .eq('ref_type', 'booking')
        .eq('ref_id', b1.id)
        .maybeSingle();

      if (payErr1) throw new Error(`Lỗi truy vấn payments P1: ${payErr1.message}`);
      if (!pay1) throw new Error('Không tìm thấy bản ghi payments tương ứng với chuyến P1');

      if (
        pay1.method !== 'cash' ||
        pay1.status !== 'paid' ||
        Number(pay1.amount) !== p1Price ||
        Number(pay1.cash_amount) !== p1Price ||
        Number(pay1.wallet_amount) !== 0
      ) {
        throw new Error(
          `Dữ liệu payments P1 không đúng: method=${pay1.method}, status=${pay1.status}, amount=${pay1.amount}, cash=${pay1.cash_amount}, wallet=${pay1.wallet_amount}`
        );
      }

      // Kiểm tra wallet_transactions không có bản ghi nào cho chuyến này
      const { data: tx1 } = await admin
        .from('wallet_transactions')
        .select('id')
        .eq('ref_type', 'booking')
        .eq('ref_id', b1.id);

      if (tx1 && tx1.length > 0) {
        throw new Error(`Chuyến cash không được tạo giao dịch ví, nhưng tìm thấy ${tx1.length} bản ghi`);
      }

      recordResult(
        'P1 (Cash)',
        'PASS',
        `Hoàn thành chuyến tiền mặt: ghi payments (cash: ${formatVND(p1Price)}, wallet: 0đ), số dư ví giữ nguyên ${formatVND(balAfterP1)}`
      );
    } catch (errP1) {
      recordResult('P1 (Cash)', 'FAIL', errP1.message);
    }

    // =========================================================================
    // KỊCH BẢN P2: Thanh toán ví đủ tiền (Wallet Full)
    // =========================================================================
    try {
      console.log('\n' + '-'.repeat(70));
      console.log('🧪 [P2] Thanh toán ví đủ tiền (Wallet Full)');
      console.log('-'.repeat(70));

      const p2InitialBal = 500000;
      await setWalletBalance(admin, customerUser.id, p2InitialBal);
      console.log(`  • Thiết lập số dư ví: ${formatVND(p2InitialBal)}`);

      const p2Price = 70000;
      const { data: b2, error: errB2 } = await admin
        .from('bookings')
        .insert({
          user_id: customerUser.id,
          service_type: 'car',
          status: 'pending',
          pickup_address: '123 Phố Test E2E, Hà Nội',
          dropoff_address: '456 Phố Test E2E, Hà Nội',
          estimated_price: p2Price,
          payment_method: 'wallet',
          note: '[E2E TEST] P2 - Wallet Full',
        })
        .select()
        .single();

      if (errB2) throw new Error(`Lỗi tạo chuyến P2: ${errB2.message}`);
      p2BookingId = b2.id;
      createdBookingIds.push(b2.id);
      console.log(`  • Đã tạo chuyến P2 (ID: ${b2.id}, giá: ${formatVND(p2Price)}, phương thức: wallet)`);

      // Hoàn thành chuyến đi
      const { error: updErr2 } = await admin
        .from('bookings')
        .update({ status: 'completed' })
        .eq('id', b2.id);
      if (updErr2) throw new Error(`Lỗi hoàn thành chuyến P2: ${updErr2.message}`);
      console.log('  • Đã cập nhật chuyến sang completed');

      // Kiểm tra số dư ví giảm đúng bằng giá chuyến
      const expectedBal2 = p2InitialBal - p2Price;
      const balAfterP2 = await getWalletBalance(admin, customerUser.id);
      if (balAfterP2 !== expectedBal2) {
        throw new Error(`Số dư ví sai sau P2: kỳ vọng ${formatVND(expectedBal2)}, thực tế ${formatVND(balAfterP2)}`);
      }

      // Kiểm tra bảng payments
      const { data: pay2, error: payErr2 } = await admin
        .from('payments')
        .select('*')
        .eq('ref_type', 'booking')
        .eq('ref_id', b2.id)
        .maybeSingle();

      if (payErr2) throw new Error(`Lỗi truy vấn payments P2: ${payErr2.message}`);
      if (!pay2) throw new Error('Không tìm thấy bản ghi payments tương ứng với chuyến P2');

      if (
        pay2.method !== 'wallet' ||
        pay2.status !== 'paid' ||
        Number(pay2.amount) !== p2Price ||
        Number(pay2.wallet_amount) !== p2Price ||
        Number(pay2.cash_amount) !== 0
      ) {
        throw new Error(
          `Dữ liệu payments P2 không đúng: method=${pay2.method}, status=${pay2.status}, amount=${pay2.amount}, wallet=${pay2.wallet_amount}, cash=${pay2.cash_amount}`
        );
      }

      // Kiểm tra bảng wallet_transactions
      const { data: tx2, error: txErr2 } = await admin
        .from('wallet_transactions')
        .select('*')
        .eq('ref_type', 'booking')
        .eq('ref_id', b2.id)
        .maybeSingle();

      if (txErr2) throw new Error(`Lỗi truy vấn wallet_transactions P2: ${txErr2.message}`);
      if (!tx2) throw new Error('Không tìm thấy bản ghi biến động số dư trong wallet_transactions cho P2');

      if (
        tx2.type !== 'payment' ||
        Number(tx2.amount) !== -p2Price ||
        Number(tx2.balance_after) !== expectedBal2
      ) {
        throw new Error(
          `Dữ liệu wallet_transactions P2 sai: type=${tx2.type}, amount=${tx2.amount}, balance_after=${tx2.balance_after}`
        );
      }

      recordResult(
        'P2 (Wallet Full)',
        'PASS',
        `Trừ ví đủ ${formatVND(p2Price)}, số dư còn ${formatVND(balAfterP2)}, ghi payments (wallet: ${formatVND(p2Price)}) và wallet_transactions (âm)`
      );
    } catch (errP2) {
      recordResult('P2 (Wallet Full)', 'FAIL', errP2.message);
    }

    // =========================================================================
    // KỊCH BẢN P3: Ví thiếu một phần khi hoàn thành (Wallet Shortfall / Partial)
    // =========================================================================
    try {
      console.log('\n' + '-'.repeat(70));
      console.log('🧪 [P3] Ví thiếu một phần khi hoàn thành (Shortfall / Partial)');
      console.log('-'.repeat(70));

      const p3InitialBal = 100000;
      await setWalletBalance(admin, customerUser.id, p3InitialBal);
      console.log(`  • Thiết lập số dư ví đủ ban đầu: ${formatVND(p3InitialBal)}`);

      const p3Price = 100000;
      const { data: b3, error: errB3 } = await admin
        .from('bookings')
        .insert({
          user_id: customerUser.id,
          service_type: 'car',
          status: 'pending',
          pickup_address: '123 Phố Test E2E, Hà Nội',
          dropoff_address: '456 Phố Test E2E, Hà Nội',
          estimated_price: p3Price,
          payment_method: 'wallet',
          note: '[E2E TEST] P3 - Wallet Shortfall',
        })
        .select()
        .single();

      if (errB3) throw new Error(`Lỗi tạo chuyến P3: ${errB3.message}`);
      createdBookingIds.push(b3.id);
      console.log(`  • Đã tạo chuyến P3 (ID: ${b3.id}, giá: ${formatVND(p3Price)})`);

      // Giả lập số dư ví bị giảm trước khi chuyến hoàn thành
      const reducedBal = 40000;
      const expectedShortfall = p3Price - reducedBal; // 60.000đ
      await setWalletBalance(admin, customerUser.id, reducedBal);
      console.log(`  • Giả lập ví bị giảm xuống còn: ${formatVND(reducedBal)} (thiếu ${formatVND(expectedShortfall)})`);

      // Hoàn thành chuyến đi
      const { error: updErr3 } = await admin
        .from('bookings')
        .update({ status: 'completed' })
        .eq('id', b3.id);
      if (updErr3) throw new Error(`Lỗi hoàn thành chuyến P3: ${updErr3.message}`);
      console.log('  • Đã cập nhật chuyến sang completed');

      // Kiểm tra ví về 0đ
      const balAfterP3 = await getWalletBalance(admin, customerUser.id);
      if (balAfterP3 !== 0) {
        throw new Error(`Số dư ví sai sau P3: kỳ vọng 0đ, thực tế ${formatVND(balAfterP3)}`);
      }

      // Kiểm tra bảng payments tách đúng ví + tiền mặt
      const { data: pay3, error: payErr3 } = await admin
        .from('payments')
        .select('*')
        .eq('ref_type', 'booking')
        .eq('ref_id', b3.id)
        .maybeSingle();

      if (payErr3) throw new Error(`Lỗi truy vấn payments P3: ${payErr3.message}`);
      if (!pay3) throw new Error('Không tìm thấy bản ghi payments tương ứng với chuyến P3');

      if (
        pay3.method !== 'wallet' ||
        pay3.status !== 'paid' ||
        Number(pay3.amount) !== p3Price ||
        Number(pay3.wallet_amount) !== reducedBal ||
        Number(pay3.cash_amount) !== expectedShortfall
      ) {
        throw new Error(
          `Dữ liệu split thanh toán P3 sai: amount=${pay3.amount}, wallet=${pay3.wallet_amount}, cash=${pay3.cash_amount}`
        );
      }

      // Kiểm tra check constraint wallet_amount + cash_amount = amount
      if (Number(pay3.wallet_amount) + Number(pay3.cash_amount) !== Number(pay3.amount)) {
        throw new Error('Vi phạm tính toàn vẹn: wallet_amount + cash_amount != amount');
      }

      // Kiểm tra bảng wallet_transactions ghi trừ đúng phần ví có
      const { data: tx3, error: txErr3 } = await admin
        .from('wallet_transactions')
        .select('*')
        .eq('ref_type', 'booking')
        .eq('ref_id', b3.id)
        .maybeSingle();

      if (txErr3) throw new Error(`Lỗi truy vấn wallet_transactions P3: ${txErr3.message}`);
      if (!tx3) throw new Error('Không tìm thấy bản ghi biến động số dư trong wallet_transactions cho P3');

      if (
        tx3.type !== 'payment' ||
        Number(tx3.amount) !== -reducedBal ||
        Number(tx3.balance_after) !== 0
      ) {
        throw new Error(
          `Dữ liệu wallet_transactions P3 sai: amount=${tx3.amount}, balance_after=${tx3.balance_after}`
        );
      }

      recordResult(
        'P3 (Wallet Shortfall)',
        'PASS',
        `Ví trừ hết ${formatVND(reducedBal)} về 0đ; phần thiếu ${formatVND(expectedShortfall)} chuyển thu tiền mặt; payments ghi đúng tổng split = ${formatVND(p3Price)}`
      );
    } catch (errP3) {
      recordResult('P3 (Wallet Shortfall)', 'FAIL', errP3.message);
    }

    // =========================================================================
    // KỊCH BẢN P4: Chặn đặt chuyến khi ví không đủ (Block Booking)
    // =========================================================================
    try {
      console.log('\n' + '-'.repeat(70));
      console.log('🧪 [P4] Chặn đặt chuyến khi ví không đủ (Block Booking)');
      console.log('-'.repeat(70));

      const p4Bal = 20000;
      await setWalletBalance(admin, customerUser.id, p4Bal);
      console.log(`  • Thiết lập số dư ví: ${formatVND(p4Bal)}`);

      const p4Price = 80000;
      console.log(`  • Thử tạo chuyến ví với giá ${formatVND(p4Price)} (> số dư ${formatVND(p4Bal)})...`);

      const { data: b4, error: errB4 } = await admin
        .from('bookings')
        .insert({
          user_id: customerUser.id,
          service_type: 'car',
          status: 'pending',
          pickup_address: '123 Phố Test E2E, Hà Nội',
          dropoff_address: '456 Phố Test E2E, Hà Nội',
          estimated_price: p4Price,
          payment_method: 'wallet',
          note: '[E2E TEST] P4 - Insufficient Wallet',
        })
        .select()
        .maybeSingle();

      if (!errB4) {
        if (b4?.id) createdBookingIds.push(b4.id);
        throw new Error('Trigger KHÔNG chặn tạo chuyến mặc dù số dư ví nhỏ hơn giá ước tính!');
      }

      console.log(`  • Trigger đã chặn thành công: [${errB4.code || ''}] ${errB4.message}`);

      // Kiểm tra mã lỗi hoặc thông báo lỗi
      const isExpectedError =
        errB4.code === 'P0001' ||
        /INSUFFICIENT_WALLET_BALANCE/i.test(errB4.details || '') ||
        /không đủ/i.test(errB4.message || '') ||
        /Số dư ví/i.test(errB4.message || '');

      if (!isExpectedError) {
        throw new Error(`Mã lỗi/thông báo lỗi không đúng kỳ vọng: code=${errB4.code}, message=${errB4.message}`);
      }

      // Xác nhận số dư ví vẫn nguyên vẹn
      const balAfterP4 = await getWalletBalance(admin, customerUser.id);
      if (balAfterP4 !== p4Bal) {
        throw new Error(`Số dư ví bị thay đổi: kỳ vọng ${formatVND(p4Bal)}, thực tế ${formatVND(balAfterP4)}`);
      }

      recordResult(
        'P4 (Block Booking)',
        'PASS',
        `Trigger trg_check_booking_wallet_balance chặn INSERT thành công với mã lỗi P0001 (INSUFFICIENT_WALLET_BALANCE), số dư ví không đổi (${formatVND(balAfterP4)})`
      );
    } catch (errP4) {
      recordResult('P4 (Block Booking)', 'FAIL', errP4.message);
    }

    // =========================================================================
    // KỊCH BẢN P5: Chuyến đi miễn phí (Free / 0đ)
    // =========================================================================
    try {
      console.log('\n' + '-'.repeat(70));
      console.log('🧪 [P5] Chuyến đi miễn phí (Free / 0đ)');
      console.log('-'.repeat(70));

      const p5Bal = 100000;
      await setWalletBalance(admin, customerUser.id, p5Bal);
      console.log(`  • Thiết lập số dư ví: ${formatVND(p5Bal)}`);

      const p5Price = 0;
      const { data: b5, error: errB5 } = await admin
        .from('bookings')
        .insert({
          user_id: customerUser.id,
          service_type: 'car',
          status: 'pending',
          pickup_address: '123 Phố Test E2E, Hà Nội',
          dropoff_address: '456 Phố Test E2E, Hà Nội',
          estimated_price: p5Price,
          payment_method: 'wallet',
          note: '[E2E TEST] P5 - Free trip 0d',
        })
        .select()
        .single();

      if (errB5) throw new Error(`Lỗi tạo chuyến P5: ${errB5.message}`);
      createdBookingIds.push(b5.id);
      console.log(`  • Đã tạo chuyến P5 (ID: ${b5.id}, giá: 0đ)`);

      // Hoàn thành chuyến đi
      const { error: updErr5 } = await admin
        .from('bookings')
        .update({ status: 'completed' })
        .eq('id', b5.id);
      if (updErr5) throw new Error(`Lỗi hoàn thành chuyến P5: ${updErr5.message}`);
      console.log('  • Đã cập nhật chuyến sang completed');

      // Kiểm tra số dư ví giữ nguyên
      const balAfterP5 = await getWalletBalance(admin, customerUser.id);
      if (balAfterP5 !== p5Bal) {
        throw new Error(`Số dư ví bị thay đổi: kỳ vọng ${formatVND(p5Bal)}, thực tế ${formatVND(balAfterP5)}`);
      }

      // Kiểm tra bảng payments có ghi nhận 0đ
      const { data: pay5, error: payErr5 } = await admin
        .from('payments')
        .select('*')
        .eq('ref_type', 'booking')
        .eq('ref_id', b5.id)
        .maybeSingle();

      if (payErr5) throw new Error(`Lỗi truy vấn payments P5: ${payErr5.message}`);
      if (!pay5) throw new Error('Không tìm thấy bản ghi payments tương ứng với chuyến P5');

      if (
        Number(pay5.amount) !== 0 ||
        Number(pay5.wallet_amount) !== 0 ||
        Number(pay5.cash_amount) !== 0 ||
        pay5.status !== 'paid'
      ) {
        throw new Error(
          `Dữ liệu payments P5 không đúng: amount=${pay5.amount}, wallet=${pay5.wallet_amount}, cash=${pay5.cash_amount}, status=${pay5.status}`
        );
      }

      // Kiểm tra bảng wallet_transactions: TUYỆT ĐỐI KHÔNG ĐƯỢC CÓ BẢN GHI (tránh vi phạm check amount <> 0)
      const { data: tx5 } = await admin
        .from('wallet_transactions')
        .select('id')
        .eq('ref_type', 'booking')
        .eq('ref_id', b5.id);

      if (tx5 && tx5.length > 0) {
        throw new Error(
          `Chuyến 0đ không được ghi nhận vào wallet_transactions (vi phạm check amount <> 0), nhưng tìm thấy ${tx5.length} bản ghi`
        );
      }

      recordResult(
        'P5 (Free 0đ)',
        'PASS',
        `Chuyến 0đ ghi payments (paid 0đ), KHÔNG ghi wallet_transactions (tránh vi phạm check amount <> 0), số dư ví giữ nguyên ${formatVND(balAfterP5)}`
      );
    } catch (errP5) {
      recordResult('P5 (Free 0đ)', 'FAIL', errP5.message);
    }

    // =========================================================================
    // KỊCH BẢN P6: Tính Idempotent (Không trừ tiền lần 2 khi update lại)
    // =========================================================================
    try {
      console.log('\n' + '-'.repeat(70));
      console.log('🧪 [P6] Tính Idempotent (Không trừ tiền trùng lặp)');
      console.log('-'.repeat(70));

      if (!p2BookingId) {
        throw new Error('Thiếu ID chuyến P2 để kiểm tra tính Idempotent');
      }

      // Đọc trạng thái ví và payments trước khi re-update
      const balBeforeP6 = await getWalletBalance(admin, customerUser.id);
      const { data: paysBefore } = await admin
        .from('payments')
        .select('id')
        .eq('ref_type', 'booking')
        .eq('ref_id', p2BookingId);

      const { data: txsBefore } = await admin
        .from('wallet_transactions')
        .select('id')
        .eq('ref_type', 'booking')
        .eq('ref_id', p2BookingId);

      console.log(`  • Số dư trước khi re-update: ${formatVND(balBeforeP6)}`);
      console.log(`  • Số payments hiện có của chuyến P2: ${paysBefore?.length || 0}`);
      console.log(`  • Số transactions hiện có của chuyến P2: ${txsBefore?.length || 0}`);

      // Thực hiện update lại chuyến đi đã completed
      console.log('  • Tiến hành update lại chuyến P2 (re-trigger update)...');
      const { error: updErr6 } = await admin
        .from('bookings')
        .update({
          status: 'completed',
          note: '[E2E TEST] P6 - Idempotent re-update test',
        })
        .eq('id', p2BookingId);

      if (updErr6) throw new Error(`Lỗi cập nhật lại chuyến: ${updErr6.message}`);

      // Kiểm tra số dư ví không bị trừ thêm lần nữa
      const balAfterP6 = await getWalletBalance(admin, customerUser.id);
      if (balAfterP6 !== balBeforeP6) {
        throw new Error(
          `Ví bị trừ tiền lần 2: trước re-update ${formatVND(balBeforeP6)}, sau re-update ${formatVND(balAfterP6)}`
        );
      }

      // Kiểm tra payments không bị nhân bản (vẫn duy nhất 1 bản ghi)
      const { data: paysAfter } = await admin
        .from('payments')
        .select('id')
        .eq('ref_type', 'booking')
        .eq('ref_id', p2BookingId);

      if ((paysAfter?.length || 0) !== (paysBefore?.length || 1)) {
        throw new Error(
          `Bản ghi payments bị nhân bản: trước có ${paysBefore?.length}, sau có ${paysAfter?.length}`
        );
      }

      // Kiểm tra wallet_transactions không bị nhân bản
      const { data: txsAfter } = await admin
        .from('wallet_transactions')
        .select('id')
        .eq('ref_type', 'booking')
        .eq('ref_id', p2BookingId);

      if ((txsAfter?.length || 0) !== (txsBefore?.length || 1)) {
        throw new Error(
          `Bản ghi wallet_transactions bị nhân bản: trước có ${txsBefore?.length}, sau có ${txsAfter?.length}`
        );
      }

      recordResult(
        'P6 (Idempotent)',
        'PASS',
        `Re-update booking đã completed không bị trừ tiền lần 2; duy nhất 1 bản ghi payments và 1 bản ghi wallet_transactions`
      );
    } catch (errP6) {
      recordResult('P6 (Idempotent)', 'FAIL', errP6.message);
    }

    // =========================================================================
    // KỊCH BẢN P7: Lịch bảo dưỡng (Maintenance Payment)
    // =========================================================================
    try {
      console.log('\n' + '-'.repeat(70));
      console.log('🧪 [P7] Lịch bảo dưỡng (Maintenance Payment)');
      console.log('-'.repeat(70));

      const p7InitialBal = 500000;
      await setWalletBalance(admin, customerUser.id, p7InitialBal);
      console.log(`  • Thiết lập số dư ví: ${formatVND(p7InitialBal)}`);

      const repairQuote = 150000;
      const transportFee = 50000;
      const expectedTotal = repairQuote + transportFee; // 200.000đ

      const { data: m7, error: errM7 } = await admin
        .from('maintenance_appointments')
        .insert({
          user_id: customerUser.id,
          service_type: 'periodic',
          status: 'pending',
          customer_name: customerUser.full_name || 'Khách Hàng Test',
          customer_phone: '0901234567',
          car_model: 'VinFast VF8',
          scheduled_at: new Date(Date.now() + 86400000).toISOString(),
          repair_quote: repairQuote,
          transport_fee: transportFee,
          total_price: expectedTotal,
          payment_method: 'wallet',
          note: '[E2E TEST] P7 - Maintenance appointment',
        })
        .select()
        .single();

      if (errM7) throw new Error(`Lỗi tạo lịch bảo dưỡng P7: ${errM7.message}`);
      createdMaintenanceIds.push(m7.id);
      console.log(
        `  • Đã tạo lịch bảo dưỡng P7 (ID: ${m7.id}, báo giá: ${formatVND(repairQuote)}, vận chuyển: ${formatVND(transportFee)}, tổng: ${formatVND(expectedTotal)})`
      );

      // Hoàn thành lịch bảo dưỡng
      const { error: updErr7 } = await admin
        .from('maintenance_appointments')
        .update({ status: 'completed' })
        .eq('id', m7.id);
      if (updErr7) throw new Error(`Lỗi hoàn thành lịch bảo dưỡng P7: ${updErr7.message}`);
      console.log('  • Đã cập nhật lịch bảo dưỡng sang completed');

      // Kiểm tra số dư ví giảm đúng bằng repair_quote + transport_fee
      const expectedBal7 = p7InitialBal - expectedTotal;
      const balAfterP7 = await getWalletBalance(admin, customerUser.id);
      if (balAfterP7 !== expectedBal7) {
        throw new Error(`Số dư ví sai sau P7: kỳ vọng ${formatVND(expectedBal7)}, thực tế ${formatVND(balAfterP7)}`);
      }

      // Kiểm tra bảng payments
      const { data: pay7, error: payErr7 } = await admin
        .from('payments')
        .select('*')
        .eq('ref_type', 'maintenance')
        .eq('ref_id', m7.id)
        .maybeSingle();

      if (payErr7) throw new Error(`Lỗi truy vấn payments P7: ${payErr7.message}`);
      if (!pay7) throw new Error('Không tìm thấy bản ghi payments tương ứng với lịch P7');

      if (
        pay7.method !== 'wallet' ||
        pay7.status !== 'paid' ||
        Number(pay7.amount) !== expectedTotal ||
        Number(pay7.wallet_amount) !== expectedTotal ||
        Number(pay7.cash_amount) !== 0
      ) {
        throw new Error(
          `Dữ liệu payments P7 không đúng: method=${pay7.method}, status=${pay7.status}, amount=${pay7.amount}, wallet=${pay7.wallet_amount}, cash=${pay7.cash_amount}`
        );
      }

      // Kiểm tra bảng wallet_transactions
      const { data: tx7, error: txErr7 } = await admin
        .from('wallet_transactions')
        .select('*')
        .eq('ref_type', 'maintenance')
        .eq('ref_id', m7.id)
        .maybeSingle();

      if (txErr7) throw new Error(`Lỗi truy vấn wallet_transactions P7: ${txErr7.message}`);
      if (!tx7) throw new Error('Không tìm thấy bản ghi biến động số dư trong wallet_transactions cho P7');

      if (
        tx7.type !== 'payment' ||
        Number(tx7.amount) !== -expectedTotal ||
        Number(tx7.balance_after) !== expectedBal7
      ) {
        throw new Error(
          `Dữ liệu wallet_transactions P7 sai: type=${tx7.type}, amount=${tx7.amount}, balance_after=${tx7.balance_after}`
        );
      }

      recordResult(
        'P7 (Maintenance)',
        'PASS',
        `Hoàn thành bảo dưỡng: trừ ví đúng tổng repair_quote + transport_fee = ${formatVND(expectedTotal)}, số dư còn ${formatVND(balAfterP7)}, ghi payments và transactions chuẩn xác`
      );
    } catch (errP7) {
      recordResult('P7 (Maintenance)', 'FAIL', errP7.message);
    }
  } catch (err) {
    console.error('\n💥 Lỗi nghiêm trọng trong quá trình kiểm thử:', err.message);
  } finally {
    // =========================================================================
    // DỌN DẸP DỮ LIỆU & KHÔI PHỤC TRẠNG THÁI (Always Runs)
    // =========================================================================
    console.log('\n' + '='.repeat(75));
    console.log('🧹 TIẾN HÀNH DỌN DẸP DỮ LIỆU TEST & KHÔI PHỤC VÍ');
    console.log('='.repeat(75));

    // 1. Khôi phục số dư ví ban đầu cho khách hàng test
    if (customerUser?.id && initialBalance !== null) {
      try {
        const curBal = await getWalletBalance(admin, customerUser.id);
        if (curBal !== initialBalance) {
          const diff = initialBalance - curBal;
          await setWalletBalance(admin, customerUser.id, initialBalance);

          // Ghi 1 bản ghi adjustment vào wallet_transactions để số dư lịch sử trùng khớp
          if (diff !== 0) {
            await admin.from('wallet_transactions').insert({
              user_id: customerUser.id,
              type: 'adjustment',
              amount: diff,
              balance_after: initialBalance,
              note: '[E2E TEST] Khôi phục số dư ví ban đầu sau kiểm tra E2E',
            });
          }
          console.log(
            `✓ Đã khôi phục số dư ví về ban đầu: ${formatVND(initialBalance)} (điều chỉnh ${diff > 0 ? '+' : ''}${formatVND(diff)}).`
          );
        } else {
          console.log(`✓ Số dư ví hiện tại đã trùng khớp với ban đầu: ${formatVND(initialBalance)}.`);
        }
      } catch (errRestore) {
        console.warn(`⚠️ Cảnh báo: Không thể tự động khôi phục số dư ví: ${errRestore.message}`);
      }
    }

    // 2. Chuyển các chuyến test chưa hoàn thành sang cancelled
    const uncancelledBookings = [];
    for (const bId of createdBookingIds) {
      try {
        const { data: b } = await admin.from('bookings').select('status').eq('id', bId).single();
        if (b && !['completed', 'cancelled'].includes(b.status)) {
          const { error: cancelErr } = await admin.from('bookings').update({ status: 'cancelled' }).eq('id', bId);
          if (cancelErr) {
            uncancelledBookings.push({ id: bId, status: b.status, error: cancelErr.message });
          } else {
            console.log(`✓ Đã hủy chuyến test chưa hoàn thành: ${bId} (trạng thái trước đó: ${b.status}).`);
          }
        }
      } catch (e) {
        uncancelledBookings.push({ id: bId, error: e.message });
      }
    }

    if (uncancelledBookings.length > 0) {
      console.warn('\n⚠️ CÁC CHUYẾN TEST CẦN XỬ LÝ TAY:');
      console.table(uncancelledBookings);
    }

    // 3. Chuyển các lịch bảo dưỡng test chưa hoàn thành sang cancelled
    const uncancelledMaint = [];
    for (const mId of createdMaintenanceIds) {
      try {
        const { data: m } = await admin.from('maintenance_appointments').select('status').eq('id', mId).single();
        if (m && !['completed', 'cancelled'].includes(m.status)) {
          const { error: cancelErr } = await admin
            .from('maintenance_appointments')
            .update({ status: 'cancelled' })
            .eq('id', mId);
          if (cancelErr) {
            uncancelledMaint.push({ id: mId, status: m.status, error: cancelErr.message });
          } else {
            console.log(`✓ Đã hủy lịch bảo dưỡng test chưa hoàn thành: ${mId} (trạng thái: ${m.status}).`);
          }
        }
      } catch (e) {
        uncancelledMaint.push({ id: mId, error: e.message });
      }
    }

    if (uncancelledMaint.length > 0) {
      console.warn('\n⚠️ CÁC LỊCH BẢO DƯỠNG TEST CẦN XỬ LÝ TAY:');
      console.table(uncancelledMaint);
    }

    // 4. In bảng tổng kết kết quả
    console.log('\n' + '='.repeat(75));
    console.log('📊 BẢNG TỔNG KẾT KẾT QUẢ KIỂM TRA THANH TOÁN (E2E)');
    console.log('='.repeat(75));
    console.table(
      results.map((r) => ({
        'Kịch bản': r.scenario,
        'Kết quả': r.status,
        'Chi tiết': r.detail,
      }))
    );
    console.log('='.repeat(75) + '\n');

    const totalFailed = results.filter((r) => r.status === 'FAIL').length;
    if (totalFailed > 0) {
      process.exitCode = 1;
    }
  }
}

main().catch((err) => {
  console.error('\n💥 Lỗi thực thi không mong muốn:', err);
  process.exit(1);
});

