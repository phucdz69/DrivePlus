# KHÔNG CHẠY các file trong thư mục này

Đây là migration 009-021 gốc của user_app1. Chúng được viết cho một schema khác với database đang chạy, nên chạy vào sẽ làm hỏng driver_app và user_app cũ. Ví dụ:

- lời mời đang mở dùng `booking_offers.status = 'offered'`, trong khi DB dùng `'pending'`
- `accept_offer(p_offer)` khác `accept_offer(p_offer_id)` của DB
- 017 và 021 khóa insert và update bảng `bookings`

Database chung của cả ba app dùng migration trong `user_app/supabase/migrations/` (001 đến 022).
Phần ví, bảng giá, phí hủy và RPC xem tài xế của user_app1 đã được viết lại cho tương thích ở các file sau:

| File gốc ở đây | Bản chạy được |
|---|---|
| 014_wallet_payments.sql | `user_app/supabase/migrations/019_wallet_payments.sql` |
| 015_pricing_rules.sql, 016_hire_pricing.sql | `020_pricing_rules.sql` |
| 013_cancel_unmatched_bookings.sql, 019_cancellation.sql | `021_cancel_fees.sql` |
| 011 (`my_booking_driver`), 020 (`my_trip_driver`) | `022_customer_trip_views.sql` |

Phần điều phối, lời mời và vòng đời chuyến (009, 010, 011, 012) đã có sẵn trong 010-018 của user_app.
Phần Realtime (018) cũng đã có sẵn trong 010 và 014 của user_app.
Thư mục `tests/` là các truy vấn kiểm tra viết cho schema gốc, chỉ để tham khảo.
