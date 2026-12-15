const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function sameOriginMutationAllowed(method, origin, host) {
  if (SAFE_METHODS.has(String(method).toUpperCase())) return true;
  if (typeof origin !== "string" || typeof host !== "string" || !host.trim()) return false;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    return Boolean(originHost) && originHost === host.trim().toLowerCase();
  } catch {
    return false;
  }
}
