# Wayfare — Smart Transportation

A mobile-friendly intercity bus-booking MVP for Ethiopia, built from the supplied
Smart Transportation requirements. It includes a zero-dependency Node.js API, an
official Ethiopian intercity portal (`EN / አማ`), 60 Ethiopian departure/destination
locations (34 major hubs and 26 countryside/woreda towns), 204 directional sample
trips, 1-stop connecting route discovery, date-specific seat holds, Ethiopian phone
and 16-digit National ID (Fayda FAN) format validation, digital boarding passes,
ticket verification, and demo booking cancellation.

## Run locally

Requires Node.js 20 or newer. No package installation is needed.

```powershell
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Use `npm run dev` for
automatic server restarts and `npm test` for the focused API tests.

The demo stores bookings in `.data/database.json` on this device. It is intentionally
git-ignored. Set `DATABASE_PATH` to use a different local JSON file or `PORT` to
choose another local port.

## Try the booking flow

1. Pick a departure, destination (major city or countryside town), date, and passenger count.
2. Select a trip (or 1-stop connecting legs) and seats, then enter a passenger name, Ethiopian mobile number, and 16-digit National ID (Fayda FAN).
3. Submit to create a sample booking and inspect the Fayda-linked digital boarding pass and reference.

Seat holds expire after five minutes. Seat inventory is scoped to the selected
travel date, and requests are serialized within one running process so concurrent
users cannot reserve the same seat for that trip and date. Cancelling a demo booking
releases its seats. The sample checkout does **not** collect money or issue a valid
boarding ticket.

## Implementation boundaries

This repository is an MVP/demo, not a production-ready ticketing service. It has no
real user accounts, role-based access, company tenant isolation, payment-provider
integration, QR ticket verification, production database, or durable distributed
seat locking. JSON persistence and in-process locking are for local demonstration
only. Before production, implement the recommended React/TypeScript, NestJS,
MySQL 8 and Prisma architecture; add database transactions and tenant-scoped
authorization; and integrate payment providers only using approved server-side
credentials and callbacks. Confirm legal, cancellation, refund, and operator
requirements before launch.

Demo fares are whole ETB amounts represented as integers; times represent
Africa/Addis_Ababa (East Africa Time). Production monetary storage must use a
decimal database type, not floating-point values.

## API preview

- `GET /api/health` — demo health check
- `GET /api/locations` — supported Ethiopian cities and countryside towns
- `GET /api/network` — operators, regional corridors, countryside hubs, and live counts
- `GET /api/trips?from=Addis%20Ababa&to=Gondar&travelDate=YYYY-MM-DD&passengers=1&limit=6&offset=0` — paginated trip search, filters/sorting, dated seat availability, and 1-stop connections
- `POST /api/holds` — reserve seats for a specific trip date and passenger count
- `DELETE /api/holds/:id` — release a temporary seat hold
- `POST /api/bookings` — validate passenger details (including 16-digit Fayda FAN) and create a demo booking
- `GET /api/bookings` — list sanitized local demo booking summaries
- `GET /api/bookings/:reference` — verify a demo booking summary by reference
- `POST /api/bookings/:reference/cancel` — cancel a demo booking and release its seats

## Supplied requirements

The supplied PDF covers multi-company operations, six user roles, trip search,
seat locking, payments and refunds, tickets, boarding, notifications, reporting,
Ethiopian localization, and a 15-phase production roadmap. This MVP implements a
small public passenger-facing demo. It does not claim that the full platform
requirements have been completed.
