import type { getDashboardPanelDataQuery } from "$lib/api/dashboards.remote";

/** Small batches keep auth work shared without making every panel wait for the slowest. */
const createDashboardPanelLoader = (
  fetchBatch: (
    inputs: Parameters<typeof getDashboardPanelDataQuery>[0][],
  ) => Promise<Awaited<ReturnType<typeof getDashboardPanelDataQuery>>[]>,
) => {
  const queue: {
    input: Parameters<typeof getDashboardPanelDataQuery>[0];
    signal: AbortSignal;
    resolve: (
      value: Awaited<ReturnType<typeof getDashboardPanelDataQuery>>,
    ) => void;
    reject: (reason: unknown) => void;
  }[] = [];
  let active = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    timer = undefined;
    while (queue.length && active < 2) {
      const batch = queue.splice(0, 4).filter((item) => !item.signal.aborted);
      if (!batch.length) continue;
      active++;
      void Promise.resolve()
        .then(() => fetchBatch(batch.map((item) => item.input)))
        .then(
          (results) => {
            batch.forEach((item, index) => {
              if (!results[index])
                item.reject(new Error("Missing panel result."));
              else item.resolve(results[index]);
            });
          },
          (error) => batch.forEach((item) => item.reject(error)),
        )
        .finally(() => {
          active--;
          flush();
        });
    }
  };
  return (
    input: Parameters<typeof getDashboardPanelDataQuery>[0],
    signal: AbortSignal,
  ) =>
    new Promise<Awaited<ReturnType<typeof getDashboardPanelDataQuery>>>(
      (resolve, reject) => {
        if (signal.aborted) {
          reject(signal.reason);
          return;
        }
        const item = { input, signal, resolve, reject };
        queue.push(item);
        const abort = () => {
          const index = queue.indexOf(item);
          if (index !== -1) queue.splice(index, 1);
          item.reject(signal.reason);
        };
        signal.addEventListener("abort", abort, { once: true });
        // Remove listeners for settled jobs, including ones cancelled while queued.
        item.resolve = (value) => {
          signal.removeEventListener("abort", abort);
          resolve(value);
        };
        item.reject = (error) => {
          signal.removeEventListener("abort", abort);
          reject(error);
        };
        if (!timer) timer = setTimeout(flush, 0);
      },
    );
};

export { createDashboardPanelLoader };
