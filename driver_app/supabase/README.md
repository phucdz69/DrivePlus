# Supabase cho driver_app

Các file `009` đến `014` trong `user_app/supabase/migrations/` hoàn thiện phần backend tài xế và nối hai app: khách đặt chuyến ở user_app thì tài xế nhận lời mời ngay qua Realtime. Chạy lại nhiều lần vẫn an toàn.

## Cách chạy

Mở Supabase Dashboard, vào SQL Editor, chạy lần lượt (sau 001 đến 008 của user_app):

1. `009_driver_registration.sql`: đăng ký tài xế (CCCD, loại phương tiện) và hàm duyệt tài xế.
2. `010_booking_offers.sql`: điều phối, lời mời 15 giây, `accept_offer`, `decline_offer`, bật Realtime.
3. `011_ride_lifecycle.sql`: đã đến, bắt đầu, hoàn thành, bàn giao ảnh, vị trí live.
4. `012_driver_cancellation.sql`: tài xế hủy chuyến có lý do.
5. `013_auto_approve_drivers.sql`: bật tự duyệt tài xế và duyệt luôn các hồ sơ đang chờ (giai đoạn dev/demo).
6. `014_driver_services_maintenance.sql`: tài xế chọn dịch vụ nhận (đặt xe, thuê tài xế, xe sân bay, bảo dưỡng, đăng kiểm hộ) và nhận đơn bảo dưỡng / đăng kiểm hộ.
7. `015_favorite_drivers.sql`: mã tài xế, danh sách tài xế yêu thích và đặt xe riêng cho đúng một tài xế.
8. `016_trip_tracking.sql`: hướng di chuyển của tài xế và RPC để khách xem vị trí tài xế trong chuyến (màn Theo dõi chuyến).

## Bản đồ và theo dõi chuyến (016)

- Màn **Theo dõi chuyến** của khách (mở từ nút trong tab Hoạt động, hoặc ngay sau khi đặt xe) hiện bản đồ có **mũi tên tài xế (xanh dương)** và **mũi tên của bạn (xanh lá)** di chuyển mượt, xoay theo hướng đi, kèm tiến trình, khoảng cách và thời gian ước tính.
- Vị trí tài xế đến khách theo hai đường: Broadcast `driver_tracking_<bookingId>` (gần tức thì, cần policy Realtime của 011) và RPC `get_my_driver_location` hỏi mỗi 5 giây (đường dự phòng luôn chạy được). Khi đang có chuyến, tài xế ghi vị trí mỗi 5 giây.
- Lưu ý ước lượng thời gian đến chỉ tính theo đường chim bay ở tốc độ 25 km/h nên mang tính tham khảo.

### Bản đồ Goong không hiện?

Bản đồ cần khóa **Maptiles** của Goong (`EXPO_PUBLIC_GOONG_MAPTILES_KEY`). Khóa này khác khóa **API** (`EXPO_PUBLIC_GOONG_API_KEY`, dùng cho tìm địa chỉ và dẫn đường). Nếu Goong từ chối khóa (lỗi 403 `API_KEY_INVALID`) thì bản đồ trắng. Lấy khóa Maptiles tại https://account.goong.io, dán vào `.env` của cả hai app rồi chạy lại với `-c`. Trong lúc đó bản đồ tự chuyển sang bản đồ dự phòng (Esri) có ghi chú nhỏ ở góc, mũi tên và tuyến đường vẫn hoạt động.

## Mã tài xế và đặt xe riêng (015)

- Mỗi tài xế có một mã dạng `DP7K3F9A` (sinh tự động, không có ký tự dễ nhầm như O/0, I/1). Mã hiện ở trang **Cá nhân** của driver_app, có nút Chia sẻ mã.
- Khách vào trang chủ user_app, ô **Tài xế quen**, nhập mã để xem thẻ tài xế (tên, loại xe, biển số, đánh giá, số chuyến; không lộ SĐT hay vị trí), lưu vào yêu thích rồi bấm **Đặt xe riêng** và chọn Đặt xe / Thuê tài xế / Xe sân bay. Trong màn Thuê tài xế, tab "Tài xế yêu thích" cũng liệt kê các tài xế đã lưu.
- Yêu cầu riêng chỉ gửi cho đúng tài xế đó, **không xét khoảng cách, loại xe hay trạng thái trực tuyến**. Tài xế có **3 phút** để trả lời (lời mời thường chỉ 15 giây), thấy nhãn "Khách đặt riêng bạn" kèm đếm ngược dạng phút:giây.
- Tài xế từ chối hoặc không trả lời thì **không tự chuyển** sang tài xế khác. Khách thấy thông báo ở tab Hoạt động và chọn **Gửi lại** hoặc **Tìm tài xế khác** (lúc đó mới chuyển sang điều phối thường). Nút Tìm tài xế khác luôn có sẵn khi đang chờ.
- Chỉ đặt riêng được tài xế đã lưu yêu thích, nên phải biết mã tài xế; không thể gửi yêu cầu riêng tùy ý cho bất kỳ ai.
- Tài xế phải **trực tuyến** để nhận yêu cầu riêng. Tài xế offline thì yêu cầu nằm chờ, bật trực tuyến trong vòng 3 phút sẽ thấy; trang Điều phối cũng gợi ý "có yêu cầu riêng đang chờ".
- Chuyến hẹn xa hơn 1 giờ chỉ được gửi cho tài xế lúc còn 1 giờ, cần bật `pg_cron` (cùng quy tắc với điều phối thường).

Kiểm tra trước khi chạy: Authentication > Providers > Email đang tắt "Confirm email" (như user_app đang dùng khi dev).

Tùy chọn: bật extension `pg_cron` (Database > Extensions) rồi chạy lại 010 để tự hết hạn lời mời và điều phối chuyến hẹn trước. Không bật vẫn chạy được luồng đặt chuyến tức thì.

Các file đã được kiểm tra cú pháp bằng trình phân tích PostgreSQL (kể cả thân hàm plpgsql), nhưng chưa chạy trên database thật. Nếu SQL Editor báo lỗi ở bước nào, gửi lại thông báo lỗi để sửa.

## Luồng hoạt động

1. Tài xế đăng ký trong app: họ tên, SĐT, email, CCCD, loại phương tiện (xe máy, ô tô 4 chỗ, ô tô 7 chỗ), mật khẩu. Trigger tạo `profiles` và `drivers` qua hàm `register_driver`.
2. Duyệt tài xế: sau 013 mặc định tự duyệt, đăng ký xong đăng nhập được ngay. Muốn duyệt thủ công thì chạy `select public.set_driver_auto_approve(false);`, khi đó tài xế mới ở trạng thái chờ và bạn duyệt từng người trong SQL Editor:
   ```sql
   select public.approve_driver('email-cua-tai-xe@gmail.com');
   ```
   Hàm đặt `drivers.status = 'approved'` và `profiles.role = 'driver'`. Lưu ý: khi tự duyệt, ai đăng ký cũng nhận được lời mời chuyến, chỉ nên dùng khi dev/demo.
3. Tài xế đăng nhập, bật trực tuyến. App ghi `is_online` và vị trí vào `drivers`.
4. Khách đặt chuyến ở user_app. Trigger `bookings_dispatch_on_insert` chọn tài xế phù hợp nhất và tạo một dòng `booking_offers`. Realtime đẩy dòng đó tới tài xế trong khoảng một giây.
5. Tài xế bấm "Nhận cuốc" gọi `accept_offer`. Chuyến chuyển `accepted`, `bookings.driver_id` được gán. Bấm "Bỏ qua" hoặc hết 15 giây thì lời mời chuyển sang tài xế kế tiếp (tối đa 5 lượt).

Tài xế bật online sau khi khách đã đặt (trong 30 phút) vẫn nhận được lời mời nhờ trigger trên `drivers`.

## Cách tính điểm nổ cuốc (ai được mời trước)

Mỗi chuyến chỉ mời **một tài xế tại một thời điểm**, người có điểm cao nhất, trong 15 giây. Nếu người đó bỏ qua hoặc hết giờ thì mời người điểm cao nhất kế tiếp. Tối đa 5 lượt mời cho mỗi chuyến, và một tài xế không bao giờ được mời lại cùng một chuyến.

Điểm = (60% độ gần + 40% đánh giá) × hệ số tài xế mới

- Độ gần = `1 - khoảng cách / 5`. Khoảng cách là đường chim bay từ vị trí tài xế tới điểm đón (km). Càng gần điểm càng cao, quá 5 km thì bị loại.
- Đánh giá = `điểm sao trung bình / 5`, tính trên 10 chuyến gần nhất. Chưa có đánh giá thì dùng 4,5.
- Hệ số tài xế mới = ×1,2 nếu tài xế hoàn thành dưới 20 chuyến, ngược lại ×1,0. Điểm tối đa là 1,2.

Ví dụ: chuyến có điểm đón ở Nguyễn Huệ.

| Tài xế | Khoảng cách | Đánh giá | Số chuyến | Điểm |
|---|---|---|---|---|
| A | 0,8 km | 4,9 | 12 (mới) | (0,6 × 0,84 + 0,4 × 0,98) × 1,2 = 1,075 |
| B | 0,3 km | 4,5 (mặc định) | 50 | (0,6 × 0,94 + 0,4 × 0,90) × 1,0 = 0,924 |
| C | 4,8 km | 5,0 | 100 | (0,6 × 0,04 + 0,4 × 1,0) × 1,0 = 0,424 |

A được mời trước dù xa hơn B, nhờ đánh giá cao và hệ số tài xế mới. Nếu A bỏ qua, tới B, rồi C.

Chỉ tài xế đủ **tất cả** điều kiện dưới đây mới có điểm:

- Hồ sơ đã được duyệt, đang trực tuyến, vị trí cập nhật trong 2 phút gần nhất.
- Cách điểm đón không quá 5 km.
- Đã bật dịch vụ tương ứng (Đặt xe, Thuê tài xế, Xe sân bay) trên trang Điều phối.
- Đúng loại xe: ô tô 4 chỗ nhận chuyến 4 chỗ và cao cấp, ô tô 7 chỗ nhận chuyến 7 chỗ. Thuê tài xế không cần khớp xe.
- Không đang làm chuyến khác hoặc đơn bảo dưỡng đang di chuyển, và không có lời mời nào khác đang mở.

Muốn đổi bán kính, tỷ lệ 60/40, hệ số tài xế mới hoặc thời gian 15 giây, sửa hàm `dispatch_booking` (đoạn cuối của `014_driver_services_maintenance.sql`, bản đang dùng) rồi chạy lại file.

Đơn bảo dưỡng và đăng kiểm hộ không chấm điểm: tab Bảo dưỡng hiện danh sách đơn trong 20 km và ai bấm "Nhận đơn" trước được nhận.

## Điều kiện để tài xế nhận được chuyến

Tài xế phải `approved`, đang online, vị trí cập nhật trong 2 phút gần nhất, cách điểm đón tối đa 5 km, và không có chuyến hoặc lời mời khác đang mở. Các con số này nằm trong hàm `dispatch_booking` (010).

Khớp phương tiện: ô tô 4 chỗ nhận `4seats` và `luxury`, ô tô 7 chỗ nhận `7seats`. `hire_driver` không cần khớp. Xe máy chỉ nhận chuyến "Thuê tài xế", vì user_app chưa có dịch vụ đặt xe máy. Chuyến `16seats` chưa có tài xế nào khớp.

Khi test bằng máy ảo, đặt vị trí giả của tài xế gần điểm đón của khách.

## Phần đã làm bên user_app

- `ActivityScreen`: nhãn "Tài xế đã đến" (`arrived`), tự cập nhật qua Realtime khi tài xế nhận/đến/hoàn thành, hiển thị tên, biển số và nút gọi tài xế (RPC `get_my_booking_driver` trong 011).
- Chưa làm: bản đồ xem vị trí tài xế theo thời gian thực (Broadcast `driver_tracking_<bookingId>`, event `location_update`).

## Ghi chú

- `_legacy_do_not_run/` là SQL cũ của driver_app, không khớp schema thật, đừng chạy.
- Ảnh bàn giao nằm trong bucket private `booking-proofs` (011). Chỉ chuyến "Thuê tài xế" bắt buộc bàn giao ảnh.
- Policy Realtime cho vị trí live (cuối 011) được bọc để nếu cú pháp khác phiên bản Supabase của bạn thì chỉ in cảnh báo, các phần còn lại vẫn chạy.
