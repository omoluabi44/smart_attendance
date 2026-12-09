#!/usr/bin/env bash
# ============================================================================
# FacePass / CoursePass post-deploy smoke test
#
# Verifies the merged backend is healthy: JWKS, login, lecturer sessions,
# session dashboard, face-reindex backfill, and the Rekognition collections.
#
# Usage:
#   API_BASE=https://api.coursepass.app/api/v1 \
#   EMAIL=lecturer@uni.edu PASSWORD='secret' \
#   SESSION_ID=<session uuid> AWS_REGION=us-east-1 \
#   bash infra/scripts/smoke_test.sh
#
# Optional:
#   COLLECTION_ID   override the derived facepass_session_<SESSION_ID>
#   STUDENT_COLLECTION  override the global registration collection (default: Student)
#
# Environment: requires `curl`. `jq` and the `aws` CLI are used if present.
# ============================================================================
set -uo pipefail

API_BASE="${API_BASE:-https://api.coursepass.app/api/v1}"
EMAIL="${EMAIL:-}"
PASSWORD="${PASSWORD:-}"
SESSION_ID="${SESSION_ID:-}"
COLLECTION_ID="${COLLECTION_ID:-}"
STUDENT_COLLECTION="${STUDENT_COLLECTION:-Student}"
AWS_REGION="${AWS_REGION:-us-east-1}"

pass=0; fail=0
ok()  { echo "  PASS  $*"; pass=$((pass+1)); }
bad() { echo "  FAIL  $*"; fail=$((fail+1)); }
note(){ echo "  skip  $*"; }

command -v curl >/dev/null 2>&1 || { echo "FATAL: curl is required"; exit 2; }
HAVE_JQ=0; command -v jq >/dev/null 2>&1 && HAVE_JQ=1

jqv() { # jqv '<json>' '.path'
  if [ "$HAVE_JQ" = 1 ]; then printf '%s' "$1" | jq -r "$2" 2>/dev/null; else printf '%s' "$1" | sed -n "s/.*\"${2##*.}\"[: ]*\"\{0,1\}\([^\",}]*\).*/\1/p" | head -1; fi
}

echo "== 1. JWKS endpoint =="
JWKS_ROOT="$(printf '%s' "$API_BASE" | sed 's#/api/v1/*$##')"
KID=""
for url in "$JWKS_ROOT/.well-known/jwks.json" "$API_BASE/.well-known/jwks.json"; do
  KID="$(curl -fsS "$url" 2>/dev/null | ( [ "$HAVE_JQ" = 1 ] && jq -r '.keys[0].kid' || sed -n 's/.*"kid":"\([^"]*\)".*/\1/p' ) )"
  [ -n "$KID" ] && [ "$KID" != "null" ] && break
done
[ -n "$KID" ] && [ "$KID" != "null" ] && ok "JWKS reachable (kid=$KID)" || bad "JWKS not reachable at $JWKS_ROOT/.well-known/jwks.json"

echo "== 2. Login =="
TOKEN=""
if [ -n "$EMAIL" ] && [ -n "$PASSWORD" ]; then
  LOGIN="$(curl -fsS -X POST "$API_BASE/auth/login" -H 'Content-Type: application/json' \
            -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" 2>/dev/null || true)"
  TOKEN="$(jqv "$LOGIN" '.tokens.access')"
  ROLE="$(jqv "$LOGIN" '.user.role')"
  REFRESH="$(jqv "$LOGIN" '.tokens.refresh_token_cookie')"
  if [ -n "$TOKEN" ] && [ "$TOKEN" != "null" ]; then ok "login ok (role=$ROLE)"; else
    bad "login failed: $(printf '%s' "$LOGIN" | head -c 200)"; fi
  [ -n "$REFRESH" ] && [ "$REFRESH" != "null" ] && ok "login response includes refresh_token_cookie (FacePass-compatible)" || bad "refresh_token_cookie missing"
else
  note "EMAIL/PASSWORD not set"
fi
AUTH=(); [ -n "$TOKEN" ] && AUTH=(-H "Authorization: Bearer $TOKEN")

echo "== 3. Lecturer sessions =="
if [ -n "$TOKEN" ]; then
  S="$(curl -fsS "${AUTH[@]}" "$API_BASE/lecturer/sessions" 2>/dev/null || true)"
  N="$(jqv "$S" '.data | length')"
  [ -n "$N" ] && ok "GET /lecturer/sessions ($N sessions)" || bad "GET /lecturer/sessions failed: $(printf '%s' "$S" | head -c 200)"
fi

echo "== 4. Dashboard + face reindex =="
if [ -n "$TOKEN" ] && [ -n "$SESSION_ID" ]; then
  D="$(curl -fsS "${AUTH[@]}" "$API_BASE/lecturer/sessions/$SESSION_ID/dashboard" 2>/dev/null || true)"
  ENR="$(jqv "$D" '.stats.total_enrolled')"
  [ -n "$ENR" ] && ok "dashboard ok (total_enrolled=$ENR)" || bad "dashboard failed: $(printf '%s' "$D" | head -c 200)"

  R="$(curl -fsS -X POST "${AUTH[@]}" "$API_BASE/lecturer/sessions/$SESSION_ID/reindex-faces" 2>/dev/null || true)"
  IC="$(jqv "$R" '.indexed_count')"; MC="$(jqv "$R" '.missing_count')"
  if [ -n "$IC" ]; then
    ok "reindex-faces (indexed=$IC missing=$MC)"
    [ "$MC" != "0" ] && echo "        note: $MC student(s) have no usable face image (see .missing)"
  else
    bad "reindex-faces failed: $(printf '%s' "$R" | head -c 200)"
  fi
else
  note "SESSION_ID/token not set"
fi

echo "== 5. Rekognition collections =="
if command -v aws >/dev/null 2>&1; then
  SC="$(aws rekognition list-faces --region "$AWS_REGION" --collection-id "$STUDENT_COLLECTION" --query 'length(Faces)' --output text 2>/dev/null)"
  [ -n "$SC" ] && [ "$SC" != "None" ] && ok "$STUDENT_COLLECTION collection faces=$SC" || bad "cannot read $STUDENT_COLLECTION collection"
  if [ -n "$SESSION_ID" ]; then
    CID="${COLLECTION_ID:-facepass_session_${SESSION_ID}}"
    RC="$(aws rekognition list-faces --region "$AWS_REGION" --collection-id "$CID" --query 'length(Faces)' --output text 2>/dev/null)"
    [ -n "$RC" ] && [ "$RC" != "None" ] && ok "$CID faces=$RC" || bad "cannot read $CID collection"
  fi
else
  note "aws CLI not installed"
fi

echo
echo "RESULT: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
