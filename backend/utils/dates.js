// Calendar-day helpers. A "day key" is YYYY-MM-DD in the app's time zone, so a
// deadline at 11 pm in India counts on that day even when the server runs in UTC.
const { config } = require('../config/env');

const DAY = 86400000;
const DISPLAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit'
});

const dayKey = (date = new Date()) => formatter.format(new Date(date));
const keyToUtc = (key) => new Date(`${key}T00:00:00.000Z`);
const addDays = (key, n) => new Date(keyToUtc(key).getTime() + n * DAY).toISOString().slice(0, 10);
const diffDays = (a, b) => Math.round((keyToUtc(b) - keyToUtc(a)) / DAY);

function rangeKeys(from, to) {
  const keys = [];
  for (let key = from; key <= to; key = addDays(key, 1)) keys.push(key);
  return keys;
}

// The instant at which a day starts in the app's time zone.
function startOfDay(key) {
  const guess = keyToUtc(key);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: config.timezone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric'
  }).formatToParts(guess).map((p) => [p.type, Number(p.value)]));
  const shown = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return new Date(guess.getTime() - (shown - guess.getTime()));
}

const endOfDay = (key) => new Date(startOfDay(addDays(key, 1)).getTime() - 1);

// "2026-03-15" becomes "Sun 15 Mar", for text people read.
const displayDay = (key) => DISPLAY.format(keyToUtc(key)).replace(',', '');

module.exports = { DAY, displayDay, dayKey, keyToUtc, addDays, diffDays, rangeKeys, startOfDay, endOfDay };
