import { browser } from "$app/environment";

const startAutoRefresh = ({
  refresh,
  intervalMs,
  refreshOnFocus = true,
  refreshOnVisible = true,
}: {
  refresh: () => void | Promise<void>;
  intervalMs: number;
  refreshOnFocus?: boolean;
  refreshOnVisible?: boolean;
}) => {
  if (!browser) return () => {};

  // Skip a tick, focus, or visibility refresh while the previous one is still
  // running so slow responses can't pile up overlapping requests.
  let inFlight = false;
  const run = () => {
    if (inFlight) return;
    inFlight = true;
    void Promise.resolve()
      .then(refresh)
      .finally(() => {
        inFlight = false;
      });
  };

  const pollInterval = window.setInterval(() => {
    if (document.hidden) return;
    run();
  }, intervalMs);

  const handleVisibilityChange = () => {
    if (refreshOnVisible && !document.hidden) run();
  };

  const handleFocus = () => {
    if (refreshOnFocus) run();
  };

  if (refreshOnVisible)
    document.addEventListener("visibilitychange", handleVisibilityChange);
  if (refreshOnFocus) window.addEventListener("focus", handleFocus);

  return () => {
    clearInterval(pollInterval);

    if (refreshOnVisible)
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    if (refreshOnFocus) window.removeEventListener("focus", handleFocus);
  };
};

export { startAutoRefresh };
