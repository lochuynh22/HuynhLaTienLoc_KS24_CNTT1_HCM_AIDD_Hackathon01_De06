# Kế hoạch triển khai theo từng bước (Plan)

Mỗi bước triển khai trọn vẹn Backend + MySQL + Frontend và được kiểm chứng trước khi chuyển sang bước tiếp theo và tạo commit theo tiến độ.

## Bước 1: Phân trang, lọc theo loại xe và giao xe (Mục 4.1)
- **Tệp dự kiến sửa**:
  - `backend/src/main/java/com/cargo/controller/BookingController.java`: nhận `carType`, `page` (String), `size` (String); thêm `POST /api/bookings/{id}/pickup`.
  - `backend/src/main/java/com/cargo/service/BookingService.java`: sửa lỗi off-by-one phân trang (`(page - 1) * size`), validate `page >= 1` (không giới hạn trên), `size` trong `1..50`, `carType` hợp lệ; thêm `pickUpCar(id)` với điều kiện `BOOKED` và `0 <= TODAY - startDate <= 1`.
  - `frontend/src/api/bookingsApi.js` & `frontend/src/App.jsx`: thêm bộ lọc `carType` và nút `Giao xe` cho đơn `BOOKED`.
- **Cách kiểm**:
  - `GET /api/bookings?page=1&size=5` -> trả đơn `#1..#5`; `GET /api/bookings?page=5&size=5` -> trả `#21, #22`; `GET /api/bookings?page=9999&size=5` -> `200` rỗng; `page=0`, `size=51`, `carType=TRUCK` -> `400`.
  - `GET /api/bookings?status=BOOKED&carType=SUV&page=1&size=5` -> kết hợp lọc đúng.
  - `POST /api/bookings/1/pickup` & `/3/pickup` -> `200` (`ON_TRIP`); `/2/pickup`, `/10/pickup`, `/4/pickup` -> `409`; `/999/pickup` -> `404`.
- **Commit mục tiêu**: `feat: fix pagination, add carType filter and car pickup`

## Bước 2: Gia hạn có phí và lịch sử MySQL (Mục 4.2)
- **Tệp dự kiến thêm/sửa**:
  - `backend/src/main/java/com/cargo/model/BookingExtension.java` (Entity bảng `booking_extensions`).
  - `backend/src/main/java/com/cargo/repository/BookingExtensionRepository.java`.
  - `backend/src/main/java/com/cargo/dto/ExtendBookingRequest.java` (dùng `JsonNode extraDays`).
  - `backend/src/main/java/com/cargo/controller/BookingController.java`: thêm `GET /api/bookings/{id}` và `POST /api/bookings/{id}/extend`.
  - `backend/src/main/java/com/cargo/service/BookingService.java`: triển khai `extendBooking` (validate số nguyên `1..10`, trạng thái `BOOKED`/`ON_TRIP`, chưa quá hạn `endDate >= TODAY`, `extensionCount < 3`, còn ngày vệ sinh với các đơn giữ xe khác của cùng xe, tính phí 100% 2 ngày đầu và 75% từ ngày thứ 3, lưu `booking_extensions`) và `getBookingDetail`.
  - `frontend/src/api/bookingsApi.js`, `frontend/src/App.jsx`, `frontend/src/styles.css`: thêm nút `Gia hạn`, form nhập số ngày thêm và khu vực xem lịch sử gia hạn.
- **Cách kiểm**:
  - Gia hạn `#4` thêm `1` ngày -> `200` (phí `1.200.000`, `endDate = 2026-12-19`), thêm `2` ngày -> `409` (vi phạm ngày vệ sinh với `#5`).
  - Gia hạn `#8` thêm `7` ngày -> `200` (`fee = 4.600.000`).
  - Gia hạn `#9` (đã 3 lần) -> `409`; `#11` (CANCELLED) -> `409`; `#6` (quá hạn `12-17`) -> `409`; `#999` -> `404`; `extraDays = 2.5` hoặc `"3"` hoặc `11` -> `400`.
  - Tải lại trang trên trình duyệt, bấm xem lịch sử đơn vừa gia hạn vẫn hiển thị bản ghi từ MySQL.
- **Commit mục tiêu**: `feat: implement booking extension fees, history table, and UI`

## Bước 3: Trả xe, phí dịch vụ, quy tắc tự quyết và báo cáo tháng (Mục 4.3)
- **Tệp dự kiến thêm/sửa**:
  - `backend/src/main/java/com/cargo/dto/ReturnBookingRequest.java` (dùng `JsonNode kmDriven` và `JsonNode returnTime` hoặc `String` kiểm tra nghiêm ngặt).
  - `backend/src/main/java/com/cargo/controller/BookingController.java`: thêm `POST /api/bookings/{id}/return`.
  - `backend/src/main/java/com/cargo/controller/ReportController.java`: thêm `GET /api/reports/monthly`.
  - `backend/src/main/java/com/cargo/service/BookingService.java`: triển khai `returnBooking` (đúng công thức phí trễ, vượt km, phí dịch vụ 4% làm tròn xuống hàng nghìn, và quy tắc tự quyết trả muộn sau `18:00` đúng `endDate`) và `getMonthlyReport(month)`.
  - `frontend/src/api/bookingsApi.js`, `frontend/src/App.jsx`, `frontend/src/styles.css`: thêm nút/form `Trả xe`, hiển thị chi tiết khoản phí đơn đã trả và bảng `Báo cáo tháng`.
- **Cách kiểm**:
  - Trả `#6` (`kmDriven=1029`, `returnTime="09:00"`) -> `lateFee=1.500.000`, `extraKmFee=116.000`, `serviceFee=224.000`, `totalAmount=5.840.000`.
  - Trả `#4` (`kmDriven=900`, `returnTime="18:30"`, đúng `endDate=2026-12-18` sau `18:00`) -> áp dụng quy tắc tự quyết: `lateFee=1.800.000`, `serviceFee=264.000`, `totalAmount=6.864.000`.
  - Kiểm tra ca trả sớm, ca lỗi (`kmDriven=-1`, `returnTime="25:00"`, trả đơn `BOOKED`, trả lại đơn `RETURNED`, gia hạn/giao xe đơn `RETURNED`).
  - `GET /api/reports/monthly?month=2026-11` và `2026-12` -> khớp số đơn và tổng doanh thu từng loại `SEDAN`, `SUV`, `MPV`; `month=2026-13` -> `400`.
  - Chạy `npm run build` ở `frontend/`, kiểm tra console trình duyệt không có lỗi đỏ.
- **Commit mục tiêu**: `feat: implement car return billing, late-hour rule, and monthly report`

## Bước 4: Phản biện `sample-agent.diff`, kiểm chứng tổng thể và hoàn thiện `submission.md`
- Kiểm tra `sample-agent.diff` không bị sửa, điền đủ 3 lỗi vào bảng mục 5 của `submission.md`.
- Nạp lại `database/init.sql` gốc, chạy thật toàn bộ các ca thành công và ca lỗi trên Backend + Frontend, ghi kết quả thật vào `submission.md`.
- Kiểm tra `git log --oneline`, `git diff --stat <commit đầu> HEAD`, `git status` sạch và không lộ `.env`/thư mục build.
- **Commit mục tiêu**: `docs: complete submission evidence and agent diff review`
