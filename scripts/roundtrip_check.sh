#!/usr/bin/env bash
# Proves the Postman collection and the Bruno collection stay the same thing: the Postman JSON is converted back to .bru
# files in a temp folder (scripts/to_bruno.js), and both collections are run against the reqres clone. Each must give
# the same counts: 29 requests and 60 tests passed. Nothing in either repository is changed.
#   ./scripts/roundtrip_check.sh                 the clone must answer on BASE_URL (default http://localhost:40000)
# Needs node, newman and bru (see the README) and the reqres clone running.
set -euo pipefail
cd "$(dirname "$0")/.."

BASE_URL="${BASE_URL:-http://localhost:40000}"
BRUNO_REPO="${BRUNO_COLLECTION_REPO:-../bruno_collection}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

if ! curl -s -o /dev/null --max-time 3 "$BASE_URL/api"; then
    echo "nothing answers on $BASE_URL, start the clone first: python3 server.py in reqresin_clone"
    exit 1
fi

echo "1. Postman JSON -> .bru files in a temp folder"
node scripts/to_bruno.js reqres_clone.postman_collection.json "$WORK/back"
cp -R "$BRUNO_REPO/environments" "$WORK/back/environments"

echo "2. newman runs the Postman collection"
newman run reqres_clone.postman_collection.json --env-var "base_url=$BASE_URL" --reporter-cli-no-banner > "$WORK/newman.txt" || true
NEWMAN_REQUESTS=$(grep -E "│ +requests" "$WORK/newman.txt" | tr -s ' │' ' ' | awk '{print $2 " executed, " $3 " failed"}')
NEWMAN_ASSERTIONS=$(grep -E "│ +assertions" "$WORK/newman.txt" | tr -s ' │' ' ' | awk '{print $2 " executed, " $3 " failed"}')

echo "3. bru runs the converted-back collection"
(cd "$WORK/back" && bru run reqres -r --env local --env-var "base_url=$BASE_URL" > "$WORK/back.txt" || true)

echo "4. bru runs the original Bruno collection"
(cd "$BRUNO_REPO" && bru run reqres -r --env local --env-var "base_url=$BASE_URL" > "$WORK/original.txt" || true)

echo
echo "newman, Postman collection     requests: $NEWMAN_REQUESTS | assertions: $NEWMAN_ASSERTIONS"
echo "bru, converted back            $(grep -E '^Requests:' "$WORK/back.txt" | tail -1) | $(grep -E '^Tests:' "$WORK/back.txt" | tail -1)"
echo "bru, original Bruno collection $(grep -E '^Requests:' "$WORK/original.txt" | tail -1) | $(grep -E '^Tests:' "$WORK/original.txt" | tail -1)"

BACK_REQUESTS=$(grep -E '^Requests:' "$WORK/back.txt" | tail -1)
ORIGINAL_REQUESTS=$(grep -E '^Requests:' "$WORK/original.txt" | tail -1)
BACK_TESTS=$(grep -E '^Tests:' "$WORK/back.txt" | tail -1)
ORIGINAL_TESTS=$(grep -E '^Tests:' "$WORK/original.txt" | tail -1)
if [ "$NEWMAN_REQUESTS" != "29 executed, 0 failed" ] || [ "$NEWMAN_ASSERTIONS" != "60 executed, 0 failed" ]; then
    echo "DIFFERENT: newman did not give 29 requests and 60 assertions with 0 failed"
    exit 1
fi
if [ "$BACK_REQUESTS" = "$ORIGINAL_REQUESTS" ] && [ "$BACK_TESTS" = "$ORIGINAL_TESTS" ]; then
    echo "SAME: the converted-back collection gives the same counts as the original"
else
    echo "DIFFERENT: the two Bruno runs do not match, look at the output above"
    exit 1
fi
