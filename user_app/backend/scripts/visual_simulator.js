import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Đọc file .env
function loadEnv() {
  const envPath = path.resolve(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const [key, ...vals] = trimmed.split('=');
      if (key && vals.length) {
        process.env[key.trim()] = vals.join('=').trim();
      }
    }
  }
}
loadEnv();

const PORT = 5050;
const htmlFilePath = path.join(__dirname, 'visual_simulator.html');

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const goongApiKey = process.env.GOONG_API_KEY || '5fYy30dq2xbo3W08n4VIsCmFtSxGKTmxzTDI8A57';

let admin = null;
if (supabaseUrl && serviceKey) {
  admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const CENTER_LAT = 21.0285;
const CENTER_LNG = 105.8542; // Hoàn Kiếm, Hà Nội

// Giải mã chuỗi Polyline chuẩn của Goong / Google Maps
function decodePolyline(str) {
  let index = 0, lat = 0, lng = 0, coordinates = [], factor = 1e5;
  while (index < str.length) {
    let b, shift = 0, result = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);
    shift = 0; result = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += (result & 1) ? ~(result >> 1) : (result >> 1);
    coordinates.push([lng / factor, lat / factor]); // [lng, lat] cho MapLibre
  }
  return coordinates;
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = urlObj.pathname;

  // 1. API: Tuyến đường thật từ Goong Direction API
  if (pathname === '/api/goong-route') {
    const origin = urlObj.searchParams.get('origin') || `${CENTER_LAT},${CENTER_LNG}`;
    const destination = urlObj.searchParams.get('destination') || '21.0375,105.7825'; // ĐH Quốc Gia Cầu Giấy
    try {
      const gUrl = `https://rsapi.goong.io/Direction?origin=${origin}&destination=${destination}&vehicle=car&api_key=${goongApiKey}`;
      const gRes = await fetch(gUrl);
      const gData = await gRes.json();

      if (gData.routes?.[0]?.overview_polyline?.points) {
        const coords = decodePolyline(gData.routes[0].overview_polyline.points);
        const distanceText = gData.routes[0].legs?.[0]?.distance?.text || '8.5 km';
        const durationText = gData.routes[0].legs?.[0]?.duration?.text || '22 phút';
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ success: true, coordinates: coords, distanceText, durationText }));
      }

      // Tuyến đường dự phòng nếu Goong API bận
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({
        success: true,
        coordinates: [
          [105.8542, 21.0285],
          [105.8500, 21.0250],
          [105.8450, 21.0200],
          [105.8300, 21.0250],
          [105.8100, 21.0300],
          [105.7825, 21.0375],
        ],
        distanceText: '8.5 km',
        durationText: '22 phút',
      }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: e.message }));
    }
  }

  // 2. API: Kiểm tra trạng thái tài khoản thật taixe@driveplus.vn & các bot
  if (pathname === '/api/real-status') {
    if (!admin) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Chưa cấu hình Supabase credentials' }));
    }
    try {
      const { data: myProfile } = await admin
        .from('profiles')
        .select('id, email, full_name')
        .ilike('email', 'taixe@driveplus.vn')
        .maybeSingle();

      let myDriver = null;
      if (myProfile) {
        const { data: drv } = await admin
          .from('drivers')
          .select('*')
          .eq('id', myProfile.id)
          .maybeSingle();
        myDriver = drv ? { ...myProfile, ...drv } : myProfile;
      }

      const { data: bots } = await admin
        .from('profiles')
        .select('id, email, full_name, drivers(*)')
        .ilike('email', 'taixe%@driveplus.vn')
        .neq('email', 'taixe@driveplus.vn')
        .order('email');

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ success: true, myDriver, bots: bots || [] }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: e.message }));
    }
  }

  // 3. API: Bắn cuốc xe thật vào điện thoại của bạn
  if (pathname === '/api/trigger-real-booking' && req.method === 'POST') {
    if (!admin) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Chưa cấu hình Supabase credentials' }));
    }
    try {
      const { data: myProfile } = await admin
        .from('profiles')
        .select('id, email')
        .ilike('email', 'taixe@driveplus.vn')
        .maybeSingle();

      if (!myProfile) throw new Error('Chưa tìm thấy taixe@driveplus.vn');

      // Đặt vị trí tài xế online tại Hoàn Kiếm
      await admin.from('drivers').upsert({
        id: myProfile.id,
        status: 'approved',
        is_online: true,
        lat: CENTER_LAT,
        lng: CENTER_LNG,
        location_updated_at: new Date().toISOString(),
      });

      const { data: custProfile } = await admin
        .from('profiles')
        .select('id, email')
        .ilike('email', 'khach01@driveplus.vn')
        .maybeSingle();

      if (!custProfile) throw new Error('Chưa tìm thấy khach01@driveplus.vn');

      // Tạo cuốc xe thật đa điểm
      const { data: newBooking, error: bErr } = await admin
        .from('bookings')
        .insert({
          user_id: custProfile.id,
          service_type: 'car',
          car_type: '4seats',
          status: 'pending',
          pickup_address: 'Hồ Hoàn Kiếm, Hà Nội',
          pickup_lat: CENTER_LAT + 0.001,
          pickup_lng: CENTER_LNG + 0.001,
          dropoff_address: 'Đại học Quốc Gia, Cầu Giấy, Hà Nội',
          dropoff_lat: CENTER_LAT + 0.03,
          dropoff_lng: CENTER_LNG - 0.04,
          distance_km: 8.5,
          estimated_price: 135000,
          payment_method: 'cash',
          stops: [
            {
              address: '45 Phố Huế, Hai Bà Trưng',
              lat: CENTER_LAT - 0.008,
              lng: CENTER_LNG + 0.004,
              type: 'pickup',
              passenger_name: 'Bạn đón thêm (Khách A)',
              passenger_phone: '0988776655',
            },
          ],
        })
        .select('*')
        .single();

      if (bErr) throw new Error('Lỗi tạo booking: ' + bErr.message);

      // Kích hoạt điều phối dispatch_booking
      await admin.rpc('dispatch_booking', { p_booking_id: newBooking.id });

      const { data: offers } = await admin
        .from('booking_offers')
        .select('id, driver_id, status, score, expires_at')
        .eq('booking_id', newBooking.id)
        .order('created_at', { ascending: false });

      const offer = offers?.[0];
      const isMyPhone = offer ? offer.driver_id === myProfile.id : false;

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({
        success: true,
        booking: newBooking,
        offer: offer || null,
        isMyPhone,
      }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ error: e.message }));
    }
  }

  // 4. API: Kiểm tra trạng thái cuốc xe thật
  if (pathname === '/api/check-real-booking') {
    const bookingId = urlObj.searchParams.get('id');
    if (!bookingId || !admin) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Thiếu id hoặc admin' }));
    }
    try {
      const { data: bk } = await admin
        .from('bookings')
        .select('id, status, driver_id')
        .eq('id', bookingId)
        .maybeSingle();

      const { data: offers } = await admin
        .from('booking_offers')
        .select('id, driver_id, status, score')
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: false });

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ success: true, booking: bk, offers: offers || [] }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: e.message }));
    }
  }

  // 4b. API: Tác vụ điều khiển cuốc xe giả lập / trực tiếp (Nhận, Từ chối chuyển Top 2, Hủy)
  if (pathname === '/api/driver-action' && req.method === 'POST') {
    if (!admin) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Chưa cấu hình Supabase credentials' }));
    }

    let bodyStr = '';
    req.on('data', chunk => { bodyStr += chunk; });
    req.on('end', async () => {
      try {
        const body = JSON.parse(bodyStr || '{}');
        const { bookingId, action } = body;
        if (!bookingId || !action) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: 'Thiếu bookingId hoặc action' }));
        }

        const { data: myProfile } = await admin
          .from('profiles')
          .select('id, email')
          .ilike('email', 'taixe@driveplus.vn')
          .maybeSingle();

        if (action === 'accept') {
          // Cập nhật booking accepted bởi tài xế chính
          await admin.from('bookings').update({
            status: 'accepted',
            driver_id: myProfile.id,
            updated_at: new Date().toISOString(),
          }).eq('id', bookingId);

          await admin.from('booking_offers').update({
            status: 'accepted',
            responded_at: new Date().toISOString(),
          }).eq('booking_id', bookingId).eq('driver_id', myProfile.id);

          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ success: true, action: 'accepted', message: 'Tài xế chính đã nhận cuốc!' }));
        }

        if (action === 'bot-accept') {
          // Lấy offer hiện tại (của bot)
          const { data: latestOffers } = await admin
            .from('booking_offers')
            .select('id, driver_id, status')
            .eq('booking_id', bookingId)
            .order('created_at', { ascending: false });

          const botOffer = latestOffers?.[0];
          if (botOffer && botOffer.driver_id) {
            const { data: botProfile } = await admin
              .from('profiles')
              .select('id, email, full_name')
              .eq('id', botOffer.driver_id)
              .maybeSingle();

            await admin.from('bookings').update({
              status: 'accepted',
              driver_id: botOffer.driver_id,
              updated_at: new Date().toISOString(),
            }).eq('id', bookingId);

            await admin.from('booking_offers').update({
              status: 'accepted',
              responded_at: new Date().toISOString(),
            }).eq('id', botOffer.id);

            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({
              success: true,
              action: 'bot_accepted',
              botDriver: botProfile || { email: 'taixe01@driveplus.vn', full_name: 'Tài xế Bot #01' },
              message: `Tài xế Bot (${botProfile?.email || 'taixe01@driveplus.vn'}) đã nhận cuốc xe!`
            }));
          }
        }

        if (action === 'reject') {
          // Từ chối và chuyển Top 2
          await admin.from('booking_offers').update({
            status: 'rejected',
            responded_at: new Date().toISOString(),
          }).eq('booking_id', bookingId).eq('status', 'sent');

          // Kích hoạt dispatch lại để chuyển Top 2
          await admin.rpc('dispatch_booking', { p_booking_id: bookingId });

          const { data: newOffers } = await admin
            .from('booking_offers')
            .select('id, driver_id, status, score')
            .eq('booking_id', bookingId)
            .order('created_at', { ascending: false });

          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({
            success: true,
            action: 'rejected_failover',
            newOffer: newOffers?.[0] || null,
            message: 'Đã từ chối và tự động chuyển Top 2!'
          }));
        }

        if (action === 'cancel') {
          // Khách hủy cuốc
          await admin.from('bookings').update({
            status: 'cancelled',
            updated_at: new Date().toISOString(),
          }).eq('id', bookingId);

          await admin.from('booking_offers').update({
            status: 'cancelled',
          }).eq('booking_id', bookingId);

          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ success: true, action: 'cancelled', message: 'Đã hủy cuốc thành công!' }));
        }

        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Action không hợp lệ' }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // 4c. Phục vụ trang 7 Sơ Đồ Kiến Trúc & Thiết Kế Hệ Thống
  if (pathname === '/diagrams') {
    const diagPath = path.resolve(__dirname, '../../../diagrams.html');
    if (fs.existsSync(diagPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(diagPath, 'utf8'));
    }
  }

  // 5. Mặc định phục vụ visual_simulator.html
  try {
    const htmlContent = fs.readFileSync(htmlFilePath, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(htmlContent);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Lỗi nạp visual_simulator.html: ' + err.message);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log('================================================================');
  console.log(`🚀 DRIVEPLUS VISUAL QUEUE & GOONG MAP CONTROLLER ĐÃ KHỞI CHẠY`);
  console.log(`🌐 Truy cập: ${url}`);
  console.log('================================================================');

  exec(`start ${url}`, (err) => {
    if (err) console.log(`Mở trình duyệt truy cập: ${url}`);
  });
});
