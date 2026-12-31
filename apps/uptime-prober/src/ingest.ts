import { uptimeTargetsResponseSchema, type UptimeResultsBatch, type UptimeTarget } from "@repo/uptime-core";

type TargetsAnswer =
  | { kind: "unchanged" }
  | { kind: "changed"; etag: string | null; targets: UptimeTarget[] }
  | { kind: "failed"; status: number | null };

type PostAnswer = "accepted" | "rejected" | "retry";

const ingestClient = (config: { ingestUrl: string; token: string; fetch?: typeof fetch }) => {
  const send = config.fetch ?? fetch;
  const url = (path: string) => new URL(path, config.ingestUrl).toString();
  const auth = { authorization: `Bearer ${config.token}` };

  /** The target list, or `unchanged` when the ETag still matches. */
  const getTargets = async (etag: string | null): Promise<TargetsAnswer> => {
    try {
      const response = await send(url("/v1/uptime/targets"), {
        headers: { ...auth, accept: "application/json", ...(etag ? { "if-none-match": etag } : {}) },
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 304) return { kind: "unchanged" };
      if (!response.ok) return { kind: "failed", status: response.status };
      const parsed = uptimeTargetsResponseSchema.safeParse(await response.json());
      if (!parsed.success) return { kind: "failed", status: response.status };
      return { kind: "changed", etag: response.headers.get("etag"), targets: parsed.data.targets };
    } catch {
      return { kind: "failed", status: null };
    }
  };

  /**
   * `rejected` means ingest will never take this batch (it is malformed), so keeping it would
   * block the queue. Auth failures and outages are `retry`: the results are still good.
   */
  const postResults = async (body: string): Promise<PostAnswer> => {
    try {
      const response = await send(url("/v1/uptime/results"), {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) return "accepted";
      if (response.status === 400 || response.status === 413 || response.status === 422) return "rejected";
      return "retry";
    } catch {
      return "retry";
    }
  };

  return { getTargets, postResults };
};

type IngestClient = ReturnType<typeof ingestClient>;

export { ingestClient };
export type { IngestClient, PostAnswer, TargetsAnswer, UptimeResultsBatch };
