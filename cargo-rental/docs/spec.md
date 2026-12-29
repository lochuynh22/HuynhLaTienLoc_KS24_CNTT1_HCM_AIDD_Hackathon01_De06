# Đặc tả kỹ thuật hệ thống `cargo-rental` (Đề 06)

## 1. Quy ước nền và khái niệm chung
- `TODAY`: ngày hệ thống đọc từ `CARGO_TODAY` (`2026-12-18`).
- Số ngày thuê của đơn: `rentalDays = (endDate - startDate) + 1` (tính cả ngày nhận và ngày trả).
- Tiền thuê gốc: `rentalFee = rentalDays * car.dailyRate`.
- Đơn giữ xe: chỉ các đơn có trạng thái `BOOKED` hoặc `ON_TRIP`. Đơn `RETURNED` và `CANCELLED` không giữ xe.
- Ngày vệ sinh xe: hai đơn giữ cùng một xe phải cách nhau ít nhất 1 ngày trống (tức `startA > endB + 1` hoặc `startB > endA + 1`).
- Tiền tính bằng số nguyên VND. Lỗi trả về `{ "error": "..." }` với HTTP `400`, `404`, `409`.

---

## 2. Phạm vi KHÔNG LÀM
- Không sửa `database/init.sql`, không chỉnh sửa `sample-agent.diff`, không thay đổi `CARGO_TODAY`.
- Không làm chức năng đăng nhập/phân quyền, thanh toán online, sửa/huỷ đơn, hay CRUD xe mới.
- Không thêm bộ lọc tìm theo tên khách, sắp xếp tuỳ biến, hoặc xuất file Excel/PDF.
- Không cài thêm thư viện ngoài không cần thiết ở cả Backend (`build.gradle`) và Frontend (`package.json`).

---

## 3. Yêu cầu chi tiết từng chức năng & Trường hợp biên

### 3.1. Sửa lỗi phân trang, lọc theo loại xe và giao xe
1. **Danh sách đơn (`GET /api/bookings`)**
   - Tham số query: `status` (tuỳ chọn), `carType` (tuỳ chọn), `page` (mặc định `"1"`), `size` (mặc định `"10"`).
   - **Kiểm tra đầu vào (`400`)**:
     - `page`: phải là chuỗi số nguyên `>= 1` (nếu `< 1`, `0`, âm, chữ, số thập phân -> `400`). Không giới hạn trên.
     - `size`: phải là chuỗi số nguyên trong `[1, 50]` (nếu `< 1`, `> 50`, chữ, số thập phân -> `400`).
     - `status`: nếu truyền khác rỗng thì phải thuộc `{BOOKED, ON_TRIP, RETURNED, CANCELLED}` -> sai trả `400`.
     - `carType`: nếu truyền khác rỗng thì phải thuộc `{SEDAN, SUV, MPV}` -> sai trả `400`.
   - **Phân trang & kết hợp lọc**:
     - Sắp xếp tăng dần theo `id`, lọc đồng thời theo `status` (nếu có) và `carType` (nếu có).
     - `totalItems`: tổng số đơn sau khi lọc; `totalPages = (totalItems + size - 1) / size` (bằng `0` nếu `totalItems == 0`).
     - Trang `p` (bắt đầu từ `1`) trả các phần tử ở vị trí 1-based từ `(p - 1) * size + 1` đến `min(p * size, totalItems)`.
     - Nếu `p > totalPages` (VD: `page=9999&size=5` hoặc `totalItems == 0`): trả HTTP `200` với `bookings: []`.
2. **Giao xe (`POST /api/bookings/{id}/pickup`)**
   - `id` không tồn tại -> `404`.
   - Trạng thái đơn khác `BOOKED` (`ON_TRIP`, `RETURNED`, `CANCELLED`) -> `409`.
   - Ngày giao hợp lệ: `0 <= (TODAY - startDate) <= 1` (giao vào đúng `startDate` hoặc ngày ngay sau `startDate`). Sớm hơn (`TODAY < startDate`) hoặc muộn hơn (`TODAY - startDate > 1`) -> `409`.
   - Hợp lệ: đổi trạng thái thành `ON_TRIP`, lưu DB, trả HTTP `200` với `{ "booking": ... }`.
3. **Giao diện**: thêm dropdown lọc `carType` (`Tất cả loại xe`, `SEDAN`, `SUV`, `MPV`) cạnh dropdown `status`, và nút `Giao xe` trên mỗi dòng đơn `BOOKED`.

### 3.2. Thuê thêm ngày (gia hạn) có phí và lịch sử
1. **API gia hạn (`POST /api/bookings/{id}/extend`)** và **API xem chi tiết & lịch sử (`GET /api/bookings/{id}`)**
   - Body gia hạn: `{ "extraDays": <int> }`.
   - **Kiểm tra đầu vào (`400`)**: thiếu body, JSON lỗi, thiếu `extraDays`, `extraDays` không phải số nguyên JSON (VD `2.5`, `"3"`, `true`, `null`), hoặc `extraDays < 1` hoặc `extraDays > 10` -> `400`.
   - **Kiểm tra tồn tại (`404`)**: không tìm thấy đơn `id` -> `404`.
   - **Kiểm tra nghiệp vụ (`409`)**:
     - Trạng thái đơn phải là `BOOKED` hoặc `ON_TRIP`. Đơn `RETURNED` hoặc `CANCELLED` -> `409`.
     - Đơn đã trễ hạn trả (`endDate < TODAY`) -> `409` (yêu cầu trả xe, không cho gia hạn). Nếu `endDate == TODAY` -> chưa trễ, vẫn gia hạn được.
     - Đã gia hạn đủ `3` lần (`extensionCount >= 3`) -> `409`.
     - Kiểm tra ngày vệ sinh: với `newEndDate = endDate + extraDays`, nếu cùng xe có đơn khác đang giữ xe (`BOOKED` hoặc `ON_TRIP`, khác `id` hiện tại) mà khoảng `[startDate, newEndDate]` không còn ít nhất 1 ngày trống với đơn đó (kể cả trường hợp đơn kia bắt đầu vào `newEndDate + 1`) -> `409`, giữ nguyên dữ liệu đơn.
   - **Tính phí gia hạn (riêng cho từng lần)**:
     - 2 ngày thêm đầu tiên (`day = 1, 2`): `100% * dailyRate` mỗi ngày.
     - Từ ngày thêm thứ 3 trở đi (`day >= 3`): `75% * dailyRate` mỗi ngày (số nguyên VND).
   - **Cập nhật và lưu lịch sử MySQL**:
     - Bảng `booking_extensions` (JPA `BookingExtension`): `id`, `booking_id`, `old_end_date`, `new_end_date`, `added_days`, `fee`, `created_at` (lưu `TODAY`).
     - Cập nhật `booking`: `endDate = newEndDate`, `extensionCount += 1`, `extensionFee += fee`.
     - Response `POST /api/bookings/{id}/extend`: `{ "booking": ..., "fee": fee, "history": [...] }`.
     - Response `GET /api/bookings/{id}`: `{ "booking": ..., "history": [...] }` (sắp xếp theo `id` tăng dần).
2. **Giao diện**:
   - Nút `Gia hạn` trên đơn `BOOKED` / `ON_TRIP`, cho nhập `extraDays` và gọi API gia hạn.
   - Nút / khu vực xem lịch sử gia hạn cho mỗi đơn (tải từ `GET /api/bookings/{id}` để sau khi tải lại trang vẫn xem được toàn bộ lịch sử từ MySQL).

### 3.3. Trả xe, tính phí dịch vụ, quy tắc tự quyết và báo cáo tháng
1. **API trả xe (`POST /api/bookings/{id}/return`)**
   - Body: `{ "kmDriven": <int >= 0>, "returnTime": "HH:mm" }`.
   - **Kiểm tra đầu vào (`400`)**:
     - Thiếu body / JSON lỗi -> `400`.
     - `kmDriven`: bắt buộc là số nguyên JSON `>= 0` (thiếu, âm, số thực, chuỗi `"600"` -> `400`).
     - `returnTime`: bắt buộc là chuỗi đúng định dạng `HH:mm` từ `00:00` đến `23:59` (`^([01]\d|2[0-3]):[0-5]\d$`). Thiếu, sai định dạng (`"9:00"`, `"24:00"`, `"12:60"`) -> `400`.
   - **Kiểm tra tồn tại & trạng thái (`404`, `409`)**:
     - Không tìm thấy đơn `id` -> `404`.
     - Trạng thái khác `ON_TRIP` (`BOOKED`, `RETURNED`, `CANCELLED`) -> `409`.
   - **Công thức tính tiền**:
     - `lateDays`:
       - Nếu `TODAY > endDate`: `lateDays = TODAY - endDate` (không xét `returnTime`).
       - Nếu `TODAY < endDate`: `lateDays = 0` (không hoàn tiền thuê).
       - Nếu `TODAY == endDate`: áp dụng **Quy tắc tự quyết** ở mục 3.3 phần 2 bên dưới.
     - `lateFee = lateDays * (dailyRate * 150 / 100)`.
     - `rentalDays = (endDate - startDate) + 1` (theo `endDate` hiện tại sau gia hạn).
     - `freeKm = rentalDays * 250`.
     - `extraKmFee = max(0, kmDriven - freeKm) * 4000`.
     - `subtotal = rentalFee + extensionFee + lateFee + extraKmFee`.
     - `serviceFee = floor(subtotal * 4% / 1000) * 1000` (làm tròn xuống hàng nghìn bằng phép chia nguyên `((subtotal * 4) / 100_000) * 1_000`).
     - `totalAmount = subtotal + serviceFee`.
   - **Lưu & phản hồi**:
     - Ghi vào đơn: `lateFee`, `kmDriven`, `extraKmFee`, `serviceFee`, `totalAmount`, `returnTime`, `returnedDate = TODAY`, `status = RETURNED`.
     - Trả HTTP `200` với `{ "booking": ... }`.
     - Sau khi `RETURNED`, đơn không gia hạn được (`409`) và không giao xe được (`409`).

2. **Quy tắc tự quyết: Khách trả xe đúng ngày `endDate` nhưng sau `18:00` (muộn vài giờ)**
   - **Câu hỏi**: Khi khách trả xe đúng ngày kết thúc (`TODAY == endDate`) nhưng sau hạn `18:00` (`returnTime` từ `18:01` đến `23:59`), hệ thống có tính thêm ngày trễ hay tính phí thế nào?
   - **Quyết định**: Không cộng thêm ngày vào kỳ thuê (số ngày thuê để tính `freeKm = rentalDays * 250` giữ nguyên theo `startDate..endDate`), nhưng **tính là trễ 1 ngày (`lateDays = 1`)** khi `TODAY == endDate` và `returnTime > "18:00"`, do đó `lateFee = 1 * 150% * dailyRate`. Nếu trả từ `18:00` trở về trước (`returnTime <= "18:00"`) thì `lateDays = 0`, `lateFee = 0`.
   - **Lý do**:
     1. Đề bài quy định hạn trả xe là `18:00` ngày `endDate` và đơn vị tính phí trễ của hệ thống là theo ngày (`lateFee = số ngày trễ × 150% giá ngày`), bảng `bookings` không có cột phụ phí theo giờ riêng.
     2. Trả từ `18:01` trở đi làm quá giờ bàn giao, ảnh hưởng khâu kiểm tra và vệ sinh xe chuẩn bị cho ngày trống kế tiếp; quy đổi thành 1 ngày trễ giữ kết quả là số nguyên VND, công thức nhất quán, và khớp với dữ liệu mẫu (đơn `#21` trả đúng `18:00` có `late_fee = 0`).
   - **Ca kiểm (Test case)**:
     - Với `TODAY = 2026-12-18`, đơn `#4` (Toyota Fortuner, `dailyRate = 1.200.000`, `2026-12-15` -> `2026-12-18`, `rentalFee = 4.800.000`, `extensionFee = 0`, `status = ON_TRIP`), gọi `POST /api/bookings/4/return` với `{"kmDriven": 900, "returnTime": "18:30"}`:
     - Kỳ vọng: `lateDays = 1` -> `lateFee = 1.800.000`, `freeKm = 4 * 250 = 1000` -> `extraKmFee = 0`, `subtotal = 6.600.000`, `serviceFee = 264.000`, `totalAmount = 6.864.000`, `status = RETURNED`, `returnedDate = 2026-12-18`, `returnTime = "18:30"`.

3. **Báo cáo tháng (`GET /api/reports/monthly?month=YYYY-MM`)**
   - Tham số `month` bắt buộc, định dạng `YYYY-MM` với tháng `01..12`. Thiếu hoặc sai (VD `2026-13`, `11-2026`) -> `400`.
   - Chỉ đếm đơn `RETURNED` có `returnedDate` thuộc tháng `month` (không xét `endDate`).
   - Trả về danh sách đủ 3 loại `SEDAN`, `SUV`, `MPV` (mỗi loại gồm `carType`, `bookingCount`, `revenue`, mặc định `0` nếu không có đơn) cùng `month`, `totalBookings`, `totalRevenue`.
4. **Giao diện**:
   - Nút `Trả xe` trên dòng `ON_TRIP` với biểu mẫu nhập `kmDriven`, `returnTime` và hiển thị chi tiết các khoản phí sau trả.
   - Khu vực `Báo cáo tháng`: chọn `month` (`YYYY-MM`), bấm xem báo cáo, hiển thị bảng theo từng loại xe (`SEDAN`, `SUV`, `MPV`) và tổng cả tháng.
