#!/usr/bin/env bash
# Read-only checks of the live site: headers, compression, robots/sitemap, file sizes, warm API timings.
URL=${1:-https://nong-pla-too.onrender.com}
echo "== $(date -u +%FT%TZ) $URL"
echo "== response headers of /app"
curl -sI "$URL/app" | grep -iE "^(HTTP|content-encoding|cache-control|strict-transport|content-security|x-frame|x-content|referrer|permissions|server|cf-|x-render|vary)"
echo "== compression offered? (Accept-Encoding: gzip, br)"
for p in /app /css/app.css /js/app.js /vendor/leaflet/leaflet.js /mascots/greeting.webp; do
  curl -s -o /dev/null -H "Accept-Encoding: gzip, br" -w "$p: HTTP %{http_code} downloaded=%{size_download}B encoding=%header{content-encoding} cache=%header{cache-control} ttfb=%{time_starttransfer}s\n" "$URL$p"
done
echo "== robots / sitemap / admin"
for p in /robots.txt /sitemap.xml /admin; do curl -s -o /dev/null -w "$p: HTTP %{http_code} type=%header{content-type}\n" "$URL$p"; done
curl -s "$URL/robots.txt" | head -5
echo "== warm API timings (3 each)"
for i in 1 2 3; do curl -s -o /dev/null -w "health ttfb=%{time_starttransfer}s\n" "$URL/api/health"; done
for i in 1 2 3; do curl -s -o /dev/null -w "buildings ttfb=%{time_starttransfer}s size=%{size_download}B\n" "$URL/api/campus/buildings"; done
