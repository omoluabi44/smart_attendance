// This file configures the initialization of Sentry for edge features (middleware, edge routes, and so on).
// The config you add here will be used whenever one of the edge features is loaded.
// Note that this config is unrelated to the Vercel Edge Runtime and is also required when running locally.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import { scrubEventUrls } from "./sentry.scrub";

Sentry.init({
  dsn: "https://fa58e7a8cb087e88e82af71a7627ad9d@o4510471509442561.ingest.us.sentry.io/4510471580024832",

  // Define how likely traces are sampled. Adjust this value in production, or use tracesSampler for greater control.
  tracesSampleRate: 0.2,

  // Enable logs to be sent to Sentry
  enableLogs: true,

  // Do NOT attach PII (IPs, user agents, request bodies) to events.
  sendDefaultPii: false,

  // Strip query strings (e.g. AWS presigned URL signature material) from URLs.
  beforeSend(event) {
    return scrubEventUrls(event);
  },
});
