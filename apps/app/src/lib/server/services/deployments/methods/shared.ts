const COMPARISON_WINDOW_SECONDS = {
  "15m": 15 * 60,
  "30m": 30 * 60,
  "1h": 60 * 60,
  "6h": 6 * 60 * 60,
  "24h": 24 * 60 * 60,
} as const;

const buildCommitUrl = (
  repositoryUrl: string | null | undefined,
  commitSha: string | null | undefined,
) => {
  if (!repositoryUrl) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(repositoryUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  const base = `${parsed.origin}${parsed.pathname}`
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "");

  if (!commitSha) {
    return base;
  }

  const sha = encodeURIComponent(commitSha.trim());
  const host = parsed.hostname.toLowerCase();

  if (host === "github.com" || host.startsWith("github.")) {
    return `${base}/commit/${sha}`;
  }

  if (host === "gitlab.com" || host.startsWith("gitlab.")) {
    return `${base}/-/commit/${sha}`;
  }

  if (host === "bitbucket.org" || host.startsWith("bitbucket.")) {
    return `${base}/commits/${sha}`;
  }

  return base;
};

const computeComparisonWindows = (
  deployedAt: Date,
  window: keyof typeof COMPARISON_WINDOW_SECONDS,
  now = new Date(),
) => {
  const requestedWindowSeconds = COMPARISON_WINDOW_SECONDS[window];
  const elapsedSeconds = Math.floor(
    (now.getTime() - deployedAt.getTime()) / 1000,
  );
  const clampedElapsedSeconds = Math.max(elapsedSeconds, 60);
  const effectiveWindowSeconds = Math.min(
    requestedWindowSeconds,
    clampedElapsedSeconds,
  );
  const effectiveMs = effectiveWindowSeconds * 1000;

  return {
    beforeStart: new Date(deployedAt.getTime() - effectiveMs),
    beforeEnd: deployedAt,
    afterStart: deployedAt,
    afterEnd: new Date(deployedAt.getTime() + effectiveMs),
    requestedWindowSeconds,
    effectiveWindowSeconds,
    isPartialWindow:
      elapsedSeconds >= 0 && elapsedSeconds < requestedWindowSeconds,
  };
};

export {
  COMPARISON_WINDOW_SECONDS,
  buildCommitUrl,
  computeComparisonWindows,
};
