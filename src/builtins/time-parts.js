// L74-time-parts: the builtins gmtime and mktime, broken-down time in UTC. Its row is in DESIGN.md "Leaves".
// A broken-down time is jq's [year, month (0-11), day of month, hours, minutes, seconds, weekday (0 = Sunday),
// day of the year (0-365)], in the proleptic Gregorian calendar. jq-1.8.2 does this with glibc's gmtime_r and timegm,
// on a 64-bit time_t and an int tm_year (year - 1900): a time whose tm_year leaves the int range fails. Seconds go
// through BigInt where they may pass 2^53; days stay below it.

import { JqError } from '../core/errors.js';
import { defineBuiltin } from '../core/registry.js';

const INT_MIN = -2147483648;
const INT_MAX = 2147483647;
const DAY = 86400n;

/** Days from 1970-01-01 to year `y`, month `m` (1-12), day 1 (Howard Hinnant's days_from_civil). */
function daysFromCivil(y, m) {
  const year = m <= 2 ? y - 1 : y;
  const era = Math.floor(year / 400);
  const yoe = year - era * 400;
  const doy = Math.floor((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5);
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** [year, month 0-11, day 1-31] of the day `days` after 1970-01-01 (Hinnant's civil_from_days). */
function civilFromDays(days) {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const month = mp < 10 ? mp + 2 : mp - 10;
  const year = yoe + era * 400 + (month <= 1 ? 1 : 0);
  return [year, month, doy - Math.floor((153 * mp + 2) / 5) + 1];
}

/** glibc's gmtime_r of the integer instant `t` (a BigInt): the 8 fields, or null where tm_year leaves the int range. */
function brokenDown(t) {
  let days = t / DAY;
  let secs = t % DAY;
  if (secs < 0n) {
    days -= 1n;
    secs += DAY;
  }
  const d = Number(days);
  const [year, month, mday] = civilFromDays(d);
  if (year - 1900 < INT_MIN || year - 1900 > INT_MAX) return null;
  const s = Number(secs);
  const wday = (((d + 4) % 7) + 7) % 7;
  const yday = d - daysFromCivil(year, 1);
  // jq writes the year as the int tm_year + 1900, which wraps past INT_MAX.
  return [year | 0, month, mday, Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60, wday, yday];
}

/** gmtime: seconds since the epoch to a broken-down time; the fraction rides on the seconds. */
export function gmtime(input) {
  if (typeof input !== 'number') throw new JqError('gmtime() requires numeric inputs');
  const tm = Number.isFinite(input) ? brokenDown(BigInt(Math.trunc(input))) : null;
  if (tm === null) throw new JqError('error converting number of seconds since epoch to datetime');
  tm[5] += input - Math.floor(input);
  return tm;
}

/** jq's jv2tm: the first 8 fields as C ints (year less 1900 first), each truncated and clamped; a missing one is 0. */
function toTm(input) {
  const tm = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < tm.length && i < input.length; i++) {
    const n = input[i];
    if (typeof n !== 'number' || Number.isNaN(n)) throw new JqError('mktime requires parsed datetime inputs');
    const d = i === 0 ? n - 1900 : n;
    tm[i] = d < INT_MIN ? INT_MIN : d > INT_MAX ? INT_MAX : Math.trunc(d);
  }
  return tm;
}

/** glibc's timegm of jq's tm: the normalised instant as a BigInt, or null where its year leaves the int range. */
function timegm([tmYear, mon, mday, hour, min, sec]) {
  const year = tmYear + 1900 + Math.floor(mon / 12);
  const days = daysFromCivil(year, (((mon % 12) + 12) % 12) + 1) + mday - 1;
  const t = BigInt(days) * DAY + BigInt(hour * 3600 + min * 60 + sec);
  return brokenDown(t) === null ? null : t;
}

/** mktime: a broken-down time to seconds since the epoch; weekday and day of the year are read but not used. */
export function mktime(input) {
  if (!Array.isArray(input)) throw new JqError('mktime requires array inputs');
  const t = timegm(toTm(input));
  // timegm's failure is -1, so jq cannot tell it from the instant -1; -2 is jq's own "not supported" value.
  if (t === null || t === -1n) throw new JqError('invalid gmtime representation');
  if (t === -2n) throw new JqError('mktime not supported on this platform');
  return Number(t);
}

defineBuiltin({ name: 'gmtime', arity: 0, fn: gmtime });
defineBuiltin({ name: 'mktime', arity: 0, fn: mktime });
