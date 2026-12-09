/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Sentry event scrubbing helpers.
 *
 * FacePass handles biometric/PII data and AWS presigned URLs whose query
 * strings contain SigV4 signature material. We never want those to reach
 * Sentry, so URLs are reduced to scheme + host + path before being sent.
 */

function stripQuery(url: any): any {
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

export function scrubEventUrls(event: any): any {
  if (event && event.request) {
    if (event.request.url) event.request.url = stripQuery(event.request.url);
    delete event.request.query_string;
    delete event.request.data;
    delete event.request.cookies;
  }

  if (event && Array.isArray(event.breadcrumbs)) {
    for (const crumb of event.breadcrumbs) {
      if (crumb && crumb.data && typeof crumb.data === "object") {
        for (const key of ["url", "from", "to"]) {
          if (key in crumb.data) {
            crumb.data[key] = stripQuery(crumb.data[key]);
          }
        }
      }
    }
  }

  return event;
}
