import { getLoopbackRedirect } from "$lib/server/loopback-redirect";
import { expect, test } from "vitest";

const open = (
  host: string,
  {
    accept = "text/html,*/*",
    method = "GET",
    origin = "http://localhost:3000",
  } = {},
) =>
  getLoopbackRedirect(
    new Request("http://localhost:3000/sign-in?next=1", {
      method,
      headers: { accept, host },
    }),
    origin,
  );

test("sends another loopback name to the configured origin", () => {
  for (const host of ["127.0.0.1:3000", "[::1]:3000"]) {
    expect(open(host)).toBe("http://localhost:3000/sign-in?next=1");
  }
});

test("leaves every other request alone", () => {
  expect(open("localhost:3000")).toBeNull();
  expect(open("evil.example:3000")).toBeNull();
  expect(open("127.0.0.1:8080")).toBeNull();
  // Health checks and API calls use 127.0.0.1 inside the container.
  expect(open("127.0.0.1:3000", { accept: "*/*" })).toBeNull();
  expect(open("127.0.0.1:3000", { method: "POST" })).toBeNull();
  expect(
    open("127.0.0.1:3000", { origin: "https://orvo.example.com" }),
  ).toBeNull();
});
