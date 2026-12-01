# Wayfare — Smart Transportation

A mobile-friendly intercity bus-booking MVP for Ethiopia, built from the supplied
Smart Transportation requirements. It includes a small Node.js API, a responsive
booking experience, server-side seat holds, Ethiopian phone validation, and local
demo bookings.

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

1. Pick a departure, destination, date and passenger count.
2. Select a trip and seats, then enter a passenger name and Ethiopian mobile number.
3. Submit to create a sample booking and inspect the demo reference.

Seat holds expire after five minutes. Requests are serialized within the running
process so competing users cannot reserve the same seat through this demo server.
The sample checkout does **not** collect money or issue a valid boarding ticket.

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
- `GET /api/trips?from=Addis%20Ababa&to=Gondar` — trip search and seat availability
- `POST /api/holds` — reserve one to six seats for five minutes
- `POST /api/bookings` — validate passenger details and create a demo booking
- `GET /api/bookings` — list local demo bookings

## Supplied requirements

The supplied PDF covers multi-company operations, six user roles, trip search,
seat locking, payments and refunds, tickets, boarding, notifications, reporting,
Ethiopian localization, and a 15-phase production roadmap. This MVP implements a
small public passenger-facing demo. It does not claim that the full platform
requirements have been completed.
