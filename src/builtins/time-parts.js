// L74-time-parts: the builtins gmtime and mktime, broken-down time in UTC. Its row is in DESIGN.md "Leaves".
// jq-1.8.2's answers, from its C source (builtin.c f_gmtime, f_mktime, jv2tm, tm2jv) and glibc's gmtime:
// gmtime truncates its input toward zero, adds the input's fraction (input minus floor(input)) to the seconds, and
// fails where glibc cannot represent the year. mktime reads the first eight fields of its array (a missing one is
// 0, each truncated toward zero and clamped to a C int, the year first less 1900), normalises them, and fails for
// the instants -1 and -2 and where the normalised year cannot be represented. All calendar math here is exact
// (BigInt, Howard Hinnant's civil algorithms), so no rounding ever moves a date.

import { JqError } from '../core/errors.js';
import { defineBuiltin } from '../core/registry.js';

const INT_MIN = -2147483648;
const INT_MAX = 2147483647;
const SECONDS_PER_DAY = 86400n;
// glibc's gmtime fails when the year less 1900 does not fit a C int.
const YEAR_MIN = -2147481748n;
const YEAR_MAX = 2147485547n;
// jq prints the year as a C int holding tm_year + 1900, so a year past this wraps by 2^32.
const YEAR_PRINT_MAX = 2147483647n;
const WRAP = 4294967296n;

/** Floor division of BigInts, divisor positive. */
function divFloor(a, b) {
  const q = a / b;
  return a % b < 0n ? q - 1n : q;
}

/** Floor remainder of BigInts, divisor positive: always in [0, b). */
function modFloor(a, b) {
  const r = a % b;
  return r < 0n ? r + b : r;
}

/** Days from 1970-01-01 to the civil date (year, 1-based month, day); month and day may be out of range. */
function daysFromCivil(y, m, d) {
  // Normalise the month into 1..12 first: the civil algorithm below only absorbs an out-of-range day.
  const totalMonths = y * 12n + (m - 1n);
  const normYear = divFloor(totalMonths, 12n);
  const normMonth = totalMonths - normYear * 12n + 1n;
  const yy = normMonth <= 2n ? normYear - 1n : normYear;
  const era = divFloor(yy, 400n);
  const yoe = yy - era * 400n;
  const mp = modFloor(normMonth + 9n, 12n);
  const doy = (153n * mp + 2n) / 5n + d - 1n;
  const doe = yoe * 365n + yoe / 4n - yoe / 100n + doy;
  return era * 146097n + doe - 719468n;
}

/** [year, 1-based month, day] of the civil date `days` after 1970-01-01. */
function civilFromDays(z) {
  const zz = z + 719468n;
  const era = divFloor(zz, 146097n);
  const doe = zz - era * 146097n;
  const yoe = (doe - doe / 1460n + doe / 36524n - doe / 146096n) / 365n;
  const y = yoe + era * 400n;
  const doy = doe - (365n * yoe + yoe / 4n - yoe / 100n);
  const mp = (5n * doy + 2n) / 153n;
  const d = doy - (153n * mp + 2n) / 5n + 1n;
  const m = mp < 10n ? mp + 3n : mp - 9n;
  return [y + (m <= 2n ? 1n : 0n), m, d];
}

/** gmtime: [year, month, day, hour, minute, seconds, weekday, yearday] of the input's instant, in UTC. */
function gmtime(input) {
  if (typeof input !== 'number') throw new JqError('gmtime() requires numeric inputs');
  if (!Number.isFinite(input)) {
    throw new JqError('error converting number of seconds since epoch to datetime');
  }
  const frac = input - Math.floor(input);
  const seconds = BigInt(Math.trunc(input));
  const days = divFloor(seconds, SECONDS_PER_DAY);
  const rest = seconds - days * SECONDS_PER_DAY;
  const [year, month, day] = civilFromDays(days);
  if (year < YEAR_MIN || year > YEAR_MAX) {
    throw new JqError('error converting number of seconds since epoch to datetime');
  }
  const printed = year > YEAR_PRINT_MAX ? year - WRAP : year;
  const wday = Number(modFloor(days + 4n, 7n));
  const yday = Number(days - daysFromCivil(year, 1n, 1n));
  return [
    Number(printed),
    Number(month) - 1,
    Number(day),
    Number(rest / 3600n),
    Number((rest % 3600n) / 60n),
    Number(rest % 60n) + frac,
    wday,
    yday,
  ];
}

/** One mktime field as jq reads it: truncated toward zero, clamped to a C int. */
function fieldToInt(value) {
  if (value < INT_MIN) return INT_MIN;
  if (value > INT_MAX) return INT_MAX;
  return Math.trunc(value);
}

/** mktime: seconds since the epoch of the broken-down time its array holds, in UTC. */
function mktime(input) {
  if (!Array.isArray(input)) throw new JqError('mktime requires array inputs');
  const fields = [];
  for (let index = 0; index < 8; index += 1) {
    if (index >= input.length) break;
    const value = input[index];
    if (typeof value !== 'number' || Number.isNaN(value)) {
      throw new JqError('mktime requires parsed datetime inputs');
    }
    fields.push(value);
  }
  const tmYear = fields.length > 0 ? fieldToInt(fields[0] - 1900) : 0;
  const tmMon = fields.length > 1 ? fieldToInt(fields[1]) : 0;
  const tmMday = fields.length > 2 ? fieldToInt(fields[2]) : 0;
  const tmHour = fields.length > 3 ? fieldToInt(fields[3]) : 0;
  const tmMin = fields.length > 4 ? fieldToInt(fields[4]) : 0;
  const tmSec = fields.length > 5 ? fieldToInt(fields[5]) : 0;
  const year = BigInt(tmYear) + 1900n;
  const days = daysFromCivil(year, BigInt(tmMon) + 1n, 1n) + BigInt(tmMday - 1);
  const total = days * SECONDS_PER_DAY + BigInt(tmHour) * 3600n + BigInt(tmMin) * 60n + BigInt(tmSec);
  const [normYear] = civilFromDays(divFloor(total, SECONDS_PER_DAY));
  if (normYear < YEAR_MIN || normYear > YEAR_MAX) {
    throw new JqError('invalid gmtime representation');
  }
  if (total === -1n) throw new JqError('invalid gmtime representation');
  if (total === -2n) throw new JqError('mktime not supported on this platform');
  return Number(total);
}

defineBuiltin({ name: 'gmtime', arity: 0, fn: gmtime });
defineBuiltin({ name: 'mktime', arity: 0, fn: mktime });
