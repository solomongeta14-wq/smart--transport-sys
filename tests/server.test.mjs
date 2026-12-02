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

function futureDate(days = 3) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function post(baseUrl, path, body) {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function search(baseUrl, { from, to, travelDate, passengers = 1 } = {}) {
  const params = new URLSearchParams({ travelDate: travelDate ?? futureDate(), passengers: String(passengers) });
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return fetch(`${baseUrl}/api/trips?${params}`);
}

test("locations and trip search cover expanded Ethiopian routes", async () => {
  await withServer(async (url) => {
    const health = await fetch(`${url}/api/health`);
    assert.deepEqual(await health.json(), { status: "ok", mode: "demo" });

    const locationsResponse = await fetch(`${url}/api/locations`);
    const { locations, countrysideTowns } = await locationsResponse.json();
    assert.ok(locations.length >= 60);
    assert.ok(countrysideTowns.length >= 26);
    assert.ok(locations.includes("Lalibela"));
    assert.ok(locations.includes("Debark"));
    assert.ok(locations.includes("Konso"));
    assert.ok(locations.includes("Jinka"));
    assert.ok(locations.includes("Bonga"));
    assert.ok(locations.includes("Gode"));

    const networkResponse = await fetch(`${url}/api/network`);
    const network = await networkResponse.json();
    assert.ok(network.stats.totalLocations >= 60);
    assert.ok(network.stats.totalCountryside >= 26);
    assert.ok(network.stats.totalTrips >= 190);
    assert.ok(network.operators.length >= 6);
    assert.equal(network.corridors.length, 5);

    const allTrips = await search(url);
    assert.ok((await allTrips.json()).total >= 190);

    const countrysideTrip = await search(url, {
      from: "Gondar",
      to: "Debark",
    });
    assert.equal((await countrysideTrip.json()).trips.length, 1);

    const filteredByCompany = await fetch(
      `${url}/api/trips?travelDate=${futureDate()}&company=Abay%20Bus&sort=fare_asc`
    );
    const abayData = await filteredByCompany.json();
    assert.ok(abayData.trips.length >= 4);
    assert.ok(abayData.trips.every((trip) => trip.company === "Abay Bus"));
    assert.ok(abayData.trips[0].fare <= abayData.trips[abayData.trips.length - 1].fare);

    const firstPageResponse = await fetch(
      `${url}/api/trips?travelDate=${futureDate()}&limit=6&offset=0`
    );
    const firstPage = await firstPageResponse.json();
    assert.equal(firstPage.trips.length, 6);
    assert.equal(firstPage.nextOffset, 6);
    const secondPageResponse = await fetch(
      `${url}/api/trips?travelDate=${futureDate()}&limit=6&offset=6`
    );
    const secondPage = await secondPageResponse.json();
    assert.equal(secondPage.trips.length, 6);
    assert.ok(firstPage.trips.every(
      (trip) => !secondPage.trips.some((otherTrip) => otherTrip.id === trip.id)
    ));

    const outbound = await search(url, {
      from: "Adama",
      to: "Dire Dawa",
      passengers: 2,
    });
    const { trips } = await outbound.json();
    assert.equal(trips.length, 1);
    assert.equal(trips[0].from, "Adama");
    assert.equal(trips[0].to, "Dire Dawa");
    assert.equal(trips[0].availableSeats, trips[0].totalSeats);

    const returnTrip = await search(url, {
      from: "Dire Dawa",
      to: "Adama",
    });
    assert.equal((await returnTrip.json()).trips.length, 1);

    const invalidRoute = await search(url, {
      from: "Addis Ababa",
      to: "Addis Ababa",
    });
    assert.equal(invalidRoute.status, 400);

    const invalidPage = await fetch(
      `${url}/api/trips?travelDate=${futureDate()}&limit=500`
    );
    assert.equal(invalidPage.status, 400);
  });
});

test("seat holds are concurrency-safe, date-specific, and releasable", async () => {
  await withServer(async (url) => {
    const travelDate = futureDate(2);
    const otherDate = futureDate(3);
    const wrongPassengerCount = await post(url, "/api/holds", {
      tripId: "trip-addis-gondar",
      seats: ["1"],
      passengerCount: 2,
      travelDate,
    });
    assert.equal(wrongPassengerCount.status, 400);

    const request = () => post(url, "/api/holds", {
      tripId: "trip-addis-gondar",
      seats: ["1"],
      passengerCount: 1,
      travelDate,
    });
    const responses = await Promise.all([request(), request()]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);

    const heldDate = await search(url, {
      from: "Addis Ababa",
      to: "Gondar",
      travelDate,
    });
    const { trips } = await heldDate.json();
    assert.equal(trips[0].availableSeats, 39);
    assert.ok(trips[0].unavailableSeats.includes("1"));

    const otherTravelDate = await search(url, {
      from: "Addis Ababa",
      to: "Gondar",
      travelDate: otherDate,
    });
    const { trips: otherTrips } = await otherTravelDate.json();
    assert.equal(otherTrips[0].availableSeats, 40);

    const created = await responses.find((response) => response.status === 201).json();
    const release = await fetch(`${url}/api/holds/${created.hold.id}`, { method: "DELETE" });
    assert.equal(release.status, 204);
    const availableAgain = await search(url, {
      from: "Addis Ababa",
      to: "Gondar",
      travelDate,
    });
    const { trips: releasedTrips } = await availableAgain.json();
    assert.equal(releasedTrips[0].availableSeats, 40);
  });
});

test("booking validates passenger data and cancellation returns seats", async () => {
  await withServer(async (url) => {
    const travelDate = futureDate();
    const holdResponse = await post(url, "/api/holds", {
      tripId: "trip-addis-gondar",
      seats: ["2", "3"],
      passengerCount: 2,
      travelDate,
    });
    const { hold } = await holdResponse.json();

    const invalid = await post(url, "/api/bookings", {
      holdId: hold.id,
      passengerName: "Solomon",
      phone: "12345",
      nationalIdFan: "4829103756428913",
      travelDate,
    });
    assert.equal(invalid.status, 400);

    const invalidFan = await post(url, "/api/bookings", {
      holdId: hold.id,
      passengerName: "Solomon Geta",
      phone: "+251912345678",
      nationalIdFan: "12345",
      travelDate,
    });
    assert.equal(invalidFan.status, 400);

    const invalidDate = await post(url, "/api/bookings", {
      holdId: hold.id,
      passengerName: "Solomon Geta",
      phone: "+251912345678",
      nationalIdFan: "4829103756428913",
      travelDate: "2026-02-31",
    });
    assert.equal(invalidDate.status, 400);

    const valid = await post(url, "/api/bookings", {
      holdId: hold.id,
      passengerName: "Solomon Geta",
      phone: "+251912345678",
      nationalIdFan: "4829 1037 5642 8913",
      travelDate,
    });
    assert.equal(valid.status, 201);
    const { booking } = await valid.json();
    assert.equal(booking.seats.length, 2);
    assert.equal(booking.totalFare, 290000);
    assert.equal(booking.status, "confirmed-demo");
    assert.equal(booking.phone, undefined);
    assert.equal(booking.nationalIdFan, undefined);
    assert.equal(booking.fanMasked, "**** **** **** 8913");
    assert.equal(booking.ticketCode, undefined);

    const cancelled = await post(
      url,
      `/api/bookings/${booking.reference}/cancel`,
      {}
    );
    assert.equal(cancelled.status, 200);
    const cancelledData = await cancelled.json();
    assert.equal(cancelledData.booking.status, "cancelled-demo");

    const duplicateCancel = await post(
      url,
      `/api/bookings/${booking.reference}/cancel`,
      {}
    );
    assert.equal(duplicateCancel.status, 409);

    const available = await search(url, {
      from: "Addis Ababa",
      to: "Gondar",
      travelDate,
    });
    const { trips } = await available.json();
    assert.equal(trips[0].availableSeats, 40);

    const bookingsResponse = await fetch(`${url}/api/bookings`);
    const { bookings } = await bookingsResponse.json();
    assert.equal(bookings.length, 1);
    assert.equal(bookings[0].reference, booking.reference);
    assert.equal(bookings[0].status, "cancelled-demo");
    assert.equal(bookings[0].phone, undefined);

    const lookupFound = await fetch(`${url}/api/bookings/${booking.reference}`);
    assert.equal(lookupFound.status, 200);
    const lookedUp = await lookupFound.json();
    assert.equal(lookedUp.booking.reference, booking.reference);
    assert.equal(lookedUp.booking.phone, undefined);

    const lookupMissing = await fetch(`${url}/api/bookings/ST-DOESNOTEXIST`);
    assert.equal(lookupMissing.status, 404);

    const connectingResponse = await search(url, {
      from: "Dire Dawa",
      to: "Gondar",
      travelDate,
    });
    const connectingData = await connectingResponse.json();
    assert.equal(connectingData.trips.length, 0);
    assert.ok(Array.isArray(connectingData.connections));
    assert.ok(connectingData.connections.length >= 1);
    assert.equal(connectingData.connections[0].leg1.from, "Dire Dawa");
    assert.equal(connectingData.connections[0].leg2.to, "Gondar");
    assert.ok(connectingData.connections[0].totalFare > 0);
  });
});
