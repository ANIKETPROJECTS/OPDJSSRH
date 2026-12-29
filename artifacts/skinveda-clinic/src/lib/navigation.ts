const APP_ROUTE_PATTERNS = [
  /^\/$/,
  /^\/patients$/,
  /^\/patients\/new$/,
  /^\/patients\/[A-Za-z0-9_-]+(?:\/edit)?$/,
  /^\/appointments$/,
  /^\/prescriptions$/,
  /^\/prescription-review(?:\/[A-Za-z0-9_-]+)?$/,
  /^\/handwritten-prescriptions$/,
  /^\/pharmacy$/,
  /^\/pharmacy\/resale-bills$/,
  /^\/billing$/,
  /^\/reports$/,
  /^\/settings$/,
];

function stripBasePath(pathname: string): string {
  const basePath = (import.meta.env?.BASE_URL ?? "/").replace(/\/$/, "");
  if (basePath && basePath !== "/" && (pathname === basePath || pathname.startsWith(`${basePath}/`))) {
    return pathname.slice(basePath.length) || "/";
  }
  return pathname;
}

export function getCurrentAppRoute(): string {
  return `${stripBasePath(window.location.pathname)}${window.location.search}${window.location.hash}`;
}

export function currentAppRouteWithQuery(values: Record<string, string | number | boolean | null | undefined>): string {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined || value === "") url.searchParams.delete(key);
    else url.searchParams.set(key, String(value));
  }
  return `${stripBasePath(url.pathname)}${url.search}${url.hash}`;
}

export function normalizeInternalAppRoute(value: string | null | undefined, depth = 0): string | null {
  if (!value || value.length > 4096 || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f]/.test(value)) {
    return null;
  }

  try {
    const origin = typeof window === "undefined" ? "http://localhost" : window.location.origin;
    const url = new URL(value, origin);
    const pathname = stripBasePath(url.pathname);
    if (url.origin !== origin || url.username || url.password || !APP_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname))) {
      return null;
    }
    const nestedSource = url.searchParams.get("from");
    if (nestedSource) {
      const safeNestedSource = depth < 6 ? normalizeInternalAppRoute(nestedSource, depth + 1) : null;
      if (safeNestedSource) url.searchParams.set("from", safeNestedSource);
      else url.searchParams.delete("from");
    }
    return `${pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function getReturnRoute(search = window.location.search, fallback = "/"): string {
  const from = new URLSearchParams(search).get("from");
  return normalizeInternalAppRoute(from) ?? fallback;
}

export function getPrescriptionEditorReturnRoute(search = window.location.search, fallback = "/prescriptions"): string {
  const returnRoute = getReturnRoute(search, fallback);
  const returnPath = returnRoute.split(/[?#]/, 1)[0] ?? "";
  return returnPath === "/handwritten-prescriptions" ? fallback : returnRoute;
}

export function hasSafeReturnRoute(search = window.location.search): boolean {
  return Boolean(normalizeInternalAppRoute(new URLSearchParams(search).get("from")));
}

export function routeWithQuery(
  pathname: string,
  values: Record<string, string | number | boolean | null | undefined>,
): string {
  const url = new URL(pathname, typeof window === "undefined" ? "http://localhost" : window.location.origin);
  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined || value === "") url.searchParams.delete(key);
    else url.searchParams.set(key, String(value));
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function routeWithSource(target: string, source = getCurrentAppRoute()): string {
  const origin = typeof window === "undefined" ? "http://localhost" : window.location.origin;
  const url = new URL(target, origin);
  if (url.origin !== origin) return target;
  url.searchParams.delete("from");
  const safeSource = normalizeInternalAppRoute(source);
  if (url.origin === origin && safeSource && APP_ROUTE_PATTERNS.some((pattern) => pattern.test(stripBasePath(url.pathname)))) {
    url.searchParams.set("from", safeSource);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function replaceCurrentQueryState(values: Record<string, string | number | boolean | null | undefined>): void {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined || value === "") url.searchParams.delete(key);
    else url.searchParams.set(key, String(value));
  }
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

export function returnButtonLabel(route: string | null, fallbackLabel = "Back"): string {
  if (!route) return fallbackLabel;
  const pathname = route.split("?")[0]?.split("#")[0] ?? "";
  if (pathname === "/appointments") return "Back to Appointments";
  if (pathname === "/patients") return "Back to Patients";
  if (pathname.startsWith("/patients/")) return "Back to Patient";
  if (pathname === "/prescription-review" || pathname.startsWith("/prescription-review/")) return "Back to prescriptions";
  if (pathname === "/prescriptions") return "Back to Prescriptions";
  if (pathname === "/pharmacy") return "Back to Pharmacy";
  if (pathname === "/billing") return "Back to Billing";
  if (pathname === "/reports") return "Back to Reports";
  if (pathname === "/handwritten-prescriptions") return "Back to Digital";
  return fallbackLabel;
}
