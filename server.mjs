import { createServer as createHttpServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, extname, join, normalize, sep } from "node:path";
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

const majorCities = [
  "Addis Ababa",
  "Adama",
  "Ambo",
  "Arba Minch",
  "Asosa",
  "Axum",
  "Bahir Dar",
  "Bale Robe",
  "Bishoftu",
  "Debre Birhan",
  "Debre Markos",
  "Debre Tabor",
  "Dessie",
  "Dilla",
  "Dire Dawa",
  "Gambela",
  "Gondar",
  "Harar",
  "Hawassa",
  "Hosaena",
  "Jijiga",
  "Jimma",
  "Kombolcha",
  "Lalibela",
  "Mekelle",
  "Mizan Teferi",
  "Nekemte",
  "Semera",
  "Shashamane",
  "Shire",
  "Weldiya",
  "Wolaita Sodo",
  "Wolkite",
  "Ziway",
];

const countrysideTowns = [
  "Adigrat",
  "Adwa",
  "Asella",
  "Awash",
  "Bale Goba",
  "Bati",
  "Bedele",
  "Bonga",
  "Butajira",
  "Chiro",
  "Debark",
  "Dembi Dolo",
  "Dodola",
  "Finote Selam",
  "Gode",
  "Gorgora",
  "Injibara",
  "Jinka",
  "Kebri Dehar",
  "Kemise",
  "Konso",
  "Moyale",
  "Sekota",
  "Tepi",
  "Yabello",
  "Yirgalem",
];

const locations = [...majorCities, ...countrysideTowns].sort((a, b) => a.localeCompare(b));

const routeDefinitions = [
  { from: "Addis Ababa", to: "Gondar", departure: "05:30", minutes: 630, fare: 145000, seats: 40, company: "Selam Bus", bus: "Executive coach", amenities: ["Wi-Fi", "AC", "USB"], id: "trip-addis-gondar" },
  { from: "Addis Ababa", to: "Gondar", departure: "07:00", minutes: 670, fare: 119000, seats: 40, company: "Golden Bus", bus: "Standard coach", amenities: ["AC", "Reclining seats"], id: "trip-addis-gondar-late", suffix: "-late" },
  { from: "Addis Ababa", to: "Bahir Dar", departure: "06:15", minutes: 570, fare: 128000, seats: 36, company: "Sky Bus", bus: "Luxury coach", amenities: ["AC", "USB", "Refreshments"], id: "trip-addis-bahir-dar" },
  { from: "Addis Ababa", to: "Bahir Dar", departure: "05:15", reverseDeparture: "06:00", minutes: 555, fare: 136000, seats: 40, company: "Abay Bus", bus: "Executive coach", amenities: ["Wi-Fi", "AC", "USB"], suffix: "-express" },
  { from: "Addis Ababa", to: "Adama", departure: "05:15", minutes: 90, fare: 25000, seats: 42, company: "Selam Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Adama", departure: "08:30", reverseDeparture: "10:30", minutes: 95, fare: 22000, seats: 40, company: "Oda Bus", bus: "Standard coach", amenities: ["AC", "USB"], suffix: "-mid" },
  { from: "Addis Ababa", to: "Adama", departure: "14:00", reverseDeparture: "16:30", minutes: 90, fare: 28000, seats: 36, company: "Sky Bus", bus: "Luxury coach", amenities: ["Wi-Fi", "AC", "Refreshments"], suffix: "-pm" },
  { from: "Addis Ababa", to: "Hawassa", departure: "06:00", minutes: 270, fare: 55000, seats: 40, company: "Selam Bus", bus: "Executive coach", amenities: ["AC", "USB", "Wi-Fi"] },
  { from: "Addis Ababa", to: "Hawassa", departure: "07:30", reverseDeparture: "08:00", minutes: 255, fare: 64000, seats: 36, company: "Sky Bus", bus: "Luxury coach", amenities: ["Wi-Fi", "AC", "Refreshments"], suffix: "-vip" },
  { from: "Addis Ababa", to: "Hawassa", departure: "13:00", reverseDeparture: "13:30", minutes: 275, fare: 52000, seats: 40, company: "Habesha Coach", bus: "Standard coach", amenities: ["AC", "USB"], suffix: "-pm" },
  { from: "Addis Ababa", to: "Mekelle", departure: "04:45", minutes: 675, fare: 155000, seats: 40, company: "Golden Bus", bus: "Luxury coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Mekelle", departure: "05:30", reverseDeparture: "05:45", minutes: 660, fare: 168000, seats: 36, company: "Selam Bus", bus: "Luxury coach", amenities: ["Wi-Fi", "AC", "Refreshments"], suffix: "-vip" },
  { from: "Addis Ababa", to: "Dire Dawa", departure: "05:45", minutes: 420, fare: 90000, seats: 38, company: "Sky Bus", bus: "Executive coach", amenities: ["AC", "Refreshments"] },
  { from: "Addis Ababa", to: "Dire Dawa", departure: "07:00", reverseDeparture: "08:15", minutes: 435, fare: 84000, seats: 40, company: "Oda Bus", bus: "Executive coach", amenities: ["AC", "USB"], suffix: "-morning" },
  { from: "Addis Ababa", to: "Jimma", departure: "06:00", minutes: 330, fare: 68000, seats: 40, company: "Selam Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Jimma", departure: "07:15", reverseDeparture: "07:45", minutes: 345, fare: 61000, seats: 40, company: "Oda Bus", bus: "Standard coach", amenities: ["AC", "Reclining seats"], suffix: "-std" },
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
  { from: "Addis Ababa", to: "Harar", departure: "06:15", reverseDeparture: "06:30", minutes: 520, fare: 99000, seats: 40, company: "Habesha Coach", bus: "Executive coach", amenities: ["AC", "USB"], suffix: "-exp" },
  { from: "Addis Ababa", to: "Ambo", departure: "06:30", reverseDeparture: "08:00", minutes: 150, fare: 32000, seats: 40, company: "Oda Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Asosa", departure: "04:45", reverseDeparture: "05:00", minutes: 780, fare: 165000, seats: 36, company: "Habesha Coach", bus: "Luxury coach", amenities: ["AC", "USB", "Refreshments"] },
  { from: "Addis Ababa", to: "Bale Robe", departure: "05:30", reverseDeparture: "06:00", minutes: 510, fare: 108000, seats: 40, company: "Oda Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Bishoftu", departure: "07:00", reverseDeparture: "09:00", minutes: 60, fare: 18000, seats: 42, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Addis Ababa", to: "Debre Tabor", departure: "05:15", reverseDeparture: "05:45", minutes: 600, fare: 132000, seats: 40, company: "Abay Bus", bus: "Executive coach", amenities: ["AC", "Wi-Fi", "USB"] },
  { from: "Addis Ababa", to: "Dilla", departure: "06:00", reverseDeparture: "06:30", minutes: 390, fare: 84000, seats: 40, company: "Habesha Coach", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Gambela", departure: "04:30", reverseDeparture: "05:00", minutes: 810, fare: 172000, seats: 36, company: "Habesha Coach", bus: "Luxury coach", amenities: ["AC", "USB", "Refreshments"] },
  { from: "Addis Ababa", to: "Hosaena", departure: "06:30", reverseDeparture: "07:30", minutes: 270, fare: 58000, seats: 40, company: "Selam Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Jijiga", departure: "05:00", reverseDeparture: "05:30", minutes: 660, fare: 142000, seats: 36, company: "Sky Bus", bus: "Luxury coach", amenities: ["Wi-Fi", "AC", "Refreshments"] },
  { from: "Addis Ababa", to: "Kombolcha", departure: "06:15", reverseDeparture: "07:15", minutes: 375, fare: 78000, seats: 40, company: "Golden Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Mizan Teferi", departure: "05:00", reverseDeparture: "05:30", minutes: 630, fare: 136000, seats: 40, company: "Oda Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Semera", departure: "05:30", reverseDeparture: "06:00", minutes: 600, fare: 128000, seats: 36, company: "Abay Bus", bus: "Luxury coach", amenities: ["AC", "Refreshments"] },
  { from: "Addis Ababa", to: "Shire", departure: "04:30", reverseDeparture: "04:45", minutes: 870, fare: 185000, seats: 36, company: "Selam Bus", bus: "Luxury coach", amenities: ["Wi-Fi", "AC", "Refreshments"] },
  { from: "Addis Ababa", to: "Weldiya", departure: "05:30", reverseDeparture: "06:15", minutes: 480, fare: 102000, seats: 40, company: "Abay Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Wolkite", departure: "07:15", reverseDeparture: "09:30", minutes: 195, fare: 42000, seats: 40, company: "Oda Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Addis Ababa", to: "Ziway", departure: "07:30", reverseDeparture: "10:00", minutes: 165, fare: 36000, seats: 40, company: "Sky Bus", bus: "Standard coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Butajira", departure: "07:00", reverseDeparture: "09:00", minutes: 165, fare: 35000, seats: 40, company: "Habesha Coach", bus: "Standard coach", amenities: ["AC"] },
  { from: "Addis Ababa", to: "Asella", departure: "06:45", reverseDeparture: "08:30", minutes: 180, fare: 39000, seats: 40, company: "Oda Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Awash", departure: "06:30", reverseDeparture: "08:30", minutes: 225, fare: 48000, seats: 40, company: "Sky Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Yabello", departure: "04:45", reverseDeparture: "05:00", minutes: 660, fare: 140000, seats: 36, company: "Oda Bus", bus: "Luxury coach", amenities: ["AC", "USB", "Refreshments"] },
  { from: "Addis Ababa", to: "Finote Selam", departure: "05:45", reverseDeparture: "06:15", minutes: 420, fare: 88000, seats: 40, company: "Abay Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Addis Ababa", to: "Injibara", departure: "05:30", reverseDeparture: "06:00", minutes: 465, fare: 96000, seats: 40, company: "Abay Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Bahir Dar", to: "Gondar", departure: "06:30", minutes: 210, fare: 52000, seats: 36, company: "Sky Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Bahir Dar", to: "Dessie", departure: "06:00", minutes: 330, fare: 65000, seats: 36, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Bahir Dar", to: "Debre Tabor", departure: "07:30", reverseDeparture: "10:00", minutes: 120, fare: 30000, seats: 36, company: "Abay Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Bahir Dar", to: "Injibara", departure: "07:00", reverseDeparture: "09:30", minutes: 135, fare: 32000, seats: 36, company: "Abay Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Injibara", to: "Finote Selam", departure: "08:00", reverseDeparture: "10:30", minutes: 75, fare: 19000, seats: 36, company: "Abay Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Debre Markos", to: "Finote Selam", departure: "07:30", reverseDeparture: "10:00", minutes: 120, fare: 29000, seats: 36, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Gondar", to: "Debark", departure: "07:30", reverseDeparture: "10:30", minutes: 110, fare: 28000, seats: 36, company: "Abay Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Gondar", to: "Gorgora", departure: "08:00", reverseDeparture: "11:00", minutes: 75, fare: 18000, seats: 36, company: "Abay Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Dessie", to: "Mekelle", departure: "06:00", minutes: 300, fare: 62000, seats: 40, company: "Golden Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Dessie", to: "Weldiya", departure: "07:30", reverseDeparture: "11:00", minutes: 150, fare: 35000, seats: 40, company: "Abay Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Dessie", to: "Kemise", departure: "08:00", reverseDeparture: "10:30", minutes: 90, fare: 22000, seats: 36, company: "Golden Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Dessie", to: "Bati", departure: "08:30", reverseDeparture: "11:30", minutes: 75, fare: 19000, seats: 36, company: "Abay Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Mekelle", to: "Axum", departure: "07:00", minutes: 270, fare: 65000, seats: 36, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Mekelle", to: "Shire", departure: "06:30", reverseDeparture: "08:00", minutes: 240, fare: 58000, seats: 36, company: "Golden Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Mekelle", to: "Adigrat", departure: "07:30", reverseDeparture: "10:00", minutes: 135, fare: 34000, seats: 36, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Adigrat", to: "Adwa", departure: "08:00", reverseDeparture: "10:30", minutes: 105, fare: 26000, seats: 36, company: "Golden Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Axum", to: "Adwa", departure: "08:30", reverseDeparture: "11:00", minutes: 45, fare: 14000, seats: 36, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Gondar", to: "Shire", departure: "06:00", reverseDeparture: "06:30", minutes: 300, fare: 74000, seats: 36, company: "Abay Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Weldiya", to: "Lalibela", departure: "07:00", reverseDeparture: "08:30", minutes: 180, fare: 46000, seats: 36, company: "Abay Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Weldiya", to: "Sekota", departure: "07:15", reverseDeparture: "09:30", minutes: 195, fare: 44000, seats: 36, company: "Abay Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Weldiya", to: "Semera", departure: "06:30", reverseDeparture: "07:30", minutes: 270, fare: 64000, seats: 36, company: "Golden Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Adama", to: "Dire Dawa", departure: "06:00", minutes: 300, fare: 68000, seats: 40, company: "Sky Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Adama", to: "Bishoftu", departure: "08:00", reverseDeparture: "09:30", minutes: 60, fare: 16000, seats: 40, company: "Oda Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Adama", to: "Ziway", departure: "07:30", reverseDeparture: "10:15", minutes: 110, fare: 26000, seats: 40, company: "Sky Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Adama", to: "Asella", departure: "08:00", reverseDeparture: "10:30", minutes: 90, fare: 22000, seats: 40, company: "Oda Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Adama", to: "Awash", departure: "07:30", reverseDeparture: "10:00", minutes: 135, fare: 31000, seats: 40, company: "Sky Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Asella", to: "Dodola", departure: "07:30", reverseDeparture: "10:00", minutes: 150, fare: 34000, seats: 36, company: "Oda Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Awash", to: "Chiro", departure: "07:30", reverseDeparture: "10:00", minutes: 120, fare: 29000, seats: 36, company: "Oda Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Dire Dawa", to: "Chiro", departure: "07:15", reverseDeparture: "09:30", minutes: 150, fare: 36000, seats: 36, company: "Sky Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Hawassa", to: "Arba Minch", departure: "07:00", minutes: 240, fare: 58000, seats: 36, company: "Golden Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Hawassa", to: "Yirgalem", departure: "08:15", reverseDeparture: "10:15", minutes: 60, fare: 16000, seats: 36, company: "Habesha Coach", bus: "Standard coach", amenities: ["AC"] },
  { from: "Yirgalem", to: "Dilla", departure: "08:30", reverseDeparture: "10:30", minutes: 60, fare: 16000, seats: 36, company: "Habesha Coach", bus: "Standard coach", amenities: ["AC"] },
  { from: "Hawassa", to: "Dilla", departure: "08:00", reverseDeparture: "11:00", minutes: 105, fare: 26000, seats: 36, company: "Habesha Coach", bus: "Standard coach", amenities: ["AC"] },
  { from: "Hawassa", to: "Shashamane", departure: "08:30", reverseDeparture: "10:00", minutes: 45, fare: 15000, seats: 40, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Arba Minch", to: "Konso", departure: "07:30", reverseDeparture: "10:00", minutes: 120, fare: 29000, seats: 36, company: "Habesha Coach", bus: "Standard coach", amenities: ["AC"] },
  { from: "Arba Minch", to: "Jinka", departure: "06:30", reverseDeparture: "07:30", minutes: 240, fare: 55000, seats: 36, company: "Habesha Coach", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Konso", to: "Jinka", departure: "07:30", reverseDeparture: "09:30", minutes: 195, fare: 45000, seats: 36, company: "Habesha Coach", bus: "Standard coach", amenities: ["AC"] },
  { from: "Hosaena", to: "Wolaita Sodo", departure: "07:30", reverseDeparture: "10:30", minutes: 120, fare: 28000, seats: 36, company: "Habesha Coach", bus: "Standard coach", amenities: ["AC"] },
  { from: "Hosaena", to: "Butajira", departure: "08:00", reverseDeparture: "10:30", minutes: 120, fare: 27000, seats: 36, company: "Habesha Coach", bus: "Standard coach", amenities: ["AC"] },
  { from: "Jimma", to: "Nekemte", departure: "06:30", minutes: 270, fare: 55000, seats: 36, company: "Selam Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Jimma", to: "Mizan Teferi", departure: "07:00", reverseDeparture: "08:00", minutes: 240, fare: 56000, seats: 36, company: "Oda Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Mizan Teferi", to: "Tepi", departure: "08:00", reverseDeparture: "10:30", minutes: 60, fare: 18000, seats: 36, company: "Oda Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Jimma", to: "Bonga", departure: "07:30", reverseDeparture: "10:00", minutes: 120, fare: 29000, seats: 36, company: "Oda Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Bonga", to: "Tepi", departure: "08:00", reverseDeparture: "10:00", minutes: 165, fare: 38000, seats: 36, company: "Oda Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Jimma", to: "Bedele", departure: "07:30", reverseDeparture: "10:00", minutes: 135, fare: 31000, seats: 36, company: "Oda Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Nekemte", to: "Dembi Dolo", departure: "06:30", reverseDeparture: "07:30", minutes: 270, fare: 60000, seats: 36, company: "Oda Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Harar", to: "Dire Dawa", departure: "07:30", minutes: 90, fare: 22000, seats: 36, company: "Sky Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Dire Dawa", to: "Jijiga", departure: "07:00", reverseDeparture: "09:30", minutes: 180, fare: 42000, seats: 36, company: "Sky Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Jijiga", to: "Kebri Dehar", departure: "06:00", reverseDeparture: "06:30", minutes: 330, fare: 74000, seats: 36, company: "Sky Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Kebri Dehar", to: "Gode", departure: "06:30", reverseDeparture: "07:00", minutes: 240, fare: 56000, seats: 36, company: "Sky Bus", bus: "Standard coach", amenities: ["AC"] },
  { from: "Bale Robe", to: "Shashamane", departure: "06:30", reverseDeparture: "07:30", minutes: 240, fare: 54000, seats: 40, company: "Oda Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Shashamane", to: "Bale Goba", departure: "06:30", reverseDeparture: "07:30", minutes: 255, fare: 57000, seats: 36, company: "Oda Bus", bus: "Executive coach", amenities: ["AC", "USB"] },
  { from: "Yabello", to: "Moyale", departure: "06:30", reverseDeparture: "07:30", minutes: 210, fare: 49000, seats: 36, company: "Oda Bus", bus: "Standard coach", amenities: ["AC"] },
];

const terminalByCity = {
  "Addis Ababa": "Lamberet & Meskel Central Terminal",
  Adama: "Adama Intercity Bay",
  "Bahir Dar": "Lake Tana Regional Terminal",
  Gondar: "Azezo Coach Terminal",
  Hawassa: "Hawassa Bus Station",
  Mekelle: "Mekelle Central Terminal",
  "Dire Dawa": "Dire Dawa Transit Hub",
  Jimma: "Jimma Coach Terminal",
  Debark: "Simien Mountains Gateway Station",
  Konso: "Konso Highland Bus Bay",
  Bonga: "Kaffa Biosphere Coach Stop",
  Awash: "Awash Park Transit Stop",
};

const regionalCorridors = [
  {
    id: "countryside",
    name: "Countryside & Woreda Towns",
    region: "Rural Gateways, Parks & Highlands",
    summary: "Feeder and trunk routes reaching woredas, national parks, terraced highlands, and lakeside towns.",
    cities: countrysideTowns,
  },
  {
    id: "northern",
    name: "Northern Heritage Corridor",
    region: "Amhara & Tigray",
    summary: "Highland routes linking historic royal cities, rock-hewn shrines, and Lake Tana.",
    cities: ["Bahir Dar", "Gondar", "Lalibela", "Debre Tabor", "Mekelle", "Axum", "Shire", "Dessie", "Weldiya", "Debre Markos", "Debre Birhan", "Debark", "Adigrat", "Adwa", "Sekota"],
  },
  {
    id: "rift",
    name: "Rift Valley & Southern Lakes",
    region: "Sidama & South Ethiopia",
    summary: "Scenic lakeside highways to resorts, coffee highlands, and southern trade hubs.",
    cities: ["Hawassa", "Arba Minch", "Shashamane", "Dilla", "Wolaita Sodo", "Hosaena", "Ziway", "Bishoftu", "Adama", "Konso", "Jinka", "Yirgalem", "Butajira", "Yabello", "Moyale"],
  },
  {
    id: "eastern",
    name: "Eastern & Afar Gateway",
    region: "Dire Dawa, Harari, Somali & Afar",
    summary: "Express eastern rail-road connections across walled Harar, Dire Dawa, Jijiga, and Semera.",
    cities: ["Dire Dawa", "Harar", "Jijiga", "Semera", "Kombolcha", "Bale Robe", "Awash", "Chiro", "Bale Goba", "Kebri Dehar", "Gode"],
  },
  {
    id: "western",
    name: "Western Coffee & Frontier",
    region: "Oromia, Gambela & Benishangul",
    summary: "Long-distance western coaches to lush coffee forests, tea estates, and border capitals.",
    cities: ["Jimma", "Nekemte", "Ambo", "Wolkite", "Mizan Teferi", "Asosa", "Gambela", "Bonga", "Bedele", "Tepi", "Dembi Dolo"],
  },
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
    minutes: route.minutes,
    terminal: terminalByCity[from] ?? `${from} Central Bus Terminal`,
    bus: route.bus,
    amenities: route.amenities,
    fare: route.fare,
    totalSeats: route.seats,
  };
}

function durationToMinutes(duration) {
  const match = String(duration ?? "").match(/(\d+)h(?:\s+(\d+)m)?/);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2] ?? 0);
}

const seedTrips = routeDefinitions.flatMap((route) => {
  const suffix = route.suffix ?? "";
  const routeId = route.id ?? `trip-${slug(route.from)}-${slug(route.to)}${suffix}`;
  const reverseId = `trip-${slug(route.to)}-${slug(route.from)}${suffix}`;
  return [
    createTrip(route, route.from, route.to, route.departure, routeId),
    createTrip(route, route.to, route.from, route.reverseDeparture ?? "07:00", reverseId),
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

function normalizeFan(value) {
  return typeof value === "string" ? value.replace(/[\s-]+/g, "").trim() : "";
}

function isValidFan(fan) {
  return /^\d{16}$/.test(fan) && !/^(\d)\1{15}$/.test(fan);
}

function maskFan(fan) {
  return fan ? `**** **** **** ${fan.slice(-4)}` : null;
}

function publicBooking(booking) {
  const { phone, ticketCode, nationalIdFan, id, ...summary } = booking;
  return {
    ...summary,
    ...(nationalIdFan ? { fanMasked: maskFan(nationalIdFan) } : {}),
  };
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
    let updated = missingTrips.length > 0;
    state.version = 3;
    state.trips.push(...missingTrips);
    for (const trip of state.trips) {
      if (!trip.minutes) {
        trip.minutes = durationToMinutes(trip.duration);
        updated = true;
      }
      if (!trip.terminal) {
        trip.terminal = terminalByCity[trip.from] ?? `${trip.from} Central Bus Terminal`;
        updated = true;
      }
    }
    if (updated) await saveState();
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
        return sendJson(response, 200, { locations, majorCities, countrysideTowns });
      }

      await loadState();
      pruneExpiredHolds();

      if (request.method === "GET" && url.pathname === "/api/network") {
        const operatorsMap = new Map();
        const minFareByCity = new Map();
        const routeCountByCity = new Map();
        for (const trip of state.trips) {
          const entry = operatorsMap.get(trip.company) ?? {
            name: trip.company,
            initial: trip.companyInitial,
            tripCount: 0,
            classes: new Set(),
          };
          entry.tripCount += 1;
          entry.classes.add(trip.bus);
          operatorsMap.set(trip.company, entry);

          for (const city of [trip.from, trip.to]) {
            routeCountByCity.set(city, (routeCountByCity.get(city) ?? 0) + 1);
            const prev = minFareByCity.get(city);
            if (!prev || trip.fare < prev) minFareByCity.set(city, trip.fare);
          }
        }
        const corridors = regionalCorridors.map((corridor) => ({
          ...corridor,
          hubs: corridor.cities.map((city) => ({
            city,
            isCountryside: countrysideTowns.includes(city),
            minFare: minFareByCity.get(city) ?? null,
            routes: routeCountByCity.get(city) ?? 0,
          })),
        }));
        const operators = [...operatorsMap.values()].map((op) => ({
          name: op.name,
          initial: op.initial,
          tripCount: op.tripCount,
          classes: [...op.classes],
        }));
        return sendJson(response, 200, {
          locations,
          majorCities,
          countrysideTowns,
          operators,
          corridors,
          stats: {
            totalLocations: locations.length,
            totalCountryside: countrysideTowns.length,
            totalTrips: state.trips.length,
            totalOperators: operators.length,
            activeBookings: state.bookings.filter((b) => b.status !== "cancelled-demo").length,
          },
        });
      }

      if (request.method === "GET" && url.pathname === "/api/trips") {
        const from = (url.searchParams.get("from") ?? "").trim().toLowerCase();
        const to = (url.searchParams.get("to") ?? "").trim().toLowerCase();
        const company = (url.searchParams.get("company") ?? "").trim().toLowerCase();
        const busClass = (url.searchParams.get("busClass") ?? "").trim().toLowerCase();
        const timeWindow = (url.searchParams.get("timeWindow") ?? "").trim().toLowerCase();
        const sort = (url.searchParams.get("sort") ?? "departure_asc").trim().toLowerCase();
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
        let trips = state.trips
          .filter((trip) =>
            (!from || trip.from.toLowerCase() === from) &&
            (!to || trip.to.toLowerCase() === to) &&
            (!company || trip.company.toLowerCase() === company) &&
            (!busClass || trip.bus.toLowerCase().includes(busClass)) &&
            (!timeWindow ||
              (timeWindow === "early" && trip.departure < "06:00") ||
              (timeWindow === "morning" && trip.departure >= "06:00" && trip.departure < "12:00") ||
              (timeWindow === "afternoon" && trip.departure >= "12:00"))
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
        const sorters = {
          departure_asc: (a, b) => a.departure.localeCompare(b.departure) || a.id.localeCompare(b.id),
          fare_asc: (a, b) => a.fare - b.fare || a.departure.localeCompare(b.departure) || a.id.localeCompare(b.id),
          fare_desc: (a, b) => b.fare - a.fare || a.departure.localeCompare(b.departure) || a.id.localeCompare(b.id),
          duration_asc: (a, b) => (a.minutes ?? durationToMinutes(a.duration)) - (b.minutes ?? durationToMinutes(b.duration)) || a.id.localeCompare(b.id),
          seats_desc: (a, b) => b.availableSeats - a.availableSeats || a.id.localeCompare(b.id),
        };
        if (sorters[sort]) {
          trips = trips.slice().sort(sorters[sort]);
        }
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

        let connections = [];
        if (from && to && trips.length === 0) {
          const toMinutesClock = (clock) => {
            const [h, m] = clock.split(":").map(Number);
            return h * 60 + m;
          };
          const nextDate = new Date(`${travelDate}T12:00:00Z`);
          nextDate.setUTCDate(nextDate.getUTCDate() + 1);
          const nextDayStr = nextDate.toISOString().slice(0, 10);

          const hydrateTrip = (trip, date) => {
            const available = new Set(availableSeats(trip.id, date));
            if (available.size < passengerCount) return null;
            const unavailableSeats = Array.from(
              { length: trip.totalSeats },
              (_, index) => String(index + 1)
            ).filter((seat) => !available.has(seat));
            return { ...trip, travelDate: date, unavailableSeats, availableSeats: available.size };
          };

          const leg1Candidates = state.trips
            .filter((t) => t.from.toLowerCase() === from && t.to.toLowerCase() !== to)
            .map((t) => hydrateTrip(t, travelDate))
            .filter(Boolean);

          const seenPairs = new Set();
          for (const leg1 of leg1Candidates) {
            const hubLower = leg1.to.toLowerCase();
            const leg1ArrMin = toMinutesClock(leg1.departure) + (leg1.minutes ?? durationToMinutes(leg1.duration));
            const matchingLeg2 = state.trips.filter(
              (t) => t.from.toLowerCase() === hubLower && t.to.toLowerCase() === to
            );
            for (const rawLeg2 of matchingLeg2) {
              const leg2DepMin = toMinutesClock(rawLeg2.departure);
              const sameDay = leg1ArrMin + 30 <= leg2DepMin && leg1ArrMin < 24 * 60;
              const leg2Date = sameDay ? travelDate : nextDayStr;
              const leg2 = hydrateTrip(rawLeg2, leg2Date);
              if (!leg2) continue;
              const pairKey = `${leg1.to}:${leg1.company}:${rawLeg2.company}`;
              if (seenPairs.has(pairKey)) continue;
              seenPairs.add(pairKey);
              const waitMinutes = sameDay
                ? leg2DepMin - leg1ArrMin
                : (24 * 60 - (leg1ArrMin % (24 * 60))) + leg2DepMin;
              const totalMinutes =
                (leg1.minutes ?? durationToMinutes(leg1.duration)) +
                (leg2.minutes ?? durationToMinutes(leg2.duration));
              connections.push({
                id: `conn-${leg1.id}-${leg2.id}`,
                hub: leg1.to,
                overnightTransfer: !sameDay,
                layoverLabel: sameDay
                  ? `${formatDuration(waitMinutes)} layover in ${leg1.to}`
                  : `Next-morning transfer in ${leg1.to}`,
                totalFare: leg1.fare + leg2.fare,
                totalDuration: formatDuration(totalMinutes),
                leg1,
                leg2,
              });
            }
          }
          connections.sort(
            (a, b) =>
              Number(a.overnightTransfer) - Number(b.overnightTransfer) ||
              a.totalFare - b.totalFare
          );
          connections = connections.slice(0, 4);
        }

        return sendJson(response, 200, { trips: page, total: trips.length, nextOffset, connections });
      }

      if (request.method === "GET" && url.pathname === "/api/bookings") {
        return sendJson(response, 200, {
          bookings: state.bookings.map(publicBooking),
        });
      }

      const lookupMatch = url.pathname.match(/^\/api\/bookings\/([^/]+)$/);
      if (request.method === "GET" && lookupMatch) {
        const reference = decodeURIComponent(lookupMatch[1]).trim().toUpperCase();
        const booking = state.bookings.find((item) => item.reference.toUpperCase() === reference);
        if (!booking) {
          return sendJson(response, 404, { error: "No booking found with that reference." });
        }
        return sendJson(response, 200, { booking: publicBooking(booking) });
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
          const nationalIdFan = normalizeFan(input.nationalIdFan);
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
          if (!isValidFan(nationalIdFan)) {
            return sendJson(response, 400, {
              error: "Enter a valid 16-digit National ID Fayda FAN number (e.g. 1234 5678 9012 3456).",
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
          const allowedPayments = new Set(["Telebirr", "CBE Birr", "Chapa", "Bank Card", "Demo Checkout"]);
          const requestedPayment = typeof input.paymentMethod === "string" ? input.paymentMethod.trim() : "";
          const paymentMethod = allowedPayments.has(requestedPayment) ? requestedPayment : "Demo Checkout";
          const gateNumber = (trip.id.length % 6) + 1;
          const booking = {
            id: randomUUID(),
            reference: `ST-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`,
            tripId: trip.id,
            company: trip.company,
            from: trip.from,
            to: trip.to,
            departure: trip.departure,
            arrival: trip.arrival,
            duration: trip.duration,
            bus: trip.bus,
            terminal: trip.terminal ?? `${trip.from} Central Bus Terminal`,
            boardingGate: `Gate ${String.fromCharCode(64 + gateNumber)}${gateNumber}`,
            paymentMethod,
            travelDate: input.travelDate,
            passengerName: name,
            phone,
            nationalIdFan,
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
      if (!filePath.startsWith(`${publicDir}${sep}`) && filePath !== publicDir) {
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
