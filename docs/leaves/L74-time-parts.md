# L74-time-parts

`gmtime` breaks an instant down to `[year, month, day, hour, minute, seconds, weekday, yearday]` in UTC: it
truncates its input toward zero and adds the input's fraction to the seconds, and raises
`gmtime() requires numeric inputs` for a non-number and
`error converting number of seconds since epoch to datetime` where glibc cannot represent the year. A year past
2147483647 prints wrapped, as jq's C int holding `tm_year + 1900` does.

`mktime` reads the first eight fields of its array (a missing one is 0, each truncated toward zero and clamped to a
C int, the year first less 1900) and normalises them to seconds since the epoch, in UTC. It raises
`mktime requires array inputs` for a non-array, `mktime requires parsed datetime inputs` for a field that is not a
number, `invalid gmtime representation` for the instant -1 and where the normalised year cannot be represented, and
`mktime not supported on this platform` for the instant -2.
