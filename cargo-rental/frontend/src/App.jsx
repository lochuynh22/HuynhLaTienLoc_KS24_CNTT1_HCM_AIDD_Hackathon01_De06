import { useEffect, useState } from "react";
import {
  createBooking,
  extendBooking,
  fetchBookingDetail,
  fetchBookings,
  fetchCars,
  fetchHealth,
  pickUpBooking,
} from "./api/bookingsApi";

const INITIAL_FORM = {
  carId: "1",
  customerName: "",
  startDate: "2026-12-28",
  endDate: "2026-12-29",
};

const STATUS_LABELS = {
  BOOKED: "Đã đặt",
  ON_TRIP: "Đang thuê",
  RETURNED: "Đã trả xe",
  CANCELLED: "Đã huỷ",
};

const CAR_TYPES = ["SEDAN", "SUV", "MPV"];

const PAGE_SIZE = 5;

const money = (value) => `${Number(value || 0).toLocaleString("vi-VN")} VND`;

export default function App() {
  const [today, setToday] = useState("...");
  const [cars, setCars] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [pageInfo, setPageInfo] = useState({ page: 1, totalPages: 0, totalItems: 0 });
  const [form, setForm] = useState(INITIAL_FORM);
  const [filters, setFilters] = useState({ status: "", carType: "", page: 1 });
  const [banner, setBanner] = useState(null);
  const [extendingId, setExtendingId] = useState(null);
  const [extraDaysInput, setExtraDaysInput] = useState("1");
  const [historyModal, setHistoryModal] = useState(null);

  async function refreshList(nextFilters = filters) {
    try {
      const [healthData, listData] = await Promise.all([
        fetchHealth(),
        fetchBookings({ ...nextFilters, size: PAGE_SIZE }),
      ]);
      setToday(healthData.today);
      setBookings(listData.bookings);
      setPageInfo({ page: listData.page, totalPages: listData.totalPages, totalItems: listData.totalItems });
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  useEffect(() => {
    refreshList();
    fetchCars()
      .then((data) => setCars(data.cars))
      .catch((err) => setBanner({ type: "err", text: err.message }));
  }, []);

  async function handleCreate(event) {
    event.preventDefault();
    try {
      const data = await createBooking({ ...form, carId: Number(form.carId) });
      setBanner({ type: "ok", text: `Đã tạo đơn #${data.booking.id}` });
      setForm(INITIAL_FORM);
      await refreshList();
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  function changeFilter(field, value) {
    const next = { ...filters, [field]: value, page: 1 };
    setFilters(next);
    refreshList(next);
  }

  function goToPage(page) {
    const next = { ...filters, page };
    setFilters(next);
    refreshList(next);
  }

  async function handlePickUp(bookingId) {
    try {
      await pickUpBooking(bookingId);
      setBanner({ type: "ok", text: `Đã giao xe cho đơn #${bookingId}` });
      await refreshList();
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  async function handleExtendSubmit(event, bookingId) {
    event.preventDefault();
    const parsed = Number(extraDaysInput);
    if (!Number.isInteger(parsed)) {
      setBanner({ type: "err", text: "Số ngày gia hạn phải là số nguyên từ 1 đến 10" });
      return;
    }
    try {
      const data = await extendBooking(bookingId, parsed);
      setBanner({
        type: "ok",
        text: `Đã gia hạn đơn #${bookingId}, phí lần này: ${money(data.fee)}`,
      });
      setExtendingId(null);
      setHistoryModal({ booking: data.booking, history: data.history });
      await refreshList();
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  async function handleViewHistory(bookingId) {
    try {
      const data = await fetchBookingDetail(bookingId);
      setHistoryModal({ booking: data.booking, history: data.history });
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  return (
    <div>
      <h1>CarGo</h1>
      <div className="meta">Quản lý thuê xe tự lái · Ngày hệ thống: {today}</div>

      {banner && <div className={`banner ${banner.type}`}>{banner.text}</div>}

      <div className="card">
        <h3>Tạo đơn thuê xe</h3>
        <form className="form-grid" onSubmit={handleCreate}>
          <select value={form.carId} onChange={(e) => setForm({ ...form, carId: e.target.value })}>
            {cars.map((car) => (
              <option key={car.id} value={car.id}>
                {car.name} - {car.carType} ({money(car.dailyRate)}/ngày)
              </option>
            ))}
          </select>
          <input
            placeholder="Tên khách"
            value={form.customerName}
            onChange={(e) => setForm({ ...form, customerName: e.target.value })}
          />
          <span />
          <label>
            Từ ngày <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          </label>
          <label>
            Đến ngày <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          </label>
          <button type="submit">Tạo đơn</button>
        </form>
      </div>

      <div className="card">
        <div className="filter-row">
          <select value={filters.status} onChange={(e) => changeFilter("status", e.target.value)}>
            <option value="">Tất cả trạng thái</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <select value={filters.carType} onChange={(e) => changeFilter("carType", e.target.value)}>
            <option value="">Tất cả loại xe</option>
            {CAR_TYPES.map((type) => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
        </div>
        <table>
          <thead>
            <tr>
              <th>ID</th><th>Xe</th><th>Loại</th><th>Khách</th><th>Thời gian</th><th>Tiền thuê + gia hạn</th><th>Trạng thái</th><th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((booking) => (
              <tr key={booking.id}>
                <td>{booking.id}</td>
                <td>{booking.car?.name}</td>
                <td>{booking.car?.carType}</td>
                <td>{booking.customerName}</td>
                <td>{booking.startDate} → {booking.endDate}</td>
                <td>
                  {booking.rentalFee ? money(booking.rentalFee + booking.extensionFee) : money(0)}
                  {booking.extensionCount > 0 && (
                    <div className="sub-meta">Đã gia hạn {booking.extensionCount} lần</div>
                  )}
                </td>
                <td>{STATUS_LABELS[booking.status] || booking.status}</td>
                <td className="actions-cell">
                  {booking.status === "BOOKED" && (
                    <button type="button" onClick={() => handlePickUp(booking.id)}>
                      Giao xe
                    </button>
                  )}
                  {(booking.status === "BOOKED" || booking.status === "ON_TRIP") && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setExtendingId(extendingId === booking.id ? null : booking.id);
                        setExtraDaysInput("1");
                      }}
                    >
                      Gia hạn
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => handleViewHistory(booking.id)}
                  >
                    Lịch sử
                  </button>
                  {extendingId === booking.id && (
                    <form className="inline-form" onSubmit={(e) => handleExtendSubmit(e, booking.id)}>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={extraDaysInput}
                        onChange={(e) => setExtraDaysInput(e.target.value)}
                        style={{ width: "68px" }}
                      />
                      <button type="submit">Xác nhận</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pager">
          <button disabled={pageInfo.page <= 1} onClick={() => goToPage(pageInfo.page - 1)}>Trang trước</button>
          <span>
            Trang {pageInfo.page} / {pageInfo.totalPages} · {pageInfo.totalItems} đơn
          </span>
          <button disabled={pageInfo.page >= pageInfo.totalPages} onClick={() => goToPage(pageInfo.page + 1)}>Trang sau</button>
        </div>
      </div>

      {historyModal && (
        <div className="card">
          <div className="card-header">
            <h3>
              Lịch sử gia hạn đơn #{historyModal.booking.id} ({historyModal.booking.car?.name} · {historyModal.booking.customerName})
            </h3>
            <button type="button" className="secondary" onClick={() => setHistoryModal(null)}>
              Đóng
            </button>
          </div>
          <div className="meta">
            Số lần gia hạn: {historyModal.booking.extensionCount} · Tổng phí gia hạn: {money(historyModal.booking.extensionFee)}
          </div>
          {historyModal.history.length === 0 ? (
            <div>Chưa có bản ghi gia hạn nào trong CSDL cho đơn này.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Lần</th><th>Hạn cũ</th><th>Hạn mới</th><th>Số ngày thêm</th><th>Phí gia hạn</th><th>Ngày gia hạn</th>
                </tr>
              </thead>
              <tbody>
                {historyModal.history.map((item, idx) => (
                  <tr key={item.id}>
                    <td>{idx + 1}</td>
                    <td>{item.oldEndDate}</td>
                    <td>{item.newEndDate}</td>
                    <td>{item.addedDays} ngày</td>
                    <td>{money(item.fee)}</td>
                    <td>{item.createdAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
