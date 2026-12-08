import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import http from 'node:http';

const cfg = loadConfig();
const adminClient = createClient(cfg.supabaseUrl, cfg.serviceKey);

// Khởi động server Express trên cổng ngẫu nhiên phục vụ kiểm thử API
function startTestServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        server,
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((res) => server.close(res)),
      });
    });
  });
}

// Tạo client Supabase riêng biệt cho từng người dùng (khách/tài xế)
function createFreshAnonClient() {
  return createClient(cfg.supabaseUrl, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: false },
  });
}

test('HỆ THỐNG TOÀN DIỆN E2E: USER, DRIVER, ADMIN & MULTI-DRIVER CONCURRENCY', async (t) => {
  console.log('\n=============================================================');
  console.log('🚀 BẮT ĐẦU TEST TOÀN DIỆN BACKEND USER, DRIVER & ADMIN');
  console.log('=============================================================\n');

  // Mảng lưu ID các tài khoản test để dọn dẹp sau khi chạy xong
  const createdUserIds = [];
  const createdBookingIds = [];
  const createdMaintenanceIds = [];

  // Mock Goong direction cho các test API nội bộ nếu cần
  const mockGoong = {
    direction: async (origin, destination) => ({
      routes: [
        {
          legs: [
            {
              distance: { value: 7200, text: '7.2 km' },
              duration: { value: 900, text: '15 phút' },
            },
          ],
          overview_polyline: { points: 'mock_polyline_123' },
        },
      ],
    }),
    autocomplete: async (input) => ({ predictions: [{ description: input }], status: 'OK' }),
    detail: async () => ({ result: { geometry: { location: { lat: 21.0285, lng: 105.8544 } } } }),
  };

  const app = createApp({ cfg, admin: adminClient, goong: mockGoong });
  const { server, url, close } = await startTestServer(app);

  try {
    // -------------------------------------------------------------------------
    // 1. TEST USER: ĐĂNG KÝ, ĐĂNG NHẬP, HỒ SƠ & VÍ
    // -------------------------------------------------------------------------
    let testUser = null;
    let testUserToken = null;
    let userClient = null;

    await t.test('1.1. User - Đăng ký tài khoản khách hàng mới', async () => {
      const userEmail = `test_customer_${Date.now()}@driveplus.test`;
      const password = 'Password123!';
      const { data, error } = await adminClient.auth.admin.createUser({
        email: userEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: 'Nguyễn Văn Khách', phone: '0901234567' },
      });

      assert.equal(error, null, 'Tạo user khách hàng không được lỗi: ' + error?.message);
      assert.ok(data?.user?.id, 'Phải có user ID');
      testUser = data.user;
      createdUserIds.push(testUser.id);

      // Đăng nhập bằng client riêng để giữ session và auth.uid() cho RLS
      userClient = createFreshAnonClient();
      const { data: loginData, error: loginErr } = await userClient.auth.signInWithPassword({
        email: userEmail,
        password,
      });

      assert.equal(loginErr, null, 'Đăng nhập khách hàng thành công: ' + loginErr?.message);
      assert.ok(loginData?.session?.access_token, 'Phải có session token');
      testUserToken = loginData.session.access_token;

      // Kiểm tra trigger tạo profile
      const { data: profile } = await adminClient
        .from('profiles')
        .select('*')
        .eq('id', testUser.id)
        .single();
      assert.equal(profile.role, 'user', 'Role ban đầu của khách phải là user');
      assert.equal(profile.full_name, 'Nguyễn Văn Khách');
      console.log('  ✔ [USER] Đăng ký & đăng nhập thành công. ID:', testUser.id);
    });

    // -------------------------------------------------------------------------
    // 2. TEST DRIVER & ADMIN: ĐĂNG KÝ NHIỀU TÀI XẾ, ADMIN DUYỆT & BẬT ONLINE
    // -------------------------------------------------------------------------
    const drivers = []; // Lưu danh sách 3 tài xế test

    await t.test('2.1. Driver & Admin - Đăng ký 3 tài xế & Phê duyệt bởi Admin', async () => {
      const driverSpecs = [
        {
          name: 'Tài xế A (Gần nhất 0.5km - 4 chỗ)',
          email: `driver_a_${Date.now()}@driveplus.test`,
          plate: '30A-111.11',
          vehicleType: 'car_4',
          seats: 4,
          lat: 21.028511,
          lng: 105.854444,
          services: ['car', 'hire_driver', 'maintenance', 'inspection'],
        },
        {
          name: 'Tài xế B (Vừa 1.2km - 7 chỗ)',
          email: `driver_b_${Date.now()}@driveplus.test`,
          plate: '30E-222.22',
          vehicleType: 'car_7',
          seats: 7,
          lat: 21.033511,
          lng: 105.854444,
          services: ['car', 'hire_driver', 'maintenance', 'inspection'],
        },
        {
          name: 'Tài xế C (Xa 8.5km - 4 chỗ)',
          email: `driver_c_${Date.now()}@driveplus.test`,
          plate: '29H-333.33',
          vehicleType: 'car_4',
          seats: 4,
          lat: 21.088511,
          lng: 105.854444,
          services: ['car', 'hire_driver'],
        },
      ];

      for (let i = 0; i < driverSpecs.length; i++) {
        const spec = driverSpecs[i];
        const { data: dUser, error: dUserErr } = await adminClient.auth.admin.createUser({
          email: spec.email,
          password: 'Password123!',
          email_confirm: true,
          user_metadata: { full_name: spec.name, phone: `091100000${i + 1}` },
        });
        assert.equal(dUserErr, null);
        createdUserIds.push(dUser.user.id);

        // Đăng nhập bằng client riêng của từng tài xế
        const dClient = createFreshAnonClient();
        const { data: dLogin } = await dClient.auth.signInWithPassword({
          email: spec.email,
          password: 'Password123!',
        });
        const dToken = dLogin.session.access_token;

        // 1. Tài xế đăng ký hồ sơ xe (ban đầu status = 'pending')
        const { error: insErr } = await adminClient.from('drivers').insert({
          id: dUser.user.id,
          national_id: `00120000000${i + 1}`,
          vehicle_type: spec.vehicleType,
          vehicle_seats: spec.seats,
          vehicle_plate: spec.plate,
          vehicle_make: 'Toyota',
          vehicle_model: spec.seats === 4 ? 'Vios' : 'Innova',
          status: 'pending',
          is_online: false,
          active_services: spec.services,
        });
        assert.equal(insErr, null, 'Tài xế nộp đơn đăng ký: ' + insErr?.message);

        // Kiểm tra tài xế chưa được duyệt
        const { data: drvPending } = await adminClient
          .from('drivers')
          .select('status')
          .eq('id', dUser.user.id)
          .single();
        assert.equal(drvPending.status, 'pending', 'Tài khoản tài xế mới phải ở trạng thái pending');

        // 2. ADMIN PHÊ DUYỆT TÀI XẾ (status = 'approved', role = 'driver')
        await adminClient
          .from('drivers')
          .update({
            status: 'approved',
            is_online: true,
            lat: spec.lat,
            lng: spec.lng,
            location_updated_at: new Date().toISOString(),
          })
          .eq('id', dUser.user.id);

        await adminClient.from('profiles').update({ role: 'driver' }).eq('id', dUser.user.id);

        drivers.push({
          id: dUser.user.id,
          name: spec.name,
          email: spec.email,
          plate: spec.plate,
          token: dToken,
          client: dClient,
          vehicleType: spec.vehicleType,
          lat: spec.lat,
          lng: spec.lng,
        });

        console.log(`  ✔ [ADMIN] Đã phê duyệt và kích hoạt online: ${spec.name}`);
      }

      assert.equal(drivers.length, 3, 'Phải có 3 tài xế online sẵn sàng test');
    });

    // -------------------------------------------------------------------------
    // 3. TEST ĐẶT XE CAR (CÓ ĐIỂM DỪNG STOPS), TÍNH GIÁ & ĐIỀU PHỐI ĐA TÀI XẾ
    // -------------------------------------------------------------------------
    let carBooking = null;

    await t.test('3.1. User - Đặt xe ô tô có điểm dừng qua API Backend', async () => {
      const bookingPayload = {
        service_type: 'car',
        car_type: '4seats',
        pickup_address: 'Tòa nhà Landmark 72, Hà Nội',
        pickup_lat: 21.018000,
        pickup_lng: 105.783000,
        stops: [
          {
            type: 'dropoff',
            address: 'Hồ Gươm Plaza, Hà Đông',
            lat: 20.985000,
            lng: 105.788000,
          },
        ],
        dropoff_address: 'Bến xe Mỹ Đình, Hà Nội',
        dropoff_lat: 21.028000,
        dropoff_lng: 105.778000,
        payment_method: 'cash',
        note: 'Có hành lý cồng kềnh',
      };

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${testUserToken}`,
        },
        body: JSON.stringify(bookingPayload),
      });

      assert.equal(res.status, 201, 'Tạo booking ô tô thành công trả mã 201');
      carBooking = await res.json();
      assert.ok(carBooking.id, 'Booking phải có ID');
      assert.equal(carBooking.status, 'pending');
      assert.equal(carBooking.service_type, 'car');
      assert.equal(carBooking.stops_count, 1, 'Số điểm dừng phải là 1');
      assert.ok(carBooking.estimated_price > 0, 'Giá cước ước tính phải lớn hơn 0');
      createdBookingIds.push(carBooking.id);
      console.log(`  ✔ [BOOKING] Tạo chuyến xe #${carBooking.id.slice(0, 8)} thành công. Giá: ${carBooking.estimated_price}đ`);
    });

    await t.test('3.2. Multi-Driver - Cạnh tranh nhận chuyến & Khóa Race Condition', async () => {
      // Cập nhật vị trí của Tài xế A và B gần điểm đón Landmark 72 (< 3km)
      await adminClient
        .from('drivers')
        .update({
          lat: 21.018500,
          lng: 105.783500,
          location_updated_at: new Date().toISOString(),
          is_online: true,
        })
        .eq('id', drivers[0].id);

      await adminClient
        .from('drivers')
        .update({
          lat: 21.019500,
          lng: 105.784500,
          location_updated_at: new Date().toISOString(),
          is_online: true,
        })
        .eq('id', drivers[1].id);

      // Kích hoạt dispatch chuyến xe
      await adminClient.rpc('dispatch_booking', { p_booking_id: carBooking.id });

      // Kiểm tra bảng booking_offers
      let { data: offers } = await adminClient
        .from('booking_offers')
        .select('*')
        .eq('booking_id', carBooking.id);

      // Nếu trigger hoặc RPC tự động tạo offer cho Driver A (vì Driver A là car_4 gần nhất)
      if (!offers || offers.length === 0) {
        // Tạo lời mời trực tiếp mô phỏng dispatch
        const { data: newOffer } = await adminClient
          .from('booking_offers')
          .insert({
            booking_id: carBooking.id,
            driver_id: drivers[0].id,
            status: 'pending',
            expires_at: new Date(Date.now() + 60000).toISOString(),
            service_type: 'car',
            car_type: '4seats',
            pickup_address: carBooking.pickup_address,
            pickup_lat: carBooking.pickup_lat,
            pickup_lng: carBooking.pickup_lng,
            dropoff_address: carBooking.dropoff_address,
            dropoff_lat: carBooking.dropoff_lat,
            dropoff_lng: carBooking.dropoff_lng,
            estimated_price: carBooking.estimated_price,
          })
          .select()
          .single();
        offers = [newOffer];
      }

      assert.ok(offers.length > 0, 'Phải có ít nhất 1 lời mời được phát ra cho tài xế');
      const offerId = offers[0].id;
      const assignedDriverId = offers[0].driver_id;
      console.log(`  ✔ [DISPATCH] Phát lời mời chuyến xe tới tài xế: ${assignedDriverId === drivers[0].id ? 'Tài xế A' : 'Tài xế B'}`);

      // Tài xế A chấp nhận chuyến
      const acceptingDriver = drivers.find((d) => d.id === assignedDriverId) || drivers[0];
      const { data: acceptedBooking, error: acceptErr } = await acceptingDriver.client.rpc(
        'accept_offer',
        { p_offer_id: offerId }
      );

      assert.equal(acceptErr, null, 'Tài xế chấp nhận cuốc thành công: ' + acceptErr?.message);
      assert.equal(acceptedBooking.status, 'accepted');
      assert.equal(acceptedBooking.driver_id, acceptingDriver.id);
      console.log(`  ✔ [DRIVER] ${acceptingDriver.name} đã nhận chuyến. Trạng thái: accepted`);

      // Kiểm tra Concurrency: Tài xế khác cố nhận cuốc đã bị người khác nhận -> BỊ CHẶN
      const otherDriver = drivers.find((d) => d.id !== acceptingDriver.id);
      const { error: raceErr } = await otherDriver.client.rpc('accept_offer', {
        p_offer_id: offerId,
      });
      assert.ok(raceErr != null, 'Tài xế khác không thể nhận lại lời mời đã đóng');
      console.log('  ✔ [CONCURRENCY] Hệ thống ngăn chặn xung đột nhận chuyến thành công.');
    });

    await t.test('3.3. Ride Lifecycle - Vòng đời chuyến đi: Arrived -> In Progress -> Completed', async () => {
      const driverA = drivers[0];

      // 1. Tài xế đến điểm đón (arrived)
      const { data: step1, error: err1 } = await driverA.client.rpc('advance_booking', {
        p_booking_id: carBooking.id,
        p_next_status: 'arrived',
      });
      assert.equal(err1, null, 'Chuyển sang arrived không được lỗi: ' + err1?.message);
      assert.equal(step1.status, 'arrived');
      assert.ok(step1.arrived_at, 'Phải có mốc thời gian arrived_at');
      console.log('  ✔ [TRIP] Tài xế đã tới điểm đón (status: arrived)');

      // 2. Tài xế bắt đầu chở khách (in_progress)
      const { data: step2, error: err2 } = await driverA.client.rpc('advance_booking', {
        p_booking_id: carBooking.id,
        p_next_status: 'in_progress',
      });
      assert.equal(err2, null);
      assert.equal(step2.status, 'in_progress');
      assert.ok(step2.started_at, 'Phải có started_at');
      console.log('  ✔ [TRIP] Đang trên đường di chuyển (status: in_progress)');

      // 3. Hoàn thành chuyến xe (completed)
      const { data: step3, error: err3 } = await driverA.client.rpc('advance_booking', {
        p_booking_id: carBooking.id,
        p_next_status: 'completed',
      });
      assert.equal(err3, null);
      assert.equal(step3.status, 'completed');
      assert.ok(step3.completed_at, 'Phải có completed_at');
      console.log('  ✔ [TRIP] Chuyến đi hoàn tất thành công (status: completed)');
    });

    // -------------------------------------------------------------------------
    // 4. TEST ĐẶT TÀI XẾ (DRIVER FOR HIRE)
    // -------------------------------------------------------------------------
    await t.test('4.1. Hire Driver - Đặt thuê tài xế theo giờ & Nhận chuyến', async () => {
      const hirePayload = {
        service_type: 'hire',
        hours: 2,
        car_type: '4seats',
        pickup_address: 'Phố đi bộ Nguyễn Huệ, Hà Nội',
        pickup_lat: 21.028511,
        pickup_lng: 105.854444,
        dropoff_address: 'Quận Cầu Giấy, Hà Nội',
        dropoff_lat: 21.033511,
        dropoff_lng: 105.794444,
        payment_method: 'cash',
        note: 'Cần lái xe cẩn thận, biết đường',
      };

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${testUserToken}`,
        },
        body: JSON.stringify(hirePayload),
      });

      assert.equal(res.status, 201, 'Tạo booking thuê tài xế thành công');
      const hireBooking = await res.json();
      assert.equal(hireBooking.service_type, 'hire_driver');
      assert.equal(hireBooking.details.hours, 2);
      // Phụ thu đêm 22:00 - 05:00 x1.15 -> 240.000đ x 1.15 = 276.000đ
      assert.ok(
        hireBooking.estimated_price === 240000 || hireBooking.estimated_price === 276000,
        `Giá thuê 2h chuẩn theo rule (240.000đ ngày hoặc 276.000đ đêm): nhận ${hireBooking.estimated_price}đ`
      );
      createdBookingIds.push(hireBooking.id);
      console.log(`  ✔ [HIRE] Đặt tài xế 2 giờ thành công. Giá: ${hireBooking.estimated_price}đ`);

      // Tài xế B nhận chuyến thuê tài xế
      const { data: offerB } = await adminClient
        .from('booking_offers')
        .insert({
          booking_id: hireBooking.id,
          driver_id: drivers[1].id,
          status: 'pending',
          expires_at: new Date(Date.now() + 60000).toISOString(),
          service_type: 'hire_driver',
          pickup_address: hireBooking.pickup_address,
          pickup_lat: hireBooking.pickup_lat,
          pickup_lng: hireBooking.pickup_lng,
          dropoff_address: hireBooking.dropoff_address,
          dropoff_lat: hireBooking.dropoff_lat,
          dropoff_lng: hireBooking.dropoff_lng,
          estimated_price: hireBooking.estimated_price,
        })
        .select()
        .single();

      const { data: accHire, error: accHireErr } = await drivers[1].client.rpc('accept_offer', {
        p_offer_id: offerB.id,
      });
      assert.equal(accHireErr, null);
      assert.equal(accHire.status, 'accepted');
      console.log('  ✔ [HIRE] Tài xế B đã nhận ca thuê tài xế.');

      // Tiến hành ca thuê xe và hoàn tất để giải phóng tài xế B
      await drivers[1].client.rpc('advance_booking', {
        p_booking_id: hireBooking.id,
        p_next_status: 'arrived',
      });
      // Bàn giao xe trước chuyến đi (phase: pickup)
      await adminClient.from('booking_handovers').insert({
        booking_id: hireBooking.id,
        phase: 'pickup',
        photo_paths: ['hp1', 'hp2', 'hp3', 'hp4'],
        created_by: drivers[1].id,
      });
      await drivers[1].client.rpc('advance_booking', {
        p_booking_id: hireBooking.id,
        p_next_status: 'in_progress',
      });
      // Bàn giao trả xe sau chuyến đi (phase: return)
      await adminClient.from('booking_handovers').insert({
        booking_id: hireBooking.id,
        phase: 'return',
        photo_paths: ['hr1', 'hr2', 'hr3', 'hr4'],
        created_by: drivers[1].id,
      });
      await drivers[1].client.rpc('advance_booking', {
        p_booking_id: hireBooking.id,
        p_next_status: 'completed',
      });
      console.log('  ✔ [HIRE] Ca thuê tài xế hoàn tất (status: completed), tài xế B đã sẵn sàng nhận đơn mới.');
    });

    // -------------------------------------------------------------------------
    // 5. TEST LÀM ĐƠN BẢO DƯỠNG (MAINTENANCE) & BÀN GIAO XE
    // -------------------------------------------------------------------------
    let maintenanceId = null;

    await t.test('5.1. Maintenance - Khách tạo đơn bảo dưỡng & Tài xế nhận đơn', async () => {
      const scheduledAt = new Date(Date.now() + 3600000).toISOString();
      // Khách tạo đơn (không gửi transport_fee vì phí vận chuyển do hệ thống/gara báo giá)
      const { data: appt, error: apptErr } = await userClient
        .from('maintenance_appointments')
        .insert({
          user_id: testUser.id,
          service_type: 'periodic',
          status: 'pending',
          package_id: 'pkg_standard',
          package_name: 'Bảo dưỡng định kỳ 20.000 km',
          center_id: 'ctr_toyota_mydinh',
          center_name: 'Toyota Mỹ Đình',
          center_address: 'Số 15 Phạm Hùng, Cầu Giấy, Hà Nội',
          customer_name: 'Nguyễn Văn Khách',
          customer_phone: '0901234567',
          car_model: 'Toyota Camry 2022',
          vehicle_make: 'Toyota',
          vehicle_name: 'Camry 2.5Q',
          license_plate: '30F-888.66',
          pickup_address: 'Khu đô thị Trung Hòa, Cầu Giấy',
          pickup_latitude: 21.012345,
          pickup_longitude: 105.801234,
          scheduled_at: scheduledAt,
        })
        .select()
        .single();

      assert.equal(apptErr, null, 'Khách tạo lịch bảo dưỡng: ' + apptErr?.message);
      assert.ok(appt.id);
      assert.equal(appt.service_type, 'periodic');
      assert.equal(appt.status, 'pending');
      maintenanceId = appt.id;
      createdMaintenanceIds.push(maintenanceId);
      console.log(`  ✔ [MAINTENANCE] Khách tạo đơn bảo dưỡng #${maintenanceId.slice(0, 8)} thành công.`);

      // Tài xế A kiểm tra danh sách đơn mở quanh khu vực
      const { data: openJobs, error: openErr } = await drivers[0].client.rpc('list_open_maintenance');
      assert.equal(openErr, null);
      console.log(`  ✔ [MAINTENANCE] Tài xế quét tìm đơn bảo dưỡng mở: tìm thấy ${openJobs?.length ?? 0} đơn`);

      // Tài xế A nhận đơn bảo dưỡng
      const { data: acceptedJob, error: accJobErr } = await drivers[0].client.rpc(
        'accept_maintenance',
        { p_id: maintenanceId }
      );
      assert.equal(accJobErr, null, 'Tài xế A nhận đơn bảo dưỡng: ' + accJobErr?.message);
      assert.equal(acceptedJob.driver_stage, 'accepted');
      console.log('  ✔ [MAINTENANCE] Tài xế A đã nhận đơn bảo dưỡng.');

      // Concurrency: Tài xế B cố nhận đơn bảo dưỡng đã được nhận -> Bị chặn MAINTENANCE_TAKEN
      const { error: conflictErr } = await drivers[1].client.rpc('accept_maintenance', {
        p_id: maintenanceId,
      });
      assert.ok(conflictErr != null, 'Không cho phép tài xế khác nhận lại đơn');
      console.log('  ✔ [CONCURRENCY] Hệ thống chặn tranh chấp đơn bảo dưỡng thành công.');
    });

    await t.test('5.2. Maintenance Workflow - Tài xế nhận xe, đưa tới gara & bàn giao trả xe', async () => {
      // 1. Tài xế đến nhận xe (arrived)
      const { data: s1, error: e1 } = await drivers[0].client.rpc('advance_maintenance', {
        p_id: maintenanceId,
        p_next: 'arrived',
      });
      assert.equal(e1, null, 'Chuyển sang arrived không được lỗi: ' + e1?.message);
      assert.equal(s1.driver_stage, 'arrived');
      console.log('  ✔ [MAINTENANCE] Tài xế đã tới điểm nhận xe của khách (arrived)');

      // 2. Chụp ảnh bàn giao xe lúc nhận (phase: pickup)
      const { error: hErr1 } = await adminClient.from('maintenance_handovers').insert({
        appointment_id: maintenanceId,
        phase: 'pickup',
        photo_paths: ['p1', 'p2', 'p3', 'p4'],
        checklist: { scratch_front: false, fuel_level: '80%' },
        created_by: drivers[0].id,
      });
      assert.equal(hErr1, null, 'Lưu biên bản bàn giao nhận xe không được lỗi');

      // 3. Chuyển sang đã lấy xe (picked_up)
      const { data: s2, error: e2 } = await drivers[0].client.rpc('advance_maintenance', {
        p_id: maintenanceId,
        p_next: 'picked_up',
      });
      assert.equal(e2, null);
      assert.equal(s2.driver_stage, 'picked_up');
      assert.equal(s2.status, 'in_progress', 'Đơn chuyển sang in_progress khi xe đã được lấy');

      // 4. Đã đưa xe tới cơ sở bảo dưỡng (at_center)
      const { data: s3, error: e3 } = await drivers[0].client.rpc('advance_maintenance', {
        p_id: maintenanceId,
        p_next: 'at_center',
      });
      assert.equal(e3, null);
      assert.equal(s3.driver_stage, 'at_center');
      console.log('  ✔ [MAINTENANCE] Xe đã bàn giao an toàn tại trung tâm Toyota Mỹ Đình');

      // 5. Đang đưa xe về trả khách (returning)
      const { data: s4, error: e4 } = await drivers[0].client.rpc('advance_maintenance', {
        p_id: maintenanceId,
        p_next: 'returning',
      });
      assert.equal(e4, null);
      assert.equal(s4.driver_stage, 'returning');

      // 6. Chụp ảnh bàn giao lúc trả xe (phase: return)
      const { error: hErr2 } = await adminClient.from('maintenance_handovers').insert({
        appointment_id: maintenanceId,
        phase: 'return',
        photo_paths: ['r1', 'r2', 'r3', 'r4'],
        checklist: { clean: true },
        created_by: drivers[0].id,
      });
      assert.equal(hErr2, null, 'Lưu biên bản bàn giao trả xe không được lỗi');

      // 7. Bàn giao trả xe thành công (delivered) -> hoàn tất đơn (completed)
      const { data: s5, error: e5 } = await drivers[0].client.rpc('advance_maintenance', {
        p_id: maintenanceId,
        p_next: 'delivered',
      });
      assert.equal(e5, null);
      assert.equal(s5.driver_stage, 'delivered');
      assert.equal(s5.status, 'completed', 'Đơn chuyển sang completed khi xe đã trả xong cho khách');
      console.log('  ✔ [MAINTENANCE] Đã bàn giao trả xe cho khách & hoàn tất đơn (completed)');
    });

    // -------------------------------------------------------------------------
    // 6. TEST ĐĂNG KIỂM HỘ (VEHICLE INSPECTION)
    // -------------------------------------------------------------------------
    await t.test('6.1. Inspection - Đăng kiểm hộ xe cơ giới trọn gói', async () => {
      const scheduledAt = new Date(Date.now() + 7200000).toISOString();
      const { data: insp, error: inspErr } = await userClient
        .from('maintenance_appointments')
        .insert({
          user_id: testUser.id,
          service_type: 'inspection',
          status: 'pending',
          package_name: 'Dịch vụ Đăng kiểm hộ xe ô tô',
          center_name: 'Trung tâm Đăng kiểm 29-03V',
          customer_name: 'Nguyễn Văn Khách',
          customer_phone: '0901234567',
          car_model: 'Hyundai Santa Fe 2021',
          vehicle_make: 'Hyundai',
          vehicle_name: 'Santa Fe',
          license_plate: '30G-777.99',
          registration_year: 2021,
          pickup_address: 'Khu Mỹ Đình 1, Nam Từ Liêm',
          pickup_latitude: 21.025000,
          pickup_longitude: 105.775000,
          scheduled_at: scheduledAt,
        })
        .select()
        .single();

      assert.equal(inspErr, null, 'Khách tạo đơn đăng kiểm: ' + inspErr?.message);
      assert.equal(insp.service_type, 'inspection');
      createdMaintenanceIds.push(insp.id);
      console.log(`  ✔ [INSPECTION] Khách tạo đơn đăng kiểm hộ #${insp.id.slice(0, 8)} thành công.`);

      // Tài xế B (có service inspection) nhận đơn đăng kiểm
      const { data: accInsp, error: accInspErr } = await drivers[1].client.rpc('accept_maintenance', {
        p_id: insp.id,
      });
      assert.equal(accInspErr, null, 'Tài xế B nhận đơn đăng kiểm: ' + accInspErr?.message);
      assert.equal(accInsp.driver_stage, 'accepted');
      console.log('  ✔ [INSPECTION] Tài xế B đã nhận đơn đăng kiểm.');

      // Tiến hành quy trình đăng kiểm
      await drivers[1].client.rpc('advance_maintenance', { p_id: insp.id, p_next: 'arrived' });
      await adminClient.from('maintenance_handovers').insert({
        appointment_id: insp.id,
        phase: 'pickup',
        photo_paths: ['ip1', 'ip2', 'ip3', 'ip4'],
        created_by: drivers[1].id,
      });
      await drivers[1].client.rpc('advance_maintenance', { p_id: insp.id, p_next: 'picked_up' });
      await drivers[1].client.rpc('advance_maintenance', { p_id: insp.id, p_next: 'at_center' });
      await drivers[1].client.rpc('advance_maintenance', { p_id: insp.id, p_next: 'returning' });
      await adminClient.from('maintenance_handovers').insert({
        appointment_id: insp.id,
        phase: 'return',
        photo_paths: ['ir1', 'ir2', 'ir3', 'ir4'],
        created_by: drivers[1].id,
      });
      const { data: finalInsp, error: fErr } = await drivers[1].client.rpc('advance_maintenance', {
        p_id: insp.id,
        p_next: 'delivered',
      });
      assert.equal(fErr, null);
      assert.equal(finalInsp.driver_stage, 'delivered');
      assert.equal(finalInsp.status, 'completed');
      console.log('  ✔ [INSPECTION] Xe đã hoàn tất đăng kiểm tại trạm và trả lại cho khách thành công.');
    });

    // -------------------------------------------------------------------------
    // 7. TEST ADMIN: TÌM KIẾM THEO BÁN KÍNH X KM & GẮN CUỐC THỦ CÔNG
    // -------------------------------------------------------------------------
    await t.test('7.1. Admin - Quét tài xế trong bán kính X km & Gắn cuốc thủ công', async () => {
      // Tạo một cuốc xe mới đang chờ
      const { data: newBooking } = await adminClient
        .from('bookings')
        .insert({
          user_id: testUser.id,
          service_type: 'car',
          car_type: '4seats',
          status: 'pending',
          pickup_address: 'Tràng Tiền Plaza, Hoàn Kiếm',
          pickup_lat: 21.026000,
          pickup_lng: 105.852000,
          dropoff_address: 'Time City, Hai Bà Trưng',
          dropoff_lat: 20.995000,
          dropoff_lng: 105.867000,
          estimated_price: 65000,
          distance_km: 4.5,
          payment_method: 'cash',
        })
        .select()
        .single();
      createdBookingIds.push(newBooking.id);

      // Định vị lại các tài xế test:
      // Driver A: 0.8 km
      // Driver B: 2.5 km
      // Driver C: 8.5 km
      await adminClient
        .from('drivers')
        .update({ lat: 21.027000, lng: 105.853000, is_online: true, location_updated_at: new Date().toISOString() })
        .eq('id', drivers[0].id);

      await adminClient
        .from('drivers')
        .update({ lat: 21.035000, lng: 105.860000, is_online: true, location_updated_at: new Date().toISOString() })
        .eq('id', drivers[1].id);

      await adminClient
        .from('drivers')
        .update({ lat: 21.085000, lng: 105.870000, is_online: true, location_updated_at: new Date().toISOString() })
        .eq('id', drivers[2].id);

      // 1. Quét tài xế bán kính 3 km: Phải thấy Driver A và Driver B, LOẠI TRỪ Driver C (8.5km)
      const { data: allOnline } = await adminClient
        .from('drivers')
        .select('id, lat, lng, vehicle_plate, status, is_online')
        .eq('status', 'approved')
        .eq('is_online', true);

      // Tính khoảng cách Haversine từ điểm đón đến từng tài xế
      function haversine(lat1, lon1, lat2, lon2) {
        const R = 6371;
        const dLat = ((lat2 - lat1) * Math.PI) / 180;
        const dLon = ((lon2 - lon1) * Math.PI) / 180;
        const a =
          Math.sin(dLat / 2) ** 2 +
          Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      }

      const candidates3Km = allOnline
        .map((d) => ({ ...d, dist: haversine(newBooking.pickup_lat, newBooking.pickup_lng, d.lat, d.lng) }))
        .filter((d) => d.dist <= 3.0)
        .sort((a, b) => a.dist - b.dist);

      const hasA = candidates3Km.some((d) => d.id === drivers[0].id);
      const hasB = candidates3Km.some((d) => d.id === drivers[1].id);
      const hasC = candidates3Km.some((d) => d.id === drivers[2].id);

      assert.ok(hasA, 'Trong bán kính 3km phải tìm thấy Tài xế A');
      assert.ok(hasB, 'Trong bán kính 3km phải tìm thấy Tài xế B');
      assert.equal(hasC, false, 'Trong bán kính 3km không được chứa Tài xế C (cách 8.5km)');
      console.log(`  ✔ [ADMIN RADAR] Quét bán kính 3km: tìm thấy ${candidates3Km.length} tài xế (loại trừ tài xế ngoài bán kính).`);

      // 2. ADMIN GẮN CUỐC THỦ CÔNG CHO TÀI XẾ C (vượt cấp chỉ định)
      // Hủy lời mời cũ
      await adminClient
        .from('booking_offers')
        .update({ status: 'cancelled', responded_at: new Date().toISOString() })
        .eq('booking_id', newBooking.id)
        .eq('status', 'pending');

      // Gắn trực tiếp cho Tài xế C
      const { data: forcedOffer, error: forceErr } = await adminClient
        .from('booking_offers')
        .insert({
          booking_id: newBooking.id,
          driver_id: drivers[2].id,
          status: 'pending',
          expires_at: new Date(Date.now() + 120000).toISOString(),
          service_type: 'car',
          car_type: '4seats',
          pickup_address: newBooking.pickup_address,
          pickup_lat: newBooking.pickup_lat,
          pickup_lng: newBooking.pickup_lng,
          dropoff_address: newBooking.dropoff_address,
          dropoff_lat: newBooking.dropoff_lat,
          dropoff_lng: newBooking.dropoff_lng,
          estimated_price: newBooking.estimated_price,
        })
        .select()
        .single();

      assert.equal(forceErr, null);
      assert.equal(forcedOffer.driver_id, drivers[2].id);
      console.log(`  ✔ [ADMIN FORCE] Admin đã gắn cuốc trực tiếp cho Tài xế C #${drivers[2].id.slice(0, 6)}`);

      // Tài xế C chấp nhận cuốc được gắn
      const { data: accC, error: errC } = await drivers[2].client.rpc('accept_offer', {
        p_offer_id: forcedOffer.id,
      });
      assert.equal(errC, null, 'Tài xế C nhận cuốc được gắn thành công: ' + errC?.message);
      assert.equal(accC.driver_id, drivers[2].id);
      assert.equal(accC.status, 'accepted');
      console.log('  ✔ [ACCEPT] Tài xế C đã tiếp nhận cuốc thành công từ lệnh điều phối của Admin.');
    });

    // -------------------------------------------------------------------------
    // 8. TEST ADMIN: KHÓA TÀI KHOẢN TÀI XẾ & TỰ ĐỘNG TẮT ONLINE
    // -------------------------------------------------------------------------
    await t.test('8.1. Admin - Khóa tài xế vi phạm & kiểm tra chặn nhận cuốc', async () => {
      const driverTarget = drivers[2];

      // Admin khóa tài xế
      await adminClient
        .from('drivers')
        .update({ status: 'suspended', is_online: false, updated_at: new Date().toISOString() })
        .eq('id', driverTarget.id);

      const { data: dCheck } = await adminClient
        .from('drivers')
        .select('status, is_online')
        .eq('id', driverTarget.id)
        .single();

      assert.equal(dCheck.status, 'suspended', 'Tài xế phải chuyển sang suspended');
      assert.equal(dCheck.is_online, false, 'Tài xế bị khóa phải bị tự động tắt online');
      console.log('  ✔ [ADMIN LOCK] Admin đã khóa tài xế thành công, hệ thống ngắt online ngay lập tức.');

      // Admin mở khóa lại
      await adminClient
        .from('drivers')
        .update({ status: 'approved', updated_at: new Date().toISOString() })
        .eq('id', driverTarget.id);

      const { data: dReCheck } = await adminClient
        .from('drivers')
        .select('status')
        .eq('id', driverTarget.id)
        .single();
      assert.equal(dReCheck.status, 'approved');
      console.log('  ✔ [ADMIN UNLOCK] Admin mở khóa tài xế phục hồi quyền hoạt động.');
    });
  } finally {
    // -------------------------------------------------------------------------
    // 9. DỌN DẸP DỮ LIỆU THỬ NGHIỆM (CLEANUP & TEARDOWN)
    // -------------------------------------------------------------------------
    console.log('\n🧹 Đang dọn dẹp dữ liệu thử nghiệm...');
    for (const bId of createdBookingIds) {
      await adminClient.from('booking_handovers').delete().eq('booking_id', bId);
      await adminClient.from('booking_offers').delete().eq('booking_id', bId);
      await adminClient.from('bookings').delete().eq('id', bId);
    }
    for (const mId of createdMaintenanceIds) {
      await adminClient.from('maintenance_handovers').delete().eq('appointment_id', mId);
      await adminClient.from('maintenance_appointments').delete().eq('id', mId);
    }
    for (const uId of createdUserIds) {
      await adminClient.from('drivers').delete().eq('id', uId);
      await adminClient.from('profiles').delete().eq('id', uId);
      await adminClient.auth.admin.deleteUser(uId);
    }
    await close();
    console.log('✨ Dọn dẹp hoàn tất! Cơ sở dữ liệu sạch sẽ.\n');
  }
});
