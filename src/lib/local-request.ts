// The server listens on 127.0.0.1 only. This also stops other web sites from calling the local
// API from the user's browser (PROMPT.md part 3):
// - Host must be the loopback address, which blocks DNS rebinding.
// - Origin, when the browser sends one, must be this same local server.
// - State-changing requests must carry a matching Origin.

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function hostOnly(host: string): string {
  return host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
}

export function isLocalRequest(method: string, headers: Headers): boolean {
  const host = headers.get("host");
  if (!host || !LOCAL_HOSTS.has(hostOnly(host).toLowerCase())) return false;

  const origin = headers.get("origin");
  if (origin === null) return method === "GET" || method === "HEAD";
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function forbidden(): Response {
  return Response.json({ error: "Bu istek kabul edilmedi." }, { status: 403 });
}
