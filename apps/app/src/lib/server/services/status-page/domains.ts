/**
 * Custom domains for status pages: an ownership TXT record checked over DNS-over-HTTPS, then a
 * Cloudflare for SaaS custom hostname on the pages zone. Nothing is created at Cloudflare until
 * the TXT record proves the customer controls the hostname; a stray CNAME alone is not enough.
 */

const challengeName = (hostname: string) => `_orvo-challenge.${hostname}`;

/** Reads TXT records through Cloudflare's public resolver; returns [] when there are none. */
const lookupTxt = async (
  name: string,
  fetcher: typeof fetch = fetch,
): Promise<string[]> => {
  const url = new URL("https://cloudflare-dns.com/dns-query");
  url.searchParams.set("name", name);
  url.searchParams.set("type", "TXT");
  const response = await fetcher(url, {
    headers: { accept: "application/dns-json" },
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok)
    throw new Error(`DNS lookup failed with ${response.status}`);
  const body = (await response.json()) as {
    Answer?: { type: number; data: string }[];
  };
  return (body.Answer ?? [])
    .filter((answer) => answer.type === 16)
    .map(
      (answer) =>
        // TXT data arrives quoted and may be split into several quoted strings.
        [...answer.data.matchAll(/"((?:[^"\\]|\\.)*)"/gu)]
          .map((part) => part[1])
          .join("") || answer.data,
    );
};

type CustomHostname = {
  id: string;
  hostname: string;
  status: string;
  ssl?: { status?: string; validation_errors?: { message: string }[] };
  verification_errors?: string[];
};

type CloudflareResult<T> = {
  success: boolean;
  result: T;
  errors?: { code: number; message: string }[];
};

const createCloudflareSaas = (
  config: { zoneId: string; apiToken: string },
  fetcher: typeof fetch = fetch,
) => {
  const base = `https://api.cloudflare.com/client/v4/zones/${config.zoneId}/custom_hostnames`;
  const call = async <T>(path: string, init: RequestInit = {}) => {
    const response = await fetcher(`${base}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${config.apiToken}`,
        "content-type": "application/json",
      },
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await response
      .json()
      .catch(() => null)) as CloudflareResult<T> | null;
    if (!response.ok || !body?.success) {
      const message = body?.errors
        ?.map((error) => `${error.code}: ${error.message}`)
        .join("; ");
      throw new Error(
        `Cloudflare custom hostnames API failed (${response.status}) ${message ?? ""}`.trim(),
      );
    }
    return body.result;
  };

  return {
    /** Creates the hostname, or returns the existing one if a previous attempt already did. */
    async ensure(hostname: string): Promise<CustomHostname> {
      const existing = await call<CustomHostname[]>(
        `?hostname=${encodeURIComponent(hostname)}`,
      );
      const match = existing.find((item) => item.hostname === hostname);
      if (match) return match;
      return call<CustomHostname>("", {
        method: "POST",
        body: JSON.stringify({
          hostname,
          ssl: {
            method: "http",
            type: "dv",
            settings: { min_tls_version: "1.2" },
          },
        }),
      });
    },
    get: (id: string) => call<CustomHostname>(`/${id}`),
    async remove(id: string) {
      try {
        await call<unknown>(`/${id}`, { method: "DELETE" });
      } catch (error) {
        // Already gone is fine.
        if (!String(error).includes("(404)")) throw error;
      }
    },
  };
};

/** Short, customer-facing reason a hostname isn't active yet. */
const describeCustomHostname = (hostname: CustomHostname) => {
  const sslError = hostname.ssl?.validation_errors?.[0]?.message;
  const verificationError = hostname.verification_errors?.[0];
  if (verificationError) return verificationError;
  if (sslError) return sslError;
  if (hostname.status !== "active")
    return "Waiting for the CNAME record to point at Orvo.";
  if (hostname.ssl?.status !== "active") return "Issuing the certificate.";
  return null;
};

type CloudflareSaas = ReturnType<typeof createCloudflareSaas>;

export {
  challengeName,
  createCloudflareSaas,
  describeCustomHostname,
  lookupTxt,
};
export type { CloudflareSaas, CustomHostname };
