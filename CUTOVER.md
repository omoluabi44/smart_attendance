# Frontend Cutover Runbook — FacePass → merged CoursePass backend

> **Goal:** move `facepass-web` and `facepass-mobile` off the FacePass backend
> (`facepass.coursepass.app`) and onto the merged CoursePass backend
> (`api.coursepass.app`), then retire the FacePass backend.
>
> **Cutover is a repo-variable flip, not a code change.** `NEXT_PUBLIC_API_URL`
> is read at build time in `.github/workflows/deploy.yml`, with the safe default
> `https://facepass.coursepass.app/api/v1/`.

---

## 0. Preconditions (all must be true)

| # | Condition | How to check |
|---|---|---|
| 1 | CoursePass PR merged to `main` | PR #1 in `omoluabi44/coursepass_mobile_version` |
| 2 | CoursePass **deployed** at `api.coursepass.app` | `curl -s -o /dev/null -w '%{http_code}' https://api.coursepass.app/api/v1/health` → `200` |
| 3 | **Schema migrations applied** to the CoursePass DB | `SELECT version_num FROM alembic_version;` → `a7b8c9d0e1f2` |
| 4 | Image rebuilt **with `Pillow`** | container boots; `/health` returns 200, not a crash loop |
| 5 | Lecturer accounts exist in CoursePass with `role=lecturer` | `GET /admin/users` or `/admin/stats` |
| 6 | S2S secret matches between CoursePass and FacePass | `COURSEPASS_SERVICE_SECRET` / `FACEPASS_S2S_API_KEY` |

If any is false, **stop** — flipping the variable points the UI at a dead API and
login breaks for every lecturer.

---

## 1. Verify the target backend first

```bash
API=https://api.coursepass.app/api/v1
curl -s "$API/health"                    # {"status":"healthy","service":"coursepass-api",...}
curl -s "$API/.well-known/jwks.json" | head -c 200
curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
     -d '{"email":"lecturer@uni.edu","password":"..."}' | head -c 300
```

Expected: `200`, a JWKS `keys[]` entry, and a login body containing
`tokens.access` + `tokens.refresh_token_cookie` + `user.role`.

---

## 2. Flip the build target

GitHub → repo → **Settings → Secrets and variables → Actions → Variables**:

```
NEXT_PUBLIC_API_URL = https://api.coursepass.app/api/v1/
```

Then re-run the deploy (Actions → *FacePass Deployment* → **Run workflow**, or
push any commit to `main`). The new **Post-deploy verification** step blocks the
job if the configured API target is not healthy — so a bad flip shows as a red
build instead of a broken site.

---

## 3. Verify the cutover

```bash
# credential-free
curl -s -o /dev/null -w '%{http_code}\n' https://facepass.coursepass.app/            # 200
curl -s -o /dev/null -w '%{http_code}\n' https://api.coursepass.app/api/v1/health    # 200

# deeper, read-only
DRY_RUN=1 API_BASE=https://api.coursepass.app/api/v1 \
  EMAIL=lecturer@uni.edu PASSWORD='...' \
  bash infra/scripts/smoke_test.sh
```

Then in the browser: log in as a lecturer, open a session, list students, open
the scanner. Confirm the browser Network tab calls `api.coursepass.app`.

Polish the web chunks if you want proof of what shipped:

```bash
curl -s https://facepass.coursepass.app/login | grep -o '/_next/static/[^"]*\.js' | head
# fetch a chunk and grep for "api.coursepass.app"
```

## 4. Mobile

```bash
EXPO_PUBLIC_API_URL=https://api.coursepass.app/api/v1/  # then rebuild the app
```

---

## 5. Enable CoursePass as the only identity provider

Set on the FacePass backend and redeploy it:

```
FACEPASS_IDENTITY_MODE=coursepass
COURSEPASS_JWKS_URL=https://api.coursepass.app/.well-known/jwks.json
COURSEPASS_ISSUER=https://api.coursepass.app
COURSEPASS_AUDIENCE=facepass
```

Once set, FacePass stops issuing its own tokens and only verifies CoursePass
RS256 tokens. Verify JWKS now appears:

```bash
curl -s https://facepass.coursepass.app/.well-known/jwks.json | head -c 200
```

---

## 6. Decommission the FacePass backend (only after §3–§5 are green)

1. Keep it running for a few days as a fallback.
2. Stop the containers: `docker compose -f docker-compose.prod.yml down`.
3. Remove the `deploy-ec2` job / disable the workflow, or leave it deploying a
   static web image only.
4. Revoke the FacePass-only DB credentials and the old S2S secret.

**Data:** no migration is needed — the FacePass database is empty. lecturer/attendance
data is created fresh in the CoursePass DB. Historic FacePass-only accounts do not
carry over; they must exist in CoursePass with `role=lecturer`.

---

## Rollback (any step)

```
NEXT_PUBLIC_API_URL = https://facepass.coursepass.app/api/v1/
```
Re-run the deploy. The web bundle is rebuilt against the old (still running)
FacePass backend. Because the images are tagged `:latest`, redeploying the
previous commit is the reliable path (`git revert` the flip → push).

---

## Known constraints

- **Rekognition collections are per-session** (`facepass_session_<session_id>`),
  not per-course as the PRD states — still open.
- **Video attendance** returns a graceful `status: failed` ("not enabled").
- **Rate limiter + image-job cache are in-process** — move to Redis before
  scaling the API beyond one worker.
- **Frontend URL is build-time**: changing the variable requires a rebuild, not
  just a container restart.
