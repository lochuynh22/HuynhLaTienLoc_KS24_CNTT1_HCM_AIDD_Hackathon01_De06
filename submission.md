# PHIẾU NỘP BÀI – HACKATHON 01

- **Mã đề:** 06
- **Họ và tên:** Huỳnh La Tiến Lộc
- **Lớp:** KS24_CNTT1_HCM
- **Link repository GitHub:** https://github.com/lochuynh22/HuynhLaTienLoc_KS24_CNTT1_HCM_AIDD_Hackathon01_De06
- **Hệ điều hành:** Windows
- **Phiên bản Java, Node.js:** Java 17, Node v24.15.0, Git 2.55.0, MySQL Server 9.7

---

## 1. Tài liệu chuẩn bị trước khi giao việc cho agent (mục 4.5)

Ghi đường dẫn các tệp quy ước dự án, đặc tả và kế hoạch trong repository (giảng viên chấm trực tiếp trên các tệp này). Ghi rõ tệp và mục chứa quyết định của bạn về trường hợp trả xe muộn vài giờ (mục 4.3):

```text
- Quy ước dự án: cargo-rental/AGENTS.md
- Đặc tả nghiệp vụ, trường hợp biên và phạm vi không làm: cargo-rental/docs/spec.md
- Kế hoạch triển khai theo từng bước có cách kiểm: cargo-rental/docs/plan.md
- Quyết định trường hợp trả xe muộn vài giờ (trả đúng ngày endDate nhưng sau 18:00):
  Xem tại cargo-rental/docs/spec.md, mục "3.3. Trả xe, tính phí dịch vụ, quy tắc tự quyết và báo cáo tháng" -> mục con "2. Quy tắc tự quyết: Khách trả xe đúng ngày endDate nhưng sau 18:00 (muộn vài giờ)".
  Tóm tắt: không cộng thêm ngày vào kỳ thuê (freeKm giữ nguyên), nhưng tính là trễ 1 ngày (lateDays = 1, lateFee = 150% * dailyRate) nếu returnTime > "18:00" khi TODAY == endDate; trả từ 18:00 trở về trước thì lateDays = 0.
```

---

## 2. Bằng chứng chạy thật – mục 4.1 (Phân trang, lọc theo loại xe, giao xe)

Ghi đầu vào và kết quả chạy thật: ca thành công và ca lỗi (VD: trang 1 và trang cuối với `size=5`, `page=0`, loại xe sai, giao xe chưa tới ngày, giao xe đơn không tồn tại).

```shell
# Khởi tạo lại dữ liệu mẫu gốc (8 xe, 22 đơn) và gọi API trực tiếp trên http://localhost:8080:
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/bookings?page=1&size=5"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/bookings?page=5&size=5"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/bookings?page=9999&size=5"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/bookings?page=0&size=5"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/bookings?page=1&size=51"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/bookings?page=abc&size=5"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/bookings?status=BOOKED&carType=SUV&page=1&size=5"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/bookings?carType=TRUCK"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/1/pickup
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/3/pickup
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/2/pickup
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/10/pickup
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/4/pickup
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/999/pickup
# Trên giao diện http://localhost:5173: chọn lọc "SUV" -> hiển thị 9 đơn SUV (2 trang), chọn lại "Tất cả loại xe", kiểm tra Console trình duyệt.
```

```text
- GET /api/bookings?page=1&size=5 -> HTTP 200: trả đúng đơn id [1, 2, 3, 4, 5], page=1, size=5, totalItems=22, totalPages=5.
- GET /api/bookings?page=5&size=5 -> HTTP 200: trả đúng đơn id [21, 22], page=5, size=5, totalItems=22, totalPages=5.
- GET /api/bookings?page=9999&size=5 -> HTTP 200: {"bookings":[],"page":9999,"size":5,"totalItems":22,"totalPages":5}
- GET /api/bookings?page=0&size=5 -> HTTP 400: {"error":"page must be at least 1"}
- GET /api/bookings?page=1&size=51 -> HTTP 400: {"error":"size must be between 1 and 50"}
- GET /api/bookings?page=abc&size=5 -> HTTP 400: {"error":"page must be a positive integer"}
- GET /api/bookings?status=BOOKED&carType=SUV&page=1&size=5 -> HTTP 200: trả 4 đơn SUV đang BOOKED (id 5, 10, 13, 14), totalItems=4, totalPages=1.
- GET /api/bookings?carType=TRUCK -> HTTP 400: {"error":"Invalid carType filter"}
- POST /api/bookings/1/pickup (startDate=2026-12-18) -> HTTP 200: status chuyển thành "ON_TRIP".
- POST /api/bookings/3/pickup (startDate=2026-12-17) -> HTTP 200: status chuyển thành "ON_TRIP".
- POST /api/bookings/2/pickup (startDate=2026-12-19, chưa tới ngày) -> HTTP 409: {"error":"Pick-up is only allowed on the start date or the day after"}
- POST /api/bookings/10/pickup (startDate=2026-12-15, quá 1 ngày) -> HTTP 409: {"error":"Pick-up is only allowed on the start date or the day after"}
- POST /api/bookings/4/pickup (đã ON_TRIP) -> HTTP 409: {"error":"Only BOOKED bookings can be picked up"}
- POST /api/bookings/999/pickup -> HTTP 404: {"error":"Booking not found"}
- Giao diện http://localhost:5173: lọc loại xe SUV hoạt động đúng kết hợp phân trang, nút Giao xe hiển thị trên dòng BOOKED, Console không có lỗi đỏ.
```

---

## 3. Bằng chứng chạy thật – mục 4.2 (Gia hạn và lịch sử)

Ghi các ca: thêm 1–2 ngày, thêm từ 3 ngày, không còn ngày vệ sinh, gia hạn lần 4, số ngày thêm sai, đơn quá hạn, xem lịch sử.

```shell
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/4/extend -H "Content-Type: application/json" -d "{\"extraDays\":2}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/4/extend -H "Content-Type: application/json" -d "{\"extraDays\":1}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/8/extend -H "Content-Type: application/json" -d "{\"extraDays\":7}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/9/extend -H "Content-Type: application/json" -d "{\"extraDays\":1}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/11/extend -H "Content-Type: application/json" -d "{\"extraDays\":1}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/6/extend -H "Content-Type: application/json" -d "{\"extraDays\":1}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/999/extend -H "Content-Type: application/json" -d "{\"extraDays\":1}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/8/extend -H "Content-Type: application/json" -d "{\"extraDays\":2.5}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/8/extend -H "Content-Type: application/json" -d "{\"extraDays\":\"3\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/8/extend -H "Content-Type: application/json" -d "{\"extraDays\":11}"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/bookings/8"
# Trên giao diện http://localhost:5173: bấm "Gia hạn" đơn #14 (+1 ngày), sau đó F5 tải lại trang, qua trang 3 bấm "Lịch sử" đơn #14.
```

```text
- Gia hạn #4 thêm 2 ngày (vi phạm ngày vệ sinh với #5 bắt đầu 12-21) -> HTTP 409: {"error":"Car is booked too close to the new end date (one cleaning day is needed)"} (đơn #4 giữ nguyên 2026-12-18).
- Gia hạn #4 thêm 1 ngày (1–2 ngày, 12-19, trống 12-20) -> HTTP 200: endDate="2026-12-19", extensionCount=1, extensionFee=1200000, fee=1200000, history=[{"id":1,"bookingId":4,"oldEndDate":"2026-12-18","newEndDate":"2026-12-19","addedDays":1,"fee":1200000,"createdAt":"2026-12-18"}].
- Gia hạn #8 thêm 7 ngày (xe 800.000/ngày: 2*800.000 + 5*600.000) -> HTTP 200: endDate="2026-12-30", extensionCount=1, extensionFee=4600000, fee=4600000, history=[{"id":2,"bookingId":8,"oldEndDate":"2026-12-23","newEndDate":"2026-12-30","addedDays":7,"fee":4600000,"createdAt":"2026-12-18"}].
- Gia hạn #9 (đã gia hạn 3 lần) -> HTTP 409: {"error":"Maximum extension limit (3) reached"}
- Gia hạn #11 (trạng thái CANCELLED) -> HTTP 409: {"error":"Only BOOKED or ON_TRIP bookings can be extended"}
- Gia hạn #6 (quá hạn: endDate=2026-12-17 < TODAY=2026-12-18) -> HTTP 409: {"error":"Booking is overdue; return the car instead of extending"}
- Gia hạn #999 (không tồn tại) -> HTTP 404: {"error":"Booking not found"}
- extraDays=2.5 -> HTTP 400: {"error":"extraDays must be an integer"}
- extraDays="3" -> HTTP 400: {"error":"extraDays must be an integer"}
- extraDays=11 -> HTTP 400: {"error":"extraDays must be between 1 and 10"}
- GET /api/bookings/8 -> HTTP 200: trả booking #8 và history 1 dòng từ MySQL (bảng booking_extensions).
- Giao diện http://localhost:5173: gia hạn đơn #14 (+1 ngày -> 2026-12-24, phí 1.300.000 VND); sau khi F5 tải lại trang, bấm "Lịch sử" đơn #14 vẫn hiển thị bản ghi `1 | 2026-12-23 | 2026-12-24 | 1 ngày | 1.300.000 VND | 2026-12-18`.
```

---

## 4. Bằng chứng chạy thật – mục 4.3 (Trả xe và báo cáo)

Ghi các ca: trả trễ, vượt km, phí dịch vụ phải làm tròn xuống, trả sớm, km hoặc giờ trả sai, trả đơn chưa giao xe, trả muộn vài giờ (theo quyết định của bạn), báo cáo một tháng, báo cáo sai tham số.

```shell
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/6/return -H "Content-Type: application/json" -d "{\"kmDriven\":1029,\"returnTime\":\"09:00\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/1/return -H "Content-Type: application/json" -d "{\"kmDriven\":500,\"returnTime\":\"15:00\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/4/return -H "Content-Type: application/json" -d "{\"kmDriven\":1300,\"returnTime\":\"16:00\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings -H "Content-Type: application/json" -d "{\"carId\":1,\"customerName\":\"Test Late Hour\",\"startDate\":\"2026-12-18\",\"endDate\":\"2026-12-18\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/23/pickup
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/23/return -H "Content-Type: application/json" -d "{\"kmDriven\":100,\"returnTime\":\"18:30\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/6/return -H "Content-Type: application/json" -d "{\"kmDriven\":1029,\"returnTime\":\"09:00\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/6/extend -H "Content-Type: application/json" -d "{\"extraDays\":1}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/6/pickup
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/2/return -H "Content-Type: application/json" -d "{\"kmDriven\":100,\"returnTime\":\"10:00\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/999/return -H "Content-Type: application/json" -d "{\"kmDriven\":100,\"returnTime\":\"10:00\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/7/return -H "Content-Type: application/json" -d "{\"kmDriven\":-1,\"returnTime\":\"10:00\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/7/return -H "Content-Type: application/json" -d "{\"kmDriven\":100,\"returnTime\":\"24:00\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/7/return -H "Content-Type: application/json" -d "{\"kmDriven\":100,\"returnTime\":\"9:00\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/reports/monthly?month=2026-11"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/reports/monthly?month=2026-12"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/reports/monthly?month=2026-01"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/reports/monthly?month=2026-13"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/reports/monthly?month=11-2026"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/6/return -H "Content-Type: application/json" -d "{\"kmDriven\":2000000000,\"returnTime\":\"10:00\"}"
# Kiểm chứng cộng doanh thu tháng > 2,1 tỷ (trên dữ liệu mới nạp lại từ init.sql, trả #7 với 500000 km và #9 với 450000 km):
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/7/return -H "Content-Type: application/json" -d "{\"kmDriven\":500000,\"returnTime\":\"10:00\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" -X POST http://localhost:8080/api/bookings/9/return -H "Content-Type: application/json" -d "{\"kmDriven\":450000,\"returnTime\":\"10:00\"}"
curl.exe -s -w " | HTTP:%{http_code}\n" "http://localhost:8080/api/reports/monthly?month=2026-12"
# Trên giao diện http://localhost:5173: trả xe #7 (kmDriven=1500, returnTime="11:00") và xem báo cáo tháng 2026-12, 2026-11; kiểm tra Console sau khi thêm favicon data URI.
```

```text
- Trả xe #6 (trễ 1 ngày, vượt 29 km, làm tròn xuống serviceFee: 4% * 5.616.000 = 224.640 -> 224.000) -> HTTP 200: lateFee=1500000, extraKmFee=116000, serviceFee=224000, totalAmount=5840000, status="RETURNED", returnedDate="2026-12-18", returnTime="09:00".
- Trả sớm #1 (endDate=2026-12-20, trả ngày 2026-12-18) -> HTTP 200: lateFee=0, extraKmFee=0, serviceFee=84000, totalAmount=2184000, status="RETURNED".
- Trả đơn đã gia hạn #4 (5 ngày -> 1250 km miễn phí, chạy 1300 km -> vượt 50 km) -> HTTP 200: rentalFee=4800000, extensionFee=1200000, lateFee=0, extraKmFee=200000, serviceFee=248000, totalAmount=6448000.
- Trả muộn vài giờ đúng ngày endDate theo quy tắc tự quyết (#23, 2026-12-18..2026-12-18, dailyRate=700.000, kmDriven=100, returnTime="18:30") -> HTTP 200: lateFee=1050000 (tính 1 ngày trễ = 150% * 700.000), extraKmFee=0, serviceFee=70000, totalAmount=1820000.
- Trả lại #6 / gia hạn #6 / giao xe #6 sau RETURNED -> đều HTTP 409.
- Trả #2 (đang BOOKED, chưa giao xe) -> HTTP 409: {"error":"Only ON_TRIP bookings can be returned"}
- Trả #999 (không tồn tại) -> HTTP 404: {"error":"Booking not found"}
- kmDriven=-1 -> HTTP 400: {"error":"kmDriven cannot be negative"}
- returnTime="24:00" / "9:00" -> HTTP 400: {"error":"returnTime must be HH:mm between 00:00 and 23:59"}
- Kiểm tra chức năng có sẵn POST /api/bookings tạo đơn carId=3 ngày 2026-12-21 (sát #12 ngày 12-22) -> HTTP 409: {"error":"Car is booked too close to this period (one cleaning day is needed)"}
- Báo cáo tháng 2026-11 -> HTTP 200: SEDAN (2 đơn, 6.812.000), SUV (1 đơn, 10.608.000), MPV (1 đơn, 2.496.000), totalBookings=4, totalRevenue=19.916.000 (đơn #18 trả 2026-12-01 được tính vào tháng 12, không tính vào tháng 11).
- Báo cáo tháng 2026-12 (sau khi trả #6, #1, #4, #23) -> HTTP 200: SEDAN (3 đơn, 7.904.000), SUV (3 đơn, 17.176.000), MPV (1 đơn, 8.580.000), totalBookings=7, totalRevenue=33.660.000.
- Báo cáo tháng 2026-01 (không có đơn) -> HTTP 200: đủ 3 loại SEDAN, SUV, MPV với giá trị 0.
- Báo cáo tháng 2026-13 và 11-2026 -> HTTP 400: {"error":"month must be in YYYY-MM format"}
- Trả xe #6 với kmDriven=2000000000 (vượt giới hạn 32-bit int) -> HTTP 400: {"error":"Calculated fee or totalAmount exceeds integer limit"} (không tràn sang phí âm).
- Kiểm chứng báo cáo tháng tổng doanh thu > 2,1 tỷ (kiểu long): trả #7 (500.000 km -> totalAmount=2.083.952.000) và #9 (450.000 km -> totalAmount=1.875.640.000), GET /api/reports/monthly?month=2026-12 -> HTTP 200: MPV revenue=3968172000, totalRevenue=3976960000 (không tràn int).
- Giao diện http://localhost:5173: trả xe #7 (1500 km, 11:00) hiển thị "Đã trả xe", Tổng 10.192.000 VND, báo cáo 2026-12 tự cập nhật lên 8 đơn / 43.852.000 VND; xem báo cáo 2026-11 hiển thị 4 đơn / 19.916.000 VND; Console trình duyệt và Network tab 0 lỗi đỏ (đã hết 404 favicon.ico).
```

---

## 5. Phản biện mã agent – mục 4.4 (`sample-agent.diff`)

| STT | Đoạn mã lỗi                                                                                                           | Hậu quả khi chạy thật (ví dụ bằng dữ liệu mẫu)                                                                                                                                                                                                                                                                                                                                                                | Cách sửa đúng                                                                                                                     |
| --- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `BookingService.pickUpCar`: `long daysSinceStart = ChronoUnit.DAYS.between(today, booking.getStartDate());`           | Tính ngược dấu `startDate - TODAY` thay vì `TODAY - startDate`, nên cho phép giao xe đặt cho ngày mai (chưa tới ngày nhận) và chặn nhầm đơn bắt đầu từ hôm qua. VD (`TODAY = 2026-12-18`): đơn `#2` (`BOOKED`, `startDate = 2026-12-19`) được giao xe (`200`) thay vì bị chặn `409`; đơn `#3` (`BOOKED`, `startDate = 2026-12-17`) bị chặn `409` thay vì cho giao xe (`200`).                                 | Đổi thứ tự tham số thành `ChronoUnit.DAYS.between(booking.getStartDate(), today)` để kiểm tra đúng `0 <= TODAY - startDate <= 1`. |
| 2   | `BookingService.extendBooking`: `Booking booking = bookingRepository.findById(bookingId).get();`                      | Gọi `.get()` trực tiếp trên `Optional` nên khi gia hạn mã đơn không tồn tại sẽ ném `NoSuchElementException` và trả HTTP `500 Internal Server Error` thay vì `404`. VD: gọi `POST /api/bookings/999/extend` với `{"extraDays": 2}` (dữ liệu mẫu chỉ có `#1..#22`) sẽ trả `500` thay vì `404 { "error": "Booking not found" }`.                                                                                 | Thay bằng `Booking booking = findBooking(bookingId);` để ném `ApiException(HttpStatus.NOT_FOUND, "Booking not found")` (`404`).   |
| 3   | `BookingService.calculateExtensionFee`: `fee += (int) Math.round(dailyRate * percentForAddedDay(addedDays) / 100.0);` | Truyền `addedDays` (tổng số ngày thêm) thay vì biến chạy `day` (`1..addedDays`) vào `percentForAddedDay(...)`, khiến khi gia hạn từ 3 ngày trở lên thì cả 2 ngày đầu cũng bị tính `75%` thay vì `100%`. VD: đơn `#8` (xe #6 giá `800.000/ngày`) gia hạn `extraDays = 7`, phí đúng là `2 × 800.000 + 5 × 600.000 = 4.600.000` VND nhưng mã lỗi tính thành `7 × 600.000 = 4.200.000` VND (thiếu `400.000` VND). | Đổi thành `percentForAddedDay(day)` để 2 ngày thêm đầu tiên tính `100%` và từ ngày thứ 3 tính `75%`.                              |

---

## 6. Git, phạm vi sửa và build (mục 4.5)

Dán kết quả `git log --oneline`, `git diff --stat <commit đầu> HEAD`, `git status` và `npm run build` (trong `frontend/`). Ghi 1–2 câu nhận xét: có tệp nào bị sửa ngoài phạm vi không.

```text
=== git log --oneline (trước commit chốt submission.md) ===
cd6021f fix: polish responsive layout, action panel, empty state, and banner UX
10758e2 docs: fill GitHub repo link and latest git log in submission.md
bf3dd2d changejavaversion
2523d50 docs: update submission evidence and diff stat after fixes
2329a85 fix: resolve favicon 404, overflow guards, extension rule, and spec typo
79e7101 first commit
2556829 docs: complete submission evidence and agent diff review
fa56615 feat: implement car return billing, late-hour rule, and monthly report
58b2dbf feat: implement booking extension fees, history table, and UI
b203e34 feat: fix pagination, add carType filter and car pickup
57039f6 docs: add project conventions, spec, and implementation plan
395ab99 chore: add unmodified starter-kit

=== git diff --stat 395ab99 HEAD (toàn bộ thay đổi so với starter-kit gốc) ===
 README.md                                          |   1 +
 cargo-rental/AGENTS.md                             |  35 ++
 .../com/cargo/controller/BookingController.java    |  33 +-
 .../com/cargo/controller/ReportController.java     |  23 ++
 .../java/com/cargo/dto/ExtendBookingRequest.java   |  10 +
 .../java/com/cargo/dto/ReturnBookingRequest.java   |  14 +
 .../java/com/cargo/model/BookingExtension.java     |  51 +++
 .../repository/BookingExtensionRepository.java     |   9 +
 .../java/com/cargo/service/BookingService.java     | 285 ++++++++++++++-
 cargo-rental/docs/plan.md                          |  50 +++
 cargo-rental/docs/spec.md                          | 108 ++++++
 cargo-rental/frontend/index.html                   |   1 +
 cargo-rental/frontend/src/App.jsx                  | 406 +++++++++++++++++++--
 cargo-rental/frontend/src/api/bookingsApi.js       |  41 ++-
 cargo-rental/frontend/src/styles.css               |  77 +++-
 submission.md                                      | 180 ++++++++-
 16 files changed, 1267 insertions(+), 57 deletions(-)

=== npm run build (trong cargo-rental/frontend/) ===
> cargo-frontend@1.0.0 build
> vite build

vite v5.4.21 building for production...
transforming...
✓ 32 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   0.45 kB │ gzip:  0.30 kB
dist/assets/index-Cd8OtGYH.css    2.30 kB │ gzip:  0.86 kB
dist/assets/index-D5iyWXrg.js   154.74 kB │ gzip: 49.62 kB
✓ built in 393ms

=== git status (sau khi commit submission.md) ===
nothing to commit, working tree clean

Nhận xét phạm vi sửa: Không có tệp mã nguồn nào bị sửa ngoài phạm vi yêu cầu (sample-agent.diff và database/init.sql giữ nguyên bản gốc; chỉ có thêm README.md từ lúc khởi tạo repo và submission.md là phiếu nộp bài). Tệp .env và các thư mục build/, .gradle/, node_modules/, dist/ đều được bỏ qua qua .gitignore và không bị commit.
```
