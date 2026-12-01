import { createServer as createHttpServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const publicDir = join(root, "public");
const defaultDatabase = process.env.DATABASE_PATH ?? join(root, ".data", "database.json");
const holdDuration = 5 * 60 * 1000;
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

const locations = [
  "Addis Ababa",
  "Adama",
  "Arba Minch",
  "Axum",
  "Bahir Dar",
  "Debre Birhan",
  "Debre Markos",
  "Dessie",
  "Dire Dawa",
  "Gondar",
  "Harar",
  "Hawassa",
  "Jimma",
  "Lalibela",
  "Mekelle",
  "Nekemte",
  "Shashamane",
  "Wolaita Sodo",
];

const routeDefinitions = [
  { from: "Addis Ababa", to: "Gondar", departure: "05:30", minutes: 630, fare: 145000, seats: 40, company: "Selam Bus", bus: "Executive coach", amenities: ["Wi-Fi", "AC", "USB"], id: "trip-addis-gondar" },
  { from: "Addis Ababa", to: "Gondar", departure: "07:00", minutes: 670, fare: 119000, seats: 40, company: "Golden Bus", bus: "Standard coach", amenities: ["AC", "Reclining seats"], id: "trip-addis-gondar-late" },
  { from: "Addis Ababa", to: "Bahir Dar", departure: "06:15", minutes: 570, fare: 128000, seats: 36, company: "Sky Bus", bus: "Luxury coach", amenities: ["AC", "USB", "Refreshments"], id: "trip-addis-bahir-dar" },
  { from: "Addis Ababa", to: "Adama", departure: "05:15", minutes: 90, fare: 25000, seats: 42, company: "Selam Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Hawassa", departure: "06:00", minutes: 270, fare: 55000, seats: 40, company: "Selam Bus", bus: "Executive coach", amenities: ["AC", "USB", "Wi-Fi"] },
  { from: "Addis Ababa", to: "Mekelle", departure: "04:45", minutes: 675, fare: 155000, seats: 40, company: "Golden Bus", bus: "Luxury coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Dire Dawa", departure: "05:45", minutes: 420, fare: 90000, seats: 38, company: "Sky Bus", bus: "Executive coach", amenities: ["AC", "Refreshments"] },
  { from: "Addis Ababa", to: "Jimma", departure: "06:00", minutes: 330, fare: 68000, seats: 40, company: "Selam Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Arba Minch", departure: "05:30", minutes: 540, fare: 110000, seats: 36, company: "Sky Bus", bus: "Luxury coach", amenities: ["AC", "Refreshments"] },
  { from: "Addis Ababa", to: "Dessie", departure: "06:00", minutes: 360, fare: 75000, seats: 40, company: "Golden Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Debre Markos", departure: "06:30", minutes: 300, fare: 62000, seats: 40, company: "Selam Bus", bus: "Executive coach", amenities: ["AC", "Wi-Fi"] },
  { from: "Addis Ababa", to: "Shashamane", departure: "06:15", minutes: 210, fare: 45000, seats: 40, company: "Golden Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Addis Ababa", to: "Wolaita Sodo", departure: "06:00", minutes: 300, fare: 67000, seats: 40, company: "Selam Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Axum", departure: "04:30", minutes: 840, fare: 175000, seats: 40, company: "Golden Bus", bus: "Luxury coach", amenities: ["AC", "Refreshments"] },
  { from: "Addis Ababa", to: "Lalibela", departure: "05:00", minutes: 720, fare: 155000, seats: 36, company: "Sky Bus", bus: "Luxury coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Debre Birhan", departure: "06:45", minutes: 180, fare: 36000, seats: 40, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Addis Ababa", to: "Nekemte", departure: "06:00", minutes: 390, fare: 80000, seats: 40, company: "Golden Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Harar", departure: "05:30", minutes: 510, fare: 105000, seats: 40, company: "Sky Bus", bus: "Executive coach", amenities: ["AC", "Wi-Fi"] },
  { from: "Bahir Dar", to: "Gondar", departure: "06:30", minutes: 210, fare: 52000, seats: 36, company: "Sky Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Bahir Dar", to: "Dessie", departure: "06:00", minutes: 330, fare: 65000, seats: 36, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Dessie", to: "Mekelle", departure: "06:00", minutes: 300, fare: 62000, seats: 40, company: "Golden Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Mekelle", to: "Axum", departure: "07:00", minutes: 270, fare: 65000, seats: 36, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Adama", to: "Dire Dawa", departure: "06:00", minutes: 300, fare: 68000, seats: 40, company: "Sky Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Hawassa", to: "Arba Minch", departure: "07:00", minutes: 240, fare: 58000, seats: 36, company: "Golden Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Jimma", to: "Nekemte", departure: "06:30", minutes: 270, fare: 55000, seats: 36, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Harar", to: "Dire Dawa", departure: "07:30", minutes: 90, fare: 22000, seats: 36, company: "Sky Bus", bus: "Standard coach", amenities: ["AC"] },
];

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function addMinutes(time, minutes) {
  const [hours, mins] = time.split(":").map(Number);
  const total = (hours * 60 + mins + minutes) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

function createTrip(route, from, to, departure, id) {
  return {
    id: id ?? `trip-${slug(from)}-${slug(to)}`,
    company: route.company,
    companyInitial: route.company[0],
    from,
    to,
    departure,
    arrival: addMinutes(departure, route.minutes),
    duration: formatDuration(route.minutes),
    bus: route.bus,
    amenities: route.amenities,
    fare: route.fare,
    totalSeats: route.seats,
  };
}

const seedTrips = routeDefinitions.flatMap((route) => {
  const routeId = route.id ?? `trip-${slug(route.from)}-${slug(route.to)}`;
  const reverseId = `trip-${slug(route.to)}-${slug(route.from)}${route.id === "trip-addis-gondar-late" ? "-late" : ""}`;
  return [
    createTrip(route, route.from, route.to, route.departure, routeId),
    createTrip(route, route.to, route.from, "07:00", reverseId),
  ];
});

function addisDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Addis_Ababa",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function isValidTravelDate(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  ) return false;
  return value >= addisDate();
}

function publicBooking(booking) {
  const { phone, ticketCode, id, ...summary } = booking;
  return summary;
}

function createInitialState() {
  return { version: 2, trips: seedTrips, holds: [], bookings: [] };
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 10_000) {
      const error = new Error("Request body is too large.");
      error.status = 413;
      throw error;
    }
  }
  let value;
  try {
    value = JSON.parse(body);
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.status = 400;
    throw error;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    const error = new Error("Request body must be a JSON object.");
    error.status = 400;
    throw error;
  }
  return value;
}

export function createAppServer({ databasePath = defaultDatabase } = {}) {
  let state;
  let queue = Promise.resolve();

  async function loadState() {
    if (state) return state;
    try {
      state = JSON.parse(await readFile(databasePath, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      state = createInitialState();
      await saveState();
      return state;
    }
    if (
      !state ||
      !Array.isArray(state.trips) ||
      !Array.isArray(state.holds) ||
      !Array.isArray(state.bookings)
    ) {
      throw new Error("The local database has an invalid structure.");
    }
    const existingTripIds = new Set(state.trips.map((trip) => trip.id));
    const missingTrips = seedTrips.filter((trip) => !existingTripIds.has(trip.id));
    state.version = 2;
    state.trips.push(...missingTrips);
    if (missingTrips.length) await saveState();
    return state;
  }

  async function saveState() {
    await mkdir(dirname(databasePath), { recursive: true });
    const temporaryPath = `${databasePath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporaryPath, JSON.stringify(state, null, 2));
      await rename(temporaryPath, databasePath);
    } catch (error) {
      await rm(temporaryPath, { force: true });
      throw error;
    }
  }

  function serialize(operation) {
    const result = queue.then(operation);
    queue = result.catch(() => {});
    return result;
  }

  function pruneExpiredHolds() {
    const now = Date.now();
    state.holds = state.holds.filter((hold) => hold.expiresAt > now);
  }

  function availableSeats(tripId, travelDate) {
    const trip = state.trips.find((item) => item.id === tripId);
    if (!trip) return [];
    const occupied = new Set([
      ...state.bookings
        .filter((booking) => booking.tripId === tripId &&
          booking.travelDate === travelDate && booking.status !== "cancelled-demo")
        .flatMap((booking) => booking.seats),
      ...state.holds
        .filter((hold) => hold.tripId === tripId &&
          (hold.travelDate === travelDate || !hold.travelDate))
        .flatMap((hold) => hold.seats),
    ]);
    return Array.from({ length: trip.totalSeats }, (_, index) => String(index + 1))
      .filter((seat) => !occupied.has(seat));
  }

  return createHttpServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost");
      if (request.method === "GET" && url.pathname === "/api/health") {
        return sendJson(response, 200, { status: "ok", mode: "demo" });
      }

      if (request.method === "GET" && url.pathname === "/api/locations") {
        return sendJson(response, 200, { locations });
      }

      await loadState();
      pruneExpiredHolds();

      if (request.method === "GET" && url.pathname === "/api/trips") {
        const from = (url.searchParams.get("from") ?? "").trim().toLowerCase();
        const to = (url.searchParams.get("to") ?? "").trim().toLowerCase();
        const travelDate = url.searchParams.get("travelDate") ?? addisDate();
        const passengerCount = Number(url.searchParams.get("passengers") ?? "1");
        if (!isValidTravelDate(travelDate)) {
          return sendJson(response, 400, { error: "Choose a valid travel date." });
        }
        if (!Number.isInteger(passengerCount) || passengerCount < 1 || passengerCount > 6) {
          return sendJson(response, 400, { error: "Choose between one and six passengers." });
        }
        if (
          (from && !locations.some((location) => location.toLowerCase() === from)) ||
          (to && !locations.some((location) => location.toLowerCase() === to))
        ) {
          return sendJson(response, 400, { error: "Choose a departure and destination in Ethiopia." });
        }
        if (from && to && from === to) {
          return sendJson(response, 400, { error: "Departure and destination must be different." });
        }
        const trips = state.trips
          .filter((trip) =>
            (!from || trip.from.toLowerCase() === from) &&
            (!to || trip.to.toLowerCase() === to)
          )
          .map((trip) => {
            const available = new Set(availableSeats(trip.id, travelDate));
            if (available.size < passengerCount) return null;
            const unavailableSeats = Array.from(
              { length: trip.totalSeats },
              (_, index) => String(index + 1)
            ).filter((seat) => !available.has(seat));
            return { ...trip, travelDate, unavailableSeats, availableSeats: available.size };
          })
          .filter(Boolean);
        const limit = Number(url.searchParams.get("limit") ?? "100");
        const offset = Number(url.searchParams.get("offset") ?? "0");
        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
          return sendJson(response, 400, { error: "Trip page size must be between 1 and 100." });
        }
        if (!Number.isInteger(offset) || offset < 0 || offset > 10_000) {
          return sendJson(response, 400, { error: "Trip page offset is invalid." });
        }
        const page = trips.slice(offset, offset + limit);
        const nextOffset = offset + page.length < trips.length ? offset + page.length : null;
        return sendJson(response, 200, { trips: page, total: trips.length, nextOffset });
      }

      if (request.method === "GET" && url.pathname === "/api/bookings") {
        return sendJson(response, 200, {
          bookings: state.bookings.map(publicBooking),
        });
      }

      if (request.method === "POST" && url.pathname === "/api/holds") {
        return serialize(async () => {
          const input = await readJson(request);
          const trip = state.trips.find((item) => item.id === input.tripId);
          const seats = Array.isArray(input.seats) ? input.seats.map(String) : [];
          const passengerCount = Number(input.passengerCount);
          const travelDate = input.travelDate;
          if (!trip) {
            return sendJson(response, 404, { error: "Trip not found." });
          }
          if (
            !Number.isInteger(passengerCount) ||
            passengerCount < 1 ||
            passengerCount > 6 ||
            seats.length !== passengerCount ||
            new Set(seats).size !== seats.length
          ) {
            return sendJson(response, 400, {
              error: "Choose one distinct seat for each of your passengers (up to six).",
            });
          }
          if (!isValidTravelDate(travelDate)) {
            return sendJson(response, 400, { error: "Choose a valid travel date." });
          }
          const validSeats = new Set(
            Array.from({ length: trip.totalSeats }, (_, index) => String(index + 1))
          );
          if (seats.some((seat) => !validSeats.has(seat))) {
            return sendJson(response, 400, { error: "One or more seats are invalid." });
          }
          const available = new Set(availableSeats(trip.id, travelDate));
          if (seats.some((seat) => !available.has(seat))) {
            return sendJson(response, 409, {
              error: "One or more seats were just taken. Please choose again.",
            });
          }
          const hold = {
            id: randomUUID(),
            tripId: trip.id,
            travelDate,
            passengerCount,
            seats,
            expiresAt: Date.now() + holdDuration,
          };
          state.holds.push(hold);
          await saveState();
          return sendJson(response, 201, { hold });
        });
      }

      if (request.method === "DELETE" && url.pathname.startsWith("/api/holds/")) {
        return serialize(async () => {
          const holdId = url.pathname.slice("/api/holds/".length);
          const previousLength = state.holds.length;
          state.holds = state.holds.filter((hold) => hold.id !== holdId);
          if (state.holds.length !== previousLength) await saveState();
          response.writeHead(204);
          return response.end();
        });
      }

      if (request.method === "POST" && url.pathname === "/api/bookings") {
        return serialize(async () => {
          const input = await readJson(request);
          const hold = state.holds.find(
            (item) => item.id === input.holdId && item.expiresAt > Date.now()
          );
          const name = typeof input.passengerName === "string"
            ? input.passengerName.trim()
            : "";
          const phone = typeof input.phone === "string" ? input.phone.trim() : "";
          if (!hold) {
            return sendJson(response, 410, {
              error: "Your seat hold expired. Please select your seats again.",
            });
          }
          if (name.length < 2 || name.length > 100) {
            return sendJson(response, 400, {
              error: "Enter a passenger name between 2 and 100 characters.",
            });
          }
          if (!/^(?:\+251|0)9\d{8}$/.test(phone)) {
            return sendJson(response, 400, {
              error: "Enter a valid Ethiopian mobile number, such as +251912345678.",
            });
          }
          if (
            !isValidTravelDate(input.travelDate) ||
            input.travelDate !== hold.travelDate ||
            !Array.isArray(hold.seats) ||
            hold.seats.length !== hold.passengerCount
          ) {
            return sendJson(response, 400, {
              error: "Your seat reservation is invalid. Please choose your seats again.",
            });
          }
          const trip = state.trips.find((item) => item.id === hold.tripId);
          if (!trip) {
            return sendJson(response, 404, { error: "Trip not found." });
          }
          const booking = {
            id: randomUUID(),
            reference: `ST-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`,
            tripId: trip.id,
            company: trip.company,
            from: trip.from,
            to: trip.to,
            departure: trip.departure,
            travelDate: input.travelDate,
            passengerName: name,
            phone,
            seats: hold.seats,
            totalFare: trip.fare * hold.seats.length,
            status: "confirmed-demo",
            ticketCode: randomUUID(),
            createdAt: new Date().toISOString(),
          };
          state.holds = state.holds.filter((item) => item.id !== hold.id);
          state.bookings.push(booking);
          await saveState();
          return sendJson(response, 201, { booking: publicBooking(booking) });
        });
      }

      const cancelMatch = url.pathname.match(/^\/api\/bookings\/([^/]+)\/cancel$/);
      if (request.method === "POST" && cancelMatch) {
        return serialize(async () => {
          const reference = cancelMatch[1];
          const booking = state.bookings.find((item) => item.reference === reference);
          if (!booking) {
            return sendJson(response, 404, { error: "Booking not found." });
          }
          if (booking.status === "cancelled-demo") {
            return sendJson(response, 409, { error: "This demo booking is already cancelled." });
          }
          if (booking.travelDate < addisDate()) {
            return sendJson(response, 409, { error: "A past journey cannot be cancelled." });
          }
          booking.status = "cancelled-demo";
          booking.cancelledAt = new Date().toISOString();
          await saveState();
          return sendJson(response, 200, { booking: publicBooking(booking) });
        });
      }

      if (request.method === "GET" && url.pathname.startsWith("/api/")) {
        return sendJson(response, 404, { error: "API endpoint not found." });
      }

      if (request.method !== "GET" && request.method !== "HEAD") {
        return sendJson(response, 405, { error: "Method not allowed." });
      }

      const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
      const filePath = normalize(join(publicDir, requestedPath));
      if (!filePath.startsWith(`${publicDir}\\`) && filePath !== publicDir) {
        return sendJson(response, 403, { error: "Forbidden." });
      }
      let contents;
      try {
        contents = await readFile(filePath);
      } catch (error) {
        if (error.code === "ENOENT" || error.code === "EISDIR") {
          return sendJson(response, 404, { error: "Page not found." });
        }
        throw error;
      }
      response.writeHead(200, {
        "content-type": mimeTypes[extname(filePath)] ?? "application/octet-stream",
        "cache-control": "no-cache",
      });
      return response.end(request.method === "HEAD" ? undefined : contents);
    } catch (error) {
      console.error(error);
      if (!response.headersSent) {
        sendJson(response, error.status ?? 500, {
          error: error.status ? error.message : "The server could not complete your request.",
        });
      }
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 3000);
  const server = createAppServer();
  server.listen(port, "127.0.0.1", () => {
    console.log(`Smart Transport demo running at http://127.0.0.1:${port}`);
    console.log("Demo checkout is simulated; no real payments are processed.");
  });
}
