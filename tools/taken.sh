#!/usr/bin/env bash
# Is the address a new guest site asks for already in use?
#
# Asks the live web rather than a list: an address nobody has claimed answers
# with the shared "nothing here" page, which carries a marker. Anything else
# there (another site, another server, a failed connection to one) means the
# name is taken, whoever is hosting it.
#
#   tools/taken.sh mathews.one sites <base commit>
#
# Only folders that are new compared with the base commit are checked; the
# ones already in the repository are the sites answering at those addresses.
set -u
ZONE=${1:?zone, e.g. mathews.one}
SITES=${2:?the sites folder}
BASE=${3:?commit to compare with}
MARK='name="mathews-one" content="unclaimed"'
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

unclaimed() { # host -> 0 when it shows the marker page
  code=$(curl -s -o "$TMP/body" --max-time 20 -w '%{http_code}' "https://$1/" 2>/dev/null)
  [ "$code" = 404 ] && grep -q "$MARK" "$TMP/body"
}

# If a made-up name does not show the marker, the check cannot tell anything.
if ! unclaimed "unclaimed-probe-$RANDOM$RANDOM.$ZONE"; then
  echo "::warning title=Could not check for taken names::The shared page at *.$ZONE did not answer as expected, so new names were not checked against what is live."
  exit 0
fi

taken=0
for dir in "$SITES"/*/; do
  name=$(basename "$dir")
  case "$name" in _*|.*) continue ;; esac
  if git cat-file -e "$BASE:$SITES/$name/index.html" 2>/dev/null; then continue; fi
  if unclaimed "$name.$ZONE"; then
    echo "ok    $name.$ZONE is free"
  else
    echo "::error title=Name already taken::$name.$ZONE is already in use by something else. Please pick another folder name."
    taken=1
  fi
done
exit $taken
