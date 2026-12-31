import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { BlockList, isIP } from "node:net";

const deliveryTimeoutMs = 5_000;
const maxResponseHeaderBytes = 16 * 1024;

const nonPublicIpv4 = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.31.196.0", 24],
  ["192.52.193.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["192.175.48.0", 24],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  nonPublicIpv4.addSubnet(address, prefix);

const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");
const nonPublicIpv6 = new BlockList();
for (const [address, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["2620:4f:8000::", 48],
  ["3fff::", 20],
] as const)
  nonPublicIpv6.addSubnet(address, prefix, "ipv6");

const isPublicWebhookAddress = (address: string) => {
  const family = isIP(address);
  if (family === 4) return !nonPublicIpv4.check(address);
  return (
    family === 6 &&
    globalIpv6.check(address, "ipv6") &&
    !nonPublicIpv6.check(address, "ipv6")
  );
};

const transportHeaders = new Set([
  "connection",
  "content-length",
  "expect",
  "forwarded",
  "host",
  "keep-alive",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

class WebhookDeliveryError extends Error {}

const sendWebhook = async (
  destination: string,
  customHeaders: Array<{ key: string; value: string }>,
  payload: Record<string, unknown>,
) => {
  let url: URL;
  try {
    url = new URL(destination);
  } catch {
    throw new WebhookDeliveryError("Webhook destination URL is invalid.");
  }

  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    url.username ||
    url.password ||
    !url.hostname
  ) {
    throw new WebhookDeliveryError("Webhook destination URL is invalid.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const body = JSON.stringify(payload);
  const headers = new Headers();
  for (const { key, value } of customHeaders) {
    const name = key.trim().toLowerCase();
    if (
      transportHeaders.has(name) ||
      name.startsWith("proxy-") ||
      name.startsWith("x-forwarded-")
    ) {
      throw new WebhookDeliveryError(
        "Webhook headers cannot override HTTP transport headers.",
      );
    }
    headers.set(name, value);
  }
  if (!headers.has("content-type"))
    headers.set("content-type", "application/json");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), deliveryTimeoutMs);
  const deadline = new Promise<never>((_, reject) => {
    controller.signal.addEventListener(
      "abort",
      () => reject(new WebhookDeliveryError("Webhook delivery timed out.")),
      { once: true },
    );
  });

  const deliver = async () => {
    const addresses = isIP(hostname)
      ? [{ address: hostname }]
      : await lookup(hostname, { all: true }).catch(() => {
          throw new WebhookDeliveryError(
            "Webhook destination could not be resolved.",
          );
        });
    const selected =
      addresses.find(({ address }) => isIP(address) === 4) ?? addresses[0];
    if (
      !selected ||
      addresses.some(({ address }) => !isPublicWebhookAddress(address))
    ) {
      throw new WebhookDeliveryError(
        "Webhook destination must resolve only to public IP addresses.",
      );
    }

    controller.signal.throwIfAborted();
    return new Promise<number>((resolve, reject) => {
      const request = url.protocol === "https:" ? httpsRequest : httpRequest;
      // Connect directly to the validated address and retain the original HTTP Host and TLS identity.
      const options: RequestOptions = {
        hostname: selected.address,
        port: url.port || undefined,
        servername: isIP(hostname) ? "" : hostname,
        path: url.pathname + url.search,
        method: "POST",
        agent: false,
        maxHeaderSize: maxResponseHeaderBytes,
        signal: controller.signal,
        headers: {
          ...Object.fromEntries(headers),
          host: url.host,
          "content-length": String(Buffer.byteLength(body)),
        },
      };
      const outgoing = request(options, (response) => {
        resolve(response.statusCode ?? 0);
        // Do not follow redirects or read the response body.
        response.destroy();
      });
      outgoing.once("error", () => {
        reject(new WebhookDeliveryError("Webhook request failed."));
      });
      outgoing.end(body);
    });
  };

  try {
    return await Promise.race([deliver(), deadline]);
  } finally {
    clearTimeout(timeout);
  }
};

export { isPublicWebhookAddress, sendWebhook, WebhookDeliveryError };
