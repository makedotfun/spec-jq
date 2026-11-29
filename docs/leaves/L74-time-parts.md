# L74-time-parts

`gmtime` turns seconds since the epoch into jq's broken-down time, `[year,
month (0-11), day of month, hours, minutes, seconds, weekday (0 = Sunday),
day of the year (0-365)]`, in UTC and the proleptic Gregorian calendar. It
truncates its input toward zero and adds the input's `x - floor(x)` to the
seconds, so `1425599507.25 | gmtime[5]` is `47.25` and `-0.5 | gmtime` is
`[1970, 0, 1, 0, 0, 0.5, 4, 0]`. A non-number input raises `gmtime() requires
numeric inputs`; a time whose year leaves the C `int` range raises `error
converting number of seconds since epoch to datetime`.

`mktime` turns a broken-down time back into seconds since the epoch. It reads
the first 8 fields (a missing one is 0, each truncated, each clamped to the C
`int` range) and normalises them, so month 13 becomes next January, day 0
becomes the last day of the previous month, and fields past the eighth are
ignored. The weekday and day of the year are read but not used. A non-array
input raises `mktime requires array inputs`; a non-number field raises
`mktime requires parsed datetime inputs`. The instant -1
(1969-12-31T23:59:59Z) raises `invalid gmtime representation` and the instant
-2 raises `mktime not supported on this platform`.
