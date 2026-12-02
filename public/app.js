const byId = (id) => document.getElementById(id);
const dialog = byId("booking-dialog");
const dialogContent = byId("dialog-content");
const tripList = byId("trip-list");
const dateInput = byId("travel-date");
const currency = new Intl.NumberFormat("en-ET", { maximumFractionDigits: 0 });

let trips = [];
let connectionTripsMap = new Map();
let boardTrips = [];
let networkData = null;
let selectedCorridorId = "countryside";
let selectedBoardHub = "Addis Ababa";
let selectedTrip = null;
let selectedSeats = new Set();
let activeHold = null;
let holdTimerInterval = null;
let toastTimer;
let activeFilters = {};
let nextTripOffset = null;
let cachedBookings = [];
let currentLang = "en";

const translations = {
  en: {
    navBook: "Book Trip",
    navSchedules: "Schedules",
    navBoard: "Live Board",
    navNetwork: "Network",
    navOperators: "Operators",
    btnVerify: "Verify Ticket",
    btnMyTrips: "My Trips",
    heroEyebrow: "Official Smart Intercity Coach Network",
    heroTitle: 'Connected travel across <span>Ethiopia.</span>',
    heroSub: "Search verified national bus operators across 60 cities and countryside towns, lock your preferred coach seat in real time, and issue a Fayda-linked digital boarding pass.",
    lblFrom: "Leaving from",
    lblTo: "Going to",
    lblDate: "Travel date",
    lblPassengers: "Passengers",
    btnSearch: "Search Journeys",
  },
  am: {
    navBook: "ጉዞ ይያዙ",
    navSchedules: "መርሐ ግብር",
    navBoard: "ቀጥታ ሰሌዳ",
    navNetwork: "መስመሮች",
    navOperators: "አገልግሎት ሰጪዎች",
    btnVerify: "ቲኬት ያረጋግጡ",
    btnMyTrips: "ጉዞዎቼ",
    heroEyebrow: "ብሔራዊ የከተማ ለከተማ ዘመናዊ ትራንስፖርት",
    heroTitle: 'በመላው <span>ኢትዮጵያ</span> የተሳሰረ ጉዞ።',
    heroSub: "60 የኢትዮጵያ ከተሞችንና የገጠር ወረዳዎችን የሚያገናኙ ባለፈቃድ አውቶቡሶችን ይፈልጉ፣ በብሔራዊ መታወቂያ (Fayda FAN) መቀመጫዎን ይያዙ።",
    lblFrom: "መነሻ ከተማ",
    lblTo: "መድረሻ ከተማ",
    lblDate: "የጉዞ ቀን",
    lblPassengers: "ተሳፋሪዎች",
    btnSearch: "ጉዞዎችን ፈልግ",
  },
};

function applyLanguage(lang) {
  currentLang = lang;
  const dict = translations[lang] ?? translations.en;
  document.documentElement.lang = lang === "am" ? "am" : "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    if (dict[key]) el.textContent = dict[key];
  });
  document.querySelectorAll("[data-i18n-html]").forEach((el) => {
    const key = el.dataset.i18nHtml;
    if (dict[key]) el.innerHTML = dict[key];
  });
  const toggle = byId("lang-toggle");
  if (toggle) {
    toggle.classList.toggle("amharic", lang === "am");
    toggle.textContent = lang === "am" ? "አማ / EN" : "EN / አማ";
  }
}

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

function formatEthiopicDate(dateInputValue = new Date()) {
  try {
    const date = typeof dateInputValue === "string"
      ? new Date(`${dateInputValue}T12:00:00+03:00`)
      : dateInputValue;
    return new Intl.DateTimeFormat("en-US-u-ca-ethiopic", {
      timeZone: "Africa/Addis_Ababa",
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(date);
  } catch {
    return "";
  }
}

function updateEatClock() {
  const clock = byId("live-eat-clock");
  const ethEl = byId("live-eth-date");
  const now = new Date();
  if (clock) {
    const time = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Addis_Ababa",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now);
    clock.textContent = `EAT ${time}`;
  }
  if (ethEl) {
    const eth = formatEthiopicDate(now);
    if (eth) ethEl.textContent = eth;
  }
}

const mobileMenu = document.querySelector(".mobile-menu");
mobileMenu?.addEventListener("click", () => {
  const isExpanded = mobileMenu.getAttribute("aria-expanded") === "true";
  mobileMenu.setAttribute("aria-expanded", String(!isExpanded));
  mobileMenu.closest(".site-header").classList.toggle("menu-open", !isExpanded);
});

document.querySelector(".main-nav")?.addEventListener("click", (event) => {
  if (!event.target.closest("a")) return;
  mobileMenu?.setAttribute("aria-expanded", "false");
  mobileMenu?.closest(".site-header").classList.remove("menu-open");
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
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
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
  toastTimer = setTimeout(() => region.classList.remove("visible"), 2800);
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

function animateCounter(element, target) {
  if (!element || !Number.isFinite(target)) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) {
    element.textContent = String(target);
    return;
  }
  const start = Math.max(0, Math.floor(target * 0.45));
  const duration = 680;
  const startTime = performance.now();
  function frame(now) {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    element.textContent = String(Math.round(start + (target - start) * eased));
    if (progress < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function syncResetFiltersVisibility() {
  const hasFilters = Boolean(
    byId("filter-operator").value ||
    byId("filter-class").value ||
    byId("filter-time").value ||
    byId("sort-trips").value !== "departure_asc"
  );
  byId("reset-filters").hidden = !hasFilters;
}

function renderSkeletons(count = 6) {
  tripList.innerHTML = Array.from({ length: count }, () => '<div class="skeleton-card" aria-hidden="true"></div>').join("");
}

function renderConnections(connections, from, to) {
  connectionTripsMap = new Map();
  if (!connections?.length) {
    tripList.innerHTML = '<div class="empty-state"><strong>No direct or connecting journeys found for those filters.</strong>Try clearing a filter, choosing another date, or exploring all 34 Ethiopian destinations below.</div>';
    return;
  }
  const cards = connections.map((conn) => {
    connectionTripsMap.set(conn.leg1.id, conn.leg1);
    connectionTripsMap.set(conn.leg2.id, conn.leg2);
    return `
      <article class="connection-card">
        <div class="connection-head">
          <div>
            <strong>${escapeHtml(from)} → ${escapeHtml(conn.hub)} → ${escapeHtml(to)}</strong>
            <div class="board-meta">Combined duration ${escapeHtml(conn.totalDuration)} · ${escapeHtml(conn.layoverLabel)}</div>
          </div>
          <div class="connection-hub-pill">${conn.overnightTransfer ? "2-Day Transfer" : "Same-Day Connection"} · ${currency.format(conn.totalFare)} ETB</div>
        </div>
        <div class="connection-legs">
          <div class="connection-leg">
            <div>
              <strong>Leg 1: ${escapeHtml(conn.leg1.from)} → ${escapeHtml(conn.leg1.to)}</strong>
              <span>${escapeHtml(conn.leg1.company)} · ${escapeHtml(formatDate(conn.leg1.travelDate))} · ${escapeHtml(conn.leg1.departure)}–${escapeHtml(conn.leg1.arrival)} · ${currency.format(conn.leg1.fare)} ETB</span>
            </div>
            <button class="board-book-btn" type="button" data-conn-trip-id="${escapeHtml(conn.leg1.id)}">Book Leg 1</button>
          </div>
          <div class="connection-leg">
            <div>
              <strong>Leg 2: ${escapeHtml(conn.leg2.from)} → ${escapeHtml(conn.leg2.to)}</strong>
              <span>${escapeHtml(conn.leg2.company)} · ${escapeHtml(formatDate(conn.leg2.travelDate))} · ${escapeHtml(conn.leg2.departure)}–${escapeHtml(conn.leg2.arrival)} · ${currency.format(conn.leg2.fare)} ETB</span>
            </div>
            <button class="board-book-btn" type="button" data-conn-trip-id="${escapeHtml(conn.leg2.id)}">Book Leg 2</button>
          </div>
        </div>
      </article>`;
  }).join("");

  tripList.innerHTML = `
    <div class="connections-wrap">
      <div class="connections-banner">
        <strong>No nonstop coach between ${escapeHtml(from)} and ${escapeHtml(to)} — showing smart 1-stop connections</strong>
        <span>Book each leg separately with real-time seat locking</span>
      </div>
      ${cards}
    </div>`;
}

function renderTrips(items, summary = "", hasMore = false, connections = []) {
  byId("results-summary").textContent = summary;
  if (!items.length) {
    if (activeFilters.from && activeFilters.to) {
      renderConnections(connections, activeFilters.from, activeFilters.to);
    } else {
      tripList.innerHTML = '<div class="empty-state"><strong>No matching journeys found.</strong>Try clearing a filter, choosing another date, or exploring all 34 Ethiopian destinations below.</div>';
    }
    return;
  }
  const cards = items.map((trip, index) => {
    const availability = trip.availableSeats < 8 ? "availability low" : "availability";
    const isLuxury = String(trip.bus).toLowerCase().includes("luxury");
    const amenities = (trip.amenities ?? []).slice(0, 3).map((item) => `<span class="amenity">${escapeHtml(item)}</span>`).join("");
    const terminal = trip.terminal ?? `${trip.from} Central Bus Terminal`;
    return `
      <article class="trip-card" style="--card-idx: ${index % 6}">
        <div class="trip-company-row">
          <span class="company-badge" aria-hidden="true">${escapeHtml(trip.companyInitial)}</span>
          <span class="company-copy">
            <span class="company-name">${escapeHtml(trip.company)}</span>
            <span class="operator-verified"><span class="verified-check" aria-hidden="true">✓</span> Licensed operator</span>
          </span>
          <span class="bus-type${isLuxury ? " luxury" : ""}">${escapeHtml(trip.bus)}</span>
        </div>
        <div class="trip-timing">
          <div class="time-block"><div class="time">${escapeHtml(trip.departure)}</div><div class="city">${escapeHtml(trip.from)}</div></div>
          <div class="route-line">
            <div class="route-duration">${escapeHtml(trip.duration)}</div>
            <div class="route-track"><span class="route-runner" aria-hidden="true"></span></div>
          </div>
          <div class="time-block"><div class="time">${escapeHtml(trip.arrival)}</div><div class="city">${escapeHtml(trip.to)}</div></div>
        </div>
        <div class="trip-terminal" title="${escapeHtml(terminal)}">Terminal: ${escapeHtml(terminal)}</div>
        <div class="trip-amenities">${amenities}</div>
        <div class="trip-card-footer">
          <span class="${availability}"><span class="availability-dot"></span>${trip.availableSeats} seats left</span>
          <span class="price">${formatFare(trip.fare)}</span>
        </div>
        <button class="select-trip" type="button" data-trip-id="${escapeHtml(trip.id)}">Select Seats &amp; Book →</button>
      </article>`;
  }).join("");
  tripList.innerHTML = `${cards}${hasMore ? '<button class="load-more" type="button" data-load-more>Show more journeys</button>' : ""}`;
}

async function loadTrips(filters = activeFilters, append = false) {
  if (!append) {
    activeFilters = filters;
    nextTripOffset = null;
    renderSkeletons(6);
  }
  syncResetFiltersVisibility();
  try {
    const travelDate = dateInput.value || localDateString();
    const params = new URLSearchParams();
    if (activeFilters.from) params.set("from", activeFilters.from);
    if (activeFilters.to) params.set("to", activeFilters.to);
    if (byId("filter-operator").value) params.set("company", byId("filter-operator").value);
    if (byId("filter-class").value) params.set("busClass", byId("filter-class").value);
    if (byId("filter-time").value) params.set("timeWindow", byId("filter-time").value);
    params.set("sort", byId("sort-trips").value || "departure_asc");
    params.set("travelDate", travelDate);
    params.set("passengers", byId("passengers").value);
    params.set("limit", "6");
    params.set("offset", String(append ? nextTripOffset ?? 0 : 0));

    const data = await api(`/api/trips?${params}`);
    trips = append ? [...trips, ...data.trips] : data.trips;
    nextTripOffset = data.nextOffset;

    const headingTitle = activeFilters.to && activeFilters.from
      ? `${activeFilters.from} → ${activeFilters.to}`
      : activeFilters.to
        ? `Journeys to ${activeFilters.to}`
        : activeFilters.from
          ? `Departures from ${activeFilters.from}`
          : "Intercity Coach Departures";
    byId("results-heading").textContent = headingTitle;

    const ethDate = formatEthiopicDate(travelDate);
    const summary = data.total
      ? `${trips.length} of ${data.total} scheduled departure${data.total === 1 ? "" : "s"} · ${formatDate(travelDate)}${ethDate ? ` (${ethDate})` : ""}`
      : `${data.connections?.length ?? 0} connecting option${data.connections?.length === 1 ? "" : "s"} · ${formatDate(travelDate)}${ethDate ? ` (${ethDate})` : ""}`;
    renderTrips(trips, summary, nextTripOffset !== null, data.connections ?? []);
  } catch (error) {
    const errorState = `<div class="error-state">${escapeHtml(error.message)}</div>`;
    if (append) {
      tripList.querySelector("[data-load-more]")?.remove();
      tripList.insertAdjacentHTML("beforeend", errorState);
    } else {
      tripList.innerHTML = errorState;
    }
  }
}

async function loadDepartureBoard(hub = selectedBoardHub) {
  selectedBoardHub = hub;
  const tbody = byId("departure-board-body");
  document.querySelectorAll("[data-board-hub]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.boardHub === hub);
  });
  tbody.innerHTML = '<tr><td colspan="7" class="board-loading">Loading live departures…</td></tr>';
  try {
    const params = new URLSearchParams({
      from: hub,
      travelDate: dateInput.value || localDateString(),
      passengers: byId("passengers").value,
      sort: "departure_asc",
      limit: "8",
    });
    const data = await api(`/api/trips?${params}`);
    boardTrips = data.trips;
    if (!boardTrips.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="board-loading">No departures scheduled for the selected passenger count.</td></tr>';
      return;
    }
    tbody.innerHTML = boardTrips.map((trip) => {
      const low = trip.availableSeats < 10;
      return `
        <tr>
          <td class="board-time">${escapeHtml(trip.departure)}</td>
          <td>
            <div class="board-dest">${escapeHtml(trip.to)}</div>
            <div class="board-meta">Arrives ${escapeHtml(trip.arrival)} · ${escapeHtml(trip.duration)}</div>
          </td>
          <td>
            <div><strong>${escapeHtml(trip.company)}</strong></div>
            <div class="board-meta">${escapeHtml(trip.bus)}</div>
          </td>
          <td class="board-meta">${escapeHtml(trip.terminal ?? `${trip.from} Terminal`)}</td>
          <td><span class="status-pill">${low ? "Filling fast" : "On schedule"} · ${trip.availableSeats} left</span></td>
          <td><strong>${currency.format(trip.fare)} ETB</strong></td>
          <td><button type="button" class="board-book-btn" data-board-trip-id="${escapeHtml(trip.id)}">Select</button></td>
        </tr>`;
    }).join("");
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="7" class="board-loading">${escapeHtml(error.message)}</td></tr>`;
  }
}

function renderCorridors() {
  if (!networkData) return;
  const tabs = byId("corridor-tabs");
  const grid = byId("hub-grid");
  tabs.innerHTML = networkData.corridors.map((corridor) => `
    <button type="button" class="corridor-tab${corridor.id === selectedCorridorId ? " active" : ""}" data-corridor-id="${escapeHtml(corridor.id)}">
      ${escapeHtml(corridor.name)}
    </button>
  `).join("");
  const current = networkData.corridors.find((c) => c.id === selectedCorridorId) ?? networkData.corridors[0];
  grid.innerHTML = current.hubs.map((hub) => `
    <button type="button" class="hub-card" data-hub-city="${escapeHtml(hub.city)}">
      <strong>${escapeHtml(hub.city)}${hub.isCountryside ? '<span class="hub-badge-rural">Countryside</span>' : ""}</strong>
      <span>${hub.routes} daily route${hub.routes === 1 ? "" : "s"} · ${escapeHtml(current.region)}</span>
      <span class="hub-card-fare">${hub.minFare ? `From ${currency.format(hub.minFare)} ETB` : "View schedules"} →</span>
    </button>
  `).join("");
}

function renderOperators() {
  if (!networkData) return;
  const grid = byId("operator-grid");
  grid.innerHTML = networkData.operators.map((op) => `
    <button type="button" class="operator-card" data-operator-filter="${escapeHtml(op.name)}">
      <span class="operator-avatar" aria-hidden="true">${escapeHtml(op.initial)}</span>
      <span>
        <strong>${escapeHtml(op.name)}</strong>
        <span>${op.tripCount} active routes · ${escapeHtml(op.classes.join(", "))}</span>
      </span>
    </button>
  `).join("");
}

async function loadNetwork() {
  const data = await api("/api/network");
  networkData = data;
  const { locations, majorCities = [], countrysideTowns = [], stats } = data;
  if (Array.isArray(locations) && locations.length >= 2) {
    const origin = byId("origin");
    const destination = byId("destination");
    const prevOrigin = origin.value;
    const prevDestination = destination.value;
    const populateSelect = (select) => {
      if (majorCities.length && countrysideTowns.length) {
        const majorGroup = document.createElement("optgroup");
        majorGroup.label = "Major Cities & Regional Hubs";
        majorCities.forEach((city) => majorGroup.appendChild(new Option(city, city)));
        const ruralGroup = document.createElement("optgroup");
        ruralGroup.label = "Countryside & Woreda Towns";
        countrysideTowns.forEach((town) => ruralGroup.appendChild(new Option(town, town)));
        select.replaceChildren(majorGroup, ruralGroup);
      } else {
        select.replaceChildren(...locations.map((loc) => new Option(loc, loc)));
      }
    };
    populateSelect(origin);
    populateSelect(destination);
    origin.value = locations.includes(prevOrigin) ? prevOrigin : "Addis Ababa";
    destination.value = locations.includes(prevDestination) && prevDestination !== origin.value
      ? prevDestination
      : (locations.includes("Gondar") && origin.value !== "Gondar" ? "Gondar" : locations.find((l) => l !== origin.value));
  }
  animateCounter(byId("stat-locations"), stats.totalLocations);
  animateCounter(byId("stat-trips"), stats.totalTrips);
  animateCounter(byId("stat-countryside"), stats.totalCountryside ?? countrysideTowns.length);
  renderCorridors();
  renderOperators();
}

function clearHoldTimer() {
  if (holdTimerInterval) {
    clearInterval(holdTimerInterval);
    holdTimerInterval = null;
  }
}

async function releaseActiveHold(silent = true) {
  clearHoldTimer();
  if (!activeHold) return;
  const holdId = activeHold.id;
  activeHold = null;
  try {
    await api(`/api/holds/${encodeURIComponent(holdId)}`, { method: "DELETE", keepalive: true });
  } catch {
    if (!silent) showToast("Your previous seat hold will expire automatically in 5 minutes.");
  }
}

async function openSeatPicker(trip) {
  await releaseActiveHold(true);
  selectedTrip = trip;
  selectedSeats = new Set();
  renderSeatPicker();
  if (!dialog.open) dialog.showModal();
}

function seatPosition(seatNumber) {
  const col = (Number(seatNumber) - 1) % 4;
  return col === 0 || col === 3 ? "Window" : "Aisle";
}

function autoPickSeats(mode) {
  if (!selectedTrip) return;
  const needed = Number(byId("passengers").value);
  const taken = new Set(selectedTrip.unavailableSeats ?? []);
  const allSeats = Array.from({ length: selectedTrip.totalSeats }, (_, i) => String(i + 1))
    .filter((s) => !taken.has(s));

  let candidates = allSeats;
  if (mode === "window") {
    const windows = allSeats.filter((s) => seatPosition(s) === "Window");
    const aisles = allSeats.filter((s) => seatPosition(s) !== "Window");
    candidates = [...windows, ...aisles];
  }
  selectedSeats = new Set(candidates.slice(0, needed));
  renderSeatPicker();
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
      const position = column === 0 || column === 3 ? "Window" : "Aisle";
      return `<button type="button" class="seat${chosen ? " selected" : ""}${unavailable ? " taken" : ""}" data-seat="${seat}" title="Seat ${seat} (${position})" aria-label="Seat ${seat}, ${position}${unavailable ? ", unavailable" : chosen ? ", selected" : ""}" aria-pressed="${chosen}"${unavailable ? " disabled" : ""}>${seat}</button>`;
    });
    rows.push(`<div class="seat-row">${buttons.slice(0, 2).join("")}<span></span>${buttons.slice(2).join("")}</div>`);
  }
  return rows.join("");
}

function renderSeatPicker(error = "") {
  const selectedDate = selectedTrip.travelDate ?? dateInput.value ?? localDateString();
  const passengerCount = Number(byId("passengers").value);
  const total = selectedTrip.fare * selectedSeats.size;
  const remaining = Math.max(0, passengerCount - selectedSeats.size);
  const seatTags = [...selectedSeats]
    .sort((a, b) => Number(a) - Number(b))
    .map((s) => `<span class="seat-tag">Seat ${escapeHtml(s)} · ${seatPosition(s)}</span>`)
    .join("");
  dialogContent.innerHTML = `
    <span class="dialog-kicker">Step 1 of 2 · Seat Map</span>
    <h2 id="dialog-title">Select your coach seats</h2>
    <p class="dialog-intro">Seats are locked exclusively for 5 minutes once you continue to passenger details.</p>
    <div class="dialog-trip-summary">
      <div class="summary-route"><span>${escapeHtml(selectedTrip.from)}</span><span>→</span><span>${escapeHtml(selectedTrip.to)}</span></div>
      <div class="summary-details">${escapeHtml(selectedTrip.company)} · ${escapeHtml(selectedTrip.bus)} · ${escapeHtml(selectedTrip.departure)} EAT · ${escapeHtml(formatDate(selectedDate))}</div>
    </div>
    <div class="seat-section-title">
      <span>Choose ${passengerCount} seat${passengerCount === 1 ? "" : "s"}</span>
      <span class="seat-legend">
        <span class="legend-item"><span class="legend-box available"></span>Available</span>
        <span class="legend-item"><span class="legend-box selected"></span>Selected</span>
        <span class="legend-item"><span class="legend-box taken"></span>Taken</span>
      </span>
    </div>
    <div class="seat-tools">
      <button type="button" class="seat-tool-btn" data-seat-auto="window">Auto-pick Window</button>
      <button type="button" class="seat-tool-btn" data-seat-auto="front">Auto-pick Front</button>
      <button type="button" class="seat-tool-btn" data-seat-auto="clear">Clear</button>
    </div>
    <div class="bus-layout">
      <div class="bus-front"><span>DRIVER · FRONT</span><span class="steering-wheel" aria-hidden="true">◎</span></div>
      ${seatMapMarkup()}
    </div>
    <div class="dialog-price-row">
      <div class="seat-tags">${seatTags || '<span class="board-meta">No seats selected yet</span>'}</div>
      <strong class="dialog-total">${formatFare(total)}</strong>
    </div>
    <button class="primary-button" id="lock-seats-btn" type="button"${remaining === 0 ? "" : " disabled"}>
      ${remaining === 0 ? "Lock Seats &amp; Continue →" : `Select ${remaining} more seat${remaining === 1 ? "" : "s"}`}
    </button>
    ${error ? `<div class="booking-error" role="alert">${escapeHtml(error)}</div>` : ""}`;
}

function startHoldCountdown() {
  clearHoldTimer();
  const update = () => {
    const el = byId("hold-countdown");
    if (!el || !activeHold) return;
    const msLeft = Math.max(0, activeHold.expiresAt - Date.now());
    const totalSec = Math.floor(msLeft / 1000);
    const min = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const sec = String(totalSec % 60).padStart(2, "0");
    el.textContent = `${min}:${sec}`;
    if (msLeft <= 0) {
      clearHoldTimer();
      showToast("Your 5-minute seat hold expired. Please select seats again.");
      activeHold = null;
      renderSeatPicker("Seat hold expired. Please choose your seats again.");
    }
  };
  update();
  holdTimerInterval = setInterval(update, 1000);
}

function renderPassengerStep(error = "") {
  if (!activeHold || !selectedTrip) return;
  const total = selectedTrip.fare * activeHold.seats.length;
  dialogContent.innerHTML = `
    <span class="dialog-kicker">Step 2 of 2 · Passenger &amp; Payment</span>
    <h2 id="dialog-title">Complete your reservation</h2>
    <div class="hold-timer-banner">
      <span>Seats <strong>${activeHold.seats.map(escapeHtml).join(", ")}</strong> locked for you</span>
      <span>Expires in <strong id="hold-countdown">05:00</strong></span>
    </div>
    <form id="passenger-form">
      <div class="form-grid">
        <div>
          <label class="form-label" for="passenger-name">Passenger full name (as on Fayda ID)</label>
          <input class="form-control" id="passenger-name" name="passengerName" required minlength="2" maxlength="100" autocomplete="name" placeholder="Abebe Bikila">
        </div>
        <div>
          <label class="form-label" for="passenger-phone">Ethiopian mobile</label>
          <input class="form-control" id="passenger-phone" name="phone" type="tel" required maxlength="18" autocomplete="tel" placeholder="+251912345678">
        </div>
      </div>

      <div class="fan-field-group">
        <div class="fan-label-row">
          <label class="form-label" for="passenger-fan">National ID (Fayda FAN · 16 digits)</label>
          <button type="button" class="fan-sample-btn" id="fill-sample-fan">Use Sample FAN</button>
        </div>
        <input class="form-control fan-input" id="passenger-fan" name="nationalIdFan" inputmode="numeric" required maxlength="19" autocomplete="off" placeholder="1234 5678 9012 3456">
        <div class="fan-hint" id="fan-status-hint">Enter your 16-digit Fayda Alias Number (FAN) to link your boarding pass.</div>
      </div>

      <span class="form-label">Simulated checkout method</span>
      <div class="payment-methods">
        <label class="payment-option"><input type="radio" name="paymentMethod" value="Telebirr" checked><span>Telebirr</span></label>
        <label class="payment-option"><input type="radio" name="paymentMethod" value="CBE Birr"><span>CBE Birr</span></label>
        <label class="payment-option"><input type="radio" name="paymentMethod" value="Chapa"><span>Chapa</span></label>
        <label class="payment-option"><input type="radio" name="paymentMethod" value="Bank Card"><span>Bank Card</span></label>
      </div>

      <div class="dialog-price-row">
        <span>Total fare (${activeHold.seats.length} seat${activeHold.seats.length === 1 ? "" : "s"})</span>
        <strong class="dialog-total">${formatFare(total)}</strong>
      </div>

      <div class="dialog-actions-row">
        <button class="secondary-button" id="back-to-seats" type="button">← Seats</button>
        <button class="primary-button" type="submit">Confirm &amp; Issue Boarding Pass</button>
      </div>
    </form>
    <div class="demo-notice">Simulation notice: Selecting Telebirr, CBE Birr, Chapa, or Bank Card demonstrates checkout flow only — no real money is charged.</div>
    ${error ? `<div class="booking-error" role="alert">${escapeHtml(error)}</div>` : ""}`;
  startHoldCountdown();
}

async function lockSelectedSeats() {
  const btn = byId("lock-seats-btn");
  if (!btn || !selectedTrip || !selectedSeats.size) return;
  btn.disabled = true;
  btn.textContent = "Locking seats…";
  try {
    const held = await api("/api/holds", {
      method: "POST",
      body: JSON.stringify({
        tripId: selectedTrip.id,
        seats: [...selectedSeats].sort((a, b) => Number(a) - Number(b)),
        passengerCount: Number(byId("passengers").value),
        travelDate: selectedTrip.travelDate ?? dateInput.value ?? localDateString(),
      }),
    });
    activeHold = held.hold;
    renderPassengerStep();
  } catch (error) {
    await loadTrips();
    selectedTrip = trips.find((t) => t.id === selectedTrip.id) ?? selectedTrip;
    selectedSeats.clear();
    renderSeatPicker(error.message);
  }
}

async function createBooking(event) {
  event.preventDefault();
  if (!activeHold || !selectedTrip) return;
  const form = event.target;
  const formData = new FormData(form);
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = "Issuing boarding pass…";
  try {
    const data = await api("/api/bookings", {
      method: "POST",
      body: JSON.stringify({
        holdId: activeHold.id,
        passengerName: formData.get("passengerName"),
        phone: String(formData.get("phone") ?? "").replace(/\s+/g, ""),
        nationalIdFan: String(formData.get("nationalIdFan") ?? "").replace(/[\s-]+/g, ""),
        paymentMethod: formData.get("paymentMethod") || "Demo Checkout",
        travelDate: activeHold.travelDate,
      }),
    });
    clearHoldTimer();
    activeHold = null;
    renderTicket(data.booking);
    await Promise.all([updateTripCount(), loadTrips(), loadDepartureBoard()]);
  } catch (error) {
    renderPassengerStep(error.message);
  }
}

function generateQrSvg(seedText) {
  const size = 9;
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const cells = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const isFinder = (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);
      let filled = false;
      if (isFinder) {
        const lr = r >= size - 3 ? r - (size - 3) : r;
        const lc = c >= size - 3 ? c - (size - 3) : c;
        filled = lr === 0 || lr === 2 || lc === 0 || lc === 2 || (lr === 1 && lc === 1);
      } else {
        hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
        filled = (hash >>> 24) % 2 === 0;
      }
      if (filled) {
        cells.push(`<rect x="${c * 10 + 4}" y="${r * 10 + 4}" width="8" height="8" rx="1.5" fill="#12241c"/>`);
      }
    }
  }
  return `<svg viewBox="0 0 96 96" aria-label="Digital verification matrix for ${escapeHtml(seedText)}"><rect width="96" height="96" rx="8" fill="#fff"/>${cells.join("")}</svg>`;
}

function renderTicket(booking) {
  const ethDate = formatEthiopicDate(booking.travelDate);
  dialogContent.innerHTML = `
    <span class="dialog-kicker">Confirmed Demo Reservation</span>
    <h2 id="dialog-title">Digital Boarding Pass</h2>
    <p class="dialog-intro">Present this reference at the departure terminal bay 30 minutes before departure.</p>
    <div class="boarding-pass">
      <div class="boarding-header">
        <div>
          <small>BOOKING REFERENCE</small>
          <strong>${escapeHtml(booking.reference)}</strong>
        </div>
        <svg class="ticket-check-svg" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <circle cx="16" cy="16" r="14" stroke="currentColor" stroke-width="2" opacity="0.35"/>
          <path d="M9.5 16.5 14 21l8.5-9.5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
      <div class="boarding-body">
        <ul class="ticket-facts">
          <li><span>Passenger</span><strong>${escapeHtml(booking.passengerName)}</strong></li>
          ${booking.fanMasked ? `<li><span>National ID (Fayda FAN)</span><strong>${escapeHtml(booking.fanMasked)}</strong></li>` : ""}
          <li><span>Route</span><strong>${escapeHtml(booking.from)} → ${escapeHtml(booking.to)}</strong></li>
          <li><span>Operator</span><strong>${escapeHtml(booking.company)} (${escapeHtml(booking.bus ?? "Coach")})</strong></li>
          <li><span>Terminal &amp; Gate</span><strong>${escapeHtml(booking.terminal ?? `${booking.from} Terminal`)} · ${escapeHtml(booking.boardingGate ?? "Gate A1")}</strong></li>
          <li><span>Date &amp; Time</span><strong>${escapeHtml(formatDate(booking.travelDate))}${ethDate ? ` (${escapeHtml(ethDate)})` : ""} · ${escapeHtml(booking.departure)} EAT</strong></li>
          <li><span>Seat${booking.seats.length === 1 ? "" : "s"}</span><strong>${booking.seats.map(escapeHtml).join(", ")}</strong></li>
          <li><span>Total Paid (${escapeHtml(booking.paymentMethod ?? "Demo")})</span><strong>${currency.format(booking.totalFare)} ETB</strong></li>
        </ul>
        <div class="qr-box">
          ${generateQrSvg(booking.reference)}
          <small>${escapeHtml(booking.reference)}</small>
        </div>
      </div>
    </div>
    <div class="ticket-caveat">Demo notice: Local reservation only. No real payment was collected and this pass cannot be used for physical boarding.</div>
    <div class="dialog-actions-row">
      <button class="secondary-button" type="button" data-copy-ref="${escapeHtml(booking.reference)}">Copy Ref</button>
      <button class="secondary-button" type="button" data-return-from="${escapeHtml(booking.to)}" data-return-to="${escapeHtml(booking.from)}">Book Return</button>
      <button class="secondary-button" type="button" id="print-pass-btn">Print</button>
      <button class="primary-button" id="done-booking" type="button">Done</button>
    </div>`;
}

async function openVerifyDialog() {
  await releaseActiveHold(true);
  dialogContent.innerHTML = `
    <span class="dialog-kicker">Terminal Verification Portal</span>
    <h2 id="dialog-title">Verify Boarding Reference</h2>
    <p class="dialog-intro">Enter a booking reference code (e.g. ST-XXXXXXXX) to verify reservation validity and terminal gate assignment.</p>
    <form class="verify-form" id="verify-form">
      <input class="form-control" id="verify-ref-input" name="reference" required placeholder="ST-XXXXXXXX" autocomplete="off">
      <button class="primary-button" style="flex:0 0 auto;width:auto;margin-top:0;padding:0 18px;" type="submit">Verify</button>
    </form>
    <div class="verify-result" id="verify-result"></div>`;
  if (!dialog.open) dialog.showModal();
}

async function handleVerifySubmit(event) {
  event.preventDefault();
  const ref = byId("verify-ref-input").value.trim().toUpperCase();
  const resultEl = byId("verify-result");
  if (!ref) return;
  resultEl.innerHTML = '<div class="loading-state" style="padding:18px;">Checking transit registry…</div>';
  try {
    const { booking } = await api(`/api/bookings/${encodeURIComponent(ref)}`);
    const cancelled = booking.status === "cancelled-demo";
    resultEl.innerHTML = `
      <div class="verify-card">
        <span class="verify-status ${cancelled ? "cancelled" : "valid"}">${cancelled ? "✕ CANCELLED RESERVATION" : "✓ VALID BOARDING PASS"}</span>
        <ul class="ticket-facts" style="margin-top:10px;">
          <li><span>Reference</span><strong>${escapeHtml(booking.reference)}</strong></li>
          <li><span>Passenger</span><strong>${escapeHtml(booking.passengerName)}</strong></li>
          ${booking.fanMasked ? `<li><span>National ID (Fayda FAN)</span><strong>${escapeHtml(booking.fanMasked)}</strong></li>` : ""}
          <li><span>Route</span><strong>${escapeHtml(booking.from)} → ${escapeHtml(booking.to)}</strong></li>
          <li><span>Departure</span><strong>${escapeHtml(formatDate(booking.travelDate))} · ${escapeHtml(booking.departure)} EAT</strong></li>
          <li><span>Seats</span><strong>${booking.seats.map(escapeHtml).join(", ")}</strong></li>
          <li><span>Terminal &amp; Gate</span><strong>${escapeHtml(booking.terminal ?? `${booking.from} Terminal`)} · ${escapeHtml(booking.boardingGate ?? "Gate A1")}</strong></li>
        </ul>
      </div>`;
  } catch (error) {
    resultEl.innerHTML = `<div class="error-state" style="padding:16px;">${escapeHtml(error.message)}</div>`;
  }
}

async function cancelBooking(reference) {
  try {
    await api(`/api/bookings/${encodeURIComponent(reference)}/cancel`, { method: "POST" });
    await Promise.all([updateTripCount(), loadTrips(), loadDepartureBoard()]);
    showToast("Demo booking cancelled. Seats have been returned to inventory.");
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
    cachedBookings = bookings;
    const activeCount = bookings.filter((booking) => booking.status !== "cancelled-demo").length;
    badge.textContent = String(activeCount);
    badge.hidden = activeCount === 0;
  } catch (error) {
    showToast(`Could not load bookings: ${error.message}`);
  }
}

function renderBookingHistoryList(query = "") {
  const container = byId("history-list-container");
  if (!container) return;
  const term = query.trim().toLowerCase();
  const filtered = cachedBookings
    .slice()
    .reverse()
    .filter((b) =>
      !term ||
      b.reference.toLowerCase().includes(term) ||
      b.passengerName.toLowerCase().includes(term) ||
      b.from.toLowerCase().includes(term) ||
      b.to.toLowerCase().includes(term)
    );
  container.innerHTML = filtered.length
    ? filtered.map((booking) => {
        const cancelled = booking.status === "cancelled-demo";
        return `
          <article class="history-item">
            <div class="history-item-head">
              <strong>${escapeHtml(booking.from)} → ${escapeHtml(booking.to)}</strong>
              <span class="history-ticket${cancelled ? " cancelled" : ""}">${cancelled ? "CANCELLED" : "CONFIRMED"} · ${escapeHtml(booking.reference)}</span>
            </div>
            <div class="history-item-meta">
              ${escapeHtml(booking.passengerName)}${booking.fanMasked ? ` · FAN ${escapeHtml(booking.fanMasked)}` : ""} · ${escapeHtml(formatDate(booking.travelDate))} at ${escapeHtml(booking.departure)} EAT · Seat${booking.seats.length === 1 ? "" : "s"} ${booking.seats.map(escapeHtml).join(", ")} · ${currency.format(booking.totalFare)} ETB
            </div>
            <div class="history-actions">
              <button class="view-pass-btn" type="button" data-view-ref="${escapeHtml(booking.reference)}">View Boarding Pass</button>
              ${cancelled ? "" : `<button class="cancel-button" type="button" data-cancel-reference="${escapeHtml(booking.reference)}">Cancel Booking</button>`}
            </div>
          </article>`;
      }).join("")
    : '<div class="empty-state">No matching bookings found on this device.</div>';
}

async function showBookingHistory() {
  await releaseActiveHold(true);
  dialogContent.innerHTML = `
    <span class="dialog-kicker">Reservation Ledger</span>
    <h2 id="dialog-title">My Trips &amp; Boarding Passes</h2>
    <p class="dialog-intro">Manage your local reservations, inspect QR boarding passes, or release seats.</p>
    <div class="history-search">
      <input class="form-control" id="history-search-input" type="search" placeholder="Search by reference (ST-...), city, or passenger name">
    </div>
    <div class="trip-history" id="history-list-container"><div class="loading-state">Loading reservations…</div></div>`;
  if (!dialog.open) dialog.showModal();
  try {
    const { bookings } = await api("/api/bookings");
    cachedBookings = bookings;
    renderBookingHistoryList();
  } catch (error) {
    byId("history-list-container").innerHTML = `<div class="error-state">${escapeHtml(error.message)}</div>`;
  }
}

function selectCityFromExplorer(city) {
  const origin = byId("origin");
  const destination = byId("destination");
  if (city === "Addis Ababa") {
    origin.value = "Addis Ababa";
    loadTrips({ from: "Addis Ababa" });
  } else {
    if (origin.value === city) origin.value = "Addis Ababa";
    destination.value = city;
    loadTrips({ from: origin.value, to: city });
  }
  byId("results").scrollIntoView({ behavior: "smooth", block: "start" });
}

function setupScrollReveal() {
  const elements = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window)) {
    elements.forEach((el) => el.classList.add("in-view"));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add("in-view");
        observer.unobserve(entry.target);
      }
    }
  }, { threshold: 0.08 });
  elements.forEach((el) => observer.observe(el));
}

async function initialize() {
  updateEatClock();
  setInterval(updateEatClock, 30_000);
  setupScrollReveal();
  await updateTripCount();
  try {
    await loadNetwork();
  } catch (error) {
    showToast(`Could not load network data: ${error.message}`);
  }
  await Promise.all([loadTrips({}), loadDepartureBoard("Addis Ababa")]);
}

byId("lang-toggle").addEventListener("click", () => {
  applyLanguage(currentLang === "en" ? "am" : "en");
});

byId("verify-ticket-button").addEventListener("click", openVerifyDialog);

byId("search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const from = byId("origin").value;
  const to = byId("destination").value;
  if (from === to) {
    showToast("Departure and destination cities must be different.");
    return;
  }
  loadTrips({ from, to });
  byId("results").scrollIntoView({ behavior: "smooth", block: "start" });
});

[dateInput, byId("passengers")].forEach((control) => {
  control.addEventListener("change", () => {
    loadTrips(activeFilters);
    loadDepartureBoard(selectedBoardHub);
  });
});

byId("swap-locations").addEventListener("click", (event) => {
  const button = event.currentTarget;
  button.classList.toggle("swapped");
  const origin = byId("origin");
  const destination = byId("destination");
  const currentOrigin = origin.value;
  origin.value = destination.value;
  destination.value = currentOrigin;
});

byId("clear-search").addEventListener("click", () => {
  byId("filter-operator").value = "";
  byId("filter-class").value = "";
  byId("filter-time").value = "";
  byId("sort-trips").value = "departure_asc";
  loadTrips({});
  byId("results").scrollIntoView({ behavior: "smooth", block: "start" });
});

["filter-operator", "filter-class", "filter-time", "sort-trips"].forEach((id) => {
  byId(id).addEventListener("change", () => loadTrips(activeFilters));
});

byId("reset-filters").addEventListener("click", () => {
  byId("filter-operator").value = "";
  byId("filter-class").value = "";
  byId("filter-time").value = "";
  byId("sort-trips").value = "departure_asc";
  loadTrips(activeFilters);
});

document.querySelector(".quick-routes").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-route-from]");
  if (!chip) return;
  const from = chip.dataset.routeFrom;
  const to = chip.dataset.routeTo;
  byId("origin").value = from;
  byId("destination").value = to;
  loadTrips({ from, to });
  byId("results").scrollIntoView({ behavior: "smooth", block: "start" });
});

document.querySelector(".network-map")?.addEventListener("click", (event) => {
  const node = event.target.closest("[data-map-city]");
  if (!node) return;
  selectCityFromExplorer(node.dataset.mapCity);
});

document.querySelector(".network-map")?.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const node = event.target.closest("[data-map-city]");
  if (!node) return;
  event.preventDefault();
  selectCityFromExplorer(node.dataset.mapCity);
});

document.querySelector(".network-map")?.addEventListener("mouseover", (event) => {
  const node = event.target.closest("[data-map-city]");
  const hint = byId("map-hover-hint");
  if (hint) hint.textContent = node ? `VIEW ${node.dataset.mapCity.toUpperCase()}` : "CLICK A CITY HUB";
});

byId("trip-list").addEventListener("click", (event) => {
  const moreButton = event.target.closest("[data-load-more]");
  if (moreButton) {
    moreButton.disabled = true;
    moreButton.textContent = "Loading more departures…";
    loadTrips(activeFilters, true);
    return;
  }
  const connBtn = event.target.closest("[data-conn-trip-id]");
  if (connBtn) {
    const trip = connectionTripsMap.get(connBtn.dataset.connTripId);
    if (trip) openSeatPicker(trip);
    return;
  }
  const button = event.target.closest("[data-trip-id]");
  if (!button) return;
  const trip = trips.find((item) => item.id === button.dataset.tripId);
  if (trip) openSeatPicker(trip);
});

byId("board-hubs").addEventListener("click", (event) => {
  const btn = event.target.closest("[data-board-hub]");
  if (!btn) return;
  loadDepartureBoard(btn.dataset.boardHub);
});

byId("departure-board-body").addEventListener("click", (event) => {
  const btn = event.target.closest("[data-board-trip-id]");
  if (!btn) return;
  const trip = boardTrips.find((t) => t.id === btn.dataset.boardTripId);
  if (trip) openSeatPicker(trip);
});

byId("corridor-tabs").addEventListener("click", (event) => {
  const btn = event.target.closest("[data-corridor-id]");
  if (!btn) return;
  selectedCorridorId = btn.dataset.corridorId;
  renderCorridors();
});

byId("hub-grid").addEventListener("click", (event) => {
  const card = event.target.closest("[data-hub-city]");
  if (!card) return;
  selectCityFromExplorer(card.dataset.hubCity);
});

byId("operator-grid").addEventListener("click", (event) => {
  const card = event.target.closest("[data-operator-filter]");
  if (!card) return;
  byId("filter-operator").value = card.dataset.operatorFilter;
  loadTrips({});
  byId("results").scrollIntoView({ behavior: "smooth", block: "start" });
});

byId("my-trips-button").addEventListener("click", showBookingHistory);

dialog.addEventListener("close", () => {
  releaseActiveHold(true);
});

dialog.addEventListener("input", (event) => {
  if (event.target.id === "history-search-input") {
    renderBookingHistoryList(event.target.value);
  }
  if (event.target.id === "passenger-fan") {
    const digits = event.target.value.replace(/\D/g, "").slice(0, 16);
    event.target.value = digits.replace(/(\d{4})(?=\d)/g, "$1 ");
    const hint = byId("fan-status-hint");
    if (hint) {
      const valid = digits.length === 16 && !/^(\d)\1{15}$/.test(digits);
      hint.className = `fan-hint ${valid ? "valid" : digits.length === 16 ? "invalid" : ""}`;
      hint.textContent = valid
        ? `✓ 16-digit Fayda FAN linked (ends in ${digits.slice(-4)})`
        : digits.length === 16
          ? "Repeated-digit FAN numbers are not accepted."
          : `${digits.length} / 16 digits entered`;
    }
  }
});

dialog.addEventListener("click", async (event) => {
  if (event.target === dialog) {
    dialog.close();
    return;
  }
  if (event.target.closest("#fill-sample-fan")) {
    const fanInput = byId("passenger-fan");
    if (fanInput) {
      fanInput.value = "4829 1037 5642 8913";
      fanInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return;
  }
  const autoSeatBtn = event.target.closest("[data-seat-auto]");
  if (autoSeatBtn) {
    const mode = autoSeatBtn.dataset.seatAuto;
    if (mode === "clear") {
      selectedSeats.clear();
      renderSeatPicker();
    } else {
      autoPickSeats(mode);
    }
    return;
  }
  if (event.target.closest("#lock-seats-btn")) {
    await lockSelectedSeats();
    return;
  }
  if (event.target.closest("#back-to-seats")) {
    await releaseActiveHold(true);
    renderSeatPicker();
    return;
  }
  if (event.target.closest("#print-pass-btn")) {
    window.print();
    return;
  }
  const returnBtn = event.target.closest("[data-return-from]");
  if (returnBtn) {
    const from = returnBtn.dataset.returnFrom;
    const to = returnBtn.dataset.returnTo;
    dialog.close();
    byId("origin").value = from;
    byId("destination").value = to;
    loadTrips({ from, to });
    byId("results").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const copyBtn = event.target.closest("[data-copy-ref]");
  if (copyBtn) {
    const ref = copyBtn.dataset.copyRef;
    try {
      await navigator.clipboard.writeText(ref);
      showToast(`Copied reference ${ref}`);
    } catch {
      showToast(`Reference: ${ref}`);
    }
    return;
  }
  const viewBtn = event.target.closest("[data-view-ref]");
  if (viewBtn) {
    const booking = cachedBookings.find((b) => b.reference === viewBtn.dataset.viewRef);
    if (booking) renderTicket(booking);
    return;
  }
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
    return;
  }
  if (event.target.closest("#done-booking")) dialog.close();
});

dialog.addEventListener("submit", (event) => {
  if (event.target.id === "passenger-form") createBooking(event);
  if (event.target.id === "verify-form") handleVerifySubmit(event);
});

dateInput.min = localDateString();
dateInput.value = localDateString();
initialize();
