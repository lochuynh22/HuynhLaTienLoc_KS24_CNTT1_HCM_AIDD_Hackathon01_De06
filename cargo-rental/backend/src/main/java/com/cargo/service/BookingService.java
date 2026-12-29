package com.cargo.service;

import com.cargo.dto.CreateBookingRequest;
import com.cargo.dto.ReturnBookingRequest;
import com.cargo.exception.ApiException;
import com.cargo.model.Booking;
import com.cargo.model.BookingExtension;
import com.cargo.model.BookingStatus;
import com.cargo.model.Car;
import com.cargo.model.CarType;
import com.cargo.repository.BookingExtensionRepository;
import com.cargo.repository.BookingRepository;
import com.cargo.repository.CarRepository;
import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigInteger;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BookingService {
  public static final int MAX_BOOKING_DAYS = 30;
  public static final int DEFAULT_PAGE_SIZE = 10;
  public static final int MAX_PAGE_SIZE = 50;
  public static final int MAX_PICKUP_DELAY_DAYS = 1;
  public static final int MAX_EXTENSION_COUNT = 3;
  public static final int MAX_ADDED_DAYS = 10;
  public static final int FREE_KM_PER_DAY = 250;
  public static final int EXTRA_KM_RATE = 4000;
  public static final String RETURN_DEADLINE_TIME = "18:00";
  private static final List<BookingStatus> HOLDING_STATUSES = List.of(BookingStatus.BOOKED, BookingStatus.ON_TRIP);

  private final BookingRepository bookingRepository;
  private final CarRepository carRepository;
  private final BookingExtensionRepository bookingExtensionRepository;
  private final String configuredToday;

  public BookingService(
      BookingRepository bookingRepository,
      CarRepository carRepository,
      BookingExtensionRepository bookingExtensionRepository,
      @Value("${cargo.today:2026-12-18}") String configuredToday) {
    this.bookingRepository = bookingRepository;
    this.carRepository = carRepository;
    this.bookingExtensionRepository = bookingExtensionRepository;
    this.configuredToday = configuredToday;
  }

  public LocalDate getToday() {
    return LocalDate.parse(configuredToday);
  }

  public LocalDate parseStrictDate(String rawDate, String fieldName) {
    if (rawDate == null || !rawDate.matches("^\\d{4}-\\d{2}-\\d{2}$")) {
      throw new ApiException(HttpStatus.BAD_REQUEST, fieldName + " must be a valid YYYY-MM-DD date");
    }
    try {
      return LocalDate.parse(rawDate);
    } catch (DateTimeParseException ex) {
      throw new ApiException(HttpStatus.BAD_REQUEST, fieldName + " is not a valid calendar date");
    }
  }

  /**
   * Two bookings of the same car need at least one free day between them (cleaning day).
   * Both periods include their first and last day.
   */
  public static boolean tooClose(LocalDate startA, LocalDate endA, LocalDate startB, LocalDate endB) {
    return !startA.isAfter(endB.plusDays(1)) && !startB.isAfter(endA.plusDays(1));
  }

  private BigInteger parsePositiveInteger(String raw, BigInteger defaultValue, String fieldName) {
    if (raw == null || raw.isEmpty()) {
      return defaultValue;
    }
    if (!raw.matches("^\\d+$")) {
      throw new ApiException(HttpStatus.BAD_REQUEST, fieldName + " must be a positive integer");
    }
    BigInteger value = new BigInteger(raw);
    if (value.compareTo(BigInteger.ONE) < 0) {
      throw new ApiException(HttpStatus.BAD_REQUEST, fieldName + " must be at least 1");
    }
    return value;
  }

  private int parseExtraDays(JsonNode raw) {
    if (raw == null || raw.isNull()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "extraDays is required");
    }
    if (!raw.isIntegralNumber() || !raw.canConvertToInt()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "extraDays must be an integer");
    }
    int value = raw.intValue();
    if (value < 1 || value > MAX_ADDED_DAYS) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "extraDays must be between 1 and " + MAX_ADDED_DAYS);
    }
    return value;
  }

  private int parseKmDriven(JsonNode raw) {
    if (raw == null || raw.isNull()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "kmDriven is required");
    }
    if (!raw.isIntegralNumber() || !raw.canConvertToInt()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "kmDriven must be an integer");
    }
    int value = raw.intValue();
    if (value < 0) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "kmDriven cannot be negative");
    }
    return value;
  }

  private String parseReturnTime(JsonNode raw) {
    if (raw == null || raw.isNull() || !raw.isTextual()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "returnTime is required in HH:mm format");
    }
    String value = raw.asText();
    if (!value.matches("^([01]\\d|2[0-3]):[0-5]\\d$")) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "returnTime must be HH:mm between 00:00 and 23:59");
    }
    return value;
  }

  public static int calculateExtensionFee(int dailyRate, int addedDays) {
    int fee = 0;
    for (int day = 1; day <= addedDays; day++) {
      int percent = day <= 2 ? 100 : 75;
      fee += (int) Math.round(dailyRate * percent / 100.0);
    }
    return fee;
  }

  private Booking findBooking(Long bookingId) {
    return bookingRepository.findById(bookingId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Booking not found"));
  }

  public List<Car> listCars() {
    return carRepository.findAllByOrderByIdAsc();
  }

  public Map<String, Object> listBookings(String statusFilter, String carTypeFilter, String rawPage, String rawSize) {
    BookingStatus status = null;
    if (statusFilter != null && !statusFilter.isEmpty()) {
      try {
        status = BookingStatus.valueOf(statusFilter);
      } catch (IllegalArgumentException ex) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid status filter");
      }
    }
    CarType carType = null;
    if (carTypeFilter != null && !carTypeFilter.isEmpty()) {
      try {
        carType = CarType.valueOf(carTypeFilter);
      } catch (IllegalArgumentException ex) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid carType filter");
      }
    }

    BigInteger page = parsePositiveInteger(rawPage, BigInteger.ONE, "page");
    BigInteger sizeBig = parsePositiveInteger(rawSize, BigInteger.valueOf(DEFAULT_PAGE_SIZE), "size");
    if (sizeBig.compareTo(BigInteger.valueOf(MAX_PAGE_SIZE)) > 0) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "size must be between 1 and " + MAX_PAGE_SIZE);
    }
    int size = sizeBig.intValue();

    List<Booking> bookings = bookingRepository.findAllByOrderByIdAsc();
    if (status != null) {
      final BookingStatus targetStatus = status;
      bookings = bookings.stream().filter(b -> b.getStatus() == targetStatus).toList();
    }
    if (carType != null) {
      final CarType targetType = carType;
      bookings = bookings.stream().filter(b -> b.getCar().getCarType() == targetType).toList();
    }

    int totalItems = bookings.size();
    int totalPages = (totalItems + size - 1) / size;
    int fromIndex = page.compareTo(BigInteger.valueOf(totalPages)) > 0
        ? totalItems
        : (page.intValue() - 1) * size;
    int toIndex = Math.min(fromIndex + size, totalItems);

    Map<String, Object> result = new LinkedHashMap<>();
    result.put("bookings", bookings.subList(fromIndex, toIndex));
    result.put("page", page);
    result.put("size", size);
    result.put("totalItems", totalItems);
    result.put("totalPages", totalPages);
    return result;
  }

  public Map<String, Object> getBookingDetail(Long bookingId) {
    Booking booking = findBooking(bookingId);
    List<BookingExtension> history = bookingExtensionRepository.findByBookingIdOrderByIdAsc(bookingId);
    return Map.of("booking", booking, "history", history);
  }

  private boolean hasConflict(Long carId, Long ignoredBookingId, LocalDate start, LocalDate end) {
    return bookingRepository.findByCarIdAndStatusIn(carId, HOLDING_STATUSES).stream()
        .filter(other -> !other.getId().equals(ignoredBookingId))
        .anyMatch(other -> tooClose(start, end, other.getStartDate(), other.getEndDate()));
  }

  private boolean hasExtensionConflict(Long carId, Long bookingId, LocalDate currentEndDate, LocalDate newEndDate) {
    LocalDate latestAllowedNextStart = newEndDate.plusDays(2);
    return bookingRepository.findByCarIdAndStatusIn(carId, HOLDING_STATUSES).stream()
        .filter(other -> !other.getId().equals(bookingId))
        .filter(other -> other.getStartDate().isAfter(currentEndDate))
        .anyMatch(other -> other.getStartDate().isBefore(latestAllowedNextStart));
  }

  public Booking createBooking(CreateBookingRequest request) {
    if (request == null || request.getCustomerName() == null || request.getCustomerName().isBlank()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "customerName is required");
    }
    if (request.getCarId() == null) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "carId is required");
    }
    Car car = carRepository.findById(request.getCarId())
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Car not found"));
    LocalDate startDate = parseStrictDate(request.getStartDate(), "startDate");
    LocalDate endDate = parseStrictDate(request.getEndDate(), "endDate");
    if (startDate.isBefore(getToday())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "startDate cannot be in the past");
    }
    if (endDate.isBefore(startDate)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "endDate cannot be before startDate");
    }
    long days = ChronoUnit.DAYS.between(startDate, endDate) + 1;
    if (days > MAX_BOOKING_DAYS) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "A booking lasts at most 30 days");
    }
    if (hasConflict(car.getId(), -1L, startDate, endDate)) {
      throw new ApiException(HttpStatus.CONFLICT, "Car is booked too close to this period (one cleaning day is needed)");
    }

    Booking booking = new Booking();
    booking.setCar(car);
    booking.setCustomerName(request.getCustomerName().trim());
    booking.setStartDate(startDate);
    booking.setEndDate(endDate);
    booking.setRentalFee((int) days * car.getDailyRate());
    booking.setStatus(BookingStatus.BOOKED);
    return bookingRepository.save(booking);
  }

  public Booking pickUpCar(Long bookingId) {
    Booking booking = findBooking(bookingId);
    if (booking.getStatus() != BookingStatus.BOOKED) {
      throw new ApiException(HttpStatus.CONFLICT, "Only BOOKED bookings can be picked up");
    }
    LocalDate today = getToday();
    long daysSinceStart = ChronoUnit.DAYS.between(booking.getStartDate(), today);
    if (daysSinceStart < 0 || daysSinceStart > MAX_PICKUP_DELAY_DAYS) {
      throw new ApiException(HttpStatus.CONFLICT, "Pick-up is only allowed on the start date or the day after");
    }
    booking.setStatus(BookingStatus.ON_TRIP);
    return bookingRepository.save(booking);
  }

  @Transactional
  public Map<String, Object> extendBooking(Long bookingId, JsonNode rawExtraDays) {
    int addedDays = parseExtraDays(rawExtraDays);
    Booking booking = findBooking(bookingId);
    if (booking.getStatus() != BookingStatus.BOOKED && booking.getStatus() != BookingStatus.ON_TRIP) {
      throw new ApiException(HttpStatus.CONFLICT, "Only BOOKED or ON_TRIP bookings can be extended");
    }
    LocalDate oldEndDate = booking.getEndDate();
    LocalDate today = getToday();
    if (oldEndDate.isBefore(today)) {
      throw new ApiException(HttpStatus.CONFLICT, "Booking is overdue; return the car instead of extending");
    }
    if (booking.getExtensionCount() >= MAX_EXTENSION_COUNT) {
      throw new ApiException(HttpStatus.CONFLICT, "Maximum extension limit (3) reached");
    }
    LocalDate newEndDate = oldEndDate.plusDays(addedDays);
    if (hasExtensionConflict(booking.getCar().getId(), booking.getId(), oldEndDate, newEndDate)) {
      throw new ApiException(HttpStatus.CONFLICT, "Car is booked too close to the new end date (one cleaning day is needed)");
    }

    int fee = calculateExtensionFee(booking.getCar().getDailyRate(), addedDays);
    long newTotalExtensionFee = (long) booking.getExtensionFee() + fee;
    if (newTotalExtensionFee > Integer.MAX_VALUE) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Total extensionFee exceeds integer limit");
    }
    booking.setEndDate(newEndDate);
    booking.setExtensionCount(booking.getExtensionCount() + 1);
    booking.setExtensionFee((int) newTotalExtensionFee);
    Booking saved = bookingRepository.save(booking);

    BookingExtension extension = new BookingExtension();
    extension.setBookingId(bookingId);
    extension.setOldEndDate(oldEndDate);
    extension.setNewEndDate(newEndDate);
    extension.setAddedDays(addedDays);
    extension.setFee(fee);
    extension.setCreatedAt(today);
    bookingExtensionRepository.save(extension);

    List<BookingExtension> history = bookingExtensionRepository.findByBookingIdOrderByIdAsc(bookingId);
    return Map.of("booking", saved, "fee", fee, "history", history);
  }

  @Transactional
  public Booking returnBooking(Long bookingId, ReturnBookingRequest request) {
    if (request == null) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Request body is required");
    }
    int kmDriven = parseKmDriven(request.getKmDriven());
    String returnTime = parseReturnTime(request.getReturnTime());

    Booking booking = findBooking(bookingId);
    if (booking.getStatus() != BookingStatus.ON_TRIP) {
      throw new ApiException(HttpStatus.CONFLICT, "Only ON_TRIP bookings can be returned");
    }

    LocalDate today = getToday();
    long lateDays;
    if (today.isAfter(booking.getEndDate())) {
      lateDays = ChronoUnit.DAYS.between(booking.getEndDate(), today);
    } else if (today.isEqual(booking.getEndDate()) && returnTime.compareTo(RETURN_DEADLINE_TIME) > 0) {
      // Self-decided rule: returning on endDate after 18:00 counts as 1 late day (free km unchanged).
      lateDays = 1;
    } else {
      lateDays = 0;
    }

    long lateFeeLong = lateDays * Math.round(booking.getCar().getDailyRate() * 1.5);
    long rentalDays = ChronoUnit.DAYS.between(booking.getStartDate(), booking.getEndDate()) + 1;
    long freeKm = rentalDays * FREE_KM_PER_DAY;
    long extraKm = Math.max(0L, kmDriven - freeKm);
    long extraKmFeeLong = extraKm * EXTRA_KM_RATE;

    long subtotal = (long) booking.getRentalFee() + booking.getExtensionFee() + lateFeeLong + extraKmFeeLong;
    long serviceFeeLong = ((subtotal * 4L) / 100_000L) * 1_000L;
    long totalAmountLong = subtotal + serviceFeeLong;

    if (lateFeeLong > Integer.MAX_VALUE
        || extraKmFeeLong > Integer.MAX_VALUE
        || serviceFeeLong > Integer.MAX_VALUE
        || totalAmountLong > Integer.MAX_VALUE) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Calculated fee or totalAmount exceeds integer limit");
    }

    booking.setLateFee((int) lateFeeLong);
    booking.setKmDriven(kmDriven);
    booking.setExtraKmFee((int) extraKmFeeLong);
    booking.setServiceFee((int) serviceFeeLong);
    booking.setTotalAmount((int) totalAmountLong);
    booking.setReturnTime(returnTime);
    booking.setReturnedDate(today);
    booking.setStatus(BookingStatus.RETURNED);
    return bookingRepository.save(booking);
  }

  public Map<String, Object> getMonthlyReport(String rawMonth) {
    if (rawMonth == null || !rawMonth.matches("^\\d{4}-(0[1-9]|1[0-2])$")) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "month must be in YYYY-MM format");
    }
    YearMonth targetMonth = YearMonth.parse(rawMonth);

    Map<CarType, Integer> countByType = new EnumMap<>(CarType.class);
    Map<CarType, Long> revenueByType = new EnumMap<>(CarType.class);
    for (CarType type : CarType.values()) {
      countByType.put(type, 0);
      revenueByType.put(type, 0L);
    }

    int totalBookings = 0;
    long totalRevenue = 0L;
    for (Booking booking : bookingRepository.findAllByOrderByIdAsc()) {
      if (booking.getStatus() == BookingStatus.RETURNED
          && booking.getReturnedDate() != null
          && YearMonth.from(booking.getReturnedDate()).equals(targetMonth)) {
        CarType type = booking.getCar().getCarType();
        countByType.put(type, countByType.get(type) + 1);
        revenueByType.put(type, revenueByType.get(type) + booking.getTotalAmount());
        totalBookings += 1;
        totalRevenue += booking.getTotalAmount();
      }
    }

    List<Map<String, Object>> byCarType = new ArrayList<>();
    for (CarType type : CarType.values()) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("carType", type.name());
      row.put("bookingCount", countByType.get(type));
      row.put("revenue", revenueByType.get(type));
      byCarType.add(row);
    }

    Map<String, Object> result = new LinkedHashMap<>();
    result.put("month", rawMonth);
    result.put("byCarType", byCarType);
    result.put("totalBookings", totalBookings);
    result.put("totalRevenue", totalRevenue);
    return result;
  }
}
