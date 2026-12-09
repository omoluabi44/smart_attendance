# FacePass ↔ CoursePass Integration (current, verified)

> Verify these facts with the commands below before acting on any older plan.
> Written after inspecting `origin/main` of `coursepass_mobile_version`.

## Topology (what is actually deployed)

```
facepass-web / facepass-mobile ──► facepass.coursepass.app   (FacePass Flask API — THIS repo)
CoursePass (Django)          ──► api.coursepass.app          (coursepass_mobile_version / django_backend)
                                        │
                                        └── S2S (X-API-Key) ──► facepass.coursepass.app/api/v1/coursepass/…
```

Two separate backends, **two separate DBs**, joined by server-to-server calls.
CoursePass is the system of record for students, courses, enrolments and quizzes;
FacePass owns sessions, scanning, attendance logs and lecturer dashboards.

**FacePass is NOT merged into CoursePass.** `coursepass_mobile_version` `main` has
no `Backend/` (Flask) at all — it was archived in `f8b6efb` and replaced by
`django_backend/`, which already contains a `facepass_integration` app
(attendance, biometric enrolment, course config, Rekognition service, S2S client).

> The `feature/facepass-idp` branch (PR #1) ports the Flask app into the old
> `Backend/` layout that `main` deleted. It is 688 commits behind and conflicts
> with `main` on every archived path. Do not merge it without first deciding
> whether FacePass should live inside the Django backend at all.

## Identity

- CoursePass issues JWTs (Django `SIMPLE_JWT`).
- FacePass defaults to `FACEPASS_IDENTITY_MODE=local` (its own tokens).
- Setting `FACEPASS_IDENTITY_MODE=coursepass` makes FacePass verify CoursePass RS256
  tokens via JWKS. Only do this once CoursePass publishes `/.well-known/jwks.json`
  (it 404s while that route/keys are unconfigured).

## S2S contract

All inbound calls carry the shared secret in **all three** headers
(`X-FacePass-Api-Key`, `X-API-Key`, `Authorization: Bearer …`). FacePass accepts
either `COURSEPASS_SERVICE_SECRET` or `FACEPASS_S2S_API_KEY` and **fails closed**
(401) when neither is configured.

| CoursePass calls | FacePass route | Status |
|---|---|---|
| `POST /api/v1/coursepass/enrollments/sync/` | `/coursepass/enrollments/sync` | ✅ shape-compatible (`re_index_faces` honored) |
| `POST /api/v1/coursepass/enrollments/unsync/` | `/coursepass/enrollments/unsync` | ✅ |
| `POST /api/v1/coursepass/quizzes/submissions/` | `/coursepass/quizzes/submissions` | ✅ **added as an alias** of `/integrations/coursepass/quiz-results` |
| FacePass → `COURSEPASS_WEBHOOK_URL` | attendance webhook | ✅ outbound, signed |

### The face-match bug on the Django path

CoursePass sets `re_index_faces: true` / `face_image_updated: true` when a student
(re)registers biometrics, and FacePass re-indexes into its session collections
(`integrations.py:351`). That is what makes a newly registered face findable at
scan time. If attendance still reports "no match", the causes to check are:

1. the S2S secret mismatch above (sync silently 401s → never indexed),
2. the session collection being empty (`reindex-faces` returns `indexed_count: 0`),
3. no usable face image on record (`missing_count > 0`).

## Collections

- FacePass scans **per session**: `facepass_session_<session_id>`.
- CoursePass models a **per course** collection: `facepass_course_<course_id>`
  (and `facepass_uni_<abbr>`), which is what the PRD specifies.
- These are different names. Any collection-level reporting or cleanup must not
  assume one scheme. Reconciling them is still an open decision.

## Verification

```bash
# FacePass side
curl -s -o /dev/null -w '%{http_code}\n' https://facepass.coursepass.app/api/v1/health
# S2S: with the shared key set, a bad key must be rejected
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  https://facepass.coursepass.app/api/v1/coursepass/quizzes/submissions \
  -H 'Content-Type: application/json' -d '{}'          # expect 401
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  https://facepass.coursepass.app/api/v1/coursepass/quizzes/submissions \
  -H 'Content-Type: application/json' -H "X-API-Key: $FACEPASS_S2S_API_KEY" -d '{}'   # expect 400, not 404
```

```bash
# CoursePass side
curl -s -o /dev/null -w '%{http_code}\n' https://api.coursepass.app/api/v1/health
```

## Open items

1. Confirm the **same** secret is set on both sides (`.env.prod` ↔ CoursePass env).
2. Decide PR #1: close it, or re-implement the FacePass surface inside
   `django_backend/facepass_integration` instead of the deleted Flask app.
3. Reconcile per-session vs per-course Rekognition collection naming.
4. Rotate the leaked GitHub PAT still embedded in both remotes' URLs.
