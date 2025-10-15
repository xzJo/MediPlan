import type { AppError } from "@/types/error";

// Map your API error payload → AppError used by the UI
export function fromApi(
  payload: { error?: string; detail?: string } | null | undefined
): AppError {
  const known = new Set(["invalid_request", "sign_up_failed", "db_error"]);
  const code =
    payload?.error && known.has(payload.error)
      ? payload.error
      : "common.network";
  // You can carry detail if you later want to surface it (e.g., in a tooltip/log)
  return payload?.detail
    ? { code, values: { detail: payload.detail } }
    : { code };
}
