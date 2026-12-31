/// <reference types="@cloudflare/workers-types" />

declare global {
  namespace App {
    interface Platform {
      env?: {
        STATUS_BUCKET?: R2Bucket;
        /** Pages are served at {slug}.{STATUS_PAGES_DOMAIN}. */
        STATUS_PAGES_DOMAIN?: string;
        /** Comma-separated host=pageId pairs for fixed addresses, e.g. status.orvo.sh=stp_…. */
        STATUS_HOST_ALIASES?: string;
        /** Where the bare pages domain sends visitors. */
        STATUS_HOME_URL?: string;
        /** The deployed Orvo commit, set by the deploy; tags every log line. */
        STATUS_VERSION?: string;
      };
      context?: { waitUntil(promise: Promise<unknown>): void };
      caches?: CacheStorage & { default: Cache };
    }
  }
}

export {};
