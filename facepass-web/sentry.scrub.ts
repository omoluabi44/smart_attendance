/**
 * Shared Sentry event scrubbing helpers.
 *
 * FacePass handles biometric/PII data and AWS presigned URLs whose query
 * strings contain SigV4 signature material. We never want those to reach
 * Sentry, so URLs are reduced to scheme + host + path before being sent.
 */

type SentryLikeEvent = {
  request?: { url?: string; query_string?: unknown; data?: unknown; cookies?: unknown };
  breadcrumbs?: Array<{ data?: Record<string, unknown> }>;
};

function stripQuery(url: unknown): unknown {
  if (typeof url !== "string") return url;
  try {
    const parsed = new URL(url);
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    // Not an absolute URL: drop anything after '?'
    return url.split("?")[0];
  }
}

export function scrubEventUrls(event: SentryLikeEvent): SentryLikeEvent {
  if (event.request) {
    if (event.request.url) event.request.url = stripQuery(event.request.url) as string;
    delete event.request.query_string;
    delete event.request.data;
    delete event.request.cookies;
  }

  if (Array.isArray(event.breadcrumbs)) {
    for (const crumb of event.breadcrumbs) {
      if (crumb?.data && typeof crumb.data === "object") {
        for (const key of ["url", "from", "to"]) {
          if (key in crumb.data) {
            (crumb.data as Record<string, unknown>)[key] = stripQuery(
              (crumb.data as Record<string, unknown>)[key]
            );
          }
        }
      }
    }
  }

  return event;
}
