"""CoursePass identity integration for FacePass.

Target model (see project architecture): CoursePass is the single identity
provider. FacePass is a lecturer-facing surface that *trusts* CoursePass and
never stores passwords.

When ``FACEPASS_IDENTITY_MODE=coursepass``:

* FacePass verifies RS256 JWTs issued by CoursePass, using CoursePass's JWKS
  endpoint (with optional static public-key fallback) — it no longer issues or
  verifies its own HS256 tokens.
* Credential verification is delegated to the CoursePass login API via
  :func:`delegated_login`; FacePass never sees or stores a password.

When ``FACEPASS_IDENTITY_MODE=local`` (the default) nothing changes and the
legacy local auth keeps working, so the migration is non-breaking.

Relevant environment variables::

    FACEPASS_IDENTITY_MODE=coursepass          # local | coursepass
    COURSEPASS_API_BASE_URL=https://api.coursepass.app
    COURSEPASS_JWKS_URL=https://api.coursepass.app/.well-known/jwks.json
    COURSEPASS_JWT_ISSUER=https://api.coursepass.app
    COURSEPASS_JWT_AUDIENCE=facepass
    COURSEPASS_JWT_PUBLIC_KEY=                 # optional static PEM fallback
    COURSEPASS_LOGIN_PATH=/api/v1/auth/login   # delegated credential check
"""
import logging
import os

import requests

logger = logging.getLogger(__name__)

MODE_LOCAL = "local"
MODE_COURSEPASS = "coursepass"

# Roles allowed to use the lecturer-facing FacePass surface.
LECTURER_ROLES = ("lecturer", "admin")


def identity_mode() -> str:
    mode = (os.getenv("FACEPASS_IDENTITY_MODE") or MODE_LOCAL).strip().lower()
    return MODE_COURSEPASS if mode == MODE_COURSEPASS else MODE_LOCAL


def coursepass_identity_enabled() -> bool:
    """True when FacePass should trust CoursePass identity instead of its own."""
    return identity_mode() == MODE_COURSEPASS


def _jwks_url() -> str:
    return (os.getenv("COURSEPASS_JWKS_URL") or "").strip()


def _static_public_key() -> str:
    # Allow PEM to be stored with literal "\n" escapes (single-line env vars).
    return (os.getenv("COURSEPASS_JWT_PUBLIC_KEY") or "").replace("\\n", "\n").strip()


def _issuer():
    return (os.getenv("COURSEPASS_JWT_ISSUER") or "").strip() or None


def _audience():
    return (os.getenv("COURSEPASS_JWT_AUDIENCE") or "").strip() or None


def _login_url() -> str:
    base = (os.getenv("COURSEPASS_API_BASE_URL") or "https://api.coursepass.app").rstrip("/")
    path = (os.getenv("COURSEPASS_LOGIN_PATH") or "/api/v1/auth/login").strip()
    if not path.startswith("/"):
        path = "/" + path
    return f"{base}{path}"


def configure_coursepass_jwt(app, jwt) -> None:
    """Point Flask-JWT-Extended at CoursePass-issued RS256 tokens."""
    app.config["JWT_ALGORITHM"] = "RS256"

    issuer = _issuer()
    audience = _audience()
    static_key = _static_public_key()
    jwks_url = _jwks_url()

    if issuer:
        app.config["JWT_DECODE_ISSUER"] = issuer
        app.config["JWT_ENCODE_ISSUER"] = issuer
    if audience:
        app.config["JWT_DECODE_AUDIENCE"] = audience
        app.config["JWT_ENCODE_AUDIENCE"] = audience
    if static_key:
        app.config["JWT_PUBLIC_KEY"] = static_key

    if jwks_url:
        try:
            from jwt import PyJWKClient
        except Exception as exc:  # pragma: no cover - cryptography/PyJWT missing
            logger.error("PyJWKClient unavailable, cannot verify CoursePass JWKS: %s", exc)
            PyJWKClient = None

        if PyJWKClient is not None:
            # Cached JWKS with a short lifespan keeps key-rotation safe.
            jwk_client = PyJWKClient(jwks_url, cache_keys=True, lifespan=300)

            @jwt.decode_key_loader
            def _decode_key(jwt_header, jwt_data):  # noqa: ARG001 (required signature)
                kid = jwt_header.get("kid")
                return jwk_client.get_signing_key(kid).key

            logger.info("FacePass will verify CoursePass JWTs via JWKS at %s", jwks_url)
            return

    if static_key:
        logger.info("FacePass will verify CoursePass JWTs via static public key")
        return

    logger.warning(
        "FACEPASS_IDENTITY_MODE=coursepass but no COURSEPASS_JWKS_URL or "
        "COURSEPASS_JWT_PUBLIC_KEY is configured; token verification will fail."
    )


def claims_to_identity(claims: dict) -> dict:
    """Normalize CoursePass JWT claims into the identity FacePass cares about."""
    claims = claims or {}
    role = claims.get("role") or claims.get("user_type") or claims.get("type") or "student"
    return {
        "id": claims.get("sub") or claims.get("user_id") or claims.get("id"),
        "role": str(role).lower(),
        "email": claims.get("email"),
        "name": claims.get("name") or claims.get("username"),
        "university_id": claims.get("university_id") or claims.get("universityID"),
    }


def delegated_login(email: str, password: str, timeout: int = 10):
    """
    Verify credentials against CoursePass.

    Returns ``(status_code, body_dict)``. A 200 with the login response on
    success; otherwise the upstream status (or 502 if CoursePass is unreachable).
    """
    payload = {"email": email, "password": password}
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    try:
        res = requests.post(_login_url(), json=payload, headers=headers, timeout=timeout)
    except Exception as exc:
        logger.warning("CoursePass login delegation failed: %s", exc)
        return 502, {"error": "Identity service unavailable, try again later"}

    try:
        body = res.json()
    except Exception:
        body = {}

    if res.status_code != 200:
        return res.status_code, (body if isinstance(body, dict) else {}) or {
            "error": "Invalid email or password"
        }
    return 200, body if isinstance(body, dict) else {}
