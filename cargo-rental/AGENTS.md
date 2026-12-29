# Quy ước dự án `cargo-rental` (AGENTS.md)

Tài liệu quy ước dành cho AI agent và lập trình viên khi làm việc trên dự án `cargo-rental` (Java 17 + Spring Boot 3 + MySQL + React/Vite).

## 1. Kiến trúc và phạm vi mã nguồn
- **Backend (`cargo-rental/backend/`)**: Java 17, Spring Boot 3.3.5, Spring Web, Spring Data JPA, MySQL.
  - `controller/`: chỉ nhận tham số HTTP, gọi `service`, trả về JSON (`Map` hoặc DTO) và mã HTTP phù hợp. Không viết logic nghiệp vụ trong controller.
  - `service/`: chứa toàn bộ logic kiểm tra dữ liệu, quy tắc nghiệp vụ, tính phí và transaction (`@Transactional`).
  - `model/`, `repository/`: ánh xạ bảng MySQL (`cars`, `bookings`, `booking_extensions`). Không dùng tên tiếng Việt cho tên tệp, lớp, biến, hàm, bảng, cột.
  - `dto/`, `exception/`: dùng `ApiException(HttpStatus, message)` để trả lỗi đồng nhất `{ "error": "..." }` qua `GlobalExceptionHandler`.
- **Frontend (`cargo-rental/frontend/`)**: React 18 + Vite.
  - Mọi lời gọi API đi qua `src/api/bookingsApi.js` và hàm `parseResponse`.
  - Giao diện hiển thị tiếng Việt, tiền định dạng số nguyên VND (`toLocaleString("vi-VN") + " VND"`).

## 2. Quy tắc dữ liệu và thời gian (BẮT BUỘC KIỂM CHỨNG)
- **Ngày hệ thống**: luôn lấy từ `bookingService.getToday()` (đọc từ `CARGO_TODAY` trong `cargo-rental/.env`, mặc định `2026-12-18`). **Cấm** dùng `LocalDate.now()`, `new Date()`, `System.currentTimeMillis()`, hay `CURDATE()` trong logic nghiệp vụ.
- **Tiền tệ**: mọi khoản tiền (`dailyRate`, `rentalFee`, `extensionFee`, `lateFee`, `extraKmFee`, `serviceFee`, `totalAmount`) là **số nguyên VND (`int`)**. Khi nhân phần trăm (75%, 150%, 4%), dùng phép toán số nguyên hoặc `Math.round` / làm tròn xuống theo đúng đặc tả, tránh sai số số thực dấu phẩy động.
- **Kiểm tra dữ liệu JSON nghiêm ngặt**: các trường số nguyên bắt buộc như `extraDays`, `kmDriven` nhận qua `JsonNode` (hoặc kiểm tra kiểu JSON tường minh) để phân biệt và trả `400` với giá trị chuỗi (`"3"`), số thực (`2.5`), `null`, hoặc thiếu trường.
- **Mã lỗi HTTP thống nhất**:
  - `400 Bad Request`: dữ liệu đầu vào thiếu, sai định dạng, ngoài miền hợp lệ (`page`, `size`, `status`, `carType`, `extraDays`, `kmDriven`, `returnTime`, `month`).
  - `404 Not Found`: không tìm thấy `carId` hoặc `bookingId`.
  - `409 Conflict`: vi phạm trạng thái đơn (`BOOKED`, `ON_TRIP`, `RETURNED`, `CANCELLED`), quá hạn, vượt số lần gia hạn, sai ngày giao xe, hoặc vi phạm ngày vệ sinh xe.

## 3. Ràng buộc an toàn và tệp KHÔNG ĐƯỢC SỬA
- **Không sửa** `cargo-rental/database/init.sql` (CSDL phải chạy đúng với `init.sql` gốc; bảng mới như `booking_extensions` tạo tự động qua JPA Entity với `spring.jpa.hibernate.ddl-auto=update`).
- **Không sửa** `sample-agent.diff` ở thư mục gốc bài làm.
- **Không sửa** giá trị `CARGO_TODAY=2026-12-18` trong `.env` / `.env.example`.
- **Không sửa cứng (hardcode)** ID đơn, ID xe, ngày cụ thể hay số tiền mẫu trong code nghiệp vụ (mã phải chạy đúng trên mọi bộ dữ liệu khác có cùng cấu trúc bảng).
- **Không làm hỏng chức năng có sẵn**: `GET /api/health`, `GET /api/cars`, `POST /api/bookings` (chặn trùng/sát lịch), lọc `status`.
- **Không commit** `.env`, `backend/build/`, `backend/.gradle/`, `frontend/node_modules/`, `frontend/dist/`.

## 4. Lệnh kiểm chứng bắt buộc
- Chạy Backend: từ `cargo-rental/backend/`, chạy `.\gradlew.bat bootRun` (Windows) hoặc `./gradlew bootRun` (macOS).
- Build Frontend: từ `cargo-rental/frontend/`, chạy `npm run build` (phải 0 lỗi).
- Kiểm tra API: gọi trực tiếp `http://localhost:8080/api/...` bằng `curl.exe` sau khi nạp lại `database/init.sql` và kiểm tra trên trình duyệt tại `http://localhost:5173`.
