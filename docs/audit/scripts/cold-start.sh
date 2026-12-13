#!/usr/bin/env bash
# Cold-start test. Run only when no page of the live site is open anywhere you control
# (every open page pings /api/health every 10 minutes and keeps the server awake).
# Waits 18 minutes (Render free spins down after 15 idle minutes), then times one request.
# If anyone else (a kiosk at the college) has the site open, the server stays awake and
# the result shows a warm time: the script cannot tell those apart, so it says so.
URL=${1:-https://nong-pla-too.onrender.com}
WAIT=${2:-1080}
echo "start $(date -u +%FT%TZ) wait=${WAIT}s url=$URL"
sleep "$WAIT"
curl -s -o /dev/null -w "first request: HTTP %{http_code} connect=%{time_connect}s firstbyte=%{time_starttransfer}s total=%{time_total}s\n" --max-time 240 "$URL/api/health"
curl -s -o /dev/null -w "second request: firstbyte=%{time_starttransfer}s\n" "$URL/api/health"
echo "end $(date -u +%FT%TZ)"
echo "A first byte above ~10 s means the server was asleep; under ~1 s means something kept it awake."
