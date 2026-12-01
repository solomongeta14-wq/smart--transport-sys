import { createServer as createHttpServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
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

const seedTrips = [
  {
    id: "trip-addis-gondar",
    company: "Selam Bus",
    companyInitial: "S",
    from: "Addis Ababa",
    to: "Gondar",
    departure: "05:30",
    arrival: "16:00",
    duration: "10h 30m",
    bus: "Executive coach",
    amenities: ["Wi-Fi", "AC", "USB"],
    fare: 145000,
    totalSeats: 40,
  },
  {
    id: "trip-addis-bahir-dar",
    company: "Sky Bus",
    companyInitial: "S",
    from: "Addis Ababa",
    to: "Bahir Dar",
    departure: "06:15",
    arrival: "15:45",
    duration: "9h 30m",
    bus: "Luxury coach",
    amenities: ["AC", "USB", "Refreshments"],
    fare: 128000,
    totalSeats: 36,
  },
  {
    id: "trip-addis-gondar-late",
    company: "Golden Bus",
    companyInitial: "G",
    from: "Addis Ababa",
    to: "Gondar",
    departure: "07:00",
    arrival: "18:10",
    duration: "11h 10m",
    bus: "Standard coach",
    amenities: ["AC", "Reclining seats"],
    fare: 119000,
    totalSeats: 40,
  },
];

function createInitialState() {
  return { trips: seedTrips, holds: [], bookings: [] };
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
  try {
    return JSON.parse(body);
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.status = 400;
    throw error;
  }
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
    }
    return state;
  }

  async function saveState() {
    await mkdir(dirname(databasePath), { recursive: true });
    await writeFile(databasePath, JSON.stringify(state, null, 2));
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

  function availableSeats(tripId) {
    const trip = state.trips.find((item) => item.id === tripId);
    if (!trip) return [];
    const occupied = new Set([
      ...state.bookings
        .filter((booking) => booking.tripId === tripId)
        .flatMap((booking) => booking.seats),
      ...state.holds
        .filter((hold) => hold.tripId === tripId)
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

      await loadState();
      pruneExpiredHolds();

      if (request.method === "GET" && url.pathname === "/api/trips") {
        const from = (url.searchParams.get("from") ?? "").trim().toLowerCase();
        const to = (url.searchParams.get("to") ?? "").trim().toLowerCase();
        const trips = state.trips
          .filter((trip) =>
            (!from || trip.from.toLowerCase().includes(from)) &&
            (!to || trip.to.toLowerCase().includes(to))
          )
          .map((trip) => {
            const available = new Set(availableSeats(trip.id));
            const unavailableSeats = Array.from(
              { length: trip.totalSeats },
              (_, index) => String(index + 1)
            ).filter((seat) => !available.has(seat));
            return { ...trip, unavailableSeats, availableSeats: available.size };
          });
        return sendJson(response, 200, { trips });
      }

      if (request.method === "GET" && url.pathname === "/api/bookings") {
        return sendJson(response, 200, { bookings: state.bookings });
      }

      if (request.method === "POST" && url.pathname === "/api/holds") {
        return serialize(async () => {
          const input = await readJson(request);
          const trip = state.trips.find((item) => item.id === input.tripId);
          const seats = Array.isArray(input.seats)
            ? [...new Set(input.seats.map(String))]
            : [];
          if (!trip || !seats.length || seats.length > 6) {
            return sendJson(response, 400, {
              error: "Choose a trip and between one and six seats.",
            });
          }
          const validSeats = new Set(
            Array.from({ length: trip.totalSeats }, (_, index) => String(index + 1))
          );
          if (seats.some((seat) => !validSeats.has(seat))) {
            return sendJson(response, 400, { error: "One or more seats are invalid." });
          }
          const available = new Set(availableSeats(trip.id));
          if (seats.some((seat) => !available.has(seat))) {
            return sendJson(response, 409, {
              error: "One or more seats were just taken. Please choose again.",
            });
          }
          const hold = {
            id: randomUUID(),
            tripId: trip.id,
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
            typeof input.travelDate !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(input.travelDate) ||
            Number.isNaN(Date.parse(`${input.travelDate}T00:00:00Z`)) ||
            new Date(`${input.travelDate}T00:00:00Z`).toISOString().slice(0, 10) !== input.travelDate
          ) {
            return sendJson(response, 400, { error: "Choose a valid travel date." });
          }
          const trip = state.trips.find((item) => item.id === hold.tripId);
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
          return sendJson(response, 201, { booking });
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
