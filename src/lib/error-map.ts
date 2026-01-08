import type { AppError } from "@/types/error";

// Map your API error payload → AppError used by the UI
export function fromApi(
  payload: { error?: string; detail?: string } | null | undefined
): AppError {
  let code: string;

  switch (payload?.error) {
    case "email_exists":
      code = "auth.email_exists";
      break;
    case "invalid_request":
    case "sign_up_failed":
    case "db_error":
      code = payload.error;
      break;
    default:
      code = "common.network";
  }

  return payload?.detail
    ? { code, values: { detail: payload.detail } }
    : { code };
}

type SupabaseAuthError = {
  code?: string;
  message?: string;
};

export function fromSupabase(e?: SupabaseAuthError | null): AppError {
  const msg = e?.message?.toLowerCase() ?? "";

  if (msg.includes("different") && msg.includes("password")) {
    return { code: "auth.same_password" };
  }
  switch (e?.code) {
    case "invalid_credentials":
    case "email_not_confirmed":
      return { code: "auth.invalid_credentials" };
    case "over_email_send_rate_limit": // sample of another common one
    case "too_many_requests":
      return { code: "auth.rate_limited", values: { seconds: 60 } };
    case "invalid_credentials":
      return { code: "auth.invalid_password" };
    default:
      return { code: "common.network" };
  }
}
