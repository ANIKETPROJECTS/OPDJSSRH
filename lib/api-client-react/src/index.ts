export * from "./generated/api";
export * from "./generated/api.schemas";
export {
  setBaseUrl,
  setAuthTokenGetter,
  setActiveSessionRole,
  getStoredSessionRole,
  getActiveSessionRoleHeaders,
  ACTIVE_SESSION_ROLE_KEY,
} from "./custom-fetch";
export type { AuthTokenGetter, ActiveSessionRole } from "./custom-fetch";
