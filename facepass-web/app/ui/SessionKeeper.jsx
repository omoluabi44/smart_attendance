"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAppDispatch, useAppSelector } from "@/app/lib/hooks";
import { updateAccessToken } from "@/app/lib/features/user/userStore";
import { REFRESH_TOKEN_KEY } from "@/app/lib/api/apiSlice";

const PROTECTED_PREFIXES = ["/lecturer", "/admin"];

const API_URL = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
const REFRESH_LEAD_MS = 120000;
const MAX_TIMEOUT = 2147483647;

/** Reads `exp` (seconds) out of a JWT without verifying it. */
function expiresAt(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(decodeURIComponent(escape(atob(payload))));
    return json.exp ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

async function requestNewAccessToken() {
  const stored =
    typeof window !== "undefined"
      ? window.localStorage.getItem(REFRESH_TOKEN_KEY)
      : null;
  if (!stored) return null;

  try {
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh: stored }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.access || data.access_token || null;
  } catch {
    return null;
  }
}

/**
 * Keeps the access token fresh.
 *
 * The portal talks to the API cross-origin, so the httpOnly refresh cookie is
 * unusable and the token has to come from the body. Before the first API call
 * of a session we top the token up if it is close to expiring, then schedule
 * the next renewal two minutes ahead. Without this the portal would fire a
 * request with a dead token, collect a 401, and only then retry.
 */
export default function SessionKeeper({ children }) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const pathname = usePathname();
  const token = useAppSelector((state) => state.user.access_token);
  const isLoggedIn = useAppSelector((state) => state.user.isLoggedIn);
  const [ready, setReady] = useState(false);
  const checkedOnce = useRef(false);
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname?.startsWith(`${prefix}/`)
  );

  // Gate the first render so queries never leave with a stale token.
  useEffect(() => {
    let cancelled = false;

    const start = async () => {
      const exp = token ? expiresAt(token) : null;
      const stale = exp !== null && exp - Date.now() < REFRESH_LEAD_MS;
      if (isLoggedIn && token && stale) {
        const next = await requestNewAccessToken();
        if (next && !cancelled) dispatch(updateAccessToken(next));
      }
      if (!cancelled) {
        checkedOnce.current = true;
        setReady(true);
      }
    };

    start();
    return () => {
      cancelled = true;
    };
    // Only the first pass gates rendering; later token changes are handled by
    // the scheduler below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Renew ahead of expiry for long-lived tabs.
  useEffect(() => {
    if (!checkedOnce.current || !isLoggedIn || !token) return;
    const exp = expiresAt(token);
    if (!exp) return;

    const delay = Math.min(Math.max(exp - Date.now() - REFRESH_LEAD_MS, 0), MAX_TIMEOUT);
    const timer = setTimeout(async () => {
      const next = await requestNewAccessToken();
      if (next) dispatch(updateAccessToken(next));
    }, delay);

    return () => clearTimeout(timer);
  }, [token, isLoggedIn, dispatch]);

  // A dead session (expired/invalid refresh token) must land on the login page
  // instead of leaving the dashboard mounted and firing endless 401 requests.
  useEffect(() => {
    if (ready && isProtected && !isLoggedIn) {
      router.replace("/login");
    }
  }, [ready, isProtected, isLoggedIn, router]);

  if (!ready) return null;

  // Don't render a protected page (or its queries) without a session.
  if (isProtected && !isLoggedIn) return null;

  return children;
}
