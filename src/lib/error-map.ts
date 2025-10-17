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

export function fromSupabase(e?: { code?: string } | null): AppError {
  switch (e?.code) {
    case "invalid_credentials":
    case "email_not_confirmed":
      return { code: "auth.invalid_credentials" };
    case "over_email_send_rate_limit": // sample of another common one
    case "too_many_requests":
      return { code: "auth.rate_limited", values: { seconds: 60 } };
    default:
      return { code: "common.network" };
  }
}
