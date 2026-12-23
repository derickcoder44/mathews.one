#!/usr/bin/env bash
# Checks the live site after a deployment: that what is being served is exactly
# what was built, and that the pieces around it (redirects, the 404 page, the
# guest sites) behave. Exits non-zero on the first run of checks that fails.
#
#   tools/smoke.sh https://derick.mathews.one sites/derick/dist [mathews.one sites]
#
# The last two arguments turn on the guest-site checks.
set -u
BASE=${1:?base url, e.g. https://derick.mathews.one}
DIST=${2:?folder the site was built into}
ZONE=${3:-}
SITES=${4:-}
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
fails=0
ok() { echo "  ok    $1"; }
bad() { echo "  FAIL  $1"; fails=$((fails + 1)); }

# Every built file is live and byte-for-byte what was built.
same_as_built() { # url, local file
  if curl -fsS --compressed --max-time 60 -o "$TMP/body" "$1" 2>"$TMP/err" && cmp -s "$TMP/body" "$2"; then ok "$1"; else bad "$1 differs from $2 ($(head -c 120 "$TMP/err"))"; fi
}
status() { curl -s -o "$TMP/body" --max-time 30 -w '%{http_code}' "$1"; }

check() {
  fails=0
  echo "Built files at $BASE"
  while IFS= read -r f; do
    rel=${f#"$DIST"/}
    same_as_built "$BASE/$rel" "$f"
  done < <(find "$DIST" -type f | sort)
  same_as_built "$BASE/" "$DIST/index.html"

  echo "Behavior"
  # A missing address gets the 404 page, with a 404 status.
  code=$(status "$BASE/no-such-page-$RANDOM")
  if [ "$code" = 404 ] && cmp -s "$TMP/body" "$DIST/404.html"; then ok "missing page -> 404 page"; else bad "missing page returned $code, or not the 404 page"; fi
  # Plain http is sent to https.
  code=$(curl -s -o /dev/null --max-time 30 -w '%{http_code}' "${BASE/https:/http:}/")
  case "$code" in 301|308) ok "http redirects to https" ;; *) bad "http returned $code, expected a redirect" ;; esac
  # The security headers are on.
  if curl -sI --max-time 30 "$BASE/" | grep -qi '^x-content-type-options: nosniff'; then ok "security headers"; else bad "security headers missing"; fi
  # The page's own scripts and styles are served as what they are.
  for ref in $(grep -o '/assets/[A-Za-z0-9._-]*\.\(js\|css\)' "$DIST/index.html" | sort -u); do
    type=$(curl -sI --max-time 30 "$BASE$ref" | tr -d '\r' | awk -F': ' 'tolower($1)=="content-type"{print $2}')
    case "$ref:$type" in *.js:*javascript*|*.css:text/css*) ok "$ref is $type" ;; *) bad "$ref served as '$type'" ;; esac
  done

  if [ -n "$ZONE" ] && [ -d "$SITES" ]; then
    echo "Guest sites under $ZONE"
    for dir in "$SITES"/*/; do
      name=$(basename "$dir")
      case "$name" in _*|.*) continue ;; esac
      [ "https://$name.$ZONE" = "$BASE" ] && continue # the site checked above, not a guest
      while IFS= read -r f; do same_as_built "https://$name.$ZONE/${f#"$dir"}" "$f"; done < <(find "$dir" -type f | sort)
      same_as_built "https://$name.$ZONE/" "$dir/index.html"
    done
    code=$(status "https://nobody-$RANDOM.$ZONE/")
    if [ "$code" = 404 ] && grep -q 'Nothing here' "$TMP/body"; then ok "unclaimed name -> nothing-here page"; else bad "unclaimed name returned $code"; fi
  fi
  return $fails
}

# A deployment finishes before every edge location has caught up, so allow a few tries.
for attempt in 1 2 3 4; do
  if check; then echo "All checks passed."; exit 0; fi
  echo "$fails check(s) failed on attempt $attempt."
  [ "$attempt" = 4 ] || sleep 30
done
exit 1
