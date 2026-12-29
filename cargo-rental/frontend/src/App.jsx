import { useEffect, useRef, useState } from "react";
import {
  createBooking,
  extendBooking,
  fetchBookingDetail,
  fetchBookings,
  fetchCars,
  fetchHealth,
  fetchMonthlyReport,
  pickUpBooking,
  returnBooking,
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
  const [returningId, setReturningId] = useState(null);
  const [returnForm, setReturnForm] = useState({ kmDriven: "", returnTime: "10:00" });
  const [historyModal, setHistoryModal] = useState(null);
  const [reportMonth, setReportMonth] = useState("2026-12");
  const [reportData, setReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportAnimKey, setReportAnimKey] = useState(0);
  const reportRequestRef = useRef(0);
  const actionPanelRef = useRef(null);
  const historyPanelRef = useRef(null);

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

  async function loadMonthlyReport(month, { animate = false } = {}) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      setBanner({ type: "err", text: "Vui lòng chọn tháng hợp lệ (YYYY-MM)" });
      return;
    }
    const reqId = ++reportRequestRef.current;
    setReportLoading(true);
    const startTime = Date.now();
    try {
      const data = await fetchMonthlyReport(month);
      if (animate) {
        const elapsed = Date.now() - startTime;
        if (elapsed < 220) {
          await new Promise((resolve) => setTimeout(resolve, 220 - elapsed));
        }
      }
      if (reqId !== reportRequestRef.current) return;
      setBanner(null);
      setReportData(data);
      setReportAnimKey((k) => k + 1);
    } catch (err) {
      if (reqId !== reportRequestRef.current) return;
      setBanner({ type: "err", text: err.message });
    } finally {
      if (reqId === reportRequestRef.current) {
        setReportLoading(false);
      }
    }
  }

  useEffect(() => {
    refreshList();
    fetchCars()
      .then((data) => setCars(data.cars))
      .catch((err) => setBanner({ type: "err", text: err.message }));
    loadMonthlyReport("2026-12");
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

  useEffect(() => {
    if ((extendingId || returningId) && actionPanelRef.current) {
      actionPanelRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [extendingId, returningId]);

  useEffect(() => {
    if (historyModal && historyPanelRef.current) {
      historyPanelRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [historyModal]);

  function changeFilter(field, value) {
    setBanner(null);
    const next = { ...filters, [field]: value, page: 1 };
    setFilters(next);
    refreshList(next);
  }

  function goToPage(page) {
    setBanner(null);
    const next = { ...filters, page };
    setFilters(next);
    refreshList(next);
  }

  async function handlePickUp(bookingId) {
    try {
      const data = await pickUpBooking(bookingId);
      setBanner({ type: "ok", text: `Đã giao xe cho đơn #${bookingId}` });
      if (historyModal?.booking?.id === bookingId) {
        setHistoryModal((prev) => (prev ? { ...prev, booking: data.booking } : null));
      }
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
      setExtendingId(null);
      setReturningId(null);
      setHistoryModal({ booking: data.booking, history: data.history });
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  async function handleReturnSubmit(event, bookingId) {
    event.preventDefault();
    const km = Number(returnForm.kmDriven);
    if (returnForm.kmDriven === "" || !Number.isInteger(km) || km < 0) {
      setBanner({ type: "err", text: "Số km đã chạy phải là số nguyên >= 0" });
      return;
    }
    try {
      const data = await returnBooking(bookingId, {
        kmDriven: km,
        returnTime: returnForm.returnTime,
      });
      const b = data.booking;
      setBanner({
        type: "ok",
        text: `Đã trả xe đơn #${bookingId} · Phí trễ: ${money(b.lateFee)} · Vượt km: ${money(b.extraKmFee)} · Phí DV: ${money(b.serviceFee)} · Tổng: ${money(b.totalAmount)}`,
      });
      setReturningId(null);
      if (historyModal?.booking?.id === bookingId) {
        setHistoryModal((prev) => (prev ? { ...prev, booking: b } : null));
      }
      await refreshList();
      if (/^\d{4}-\d{2}$/.test(reportMonth)) {
        await loadMonthlyReport(reportMonth, { animate: true });
      }
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  async function handleLoadReport(event) {
    if (event) event.preventDefault();
    await loadMonthlyReport(reportMonth, { animate: true });
  }

  function handleReportMonthChange(event) {
    const nextMonth = event.target.value;
    setReportMonth(nextMonth);
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(nextMonth)) {
      loadMonthlyReport(nextMonth, { animate: true });
    }
  }

  const activeExtendBooking = bookings.find((b) => b.id === extendingId) || null;
  const activeReturnBooking = bookings.find((b) => b.id === returningId) || null;

  return (
    <div>
      <h1>CarGo</h1>
      <div className="meta">Quản lý thuê xe tự lái · Ngày hệ thống: {today}</div>

      {banner && (
        <div className={`banner ${banner.type}`}>
          <span>{banner.text}</span>
          <button
            type="button"
            className="banner-close"
            aria-label="Đóng thông báo"
            onClick={() => setBanner(null)}
          >
            ×
          </button>
        </div>
      )}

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
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th><th>Xe</th><th>Loại</th><th>Khách</th><th>Thời gian</th><th>Tiền & Chi tiết</th><th>Trạng thái</th><th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {bookings.length === 0 ? (
                <tr>
                  <td colSpan={8} className="empty-cell">Không có đơn thuê xe phù hợp.</td>
                </tr>
              ) : (
                bookings.map((booking) => (
                  <tr key={booking.id}>
                    <td>{booking.id}</td>
                    <td className="nowrap">{booking.car?.name}</td>
                    <td className="nowrap">{booking.car?.carType}</td>
                    <td className="nowrap">{booking.customerName}</td>
                    <td className="nowrap">{booking.startDate} → {booking.endDate}</td>
                    <td>
                      <div className="detail-col">
                        <div className="nowrap">{money(booking.rentalFee + booking.extensionFee)}</div>
                        {booking.extensionCount > 0 && (
                          <div className="sub-meta">Gia hạn {booking.extensionCount} lần (+{money(booking.extensionFee)})</div>
                        )}
                        {booking.status === "RETURNED" && (
                          <div className="sub-meta">
                            Trả: {booking.returnedDate} {booking.returnTime} · {booking.kmDriven} km · Trễ: {money(booking.lateFee)} · Vượt km: {money(booking.extraKmFee)} · DV: {money(booking.serviceFee)} · <strong>Tổng: {money(booking.totalAmount)}</strong>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="nowrap">{STATUS_LABELS[booking.status] || booking.status}</td>
                    <td className="actions-col">
                      <div className="actions-wrap">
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
                              setReturningId(null);
                              setExtendingId(extendingId === booking.id ? null : booking.id);
                              setExtraDaysInput("1");
                            }}
                          >
                            Gia hạn
                          </button>
                        )}
                        {booking.status === "ON_TRIP" && (
                          <button
                            type="button"
                            className="warn"
                            onClick={() => {
                              setExtendingId(null);
                              setReturningId(returningId === booking.id ? null : booking.id);
                              setReturnForm({ kmDriven: "", returnTime: "10:00" });
                            }}
                          >
                            Trả xe
                          </button>
                        )}
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => handleViewHistory(booking.id)}
                        >
                          Lịch sử
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {activeExtendBooking && (
          <form
            ref={actionPanelRef}
            className="action-panel"
            onSubmit={(e) => handleExtendSubmit(e, activeExtendBooking.id)}
          >
            <strong>Gia hạn đơn #{activeExtendBooking.id}</strong> ({activeExtendBooking.car?.name} · Hạn hiện tại: {activeExtendBooking.endDate})
            <div className="action-panel-fields">
              <label>
                Số ngày thêm (1–10)
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={extraDaysInput}
                  onChange={(e) => setExtraDaysInput(e.target.value)}
                  style={{ width: "80px" }}
                />
              </label>
              <button type="submit">Xác nhận</button>
              <button type="button" className="secondary" onClick={() => setExtendingId(null)}>
                Huỷ
              </button>
            </div>
          </form>
        )}

        {activeReturnBooking && (
          <form
            ref={actionPanelRef}
            className="action-panel"
            onSubmit={(e) => handleReturnSubmit(e, activeReturnBooking.id)}
          >
            <strong>Trả xe đơn #{activeReturnBooking.id}</strong> ({activeReturnBooking.car?.name} · Hạn trả: {activeReturnBooking.endDate} 18:00)
            <div className="action-panel-fields">
              <label>
                Số km đã chạy
                <input
                  type="number"
                  min="0"
                  placeholder="VD: 1029"
                  value={returnForm.kmDriven}
                  onChange={(e) => setReturnForm({ ...returnForm, kmDriven: e.target.value })}
                  style={{ width: "110px" }}
                />
              </label>
              <label>
                Giờ trả (HH:mm)
                <input
                  type="text"
                  placeholder="HH:mm"
                  value={returnForm.returnTime}
                  onChange={(e) => setReturnForm({ ...returnForm, returnTime: e.target.value })}
                  style={{ width: "90px" }}
                />
              </label>
              <button type="submit" className="warn">Xác nhận trả</button>
              <button type="button" className="secondary" onClick={() => setReturningId(null)}>
                Huỷ
              </button>
            </div>
          </form>
        )}

        <div className="pager">
          <button disabled={pageInfo.page <= 1 || pageInfo.totalPages === 0} onClick={() => goToPage(pageInfo.page - 1)}>Trang trước</button>
          <span>
            Trang {pageInfo.totalPages === 0 ? 0 : pageInfo.page} / {pageInfo.totalPages} · {pageInfo.totalItems} đơn
          </span>
          <button disabled={pageInfo.page >= pageInfo.totalPages} onClick={() => goToPage(pageInfo.page + 1)}>Trang sau</button>
        </div>
      </div>

      {historyModal && (
        <div ref={historyPanelRef} className="card">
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
            <div>
              {historyModal.booking.extensionCount > 0
                ? "Đơn mẫu có sẵn từ dữ liệu khởi tạo (chưa có log chi tiết trong bảng lịch sử)."
                : "Chưa có bản ghi gia hạn nào trong CSDL cho đơn này."}
            </div>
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

      <div className="card report-card">
        <div className="card-header">
          <h3>Báo cáo doanh thu tháng</h3>
          {reportData && !reportLoading && (
            <span className="report-badge">Tháng {reportData.month}</span>
          )}
          {reportLoading && (
            <span className="report-badge loading">Đang đồng bộ...</span>
          )}
        </div>
        <form className="filter-row" onSubmit={handleLoadReport}>
          <input
            type="month"
            value={reportMonth}
            onChange={handleReportMonthChange}
          />
          <button type="submit" className="btn-with-spinner" disabled={reportLoading}>
            {reportLoading && <span className="spinner" aria-hidden="true" />}
            <span>{reportLoading ? "Đang tải..." : "Xem báo cáo"}</span>
          </button>
        </form>

        {reportLoading ? (
          <div className="report-skeleton" aria-busy="true" aria-label="Đang tải báo cáo">
            <div className="kpi-grid">
              <div className="kpi-box skeleton-shimmer" style={{ height: "64px" }} />
              <div className="kpi-box skeleton-shimmer" style={{ height: "64px" }} />
            </div>
            <div className="skeleton-table">
              <div className="skeleton-row skeleton-shimmer" />
              <div className="skeleton-row skeleton-shimmer" />
              <div className="skeleton-row skeleton-shimmer" />
              <div className="skeleton-row skeleton-shimmer" />
            </div>
          </div>
        ) : (
          reportData && (
            <div key={reportAnimKey} className="report-content-enter">
              <div className="kpi-grid">
                <div className="kpi-box">
                  <div className="kpi-label">Tổng đơn đã trả ({reportData.month})</div>
                  <div className="kpi-value">{reportData.totalBookings} đơn</div>
                </div>
                <div className="kpi-box highlight">
                  <div className="kpi-label">Tổng doanh thu ({reportData.month})</div>
                  <div className="kpi-value">{money(reportData.totalRevenue)}</div>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Loại xe</th><th>Số đơn đã trả</th><th>Tỷ trọng doanh thu</th><th>Doanh thu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportData.byCarType.map((row) => {
                      const pct = reportData.totalRevenue > 0
                        ? Math.round((row.revenue / reportData.totalRevenue) * 100)
                        : 0;
                      return (
                        <tr key={row.carType}>
                          <td className="nowrap"><strong>{row.carType}</strong></td>
                          <td className="nowrap">{row.bookingCount}</td>
                          <td className="bar-cell">
                            <div className="bar-track">
                              <div className="bar-fill" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="bar-pct">{pct}%</span>
                          </td>
                          <td className="nowrap">{money(row.revenue)}</td>
                        </tr>
                      );
                    })}
                    <tr className="total-row">
                      <td>Tổng cộng ({reportData.month})</td>
                      <td>{reportData.totalBookings}</td>
                      <td>{reportData.totalRevenue > 0 ? "100%" : "0%"}</td>
                      <td className="nowrap">{money(reportData.totalRevenue)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
