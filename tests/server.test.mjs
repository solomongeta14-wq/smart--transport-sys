import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createAppServer } from "../server.mjs";

async function withServer(run) {
  const directory = await mkdtemp(join(tmpdir(), "wayfare-test-"));
  const server = createAppServer({ databasePath: join(directory, "database.json") });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
    await rm(directory, { recursive: true, force: true });
  }
}

async function post(baseUrl, path, body) {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("health and trip search return the demo service and matching routes", async () => {
  await withServer(async (url) => {
    const health = await fetch(`${url}/api/health`);
    assert.deepEqual(await health.json(), { status: "ok", mode: "demo" });

    const response = await fetch(`${url}/api/trips?from=Addis%20Ababa&to=Gondar`);
    const { trips } = await response.json();
    assert.equal(trips.length, 2);
    assert.ok(trips.every((trip) => trip.availableSeats === trip.totalSeats));
    assert.ok(trips.every((trip) => trip.unavailableSeats.length === 0));
  });
});

test("rejects competing holds for the same trip seat", async () => {
  await withServer(async (url) => {
    const responses = await Promise.all([
      post(url, "/api/holds", { tripId: "trip-addis-gondar", seats: ["1"] }),
      post(url, "/api/holds", { tripId: "trip-addis-gondar", seats: ["1"] }),
    ]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);

    const available = await fetch(`${url}/api/trips?to=Gondar`);
    const { trips } = await available.json();
    assert.equal(trips[0].availableSeats, 39);
    assert.ok(trips[0].unavailableSeats.includes("1"));

    const hold = await responses.find((response) => response.status === 201).json();
    const release = await fetch(`${url}/api/holds/${hold.hold.id}`, { method: "DELETE" });
    assert.equal(release.status, 204);
    const availableAgain = await fetch(`${url}/api/trips?to=Gondar`);
    const { trips: releasedTrips } = await availableAgain.json();
    assert.equal(releasedTrips[0].availableSeats, 40);
  });
});

test("validates Ethiopian phone numbers and creates a demo ticket after a hold", async () => {
  await withServer(async (url) => {
    const holdResponse = await post(url, "/api/holds", {
      tripId: "trip-addis-gondar",
      seats: ["2", "3"],
    });
    const { hold } = await holdResponse.json();

    const invalid = await post(url, "/api/bookings", {
      holdId: hold.id,
      passengerName: "Solomon",
      phone: "12345",
      travelDate: "2026-12-10",
    });
    assert.equal(invalid.status, 400);

    const invalidDate = await post(url, "/api/bookings", {
      holdId: hold.id,
      passengerName: "Solomon Geta",
      phone: "+251912345678",
      travelDate: "2026-02-31",
    });
    assert.equal(invalidDate.status, 400);

    const valid = await post(url, "/api/bookings", {
      holdId: hold.id,
      passengerName: "Solomon Geta",
      phone: "+251912345678",
      travelDate: "2026-12-10",
    });
    assert.equal(valid.status, 201);
    const { booking } = await valid.json();
    assert.equal(booking.seats.length, 2);
    assert.equal(booking.totalFare, 290000);
    assert.equal(booking.status, "confirmed-demo");

    const bookingsResponse = await fetch(`${url}/api/bookings`);
    const { bookings } = await bookingsResponse.json();
    assert.equal(bookings.length, 1);
    assert.equal(bookings[0].reference, booking.reference);
  });
});
