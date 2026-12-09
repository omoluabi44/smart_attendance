#!/usr/bin/env bash
# ============================================================================
# FacePass / CoursePass post-deploy smoke test
#
# Verifies a deployed backend end to end: health, JWKS, login, lecturer
# sessions, session dashboard, the face-reindex backfill, and the Rekognition
# collections. Prints PASS/FAIL per check and exits non-zero on any failure.
#
# The credential-free subset (health + JWKS) also runs automatically in CI as
# the "Post-deploy verification" step; this script is the deeper, manual,
# operator-facing companion.
#
# Usage:
#   API_BASE=https://facepass.coursepass.app/api/v1 \
#   EMAIL=lecturer@uni.edu PASSWORD='secret' \
#   SESSION_ID=<session uuid> AWS_REGION=us-east-1 \
#   bash infra/scripts/smoke_test.sh
#
#   # read-only: skip the reindex write
#   DRY_RUN=1 bash infra/scripts/smoke_test.sh
#
# Env:
#   API_BASE       default https://facepass.coursepass.app/api/v1
#   EMAIL|USERNAME + PASSWORD   lecturer credentials (skip login checks if unset)
#   SESSION_ID     a session the lecturer owns (enables dashboard + reindex)
#   DRY_RUN=1      do not call POST .../reindex-faces (no AWS writes)
#   COLLECTION_ID  override derived facepass_session_<SESSION_ID>
#   STUDENT_COLLECTION  override global registration collection (default Student)
#   AWS_REGION     default us-east-1
#
# Requires: curl. Uses jq and the aws CLI if present.
# ============================================================================
set -uo pipefail

API_BASE="${API_BASE:-https://facepass.coursepass.app/api/v1}"
API_BASE="${API_BASE%/}"
EMAIL="${EMAIL:-}"
USERNAME="${USERNAME:-}"
PASSWORD="${PASSWORD:-}"
SESSION_ID="${SESSION_ID:-}"
COLLECTION_ID="${COLLECTION_ID:-}"
STUDENT_COLLECTION="${STUDENT_COLLECTION:-Student}"
AWS_REGION="${AWS_REGION:-us-east-1}"
DRY_RUN="${DRY_RUN:-0}"

case "$API_BASE" in
  http://*|https://*) ;;
  *) echo "FATAL: API_BASE must be an absolute URL (got: $API_BASE)"; exit 2 ;;
esac

pass=0; fail=0; warn=0
ok()   { echo "  PASS  $*"; pass=$((pass+1)); }
bad()  { echo "  FAIL  $*"; fail=$((fail+1)); }
warn_(){ echo "  WARN  $*"; warn=$((warn+1)); }
note() { echo "  skip  $*"; }

command -v curl >/dev/null 2>&1 || { echo "FATAL: curl is required"; exit 2; }
HAVE_JQ=0; command -v jq >/dev/null 2>&1 && HAVE_JQ=1

jqv() { # jqv '<json>' '.path'
  if [ "$HAVE_JQ" = 1 ]; then
    printf '%s' "$1" | jq -r "$2" 2>/dev/null
  else
    printf '%s' "$1" | sed -n "s/.*\"${2##*.}\"[: ]*\"\{0,1\}\([^\",}]*\).*/\1/p" | head -1
  fi
}

http_code() { # http_code <url> [curl args...]
  curl -s -o /dev/null -w '%{http_code}' "$@" 2>/dev/null || echo "000"
}

ROOT="${API_BASE%/api/v1}"
echo "target: $API_BASE   (root: $ROOT)"
echo

echo "== 0. Health =="
HC="$(http_code "$API_BASE/health")"
BODY="$(curl -fsS "$API_BASE/health" 2>/dev/null || true)"
if [ "$HC" = "200" ]; then
  ok "GET /health -> 200 $(printf '%s' "$BODY" | head -c 160)"
else
  bad "GET /health -> HTTP $HC (backend not deployed / not routing here)"
fi

echo "== 1. JWKS (only published in coursepass identity mode) =="
KID=""
for url in "$ROOT/.well-known/jwks.json" "$API_BASE/.well-known/jwks.json"; do
  KID="$(curl -fsS "$url" 2>/dev/null | ( [ "$HAVE_JQ" = 1 ] && jq -r '.keys[0].kid' || sed -n 's/.*"kid":"\([^"]*\)".*/\1/p' ) )"
  [ -n "$KID" ] && [ "$KID" != "null" ] && break
done
if [ -n "$KID" ] && [ "$KID" != "null" ]; then
  ok "JWKS reachable (kid=$KID)"
else
  note "no JWKS at $ROOT/.well-known/jwks.json (expected when FACEPASS_IDENTITY_MODE=local / HS256)"
fi

echo "== 2. Login =="
TOKEN=""
if [ -n "$PASSWORD" ] && { [ -n "$EMAIL" ] || [ -n "$USERNAME" ]; }; then
  if [ -n "$EMAIL" ]; then ID_JSON="\"email\":\"$EMAIL\""; else ID_JSON="\"username\":\"$USERNAME\""; fi
  LOGIN="$(curl -fsS -X POST "$API_BASE/auth/login" -H 'Content-Type: application/json' \
            -d "{$ID_JSON,\"password\":\"$PASSWORD\"}" 2>/dev/null || true)"
  TOKEN="$(jqv "$LOGIN" '.tokens.access')"
  ROLE="$(jqv "$LOGIN" '.user.role')"
  REFRESH="$(jqv "$LOGIN" '.tokens.refresh_token_cookie')"
  if [ -n "$TOKEN" ] && [ "$TOKEN" != "null" ]; then
    ok "login ok (role=$ROLE)"
    case "$ROLE" in
      lecturer|admin) ;;
      *) warn_ "role=$ROLE - lecturer endpoints will 403" ;;
    esac
  else
    bad "login failed: $(printf '%s' "$LOGIN" | head -c 200)"
  fi
  if [ -n "$REFRESH" ] && [ "$REFRESH" != "null" ]; then
    ok "login response includes refresh_token_cookie (FacePass-client compatible)"
  else
    warn_ "refresh_token_cookie missing - FacePass web/mobile refresh will break"
  fi
else
  note "EMAIL|USERNAME + PASSWORD not set"
fi
AUTH=(); [ -n "$TOKEN" ] && AUTH=(-H "Authorization: Bearer $TOKEN")

echo "== 3. Lecturer sessions =="
if [ -n "$TOKEN" ]; then
  S="$(curl -fsS "${AUTH[@]}" "$API_BASE/lecturer/sessions" 2>/dev/null || true)"
  N="$(jqv "$S" '.data | length')"
  if [ -n "$N" ] && [ "$N" != "null" ]; then
    ok "GET /lecturer/sessions ($N sessions)"
  else
    bad "GET /lecturer/sessions failed: $(printf '%s' "$S" | head -c 200)"
  fi
else
  note "no token"
fi

echo "== 4. Dashboard + face reindex =="
if [ -n "$TOKEN" ] && [ -n "$SESSION_ID" ]; then
  D="$(curl -fsS "${AUTH[@]}" "$API_BASE/lecturer/sessions/$SESSION_ID/dashboard" 2>/dev/null || true)"
  ENR="$(jqv "$D" '.stats.total_enrolled')"
  if [ -n "$ENR" ] && [ "$ENR" != "null" ]; then
    ok "dashboard ok (total_enrolled=$ENR)"
  else
    bad "dashboard failed: $(printf '%s' "$D" | head -c 200)"
  fi

  if [ "$DRY_RUN" = "1" ]; then
    note "DRY_RUN=1 - would POST /lecturer/sessions/$SESSION_ID/reindex-faces"
  else
    R="$(curl -fsS -X POST "${AUTH[@]}" "$API_BASE/lecturer/sessions/$SESSION_ID/reindex-faces" 2>/dev/null || true)"
    IC="$(jqv "$R" '.indexed_count')"; MC="$(jqv "$R" '.missing_count')"
    if [ -n "$IC" ] && [ "$IC" != "null" ]; then
      ok "reindex-faces (indexed=$IC missing=$MC)"
      if [ -n "$MC" ] && [ "$MC" != "0" ]; then
        warn_ "$MC student(s) have no usable face image (see .missing in the response)"
      fi
    else
      bad "reindex-faces failed: $(printf '%s' "$R" | head -c 200)"
    fi
  fi
else
  note "SESSION_ID/token not set"
fi

echo "== 5. Rekognition collections =="
if command -v aws >/dev/null 2>&1; then
  SC="$(aws rekognition list-faces --region "$AWS_REGION" --collection-id "$STUDENT_COLLECTION" --query 'length(Faces)' --output text 2>/dev/null)"
  if [ -n "$SC" ] && [ "$SC" != "None" ]; then
    ok "$STUDENT_COLLECTION collection faces=$SC"
  else
    warn_ "cannot read $STUDENT_COLLECTION collection (missing credentials/permission?)"
  fi
  if [ -n "$SESSION_ID" ]; then
    CID="${COLLECTION_ID:-facepass_session_${SESSION_ID}}"
    RC="$(aws rekognition list-faces --region "$AWS_REGION" --collection-id "$CID" --query 'length(Faces)' --output text 2>/dev/null)"
    if [ -n "$RC" ] && [ "$RC" != "None" ]; then
      ok "$CID faces=$RC"
      if [ "$RC" = "0" ]; then
        warn_ "session collection is EMPTY - attendance scans will match nobody (run reindex-faces)"
      fi
    else
      warn_ "cannot read $CID collection"
    fi
  fi
else
  note "aws CLI not installed"
fi

echo
echo "RESULT: $pass passed, $warn warned, $fail failed"
[ "$fail" -eq 0 ]
