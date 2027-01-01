export function errorMessage(error, fallback = "The request could not be completed.") {
  if (typeof error === "string" && error.trim()) return error;
  if (error && typeof error === "object" && typeof error.message === "string") {
    const message = error.message;
    const index = message.indexOf(": ");
    return index >= 0 && message.slice(0, index).includes("HTTP") ? message.slice(index + 2) : message;
  }
  return fallback;
}
