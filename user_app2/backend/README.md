# DrivePlus backend

Hệ thống backend Node.js (Express, ESM) cho DrivePlus, tích hợp Supabase và bản đồ Goong.

## Cài đặt và chạy (Node >= 20.6)

```bash
npm install express cors @supabase/supabase-js
copy .env.example .env      # rồi điền 4 giá trị cần thiết
npm run dev
npm test
```

Thử nghiệm: `http://localhost:4000/health` -> `{"ok":true}`

> **Quy tắc bảo mật**: `SUPABASE_SERVICE_ROLE_KEY` chỉ nằm trong `backend/.env`, tuyệt đối không đưa vào app client Expo.

---

## Danh sách API Endpoints

### 1. `POST /bookings` - Đặt chuyến đi mới

Yêu cầu xác thực: `Authorization: Bearer <access_token>` (Supabase JWT).

Server **TỰ ĐỘNG TÍNH GIÁ**:
- Bỏ qua mọi giá cước (`estimated_price`) hoặc khoảng cách (`distance_km`) do client gửi lên.
- Với `car` và `airport`: gọi Goong Direction tính quãng đường thực tế từ toạ độ, sau đó áp dụng bảng giá bậc thang và phụ phí cao điểm (`calcFare`).
- Với `hire` (thuê tài xế): áp dụng đơn giá theo giờ (`calcHireFare`) dựa trên số giờ thuê và thời điểm đặt.
- RLS & trigger số dư ví: ghi dữ liệu thông qua user client (`req.db`), đảm bảo `auth.uid()` và `user_id` khớp tài khoản. Nếu ví không đủ tiền, trigger chặn và server trả về mã lỗi 400.
- `customer_id` / `user_id` luôn trích xuất từ JWT của khách, `status` luôn khởi tạo là `pending`. Client không thể can thiệp các trường này hoặc `driver_id`.

#### Body mẫu

##### a. Đặt xe phổ thông / gia đình (`car`)
```json
{
  "service_type": "car",
  "car_type": "4seats",
  "pickup_address": "Hồ Hoàn Kiếm, Hà Nội",
  "pickup_lat": 21.0285,
  "pickup_lng": 105.8542,
  "stops": [
    {
      "address": "Nhà Hát Lớn, Hà Nội",
      "lat": 21.0245,
      "lng": 105.8576,
      "type": "pickup"
    },
    {
      "address": "Vincom Bà Triệu, Hà Nội",
      "lat": 21.0116,
      "lng": 105.8498,
      "type": "dropoff"
    }
  ],
  "dropoff_address": "Keangnam Landmark 72, Nam Từ Liêm, Hà Nội",
  "dropoff_lat": 21.0167,
  "dropoff_lng": 105.7839,
  "scheduled_at": "2026-10-26T15:30:00.000Z",
  "payment_method": "cash",
  "note": "Đón tôi ở sảnh chính",
  "passenger_count": 2
}
```

###### Quy tắc điểm dừng (`stops`):
- Mỗi phần tử chỉ giữ đúng 4 khóa: `{ address, lat, lng, type }`.
- `type`:
  - `'pickup'`: Điểm đón thêm khách.
  - `'dropoff'`: Điểm trả khách giữa đường.
  - Nếu thiếu trường `type`, server mặc định coi là `'dropoff'`.
- Giới hạn:
  - Tối đa 1 điểm đón thêm (`MAX_PICKUP_STOPS = 1`).
  - Tối đa 1 điểm trả giữa đường (`MAX_DROPOFF_STOPS = 1`).
  - Tổng số điểm dừng không vượt quá 2 (`MAX_STOPS = 2`).
- **Quy tắc thứ tự**: Toàn bộ điểm dừng `pickup` (đón thêm) bắt buộc phải đứng trước các điểm dừng `dropoff` (trả khách). Nếu sai thứ tự, server trả lỗi `400 INVALID_STOP` với nội dung *"Điểm đón thêm phải đứng trước các điểm trả"*.
- Mỗi điểm dừng phải cách các điểm liền kề tối thiểu 100 mét và nằm trong toạ độ Việt Nam.


##### b. Đặt xe sân bay (`airport`)
```json
{
  "service_type": "airport",
  "car_type": "7seats",
  "pickup_address": "Khách sạn Metropole, Hoàn Kiếm, Hà Nội",
  "pickup_lat": 21.0250,
  "pickup_lng": 105.8560,
  "dropoff_address": "Sân bay Quốc tế Nội Bài, Hà Nội",
  "dropoff_lat": 21.2187,
  "dropoff_lng": 105.8042,
  "payment_method": "wallet",
  "details": {
    "airport_code": "HAN",
    "airport_name": "Sân bay Quốc tế Nội Bài",
    "airport_city": "Hà Nội",
    "direction": "departure",
    "flight_number": "VN123",
    "bulky_luggage": true,
    "parking_fee_included": true
  }
}
```

##### c. Thuê tài xế lái xe hộ (`hire`)
```json
{
  "service_type": "hire",
  "pickup_address": "Quán bia Hải Xồm, Hoàng Hoa Thám, Hà Nội",
  "pickup_lat": 21.0401,
  "pickup_lng": 105.8152,
  "dropoff_address": "Khu đô thị Vinhomes Riverside, Long Biên, Hà Nội",
  "dropoff_lat": 21.0492,
  "dropoff_lng": 105.9083,
  "hours": 1.5,
  "startAt": "2026-10-26T21:00:00.000Z",
  "payment_method": "wallet",
  "details": {
    "support": {
      "alcohol": true,
      "children": false,
      "pregnant": false
    }
  }
}
```

#### Danh sách trường `details` được phép nhận (Whitelist)
Chỉ các khóa sau được giữ lại từ `body.details`:
- `airport_code`, `airport_name`, `airport_city`, `direction`, `flight_number`, `bulky_luggage`, `parking_fee_included`
- `hours`, `mock_driver_id`, `driver_name`, `driver_license`, `support`

Server tự động gắn thêm metadata tính giá vào `details`:
- `multiplier`: hệ số phụ phí cao điểm / đêm
- `surge_names`: danh sách phụ phí áp dụng
- `distance_km`: quãng đường do server tính từ Goong
- `duration_min`: thời gian di chuyển ước tính (phút)

#### Phản hồi thành công (HTTP 201 Created)
```json
{
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "user_id": "cust-uuid-1234",
  "driver_id": null,
  "service_type": "car",
  "status": "pending",
  "pickup_address": "Hồ Hoàn Kiếm, Hà Nội",
  "pickup_lat": 21.0285,
  "pickup_lng": 105.8542,
  "dropoff_address": "Keangnam Landmark 72, Nam Từ Liêm, Hà Nội",
  "dropoff_lat": 21.0167,
  "dropoff_lng": 105.7839,
  "scheduled_at": "2026-10-26T15:30:00.000Z",
  "car_type": "4seats",
  "estimated_price": 155000,
  "distance_km": 10,
  "payment_method": "cash",
  "note": "Đón tôi ở sảnh chính",
  "details": {
    "multiplier": 1,
    "surge_names": [],
    "distance_km": 10,
    "duration_min": 22
  },
  "created_at": "2026-10-26T15:15:00.000Z"
}
```

#### Các mã lỗi thường gặp

| HTTP Code | Error Message / Code | Nguyên nhân |
|---|---|---|
| **401** | `Thiếu token` / `Token không hợp lệ` | Chưa gửi header `Authorization: Bearer <token>` hoặc token hết hạn. |
| **400** | `Loại dịch vụ không hợp lệ` | `service_type` khác `car`, `airport`, `hire` (hoặc `hire_driver`). |
| **400** | `Tọa độ điểm đón/đến không hợp lệ hoặc nằm ngoài phạm vi Việt Nam` | Tọa độ thiếu, không phải số, hoặc nằm ngoài toạ độ VN (vĩ độ [8, 24], kinh độ [102, 110]). |
| **400** | `Thiếu địa chỉ điểm đón/đến` | Địa chỉ điểm đón hoặc điểm đến để trống. |
| **400** | `Phương thức thanh toán không hợp lệ` | `payment_method` không phải `cash` hoặc `wallet`. |
| **400** | `Thiếu loại xe (car_type)` | Đặt xe `car` hoặc `airport` mà không chọn `car_type`. |
| **400** | `Số giờ thuê tối thiểu là 0.5 giờ (30 phút)` | Thuê tài xế với `hours < 0.5`. |
| **400** | `Số giờ thuê phải là bội số của 0.5 giờ (30 phút)` | Thuê tài xế với số giờ không chia hết cho bước 0.5h (ví dụ: 0.7h). |
| **400** | `Không tìm thấy tuyến đường hợp lệ giữa điểm đón và điểm đến` | Goong không tìm thấy đường xe hơi khả dụng giữa 2 điểm toạ độ. |
| **400** | `code: "INSUFFICIENT_WALLET_BALANCE"` | Khách chọn thanh toán ví (`wallet`) nhưng số dư ví không đủ theo giá ước tính. Trả về thông báo tiếng Việt từ trigger Database. |
