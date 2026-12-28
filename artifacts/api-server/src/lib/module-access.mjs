export function moduleForApiRequest(method, path, profile = null) {
  const verb = String(method ?? "GET").toUpperCase();
  if (path.startsWith("/dashboard")) return "dashboard";
  if (path.startsWith("/patients")) return "patients";
  if (path.startsWith("/appointments") || path.startsWith("/followups")) return "appointments";
  if (path.startsWith("/prescriptions")) {
    if (/\/(invoices|payments|medicine-purchase-adjustments)(?:\/|$)/.test(path)) return "billing";
    if (profile === "receptionist" && verb !== "POST" && verb !== "DELETE") return "prescriptionReview";
    return "prescriptions";
  }
  if (path.startsWith("/templates")) return "prescriptions";
  if (path.startsWith("/pharmacy")) return "pharmacy";
  if (
    path.startsWith("/medicines") ||
    path.startsWith("/suppliers") ||
    path.startsWith("/purchases") ||
    path.startsWith("/stock")
  ) {
    return "pharmacy";
  }
  if (path.startsWith("/bills")) return "billing";
  if (path.startsWith("/reports") || path.startsWith("/export")) return "reports";
  if (path.startsWith("/settings")) return "settings";
  return null;
}

export function isDoctorRestrictedAppointmentMutation(method, path, profile = null) {
  const verb = String(method ?? "GET").toUpperCase();
  const route = String(path ?? "");
  return profile === "doctor" && (
    (route === "/appointments" && verb === "POST")
    || (route.startsWith("/appointments/") && ["PUT", "PATCH", "DELETE"].includes(verb))
  );
}

export function isSharedSettingsRead(method, path) {
  return String(method ?? "GET").toUpperCase() === "GET" && path.startsWith("/settings");
}

export function isPrescriptionMedicineLookup(method, path) {
  return String(method ?? "GET").toUpperCase() === "GET" && path.startsWith("/medicines");
}

export function isPrescriptionPatientListRequest(method, path) {
  return String(method ?? "GET").toUpperCase() === "GET" && path === "/patients";
}
