import type { ErrorKind, ProcessResult, ProviderReply } from "./types";

// Shared rules. The exit code alone cannot tell kinds apart (docs/research.md part 3), so the
// message text decides. Real quota texts have not been seen yet (we do not use the allowances up
// on purpose); these cover the usual wordings. 429 alone stays a temporary rate limit.
const PATTERNS: [ErrorKind, RegExp][] = [
  ["login_required", /not (signed|logged) in|sign in|log ?in (is )?required|unauthenticated|401\b/i],
  ["quota", /quota|usage limit|(daily|weekly|monthly) limit|limit reached|resource.?exhausted|hit your .*limit|out of credits|credits? (exhausted|remaining: 0)|exceeded your (current )?(plan|usage|limit)/i],
  ["rate_limit", /\b429\b|rate.?limit|too many requests|overloaded|no capacity|capacity_exhausted|\b503\b|try again (later|shortly)/i],
  ["network", /enotfound|econnreset|econnrefused|etimedout|eai_again|getaddrinfo|no such host|dial tcp|network|offline|unable to connect|connection (refused|reset)/i],
];

export function classifyCommon(result: ProcessResult, reply: ProviderReply): ErrorKind | null {
  if (result.cancelled) return "cancelled";
  if (result.overloaded) return "rate_limit";
  if (result.timedOut) return "timeout";
  if (result.spawnError === "ENOENT") return "not_installed";
  if (result.exitCode === 0 && reply.text.trim() !== "") return null;

  const text = `${reply.errorMessage ?? ""}\n${result.stderr}`;
  for (const [kind, pattern] of PATTERNS) {
    if (pattern.test(text)) return kind;
  }
  if (result.exitCode === 0 || reply.deniedActions.length > 0) return "no_answer";
  return "unknown";
}
