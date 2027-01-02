const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Sign-in only works on the configured origin. `127.0.0.1` and `localhost` are the same
 * machine but different origins, so a page opened on one is sent to the configured one.
 * Other hosts are left alone: behind a proxy the Host header may not be the public one.
 */
const getLoopbackRedirect = (request: Request, origin: string) => {
  if (request.method !== "GET") return null;
  if (!request.headers.get("accept")?.includes("text/html")) return null;

  const configured = new URL(origin);
  const host = request.headers.get("host");
  if (!host || !loopbackHosts.has(configured.hostname)) return null;

  const opened = URL.parse(`http://${host}`);
  if (
    !opened ||
    opened.hostname === configured.hostname ||
    opened.port !== configured.port ||
    !loopbackHosts.has(opened.hostname)
  ) {
    return null;
  }
  const { pathname, search } = new URL(request.url);
  return `${configured.origin}${pathname}${search}`;
};

export { getLoopbackRedirect };
