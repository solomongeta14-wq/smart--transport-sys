const byId = (id) => document.getElementById(id);
const dialog = byId("booking-dialog");
const dialogContent = byId("dialog-content");
const tripList = byId("trip-list");
const dateInput = byId("travel-date");
const currency = new Intl.NumberFormat("en-ET", { maximumFractionDigits: 0 });

let trips = [];
let selectedTrip = null;
let selectedSeats = new Set();
let activeHold = null;
let toastTimer;
let activeFilters = {};
let nextTripOffset = null;

function localDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Addis_Ababa",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

const mobileMenu = document.querySelector(".mobile-menu");
mobileMenu.addEventListener("click", () => {
  const isExpanded = mobileMenu.getAttribute("aria-expanded") === "true";
  mobileMenu.setAttribute("aria-expanded", String(!isExpanded));
  mobileMenu.closest(".site-header").classList.toggle("menu-open", !isExpanded);
});

document.querySelector(".main-nav").addEventListener("click", (event) => {
  if (!event.target.closest("a")) return;
  mobileMenu.setAttribute("aria-expanded", "false");
  mobileMenu.closest(".site-header").classList.remove("menu-open");
});

function formatDate(dateString) {
  return new Intl.DateTimeFormat("en-ET", {
    timeZone: "Africa/Addis_Ababa",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(`${dateString}T12:00:00+03:00`));
}

function formatFare(amount) {
  return `${currency.format(amount)} <small>ETB</small>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function showToast(message) {
  const region = byId("toast-region");
  region.textContent = message;
  region.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => region.classList.remove("visible"), 2600);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...options.headers,
    },
  });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}

function renderTrips(items, summary = "", hasMore = false) {
  byId("results-summary").textContent = summary;
  if (!items.length) {
    tripList.innerHTML = '<div class="empty-state"><strong>No trips on this route yet.</strong>Try another destination or explore all popular routes.</div>';
    return;
  }
  const cards = items.map((trip) => {
    const availability = trip.availableSeats < 6 ? "availability low" : "availability";
    const amenities = trip.amenities.slice(0, 3).map((item) => `<span class="amenity">${escapeHtml(item)}</span>`).join("");
    return `
      <article class="trip-card">
        <div class="trip-company-row">
          <span class="company-badge" aria-hidden="true">${escapeHtml(trip.companyInitial)}</span>
          <span class="company-copy">
            <span class="company-name">${escapeHtml(trip.company)}</span>
            <span class="operator-verified"><span class="verified-check" aria-hidden="true">✓</span> Demo operator</span>
          </span>
          <span class="bus-type">${escapeHtml(trip.bus)}</span>
        </div>
        <div class="trip-timing">
          <div class="time-block"><div class="time">${escapeHtml(trip.departure)}</div><div class="city">${escapeHtml(trip.from)}</div></div>
          <div class="route-line"><div class="route-duration">${escapeHtml(trip.duration)}</div><div class="route-track"></div></div>
          <div class="time-block"><div class="time">${escapeHtml(trip.arrival)}</div><div class="city">${escapeHtml(trip.to)}</div></div>
        </div>
        <div class="trip-amenities">${amenities}</div>
        <div class="trip-card-footer">
          <span class="${availability}"><span class="availability-dot"></span>${trip.availableSeats} seats left</span>
          <span class="price">${formatFare(trip.fare)}</span>
        </div>
        <button class="select-trip" type="button" data-trip-id="${escapeHtml(trip.id)}">Choose your seat <span aria-hidden="true">→</span></button>
      </article>`;
  }).join("");
  tripList.innerHTML = `${cards}${hasMore ? '<button class="load-more" type="button" data-load-more>Show more journeys</button>' : ""}`;
}

async function loadTrips(filters = {}, append = false) {
  if (!append) {
    activeFilters = filters;
    nextTripOffset = null;
    tripList.innerHTML = '<div class="loading-state">Finding the right journeys for you…</div>';
  }
  try {
    const params = new URLSearchParams();
    if (activeFilters.from) params.set("from", activeFilters.from);
    if (activeFilters.to) params.set("to", activeFilters.to);
    params.set("travelDate", dateInput.value || localDateString());
    params.set("passengers", byId("passengers").value);
    params.set("limit", "6");
    params.set("offset", String(append ? nextTripOffset ?? 0 : 0));
    const data = await api(`/api/trips?${params}`);
    trips = append ? [...trips, ...data.trips] : data.trips;
    nextTripOffset = data.nextOffset;
    const heading = activeFilters.to
      ? `${activeFilters.from} to ${activeFilters.to} · ${formatDate(dateInput.value)}`
      : `${trips.length} of ${data.total} sample journeys · ${formatDate(dateInput.value)}`;
    renderTrips(trips, heading, nextTripOffset !== null);
  } catch (error) {
    const errorState = `<div class="error-state">${escapeHtml(error.message)} Refresh the page to try again.</div>`;
    if (append) {
      tripList.querySelector("[data-load-more]")?.remove();
      tripList.insertAdjacentHTML("beforeend", errorState);
    } else {
      tripList.innerHTML = errorState;
    }
  }
}

async function loadLocations() {
  const { locations } = await api("/api/locations");
  if (!Array.isArray(locations) || locations.length < 2) {
    throw new Error("The locations service returned incomplete data.");
  }
  const origin = byId("origin");
  const destination = byId("destination");
  const previousOrigin = origin.value;
  const previousDestination = destination.value;
  const createOptions = () => locations.map((location) => new Option(location, location));
  origin.replaceChildren(...createOptions());
  destination.replaceChildren(...createOptions());
  origin.value = locations.includes(previousOrigin)
    ? previousOrigin
    : locations[0];
  destination.value = locations.includes(previousDestination) && previousDestination !== origin.value
    ? previousDestination
    : locations.find((location) => location !== origin.value);
}

function openSeatPicker(trip) {
  selectedTrip = trip;
  selectedSeats = new Set();
  activeHold = null;
  renderSeatPicker();
  dialog.showModal();
}

function seatMapMarkup() {
  const rows = [];
  for (let row = 0; row < Math.ceil(selectedTrip.totalSeats / 4); row++) {
    const rowSeats = Array.from({ length: 4 }, (_, column) => row * 4 + column + 1);
    const buttons = rowSeats.map((number, column) => {
      if (number > selectedTrip.totalSeats) return "<span></span>";
      const seat = String(number);
      const chosen = selectedSeats.has(seat);
      const unavailable = selectedTrip.unavailableSeats?.includes(seat);
      return `<button type="button" class="seat${chosen ? " selected" : ""}${unavailable ? " taken" : ""}" data-seat="${seat}" aria-label="Seat ${seat}${unavailable ? ", unavailable" : chosen ? ", selected" : ""}" aria-pressed="${chosen}"${unavailable ? " disabled" : ""}>${seat}</button>`;
    });
    rows.push(`<div class="seat-row">${buttons.slice(0, 2).join("")}<span></span>${buttons.slice(2).join("")}</div>`);
  }
  return rows.join("");
}

function renderSeatPicker(error = "") {
  const selectedDate = dateInput.value || localDateString();
  const passengerCount = Number(byId("passengers").value);
  const total = selectedTrip.fare * selectedSeats.size;
  dialogContent.innerHTML = `
    <span class="dialog-kicker">A seat with your name on it</span>
    <h2 id="dialog-title">Choose your seats</h2>
    <p class="dialog-intro">Pick a seat, settle in, and leave the rest to us.</p>
    <div class="dialog-trip-summary">
      <div class="summary-route"><span>${escapeHtml(selectedTrip.from)}</span><span>→</span><span>${escapeHtml(selectedTrip.to)}</span></div>
      <div class="summary-details">${escapeHtml(selectedTrip.company)} · ${escapeHtml(selectedTrip.departure)} · ${escapeHtml(formatDate(selectedDate))}</div>
    </div>
    <div class="seat-section-title"><span>Select ${passengerCount} seat${passengerCount === 1 ? "" : "s"} for your passengers</span><span class="seat-legend"><span class="legend-item"><span class="legend-box available"></span>Available</span><span class="legend-item"><span class="legend-box selected"></span>Selected</span><span class="legend-item"><span class="legend-box taken"></span>Taken</span></span></div>
    <div class="bus-layout"><div class="bus-front"><span>FRONT OF BUS</span><span class="steering-wheel" aria-hidden="true">○</span></div>${seatMapMarkup()}</div>
    <div class="dialog-price-row"><span>${selectedSeats.size} seat${selectedSeats.size === 1 ? "" : "s"} · fare includes all taxes</span><strong class="dialog-total">${formatFare(total)}</strong></div>
    <form id="passenger-form">
      <label class="form-label" for="passenger-name">Passenger name</label>
      <input class="form-control" id="passenger-name" name="passengerName" required minlength="2" maxlength="100" autocomplete="name" placeholder="Name as it appears on your ID">
      <label class="form-label" for="passenger-phone">Mobile number</label>
      <input class="form-control" id="passenger-phone" name="phone" type="tel" required maxlength="18" autocomplete="tel" placeholder="+251 912 345 678">
      <button class="primary-button" type="submit"${selectedSeats.size === passengerCount ? "" : " disabled"}>${selectedSeats.size === passengerCount ? "Reserve &amp; get demo ticket" : `Choose ${passengerCount - selectedSeats.size} more seat${passengerCount - selectedSeats.size === 1 ? "" : "s"}`}</button>
    </form>
    <div class="demo-notice">Demo only: checkout creates a sample booking. No payment is collected and this is not a valid travel ticket.</div>
    ${error ? `<div class="booking-error" role="alert">${escapeHtml(error)}</div>` : ""}`;
}

async function createBooking(event) {
  event.preventDefault();
  if (!selectedTrip || selectedSeats.size === 0) return;
  const form = event.target;
  const formData = new FormData(form);
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = "Holding your seats…";
  try {
    const held = await api("/api/holds", {
      method: "POST",
      body: JSON.stringify({
        tripId: selectedTrip.id,
        seats: [...selectedSeats],
        passengerCount: Number(byId("passengers").value),
        travelDate: selectedTrip.travelDate ?? dateInput.value ?? localDateString(),
      }),
    });
    activeHold = held.hold;
    submitButton.textContent = "Creating demo ticket…";
    const data = await api("/api/bookings", {
      method: "POST",
      body: JSON.stringify({
        holdId: activeHold.id,
        passengerName: formData.get("passengerName"),
        phone: String(formData.get("phone") ?? "").replace(/\s+/g, ""),
        travelDate: activeHold.travelDate,
      }),
    });
    renderTicket(data.booking);
    updateTripCount();
    await loadTrips({ from: byId("origin").value, to: byId("destination").value });
  } catch (error) {
    if (activeHold) {
      try {
        await api(`/api/holds/${encodeURIComponent(activeHold.id)}`, { method: "DELETE" });
      } catch {
        showToast("Your seat hold will expire automatically in five minutes.");
      }
    }
    activeHold = null;
    await loadTrips({ from: byId("origin").value, to: byId("destination").value });
    selectedTrip = trips.find((trip) => trip.id === selectedTrip.id) ?? selectedTrip;
    renderSeatPicker(error.message);
  }
}

function renderTicket(booking) {
  dialogContent.innerHTML = `
    <div class="ticket-mark" aria-hidden="true">✓</div>
    <span class="dialog-kicker">Demo booking created</span>
    <h2 id="dialog-title">Your sample ticket</h2>
    <p class="dialog-intro">You’re all set to explore. This is a local demo booking only.</p>
    <div class="ticket-reference"><small>DEMO BOOKING REFERENCE</small><strong>${escapeHtml(booking.reference)}</strong></div>
    <ul class="ticket-facts">
      <li><span>Passenger</span><strong>${escapeHtml(booking.passengerName)}</strong></li>
      <li><span>Journey</span><strong>${escapeHtml(booking.from)} → ${escapeHtml(booking.to)}</strong></li>
      <li><span>Travel date</span><strong>${escapeHtml(formatDate(booking.travelDate))}</strong></li>
      <li><span>Departure</span><strong>${escapeHtml(booking.departure)} EAT</strong></li>
      <li><span>Seat${booking.seats.length === 1 ? "" : "s"}</span><strong>${booking.seats.map(escapeHtml).join(", ")}</strong></li>
      <li><span>Sample fare</span><strong>${currency.format(booking.totalFare)} ETB</strong></li>
      <li><span>Booking state</span><strong>Demo only · not a real ticket</strong></li>
    </ul>
    <div class="ticket-caveat">No payment was made. This demo ticket cannot be used for boarding. Connect an approved payment provider and ticket-verification service before serving real passengers.</div>
    <button class="primary-button" id="done-booking" type="button">Done</button>`;
}

async function cancelBooking(reference) {
  try {
    await api(`/api/bookings/${encodeURIComponent(reference)}/cancel`, { method: "POST" });
    await Promise.all([
      updateTripCount(),
      loadTrips({ from: byId("origin").value, to: byId("destination").value }),
    ]);
    showToast("Demo booking cancelled. Its seats are available again.");
    await showBookingHistory();
  } catch (error) {
    showToast(error.message);
    await showBookingHistory();
  }
}

async function updateTripCount() {
  const badge = byId("trip-count");
  try {
    const { bookings } = await api("/api/bookings");
    const activeCount = bookings.filter((booking) => booking.status !== "cancelled-demo").length;
    badge.textContent = String(activeCount);
    badge.hidden = activeCount === 0;
  } catch (error) {
    showToast(`Could not load trip count: ${error.message}`);
  }
}

async function showBookingHistory() {
  dialogContent.innerHTML = '<span class="dialog-kicker">Your journeys</span><h2 id="dialog-title">My trips</h2><p class="dialog-intro">Your bookings on this device.</p><div class="loading-state">Loading your trips…</div>';
  if (!dialog.open) dialog.showModal();
  try {
    const { bookings } = await api("/api/bookings");
    const list = bookings.length
      ? bookings.slice().reverse().map((booking) => `
        <article class="history-item">
          <strong>${escapeHtml(booking.from)} → ${escapeHtml(booking.to)}</strong>
          <span>${escapeHtml(formatDate(booking.travelDate))} · Seat${booking.seats.length === 1 ? "" : "s"} ${booking.seats.map(escapeHtml).join(", ")} · ${currency.format(booking.totalFare)} ETB</span>
          <span class="history-ticket">${booking.status === "cancelled-demo" ? "CANCELLED" : "DEMO"} · ${escapeHtml(booking.reference)}</span>
          ${booking.status === "cancelled-demo" ? "" : `<button class="cancel-button" type="button" data-cancel-reference="${escapeHtml(booking.reference)}">Cancel demo booking</button>`}
        </article>`).join("")
      : '<div class="empty-state">No trips just yet. Your next adventure is waiting.</div>';
    dialogContent.innerHTML = `<span class="dialog-kicker">Your journeys</span><h2 id="dialog-title">My trips</h2><p class="dialog-intro">Bookings created in this local demo.</p><div class="trip-history">${list}</div><div class="demo-notice">Sample bookings only. No real tickets or payments are stored.</div>`;
  } catch (error) {
    dialogContent.innerHTML = `<span class="dialog-kicker">Your journeys</span><h2 id="dialog-title">My trips</h2><div class="error-state">${escapeHtml(error.message)}</div>`;
  }
}

async function initialize() {
  await updateTripCount();
  try {
    await loadLocations();
  } catch (error) {
    showToast(`Could not load Ethiopian destinations: ${error.message}`);
  }
  await loadTrips();
}

byId("search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const from = byId("origin").value;
  const to = byId("destination").value;
  if (from === to) {
    showToast("Choose two different places to start your journey.");
    return;
  }
  loadTrips({ from, to });
  byId("results").scrollIntoView({ behavior: "smooth", block: "start" });
});

byId("swap-locations").addEventListener("click", () => {
  const origin = byId("origin");
  const destination = byId("destination");
  const currentOrigin = origin.value;
  origin.value = destination.value;
  destination.value = currentOrigin;
});

byId("clear-search").addEventListener("click", () => {
  byId("origin").value = "Addis Ababa";
  byId("destination").value = "Gondar";
  loadTrips();
  byId("search").scrollIntoView({ behavior: "smooth", block: "start" });
});

byId("trip-list").addEventListener("click", (event) => {
  const moreButton = event.target.closest("[data-load-more]");
  if (moreButton) {
    moreButton.disabled = true;
    moreButton.textContent = "Loading journeys…";
    loadTrips({}, true);
    return;
  }
  const button = event.target.closest("[data-trip-id]");
  if (!button) return;
  const trip = trips.find((item) => item.id === button.dataset.tripId);
  if (trip) openSeatPicker(trip);
});

byId("my-trips-button").addEventListener("click", showBookingHistory);

dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
  const cancelButton = event.target.closest("[data-cancel-reference]");
  if (cancelButton) {
    cancelButton.disabled = true;
    cancelBooking(cancelButton.dataset.cancelReference);
    return;
  }
  const seat = event.target.closest("[data-seat]");
  if (seat && !seat.disabled) {
    const number = seat.dataset.seat;
    if (selectedSeats.has(number)) selectedSeats.delete(number);
    else if (selectedSeats.size < Number(byId("passengers").value)) selectedSeats.add(number);
    else showToast(`You selected ${byId("passengers").value} passenger${byId("passengers").value === "1" ? "" : "s"}.`);
    renderSeatPicker();
  }
  if (event.target.closest("#done-booking")) dialog.close();
});

dialog.addEventListener("submit", (event) => {
  if (event.target.id === "passenger-form") createBooking(event);
});

dateInput.min = localDateString();
dateInput.value = localDateString();
initialize();
