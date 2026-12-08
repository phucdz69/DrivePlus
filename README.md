# 🚖 DrivePlus Ecosystem — Nền Tảng Vận Tải & Chăm Sóc Xe Thông Minh Thời Gian Thực

[![DrivePlus CI](https://github.com/phucdz69/DrivePlus/actions/workflows/ci.yml/badge.svg)](https://github.com/phucdz69/DrivePlus/actions/workflows/ci.yml)
![Expo SDK 58](https://img.shields.io/badge/Mobile%20%26%20Web-Expo%20SDK%2058%20%7C%20React%20Native-2563EB)
![React 19](https://img.shields.io/badge/Admin%20Web-React%2019%20%7C%20Vite%208%20%7C%20TypeScript-1D4ED8)
![Supabase](https://img.shields.io/badge/Database%20%26%20Realtime-Supabase%20PostgreSQL-3ECF8E)

> **DrivePlus** là hệ sinh thái công nghệ di chuyển và chăm sóc xe toàn diện hoạt động theo thời gian thực (**Real-time Mobility & Auto-Care Platform**), kết nối đồng bộ giữa **Ứng dụng Khách hàng**, **Ứng dụng Tài xế** và **Cổng Quản trị & Điều phối** trên nền tảng **Supabase** và **Goong Maps**.

---

## 🌐 Trải Nghiệm Trực Tiếp (Live Deploy)

| Phân hệ | Nền tảng | Đường dẫn truy cập |
|---|---|---|
| 👤 **User App** (Khách hàng) | Web & Mobile | https://driveplus-user.vercel.app |
| 🚕 **Driver App** (Tài xế) | Web & Mobile | https://driveplus-driver.vercel.app |
| 🖥️ **Admin Web Portal** (Quản trị) | Web Dashboard | https://driveplus-admin.vercel.app |

---

## 📌 Mục Lục

1. [Điểm Mạnh Nổi Bật Của DrivePlus](#-điểm-mạnh-nổi-bật-của-driveplus)
2. [Kiến Trúc Tổng Quan Hệ Sinh Thái](#-kiến-trúc-tổng-quan-hệ-sinh-thái)
3. [Tính Năng Chi Tiết Từng Phân Hệ](#-tính-năng-chi-tiết-từng-phân-hệ)
   - [Ứng Dụng Khách Hàng (User App)](#1--ứng-dụng-khách-hàng-user-app)
   - [Ứng Dụng Tài Xế (Driver App)](#2--ứng-dụng-tài-xế-driver-app)
   - [Cổng Quản Trị & Điều Phối (Admin Web)](#3--cổng-quản-trị--điều-phối-admin-web)
4. [Cấu Trúc Tổng Quan Dự Án](#-cấu-trúc-tổng-quan-dự-án)

---

## 🌟 Điểm Mạnh Nổi Bật Của DrivePlus

1. **Hệ sinh thái dịch vụ "All-in-One" 5 trong 1 (Di chuyển + Chăm sóc xe):**
   - Tích hợp trọn vẹn trong một nền tảng duy nhất: **Đặt xe máy**, **Đặt ô tô 4/7 chỗ**, **Đưa đón sân bay**, **Thuê tài xế lái xe hộ** (theo giờ/ngày hoặc theo chuyến A→B) và **Bảo dưỡng định kỳ / Đăng kiểm hộ**.
2. **Điều phối thông minh thời gian thực & Chống tranh cuốc 100%:**
   - Tự động tìm và mở rộng bán kính quét tài xế theo nhiều vòng (`3km → 5km → 8km`), ưu tiên hàng đợi công bằng và dùng khóa nguyên tử ở tầng cơ sở dữ liệu để **triệt tiêu hoàn toàn tình trạng 2 tài xế nhận trùng 1 cuốc (Double Booking)**.
3. **Giám sát vị trí chính xác & Tự động loại bỏ tài xế "online ảo":**
   - Kết hợp **GPS Heartbeat** định kỳ với cơ chế tự động chuyển sang **Offline sau 5 phút** không hoạt động (hoặc giới hạn cứng **30 phút** nếu treo cuốc cũ), đảm bảo bản đồ điều phối và thuật toán ghép cuốc luôn phản ánh đúng tài xế đang trực thực sự.
   - Truyền tọa độ di chuyển trực tiếp qua kênh Broadcast giúp xe tài xế và vị trí khách hàng di chuyển mượt mà trên bản đồ theo thời gian thực.
4. **An toàn tài chính & Bảo mật đa lớp:**
   - Phân quyền chặt chẽ theo từng vai trò (**Row Level Security**); toàn bộ giá cước, phụ phí điểm dừng, phí hủy theo thời gian thực và giao dịch **Ví DrivePlus** (kiểm tra số dư, tự động khấu trừ khi hoàn tất) được tính toán và bảo vệ ở máy chủ.
5. **Trải nghiệm đồng bộ, tinh tế trên cả Web và Mobile:**
   - Sở hữu **màn hình chờ Intro chuyển động** tông Trắng – Xanh dương đồng bộ ở cả 2 app với hình ảnh chiếc sedan chạy mượt trên đường cao tốc.
   - Hệ thống thông báo hai chiều chống lặp spam và tự động **ghim các báo giá bảo dưỡng/đăng kiểm cần duyệt lên đầu** để khách không bỏ lỡ.
6. **Quy trình kiểm thử & triển khai tự động (CI/CD):**
   - Tích hợp **GitHub Actions CI** tự động chạy **141 bài kiểm thử** và kiểm tra build mỗi khi cập nhật mã nguồn, kết hợp triển khai tự động trên Vercel.

---

## 🏗️ Kiến Trúc Tổng Quan Hệ Sinh Thái

```mermaid
flowchart LR
    User["👤 User App<br/>(Khách hàng)"] <-->|Đặt xe, Bảo dưỡng, GPS Live| Core["⚙️ Nền Tảng Xử Lý & Điều Phối<br/>(Pricing • Dispatch • Goong Maps)"]
    Driver["🚕 Driver App<br/>(Tài xế)"] <-->|Nhận cuốc 15s, Bàn giao, GPS| Core
    Admin["🖥️ Admin Web<br/>(Điều phối & Quản trị)"] <-->|Radar 5p, Duyệt hồ sơ, Gán cuốc| Core
    Core <--> DB[("🐘 Supabase<br/>PostgreSQL • RLS • Realtime • Storage")]
```

---

## ✨ Tính Năng Chi Tiết Từng Phân Hệ

### 1. 👤 Ứng Dụng Khách Hàng (`User App`)
* **Màn hình chờ Intro chuyển động:** Tông Trắng – Xanh đồng bộ với hiệu ứng xe sedan chạy trên đường cao tốc, bánh xe xoay 360° và chạm để vào ngay.
* **5 dịch vụ toàn diện:**
  * **Đặt xe máy & Ô tô (4 chỗ / 7 chỗ):** Tự động tính quãng đường, thời gian dự kiến (ETA) và biểu phí linh hoạt theo bậc km, giờ cao điểm, ban đêm hoặc thời tiết xấu.
  * **Thuê tài xế lái xe hộ:** Hỗ trợ 2 hình thức (*Thuê theo giờ/ngày từ 0.5h – 24h* hoặc *Đi 1 chuyến A → B*), giao diện chọn gói tối ưu cho màn hình điện thoại.
  * **Đưa đón sân bay:** Đặt xe trọn gói kèm thông tin nhà ga và giờ đón chủ động.
  * **Bảo dưỡng định kỳ & Đăng kiểm hộ:** Chọn hạng mục, gửi thông tin xe & trung tâm gần nhất, theo dõi tiến độ từng bước và **duyệt báo giá thương lượng** (chọn Tiền mặt hoặc Ví DrivePlus) ngay trong mục **Hoạt động**.
* **Đặt cuốc Đa Điểm Dừng (Multi-Stop):** Thêm tối đa 2 điểm đón/trả trung gian trên cùng một hành trình, tự động tối ưu thứ tự chặng và lộ trình trên bản đồ.
* **Đặt riêng Tài xế quen:** Nhập mã tài xế yêu thích (VD: `DPPTJW6P`) để ưu tiên điều phối cuốc xe tới tài xế đã tin tưởng.
* **Bản đồ & Theo dõi hành trình Live 2 chiều:** Hiển thị trực tiếp **vị trí GPS nhấp nháy của khách hàng** cùng lúc với vị trí tài xế di chuyển trên bản đồ Goong Maps.
* **Ví DrivePlus, Hủy chuyến minh bạch & Đánh giá:** Xem trước mức phí hủy theo đồng hồ miễn phí, quản lý số dư ví, lịch sử giao dịch, đánh giá tài xế 1–5 sao và nhận **thông báo báo giá được ghim ưu tiên trên đầu**.

---

### 2. 🚕 Ứng Dụng Tài Xế (`Driver App`)
* **Intro Partner & Đăng ký hồ sơ bài bản:** Tích hợp màn hình chờ riêng cho đối tác tài xế; quy trình đăng ký đầy đủ CCCD, hạng GPLX, loại xe, biển số và màn hình xác nhận chờ Admin phê duyệt trực quan.
* **Chủ động bật/tắt từng dịch vụ & vị trí:** Lựa chọn nhận đơn theo từng loại (*Xe máy, Ô tô, Thuê tài xế, Bảo dưỡng/Đăng kiểm*), hỗ trợ GPS thiết bị lẫn **Đặt vị trí thủ công** trên bản đồ.
* **Nhận cuốc Realtime đếm ngược 15 giây:** Chuông báo + thẻ mời tức thì với đầy đủ điểm đón/trả, quãng đường và thu nhập dự kiến; tự động đồng bộ lại cuốc đang chạy nếu mở lại app hoặc mất kết nối tạm thời.
* **Điều hướng theo từng chặng & Điểm dừng:** Cập nhật trạng thái mượt mà từ đón khách → qua từng điểm dừng → hoàn thành chuyến.
* **Xử lý đơn Bảo dưỡng & Đăng kiểm có kiểm chứng:** Nhận đơn từ bảng đơn mở, gửi báo giá chi phí nhận/giao + chi phí cơ sở cho khách duyệt, và bắt buộc **chụp đủ 4 góc ảnh bàn giao xe** khi nhận & trả xe.
* **Thống kê thu nhập & Tiện ích cá nhân:** Theo dõi doanh thu hôm nay, biểu đồ 7 ngày gần nhất, tỷ lệ nhận cuốc, đăng nhập sinh trắc học (**Vân tay / Face ID**), **Sao chép nhanh mã tài xế** một chạm và tự động chuyển Offline an toàn khi đóng app.

---

### 3. 🖥️ Cổng Quản Trị & Điều Phối (`Admin Web`)
* **Trung tâm Điều phối & Bản đồ Radar Live:** Giám sát toàn bộ cuốc xe và tài xế đang trực tuyến trên bản đồ Goong Maps; chỉ hiển thị tài xế **hoạt động thực trong vòng 5 phút** và tự động làm mới mỗi 30 giây.
* **Gán cuốc khẩn cấp theo bán kính:** Quét các tài xế gần điểm đón nhất (kèm khoảng cách, số sao, trạng thái bận/rảnh) và chỉ định trực tiếp tài xế nhận cuốc khi cần hỗ trợ điều phối.
* **Quản lý & Xét duyệt Tài xế:** Phân loại danh sách (*Chờ duyệt, Đang hoạt động, Đã khóa*), badge thông báo số hồ sơ mới, xem chi tiết GPLX/phương tiện và **công tắc Bật/Tắt chế độ Tự động duyệt**.
* **Giám sát Bảo dưỡng, Đăng kiểm & Ảnh bàn giao:** Theo dõi toàn bộ đơn chăm sóc xe, mức báo giá thương lượng và kiểm tra ảnh bàn giao 4 góc xe để bảo vệ quyền lợi hai bên.

---

## 📂 Cấu Trúc Tổng Quan Dự Án

```text
DrivePlus/
├── user_app/       # Ứng dụng Khách hàng (Expo / React Native) & Máy chủ xử lý
├── driver_app/     # Ứng dụng Tài xế (Expo / React Native)
├── admin_web/      # Cổng Quản trị & Điều phối (React 19 / TypeScript / Vite)
├── supabase/       # Cơ sở dữ liệu PostgreSQL, RLS, Triggers & Realtime
└── README.md       # Tài liệu giới thiệu hệ sinh thái DrivePlus
```

---

<p align="center">
  <b>DrivePlus Ecosystem</b> • Giải pháp Vận tải & Chăm sóc Xe Toàn diện
</p>
