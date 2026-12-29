import { lookup } from "node:dns/promises";
import { EventEmitter } from "node:events";
import { request } from "node:https";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  isPublicWebhookAddress,
  sendWebhook,
} from "$lib/server/services/notification-delivery/webhook-http";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));
vi.mock("node:https", () => ({ request: vi.fn() }));

describe("webhook delivery", () => {
  beforeEach(() => vi.resetAllMocks());

  test("only allows public addresses", () => {
    for (const address of [
      "127.0.0.1",
      "10.10.10.10",
      "169.254.1.1",
      "100.64.0.1",
      "192.0.2.1",
      "224.0.0.1",
      "::",
      "::1",
      "::ffff:10.10.10.10",
      "fc00::1",
      "fe80::1",
      "ff02::1",
      "2001:db8::1",
    ]) {
      expect(isPublicWebhookAddress(address), address).toBe(false);
    }
    expect(isPublicWebhookAddress("8.8.8.8")).toBe(true);
    expect(isPublicWebhookAddress("2606:4700::1111")).toBe(true);
  });

  test("rejects non-public DNS results before connecting", async () => {
    vi.mocked(
      lookup as (
        hostname: string,
        options: { all: true },
      ) => Promise<import("node:dns").LookupAddress[]>,
    ).mockImplementation(async () => [
      { address: "8.8.8.8", family: 4 },
      { address: "10.0.0.1", family: 4 },
    ]);
    await expect(
      sendWebhook("https://receiver.example", [], {}),
    ).rejects.toThrow("must resolve only to public IP addresses");
    expect(request).not.toHaveBeenCalled();
  });

  test("rejects custom host headers", async () => {
    await expect(
      sendWebhook(
        "https://receiver.example",
        [{ key: "Host", value: "other" }],
        {},
      ),
    ).rejects.toThrow("cannot override HTTP transport headers");
    expect(lookup).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  test("pins the checked address, retains TLS identity and does not follow redirects", async () => {
    vi.mocked(
      lookup as (
        hostname: string,
        options: { all: true },
      ) => Promise<import("node:dns").LookupAddress[]>,
    ).mockImplementation(async () => [{ address: "8.8.8.8", family: 4 }]);
    const destroy = vi.fn();
    const end = vi.fn();
    vi.mocked(request).mockImplementation(((
      _options: unknown,
      onResponse: (response: {
        statusCode: number;
        destroy: () => void;
      }) => void,
    ) => {
      end.mockImplementation(() => onResponse({ statusCode: 302, destroy }));
      return Object.assign(new EventEmitter(), { end });
    }) as unknown as typeof request);

    await expect(
      sendWebhook(
        "https://receiver.example:8443/delivery",
        [{ key: "X-Custom-Header", value: "example" }],
        { ok: true },
      ),
    ).resolves.toBe(302);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        hostname: "8.8.8.8",
        servername: "receiver.example",
        port: "8443",
        path: "/delivery",
        agent: false,
        maxHeaderSize: 16 * 1024,
        signal: expect.any(AbortSignal),
        headers: expect.objectContaining({
          host: "receiver.example:8443",
          "content-type": "application/json",
          "x-custom-header": "example",
        }),
      }),
      expect.any(Function),
    );
    expect(end).toHaveBeenCalledWith('{"ok":true}');
    expect(destroy).toHaveBeenCalledOnce();
  });
});
